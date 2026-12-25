import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import CourseAdmin from '../../course-app/CourseAdmin';
import { LearnerSummary, LearnerTable } from '../../course-app/LearnerDashboard';
import { learnersCsv, type CourseLearnerList, type CourseLearnerRow, type LearnerDashboardApi } from '../../course-app/learner-dashboard';
import type { AdminCourse, AdminDetail } from '../../course-app/admin-api';

const now = Date.now();
const daysAgo = (days: number) => new Date(now - days * 86400000).toISOString();
const base: Omit<CourseLearnerRow, 'userId' | 'name' | 'stage'> = { isStaff: false, enrolledAt: '2026-11-01T00:00:00Z', versionId: 'v2', version: 2, lessonsRead: 0, lessonsTotal: 10, lessonsUpdated: 0,
  lastActive: null, assignmentsPassed: 0, assignmentsTotal: 2, labs: [{ moduleId: 'm1', title: 'Lab 1', status: 'not_started' }], finalRoute: 'online_quiz', quiz: null, assessment: null };
const rows: CourseLearnerRow[] = [
  { ...base, userId: 'u1', name: 'Asha', email: 'asha@example.test', stage: 'active', lessonsRead: 6, lessonsUpdated: 1, lastActive: daysAgo(1), assignmentsPassed: 1, labs: [{ moduleId: 'm1', title: 'Lab 1', status: 'submitted' }] },
  { ...base, userId: 'u2', name: 'Ravi', email: 'ravi@example.test', stage: 'stalled', lessonsRead: 2, lastActive: daysAgo(20) },
  { ...base, userId: 'u3', name: '=HYPERLINK("x")', email: 'eve@example.test', stage: 'finished', lessonsRead: 10, lastActive: daysAgo(3), quiz: { passed: true, bestPercent: 90, attempts: 1 }, version: 1, versionId: 'v1' },
  { ...base, userId: 'u4', name: 'Owner', email: 'owner@example.test', isStaff: true, stage: 'not_started' },
];
function fakeApi(list: CourseLearnerList) {
  const learners = vi.fn(async () => list);
  const learnerSummary = vi.fn(async () => [{ courseId: 'c1', slug: 'robots', title: 'Robots', version: 2, hasLabs: true, enrolled: 3, activeLast7Days: 2, notStarted: 0, active: 1, stalled: 1, finished: 1, labsWaiting: 1 }]);
  return { api: { learners, learnerSummary } as LearnerDashboardApi, learners, learnerSummary };
}
const names = () => screen.getAllByRole('row').slice(1).map(row => within(row).getAllByRole('rowheader')[0].textContent);

it('lists learners, hides staff until asked, filters by stage and version and sorts by column', async () => {
  const { api, learners } = fakeApi({ access: 'emails', canExport: true, learners: rows });
  render(<LearnerTable api={api} courseId="c1" courseTitle="Robots" />);
  await screen.findByText('asha@example.test');
  expect(learners).toHaveBeenCalledWith('c1', 'view', expect.anything());
  expect(screen.queryByText(/Owner/)).not.toBeInTheDocument();
  expect(screen.getByText(/1 not started|0 not started/)).toHaveTextContent('0 not started · 1 active · 1 stalled · 1 finished');
  expect(screen.getByText('6 / 10')).toBeInTheDocument();
  expect(screen.getByText('1 updated since read')).toBeInTheDocument();
  expect(screen.getByText('Lab 1: submitted')).toBeInTheDocument();
  expect(screen.getByText('Quiz passed')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Stage'), { target: { value: 'stalled' } });
  expect(names()).toEqual([expect.stringContaining('Ravi')]);
  fireEvent.change(screen.getByLabelText('Stage'), { target: { value: 'all' } });
  fireEvent.change(screen.getByLabelText('Version'), { target: { value: '1' } });
  expect(names()).toEqual([expect.stringContaining('HYPERLINK')]);
  fireEvent.change(screen.getByLabelText('Version'), { target: { value: 'all' } });
  fireEvent.click(screen.getByLabelText(/Show staff accounts/));
  expect(screen.getByText(/Owner/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Lessons read' }));
  expect(names()[0]).toContain('HYPERLINK');
  fireEvent.click(screen.getByRole('button', { name: 'Lessons read' }));
  expect(names()[0]).toContain('Owner');
});

it('shows no email column data or export to accounts without email access', async () => {
  const { api } = fakeApi({ access: 'labs', canExport: false, learners: rows.map(({ email: _email, ...row }) => row) });
  render(<LearnerTable api={api} courseId="c1" courseTitle="Robots" />);
  await screen.findByText('Asha');
  expect(screen.queryByText(/@example.test/)).not.toBeInTheDocument();
  expect(screen.queryByText('Export CSV')).not.toBeInTheDocument();
  expect(screen.getByText(/Email addresses are shown to the owner only/)).toBeInTheDocument();
});

it('exports through a logged export call', async () => {
  const { api, learners } = fakeApi({ access: 'emails', canExport: true, learners: rows });
  const create = vi.fn(() => 'blob:x'); const revoke = vi.fn();
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  render(<LearnerTable api={api} courseId="c1" courseTitle="Robots in the Real World" />);
  fireEvent.click(await screen.findByText('Export CSV'));
  await waitFor(() => expect(click).toHaveBeenCalled());
  expect(learners).toHaveBeenLastCalledWith('c1', 'export');
  expect(create).toHaveBeenCalled();
  click.mockRestore();
});

it('writes a CSV that spreadsheets will not run as formulas', () => {
  const csv = learnersCsv(rows);
  expect(csv.split('\r\n')[0]).toBe('Name,Email,Staff,Enrolled,Version,Lessons read,Lessons total,Last active,Assignments passed,Assignments total,Labs,Final assessment,Stage');
  expect(csv).toContain(`"'=HYPERLINK(""x"")",eve@example.test,no,2026-11-01,1,10,10`);
  expect(csv).toContain('Lab 1: submitted');
});

it('shows the summary across courses and opens a course', async () => {
  const { api } = fakeApi({ access: 'emails', canExport: true, learners: rows });
  const onOpen = vi.fn();
  render(<LearnerSummary api={api} onOpen={onOpen} />);
  await screen.findByText(/3 enrolled · 2 active in the last 7 days · 1 stalled · 1 finished · 1 lab checkpoints waiting/);
  fireEvent.click(screen.getByRole('button', { name: 'Robots' }));
  expect(onOpen).toHaveBeenCalledWith('c1', 'Robots');
});

it('opens a course on its Learners tab from the admin home', async () => {
  const course = { versionId: 'v2', courseId: 'c1', slug: 'robots', version: 2, title: 'Robots', description: 'x', status: 'published', accessTier: 'free', finalAssessmentRoute: 'online_quiz', labPolicyStatus: 'none', moduleCount: 1, lessonCount: 1, revision: 1, reviewedRevision: 1 } as AdminCourse;
  const handler = vi.fn(async (name: string) => {
    if (name === 'admin_list_course_versions') return { data: [course] };
    if (name === 'admin_course_learner_summary') return { data: [{ courseId: 'c1', slug: 'robots', title: 'Robots', version: 2, hasLabs: false, enrolled: 1, activeLast7Days: 1, notStarted: 0, active: 1, stalled: 0, finished: 0, labsWaiting: 0 }] };
    if (name === 'admin_get_course_version') return { data: { course, modules: [], labRequirements: [], audit: [] } satisfies AdminDetail };
    if (name === 'admin_course_learners') return { data: { access: 'rows', canExport: false, learners: [rows[1]] } };
    throw new Error(`Unexpected RPC ${name}`);
  });
  const client = { rpc: (name: string) => { const promise = handler(name); return Object.assign(promise, { abortSignal: () => promise }); } } as unknown as SupabaseClient;
  render(<CourseAdmin client={client} session={{ user: { id: 'a' } } as Session} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Robots' }));
  await screen.findByText('Ravi');
  expect(screen.getByRole('button', { name: 'Learners' })).toHaveAttribute('aria-current', 'page');
});
