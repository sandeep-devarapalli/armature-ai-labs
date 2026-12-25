import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import CourseAdmin from '../../course-app/CourseAdmin';
import type { AdminCourse, AdminDetail } from '../../course-app/admin-api';

const session = { user: { id: 'admin-a' }, access_token: 'token-a' } as Session;
const common = { courseId: 'c1', slug: 'synthetic', description: 'Course', accessTier: 'free', finalAssessmentRoute: 'online_quiz', labPolicyStatus: 'none', moduleCount: 1, lessonCount: 1, reviewedRevision: 1, revision: 1 } as const;
const counts = { learners: 8, enrolmentsAdded: 8, progressCopied: 120, progressInChangedLessons: 4, progressNotCarried: 0, assignmentsCopied: 3, assignmentsCodeOnly: 1, assignmentsNotCarried: 0,
  labSubmissionsCopied: 0, labDraftsAdapted: 0, labSubmissionsForAssessor: 0, labSubmissionsNotCarried: 0, quizAttemptsCopied: 2, quizAttemptsNotCarried: 0, assessmentResultsCopied: 0, withdrawsSource: true };
interface Reply { data?: unknown; error?: { code: string; message?: string } }
function fixture() {
  let versions: AdminCourse[] = [
    { ...common, versionId: 'v1', version: 1, title: 'Robots v1', status: 'published' } as AdminCourse,
    { ...common, versionId: 'v2', version: 2, title: 'Robots v2', status: 'published' } as AdminCourse,
  ];
  let moves: unknown[] = [];
  const handler = vi.fn(async (name: string, args: Record<string, unknown>): Promise<Reply> => {
    if (name === 'admin_list_course_versions') return { data: versions };
    if (name === 'admin_get_course_version') return { data: { course: versions.find(item => item.versionId === args.p_version_id)!, modules: [], labRequirements: [], audit: [] } satisfies AdminDetail };
    if (name === 'admin_list_course_moves') return { data: moves };
    if (name === 'admin_move_course_learners') {
      if (args.p_dry_run) return { data: { ...counts, dryRun: true, labForAssessor: [] } };
      versions = versions.map(item => item.versionId === 'v1' ? { ...item, status: 'withdrawn' } : item);
      moves = [{ id: 'mv1', fromVersion: 1, toVersion: 2, actorId: 'admin-a-uuid', note: String(args.p_note), counts, withdrewSource: true, createdAt: '2026-12-25T10:00:00Z' }];
      return { data: { ...counts, dryRun: false } };
    }
    throw new Error(`Unexpected RPC ${name}`);
  });
  const client = { rpc: (name: string, args: Record<string, unknown>) => { const promise = handler(name, args); return Object.assign(promise, { abortSignal: () => promise }); } } as unknown as SupabaseClient;
  return { client, handler };
}
async function openV1() {
  await screen.findByRole('option', { name: /Robots v2/ });
  fireEvent.click(screen.getByLabelText(/Show earlier versions/));
  await screen.findByRole('option', { name: /Robots v1/ });
  fireEvent.change(screen.getByLabelText('Course version'), { target: { value: 'v1' } });
  await screen.findByLabelText('Course title');
  fireEvent.click(screen.getByRole('button', { name: 'Move learners' }));
  await screen.findByText('No learners have been moved for this course.');
}

it('previews a move without changing anything, then moves with the previewed counts', async () => {
  const { client, handler } = fixture();
  render(<CourseAdmin client={client} session={session} />); await openV1();
  fireEvent.change(screen.getByLabelText('Move learners to'), { target: { value: 'v2' } });
  expect(screen.getByText('Preview the move')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Change or review note'), { target: { value: 'Figures fixed in v2' } });
  fireEvent.click(screen.getByText('Preview the move'));
  await screen.findByText('Preview: nothing has changed yet');
  expect(handler).toHaveBeenCalledWith('admin_move_course_learners', expect.objectContaining({ p_from: 'v1', p_to: 'v2', p_dry_run: true, p_expected: null }));
  expect(screen.getByRole('row', { name: /Learners on this version 8/ })).toBeInTheDocument();
  const move = screen.getAllByRole('button', { name: 'Move learners' }).find(item => item.classList.contains('primary'))!;
  expect(move).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/I have checked these numbers/));
  fireEvent.click(move);
  await screen.findByText(/Learners moved/);
  expect(handler).toHaveBeenCalledWith('admin_move_course_learners', expect.objectContaining({ p_dry_run: false, p_note: 'Figures fixed in v2', p_expected: expect.objectContaining({ learners: 8 }) }));
  await waitFor(() => expect(screen.getByText(/Version 1 · withdrawn/)).toBeInTheDocument());
});

it('offers no target when there is no later published version', async () => {
  const { client } = fixture();
  render(<CourseAdmin client={client} session={session} />);
  await screen.findByRole('option', { name: /Robots v2/ });
  fireEvent.change(screen.getByLabelText('Course version'), { target: { value: 'v2' } });
  await screen.findByLabelText('Course title');
  fireEvent.click(screen.getByRole('button', { name: 'Move learners' }));
  await screen.findByText('No later published version of this course exists yet.');
});
