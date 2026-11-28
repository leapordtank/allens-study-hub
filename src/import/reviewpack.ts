// Validate (and lightly repair) a .reviewpack.json with a hand-written type guard.
import type { Block, Card, Lesson, ReviewPack } from '../types';
import { cardId, slugify } from '../core/ids';

export type PackResult = { ok: true; pack: ReviewPack; warnings: string[] } | { ok: false; error: string; newer?: boolean };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : d);

export function looksLikeReviewPack(v: unknown): boolean {
  return isObj(v) && v.format === 'reviewpack';
}

function cleanBlocks(v: unknown, warnings: string[]): Block[] {
  if (!Array.isArray(v)) return [];
  return v.filter((b) => isObj(b) && typeof b.type === 'string').map((b) => cleanBlock(b as Record<string, unknown>, warnings));
}

function cleanBlock(b: Record<string, unknown>, w: string[]): Block {
  switch (b.type) {
    case 'h2':
    case 'p':
    case 'note':
      return { type: b.type, text: str(b.text) } as Block;
    case 'list':
      return {
        type: 'list',
        items: (Array.isArray(b.items) ? b.items : []).map((i) =>
          isObj(i) ? { text: str(i.text), level: Number(i.level) || 0 } : { text: str(i), level: 0 },
        ),
      };
    case 'defs':
      return {
        type: 'defs',
        items: (Array.isArray(b.items) ? b.items : []).filter(isObj).map((i) => ({ term: str(i.term), def: cleanBlocks(i.def, w) })),
      };
    case 'table': {
      const cell = (c: unknown) => cleanBlocks(c, w);
      return {
        type: 'table',
        firstCol: !!b.firstCol,
        head: (Array.isArray(b.head) ? b.head : []).map(cell),
        rows: (Array.isArray(b.rows) ? b.rows : []).map((r) => (Array.isArray(r) ? r.map(cell) : [])),
      };
    }
    case 'image':
      return { type: 'image', src: str(b.src), width: Number(b.width) || 0 };
    case 'side':
      return { type: 'side', text: cleanBlocks(b.text, w), images: (Array.isArray(b.images) ? b.images : []).map((x) => str(x)) };
    case 'row':
      return { type: 'row', cols: (Array.isArray(b.cols) ? b.cols : []).map((c) => cleanBlocks(c, w)) };
    default:
      // unknown block: keep it; the renderer shows any `text` as plain text
      return b as unknown as Block;
  }
}

export function validateReviewPack(v: unknown): PackResult {
  if (!isObj(v) || v.format !== 'reviewpack') return { ok: false, error: "This isn't a review pack file." };
  const version = Number(v.version);
  if (version > 1)
    return { ok: false, newer: true, error: 'This pack was made by a newer make-reviewer. Update Study Hub (reload the app while online) and try again.' };
  const warnings: string[] = [];
  const lessonsIn = Array.isArray(v.lessons) ? v.lessons.filter(isObj) : [];
  if (!lessonsIn.length) return { ok: false, error: 'This pack has no lessons.' };
  const lessons: Lesson[] = lessonsIn.map((l, i) => ({
    id: str(l.id) || `L${i + 1}`,
    title: str(l.title) || `Lesson ${i + 1}`,
    keyTerms: Array.isArray(l.keyTerms) ? l.keyTerms.map((k) => str(k)).filter(Boolean) : [],
    blocks: cleanBlocks(l.blocks, warnings),
  }));
  const lessonIds = new Set(lessons.map((l) => l.id));
  const seen = new Set<string>();
  const cards: Card[] = [];
  let dropped = 0;
  for (const c of Array.isArray(v.cards) ? v.cards : []) {
    if (!isObj(c)) continue;
    const term = str(c.term).trim();
    const prompt = str(c.prompt).trim();
    if (!term || !prompt) {
      dropped++;
      continue;
    }
    const kind = c.kind === 'Q' ? 'Q' : 'D';
    let id = str(c.id) || cardId(kind, term, prompt);
    if (seen.has(id)) id = cardId(kind, term, prompt + '#' + cards.length);
    seen.add(id);
    let lesson = str(c.lesson);
    if (!lessonIds.has(lesson)) lesson = lessons[0].id;
    const alts = Array.isArray(c.alts) ? c.alts.map((a) => str(a)).filter(Boolean) : undefined;
    cards.push({ id, lesson, kind, term, prompt, ...(alts && alts.length ? { alts } : {}) });
  }
  if (dropped) warnings.push(`${dropped} card${dropped === 1 ? '' : 's'} had no term or prompt and were skipped.`);
  const images: Record<string, string> = {};
  if (isObj(v.images)) for (const [k, val] of Object.entries(v.images)) if (typeof val === 'string') images[k] = val;
  const title = str(v.title) || 'Untitled reviewer';
  const pack: ReviewPack = {
    format: 'reviewpack',
    version: 1,
    id: str(v.id) || slugify(title),
    title,
    subject: str(v.subject),
    created: str(v.created) || new Date().toISOString(),
    lessons,
    cards,
    images,
  };
  if (!cards.length) warnings.push('This pack has no flashcards. You can still read and recite it.');
  return { ok: true, pack, warnings };
}
