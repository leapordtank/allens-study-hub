import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { CloseIcon } from './Icons';

type L = (m: string | null) => void;
const ls = new Set<L>();
let timer: number | undefined;

export function toast(msg: string, ms = 3500): void {
  ls.forEach((l) => l(msg));
  window.clearTimeout(timer);
  timer = window.setTimeout(() => ls.forEach((l) => l(null)), ms);
}

export function ToastHost(): ReactElement | null {
  const [m, setM] = useState<string | null>(null);
  useEffect(() => {
    ls.add(setM);
    return () => {
      ls.delete(setM);
    };
  }, []);
  if (!m) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      {m}
    </div>
  );
}

/** Retro window panel: coloured title bar with display caps and an ink-stroke close ×. */
export function Window({
  title,
  onClose,
  children,
  className = '',
}: {
  title: ReactNode;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
}): ReactElement {
  return (
    <section className={`panel window ${className}`}>
      <div className="window__bar">
        <span>{title}</span>
        {onClose && (
          <button className="window__close" onClick={onClose} aria-label="Close">
            <CloseIcon width={22} height={22} />
          </button>
        )}
      </div>
      <div className="window__body">{children}</div>
    </section>
  );
}

export function Dialog({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }): ReactElement {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="overlay" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <Window title={title} onClose={onClose} className="dialog">
        {children}
      </Window>
    </div>
  );
}

/** Promise-based confirm with the themed dialog. */
type Ask = { title: string; body: string; yes: string; no: string; resolve: (v: boolean) => void };
const askers = new Set<(a: Ask | null) => void>();
export function confirmDialog(title: string, body: string, yes = 'Yes', no = 'Cancel'): Promise<boolean> {
  return new Promise((resolve) => {
    if (!askers.size) return resolve(window.confirm(`${title}\n\n${body}`));
    askers.forEach((a) => a({ title, body, yes, no, resolve }));
  });
}
export function ConfirmHost(): ReactElement | null {
  const [a, setA] = useState<Ask | null>(null);
  useEffect(() => {
    askers.add(setA);
    return () => {
      askers.delete(setA);
    };
  }, []);
  if (!a) return null;
  const done = (v: boolean) => {
    a.resolve(v);
    setA(null);
  };
  return (
    <Dialog title={a.title} onClose={() => done(false)}>
      <p style={{ marginTop: 0 }}>{a.body}</p>
      <div className="row row--end">
        <button className="btn" onClick={() => done(false)}>
          {a.no}
        </button>
        <button className="btn btn--primary" onClick={() => done(true)} autoFocus>
          {a.yes}
        </button>
      </div>
    </Dialog>
  );
}
