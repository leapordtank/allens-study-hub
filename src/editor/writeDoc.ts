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
        out += `<p ${id}>${r.term.trim() ? `<b>${esc(stripMarkup(r.term))}</b>${r.text.trim() ? ' – ' : ''}` : ''}${withMarks(r.text, r.highlights ?? [])}</p>`;
        if (r.sub?.length) out += `<ul data-sub="1">${r.sub.map((t) => `<li>${withMarks(t, r.highlights ?? [])}</li>`).join('')}</ul>`;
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
  // every line on the page carries its row id (new lines get one), so later changes can find their line
  const push = (el: Element, r: QRow) => {
    el.setAttribute('data-id', r.id);
    rows.push(r);
    lastEl = el;
  };
  const text = (el: Element) => htmlToMarkup(el).replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  let lastEl: Element | null = null;
  for (const el of Array.from(root.children)) {
    const tag = el.tagName;
    const old = take(el);
    if (tag === 'H1' || tag === 'H2') {
      const t = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (t) push(el, { ...(old?.kind === 'lesson' ? old : { id: rid(), kind: 'lesson', term: '' }), kind: 'lesson', text: t, newBlock: true } as QRow);
    } else if (/^H[3-6]$/.test(tag)) {
      const t = text(el);
      if (t) push(el, { id: old?.id ?? rid(), kind: 'h2', term: '', text: t, newBlock: true });
    } else if ((tag === 'UL' || tag === 'OL') && rows[rows.length - 1]?.kind === 'def' && lastEl && lastEl === el.previousElementSibling) {
      // bullets directly under a definition (e.g. a term, then its indented bullets) are part of that definition
      const owner = rows[rows.length - 1];
      const subs: string[] = [];
      const hl = [...(owner.highlights ?? [])];
      Array.from(el.children).forEach((li) => {
        const c = li.cloneNode(true) as HTMLElement;
        c.querySelectorAll('mark').forEach((m) => {
          const t = (m.textContent ?? '').replace(/\s+/g, ' ').trim();
          if (t && !hl.some((h) => h.toLowerCase() === t.toLowerCase())) hl.push(t);
          m.replaceWith(document.createTextNode(m.textContent ?? ''));
        });
        const t = text(c);
        if (t) subs.push(t);
      });
      owner.sub = subs.length ? subs : undefined;
      owner.highlights = hl;
      el.setAttribute('data-sub', '1');
    } else if (tag === 'UL' || tag === 'OL') {
      Array.from(el.children).forEach((li, i) => {
        const lo = take(li);
        const t = text(li);
        if (t) push(li, { id: lo?.id ?? rid(), kind: 'li', term: '', text: t, level: lo?.level ?? 0, newBlock: i === 0, ...(i === 0 && lo?.listCount ? { listCount: true } : {}) });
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
        push(el, { ...(old?.kind === 'def' ? old : { id: old?.id ?? rid(), kind: 'def', fresh: true }), kind: 'def', term: sd.term, text: sd.def, newBlock: true } as QRow);
        continue;
      }
      // a line that is only a bold term, with a list right under it: a definition whose meaning is that list
      const onlyBold = !term && !marks.length && el.nextElementSibling?.tagName === 'UL' && !!clone.querySelector('b, strong') && (clone.textContent ?? '').trim() === (clone.querySelector('b, strong')?.textContent ?? '').trim();
      if (onlyBold) {
        const t = (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
        push(el, { ...(old?.kind === 'def' ? old : { id: old?.id ?? rid(), kind: 'def', fresh: true }), kind: 'def', term: t, text: '', newBlock: true } as QRow);
        continue;
      }
      const isDef = !!term || marks.length > 0 || old?.kind === 'def';
      if (isDef) {
        const keepHl = marks; // green words are exactly the marked words on the page: remove the mark and the green word is gone
        push(el, {
          ...(old?.kind === 'def' ? old : { id: old?.id ?? rid(), kind: 'def', fresh: true }),
          kind: 'def',
          term,
          text: body,
          highlights: keepHl, // [] when every mark was removed: saved as "no green words"
          newBlock: true,
          ...(old?.kind === 'def' ? {} : { fresh: true }),
        } as QRow);
      } else push(el, { id: old?.id ?? rid(), kind: old?.kind === 'note' ? 'note' : 'p', term: '', text: body, newBlock: true });
    }
  }
  if (!rows.length || rows[0].kind !== 'lesson') rows.unshift({ id: rid(), kind: 'lesson', term: '', text: 'Lesson 1', newBlock: true });
  return rows;
}

/** Put <mark> around these words inside one line of the page, in place: nothing is redrawn, so the caret stays. */
export function markWordsInPlace(root: HTMLElement, rowId: string, words: string[]): void {
  const line = Array.from(root.children).find((el) => el.getAttribute('data-id') === rowId);
  if (!line) return;
  const isWord = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch);
  for (const w of words) {
    const target = w.toLowerCase();
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      if ((n.parentElement as HTMLElement).closest('mark, b, strong')) continue; // not inside a green word or the term
      const text = n.textContent ?? '';
      const at = text.toLowerCase().indexOf(target);
      if (at < 0 || isWord(text[at - 1]) || isWord(text[at + target.length])) continue;
      const r = document.createRange();
      r.setStart(n, at);
      r.setEnd(n, at + target.length);
      const m = document.createElement('mark');
      m.className = 'hl';
      r.surroundContents(m);
      break;
    }
  }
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
