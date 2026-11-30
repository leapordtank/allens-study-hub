import { useState, type ReactElement } from 'react';
import * as repo from '../../db/repo';
import { useLive } from '../shared/hooks';
import { search } from '../../core/search';
import { normalize } from '../../core/normalize';
import { Highlight } from '../shared/Markup';
import { open } from '../../os/wm';
import { Icon } from '../../os/icons';

export function Search(): ReactElement {
  const packs = useLive(repo.allPacks, []);
  const [q, setQ] = useState('');
  const hits = packs ? search(packs, q) : [];
  const hl = new Set(normalize(q).split(' ').filter((w) => w.length > 1));
  return (
    <>
      <div className="row" style={{ padding: 4 }}>
        <Icon name="search" />
        <input className="field grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all packs, documents and cards" aria-label="Search" autoFocus data-testid="search-input" />
      </div>
      <div className="winbody listview">
        {q.trim().length < 2 ? (
          <p style={{ padding: 10 }}>Type at least 2 letters. Accents don&apos;t matter: &quot;nino&quot; finds &quot;Niño&quot;.</p>
        ) : !hits.length ? (
          <p style={{ padding: 10 }}>No results.</p>
        ) : (
          hits.map((h, i) => (
            <button
              key={i}
              className="btn btn--flat"
              style={{ display: 'block', width: '100%', textAlign: 'left', whiteSpace: 'normal', padding: '6px 8px', borderBottom: '1px solid var(--rule)', minHeight: 44 }}
              onClick={() =>
                h.kind === 'card' ? open('quickadd', { id: h.packId, view: 'cards', cardId: h.cardId }) : open('document', { id: h.packId, block: `blk-${h.lessonId}-${h.blockIndex}`, jump: Date.now() })
              }
              data-testid="search-hit"
            >
              <div className="muted">
                {h.packTitle} · {h.lessonTitle} · {h.kind === 'card' ? 'Card' : 'Reviewer'}
              </div>
              <div style={{ fontFamily: 'var(--read-font)', fontSize: 15 }}>
                <Highlight text={h.snippet} hl={hl} />
              </div>
            </button>
          ))
        )}
      </div>
      <div className="statusbar">
        <span>{q.trim().length >= 2 ? `${hits.length} result${hits.length === 1 ? '' : 's'}` : 'Ready'}</span>
      </div>
    </>
  );
}
