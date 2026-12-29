import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {mediaRequestIds} from '../lib/media-team/requests.ts';
import type {MediaView} from '../lib/media-team/model.ts';

const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const aid=(n:number)=>'99999999-9999-4999-8999-'+String(n).padStart(12,'0');
const sid=(n:number)=>'aaaaaaaa-aaaa-4aaa-8aaa-'+String(n).padStart(12,'0');
const unpublishedOwners=/contacts_private_owner_pilot|worship_duty_(live_activation|live_setup|operations)/;
const drive=(v:number)=>'https://drive.google.com/file/d/FictionalCut000'+v+'/view';
test('Media Team authorized workflow, versioned reviews, retries and outsider denial',async()=>{
 const paths=(await readdir('supabase/migrations'))
  .filter(path=>path.endsWith('.sql')&&!unpublishedOwners.test(path))
  .sort().map(path=>'supabase/migrations/'+path);
 const db=new PGlite();
 const actor=async<T>(who:number,sql:string,args:unknown[]=[])=>db.transaction(async tx=>{
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[aid(who),JSON.stringify({session_id:sid(who)})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(sql,args)).rows[0]?.v;
 });
 const command=(who:number,a:string,data:Record<string,unknown>,request:string=randomUUID())=>
  actor<{event:string|null}>(who,'select public.media_team_command($1,$2::jsonb,$3::uuid) v',[a,JSON.stringify(data),request]);
 const view=(who:number,event:string|null=null)=>actor<MediaView>(who,'select public.media_team_view($1::uuid) v',[event]);
 const tiles=(who:number)=>actor<{modules:{route:string}[]}>(who,'select public.member_module_home() v');
 const denied=(x:()=>Promise<unknown>,code='42501')=>assert.rejects(x,{code});
 const info={title:'Fictional launch',brief:'Two-camera coverage.',location:'Example Hall',callAt:'2027-01-08T22:00:00.000Z',drive:'https://drive.google.com/drive/folders/FictionalFolder001'};
 try{
  for(const p of ['supabase/tests/bootstrap.sql',...paths,'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(p,'utf8'));}catch(e){throw new Error(p+': '+(e as Error).message);}
  }
  for(const n of [101,102,103,104,105]){
   await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now()-interval '1 day')",[aid(n),'media-'+n+'@example.invalid']);
   await db.query("insert into auth.sessions(id,user_id,created_at) values($1,$2,now()-interval '1 hour')",[sid(n),aid(n)]);
   await db.query("insert into app_private.account_links(member_id,auth_user_id,username) values($1,$2,$3)",[mid(n),aid(n),'media_'+n]);
  }
  await db.query('insert into app_private.bootstrap_receipts(auth_user_id) values($1)',[aid(101)]);
  await db.query("insert into app_private.role_assignments(member_id,role_key,appointed_at) values($1,'technical_admin',now()-interval '1 day')",[mid(101)]);
  // First setup starts from no team grants or events. A member record alone is
  // insufficient for the roster picker.
  const empty=await view(101);
  assert.equal(empty.owner,true);
  assert.deepEqual(empty.events,[]);
  assert.ok(empty.roster.every(member=>!member.enabled));
  assert.equal(empty.roster.find(member=>member.id===mid(102))?.can_sign_in,true);
  await db.query("update auth.users set email_confirmed_at=null where id=$1",[aid(104)]);
  assert.equal((await view(101)).roster.find(member=>member.id===mid(104))?.can_sign_in,false);
  await db.query("update auth.users set email_confirmed_at=now() where id=$1",[aid(104)]);
  assert.ok((await tiles(101)).modules.some(m=>m.route==='/modules/media-team'));
  assert.ok(!(await tiles(104)).modules.some(m=>m.route==='/modules/media-team'));
  await denied(()=>view(104));
  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role anon');return tx.query('select public.media_team_view()');}));
  await denied(()=>actor(101,'select count(*) v from app_private.media_team_events'));
  for(const [p,role] of [[102,'manager'],[103,'participant'],[105,'participant']] as const)await command(101,'roster',{person:mid(p),role});
  await denied(()=>command(102,'roster',{person:mid(104),role:'participant'}));
  await denied(()=>command(103,'create',info));
  await denied(()=>command(102,'create',{...info,drive:'https://drive.google.com.example.invalid/file/d/FictionalCut1/view'}),'22023');
  const request:string=randomUUID();
  const event=(await command(102,'create',info,request)).event!;
  assert.ok(event);
  assert.equal((await command(102,'create',info,request)).event,event);
  assert.equal((await view(102)).events.length,1);
  assert.equal((await view(102,event)).events[0].drive_url,info.drive);
  assert.equal((await view(102,event)).people[0].access_role,'manager');
  await denied(()=>command(102,'create',{...info,title:'other'},request),'22023');
  const other=(await command(101,'create',{...info,title:'Fictional other project'})).event!;
  await denied(()=>view(102,other));
  await command(101,'person',{event:other,person:mid(105)});
  assert.equal((await view(105,other)).events[0].id,other);
  await command(101,'remove-person',{event:other,person:mid(105)});
  await denied(()=>view(105,other));
  await command(102,'person',{event,person:mid(103)});
  await command(102,'person',{event,person:mid(105)});
  assert.deepEqual((await view(103)).events.map(e=>e.id),[event]);
  assert.equal((await view(102,event)).people.find(person=>person.id===mid(103))?.access_role,'participant');
  assert.equal((await view(103,event)).people.find(person=>person.id===mid(102))?.access_role,undefined);
  await denied(()=>view(103,other));
  await denied(()=>command(103,'discussion',{event:other,body:'No.'}));
  await denied(()=>command(104,'discussion',{event,body:'No.'}));
  await command(102,'task',{event,title:'Camera lead',owner:mid(103),backup:mid(105),dueAt:'2027-01-09T02:30:00.000Z'});
  const t=(await view(103,event)).tasks[0], task=t.id;
  assert.equal(t.backup_id,mid(105));
  assert.equal(t.due_at,'2027-01-09T02:30:00+00:00');
  await denied(()=>command(103,'complete',{event,task}),'22023');
  await command(103,'start',{event,task});
  await command(103,'submit',{event,task,drive:drive(1)});
  await denied(()=>command(103,'decide',{event,task,version:1,decision:'approved'}));
  await denied(()=>command(102,'decide',{event,task,version:2,decision:'approved'}),'22023');
  await command(102,'decide',{event,task,version:1,decision:'changes',note:'Cut the first hold.'});
  assert.equal((await view(103,event)).tasks[0].state,'progress');
  await command(105,'submit',{event,task,drive:drive(2)});
  await command(102,'decide',{event,task,version:2,decision:'approved'});
  const approved=await view(103,event);
  assert.equal(approved.tasks[0].state,'approved');
  assert.deepEqual(approved.versions.map(v=>[v.version,v.decision]),[[1,'changes'],[2,'approved']]);
  await command(102,'deliver',{event,task});
  await command(102,'decision',{event,body:'Deliver version two.'});
  const requests=mediaRequestIds(randomUUID);
  const update={event,body:'The shot list is ready.'};
  const lost=requests.begin('discussion',update);
  await command(103,'discussion',update,lost.id); // Simulate a committed write with no response at the client.
  const retry=requests.begin('discussion',{body:update.body,event});
  assert.equal(retry.id,lost.id);
  await command(103,'discussion',update,retry.id);
  assert.ok(retry.confirm());
  const later={event,body:'The backup recording is ready.'};
  const distinct=requests.begin('discussion',later);
  assert.notEqual(distinct.id,retry.id);
  await command(103,'discussion',later,distinct.id);
  assert.ok(distinct.confirm());
  const final=await view(103,event);
  assert.equal(final.tasks[0].state,'delivered');
  await command(102,'task',{event,title:'Charge batteries',kind:'checklist',owner:mid(103),backup:mid(105),dueAt:'2027-01-09T01:00:00.000Z'});
  const checklist=(await view(103,event)).tasks.find(row=>row.title==='Charge batteries')!;
  assert.equal(checklist.kind,'checklist');
  await denied(()=>command(103,'submit',{event,task:checklist.id,drive:drive(1)}),'22023');
  await command(105,'complete',{event,task:checklist.id});
  const checklistView=await view(103,event);
  assert.equal(checklistView.tasks.find(row=>row.id===checklist.id)?.state,'delivered');
  assert.equal(checklistView.versions.filter(row=>row.task_id===checklist.id).length,0);
  assert.deepEqual(final.notes.map(n=>n.body),['Deliver version two.',update.body,later.body]);
  await command(102,'task',{event,title:'Coordinator cut',kind:'deliverable',owner:mid(102),dueAt:'2027-01-09T01:00:00.000Z'});
  const coordinatorCut=(await view(102,event)).tasks.find(row=>row.title==='Coordinator cut')!.id;
  await command(102,'submit',{event,task:coordinatorCut,drive:drive(3)});
  await denied(()=>command(102,'decide',{event,task:coordinatorCut,version:1,decision:'approved'}));
  await command(101,'decide',{event,task:coordinatorCut,version:1,decision:'approved'});
  const moduleId=(await db.query<{id:string}>("select id from app_private.app_modules where module_key='media-team'")).rows[0].id;
  const toggle=(expectedStatus:string,status:string)=>actor(101,'select public.module_switch_command($1::jsonb) v',[JSON.stringify({
   requestId:randomUUID(),moduleId,status,expectedStatus,reason:'Fictional availability check',
  })]);
  const before=(await view(101,event)).notes;
  for(const status of ['paused','retired']){
   await toggle('approved',status);
   for(const who of [101,102,103]){
    assert.ok(!(await tiles(who)).modules.some(m=>m.route==='/modules/media-team'));
    await denied(()=>view(who));
    await denied(()=>view(who,event));
    await denied(()=>actor(who,'select app_private.media_team_view($1) v',[event]));
    await denied(()=>command(who,'discussion',{event,body:'Closed workspace'}));
   }
   await denied(()=>command(103,'discussion',update,retry.id));
   await denied(()=>actor(101,'select app_private.media_team_command($1,$2::jsonb,$3) v',
    ['discussion',JSON.stringify({event,body:'Closed workspace'}),randomUUID()]));
   await denied(()=>actor(101,'select app_private.media_team_view_open($1) v',[event]));
   await denied(()=>actor(101,'select app_private.media_team_command_open($1,$2::jsonb,$3) v',
    ['discussion',JSON.stringify({event,body:'Closed workspace'}),randomUUID()]));
   await toggle(status,'approved');
   assert.deepEqual((await view(101,event)).notes,before);
   assert.ok((await tiles(103)).modules.some(m=>m.route==='/modules/media-team'));
  }

  // Media Department: viewable assets, Slack channel binding, and @model AI queue.
  const modRow=(await db.query<{display_name:string}>("select display_name from app_private.app_modules where module_key='media-team'")).rows[0];
  assert.equal(modRow.display_name,'Media Department');
  await command(102,'slack',{event,channelName:'#Fictional-Launch',channelId:'C012345678',workspaceUrl:'https://lvzion.slack.com',syncEnabled:true});
  const withSlack=await view(102,event);
  assert.equal(withSlack.events[0].slack_channel_name,'fictional-launch');
  assert.equal(withSlack.events[0].slack_channel_id,'C012345678');
  assert.equal(withSlack.events[0].slack_sync_enabled,true);
  const uploadPath=event+'/11111111-1111-4111-8111-111111111111.png';
  await command(103,'asset',{event,category:'storyboard',title:'Opening frame',source:'upload',mediaKind:'image',storagePath:uploadPath,mimeType:'image/png',fileSize:1024,metadata:{scene:'Scene 01',shot:'Wide'}});
  await command(103,'asset',{event,category:'brand',title:'Brand palette',source:'inline',mediaKind:'palette',body:'Use warm highlights.',metadata:{colors:[{hex:'#111113',name:'Ink'}]}});
  await denied(()=>command(103,'asset',{event,category:'media',title:'Bad path',source:'upload',mediaKind:'image',storagePath:'../escape.png'}),'22023');
  const withAssets=await view(103,event);
  assert.equal(withAssets.assets?.length,2);
  const uploadedAsset=withAssets.assets!.find(a=>a.source==='upload')!;
  const assetAccess=await actor<{storage_path:string}>(103,'select public.media_team_asset_access($1::uuid) v',[uploadedAsset.id]);
  assert.equal(assetAccess.storage_path,uploadPath);
  await denied(()=>actor(104,'select public.media_team_asset_access($1::uuid) v',[uploadedAsset.id]));
  await denied(()=>command(103,'delete-asset',{event,asset:uploadedAsset.id}));
  await command(102,'delete-asset',{event,asset:uploadedAsset.id});
  assert.equal((await view(102,event)).assets?.length,1);
  await command(103,'discussion',{event,body:'@claude draft a 60-second voiceover outline'});
  const withAi=await view(102,event);
  assert.equal(withAi.ai_jobs?.length,1);
  assert.equal(withAi.ai_jobs?.[0].model_handle,'claude');
  assert.equal(withAi.ai_jobs?.[0].status,'queued');
  await command(102,'ai-job-cancel',{event,job:withAi.ai_jobs![0].id});
  assert.equal((await view(102,event)).ai_jobs?.[0].status,'cancelled');

  // Service-only transitions are atomic: exactly one claim, no resurrection
  // after cancellation/completion, and no duplicate Slack delivery.
  const service=async<T>(sql:string,args:unknown[]=[])=>db.transaction(async tx=>{
   await tx.exec('set local role service_role');
   return (await tx.query<{v:T}>(sql,args)).rows[0]?.v;
  });
  const finishSql='select public.media_team_ai_job_finish($1::uuid,$2,$3) v';
  const finish=(job:string,status:string)=>service<boolean>(finishSql,[job,status,'Fictional result']);
  const cancelled=withAi.ai_jobs![0].id;
  assert.equal(await finish(cancelled,'running'),false);
  assert.equal(await finish(cancelled,'completed'),false);
  await denied(()=>actor(102,finishSql,[cancelled,'running','Fictional result']));
  await command(103,'ai-job',{event,model:'gpt',prompt:'Fictional drafting request'});
  const queued=(await view(102,event)).ai_jobs!.find(j=>j.model_handle==='gpt')!.id;
  const claims=await Promise.all([finish(queued,'running'),finish(queued,'running')]);
  assert.deepEqual(claims.sort(),[false,true]);
  assert.equal(await finish(queued,'completed'),true);
  assert.equal(await finish(queued,'failed'),false);
  assert.equal(await finish(queued,'running'),false);
  await command(103,'ai-job',{event,model:'gpt',prompt:'Fictional cancellation request'});
  const active=(await view(102,event)).ai_jobs!.find(j=>j.status==='queued')!.id;
  assert.equal(await finish(active,'running'),true);
  await command(102,'ai-job-cancel',{event,job:active});
  assert.equal(await finish(active,'completed'),false);
  const slackSql='select public.media_team_slack_enqueue($1,$2,$3,$4) v';
  const slack=(id:string)=>service<{matched:boolean;queued:boolean;job:string|null}>(slackSql,['C012345678','codex','Fictional Slack request',id]);
  const retries=await Promise.all([slack('EvFictional123'),slack('EvFictional123')]);
  assert.equal(retries.filter(r=>r?.queued).length,1);
  assert.equal((await view(102,event)).ai_jobs!.filter(j=>j.source==='slack').length,1);
  assert.equal((await slack('EvFictional456'))?.queued,true);
  await denied(()=>actor(102,slackSql,['C012345678','gpt','Fictional request','EvUnauthorized']));

  // DaVinci Resolve & Blackmagic Cloud project binding and rollback.
  await denied(()=>command(103,'resolve',{event,serverType:'blackmagic_cloud',libraryName:'LVZ-Cloud',projectName:'Fictional Cut'}));
  await denied(()=>command(102,'resolve',{event,serverType:'blackmagic_cloud',cloudUrl:'https://evil.example.invalid/cloud'}),'23514');
  await command(102,'resolve',{
   event,serverType:'blackmagic_cloud',cloudUrl:'https://cloud.blackmagicdesign.com/projects/fictional',
   libraryName:'LVZ-Cloud',projectName:'Fictional Master',proxyMode:'proxy_only',
   resolution:'1920 × 1080',frameRate:'24 fps',drpUrl:drive(4),syncNotes:'Originals on Mini SSD',
  });
  const withResolve=await view(102,event);
  assert.equal(withResolve.events[0].resolve_server_type,'blackmagic_cloud');
  assert.equal(withResolve.events[0].resolve_library_name,'LVZ-Cloud');
  assert.equal(withResolve.events[0].resolve_project_name,'Fictional Master');
  assert.equal(withResolve.events[0].resolve_resolution,'1920 × 1080');
  assert.equal(withResolve.events[0].resolve_frame_rate,'24 fps');
  assert.equal(withResolve.events[0].resolve_drp_url,drive(4));

  // Private current Guide uses the same project authorization as all creative assets.
  const guideReady=(who:number)=>actor<boolean>(who,'select public.media_team_guide_publish_ready($1::uuid) v',[event]);
  assert.equal(await guideReady(102),true);
  assert.equal(await guideReady(103),false);
  assert.equal(await guideReady(104),false);
  const guide={event,category:'planning',title:'Synthetic production guide',source:'upload',mediaKind:'document',storagePath:event+'/22222222-2222-4222-8222-222222222222.txt',mimeType:'text/plain',fileSize:1024,metadata:{guideFormat:'lvz.production-guide/1',guideDigest:'a'.repeat(64),guideSnapshotDigest:'b'.repeat(64),guideSource:'https://drive.google.com/file/d/FictionalGuide0123/view',guideRevision:'v1'}};
  await denied(()=>command(103,'asset',guide));
  await denied(()=>command(104,'asset',guide));
  await command(102,'asset',guide);
  const published=(await view(103,event)).assets!.find(a=>a.metadata.guideFormat==='lvz.production-guide/1')!;
  assert.ok(published);
  assert.equal((await actor<{storage_path:string}>(103,'select public.media_team_asset_access($1::uuid) v',[published.id])).storage_path,guide.storagePath);
  await denied(()=>actor(104,'select public.media_team_asset_access($1::uuid) v',[published.id]));
  await denied(()=>command(102,'asset',guide),'23505');
  await denied(()=>command(102,'edit-asset',{...guide,asset:published.id}),'22023');
  await db.exec(await readFile('scripts/rollback/media-production-guide.sql','utf8'));
  await db.exec(await readFile('scripts/rollback/media-resolve-cloud.sql','utf8'));

  // Restore prior definitions and preserve existing project workflows.
  await db.exec(await readFile('scripts/rollback/media-department-hub.sql','utf8'));
  assert.equal((await db.query<{display_name:string}>("select display_name from app_private.app_modules where module_key='media-team'")).rows[0].display_name,'Media Team');
  assert.ok((await view(102,event)).tasks.length>0);
  await command(101,'roster',{person:mid(103),role:'disabled'});
  await denied(()=>view(103,event));
  await denied(()=>command(103,'discussion',{event,body:'Removed.'}));
  assert.ok(!(await tiles(103)).modules.some(m=>m.route==='/modules/media-team'));
 }finally{await db.close();}
});
