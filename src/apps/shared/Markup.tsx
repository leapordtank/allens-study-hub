import { Fragment, type ReactElement } from 'react';
import { parseMarkup } from '../../core/markup';
import { normalize } from '../../core/normalize';
import { highlightSegments } from '../../core/highlights';

/** Render inline markup. `hl` = normalized words to highlight (blurt / idea-unit matches). */
export function Markup({ text, hl }: { text: string; hl?: Set<string> }): ReactElement {
  const segs = parseMarkup(text ?? '');
  return (
    <>
      {segs.map((s, i) => {
        let node: ReactElement = <Highlight text={s.text} hl={hl} />;
        if (s.i) node = <em>{node}</em>;
        if (s.u) node = <u>{node}</u>;
        if (s.b) node = <strong>{node}</strong>;
        return <Fragment key={i}>{node}</Fragment>;
      })}
    </>
  );
}

export function Highlight({ text, hl }: { text: string; hl?: Set<string> }): ReactElement {
  if (!hl || !hl.size) return <>{text}</>;
  const parts = text.split(/(\s+)/);
  return (
    <>
      {parts.map((p, i) => {
        const n = normalize(p);
        const hit = n && n.split(' ').some((w) => hl.has(w));
        return hit ? <mark key={i}>{p}</mark> : <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}

/** Inline markup (bold, italics, underline) with green words drawn on top, even across formatted runs. */
export function GreenMarkup({ text, greens }: { text: string; greens: string[] }): ReactElement {
  const segs = parseMarkup(text ?? '');
  const plain = segs.map((s) => s.text).join('');
  // which characters of the plain text are green
  const green: boolean[] = [];
  for (const x of highlightSegments(plain, greens)) for (let i = 0; i < x.text.length; i++) green.push(x.hl);
  let at = 0;
  return (
    <>
      {segs.map((s, i) => {
        const parts: ReactElement[] = [];
        let start = 0;
        for (let k = 1; k <= s.text.length; k++) {
          if (k === s.text.length || green[at + k] !== green[at + start]) {
            const piece = s.text.slice(start, k);
            parts.push(green[at + start] ? <mark key={start} className="hl">{piece}</mark> : <Fragment key={start}>{piece}</Fragment>);
            start = k;
          }
        }
        at += s.text.length;
        let node: ReactElement = <>{parts}</>;
        if (s.i) node = <em>{node}</em>;
        if (s.u) node = <u>{node}</u>;
        if (s.b) node = <strong>{node}</strong>;
        return <Fragment key={i}>{node}</Fragment>;
      })}
    </>
  );
}
