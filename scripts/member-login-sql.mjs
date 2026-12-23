// Prepares sign-in for members whose email is already on file (Anthony, 2026-12-23).
//
//   node scripts/member-login-sql.mjs --list /private/list.json --actor <member id> --reason "..."          prints the SQL
//   node scripts/member-login-sql.mjs --undo --actor <member id> --reason "..." --batch "<batch reason>"    prints the undo
//
// The list is [{"memberId":"...","email":"..."}]. Keep it outside Git: it holds member details.
// Each account has no password and an unconfirmed address, so nobody can sign in until the member opens a link sent to
// that address and chooses a password. The SQL sends nothing. It is one transaction: any problem leaves everything as it was.
// Undo removes only accounts from the batch that were never used, and only the contact emails the batch itself added.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL=/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
const quote=text=>"'"+String(text).replaceAll("'","''")+"'";
function shared(actor,reason){
 if(!ID.test(actor??''))throw new Error('Actor member id required.');
 if(typeof reason!=='string'||reason.trim().length<5||reason.length>300)throw new Error('A reason of 5 to 300 letters is required.');
 if(reason.includes('$'))throw new Error('Leave dollar signs out of the reason.');
}

export function loginSql(list,{actor,reason}){
 shared(actor,reason);
 if(!Array.isArray(list)||!list.length||list.length>200)throw new Error('The list needs 1 to 200 members.');
 const rows=list.map(({memberId,email})=>({memberId,email:String(email??'').trim().toLowerCase()}));
 if(rows.some(r=>!ID.test(r.memberId??'')||!EMAIL.test(r.email)))throw new Error('Every row needs a member id and a valid email.');
 if(new Set(rows.map(r=>r.memberId)).size!==rows.length)throw new Error('A member appears twice.');
 if(new Set(rows.map(r=>r.email)).size!==rows.length)throw new Error('An email appears twice. One login cannot serve two people.');
 return `do $logins$
declare r record;uid uuid;added boolean;n integer:=0;at_time timestamptz:=clock_timestamp();
begin
 perform pg_advisory_xact_lock(741085);
 if not exists(select 1 from public.members where id='${actor}' and app_private.is_owner(id)) then raise exception 'The actor is not the owner';end if;
 for r in select v.member_id::uuid member_id,v.email from (values
${rows.map(r=>`  (${quote(r.memberId)},${quote(r.email)})`).join(',\n')}
 ) v(member_id,email) loop
  if not exists(select 1 from public.members where id=r.member_id and status in ('active','intake')) then raise exception 'A listed member is not active or unassigned';end if;
  if exists(select 1 from app_private.account_links where member_id=r.member_id) then raise exception 'A listed member already has a login';end if;
  if exists(select 1 from auth.users where lower(email)=r.email) then raise exception 'A listed email already has a login';end if;
  if exists(select 1 from app_private.member_private_contacts where lower(btrim(email))=r.email and member_id<>r.member_id)
  then raise exception 'A listed email is on another record';end if;
  if exists(select 1 from app_private.member_private_contacts where member_id=r.member_id and nullif(btrim(email),'') is not null and lower(btrim(email))<>r.email)
  then raise exception 'A listed member has a different email on file';end if;
  uid:=gen_random_uuid();
  -- Unconfirmed and without a password. Opening the emailed link is what proves the address.
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,confirmation_token,recovery_token,
    email_change_token_new,email_change,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
   values('00000000-0000-0000-0000-000000000000',uid,'authenticated','authenticated',r.email,'',null,'','','','',
    '{"provider":"email","providers":["email"]}'::jsonb,(select jsonb_build_object('display_name',display_name) from public.members where id=r.member_id),at_time,at_time);
  insert into auth.identities(provider_id,user_id,identity_data,provider,created_at,updated_at)
   values(uid::text,uid,jsonb_build_object('sub',uid::text,'email',r.email,'email_verified',false,'phone_verified',false),'email',at_time,at_time);
  insert into app_private.account_links(member_id,auth_user_id,username) values(r.member_id,uid,'m_'||left(replace(uid::text,'-',''),28));
  insert into app_private.member_private_contacts as c(member_id,email) values(r.member_id,r.email)
   on conflict(member_id) do update set email=excluded.email,updated_at=at_time where nullif(btrim(c.email),'') is null;
  added:=found;
  insert into app_private.audit_events(actor_member_id,operation,target_member_id,reason,after_state)
   values('${actor}','account.prepared',r.member_id,${quote(reason.trim())},jsonb_build_object('login','prepared','emailSent',false,'contactAdded',added));
  n:=n+1;
 end loop;
 if n<>${rows.length} then raise exception 'Expected ${rows.length} accounts, prepared %',n;end if;
end $logins$;`;
}

export function undoSql({actor,reason,batch}){
 shared(actor,reason);if(typeof batch!=='string'||!batch.trim())throw new Error('The reason of the batch to undo is required.');
 return `do $undo$
declare r record;at_time timestamptz:=clock_timestamp();
begin
 perform pg_advisory_xact_lock(741085);
 if not exists(select 1 from public.members where id='${actor}' and app_private.is_owner(id)) then raise exception 'The actor is not the owner';end if;
 for r in select l.member_id,u.id uid,lower(u.email) email,coalesce((e.after_state->>'contactAdded')::boolean,false) added from app_private.audit_events e
   join app_private.account_links l on l.member_id=e.target_member_id join auth.users u on u.id=l.auth_user_id
   where e.operation='account.prepared' and e.reason=${quote(batch.trim())} and u.email_confirmed_at is null and u.last_sign_in_at is null
 loop
  delete from app_private.account_links where member_id=r.member_id and auth_user_id=r.uid;
  if r.added then update app_private.member_private_contacts set email=null,updated_at=at_time where member_id=r.member_id and lower(btrim(email))=r.email;end if;
  delete from auth.users where id=r.uid;
  insert into app_private.audit_events(actor_member_id,operation,target_member_id,reason,after_state)
   values('${actor}','account.prepared.undo',r.member_id,${quote(reason.trim())},jsonb_build_object('login','removed before first use'));
 end loop;
end $undo$;`;
}

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
 const value=name=>{const i=process.argv.indexOf(name);return i>0?process.argv[i+1]:undefined;};
 const options={actor:value('--actor'),reason:value('--reason'),batch:value('--batch')};
 console.log(process.argv.includes('--undo')?undoSql(options):loginSql(JSON.parse(readFileSync(value('--list'),'utf8')),options));
}
