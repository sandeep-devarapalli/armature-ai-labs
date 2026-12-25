-- Moving learners to a new course version (25 December 2026).
-- admin_move_course_learners moves every learner of one version of a course to a later published version of the same
-- course and carries their work lesson by lesson through course_lessons.source_id: enrolment, reading progress,
-- assignment work, lab submissions, assessment results and final quiz attempts. A dry run returns the same counts and
-- changes nothing; a real run may be required to match the dry run's counts exactly. Old-version rows are never
-- changed or deleted, so a move can be inspected afterwards. A published source version is withdrawn in the same
-- transaction. Rows the learner already has in the target version are never overwritten.
begin;

create table private.course_version_moves (
 id uuid primary key default extensions.gen_random_uuid(),
 course_id uuid not null references public.courses(id),
 from_version_id uuid not null references public.course_versions(id),
 to_version_id uuid not null references public.course_versions(id),
 actor_id uuid not null references auth.users(id),
 note text not null check (length(btrim(note)) between 1 and 2000),
 counts jsonb not null,
 withdrew_source boolean not null,
 created_at timestamptz not null default clock_timestamp(),
 unique (from_version_id, to_version_id)
);
alter table private.course_version_moves enable row level security;
alter table private.course_admin_audit drop constraint course_admin_audit_action_check;
alter table private.course_admin_audit add constraint course_admin_audit_action_check
 check (action in ('metadata','lesson','labs','review','publish','withdraw','clone','cover','final_quiz','move_learners'));
revoke all on private.course_version_moves from public, anon, authenticated;
grant all on private.course_version_moves to service_role;

-- A lesson whose content changed in a move keeps the learner's progress and shows "updated since you read it"
-- until they read it to the end again.
alter table public.course_lesson_progress add column content_updated_at timestamptz;

-- Position in a changed lesson: the block the learner was on if its id survives, else the nearest earlier surviving block.
create function private.course_map_block(p_old jsonb, p_new jsonb, p_index integer) returns integer
language plpgsql immutable set search_path='' as $$
declare k integer; pos integer;
begin
 if p_index is null or p_index < 0 then return 0; end if;
 k := least(p_index, greatest(jsonb_array_length(p_old) - 1, 0));
 while k >= 0 loop
  select (o - 1)::integer into pos from jsonb_array_elements(p_new) with ordinality e(b, o) where e.b->>'id' = p_old->k->>'id' limit 1;
  if pos is not null then return pos; end if;
  k := k - 1;
 end loop;
 return 0;
end;
$$;

create function public.admin_move_course_learners(p_from uuid, p_to uuid, p_dry_run boolean, p_note text, p_expected jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare f public.course_versions; t public.course_versions; c jsonb; r bigint; bank_ok boolean; policy_ok boolean; u uuid;
begin
 perform private.course_admin_require();
 if p_note is null or length(btrim(p_note)) not between 1 and 2000 then raise exception 'A note is required (maximum 2000 characters)' using errcode='22023'; end if;
 if p_dry_run is null then raise exception 'Choose a dry run or a move' using errcode='22023'; end if;
 select * into f from public.course_versions where id=p_from for update;
 select * into t from public.course_versions where id=p_to for update;
 if f.id is null or t.id is null or f.course_id<>t.course_id or f.id=t.id then raise exception 'Both versions must belong to the same course' using errcode='22023'; end if;
 if t.status<>'published' or t.version<=f.version then raise exception 'Learners can only move to a later published version' using errcode='22023'; end if;
 if f.status not in ('published','withdrawn') then raise exception 'Only a published or withdrawn version has learners to move' using errcode='22023'; end if;
 if exists(select 1 from private.course_version_moves where from_version_id=p_from and to_version_id=p_to) then raise exception 'These learners were already moved' using errcode='22023'; end if;

 -- Working tables live until the end of the transaction; a second call in the same transaction (dry run then move) replaces them.
 if to_regclass('pg_temp.mv_lessons') is not null then
  drop table pg_temp.mv_lessons, pg_temp.mv_learners, pg_temp.mv_progress, pg_temp.mv_work, pg_temp.mv_labs, pg_temp.mv_attempts, pg_temp.mv_results;
 end if;
 -- Lessons matched by source_id; "same" when the stored blocks are identical.
 create temporary table mv_lessons on commit drop as
  select a.id from_id, b.id to_id, ca.blocks old_blocks, cb.blocks new_blocks, ca.blocks = cb.blocks same
  from public.course_lessons a join private.course_lesson_content ca on ca.lesson_id=a.id
  join public.course_lessons b on b.course_version_id=p_to and b.source_id=a.source_id join private.course_lesson_content cb on cb.lesson_id=b.id
  where a.course_version_id=p_from;
 create temporary table mv_learners on commit drop as
  select e.user_id, e.enrolled_at, not exists(select 1 from public.course_enrollments x where x.user_id=e.user_id and x.course_version_id=p_to) is_new
  from public.course_enrollments e where e.course_version_id=p_from;
 create temporary table mv_progress on commit drop as
  select p.user_id, m.to_id, m.same, p.read_at, p.updated_at,
   case when m.same then p.last_block else private.course_map_block(m.old_blocks, m.new_blocks, p.last_block) end last_block
  from public.course_lesson_progress p join mv_lessons m on m.from_id=p.lesson_id
  where p.course_version_id=p_from and not exists(select 1 from public.course_lesson_progress x where x.user_id=p.user_id and x.lesson_id=m.to_id);
 -- Assignment work: the block must still exist in the target lesson; unchanged block = code and results, changed = code only
 -- (limited to the files that are still editable).
 create temporary table mv_work on commit drop as
  select w.*, m.to_id, ob.b = nb.b same,
   (select coalesce(jsonb_object_agg(j.k, j.v), '{}'::jsonb) from jsonb_each(w.files) j(k, v)
     where j.k in (select fl.v->>'name' from jsonb_array_elements(nb.b->'content'->'files') fl(v) where (fl.v->>'editable')::boolean)) kept_files
  from private.course_assignment_work w join mv_lessons m on m.from_id=w.lesson_id
  join lateral (select e.v b from jsonb_array_elements(m.old_blocks) e(v) where e.v->>'id'=w.block_id limit 1) ob on true
  join lateral (select e.v b from jsonb_array_elements(m.new_blocks) e(v) where e.v->>'id'=w.block_id and e.v->>'type'='code_assignment' limit 1) nb on true
  where w.course_version_id=p_from and not exists(select 1 from private.course_assignment_work x where x.user_id=w.user_id and x.lesson_id=m.to_id and x.block_id=w.block_id);
 -- Lab submissions: module matched by source_id and the target must have a lab form.
 create temporary table mv_labs on commit drop as
  select s.*, mt.id to_module, ft.fields to_fields, ff.fields = ft.fields same,
   case when ff.fields = ft.fields then 'copy' when s.status in ('draft','returned') then 'draft' else 'review' end how
  from private.course_lab_submissions s join public.course_modules mf on mf.id=s.module_id
  join private.course_lab_forms ff on ff.course_version_id=s.course_version_id and ff.module_id=s.module_id
  join public.course_modules mt on mt.course_version_id=p_to and mt.source_id=mf.source_id
  join private.course_lab_forms ft on ft.course_version_id=p_to and ft.module_id=mt.id
  where s.course_version_id=p_from and not exists(select 1 from private.course_lab_submissions x where x.user_id=s.user_id and x.course_version_id=p_to and x.module_id=mt.id);
 -- Final quiz attempts carry only when every question of the old quiz is in the new one.
 select coalesce((select bool_and(exists(select 1 from jsonb_array_elements(qt.questions) n(v) where n.v->>'id'=o.v->>'id')) from jsonb_array_elements(qf.questions) o(v)), false)
  into bank_ok from private.course_final_quizzes qf join private.course_final_quizzes qt on qt.course_version_id=p_to where qf.course_version_id=p_from;
 create temporary table mv_attempts on commit drop as
  select a.* from private.course_final_quiz_attempts a
  where a.course_version_id=p_from and a.submitted_at is not null and coalesce(bank_ok,false)
   and not exists(select 1 from private.course_final_quiz_attempts x where x.user_id=a.user_id and x.course_version_id=p_to);
 -- Written test and practical results carry when the lab policy is unchanged.
 select exists(select 1 from private.course_lab_policies pf join private.course_lab_policies pt on pt.course_version_id=p_to
  where pf.course_version_id=p_from and pf.written_total=pt.written_total and pf.written_pass_percent=pt.written_pass_percent) into policy_ok;
 create temporary table mv_results on commit drop as
  select r.* from private.course_assessment_results r
  where r.course_version_id=p_from and policy_ok and not exists(select 1 from private.course_assessment_results x where x.user_id=r.user_id and x.course_version_id=p_to);

 c := jsonb_build_object(
  'learners', (select count(*) from mv_learners),
  'enrolmentsAdded', (select count(*) from mv_learners where is_new),
  'progressCopied', (select count(*) from mv_progress where same),
  'progressInChangedLessons', (select count(*) from mv_progress where not same),
  'progressNotCarried', (select count(*) from public.course_lesson_progress p where p.course_version_id=p_from) - (select count(*) from mv_progress),
  'assignmentsCopied', (select count(*) from mv_work where same),
  'assignmentsCodeOnly', (select count(*) from mv_work where not same),
  'assignmentsNotCarried', (select count(*) from private.course_assignment_work w where w.course_version_id=p_from) - (select count(*) from mv_work),
  'labSubmissionsCopied', (select count(*) from mv_labs where how='copy'),
  'labDraftsAdapted', (select count(*) from mv_labs where how='draft'),
  'labSubmissionsForAssessor', (select count(*) from mv_labs where how='review'),
  'labSubmissionsNotCarried', (select count(*) from private.course_lab_submissions s where s.course_version_id=p_from) - (select count(*) from mv_labs),
  'quizAttemptsCopied', (select count(*) from mv_attempts),
  'quizAttemptsNotCarried', (select count(*) from private.course_final_quiz_attempts a where a.course_version_id=p_from) - (select count(*) from mv_attempts),
  'assessmentResultsCopied', (select count(*) from mv_results),
  'withdrawsSource', f.status='published');
 if p_dry_run then
  return c || jsonb_build_object('dryRun', true, 'labForAssessor',
   coalesce((select jsonb_agg(jsonb_build_object('userId',user_id,'moduleId',module_id,'status',status)) from mv_labs where how='review'), '[]'::jsonb));
 end if;
 if p_expected is not null and p_expected - 'dryRun' - 'labForAssessor' is distinct from c then
  raise exception 'Counts changed since the dry run; run the dry run again' using errcode='PT409';
 end if;

 insert into public.course_enrollments(user_id, course_version_id, enrolled_at) select user_id, p_to, enrolled_at from mv_learners where is_new;
 insert into public.course_lesson_progress(user_id, course_version_id, lesson_id, last_block, read_at, updated_at, content_updated_at)
  select user_id, p_to, to_id, last_block, read_at, updated_at, case when same then null else clock_timestamp() end from mv_progress;
 insert into private.course_assignment_work(user_id, course_version_id, lesson_id, block_id, files, last_kind, last_passed, last_total, last_run_at, best_passed, best_total, best_at, created_at, updated_at)
  select user_id, p_to, to_id, block_id, case when same then files else kept_files end,
   case when same then last_kind end, case when same then last_passed end, case when same then last_total end, case when same then last_run_at end,
   case when same then best_passed end, case when same then best_total end, case when same then best_at end, created_at, updated_at from mv_work;
 insert into private.course_lab_submissions(user_id, course_version_id, module_id, status, field_values, notes, photos, share_consent, created_at, updated_at, submitted_at, reviewed_at, reviewed_by, review_comment)
  select user_id, p_to, to_module,
   case when how='copy' then status else 'draft' end,
   case when how='copy' then field_values else (select coalesce(jsonb_object_agg(j.k, j.v), '{}'::jsonb) from jsonb_each(field_values) j(k, v) where j.k in (select fd.v->>'key' from jsonb_array_elements(to_fields) fd(v))) end,
   notes, photos, share_consent, created_at, updated_at,
   case when how='copy' then submitted_at end, case when how='copy' then reviewed_at end, case when how='copy' then reviewed_by end, case when how='copy' then review_comment end
  from mv_labs where how in ('copy','draft');
 insert into private.course_final_quiz_attempts(user_id, course_version_id, started_at, expires_at, submitted_at, outcome, answers, question_count, correct_count, percent, passed)
  select user_id, p_to, started_at, expires_at, submitted_at, outcome, answers, question_count, correct_count, percent, passed from mv_attempts;
 insert into private.course_assessment_results(user_id, course_version_id, written_score, written_total, written_passed, written_at, written_by, practical_passed, practical_notes, practical_at, practical_by)
  select user_id, p_to, written_score, written_total, written_passed, written_at, written_by, practical_passed, practical_notes, practical_at, practical_by from mv_results;
 for u in select user_id from mv_results loop perform private.course_lab_refresh_pass(u, p_to); end loop;
 if f.status='published' then
  perform public.admin_withdraw_course_version(p_from, f.revision, left('Learners moved to version ' || t.version || ': ' || btrim(p_note), 2000));
 end if;
 insert into private.course_version_moves(course_id, from_version_id, to_version_id, actor_id, note, counts, withdrew_source)
  values (f.course_id, p_from, p_to, auth.uid(), btrim(p_note), c, f.status='published');
 insert into private.course_admin_audit(course_version_id, actor_id, action, revision, note)
  values (p_to, auth.uid(), 'move_learners', t.revision, left('Moved ' || (c->>'learners') || ' learners from version ' || f.version || ': ' || btrim(p_note), 2000));
 return c || jsonb_build_object('dryRun', false);
end;
$$;

-- Moves recorded for a course, newest first (admin screen).
create function public.admin_list_course_moves(p_course_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform private.course_admin_require();
 return coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'fromVersion',vf.version,'toVersion',vt.version,'actorId',m.actor_id,'note',m.note,'counts',m.counts,
  'withdrewSource',m.withdrew_source,'createdAt',m.created_at) order by m.created_at desc)
  from private.course_version_moves m join public.course_versions vf on vf.id=m.from_version_id join public.course_versions vt on vt.id=m.to_version_id
  where m.course_id=p_course_id), '[]'::jsonb);
end;
$$;

-- Learners see whether a lesson changed after they read it.
create or replace function public.get_my_course_progress(p_version_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Course access denied' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('lessonId',p.lesson_id,'lastBlock',p.last_block,
  'readAt',p.read_at,'updatedAt',p.updated_at,'contentUpdatedAt',p.content_updated_at) order by p.updated_at,p.lesson_id)
  from public.course_lesson_progress p where p.user_id=auth.uid() and p.course_version_id=p_version_id),'[]'::jsonb);
end;
$$;

-- Reading a changed lesson to the end again clears its "updated" mark.
create or replace function public.save_course_lesson_progress(p_lesson_id uuid,p_last_block integer,p_read boolean default false)
returns public.course_lesson_progress language plpgsql security definer set search_path='' as $$
declare v_lesson public.course_lessons; v_count integer; v_result public.course_lesson_progress;
begin
 select l.* into v_lesson from public.course_lessons l where l.id=p_lesson_id;
 if not found or not private.course_can_learn(v_lesson.course_version_id) or not exists(
 select 1 from public.course_enrollments e where e.user_id=auth.uid() and e.course_version_id=v_lesson.course_version_id)
 then raise exception 'Course access denied' using errcode='42501'; end if;
 select jsonb_array_length(blocks) into v_count from private.course_lesson_content where lesson_id=p_lesson_id;
 if p_last_block is null or p_last_block<0 or v_count is null or p_last_block>=greatest(v_count,1) or p_read is null
 then raise exception 'Invalid lesson position' using errcode='22023'; end if;
 insert into public.course_lesson_progress(user_id,course_version_id,lesson_id,last_block,read_at)
 values(auth.uid(),v_lesson.course_version_id,p_lesson_id,p_last_block,case when p_read then now() end)
 on conflict(user_id,lesson_id) do update set last_block=excluded.last_block,
 read_at=coalesce(course_lesson_progress.read_at,excluded.read_at),updated_at=now(),
 content_updated_at=case when p_read then null else course_lesson_progress.content_updated_at end returning * into v_result;
 return v_result;
end;
$$;

-- Lab saves keep photos carried over from an earlier version; new photos must still use this version's folder.
create or replace function public.save_my_course_lab(p_version_id uuid, p_module_id uuid, p_values jsonb, p_notes text, p_photos text[], p_consent boolean, p_submit boolean, p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare f private.course_lab_forms; s private.course_lab_submissions; prefix text; p text;
begin
 if auth.uid() is null then raise exception 'Course access denied' using errcode='42501'; end if;
 if not exists(select 1 from public.course_versions v where v.id=p_version_id and v.status='published'
  and (v.final_assessment_route='lab_written_and_practical' or v.lab_policy_status='configured'))
  or not private.course_can_learn(p_version_id)
  or not exists(select 1 from public.course_enrollments e where e.user_id=auth.uid() and e.course_version_id=p_version_id) then
  raise exception 'Course access denied' using errcode='42501'; end if;
 select * into f from private.course_lab_forms where course_version_id=p_version_id and module_id=p_module_id;
 if not found then raise exception 'This module has no lab checkpoint' using errcode='22023'; end if;
 if p_notes is null or length(p_notes) > 10000 then raise exception 'Notes must be under 10,000 characters' using errcode='22023'; end if;
 select * into s from private.course_lab_submissions where user_id=auth.uid() and course_version_id=p_version_id and module_id=p_module_id for update;
 prefix := auth.uid()::text || '/' || p_version_id::text || '/' || p_module_id::text || '/';
 if p_photos is null or cardinality(p_photos) > 10 then raise exception 'At most 10 photos per checkpoint' using errcode='22023'; end if;
 foreach p in array p_photos loop
  if (left(p, length(prefix)) <> prefix and not (s.id is not null and p = any(s.photos))) or p ~ '\.\.' or length(p) > 300 then raise exception 'Invalid photo path' using errcode='22023'; end if;
 end loop;
 perform private.course_lab_validate(f.fields, p_values, coalesce(p_submit,false));
 if s.id is not null then
  if s.status in ('submitted','approved') then raise exception 'This checkpoint is with the assessor or already approved, so it cannot be edited' using errcode='22023'; end if;
  if p_expected_revision is distinct from s.revision then raise exception 'This checkpoint changed in another window; reload before saving' using errcode='PT409'; end if;
  update private.course_lab_submissions set field_values=p_values, notes=p_notes, photos=p_photos, share_consent=coalesce(p_consent,false),
   status=case when p_submit then 'submitted' else status end, submitted_at=case when p_submit then now() else submitted_at end,
   revision=revision+1, updated_at=now() where id=s.id returning * into s;
 else
  insert into private.course_lab_submissions(user_id,course_version_id,module_id,status,field_values,notes,photos,share_consent,submitted_at)
  values (auth.uid(),p_version_id,p_module_id,case when p_submit then 'submitted' else 'draft' end,p_values,p_notes,p_photos,coalesce(p_consent,false),case when p_submit then now() end)
  returning * into s;
 end if;
 insert into private.course_lab_events(submission_id,actor,action,snapshot) values (s.id,auth.uid(),case when p_submit then 'submit' else 'save' end,
  case when p_submit then jsonb_build_object('values',s.field_values,'notes',s.notes,'photos',to_jsonb(s.photos)) end);
 return private.course_lab_submission_json(s);
end;
$$;

revoke all on function private.course_map_block(jsonb,jsonb,integer) from public, anon, authenticated;
revoke all on function public.admin_move_course_learners(uuid,uuid,boolean,text,jsonb), public.admin_list_course_moves(uuid) from public, anon;
grant execute on function public.admin_move_course_learners(uuid,uuid,boolean,text,jsonb), public.admin_list_course_moves(uuid) to authenticated;
commit;
