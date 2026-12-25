begin;
select no_plan();

-- Fixtures ------------------------------------------------------------------------------------------------------------
-- Users: 1 and 2 learners, 3 learner already enrolled in v2, 4 admin, 5 membership reviewer (not a course admin).
insert into auth.users(id,aud,role,email,email_confirmed_at)
select ('7a000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'authenticated','authenticated','move-'||n||'@example.test',now() from generate_series(1,5)n;
insert into public.basic_onboarding_applications(user_id,full_name,email,phone,linkedin_url,date_of_birth,status)
select id,'Move Test',email,'+919999999999','https://linkedin.com/in/test','1990-01-01','approved' from auth.users where id::text like '7a000000%';
insert into public.staff_roles(user_id,role) values('7a000000-0000-4000-8000-000000000004','admin'),('7a000000-0000-4000-8000-000000000005','membership_reviewer');
insert into public.courses(id,slug) values('7a100000-0000-4000-8000-000000000001','move-fixture'),('7a100000-0000-4000-8000-000000000002','move-other');
-- v1 and v2 published, v3 draft, plus a version of another course.
insert into public.course_versions(id,course_id,version,title,source_reference,source_sha256,status,access_tier,final_assessment_route,lab_policy_status)
values('7a200000-0000-4000-8000-000000000001','7a100000-0000-4000-8000-000000000001',1,'Move v1','synthetic',repeat('e',64),'published','free','online_quiz','configured'),
 ('7a200000-0000-4000-8000-000000000002','7a100000-0000-4000-8000-000000000001',2,'Move v2','synthetic',repeat('f',64),'published','free','online_quiz','configured'),
 ('7a200000-0000-4000-8000-000000000003','7a100000-0000-4000-8000-000000000001',3,'Move v3','synthetic',repeat('f',64),'draft','free','online_quiz','configured'),
 ('7a200000-0000-4000-8000-000000000009','7a100000-0000-4000-8000-000000000002',2,'Other','synthetic',repeat('f',64),'published','free','online_quiz','none');
-- Modules m1 and m2 in both versions (ids ...0<version><module>).
insert into public.course_modules(id,course_version_id,source_id,title,position)
select ('7a300000-0000-4000-8000-0000000000'||v||m)::uuid,('7a200000-0000-4000-8000-00000000000'||v)::uuid,'m'||m,'Module '||m,m from generate_series(1,2)v,generate_series(1,2)m;
-- Lessons: v1 has same, changed, removed; v2 has same, changed, added. Ids ...0<version><n>.
insert into public.course_lessons(id,course_version_id,module_id,source_id,title,position,is_sample) values
 ('7a400000-0000-4000-8000-000000000011','7a200000-0000-4000-8000-000000000001','7a300000-0000-4000-8000-000000000011','same','Same',1,false),
 ('7a400000-0000-4000-8000-000000000012','7a200000-0000-4000-8000-000000000001','7a300000-0000-4000-8000-000000000011','changed','Changed',2,false),
 ('7a400000-0000-4000-8000-000000000013','7a200000-0000-4000-8000-000000000001','7a300000-0000-4000-8000-000000000012','removed','Removed',3,false),
 ('7a400000-0000-4000-8000-000000000021','7a200000-0000-4000-8000-000000000002','7a300000-0000-4000-8000-000000000021','same','Same',1,false),
 ('7a400000-0000-4000-8000-000000000022','7a200000-0000-4000-8000-000000000002','7a300000-0000-4000-8000-000000000021','changed','Changed',2,false),
 ('7a400000-0000-4000-8000-000000000024','7a200000-0000-4000-8000-000000000002','7a300000-0000-4000-8000-000000000022','added','Added',3,false);
create temporary table mv_code as select jsonb_build_object('id','code1','type','code_assignment','content',jsonb_build_object('title','Assignment','briefHtml','<p>x</p>',
 'files',jsonb_build_array(jsonb_build_object('name','a.py','code','x = 1\n','editable',true),jsonb_build_object('name','b.py','code','y = 1\n','editable',true)),
 'tests',jsonb_build_array(jsonb_build_object('name','test_a.py','code','def test_a():\n    pass\n','hidden',false)))) b;
insert into private.course_lesson_content values
 ('7a400000-0000-4000-8000-000000000011',jsonb_build_array(jsonb_build_object('id','p1','type','text','content',jsonb_build_object('html','<p>a</p>')),(select b from mv_code))),
 ('7a400000-0000-4000-8000-000000000021',jsonb_build_array(jsonb_build_object('id','p1','type','text','content',jsonb_build_object('html','<p>a</p>')),(select b from mv_code))),
 ('7a400000-0000-4000-8000-000000000012',jsonb_build_array(jsonb_build_object('id','p1','type','text','content',jsonb_build_object('html','<p>1</p>')),
   jsonb_build_object('id','p2','type','text','content',jsonb_build_object('html','<p>2</p>')),jsonb_build_object('id','p3','type','text','content',jsonb_build_object('html','<p>3</p>')),
   jsonb_set((select b from mv_code),'{id}','"code2"'))),
 -- Changed lesson: p2 removed, new p0 first, code2 keeps only a.py editable.
 ('7a400000-0000-4000-8000-000000000022',jsonb_build_array(jsonb_build_object('id','p0','type','text','content',jsonb_build_object('html','<p>0</p>')),
   jsonb_build_object('id','p1','type','text','content',jsonb_build_object('html','<p>1 revised</p>')),jsonb_build_object('id','p3','type','text','content',jsonb_build_object('html','<p>3</p>')),
   jsonb_set(jsonb_set((select b from mv_code),'{id}','"code2"'),'{content,files,1,editable}','false'))),
 ('7a400000-0000-4000-8000-000000000013','[{"id":"r1","type":"text","content":{"html":"<p>r</p>"}}]'),
 ('7a400000-0000-4000-8000-000000000024','[{"id":"n1","type":"text","content":{"html":"<p>n</p>"}}]');
-- Lab forms: m1 identical in both versions, m2 changed (a field renamed).
insert into private.course_lab_forms(course_version_id,module_id,fields) values
 ('7a200000-0000-4000-8000-000000000001','7a300000-0000-4000-8000-000000000011','[{"key":"reach","label":"Reach (mm)","type":"number","required":true,"min":0,"max":1000}]'),
 ('7a200000-0000-4000-8000-000000000002','7a300000-0000-4000-8000-000000000021','[{"key":"reach","label":"Reach (mm)","type":"number","required":true,"min":0,"max":1000}]'),
 ('7a200000-0000-4000-8000-000000000001','7a300000-0000-4000-8000-000000000012','[{"key":"speed","label":"Speed","type":"number","required":true,"min":0,"max":10},{"key":"load","label":"Load","type":"number","required":false,"min":0,"max":10}]'),
 ('7a200000-0000-4000-8000-000000000002','7a300000-0000-4000-8000-000000000022','[{"key":"speed","label":"Speed","type":"number","required":true,"min":0,"max":10},{"key":"torque","label":"Torque","type":"number","required":false,"min":0,"max":10}]');
insert into private.course_final_quizzes(course_version_id,source_key,questions,pass_percent,time_limit_minutes,retake_hours) values
 ('7a200000-0000-4000-8000-000000000001','questionBank','[{"id":"q1"},{"id":"q2"}]',60,30,24),
 ('7a200000-0000-4000-8000-000000000002','questionBank','[{"id":"q1"},{"id":"q2"},{"id":"q3"}]',60,30,24);
insert into public.course_enrollments(user_id,course_version_id,enrolled_at) values
 ('7a000000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000001','2026-11-01'),
 ('7a000000-0000-4000-8000-000000000002','7a200000-0000-4000-8000-000000000001','2026-11-02'),
 ('7a000000-0000-4000-8000-000000000003','7a200000-0000-4000-8000-000000000001','2026-11-03'),
 ('7a000000-0000-4000-8000-000000000003','7a200000-0000-4000-8000-000000000002','2026-12-20');
insert into public.course_lesson_progress(user_id,course_version_id,lesson_id,last_block,read_at,updated_at) values
 ('7a000000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000001','7a400000-0000-4000-8000-000000000011',1,'2026-11-05','2026-11-05'),
 ('7a000000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000001','7a400000-0000-4000-8000-000000000012',1,'2026-11-06','2026-11-06'), -- on p2 (removed): maps back to p1 = 1
 ('7a000000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000001','7a400000-0000-4000-8000-000000000013',0,'2026-11-07','2026-11-07'), -- removed lesson
 ('7a000000-0000-4000-8000-000000000002','7a200000-0000-4000-8000-000000000001','7a400000-0000-4000-8000-000000000012',2,null,'2026-11-08'), -- on p3: maps to 2
 ('7a000000-0000-4000-8000-000000000003','7a200000-0000-4000-8000-000000000001','7a400000-0000-4000-8000-000000000011',0,null,'2026-11-09'),
 ('7a000000-0000-4000-8000-000000000003','7a200000-0000-4000-8000-000000000002','7a400000-0000-4000-8000-000000000021',1,'2026-12-21','2026-12-21'); -- already in v2: kept
insert into private.course_assignment_work(user_id,course_version_id,lesson_id,block_id,files,last_kind,last_passed,last_total,last_run_at,best_passed,best_total,best_at) values
 ('7a000000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000001','7a400000-0000-4000-8000-000000000011','code1','{"a.py":"x = 2\n","b.py":"y = 2\n"}','all',1,1,now(),1,1,now()),
 ('7a000000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000001','7a400000-0000-4000-8000-000000000012','code2','{"a.py":"x = 3\n","b.py":"y = 3\n"}','all',1,1,now(),1,1,now());
insert into private.course_lab_submissions(user_id,course_version_id,module_id,status,field_values,notes,photos,submitted_at,reviewed_at) values
 ('7a000000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000001','7a300000-0000-4000-8000-000000000011','approved','{"reach":420}','ok',
  array['7a000000-0000-4000-8000-000000000001/7a200000-0000-4000-8000-000000000001/7a300000-0000-4000-8000-000000000011/p.jpg'],now(),now()),
 ('7a000000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000001','7a300000-0000-4000-8000-000000000012','draft','{"speed":4,"load":2}','draft notes','{}',null,null),
 ('7a000000-0000-4000-8000-000000000002','7a200000-0000-4000-8000-000000000001','7a300000-0000-4000-8000-000000000012','submitted','{"speed":5}','sent','{}',now(),null);
insert into private.course_final_quiz_attempts(user_id,course_version_id,started_at,expires_at,submitted_at,outcome,answers,question_count,correct_count,percent,passed) values
 ('7a000000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000001',now()-interval '1 hour',now()-interval '30 minutes',now()-interval '40 minutes','graded','{}',2,2,100,true),
 ('7a000000-0000-4000-8000-000000000002','7a200000-0000-4000-8000-000000000001',now()-interval '5 minutes',now()+interval '25 minutes',null,null,'{}',2,null,null,null);

-- Who may move learners -----------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7a000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select throws_ok($$select public.admin_move_course_learners('7a200000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000002',true,'try')$$,'42501',null,'learner cannot move learners');
select throws_ok($$select * from private.course_version_moves$$,'42501',null,'move log is private');
select set_config('request.jwt.claims','{"sub":"7a000000-0000-4000-8000-000000000005","role":"authenticated"}',true);
select throws_ok($$select public.admin_move_course_learners('7a200000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000002',true,'try')$$,'42501',null,'membership reviewer cannot move learners');
select set_config('request.jwt.claims','{"sub":"7a000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select throws_ok($$select public.admin_move_course_learners('7a200000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000002',true,' ')$$,'22023',null,'a note is required');
select throws_ok($$select public.admin_move_course_learners('7a200000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000009',true,'x')$$,'22023',null,'versions of another course are refused');
select throws_ok($$select public.admin_move_course_learners('7a200000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000003',true,'x')$$,'22023',null,'a draft target is refused');
select throws_ok($$select public.admin_move_course_learners('7a200000-0000-4000-8000-000000000002','7a200000-0000-4000-8000-000000000001',true,'x')$$,'22023',null,'moving to an earlier version is refused');

-- Dry run changes nothing -----------------------------------------------------------------------------------------------
create temporary table dry as select public.admin_move_course_learners('7a200000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000002',true,'Rehearse') c;
select is((select c->>'learners' from dry),'3','dry run counts every learner');
select is((select c->>'enrolmentsAdded' from dry),'2','learner already in v2 keeps one enrolment');
select is((select c->>'progressCopied' from dry),'1','unchanged lesson progress copied');
select is((select c->>'progressInChangedLessons' from dry),'2','changed lesson progress carried with a mark');
select is((select c->>'progressNotCarried' from dry),'2','removed lesson and existing v2 row not carried');
select is((select c->>'assignmentsCopied' from dry),'1','unchanged assignment copied');
select is((select c->>'assignmentsCodeOnly' from dry),'1','changed assignment keeps code only');
select is((select c->>'labSubmissionsCopied' from dry),'1','lab on an unchanged form copied');
select is((select c->>'labDraftsAdapted' from dry),'1','draft on a changed form adapted');
select is((select c->>'labSubmissionsForAssessor' from dry),'1','submitted lab on a changed form left for the assessor');
select is((select c->>'quizAttemptsCopied' from dry),'1','finished attempt carried when the old questions are all kept');
select is((select c->>'quizAttemptsNotCarried' from dry),'1','open attempt not carried');
select is((select jsonb_array_length(c->'labForAssessor') from dry),1,'dry run lists labs for the assessor');
reset role;
select is((select count(*)::int from public.course_enrollments where course_version_id='7a200000-0000-4000-8000-000000000002'),1,'dry run wrote nothing');
select is((select status from public.course_versions where id='7a200000-0000-4000-8000-000000000001'),'published','dry run did not withdraw');
set local role authenticated;

-- Counts must match the dry run ------------------------------------------------------------------------------------------
select throws_ok($$select public.admin_move_course_learners('7a200000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000002',false,'Move','{"learners":99}')$$,'PT409',null,'changed counts stop the move');
create temporary table moved as select public.admin_move_course_learners('7a200000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000002',false,'Move learners to v2',(select c from dry)) c;
select is((select c->>'dryRun' from moved),'false','move ran');
reset role;
select is((select status from public.course_versions where id='7a200000-0000-4000-8000-000000000001'),'withdrawn','source withdrawn');
select is((select count(*)::int from public.course_enrollments where course_version_id='7a200000-0000-4000-8000-000000000001'),3,'old enrolments kept');
select is((select enrolled_at from public.course_enrollments where course_version_id='7a200000-0000-4000-8000-000000000002' and user_id='7a000000-0000-4000-8000-000000000001'),'2026-11-01'::timestamptz,'enrolment date kept');
select is((select row(last_block,read_at,content_updated_at is null)::text from public.course_lesson_progress where user_id='7a000000-0000-4000-8000-000000000001' and lesson_id='7a400000-0000-4000-8000-000000000021'),
 row(1,'2026-11-05'::timestamptz,true)::text,'unchanged lesson copied as is');
select is((select row(last_block,read_at,content_updated_at is not null)::text from public.course_lesson_progress where user_id='7a000000-0000-4000-8000-000000000001' and lesson_id='7a400000-0000-4000-8000-000000000022'),
 row(1,'2026-11-06'::timestamptz,true)::text,'removed block maps back to the nearest earlier block; read kept and marked updated');
select is((select last_block from public.course_lesson_progress where user_id='7a000000-0000-4000-8000-000000000002' and lesson_id='7a400000-0000-4000-8000-000000000022'),2,'moved block found at its new position');
select is((select row(last_block,read_at)::text from public.course_lesson_progress where user_id='7a000000-0000-4000-8000-000000000003' and lesson_id='7a400000-0000-4000-8000-000000000021'),
 row(1,'2026-12-21'::timestamptz)::text,'existing progress in v2 not overwritten');
select is((select row(files,best_passed)::text from private.course_assignment_work where course_version_id='7a200000-0000-4000-8000-000000000002' and block_id='code1'),
 row('{"a.py":"x = 2\n","b.py":"y = 2\n"}'::jsonb,1)::text,'unchanged assignment copied with results');
select is((select row(files,best_passed)::text from private.course_assignment_work where course_version_id='7a200000-0000-4000-8000-000000000002' and block_id='code2'),
 row('{"a.py":"x = 3\n"}'::jsonb,null::int)::text,'changed assignment keeps editable code only');
select is((select row(status,photos[1] like '%7a200000-0000-4000-8000-000000000001%')::text from private.course_lab_submissions where course_version_id='7a200000-0000-4000-8000-000000000002' and module_id='7a300000-0000-4000-8000-000000000021'),
 row('approved',true)::text,'approved lab copied with its photos');
select is((select row(status,field_values,notes)::text from private.course_lab_submissions where course_version_id='7a200000-0000-4000-8000-000000000002' and module_id='7a300000-0000-4000-8000-000000000022'),
 row('draft','{"speed":4}'::jsonb,'draft notes')::text,'draft keeps only fields still on the form');
select is((select count(*)::int from private.course_lab_submissions where course_version_id='7a200000-0000-4000-8000-000000000002' and user_id='7a000000-0000-4000-8000-000000000002'),0,'submitted lab on a changed form waits for the assessor');
select is((select count(*)::int from private.course_final_quiz_attempts where course_version_id='7a200000-0000-4000-8000-000000000002'),1,'graded attempt carried');
select is((select count(*)::int from private.course_version_moves),1,'move logged');
select is((select count(*)::int from private.course_admin_audit where course_version_id='7a200000-0000-4000-8000-000000000002' and action='move_learners'),1,'move in the target audit history');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7a000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select throws_ok($$select public.admin_move_course_learners('7a200000-0000-4000-8000-000000000001','7a200000-0000-4000-8000-000000000002',true,'again')$$,'22023',null,'a repeat move is refused');
select is((select jsonb_array_length(public.admin_list_course_moves('7a100000-0000-4000-8000-000000000001'))),1,'admin sees the move');

-- Learner side ---------------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims','{"sub":"7a000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select isnt((select p->>'contentUpdatedAt' from jsonb_array_elements(public.get_my_course_progress('7a200000-0000-4000-8000-000000000002')) p where p->>'lessonId'='7a400000-0000-4000-8000-000000000022'),null,'learner sees the updated mark');
select lives_ok($$select public.save_course_lesson_progress('7a400000-0000-4000-8000-000000000022',2,false)$$,'learner saves position');
select isnt((select p->>'contentUpdatedAt' from jsonb_array_elements(public.get_my_course_progress('7a200000-0000-4000-8000-000000000002')) p where p->>'lessonId'='7a400000-0000-4000-8000-000000000022'),null,'mark stays until the lesson is read');
select lives_ok($$select public.save_course_lesson_progress('7a400000-0000-4000-8000-000000000022',3,true)$$,'learner reads to the end');
select is((select p->>'contentUpdatedAt' from jsonb_array_elements(public.get_my_course_progress('7a200000-0000-4000-8000-000000000002')) p where p->>'lessonId'='7a400000-0000-4000-8000-000000000022'),null,'reading clears the mark');
select is((select (p->>'readAt')::timestamptz from jsonb_array_elements(public.get_my_course_progress('7a200000-0000-4000-8000-000000000002')) p where p->>'lessonId'='7a400000-0000-4000-8000-000000000022'),'2026-11-06'::timestamptz,'first read date kept');
-- Carried photo stays valid on a later save; a photo from someone else's folder does not.
reset role;
update private.course_lab_submissions set status='returned' where course_version_id='7a200000-0000-4000-8000-000000000002' and module_id='7a300000-0000-4000-8000-000000000021';
set local role authenticated;
select lives_ok($$select public.save_my_course_lab('7a200000-0000-4000-8000-000000000002','7a300000-0000-4000-8000-000000000021','{"reach":430}','ok',
 array['7a000000-0000-4000-8000-000000000001/7a200000-0000-4000-8000-000000000001/7a300000-0000-4000-8000-000000000011/p.jpg'],false,false,1)$$,'carried photo accepted');
select throws_ok($$select public.save_my_course_lab('7a200000-0000-4000-8000-000000000002','7a300000-0000-4000-8000-000000000021','{"reach":430}','ok',
 array['7a000000-0000-4000-8000-000000000002/7a200000-0000-4000-8000-000000000001/7a300000-0000-4000-8000-000000000011/p.jpg'],false,false,2)$$,'22023','Invalid photo path','other paths still refused');

select * from finish();
rollback;
