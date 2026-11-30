// Reviewer rendering in the make-reviewer house style, with optional Cover mode (Recite, R9).
import { createContext, Fragment, useContext, useMemo, useState, type ReactElement } from 'react';
import type { Block, Card, CoverSide, Lesson, ReviewPack } from '../../types';
import { Markup } from './Markup';
import { segmentText, defTextOpts, type CoverLevel, type TextOpts } from '../../core/cover';
import { stripMarkup } from '../../core/markup';
import { highlightSegments } from '../../core/highlights';
import { gradeShort } from '../../core/grade';
import { headingCount, lessonDefs, type DefItemRef } from '../../core/blocks';
import { open } from '../../os/wm';
import { useSettings } from './hooks';

export type DefMark = 'got' | 'miss';

interface Ctx {
  images: Record<string, string>;
  cover: boolean;
  revealed: Set<string>;
  reveal: (k: string) => void;
  defRefs: WeakMap<object, DefItemRef>;
  marks: Record<string, DefMark>;
  onMark?: (ref: DefItemRef, got: boolean) => void;
  openImage: (src: string) => void;
  uncover: (k: string) => void;
  side: CoverSide;
  level: 1 | 2 | 3;
  revealAll: boolean;
  cards: Card[];
  greensOf: (c: Card) => string[];
  indentDefs: boolean;
  typeReveal: boolean;
  /** inside a definition: how its text is covered (undefined = the page default; null = shown as it is) */
  defOpts?: TextOpts | null;
  /** green words of the card of the definition being shown: always drawn in green */
  defGreens?: string[];
}
const RC = createContext<Ctx | null>(null);
const useRC = () => useContext(RC)!;

/** Image widths are CSS px at 100%; in em they scale exactly with the reading zoom. */
const natural = new Map<string, number>(); // src key → width / height, so a re-render reserves the space at once

function Img({ id, width, alt, onSize }: { id: string; width?: number; alt?: string; onSize?: (w: number) => void }): ReactElement | null {
  const { images, openImage } = useRC();
  const src = images[id];
  if (!src) return null;
  const key = `${src.length}:${src.slice(-24)}`;
  return (
    <img
      className="rv-img"
      src={src}
      alt={alt ?? ''}
      decoding="sync"
      style={{ ...(width ? { width: `calc(${width} / 16 * 1em)` } : {}), ...(natural.has(key) ? { aspectRatio: String(natural.get(key)) } : {}) }}
      onLoad={(e) => {
        const im = e.currentTarget;
        if (im.naturalHeight) natural.set(key, im.naturalWidth / im.naturalHeight);
        onSize?.(im.naturalWidth);
      }}
      onClick={() => openImage(src)}
      data-testid="rv-img"
    />
  );
}

/** A hidden word: same width as the word, tap to reveal; a revealed one can be tapped to cover it again. */
function Chip({ k, text }: { k: string; text: string }): ReactElement {
  const { revealed, reveal, uncover, revealAll, typeReveal } = useRC();
  const open = revealAll || revealed.has(k);
  if (open)
    return (
      <span
        className="chip is-open"
        role="button"
        tabIndex={0}
        title="Tap to cover again"
        aria-label={`${text}. Tap to cover again`}
        onClick={() => uncover(k)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), uncover(k))}
      >
        {text}
      </span>
    );
  if (typeReveal)
    return (
      <input
        className="chip chip-input"
        data-chip={k}
        size={Math.max(3, text.length)}
        aria-label="Type the hidden word to reveal it (Enter on an empty box shows it)"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(e) => gradeShort(e.target.value, { term: text }).correct && reveal(k)}
        onKeyDown={(e) => e.key === 'Enter' && !e.currentTarget.value && reveal(k)}
      />
    );
  return (
    <button className="chip" aria-label="Hidden word, tap to reveal" data-chip={k} onClick={() => reveal(k)}>
      <span className="chip__txt">{text}</span>
    </button>
  );
}

function CoverText({ text, k, o }: { text: string; k: string; o?: TextOpts | null }): ReactElement {
  const ctx = useRC();
  const opts = o !== undefined ? o : ctx.defOpts !== undefined ? ctx.defOpts : { level: ctx.level as CoverLevel };
  const greens = ctx.defGreens ?? [];
  // green words are always visible as green (outside Cover, and in the parts of a definition that are not covered)
  const plainGreen = () =>
    greens.length && !/\*|__/.test(text) ? (
      <>
        {highlightSegments(stripMarkup(text), greens).map((x, i) => (x.hl ? <mark key={i} className="hl">{x.text}</mark> : <span key={i}>{x.text}</span>))}
      </>
    ) : (
      <Markup text={text} />
    );
  if (ctx.cover && !opts) return <Markup text={text} />; // Cover: green is never shown, only chips
  if (!ctx.cover) return plainGreen();
  const segs = segmentText(text, opts!);
  if (!segs.some((x) => x.hide)) return <Markup text={text} />;
  return (
    <>
      {segs.map((x, i) => (x.hide ? <Chip key={i} k={`${k}~${i}`} text={x.text} /> : <span key={i}>{x.text}</span>))}
    </>
  );
}

function SideFigs({ ids }: { ids: string[] }): ReactElement {
  const [wide, setWide] = useState(false);
  return (
    <div className={`rv-side__figs${wide ? ' is-wide' : ''}`}>
      {ids.map((id, i) => (
        <Img key={i} id={id} onSize={(w) => w >= 300 && setWide(true)} />
      ))}
    </div>
  );
}

function Blocks({ blocks, keyPrefix, anchor }: { blocks: Block[]; keyPrefix: string; anchor?: string }): ReactElement {
  const indent = useRC().indentDefs;
  return (
    <>
      {blocks.map((b, i) => {
        const prev = blocks[i - 1];
        const count = prev?.type === 'h2' ? headingCount(prev.text) : null;
        const raw = b.exclude?.includes('recite') ? <NoCover key={i} b={b} k={`${keyPrefix}.${i}`} counted={count} /> : <BlockView key={i} b={b} k={`${keyPrefix}.${i}`} counted={count} />;
        const v = indent && b.type === 'defs' && prev?.type === 'h2' ? <div key={i} className="rv-indent">{raw}</div> : raw;
        return anchor ? (
          <div key={i} id={`blk-${anchor}-${i}`} className="rv-anchor">
            {v}
          </div>
        ) : (
          v
        );
      })}
    </>
  );
}

/** A block left out of Recite in Pack Studio: shown normally, never covered. */
function NoCover({ b, k, counted }: { b: Block; k: string; counted: number | null }): ReactElement {
  const ctx = useRC();
  return (
    <RC.Provider value={{ ...ctx, cover: false }}>
      <BlockView b={b} k={k} counted={counted} />
    </RC.Provider>
  );
}

function CountedList({ items, k, count }: { items: { text: string; level: number }[]; k: string; count: number }): ReactElement {
  const { revealed, reveal } = useRC();
  const shown = items.filter((_, i) => revealed.has(`${k}#${i}`)).length;
  return (
    <>
      <ul className="rv-list">
        {items.map((it, i) =>
          revealed.has(`${k}#${i}`) ? (
            <ListItem key={i} it={it} k={`${k}#${i}`} />
          ) : null,
        )}
      </ul>
      {shown < items.length && (
        <button className="cover" onClick={() => reveal(`${k}#${shown}`)}>
          Recall item {shown + 1} of {Math.max(count, items.length)} in your head, then tap to reveal next
        </button>
      )}
    </>
  );
}

function ListItem({ it, k }: { it: { text: string; level: number }; k: string }): ReactElement {
  const numbered = /^([0-9]+|[a-zA-Z]|[ivxIVX]+)[.)]\s/.test(it.text);
  return (
    <li className={`lvl${Math.min(it.level, 2)}${numbered ? ' numbered' : ''}`}>
      <CoverText text={it.text} k={k} />
    </li>
  );
}

function DefRow({ item, k }: { item: { term: string; def: Block[]; exclude?: string[] }; k: string }): ReactElement {
  const ctx = useRC();
  const { cover, revealed, reveal, defRefs, marks, onMark, side, level, revealAll } = ctx;
  const ref = defRefs.get(item);
  const key = ref?.key ?? k;
  const off = !!item.exclude?.includes('recite');
  const card = ref?.cardId ? ctx.cards.find((c) => c.id === ref.cardId) : undefined;
  const termless = !stripMarkup(item.term).trim();
  const termHidden = cover && !off && !termless && (side === 'terms' || side === 'both') && !revealAll && !revealed.has(`${key}:t`);
  const defHidden = cover && !off && (side === 'defs' || side === 'both') && !revealAll && !revealed.has(key);
  const mark = marks[key];
  const opts = off ? null : defTextOpts(side, level, item.term, card, card ? ctx.greensOf(card) : []);
  return (
    <div className="rv-def">
      <div className="rv-def__term">
        {termHidden ? (
          <button className="cover" onClick={() => reveal(`${key}:t`)} aria-label="Recall the term, then tap to reveal it" data-testid="cover-term">
            Recall the term, then tap
          </button>
        ) : (
          <Markup text={item.term} />
        )}
      </div>
      <div className="rv-def__def" data-def-term={stripMarkup(item.term)} data-def-card={ref?.cardId ?? ''} data-def-text={stripMarkup(item.def.map((x) => ('text' in x && typeof x.text === 'string' ? x.text : '')).join(' '))}>
        {defHidden ? (
          <button className="cover" onClick={() => reveal(key)} aria-label={`Reveal definition of ${item.term}`}>
            tap to reveal
          </button>
        ) : (
          <>
            <RC.Provider value={{ ...ctx, defOpts: opts, defGreens: card ? ctx.greensOf(card) : [] }}>
              <Blocks blocks={item.def} keyPrefix={`${key}d`} />
            </RC.Provider>
            {cover && ref && !off && (
              <div className="gotmiss">
                {mark ? (
                  <span className={mark === 'got' ? 'mark-got' : 'mark-miss'}>{mark === 'got' ? '✓ Got it' : '✗ Missed'}</span>
                ) : (
                  <>
                    <button className="btn btn--small" onClick={() => onMark?.(ref, true)}>
                      Got it
                    </button>
                    <button className="btn btn--small" onClick={() => onMark?.(ref, false)}>
                      Missed
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function TableView({ b, k }: { b: Extract<Block, { type: 'table' }>; k: string }): ReactElement {
  const { cover, revealed, reveal, revealAll: ctxAll } = useRC();
  // columns chosen in Pack Studio start covered
  const { side } = useRC();
  const [coveredCols, setCovered] = useState<Set<number>>(new Set(b.cover ?? (b.firstCol && side === 'terms' ? [0] : [])));
  const ncols = Math.max(b.head.length, ...b.rows.map((r) => r.length), 0);
  const toggle = (c: number) => {
    if (!cover) return;
    const s = new Set(coveredCols);
    if (s.has(c)) s.delete(c);
    else s.add(c);
    setCovered(s);
  };
  const headCells = b.head.length ? b.head : null;
  return (
    <div className="rv-tablewrap">
      <table className="rv-table">
        {headCells ? (
          <thead>
            <tr>
              {headCells.map((c, i) => (
                <th
                  key={i}
                  className={coveredCols.has(i) ? 'is-covering' : undefined}
                  onClick={() => toggle(i)}
                  title={cover ? 'Tap to cover this column' : undefined}
                >
                  <Blocks blocks={c} keyPrefix={`${k}h${i}`} />
                </th>
              ))}
            </tr>
          </thead>
        ) : (
          cover && (
            <thead>
              <tr>
                {Array.from({ length: ncols }, (_, i) => (
                  <th key={i} className={coveredCols.has(i) ? 'is-covering' : undefined} onClick={() => toggle(i)}>
                    Column {i + 1}
                  </th>
                ))}
              </tr>
            </thead>
          )
        )}
        <tbody>
          {b.rows.map((r, ri) => (
            <tr key={ri}>
              {r.map((c, ci) => {
                const ck = `${k}r${ri}c${ci}`;
                const hidden = cover && coveredCols.has(ci) && !revealed.has(ck) && !ctxAll;
                return (
                  <td key={ci} className={b.firstCol && ci === 0 ? 'first' : undefined}>
                    {hidden ? (
                      <button className="cover" onClick={() => reveal(ck)}>
                        tap to reveal
                      </button>
                    ) : (
                      <Blocks blocks={c} keyPrefix={ck} />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BlockView({ b, k, counted }: { b: Block; k: string; counted: number | null }): ReactElement | null {
  const { cover } = useRC();
  switch (b.type) {
    case 'h2':
      return <h3 className="rv-h2">{b.text}</h3>;
    case 'p':
      return (
        <p>
          <CoverText text={b.text} k={k} />
        </p>
      );
    case 'note':
      return (
        <p className="rv-note">
          <strong>* </strong>
          <CoverText text={b.text} k={k} />
        </p>
      );
    case 'list':
      if (cover && (counted || b.count)) return <CountedList items={b.items} k={k} count={counted ?? b.items.filter((i) => i.level === 0).length} />;
      return (
        <ul className="rv-list">
          {b.items.map((it, i) => (
            <ListItem key={i} it={it} k={`${k}.${i}`} />
          ))}
        </ul>
      );
    case 'defs':
      return (
        <div className="rv-defs">
          {b.items.map((it, i) => (
            <DefRow key={i} item={it} k={`${k}.${i}`} />
          ))}
        </div>
      );
    case 'table':
      return <TableView b={b} k={k} />;
    case 'image':
      return (
        <figure className="rv-fig">
          <Img id={b.src} width={b.width} alt={b.alt ?? b.caption} />
          {b.caption && <figcaption>{b.caption}</figcaption>}
        </figure>
      );
    case 'side':
      return (
        <div className="rv-side">
          <div>
            <Blocks blocks={b.text} keyPrefix={`${k}t`} />
          </div>
          <SideFigs ids={b.images} />
        </div>
      );
    case 'row':
      return (
        <div className="rv-row">
          {b.cols.map((c, i) => (
            <div key={i}>
              <Blocks blocks={c} keyPrefix={`${k}c${i}`} />
            </div>
          ))}
        </div>
      );
    default: {
      const t = (b as { text?: unknown }).text;
      return typeof t === 'string' ? <p>{t}</p> : null;
    }
  }
}

export interface ReviewerProps {
  pack: ReviewPack;
  lessons: Lesson[];
  cover?: boolean;
  marks?: Record<string, DefMark>;
  onMark?: (lesson: Lesson, ref: DefItemRef, got: boolean) => void;
  revealed?: Set<string>;
  onReveal?: (key: string) => void;
  onUncover?: (key: string) => void;
  side?: CoverSide;
  level?: 1 | 2 | 3;
  revealAll?: boolean;
  /** green words per card (his Card Editor edits first); defaults to the cards' own */
  greensOf?: (c: Card) => string[];
}

export function Reviewer({ pack, lessons, cover = false, marks = {}, onMark, revealed: rev, onReveal, onUncover, side = 'terms', level = 1, revealAll = false, greensOf }: ReviewerProps): ReactElement {
  const [own, setOwn] = useState<Set<string>>(new Set());
  const revealed = rev ?? own;
  const { defRefs, lessonOf } = useMemo(() => {
    const m = new WeakMap<object, DefItemRef>();
    const lo = new Map<string, Lesson>();
    for (const l of lessons) {
      const refs = lessonDefs(l, pack.cards as Card[]);
      // lessonDefs walks in the same depth-first order used for rendering
      let n = 0;
      const visit = (blocks: Block[]) => {
        for (const b of blocks) {
          if (b.type === 'defs') {
            for (const it of b.items) {
              const r = refs[n++];
              if (r) {
                m.set(it, r);
                lo.set(r.key, l);
              }
            }
            for (const it of b.items) visit(it.def ?? []);
          } else if (b.type === 'side') visit(b.text ?? []);
          else if (b.type === 'row') (b.cols ?? []).forEach(visit);
        }
      };
      visit(l.blocks);
    }
    return { defRefs: m, lessonOf: lo };
  }, [pack, lessons]);
  const ctx: Ctx = {
    images: pack.images,
    cover,
    revealed,
    reveal: (k) => (onReveal ? onReveal(k) : setOwn((s) => new Set(s).add(k))),
    uncover: (k) => (onUncover ? onUncover(k) : setOwn((s) => (s.delete(k), new Set(s)))),
    side,
    level,
    revealAll,
    cards: pack.cards as Card[],
    greensOf: greensOf ?? ((c) => c.highlights ?? []),
    indentDefs: useSettings().indentDefs,
    typeReveal: useSettings().coverType,
    defRefs,
    marks,
    onMark: (ref, got) => {
      const l = lessonOf.get(ref.key);
      if (l) onMark?.(l, ref, got);
    },
    openImage: (src) => open('image', { src }),
  };
  return (
    <RC.Provider value={ctx}>
      <div className={`rv${cover ? ' cover-mode' : ''}`}>
        {lessons.map((l) => (
          <Fragment key={l.id}>
            <h2 className="rv-h1" id={`lesson-${l.id}`}>
              {l.title}
            </h2>
            {l.keyTerms.length > 0 && (
              <p className="rv-keyterms">
                <strong>Key terms:</strong> {l.keyTerms.join(' · ')}
              </p>
            )}
            <Blocks blocks={l.blocks} keyPrefix={l.id} anchor={l.id} />
          </Fragment>
        ))}
      </div>
    </RC.Provider>
  );
}
