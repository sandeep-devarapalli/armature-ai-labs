import { useEffect, useMemo, useState } from 'react';
import { finalAssessmentText, learnersCsv, stageLabels, type CourseLearnerList, type CourseLearnerRow, type CourseLearnerSummary, type LearnerDashboardApi, type LearnerStage } from './learner-dashboard';

const ist = (value: string | null) => value ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }) : 'Never';
const denied = (error: unknown) => (error as { code?: string })?.code === '42501';

// Summary across courses: one row per course, counts exclude staff accounts.
export function LearnerSummary({ api, onOpen }: { api: LearnerDashboardApi; onOpen?: (courseId: string, title: string) => void }) {
  const [rows, setRows] = useState<CourseLearnerSummary[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    api.learnerSummary(abort.signal).then(next => { if (!abort.signal.aborted) setRows(next); })
      .catch(cause => { if (!abort.signal.aborted) setError(denied(cause) ? 'Learner numbers are not available to this account.' : 'Learner numbers could not be loaded.'); });
    return () => abort.abort();
  }, [api]);
  if (error) return <p className="meta">{error}</p>;
  if (!rows) return <p role="status">Loading learner numbers…</p>;
  const total = (key: keyof CourseLearnerSummary) => rows.reduce((sum, row) => sum + Number(row[key]), 0);
  return <section className="learner-summary"><h2>Learners across courses</h2>
    <p className="meta">{total('enrolled')} enrolled · {total('activeLast7Days')} active in the last 7 days · {total('stalled')} stalled · {total('finished')} finished · {total('labsWaiting')} lab checkpoints waiting for review. Staff accounts are not counted.</p>
    <div className="learner-table-wrap"><table className="learner-table"><caption className="sr-only">Learners per course</caption>
      <thead><tr><th scope="col">Course</th><th scope="col">Enrolled</th><th scope="col">Active, 7 days</th><th scope="col">Not started</th><th scope="col">Active</th><th scope="col">Stalled</th><th scope="col">Finished</th><th scope="col">Labs waiting</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.courseId}><th scope="row">{onOpen ? <button type="button" className="link-button" onClick={() => onOpen(row.courseId, row.title)}>{row.title}</button> : row.title} <span className="meta">v{row.version}</span></th>
        <td>{row.enrolled}</td><td>{row.activeLast7Days}</td><td>{row.notStarted}</td><td>{row.active}</td><td>{row.stalled}</td><td>{row.finished}</td><td>{row.hasLabs ? row.labsWaiting : '·'}</td></tr>)}</tbody>
    </table></div></section>;
}

type SortKey = 'name' | 'enrolledAt' | 'lessons' | 'lastActive' | 'assignments' | 'stage';
const stageOrder: LearnerStage[] = ['stalled', 'not_started', 'active', 'finished'];
function sortValue(row: CourseLearnerRow, key: SortKey): string | number {
  switch (key) {
    case 'name': return (row.name ?? row.email ?? '').toLowerCase();
    case 'enrolledAt': return row.enrolledAt;
    case 'lessons': return row.lessonsTotal ? row.lessonsRead / row.lessonsTotal : 0;
    case 'lastActive': return row.lastActive ?? '';
    case 'assignments': return row.assignmentsPassed;
    case 'stage': return stageOrder.indexOf(row.stage);
  }
}

// One course's learners: filters by stage and version, sortable columns, CSV export when the account may export.
export function LearnerTable({ api, courseId, courseTitle }: { api: LearnerDashboardApi; courseId: string; courseTitle: string }) {
  const [list, setList] = useState<CourseLearnerList | null>(null);
  const [error, setError] = useState('');
  const [stage, setStage] = useState<LearnerStage | 'all'>('all');
  const [version, setVersion] = useState<number | 'all'>('all');
  const [showStaff, setShowStaff] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({ key: 'lastActive', descending: true });
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  useEffect(() => {
    const abort = new AbortController(); setList(null); setError('');
    api.learners(courseId, 'view', abort.signal).then(next => { if (!abort.signal.aborted) setList(next); })
      .catch(cause => { if (!abort.signal.aborted) setError(denied(cause) ? 'This account cannot see the learners of this course.' : 'Learners could not be loaded.'); });
    return () => abort.abort();
  }, [api, courseId]);
  const versions = useMemo(() => [...new Set((list?.learners ?? []).map(row => row.version))].sort((a, b) => b - a), [list]);
  const rows = useMemo(() => {
    const visible = (list?.learners ?? []).filter(row => (showStaff || !row.isStaff) && (stage === 'all' || row.stage === stage) && (version === 'all' || row.version === version));
    const direction = sort.descending ? -1 : 1;
    return [...visible].sort((a, b) => { const x = sortValue(a, sort.key), y = sortValue(b, sort.key); return x < y ? -direction : x > y ? direction : 0; });
  }, [list, stage, version, showStaff, sort]);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!list) return <p role="status">Loading learners…</p>;
  const counts = Object.fromEntries((Object.keys(stageLabels) as LearnerStage[]).map(key => [key, list.learners.filter(row => !row.isStaff && row.stage === key).length]));
  const header = (key: SortKey, label: string) => <th scope="col" aria-sort={sort.key === key ? (sort.descending ? 'descending' : 'ascending') : undefined}>
    <button type="button" className="link-button" onClick={() => setSort(old => ({ key, descending: old.key === key ? !old.descending : key === 'lastActive' || key === 'lessons' }))}>{label}</button></th>;
  async function exportCsv() {
    setExporting(true); setExportError('');
    try {
      const fresh = await api.learners(courseId, 'export');
      const blob = new Blob([learnersCsv(fresh.learners)], { type: 'text/csv;charset=utf-8' });
      const link = document.createElement('a'); link.href = URL.createObjectURL(blob);
      link.download = `${courseTitle.replace(/[^\w]+/g, '-').toLowerCase()}-learners-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click(); URL.revokeObjectURL(link.href);
    } catch { setExportError('The export could not be created. Try again.'); }
    finally { setExporting(false); }
  }
  const hasLabs = list.learners.some(row => row.labs && row.labs.length);
  return <section className="learner-list"><h2>Learners</h2>
    <p className="meta">{(Object.keys(stageLabels) as LearnerStage[]).map(key => `${counts[key]} ${stageLabels[key].toLowerCase()}`).join(' · ')}. Stalled means no activity for 14 days. Each opening of this list is recorded.{list.access === 'emails' ? '' : ' Email addresses are shown to the owner only.'}</p>
    <div className="learner-filters">
      <label>Stage<select value={stage} onChange={event => setStage(event.target.value as LearnerStage | 'all')}><option value="all">All stages</option>{(Object.keys(stageLabels) as LearnerStage[]).map(key => <option key={key} value={key}>{stageLabels[key]}</option>)}</select></label>
      <label>Version<select value={String(version)} onChange={event => setVersion(event.target.value === 'all' ? 'all' : Number(event.target.value))}><option value="all">All versions</option>{versions.map(value => <option key={value} value={value}>Version {value}</option>)}</select></label>
      <label className="admin-inline"><input type="checkbox" checked={showStaff} onChange={event => setShowStaff(event.target.checked)} /> Show staff accounts</label>
      {list.canExport ? <button type="button" disabled={exporting} onClick={() => void exportCsv()}>{exporting ? 'Preparing export…' : 'Export CSV'}</button> : null}
    </div>
    {exportError ? <p className="error" role="alert">{exportError}</p> : null}
    {rows.length ? <div className="learner-table-wrap"><table className="learner-table"><caption className="sr-only">Learners of {courseTitle}</caption>
      <thead><tr>{header('name', 'Learner')}{header('enrolledAt', 'Enrolled')}{header('lessons', 'Lessons read')}{header('lastActive', 'Last active')}{header('assignments', 'Assignments')}{hasLabs ? <th scope="col">Labs</th> : null}<th scope="col">Final assessment</th>{header('stage', 'Stage')}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.userId}>
        <th scope="row">{row.name ?? (row.email ? row.email : 'No name')}{row.isStaff ? <small> Staff</small> : null}{row.email && row.name ? <span className="meta"><br />{row.email}</span> : null}{versions.length > 1 ? <span className="meta"><br />Version {row.version}</span> : null}</th>
        <td>{ist(row.enrolledAt)}</td>
        <td>{row.lessonsRead} / {row.lessonsTotal}{row.lessonsUpdated ? <span className="meta"><br />{row.lessonsUpdated} updated since read</span> : null}</td>
        <td>{ist(row.lastActive)}</td>
        <td>{row.assignmentsTotal ? `${row.assignmentsPassed} / ${row.assignmentsTotal}` : '·'}</td>
        {hasLabs ? <td>{(row.labs ?? []).map(lab => <span key={lab.moduleId} className={`lab-chip lab-chip-${lab.status}`} title={lab.title}>{lab.title}: {lab.status.replace('_', ' ')}</span>)}</td> : null}
        <td>{finalAssessmentText(row)}</td>
        <td><span className={`stage stage-${row.stage}`}>{stageLabels[row.stage]}</span></td>
      </tr>)}</tbody></table></div> : <p>No learners match these filters.</p>}
  </section>;
}
