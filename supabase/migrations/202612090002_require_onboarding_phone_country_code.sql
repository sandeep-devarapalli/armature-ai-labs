-- Current forms send an international number. Legacy local input can reuse
-- the exact +91 OTP proof on this account, without inferring a country code.
create function private.onboarding_phone_for_save(p_phone text) returns text
language plpgsql set search_path='' as $$
declare
  v_phone text := private.normalize_membership_phone(p_phone);
  v_local text := btrim(p_phone);
begin
  -- Serialize the application write with this account's OTP operation.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,100102));
  if v_phone is not null then return v_phone; end if;

  if v_local ~ '^[6-9][0-9]{9}$' then
    select p.phone into v_phone
    from private.member_phone_verifications p
    join auth.users u on u.id=p.user_id
    where p.user_id=auth.uid()
      and p.phone='+91'||v_local
      and p.phone=private.normalize_membership_phone('+'||ltrim(u.phone,'+'))
      and p.verified_at<=now()
      and u.phone_confirmed_at is not null
      and u.email_confirmed_at is not null
      and u.deleted_at is null
      and not coalesce(u.is_anonymous,false)
      and nullif(u.phone_change,'') is null;
    if v_phone is not null then return v_phone; end if;
  end if;

  raise exception 'Include the country code in your mobile number' using errcode='22023';
end;
$$;

revoke all on function private.onboarding_phone_for_save(text) from public,anon,authenticated,service_role;

create or replace function public.submit_basic_onboarding(p_full_name text,p_phone text,p_linkedin_url text,p_date_of_birth date,p_notice_version text)
returns public.basic_onboarding_applications language plpgsql security definer set search_path='' as $$
declare v_application public.basic_onboarding_applications;
begin
  perform private.require_onboarding_enabled();
  if p_notice_version is distinct from '2026-09-26-release-1' then
    raise exception 'Current privacy notice acceptance required' using errcode='42501';
  end if;
  v_application := private.submit_basic_onboarding(
    p_full_name,private.onboarding_phone_for_save(p_phone),p_linkedin_url,p_date_of_birth);
  insert into public.onboarding_notice_acceptances(user_id,revision,notice_version)
    values(v_application.user_id,v_application.revision,p_notice_version);
  return v_application;
end;
$$;

create or replace function public.resubmit_basic_onboarding(p_full_name text,p_phone text,p_linkedin_url text,p_date_of_birth date,p_notice_version text)
returns public.basic_onboarding_applications language plpgsql security definer set search_path='' as $$
declare v_application public.basic_onboarding_applications;
begin
  perform private.require_onboarding_enabled();
  if p_notice_version is distinct from '2026-09-26-release-1' then
    raise exception 'Current privacy notice acceptance required' using errcode='42501';
  end if;
  v_application := private.resubmit_basic_onboarding(
    p_full_name,private.onboarding_phone_for_save(p_phone),p_linkedin_url,p_date_of_birth);
  insert into public.onboarding_notice_acceptances(user_id,revision,notice_version)
    values(v_application.user_id,v_application.revision,p_notice_version);
  return v_application;
end;
$$;
