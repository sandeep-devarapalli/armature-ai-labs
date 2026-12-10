-- Run after live_desk_checkout.sql in CI's outer rollback-only transaction.
reset role;
insert into public.resources(id,location_id,slug,name,kind,capacity,max_duration_minutes,booking_horizon_days,active,reservable)
values('e3000000-0000-4000-8000-000000000004','e2000000-0000-4000-8000-000000000001',
  'desk-s01-rehearsal','Synthetic public S01','workspace',1,480,90,true,true),
  ('e3000000-0000-4000-8000-000000000005','e2000000-0000-4000-8000-000000000001',
  'desk-s02-rehearsal','Synthetic public S02','workspace',1,480,90,true,true);
insert into public.resource_booking_policies(resource_id,kind)
values('e3000000-0000-4000-8000-000000000004','workspace'),('e3000000-0000-4000-8000-000000000005','workspace');
delete from public.booking_inventory where code in ('S01','S02');
insert into public.booking_inventory(resource_id,code,floor,room)
values('e3000000-0000-4000-8000-000000000004','S01','GF','GF-10'),
  ('e3000000-0000-4000-8000-000000000005','S02','GF','GF-10');
insert into public.resource_hours(resource_id,day_of_week,opens_at,closes_at)
select i.resource_id,d,time '09:00',time '17:00'
from public.booking_inventory i cross join generate_series(0,6) d where i.code in ('S01','S02');
update public.booking_products set enabled=true,price_paise=case unit when 'day' then 50000 when 'week' then 350000 when 'month' then 1300000 end
where kind='workspace' and code in ('workspace-day','workspace-week','workspace-month');
do $$
declare
  buyer uuid := extensions.gen_random_uuid();
  reviewer uuid := extensions.gen_random_uuid();
  quote_id uuid;
  start_date date;
  version text;
  next_version text := 'test-' || extensions.gen_random_uuid()::text;
  quote jsonb;
  request jsonb;
  approval jsonb;
  approved_at timestamptz;
  result jsonb;
  pass text;
  pass_start date;
  pass_chair text;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  pass_request jsonb;
  pass_quote jsonb;
  expected_days integer;
begin
  if not exists (select 1 from public.resources where slug='desk-s01-rehearsal') then
    raise exception 'This regression requires the isolated S01 staging fixture';
  end if;
  if has_function_privilege('authenticated','public.list_desk_requests(uuid,boolean,integer)','execute')
    or has_function_privilege('anon','public.list_desk_requests(uuid,boolean,integer)','execute') then
    raise exception 'Browser roles can invoke desk request lists directly';
  end if;
  if has_function_privilege('authenticated','public.manual_desk_agreement(uuid,uuid,jsonb)','execute')
    or has_function_privilege('anon','public.manual_desk_agreement(uuid,uuid,jsonb)','execute') then
    raise exception 'Browser roles can write approval';
  end if;
  select live_desk_checkout_policy_version into strict version
  from public.booking_policy_settings where singleton and live_desk_checkout_enabled and not mock_grants_enabled;
  insert into auth.users(id,email,email_confirmed_at,phone,phone_confirmed_at)
  values(buyer,'manual-s01-buyer@example.invalid',now(),'12025550189',now());
  insert into public.basic_onboarding_applications (user_id,full_name,email,phone,linkedin_url,date_of_birth,status)
  values(buyer,'Synthetic S01 buyer','manual-s01-buyer@example.invalid','+12025550189','https://linkedin.com/in/test','1990-01-01','approved');
  insert into private.member_phone_verifications values(buyer,'+12025550189',now());
  update public.booking_policy_settings set live_desk_checkout_member=buyer where singleton;
  insert into auth.users(id,email) values(reviewer,'manual-s01-reviewer@example.invalid');
  insert into public.staff_roles(user_id,role) values(reviewer,'admin');
  select booking_date into strict start_date from public.list_bookable_desk_dates('S01','day',
    (now() at time zone 'Asia/Kolkata')::date+3,(now() at time zone 'Asia/Kolkata')::date+14)
  where available order by booking_date limit 1;
  update public.booking_policy_settings set live_desk_checkout_member=null,public_desk_checkout_enabled=false where singleton;
  begin
    perform public.live_desk_checkout('quote',buyer,jsonb_build_object('chair','S01','unit','day','start',start_date));
    raise exception 'Public gate off allowed quote';
  exception when insufficient_privilege then null;
  end;
  update public.booking_policy_settings set public_desk_checkout_enabled=true where singleton;
  -- Customers may select starts up to 30 days ahead, including multi-day passes.
  if not exists (select 1 from public.list_bookable_desk_dates('S01','day',today+30,today+30) where available)
    or exists (select 1 from public.list_bookable_desk_dates('S01','day',today+31,today+31) where available)
    or not exists (select 1 from public.list_bookable_desk_dates('S01','week',today+30,today+30) where available)
    or exists (select 1 from public.list_bookable_desk_dates('S01','week',today+31,today+31) where available) then
    raise exception 'Desk checkout did not enforce the 30-day advance booking window';
  end if;

  quote := public.live_desk_checkout('quote',buyer,jsonb_build_object('chair','S01','unit','day','start',start_date));
  if quote->>'quoted_policy_version' is distinct from version
    or quote->>'agreement_hash' is distinct from encode(extensions.digest(convert_to(jsonb_build_array(
      quote->>'id',buyer,quote->>'resource_id','S01','day',start_date,start_date,50000,'INR','live',version
    )::text,'UTF8'),'sha256'),'hex') then
    raise exception 'Quote fingerprint did not bind the current policy version';
  end if;
  if jsonb_array_length(public.list_desk_requests(reviewer,false,0)->'quotes')<>0 then
    raise exception 'Own list leaked another member';
  end if;
  if jsonb_array_length(public.list_desk_requests(buyer,false,0)->'quotes')<>1 then
    raise exception 'Own quote recovery failed';
  end if;
  begin
    perform public.list_desk_requests(buyer,true,0);
    raise exception 'Nonstaff accessed queue';
  exception when insufficient_privilege then null;
  end;
  foreach pass in array array['week','month'] loop
    pass_chair := case pass when 'month' then 'S02' else 'S01' end;
    if pass='month' then
      select booking_date into strict pass_start
      from public.list_bookable_desk_dates(pass_chair,pass,today+24,today+30)
      where available and extract(day from booking_date)<>1
      order by booking_date desc limit 1;
    else
      pass_start := start_date+1;
    end if;
    result := public.live_desk_checkout('quote',buyer,jsonb_build_object('chair',pass_chair,'unit',pass,'start',pass_start));
    if result->>'amount_paise' is distinct from (case pass when 'week' then '350000' else '1300000' end) then
      raise exception 'Incorrect released desk price';
    end if;
    perform public.manual_desk_agreement(buyer,(result->>'id')::uuid,jsonb_build_object(
      'reviewerId',reviewer,'documentId','PublicAgreement_'||pass,'agreementHash',result->>'agreement_hash',
      'evidenceSha256',case pass when 'week' then repeat('c',64) else repeat('d',64) end));
    pass_quote := result;
    pass_request := jsonb_build_object('quoteId',result->>'id');
    perform public.live_desk_checkout('claim_order',buyer,pass_request||jsonb_build_object(
      'signedAt',public.manual_desk_agreement(buyer,(result->>'id')::uuid),'policyVersion',version));
    perform public.live_desk_checkout('bind_order',buyer,pass_request||jsonb_build_object('orderId','order_Public'||pass));
    result := public.live_desk_checkout('capture',null,jsonb_build_object(
      'orderId','order_Public'||pass,'paymentId','pay_Public'||pass,'amount',(pass_quote->>'amount_paise')::bigint,
      'currency','INR','refundedAmount',0));
    expected_days := (pass_quote->>'ends_on')::date-(pass_quote->>'starts_on')::date+1;
    if result->>'status' is distinct from 'confirmed' or result->>'membership' is distinct from 'premium'
      or jsonb_array_length(result->'bookingIds') is distinct from expected_days
      or (select count(*) from public.resource_reservations r
        where r.booking_id in (select value::uuid from jsonb_array_elements_text(result->'bookingIds'))
          and r.released_at is null)<>expected_days then
      raise exception 'Public % capture did not reserve every date and grant Premium',pass;
    end if;

  end loop;
  quote_id := (quote->>'id')::uuid;
  request := jsonb_build_object('quoteId',quote_id);
  if quote->>'amount_paise' <> '50000' or public.manual_desk_agreement(buyer,quote_id) is not null then
    raise exception 'Unexpected initial quote or approval';
  end if;
  begin
    perform public.live_desk_checkout('claim_order',buyer,request||jsonb_build_object('signedAt',now(),'policyVersion',version));
    raise exception 'Unsigned quote claimed';
  exception when invalid_parameter_value then null;
  end;
  approval := jsonb_build_object('reviewerId',reviewer,'documentId','SyntheticManualS01',
    'agreementHash',quote->>'agreement_hash','evidenceSha256',repeat('a',64));
  begin
    perform public.manual_desk_agreement(buyer,quote_id,approval||jsonb_build_object('reviewerId',buyer));
    raise exception 'Buyer self-approved';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.manual_desk_agreement(buyer,quote_id,approval||jsonb_build_object('agreementHash',repeat('b',64)));
    raise exception 'Wrong quote hash accepted';
  exception when invalid_parameter_value then null;
  end;
  approved_at := public.manual_desk_agreement(buyer,quote_id,approval);
  if approved_at is null or approved_at is distinct from public.manual_desk_agreement(buyer,quote_id,approval)
    or approved_at is distinct from public.manual_desk_agreement(buyer,quote_id)
    or public.manual_desk_agreement(reviewer,quote_id) is not null then
    raise exception 'Manual evidence was not bound and stored exactly once';
  end if;
  update public.booking_policy_settings set live_desk_checkout_policy_version=next_version where singleton;
  begin
    perform public.manual_desk_agreement(buyer,quote_id,approval);
    raise exception 'Stale agreement approval was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.live_desk_checkout('claim_order',buyer,request||jsonb_build_object('signedAt',approved_at,'policyVersion',next_version));
    raise exception 'Stale signed quote started an order under the new policy';
  exception when invalid_parameter_value then null;
  end;
  result := public.live_desk_checkout('quote',buyer,jsonb_build_object(
    'chair','S01','unit','day','start',start_date,'policyVersion',next_version));
  if result->>'id'=quote_id::text or result->>'quoted_policy_version' is distinct from next_version then
    raise exception 'Current policy did not produce a fresh quote';
  end if;
  update public.booking_policy_settings set live_desk_checkout_policy_version=version where singleton;
  begin
    perform public.live_desk_checkout('seal',buyer,jsonb_build_object(
      'quoteId',result->>'id','documentId','SyntheticStaleDoc','revision','sealed-fixture-v1'));
    raise exception 'A stale unsigned quote could be sealed';
  exception when invalid_parameter_value then null;
  end;
  update private.manual_desk_agreements set approved_at=clock_timestamp()-interval '31 minutes' where manual_desk_agreements.quote_id=(request->>'quoteId')::uuid;
  if public.live_desk_checkout('quote',buyer,jsonb_build_object('chair','S01','unit','day','start',start_date))->>'id'=quote_id::text then
    raise exception 'Expired approval prevented fresh quote';
  end if;
  update private.manual_desk_agreements set approved_at=clock_timestamp() where manual_desk_agreements.quote_id=(request->>'quoteId')::uuid;
  perform public.live_desk_checkout('claim_order',buyer,request||jsonb_build_object('signedAt',approved_at,'policyVersion',version));
  perform public.live_desk_checkout('bind_order',buyer,request||'{"orderId":"order_ManualS01Fixture"}');
  -- Model an existing pre-migration order, then advance the current policy.
  update private.live_desk_quotes set quoted_policy_version=null where id=quote_id;
  update public.booking_policy_settings set live_desk_checkout_policy_version=next_version where singleton;
  result := public.claim_direct_desk_order(buyer,quote_id,next_version,'order_ManualS01Fixture');
  if result->>'document_id' is distinct from 'SyntheticManualS01'
    or result->>'policy_version' is distinct from version
    or result->>'direct_policy_version' is distinct from next_version then
    raise exception 'Resuming a legacy order rewrote its signed records';
  end if;
  result := public.live_desk_checkout('capture',null,
    '{"orderId":"order_ManualS01Fixture","paymentId":"pay_ManualS01Fixture","amount":50000,"currency":"INR","refundedAmount":0}');
  if result->>'status' is distinct from 'confirmed' or result->>'membership' is distinct from 'premium'
    or result->>'policy_version' is distinct from version
    or not exists (select 1 from public.resource_reservations where booking_id=(result->>'bookingId')::uuid and released_at is null) then
    raise exception 'Synthetic capture did not reserve the seat and grant Premium';
  end if;
  if has_function_privilege('authenticated','public.claim_direct_desk_order(uuid,uuid,text,text)','execute')
    or has_function_privilege('anon','public.active_desk_order_hold(uuid,uuid,text)','execute') then
    raise exception 'Browser roles can access direct order internals';
  end if;
  -- Carry forward a quote recorded without an agreement under an earlier policy.
  select booking_date into strict start_date from public.list_bookable_desk_dates('S01','day',
    today+18,today+30)
  where available order by booking_date limit 1;
  quote := public.live_desk_checkout('quote',buyer,jsonb_build_object('chair','S01','unit','day','start',start_date));
  quote_id := (quote->>'id')::uuid;
  update private.live_desk_quotes set quoted_policy_version=version where id=quote_id;
  begin
    perform public.claim_direct_desk_order(buyer,quote_id,version);
    raise exception 'Direct order accepted an old policy';
  exception when invalid_parameter_value then null;
  end;
  -- A stale unsigned price cannot start an old-price payment.
  update private.live_desk_quotes set amount_paise=35000 where id=quote_id;
  begin
    perform public.claim_direct_desk_order(buyer,quote_id,next_version);
    raise exception 'Stale unsigned desk price started payment';
  exception when sqlstate 'PT409' then
    if sqlerrm <> 'desk_quote_price_changed' then raise; end if;
  end;
  result := public.live_desk_checkout('quote',buyer,jsonb_build_object('chair','S01','unit','day','start',start_date));
  if result->>'amount_paise' is distinct from '50000' or result->>'id'=quote_id::text then
    raise exception 'An old unsigned quote prevented re-quoting at the new price';
  end if;
  quote_id := (result->>'id')::uuid;
  quote := result;
  update private.live_desk_quotes set quoted_policy_version=version where id=quote_id;
  result := public.claim_direct_desk_order(buyer,quote_id,next_version);
  if result->>'direct_policy_version' is distinct from next_version
    or result->>'amount_paise' is distinct from '50000'
    or result->>'direct_accepted_at' is null or result->>'document_id' is not null
    or result->>'quoted_policy_version' is distinct from version then
    raise exception 'Direct checkout replaced a legacy quote or failed to record current consent';
  end if;
  begin
    perform public.claim_direct_desk_order(buyer,quote_id,next_version);
    raise exception 'Duplicate direct order claim succeeded';
  exception when sqlstate '22024' then null;
  end;
  -- A second quote for the same dates must stay blocked even when the original order's hold expired.
  update private.checkout_inventory_holds set expires_at=clock_timestamp()-interval '1 second' where checkout_inventory_holds.quote_id=(quote->>'id')::uuid;
  result := public.live_desk_checkout('quote',buyer,jsonb_build_object('chair','S01','unit','day','start',start_date));
  begin
    perform public.claim_direct_desk_order(buyer,(result->>'id')::uuid,next_version);
    raise exception 'Overlapping request bypassed the unresolved prior order';
  exception when sqlstate '22024' then null;
  end;
  update private.checkout_inventory_holds set expires_at=clock_timestamp()+interval '30 minutes' where checkout_inventory_holds.quote_id=(quote->>'id')::uuid;
  perform public.live_desk_checkout('bind_order',buyer,jsonb_build_object('quoteId',quote_id,'orderId','order_DirectS01Fixture'));
  if not public.active_desk_order_hold(buyer,quote_id,'order_DirectS01Fixture')
    or public.active_desk_order_hold(reviewer,quote_id,'order_DirectS01Fixture') then
    raise exception 'Active hold was not restricted to the order owner';
  end if;
  -- Model a Razorpay order bound before the rate increase. Its provider
  -- receipt and original price must survive recovery and capture.
  update private.live_desk_quotes set amount_paise=35000 where id=quote_id;
  result := public.claim_direct_desk_order(buyer,quote_id,next_version,'order_DirectS01Fixture');
  if result->>'order_id' is distinct from 'order_DirectS01Fixture'
    or result->>'amount_paise' is distinct from '35000' then
    raise exception 'Direct order resume replaced the bound order';
  end if;
  result := public.live_desk_checkout('capture',null,
    '{"orderId":"order_DirectS01Fixture","paymentId":"pay_DirectS01Fixture","amount":35000,"currency":"INR","refundedAmount":0}');
  if result->>'status' is distinct from 'confirmed' or result->>'membership' is distinct from 'premium'
    or result->>'amount_paise' is distinct from '35000'
    or not exists (select 1 from public.paid_access_entitlements
      where id=(result->>'entitlement_id')::uuid and price_paise=35000)
    or public.active_desk_order_hold(buyer,quote_id,'order_DirectS01Fixture') then
    raise exception 'Direct checkout did not confirm the pass and consume its hold';
  end if;
  result := public.desk_request_admin_detail(reviewer,quote_id);
  if result->>'customerEmail' is distinct from 'manual-s01-buyer@example.invalid'
    or result->>'memberId' is distinct from buyer::text then
    raise exception 'Protected desk details did not match the selected request';
  end if;
  -- Bronze traverses the same order and capture flow as the other passes.
  if private.desk_pass_last_day('month','2027-01-31')<>'2027-02-27'::date
    or private.desk_pass_last_day('bronze','2027-08-31')<>'2027-11-29'::date then
    raise exception 'Desk anniversary was not clamped and exclusive';
  end if;
  if (public.live_desk_checkout('availability',buyer,jsonb_build_object('unit','bronze'))->'chairs')<>'[]'::jsonb then
    raise exception 'Disabled Bronze product disclosed checkout availability';
  end if;
  update public.booking_products set enabled=true where code='workspace-bronze';
  update private.booking_notice_settings set enabled=true;
  delete from public.resource_hours where resource_id=(select resource_id from public.booking_inventory where code='S01')
    and day_of_week=0;
  select booking_date into strict pass_start from public.list_bookable_desk_dates('S01','bronze',today+24,today+30)
    where available order by booking_date desc limit 1;
  if extract(isodow from pass_start)=7
    or exists(select 1 from public.list_bookable_desk_dates('S01','bronze',today+31,today+31) where available)
    or not exists(select 1 from public.list_bookable_desk_dates('S01','month',pass_start-6,pass_start)
      where available and extract(day from booking_date)<>1) then
    raise exception 'Flexible desk starts did not preserve opening and calendar limits';
  end if;
  pass_quote := public.live_desk_checkout('quote',buyer,jsonb_build_object('chair','S01','unit','bronze','start',pass_start));
  if pass_quote->>'amount_paise' is distinct from '3100000'
    or (pass_quote->>'ends_on')::date is distinct from (pass_start+interval '3 months')::date-1 then
    raise exception 'Bronze quote did not bind the agreed price and three-month term';
  end if;
  quote_id := (pass_quote->>'id')::uuid;
  perform public.claim_direct_desk_order(buyer,quote_id,next_version);
  perform public.live_desk_checkout('bind_order',buyer,jsonb_build_object('quoteId',quote_id,'orderId','order_BronzeS01Fixture'));
  result := public.live_desk_checkout('capture',null,
    '{"orderId":"order_BronzeS01Fixture","paymentId":"pay_BronzeS01Fixture","amount":3100000,"currency":"INR","refundedAmount":0}');
  select count(*) into expected_days
    from generate_series(pass_start::timestamp,(pass_quote->>'ends_on')::date::timestamp,interval '1 day') days(day)
    where extract(isodow from day)<>7;
  if result->>'status' is distinct from 'confirmed' or result->>'membership' is distinct from 'premium'
    or jsonb_array_length(result->'bookingIds') is distinct from expected_days
    or not exists(select 1 from public.workspace_pass_allocations
      where product_id=(select id from public.booking_products where code='workspace-bronze')
        and period=daterange(pass_start,(pass_start+interval '3 months')::date,'[)') and released_at is null)
    or not exists(select 1 from public.bookings b join public.resources r on r.id=b.resource_id
      where b.id in (select value::uuid from jsonb_array_elements_text(result->'bookingIds'))
        and b.starts_at>now()+make_interval(days=>r.booking_horizon_days))
    or (public.list_booking_history(buyer,quote_id)->'bookings'->0->>'title') is distinct from 'Bronze Pass'
    or not exists(select 1 from private.booking_notice_outbox n where n.aggregate_id=quote_id
      and n.kind='bronze' and n.stage='confirmed' and jsonb_array_length(n.payload->'sessions')=expected_days)
    or not exists(select 1 from private.billing_operations i where i.source_id=quote_id
      and i.kind='invoice_create' and i.amount_paise=3100000 and i.payload#>>'{items,0,name}' like 'Bronze Pass (%)') then
    raise exception 'Bronze capture did not retain one desk across its whole term';
  end if;
  perform public.live_desk_checkout('refund',null,
    '{"orderId":"order_BronzeS01Fixture","paymentId":"pay_BronzeS01Fixture","amount":3100000,"currency":"INR","refundedAmount":3100000}');
  if (select count(*) from private.booking_notice_outbox n where n.aggregate_id=quote_id
      and n.kind='bronze' and n.stage='cancelled' and jsonb_array_length(n.payload->'sessions')=1)<>expected_days then
    raise exception 'Bronze cancellation notices did not preserve the booking session IDs';
  end if;
  -- Exercise real same-day claims when the transaction runs during IST desk hours.
  if (clock_timestamp() at time zone 'Asia/Kolkata')::time between time '09:00' and time '16:40' then
    insert into public.resources(id,location_id,slug,name,kind,capacity,max_duration_minutes,booking_horizon_days,active,reservable)
    values('e3000000-0000-4000-8000-000000000006','e2000000-0000-4000-8000-000000000001',
      'desk-s03-same-day','Synthetic same-day S03','workspace',1,480,90,true,true),
      ('e3000000-0000-4000-8000-000000000007','e2000000-0000-4000-8000-000000000001',
      'desk-s04-same-day','Synthetic same-day S04','workspace',1,480,90,true,true);
    insert into public.resource_booking_policies(resource_id,kind)
    values('e3000000-0000-4000-8000-000000000006','workspace'),('e3000000-0000-4000-8000-000000000007','workspace');
    delete from public.booking_inventory where code in ('S03','S04');
    insert into public.booking_inventory(resource_id,code,floor,room)
    values('e3000000-0000-4000-8000-000000000006','S03','GF','GF-10'),
      ('e3000000-0000-4000-8000-000000000007','S04','GF','GF-10');
    insert into public.resource_hours(resource_id,day_of_week,opens_at,closes_at)
    select i.resource_id,d,time '09:00',time '17:00'
    from public.booking_inventory i cross join generate_series(0,6) d where i.code in ('S03','S04');

    foreach pass in array array['week','month'] loop
      pass_chair := case pass when 'week' then 'S03' else 'S04' end;
      pass_quote := public.live_desk_checkout('quote',buyer,jsonb_build_object('chair',pass_chair,'unit',pass,'start',today));
      quote_id := (pass_quote->>'id')::uuid;
      perform public.claim_direct_desk_order(buyer,quote_id,next_version);
      perform public.live_desk_checkout('bind_order',buyer,jsonb_build_object('quoteId',quote_id,'orderId','order_SameDay'||pass));
      if not public.active_desk_order_hold(buyer,quote_id,'order_SameDay'||pass)
        or not exists(select 1 from private.checkout_inventory_holds h where h.quote_id=(pass_quote->>'id')::uuid
          and expires_at<=((today+time '16:45') at time zone 'Asia/Kolkata')) then
        raise exception 'Same-day % hold did not end at the first-day cutoff',pass;
      end if;
      result := public.live_desk_checkout('capture',null,jsonb_build_object('orderId','order_SameDay'||pass,
        'paymentId','pay_SameDay'||pass,'amount',(pass_quote->>'amount_paise')::bigint,'currency','INR','refundedAmount',0));
      if result->>'status' is distinct from 'confirmed'
        or not exists(select 1 from public.bookings b
          where b.id=(result->>'bookingId')::uuid and b.starts_at>now()
            and (b.starts_at at time zone 'Asia/Kolkata')::date=today
            and (b.ends_at at time zone 'Asia/Kolkata')::time=time '17:00')
        or exists(select 1 from public.bookings b
          where b.id in (select value::uuid from jsonb_array_elements_text(result->'bookingIds'))
            and (b.starts_at at time zone 'Asia/Kolkata')::date>today
            and (b.starts_at at time zone 'Asia/Kolkata')::time<>time '09:00') then
        raise exception 'Same-day % did not adjust only the first session',pass;
      end if;
    end loop;
    raise notice 'Same-day Week and Month direct checkout and future sessions passed';
  end if;
  quote_id := (quote->>'id')::uuid;
  begin
    perform public.desk_request_admin_detail(buyer,quote_id);
    raise exception 'A non-admin retrieved protected desk details';
  exception when insufficient_privilege then null;
  end;
  if has_function_privilege('authenticated','public.desk_request_admin_detail(uuid,uuid)','EXECUTE') then
    raise exception 'Authenticated clients can bypass the Edge MFA check';
  end if;
end;
$$;
select 'Public S01 regression passed; outer transaction must roll back' as result;
