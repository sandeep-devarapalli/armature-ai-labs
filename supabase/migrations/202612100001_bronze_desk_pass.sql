-- New desk terms use an inclusive start and the clamped calendar anniversary as
-- their exclusive end. Existing quotes keep their recorded dates and amounts.
alter table public.booking_products drop constraint booking_products_unit_check,
  add constraint booking_products_unit_check check(unit in ('day','week','month','hour','bronze')),
  add constraint booking_products_bronze_workspace_check check(unit<>'bronze' or (kind='workspace' and code='workspace-bronze'));
alter table private.live_desk_quotes drop constraint live_desk_quotes_unit_check,
  add constraint live_desk_quotes_unit_check check(unit in ('day','week','month','bronze'));
alter table private.membership_paid_terms drop constraint membership_paid_terms_unit_check,
  add constraint membership_paid_terms_unit_check check(unit in ('day','week','month','bronze'));

-- Enable the product separately when the customer entry point is ready.
insert into public.booking_products(code,name,kind,unit,price_paise,enabled)
values('workspace-bronze','Bronze Pass','workspace','bronze',3100000,false);

create function private.desk_pass_last_day(p_unit text,p_start date)
returns date language sql immutable set search_path='' as $$
  select case p_unit when 'week' then p_start+6
    when 'month' then (p_start+interval '1 month')::date-1
    when 'bronze' then (p_start+interval '3 months')::date-1
    else p_start end;
$$;

create function private.desk_pass_dates(p_unit text,p_dates date[])
returns date[] language plpgsql immutable set search_path='' as $$
begin
  if p_unit not in ('month','bronze') then
    return private.pass_dates(p_unit,p_dates);
  end if;
  if cardinality(p_dates) is distinct from 1 or not coalesce(isfinite(p_dates[1]),false) then
    raise exception using errcode='22023', message='Select one pass start date';
  end if;
  return array(select d::date from generate_series(p_dates[1]::timestamp,
    private.desk_pass_last_day(p_unit,p_dates[1])::timestamp,interval '1 day') d);
end;
$$;
revoke all on function private.desk_pass_last_day(text,date),private.desk_pass_dates(text,date[])
  from public,anon,authenticated,service_role;

-- Extend the resource horizon only inside trusted Bronze session creation.
alter table private.workspace_booking_requests add column bronze_horizon_end timestamptz;

-- An already signed Month Pass may begin on a closed first of the month.
-- New quotes require an open start for every desk term.
alter table private.live_desk_quotes add column open_start_required boolean not null default false;
alter table private.live_desk_quotes alter column open_start_required set default true;

create or replace function private.validate_booking_request_with_access(p_user_id uuid,p_resource_id uuid,p_starts_at timestamptz,p_ends_at timestamptz,p_guest_count integer,p_access_source text,p_organization_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare r public.resources; mins numeric;
begin
 perform private.require_booking_policy_access(p_user_id,p_resource_id,p_starts_at,p_ends_at,p_access_source,p_organization_id,p_guest_count);
 select * into r from public.resources where id=p_resource_id;
 mins:=extract(epoch from p_ends_at-p_starts_at)/60;
 if p_starts_at<=now() or (
   p_starts_at>now()+make_interval(days=>r.booking_horizon_days)
   and not exists(select 1 from private.workspace_booking_requests q
     where q.transaction_id=txid_current() and q.resource_id=p_resource_id
       and q.bronze_horizon_end>=p_ends_at)
 ) then
   raise exception 'Booking is outside the future booking horizon' using errcode='22023';
 end if;
 if mins>r.max_duration_minutes or mod(mins,r.increment_minutes)<>0 or mod(extract(epoch from p_starts_at)/60,r.increment_minutes)<>0 then raise exception 'Booking violates configured duration or increments' using errcode='22023'; end if;
end; $$;
create function private.list_desk_term_dates(
  p_chair text, p_pass text, p_from date, p_to date, p_legacy_month_start boolean
)
returns table (booking_date date, available boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_resource public.resources;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_pass is null or p_pass not in ('day', 'week', 'month', 'bronze')
    or p_chair is null or p_chair !~ '^S(0[1-9]|1[0-9]|2[0-5])$'
    or p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or p_from < v_today or p_to < p_from or p_to - p_from > 31
    or p_to > v_today + 366 then
    raise exception using errcode = '22023', message = 'Select a desk, pass and valid calendar window';
  end if;
  if not exists (
    select 1 from public.booking_policy_settings where singleton and public_desk_calendar_enabled
  ) then
    raise exception using errcode = '42501', message = 'The desk calendar is closed';
  end if;

  select r.* into v_resource
  from public.booking_inventory i
  join public.resources r on r.id = i.resource_id
  join public.resource_booking_policies policy on policy.resource_id = r.id
  where i.code = p_chair and policy.kind = 'workspace';

  return query
  with starts as (
    select p_from + n as day
    from generate_series(0, p_to - p_from) n
  ), passes as (
    select day, private.desk_pass_dates(p_pass, array[day]) as days from starts
  ), periods as (
    select day, days, tstzrange(
      (day + time '09:00') at time zone 'Asia/Kolkata',
      (days[cardinality(days)] + time '17:00') at time zone 'Asia/Kolkata', '[)'
    ) as period
    from passes
  )
  select candidate.day,
    coalesce(v_resource.active and v_resource.reservable and v_resource.capacity = 1
      and exists (
        select 1 from public.booking_products
        where code = 'workspace-' || p_pass and kind = 'workspace' and unit = p_pass
          and enabled and price_paise is not null and (p_pass<>'bronze' or price_paise=3100000)
      )
      and (lower(candidate.period) > now()
        or (p_pass='day' and p_chair ~ '^S(0[1-9]|1[0-3])$' and candidate.day=v_today
          and now()<private.desk_payment_deadline(v_resource.id,candidate.period,true)))
      and (p_pass='bronze' or upper(candidate.period) <= now() + make_interval(days => v_resource.booking_horizon_days))
      and (private.desk_day_open(v_resource.id,candidate.day)
        or (p_legacy_month_start and p_pass='month' and extract(day from candidate.day)=1))
      and exists (select 1 from unnest(candidate.days) d where private.desk_day_open(v_resource.id, d))
      and not exists (
        select 1 from unnest(candidate.days) d
        join public.booking_closures c on c.location_id = v_resource.location_id and c.closed_on = d
      )
      and not exists (
        select 1 from public.resource_reservations r
        where r.resource_id = v_resource.id and r.released_at is null and r.period && candidate.period
      )
      and not exists (
        select 1 from public.workspace_pass_allocations a
        where a.resource_id = v_resource.id and a.released_at is null
          and a.period && daterange(candidate.day, candidate.days[cardinality(candidate.days)] + 1, '[)')
      )
      and not exists (
        select 1 from private.checkout_inventory_holds h
        where h.resource_id = v_resource.id and h.released_at is null
          and h.expires_at > now() and h.period && candidate.period
      ), false)
  from periods candidate
  order by candidate.day;
end;
$$;

create function private.list_released_desk_dates(
  p_chair text,p_pass text,p_from date,p_to date,p_legacy_month_start boolean
)
returns table(booking_date date,available boolean)
language sql stable security definer set search_path='' as $$
  select d.booking_date,d.available and (
    (p_pass<>'bronze' and p_chair !~ '^S(0[1-9]|1[0-3])$') or (
      (p_pass<>'bronze' or p_chair ~ '^S(0[1-9]|1[0-3])$') and
      d.booking_date<=(now() at time zone 'Asia/Kolkata')::date+30
      and not exists (
        select 1 from private.ground_floor_events(
          d.booking_date, private.desk_pass_last_day(p_pass,d.booking_date)
        ) e where e.blocks_desk
      )
    )
  )
  from private.list_desk_term_dates(p_chair,p_pass,p_from,p_to,p_legacy_month_start) d
  order by d.booking_date;
$$;

revoke all on function private.list_desk_term_dates(text,text,date,date,boolean),
  private.list_released_desk_dates(text,text,date,date,boolean) from public,anon,authenticated,service_role;

create or replace function public.list_bookable_desk_dates(p_chair text,p_pass text,p_from date,p_to date)
returns table(booking_date date,available boolean)
language sql stable security definer set search_path='' as $$
  select * from private.list_released_desk_dates(p_chair,p_pass,p_from,p_to,false);
$$;

create or replace function private.reserve_workspace_pass(
  p_resource_id uuid,p_product_id uuid,p_dates date[],p_organization_id uuid,p_day_start timestamptz,p_saturday_sessions boolean
) returns uuid[]
language plpgsql security definer set search_path='' as $$
declare p public.booking_products; r public.resources; ds date[]; d date; ids uuid[]:='{}'; bid uuid; s timestamptz; e timestamptz;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select * into p from public.booking_products where id=p_product_id and enabled and kind in ('workspace','cabin') and unit in ('day','week','month','bronze');
 select rr.* into r from public.resources rr join public.booking_inventory i on i.resource_id=rr.id join public.resource_booking_policies bp on bp.resource_id=rr.id where rr.id=p_resource_id and bp.kind=p.kind for share of rr;
 if p.id is null or r.id is null or (p.kind='cabin' and (p.unit<>'month' or r.capacity<>6)) or (p.kind='workspace' and r.capacity<>1) then raise exception 'Configured workspace inventory required' using errcode='22023'; end if;
 ds:=case when p.kind='workspace' then private.desk_pass_dates(p.unit,p_dates)
   else private.pass_dates(p.unit,p_dates) end;
 if p_day_start is not null and (p.kind<>'workspace' or p.unit<>'day'
   or cardinality(ds)<>1 or p_organization_id is not null
   or ds[1]<>(now() at time zone 'Asia/Kolkata')::date) then
  raise exception 'Adjusted start is limited to a same-day personal Day Pass' using errcode='22023';
 end if;
 perform 1 from public.organization_memberships where organization_id=p_organization_id for share;
 if p.kind='cabin' and (p_organization_id is null or not private.is_team_admin(p_organization_id)) then raise exception 'Team admin required for whole cabin' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(r.location_id::text,13));
 perform pg_advisory_xact_lock(hashtextextended(r.id::text,14));
 if exists(select 1 from public.workspace_pass_allocations a where a.resource_id=r.id and a.released_at is null and exists(select 1 from unnest(ds) day where a.period @> day)) then raise exception 'Resource is reserved by a workspace pass' using errcode='23P01'; end if;
 if exists(select 1 from public.resource_reservations rr cross join unnest(ds) day where rr.resource_id=r.id and rr.released_at is null and rr.period && tstzrange((day+time '09:00') at time zone 'Asia/Kolkata',(day+time '17:00') at time zone 'Asia/Kolkata','[)')) then raise exception 'Resource is no longer available for selected dates' using errcode='23P01'; end if;
 insert into private.workspace_booking_requests(transaction_id,resource_id,bronze_horizon_end)
 values(txid_current(),r.id,case when p.unit='bronze'
   then (ds[cardinality(ds)]+time '17:00') at time zone 'Asia/Kolkata' end);
 foreach d in array ds loop
  continue when p.kind='workspace' and p.unit in ('week','month')
    and not p_saturday_sessions and extract(isodow from d)=6;
  if exists(select 1 from public.booking_closures where location_id=r.location_id and closed_on=d) then
   if p.unit='day' then raise exception 'Lab is closed on a selected date' using errcode='22023'; end if;
   continue;
  end if;
  s:=coalesce(p_day_start,(d+time '09:00') at time zone 'Asia/Kolkata'); e:=(d+time '17:00') at time zone 'Asia/Kolkata';
  if p.unit<>'day' and not private.within_resource_hours(r.id,s,e) then continue; end if;
  if not exists(select 1 from public.paid_access_entitlements x where x.product_id=p.id and x.resource_id=r.id and x.revoked_at is null and x.starts_at<=s and x.ends_at>=e and ((p_organization_id is null and x.user_id=auth.uid()) or x.organization_id=p_organization_id)) then raise exception 'Matching pass entitlement required' using errcode='42501'; end if;
  bid:=public.create_booking_with_access(r.id,s,e,'{}',null,null,case when p_organization_id is null then 'personal' else 'team' end,p_organization_id);
  ids:=array_append(ids,bid);
 end loop;
 delete from private.workspace_booking_requests where transaction_id=txid_current() and resource_id=r.id;
 if cardinality(ids)=0 then raise exception 'No open dates in selected pass' using errcode='22023'; end if;
 if p.unit in ('week','month','bronze') then
  insert into public.workspace_pass_allocations(resource_id,member_id,product_id,period,booking_ids) values(r.id,auth.uid(),p.id,daterange(ds[1],ds[cardinality(ds)]+1,'[)'),ids);
 end if;
 return ids;
end; $$;

create or replace function private.desk_price_released(p_unit text,p_amount bigint,p_allow_legacy boolean)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(
    p_amount=case p_unit when 'day' then 50000 when 'week' then 350000 when 'month' then 1300000 when 'bronze' then 3100000 end
    or (p_allow_legacy and p_amount=case p_unit when 'day' then 35000 when 'week' then 175000 end),
    false
  );
$$;
create or replace function public.claim_direct_desk_order(p_member uuid, p_quote uuid, p_policy_version text, p_order text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  q private.live_desk_quotes;
  settings public.booking_policy_settings;
  location uuid;
  accepted_at timestamptz;
begin
  select * into settings from public.booking_policy_settings where singleton for share;
  if settings.live_desk_checkout_enabled is not true or settings.mock_grants_enabled is not false
    or p_member is null or (p_member is distinct from settings.live_desk_checkout_member
      and not settings.public_desk_checkout_enabled)
    or not private.membership_levels_enabled() or not private.has_verified_membership(p_member) then
    raise exception using errcode='42501', message='Live desk checkout is unavailable';
  end if;
  if coalesce(p_policy_version,'') !~ '^[A-Za-z0-9._-]{4,80}$'
    or p_policy_version is distinct from settings.live_desk_checkout_policy_version then
    raise exception using errcode='22023', message='Current policy acceptance is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_member::text,85));
  select * into strict q from private.live_desk_quotes where id=p_quote and member_id=p_member for update;
  if q.payment_id is not null or (p_member is distinct from settings.live_desk_checkout_member
    and q.chair !~ '^S(0[1-9]|1[0-3])$') then
    raise exception using errcode='22023', message='Open released desk pass required';
  end if;

  select location_id into strict location from public.resources where id=q.resource_id for share;
  perform pg_advisory_xact_lock(hashtextextended(location::text,13));
  perform pg_advisory_xact_lock(hashtextextended(q.resource_id::text,14));
  if p_order is not null then
    -- Resume only the same order and keep its original hold and payment policy.
    if q.order_id is distinct from p_order
      or (p_member is distinct from settings.live_desk_checkout_member
        and not private.desk_price_released(q.unit,q.amount_paise,true))
      or not exists (
      select 1 from private.checkout_inventory_holds h where h.quote_id=q.id and h.released_at is null
        and h.expires_at>clock_timestamp()
        and private.desk_payment_deadline(q.resource_id,h.period,q.unit='day'
          and q.direct_accepted_at is not null and q.chair ~ '^S(0[1-9]|1[0-3])$')>clock_timestamp()
    ) then
      raise exception using errcode='22024', message='Existing order requires reconciliation';
    end if;
    update private.live_desk_quotes
    set direct_accepted_at=case when direct_policy_version=p_policy_version then direct_accepted_at else clock_timestamp() end,
      direct_policy_version=p_policy_version
    where id=q.id returning * into q;
    return to_jsonb(q);
  end if;
  if q.order_claimed_at is not null or q.order_id is not null or exists (
    select 1 from private.live_desk_quotes prior
    where prior.member_id=p_member and prior.id<>q.id and prior.order_claimed_at is not null
      and prior.payment_id is null and prior.starts_on<=q.ends_on and prior.ends_on>=q.starts_on
  ) then
    raise exception using errcode='22024', message='Existing order requires reconciliation';
  end if;
  if (p_member is distinct from settings.live_desk_checkout_member
      and not private.desk_price_released(q.unit,q.amount_paise,false))
    or not exists (select 1 from public.booking_products p where p.id=q.product_id and p.enabled and p.price_paise=q.amount_paise) then
    raise exception using errcode='PT409', message='desk_quote_price_changed';
  end if;
  if not exists (select 1 from private.list_released_desk_dates(q.chair,q.unit,q.starts_on,q.starts_on,
      not q.open_start_required and q.document_id is not null) where available) then
    raise exception using errcode='22023', message='Desk availability changed';
  end if;

  accepted_at := clock_timestamp();
  update private.live_desk_quotes set direct_accepted_at=accepted_at,direct_policy_version=p_policy_version where id=q.id;
  perform public.hold_signed_booking_inventory(q.id,q.resource_id,q.member_id,
    (q.starts_on+time '09:00') at time zone 'Asia/Kolkata',
    (q.ends_on+time '17:00') at time zone 'Asia/Kolkata',accepted_at);
  update private.live_desk_quotes set order_claimed_at=accepted_at,policy_version=p_policy_version
  where id=q.id returning * into q;
  return to_jsonb(q);
end;
$$;

create or replace function public.live_desk_checkout(p_action text,p_member uuid,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  q private.live_desk_quotes;
  settings public.booking_policy_settings;
  product public.booking_products;
  resource uuid;
  location uuid;
  days date[];
  starts date;
  chair_code text := p_input->>'chair';
  pass text := p_input->>'unit';
  period tstzrange;
  direct_day boolean;
  access_start timestamptz;
  decision_at timestamptz;
  hold private.checkout_inventory_holds;
  bookings uuid[];
  booking uuid;
  payment text := p_input->>'paymentId';
  provider_order text := p_input->>'orderId';
  refund bigint;
  previous_sub text := current_setting('request.jwt.claim.sub', true);
begin
  if p_action is null or p_action not in ('availability','quote','status','seal','claim_order','bind_order','lookup_order','capture','refund') then
    raise exception using errcode='22023', message='Unknown desk checkout action';
  end if;

  if p_action in ('availability','quote','seal','claim_order') then
    select * into settings from public.booking_policy_settings where singleton for share;
    if settings.live_desk_checkout_enabled is not true or settings.mock_grants_enabled is not false
      or p_member is null or (p_member is distinct from settings.live_desk_checkout_member
        and not settings.public_desk_checkout_enabled)
      or not private.membership_levels_enabled() or not private.has_verified_membership(p_member)
      or nullif(btrim(settings.live_desk_checkout_policy_version),'') is null then
      raise exception using errcode='42501', message='Live desk checkout is unavailable';
    end if;
  end if;

  if p_action in ('quote','seal','claim_order') and settings.public_desk_checkout_enabled
    and p_member is distinct from settings.live_desk_checkout_member then
    if p_action='quote' then
      if chair_code is null or chair_code !~ '^S(0[1-9]|1[0-3])$' or pass not in ('day','week','month','bronze') then
        raise exception using errcode='22023', message='Only released desk passes are available';
      end if;
    elsif not exists (select 1 from private.live_desk_quotes
      where id=(p_input->>'quoteId')::uuid and member_id=p_member and chair ~ '^S(0[1-9]|1[0-3])$'
        and private.desk_price_released(unit,amount_paise,p_action='claim_order' and document_id is not null)) then
      raise exception using errcode='22023', message='Only released desk passes are available';
    end if;
  end if;

  if p_action='availability' then
    if pass='bronze' and not exists(select 1 from public.booking_products
      where code='workspace-bronze' and price_paise=3100000 and enabled) then
      return jsonb_build_object('chairs','[]'::jsonb,'dates','[]'::jsonb);
    end if;
    return jsonb_build_object(
      'chairs', coalesce((select jsonb_agg(i.code order by i.code)
        from public.booking_inventory i join public.resources r on r.id=i.resource_id
        join public.resource_booking_policies p on p.resource_id=i.resource_id
        where i.code ~ '^S(0[1-9]|1[0-9]|2[0-5])$' and p.kind='workspace'
          and r.active and r.reservable and r.capacity=1
          and ((pass is distinct from 'bronze' and p_member=settings.live_desk_checkout_member)
            or i.code ~ '^S(0[1-9]|1[0-3])$')),'[]'::jsonb),
      'dates', case when chair_code is null then '[]'::jsonb else coalesce((
        select jsonb_agg(d order by d.booking_date)
        from public.list_bookable_desk_dates(chair_code,pass,(p_input->>'from')::date,(p_input->>'to')::date) d
      ), '[]'::jsonb) end);
  end if;

  if p_action='quote' then
    if p_input ? 'policyVersion'
      and p_input->>'policyVersion' is distinct from settings.live_desk_checkout_policy_version then
      raise exception using errcode='22023', message='Checkout policy configuration changed';
    end if;
    starts := (p_input->>'start')::date;
    select * into strict product from public.booking_products
    where kind='workspace' and code='workspace-'||pass and unit=pass and enabled and price_paise>=100;
    if (pass='bronze' or p_member is distinct from settings.live_desk_checkout_member)
      and not private.desk_price_released(pass,product.price_paise,false) then
      raise exception using errcode='22023', message='Released desk price required';
    end if;
    if not exists (select 1 from public.list_bookable_desk_dates(chair_code,pass,starts,starts) where available) then
      raise exception using errcode='22023', message='Desk dates are unavailable';
    end if;
    select resource_id into strict resource from public.booking_inventory where code=chair_code;
    days := private.desk_pass_dates(pass,array[starts]);
    perform pg_advisory_xact_lock(hashtextextended(p_member::text,85));
    select * into q from private.live_desk_quotes
    where member_id=p_member and resource_id=resource and product_id=product.id
      and starts_on=starts and amount_paise=product.price_paise and order_claimed_at is null
      and (pass='day' or saturday_sessions)
      and (pass<>'month' or open_start_required)
      and quoted_policy_version=settings.live_desk_checkout_policy_version
      and created_at>clock_timestamp()-interval '1 day'
      and not exists (select 1 from private.manual_desk_agreements a
        where a.quote_id=private.live_desk_quotes.id and a.approved_at<=clock_timestamp()-interval '30 minutes')
    order by created_at desc limit 1;
    if not found then
      q.id := extensions.gen_random_uuid();
      insert into private.live_desk_quotes
        (id,member_id,resource_id,product_id,chair,unit,starts_on,ends_on,amount_paise,quoted_policy_version,agreement_hash)
      values (q.id,p_member,resource,product.id,chair_code,pass,starts,days[cardinality(days)],product.price_paise,
        settings.live_desk_checkout_policy_version,
        encode(extensions.digest(convert_to(jsonb_build_array(q.id,p_member,resource,chair_code,pass,
          starts,days[cardinality(days)],product.price_paise,'INR','live',settings.live_desk_checkout_policy_version)::text,'UTF8'),'sha256'),'hex'))
      returning * into q;
    end if;
    return to_jsonb(q);
  end if;

  if p_member is null and p_action in ('lookup_order','capture','refund') then
    select * into q from private.live_desk_quotes where order_id=provider_order for update;
    if not found then return jsonb_build_object('status','ignored'); end if;
  else
    select * into strict q from private.live_desk_quotes
    where id=(p_input->>'quoteId')::uuid and member_id=p_member for update;
  end if;

  if p_action='lookup_order' then return to_jsonb(q); end if;

  if p_action in ('seal','claim_order')
    and q.quoted_policy_version is distinct from settings.live_desk_checkout_policy_version then
    raise exception using errcode='22023', message='A fresh quote is required for the current policy';
  end if;

  if p_action='seal' then
    if q.document_id is not null or coalesce(p_input->>'documentId','') !~ '^[A-Za-z0-9_-]{8,80}$'
      or coalesce(length(p_input->>'revision'),0) not between 10 and 80 then
      raise exception using errcode='22023', message='Seal the agreement once';
    end if;
    update private.live_desk_quotes set document_id=p_input->>'documentId',sealed_revision=p_input->>'revision'
    where id=q.id returning * into q;
  elsif p_action='claim_order' then
    if q.document_id is null or q.order_claimed_at is not null
      or p_input->>'policyVersion' is distinct from settings.live_desk_checkout_policy_version then
      raise exception using errcode='22023', message='Signed agreement and current policy acceptance required';
    end if;
    select location_id into strict location from public.resources where id=q.resource_id for share;
    perform pg_advisory_xact_lock(hashtextextended(location::text,13));
    perform pg_advisory_xact_lock(hashtextextended(q.resource_id::text,14));
    -- Existing signed quotes retain their original amount. New orders for
    -- unsigned quotes must use the current price in claim_direct_desk_order.
    if not exists (select 1 from public.booking_products p where p.id=q.product_id and p.enabled
      and (p.price_paise=q.amount_paise or private.desk_price_released(q.unit,q.amount_paise,true)))
      or not exists (select 1 from private.list_released_desk_dates(q.chair,q.unit,q.starts_on,q.starts_on,
      not q.open_start_required and q.document_id is not null) where available) then
      raise exception using errcode='22023', message='Desk price or availability changed';
    end if;
    perform public.hold_signed_booking_inventory(q.id,q.resource_id,q.member_id,
      (q.starts_on+time '09:00') at time zone 'Asia/Kolkata',
      (q.ends_on+time '17:00') at time zone 'Asia/Kolkata',(p_input->>'signedAt')::timestamptz);
    update private.live_desk_quotes set order_claimed_at=clock_timestamp(),policy_version=p_input->>'policyVersion'
    where id=q.id returning * into q;
  elsif p_action='bind_order' then
    if q.order_claimed_at is null or coalesce(provider_order,'') !~ '^order_[A-Za-z0-9]+$'
      or (q.order_id is not null and q.order_id<>provider_order) then
      raise exception using errcode='22023', message='Order binding must be immutable';
    end if;
    update private.live_desk_quotes set order_id=provider_order where id=q.id returning * into q;
  elsif p_action in ('capture','refund') then
    refund := (p_input->>'refundedAmount')::bigint;
    if q.order_id is null or q.order_id is distinct from provider_order
      or (p_input->>'amount')::bigint is distinct from q.amount_paise or p_input->>'currency' is distinct from 'INR'
      or coalesce(payment,'') !~ '^pay_[A-Za-z0-9]+$' or (q.payment_id is not null and q.payment_id<>payment)
      or refund is null or refund not between 0 and q.amount_paise then
      raise exception using errcode='22023', message='Payment does not match the bound live order';
    end if;
    q.refunded_amount := greatest(q.refunded_amount,refund);
    if q.refunded_amount=q.amount_paise then
      -- Lock the full pass before cancellation triggers lock the shared entitlement.
      perform 1 from public.bookings where id=any(q.booking_ids) order by id for update;
      foreach booking in array coalesce(q.booking_ids,'{}'::uuid[]) loop
        if exists (select 1 from public.bookings where id=booking and starts_at>clock_timestamp()
          and status in ('tentative','confirmed')) then
          perform set_config('request.jwt.claim.sub',q.member_id::text,true);
          perform public.cancel_booking(booking,'Razorpay payment fully refunded');
        end if;
      end loop;
      perform set_config('request.jwt.claim.sub',coalesce(previous_sub,''),true);
      update public.paid_access_entitlements set revoked_at=clock_timestamp()
      where id=q.entitlement_id and revoked_at is null;
      update private.membership_paid_terms set revoked_at=clock_timestamp()
      where provider='razorpay' and payment_reference=payment and revoked_at is null;
      perform public.release_signed_booking_inventory(q.id);
    elsif q.payment_id is null then
      select location_id into strict location from public.resources where id=q.resource_id for share;
      perform pg_advisory_xact_lock(hashtextextended(location::text,13));
      perform pg_advisory_xact_lock(hashtextextended(q.resource_id::text,14));
      select * into strict hold from private.checkout_inventory_holds where quote_id=q.id for update;
      period := hold.period;
      decision_at := clock_timestamp();
      direct_day := q.unit='day' and q.direct_accepted_at is not null and q.chair ~ '^S(0[1-9]|1[0-3])$';
      access_start := case when direct_day then private.desk_pass_start(q.resource_id,lower(period),decision_at)
        else lower(period) end;
      if hold.released_at is not null or hold.expires_at<=decision_at
        or private.desk_payment_deadline(q.resource_id,period,direct_day)<=decision_at then
        q.review_reason := 'hold_unavailable';
      elsif not private.has_verified_membership(q.member_id) then
        q.review_reason := 'membership_changed';
      else
        begin
          perform public.release_signed_booking_inventory(q.id);
          insert into public.paid_access_entitlements
            (user_id,product_id,resource_id,starts_at,ends_at,seats,price_paise,granted_by,source)
          values (q.member_id,q.product_id,q.resource_id,access_start,upper(period),1,q.amount_paise,q.member_id,'razorpay')
          returning id into q.entitlement_id;
          perform set_config('request.jwt.claim.sub',q.member_id::text,true);
          bookings := private.reserve_workspace_pass(q.resource_id,q.product_id,array[q.starts_on],null,
            case when access_start>lower(period) then access_start end,q.saturday_sessions);
          if cardinality(bookings) is distinct from (
            select count(*) from generate_series(q.starts_on::timestamp,q.ends_on::timestamp,interval '1 day') s(day)
            where private.desk_day_open(q.resource_id,s.day::date)
              and (q.unit='day' or q.saturday_sessions or extract(isodow from s.day)<>6)
          ) then
            raise exception using errcode='22023', message='Full signed period no longer available';
          end if;
          perform set_config('request.jwt.claim.sub',coalesce(previous_sub,''),true);
          insert into private.membership_paid_terms
            (user_id,kind,unit,starts_at,ends_at,provider,payment_reference,captured_at)
          values (q.member_id,'workspace',q.unit,access_start,upper(period),'razorpay',payment,now());
          q.booking_ids := bookings;
        exception when exclusion_violation or insufficient_privilege or invalid_parameter_value then
          q.entitlement_id := null;
          q.review_reason := 'booking_rules_changed';
        end;
      end if;
    end if;
    update private.live_desk_quotes set payment_id=payment,captured_at=coalesce(q.captured_at,now()),
      refunded_amount=q.refunded_amount,booking_ids=q.booking_ids,entitlement_id=q.entitlement_id,
      review_reason=q.review_reason
    where id=q.id returning * into q;
  end if;

  if p_action in ('status','capture','refund') and q.payment_id is not null then
    return to_jsonb(q)||jsonb_build_object(
      'status',case when q.refunded_amount=q.amount_paise then 'refunded'
        when q.booking_ids is null then 'needs_review'
        when not exists (select 1 from public.bookings where id=any(q.booking_ids) and status='confirmed') then 'cancelled'
        else 'confirmed' end,
      'bookingId',q.booking_ids[1],'bookingIds',coalesce(q.booking_ids,'{}'::uuid[]),
      'bookingStartsAt',(select b.starts_at from public.bookings b where b.id=q.booking_ids[1]),
      'reviewReason',coalesce(q.review_reason,case when q.refunded_amount between 1 and q.amount_paise-1 then 'partial_refund' end),
      'membership',private.membership_level_at(q.member_id,clock_timestamp()));
  end if;
  return to_jsonb(q);
end;
$$;

create or replace function public.list_booking_history(p_member uuid, p_quote uuid default null, p_offset integer default 0)
returns jsonb language sql stable security definer set search_path='' as $$
  with history(id,kind,title,start_date,end_date,starts_at,ends_at,chair,fallback,status,amount,refunded,deposit,deposit_refunded,paid_at,deposit_paid_at) as (
    select q.id,q.unit,case q.unit when 'day' then 'Day Pass' when 'week' then 'Week Pass' when 'bronze' then 'Bronze Pass' else 'Month Pass' end,
      q.starts_on,q.ends_on,slots.starts_at,slots.ends_at,q.chair,slots.fallback,
      case when q.refunded_amount=q.amount_paise then 'refunded'
        when slots.confirmed then 'confirmed' when slots.completed then 'completed'
        when slots.no_show then 'no_show' when slots.cancelled then 'cancelled' else 'needs_review' end,
      q.amount_paise,q.refunded_amount,null::bigint,null::bigint,q.captured_at,null::timestamptz
    from private.live_desk_quotes q
    left join lateral (
      select min(b.starts_at) as starts_at,max(b.ends_at) as ends_at,
        bool_or(b.status='confirmed') as confirmed,bool_or(b.status='completed') as completed,
        bool_or(b.status='no_show') as no_show,bool_or(b.status='cancelled') as cancelled,
        case when count(*)=1 then max(r.fallback) end as fallback
      from public.bookings b left join private.desk_relocations r on r.booking_id=b.id
      where b.id=any(q.booking_ids) and b.member_id=p_member
    ) slots on true
    where q.member_id=p_member and q.payment_id is not null and (p_quote is null or q.id=p_quote)

    union all
    select q.id,c.kind,c.name,q.starts_on,q.ends_on,
      (q.starts_on+case when c.kind='cabin' then time '00:00' else time '09:00' end) at time zone 'Asia/Kolkata',
      (case when c.kind='cabin' then (q.ends_on+1)::timestamp else q.ends_on+time '17:00' end) at time zone 'Asia/Kolkata',
      null,null,
      case when q.payment_id is not null and q.refunded_amount=q.payment_amount_paise then 'refunded'
        when b.status in ('cancelled','completed','no_show') then b.status::text
        when q.review_reason is not null then 'needs_review' when b.id is not null then b.status::text
        when q.payment_id is not null then 'needs_review' else 'awaiting_payment' end,
      case when q.payment_id is not null then q.payment_amount_paise end,
      case when q.payment_id is not null then q.refunded_amount end,
      case when q.deposit_method='bank_transfer' and q.deposit_verified_at is not null then q.deposit_paise end,
      case when q.deposit_method='bank_transfer' and q.deposit_verified_at is not null then q.bank_deposit_refunded_paise end,
      q.captured_at,case when q.deposit_method='bank_transfer' then q.deposit_verified_at end
    from private.rental_quotes q
    join private.rental_catalogue c on c.code=q.product
    left join public.bookings b on b.id=q.booking_id and b.member_id=p_member
    where q.member_id=p_member and not q.test_fixture
      and (q.payment_id is not null or q.deposit_verified_at is not null or b.id is not null)
      and (p_quote is null or q.id=p_quote)

    union all
    select q.id,'event',r.name,
      (q.starts_at at time zone 'Asia/Kolkata')::date,(q.ends_at at time zone 'Asia/Kolkata')::date,
      q.starts_at,q.ends_at,null,null,
      case when q.payment_id is not null and q.refunded_amount=q.amount_paise then 'refunded'
        when q.cancelled_at is not null then 'cancelled' when b.id is not null then b.status::text
        when q.payment_id is not null then 'needs_review'
        when q.declined_at is not null then 'declined' when q.approved_at is not null then 'approved' else 'pending' end,
      case when q.payment_id is not null then q.amount_paise end,
      case when q.payment_id is not null then q.refunded_amount end,null,null,q.captured_at,null
    from private.event_quotes q join public.resources r on r.id=q.resource_id
    left join public.bookings b on b.id=q.booking_id and b.member_id=p_member
    where q.member_id=p_member and (p_quote is null or q.id=p_quote)

    union all
    select g.id,'guest','Guest Pass',g.visit_date,g.visit_date,
      (g.visit_date+time '09:00') at time zone 'Asia/Kolkata',
      (g.visit_date+time '22:00') at time zone 'Asia/Kolkata',null,null,
      case when g.status in ('pending','approved','alternate') and coalesce(g.offered_date,g.visit_date)<private.visit_pass_today()
        then 'expired' else g.status end,null,null,null,null,null,null
    from private.guest_passes g where g.user_id=p_member and (p_quote is null or g.id=p_quote)

    union all
    select q.id,'golden','Golden Pass',
      (q.starts_at at time zone 'Asia/Kolkata')::date,(q.ends_at at time zone 'Asia/Kolkata')::date,
      q.starts_at,q.ends_at,null,null,private.golden_pass_result(q)->>'status',
      q.amount_paise,q.refunded_amount,null,null,q.captured_at,null
    from private.golden_pass_payments q
    where q.member_id=p_member and q.payment_id is not null and (p_quote is null or q.id=p_quote)

    union all
    select b.id,'other',r.name,
      (b.starts_at at time zone 'Asia/Kolkata')::date,(b.ends_at at time zone 'Asia/Kolkata')::date,
      b.starts_at,b.ends_at,null,null,b.status::text,null,null,null,null,null,null
    from public.bookings b join public.resources r on r.id=b.resource_id
    where b.member_id=p_member and (p_quote is null or b.id=p_quote)
      and not exists(select 1 from private.live_desk_quotes q where q.member_id=p_member and b.id=any(q.booking_ids))
      and not exists(select 1 from private.rental_quotes q where q.member_id=p_member
        and (q.booking_id=b.id or b.id=any(q.workspace_booking_ids)))
      and not exists(select 1 from private.event_quotes q where q.member_id=p_member and q.booking_id=b.id)
      and not exists(select 1 from public.equipment_rental_orders o
        where o.booking_id=b.id or b.id=any(o.workspace_booking_ids))
      and not exists(select 1 from public.paid_access_entitlements e
        where e.source='local_mock' and e.resource_id=b.resource_id
          and e.starts_at<=b.starts_at and e.ends_at>=b.ends_at
          and (e.user_id=b.member_id or e.organization_id=b.organization_id))
  ), page as (
    select h.*,coalesce(h.start_date,(h.paid_at at time zone 'Asia/Kolkata')::date) as sort_date
    from history h
    order by sort_date desc nulls last,id desc
    limit 51 offset greatest(p_offset,0)
  ), visible as (
    select * from page order by sort_date desc nulls last,id desc limit 50
  )
  select jsonb_build_object(
    'bookings',coalesce((
      select jsonb_agg(jsonb_build_object(
        'quoteId',id,'kind',kind,'title',title,'start',start_date,'end',end_date,
        'startsAt',starts_at,'endsAt',ends_at,'chair',chair,'fallback',fallback,'status',status,
        'amountPaise',amount,'refundedPaise',refunded,'depositPaise',deposit,'depositRefundedPaise',deposit_refunded,
        'paidAt',paid_at,'depositPaidAt',deposit_paid_at
      ) order by sort_date desc nulls last,id desc) from visible
    ),'[]'::jsonb),
    'nextOffset',case when (select count(*) from page)>50 and p_offset<2147483597 then p_offset+50 end
  );
$$;

create or replace function private.queue_booking_schedule_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  q private.booking_notice_outbox;
  event_stage text := case when new.status='cancelled' then 'cancelled' else 'updated' end;
begin
  if (select enabled from private.booking_notice_settings where singleton) is not true then return new; end if;
  if not ((new.status='cancelled' and old.status<>'cancelled')
          or (new.status='confirmed' and (new.starts_at,new.ends_at) is distinct from (old.starts_at,old.ends_at))) then
    return new;
  end if;
  select * into q from private.booking_notice_outbox n
    where n.stage='confirmed' and n.recipient_id=new.member_id and n.aggregate_id=coalesce(
      (select d.id from private.live_desk_quotes d where d.booking_ids @> array[new.id] limit 1),
      (select r.id from private.rental_quotes r where r.booking_id=new.id and r.parent_quote_id is null limit 1),
      (select e.id from private.event_quotes e where e.booking_id=new.id limit 1))
    order by n.sequence limit 1;
  if found then
    perform private.queue_booking_notice(new.member_id,q.aggregate_id,q.kind,event_stage,new.id::text||':'||txid_current(),
      q.payload||jsonb_build_object('stage',event_stage,'sessions',case when q.kind in ('day','week','month','bronze','event') then
        jsonb_build_array(jsonb_build_object('id',new.id,'startsAt',new.starts_at,'endsAt',new.ends_at)) else '[]'::jsonb end));
  end if;
  return new;
end;
$$;

create or replace function private.billing_desk_capture() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.captured_at is null and new.captured_at is not null and new.payment_id is not null then
  perform private.billing_enqueue('desk_quote',new.id,new.member_id,new.starts_on,new.ends_on,
   case new.unit when 'bronze' then 'Bronze Pass' else 'Desk pass ('||new.unit||')' end,new.amount_paise,new.payment_id,new.captured_at,null,null,false);
 end if;
 if new.refunded_amount>old.refunded_amount then
  perform private.billing_refund_review('desk_quote',new.id,new.refunded_amount,false);
 end if;
 return null;
end $$;
