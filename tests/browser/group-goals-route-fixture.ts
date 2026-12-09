// Routes the real Group Goals page's API calls into a disposable in-process PostgreSQL (PGlite) running the
// actual migrations. Fictional members only (supabase/seed/fictional_members.sql); no hosted accounts or network.
import type {Page} from '@playwright/test';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {commandFailure,ContractError,isHubOp,parseCommand,parseHubCommand} from '../../lib/group-goals/contract';

/** Group A: Isla leads it (unit A2), Ava leads unit A1, Gina and Eira are in A1, Ben is in A2. */
export const member={ava:101,ben:102,eira:105,gina:107,isla:109} as const;
export const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');

export async function openGroupGoals(page:Page,{as,commandReply}:{as:number;commandReply?:(receipt:unknown)=>unknown}){
 const db=new PGlite();
 const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
 for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql'])await db.exec(await readFile(path,'utf8'));
 await db.exec(`begin;
  insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'gg-browser-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
  insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
  insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'ggb_'||n from generate_series(101,109)n;
  insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(member.isla)}','group_leader','22222222-2222-4222-8222-000000000001',now()-interval '1 day');
  commit;`);
 let actor=as;
 const call=async(sql:string,params:unknown[])=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{value:unknown}>(sql,params)).rows[0].value;
 });
 const fail=(error:unknown)=>{const f=commandFailure({message:(error as Error).message,code:(error as {code?:string}).code});return {status:f.status,json:f};};
 await page.route(/\/api\/group-goals(\?.*)?$/,async route=>{
  try{
   const group=new URL(route.request().url()).searchParams.get('group');
   const goals=await call('select public.group_goals_workspace($1::uuid) as value',[group]) as {me:{groupId:string|null}};
   const hub=await call('select public.group_hub_workspace($1::uuid) as value',[goals.me.groupId]);
   await route.fulfill({json:{...(goals as object),hub}});
  }
  catch(error){await route.fulfill(fail(error));}
 });
 await page.route('**/api/group-goals/command',async route=>{
  let command,hub=false;
  try{const input=route.request().postDataJSON();hub=isHubOp(input.op);command=hub?parseHubCommand(input):parseCommand(input);}
  catch(error){await route.fulfill({status:400,json:{code:'INVALID',error:error instanceof ContractError?error.message:'Invalid request.'}});return;}
  try{
   const receipt=await call(hub?'select public.group_hub_command($1::jsonb) as value':'select public.group_goals_command($1::jsonb) as value',[JSON.stringify(command)]);
   await route.fulfill({json:commandReply?commandReply(receipt):receipt});
  }
  catch(error){await route.fulfill(fail(error));}
 });
 async function refresh(){
  const answered=page.waitForResponse(r=>/\/api\/group-goals(\?|$)/.test(r.url()));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await answered;
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(null)))));
 }
 await page.goto('/modules/group-goals');
 return {
  db,
  /** Switch persona; the page refreshes as when a member returns to it. */
  async as(n:number){actor=n;await refresh();await page.locator(`[data-gg-viewer="${mid(n)}"]`).waitFor();},
  async close(){await db.close();},
 };
}
