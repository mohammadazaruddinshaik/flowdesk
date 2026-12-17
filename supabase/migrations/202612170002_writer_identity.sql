-- Run as postgres after 202612170001_flowdesk.sql. No changes to application data.
-- Managed postgres can use auth.uid() but may not grant schema auth to other roles.
begin;

-- This is the only elevated operation. No parameters, table access or dynamic SQL.
create or replace function flowdesk_private.current_user_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select auth.uid() $$;
revoke all on function flowdesk_private.current_user_id() from public, anon, authenticated, service_role;
grant usage on schema flowdesk_private to flowdesk_writer;
grant execute on function flowdesk_private.current_user_id() to flowdesk_writer;

-- Keep the authenticated policies unchanged in substance. Writer policies
-- must also work when direct EXECUTE on auth.uid() is unavailable.
alter policy self_profile on public.profiles to authenticated;
alter policy visible_requests on public.requests to authenticated;

drop policy if exists writer_profile on public.profiles;
create policy writer_profile on public.profiles for select to flowdesk_writer
  using (id = (select flowdesk_private.current_user_id()));

drop policy if exists writer_visible on public.requests;
create policy writer_visible on public.requests for select to flowdesk_writer
  using (exists (
    select 1 from public.profiles p where p.id = (select flowdesk_private.current_user_id()) and (
      (p.role = 'CREATOR' and created_by = p.id) or
      (p.role = 'REVIEWER' and status in ('SUBMITTED','APPROVED','REJECTED'))
    )
  ));

alter policy own_draft on public.requests
  with check (created_by = (select flowdesk_private.current_user_id()) and status = 'DRAFT' and version = 1
    and exists (select 1 from public.profiles where id = flowdesk_private.current_user_id() and role = 'CREATOR'));

alter policy workflow_write on public.requests
  with check (
    (created_by = flowdesk_private.current_user_id() and status in ('SUBMITTED','CANCELLED')) or
    (status in ('APPROVED','REJECTED') and exists (
      select 1 from public.profiles where id = flowdesk_private.current_user_id() and role = 'REVIEWER'))
  );

-- Replace as the existing owner so SECURITY DEFINER never elevates either
-- mutation to postgres. CREATE and membership are temporary, inside this transaction.
grant flowdesk_writer to postgres;
grant create on schema public to flowdesk_writer;
set local role flowdesk_writer;

create or replace function public.create_draft(payload jsonb) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := flowdesk_private.current_user_id();
  result public.requests;
  t text;
  d text;
begin
  if actor is null then raise sqlstate 'FD401'; end if;
  if not exists (select 1 from public.profiles where id = actor and role = 'CREATOR')
    then raise sqlstate 'FD403'; end if;
  if jsonb_typeof(payload) is distinct from 'object' then raise sqlstate 'FD422'; end if;
  if payload - 'title' - 'description' <> '{}'::jsonb
    or jsonb_typeof(payload->'title') is distinct from 'string'
    or jsonb_typeof(payload->'description') is distinct from 'string'
    then raise sqlstate 'FD422'; end if;
  t := flowdesk_private.clean(payload->>'title');
  d := flowdesk_private.clean(payload->>'description');
  if char_length(t) not between 1 and 160 or char_length(d) not between 1 and 5000
    then raise sqlstate 'FD422'; end if;
  insert into public.requests(created_by,title,description) values(actor,t,d) returning * into result;
  return result;
end $$;

create or replace function public.transition_request(request_id uuid, payload jsonb) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := flowdesk_private.current_user_id();
  actor_role public.user_role;
  item public.requests;
  target public.request_status;
  command text;
  expected numeric;
begin
  if actor is null then raise sqlstate 'FD401'; end if;
  select role into actor_role from public.profiles where id = actor;
  if not found then raise sqlstate 'FD403'; end if;
  if request_id is null or jsonb_typeof(payload) is distinct from 'object'
    then raise sqlstate 'FD422'; end if;
  if payload - 'action' - 'expectedVersion' <> '{}'::jsonb
    or jsonb_typeof(payload->'action') is distinct from 'string'
    or jsonb_typeof(payload->'expectedVersion') is distinct from 'number'
    then raise sqlstate 'FD422'; end if;
  command := flowdesk_private.clean(payload->>'action');
  expected := (payload->>'expectedVersion')::numeric;
  if command not in ('submit','cancel','approve','reject')
    or expected <> trunc(expected) or expected not between 1 and 2147483647
    then raise sqlstate 'FD422'; end if;

  select * into item from public.requests where id = request_id for update;
  if not found or (actor_role = 'CREATOR' and item.created_by <> actor)
    or (actor_role = 'REVIEWER' and item.status not in ('SUBMITTED','APPROVED','REJECTED'))
    then raise sqlstate 'FD404'; end if;
  if item.version <> expected then raise sqlstate 'FD409'; end if;
  if command in ('submit','cancel') then
    if actor_role <> 'CREATOR' or item.created_by <> actor then raise sqlstate 'FD403'; end if;
    if command = 'submit' and item.status = 'DRAFT' then target := 'SUBMITTED';
    elsif command = 'cancel' and item.status in ('DRAFT','SUBMITTED') then target := 'CANCELLED';
    end if;
  else
    if actor_role <> 'REVIEWER' then raise sqlstate 'FD403'; end if;
    if item.status = 'SUBMITTED' then
      if command = 'approve' then target := 'APPROVED'; else target := 'REJECTED'; end if;
    end if;
  end if;
  if target is null then raise sqlstate 'FD410'; end if;
  update public.requests set status = target, version = version + 1, updated_at = clock_timestamp()
    where id = request_id and version = expected returning * into item;
  if not found then raise sqlstate 'FD409'; end if;
  return item;
end $$;

revoke all on function public.create_draft(jsonb), public.transition_request(uuid,jsonb)
  from public, anon, service_role;
grant execute on function public.create_draft(jsonb), public.transition_request(uuid,jsonb) to authenticated;
reset role;
revoke create on schema public from flowdesk_writer;
revoke flowdesk_writer from postgres;
notify pgrst, 'reload schema';
commit;
