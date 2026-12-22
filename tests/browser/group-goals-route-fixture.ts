// Routes the real Group Goals page's API calls into a disposable in-process PostgreSQL (PGlite) running the
// actual migrations. Fictional members only (supabase/seed/fictional_members.sql); no hosted accounts or network.
import type {Page} from '@playwright/test';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {commandFailure,ContractError,isHubOp,parseCommand,parseHubCommand} from '../../lib/group-goals/contract';
import {parsePrayerCountInput,parsePrayerReplyInput,readPrayerCounts} from '../../lib/group-goals/prayer';
import {parseTalkCommand,talkFailure} from '../../lib/talk/contract';
import {commandFailure as gospelFailure,parseCommand as parseGospel,weekKey} from '../../lib/gospel-planning/contract';

/** Group A: Isla leads it (unit A2), Ava leads unit A1, Gina and Eira are in A1, Ben is in A2. With gospel: Isla publishes the
 * group plan, Eira oversees group A and Hugo manages Our Group (and so its Gospel roles). */
export const member={ava:101,ben:102,cara:103,eira:105,gina:107,hugo:108,isla:109} as const;
export const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');

type PrayerFixture={
 onCounts?: (info:{method:string;result:unknown})=>Promise<{status?:number;json:unknown}|undefined>;
};

export async function openGroupGoals(page:Page,{as,commandReply,talkReply,gospelReply,gospel=false,prayer,path='/modules/group-goals'}:{as:number;commandReply?:(receipt:unknown)=>unknown;talkReply?:(receipt:unknown,op:string)=>unknown;gospelReply?:(receipt:unknown,requestId:string)=>{status?:number;json:unknown}|undefined;gospel?:boolean;prayer?:PrayerFixture;path?:string}){
 const db=new PGlite();
 const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
 for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql'])await db.exec(await readFile(path,'utf8'));
 await db.exec(`begin;
  insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'gg-browser-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
  insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
  insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'ggb_'||n from generate_series(101,109)n;
  insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(member.isla)}','group_leader','22222222-2222-4222-8222-000000000001',now()-interval '1 day');
  commit;`);
 if(gospel)await db.exec(`begin;
  insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_at)
   select '${mid(member.hugo)}',id,'manager','Fictional browser manager',now()-interval '1 hour' from app_private.app_modules where module_key='group-goals';
  insert into gp_private.capability_grants(member_id,capability,group_id,placement_id,granted_by)
   select '${mid(member.isla)}','publish','22222222-2222-4222-8222-000000000001',id,'${mid(member.hugo)}' from public.member_placements where member_id='${mid(member.isla)}' and ended_at is null;
  insert into gp_private.capability_grants(member_id,capability,group_id,granted_by) values('${mid(member.eira)}','oversee','22222222-2222-4222-8222-000000000001','${mid(member.hugo)}');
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
   await route.fulfill({json:{...(goals as object),hub,prayersEnabled:!!prayer}});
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
 if(prayer)await page.route(/\/api\/group-goals\/prayers\/[0-9a-f-]{36}\/(counts|replies)(\?.*)?$/,async route=>{
  const request=route.request(),url=new URL(request.url()),[id,part]=url.pathname.split('/').slice(-2);
  const method=request.method();
  try{
   if(part==='counts'){
    let result;
    if(method==='POST'){
     const input=parsePrayerCountInput(request.postDataJSON());
     result=await call('select public.group_prayer_count_set($1,$2,$3,$4,$5) value',
      [id,input.date,input.count,input.expectedVersion,input.requestId]);
    }else{
     const raw=await call('select public.group_prayer_counts($1) value',[id]);
     result=readPrayerCounts(raw,id);
    }
    await route.fulfill(await prayer.onCounts?.({method,result})??{json:result});
   }else{
    const result=method==='POST'
     ?await call('select public.talk_prayer_command($1::jsonb) value',[JSON.stringify({...parsePrayerReplyInput(request.postDataJSON()),prayerId:id})])
     :await call('select public.talk_prayer_thread($1,$2) value',[id,url.searchParams.get('before')]);
    await route.fulfill({json:result});
   }
  }catch(error){
   if(part==='counts'){await route.fulfill(fail(error));return;}
   const f=talkFailure({message:(error as Error).message,code:(error as {code?:string}).code});
   await route.fulfill({status:f.status,json:f});
  }
 });
 // Talk runs on the same disposable database (lib/talk, app/api/talk). Live updates stay off, so pages refresh on return.
 const talkFail=(error:unknown)=>{const f=talkFailure({message:(error as Error).message,code:(error as {code?:string}).code});return {status:f.status,json:f};};
 const uploads=new Map<string,Buffer>();
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));
 await page.route('**/api/talk/live',r=>r.fulfill({status:401,json:{code:'SIGN_IN',error:'Off in tests.'}}));
 await page.route(/\/api\/talk(\?group=[^&]*)?$/,async route=>{
  try{await route.fulfill({json:await call('select public.talk_inbox($1::uuid) as value',[new URL(route.request().url()).searchParams.get('group')])});}
  catch(error){await route.fulfill(talkFail(error));}
 });
 await page.route('**/api/talk/unread',async route=>{
  try{await route.fulfill({json:await call('select public.talk_unread() as value',[])});}catch(error){await route.fulfill(talkFail(error));}
 });
 await page.route(/\/api\/talk\/space\/[0-9a-f-]{36}(\?.*)?$/,async route=>{
  const url=new URL(route.request().url());
  try{await route.fulfill({json:await call('select public.talk_space($1::uuid,$2::timestamptz) as value',[url.pathname.split('/').pop(),url.searchParams.get('before')])});}
  catch(error){await route.fulfill(talkFail(error));}
 });
 await page.route('**/api/talk/saved',async route=>{
  try{await route.fulfill({json:await call('select public.talk_saved_list() as value',[])});}catch(error){await route.fulfill(talkFail(error));}
 });
 await page.route('**/api/talk/scheduled',async route=>{
  try{await route.fulfill({json:await call('select public.talk_scheduled_list() as value',[])});}catch(error){await route.fulfill(talkFail(error));}
 });
 await page.route('**/api/talk/threads',async route=>{
  try{await route.fulfill({json:await call('select public.talk_threads() as value',[])});}catch(error){await route.fulfill(talkFail(error));}
 });
 await page.route(/\/api\/talk\/seen\/[0-9a-f-]{36}$/,async route=>{
  try{await route.fulfill({json:await call('select public.talk_seen($1::uuid) as value',[new URL(route.request().url()).pathname.split('/').pop()])});}
  catch(error){await route.fulfill(talkFail(error));}
 });
 await page.route(/\/api\/talk\/poll\/[0-9a-f-]{36}$/,async route=>{
  try{await route.fulfill({json:await call('select public.talk_poll_voters($1::uuid) as value',[new URL(route.request().url()).pathname.split('/').pop()])});}
  catch(error){await route.fulfill(talkFail(error));}
 });
 await page.route(/\/api\/talk\/thread\/[0-9a-f-]{36}$/,async route=>{
  try{await route.fulfill({json:await call('select public.talk_thread($1::uuid) as value',[new URL(route.request().url()).pathname.split('/').pop()])});}
  catch(error){await route.fulfill(talkFail(error));}
 });
 await page.route('**/api/talk/command',async route=>{
  let command;
  try{command=parseTalkCommand(route.request().postDataJSON());}
  catch(error){await route.fulfill({status:400,json:{code:'INVALID',error:(error as Error).message}});return;}
  try{
   const receipt=await call('select public.talk_command($1::jsonb) as value',[JSON.stringify(command)]) as {id:string;object?:string};
   if(command.op==='file.start'){await route.fulfill({json:{ok:true,id:receipt.id,uploadUrl:new URL('/__test-upload/'+receipt.object,route.request().url()).href}});return;}
   await route.fulfill({json:talkReply?talkReply(receipt,command.op):receipt});
  }catch(error){await route.fulfill(talkFail(error));}
 });
 // Worship Duty's offer to cover (the button on a Talk cover card), on the same database and SQL as /api/worship-duty/cover.
 await page.route('**/api/worship-duty/cover',async route=>{
  try{await call('select public.worship_cover_command($1::jsonb) as value',[JSON.stringify(route.request().postDataJSON())]);await route.fulfill({json:{ok:true}});}
  catch(error){await route.fulfill({status:409,json:{error:(error as Error).message,code:'conflict'}});}
 });
 await page.route('**/__test-upload/**',async route=>{uploads.set(new URL(route.request().url()).pathname.slice('/__test-upload/'.length),route.request().postDataBuffer()??Buffer.alloc(0));await route.fulfill({status:200,json:{Key:'ok'}});});
 await page.route(/\/api\/talk\/file\/[0-9a-f-]{36}(\?.*)?$/,async route=>{
  try{
   const file=await call('select public.talk_file_open($1::uuid) as value',[new URL(route.request().url()).pathname.split('/').pop()]) as {object:string;mime:string};
   const bytes=uploads.get(file.object);
   await route.fulfill(bytes?{status:200,contentType:file.mime,body:bytes}:{status:404});
  }catch{await route.fulfill({status:404});}
 });
 // The leaders' Gospel parts (Gospel plan section) on the same database, with the same parser and error mapping as the API routes.
 const gospelFail=(error:unknown)=>{const f=gospelFailure({message:(error as Error).message,code:(error as {code?:string}).code});return {status:f.status,json:f};};
 await page.route(/\/api\/gospel-planning\?/,async route=>{
  try{
   const params=new URL(route.request().url()).searchParams;
   await route.fulfill({json:await call('select public.gospel_planning_workspace($1::date,$2::uuid) as value',[weekKey(params.get('week')),params.get('group')])});
  }catch(error){const f=gospelFail(error);await route.fulfill(f.status===403?{status:403,json:{code:'FORBIDDEN',error:'The Gospel plan is not available for this account or group.'}}:f);}
 });
 await page.route('**/api/gospel-planning/command',async route=>{
  let command;
  try{command=parseGospel(route.request().postDataJSON());}
  catch(error){await route.fulfill({status:400,json:{code:'INVALID',error:(error as Error).message}});return;}
  try{
   const receipt=await call('select public.gospel_planning_command($1,$2::jsonb,$3::uuid) as value',[command.action,JSON.stringify(command.payload),command.requestId]);
   await route.fulfill(gospelReply?.(receipt,command.requestId)??{json:receipt});
  }catch(error){await route.fulfill(gospelFail(error));}
 });
 async function refresh(){
  const answered=page.waitForResponse(r=>/\/api\/group-goals(\?|$)/.test(r.url()));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await answered;
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(null)))));
 }
 await page.goto(path);
 return {
  db,
  /** Switch persona; the page refreshes as when a member returns to it. */
  async as(n:number){actor=n;await refresh();await page.locator(`[data-gg-viewer="${mid(n)}"]`).waitFor();},
  /** Switch persona without a page refresh (pages other than Our Group). */
  use(n:number){actor=n;},
  async close(){await db.close();},
 };
}
