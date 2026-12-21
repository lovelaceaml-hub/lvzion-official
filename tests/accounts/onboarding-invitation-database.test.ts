import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';

const suffix=(n:number)=>String(n).padStart(12,'0');
const member=(n:number)=>'44444444-4444-4444-8444-'+suffix(n);
const auth=(n:number)=>'99999999-9999-4999-8999-'+suffix(n);
const existing='linked-account@example.invalid';
const recipient='verified-recipient@example.invalid';

test('invitations require current scope and an eligible record and mailbox',async()=>{
 const db=new PGlite();
 const acting=<T>(actor:number,sql:string,args:unknown[]=[])=>db.transaction(async tx=>{
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
   [auth(actor),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+suffix(actor)})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{result:T}>(sql,args)).rows[0].result;
 });
 const create=(actor:number,email:string,digest:string,requestId=randomUUID())=>acting<{id:string}>(actor,
  "select public.member_command('invitation.create',$1::jsonb,$2::uuid) result",
  [JSON.stringify({memberId:member(109),email,tokenDigest:digest,reason:'Fictional eligibility review'}),requestId]);
 const denied={code:'42501'};
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')
   &&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const file of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   await db.exec(await readFile(file,'utf8'));
  }
  for(const [n,email] of [[105,'pastoral-reviewer@example.invalid'],[107,existing],[110,recipient]] as const){
   await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[auth(n),email]);
   await db.query("insert into auth.sessions(id,user_id,created_at) values($1,$2,now()-interval '1 hour')",
    ['aaaaaaaa-aaaa-4aaa-8aaa-'+suffix(n),auth(n)]);
  }
  for(const n of [105,107])await db.query(
   'insert into app_private.account_links(member_id,auth_user_id,username) values($1,$2,$3)',[member(n),auth(n),'invitation_'+n]);
  await assert.rejects(create(107,recipient,'1'.repeat(64)),denied);
  const digest='2'.repeat(64),requestId=randomUUID();
  const approved=await create(105,recipient,digest,requestId);
  await assert.rejects(create(105,existing.toUpperCase(),'3'.repeat(64)),denied);
  const active=await db.query<{id:string}>('select id from app_private.invitations where revoked_at is null');
  assert.deepEqual(active.rows.map(r=>r.id),[approved.id],'a refused replacement preserves the eligible invitation');
  assert.equal(await acting(110,'select public.validate_invitation($1) result',[digest]),member(109));

  await db.query('insert into app_private.account_links(member_id,auth_user_id,username) values($1,$2,$3)',
   [member(108),auth(110),'recipient_existing']);
  await assert.rejects(acting(110,'select public.validate_invitation($1) result',[digest]),denied);
  await assert.rejects(acting(105,"select public.invitation_delivery($1,$2,'claim') result",[requestId,randomUUID()]),denied);
  const stored=(await db.query<{delivery_state:string;consumed_at:string|null}>(
   'select delivery_state,consumed_at from app_private.invitations where id=$1',[approved.id])).rows[0];
  assert.notEqual(stored.delivery_state,'sending');
  assert.equal(stored.consumed_at,null);
 }finally{await db.close();}
});
