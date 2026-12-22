-- Keep invitations limited to active records and personal mailboxes without a member login.
begin;

create function app_private.guard_member_invitation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (tg_op='INSERT' or new.delivery_state='sending')
 and (
  not exists(select 1 from public.members m where m.id=new.member_id and m.status='active')
  or (new.delivery_state='sending' and exists(
   select 1 from app_private.account_links l where l.member_id=new.member_id))
  or exists(
   select 1 from auth.users u join app_private.account_links l on l.auth_user_id=u.id
   where lower(u.email)=new.expected_email)
 ) then
  raise exception 'Invitation unavailable' using errcode='42501';
 end if;
 return new;
end $$;

revoke all on function app_private.guard_member_invitation() from public,anon,authenticated,service_role;
create trigger guard_member_invitation
 before insert or update of delivery_state on app_private.invitations
 for each row execute function app_private.guard_member_invitation();

-- The activation route calls this before asking Auth to update the password.
create or replace function app_private.validate_invitation(p_digest text)
returns uuid language plpgsql stable security definer set search_path='' as $$
declare target uuid;
begin
 if auth.uid() is null then raise exception 'Verified identity required' using errcode='42501'; end if;
 select i.member_id into target
 from app_private.invitations i
 join auth.users u on u.id=auth.uid()
 join public.members m on m.id=i.member_id
 where i.token_digest=p_digest and lower(u.email)=i.expected_email and u.email_confirmed_at is not null
 and i.consumed_at is null and i.revoked_at is null and i.expires_at>now() and m.status='active'
 and app_private.manages_member(i.created_by,i.member_id)
 and not exists(select 1 from app_private.account_links l where l.auth_user_id=u.id or l.member_id=i.member_id);
 if target is null then raise exception 'Invitation unavailable' using errcode='42501'; end if;
 return target;
end $$;

commit;
