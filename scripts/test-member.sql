-- Creates the made-up member described in docs/PLATFORM.md, Signed-in check. Run once on the hosted database after
-- migration 20261225060000. No person, real address or password is involved: it signs in with the password the Live check
-- already holds in GitHub's secret store (only its hash is copied here, inside the database), and its address gets no mail.
do $make$
declare t timestamptz:=clock_timestamp();uid uuid:=gen_random_uuid();mid uuid;gid uuid;owner_id uuid;hash text;
begin
 perform pg_advisory_xact_lock(741085);
 if exists(select 1 from public.members where status='test') then raise exception 'The test member is already there';end if;
 select u.encrypted_password into strict hash from auth.users u where u.email='signed-in-check@check.lvz.invalid';
 if coalesce(hash,'')='' then raise exception 'The Live check login has no password';end if;
 select m.id into strict owner_id from public.members m where app_private.is_owner(m.id);
 insert into public.church_groups(age_category_id,name,is_active,is_test)
  select c.id,'Test group',false,true from public.age_categories c where c.is_active order by c.sort_order,c.name limit 1 returning id into strict gid;
 insert into public.members(display_name,status) values('Test member','test') returning id into mid;
 insert into public.member_placements(member_id,group_id,started_at,reason) values(mid,gid,t,'Made-up member for Studio and the Live check');
 insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,confirmation_token,recovery_token,
   email_change_token_new,email_change,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values('00000000-0000-0000-0000-000000000000',uid,'authenticated','authenticated','test-member@check.lvz.invalid',hash,t,'','','','',
   '{"provider":"email","providers":["email"]}'::jsonb,'{"display_name":"Test member"}'::jsonb,t,t);
 insert into auth.identities(provider_id,user_id,identity_data,provider,created_at,updated_at)
  values(uid::text,uid,jsonb_build_object('sub',uid::text,'email','test-member@check.lvz.invalid','email_verified',true,'phone_verified',false),'email',t,t);
 insert into app_private.account_links(member_id,auth_user_id,username) values(mid,uid,'test_member');
 -- No member is named on this line, so only the owner sees it in the activity list.
 insert into app_private.audit_events(actor_member_id,operation,reason,after_state)
  values(owner_id,'account.test_member','Made-up member for Studio and the Live check. Anthony, 2026-12-24: Do it. Complete it','{"status":"test"}'::jsonb);
end $make$;
