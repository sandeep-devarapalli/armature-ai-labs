-- Learner progress dashboard (26 December 2026). Read-only views of existing learner records for staff:
--   admin_course_learner_summary(): one row per course with enrolled, active in the last 7 days, not started, active,
--     stalled (no activity for 14 days), finished, and lab checkpoints waiting for an assessor.
--   admin_course_learners(course, purpose): one row per learner of a course, in the version they are on now (the latest
--     version they are enrolled in): lessons read, last active, assignments passed, lab checkpoints, final assessment, stage.
-- Who sees what: the owner (super_admin) sees learner email addresses and may export; course admins see the rows without
-- email addresses; lab assessors see the rows without email addresses for courses with labs only. Each learner list view
-- and each export writes a row to private.course_learner_access_log. Staff accounts are flagged and left out of the counts.
begin;

create table private.course_learner_access_log (
 id bigint generated always as identity primary key,
 actor_id uuid not null references auth.users(id),
 course_id uuid not null references public.courses(id),
 purpose text not null check (purpose in ('view','export')),
 row_count integer not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table private.course_learner_access_log enable row level security;
revoke all on private.course_learner_access_log from public, anon, authenticated;
grant all on private.course_learner_access_log to service_role;

-- 'emails' (owner), 'rows' (course admins), 'labs' (lab assessors: lab courses, no emails), or null.
create function private.course_dashboard_access() returns text
language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null then null
  when private.course_is_admin() and private.is_staff(array['super_admin']::public.staff_role[]) then 'emails'
  when private.course_is_admin() then 'rows'
  when private.course_lab_reviewer() then 'labs' end;
$$;

create function private.course_has_labs(p_course_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.course_versions v where v.course_id=p_course_id and v.status<>'draft'
  and (v.final_assessment_route='lab_written_and_practical' or v.lab_policy_status='configured'));
$$;

-- Learner rows of one course without access checks or email addresses. p_detail adds assignment totals and lab chips,
-- which read lesson bodies; the summary leaves them out.
create function private.course_learner_rows(p_course_id uuid, p_detail boolean) returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 return query
 with ver as (select v.id, v.version, v.final_assessment_route route from public.course_versions v where v.course_id=p_course_id),
 enr as (select e.user_id, min(e.enrolled_at) enrolled_at, (array_agg(e.course_version_id order by v.version desc))[1] cur
  from public.course_enrollments e join ver v on v.id=e.course_version_id group by e.user_id),
 totals as (select l.course_version_id vid, count(*) lessons from public.course_lessons l where l.course_version_id in (select cur from enr) group by 1),
 code as (select l.course_version_id vid, count(*) blocks from public.course_lessons l join private.course_lesson_content c on c.lesson_id=l.id
  cross join lateral jsonb_array_elements(c.blocks) b(v)
  where p_detail and l.course_version_id in (select cur from enr) and c.blocks @> '[{"type":"code_assignment"}]' and b.v->>'type'='code_assignment' group by 1),
 rows as (
  select e.user_id, e.enrolled_at, e.cur, cv.version, cv.route,
   coalesce(t.lessons,0) lessons_total,
   (select count(*) from public.course_lesson_progress p where p.user_id=e.user_id and p.course_version_id=e.cur and p.read_at is not null) lessons_read,
   (select count(*) from public.course_lesson_progress p where p.user_id=e.user_id and p.course_version_id=e.cur and p.read_at is not null and p.content_updated_at is not null) lessons_updated,
   greatest(
    (select max(p.updated_at) from public.course_lesson_progress p where p.user_id=e.user_id and p.course_version_id in (select id from ver)),
    (select max(w.updated_at) from private.course_assignment_work w where w.user_id=e.user_id and w.course_version_id in (select id from ver)),
    (select max(coalesce(a.submitted_at,a.started_at)) from private.course_final_quiz_attempts a where a.user_id=e.user_id and a.course_version_id in (select id from ver)),
    (select max(s.updated_at) from private.course_lab_submissions s where s.user_id=e.user_id and s.course_version_id in (select id from ver))) last_active,
   (select count(*) from private.course_assignment_work w where w.user_id=e.user_id and w.course_version_id=e.cur and w.best_total>0 and w.best_passed=w.best_total) assignments_passed,
   coalesce(k.blocks,0) assignments_total,
   (select jsonb_build_object('passed',coalesce(bool_or(a.passed),false),'bestPercent',max(a.percent),'attempts',count(a.submitted_at))
     from private.course_final_quiz_attempts a where a.user_id=e.user_id and a.course_version_id=e.cur) quiz,
   (select jsonb_build_object('writtenPassed',r.written_passed,'practicalPassed',r.practical_passed,'passedAt',r.passed_at)
     from private.course_assessment_results r where r.user_id=e.user_id and r.course_version_id=e.cur) results,
   case when p_detail then (select coalesce(jsonb_agg(jsonb_build_object('moduleId',m.id,'title',m.title,'status',coalesce(s.status,'not_started')) order by m.position),'[]'::jsonb)
     from private.course_lab_forms f join public.course_modules m on m.id=f.module_id
     left join private.course_lab_submissions s on s.user_id=e.user_id and s.course_version_id=f.course_version_id and s.module_id=f.module_id
     where f.course_version_id=e.cur) end labs,
   exists(select 1 from public.staff_roles r where r.user_id=e.user_id) is_staff,
   (select nullif(pr.display_name,'') from public.profiles pr where pr.id=e.user_id) display_name
  from enr e join ver cv on cv.id=e.cur left join totals t on t.vid=e.cur left join code k on k.vid=e.cur)
 select jsonb_build_object('userId',r.user_id,'name',r.display_name,'isStaff',r.is_staff,'enrolledAt',r.enrolled_at,
  'versionId',r.cur,'version',r.version,'lessonsRead',r.lessons_read,'lessonsTotal',r.lessons_total,'lessonsUpdated',r.lessons_updated,
  'lastActive',r.last_active,'assignmentsPassed',r.assignments_passed,'assignmentsTotal',case when p_detail then r.assignments_total end,
  'labs',r.labs,'finalRoute',r.route,'quiz',r.quiz,'assessment',r.results,
  'stage',case when coalesce((r.quiz->>'passed')::boolean,false) or r.results->>'passedAt' is not null then 'finished'
   when r.last_active is null then 'not_started' when r.last_active < now()-interval '14 days' then 'stalled' else 'active' end)
 from rows r;
end;
$$;

create function public.admin_course_learner_summary() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a text := private.course_dashboard_access();
begin
 if a is null then raise exception 'Learner dashboard access denied' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(x order by x->>'title') from (
  select jsonb_build_object('courseId',c.id,'slug',c.slug,'title',lv.title,'version',lv.version,'hasLabs',private.course_has_labs(c.id),
   'enrolled',count(r.j) filter (where not (r.j->>'isStaff')::boolean),
   'activeLast7Days',count(r.j) filter (where not (r.j->>'isStaff')::boolean and (r.j->>'lastActive')::timestamptz >= now()-interval '7 days'),
   'notStarted',count(r.j) filter (where not (r.j->>'isStaff')::boolean and r.j->>'stage'='not_started'),
   'active',count(r.j) filter (where not (r.j->>'isStaff')::boolean and r.j->>'stage'='active'),
   'stalled',count(r.j) filter (where not (r.j->>'isStaff')::boolean and r.j->>'stage'='stalled'),
   'finished',count(r.j) filter (where not (r.j->>'isStaff')::boolean and r.j->>'stage'='finished'),
   'labsWaiting',(select count(*) from private.course_lab_submissions s join public.course_versions v on v.id=s.course_version_id where v.course_id=c.id and s.status='submitted')) x
  from public.courses c
  join lateral (select v.title, v.version from public.course_versions v where v.course_id=c.id and v.status='published' order by v.version desc limit 1) lv on true
  left join lateral private.course_learner_rows(c.id, false) r(j) on true
  where a<>'labs' or private.course_has_labs(c.id)
  group by c.id, c.slug, lv.title, lv.version) s), '[]'::jsonb);
end;
$$;

-- Not stable: it writes the access log.
create function public.admin_course_learners(p_course_id uuid, p_purpose text default 'view') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a text := private.course_dashboard_access(); rows jsonb;
begin
 if a is null or (a='labs' and not private.course_has_labs(p_course_id)) then raise exception 'Learner dashboard access denied' using errcode='42501'; end if;
 if p_purpose is null or p_purpose not in ('view','export') then raise exception 'Unknown purpose' using errcode='22023'; end if;
 if p_purpose='export' and a<>'emails' then raise exception 'Only the owner can export learner lists' using errcode='42501'; end if;
 if not exists(select 1 from public.courses where id=p_course_id) then raise exception 'Course not found' using errcode='22023'; end if;
 select coalesce(jsonb_agg(case when a='emails' then r.j || jsonb_build_object('email',u.email) else r.j end
   order by (r.j->>'isStaff')::boolean, r.j->>'lastActive' desc nulls last, r.j->>'enrolledAt'), '[]'::jsonb)
  into rows from private.course_learner_rows(p_course_id, true) r(j) join auth.users u on u.id=(r.j->>'userId')::uuid;
 insert into private.course_learner_access_log(actor_id, course_id, purpose, row_count) values (auth.uid(), p_course_id, p_purpose, jsonb_array_length(rows));
 return jsonb_build_object('access',a,'canExport',a='emails','learners',rows);
end;
$$;

revoke all on function private.course_dashboard_access(), private.course_has_labs(uuid), private.course_learner_rows(uuid,boolean) from public, anon, authenticated;
revoke all on function public.admin_course_learner_summary(), public.admin_course_learners(uuid,text) from public, anon;
grant execute on function public.admin_course_learner_summary(), public.admin_course_learners(uuid,text) to authenticated;
commit;
