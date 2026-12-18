import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
// Disposable embedded PostgreSQL with fictional people (supabase/seed/fictional_members.sql). No hosted project.
const member=(n:number)=>`44444444-4444-4444-8444-${String(n).padStart(12,'0')}`;
const moduleId='eeeeeeee-eeee-4eee-8eee-000000000001';
const USHERS='66666666-6666-4666-8666-000000000001',TEACHERS='66666666-6666-4666-8666-000000000002';
const S1='dddddddd-dddd-4ddd-8ddd-000000000001',S2='dddddddd-dddd-4ddd-8ddd-000000000002';
type Card={card:'cover';serviceId:string;dutyId:string;duty:string;department:string;state:string;offered:boolean;canOffer:boolean}
 |{card:'week';weekStart:string;department:string;services:{serviceId:string;places:number;open:number;mine:string[]}[]};
type Msg={id:string;kind:string;body:string|null;authorId:string|null;card:Card|null;canRemove:boolean;canEdit:boolean};
type Space={space:{id:string;kind:string;name:string;leader:boolean;who:string;department:{key:string;weekly:boolean;next:{serviceId:string;open:number}|null}|null};messages:Msg[]};

test('Talk department spaces: who reads them, live cover cards, the weekly post and its switch',async()=>{
 const db=new PGlite();let checks=0;
 const ok=(v:unknown,msg?:string)=>{assert(v,msg);checks++;};
 const eq=(a:unknown,b:unknown,msg?:string)=>{assert.deepEqual(a,b,msg);checks++;};
 const denied=async(fn:()=>Promise<unknown>,code='42501')=>{await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code);checks++;};
 let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[]):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const talk=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean;id:string}>('select public.talk_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 const cover=(as:number,c:Record<string,unknown>)=>{actor=as;return call('select public.worship_cover_command($1::jsonb) v',[JSON.stringify(c)]);};
 const inbox=async(as:number)=>{actor=as;return (await call<{spaces:{id:string;kind:string;name:string;groupId:string|null;leader:boolean;unread:number}[]}>('select public.talk_inbox(null) v')).spaces;};
 const space=(as:number,id:string)=>{actor=as;return call<Space>('select public.talk_space($1::uuid,null) v',[id]);};
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!skip.test(p)).sort();
  ok(all.includes('20261219090000_talk_departments.sql'),'migration present');
  for(const p of ['supabase/tests/bootstrap.sql',...all.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(p,'utf8'));}catch(e){throw Error(p+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk_'||n from generate_series(101,109)n;
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at) values('${moduleId}','worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day');
   insert into app_private.module_access_grants(member_id,module_id,permission,granted_at,reason) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'${moduleId}',case when n=107 then 'manager' else 'viewer' end,now()-interval '1 day','Disposable fictional test grant' from generate_series(101,109) n;
   update app_private.worship_departments set department_id='${USHERS}' where department_key='Usher Brothers';
   update app_private.worship_departments set department_id='${TEACHERS}',separate=true where department_key='Children''s Teachers';
   delete from public.department_memberships;
   insert into public.department_memberships(member_id,department_id,started_at) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'${USHERS}',now()-interval '1 day' from unnest(array[101,102,109]) n;
   insert into public.department_memberships(member_id,department_id,started_at) values('${member(104)}','${TEACHERS}',now()-interval '1 day');
   insert into app_private.worship_qualifications(member_id,duty_id) select m,d from unnest(array['${member(101)}','${member(102)}','${member(109)}']::uuid[]) m cross join unnest(array['usher_1','usher_2']) d;
   insert into app_private.role_assignments(member_id,role_key,department_id,appointed_at) values('${member(107)}','department_manager','${USHERS}',now()-interval '1 day');
   insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status) values
    ('${S1}','Third Day','Evening',now()+interval '3 days',now()+interval '3 days 2 hours','published'),
    ('${S2}','Sabbath Day','Morning',now()+interval '4 days',now()+interval '4 days 2 hours','published');
   insert into app_private.worship_assignments(service_id,duty_id,member_id) values('${S1}','usher_1','${member(101)}'),('${S2}','usher_1','${member(109)}');`);
  const spaceOf=async(key:string)=>(await db.query<{id:string}>(`select id from app_private.talk_spaces where kind='department' and department_key=$1`,[key])).rows[0].id;

  // One space per department, made by the migration and for a new department.
  eq(Number((await db.query<{n:number}>(`select count(*)::int n from app_private.talk_spaces where kind='department'`)).rows[0].n),
   Number((await db.query<{n:number}>(`select count(*)::int n from app_private.worship_departments`)).rows[0].n),'a space for every department');
  await db.exec(`insert into app_private.worship_departments(department_key,label,sort_order) values('Fictional Choir','Fictional Choir',40)`);
  ok(await spaceOf('Fictional Choir'),'a new department gets its space');
  const ushers=await spaceOf('Usher Brothers'),teachers=await spaceOf("Children's Teachers");

  // Who reads: members of the department and its leaders, with Worship Duty access. Nobody else.
  const kinds=async(n:number)=>(await inbox(n)).filter(s=>s.kind==='department').map(s=>s.name);
  eq(await kinds(101),['Usher Brothers'],'a member sees their department');
  eq(await kinds(104),['Children\'s Teachers']);
  eq(await kinds(103),[],'not in a department');
  eq(await kinds(107),['Usher Brothers'],'the department leader');
  ok((await inbox(107)).find(s=>s.id===ushers)?.leader,'and looks after it');
  ok((await inbox(101)).find(s=>s.id===ushers)?.groupId===null,'no group');
  await denied(()=>space(103,ushers));
  await denied(()=>space(101,teachers));
  const sp=await space(102,ushers);
  eq(sp.space.kind,'department');
  eq(sp.space.who,'Members of this department and its leaders can read this.');
  eq(sp.space.department?.weekly,true);
  eq(sp.space.department?.next?.serviceId,S1,'the next service at the top');
  eq(sp.space.department?.next?.open,2,'usher_2 and lobby security are open');
  // Leaving the department closes it.
  await db.exec(`update public.department_memberships set ended_at=now() where member_id='${member(109)}'`);
  await denied(()=>space(109,ushers));
  await db.exec(`update public.department_memberships set ended_at=null where member_id='${member(109)}'`);
  // Members can talk there like anywhere else.
  await talk(102,{op:'message.post',spaceId:ushers,body:'Fictional: who has the keys?',fileIds:[],pinned:false});
  ok((await space(109,ushers)).messages.some(m=>m.body==='Fictional: who has the keys?'));

  // Cover card: "I can't make it" with cover open posts it; it never names who asked off.
  const version=Number((await db.query<{v:number}>(`select version v from app_private.worship_services where id='${S1}'`)).rows[0].v);
  await cover(101,{op:'ask',serviceId:S1,dutyId:'usher_1',expectedVersion:version,cover:true,reason:'travel'});
  const cards=async(as:number)=>(await space(as,ushers)).messages.filter(m=>m.kind==='card');
  let c=(await cards(102))[0];
  ok(c,'a card was posted');
  eq([c.authorId,c.body,c.canEdit],[null,null,false],'no writer, no text');
  ok(!JSON.stringify(c).includes(member(101))&&!JSON.stringify(c).toLowerCase().includes('travel'),'never who or why');
  eq(c.card&&{...c.card,serviceId:undefined},{card:'cover',serviceId:undefined,dutyId:'usher_1',duty:'Usher #1',department:'Usher Brothers',worship:'Third Day',period:'Evening',
   startsAt:(c.card as unknown as {startsAt:string}).startsAt,state:'open',offered:false,canOffer:true});
  eq((await cards(101))[0].card&&(await cards(101))[0].card!.card==='cover'&&((await cards(101))[0].card as {canOffer:boolean}).canOffer,false,'not the member on it');
  eq(((await cards(107))[0].card as {canOffer:boolean}).canOffer,false,'a leader who is not trained');
  ok((await cards(107))[0].canRemove,'leaders can remove a card');
  ok(!(await cards(102))[0].canRemove);
  // I can cover runs Worship Duty's own offer under the member's own access; the card shows it live.
  await cover(102,{op:'offer',serviceId:S1,dutyId:'usher_1'});
  c=(await cards(102))[0];
  eq([(c.card as {offered:boolean}).offered,(c.card as {state:string}).state],[true,'open']);
  eq(((await cards(109))[0].card as {offered:boolean}).offered,false,'offers are the reader\'s own');
  // Opening it again (the same duty) moves the card down instead of adding a second.
  await db.exec(`update app_private.worship_cover_requests set cover_open=false`);
  await db.exec(`update app_private.worship_cover_requests set cover_open=true`);
  eq((await cards(102)).length,1,'one live card per duty');
  // The leader settles the duty another way: the card says so.
  await db.exec(`update app_private.worship_requests set status='closed',resolved_at=now() where service_id='${S1}' and duty_id='usher_1'`);
  c=(await cards(102))[0];
  eq([(c.card as {state:string}).state,(c.card as {canOffer:boolean}).canOffer],['filled',false]);
  // Removing the card clears its row.
  await talk(107,{op:'message.remove',messageId:c.id});
  eq(Number((await db.query<{n:number}>(`select count(*)::int n from app_private.talk_cards`)).rows[0].n),0);
  // A card can't be edited, forwarded or pinned.
  await db.exec(`update app_private.worship_requests set status='pending',resolved_at=null where service_id='${S1}' and duty_id='usher_1'`);
  await db.exec(`update app_private.worship_cover_requests set cover_open=false`);
  await db.exec(`update app_private.worship_cover_requests set cover_open=true`);
  c=(await cards(102))[0];
  await denied(()=>talk(107,{op:'message.edit',messageId:c.id,body:'x'}));
  await denied(()=>talk(102,{op:'message.forward',messageId:c.id,spaceId:ushers}));
  await denied(()=>talk(107,{op:'message.pin',messageId:c.id,pinned:true}));
  // Unread counts include cards.
  ok(((await inbox(109)).find(s=>s.id===ushers)?.unread??0)>=1,'cards count as new');

  // The cap: at most 30 cards a day in a space.
  for(let i=0;i<40;i++)await db.query(`select app_private.talk_post_card($1,'week',null,null,current_date+$2::int)`,[ushers,i+1]);
  eq(Number((await db.query<{n:number}>(`select count(*)::int n from app_private.talk_cards where space_id=$1`,[ushers])).rows[0].n),30,'30 a day');
  await db.exec(`delete from app_private.talk_cards where card='week'`);

  // The weekly post: Sunday from 7 AM Las Vegas time, one a week, only with services, switched by leaders.
  const sunday=(hour:number)=>{const d=new Date();d.setUTCDate(d.getUTCDate()+((7-d.getUTCDay())%7));return `${d.toISOString().slice(0,10)} ${String(hour).padStart(2,'0')}:00 America/Los_Angeles`;};
  const weeks=(at:string)=>db.query<{n:number}>(`select app_private.talk_post_weeks($1::timestamptz) n`,[at]).then(r=>r.rows[0].n);
  await db.exec(`update app_private.worship_services set begins_at=('${sunday(7).slice(0,10)}'::date+2)::timestamp at time zone 'America/Los_Angeles'+interval '19 hours',ends_at=('${sunday(7).slice(0,10)}'::date+2)::timestamp at time zone 'America/Los_Angeles'+interval '21 hours' where id='${S1}'`);
  await db.exec(`update app_private.worship_services set begins_at=('${sunday(7).slice(0,10)}'::date+6)::timestamp at time zone 'America/Los_Angeles'+interval '10 hours',ends_at=('${sunday(7).slice(0,10)}'::date+6)::timestamp at time zone 'America/Los_Angeles'+interval '12 hours' where id='${S2}'`);
  eq(await weeks(sunday(6)),0,'not before 7 AM');
  const mon=new Date(Date.parse(sunday(7).slice(0,10)+'T12:00:00Z')+86400e3).toISOString().slice(0,10);
  eq(await weeks(`${mon} 09:00 America/Los_Angeles`),0,'not on Monday');
  await talk(107,{op:'department.weekly',spaceId:ushers,on:false});
  eq((await space(101,ushers)).space.department?.weekly,false);
  ok(await weeks(sunday(7))>0,'other departments get theirs');
  ok(!(await cards(109)).some(m=>m.card?.card==='week'),'switched off here');
  await denied(()=>talk(101,{op:'department.weekly',spaceId:ushers,on:true}),'42501');
  await denied(()=>talk(107,{op:'department.weekly',spaceId:teachers,on:true}),'42501');
  await talk(107,{op:'department.weekly',spaceId:ushers,on:true});
  eq(await weeks(sunday(7)),1,'switched back on: this department only, the others already have it');
  eq(await weeks(sunday(9)),0,'once a week');
  const w=(await cards(109)).find(m=>m.card?.card==='week')!.card as Extract<Card,{card:'week'}>;
  eq(w.weekStart,sunday(7).slice(0,10));
  eq(w.services.map(s=>[s.serviceId,s.places,s.mine]),[[S1,3,[]],[S2,3,['Usher #1']]],'the week, with the reader\'s own duties');
  ok(w.services.every(s=>s.open>=1),'open places');
  // A service edit invalidates only matching private department topics and leaves existing card IDs intact.
  const choir=await spaceOf('Fictional Choir');
  const listeners=async(as:number,id:string)=>{actor=as;return call<boolean>('select public.talk_can_listen($1) v',['talk:'+id]);};
  eq(await listeners(109,ushers),true);
  eq(await listeners(104,ushers),false,'a different department cannot listen');
  eq(await listeners(109,teachers),false,'an usher cannot listen to teachers');
  const relevantSignals=async()=> (await db.query<{topic:string;event:string;payload:{space:string};private:boolean}>(`
   select topic,event,payload,private from realtime.messages where topic in ($1,$2)
   or topic in (select 'talk:'||id from app_private.talk_spaces where kind<>'department')`,
   ['talk:'+ushers,'talk:'+choir])).rows;
  const serviceSignal={topic:'talk:'+ushers,event:'changed',payload:{space:ushers},private:true};
  const ids=(await cards(109)).map(m=>m.id).sort();
  await db.exec(`delete from realtime.messages;
   update app_private.worship_services set begins_at=begins_at+interval '8 days',ends_at=ends_at+interval '8 days' where id='${S1}'`);
  eq(await relevantSignals(),[serviceSignal],'moving sends a single private signal and skips unrelated rooms');
  eq((await space(109,ushers)).space.department?.next?.serviceId,S2);
  eq(((await cards(109)).find(m=>m.card?.card==='week')!.card as Extract<Card,{card:'week'}>).services.map(s=>s.serviceId),[S2]);
  await db.exec(`delete from realtime.messages; update app_private.worship_services set version=version+1 where id='${S1}'`);
  eq(await relevantSignals(),[],'a version-only update is quiet');
  await db.exec(`delete from realtime.messages; update app_private.worship_services set status='cancelled' where id='${S1}'`);
  eq(await relevantSignals(),[serviceSignal],'cancellation signals the department losing the service');
  eq((await cards(109)).map(m=>m.id).sort(),ids,'signals do not create additional cards');
  const cancelled=(await cards(109)).find(m=>m.card?.card==='cover')!.card as Extract<Card,{card:'cover'}>;
  eq([cancelled.state,(cancelled as {canOffer?:boolean}).canOffer],['gone',false]);
  await denied(()=>cover(109,{op:'offer',serviceId:S1,dutyId:'usher_1'}),'40001');
  await db.exec(`update public.department_memberships set ended_at=now() where member_id='${member(109)}'`);
  eq(await listeners(109,ushers),false,'ended membership cannot rejoin');
  await denied(()=>space(109,ushers));
  await db.exec(`update public.department_memberships set ended_at=null where member_id='${member(109)}'`);

  // Every service of that week cancelled: the card says so instead of showing an empty row.
  await db.exec(`update app_private.worship_services set status='cancelled'`);
  eq(((await cards(109)).find(m=>m.card?.card==='week')!.card as Extract<Card,{card:'week'}>).services,[],'no phantom service');

  // Nothing here is reachable from the browser directly.
  for(const f of ['talk_post_card(uuid,text,uuid,text,date)','talk_post_weeks(timestamptz)','talk_card_json(app_private.talk_messages,uuid)','talk_department_json(app_private.talk_spaces)'])
   await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query(`select has_function_privilege('authenticated','app_private.${f}','execute') or (1/0)::boolean`);}),'22012');
  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query('select * from app_private.talk_cards');}));
  console.log(`talk departments database checks: ${checks}`);
 }finally{await db.close();}
});
