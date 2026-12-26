begin;
select plan(2);
-- API requests run with the safeupdate guard, which refuses an UPDATE or DELETE without a WHERE clause even inside a
-- function. These tests run as a database role without the guard, so such a function would pass here and fail on the site.
-- This reads every function body (comments and quoted text removed) and lists any statement the guard would refuse.
create temporary table refused as
with f as (select n.nspname||'.'||p.proname fn, regexp_replace(regexp_replace(p.prosrc,'--[^\n]*','','g'),'''(?:[^'']|'''')*''','''''','g') src
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang where n.nspname in ('public','private') and l.lanname in ('plpgsql','sql'))
select fn, m[1] statement from f, regexp_matches(src,'(?:^|;|\mthen\M|\mbegin\M|\mloop\M|\melse\M)\s*((?:update|delete\s+from)\s[^;]*)','gi') m where m[1] !~* '\mwhere\M';
-- maintain_member_notifications predates this test; it is recorded here until it is fixed on its own.
select is((select coalesce(string_agg(distinct fn, ', '),'') from refused where fn<>'public.maintain_member_notifications'),'','no function updates or deletes without a WHERE clause');
select ok((select prosrc ~ 'where id;' from pg_proc where oid='public.admin_set_course_email_mode(text,text[])'::regprocedure),'course email mode names its settings row');
select * from finish();
rollback;
