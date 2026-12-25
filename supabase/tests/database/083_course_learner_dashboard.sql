begin;
select no_plan();

-- Users: 1 owner (super_admin), 2 admin, 3 lab assessor, 4 to 7 learners, 8 membership reviewer.
insert into auth.users(id,aud,role,email,email_confirmed_at)
select ('7b000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'authenticated','authenticated','dash-'||n||'@example.test',now() from generate_series(1,8)n;
insert into public.basic_onboarding_applications(user_id,full_name,email,phone,linkedin_url,date_of_birth,status)
select id,'Dash Test',email,'+919999999999','https://linkedin.com/in/test','1990-01-01','approved' from auth.users where id::text like '7b000000%';
insert into public.staff_roles(user_id,role) values('7b000000-0000-4000-8000-000000000001','super_admin'),('7b000000-0000-4000-8000-000000000002','admin'),
 ('7b000000-0000-4000-8000-000000000003','lab_assessor'),('7b000000-0000-4000-8000-000000000008','membership_reviewer');
update public.profiles set display_name='Learner '||right(id::text,1) where id::text like '7b000000%';
insert into public.courses(id,slug) values('7b100000-0000-4000-8000-000000000001','dash-labs'),('7b100000-0000-4000-8000-000000000002','dash-plain');
insert into public.course_versions(id,course_id,version,title,source_reference,source_sha256,status,access_tier,final_assessment_route,lab_policy_status) values
 ('7b200000-0000-4000-8000-000000000001','7b100000-0000-4000-8000-000000000001',1,'Labs v1','synthetic',repeat('a',64),'withdrawn','free','online_quiz','configured'),
 ('7b200000-0000-4000-8000-000000000002','7b100000-0000-4000-8000-000000000001',2,'Labs course','synthetic',repeat('a',64),'published','free','online_quiz','configured'),
 ('7b200000-0000-4000-8000-000000000003','7b100000-0000-4000-8000-000000000002',1,'Plain course','synthetic',repeat('a',64),'published','free','online_quiz','none');
insert into public.course_modules(id,course_version_id,source_id,title,position) values
 ('7b300000-0000-4000-8000-000000000001','7b200000-0000-4000-8000-000000000001','m1','Module 1',0),
 ('7b300000-0000-4000-8000-000000000002','7b200000-0000-4000-8000-000000000002','m1','Module 1',0),
 ('7b300000-0000-4000-8000-000000000003','7b200000-0000-4000-8000-000000000003','m1','Module 1',0);
insert into public.course_lessons(id,course_version_id,module_id,source_id,title,position,is_sample)
select ('7b400000-0000-4000-8000-0000000000'||v||n)::uuid,('7b200000-0000-4000-8000-00000000000'||v)::uuid,('7b300000-0000-4000-8000-00000000000'||v)::uuid,'l'||n,'Lesson '||n,n,false
from generate_series(1,3)v,generate_series(1,4)n;
insert into private.course_lesson_content select id,'[{"id":"t","type":"text","content":{"html":"<p>x</p>"}}]' from public.course_lessons where id::text like '7b400000%';
update private.course_lesson_content set blocks='[{"id":"t","type":"text","content":{"html":"<p>x</p>"}},{"id":"c1","type":"code_assignment","content":{}},{"id":"c2","type":"code_assignment","content":{}}]'
 where lesson_id='7b400000-0000-4000-8000-000000000024';
insert into private.course_lab_forms(course_version_id,module_id,fields) values('7b200000-0000-4000-8000-000000000002','7b300000-0000-4000-8000-000000000002','[{"key":"x","label":"X","type":"text","required":false}]');
-- Enrolments: 4 finished, 5 stalled, 6 not started, 7 active (moved from v1), owner enrolled too. Learner 4 is only in the plain course too.
insert into public.course_enrollments(user_id,course_version_id,enrolled_at) values
 ('7b000000-0000-4000-8000-000000000004','7b200000-0000-4000-8000-000000000002','2026-11-01'),
 ('7b000000-0000-4000-8000-000000000005','7b200000-0000-4000-8000-000000000002','2026-11-02'),
 ('7b000000-0000-4000-8000-000000000006','7b200000-0000-4000-8000-000000000002','2026-11-03'),
 ('7b000000-0000-4000-8000-000000000007','7b200000-0000-4000-8000-000000000001','2026-10-01'),
 ('7b000000-0000-4000-8000-000000000007','7b200000-0000-4000-8000-000000000002','2026-12-20'),
 ('7b000000-0000-4000-8000-000000000001','7b200000-0000-4000-8000-000000000002','2026-11-01'),
 ('7b000000-0000-4000-8000-000000000004','7b200000-0000-4000-8000-000000000003','2026-11-01');
insert into public.course_lesson_progress(user_id,course_version_id,lesson_id,last_block,read_at,updated_at,content_updated_at) values
 ('7b000000-0000-4000-8000-000000000004','7b200000-0000-4000-8000-000000000002','7b400000-0000-4000-8000-000000000021',0,now()-interval '30 days',now()-interval '30 days',null),
 ('7b000000-0000-4000-8000-000000000005','7b200000-0000-4000-8000-000000000002','7b400000-0000-4000-8000-000000000021',0,now()-interval '20 days',now()-interval '20 days',null),
 ('7b000000-0000-4000-8000-000000000005','7b200000-0000-4000-8000-000000000002','7b400000-0000-4000-8000-000000000022',0,null,now()-interval '20 days',null),
 ('7b000000-0000-4000-8000-000000000007','7b200000-0000-4000-8000-000000000001','7b400000-0000-4000-8000-000000000011',0,now()-interval '60 days',now()-interval '60 days',null),
 ('7b000000-0000-4000-8000-000000000007','7b200000-0000-4000-8000-000000000002','7b400000-0000-4000-8000-000000000021',0,now()-interval '60 days',now()-interval '2 days',now());
insert into private.course_assignment_work(user_id,course_version_id,lesson_id,block_id,files,best_passed,best_total,best_at,updated_at) values
 ('7b000000-0000-4000-8000-000000000007','7b200000-0000-4000-8000-000000000002','7b400000-0000-4000-8000-000000000024','c1','{}',3,3,now(),now()-interval '1 day'),
 ('7b000000-0000-4000-8000-000000000007','7b200000-0000-4000-8000-000000000002','7b400000-0000-4000-8000-000000000024','c2','{}',1,3,now(),now()-interval '1 day');
insert into private.course_final_quiz_attempts(user_id,course_version_id,started_at,expires_at,submitted_at,outcome,answers,question_count,correct_count,percent,passed) values
 ('7b000000-0000-4000-8000-000000000004','7b200000-0000-4000-8000-000000000002',now()-interval '29 days',now()-interval '29 days'+interval '1 hour',now()-interval '29 days','graded','{}',10,9,90,true);
insert into private.course_lab_submissions(user_id,course_version_id,module_id,status,field_values,notes,photos,submitted_at,updated_at) values
 ('7b000000-0000-4000-8000-000000000007','7b200000-0000-4000-8000-000000000002','7b300000-0000-4000-8000-000000000002','submitted','{}','','{}',now(),now()-interval '3 days');

-- Access ------------------------------------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$select public.admin_course_learner_summary()$$,'42501',null,'anonymous denied');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7b000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select throws_ok($$select public.admin_course_learner_summary()$$,'42501',null,'learner denied the summary');
select throws_ok($$select public.admin_course_learners('7b100000-0000-4000-8000-000000000001')$$,'42501',null,'learner denied the list');
select set_config('request.jwt.claims','{"sub":"7b000000-0000-4000-8000-000000000008","role":"authenticated"}',true);
select throws_ok($$select public.admin_course_learners('7b100000-0000-4000-8000-000000000001')$$,'42501',null,'membership reviewer denied');
select throws_ok($$select * from private.course_learner_access_log$$,'42501',null,'access log is private');

-- Owner -----------------------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims','{"sub":"7b000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
create temporary table s_owner as select x from jsonb_array_elements(public.admin_course_learner_summary()) x where x->>'slug' like 'dash-%';
select is((select count(*)::int from s_owner),2,'owner sees both courses');
select is((select x - 'courseId' from s_owner where x->>'slug'='dash-labs'),
 '{"slug":"dash-labs","title":"Labs course","version":2,"hasLabs":true,"enrolled":4,"activeLast7Days":1,"notStarted":1,"active":1,"stalled":1,"finished":1,"labsWaiting":1}'::jsonb,
 'summary counts learners once across versions, leaves out staff');
create temporary table l_owner as select public.admin_course_learners('7b100000-0000-4000-8000-000000000001') r;
select is((select r->>'canExport' from l_owner),'true','owner may export');
select is((select jsonb_array_length(r->'learners') from l_owner),5,'four learners and the owner');
select is((select x->>'email' from l_owner, jsonb_array_elements(r->'learners') x where x->>'userId' like '%7'),'dash-7@example.test','owner sees emails');
select is((select x->>'isStaff' from l_owner, jsonb_array_elements(r->'learners') x where x->>'userId' like '%1'),'true','owner row flagged as staff');
create temporary table l7 as select x from l_owner, jsonb_array_elements(r->'learners') x where x->>'userId' like '%7';
select is((select x->>'enrolledAt' from l7)::timestamptz,'2026-10-01'::timestamptz,'first enrolment in any version');
select is((select (x->>'version')::int from l7),2,'current version is the latest enrolment');
select is((select x->>'lessonsRead'||'/'||(x->>'lessonsTotal')||' updated '||(x->>'lessonsUpdated') from l7),'1/4 updated 1','read lessons in the current version only');
select is((select x->>'assignmentsPassed'||'/'||(x->>'assignmentsTotal') from l7),'1/2','assignment passed only with every test');
select is((select x->'labs'->0->>'status' from l7),'submitted','lab chip');
select is((select x->>'stage' from l7),'active','active learner');
select ok((select (x->>'lastActive')::timestamptz > now()-interval '2 days' from l7),'last active takes the latest of all record kinds');
select is((select x->>'stage' from l_owner, jsonb_array_elements(r->'learners') x where x->>'userId' like '%4'),'finished','quiz pass finishes');
select is((select x->>'stage' from l_owner, jsonb_array_elements(r->'learners') x where x->>'userId' like '%5'),'stalled','14 days without activity is stalled');
select is((select x->>'stage' from l_owner, jsonb_array_elements(r->'learners') x where x->>'userId' like '%6'),'not_started','no activity is not started');
select is((select x->'labs'->0->>'status' from l_owner, jsonb_array_elements(r->'learners') x where x->>'userId' like '%6'),'not_started','lab not started');
select is((select x->>'name' from l7),'Learner 7','display name shown');
select lives_ok($$select public.admin_course_learners('7b100000-0000-4000-8000-000000000001','export')$$,'owner exports');
select throws_ok($$select public.admin_course_learners('7b100000-0000-4000-8000-000000000001','print')$$,'22023',null,'unknown purpose refused');

-- Course admin ----------------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims','{"sub":"7b000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
create temporary table l_admin as select public.admin_course_learners('7b100000-0000-4000-8000-000000000002') r;
select is((select jsonb_array_length(r->'learners') from l_admin),1,'admin sees courses without labs');
select ok((select bool_and(not (x ? 'email')) from l_admin, jsonb_array_elements(r->'learners') x),'admin sees no emails');
select throws_ok($$select public.admin_course_learners('7b100000-0000-4000-8000-000000000002','export')$$,'42501',null,'admin cannot export');

-- Lab assessor -----------------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims','{"sub":"7b000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is((select count(*)::int from jsonb_array_elements(public.admin_course_learner_summary()) x where x->>'slug' like 'dash-%'),1,'assessor sees lab courses only');
select throws_ok($$select public.admin_course_learners('7b100000-0000-4000-8000-000000000002')$$,'42501',null,'assessor denied a course without labs');
create temporary table l_assessor as select public.admin_course_learners('7b100000-0000-4000-8000-000000000001') r;
select ok((select bool_and(not (x ? 'email')) from l_assessor, jsonb_array_elements(r->'learners') x),'assessor sees no emails');
select is((select r->>'canExport' from l_assessor),'false','assessor cannot export');

-- Access log -------------------------------------------------------------------------------------------------------------
reset role;
select is((select string_agg(right(actor_id::text,1)||':'||purpose||':'||row_count, ',' order by id) from private.course_learner_access_log),
 '1:view:5,1:export:5,2:view:1,3:view:5','every list view and export logged');

select * from finish();
rollback;
