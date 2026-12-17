begin;
create type public.user_role as enum ('CREATOR', 'REVIEWER');
create type public.request_status as enum ('DRAFT','SUBMITTED','APPROVED','REJECTED','CANCELLED');

create table public.profiles (
  id uuid primary key references auth.users(id),
  role public.user_role not null
);

-- Match ECMAScript trim, including non-breaking spaces and BOM.
create schema flowdesk_private;
revoke all on schema flowdesk_private from public, anon, authenticated;
create function flowdesk_private.clean(value text) returns text
  language sql immutable strict set search_path = ''
  as $$ select btrim(value, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') $$;

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id),
  title text not null check (title = flowdesk_private.clean(title) and char_length(title) between 1 and 160),
  description text not null check (description = flowdesk_private.clean(description) and char_length(description) between 1 and 5000),
  status public.request_status not null default 'DRAFT',
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index requests_owner_time on public.requests(created_by, created_at desc);
create index requests_status_time on public.requests(status, created_at desc);

create role flowdesk_writer nologin noinherit nobypassrls;
grant flowdesk_writer to postgres;
grant usage on schema auth, public, flowdesk_private to flowdesk_writer;
grant execute on function auth.uid(), flowdesk_private.clean(text) to flowdesk_writer;
alter table public.profiles enable row level security;
alter table public.requests enable row level security;
revoke all on public.profiles, public.requests from public, anon, authenticated;
grant select on public.profiles, public.requests to authenticated, flowdesk_writer;
grant insert(created_by,title,description), update(status,version,updated_at)
  on public.requests to flowdesk_writer;

create policy self_profile on public.profiles for select to authenticated, flowdesk_writer
  using (id = (select auth.uid()));
create policy visible_requests on public.requests for select to authenticated, flowdesk_writer
  using (exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and (
      (p.role = 'CREATOR' and created_by = p.id) or
      (p.role = 'REVIEWER' and status in ('SUBMITTED','APPROVED','REJECTED'))
    )
  ));
create policy own_draft on public.requests for insert to flowdesk_writer
  with check (created_by = (select auth.uid()) and status = 'DRAFT' and version = 1
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'CREATOR'));
-- SELECT FOR UPDATE also applies the UPDATE policy. Visibility is enforced by SELECT.
create policy workflow_write on public.requests for update to flowdesk_writer
  using (true) with check (
    (created_by = auth.uid() and status in ('SUBMITTED','CANCELLED')) or
    (status in ('APPROVED','REJECTED') and exists (
      select 1 from public.profiles where id = auth.uid() and role = 'REVIEWER'))
  );

create function public.create_draft(payload jsonb) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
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

create function public.transition_request(request_id uuid, payload jsonb) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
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

grant create on schema public to flowdesk_writer;
alter function public.create_draft(jsonb) owner to flowdesk_writer;
alter function public.transition_request(uuid,jsonb) owner to flowdesk_writer;
revoke create on schema public from flowdesk_writer;
revoke all on function public.create_draft(jsonb), public.transition_request(uuid,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.create_draft(jsonb), public.transition_request(uuid,jsonb) to authenticated;
revoke flowdesk_writer from postgres;
commit;
