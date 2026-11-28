import { Fragment, type ReactElement } from 'react';
import { parseMarkup } from '../../core/markup';
import { normalize } from '../../core/normalize';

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
