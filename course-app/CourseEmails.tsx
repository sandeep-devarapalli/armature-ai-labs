import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CourseApi, CourseEmailPreference } from './member-api';

// Asks once, in the database's own words, whether the learner wants course emails; afterwards shows the choice with a
// way to change it. Nothing is sent to a learner who has not said yes.
export function CourseEmailChoice({ api, compact }: { api: Pick<CourseApi, 'emailPreference' | 'setEmailPreference'>; compact: boolean }) {
  const [preference, setPreference] = useState<CourseEmailPreference | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    api.emailPreference(abort.signal).then(value => { if (!abort.signal.aborted) setPreference(value); }).catch(() => { /* Optional: the page works without it. */ });
    return () => abort.abort();
  }, [api]);
  if (!preference) return null;
  async function choose(optIn: boolean) {
    if (!preference) return;
    setBusy(true); setError(''); setSaved('');
    try {
      setPreference(await api.setEmailPreference(optIn, preference.wordingVersion));
      setSaved(optIn ? 'Thanks. You will get at most one course email a week.' : 'Done. We will not email you about your courses.');
    } catch { setError('Your choice could not be saved. Please try again.'); }
    finally { setBusy(false); }
  }
  if (!preference.decided) return <section className="course-email-choice" aria-labelledby="course-email-question">
    <h2 id="course-email-question">Course emails</h2>
    <p>{preference.wording}</p>
    <div className="course-email-actions"><button className="primary" disabled={busy} onClick={() => void choose(true)}>Yes, email me</button><button disabled={busy} onClick={() => void choose(false)}>No thanks</button></div>
    {error ? <p className="error" role="alert">{error}</p> : null}
  </section>;
  if (!compact && !saved) return null;
  return <p className="course-email-status meta" role="status">{saved || (preference.optedIn ? 'Course emails are on: at most one a week about where you left off and what comes next.' : 'Course emails are off.')}{' '}
    {compact ? <button type="button" className="link-button" disabled={busy} onClick={() => void choose(!preference.optedIn)}>{preference.optedIn ? 'Turn off' : 'Turn on'}</button> : null}
    {error ? <span className="error" role="alert"> {error}</span> : null}</p>;
}

export function readUnsubscribeToken(search = window.location.search): string | null {
  const token = new URLSearchParams(search).get('unsubscribe');
  return token && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token) ? token : null;
}

// The link in every course email. Works without signing in: the token in the link is the learner's own secret.
export function CourseUnsubscribe({ client, token }: { client: SupabaseClient; token: string }) {
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'error'>('ask');
  async function unsubscribe() {
    setState('busy');
    try {
      const { error } = await client.rpc('unsubscribe_course_emails', { p_token: token, p_one_click: false });
      setState(error ? 'error' : 'done');
    } catch { setState('error'); }
  }
  return <main className="wrap account-entry" id="main-content">
    <h1 tabIndex={-1}>Course emails</h1>
    {state === 'done' ? <><p role="status">You are unsubscribed. We will not email you about your courses.</p><p>Changed your mind? Sign in and turn course emails back on from My courses.</p><p><a href="/">Go to the courses</a></p></>
      : <><p>Stop the emails about your progress in Armature AI Labs courses? Your courses and progress stay as they are.</p>
        <button className="primary" disabled={state === 'busy'} onClick={() => void unsubscribe()}>{state === 'busy' ? 'Unsubscribing…' : 'Unsubscribe'}</button>
        {state === 'error' ? <p className="error" role="alert">That did not work. Please try again, or reply to any course email and we will do it for you.</p> : null}</>}
  </main>;
}
