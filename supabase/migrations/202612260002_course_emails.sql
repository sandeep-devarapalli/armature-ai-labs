-- Course emails (26 December 2026), Tool 3 of the learner tools plan. A daily job emails learners who chose to hear about
-- their courses with one short note built from their own progress: start here, pick up where you left off, nearly there,
-- lab ready, course updated, finished. Owner decisions 26 Dec 2026: ask every learner first and send nothing until they
-- answer yes; replies go to hello@armatureailabs.com.
--   Consent: public.course_email_preferences keeps each learner's choice, when, and the exact wording they saw.
--   Limits: at most one course email per learner in any 7 days; nudges skip anyone active in the last 3 days; nothing after
--   a learner finishes (except the congratulations), unsubscribes, or is on the bounce and complaint list.
--   Modes: off (default), pilot (previews of the real candidates go only to the pilot addresses; learners get nothing and
--   their limits are untouched), live (opted-in learners only). The owner switches modes from the course admin screen.
--   Delivery: the course-nudges edge function claims queued rows, renders fixed templates, sends through Resend and
--   records the outcome; delivery events reconcile through the existing Resend webhook, and bounces and complaints join
--   the shared suppression list.
--   Retention: sent-email rows are kept for 12 months, then only monthly counts.
begin;

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table public.course_email_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 opted_in boolean not null,
 wording_version text not null check (length(wording_version) between 1 and 40),
 wording text not null check (length(wording) between 1 and 1000),
 source text not null check (source in ('course_site','unsubscribe_link','one_click')),
 decided_at timestamptz not null default clock_timestamp(),
 unsubscribe_token uuid not null unique default extensions.gen_random_uuid()
);
alter table public.course_email_preferences enable row level security;
revoke all on public.course_email_preferences from public, anon, authenticated;
grant all on public.course_email_preferences to service_role;

create table private.course_email_settings (
 id boolean primary key default true check (id),
 mode text not null default 'off' check (mode in ('off','pilot','live')),
 pilot_recipients text[] not null default '{}' check (cardinality(pilot_recipients) <= 5),
 sender text not null default 'Armature AI Labs <hello@mail.armatureailabs.com>' check (sender ~ '<[^<>@\s]+@mail\.armatureailabs\.com>$'),
 reply_to text not null default 'hello@armatureailabs.com' check (reply_to ~ '^[^<>@\s]+@armatureailabs\.com$'),
 daily_limit integer not null default 200 check (daily_limit between 1 and 2000),
 pilot_daily_limit integer not null default 5 check (pilot_daily_limit between 1 and 50),
 launched_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 updated_by uuid references auth.users(id)
);
insert into private.course_email_settings default values;
alter table private.course_email_settings enable row level security;
revoke all on private.course_email_settings from public, anon, authenticated;

create table private.course_email_log (
 id uuid primary key default extensions.gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 course_id uuid not null references public.courses(id),
 kind text not null check (kind in ('start_here','pick_up','nearly_there','lab_ready','course_updated','finished')),
 subject_key text not null,
 pilot boolean not null,
 recipient_email text not null,
 payload jsonb not null,
 template_version integer not null default 1,
 state text not null default 'queued' check (state in ('queued','sending','accepted','retry','failed','unknown','skipped')),
 lease_token uuid,
 lease_until timestamptz,
 attempts integer not null default 0,
 first_attempt_at timestamptz,
 provider_id text unique,
 delivery_state text,
 delivery_updated_at timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 sent_at timestamptz,
 unique (user_id, course_id, kind, subject_key, pilot)
);
create index course_email_log_user_recent on private.course_email_log(user_id, pilot, created_at desc);
create index course_email_log_pending on private.course_email_log(state, created_at) where state in ('queued','retry','sending');
alter table private.course_email_log enable row level security;
revoke all on private.course_email_log from public, anon, authenticated;

create table private.course_email_monthly (
 month date not null, kind text not null, pilot boolean not null, state text not null, emails integer not null,
 primary key (month, kind, pilot, state)
);
alter table private.course_email_monthly enable row level security;
revoke all on private.course_email_monthly from public, anon, authenticated;

-- Consent wording, by version. The learner's screen shows exactly this text, and the row records it.
create function private.course_email_wording(p_version text) returns text language sql immutable set search_path='' as $$
 select case p_version when 'course-emails-v1' then
  'Can we email you about your courses? Short notes about where you left off, what comes next, and when a course you are taking is updated. At most one email a week. You can turn this off at any time.' end;
$$;

-- Learner choice ---------------------------------------------------------------------------------------------------------
create function public.get_my_course_email_preference() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.course_email_preferences;
begin
 if auth.uid() is null then raise exception 'Course access denied' using errcode='42501'; end if;
 select * into p from public.course_email_preferences where user_id=auth.uid();
 return jsonb_build_object('decided', p.user_id is not null, 'optedIn', coalesce(p.opted_in, false), 'decidedAt', p.decided_at,
  'wordingVersion', 'course-emails-v1', 'wording', private.course_email_wording('course-emails-v1'));
end;
$$;

create function public.set_my_course_email_preference(p_opt_in boolean, p_wording_version text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare w text := private.course_email_wording(p_wording_version);
begin
 if auth.uid() is null then raise exception 'Course access denied' using errcode='42501'; end if;
 if p_opt_in is null or w is null then raise exception 'Choose yes or no on the current wording' using errcode='22023'; end if;
 insert into public.course_email_preferences(user_id, opted_in, wording_version, wording, source)
  values (auth.uid(), p_opt_in, p_wording_version, w, 'course_site')
 on conflict (user_id) do update set opted_in=excluded.opted_in, wording_version=excluded.wording_version, wording=excluded.wording,
  source='course_site', decided_at=clock_timestamp();
 return public.get_my_course_email_preference();
end;
$$;

-- Unsubscribe by the secret token in each email: the course site's unsubscribe page (anyone holding the link) and the
-- one-click endpoint. Answers true whether or not the token matched, so a guess learns nothing.
create function public.unsubscribe_course_emails(p_token uuid, p_one_click boolean default false) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_token is null then return true; end if;
 update public.course_email_preferences set opted_in=false, wording_version='unsubscribe',
  wording=case when coalesce(p_one_click,false) then 'Unsubscribed with the one-click unsubscribe in an email' else 'Unsubscribed with the link in an email' end,
  source=case when coalesce(p_one_click,false) then 'one_click' else 'unsubscribe_link' end, decided_at=clock_timestamp()
 where unsubscribe_token=p_token and opted_in;
 update private.course_email_log l set state='skipped', lease_token=null, lease_until=null
  from public.course_email_preferences p where p.unsubscribe_token=p_token and l.user_id=p.user_id and not l.pilot and l.state in ('queued','retry');
 return true;
end;
$$;

-- Candidates -------------------------------------------------------------------------------------------------------------
-- One row per learner, course and email that is due now, before the per-learner limits. Lessons are ordered by module and
-- lesson position in the version the learner is on (their latest enrolment).
create function private.course_email_candidates(p_now timestamptz, p_launched timestamptz, p_pilot boolean)
returns table(user_id uuid, course_id uuid, kind text, subject_key text, priority integer, quiet_exempt boolean, payload jsonb)
language sql stable security definer set search_path='' as $$
 with ver as (select v.id, v.course_id, v.version, v.title from public.course_versions v where v.status in ('published','withdrawn')),
 pub as (select distinct v.course_id from public.course_versions v where v.status='published'),
 enr as (select e.user_id, v.course_id, min(e.enrolled_at) enrolled_at, (array_agg(e.course_version_id order by v.version desc))[1] cur
  from public.course_enrollments e join ver v on v.id=e.course_version_id where v.course_id in (select course_id from pub) group by e.user_id, v.course_id),
 act as (select x.user_id, v.course_id, max(x.at) last_at from (
   select p.user_id, p.course_version_id vid, p.updated_at at from public.course_lesson_progress p
   union all select w.user_id, w.course_version_id, w.updated_at from private.course_assignment_work w
   union all select a.user_id, a.course_version_id, coalesce(a.submitted_at, a.started_at) from private.course_final_quiz_attempts a
   union all select s.user_id, s.course_version_id, s.updated_at from private.course_lab_submissions s) x
  join ver v on v.id=x.vid group by 1, 2),
 les as (select l.course_version_id vid, l.id, l.title, l.is_sample, m.id module_id, m.position mpos,
   row_number() over (partition by l.course_version_id order by m.position, l.position) n
  from public.course_lessons l join public.course_modules m on m.id=l.module_id where l.course_version_id in (select cur from enr)),
 base as (
  select e.user_id, e.course_id, e.enrolled_at, e.cur, cv.version, cv.title course_title, a.last_at,
   'https://courses.armatureailabs.com/?version=' || e.cur as course_url,
   (select count(*) from les where les.vid=e.cur) total,
   (select count(*) from public.course_lesson_progress p join les on les.id=p.lesson_id where p.user_id=e.user_id and p.course_version_id=e.cur and p.read_at is not null) read,
   (select min(f) from (select min(q.submitted_at) f from private.course_final_quiz_attempts q where q.user_id=e.user_id and q.course_version_id=e.cur and q.passed
     union all select r.passed_at from private.course_assessment_results r where r.user_id=e.user_id and r.course_version_id=e.cur) ff) finished_at,
   coalesce(nullif(split_part(btrim((select pr.display_name from public.profiles pr where pr.id=e.user_id)), ' ', 1), ''),
     nullif(split_part(btrim((select o.full_name from public.basic_onboarding_applications o where o.user_id=e.user_id order by o.created_at desc limit 1)), ' ', 1), '')) first_name,
   coalesce((select max(a2.last_at) from act a2 where a2.user_id=e.user_id) >= p_now - interval '3 days', false) recently_active
  from enr e join ver cv on cv.id=e.cur left join act a on a.user_id=e.user_id and a.course_id=e.course_id),
 cand as (
  -- Course updated: a move into the learner's current version since launch, in the last 14 days, for learners who had started.
  select b.user_id, b.course_id, 'course_updated'::text kind, m.id::text subject_key, 1 priority, true quiet_exempt,
   jsonb_build_object('version', b.version, 'lessonsUpdated', (select count(*) from public.course_lesson_progress p where p.user_id=b.user_id
     and p.course_version_id=b.cur and p.read_at is not null and p.content_updated_at is not null), 'lessonsRead', b.read, 'lessonsTotal', b.total) extra, b.first_name, b.course_title, b.course_url, b.recently_active
  from base b join private.course_version_moves m on m.to_version_id=b.cur and m.created_at >= greatest(p_launched, p_now - interval '14 days')
  where exists(select 1 from public.course_enrollments e where e.user_id=b.user_id and e.course_version_id=m.from_version_id)
   and exists(select 1 from public.course_lesson_progress p where p.user_id=b.user_id and p.course_version_id=b.cur)
  union all
  -- Finished: final assessment passed since launch, in the last 14 days.
  select b.user_id, b.course_id, 'finished', '', 2, true, '{}'::jsonb, b.first_name, b.course_title, b.course_url, b.recently_active
  from base b where b.finished_at >= greatest(p_launched, p_now - interval '14 days')
  union all
  -- Lab ready: every lesson before the first unstarted lab module read (at least one), checkpoint not started.
  (select distinct on (b.user_id, b.course_id) b.user_id, b.course_id, 'lab_ready', mm.source_id, 3, false,
   jsonb_build_object('labTitle', coalesce(r.title, mm.title), 'location', r.location), b.first_name, b.course_title, b.course_url, b.recently_active
  from base b join private.course_lab_forms f on f.course_version_id=b.cur join public.course_modules mm on mm.id=f.module_id
  left join public.course_lab_requirements r on r.course_version_id=b.cur and r.module_id=mm.id
  where b.finished_at is null
   and exists(select 1 from les where les.vid=b.cur and les.mpos < mm.position)
   and not exists(select 1 from les where les.vid=b.cur and les.mpos < mm.position and not exists(
    select 1 from public.course_lesson_progress p where p.user_id=b.user_id and p.lesson_id=les.id and p.read_at is not null))
   and not exists(select 1 from private.course_lab_submissions s where s.user_id=b.user_id and s.course_version_id=b.cur and s.module_id=mm.id)
  order by b.user_id, b.course_id, mm.position)
  union all
  -- Nearly there: 80% or more read, no activity for 7 days.
  select b.user_id, b.course_id, 'nearly_there', '', 4, false,
   jsonb_build_object('lessonsLeft', b.total - b.read,
    'assignmentsLeft', (select count(*) from les join private.course_lesson_content c on c.lesson_id=les.id cross join lateral jsonb_array_elements(c.blocks) blk(v)
      where les.vid=b.cur and c.blocks @> '[{"type":"code_assignment"}]' and blk.v->>'type'='code_assignment' and not exists(select 1 from private.course_assignment_work w
       where w.user_id=b.user_id and w.lesson_id=les.id and w.block_id=blk.v->>'id' and w.best_total>0 and w.best_passed=w.best_total)),
    'labsLeft', (select count(*) from private.course_lab_forms f left join private.course_lab_submissions s on s.user_id=b.user_id and s.course_version_id=f.course_version_id
      and s.module_id=f.module_id where f.course_version_id=b.cur and coalesce(s.status,'') <> 'approved'),
    'finalQuiz', exists(select 1 from private.course_final_quizzes q where q.course_version_id=b.cur)), b.first_name, b.course_title, b.course_url, b.recently_active
  from base b where b.finished_at is null and b.total > 0 and b.read * 5 >= b.total * 4 and b.last_at <= p_now - interval '7 days'
  union all
  -- Pick up where you left off: no activity for 14 days, not finished; every 21 days, at most 3 times per course.
  select b.user_id, b.course_id, 'pick_up', 'n' || (h.sent + 1), 5, false,
   jsonb_build_object('lessonsRead', b.read, 'lessonsTotal', b.total,
    'stoppedIn', (select les.title from public.course_lesson_progress p join les on les.id=p.lesson_id where p.user_id=b.user_id and p.course_version_id=b.cur order by p.updated_at desc limit 1),
    'nextLesson', (select jsonb_build_object('title', les.title, 'url', b.course_url || '&lesson=' || les.id) from les where les.vid=b.cur and not exists(
      select 1 from public.course_lesson_progress p where p.user_id=b.user_id and p.lesson_id=les.id and p.read_at is not null) order by les.n limit 1)), b.first_name, b.course_title, b.course_url, b.recently_active
  from base b cross join lateral (select count(*) sent, max(l.created_at) last_sent from private.course_email_log l where l.user_id=b.user_id and l.course_id=b.course_id
    and l.kind='pick_up' and l.pilot=p_pilot and l.state not in ('failed','skipped')) h
  where b.finished_at is null and b.read < b.total and b.last_at <= p_now - interval '14 days' and h.sent < 3
   and (h.last_sent is null or h.last_sent <= p_now - interval '21 days')
  union all
  -- Start here: enrolled 2 days ago or more, nothing opened yet.
  select b.user_id, b.course_id, 'start_here', '', 6, false,
   jsonb_build_object('firstLesson', (select jsonb_build_object('title', les.title, 'url', b.course_url || '&lesson=' || les.id) from les where les.vid=b.cur order by les.n limit 1),
    'samples', coalesce((select jsonb_agg(les.title order by les.n) from (select * from les where les.vid=b.cur and les.is_sample order by les.n limit 3) les), '[]'::jsonb)), b.first_name, b.course_title, b.course_url, b.recently_active
  from base b where b.finished_at is null and b.last_at is null and b.enrolled_at <= p_now - interval '2 days' and b.total > 0)
 select c.user_id, c.course_id, c.kind, c.subject_key, c.priority, c.quiet_exempt or not c.recently_active,
  c.extra || jsonb_build_object('firstName', c.first_name, 'courseTitle', c.course_title, 'courseUrl', c.course_url)
 from cand c
 where not exists(select 1 from private.course_email_log l where l.user_id=c.user_id and l.course_id=c.course_id and l.kind=c.kind
   and l.subject_key=c.subject_key and l.pilot=p_pilot);
$$;

-- Daily queue: applies consent, the suppression list, the 7-day limit and the 3-day quiet rule, picks one email per learner,
-- and queues it. Service role only (the course-nudges function).
create function public.course_email_enqueue() returns jsonb
language plpgsql security definer set search_path='' as $$
declare s private.course_email_settings; queued integer := 0; v_pilot boolean;
begin
 select * into s from private.course_email_settings;
 perform private.course_email_retention();
 if s.mode='off' then return jsonb_build_object('mode','off','queued',0); end if;
 v_pilot := s.mode='pilot';
 if v_pilot and cardinality(s.pilot_recipients)=0 then return jsonb_build_object('mode','pilot','queued',0,'error','no_pilot_recipients'); end if;
 with c as (select * from private.course_email_candidates(clock_timestamp(), s.launched_at, v_pilot)),
 eligible as (
  select c.*, u.email from c join auth.users u on u.id=c.user_id
  where c.quiet_exempt
   and u.email is not null
   and (v_pilot or (u.email_confirmed_at is not null and exists(select 1 from public.course_email_preferences p where p.user_id=c.user_id and p.opted_in)))
   and not exists(select 1 from public.member_notification_suppressions x where lower(x.recipient_email)=lower(u.email))
   and not exists(select 1 from public.basic_onboarding_applications o where o.user_id=c.user_id and o.date_of_birth > (clock_timestamp() - interval '18 years')::date)
   and not exists(select 1 from private.course_email_log l where l.user_id=c.user_id and l.pilot=v_pilot and l.state not in ('failed','skipped')
    and l.created_at > clock_timestamp() - interval '7 days')),
 pick as (select distinct on (e.user_id) e.* from eligible e order by e.user_id, e.priority, e.course_id),
 ins as (
  insert into private.course_email_log(user_id, course_id, kind, subject_key, pilot, recipient_email, payload)
  select p.user_id, p.course_id, p.kind, p.subject_key, v_pilot, case when v_pilot then s.pilot_recipients[1] else p.email end,
   case when v_pilot then p.payload || jsonb_build_object('pilotFor', coalesce(p.payload->>'firstName', 'a learner')) else p.payload end
  from (select * from pick order by priority, user_id limit case when v_pilot then s.pilot_daily_limit else s.daily_limit end) p
  on conflict do nothing returning 1)
 select count(*) into queued from ins;
 return jsonb_build_object('mode', s.mode, 'queued', queued);
end;
$$;

-- Claim up to p_limit queued emails for sending. Live emails to learners who have since unsubscribed or joined the
-- suppression list are skipped here. A row first tried 23 hours ago or more becomes unknown instead of being retried.
create function public.claim_course_emails(p_limit integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s private.course_email_settings; result jsonb;
begin
 if p_limit is null or p_limit not between 1 and 25 then raise exception 'Invalid limit' using errcode='22023'; end if;
 select * into s from private.course_email_settings;
 update private.course_email_log set state='unknown', lease_token=null, lease_until=null
  where state in ('sending','retry') and first_attempt_at < clock_timestamp() - interval '23 hours' and (state='retry' or lease_until < clock_timestamp());
 update private.course_email_log l set state='skipped', lease_token=null, lease_until=null
  where l.state in ('queued','retry') and (s.mode='off' or (l.pilot and s.mode<>'pilot') or (not l.pilot and (s.mode<>'live'
   or not exists(select 1 from public.course_email_preferences p where p.user_id=l.user_id and p.opted_in)
   or exists(select 1 from public.member_notification_suppressions x where lower(x.recipient_email)=lower(l.recipient_email)))));
 with c as (select l.id from private.course_email_log l
   where l.state in ('queued','retry') or (l.state='sending' and l.lease_until < clock_timestamp())
   order by l.created_at limit p_limit for update skip locked),
 u as (update private.course_email_log l set state='sending', lease_token=extensions.gen_random_uuid(), lease_until=clock_timestamp() + interval '3 minutes',
   attempts=l.attempts+1, first_attempt_at=coalesce(l.first_attempt_at, clock_timestamp())
  from c where l.id=c.id returning l.*)
 select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'leaseToken',u.lease_token,'kind',u.kind,'templateVersion',u.template_version,
   'recipient',u.recipient_email,'pilot',u.pilot,'payload',u.payload,'firstAttemptAt',u.first_attempt_at,'sender',s.sender,'replyTo',s.reply_to,
   'unsubscribeToken',case when u.pilot then null else (select p.unsubscribe_token from public.course_email_preferences p where p.user_id=u.user_id) end)), '[]'::jsonb)
  into result from u;
 return result;
end;
$$;

create function public.finish_course_email(p_id uuid, p_lease_token uuid, p_outcome text, p_provider_id text) returns boolean
language plpgsql security definer set search_path='' as $$
declare l private.course_email_log;
begin
 if p_outcome is null or p_outcome not in ('accepted','retry','failed','unknown') then raise exception 'Invalid outcome' using errcode='22023'; end if;
 if p_outcome='accepted' and (p_provider_id is null or p_provider_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then raise exception 'Invalid provider id' using errcode='22023'; end if;
 update private.course_email_log set state=case when p_outcome='retry' and attempts >= 5 then 'failed' else p_outcome end,
  provider_id=case when p_outcome='accepted' then p_provider_id end, sent_at=case when p_outcome='accepted' then clock_timestamp() end,
  lease_token=null, lease_until=null
 where id=p_id and lease_token=p_lease_token and state='sending' returning * into l;
 if not found then return false; end if;
 if l.provider_id is not null then perform private.reconcile_course_email(l.provider_id); end if;
 return true;
end;
$$;

-- Delivery events from the shared Resend webhook: latest state on the log row; bounces and complaints of live emails
-- join the shared suppression list.
create function private.reconcile_course_email(p_provider text) returns void
language plpgsql security definer set search_path='' as $$
declare l private.course_email_log; e public.member_notification_events; v text;
begin
 select * into l from private.course_email_log where provider_id=p_provider for update;
 if not found then return; end if;
 select * into e from public.member_notification_events where provider_id=p_provider
  order by private.member_delivery_rank(substr(event_type,7)) desc, occurred_at desc, event_id desc limit 1;
 if not found then return; end if;
 v := substr(e.event_type, 7);
 update private.course_email_log set delivery_state=v, delivery_updated_at=e.occurred_at where id=l.id;
 if v in ('bounced','complained','suppressed') then
  insert into public.member_notification_suppressions(recipient_email, reason) values (lower(l.recipient_email), v)
  on conflict (recipient_email) do update set reason=excluded.reason
  where private.member_delivery_rank(excluded.reason) > private.member_delivery_rank(member_notification_suppressions.reason);
 end if;
end;
$$;

create function private.course_email_event_trigger() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform private.reconcile_course_email(new.provider_id);
 return null;
end;
$$;
create trigger course_email_events after insert on public.member_notification_events
 for each row when (new.provider_id is not null) execute function private.course_email_event_trigger();

-- Retention: rows older than 12 months are folded into monthly counts, then removed.
create function private.course_email_retention() returns integer
language plpgsql security definer set search_path='' as $$
declare removed integer;
begin
 with old as (delete from private.course_email_log where created_at < clock_timestamp() - interval '12 months' and state not in ('queued','sending','retry') returning *),
 counts as (select date_trunc('month', created_at)::date as month, kind, pilot, state, count(*)::integer as emails from old group by 1,2,3,4),
 merged as (insert into private.course_email_monthly select * from counts
  on conflict (month, kind, pilot, state) do update set emails=course_email_monthly.emails + excluded.emails returning 1)
 select count(*) into removed from old;
 return removed;
end;
$$;

-- Owner screen ------------------------------------------------------------------------------------------------------------
create function public.admin_course_email_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare s private.course_email_settings;
begin
 if not (private.course_is_admin() and private.is_staff(array['super_admin']::public.staff_role[])) then raise exception 'Course email settings are for the owner' using errcode='42501'; end if;
 select * into s from private.course_email_settings;
 return jsonb_build_object('mode', s.mode, 'pilotRecipients', to_jsonb(s.pilot_recipients), 'sender', s.sender, 'replyTo', s.reply_to,
  'dailyLimit', s.daily_limit, 'pilotDailyLimit', s.pilot_daily_limit, 'updatedAt', s.updated_at,
  'learners', (select jsonb_build_object('enrolled', count(*), 'optedIn', count(*) filter (where p.opted_in), 'optedOut', count(*) filter (where p.user_id is not null and not p.opted_in),
    'notAsked', count(*) filter (where p.user_id is null))
   from (select distinct e.user_id from public.course_enrollments e where not exists(select 1 from public.staff_roles r where r.user_id=e.user_id)) x
   left join public.course_email_preferences p on p.user_id=x.user_id),
  'last30Days', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'pilot', pilot, 'state', state, 'emails', n) order by pilot, kind, state)
   from (select kind, pilot, coalesce(delivery_state, state) state, count(*) n from private.course_email_log where created_at > clock_timestamp() - interval '30 days' group by 1,2,3) t), '[]'::jsonb),
  'recent', coalesce((select jsonb_agg(r order by r->>'createdAt' desc) from (select jsonb_build_object('kind', l.kind, 'pilot', l.pilot, 'state', coalesce(l.delivery_state, l.state),
    'course', (select v.title from public.course_versions v where v.course_id=l.course_id and v.status='published' order by v.version desc limit 1),
    'createdAt', l.created_at, 'recipient', case when l.pilot then l.recipient_email else '(learner)' end) r
   from private.course_email_log l order by l.created_at desc limit 20) t), '[]'::jsonb));
end;
$$;

create function public.admin_set_course_email_mode(p_mode text, p_pilot_recipients text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;
begin
 if not (private.course_is_admin() and private.is_staff(array['super_admin']::public.staff_role[])) then raise exception 'Course email settings are for the owner' using errcode='42501'; end if;
 if p_mode is null or p_mode not in ('off','pilot','live') then raise exception 'Choose off, pilot or live' using errcode='22023'; end if;
 if p_pilot_recipients is null or cardinality(p_pilot_recipients) > 5 then raise exception 'Up to 5 pilot addresses' using errcode='22023'; end if;
 foreach r in array p_pilot_recipients loop
  if r !~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$' or length(r) > 254 then raise exception 'Invalid pilot address' using errcode='22023'; end if;
 end loop;
 if p_mode='pilot' and cardinality(p_pilot_recipients)=0 then raise exception 'Pilot mode needs at least one address' using errcode='22023'; end if;
 update private.course_email_settings set mode=p_mode, pilot_recipients=p_pilot_recipients, updated_at=clock_timestamp(), updated_by=auth.uid(),
  launched_at=case when mode='off' and p_mode<>'off' and not exists(select 1 from private.course_email_log) then clock_timestamp() else launched_at end;
 return public.admin_course_email_overview();
end;
$$;

-- Daily wake-up at 10:01 IST, signed with the existing member notification wake-up key (message prefix course-nudges).
create function private.wake_course_nudges() returns bigint
language plpgsql security definer set search_path='' as $$
declare signing_key text; stamp text; signature text;
begin
 if exists(select 1 from private.course_email_settings where mode='off') then return null; end if;
 select decrypted_secret into signing_key from vault.decrypted_secrets where name='member_notifications_wakeup_key';
 if signing_key is null or length(signing_key) not between 32 and 256 then raise exception 'Configure member_notifications_wakeup_key before course emails'; end if;
 stamp := floor(extract(epoch from clock_timestamp()))::bigint::text;
 signature := encode(extensions.hmac('course-nudges:' || stamp, signing_key, 'sha256'), 'hex');
 return net.http_post(url:='https://uxfhdfagrmaeyuaipaar.supabase.co/functions/v1/course-nudges', body:='{}'::jsonb,
  headers:=jsonb_build_object('Content-Type','application/json','x-armature-wakeup-time',stamp,'x-armature-wakeup-signature',signature), timeout_milliseconds:=120000);
end;
$$;

revoke all on function private.course_email_wording(text), private.course_email_candidates(timestamptz,timestamptz,boolean), private.reconcile_course_email(text),
 private.course_email_event_trigger(), private.course_email_retention(), private.wake_course_nudges() from public, anon, authenticated, service_role;
revoke all on function public.get_my_course_email_preference(), public.set_my_course_email_preference(boolean,text), public.unsubscribe_course_emails(uuid,boolean),
 public.course_email_enqueue(), public.claim_course_emails(integer), public.finish_course_email(uuid,uuid,text,text),
 public.admin_course_email_overview(), public.admin_set_course_email_mode(text,text[]) from public, anon, authenticated;
grant execute on function public.get_my_course_email_preference(), public.set_my_course_email_preference(boolean,text),
 public.admin_course_email_overview(), public.admin_set_course_email_mode(text,text[]) to authenticated;
grant execute on function public.unsubscribe_course_emails(uuid,boolean) to anon, authenticated, service_role;
grant execute on function public.course_email_enqueue(), public.claim_course_emails(integer), public.finish_course_email(uuid,uuid,text,text) to service_role;

do $$ begin
 if has_table_privilege('anon','vault.decrypted_secrets','SELECT') or has_table_privilege('authenticated','vault.decrypted_secrets','SELECT') then
  raise exception 'Vault secrets must remain private'; end if;
 perform cron.schedule('course-nudges-daily', '31 4 * * *', 'select private.wake_course_nudges()');
end $$;
commit;
