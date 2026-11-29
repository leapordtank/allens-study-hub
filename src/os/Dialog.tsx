// Classic modal message boxes (never window.alert), small prompts, and a toast.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';

type Btn = { label: string; value: string; primary?: boolean };
interface Box {
  id: number;
  title: string;
  text: ReactNode;
  icon?: 'info' | 'warning' | 'question' | 'trophy';
  buttons: Btn[];
  input?: { value: string; label: string };
  custom?: (done: (v: string) => void) => ReactNode;
  resolve: (v: { button: string; input?: string }) => void;
}

let boxes: Box[] = [];
let nextId = 1;
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());
const useBoxes = () =>
  useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => boxes,
  );

export function msgBox(opts: Omit<Box, 'id' | 'resolve' | 'buttons'> & { buttons?: Btn[] }): Promise<{ button: string; input?: string }> {
  return new Promise((resolve) => {
    boxes = [...boxes, { ...opts, buttons: opts.buttons ?? [{ label: 'OK', value: 'ok', primary: true }], id: nextId++, resolve }];
    emit();
  });
}

export async function confirmBox(title: string, text: ReactNode, yes = 'Yes', no = 'No', icon: Box['icon'] = 'question'): Promise<boolean> {
  const r = await msgBox({ title, text, icon, buttons: [{ label: yes, value: 'yes', primary: true }, { label: no, value: 'no' }] });
  return r.button === 'yes';
}

export async function alertBox(title: string, text: ReactNode, icon: Box['icon'] = 'info'): Promise<void> {
  await msgBox({ title, text, icon });
}

export async function promptBox(title: string, label: string, value = ''): Promise<string | null> {
  const r = await msgBox({ title, text: '', input: { label, value }, buttons: [{ label: 'OK', value: 'ok', primary: true }, { label: 'Cancel', value: 'cancel' }] });
  return r.button === 'ok' ? (r.input ?? '').trim() : null;
}

/** A modal with custom content; resolve by calling done(value). */
export function customBox(title: string, render: (done: (v: string) => void) => ReactNode): Promise<string> {
  return new Promise((resolve) => {
    boxes = [...boxes, { id: nextId++, title, text: '', buttons: [], custom: render, resolve: (v) => resolve(v.button) }];
    emit();
  });
}

function BoxView({ b }: { b: Box }): ReactElement {
  const [input, setInput] = useState(b.input?.value ?? '');
  const ref = useRef<HTMLDivElement>(null);
  const done = (button: string) => {
    boxes = boxes.filter((x) => x.id !== b.id);
    emit();
    b.resolve({ button, input });
  };
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('input, .btn--default, button.btn');
    el?.focus();
    if (el instanceof HTMLInputElement) el.select();
  }, []);
  const cancel = b.buttons.find((x) => ['cancel', 'no'].includes(x.value))?.value ?? b.buttons[b.buttons.length - 1]?.value ?? 'cancel';
  return (
    <div className="modal" onKeyDown={(e) => e.key === 'Escape' && done(cancel)}>
      <div className="win msgbox is-active" role="dialog" aria-modal="true" aria-label={b.title} ref={ref}>
        <div className="titlebar">
          <span className="titlebar__text">{b.title}</span>
          <button className="tbtn" aria-label="Close" onClick={() => done(cancel)}>
            <XGlyph />
          </button>
        </div>
        {b.custom ? (
          <div className="winbody winbody--pad">{b.custom(done)}</div>
        ) : (
          <>
            <div className="msgbox__body">
              {b.icon && <Icon name={b.icon as IconName} size={32} />}
              <div className="grow">
                {b.text}
                {b.input && (
                  <label style={{ display: 'block', marginTop: b.text ? 8 : 0 }}>
                    {b.input.label}
                    <input
                      className="field"
                      style={{ display: 'block', width: '100%', marginTop: 4 }}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && done('ok')}
                      aria-label={b.input.label}
                    />
                  </label>
                )}
              </div>
            </div>
            <div className="msgbox__buttons">
              {b.buttons.map((x) => (
                <button key={x.value} className={`btn${x.primary ? ' btn--default' : ''}`} onClick={() => done(x.value)}>
                  {x.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function DialogHost(): ReactElement {
  const list = useBoxes();
  return (
    <>
      {list.map((b) => (
        <BoxView key={b.id} b={b} />
      ))}
    </>
  );
}

// ---- toast ----
let toastMsg: string | null = null;
let toastTimer: number | undefined;
const tsubs = new Set<() => void>();
export function toast(msg: string, ms = 3200): void {
  toastMsg = msg;
  tsubs.forEach((s) => s());
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMsg = null;
    tsubs.forEach((s) => s());
  }, ms);
}
export function ToastHost(): ReactElement | null {
  const m = useSyncExternalStore(
    (cb) => {
      tsubs.add(cb);
      return () => tsubs.delete(cb);
    },
    () => toastMsg,
  );
  return m ? (
    <div className="toast" role="status" aria-live="polite">
      {m}
    </div>
  ) : null;
}

export function XGlyph(): ReactElement {
  return (
    <svg width="8" height="7" viewBox="0 0 8 7" shapeRendering="crispEdges" aria-hidden>
      <path d="M0 0h2v1h1v1h2V1h1V0h2v1H7v1H6v1H5v1h1v1h1v1h1v1H6V6H5V5H3v1H2v1H0V6h1V5h1V4h1V3H2V2H1V1H0z" fill="currentColor" />
    </svg>
  );
}
export function MinGlyph(): ReactElement {
  return (
    <svg width="6" height="2" viewBox="0 0 6 2" shapeRendering="crispEdges" aria-hidden style={{ marginTop: 6 }}>
      <path d="M0 0h6v2H0z" fill="currentColor" />
    </svg>
  );
}
export function MaxGlyph({ restore }: { restore?: boolean }): ReactElement {
  return restore ? (
    <svg width="8" height="8" viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden>
      <path d="M2 0h6v5H6V2H2z M0 3h6v5H0zM1 5h4v2H1z" fill="currentColor" fillRule="evenodd" />
    </svg>
  ) : (
    <svg width="9" height="8" viewBox="0 0 9 8" shapeRendering="crispEdges" aria-hidden>
      <path d="M0 0h9v8H0zM1 2h7v5H1z" fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
