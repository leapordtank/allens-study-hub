import { useState, type ReactElement } from 'react';
import { href } from '../../router';
import * as repo from '../../db/repo';
import { useLive } from '../hooks';
import { Reviewer, type DefMark } from '../components/Block';
import { PageHead } from '../components/Bits';

/** Cover-and-recite over the real reviewer (R9). */
export function Recite({ packId, lessonId }: { packId: string; lessonId: string }): ReactElement {
  const pack = useLive(() => repo.getPack(packId), [packId]);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [marks, setMarks] = useState<Record<string, DefMark>>({});
  const [round, setRound] = useState(0);
  if (!pack) return <p className="muted">Loading…</p>;
  const lesson = pack.data.lessons.find((l) => l.id === lessonId);
  if (!lesson) return <p>That lesson isn&apos;t in this pack anymore.</p>;
  const got = Object.values(marks).filter((m) => m === 'got').length;
  const missed = Object.values(marks).filter((m) => m === 'miss').length;
  const reveal = (k: string) => {
    if (!revealed.size) repo.touchRecite(pack.id, lesson.id);
    setRevealed((s) => new Set(s).add(k));
  };
  return (
    <>
      <PageHead title="Recite" back={href('pack', pack.id)} sub={pack.title} />
      <div className="panel recitebar" role="toolbar" aria-label="Recite progress">
        <span className="label grow" data-testid="recite-counts">
          {revealed.size} revealed · {got} got it · {missed} missed
        </span>
        <button
          className="btn btn--small"
          onClick={() => {
            setRevealed(new Set());
            setMarks({});
            setRound((r) => r + 1);
          }}
        >
          Reset covers
        </button>
        <a className="btn btn--small btn--primary" href={href('today')}>
          Done
        </a>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        Say the answer to yourself first, then tap to check. Tap a table heading to cover that column.
      </p>
      <Reviewer
        key={round}
        pack={pack.data}
        lessons={[lesson]}
        cover
        revealed={revealed}
        onReveal={reveal}
        marks={marks}
        onMark={async (l, ref, ok) => {
          setMarks((m) => ({ ...m, [ref.key]: ok ? 'got' : 'miss' }));
          await repo.markRecite(pack.id, l.id, ref.key, ok, ref.cardId);
        }}
      />
    </>
  );
}
