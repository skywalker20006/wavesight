import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PageId } from '../App';

interface TourStep {
  page?: PageId;
  visionTab?: 'radar' | 'room';
  /** CSS selector of the element to spotlight; omitted = centred card */
  target?: string;
  title: string;
  body: string;
}

const STEPS: TourStep[] = [
  {
    title: 'Welcome to WaveSight',
    body: 'WaveSight shows what’s really happening with your internet: your WiFi, your internet connection, and everything in between. This tour takes about a minute.',
  },
  {
    page: 'overview',
    target: '[data-tour="nav"]',
    title: 'Every page, one click away',
    body: 'Use this menu to move between pages. The tour will visit each one for you.',
  },
  {
    page: 'overview',
    target: '[data-tour="bottleneck"]',
    title: 'Find what’s slowing you down',
    body: 'WaveSight checks each hop of your connection every second and tells you, in plain words, whether your WiFi or your internet connection is the problem.',
  },
  {
    page: 'overview',
    target: '[data-tour="wifi-signal"]',
    title: 'Your WiFi signal',
    body: 'How strong your router’s signal is where you’re sitting. Green is good. The number is in dBm, and closer to zero means stronger.',
  },
  {
    page: 'overview',
    target: '.page-head h1 .help-btn',
    title: 'Stuck on a word?',
    body: 'Click any ? button for a plain-language explanation. You’ll find one on every page and every main card.',
  },
  {
    page: 'vision',
    visionTab: 'radar',
    target: '[data-tour="radar"]',
    title: 'See the WiFi around you',
    body: 'Every network your laptop can hear, placed by how strong it is. Red ones share your channel and slow your WiFi down.',
  },
  {
    page: 'vision',
    visionTab: 'radar',
    target: '[data-tour="devices"]',
    title: 'Who’s on your WiFi',
    body: 'Every device connected to your router. Click a name to rename it, for example “My phone”.',
  },
  {
    page: 'vision',
    visionTab: 'room',
    target: '[data-tour="room"]',
    title: 'Map your home',
    body: 'Draw your walls and WaveSight shows how the signal spreads through each room, in 2D or 3D. Drag the router around to try new spots.',
  },
  {
    page: 'vision',
    visionTab: 'room',
    target: '[data-tour="rooms"]',
    title: 'Keep as many rooms as you like',
    body: 'Every floor plan saves automatically. Starting from a template always creates a new room, so nothing you made gets replaced.',
  },
  {
    page: 'speed',
    target: '[data-tour="speed"]',
    title: 'Test your real speed',
    body: 'Pick a size and run a test. Tests use real data, so Lite (about 13 MB) is the default. Run a few at different times to spot the busy hours.',
  },
  {
    page: 'channels',
    target: '[data-tour="channel-rec"]',
    title: 'Fix WiFi interference',
    body: 'If neighbours’ networks crowd your channel, WaveSight suggests a quieter one and shows exactly how to change it on your router.',
  },
  {
    page: 'tower',
    target: '[data-tour="tower-rsrp"]',
    title: 'Check your 4G signal',
    body: 'If your internet comes from a 4G router, it talks to a mobile tower. These readings show how strong and clean that link is, which is usually where home 4G slows down.',
  },
  {
    page: 'usage',
    target: '[data-tour="month"]',
    title: 'Keep an eye on your data',
    body: 'See how much the whole household has used this month, and whether you’re on track to stay within your plan.',
  },
  {
    page: 'settings',
    target: '[data-tour="tour-card"]',
    title: 'Come back anytime',
    body: 'Change the theme and other preferences in Settings. You can replay this tour from here whenever you like.',
  },
  {
    page: 'overview',
    title: 'You’re all set',
    body: 'WaveSight keeps measuring while it’s open. Start on the Overview page to see what’s slowing you down.',
  },
];

const CARD_W = 340;
const PAD = 8;
const GAP = 16;

export function Tour({ go, onClose }: { go: (p: PageId) => void; onClose: () => void }) {
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [ready, setReady] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(200);
  const goRef = useRef(go);
  goRef.current = go;

  const last = i === STEPS.length - 1;
  const next = () => (last ? onClose() : setI((n) => n + 1));
  const back = () => setI((n) => Math.max(0, n - 1));

  // navigate to the step's page, then track the target element's position
  useEffect(() => {
    setReady(false);
    setRect(null);
    if (step.visionTab) {
      try {
        localStorage.setItem('ws.vision.tab', step.visionTab);
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new CustomEvent('ws-vision-tab', { detail: step.visionTab }));
    }
    if (step.page) goRef.current(step.page);
    if (!step.target) {
      setReady(true);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    let scrolled = false;
    let prev = '';
    const tick = () => {
      const el = document.querySelector<HTMLElement>(step.target!);
      if (el) {
        if (!scrolled) {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          scrolled = true;
        }
        const r = el.getBoundingClientRect();
        const key = `${r.x | 0},${r.y | 0},${r.width | 0},${r.height | 0}`;
        if (key !== prev) {
          prev = key;
          setRect({ x: r.x, y: r.y, w: r.width, h: r.height });
        }
        setReady(true);
      } else if (performance.now() - t0 > 2500) {
        setReady(true); // target missing (e.g. no router): show the card centred
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (cardRef.current) setCardH(cardRef.current.offsetHeight);
  }, [i, ready]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') next(); // Enter already activates the focused button
      else if (e.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // place the card beside the spotlight, wherever it fits
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let cardStyle: React.CSSProperties;
  if (rect) {
    const spot = { l: rect.x - PAD, t: rect.y - PAD, r: rect.x + rect.w + PAD, b: rect.y + rect.h + PAD };
    const clampY = (y: number) => Math.max(16, Math.min(vh - cardH - 16, y));
    const clampX = (x: number) => Math.max(16, Math.min(vw - CARD_W - 16, x));
    if (spot.r + GAP + CARD_W < vw - 16) cardStyle = { left: spot.r + GAP, top: clampY(spot.t) };
    else if (spot.l - GAP - CARD_W > 16) cardStyle = { left: spot.l - GAP - CARD_W, top: clampY(spot.t) };
    else if (spot.b + GAP + cardH < vh - 16) cardStyle = { left: clampX(spot.l), top: spot.b + GAP };
    else if (spot.t - GAP - cardH > 16) cardStyle = { left: clampX(spot.l), top: spot.t - GAP - cardH };
    // target fills the screen: tuck the card into its bottom-right corner
    else cardStyle = { left: clampX(Math.min(vw, spot.r) - CARD_W - 24), top: Math.max(16, Math.min(vh, spot.b) - cardH - 24) };
  } else {
    cardStyle = { left: (vw - CARD_W) / 2, top: Math.max(16, (vh - cardH) / 2) };
  }

  const progressSteps = STEPS.length - 2; // excluding welcome + finish

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Guided tour">
      {rect ? (
        <div className="tour-spot" style={{ left: rect.x - PAD, top: rect.y - PAD, width: rect.w + PAD * 2, height: rect.h + PAD * 2 }} />
      ) : (
        <div className="tour-dim" />
      )}
      <div ref={cardRef} className={`tour-card ${ready ? 'in' : ''}`} style={{ ...cardStyle, width: CARD_W }} key={i}>
        {i > 0 && !last && (
          <div className="tour-progress">
            Step {i} of {progressSteps}
          </div>
        )}
        <div className="tour-title">{step.title}</div>
        <p className="tour-body">{step.body}</p>
        <div className="tour-actions">
          {i === 0 ? (
            <>
              <button className="btn ghost small" onClick={onClose}>
                Skip
              </button>
              <button className="btn primary small" onClick={next} autoFocus>
                Show me around
              </button>
            </>
          ) : (
            <>
              {!last && (
                <button className="tour-skip" onClick={onClose}>
                  Skip tour
                </button>
              )}
              <span className="grow" />
              <button className="btn small" onClick={back}>
                Back
              </button>
              <button className="btn primary small" onClick={next} autoFocus>
                {last ? 'Finish' : 'Next'}
              </button>
            </>
          )}
        </div>
        {i > 0 && !last && (
          <div className="tour-dots" aria-hidden="true">
            {Array.from({ length: progressSteps }, (_, k) => (
              <i key={k} className={k + 1 === i ? 'on' : k + 1 < i ? 'done' : ''} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
