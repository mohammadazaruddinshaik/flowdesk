-- Read-only. Run in SQL Editor before and after the repair. No user data.
select
  has_schema_privilege('flowdesk_writer','auth','USAGE') as writer_auth_usage,
  has_function_privilege('flowdesk_writer','auth.uid()','EXECUTE') as writer_uid_execute,
  has_schema_privilege('flowdesk_writer','public','USAGE') as writer_public_usage,
  has_schema_privilege('flowdesk_writer','flowdesk_private','USAGE') as writer_private_usage,
  has_function_privilege('flowdesk_writer','flowdesk_private.clean(text)','EXECUTE') as writer_clean_execute,
  has_table_privilege('flowdesk_writer','public.profiles','SELECT') as writer_reads_profiles,
  has_table_privilege('flowdesk_writer','public.requests','SELECT') as writer_reads_returning,
  (select bool_and(has_column_privilege('flowdesk_writer','public.requests',c,'INSERT'))
   from unnest(array['created_by','title','description']) c) as writer_insert_columns,
  (select bool_and(has_column_privilege('flowdesk_writer','public.requests',c,'UPDATE'))
   from unnest(array['status','version','updated_at']) c) as writer_update_columns,
  (select bool_and(relrowsecurity) from pg_class where oid in ('public.profiles'::regclass,'public.requests'::regclass)) as rls_enabled,
  (select not rolbypassrls and not rolcanlogin and not rolsuper from pg_roles where rolname='flowdesk_writer') as restricted_writer,
  not (has_any_column_privilege('authenticated','public.requests','INSERT,UPDATE')
       or has_table_privilege('authenticated','public.requests','DELETE')) as direct_writes_blocked,
  (select bool_and(prosecdef and proowner='flowdesk_writer'::regrole
      and has_function_privilege('authenticated',oid,'EXECUTE')
      and not has_function_privilege('anon',oid,'EXECUTE'))
   from pg_proc where oid in ('public.create_draft(jsonb)'::regprocedure,
     'public.transition_request(uuid,jsonb)'::regprocedure)) as rpc_grants_and_owner,
  (select bool_and(position('flowdesk_private.current_user_id()' in prosrc)>0)
   from pg_proc where oid in ('public.create_draft(jsonb)'::regprocedure,
     'public.transition_request(uuid,jsonb)'::regprocedure)) as both_use_helper;
