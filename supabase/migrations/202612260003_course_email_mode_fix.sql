-- Switching the course email mode from the admin screen failed with "UPDATE requires a WHERE clause" (26 December 2026).
-- API requests run with the safeupdate guard, which refuses any UPDATE without a WHERE clause, inside functions too. The
-- settings table has one row (id = true), so the update now names it. Nothing else changes.
begin;

create or replace function public.admin_set_course_email_mode(p_mode text, p_pilot_recipients text[]) returns jsonb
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
  launched_at=case when mode='off' and p_mode<>'off' and not exists(select 1 from private.course_email_log) then clock_timestamp() else launched_at end
  where id;
 return public.admin_course_email_overview();
end;
$$;

commit;
