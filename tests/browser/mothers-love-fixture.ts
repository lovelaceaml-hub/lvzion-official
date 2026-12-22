// Routes the real Manage page's API calls into a disposable in-process PostgreSQL (PGlite) running the actual
// migrations. Fictional members and fictional recognitions only; no hosted accounts, cookies or network.
// The route handlers apply the same strict parsers and error mapping as the Next.js API routes.
import type {Page} from '@playwright/test';
import {readFile,readdir} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {ContractError,failure,parseCommand,parseManage,parseTvCommand} from '../../lib/mothers-love/contract';

export const member={cara:103,devin:104,eira:105,gina:107} as const;
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const hex=(s:string)=>createHash('sha256').update(s).digest('hex');

export async function openManage(page:Page,{as,path='/modules/mothers-love/manage'}:{as:number;path?:string}){
 const db=new PGlite();
 const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
 for(const p of ['supabase/tests/bootstrap.sql',...migrations.map(m=>'supabase/migrations/'+m),'supabase/seed/fictional_members.sql'])await db.exec(await readFile(p,'utf8'));
 await db.exec(`
  insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'ml-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,107)n;
  insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,107)n;
  insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'ml_'||n from generate_series(101,107)n where n<>106;
  insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
  insert into app_private.module_access_grants(member_id,module_id,permission,reason)
   values('${mid(107)}',(select id from app_private.app_modules where module_key='mothers-love'),'manager','Fictional Mother''s Love manager');
  update app_private.app_modules set status='approved',approved_at=now() where module_key='mothers-love';
  update app_private.ml_settings set collection_open=true;`);
 let actor=as;
 const call=async(sql:string,params:unknown[],role='authenticated')=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role '+role);
  return (await tx.query<{v:unknown}>(sql,params)).rows[0].v;
 });
 /** A fictional public recognition; `held` adds a word from the hold list so it waits for review. */
 async function send(n:number,{held=false,ids=[1,2],message}:{held?:boolean;ids?:number[];message?:string}={}){
  const body={submittedName:'Fictional Sender '+n,recipient:'Fictional Recipient '+n,message:message??(held?'Fictional note '+n+', what the hell, no: shit happens.':'Thank you for the fictional kindness number '+n+'.'),expressionIds:ids};
  return call('select public.ml_send_public($1::jsonb) v',[JSON.stringify({...body,requestKey:'browser-'+n+'-'+randomUUID().slice(0,8),payloadHash:hex(JSON.stringify(body))})],'service_role');
 }
 const fail=(error:unknown)=>{const f=failure(error as {message?:string;code?:string});return {status:f.status,json:f};};
 // The TV snapshot as the server reads it (service role), for /mothers-love/tv.
 await page.route('**/api/mothers-love/tv',async route=>{
  try{await route.fulfill({json:await call('select public.ml_tv_snapshot() v',[],'service_role')});}
  catch(e){await route.fulfill(fail(e));}
 });
 await page.route('**/api/mothers-love/tv/settings',async route=>{
  try{
   if(route.request().method()==='GET'){await route.fulfill({json:await call('select public.ml_tv_settings() v',[])});return;}
   const c=parseTvCommand(route.request().postDataJSON());await route.fulfill({json:await call('select public.ml_tv_command($1::jsonb) v',[JSON.stringify(c)])});
  }catch(e){await route.fulfill(e instanceof ContractError?{status:400,json:{code:'INVALID',error:e.message}}:fail(e));}
 });
 await page.route('**/api/mothers-love/manage?**',async route=>{
  try{const q=parseManage(new URL(route.request().url()).searchParams);await route.fulfill({json:await call('select public.ml_manage($1::jsonb) v',[JSON.stringify(q)])});}
  catch(e){await route.fulfill(e instanceof ContractError?{status:400,json:{code:'INVALID',error:e.message}}:fail(e));}
 });
 await page.route('**/api/mothers-love/command',async route=>{
  try{const c=parseCommand(route.request().postDataJSON());await route.fulfill({json:await call('select public.ml_command($1::jsonb) v',[JSON.stringify(c)])});}
  catch(e){await route.fulfill(e instanceof ContractError?{status:400,json:{code:'INVALID',error:e.message}}:fail(e));}
 });
 return {
  db,send,
  async open(){await page.goto(path);},
  as(n:number){actor=n;},
  async close(){await db.close();},
 };
}
