// Word-style page for Quick Add: rows ⇄ one editable HTML page.
// Definition = "<b>Term</b> – meaning"; green words = <mark>; lessons = h2; headings = h3; lists = ul.
import { markupToHtml, htmlToMarkup } from './markupHtml';
import { rid, splitDef, type QRow } from './quick';
import { stripMarkup } from '../core/markup';
import { highlightSegments } from '../core/highlights';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Text with green words wrapped in <mark> (plain text only: markup inside a green definition is shown flat). */
function withMarks(text: string, hl: string[]): string {
  if (!hl.length) return markupToHtml(text);
  return highlightSegments(stripMarkup(text), hl)
    .map((s) => (s.hl ? `<mark class="hl">${esc(s.text)}</mark>` : esc(s.text)))
    .join('');
}

export function rowsToHtml(rows: QRow[]): string {
  let out = '';
  let list = false;
  const closeList = () => {
    if (list) out += '</ul>';
    list = false;
  };
  for (const r of rows) {
    if (r.kind !== 'li') closeList();
    const id = `data-id="${esc(r.id)}"`;
    switch (r.kind) {
      case 'lesson':
        out += `<h2 ${id}>${esc(r.text)}</h2>`;
        break;
      case 'h2':
        out += `<h3 ${id}>${markupToHtml(r.text)}</h3>`;
        break;
      case 'li':
        if (!list || r.newBlock) {
          closeList();
          out += '<ul>';
          list = true;
        }
        out += `<li ${id}>${markupToHtml(r.text)}</li>`;
        break;
      case 'def':
        out += `<p ${id}>${r.term.trim() ? `<b>${esc(stripMarkup(r.term))}</b> – ` : ''}${withMarks(r.text, r.highlights ?? [])}</p>`;
        break;
      case 'note':
      case 'p':
        out += `<p ${id}>${markupToHtml(r.text) || '<br>'}</p>`;
        break;
      case 'keep':
        out += `<div ${id} contenteditable="false" class="write-keep">A table, picture or layout (kept as it is; change it in Pack Studio)</div>`;
        break;
    }
  }
  closeList();
  return out || '<p><br></p>';
}

const SEP = /^\s*[-–—:=]\s+/;

/** The page back into rows. Rows keep their identity (card link, progress) through data-id. */
export function htmlToRows(root: HTMLElement, prev: QRow[]): QRow[] {
  const byId = new Map(prev.map((r) => [r.id, r]));
  const used = new Set<string>();
  const take = (el: Element): QRow | undefined => {
    const id = el.getAttribute('data-id');
    if (!id || used.has(id)) return undefined;
    used.add(id);
    return byId.get(id);
  };
  const rows: QRow[] = [];
  const text = (el: Element) => htmlToMarkup(el).replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  for (const el of Array.from(root.children)) {
    const tag = el.tagName;
    const old = take(el);
    if (tag === 'H1' || tag === 'H2') {
      const t = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (t) rows.push({ ...(old?.kind === 'lesson' ? old : { id: rid(), kind: 'lesson', term: '' }), kind: 'lesson', text: t, newBlock: true } as QRow);
    } else if (/^H[3-6]$/.test(tag)) {
      const t = text(el);
      if (t) rows.push({ id: old?.id ?? rid(), kind: 'h2', term: '', text: t, newBlock: true });
    } else if (tag === 'UL' || tag === 'OL') {
      Array.from(el.children).forEach((li, i) => {
        const lo = take(li);
        const t = text(li);
        if (t) rows.push({ id: lo?.id ?? rid(), kind: 'li', term: '', text: t, level: lo?.level ?? 0, newBlock: i === 0, ...(i === 0 && lo?.listCount ? { listCount: true } : {}) });
      });
    } else if (el.getAttribute('contenteditable') === 'false' && old?.kind === 'keep') {
      rows.push(old);
    } else if (tag === 'P' || tag === 'DIV') {
      const clone = el.cloneNode(true) as HTMLElement;
      // green words = what is inside <mark>
      const marks = Array.from(clone.querySelectorAll('mark')).map((m) => (m.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
      clone.querySelectorAll('mark').forEach((m) => m.replaceWith(document.createTextNode(m.textContent ?? '')));
      // "<b>Term</b> – meaning": a leading bold + separator
      let term = '';
      const first = clone.firstElementChild;
      if (first && (first.tagName === 'B' || first.tagName === 'STRONG') && !(clone.firstChild?.nodeType === 3 && (clone.firstChild.textContent ?? '').trim())) {
        const after = (first.nextSibling?.textContent ?? '');
        if (SEP.test(after)) {
          term = (first.textContent ?? '').replace(/\s+/g, ' ').trim();
          first.remove();
          if (clone.firstChild?.nodeType === 3) clone.firstChild.textContent = (clone.firstChild.textContent ?? '').replace(SEP, '');
        }
      }
      const body = text(clone);
      if (!body && !term) continue;
      // a new line typed as "Term – meaning" / "Term: meaning" is a definition too (same rules as pasting)
      const sd = !term && !marks.length && (!old || old.kind === 'def' || ((old.kind === 'p' || old.kind === 'note') && stripMarkup(old.text) !== stripMarkup(body))) ? splitDef(body) : null;
      if (sd) {
        term = sd.term;
        rows.push({ ...(old?.kind === 'def' ? old : { id: old?.id ?? rid(), kind: 'def', fresh: true }), kind: 'def', term: sd.term, text: sd.def, newBlock: true } as QRow);
        continue;
      }
      const isDef = !!term || marks.length > 0 || old?.kind === 'def';
      if (isDef) {
        const keepHl = marks; // green words are exactly the marked words on the page: remove the mark and the green word is gone
        rows.push({
          ...(old?.kind === 'def' ? old : { id: old?.id ?? rid(), kind: 'def', fresh: true }),
          kind: 'def',
          term,
          text: body,
          highlights: keepHl.length ? keepHl : undefined,
          newBlock: true,
          ...(old?.kind === 'def' ? {} : { fresh: true }),
        } as QRow);
      } else rows.push({ id: old?.id ?? rid(), kind: old?.kind === 'note' ? 'note' : 'p', term: '', text: body, newBlock: true });
    }
  }
  if (!rows.length || rows[0].kind !== 'lesson') rows.unshift({ id: rid(), kind: 'lesson', term: '', text: 'Lesson 1', newBlock: true });
  return rows;
}

/** Wrap the selection in <mark> (green word), or unwrap it when it is already green. */
export function toggleMarkSelection(root: HTMLElement): boolean {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed || !root.contains(sel.anchorNode)) return false;
  const anchor = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
  const inMark = anchor?.closest('mark');
  if (inMark) {
    inMark.replaceWith(document.createTextNode(inMark.textContent ?? ''));
  } else {
    const r = sel.getRangeAt(0);
    const m = document.createElement('mark');
    m.className = 'hl';
    m.appendChild(r.extractContents());
    r.insertNode(m);
  }
  sel.removeAllRanges();
  return true;
}
