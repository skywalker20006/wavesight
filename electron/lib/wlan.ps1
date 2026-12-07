# WaveSight WiFi helper.
# Reads WiFi data straight from the Windows Native WiFi API (wlanapi.dll), so it
# works on every Windows display language (netsh output is translated, this isn't).
# Protocol: one command per line on stdin (iface | nets | scan | exit),
# one line of JSON per command on stdout.
# NOTE for packaging: this file must stay outside the asar archive (asarUnpack).

$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class WsWlan {
  [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(uint v, IntPtr r, out uint nv, out IntPtr h);
  [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr list);
  [DllImport("wlanapi.dll")] static extern int WlanQueryInterface(IntPtr h, ref Guid g, int op, IntPtr r, out int size, out IntPtr data, IntPtr type);
  [DllImport("wlanapi.dll")] static extern int WlanGetNetworkBssList(IntPtr h, ref Guid g, IntPtr ssid, int bssType, bool secEnabled, IntPtr r, out IntPtr list);
  [DllImport("wlanapi.dll")] static extern int WlanGetAvailableNetworkList(IntPtr h, ref Guid g, int flags, IntPtr r, out IntPtr list);
  [DllImport("wlanapi.dll")] static extern int WlanScan(IntPtr h, ref Guid g, IntPtr ssid, IntPtr ie, IntPtr r);
  [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr p);

  const int OP_CURRENT_CONNECTION = 7;
  const int OP_CHANNEL_NUMBER = 8;
  const int OP_RSSI = 0x10000102;
  const int ERROR_ACCESS_DENIED = 5;

  static IntPtr handle = IntPtr.Zero;

  static IntPtr H() {
    if (handle == IntPtr.Zero) {
      uint nv;
      int e = WlanOpenHandle(2, IntPtr.Zero, out nv, out handle);
      if (e != 0) throw new Exception("open " + e);
    }
    return handle;
  }

  static IntPtr At(IntPtr p, int off) { return new IntPtr(p.ToInt64() + off); }

  static string Esc(string s) {
    var sb = new StringBuilder();
    foreach (char c in s) {
      if (c == '"' || c == '\\') sb.Append('\\').Append(c);
      else if (c < 32) sb.AppendFormat("\\u{0:x4}", (int)c);
      else sb.Append(c);
    }
    return sb.ToString();
  }

  static string Mac(IntPtr p, int off) {
    var b = new byte[6];
    Marshal.Copy(At(p, off), b, 0, 6);
    return BitConverter.ToString(b).Replace('-', ':').ToLowerInvariant();
  }

  // DOT11_SSID: ULONG length + UCHAR[32]
  static string Ssid(IntPtr p, int off) {
    int len = Marshal.ReadInt32(p, off);
    if (len < 0 || len > 32) len = 0;
    var b = new byte[len];
    Marshal.Copy(At(p, off + 4), b, 0, len);
    return Encoding.UTF8.GetString(b);
  }

  struct WlanIf { public Guid Id; public string Desc; public int State; }

  // WLAN_INTERFACE_INFO = GUID(16) + WCHAR[256](512) + state(4) = 532 bytes
  static List<WlanIf> Ifaces() {
    IntPtr list;
    int e = WlanEnumInterfaces(H(), IntPtr.Zero, out list);
    if (e != 0) throw new Exception("enum " + e);
    var res = new List<WlanIf>();
    int n = Marshal.ReadInt32(list);
    for (int i = 0; i < n; i++) {
      IntPtr p = At(list, 8 + i * 532);
      var it = new WlanIf();
      it.Id = (Guid)Marshal.PtrToStructure(p, typeof(Guid));
      it.Desc = Marshal.PtrToStringUni(At(p, 16), 256).Split('\0')[0];
      it.State = Marshal.ReadInt32(p, 16 + 512);
      res.Add(it);
    }
    WlanFreeMemory(list);
    return res;
  }

  static WlanIf Pick(List<WlanIf> all) {
    foreach (var x in all) if (x.State == 1) return x; // 1 = connected
    return all[0];
  }

  static bool QueryInt(Guid g, int op, out int value) {
    int size; IntPtr data;
    value = 0;
    if (WlanQueryInterface(H(), ref g, op, IntPtr.Zero, out size, out data, IntPtr.Zero) != 0) return false;
    value = Marshal.ReadInt32(data);
    WlanFreeMemory(data);
    return true;
  }

  // centre frequency (kHz) of one BSSID, from the BSS list
  static int FrequencyOf(Guid g, string bssid) {
    IntPtr list;
    if (WlanGetNetworkBssList(H(), ref g, IntPtr.Zero, 3, false, IntPtr.Zero, out list) != 0) return 0;
    int n = Marshal.ReadInt32(list, 4), f = 0;
    for (int i = 0; i < n; i++) {
      IntPtr p = At(list, 8 + i * 360);
      if (Mac(p, 40) == bssid) { f = Marshal.ReadInt32(p, 92); break; }
    }
    WlanFreeMemory(list);
    return f;
  }

  public static string Iface() {
    var all = Ifaces();
    if (all.Count == 0) return "{\"error\":\"no-wifi\"}";
    var it = Pick(all);
    var sb = new StringBuilder("{");
    sb.Append("\"description\":\"" + Esc(it.Desc) + "\",\"state\":" + it.State);
    if (it.State == 1) {
      int size; IntPtr data; Guid g = it.Id;
      int e = WlanQueryInterface(H(), ref g, OP_CURRENT_CONNECTION, IntPtr.Zero, out size, out data, IntPtr.Zero);
      if (e == ERROR_ACCESS_DENIED) return "{\"error\":\"location\"}";
      if (e == 0) {
        // WLAN_CONNECTION_ATTRIBUTES: state(4) mode(4) profile WCHAR[256](512) | association @520 | security @588
        const int A = 520;
        string bssid = Mac(data, A + 40);
        sb.Append(",\"ssid\":\"" + Esc(Ssid(data, A)) + "\"");
        sb.Append(",\"bssid\":\"" + bssid + "\"");
        sb.Append(",\"phy\":" + Marshal.ReadInt32(data, A + 48));
        sb.Append(",\"quality\":" + Marshal.ReadInt32(data, A + 56));
        sb.Append(",\"rxKbps\":" + Marshal.ReadInt32(data, A + 60));
        sb.Append(",\"txKbps\":" + Marshal.ReadInt32(data, A + 64));
        sb.Append(",\"auth\":" + Marshal.ReadInt32(data, 596));
        WlanFreeMemory(data);
        int v;
        if (QueryInt(g, OP_RSSI, out v)) sb.Append(",\"rssi\":" + v);
        if (QueryInt(g, OP_CHANNEL_NUMBER, out v)) sb.Append(",\"channel\":" + v);
        sb.Append(",\"freqKhz\":" + FrequencyOf(g, bssid));
      }
    }
    sb.Append("}");
    return sb.ToString();
  }

  public static string Nets() {
    var all = Ifaces();
    if (all.Count == 0) return "{\"networks\":[]}";
    Guid g = Pick(all).Id;

    // security type per SSID (WLAN_AVAILABLE_NETWORK = 628 bytes, SSID @512, auth @612)
    var auth = new Dictionary<string, int>();
    IntPtr av;
    if (WlanGetAvailableNetworkList(H(), ref g, 0, IntPtr.Zero, out av) == 0) {
      int n = Marshal.ReadInt32(av);
      for (int i = 0; i < n; i++) {
        IntPtr p = At(av, 8 + i * 628);
        string s = Ssid(p, 512);
        if (!auth.ContainsKey(s)) auth[s] = Marshal.ReadInt32(p, 612);
      }
      WlanFreeMemory(av);
    }

    // every access point (WLAN_BSS_ENTRY = 360 bytes)
    IntPtr list;
    int e = WlanGetNetworkBssList(H(), ref g, IntPtr.Zero, 3, false, IntPtr.Zero, out list);
    if (e == ERROR_ACCESS_DENIED) return "{\"error\":\"location\",\"networks\":[]}";
    if (e != 0) return "{\"error\":\"bss " + e + "\",\"networks\":[]}";
    int count = Marshal.ReadInt32(list, 4);
    var sb = new StringBuilder("{\"networks\":[");
    for (int i = 0; i < count; i++) {
      IntPtr p = At(list, 8 + i * 360);
      string ssid = Ssid(p, 0);
      int a;
      auth.TryGetValue(ssid, out a);
      if (i > 0) sb.Append(',');
      sb.Append("{\"ssid\":\"" + Esc(ssid) + "\"");
      sb.Append(",\"bssid\":\"" + Mac(p, 40) + "\"");
      sb.Append(",\"phy\":" + Marshal.ReadInt32(p, 52));
      sb.Append(",\"rssi\":" + Marshal.ReadInt32(p, 56));
      sb.Append(",\"quality\":" + Marshal.ReadInt32(p, 60));
      sb.Append(",\"freqKhz\":" + Marshal.ReadInt32(p, 92));
      sb.Append(",\"auth\":" + a + "}");
    }
    sb.Append("]}");
    WlanFreeMemory(list);
    return sb.ToString();
  }

  public static string Scan() {
    int ok = 0;
    foreach (var it in Ifaces()) {
      Guid g = it.Id;
      if (WlanScan(H(), ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero) == 0) ok++;
    }
    return "{\"scanned\":" + ok + "}";
  }
}
'@

[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()
while ($true) {
  $cmd = [Console]::In.ReadLine()
  if ($null -eq $cmd -or $cmd -eq 'exit') { break }
  try {
    switch ($cmd.Trim()) {
      'iface' { $r = [WsWlan]::Iface() }
      'nets'  { $r = [WsWlan]::Nets() }
      'scan'  { $r = [WsWlan]::Scan() }
      default { $r = '{"error":"unknown command"}' }
    }
  } catch {
    $r = '{"error":"' + ($_.Exception.Message -replace '[\\"]', '') + '"}'
  }
  [Console]::Out.WriteLine($r)
  [Console]::Out.Flush()
}
