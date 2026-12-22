import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {readAnnouncementActivity} from '../../lib/announcements/activity.ts';

// Announcements audiences on the real migrations with the fictional seed only (one app plan, an-p01 to an-p05).
// Never connects to Supabase or any hosted service.
// Seed: Group A (units A1, A2), Group B (unit B1), department Demo Hospitality.
// 101 manager (grant), placed A1. 102 department manager of Hospitality, placed A2. 103 group leader of B, placed B1,
// in Hospitality. 105 placed A1. 107 placed A1, in Hospitality. 108 placed B1. 109 placed A2.
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const GROUP_A='22222222-2222-4222-8222-000000000001',GROUP_B='22222222-2222-4222-8222-000000000002';
const UNIT_A1='33333333-3333-4333-8333-000000000001',UNIT_B1='33333333-3333-4333-8333-000000000003';
const HOSPITALITY='66666666-6666-4666-8666-000000000001';
type Item={id:string;title:string;public:boolean;onTv:boolean;pinned:boolean;startsOn:string|null;audience:{kind:string;id:string|null;name:string|null};canRemove:boolean;canPin:boolean};
type Workspace={today:string;canPost:boolean;canPostEveryone:boolean;groups:{id:string;name:string;units:{id:string;name:string}[]}[];departments:{id:string}[];items:Item[]};
type Feed={today:string;items:Record<string,unknown>[]};

test('Announcements audiences: the database decides who reads, who posts and what reaches the widget and the TV',async t=>{
 const db=new PGlite();let checks=0;
 const ok=(v:unknown,msg?:string)=>{assert(v,msg);checks++;};
 const eq=(a:unknown,b:unknown,msg?:string)=>{assert.deepEqual(a,b,msg);checks++;};
 let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[],role='authenticated'):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role '+role);
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const read=(as:number)=>{actor=as;return call<Workspace>('select public.announcements_workspace() v');};
 const titles=async(as:number)=>(await read(as)).items.map(i=>i.title);
 const cmd=(as:number,input:Record<string,unknown>,requestId=randomUUID())=>{actor=as;return call<{ok:boolean;id:string}>('select public.announcements_command($1::jsonb) v',[JSON.stringify({requestId,...input})]);};
 const feed=()=>call<Feed>('select public.public_announcements() v',[],'service_role');
 const tv=()=>call<Feed>('select public.tv_announcements() v',[],'service_role');
 const refused=async(fn:()=>Promise<unknown>,code='42501')=>{await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code);checks++;};
 const post=(title:string,extra:Record<string,unknown>={})=>({op:'post',title,body:null,link:null,public:false,endsOn:null,...extra});
 const to=(kind:string,id:string)=>({audience:{kind,id}});
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  const people=[101,102,103,104,105,107,108,109];
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'an-'||n||'@example.invalid',now()-interval '1 day' from unnest(array[${people}])n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from unnest(array[${people}])n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'an_'||n from unnest(array[${people}])n;
   insert into app_private.module_access_grants(member_id,module_id,permission,reason)
    values('${mid(101)}',(select id from app_private.app_modules where module_key='announcements'),'manager','Fictional announcements manager');`);

  // an-p01: a row written without choosing starts members only, in the database itself.
  await db.query(`insert into app_private.announcements(title,author_id) values('Default check','${mid(101)}')`);
  eq((await db.query<{p:boolean;a:string}>(`select public p,audience a from app_private.announcements where title='Default check'`)).rows[0],{p:false,a:'everyone'});
  await db.exec(`delete from app_private.announcements where title='Default check'`);

  // What each person may post to.
  let w=await read(101);eq([w.canPost,w.canPostEveryone],[true,true]);eq(w.groups.map(g=>g.id).sort(),[GROUP_A,GROUP_B]);ok(w.departments.some(d=>d.id===HOSPITALITY));
  w=await read(103);eq([w.canPost,w.canPostEveryone],[true,false]);eq(w.groups.map(g=>[g.id,g.units.map(u=>u.id)]),[[GROUP_B,[UNIT_B1]]]);eq(w.departments,[]);
  w=await read(107);eq([w.canPost,w.canPostEveryone,w.groups,w.departments],[false,false,[],[]]);

  // Managers post to every kind of audience.
  ok((await cmd(101,post('Everyone notice'))).ok);
  ok((await cmd(101,post('Group A notice',to('group',GROUP_A)))).ok);
  ok((await cmd(101,post('Unit A1 notice',to('unit',UNIT_A1)))).ok);
  ok((await cmd(101,post('Hospitality notice',to('department',HOSPITALITY)))).ok);
  // A group leader posts to their own group and its units only, never publicly or to the TV.
  const leaderOwn=await cmd(103,post('Group B notice',to('group',GROUP_B)));ok(leaderOwn.ok);
  ok((await cmd(103,post('Unit B1 notice',to('unit',UNIT_B1)))).ok);
  await refused(()=>cmd(103,post('Not my group',to('group',GROUP_A))));
  await refused(()=>cmd(103,post('Not my unit',to('unit',UNIT_A1))));
  await refused(()=>cmd(103,post('Church wide')));
  await refused(()=>cmd(103,post('Department',to('department',HOSPITALITY))));
  await refused(()=>cmd(103,post('Public group',{...to('group',GROUP_B),public:true})),'22023');
  // A department manager is not an announcements poster (department posting is a later step, an-s04).
  await refused(()=>cmd(102,post('Department by its manager',to('department',HOSPITALITY))));
  // Public and TV are only for notices to everyone, even for a manager.
  await refused(()=>cmd(101,post('Public group',{...to('group',GROUP_A),public:true})),'22023');
  await refused(()=>cmd(101,post('TV unit',{...to('unit',UNIT_A1),onTv:true})),'22023');
  await refused(()=>cmd(101,post('Bad kind',{audience:{kind:'public',id:null}})),'22023');
  await refused(()=>cmd(101,post('No target',{audience:{kind:'group',id:null}})),'22023');

  // Every read checks placement, leadership and department membership.
  eq((await titles(107)).sort(),['Everyone notice','Group A notice','Hospitality notice','Unit A1 notice']);
  eq((await titles(105)).sort(),['Everyone notice','Group A notice','Unit A1 notice']);
  eq((await titles(109)).sort(),['Everyone notice','Group A notice']);
  eq((await titles(108)).sort(),['Everyone notice','Group B notice','Unit B1 notice']);
  eq((await titles(102)).sort(),['Everyone notice','Group A notice','Hospitality notice'],'a department manager reads their department');
  eq((await titles(103)).sort(),['Everyone notice','Group B notice','Hospitality notice','Unit B1 notice']);
  eq((await read(101)).items.length,6,'a manager sees every notice');
  const a1=(await read(107)).items.find(i=>i.title==='Unit A1 notice')!;
  eq([a1.audience.kind,a1.audience.id,a1.audience.name,a1.canRemove,a1.canPin],['unit',UNIT_A1,'Demo Unit A1',false,false]);

  // an-p04: the widget feed and the TV read only notices for everyone that carry their own switch.
  ok((await cmd(101,post('Public and TV',{public:true,onTv:true}))).ok);
  ok((await cmd(101,post('Public only',{public:true}))).ok);
  ok((await cmd(101,post('TV only',{onTv:true}))).ok);
  eq((await feed()).items.map(i=>i.title),['Public only','Public and TV']);
  eq((await tv()).items.map(i=>i.title),['TV only','Public and TV']);
  eq(Object.keys((await tv()).items[0]).sort(),['body','endsOn','id','link','postedAt','title'],'the TV list has the widget feed shape');
  // Even a hand-edited row cannot make a group notice public: the table refuses it.
  await assert.rejects(db.query(`update app_private.announcements set public=true where title='Group A notice'`));checks++;
  // Browsers cannot call the TV list.
  actor=107;await assert.rejects(call('select public.tv_announcements() v'));checks++;
  await assert.rejects(call('select public.tv_announcements() v',[],'anon'));checks++;

  // an-p05: a notice written ahead stays with its posters until its first day; pinned ones come first.
  const tomorrow=(await db.query<{d:string}>("select to_char(app_private.announcements_today()+1,'YYYY-MM-DD') d")).rows[0].d;
  const today=(await feed()).today;
  ok((await cmd(101,post('Next week',{startsOn:tomorrow,public:true,onTv:true}))).ok);
  await refused(()=>cmd(101,post('Ends before it starts',{startsOn:tomorrow,endsOn:today})),'22023');
  ok(!(await titles(107)).includes('Next week'));
  ok(!(await feed()).items.some(i=>i.title==='Next week'));
  ok(!(await tv()).items.some(i=>i.title==='Next week'));
  const ahead=(await read(101)).items.find(i=>i.title==='Next week')!;eq(ahead.startsOn,tomorrow);
  eq((await read(101)).items.at(-1)!.title,'Next week','notices written ahead are listed last for posters');
  const pin=(await read(101)).items.find(i=>i.title==='Public and TV')!;
  ok((await cmd(101,{op:'pin',id:pin.id,pinned:true})).ok);
  eq((await titles(107))[0],'Public and TV');eq((await feed()).items[0].title,'Public and TV');eq((await tv()).items[0].title,'Public and TV');
  ok((await cmd(101,{op:'pin',id:pin.id,pinned:false})).ok);
  eq((await feed()).items.map(i=>i.title),['Public only','Public and TV'],'unpinned notices fall back to newest first');
  await refused(()=>cmd(101,{op:'pin',id:pin.id,pinned:'yes'}),'22023');

  // A leader looks after their own notices only.
  const leaderItem=(await read(103)).items.find(i=>i.id===leaderOwn.id)!;eq([leaderItem.canRemove,leaderItem.canPin],[true,true]);
  ok((await cmd(103,{op:'pin',id:leaderOwn.id,pinned:true})).ok);
  eq((await titles(108))[0],'Group B notice');
  await refused(()=>cmd(103,{op:'remove',id:pin.id}));
  ok((await cmd(103,{op:'remove',id:leaderOwn.id})).ok);
  ok(!(await titles(108)).includes('Group B notice'));
  await refused(()=>cmd(107,{op:'pin',id:pin.id,pinned:true}));

  // an-p06: a notice for everyone with a held word stays off the widget feed and the TV until a manager
  // releases it. Members still read it; members-only notices are never held.
  const release=(as:number,input:Record<string,unknown>,requestId=randomUUID())=>{actor=as;return call<{ok:boolean;id:string}>('select public.announcements_release($1::jsonb) v',[JSON.stringify({requestId,op:'release',...input})]);};
  const rude=await cmd(101,post('Fictional shit notice',{public:true,onTv:true}));
  const inside=await cmd(101,post('Fictional shit members note'));
  ok(!(await feed()).items.some(i=>i.id===rude.id));ok(!(await tv()).items.some(i=>i.id===rude.id));
  ok((await titles(107)).includes('Fictional shit notice'),'members still read a held notice');
  let held=(await read(101)).items.find(i=>i.id===rude.id) as Item&{held:boolean};eq(held.held,true);
  eq(((await read(107)).items.find(i=>i.id===rude.id) as Item&{held:boolean}).held,false,'only managers and the author see the hold');
  eq(((await read(101)).items.find(i=>i.id===inside.id) as Item&{held:boolean}).held,false,'members-only notices are never held');
  await refused(()=>release(107,{id:rude.id}));
  await refused(()=>release(103,{id:rude.id}));
  const fixed=randomUUID();ok((await release(101,{id:rude.id},fixed)).ok);
  eq((await release(101,{id:rude.id},fixed)).id,rude.id,'a repeated release returns the same receipt');
  await refused(()=>release(101,{id:rude.id}),'P0002');
  ok((await feed()).items.some(i=>i.id===rude.id));ok((await tv()).items.some(i=>i.id===rude.id));
  // Turning a members-only notice public later (by any path) runs the check again.
  await db.query(`update app_private.announcements set public=true where id=$1`,[inside.id]);
  eq((await db.query<{r:string}>('select public_review r from app_private.announcements where id=$1',[inside.id])).rows[0].r,'held');
  ok(!(await feed()).items.some(i=>i.id===inside.id));
  await t.test('Got it: scopes, repeated receipts, revocation and aggregate privacy',async()=>{
   type AcknowledgmentItem=Item&{canAcknowledge:boolean;acknowledged:boolean;acknowledgmentCount?:number};
   const acknowledgmentItems=(as:number)=>{
    actor=as;
    return call<{today:string;items:AcknowledgmentItem[]}>('select public.announcements_acknowledgment_workspace() v');
   };
   const acknowledge=(as:number,id:string)=>{
    actor=as;
    return call<{ok:boolean;id:string}>('select public.announcements_acknowledge($1) v',[id]);
   };
   const target=await cmd(101,post('Attendance instructions',to('unit',UNIT_A1)));
   const groupTarget=await cmd(101,post('Group instructions',to('group',GROUP_B)));
   const memberItem=async(as:number)=>(await acknowledgmentItems(as)).items.find(i=>i.id===target.id);
   const inActivity=async(as:number)=>(await readAnnouncementActivity(async()=>({
    data:await acknowledgmentItems(as),error:null,
   }))).some(item=>item.announcementId===target.id);
   const first=await memberItem(107);
   eq([first?.canAcknowledge,first?.acknowledged,first?.acknowledgmentCount],[true,false,undefined]);
   ok(await inActivity(107),'Talk Activity links to the pending notice');
   const manager=await memberItem(101);
   eq([manager?.canAcknowledge,manager?.acknowledged,manager?.acknowledgmentCount],[true,false,0]);
   eq((await acknowledgmentItems(101)).items.map(i=>i.id),(await read(101)).items.map(i=>i.id),'workspace order stays the same');
   eq(await memberItem(108),undefined);
   await refused(()=>acknowledge(108,target.id),'P0002');
   await refused(()=>acknowledge(101,groupTarget.id),'P0002');
   await refused(()=>acknowledge(107,randomUUID()),'P0002');

   const upcoming=await cmd(101,post('Upcoming acknowledgment',{startsOn:tomorrow}));
   eq((await acknowledgmentItems(101)).items.find(i=>i.id===upcoming.id)?.canAcknowledge,false);
   await refused(()=>acknowledge(101,upcoming.id),'P0002');
   // An outside moderation hold does not block members from acknowledging an otherwise eligible notice.
   const heldNotice=await cmd(101,post('Fictional shit acknowledgment',{public:true,onTv:true}));
   ok((await acknowledge(107,heldNotice.id)).ok);
   ok(!(await feed()).items.some(i=>i.id===heldNotice.id));
   ok(!(await tv()).items.some(i=>i.id===heldNotice.id));

   eq(await acknowledge(107,target.id),{ok:true,id:target.id});
   eq(await inActivity(107),false,'the workspace acknowledgment clears the same notice from Talk Activity');
   ok(await inActivity(105),'the receipt leaves another member’s notice pending');
   await db.query("update app_private.announcement_acknowledgments set acknowledged_at='2026-12-01 00:00Z' where announcement_id=$1",[target.id]);
   eq(await acknowledge(107,target.id),{ok:true,id:target.id});
   eq((await db.query<{date:string}>(
    "select to_char(acknowledged_at at time zone 'UTC','YYYY-MM-DD') date from app_private.announcement_acknowledgments where announcement_id=$1",
    [target.id])).rows,[{date:'2026-12-01'}],'retry keeps the original timestamp and one row');
   eq(await acknowledge(105,target.id),{ok:true,id:target.id});
   const confirmed=await memberItem(107);
   eq([confirmed?.acknowledged,confirmed?.acknowledgmentCount],[true,undefined]);
   eq((await memberItem(101))?.acknowledgmentCount,2);
   eq((await memberItem(101))?.acknowledged,false,'one member cannot see another member’s acknowledgment flag');

   await db.exec(`insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');`);
   eq((await memberItem(104))?.acknowledgmentCount,2,'owner reads aggregate without a module grant');
   await refused(()=>acknowledge(104,target.id),'P0002');
   eq((await acknowledgmentItems(103)).items.find(i=>i.id===groupTarget.id)?.acknowledgmentCount,undefined);
   const authored=await cmd(103,post('Leader acknowledgment',to('group',GROUP_B)));
   eq((await acknowledgmentItems(103)).items.find(i=>i.id===authored.id)?.acknowledgmentCount,undefined);
   ok((await acknowledge(103,authored.id)).ok);

   await db.exec(`update public.member_placements set ended_at=now() where member_id='${mid(103)}' and ended_at is null;
    insert into public.member_placements(member_id,group_id,unit_id,started_at)
    values('${mid(103)}','${GROUP_A}','${UNIT_A1}',now());
    update app_private.role_assignments set ended_at=now() where member_id='${mid(103)}' and role_key='group_leader';`);
   const formerLeader=(await acknowledgmentItems(103)).items.find(i=>i.id===authored.id);
   eq([formerLeader?.canPin,formerLeader?.canAcknowledge,formerLeader?.acknowledged,formerLeader?.acknowledgmentCount],
    [true,false,false,undefined],'author visibility does not preserve audience eligibility or reveal counts');
   await refused(()=>acknowledge(103,authored.id),'P0002');


   // Moving a previously eligible member invalidates even a replay of a successful acknowledgment.
   await db.exec(`update public.member_placements set ended_at=now() where member_id='${mid(107)}' and ended_at is null;
    insert into public.member_placements(member_id,group_id,unit_id,started_at)
    values('${mid(107)}','${GROUP_B}','${UNIT_B1}',now());`);
   eq(await memberItem(107),undefined);
   await refused(()=>acknowledge(107,target.id),'P0002');
   eq((await memberItem(101))?.acknowledgmentCount,2,'the aggregate preserves valid prior receipts');

   await db.exec(`update app_private.module_access_grants set ended_at=clock_timestamp() where member_id='${mid(101)}'
    and module_id=(select id from app_private.app_modules where module_key='announcements');`);
   eq((await memberItem(101))?.acknowledgmentCount,undefined);
   await db.exec(`update app_private.account_links set enabled=false where member_id='${mid(105)}';`);
   await refused(()=>acknowledge(105,target.id));
   await refused(()=>acknowledgmentItems(105));

   const expired=await cmd(104,post('Expired acknowledgment'));
   await db.query("update app_private.announcements set ends_on=app_private.announcements_today()-1 where id=$1",[expired.id]);
   await refused(()=>acknowledge(108,expired.id),'P0002');
   ok((await cmd(104,{op:'remove',id:target.id})).ok);
   eq(await memberItem(104),undefined);
   await refused(()=>acknowledge(101,target.id),'P0002');

   const both=await cmd(104,post('Visible outside',{public:true,onTv:true}));
   ok((await acknowledge(108,both.id)).ok);
   for(const outside of [await feed(),await tv()]){
    ok(!outside.items.some(i=>i.id===authored.id||i.id===groupTarget.id||i.id===target.id));
    eq(Object.keys(outside.items.find(i=>i.id===both.id)!).sort(),['body','endsOn','id','link','postedAt','title']);
   }
   actor=108;
   for(const role of ['authenticated','anon','service_role']){
    await refused(()=>call('select count(*) v from app_private.announcement_acknowledgments',[],role));
   }
   for(const role of ['anon','service_role']){
    await refused(()=>call('select public.announcements_acknowledge($1) v',[both.id],role));
    await refused(()=>call('select public.announcements_acknowledgment_workspace() v',[],role));
   }
  });
  console.log(`announcements audience checks: ${checks}`);
 }finally{await db.close();}
});
