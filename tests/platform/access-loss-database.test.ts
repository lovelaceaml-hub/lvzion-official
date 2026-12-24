import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

// Every member request asks the database who the caller is (public.my_membership_id). This shows that the
// database alone refuses a signed-out, disabled or removed member on the very next request, whatever the
// token still says. Fictional data only; never connects to a hosted service.
const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
const member='44444444-4444-4444-8444-000000000102',user='99999999-9999-4999-8999-000000000102',session='aaaaaaaa-aaaa-4aaa-8aaa-000000000102';
const other='99999999-9999-4999-8999-000000000999',otherSession='aaaaaaaa-aaaa-4aaa-8aaa-000000000999';

test('the database refuses a member the moment the sign-in stops being valid',async()=>{
 const db=new PGlite();
 const who=(as:string|null=session)=>db.transaction(async tx=>{
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[user,JSON.stringify(as?{sub:user,session_id:as}:{sub:user})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:string|null}>('select public.my_membership_id() v')).rows[0].v;
 });
 /** Apply one change, expect refusal, undo it, expect access again: each reason is proven on its own. */
 const refuses=async(name:string,change:string,undo:string)=>{
  await db.exec(change);assert.equal(await who(),null,name);
  await db.exec(undo);assert.equal(await who(),member,name+' (restored)');
 };
 try{
  const files=(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')&&!skip.test(f)).sort();
  for(const file of ['supabase/tests/bootstrap.sql',...files.map(f=>'supabase/migrations/'+f),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(file,'utf8'));}catch(error){throw Error(file+': '+(error as Error).message);}
  }
  await db.exec(`insert into auth.users(id,email,email_confirmed_at) values('${user}','loss@example.invalid',now()-interval '1 day');
   insert into auth.sessions(id,user_id,created_at) values('${session}','${user}',now()-interval '1 hour');
   insert into app_private.account_links(member_id,auth_user_id,username) values('${member}','${user}','loss_test');`);
  assert.equal(await who(),member);
  await refuses('signed out: the session row is gone',
   `delete from auth.sessions where id='${session}'`,
   `insert into auth.sessions(id,user_id,created_at) values('${session}','${user}',now()-interval '1 hour')`);
  await refuses('the session has passed its end time',
   `update auth.sessions set not_after=now()-interval '1 second' where id='${session}'`,`update auth.sessions set not_after=null where id='${session}'`);
  await refuses('all sign-ins were ended (password change or a leader ending sessions)',
   `update app_private.account_links set session_valid_after=now() where member_id='${member}'`,
   `update app_private.account_links set session_valid_after=now()-interval '2 hours' where member_id='${member}'`);
  await refuses('the account was switched off',
   `update app_private.account_links set enabled=false where member_id='${member}'`,`update app_private.account_links set enabled=true where member_id='${member}'`);
  await refuses('the account was switched off by a technical administrator',
   `update app_private.account_links set technical_enabled=false where member_id='${member}'`,`update app_private.account_links set technical_enabled=true where member_id='${member}'`);
  await refuses('the email is no longer confirmed',
   `update auth.users set email_confirmed_at=null where id='${user}'`,`update auth.users set email_confirmed_at=now() where id='${user}'`);
  await refuses('the account is banned in Auth',
   `update auth.users set banned_until=now()+interval '1 day' where id='${user}'`,`update auth.users set banned_until=now()-interval '1 second' where id='${user}'`);
  // A token that names a session other than a live one of this person: someone else's, or none at all.
  await db.exec(`insert into auth.users(id,email,email_confirmed_at) values('${other}','other@example.invalid',now());
   insert into auth.sessions(id,user_id,created_at) values('${otherSession}','${other}',now())`);
  assert.equal(await who(otherSession),null,'another person\'s live session does not open this account');
  assert.equal(await who('aaaaaaaa-aaaa-4aaa-8aaa-999999999999'),null,'a session that does not exist is refused');
  assert.equal(await who(null),null,'a token with no session is refused');
  assert.equal(await who(),member,'the real session still works');
  // Removed: the member is made inactive (their placement ends first) or the login is unlinked.
  await db.exec(`update public.member_placements set ended_at=clock_timestamp() where member_id='${member}' and ended_at is null;
   update public.members set status='inactive' where id='${member}';`);
  assert.equal(await who(),null,'the member was made inactive');
  await db.exec(`update public.members set status='intake' where id='${member}'`);
  assert.equal(await who(),member,'an unplaced member may still sign in');
  await db.exec(`delete from app_private.account_links where member_id='${member}'`);
  assert.equal(await who(),null,'the login was unlinked');
  // Deleted in Auth: a person with a login link cannot be deleted there at all, so the link has to go first (refused above).
  await db.exec(`insert into app_private.account_links(member_id,auth_user_id,username) values('${member}','${user}','loss_test')`);
  assert.equal(await who(),member,'linked again');
  await assert.rejects(db.exec(`delete from auth.sessions where user_id='${user}';delete from auth.users where id='${user}'`),/foreign key|violates/,'a linked person cannot be deleted in Auth');
 }finally{await db.close();}
});
