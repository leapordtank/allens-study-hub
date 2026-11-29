import { useEffect, useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import * as repo from '../../db/repo';
import { useLive } from '../shared/hooks';
import { Icon, KIND_ICON } from '../../os/icons';
import { confirmBox, promptBox, toast } from '../../os/Dialog';
import { pickFolder, folderTree } from '../shared/FolderPicker';
import { fmtSize } from '../../db/backup';
import { resetItem } from './actions';
import { cardsForUnreached, coverageReport } from '../../core/coverage';

const COLORS: [string, string][] = [
  ['', 'None'],
  ['#c00000', 'Red'],
  ['#d88a00', 'Orange'],
  ['#2e8b57', 'Green'],
  ['#1f4e9a', 'Blue'],
  ['#7a3fa0', 'Purple'],
];

export function Properties(): ReactElement {
  const win = useWin();
  const id = win.props.id as string;
  const [tab, setTab] = useState<'general' | 'exam' | 'lessons' | 'coverage'>((win.props.tab as 'general') || 'general');
  const data = useLive(async () => {
    const it = await repo.getItem(id);
    const row = await repo.getPackRow(id);
    const file = await repo.getFile(id);
    const items = await repo.liveItems();
    return { it, row, file, items };
  }, [id]);
  const it = data?.it;
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [color, setColor] = useState('');
  const [exam, setExam] = useState('');
  const [styleSel, setStyleSel] = useState<'' | 'defonly' | 'termdef' | 'both'>('');
  useEffect(() => {
    if (!it) return;
    setName(it.name);
    setSubject(it.subject ?? '');
    setColor(it.color ?? '');
    setExam(it.examDate ?? '');
    setStyleSel(data?.row?.data.studyStyle ?? '');
    win.setTitle(`${it.name} Properties`);
  }, [it?.id]); // only when the dialog opens for an item, so unsaved edits are kept
  if (!data) return <div className="winbody winbody--pad">Loading…</div>;
  if (!it) return <div className="winbody winbody--pad">This item no longer exists.</div>;
  const isPack = it.kind !== 'folder';
  const folderName = folderTree(data.items).find((f) => f.id === it.parentId)?.name ?? 'Library';
  const size = (data.file?.size ?? 0) + (data.row ? JSON.stringify(data.row.data).length : 0);
  const apply = async () => {
    await repo.updateItem(id, { name: name.trim() || it.name, subject: subject.trim() || undefined, color: color || undefined, examDate: exam || undefined });
    if (data?.row && (data.row.data.studyStyle ?? '') !== styleSel) await repo.putPackData(id, { ...data.row.data, studyStyle: styleSel || undefined });
    toast('Properties saved.');
  };
  return (
    <>
      <div className="tabs" role="tablist">
        <button role="tab" className="tab" aria-selected={tab === 'general'} onClick={() => setTab('general')}>
          General
        </button>
        {isPack && (
          <>
            <button role="tab" className="tab" aria-selected={tab === 'exam'} onClick={() => setTab('exam')}>
              Exam
            </button>
            <button role="tab" className="tab" aria-selected={tab === 'lessons'} onClick={() => setTab('lessons')}>
              Lessons
            </button>
            <button role="tab" className="tab" aria-selected={tab === 'coverage'} onClick={() => setTab('coverage')} data-testid="tab-coverage">
              Coverage
            </button>
          </>
        )}
      </div>
      <div className="winbody tabpanel" role="tabpanel" style={{ overflow: 'auto' }}>
        {tab === 'general' && (
          <div className="formgrid">
            <Icon name={KIND_ICON[it.kind]} size={32} />
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
            {isPack && (
              <>
                <label htmlFor="pr-subject">Subject:</label>
                <input id="pr-subject" className="field" value={subject} onChange={(e) => setSubject(e.target.value)} />
              </>
            )}
            <label>Colour tag:</label>
            <span className="selectwrap">
              <select className="select" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Colour tag">
                {COLORS.map(([v, l]) => (
                  <option key={l} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </span>
            <span>Folder:</span>
            <span className="row">
              {folderName}
              <button
                className="btn btn--small"
                onClick={async () => {
                  const f = await pickFolder(`Move '${it.name}' to…`, it.parentId, it.kind === 'folder' ? new Set([it.id]) : undefined);
                  if (f !== undefined) await repo.moveItem(id, f);
                }}
              >
                Move…
              </button>
            </span>
            <span>Created:</span>
            <span>{new Date(it.created).toLocaleString()}</span>
            <span>Modified:</span>
            <span>{new Date(it.updatedAt).toLocaleString()}</span>
            {isPack && (
              <>
                <span>Size:</span>
                <span>{fmtSize(size)}</span>
                <span>Cards:</span>
                <span>{data.row?.data.cards.length ?? 0}</span>
                <label htmlFor="pr-style">Study style:</label>
                <select id="pr-style" className="field" value={styleSel} onChange={(e) => setStyleSel(e.target.value as '' | 'defonly' | 'termdef' | 'both')} data-testid="pr-style">
                  <option value="">Use my default (Control Panel)</option>
                  <option value="defonly">Definition only</option>
                  <option value="termdef">Term + definition</option>
                  <option value="both">Both (alternate)</option>
                </select>
              </>
            )}
          </div>
        )}
        {tab === 'coverage' && data.row && (
          <div className="stack" data-testid="coverage">
            {(() => {
              const r = coverageReport(data.row.data);
              return (
                <>
                  <p style={{ margin: 0 }} data-testid="coverage-line">
                    Learn reaches <strong>{r.learnPct} %</strong>, Blurt <strong>{r.blurtPct} %</strong>, Cover <strong>{r.coverPct} %</strong> of the words in this reviewer.
                  </p>
                  {r.unreached.length > 0 ? (
                    <>
                      <p className="muted" style={{ margin: 0 }}>These {r.unreached.length} parts are not in any quiz yet:</p>
                      <ul style={{ margin: 0, paddingLeft: 18, maxHeight: 160, overflow: 'auto' }}>
                        {r.unreached.slice(0, 20).map((u, i) => (
                          <li key={i}>{u.text.slice(0, 90)}{u.text.length > 90 ? '…' : ''}</li>
                        ))}
                      </ul>
                      <div className="row">
                        <button
                          className="btn btn--default"
                          data-testid="coverage-make"
                          onClick={async () => {
                            const made = cardsForUnreached(data.row!.data, r.unreached);
                            if (!made.length) return toast('Nothing to make cards from.');
                            await repo.putPackData(id, { ...data.row!.data, cards: [...data.row!.data.cards, ...made] });
                            toast(`Made ${made.length} card${made.length === 1 ? '' : 's'}.`);
                          }}
                        >
                          Make cards from these
                        </button>
                      </div>
                    </>
                  ) : (
                    <p style={{ margin: 0 }}>Every part of this reviewer is in a quiz. ✓</p>
                  )}
                </>
              );
            })()}
          </div>
        )}
        {tab === 'exam' && (
          <div className="stack">
            <label htmlFor="pr-exam">Exam date:</label>
            <div className="row">
              <input id="pr-exam" className="field" type="date" value={exam} onChange={(e) => setExam(e.target.value)} data-testid="exam-date" />
              <button className="btn btn--small" onClick={() => setExam('')}>
                Clear
              </button>
            </div>
            <p className="muted">With an exam date, reviews are squeezed so everything gets relearned the day before.</p>
          </div>
        )}
        {tab === 'lessons' && data.row && (
          <div className="listview" style={{ padding: 2 }} role="listbox" aria-label="Lessons">
            {data.row.data.lessons.map((l, i, arr) => (
              <div key={l.id} className="row" style={{ padding: '3px 4px', borderBottom: '1px solid var(--rule)', flexWrap: 'nowrap' }} data-testid={`lesson-${l.id}`}>
                <Icon name="lesson" />
                <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {l.title}
                </span>
                <button className="btn btn--small" aria-label={`Move ${l.title} up`} disabled={i === 0} onClick={() => repo.moveLesson(id, l.id, -1)}>
                  ↑
                </button>
                <button className="btn btn--small" aria-label={`Move ${l.title} down`} disabled={i === arr.length - 1} onClick={() => repo.moveLesson(id, l.id, 1)}>
                  ↓
                </button>
                <button
                  className="btn btn--small"
                  onClick={async () => {
                    const t = await promptBox('Rename lesson', 'Lesson name:', l.title);
                    if (t) await repo.renameLesson(id, l.id, t);
                  }}
                >
                  Rename
                </button>
                <button
                  className="btn btn--small"
                  disabled={arr.length === 1}
                  onClick={async () => {
                    if (await confirmBox('Delete lesson', `Move the lesson '${l.title}' and its cards to the Recycle Bin?`, 'Yes', 'No', 'warning')) await repo.deleteLesson(id, l.id);
                  }}
                >
                  Delete
                </button>
                <button className="btn btn--small" onClick={() => resetItem(it, l.id)}>
                  Reset
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="row row--end" style={{ paddingTop: 6 }}>
        <button
          className="btn btn--default"
          onClick={async () => {
            await apply();
            win.close();
          }}
        >
          OK
        </button>
        <button className="btn" onClick={win.close}>
          Cancel
        </button>
        <button className="btn" onClick={apply}>
          Apply
        </button>
      </div>
    </>
  );
}
