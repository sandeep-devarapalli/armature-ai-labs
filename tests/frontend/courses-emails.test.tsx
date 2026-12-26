import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { CourseEmailChoice, CourseUnsubscribe, readUnsubscribeToken } from '../../course-app/CourseEmails';
import { CourseEmailPanel } from '../../course-app/CourseEmailPanel';
import type { CourseEmailPreference } from '../../course-app/member-api';
import type { CourseEmailOverview } from '../../course-app/admin-api';

const wording = 'Can we email you about your courses? Short notes about where you left off. At most one email a week.';
const preference = (over: Partial<CourseEmailPreference> = {}): CourseEmailPreference => ({ decided: false, optedIn: false, decidedAt: null, wordingVersion: 'course-emails-v1', wording, ...over });

it('asks once in the database wording and records the answer with its wording version', async () => {
  const setEmailPreference = vi.fn(async (optIn: boolean) => preference({ decided: true, optedIn: optIn }));
  render(<CourseEmailChoice api={{ emailPreference: async () => preference(), setEmailPreference }} compact={false} />);
  expect(await screen.findByText(wording)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Yes, email me'));
  await screen.findByText('Thanks. You will get at most one course email a week.');
  expect(setEmailPreference).toHaveBeenCalledWith(true, 'course-emails-v1');
  expect(screen.queryByText(wording)).not.toBeInTheDocument();
});

it('stays quiet on the catalogue once decided, and offers a switch on My courses', async () => {
  const api = { emailPreference: async () => preference({ decided: true, optedIn: true }), setEmailPreference: vi.fn(async (optIn: boolean) => preference({ decided: true, optedIn: optIn })) };
  const { container, unmount } = render(<CourseEmailChoice api={api} compact={false} />);
  await waitFor(() => expect(container).toBeEmptyDOMElement());
  unmount();
  render(<CourseEmailChoice api={api} compact />);
  expect(await screen.findByText(/Course emails are on/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Turn off'));
  await screen.findByText('Done. We will not email you about your courses.');
  expect(api.setEmailPreference).toHaveBeenCalledWith(false, 'course-emails-v1');
});

it('shows nothing when the preference cannot be loaded, and keeps the question when saving fails', async () => {
  const { container } = render(<CourseEmailChoice api={{ emailPreference: async () => { throw new Error('x'); }, setEmailPreference: vi.fn() }} compact />);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(container).toBeEmptyDOMElement();
  render(<CourseEmailChoice api={{ emailPreference: async () => preference(), setEmailPreference: async () => { throw new Error('x'); } }} compact={false} />);
  fireEvent.click(await screen.findByText('No thanks'));
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved');
  expect(screen.getByText(wording)).toBeInTheDocument();
});

it('unsubscribes from the email link without signing in', async () => {
  const token = '11111111-2222-4333-8444-555555555555';
  expect(readUnsubscribeToken(`?unsubscribe=${token}`)).toBe(token);
  expect(readUnsubscribeToken('?unsubscribe=not-a-token')).toBeNull();
  const rpc = vi.fn(async () => ({ data: true, error: null }));
  render(<CourseUnsubscribe client={{ rpc } as unknown as SupabaseClient} token={token} />);
  fireEvent.click(screen.getByText('Unsubscribe'));
  await screen.findByText('You are unsubscribed. We will not email you about your courses.');
  expect(rpc).toHaveBeenCalledWith('unsubscribe_course_emails', { p_token: token, p_one_click: false });
});

const overview = (over: Partial<CourseEmailOverview> = {}): CourseEmailOverview => ({ mode: 'off', pilotRecipients: [], sender: 'Armature AI Labs <hello@mail.armatureailabs.com>', replyTo: 'hello@armatureailabs.com',
  dailyLimit: 200, pilotDailyLimit: 5, updatedAt: '2026-12-26T00:00:00Z', learners: { enrolled: 10, optedIn: 4, optedOut: 1, notAsked: 5 }, last30Days: [], recent: [], ...over });

it('lets the owner start a pilot and asks before going live', async () => {
  const setEmailMode = vi.fn(async (mode: string, pilot: string[]) => overview({ mode: mode as CourseEmailOverview['mode'], pilotRecipients: pilot,
    last30Days: mode === 'pilot' ? [{ kind: 'pick_up', pilot: true, state: 'delivered', emails: 2 }] : [] }));
  render(<CourseEmailPanel api={{ emailOverview: async () => overview(), setEmailMode }} defaultPilot="owner@example.org" />);
  expect(await screen.findByText('Off. Nothing is sent.')).toBeInTheDocument();
  expect(screen.getByText(/4 said yes, 1 said no, 5 not asked yet/)).toBeInTheDocument();
  expect(screen.getByLabelText('Pilot address')).toHaveValue('owner@example.org');
  fireEvent.click(screen.getByText('Start pilot'));
  await screen.findByText(/Pilot\. Each day/);
  expect(setEmailMode).toHaveBeenLastCalledWith('pilot', ['owner@example.org']);
  expect(screen.getByText('Pick up where you left off: 2 delivered')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Go live…'));
  expect(screen.getByText(/emails the 4 learners who said yes/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Go live'));
  await screen.findByText(/Live\. Learners who said yes/);
  expect(setEmailMode).toHaveBeenLastCalledWith('live', ['owner@example.org']);
});

it('stays hidden for anyone but the owner', async () => {
  const { container } = render(<CourseEmailPanel api={{ emailOverview: async () => { throw Object.assign(new Error('denied'), { code: '42501' }); }, setEmailMode: vi.fn() }} defaultPilot="" />);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(container).toBeEmptyDOMElement();
});
