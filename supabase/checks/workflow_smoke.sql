-- SQL Editor only, as postgres. Run the entire script together.
-- Simulate authenticated JWT subjects from provisioned profiles without showing IDs.
-- Both success and failure roll back the sample. No tokens or passwords required.
begin;
select set_config('flowdesk.check_creator', coalesce((select id::text from public.profiles where role='CREATOR' limit 1), ''), true) <> '' as creator_found,
       set_config('flowdesk.check_reviewer', coalesce((select id::text from public.profiles where role='REVIEWER' limit 1), ''), true) <> '' as reviewer_found;
set local role authenticated;
do $$
declare
  creator text := current_setting('flowdesk.check_creator');
  reviewer text := current_setting('flowdesk.check_reviewer');
  item public.requests;
  stage text := 'profiles';
  reason text;
begin
  if creator = '' or reviewer = '' then raise exception 'missing profile'; end if;
  perform set_config('request.jwt.claim.sub', creator, true);
  perform set_config('request.jwt.claims', json_build_object('sub',creator,'role','authenticated')::text, true);
  if not exists(select 1 from public.profiles where id=auth.uid() and role='CREATOR') then
    raise exception 'creator profile not visible';
  end if;
  stage := 'create_draft';
  select * into strict item from public.create_draft('{"title":"Workflow check","description":"Rolled back"}');
  if item.created_by <> creator::uuid or item.status <> 'DRAFT' or item.version <> 1 then
    raise exception 'unexpected draft';
  end if;
  stage := 'submit';
  select * into strict item from public.transition_request(item.id,'{"action":"submit","expectedVersion":1}');
  if item.status <> 'SUBMITTED' or item.version <> 2 then raise exception 'unexpected submission'; end if;
  stage := 'reviewer profile';
  perform set_config('request.jwt.claim.sub', reviewer, true);
  perform set_config('request.jwt.claims', json_build_object('sub',reviewer,'role','authenticated')::text, true);
  if not exists(select 1 from public.profiles where id=auth.uid() and role='REVIEWER') then
    raise exception 'reviewer profile not visible';
  end if;
  stage := 'approve';
  select * into strict item from public.transition_request(item.id,'{"action":"approve","expectedVersion":2}');
  if item.status <> 'APPROVED' or item.version <> 3 then raise exception 'unexpected decision'; end if;
  perform set_config('flowdesk.check_result','PASS: DRAFT v1 -> SUBMITTED v2 -> APPROVED v3',true);
exception when others then
  reason := case
    when sqlerrm in ('permission denied for schema auth','permission denied for function uid',
      'permission denied for function create_draft','permission denied for function transition_request',
      'permission denied for table requests','permission denied for table profiles',
      'permission denied for schema flowdesk_private','permission denied for function clean',
      'missing profile','creator profile not visible','reviewer profile not visible') then sqlerrm
    when sqlerrm like '%row-level security policy%' then 'RLS'
    else 'check failed' end;
  perform set_config('flowdesk.check_result',stage || ' ' || sqlstate || ' ' || reason,true);
end $$;
select current_setting('flowdesk.check_result') as diagnostic;
rollback;
