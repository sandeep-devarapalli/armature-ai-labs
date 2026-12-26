-- Robot Actuators Module 14 scenes (26 December 2026): register three interactive scenes with the server-side block validator:
-- bridge-states (Lesson 14.1, state 0 to 3), stepper-microstep (Lesson 14.2, 0 to 32 microsteps) and sma-loop (Lesson 14.3,
-- 0 to 70 heating and 70 to 140 cooling). Rebuilt from the definition in 202611240101; only the three "when" lines are new.
-- Ranges match course-app/interactive/registry.mjs. The guard stops the migration if the validator changed in between.
begin;

do $guard$
declare h text;
begin
 select md5(prosrc) into h from pg_proc where oid='private.course_validate_blocks(jsonb)'::regprocedure;
 if h is distinct from 'd724c29d1f91d8119570440bd1c66f9d' then raise exception 'course_validate_blocks changed since 202611240101 (md5 %); rebuild this migration from the live definition', h; end if;
end $guard$;

CREATE OR REPLACE FUNCTION private.course_validate_blocks(p_blocks jsonb)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare b jsonb; c jsonb; q jsonb; o jsonb; t text; k text; allowed text[]; low numeric; high numeric; increment numeric; v numeric; names text[];
begin
 if p_blocks is null or jsonb_typeof(p_blocks)<>'array' or octet_length(p_blocks::text)>1048576 then raise exception 'Lesson blocks must be an array under 1 MiB' using errcode='22023'; end if;
 if jsonb_array_length(p_blocks) not between 1 and 500 then raise exception 'A lesson requires 1 to 500 blocks' using errcode='22023'; end if;
 if (select count(*)<>count(distinct x->>'id') from jsonb_array_elements(p_blocks)x) then raise exception 'Block identifiers must be unique' using errcode='22023'; end if;
 for b in select value from jsonb_array_elements(p_blocks) loop
  c:=b->'content'; t:=b->>'type';
  if jsonb_typeof(b)<>'object' or jsonb_typeof(b->'id') is distinct from 'string' or length(b->>'id') not between 1 and 200 or jsonb_typeof(c) is distinct from 'object'
   then raise exception 'Each block needs an id and content object' using errcode='22023'; end if;
  if exists(select 1 from jsonb_object_keys(b)x where x not in ('id','type','content')) then raise exception 'Unsupported block field' using errcode='22023'; end if;
  allowed:=case t
   when 'heading' then array['text','html','level'] when 'text' then array['html']
   when 'module_intro' then array['courseTitle','moduleObjective'] when 'definition' then array['term','definitionHtml']
   when 'callout' then array['title','bodyHtml','variant'] when 'list' then array['items','style']
   when 'table' then array['headers','rows'] when 'code' then array['code','filename','language','isConceptual']
   when 'math' then array['latex','caption'] when 'blockquote' then array['html','text']
   when 'illustration' then array['name','svgCode','caption'] when 'micro_exercise' then array['title','promptHtml','placeholder']
   when 'interactive_diagram' then array['sceneId','parameters','caption','svgCode','description']
   when 'quiz' then array['questions']
   when 'code_assignment' then array['title','briefHtml','files','tests','support','packages','timeLimitSeconds','python'] else null end;
  if allowed is null then raise exception 'Unsupported lesson block type' using errcode='22023'; end if;
  for k in select jsonb_object_keys(c) loop
   if not k=any(allowed) then raise exception 'Unsupported content field: %',k using errcode='22023'; end if;
   if k not in ('level','items','headers','rows','questions','isConceptual','parameters','files','tests','support','packages','timeLimitSeconds') and jsonb_typeof(c->k)<>'string' then raise exception 'Content % must be a string',k using errcode='22023'; end if;
  end loop;
  if (t='heading' and not (c ? 'text' or c ? 'html')) or (t='heading' and c ? 'level' and (jsonb_typeof(c->'level')<>'number' or c->>'level' !~ '^[1-6]$'))
   or (t='text' and not c ? 'html') or (t='module_intro' and not c ? 'moduleObjective')
   or (t='definition' and not c ?& array['term','definitionHtml']) or (t='callout' and not c ?& array['title','bodyHtml'])
   or (t='code' and not c ? 'code') or (t='math' and not c ? 'latex') or (t='blockquote' and not (c ? 'html' or c ? 'text'))
   or (t='illustration' and (not c ? 'svgCode' or length(btrim(c->>'svgCode'))=0))
   or (t='micro_exercise' and not c ? 'promptHtml') or (c ? 'isConceptual' and jsonb_typeof(c->'isConceptual')<>'boolean')
   then raise exception 'Missing or invalid lesson content for %',t using errcode='22023'; end if;
  if t='interactive_diagram' then
   if not c ?& array['sceneId','parameters','caption','svgCode','description']
    or jsonb_typeof(c->'parameters') is distinct from 'object'
    or length(btrim(c->>'caption'))=0 or length(btrim(c->>'svgCode'))=0 or length(btrim(c->>'description'))=0
    then raise exception 'Interactive diagram requires parameters and accessible fallback' using errcode='22023'; end if;
   if exists(select 1 from jsonb_object_keys(c->'parameters') x where x<>'value')
    or jsonb_typeof(c->'parameters'->'value') is distinct from 'number'
    then raise exception 'Invalid interactive parameters' using errcode='22023'; end if;
   case c->>'sceneId'
    when 'lathe-motion' then low:=0; high:=10; increment:=0.25;
    when 'tool-geometry' then low:=0; high:=25; increment:=1;
    when 'lathe-taper' then low:=0; high:=10; increment:=0.5;
    when 'lathe-thread' then low:=1; high:=5; increment:=0.25;
    when 'milling-motion' then low:=0; high:=360; increment:=15;
    when 'milling-index' then low:=3; high:=24; increment:=1;
    when 'milling-workholding' then low:=0.2; high:=0.8; increment:=0.1;
    when 'pic-timing' then low:=1; high:=32; increment:=1;
    when 'pic-register' then low:=0; high:=255; increment:=1;
    when 'srm-exploded' then low:=0; high:=40; increment:=5;
    when 'srm-rotation' then low:=0; high:=60; increment:=1;
    when 'srm-gap' then low:=0.1; high:=0.3; increment:=0.01;
    when 'axial-exploded' then low:=0; high:=40; increment:=5;
    when 'bldc-rotating-field' then low:=0; high:=360; increment:=5;
    when 'bevel-hypoid' then low:=0; high:=20; increment:=2;
    when 'worm-backdrive' then low:=0.02; high:=0.12; increment:=0.01;
    when 'differential-turn' then low:=1; high:=10; increment:=0.5;
    when 'rv-two-stage' then low:=0; high:=1080; increment:=15;
    when 'bridge-states' then low:=0; high:=3; increment:=1;
    when 'stepper-microstep' then low:=0; high:=32; increment:=1;
    when 'sma-loop' then low:=0; high:=140; increment:=1;
    else raise exception 'Unregistered interactive scene' using errcode='22023';
   end case;
   v:=(c->'parameters'->>'value')::numeric;
   if v<low or v>high or abs((v-low)/increment-round((v-low)/increment))>=0.00000001 then raise exception 'Interactive value outside scene range' using errcode='22023'; end if;
  end if;
  if t in ('list','table') then
   k:=case t when 'list' then 'items' else 'headers' end;
   if jsonb_typeof(c->k) is distinct from 'array' then raise exception 'Lesson list/header must be an array' using errcode='22023'; end if;
   if exists(select 1 from jsonb_array_elements(c->k)x where jsonb_typeof(x)<>'string') then raise exception 'List/header values must be strings' using errcode='22023'; end if;
   if t='table' then
    if jsonb_typeof(c->'rows') is distinct from 'array' then raise exception 'Table rows must be an array' using errcode='22023'; end if;
    for q in select value from jsonb_array_elements(c->'rows') loop
     if jsonb_typeof(q)<>'array' then raise exception 'Each table row must be an array' using errcode='22023'; end if;
     if exists(select 1 from jsonb_array_elements(q)x where jsonb_typeof(x)<>'string') then raise exception 'Table cells must be strings' using errcode='22023'; end if;
    end loop;
   end if;
  end if;
  if t='quiz' then
   if jsonb_typeof(c->'questions') is distinct from 'array' then raise exception 'Practice questions must be an array' using errcode='22023'; end if;
   for q in select value from jsonb_array_elements(c->'questions') loop
    if jsonb_typeof(q)<>'object' or not q ?& array['id','question','options','explanation'] then raise exception 'Invalid practice question' using errcode='22023'; end if;
    if exists(select 1 from jsonb_object_keys(q)x where x not in ('id','question','options','explanation','points')) or jsonb_typeof(q->'id')<>'string' or jsonb_typeof(q->'question')<>'string' or jsonb_typeof(q->'explanation')<>'string' or jsonb_typeof(q->'options')<>'array' or (q ? 'points' and jsonb_typeof(q->'points')<>'number') then raise exception 'Invalid practice question fields' using errcode='22023'; end if;
    for o in select value from jsonb_array_elements(q->'options') loop
     if jsonb_typeof(o)<>'object' or not o ?& array['id','text','isCorrect'] then raise exception 'Invalid practice answer' using errcode='22023'; end if;
     if exists(select 1 from jsonb_object_keys(o)x where x not in ('id','text','isCorrect')) or jsonb_typeof(o->'id')<>'string' or jsonb_typeof(o->'text')<>'string' or jsonb_typeof(o->'isCorrect')<>'boolean' then raise exception 'Invalid practice answer fields' using errcode='22023'; end if;
    end loop;
   end loop;
  end if;
   if t='code_assignment' then
   -- Browser-graded Python assignment (24 November 2026). Files are written to a scratch folder in the learner's
   -- browser and run with pytest under Pyodide; the server stores only the learner's code and self-reported scores.
   if not c ?& array['title','briefHtml','files','tests'] or length(btrim(c->>'title'))=0
    or jsonb_typeof(c->'files') is distinct from 'array' or jsonb_array_length(c->'files') not between 1 and 30
    or jsonb_typeof(c->'tests') is distinct from 'array' or jsonb_array_length(c->'tests') not between 1 and 10
    or (c ? 'support' and (jsonb_typeof(c->'support') is distinct from 'array' or jsonb_array_length(c->'support')>10))
    or (c ? 'packages' and (jsonb_typeof(c->'packages') is distinct from 'array'
     or exists(select 1 from jsonb_array_elements(c->'packages')x where x not in ('"numpy"'::jsonb,'"scipy"'::jsonb))))
    or (c ? 'timeLimitSeconds' and (jsonb_typeof(c->'timeLimitSeconds')<>'number' or (c->>'timeLimitSeconds')::numeric not between 10 and 900))
    or (c ? 'python' and c->>'python' !~ '^3\.[0-9]{1,2}$')
    then raise exception 'Code assignment requires a title, brief, files and tests' using errcode='22023'; end if;
   for q in select value from jsonb_array_elements(c->'files') loop
    if jsonb_typeof(q)<>'object' or not q ?& array['name','code','editable'] or exists(select 1 from jsonb_object_keys(q)x where x not in ('name','code','editable'))
     or jsonb_typeof(q->'name')<>'string' or q->>'name' !~ '^[A-Za-z_][A-Za-z0-9_]{0,60}\.(py|urdf|json|csv|txt)$'
     or jsonb_typeof(q->'code')<>'string' or jsonb_typeof(q->'editable')<>'boolean' or ((q->>'editable')::boolean and q->>'name' !~ '\.py$')
     then raise exception 'Invalid code assignment file' using errcode='22023'; end if;
   end loop;
   for q in select value from jsonb_array_elements(c->'tests') loop
    if jsonb_typeof(q)<>'object' or not q ?& array['name','code','hidden'] or exists(select 1 from jsonb_object_keys(q)x where x not in ('name','code','hidden'))
     or jsonb_typeof(q->'name')<>'string' or q->>'name' !~ '^test_[A-Za-z0-9_]{1,60}\.py$'
     or jsonb_typeof(q->'code')<>'string' or jsonb_typeof(q->'hidden')<>'boolean'
     then raise exception 'Invalid code assignment test' using errcode='22023'; end if;
   end loop;
   for q in select value from jsonb_array_elements(coalesce(c->'support','[]'::jsonb)) loop
    if jsonb_typeof(q)<>'object' or not q ?& array['name','base64'] or exists(select 1 from jsonb_object_keys(q)x where x not in ('name','base64'))
     or jsonb_typeof(q->'name')<>'string' or q->>'name' !~ '^[A-Za-z_][A-Za-z0-9_]{0,60}\.pyc$'
     or jsonb_typeof(q->'base64')<>'string' or q->>'base64' !~ '^[A-Za-z0-9+/]+={0,2}$'
     then raise exception 'Invalid code assignment support file' using errcode='22023'; end if;
   end loop;
   select array_agg(x->>'name') into names from (select value x from jsonb_array_elements(c->'files') union all select value from jsonb_array_elements(c->'tests')
    union all select value from jsonb_array_elements(coalesce(c->'support','[]'::jsonb))) n;
   if cardinality(names)<>(select count(distinct lower(x)) from unnest(names)x)
    or not exists(select 1 from jsonb_array_elements(c->'files')x where (x->>'editable')::boolean)
    or not exists(select 1 from jsonb_array_elements(c->'tests')x where not (x->>'hidden')::boolean)
    then raise exception 'Code assignment needs unique file names, an editable file and a visible test' using errcode='22023'; end if;
  end if;
 end loop;
end;
$function$;

commit;
