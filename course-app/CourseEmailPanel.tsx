import { useEffect, useState } from 'react';
import type { CourseEmailMode, CourseEmailOverview } from './admin-api';

const kindLabels: Record<string, string> = { start_here: 'Start here', pick_up: 'Pick up where you left off', nearly_there: 'Nearly there', lab_ready: 'Lab ready', course_updated: 'Course updated', finished: 'Finished' };
const modeText: Record<CourseEmailMode, string> = {
  off: 'Off. Nothing is sent.',
  pilot: 'Pilot. Each day, up to the pilot limit, previews of the emails learners would get go to the pilot address only. Learners get nothing.',
  live: 'Live. Learners who said yes get at most one email a week.',
};
type Api = { emailOverview: (signal?: AbortSignal) => Promise<CourseEmailOverview>; setEmailMode: (mode: CourseEmailMode, pilot: string[]) => Promise<CourseEmailOverview> };

// Owner only: the course email mode, consent numbers and the last 30 days. Hidden for everyone else.
export function CourseEmailPanel({ api, defaultPilot }: { api: Api; defaultPilot: string }) {
  const [overview, setOverview] = useState<CourseEmailOverview | null>(null);
  const [pilot, setPilot] = useState('');
  const [confirmLive, setConfirmLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    api.emailOverview(abort.signal).then(next => { if (!abort.signal.aborted) { setOverview(next); setPilot(next.pilotRecipients[0] ?? defaultPilot); } }).catch(() => { /* Not the owner. */ });
    return () => abort.abort();
  }, [api, defaultPilot]);
  if (!overview) return null;
  async function change(mode: CourseEmailMode) {
    setBusy(true); setError('');
    try { setOverview(await api.setEmailMode(mode, pilot.trim() ? [pilot.trim()] : [])); setConfirmLive(false); }
    catch (cause) { setError((cause as { message?: string })?.message || 'The change could not be saved.'); }
    finally { setBusy(false); }
  }
  const sent = (pilotRows: boolean) => overview.last30Days.filter(row => row.pilot === pilotRows);
  return <section className="course-email-panel"><h2>Course emails</h2>
    <p><strong>{modeText[overview.mode]}</strong></p>
    <p className="meta">From {overview.sender}, replies to {overview.replyTo}. Learners: {overview.learners.optedIn} said yes, {overview.learners.optedOut} said no, {overview.learners.notAsked} not asked yet (asked on their next visit). Staff accounts are not counted.</p>
    <div className="learner-filters">
      <label>Pilot address<input type="email" value={pilot} disabled={busy} onChange={event => setPilot(event.target.value)} /></label>
      <button type="button" disabled={busy || overview.mode === 'off'} onClick={() => void change('off')}>Turn off</button>
      <button type="button" disabled={busy || !pilot.trim() || (overview.mode === 'pilot' && overview.pilotRecipients[0] === pilot.trim())} onClick={() => void change('pilot')}>{overview.mode === 'pilot' ? 'Update pilot address' : 'Start pilot'}</button>
      {overview.mode !== 'live' ? <button type="button" disabled={busy} onClick={() => setConfirmLive(true)}>Go live…</button> : null}
    </div>
    {confirmLive ? <div className="notice" role="alertdialog" aria-label="Confirm going live"><p>Going live emails the {overview.learners.optedIn} learners who said yes, from the next daily run at 10:01 IST. Check the pilot previews first.</p>
      <div className="admin-actions"><button className="primary" disabled={busy} onClick={() => void change('live')}>Go live</button><button disabled={busy} onClick={() => setConfirmLive(false)}>Cancel</button></div></div> : null}
    {error ? <p className="error" role="alert">{error}</p> : null}
    {[false, true].map(pilotRows => sent(pilotRows).length ? <div key={String(pilotRows)}><h3>{pilotRows ? 'Pilot previews' : 'Sent to learners'}, last 30 days</h3>
      <ul className="meta">{sent(pilotRows).map(row => <li key={`${row.kind}-${row.state}`}>{kindLabels[row.kind] ?? row.kind}: {row.emails} {row.state}</li>)}</ul></div> : null)}
    {!overview.last30Days.length ? <p className="meta">No course emails in the last 30 days.</p> : null}
  </section>;
}
