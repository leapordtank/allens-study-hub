import type { ReactElement } from 'react';
import { href } from '../../router';
import { useLive } from '../hooks';
import * as repo from '../../db/repo';
import { mastery } from '../../core/scheduler';
import { localDate, daysBetween } from '../../core/dates';
import { BooksIcon, FolderIcon } from '../components/Icons';
import { MasteryBar, PageHead } from '../components/Bits';

export function Library(): ReactElement {
  const data = useLive(async () => {
    const packs = (await repo.allPacks()).sort((a, b) => b.updatedAt - a.updatedAt);
    return Promise.all(
      packs.map(async (p) => {
        const st = await repo.statesFor(p.id);
        const m = { new: 0, learning: 0, mastered: 0 };
        for (const c of p.data.cards) m[mastery(st.get(c.id)?.box ?? 0)]++;
        return { p, m };
      }),
    );
  }, []);
  const today = localDate();
  return (
    <>
      <PageHead title="Library">
        <a className="btn btn--primary" href={href('import')}>
          <FolderIcon /> Import
        </a>
      </PageHead>
      {data && data.length === 0 && (
        <section className="panel empty">
          <BooksIcon />
          <p>Import a .reviewpack.json, .docx or Quizlet .tsv to start.</p>
          <a className="btn btn--primary" href={href('import')}>
            <FolderIcon /> Import a file
          </a>
        </section>
      )}
      {data?.map(({ p, m }) => {
        const ex = p.examDate && p.examDate >= today ? daysBetween(today, p.examDate) : undefined;
        return (
          <section className="panel" key={p.id}>
            <a className="packrow" href={href('pack', p.id)}>
              <div className="packrow__body">
                <div className="packrow__title">{p.title}</div>
                <div className="muted">
                  {p.data.lessons.length} lesson{p.data.lessons.length === 1 ? '' : 's'} · {p.data.cards.length} card{p.data.cards.length === 1 ? '' : 's'}
                  {p.subject ? ` · ${p.subject}` : ''}
                </div>
              </div>
              {ex !== undefined && <span className="chip chip--deadline">{ex === 0 ? 'Exam today' : ex === 1 ? 'Exam tomorrow' : `Exam in ${ex} days`}</span>}
            </a>
            <div style={{ marginTop: 10 }}>
              <MasteryBar m={m} />
            </div>
          </section>
        );
      })}
      <p className="muted" style={{ textAlign: 'center' }}>
        Tip: on a laptop you can drop files anywhere on this window.
      </p>
    </>
  );
}
