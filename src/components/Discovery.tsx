import { useLive } from '../live';
import type { DiscoveryChoice, DiscoverySettings } from '../types';
import { Icon } from './Icon';

const labelOf = (key: string) => key.replace(/^wifi:/, '').replace(/^wired:/, 'Wired network ');

export function useDiscovery() {
  const { live, app, updateSettings } = useLive();
  const settings: DiscoverySettings = app?.settings.discovery ?? { enabled: true, networks: {} };
  const status = live?.discovery ?? { state: 'unknown' as const, key: null, label: '' };
  const save = (next: DiscoverySettings) => updateSettings({ discovery: next });
  return {
    status,
    settings,
    setEnabled: (enabled: boolean) => save({ ...settings, enabled }),
    choose: (key: string, choice: DiscoveryChoice) => save({ ...settings, networks: { ...settings.networks, [key]: choice } }),
    forget: (key: string) => {
      const networks = { ...settings.networks };
      delete networks[key];
      save({ ...settings, networks });
    },
  };
}

/** Asks once per network before WaveSight checks every address on it. */
export function DiscoveryPrompt() {
  const { status, choose } = useDiscovery();
  if (status.state !== 'ask' || !status.key) return null;
  const key = status.key;
  return (
    <div className="discovery-prompt" role="alertdialog" aria-label="Allow device discovery on this network?">
      <div className="discovery-icon">
        <Icon name="devices" size={18} />
      </div>
      <div className="discovery-text">
        <b>Is “{status.label}” your own network?</b>
        <span>
          To list the devices on a network, WaveSight briefly checks every address on it. That’s fine at home, but universities, workplaces and cafés
          often don’t allow it. Only say yes for networks you own.
        </span>
      </div>
      <div className="discovery-actions">
        <button className="btn small" onClick={() => choose(key, 'deny')}>
          No, don’t check here
        </button>
        <button className="btn small primary" onClick={() => choose(key, 'allow')}>
          Yes, it’s mine
        </button>
      </div>
    </div>
  );
}

/** One-line status for the Devices card when discovery isn't running. */
export function DiscoveryNote() {
  const { status, choose, setEnabled } = useDiscovery();
  const key = status.key;
  switch (status.state) {
    case 'off':
      return (
        <div className="discovery-note">
          <span>Device discovery is switched off, so only devices your laptop already knows about are listed.</span>
          <button className="btn small" onClick={() => setEnabled(true)}>
            Turn on
          </button>
        </div>
      );
    case 'denied':
      return (
        <div className="discovery-note">
          <span>You chose not to check “{status.label}”, so only devices your laptop already knows about are listed.</span>
          {key && (
            <button className="btn small" onClick={() => choose(key, 'allow')}>
              It’s my network
            </button>
          )}
        </div>
      );
    case 'ask':
      return (
        <div className="discovery-note">
          <span>Waiting for your OK before checking this network for devices.</span>
        </div>
      );
    case 'public':
      return (
        <div className="discovery-note">
          <span>This network gives your laptop a public address, so device checks are disabled to avoid reaching other people’s devices.</span>
        </div>
      );
    default:
      return null;
  }
}

/** The Settings page section. */
export function DiscoverySettingsPanel() {
  const { status, settings, setEnabled, choose, forget } = useDiscovery();
  const saved = Object.entries(settings.networks).sort(([a], [b]) => a.localeCompare(b));
  const currentKnown = status.key && settings.networks[status.key];

  return (
    <>
      <div className="appearance-row">
        <div className="appearance-label">
          <b>Find devices on my network</b>
          <span>
            Checks every address on a network every 20 seconds to list connected devices. It only runs on networks you’ve allowed below. Turn it off and WaveSight
            never checks any network.
          </span>
        </div>
        <Switch on={settings.enabled} onChange={setEnabled} label="Find devices on my network" />
      </div>

      {status.key && !currentKnown && settings.enabled && (
        <div className="appearance-row">
          <div className="appearance-label">
            <b>This network: {status.label}</b>
            <span>{status.state === 'public' ? 'Disabled: this network uses public addresses.' : 'Not decided yet.'}</span>
          </div>
          {status.state !== 'public' && (
            <div className="segmented small">
              <button onClick={() => choose(status.key!, 'allow')}>Allow</button>
              <button onClick={() => choose(status.key!, 'deny')}>Don’t allow</button>
            </div>
          )}
        </div>
      )}

      <div className="discovery-list">
        <div className="discovery-list-head">Remembered networks</div>
        {saved.length === 0 && <p className="muted small">None yet. WaveSight asks the first time you join each network.</p>}
        {saved.map(([key, choice]) => (
          <div key={key} className={`discovery-row ${key === status.key ? 'current' : ''}`}>
            <div className="discovery-row-name">
              {labelOf(key)}
              {key === status.key && <span className="pill pill-unknown">connected</span>}
            </div>
            <div className="segmented small">
              <button className={choice === 'allow' ? 'on' : ''} onClick={() => choose(key, 'allow')} disabled={!settings.enabled}>
                Allowed
              </button>
              <button className={choice === 'deny' ? 'on' : ''} onClick={() => choose(key, 'deny')} disabled={!settings.enabled}>
                Not allowed
              </button>
            </div>
            <button className="btn small ghost" onClick={() => forget(key)} title="WaveSight will ask again next time you join this network">
              Forget
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}
