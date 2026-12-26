begin;
select no_plan();

-- Users: 1 owner, 12 course admin (not owner), 2 to 11 learners.
insert into auth.users(id,aud,role,email,email_confirmed_at)
select ('7c000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'authenticated','authenticated','mail-'||n||'@example.org',now() from generate_series(1,12)n;
insert into public.basic_onboarding_applications(user_id,full_name,email,phone,linkedin_url,date_of_birth,status)
select id,'Person '||right(id::text,2)||' Surname',email,'+919999999999','https://linkedin.com/in/test',case when id::text like '%09' then (now()-interval '16 years')::date else '1990-01-01' end,'approved'
from auth.users where id::text like '7c000000%';
insert into public.staff_roles(user_id,role) values('7c000000-0000-4000-8000-000000000001','super_admin'),('7c000000-0000-4000-8000-000000000012','admin');
update public.profiles set display_name='Learner'||right(id::text,2)||' Family' where id::text like '7c000000%';
update public.profiles set display_name='' where id='7c000000-0000-4000-8000-000000000003';
update private.course_email_settings set launched_at=now()-interval '30 days';
-- Course A: module 1 (lessons 1 and 2, lesson 1 a sample), module 2 holds the lab and lesson 3.
insert into public.courses(id,slug) values('7c100000-0000-4000-8000-000000000001','mail-a'),('7c100000-0000-4000-8000-000000000002','mail-b');
insert into public.course_versions(id,course_id,version,title,source_reference,source_sha256,status,access_tier,final_assessment_route,lab_policy_status) values
 ('7c200000-0000-4000-8000-000000000001','7c100000-0000-4000-8000-000000000001',1,'Course A','synthetic',repeat('a',64),'published','free','online_quiz','configured'),
 ('7c200000-0000-4000-8000-000000000002','7c100000-0000-4000-8000-000000000002',1,'Course B','synthetic',repeat('a',64),'withdrawn','free','online_quiz','none'),
 ('7c200000-0000-4000-8000-000000000003','7c100000-0000-4000-8000-000000000002',2,'Course B','synthetic',repeat('a',64),'published','free','online_quiz','none');
insert into public.course_modules(id,course_version_id,source_id,title,position) values
 ('7c300000-0000-4000-8000-000000000001','7c200000-0000-4000-8000-000000000001','m1','Module 1',0),
 ('7c300000-0000-4000-8000-000000000002','7c200000-0000-4000-8000-000000000001','m2','Module 2',1),
 ('7c300000-0000-4000-8000-000000000003','7c200000-0000-4000-8000-000000000002','m1','Module 1',0),
 ('7c300000-0000-4000-8000-000000000004','7c200000-0000-4000-8000-000000000003','m1','Module 1',0);
insert into public.course_lessons(id,course_version_id,module_id,source_id,title,position,is_sample) values
 ('7c400000-0000-4000-8000-000000000001','7c200000-0000-4000-8000-000000000001','7c300000-0000-4000-8000-000000000001','l1','Lesson 1',1,true),
 ('7c400000-0000-4000-8000-000000000002','7c200000-0000-4000-8000-000000000001','7c300000-0000-4000-8000-000000000001','l2','Lesson 2',2,false),
 ('7c400000-0000-4000-8000-000000000003','7c200000-0000-4000-8000-000000000001','7c300000-0000-4000-8000-000000000002','l3','Lesson 3',3,false),
 ('7c400000-0000-4000-8000-000000000011','7c200000-0000-4000-8000-000000000002','7c300000-0000-4000-8000-000000000003','b1','B lesson',1,false),
 ('7c400000-0000-4000-8000-000000000021','7c200000-0000-4000-8000-000000000003','7c300000-0000-4000-8000-000000000004','b1','B lesson',1,false);
insert into private.course_lesson_content select id,'[{"id":"t","type":"text","content":{"html":"<p>x</p>"}}]' from public.course_lessons where id::text like '7c400000%';
insert into private.course_lab_forms(course_version_id,module_id,fields) values('7c200000-0000-4000-8000-000000000001','7c300000-0000-4000-8000-000000000002','[{"key":"x","label":"X","type":"text","required":false}]');
insert into public.course_lab_requirements(course_version_id,module_id,title,brief,completion_criteria,mandatory,location)
 values('7c200000-0000-4000-8000-000000000001','7c300000-0000-4000-8000-000000000002','Build the arm','brief','criteria',true,'Armature lab, HSR Layout');
insert into private.course_final_quizzes(course_version_id,source_key,questions,pass_percent,time_limit_minutes,retake_hours)
 values('7c200000-0000-4000-8000-000000000001','questionBank','[{"id":"q1"}]',60,30,24);
-- Learners of course A: 2 start here, 3 pick up, 4 lab ready, 5 finished, 6 undecided, 7 opted out, 8 suppressed, 9 under 18,
-- 10 active yesterday. Learner 11 was moved to course B version 2.
insert into public.course_enrollments(user_id,course_version_id,enrolled_at)
select ('7c000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'7c200000-0000-4000-8000-000000000001',now()-interval '40 days' from generate_series(2,10)n;
insert into public.course_enrollments(user_id,course_version_id,enrolled_at) values
 ('7c000000-0000-4000-8000-000000000011','7c200000-0000-4000-8000-000000000002',now()-interval '60 days'),
 ('7c000000-0000-4000-8000-000000000011','7c200000-0000-4000-8000-000000000003',now()-interval '1 day');
insert into public.course_lesson_progress(user_id,course_version_id,lesson_id,last_block,read_at,updated_at,content_updated_at) values
 ('7c000000-0000-4000-8000-000000000003','7c200000-0000-4000-8000-000000000001','7c400000-0000-4000-8000-000000000001',0,now()-interval '20 days',now()-interval '20 days',null),
 ('7c000000-0000-4000-8000-000000000004','7c200000-0000-4000-8000-000000000001','7c400000-0000-4000-8000-000000000001',0,now()-interval '10 days',now()-interval '10 days',null),
 ('7c000000-0000-4000-8000-000000000004','7c200000-0000-4000-8000-000000000001','7c400000-0000-4000-8000-000000000002',0,now()-interval '10 days',now()-interval '10 days',null),
 ('7c000000-0000-4000-8000-000000000005','7c200000-0000-4000-8000-000000000001','7c400000-0000-4000-8000-000000000001',0,now()-interval '5 days',now()-interval '5 days',null),
 ('7c000000-0000-4000-8000-000000000010','7c200000-0000-4000-8000-000000000001','7c400000-0000-4000-8000-000000000001',0,now()-interval '1 day',now()-interval '1 day',null),
 ('7c000000-0000-4000-8000-000000000011','7c200000-0000-4000-8000-000000000003','7c400000-0000-4000-8000-000000000021',0,now()-interval '30 days',now()-interval '1 day',now());
insert into private.course_final_quiz_attempts(user_id,course_version_id,started_at,expires_at,submitted_at,outcome,answers,question_count,correct_count,percent,passed)
 values('7c000000-0000-4000-8000-000000000005','7c200000-0000-4000-8000-000000000001',now()-interval '1 day',now()-interval '23 hours',now()-interval '1 day','graded','{}',1,1,100,true);
insert into private.course_version_moves(id,course_id,from_version_id,to_version_id,actor_id,note,counts,withdrew_source)
 values('7c500000-0000-4000-8000-000000000001','7c100000-0000-4000-8000-000000000002','7c200000-0000-4000-8000-000000000002','7c200000-0000-4000-8000-000000000003',
  '7c000000-0000-4000-8000-000000000001','fixture','{}',true);
insert into public.member_notification_suppressions(recipient_email,reason) values('mail-8@example.org','bounced');

-- Learner choice ---------------------------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$select public.set_my_course_email_preference(true,'course-emails-v1')$$,'42501',null,'anonymous cannot choose');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7c000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select public.get_my_course_email_preference()->>'decided'),'false','not asked yet');
select ok((select public.get_my_course_email_preference()->>'wording' like 'Can we email you about your courses?%'),'wording served from the database');
select throws_ok($$select public.set_my_course_email_preference(true,'made-up')$$,'22023',null,'unknown wording refused');
select is((select public.set_my_course_email_preference(true,'course-emails-v1')->>'optedIn'),'true','learner opts in');
do $$ declare n text; begin
 foreach n in array array['03','04','05','07','08','09','11'] loop
  perform set_config('request.jwt.claims',format('{"sub":"7c000000-0000-4000-8000-0000000000%s","role":"authenticated"}',n),true);
  perform public.set_my_course_email_preference(n<>'07','course-emails-v1');
 end loop; end $$;
reset role;
select is((select wording_version||'/'||source||'/'||(wording like 'Can we email%') from public.course_email_preferences where user_id='7c000000-0000-4000-8000-000000000002'),'course-emails-v1/course_site/true','choice records the wording seen');
set local role authenticated;
select throws_ok($$select public.course_email_enqueue()$$,'42501',null,'members cannot run the queue');
reset role;

-- Owner settings ---------------------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7c000000-0000-4000-8000-000000000012","role":"authenticated"}',true);
select throws_ok($$select public.admin_course_email_overview()$$,'42501',null,'course admin cannot see email settings');
select set_config('request.jwt.claims','{"sub":"7c000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select public.admin_course_email_overview()->>'mode'),'off','off by default');
select is((select public.admin_course_email_overview()->>'sender'),'Armature AI Labs <hello@mail.armatureailabs.com>','sender on the verified mail domain');
select is((select public.admin_course_email_overview()->'learners'),'{"enrolled":10,"optedIn":7,"optedOut":1,"notAsked":2}'::jsonb,'consent counts');
select throws_ok($$select public.admin_set_course_email_mode('pilot','{}')$$,'22023',null,'pilot needs an address');
select throws_ok($$select public.admin_set_course_email_mode('loud','{}')$$,'22023',null,'unknown mode refused');
reset role;
select is((select public.course_email_enqueue()->>'queued'),'0','nothing queued while off');

-- Pilot: previews of the real candidates to the pilot address only, consent ignored, five a day ------------------------
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7c000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select public.admin_set_course_email_mode('pilot',array['owner@example.org'])->>'mode'),'pilot','owner turns on pilot');
reset role;
select ok((select launched_at > now()-interval '1 minute' from private.course_email_settings),'first switch-on sets the launch time, so earlier finishes and moves get no email');
update private.course_email_settings set launched_at=now()-interval '30 days';
select is((select public.course_email_enqueue()->>'queued'),'5','five previews');
select is((select string_agg(kind||':'||right(user_id::text,2), ',' order by kind) from private.course_email_log where pilot),
 'course_updated:11,finished:05,lab_ready:04,pick_up:03,start_here:02','highest priority first, one per learner, no suppressed or under-18 learner');
select ok((select bool_and(recipient_email='owner@example.org' and payload ? 'pilotFor') from private.course_email_log where pilot),'previews go to the pilot address');
create temporary table claimed as select public.claim_course_emails(10) c;
select is((select jsonb_array_length(c) from claimed),5,'claimed');
select ok((select bool_and(x->'unsubscribeToken' = 'null'::jsonb and x->>'sender' like '%@mail.armatureailabs.com>') from claimed, jsonb_array_elements(c) x),'pilot previews carry no unsubscribe token');
select is((select (x->'payload') - 'pilotFor' - 'courseUrl' from claimed, jsonb_array_elements(c) x where x->>'kind'='pick_up'),
 '{"firstName":"Person","courseTitle":"Course A","lessonsRead":1,"lessonsTotal":3,"stoppedIn":"Lesson 1","nextLesson":{"title":"Lesson 2","url":"https://courses.armatureailabs.com/?version=7c200000-0000-4000-8000-000000000001&lesson=7c400000-0000-4000-8000-000000000002"}}'::jsonb,
 'pick up: read so far, where they stopped, next lesson (first name falls back to the registration name)');
select is((select x->'payload'->>'labTitle'||' @ '||(x->'payload'->>'location') from claimed, jsonb_array_elements(c) x where x->>'kind'='lab_ready'),'Build the arm @ Armature lab, HSR Layout','lab ready');
select is((select (x->'payload'->>'lessonsUpdated')||'/'||(x->'payload'->>'version') from claimed, jsonb_array_elements(c) x where x->>'kind'='course_updated'),'1/2','course updated');
select is((select x->'payload'->'firstLesson'->>'title'||' '||(x->'payload'->'samples')::text from claimed, jsonb_array_elements(c) x where x->>'kind'='start_here'),'Lesson 1 ["Lesson 1"]','start here');
select is((select x->'payload'->>'firstName' from claimed, jsonb_array_elements(c) x where x->>'kind'='finished'),'Learner05','first name only');
select ok(public.finish_course_email((x->>'id')::uuid,(x->>'leaseToken')::uuid,'accepted','11111111-1111-4111-8111-11111111111'||n),'finished '||n)
 from (select x, row_number() over () n from claimed, jsonb_array_elements(c) x) t;
select is(public.finish_course_email((select (x->>'id')::uuid from claimed, jsonb_array_elements(c) x limit 1),extensions.gen_random_uuid(),'accepted','22222222-2222-4222-8222-222222222222'),false,'wrong lease refused');
select is((select count(*)::int from private.course_email_log where pilot and state='accepted' and sent_at is not null),5,'pilot sends recorded');
-- Delivery events from the shared webhook.
insert into public.member_notification_events(event_id,provider_id,event_type,occurred_at) values('ev-1','11111111-1111-4111-8111-111111111111','email.delivered',now());
select is((select delivery_state from private.course_email_log where provider_id='11111111-1111-4111-8111-111111111111'),'delivered','delivery event reconciled');

-- Live: opted-in learners only; pilot sends do not count against their limits ----------------------------------------
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7c000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select public.admin_set_course_email_mode('live','{}')->>'mode'),'live','owner turns on live');
reset role;
select is((select public.course_email_enqueue()->>'queued'),'5','five learners due');
select is((select string_agg(right(user_id::text,2)||':'||kind, ',' order by user_id) from private.course_email_log where not pilot),
 '02:start_here,03:pick_up,04:lab_ready,05:finished,11:course_updated','undecided, opted-out, suppressed and under-18 learners get nothing');
select ok((select bool_and(recipient_email like 'mail-%@example.org' and not payload ? 'pilotFor') from private.course_email_log where not pilot),'live emails go to the learner');
select is((select public.course_email_enqueue()->>'queued'),'0','at most one email per learner in 7 days');
-- Learner 3 unsubscribes with the link before the send.
select ok(public.unsubscribe_course_emails((select unsubscribe_token from public.course_email_preferences where user_id='7c000000-0000-4000-8000-000000000003')),'unsubscribe link');
select ok(public.unsubscribe_course_emails(extensions.gen_random_uuid()),'unknown token answers the same');
select is((select opted_in::text||'/'||source from public.course_email_preferences where user_id='7c000000-0000-4000-8000-000000000003'),'false/unsubscribe_link','unsubscribed');
select is((select state from private.course_email_log where not pilot and user_id='7c000000-0000-4000-8000-000000000003'),'skipped','queued email dropped');
-- Learner 2 joins the suppression list before the send.
insert into public.member_notification_suppressions(recipient_email,reason) values('mail-2@example.org','complained');
create temporary table claimed_live as select public.claim_course_emails(10) c;
select is((select jsonb_array_length(c) from claimed_live),3,'unsubscribed and suppressed learners skipped at claim');
select ok((select bool_and(x->>'unsubscribeToken' ~ '^[0-9a-f-]{36}$') from claimed_live, jsonb_array_elements(c) x),'live emails carry the unsubscribe token');
select ok(public.finish_course_email((x->>'id')::uuid,(x->>'leaseToken')::uuid,'retry',null),'retry') from claimed_live, jsonb_array_elements(c) x where x->>'kind'='lab_ready';
select ok(public.finish_course_email((x->>'id')::uuid,(x->>'leaseToken')::uuid,'accepted','33333333-3333-4333-8333-33333333333'||right(x->'payload'->>'version',1)),'accepted')
 from claimed_live, jsonb_array_elements(c) x where x->>'kind'='course_updated';
select is((select jsonb_array_length(public.claim_course_emails(10))),1,'retry claimed again; the leased finished email waits for its lease');
-- A bounce of a live email joins the suppression list.
insert into public.member_notification_events(event_id,provider_id,event_type,occurred_at) values('ev-2','33333333-3333-4333-8333-333333333332','email.bounced',now());
select is((select reason from public.member_notification_suppressions where recipient_email='mail-11@example.org'),'bounced','bounce suppresses the address');
select throws_ok($$select public.finish_course_email(extensions.gen_random_uuid(),extensions.gen_random_uuid(),'accepted','not-a-uuid')$$,'22023',null,'provider id checked');

-- Mode off drops anything still queued; retention folds old rows into monthly counts ------------------------------------
update private.course_email_settings set mode='off';
update private.course_email_log set state='queued', lease_token=null where kind='finished' and not pilot;
select is((select jsonb_array_length(public.claim_course_emails(10))),0,'nothing sent while off');
select is((select state from private.course_email_log where kind='finished' and not pilot),'skipped','queued email dropped when off');
update private.course_email_log set created_at=now()-interval '13 months' where pilot;
select is(private.course_email_retention(),5,'old rows removed');
select is((select sum(emails)::int from private.course_email_monthly where pilot),5,'kept as monthly counts');
select is((select count(*)::int from cron.job where jobname='course-nudges-daily'),1,'daily wake-up scheduled');
select is(private.wake_course_nudges(),null,'wake-up does nothing while off');

select * from finish();
rollback;
