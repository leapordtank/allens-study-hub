// Quick Add: paste notes → a flat list of rows (lessons, definitions, notes, list items) → a pack.
// Pure functions; the window is src/apps/QuickAdd. Students never see the word "block".
import type { Block, Card, Lesson, ReviewPack, StudyMode } from '../types';
import { cardId, slugify } from '../core/ids';
import { blocksText, headingCount, linkCard } from '../core/blocks';
import { stripMarkup } from '../core/markup';
import { autoPicks, filterHighlights, resolveHighlights } from '../core/highlights';
import { normalize } from '../core/normalize';
import { domRuns, runsToMarkup } from './markupHtml';

export type RowKind = 'lesson' | 'def' | 'p' | 'note' | 'li' | 'h2' | 'keep';

export interface QRow {
  id: string;
  kind: RowKind;
  /** definition rows: the term (may be empty = definition only) */
  term: string;
  /** lesson title / definition / paragraph / list item / heading (inline markup allowed) */
  text: string;
  level?: number; // li
  highlights?: string[]; // def: green words
  cardId?: string; // def: the linked card
  origText?: string; // def: text when loaded, to tell hand-edited cards apart
  origTerm?: string; // def: term when loaded
  /** def: indented bullets under the term ("Effective Communication" then its bullet list) */
  sub?: string[];
  origSub?: string; // def: the bullets when loaded (JSON)
  origPrompt?: string; // def: the full definition text (meaning + bullets) when loaded
  origHl?: string; // def: green words when loaded (JSON)
  exclude?: StudyMode[];
  /** typed, pasted or edited here: gets a card when it has none (rows loaded untouched do not) */
  fresh?: boolean;
  newBlock?: boolean; // first row of its block (keeps block boundaries on a round trip)
  listCount?: boolean; // li (first of a list): "how many" list
  blockExclude?: StudyMode[]; // first row of a block
  def?: Block[]; // def: a definition that is more than one plain paragraph is kept as it is
  block?: Block; // keep: a table, picture or column layout, kept untouched
  keyTerms?: string[]; // lesson
  lessonId?: string; // lesson
}

let n = 0;
export const rid = (): string => `r${Date.now().toString(36)}${(n++).toString(36)}`;

// ---------------------------------------------------------------- paste → rows

export interface ParseReport {
  defs: number;
  lists: number; // counted lists
  listItems: number;
  lessons: number;
  notes: number;
  unknown: string[]; // lines kept as notes that were not understood
  termless: number; // definitions without a term
}

const LESSON_RE = /^(aralin|yunit|modyul|kabanata|unit|lesson|chapter|quarter|markahan|week|linggo)\b/i;
const BULLET_RE = /^(\s*)([•·▪◦●○*]|-(?=\s)|–(?=\s)|\d{1,2}[.)](?=\s)|[a-z][.)](?=\s))\s+(.+)$/i;
const SEPS: [string, RegExp][] = [
  ['\t', /\t+/],
  [':: ', /\s*::\s*/], // RemNote-style: Term:: meaning
  [' — ', /\s+—\s+/],
  [' – ', /\s+–\s+/],
  [' - ', /\s+-\s+/],
  [': ', /:\s+/],
  [' = ', /\s+=\s+/],
];
const nWords = (s: string) => (s.match(/[\p{L}\p{N}]+/gu) ?? []).length;
const isAllCaps = (s: string) => /\p{L}/u.test(s) && s === s.toUpperCase() && s !== s.toLowerCase() && nWords(s) >= 1 && s.length <= 80 && !/[.!?]$/.test(s) && (s.match(/\p{L}/gu) ?? []).length >= 4;

/** "Term: def", "Term - def", "Term – def", "Term — def", "Term = def", tab, and "Si/Ang X ay …". */
export function splitDef(raw: string): { term: string; def: string } | null {
  const line = raw.trim();
  let best: { i: number; len: number } | null = null;
  for (const [, re] of SEPS) {
    const m = re.exec(line);
    if (!m) continue;
    const left = line.slice(0, m.index).trim();
    const right = line.slice(m.index + m[0].length).trim();
    if (!left || nWords(left) > 8 || left.length > 70 || nWords(right) < 3) continue;
    if (/[.!?]$/.test(left)) continue;
    if (!best || m.index < best.i) best = { i: m.index, len: m[0].length };
  }
  if (best) return { term: line.slice(0, best.i).trim(), def: line.slice(best.i + best.len).trim() };
  const ay = /^(?:Si|Sina|Ang mga|Ang|Mga)\s+(.{2,60}?)\s+ay\s+(.{12,})$/i.exec(line);
  if (ay && nWords(ay[1]) <= 6) return { term: ay[1].trim(), def: ay[2].trim() };
  return null;
}

/** Rich text (Google Docs / Word) → the same plain lines, with **bold** kept and headings marked. */
function htmlToLines(html: string): string[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: string[] = [];
  const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'TR', 'BLOCKQUOTE']);
  const walk = (el: Element, depth: number) => {
    for (const ch of Array.from(el.children)) {
      const tag = ch.tagName;
      if (tag === 'UL' || tag === 'OL') {
        walk(ch, depth + 1);
        continue;
      }
      if (tag === 'TABLE' || tag === 'TBODY' || tag === 'THEAD') {
        walk(ch, depth);
        continue;
      }
      if (tag === 'TR') {
        out.push(Array.from(ch.children).map((c) => runsToMarkup(domRuns(c)).replace(/\s+/g, ' ').trim()).join('\t'));
        continue;
      }
      if (BLOCK.has(tag)) {
        const hasBlocks = Array.from(ch.children).some((c) => BLOCK.has(c.tagName) || c.tagName === 'UL' || c.tagName === 'OL');
        if (hasBlocks && tag !== 'LI') {
          walk(ch, depth);
          continue;
        }
        const clone = ch.cloneNode(true) as Element;
        clone.querySelectorAll('ul,ol').forEach((x) => x.remove());
        const text = runsToMarkup(domRuns(clone)).replace(/[ \t]+/g, ' ').trim();
        if (text) {
          if (/^H[1-6]$/.test(tag)) out.push(`\u0001${text}`);
          else if (tag === 'LI') out.push(`${'  '.repeat(Math.max(0, depth - 1))}• ${text}`);
          else out.push(text);
        }
        for (const sub of Array.from(ch.children)) if (sub.tagName === 'UL' || sub.tagName === 'OL') walk(sub, depth + 1);
      } else walk(ch, depth);
    }
  };
  walk(doc.body, 0);
  return out;
}

export interface ParseOpts {
  /** paragraphs that are not definitions: notes (false) or definition-only cards (true). Default: true when nothing else was found */
  plainAsDefs?: boolean;
  title?: string;
}

export function parseNotes(input: { text?: string; html?: string }, opts: ParseOpts = {}): { rows: QRow[]; report: ParseReport } {
  const lines = (input.html && input.html.trim() ? htmlToLines(input.html) : (input.text ?? '').split(/\r?\n/)).map((l) => l.replace(/ /g, ' ').replace(/\s+$/, ''));
  const rows: QRow[] = [];
  const report: ParseReport = { defs: 0, lists: 0, listItems: 0, lessons: 0, notes: 0, unknown: [], termless: 0 };
  const lesson = (text: string) => {
    rows.push({ id: rid(), kind: 'lesson', term: '', text: text.replace(/[:：]\s*$/, '').trim(), newBlock: true });
    report.lessons++;
  };
  const nextIdx = (i: number) => {
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    return j;
  };
  let prevKind: RowKind | '' = '';
  const push = (r: Omit<QRow, 'id' | 'term'> & { term?: string }) => {
    const first = prevKind !== r.kind || r.kind === 'lesson';
    rows.push({ id: rid(), term: '', newBlock: first || r.newBlock, ...r } as QRow);
    prevKind = r.kind;
  };
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (!line.trim()) {
      prevKind = '';
      continue;
    }
    const isHeading = line.startsWith('\u0001');
    if (isHeading) line = line.slice(1);
    const t = line.trim();
    if (isHeading || (LESSON_RE.test(t) && t.length < 90 && !splitDef(t)) || isAllCaps(t)) {
      lesson(t);
      prevKind = 'lesson';
      continue;
    }
    // counted list: "Layunin (3):" followed by items, or any heading line ending with ":" followed by bullets
    const counted = /\((\d+)\)\s*[:：]?\s*$/.test(t);
    const endsColon = /[:：]\s*$/.test(t);
    const j = nextIdx(i);
    const nextIsBullet = j < lines.length && BULLET_RE.test(lines[j]);
    if ((counted || endsColon) && (nextIsBullet || counted) && !splitDef(t)) {
      push({ kind: 'h2', text: t.replace(/[:：]\s*$/, '') });
      let k = i + 1;
      let first = true;
      while (k < lines.length && lines[k].trim()) {
        const m = BULLET_RE.exec(lines[k]);
        const text = (m ? m[3] : lines[k]).trim();
        const lvl = m ? Math.min(2, Math.floor(m[1].replace(/\t/g, '  ').length / 2)) : 0;
        rows.push({ id: rid(), kind: 'li', term: '', text, level: lvl, newBlock: first, ...(first && counted ? { listCount: true } : {}) });
        report.listItems++;
        first = false;
        k++;
      }
      if (!first && counted) report.lists++;
      prevKind = 'li';
      i = k - 1;
      continue;
    }
    // a short term line with bullets right under it: one definition, the bullets are its indented lines
    if (!BULLET_RE.test(line) && !endsColon && !counted && nWords(t) <= 8 && !/[.!?]$/.test(t) && !splitDef(t) && nextIsBullet) {
      const subs: string[] = [];
      let k = i + 1;
      while (k < lines.length && lines[k].trim() && BULLET_RE.test(lines[k])) {
        subs.push(BULLET_RE.exec(lines[k])![3].trim());
        k++;
      }
      push({ kind: 'def', term: stripMarkup(t), text: '', sub: subs, fresh: true });
      report.defs++;
      i = k - 1;
      continue;
    }
    // a numbered or bulleted line may still be a definition ("1. Pampolitika - …")
    const b = BULLET_RE.exec(line);
    const body = b ? b[3].trim() : t;
    const d = splitDef(body);
    if (d) {
      push({ kind: 'def', term: d.term, text: d.def, fresh: true });
      report.defs++;
      continue;
    }
    if (b) {
      const lvl = Math.min(2, Math.floor(b[1].replace(/\t/g, '  ').length / 2));
      push({ kind: 'li', text: body, level: lvl });
      report.listItems++;
      continue;
    }
    // a short line followed by a longer line = term on one line, definition on the next
    if (nWords(t) <= 8 && !/[.!?:]$/.test(t) && j < lines.length) {
      const nl = lines[j].trim();
      if (nWords(nl) >= 5 && !BULLET_RE.test(nl) && !splitDef(nl) && !LESSON_RE.test(nl) && !isAllCaps(nl) && nl.length > t.length) {
        push({ kind: 'def', term: t, text: nl, fresh: true });
        report.defs++;
        i = j;
        continue;
      }
    }
    push({ kind: 'p', text: t });
  }
  // plain paragraphs: when nothing was a definition, every paragraph becomes a definition-only card
  const plain = rows.filter((r) => r.kind === 'p');
  const asDefs = opts.plainAsDefs ?? (report.defs === 0 && plain.length > 0);
  for (const r of rows) {
    if (r.kind !== 'p') continue;
    if (asDefs && nWords(r.text) >= 4) {
      r.kind = 'def';
      r.fresh = true;
      r.term = '';
      r.highlights = autoPicks({ term: '', prompt: r.text }, []).slice(0, 3);
      report.defs++;
      report.termless++;
    } else {
      report.notes++;
      // "Notes only" means these are meant as notes: don't call them lines I didn't understand
      if (opts.plainAsDefs !== false && nWords(r.text) >= 3) report.unknown.push(stripMarkup(r.text));
    }
  }
  report.termless += rows.filter((r) => r.kind === 'def' && !r.term && !r.highlights).length;
  if (!rows.length || rows[0].kind !== 'lesson') rows.unshift({ id: rid(), kind: 'lesson', term: '', text: opts.title || 'Lesson 1', newBlock: true });
  // block boundaries: each def/p/li run after a lesson/heading starts a block
  return { rows, report };
}

/** Sizes of the counted ("how many") lists, in order. */
export function listCounts(rows: QRow[]): number[] {
  const out: number[] = [];
  let cur = -1;
  for (const r of rows) {
    if (r.kind !== 'li') {
      cur = -1;
      continue;
    }
    if (r.newBlock) cur = r.listCount ? out.push(0) - 1 : -1;
    if (cur >= 0) out[cur]++;
  }
  return out;
}

/** "6 definitions, 1 list of 3, 2 lessons, 3 lines I didn't understand" */
export function describeReport(r: ParseReport, counts: number[] = []): string {
  const s = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const parts: string[] = [];
  if (r.defs) parts.push(s(r.defs, 'definition'));
  if (r.lists) parts.push(counts.length ? `${s(r.lists, 'list')} of ${counts.join(', ')}` : s(r.lists, 'list'));
  else if (r.listItems) parts.push(s(r.listItems, 'list item'));
  if (r.lessons) parts.push(s(r.lessons, 'lesson'));
  if (r.unknown.length) parts.push(`${r.unknown.length} line${r.unknown.length === 1 ? '' : 's'} I didn't understand`);
  return parts.join(', ') || 'nothing yet';
}

// ---------------------------------------------------------------- pack ↔ rows

const isSimpleDef = (def: Block[]): def is [Extract<Block, { type: 'p' }>] => def.length === 1 && def[0].type === 'p';

/** A definition that is "meaning (optional) + one bullet list": the bullets become the row's indented sub-lines. */
function splitSub(def: Block[]): { text: string; sub: string[] } | null {
  const list = def.find((b) => b.type === 'list') as Extract<Block, { type: 'list' }> | undefined;
  if (!list || def.some((b) => b.type !== 'list' && b.type !== 'p') || def.filter((b) => b.type === 'list').length !== 1 || def.filter((b) => b.type === 'p').length > 1) return null;
  if (def.indexOf(list) !== def.length - 1) return null;
  const p = def.find((b) => b.type === 'p') as Extract<Block, { type: 'p' }> | undefined;
  return { text: p?.text ?? '', sub: list.items.map((i) => i.text) };
}

export function packToRows(pack: ReviewPack): QRow[] {
  const rows: QRow[] = [];
  for (const l of pack.lessons) {
    rows.push({ id: rid(), kind: 'lesson', term: '', text: l.title, keyTerms: l.keyTerms, lessonId: l.id, newBlock: true });
    const cards = pack.cards.filter((c) => c.lesson === l.id);
    for (const b of l.blocks) {
      const be = b.exclude;
      switch (b.type) {
        case 'h2':
          rows.push({ id: rid(), kind: 'h2', term: '', text: b.text, newBlock: true, blockExclude: be });
          break;
        case 'p':
        case 'note':
          rows.push({ id: rid(), kind: b.type, term: '', text: b.text, newBlock: true, blockExclude: be });
          break;
        case 'list':
          b.items.forEach((it, i) => rows.push({ id: rid(), kind: 'li', term: '', text: it.text, level: it.level, newBlock: i === 0, ...(i === 0 ? { listCount: !!b.count, blockExclude: be } : {}) }));
          break;
        case 'defs':
          b.items.forEach((it, i) => {
            const ss = isSimpleDef(it.def) ? null : splitSub(it.def);
            const text = ss ? ss.text : isSimpleDef(it.def) ? it.def[0].text : blocksText(it.def);
            const card = linkCard(it.term, blocksText(it.def), cards);
            rows.push({
              id: rid(),
              kind: 'def',
              term: it.term,
              text,
              origText: text,
              origTerm: it.term,
              origPrompt: blocksText(it.def),
              origSub: JSON.stringify(ss?.sub ?? []),
              ...(ss ? { sub: ss.sub } : {}),
              origHl: JSON.stringify(card ? resolveHighlights(card).hl : []),
              highlights: card ? [...resolveHighlights(card).hl] : undefined,
              cardId: card?.id,
              exclude: it.exclude,
              newBlock: i === 0,
              ...(i === 0 ? { blockExclude: be } : {}),
              ...(isSimpleDef(it.def) || ss ? {} : { def: it.def }),
            });
          });
          if (!b.items.length) rows.push({ id: rid(), kind: 'keep', term: '', text: '', block: b, newBlock: true });
          break;
        default:
          rows.push({ id: rid(), kind: 'keep', term: '', text: '', block: b, newBlock: true });
      }
    }
  }
  return rows;
}

export interface RowsToPackResult {
  pack: ReviewPack;
  /** cards whose definition row was deleted: the caller moves them to the Recycle Bin */
  removed: Card[];
  /** row id → card id, for rows that got a (new or existing) card */
  links: Map<string, string>;
  /** row id → green words given to a NEW card (picked for it), so every tab shows the same words */
  newHl: Map<string, string[]>;
}

/** Build the pack back from the rows. Existing cards keep their id (progress is kept) and their hand edits. */
export function rowsToPack(base: ReviewPack, rows: QRow[]): RowsToPackResult {
  const lessons: Lesson[] = [];
  let cur: Lesson | null = null;
  let curBlock: Block | null = null;
  const usedIds = new Set<string>();
  const lessonIdFor = (r: QRow) => {
    if (r.lessonId && !usedIds.has(r.lessonId)) return r.lessonId;
    for (let k = lessons.length + 1; ; k++) if (!usedIds.has(`L${k}`)) return `L${k}`;
  };
  const startLesson = (r: QRow | null) => {
    const id = r ? lessonIdFor(r) : lessonIdFor({ id: '', kind: 'lesson', term: '', text: '' });
    usedIds.add(id);
    cur = { id, title: r?.text.trim() || `Lesson ${lessons.length + 1}`, keyTerms: r?.keyTerms ?? [], blocks: [] };
    lessons.push(cur);
    curBlock = null;
  };
  const cards: Card[] = base.cards.map((c) => ({ ...c }));
  const byId = new Map(cards.map((c) => [c.id, c]));
  const keptCardIds = new Set<string>();
  const links = new Map<string, string>();
  const newHl = new Map<string, string[]>();
  const newCards: Card[] = [];
  const withEx = <T extends Block>(b: T, ex?: StudyMode[]): T => (ex?.length ? ({ ...b, exclude: ex } as T) : b);
  for (const r of rows) {
    if (r.kind === 'lesson') {
      startLesson(r);
      continue;
    }
    if (!cur) startLesson(null);
    const lesson = cur as unknown as Lesson;
    const fresh = r.newBlock || !curBlock;
    switch (r.kind) {
      case 'h2':
        lesson.blocks.push(withEx({ type: 'h2', text: r.text }, r.blockExclude));
        curBlock = null;
        break;
      case 'p':
      case 'note':
        lesson.blocks.push(withEx({ type: r.kind, text: r.text }, r.blockExclude));
        curBlock = null;
        break;
      case 'keep':
        if (r.block) lesson.blocks.push(r.block);
        curBlock = null;
        break;
      case 'li': {
        const item = { text: r.text, level: r.level ?? 0 };
        if (fresh || (curBlock as Block | null)?.type !== 'list') {
          const b: Block = withEx({ type: 'list', items: [item], ...(r.listCount ? { count: true } : {}) } as Block, r.blockExclude);
          lesson.blocks.push(b);
          curBlock = b;
        } else (curBlock as Extract<Block, { type: 'list' }>).items.push(item);
        break;
      }
      case 'def': {
        const defBlocks: Block[] =
          r.def ?? (r.sub?.length ? [...(r.text.trim() ? [{ type: 'p' as const, text: r.text }] : []), { type: 'list' as const, items: r.sub.map((t) => ({ text: t, level: 0 })) }] : [{ type: 'p', text: r.text }]);
        const item = { term: r.term, def: defBlocks, ...(r.exclude?.length ? { exclude: r.exclude } : {}) };
        if (fresh || (curBlock as Block | null)?.type !== 'defs') {
          const b: Block = withEx({ type: 'defs', items: [item] } as Block, r.blockExclude);
          lesson.blocks.push(b);
          curBlock = b;
        } else (curBlock as Extract<Block, { type: 'defs' }>).items.push(item);
        // the card of this definition
        const prompt = stripMarkup(blocksText(defBlocks)).trim();
        const term = stripMarkup(r.term).trim();
        const hl = filterHighlights(r.highlights ?? [], { term, prompt });
        const card = r.cardId ? byId.get(r.cardId) : undefined;
        if (card) {
          keptCardIds.add(card.id);
          links.set(r.id, card.id);
          card.lesson = lesson.id;
          // a card he edited by hand keeps its own text; an untouched one follows the reviewer
          const edited = r.origText !== undefined && (r.text !== r.origText || r.term !== r.origTerm || JSON.stringify(r.sub ?? []) !== (r.origSub ?? '[]'));
          const untouched = !r.origText || stripMarkup(card.prompt).trim() === stripMarkup(r.origPrompt ?? r.origText).trim();
          if (edited && untouched) {
            card.term = term;
            card.prompt = prompt;
          }
          if (r.origHl === undefined || JSON.stringify(r.highlights ?? []) !== r.origHl) {
            if (r.highlights !== undefined) card.highlights = hl; // [] = he removed them all (never auto-picked again)
            else delete card.highlights;
          }
        } else if (!r.fresh) {
          // loaded without a card and not touched: stays as it is
        } else if (prompt && (term || hl.length)) {
          // a new card with no green words yet gets picked ones (term first), saved for real: Page, Cards, Learn and Cover then agree
          const bare = term.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
          const picked = hl.length ? hl : filterHighlights([bare, ...autoPicks({ term, prompt }, []).slice(0, 3)].filter(Boolean), { term, prompt });
          if (!hl.length && picked.length) newHl.set(r.id, picked);
          const nc: Card = { id: cardId('D', term, prompt), lesson: lesson.id, kind: 'D', term, prompt, ...(picked.length ? { highlights: picked } : {}), ...(r.exclude?.length ? { exclude: r.exclude } : {}) };
          if (!byId.has(nc.id) && !newCards.some((x) => x.id === nc.id)) newCards.push(nc);
          else keptCardIds.add(nc.id);
          links.set(r.id, nc.id);
        } else if (prompt && !term) {
          // a definition without a term and no green words yet: pick key words so it can be studied
          const picks = autoPicks({ term: '', prompt }, []).slice(0, 3);
          const nc: Card = { id: cardId('D', '', prompt), lesson: lesson.id, kind: 'D', term: '', prompt, ...(picks.length ? { highlights: picks } : {}) };
          if (picks.length && !byId.has(nc.id) && !newCards.some((x) => x.id === nc.id)) newCards.push(nc);
          links.set(r.id, nc.id);
        }
        break;
      }
    }
  }
  if (!lessons.length) startLesson(null);
  // a card that belonged to a definition row that is now gone goes to the Recycle Bin
  const origLinked = new Set(packToRows(base).map((r) => r.cardId).filter((x): x is string => !!x));
  const removed: Card[] = [];
  const finalCards: Card[] = [];
  for (const c of cards) {
    if (origLinked.has(c.id) && !keptCardIds.has(c.id)) removed.push(c);
    else finalCards.push(c);
  }
  const lessonIds = new Set(lessons.map((l) => l.id));
  const pack: ReviewPack = {
    ...base,
    version: 2,
    lessons,
    cards: [...finalCards.map((c) => (lessonIds.has(c.lesson) ? c : { ...c, lesson: lessons[0].id })), ...newCards],
  };
  return { pack, removed, links, newHl };
}

// ---------------------------------------------------------------- checks in plain words

export interface QProblem {
  rowId?: string;
  message: string;
}

export function validateRows(rows: QRow[], style: 'defonly' | 'termdef' | 'both'): QProblem[] {
  const out: QProblem[] = [];
  const titles = new Map<string, number>();
  for (const r of rows) {
    const plain = stripMarkup(r.text);
    const opens = (plain.match(/[([{]/g) ?? []).length;
    const closes = (plain.match(/[)\]}]/g) ?? []).length;
    if (opens !== closes) out.push({ rowId: r.id, message: `A bracket is not closed: "${plain.slice(0, 40)}…"` });
    if (r.kind === 'def' && style !== 'defonly' && !stripMarkup(r.term).trim()) out.push({ rowId: r.id, message: `Add a term for: "${plain.slice(0, 40)}…" (or switch to Definition only).` });
    if (r.kind === 'def' && !stripMarkup(r.term).trim() && !(r.highlights ?? []).length && !r.def) out.push({ rowId: r.id, message: `No green words yet: "${plain.slice(0, 40)}…" (they will be auto-picked).` });
    if ((r.kind === 'def' || r.kind === 'p') && nWords(plain) > 150) out.push({ rowId: r.id, message: 'This is over 150 words. Split this?' });
    if (r.kind === 'lesson') {
      const k = normalize(r.text);
      titles.set(k, (titles.get(k) ?? 0) + 1);
    }
  }
  for (const r of rows) if (r.kind === 'lesson' && (titles.get(normalize(r.text)) ?? 0) > 1) out.push({ rowId: r.id, message: `Two lessons are called "${r.text}".` });
  const seen = new Set<string>();
  return out.filter((p) => (seen.has(p.message) ? false : (seen.add(p.message), true)));
}

/** A new pack from rows (Quick Add "Create"). */
export function newPackFromRows(title: string, rows: QRow[], style: 'defonly' | 'termdef' | 'both'): ReviewPack {
  const base: ReviewPack = {
    format: 'reviewpack',
    version: 2,
    id: `${slugify(title) || 'pack'}-${Date.now().toString(36).slice(-4)}`,
    title,
    subject: '',
    created: new Date().toISOString(),
    studyStyle: style,
    lessons: [],
    cards: [],
    images: {},
  };
  return rowsToPack(base, rows).pack;
}

export { headingCount };
