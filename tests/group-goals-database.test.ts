import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Focused Group Goals checks on the real migrations with the fictional seed only.
// Never connects to Supabase or any hosted service.
// Seed: Demo Group A has units A1 (Ava leads it, Eira, Gina) and A2 (Ben, Isla); Demo Group B has Cara (its leader), Devin, Hugo.
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001',groupB='22222222-2222-4222-8222-000000000002';
const unitA1='33333333-3333-4333-8333-000000000001',unitA2='33333333-3333-4333-8333-000000000002';
const P={ava:101,ben:102,cara:103,devin:104,eira:105,gina:107,hugo:108,isla:109};

type Workspace={me:{id:string;groupId:string|null;inGroup:boolean;groupLeader:boolean;unitId:string|null};groups:{id:string}[];
 units:{id:string;canChat:boolean;canSetGoals:boolean;week:{studies:number}}[];group:{week:{studies:number;preachingMinutes:number}}|null;
 members:{id:string;week:{studies:number}}[];goals:{id:string;scope:string;progress:number;version:number;canEdit:boolean}[];
 activity:{id:string;version:number;reactions:{heart:number;mine:string[]}}[];
 posts:{id:string;unitId:string|null;kind:string;body:string;pinned:boolean;canPin:boolean;canRemove:boolean;reactions:{amen:number}}[]};

test('Group Goals database: scopes, goals, progress, board, unit chat and reactions',async()=>{
 const db=new PGlite();let checks=0;
 const ok=(v:unknown,msg?:string)=>{assert(v,msg);checks++;};
 const eq=(a:unknown,b:unknown,msg?:string)=>{assert.deepEqual(a,b,msg);checks++;};
 let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[]):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const read=(as:number,group:string|null=null)=>{actor=as;return call<Workspace>('select public.group_goals_workspace($1::uuid) v',[group]);};
 const cmd=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean;id:string;version?:number}>('select public.group_goals_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 const denied=async(fn:()=>Promise<unknown>,code='42501')=>{await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code);checks++;};
 const today=async()=>(await db.query<{d:string}>("select to_char(app_private.gg_today(),'YYYY-MM-DD') d")).rows[0].d;
 const log=(day:string,c:Partial<Record<'preachingTimes'|'preachingMinutes'|'peoplePreached'|'studies'|'fruits',number>>,extra:Record<string,unknown>={})=>({op:'log.save',logId:null,expectedVersion:null,date:day,
  preachingTimes:0,preachingMinutes:0,peoplePreached:0,studies:0,fruits:0,note:null,...c,...extra});
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  // Starts empty.
  const empty=await db.query<{n:number}>('select (select count(*) from app_private.gg_goals)+(select count(*) from app_private.gg_logs)+(select count(*) from app_private.gg_posts) n');
  eq(Number(empty.rows[0].n),0,'nothing seeded');
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'gg-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'gg_'||n from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(P.isla)}','group_leader','${groupA}',now()-interval '1 day');`);
  const day=await today();

  // Anonymous callers and other groups are refused.
  actor=0;await assert.rejects(db.query('select public.group_goals_workspace(null)'));checks++;
  await denied(()=>read(P.gina,groupB));

  // Members see their own group, their unit, and no other unit's chat.
  let w=await read(P.gina);
  eq(w.me.groupId,groupA);eq(w.me.unitId,unitA1);eq(w.me.groupLeader,false);
  eq(w.members.map(m=>m.id).sort(),[mid(P.ava),mid(P.ben),mid(P.eira),mid(P.gina),mid(P.isla)].sort(),'everyone placed in group A');
  eq(w.units.map(u=>[u.id,u.canChat,u.canSetGoals]),[[unitA1,true,false],[unitA2,false,false]]);
  // The group leader sees both units' chats and can set goals for both.
  w=await read(P.isla);ok(w.me.groupLeader);eq(w.units.map(u=>[u.canChat,u.canSetGoals]),[[true,true],[true,true]]);
  // A unit leader sets goals only for their unit.
  w=await read(P.ava);eq(w.units.map(u=>u.canSetGoals),[true,false]);

  // Goals: who may set what.
  const goal=(scope:string,extra:Record<string,unknown>={})=>({op:'goal.save',goalId:null,expectedVersion:null,scope,groupId:groupA,unitId:null,metric:'studies',target:3,period:'week',startsOn:day,endsOn:null,title:null,...extra});
  await denied(()=>cmd(P.gina,goal('group')));
  await denied(()=>cmd(P.ava,goal('group')));
  await denied(()=>cmd(P.ava,goal('unit',{unitId:unitA2})));
  await denied(()=>cmd(P.cara,goal('group')));
  const g1=await cmd(P.isla,goal('group',{title:'Bible studies this week'}));ok(g1.ok);
  const g2=await cmd(P.ava,goal('unit',{unitId:unitA1,metric:'preaching_hours',target:2,period:'month'}));ok(g2.ok);
  const g3=await cmd(P.gina,goal('personal',{metric:'people_preached',target:5,period:'custom',endsOn:day}));ok(g3.ok);
  await denied(()=>cmd(P.cara,goal('personal')));
  await denied(()=>cmd(P.isla,goal('group',{period:'custom',endsOn:null})),'23514');
  await denied(()=>cmd(P.isla,goal('group',{extra:true})),'22023');

  // Logging: own placement only, today or the past 60 days, never empty.
  await denied(()=>cmd(P.gina,log(day,{})),'23514');
  const future=new Date(Date.parse(day+'T12:00:00Z')+864e5).toISOString().slice(0,10);
  await denied(()=>cmd(P.gina,log(future,{studies:1})),'23514');
  const l1=await cmd(P.gina,log(day,{studies:2,preachingMinutes:90,peoplePreached:5},{note:'Fictional note'}));ok(l1.ok);
  const l2=await cmd(P.ben,log(day,{studies:1,preachingMinutes:60}));ok(l2.ok);
  // Someone else's entry cannot be changed.
  await denied(()=>cmd(P.ben,log(day,{studies:9},{logId:l1.id,expectedVersion:1})));
  await denied(()=>cmd(P.gina,log(day,{studies:3},{logId:l1.id,expectedVersion:5})),'40001');

  w=await read(P.isla);
  eq(w.group?.week.studies,3);eq(w.group?.week.preachingMinutes,150);
  eq(w.units.map(u=>u.week.studies),[2,1]);
  eq(w.members.find(m=>m.id===mid(P.gina))?.week.studies,2);
  eq(w.goals.map(g=>[g.scope,g.progress]),[['group',3],['unit',1.5],['personal',5]]);
  // Both the group goal (3 studies) and Gina's personal goal (5 people) are reached; one celebration each.
  let milestones=w.posts.filter(p=>p.kind==='milestone');
  eq(milestones.length,2);
  await cmd(P.eira,log(day,{studies:1}));
  w=await read(P.isla);milestones=w.posts.filter(p=>p.kind==='milestone');eq(milestones.length,2,'a goal is celebrated once per period');
  eq(w.goals.find(g=>g.id===g3.id)?.canEdit,false,'personal goals stay with their owner');
  // The other group sees none of this.
  const wb=await read(P.cara);eq(wb.goals,[]);eq(wb.activity,[]);eq(wb.posts,[]);

  // Board and unit chat.
  const board=await cmd(P.gina,{op:'post.create',groupId:groupA,unitId:null,body:'Fictional encouragement',pinned:false});ok(board.ok);
  await denied(()=>cmd(P.gina,{op:'post.create',groupId:groupA,unitId:null,body:'Pinned?',pinned:true}));
  await denied(()=>cmd(P.gina,{op:'post.create',groupId:groupA,unitId:unitA2,body:'Wrong unit',pinned:false}));
  await denied(()=>cmd(P.cara,{op:'post.create',groupId:groupA,unitId:null,body:'Other group',pinned:false}));
  await denied(()=>cmd(P.gina,{op:'post.create',groupId:groupA,unitId:null,body:'   ',pinned:false}),'23514');
  const chat=await cmd(P.ben,{op:'post.create',groupId:groupA,unitId:unitA2,body:'Fictional A2 note',pinned:false});ok(chat.ok);
  const note=await cmd(P.isla,{op:'post.create',groupId:groupA,unitId:null,body:'Fictional announcement\nSecond line',pinned:true});ok(note.ok);
  w=await read(P.gina);
  ok(!w.posts.some(p=>p.id===chat.id),'unit A1 cannot read unit A2 chat');
  eq(w.posts[0].id,note.id,'pinned announcement first');
  eq(w.posts.find(p=>p.id===board.id)?.canRemove,true);eq(w.posts.find(p=>p.id===note.id)?.canRemove,false);
  w=await read(P.isla);ok(w.posts.some(p=>p.id===chat.id),'group leader reads both unit chats');
  await denied(()=>cmd(P.ava,{op:'post.pin',postId:chat.id,pinned:true}));
  ok((await cmd(P.isla,{op:'post.pin',postId:chat.id,pinned:true})).ok);
  await denied(()=>cmd(P.ben,{op:'post.edit',postId:board.id,body:'Not mine'}));
  ok((await cmd(P.gina,{op:'post.edit',postId:board.id,body:'Fictional encouragement, edited'})).ok);
  await denied(()=>cmd(P.ben,{op:'post.delete',postId:board.id}));
  ok((await cmd(P.isla,{op:'post.delete',postId:board.id})).ok,'group leader removes a post');

  // Reactions.
  await cmd(P.ben,{op:'react',targetType:'log',targetId:l1.id,kind:'heart',on:true});
  await cmd(P.ben,{op:'react',targetType:'log',targetId:l1.id,kind:'heart',on:true});
  await cmd(P.eira,{op:'react',targetType:'post',targetId:note.id,kind:'amen',on:true});
  await denied(()=>cmd(P.cara,{op:'react',targetType:'log',targetId:l1.id,kind:'heart',on:true}));
  await denied(()=>cmd(P.gina,{op:'react',targetType:'post',targetId:chat.id,kind:'heart',on:true}));
  w=await read(P.ben);
  const entry=w.activity.find(a=>a.id===l1.id);eq(entry?.reactions.heart,1);eq(entry?.reactions.mine,['heart']);
  eq(w.posts.find(p=>p.id===note.id)?.reactions.amen,1);
  await cmd(P.ben,{op:'react',targetType:'log',targetId:l1.id,kind:'heart',on:false});
  w=await read(P.ben);eq(w.activity.find(a=>a.id===l1.id)?.reactions.heart,0);

  // A unit leader placed in another group (Hugo, group B, leads unit A2) sees only unit A2 of group A.
  await db.exec(`insert into app_private.role_assignments(member_id,role_key,unit_id,appointed_at) values('${mid(P.hugo)}','unit_leader','${unitA2}',now()-interval '1 day')`);
  const outside=await read(P.hugo,groupA);
  eq(outside.group,null,'no group totals');eq(outside.units.map(u=>u.id),[unitA2]);
  eq(outside.members.map(m=>m.id).sort(),[mid(P.ben),mid(P.isla)].sort(),'only unit A2 members');
  ok(outside.activity.every(e=>e.id===l2.id),'only unit A2 activity');
  ok(outside.posts.every(p=>p.unitId===unitA2),'no group board');
  ok(outside.goals.every(g=>g.scope==='unit'),'no group or personal goals');
  // A member moved from A1 into A2 brings no A1 totals into the outside leader's view.
  await db.exec(`update public.member_placements set unit_id='${unitA2}' where member_id='${mid(P.eira)}' and ended_at is null`);
  const moved=(await read(P.hugo,groupA)).members.find(m=>m.id===mid(P.eira));eq(moved?.week.studies,0,'earlier unit activity stays out of view');
  ok((await read(P.isla)).members.find(m=>m.id===mid(P.eira))!.week.studies>0,'the group leader still sees all of it');
  await db.exec(`update public.member_placements set unit_id='${unitA1}' where member_id='${mid(P.eira)}' and ended_at is null`);
  await denied(()=>cmd(P.hugo,{op:'post.create',groupId:groupA,unitId:null,body:'Outside board post',pinned:false}));
  await denied(()=>cmd(P.hugo,{op:'react',targetType:'log',targetId:l1.id,kind:'heart',on:true}));
  ok((await cmd(P.hugo,{op:'react',targetType:'log',targetId:l2.id,kind:'heart',on:true})).ok,'reacts within the unit');
  ok((await cmd(P.hugo,{op:'post.create',groupId:groupA,unitId:unitA2,body:'Fictional note to A2',pinned:true})).ok,'posts and pins in the unit chat');
  await db.exec(`update app_private.role_assignments set ended_at=clock_timestamp() where member_id='${mid(P.hugo)}' and role_key='unit_leader'`);
  await denied(()=>read(P.hugo,groupA));
  // Own entries stay editable for the full 60 days even when the shared feed no longer shows them.
  const older=new Date(Date.parse(day+'T12:00:00Z')-45*864e5).toISOString().slice(0,10);
  const old45=await cmd(P.eira,log(older,{studies:1}));
  w=await read(P.eira);ok(!w.activity.some(e=>e.id===old45.id));ok((w as unknown as {myEntries:{id:string}[]}).myEntries.some(e=>e.id===old45.id));

  // Retries replay, reused request ids with different details are refused.
  const requestId=randomUUID();
  actor=P.gina;
  const first=await call<{id:string}>('select public.group_goals_command($1::jsonb) v',[JSON.stringify({requestId,...log(day,{fruits:1})})]);
  const again=await call<{id:string}>('select public.group_goals_command($1::jsonb) v',[JSON.stringify({requestId,...log(day,{fruits:1})})]);
  eq(first.id,again.id);
  await denied(()=>call('select public.group_goals_command($1::jsonb) v',[JSON.stringify({requestId,...log(day,{fruits:2})})]),'22023');

  // Delete own entry; ending a goal hides it.
  ok((await cmd(P.gina,{op:'log.delete',logId:first.id,expectedVersion:1})).ok);
  await denied(()=>cmd(P.ava,{op:'goal.end',goalId:g1.id,expectedVersion:1}));
  ok((await cmd(P.isla,{op:'goal.end',goalId:g1.id,expectedVersion:1})).ok);
  w=await read(P.isla);ok(!w.goals.some(g=>g.id===g1.id));

  // An ended unit-leader appointment ends unit authority at once.
  await db.exec(`update app_private.role_assignments set ended_at=clock_timestamp() where member_id='${mid(P.ava)}' and role_key='unit_leader'`);
  await denied(()=>cmd(P.ava,goal('unit',{unitId:unitA1})));

  // Moving out of a unit (group-only) ends that unit chat at once: no editing old messages or reacting there.
  const old=await cmd(P.gina,{op:'post.create',groupId:groupA,unitId:unitA1,body:'Fictional A1 message',pinned:false});
  await db.exec(`update public.member_placements set unit_id=null where member_id='${mid(P.gina)}' and ended_at is null`);
  w=await read(P.gina);eq(w.me.unitId,null);ok(!w.posts.some(p=>p.id===old.id));eq(w.units.map(u=>u.canChat),[false,false]);
  await denied(()=>cmd(P.gina,{op:'post.edit',postId:old.id,body:'Still mine?'}));
  await denied(()=>cmd(P.gina,{op:'react',targetType:'post',targetId:old.id,kind:'heart',on:true}));
  // Moving to another group ends reactions on its entries too.
  await db.exec(`begin;update public.member_placements set ended_at=clock_timestamp() where member_id='${mid(P.gina)}' and ended_at is null;
   insert into public.member_placements(member_id,group_id,unit_id) values('${mid(P.gina)}','${groupB}',null);commit;`);
  await denied(()=>cmd(P.gina,{op:'react',targetType:'log',targetId:l2.id,kind:'amen',on:true}));
  await denied(()=>cmd(P.gina,{op:'post.create',groupId:groupA,unitId:null,body:'Gone',pinned:false}));
  // An Unassigned (intake) member with a working account opens the app and sees the neutral empty state.
  await db.exec(`insert into public.members(id,display_name,status) values('${mid(110)}','Jo Example','intake');
   insert into auth.users(id,email,email_confirmed_at) values('99999999-9999-4999-8999-000000000110','gg-110@example.invalid',now()-interval '1 day');
   insert into auth.sessions(id,user_id,created_at) values('aaaaaaaa-aaaa-4aaa-8aaa-000000000110','99999999-9999-4999-8999-000000000110',now()-interval '1 hour');
   insert into app_private.account_links(member_id,auth_user_id,username) values('${mid(110)}','99999999-9999-4999-8999-000000000110','gg_110');`);
  const intake=await read(110);eq(intake.me.groupId,null);eq(intake.members,[]);eq(intake.posts,[]);
  await denied(()=>cmd(110,log(day,{studies:1})),'23514');
  await denied(()=>cmd(110,{op:'post.create',groupId:groupA,unitId:null,body:'Hello',pinned:false}));

  // Private tables stay closed to signed-in callers.
  actor=P.gina;await assert.rejects(call('select count(*) v from app_private.gg_posts'),(e:unknown)=>(e as {code?:string}).code==='42501');checks++;
  const rls=await db.query<{n:number}>("select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='app_private' and c.relname in ('gg_logs','gg_goals','gg_posts','gg_reactions','gg_receipts','gg_audit') and c.relrowsecurity");
  eq(rls.rows[0].n,6);
  const audit=await db.query<{n:number}>("select count(*)::int n from app_private.gg_audit a where exists(select 1 from information_schema.columns where table_schema='app_private' and table_name='gg_audit' and column_name in ('body','note'))");
  eq(audit.rows[0].n,0,'history keeps no message text');
  const module=await db.query<{status:string}>("select status from app_private.app_modules where module_key='group-goals'");
  eq(module.rows[0].status,'approved');
  console.log(`Group Goals database assertions: ${checks}`);
 }finally{await db.close();}
});
