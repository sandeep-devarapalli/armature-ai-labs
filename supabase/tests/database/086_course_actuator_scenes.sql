begin;
select no_plan();
-- Robot Actuators Module 14 scenes: accepted on their grid, refused outside it.
create function pg_temp.scene(id text, v numeric) returns jsonb language sql as $$
 select jsonb_build_array(jsonb_build_object('id','b','type','interactive_diagram','content',jsonb_build_object('sceneId',id,'parameters',jsonb_build_object('value',v),'caption','c','svgCode','<svg></svg>','description','d'))) $$;
select lives_ok(format('select private.course_validate_blocks(pg_temp.scene(%L,%s))',id,v),id||' accepts '||v)
 from (values('bridge-states',0),('bridge-states',3),('stepper-microstep',0),('stepper-microstep',32),('sma-loop',0),('sma-loop',140),('rv-two-stage',1080)) x(id,v);
select throws_ok(format('select private.course_validate_blocks(pg_temp.scene(%L,%s))',id,v),'22023',null,id||' refuses '||v)
 from (values('bridge-states',4),('bridge-states',0.5),('stepper-microstep',33),('sma-loop',-1),('sma-loop',141),('no-such-scene',0)) x(id,v);
select * from finish();
rollback;
