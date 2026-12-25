// Learner progress dashboard: read-only staff views backed by admin_course_learner_summary and admin_course_learners.
export type LearnerStage = 'not_started' | 'active' | 'stalled' | 'finished';
export type LabChipStatus = 'not_started' | 'draft' | 'submitted' | 'returned' | 'approved';
export interface CourseLearnerSummary {
  courseId: string; slug: string; title: string; version: number; hasLabs: boolean;
  enrolled: number; activeLast7Days: number; notStarted: number; active: number; stalled: number; finished: number; labsWaiting: number;
}
export interface CourseLearnerRow {
  userId: string; name: string | null; email?: string; isStaff: boolean; enrolledAt: string;
  versionId: string; version: number; lessonsRead: number; lessonsTotal: number; lessonsUpdated: number;
  lastActive: string | null; assignmentsPassed: number; assignmentsTotal: number | null;
  labs: { moduleId: string; title: string; status: LabChipStatus }[] | null;
  finalRoute: 'unassigned' | 'online_quiz' | 'lab_written_and_practical';
  quiz: { passed: boolean; bestPercent: number | null; attempts: number } | null;
  assessment: { writtenPassed: boolean | null; practicalPassed: boolean | null; passedAt: string | null } | null;
  stage: LearnerStage;
}
export interface CourseLearnerList { access: 'emails' | 'rows' | 'labs'; canExport: boolean; learners: CourseLearnerRow[] }

type Rpc = <T>(name: string, args?: Record<string, unknown>, signal?: AbortSignal) => Promise<T>;
export function learnerDashboardCalls(rpc: Rpc) {
  return {
    learnerSummary: (signal?: AbortSignal) => rpc<CourseLearnerSummary[]>('admin_course_learner_summary', {}, signal),
    learners: (courseId: string, purpose: 'view' | 'export' = 'view', signal?: AbortSignal) => rpc<CourseLearnerList>('admin_course_learners', { p_course_id: courseId, p_purpose: purpose }, signal),
  };
}
export type LearnerDashboardApi = ReturnType<typeof learnerDashboardCalls>;

export const stageLabels: Record<LearnerStage, string> = { not_started: 'Not started', active: 'Active', stalled: 'Stalled', finished: 'Finished' };

export function finalAssessmentText(row: CourseLearnerRow): string {
  if (row.finalRoute === 'online_quiz') {
    if (!row.quiz || !row.quiz.attempts) return 'No attempt';
    return row.quiz.passed ? 'Quiz passed' : `Best ${Math.round(row.quiz.bestPercent ?? 0)}%`;
  }
  if (row.finalRoute === 'lab_written_and_practical') {
    if (row.assessment?.passedAt) return 'Passed';
    const part = (value: boolean | null | undefined) => value === true ? 'passed' : value === false ? 'not passed' : 'pending';
    return `Written ${part(row.assessment?.writtenPassed)}, practical ${part(row.assessment?.practicalPassed)}`;
  }
  return 'Not set';
}

// CSV for the owner's export. Cells starting with = + - @ are prefixed so spreadsheets do not run them as formulas.
export function learnersCsv(rows: CourseLearnerRow[]): string {
  const cell = (value: unknown) => {
    let text = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const header = ['Name', 'Email', 'Staff', 'Enrolled', 'Version', 'Lessons read', 'Lessons total', 'Last active', 'Assignments passed', 'Assignments total', 'Labs', 'Final assessment', 'Stage'];
  const lines = rows.map(row => [row.name, row.email, row.isStaff ? 'yes' : 'no', row.enrolledAt.slice(0, 10), row.version, row.lessonsRead, row.lessonsTotal,
    row.lastActive?.slice(0, 10) ?? '', row.assignmentsPassed, row.assignmentsTotal ?? '', (row.labs ?? []).map(lab => `${lab.title}: ${lab.status.replace('_', ' ')}`).join('; '),
    finalAssessmentText(row), stageLabels[row.stage]].map(cell).join(','));
  return [header.join(','), ...lines].join('\r\n') + '\r\n';
}
