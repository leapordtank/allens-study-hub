// Inline markup (**bold** __underline__ *italic*) ↔ HTML for contenteditable editing. Must round-trip.
import { parseMarkup } from '../core/markup';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function markupToHtml(markup: string): string {
  return parseMarkup(markup ?? '')
    .map((s) => {
      let h = esc(s.text);
      if (s.i) h = `<i>${h}</i>`;
      if (s.u) h = `<u>${h}</u>`;
      if (s.b) h = `<b>${h}</b>`;
      return h;
    })
    .join('');
}

interface Run {
  text: string;
  b: boolean;
  u: boolean;
  i: boolean;
}

function styleFlags(el: Element, f: { b: boolean; u: boolean; i: boolean }) {
  const tag = el.tagName.toLowerCase();
  const st = (el as HTMLElement).style;
  return {
    b: f.b || tag === 'b' || tag === 'strong' || (st && (st.fontWeight === 'bold' || Number(st.fontWeight) >= 600)),
    u: f.u || tag === 'u' || (st && /underline/.test(st.textDecoration || st.textDecorationLine || '')),
    i: f.i || tag === 'i' || tag === 'em' || (st && st.fontStyle === 'italic'),
  };
}

/** Collect text runs with their formatting from a DOM subtree. */
export function domRuns(node: Node, f = { b: false, u: false, i: false }, out: Run[] = []): Run[] {
  node.childNodes.forEach((c) => {
    if (c.nodeType === 3) {
      const t = (c.textContent ?? '').replace(/ /g, ' ');
      if (t) out.push({ text: t, ...f });
    } else if (c.nodeType === 1) {
      const el = c as Element;
      if (el.tagName === 'BR') out.push({ text: ' ', ...f });
      else domRuns(el, styleFlags(el, f), out);
    }
  });
  return out;
}

/** Runs → markup: merge equal neighbours, keep spaces outside the markers. */
export function runsToMarkup(runs: Run[]): string {
  const merged: Run[] = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && last.b === r.b && last.u === r.u && last.i === r.i) last.text += r.text;
    else merged.push({ ...r });
  }
  return merged
    .map((r) => {
      if (!r.text.trim() || (!r.b && !r.u && !r.i)) return r.text;
      const lead = r.text.match(/^\s*/)![0];
      const trail = r.text.match(/\s*$/)![0];
      let core = r.text.trim();
      if (r.i) core = `*${core}*`;
      if (r.u) core = `__${core}__`;
      if (r.b) core = `**${core}**`;
      return lead + core + trail;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

export function htmlToMarkup(html: string | Node): string {
  const root = typeof html === 'string' ? new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstChild! : html;
  return runsToMarkup(domRuns(root));
}
