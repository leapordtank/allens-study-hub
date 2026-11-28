import { useState, type ReactElement } from 'react';
import { href } from '../../router';
import * as repo from '../../db/repo';
import { useLive } from '../hooks';
import { search } from '../../core/search';
import { normalize } from '../../core/normalize';
import { Highlight } from '../components/Markup';
import { PageHead } from '../components/Bits';

export function Search(): ReactElement {
  const packs = useLive(repo.allPacks, []);
  const [q, setQ] = useState('');
  const hits = packs ? search(packs, q) : [];
  const hl = new Set(normalize(q).split(' ').filter((w) => w.length > 1));
  return (
    <>
      <PageHead title="Search" />
      <input
        className="input"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search all your reviewers and cards…"
        aria-label="Search"
        autoFocus
      />
      <p className="muted">{q.trim().length < 2 ? 'Accents don’t matter: "nino" finds "Niño".' : `${hits.length} result${hits.length === 1 ? '' : 's'}`}</p>
      {hits.map((h, i) => (
        <a
          key={i}
          className="panel"
          style={{ display: 'block', textDecoration: 'none' }}
          href={h.kind === 'card' ? href('pack', h.packId) + `?tab=cards&card=${h.cardId}` : href('pack', h.packId) + `?lesson=${encodeURIComponent(h.lessonId)}&block=${h.blockIndex}`}
        >
          <div className="label muted">
            {h.packTitle} · {h.lessonTitle} · {h.kind === 'card' ? 'Card' : 'Reviewer'}
          </div>
          <div className="reading" style={{ padding: '6px 8px', marginTop: 4 }}>
            <Highlight text={h.snippet} hl={hl} />
          </div>
        </a>
      ))}
    </>
  );
}
