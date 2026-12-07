import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HELP, type HelpKey } from '../lib/help';

const WIDTH = 320;

/** A small "?" button that opens a plain-language explanation. */
export function Help({ id }: { id: HelpKey }) {
  const entry = HELP[id];
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const h = pop.current?.offsetHeight ?? 200;
    const left = Math.max(12, Math.min(window.innerWidth - WIDTH - 12, r.left + r.width / 2 - WIDTH / 2));
    const above = r.bottom + 8 + h > window.innerHeight - 12 && r.top - 8 - h > 12;
    setPos({ left, top: above ? r.top - 8 - h : r.bottom + 8, above });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e.target instanceof Node && (pop.current?.contains(e.target) || btn.current?.contains(e.target))) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onScroll = () => setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScroll);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`help-btn ${open ? 'on' : ''}`}
        aria-label={`What is ${entry.title}?`}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        ?
      </button>
      {open &&
        createPortal(
          <div
            ref={pop}
            className={`help-pop ${pos?.above ? 'above' : ''}`}
            role="dialog"
            aria-label={entry.title}
            style={{ width: WIDTH, left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
          >
            <div className="help-title">{entry.title}</div>
            {entry.body.map((b, i) =>
              Array.isArray(b) ? (
                <ul key={i}>
                  {b.map((li) => (
                    <li key={li}>{li}</li>
                  ))}
                </ul>
              ) : (
                <p key={i}>{b}</p>
              )
            )}
          </div>,
          document.body
        )}
    </>
  );
}
