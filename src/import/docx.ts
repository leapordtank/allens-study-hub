// .docx → ReviewPack, reading the make-reviewer house style and generic Word headings.
import JSZip from 'jszip';
import type { Block, Card, Lesson, ReviewPack } from '../types';
import { cardId, slugify } from '../core/ids';
import { stripMarkup } from '../core/markup';
import { boldWordsIn, filterHighlights } from '../core/highlights';

type El = Element;

const kids = (el: El | null | undefined, name?: string): El[] =>
  el ? (Array.from(el.childNodes).filter((n) => n.nodeType === 1 && (!name || (n as El).localName === name)) as El[]) : [];
const kid = (el: El | null | undefined, name: string): El | null => kids(el, name)[0] ?? null;
const desc = (el: El | null | undefined, name: string): El[] => {
  const out: El[] = [];
  const rec = (e: El) => {
    for (const c of kids(e)) {
      if (c.localName === name) out.push(c);
      rec(c);
    }
  };
  if (el) rec(el);
  return out;
};
const attr = (el: El | null | undefined, name: string): string | null => {
  if (!el) return null;
  return el.getAttribute(`w:${name}`) ?? el.getAttribute(name) ?? null;
};
const on = (el: El | null): boolean => {
  if (!el) return false;
  const v = attr(el, 'val');
  return v === null || !['0', 'false', 'off', 'none'].includes(v);
};

interface StyleInfo {
  name: string;
  basedOn?: string;
  b?: boolean;
  sz?: number;
}

interface Ctx {
  styles: Map<string, StyleInfo>;
  defaultSz: number;
  numFmt: Map<string, { fmt: string; text: string }>; // `${numId}:${ilvl}`
  counters: Map<string, number[]>;
  rels: Map<string, string>;
  zip: JSZip;
  images: Record<string, string>;
  imgN: number;
  pending: Promise<void>[];
}

function parseXml(s: string): Document {
  return new DOMParser().parseFromString(s, 'application/xml');
}

function styleChain(ctx: Ctx, id: string | null): StyleInfo[] {
  const out: StyleInfo[] = [];
  let cur = id;
  for (let i = 0; cur && i < 10; i++) {
    const s = ctx.styles.get(cur);
    if (!s) break;
    out.push(s);
    cur = s.basedOn ?? null;
  }
  return out;
}

interface Run {
  text: string;
  b: boolean;
  u: boolean;
  i: boolean;
  sz: number;
  color: string;
}

interface Para {
  el: El;
  style: string; // style name, lower-case
  styleId: string;
  runs: Run[];
  text: string;
  markup: string;
  center: boolean;
  bottomBorder: boolean;
  numId?: string;
  ilvl: number;
  images: { id: string; width: number }[];
  allBold: boolean;
  maxSz: number;
}

function readRuns(p: El, ctx: Ctx, pStyleId: string): Run[] {
  const chain = styleChain(ctx, pStyleId);
  const styleB = chain.find((s) => s.b !== undefined)?.b ?? false;
  const styleSz = chain.find((s) => s.sz !== undefined)?.sz ?? ctx.defaultSz;
  const runs: Run[] = [];
  const visit = (el: El) => {
    for (const c of kids(el)) {
      if (c.localName === 'r') {
        const rPr = kid(c, 'rPr');
        const rChain = styleChain(ctx, attr(kid(rPr, 'rStyle'), 'val'));
        const bEl = kid(rPr, 'b');
        const b = bEl ? on(bEl) : rChain.find((s) => s.b !== undefined)?.b ?? styleB;
        const uEl = kid(rPr, 'u');
        const u = !!uEl && on(uEl);
        const iEl = kid(rPr, 'i');
        const i = !!iEl && on(iEl);
        const szEl = kid(rPr, 'sz');
        const sz = szEl ? Number(attr(szEl, 'val')) || styleSz : rChain.find((s) => s.sz !== undefined)?.sz ?? styleSz;
        const color = (attr(kid(rPr, 'color'), 'val') ?? '').toUpperCase();
        let text = '';
        for (const t of kids(c)) {
          if (t.localName === 't') text += t.textContent ?? '';
          else if (t.localName === 'tab') text += ' ';
          else if (t.localName === 'br' || t.localName === 'cr') text += ' ';
          else if (t.localName === 'noBreakHyphen') text += '-';
        }
        if (text) runs.push({ text, b, u, i, sz, color });
      } else if (['hyperlink', 'smartTag', 'ins', 'sdt', 'sdtContent', 'fldSimple'].includes(c.localName)) visit(c);
    }
  };
  visit(p);
  return runs;
}

function runsToMarkup(runs: Run[]): string {
  // merge adjacent runs with the same formatting, then wrap
  const merged: Run[] = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && last.b === r.b && last.u === r.u && last.i === r.i) last.text += r.text;
    else merged.push({ ...r });
  }
  return merged
    .map((r) => {
      if (!r.text.trim()) return r.text;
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

function readImages(el: El, ctx: Ctx): { id: string; width: number }[] {
  const out: { id: string; width: number }[] = [];
  for (const d of desc(el, 'drawing')) {
    const blip = desc(d, 'blip')[0];
    const rid = blip?.getAttribute('r:embed') ?? blip?.getAttribute('embed');
    const target = rid ? ctx.rels.get(rid) : undefined;
    if (!target) continue;
    const extent = desc(d, 'extent')[0];
    const cx = Number(extent?.getAttribute('cx') ?? 0);
    const width = cx ? Math.round(cx / 9525) : 300;
    const path = target.startsWith('/') ? target.slice(1) : `word/${target.replace(/^\.\//, '')}`;
    const file = ctx.zip.file(path);
    if (!file) continue;
    const id = `img${++ctx.imgN}`;
    const ext = path.split('.').pop()!.toLowerCase();
    const mime = ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : ext === 'svg' ? 'image/svg+xml' : 'image/jpeg';
    ctx.pending.push(
      file.async('base64').then((b64) => {
        ctx.images[id] = `data:${mime};base64,${b64}`;
      }),
    );
    out.push({ id, width });
  }
  return out;
}

function readPara(p: El, ctx: Ctx): Para {
  const pPr = kid(p, 'pPr');
  const styleId = attr(kid(pPr, 'pStyle'), 'val') ?? '';
  const style = (ctx.styles.get(styleId)?.name ?? styleId).toLowerCase().replace(/\s+/g, '');
  const runs = readRuns(p, ctx, styleId);
  const text = runs.map((r) => r.text).join('').replace(/\s+/g, ' ').trim();
  const numPr = kid(pPr, 'numPr');
  const numId = attr(kid(numPr, 'numId'), 'val') ?? undefined;
  const bdr = kid(kid(pPr, 'pBdr'), 'bottom');
  const textRuns = runs.filter((r) => r.text.trim());
  return {
    el: p,
    style,
    styleId: styleId.toLowerCase(),
    runs,
    text,
    markup: runsToMarkup(runs),
    center: attr(kid(pPr, 'jc'), 'val') === 'center',
    bottomBorder: !!bdr && !['none', 'nil'].includes(attr(bdr, 'val') ?? ''),
    numId: numId && numId !== '0' ? numId : undefined,
    ilvl: Number(attr(kid(numPr, 'ilvl'), 'val') ?? 0) || 0,
    images: readImages(p, ctx),
    allBold: textRuns.length > 0 && textRuns.every((r) => r.b),
    maxSz: textRuns.reduce((m, r) => Math.max(m, r.sz), 0),
  };
}

const isStyle = (p: Para, ...names: string[]) => names.some((n) => p.style === n || p.styleId === n);
const isTitle = (p: Para) => isStyle(p, 'title') || (p.center && p.allBold && p.maxSz >= 28);
const isH1 = (p: Para) =>
  !isStyle(p, 'title') && (isStyle(p, 'heading1') || (p.allBold && p.maxSz >= 26) || (p.bottomBorder && p.allBold));

function isH2(p: Para, next: Para | undefined): boolean {
  if (isStyle(p, 'heading2', 'heading3')) return true;
  if (!p.allBold || p.numId) return false;
  if (p.maxSz >= 22 && p.maxSz <= 25) return true;
  return p.text.length <= 90 && !/[.]$/.test(p.text) && !(next && next.allBold && !next.numId);
}

function listPrefix(p: Para, ctx: Ctx): string {
  if (!p.numId) return '';
  const def = ctx.numFmt.get(`${p.numId}:${p.ilvl}`);
  if (!def || def.fmt === 'bullet' || def.fmt === 'none') return '';
  const cnt = ctx.counters.get(p.numId) ?? [];
  cnt[p.ilvl] = (cnt[p.ilvl] ?? 0) + 1;
  for (let k = p.ilvl + 1; k < cnt.length; k++) cnt[k] = 0;
  ctx.counters.set(p.numId, cnt);
  const fmtN = (n: number, fmt: string): string => {
    if (fmt === 'lowerLetter') return String.fromCharCode(96 + ((n - 1) % 26) + 1);
    if (fmt === 'upperLetter') return String.fromCharCode(64 + ((n - 1) % 26) + 1);
    if (fmt === 'lowerRoman' || fmt === 'upperRoman') {
      const r = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'][n - 1] ?? String(n);
      return fmt === 'upperRoman' ? r.toUpperCase() : r;
    }
    return String(n);
  };
  return (
    def.text.replace(/%(\d)/g, (_m, d: string) => {
      const lvl = Number(d) - 1;
      const f = ctx.numFmt.get(`${p.numId}:${lvl}`)?.fmt ?? 'decimal';
      return fmtN(cnt[lvl] || 1, f);
    }) + ' '
  );
}

// ---------- tables ----------

interface Cell {
  el: El;
  fill: string;
  paras: Para[];
  hasImg: boolean;
  hasText: boolean;
}

function cellFill(tc: El): string {
  return (attr(kid(kid(tc, 'tcPr'), 'shd'), 'fill') ?? '').toUpperCase();
}
const shaded = (f: string) => !!f && f !== 'AUTO' && f !== 'FFFFFF';

function borderless(tbl: El): boolean {
  const tblPr = kid(tbl, 'tblPr');
  const borders = kid(tblPr, 'tblBorders');
  if (!borders) return !kid(tblPr, 'tblStyle') || /normal/i.test(attr(kid(tblPr, 'tblStyle'), 'val') ?? '');
  return kids(borders).every((b) => ['none', 'nil'].includes(attr(b, 'val') ?? ''));
}

function convertTable(tbl: El, ctx: Ctx, cards: Card[], lessonId: () => string): Block[] {
  const rowsEl = kids(tbl, 'tr');
  const rows: Cell[][] = rowsEl.map((tr) =>
    kids(tr, 'tc').map((tc) => {
      const paras = desc(tc, 'p').map((p) => readPara(p, ctx));
      return {
        el: tc,
        fill: cellFill(tc),
        paras,
        hasImg: paras.some((p) => p.images.length),
        hasText: paras.some((p) => p.text),
      };
    }),
  );
  if (!rows.length) return [];
  const ncols = Math.max(...rows.map((r) => r.length));
  const headerMarked = !!kid(kid(rowsEl[0], 'trPr'), 'tblHeader');
  const firstRowShaded = rows[0].every((c) => shaded(c.fill)) || headerMarked;

  // side table: borderless 2 columns, images only in column 2
  if (ncols === 2 && borderless(tbl) && rows.every((r) => !r[0]?.hasImg) && rows.some((r) => r[1]?.hasImg) && rows.every((r) => !r[1] || !r[1].hasText)) {
    const out: Block[] = [];
    for (const r of rows) {
      const text = cellBlocks(r[0], ctx);
      const images = (r[1]?.paras ?? []).flatMap((p) => p.images.map((im) => im.id));
      out.push({ type: 'side', text, images });
    }
    return out;
  }
  // defs table: 2 columns, first column all bold, no shaded header
  const col0Bold = rows.every((r) => r[0] && r[0].paras.filter((p) => p.text).length > 0 && r[0].paras.filter((p) => p.text).every((p) => p.allBold));
  if (ncols === 2 && col0Bold && !firstRowShaded && rows.every((r) => r.length === 2)) {
    const items = rows.map((r) => {
      const term = r[0].paras.map((p) => stripMarkup(p.markup)).join(' ').trim();
      const def = cellBlocks(r[1], ctx);
      const prompt = r[1].paras.map((p) => p.text).filter(Boolean).join(' ').trim();
      if (term && prompt) {
        // his Word habit: the term and the sub-terms are bold, so they are the green words (the term first)
        const bold = boldWordsIn(r[1].paras.map((p) => p.markup).join(' '));
        const bare = term.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
        const highlights = filterHighlights([bare || term, ...bold], { term, prompt });
        cards.push({ id: cardId('D', term, prompt), lesson: lessonId(), kind: 'D', term, prompt, ...(highlights.length ? { highlights } : {}) });
      }
      return { term, def };
    });
    return [{ type: 'defs', items }];
  }
  const bodyRows = firstRowShaded ? rows.slice(1) : rows;
  const firstCol = bodyRows.length > 0 && (bodyRows.every((r) => r[0] && shaded(r[0].fill)) || bodyRows.every((r) => r[0] && r[0].paras.filter((p) => p.text).every((p) => p.allBold) && r[0].hasText));
  return [
    {
      type: 'table',
      firstCol,
      head: firstRowShaded ? rows[0].map((c) => cellBlocks(c, ctx)) : [],
      rows: bodyRows.map((r) => r.map((c) => cellBlocks(c, ctx))),
    },
  ];
}

function cellBlocks(cell: Cell | undefined, ctx: Ctx): Block[] {
  if (!cell) return [];
  return parasToBlocks(cell.paras, ctx, false);
}

/** Paragraph sequence → blocks (no lesson splitting). */
function parasToBlocks(paras: Para[], ctx: Ctx, headings: boolean): Block[] {
  const out: Block[] = [];
  paras.forEach((p, idx) => {
    pushPara(out, p, paras[idx + 1], ctx, headings);
  });
  return out;
}

function pushPara(out: Block[], p: Para, next: Para | undefined, ctx: Ctx, headings: boolean): void {
  if (p.text) {
    const first = p.runs.find((r) => r.text.trim());
    if (first?.color === '1F4E9A' && /^\*\s/.test(p.text)) {
      // drop the leading "* " (the renderer adds it back in bold)
      const runs = p.runs.map((r) => ({ ...r }));
      let stripped = false;
      for (const r of runs) {
        if (stripped) break;
        const t = r.text.replace(/^\s*\*?\s*/, '');
        stripped = t.length > 0 || r.text.includes('*');
        r.text = t;
      }
      out.push({ type: 'note', text: runsToMarkup(runs.filter((r) => r.text)) });
    } else if (p.numId) {
      const text = listPrefix(p, ctx) + p.markup;
      const last = out[out.length - 1];
      if (last?.type === 'list') last.items.push({ text, level: Math.min(p.ilvl, 3) });
      else out.push({ type: 'list', items: [{ text, level: Math.min(p.ilvl, 3) }] });
    } else if (headings && isH2(p, next)) {
      out.push({ type: 'h2', text: stripMarkup(p.markup) });
    } else {
      out.push({ type: 'p', text: p.markup });
    }
  }
  for (const im of p.images) out.push({ type: 'image', src: im.id, width: im.width });
}

export interface DocxResult {
  pack: ReviewPack;
  warnings: string[];
}

export async function isDocx(buf: ArrayBuffer): Promise<boolean> {
  try {
    const zip = await JSZip.loadAsync(buf);
    return !!zip.file('word/document.xml');
  } catch {
    return false;
  }
}

export async function importDocx(buf: ArrayBuffer | Uint8Array, fileName: string): Promise<DocxResult> {
  const zip = await JSZip.loadAsync(buf);
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error("This Word file doesn't have any text.");
  const ctx: Ctx = {
    styles: new Map(),
    defaultSz: 22,
    numFmt: new Map(),
    counters: new Map(),
    rels: new Map(),
    zip,
    images: {},
    imgN: 0,
    pending: [],
  };
  const stylesXml = await zip.file('word/styles.xml')?.async('string');
  if (stylesXml) {
    const sd = parseXml(stylesXml);
    const defSz = desc(sd.documentElement, 'rPrDefault').map((r) => desc(r, 'sz')[0])[0];
    if (defSz) ctx.defaultSz = Number(attr(defSz, 'val')) || 22;
    for (const s of desc(sd.documentElement, 'style')) {
      const id = attr(s, 'styleId');
      if (!id) continue;
      const rPr = kid(s, 'rPr');
      const bEl = kid(rPr, 'b');
      const szEl = kid(rPr, 'sz');
      ctx.styles.set(id, {
        name: attr(kid(s, 'name'), 'val') ?? id,
        basedOn: attr(kid(s, 'basedOn'), 'val') ?? undefined,
        b: bEl ? on(bEl) : undefined,
        sz: szEl ? Number(attr(szEl, 'val')) : undefined,
      });
    }
  }
  const numXml = await zip.file('word/numbering.xml')?.async('string');
  if (numXml) {
    const nd = parseXml(numXml);
    const abs = new Map<string, El>();
    for (const a of desc(nd.documentElement, 'abstractNum')) abs.set(attr(a, 'abstractNumId') ?? '', a);
    for (const n of desc(nd.documentElement, 'num')) {
      const numId = attr(n, 'numId') ?? '';
      const a = abs.get(attr(kid(n, 'abstractNumId'), 'val') ?? '');
      for (const lvl of kids(a, 'lvl')) {
        ctx.numFmt.set(`${numId}:${attr(lvl, 'ilvl')}`, {
          fmt: attr(kid(lvl, 'numFmt'), 'val') ?? 'decimal',
          text: attr(kid(lvl, 'lvlText'), 'val') ?? '%1.',
        });
      }
    }
  }
  const relsXml = await zip.file('word/_rels/document.xml.rels')?.async('string');
  if (relsXml) {
    for (const r of desc(parseXml(relsXml).documentElement, 'Relationship')) {
      ctx.rels.set(r.getAttribute('Id') ?? '', r.getAttribute('Target') ?? '');
    }
  }
  const doc = parseXml(await docFile.async('string'));
  const body = desc(doc.documentElement, 'body')[0];
  const baseName = fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Reviewer';

  const lessons: Lesson[] = [];
  const cards: Card[] = [];
  const preamble: Block[] = [];
  let title = '';
  let current: Lesson | null = null;
  const curId = () => current?.id ?? 'L1';
  const target = () => (current ? current.blocks : preamble);

  const items = kids(body).filter((e) => e.localName === 'p' || e.localName === 'tbl' || e.localName === 'sdt');
  const flat: El[] = [];
  for (const e of items) {
    if (e.localName === 'sdt') flat.push(...kids(kid(e, 'sdtContent')).filter((x) => x.localName === 'p' || x.localName === 'tbl'));
    else flat.push(e);
  }
  const paras = new Map<El, Para>();
  for (const e of flat) if (e.localName === 'p') paras.set(e, readPara(e, ctx));

  for (let i = 0; i < flat.length; i++) {
    const e = flat[i];
    if (e.localName === 'tbl') {
      target().push(...convertTable(e, ctx, cards, curId));
      continue;
    }
    const p = paras.get(e)!;
    const nextEl = flat[i + 1];
    const next = nextEl && nextEl.localName === 'p' ? paras.get(nextEl) : undefined;
    if (!p.text && !p.images.length) continue;
    if (!title && !lessons.length && p.text && isTitle(p)) {
      title = p.text;
      continue;
    }
    if (p.text && !p.numId && isH1(p)) {
      current = { id: `L${lessons.length + 1}`, title: p.text, keyTerms: [], blocks: [] };
      lessons.push(current);
      continue;
    }
    const kt = p.text.match(/^key\s*terms?\s*:\s*(.*)$/i);
    if (kt) {
      const terms = kt[1].split(/[·•]/).map((s) => s.trim()).filter(Boolean);
      if (current) current.keyTerms.push(...terms);
      continue;
    }
    pushPara(target(), p, next, ctx, true);
  }
  await Promise.all(ctx.pending);
  const warnings: string[] = [];
  if (!lessons.length) {
    lessons.push({ id: 'L1', title: baseName, keyTerms: [], blocks: preamble });
    warnings.push('No lesson headings found, so the whole document is one lesson.');
  } else if (preamble.length) {
    lessons[0].blocks.unshift(...preamble);
  }
  // de-duplicate card ids
  const seen = new Set<string>();
  const uniq = cards.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
  if (!uniq.length) warnings.push('No definition tables found, so there are no flashcards yet. You can add a Quizlet .tsv later.');
  const packTitle = title || baseName;
  return {
    pack: {
      format: 'reviewpack',
      version: 1,
      id: slugify(packTitle),
      title: packTitle,
      subject: '',
      created: new Date().toISOString(),
      lessons,
      cards: uniq,
      images: ctx.images,
    },
    warnings,
  };
}
