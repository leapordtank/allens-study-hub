// Pack Studio helpers: blank packs, pasted text/HTML → blocks, "make cards", live checks, TSV export.
import type { Block, Card, Lesson, ReviewPack } from '../types';
import { cardId, slugify } from '../core/ids';
import { blocksText, headingCount, linkCard } from '../core/blocks';
import { stripMarkup } from '../core/markup';
import { blankAll, boldWordsIn, defaultHighlights, filterHighlights, containsPhrase } from '../core/highlights';
import { normalize } from '../core/normalize';
import { domRuns, runsToMarkup } from './markupHtml';
import { promptFor } from '../core/questions';
import { leaks } from '../core/audit';

export function blankPack(title = 'New pack'): ReviewPack {
  return {
    format: 'reviewpack',
    version: 1,
    id: slugify(title) + '-' + Date.now().toString(36).slice(-4),
    title,
    subject: '',
    created: new Date().toISOString(),
    lessons: [{ id: 'L1', title: 'Lesson 1', keyTerms: [], blocks: [{ type: 'p', text: '' }] }],
    cards: [],
    images: {},
  };
}

export function nextLessonId(pack: ReviewPack): string {
  const used = new Set(pack.lessons.map((l) => l.id));
  for (let n = pack.lessons.length + 1; ; n++) if (!used.has(`L${n}`)) return `L${n}`;
}

// ---------- pasted rich text (from Word / Google Docs) ----------

const DEF_LINE = /^\*\*(.+?)\*\*\s*[:–—-]\s*(.+)$/;

function pushPara(blocks: Block[], markup: string): void {
  const m = markup.match(DEF_LINE);
  if (m) {
    const term = stripMarkup(m[1]).replace(/[:\s]+$/, '');
    const item = { term, def: [{ type: 'p', text: m[2].trim() } as Block] };
    const last = blocks[blocks.length - 1];
    if (last?.type === 'defs') last.items.push(item);
    else blocks.push({ type: 'defs', items: [item] });
  } else if (markup.trim()) blocks.push({ type: 'p', text: markup });
}

/** Converts HTML from the clipboard: headings → lessons/h2, bold-term + colon/dash lines → defs,
 *  lists → list, tables → table, images (data: URLs) → image. */
export function htmlToPack(html: string, title = 'Pasted reviewer'): { pack: ReviewPack; warnings: string[] } {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const pack = blankPack(title);
  pack.lessons = [];
  const warnings: string[] = [];
  let lesson: Lesson | null = null;
  let imgN = 0;
  const cur = () => {
    if (!lesson) {
      lesson = { id: nextLessonId(pack), title: title, keyTerms: [], blocks: [] };
      pack.lessons.push(lesson);
    }
    return lesson;
  };
  const listItems = (el: Element, level: number, out: { text: string; level: number }[], numbered: boolean) => {
    let n = 0;
    for (const li of Array.from(el.children)) {
      if (li.tagName !== 'LI') continue;
      n++;
      const clone = li.cloneNode(true) as Element;
      clone.querySelectorAll('ul,ol').forEach((x) => x.remove());
      const text = runsToMarkup(domRuns(clone));
      if (text) out.push({ text: numbered && level === 0 ? `${n}. ${text}` : text, level: Math.min(level, 2) });
      for (const sub of Array.from(li.children)) if (sub.tagName === 'UL' || sub.tagName === 'OL') listItems(sub, level + 1, out, sub.tagName === 'OL');
    }
  };
  const cellBlocks = (td: Element): Block[] => {
    const t = runsToMarkup(domRuns(td));
    return t ? [{ type: 'p', text: t }] : [];
  };
  const visit = (el: Element) => {
    const tag = el.tagName;
    if (tag === 'H1' || tag === 'TITLE') {
      const t = (el.textContent ?? '').trim();
      if (!t) return;
      lesson = { id: nextLessonId(pack), title: t, keyTerms: [], blocks: [] };
      pack.lessons.push(lesson);
    } else if (/^H[2-6]$/.test(tag)) {
      const t = (el.textContent ?? '').trim();
      if (t) cur().blocks.push({ type: 'h2', text: t });
    } else if (tag === 'UL' || tag === 'OL') {
      const items: { text: string; level: number }[] = [];
      listItems(el, 0, items, tag === 'OL');
      if (items.length) cur().blocks.push({ type: 'list', items });
    } else if (tag === 'TABLE') {
      const rows = Array.from(el.querySelectorAll('tr'));
      if (!rows.length) return;
      const hasTh = rows[0].querySelector('th') !== null;
      const toCells = (tr: Element) => Array.from(tr.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH').map(cellBlocks);
      const body = (hasTh ? rows.slice(1) : rows).map(toCells);
      cur().blocks.push({ type: 'table', firstCol: false, head: hasTh ? toCells(rows[0]) : [], rows: body });
    } else if (tag === 'IMG') {
      const src = el.getAttribute('src') ?? '';
      if (src.startsWith('data:image/')) {
        const id = `img${++imgN}`;
        pack.images[id] = src;
        cur().blocks.push({ type: 'image', src: id, width: Number(el.getAttribute('width')) || 300 });
      } else warnings.push('An image that links to the internet was skipped (only pasted images can be kept offline).');
    } else if (tag === 'P' || tag === 'DIV' && !el.querySelector('p,div,ul,ol,table,h1,h2,h3,h4')) {
      el.querySelectorAll('img').forEach(visit);
      pushPara(cur().blocks, runsToMarkup(domRuns(el)));
    } else {
      for (const c of Array.from(el.children)) visit(c);
      if (!el.children.length && el.textContent?.trim()) pushPara(cur().blocks, el.textContent.trim());
    }
  };
  for (const c of Array.from(doc.body.children)) visit(c);
  if (!pack.lessons.length) cur();
  pack.lessons = pack.lessons.filter((l) => l.blocks.length || pack.lessons.length === 1);
  pack.cards = pack.lessons.flatMap((l) => makeCards(pack, l.id));
  return { pack, warnings };
}

/** Plain text: "Term: definition" → defs, "- item" / "1. item" → list, short title-like lines → h2. */
export function textToPack(text: string, title = 'Pasted reviewer'): { pack: ReviewPack; warnings: string[] } {
  const html = text
    .replace(/\r/g, '')
    .split(/\n/)
    .map((line) => {
      const t = line.trim();
      if (!t) return '';
      const esc = t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      if (/^(lesson|aralin|chapter|kabanata)\b/i.test(t)) return `<h1>${esc}</h1>`;
      const bullet = t.match(/^([-•*]|\d+[.)])\s+(.*)$/);
      if (bullet) return `<ul><li>${bullet[1].match(/\d/) ? bullet[1] + ' ' : ''}${bullet[2].replace(/&/g, '&amp;').replace(/</g, '&lt;')}</li></ul>`;
      const def = t.match(/^([^:–—]{2,60})\s*[:–—]\s+(.+)$/);
      if (def) return `<p><b>${def[1].trim()}</b>: ${def[2]}</p>`;
      if (t.length <= 60 && !/[.?!]$/.test(t) && (t === t.toUpperCase() || /\(\d+\):?$/.test(t))) return `<h2>${esc}</h2>`;
      return `<p>${esc}</p>`;
    })
    .join('')
    .replace(/<\/ul><ul>/g, '');
  return htmlToPack(`<body>${html}</body>`, title);
}

// ---------- make cards ----------

function defMarkup(def: Block[]): string {
  return def.map((b) => ('text' in b && typeof b.text === 'string' ? b.text : '')).join(' ');
}

/** One D card per defs row (prompt = definition text, highlights = its bold phrases, else the term),
 *  plus, on request, cloze cards from bold phrases in paragraphs. Never duplicates linked cards. */
export function makeCards(pack: ReviewPack, lessonId: string, opts: { cloze?: boolean } = {}): Card[] {
  const lesson = pack.lessons.find((l) => l.id === lessonId);
  if (!lesson) return [];
  const existing = pack.cards.filter((c) => c.lesson === lessonId);
  const out: Card[] = [];
  const have = (c: Card) => [...existing, ...out].some((x) => x.id === c.id || (normalize(stripMarkup(x.term)) === normalize(stripMarkup(c.term)) && normalize(stripMarkup(x.prompt)) === normalize(stripMarkup(c.prompt))));
  const walk = (blocks: Block[]) => {
    for (const b of blocks) {
      if (b.type === 'defs')
        for (const it of b.items) {
          const prompt = blocksText(it.def).trim();
          const term = stripMarkup(it.term).trim();
          if (!term || !prompt) continue;
          if (linkCard(term, prompt, existing)) continue; // already has a card
          const c: Card = { id: cardId('D', term, prompt), lesson: lessonId, kind: 'D', term, prompt };
          const bold = filterHighlights(boldWordsIn(defMarkup(it.def)), c);
          c.highlights = bold.length ? bold : defaultHighlights(c);
          if (!c.highlights.length) delete c.highlights;
          if (!have(c)) out.push(c);
        }
      if (opts.cloze && b.type === 'p')
        for (const phrase of boldWordsIn(b.text)) {
          const prompt = stripMarkup(b.text).trim();
          if (phrase.split(/\s+/).length > 4 || prompt.length < 20) continue;
          const c: Card = { id: cardId('D', phrase, prompt), lesson: lessonId, kind: 'D', term: phrase, prompt, highlights: [phrase] };
          if (!have(c)) out.push(c);
        }
      if (b.type === 'side') walk(b.text);
      if (b.type === 'row') b.cols.forEach(walk);
    }
  };
  walk(lesson.blocks);
  return out;
}

// ---------- live checks (same rules as make-reviewer's pack.py) ----------

export interface Problem {
  kind: 'def-no-card' | 'answer-visible' | 'q-no-question-mark' | 'few-cards' | 'no-key-terms' | 'highlight-missing';
  message: string;
  lessonId: string;
  cardId?: string;
  blockIndex?: number;
}

export function runChecks(pack: ReviewPack): Problem[] {
  const out: Problem[] = [];
  for (const l of pack.lessons) {
    const cards = pack.cards.filter((c) => c.lesson === l.id);
    if (!l.keyTerms.length) out.push({ kind: 'no-key-terms', lessonId: l.id, message: `${l.title}: no key terms (Blurt will use the card answers instead).` });
    if (cards.length < 4) out.push({ kind: 'few-cards', lessonId: l.id, message: `${l.title}: only ${cards.length} card${cards.length === 1 ? '' : 's'} (4 or more give better multiple-choice options).` });
    l.blocks.forEach((b, i) => {
      if (b.type !== 'defs') return;
      for (const it of b.items) {
        if (!linkCard(it.term, blocksText(it.def), cards))
          out.push({ kind: 'def-no-card', lessonId: l.id, blockIndex: i, message: `"${stripMarkup(it.term)}" has no card yet.` });
      }
    });
    for (const c of cards) {
      if (c.kind === 'Q' && !stripMarkup(c.prompt).trim().endsWith('?')) out.push({ kind: 'q-no-question-mark', lessonId: l.id, cardId: c.id, message: `Question card "${stripMarkup(c.term)}": the prompt should end with "?".` });
      const visible = promptFor(c, 'term').prompt;
      if (leaks([visible], [{ answer: stripMarkup(c.term), alts: c.alts }]).length)
        out.push({ kind: 'answer-visible', lessonId: l.id, cardId: c.id, message: `"${stripMarkup(c.term)}": the answer is visible in the prompt.` });
      for (const h of c.highlights ?? [])
        if (!containsPhrase(stripMarkup(c.term), h) && !containsPhrase(stripMarkup(c.prompt), h))
          out.push({ kind: 'highlight-missing', lessonId: l.id, cardId: c.id, message: `"${stripMarkup(c.term)}": green word "${h}" isn't in the text.` });
    }
  }
  return out;
}

// ---------- recite: count lists ----------

/** Mark a list as a "count list": add or update "(N)" at the end of the heading right above it. */
export function setCountList(blocks: Block[], listIndex: number, on: boolean): Block[] {
  const list = blocks[listIndex];
  if (list?.type !== 'list') return blocks;
  const next = [...blocks];
  const n = list.items.filter((i) => i.level === 0).length;
  next[listIndex] = { ...list, count: on || undefined };
  const prev = next[listIndex - 1];
  if (prev?.type === 'h2') {
    const base = prev.text.replace(/\s*\(\d+\)\s*:?\s*$/, '');
    next[listIndex - 1] = { ...prev, text: on ? `${base} (${n})` : base };
  } else if (on) next.splice(listIndex, 0, { type: 'h2', text: `Tandaan (${n})` });
  return next;
}

export const isCountList = (blocks: Block[], i: number): boolean => {
  const b = blocks[i];
  const prev = blocks[i - 1];
  return b?.type === 'list' && (!!b.count || (prev?.type === 'h2' && headingCount(prev.text) !== null));
};

// ---------- Quizlet export ----------

/** term ⇥ prompt, one card per line; cloze answers inside the prompt become _____. */
export function packToTsv(pack: ReviewPack): string {
  const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ').trim();
  return (
    pack.cards
      .map((c) => {
        const term = stripMarkup(c.term);
        const prompt = blankAll(stripMarkup(c.prompt), [{ answer: term, alts: c.alts }], '_____');
        return `${clean(term)}\t${clean(prompt)}`;
      })
      .join('\n') + '\n'
  );
}
