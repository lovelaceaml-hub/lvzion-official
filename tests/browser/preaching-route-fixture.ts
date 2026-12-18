// Routes the Preaching page's API calls into a disposable in-process PostgreSQL (PGlite) running the real
// migrations and Preaching SQL. Fictional members only; no hosted accounts, cookies or network.
// The handlers use the same strict parser and error mapping as the Next.js API routes.
import type {Page} from '@playwright/test';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {commandFailure,ContractError,parseCommand,weekKey} from '../../lib/preaching/contract';

export const member={ava:101,ben:102,cara:103,devin:104,gina:107,hugo:108,isla:109} as const;
export const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');

/** Fictional setup: sign-ins for 101 to 109, Devin manages places. Places only when asked. */
function setup(places:boolean){
 return `begin;
 insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'preach-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
 insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
 insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'preach_'||n from generate_series(101,109)n;
 insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_at)
  values('${mid(104)}',app_private.preach_module_id(),'manager','Fictional browser manager',now()-interval '1 hour');
 ${places?`insert into app_private.preach_places(label,region,kind,team_limit,created_by) values('Fictional Library Lobby','North','community',null,'${mid(104)}'),('Fictional Campus Walk','East','campus',1,'${mid(104)}');`:''}
 commit;`;
}

export async function openPreaching(page:Page,{as,places=true}:{as:number;places?:boolean}){
 const db=new PGlite();
 const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
 for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql'])await db.exec(await readFile(path,'utf8'));
 await db.exec(setup(places));
 let actor=as;
 const call=async(sql:string,params:unknown[])=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  return (await tx.query<{value:unknown}>(sql,params)).rows[0].value;
 });
 const fail=(error:unknown)=>{const f=commandFailure({message:(error as Error).message});return {status:f.status,json:f};};
 await page.route('**/api/preaching?**',async route=>{
  try{
   const week=weekKey(new URL(route.request().url()).searchParams.get('week')??'');
   await route.fulfill({json:await call('select public.preaching_workspace($1::date) as value',[week])});
  }catch(error){await route.fulfill(fail(error));}
 });
 await page.route('**/api/preaching/command',async route=>{
  let command;
  try{command=parseCommand(route.request().postDataJSON());}
  catch(error){await route.fulfill({status:400,json:{code:'INVALID',error:error instanceof ContractError?error.message:'Invalid request.'}});return;}
  try{await route.fulfill({json:await call('select public.preaching_command($1,$2::jsonb,$3::uuid) as value',[command.action,JSON.stringify(command.payload),command.requestId])});}
  catch(error){await route.fulfill(fail(error));}
 });
 async function refresh(){
  const answered=page.waitForResponse(r=>r.url().includes('/api/preaching?'));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await answered;
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(null)))));
 }
 await page.goto('/modules/preaching');
 return {
  db,
  /** Switch persona; the page refreshes as when a member returns to it. */
  async as(n:number){actor=n;await refresh();},
  /** Move every session into the past, as the clock would. */
  async endSessions(){await db.exec(`update app_private.preach_sessions set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour'`);await refresh();},
  async close(){await db.close();},
 };
}
