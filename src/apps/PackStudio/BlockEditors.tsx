// Edit any block type in place, shown roughly as it will look in the reviewer.
import type { ReactElement } from 'react';
import type { Block, DefItem, ReviewPack, StudyMode } from '../../types';
import { RichText } from './RichText';
import { compressImage } from './image';

export type Upd = (b: Block) => void;

const p = (text: string): Block => ({ type: 'p', text });
const firstText = (blocks: Block[]): string => blocks.map((b) => ('text' in b && typeof b.text === 'string' ? b.text : '')).filter(Boolean).join(' ');

export const MODES: [StudyMode, string][] = [
  ['learn', 'Learn cards'],
  ['blurt', 'Blurt facts'],
  ['recite', 'Recite/Cover'],
];

/** The three mode toggles (Learn / Blurt / Recite) stored as `exclude`. */
export function ModeToggles({ target, onChange, compact }: { target: { exclude?: StudyMode[] }; onChange: (ex: StudyMode[] | undefined) => void; compact?: boolean }): ReactElement {
  const ex = target.exclude ?? [];
  return (
    <span className="row" style={{ gap: compact ? 4 : 8 }} role="group" aria-label="Include in">
      {MODES.map(([m, label]) => (
        <label key={m} className="check" title={`Include in ${label}`}>
          <input
            type="checkbox"
            checked={!ex.includes(m)}
            onChange={(e) => {
              const next = e.target.checked ? ex.filter((x) => x !== m) : [...ex, m];
              onChange(next.length ? next : undefined);
            }}
            data-testid={`mode-${m}`}
          />
          {compact ? label.split(' ')[0] : label}
        </label>
      ))}
    </span>
  );
}

export function BlockEditor({
  block,
  pack,
  update,
  onFocusRow,
  setImage,
}: {
  block: Block;
  pack: ReviewPack;
  update: Upd;
  onFocusRow?: (row: number) => void;
  setImage: (id: string, dataUrl: string) => void;
}): ReactElement {
  switch (block.type) {
    case 'h2':
      return <input className="field field--read" style={{ width: '100%', fontWeight: 700 }} value={block.text} onChange={(e) => update({ ...block, text: e.target.value })} aria-label="Heading" data-testid="edit-h2" />;
    case 'p':
      return <RichText value={block.text} onChange={(t) => update({ ...block, text: t })} label="Paragraph" single={false} testId="edit-p" />;
    case 'note':
      return (
        <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          <strong style={{ color: 'var(--note)' }}>*</strong>
          <div className="grow">
            <RichText value={block.text} onChange={(t) => update({ ...block, text: t })} label="Note" className="rv-note" testId="edit-note" />
          </div>
        </div>
      );
    case 'list':
      return (
        <div className="stack">
          {block.items.map((it, i) => (
            <div key={i} className="row" style={{ flexWrap: 'nowrap', paddingLeft: it.level * 22 }}>
              <span aria-hidden>{it.level ? '◦' : '•'}</span>
              <div className="grow">
                <RichText value={it.text} onChange={(t) => update({ ...block, items: block.items.map((x, k) => (k === i ? { ...x, text: t } : x)) })} label={`List item ${i + 1}`} />
              </div>
              <button className="btn btn--small" aria-label="Indent less" disabled={!it.level} onClick={() => update({ ...block, items: block.items.map((x, k) => (k === i ? { ...x, level: Math.max(0, x.level - 1) } : x)) })}>
                ←
              </button>
              <button className="btn btn--small" aria-label="Indent more" disabled={it.level >= 2} onClick={() => update({ ...block, items: block.items.map((x, k) => (k === i ? { ...x, level: Math.min(2, x.level + 1) } : x)) })}>
                →
              </button>
              <button className="btn btn--small" aria-label="Remove item" onClick={() => update({ ...block, items: block.items.filter((_, k) => k !== i) })}>
                ×
              </button>
            </div>
          ))}
          <button className="btn btn--small" onClick={() => update({ ...block, items: [...block.items, { text: '', level: 0 }] })}>
            + Item
          </button>
        </div>
      );
    case 'defs':
      return (
        <div className="stack">
          {block.items.map((it, i) => (
            <DefRowEditor
              key={i}
              item={it}
              onFocus={() => onFocusRow?.(i)}
              onChange={(next) => update({ ...block, items: block.items.map((x, k) => (k === i ? next : x)) })}
              onRemove={() => update({ ...block, items: block.items.filter((_, k) => k !== i) })}
            />
          ))}
          <button className="btn btn--small" onClick={() => update({ ...block, items: [...block.items, { term: '', def: [p('')] }] })} data-testid="add-def-row">
            + Definition
          </button>
        </div>
      );
    case 'table': {
      const cols = Math.max(block.head.length, ...block.rows.map((r) => r.length), 1);
      const setCell = (ri: number, ci: number, t: string) =>
        update({ ...block, rows: block.rows.map((r, a) => (a === ri ? Array.from({ length: cols }, (_, b) => (b === ci ? [p(t)] : r[b] ?? [])) : r)) });
      const setHead = (ci: number, t: string) => update({ ...block, head: Array.from({ length: cols }, (_, b) => (b === ci ? [p(t)] : block.head[b] ?? [])) });
      return (
        <div className="stack">
          <div className="rv-tablewrap">
            <table className="rv-table">
              {block.head.length > 0 && (
                <thead>
                  <tr>
                    {Array.from({ length: cols }, (_, ci) => (
                      <th key={ci}>
                        <RichText value={firstText(block.head[ci] ?? [])} onChange={(t) => setHead(ci, t)} label={`Header ${ci + 1}`} />
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {block.rows.map((r, ri) => (
                  <tr key={ri}>
                    {Array.from({ length: cols }, (_, ci) => (
                      <td key={ci} className={block.firstCol && ci === 0 ? 'first' : undefined}>
                        <RichText value={firstText(r[ci] ?? [])} onChange={(t) => setCell(ri, ci, t)} label={`Row ${ri + 1} column ${ci + 1}`} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button className="btn btn--small" onClick={() => update({ ...block, rows: [...block.rows, Array.from({ length: cols }, () => [p('')])] })}>
              + Row
            </button>
            <button className="btn btn--small" disabled={!block.rows.length} onClick={() => update({ ...block, rows: block.rows.slice(0, -1) })}>
              − Row
            </button>
            <button className="btn btn--small" onClick={() => update({ ...block, head: block.head.length ? [...block.head, [p('')]] : [], rows: block.rows.map((r) => [...r, [p('')]]) })}>
              + Column
            </button>
            <button className="btn btn--small" disabled={cols <= 1} onClick={() => update({ ...block, head: block.head.slice(0, cols - 1), rows: block.rows.map((r) => r.slice(0, cols - 1)) })}>
              − Column
            </button>
          </div>
        </div>
      );
    }
    case 'image':
      return (
        <div className="stack">
          {pack.images[block.src] ? <img src={pack.images[block.src]} alt={block.alt ?? ''} style={{ maxWidth: '100%', width: block.width }} /> : <p className="muted">No picture yet.</p>}
          <ImagePick onPick={async (f) => setImage(block.src, await compressImage(f))} label="Replace picture" />
        </div>
      );
    case 'side':
      return (
        <div className="rv-side">
          <RichText value={firstText(block.text)} onChange={(t) => update({ ...block, text: [p(t)] })} label="Text beside the picture" single={false} />
          <div className="rv-side__figs">
            {block.images.map((id, i) => (
              <div key={id + i} style={{ position: 'relative' }}>
                {pack.images[id] && <img src={pack.images[id]} alt="" style={{ width: '100%' }} />}
                <button className="btn btn--small" onClick={() => update({ ...block, images: block.images.filter((_, k) => k !== i) })}>
                  Remove
                </button>
              </div>
            ))}
            <ImagePick
              label="+ Picture"
              onPick={async (f) => {
                const id = `img${Date.now().toString(36)}`;
                setImage(id, await compressImage(f));
                update({ ...block, images: [...block.images, id] });
              }}
            />
          </div>
        </div>
      );
    case 'row':
      return (
        <div className="stack">
          <div className="rv-row">
            {block.cols.map((c, i) => (
              <RichText key={i} value={firstText(c)} onChange={(t) => update({ ...block, cols: block.cols.map((x, k) => (k === i ? [p(t)] : x)) })} label={`Column ${i + 1}`} single={false} />
            ))}
          </div>
          <div className="row">
            <button className="btn btn--small" onClick={() => update({ ...block, cols: [...block.cols, [p('')]] })}>
              + Column
            </button>
            <button className="btn btn--small" disabled={block.cols.length <= 1} onClick={() => update({ ...block, cols: block.cols.slice(0, -1) })}>
              − Column
            </button>
          </div>
        </div>
      );
    default:
      return <p className="muted">This block type can only be edited in the source file.</p>;
  }
}

function DefRowEditor({ item, onChange, onRemove, onFocus }: { item: DefItem; onChange: (d: DefItem) => void; onRemove: () => void; onFocus: () => void }): ReactElement {
  return (
    <div className="rv-def" style={{ alignItems: 'start' }} onFocus={onFocus} data-testid="def-row">
      <input className="field field--read" style={{ fontWeight: 700, width: '100%' }} value={item.term} onChange={(e) => onChange({ ...item, term: e.target.value })} aria-label="Term" data-testid="def-term" />
      <div className="stack">
        <RichText value={firstText(item.def)} onChange={(t) => onChange({ ...item, def: [p(t)] })} label={`Definition of ${item.term || 'term'}`} single={false} testId="def-text" />
        <div className="row" style={{ fontFamily: 'var(--chrome-font)', fontSize: 'var(--chrome-size)' }}>
          <ModeToggles target={item} compact onChange={(ex) => onChange({ ...item, exclude: ex })} />
          <span className="grow" />
          <button className="btn btn--small" onClick={onRemove} aria-label={`Remove ${item.term}`}>
            ×
          </button>
        </div>
      </div>
    </div>
  );
}

export function ImagePick({ onPick, label }: { onPick: (f: File) => void; label: string }): ReactElement {
  return (
    <label className="btn btn--small" style={{ cursor: 'pointer' }}>
      {label}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          e.target.value = '';
        }}
      />
    </label>
  );
}

export function newBlock(type: Block['type']): Block {
  switch (type) {
    case 'h2':
      return { type: 'h2', text: 'New heading' };
    case 'note':
      return { type: 'note', text: '' };
    case 'list':
      return { type: 'list', items: [{ text: '', level: 0 }] };
    case 'defs':
      return { type: 'defs', items: [{ term: '', def: [p('')] }] };
    case 'table':
      return { type: 'table', firstCol: true, head: [[p('Column 1')], [p('Column 2')]], rows: [[[p('')], [p('')]]] };
    case 'image':
      return { type: 'image', src: `img${Date.now().toString(36)}`, width: 300 };
    case 'side':
      return { type: 'side', text: [p('')], images: [] };
    case 'row':
      return { type: 'row', cols: [[p('')], [p('')]] };
    default:
      return { type: 'p', text: '' };
  }
}
