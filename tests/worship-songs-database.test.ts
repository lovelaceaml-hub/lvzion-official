import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
// Disposable embedded PostgreSQL with fictional people and made-up songs. No hosted project, no real lyrics.
const member=(n:number)=>`44444444-4444-4444-8444-${String(n).padStart(12,'0')}`;
const user=(n:number)=>`99999999-9999-4999-8999-${String(n).padStart(12,'0')}`;
const session=(n:number)=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const moduleId='eeeeeeee-eeee-4eee-8eee-000000000001';
const PAST='dddddddd-dddd-4ddd-8ddd-000000000001',SOON='dddddddd-dddd-4ddd-8ddd-000000000002',NOW='dddddddd-dddd-4ddd-8ddd-000000000003';
type Book={canEdit:boolean;lyrics:number;songs:{id:string;key:string;code:string;title:string;category:string|null;times:number;last:string|null}[]};
type Ingest={ok:true;setlistId:string;created:boolean;date:string;songs:string[];historyAdded:string[];historyRows:number;stats:{songKey:string;timesSung:number;lastSung:string}[]};
const denied=async(fn:()=>Promise<unknown>,code:string)=>{await assert.rejects(fn,(e:{code?:string})=>{assert.equal(e.code,code,String(e));return true;});};
const SONGS=[
 {id:'001',number:'001',category:'Festival',title:'Fictional Song One',durationSec:120},
 {id:'002',number:'002',category:'Faith',title:'Fictional Song Two',durationSec:150},
 {id:'003',number:'003',category:'Faith',title:'Fictional Song Three',durationSec:200},
 {id:'appx-2',number:'Appx. 2',category:'Glory',title:'Fictional Appendix Song',durationSec:170},
];

test('Songs: the book, history once per service, private lyrics and the Signal tool path',async t=>{
 const db=new PGlite();
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!skip.test(p)).sort();
  for(const p of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(p,'utf8'));}catch(e){throw new Error(p+': '+(e instanceof Error?e.message:String(e)));}
  }
  // 101 presided a service two days ago. 102 is a song editor. 103 is an ordinary member.
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo-'||n||'@example.invalid',now() from generate_series(101,103) n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,103) n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo_'||n from generate_series(101,103) n;
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at) values('${moduleId}','worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day');
   insert into app_private.module_access_grants(member_id,module_id,permission,granted_at,reason) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'${moduleId}','viewer',now()-interval '1 day','Disposable fictional test grant' from generate_series(101,103) n;
   insert into app_private.worship_song_editor_grants(member_id,granted_by,reason,granted_at) values('${member(102)}','${member(102)}','Fictional song editor for the test',now()-interval '1 day');
   insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status) values
    ('${PAST}','Passover','Morning',now()-interval '2 days',now()-interval '2 days'+interval '2 hours','published'),
    ('${NOW}','Sabbath Day','Evening',now()-interval '1 hour',now()+interval '1 hour','published'),
    ('${SOON}','Sabbath Day','Morning',now()+interval '3 days',now()+interval '3 days 2 hours','published');
  `);
  const admin=()=>db.exec('reset role');
  const as=async(n:number)=>{await admin();await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user(n),JSON.stringify({sub:user(n),session_id:session(n)})]);await db.exec('set role authenticated');};
  const server=async()=>{await admin();await db.exec('set role service_role');};
  const one=async<T>(text:string,args:unknown[]=[])=>(await db.query<{v:T}>(text,args)).rows[0].v;
  const book=()=>one<Book>('select public.worship_song_book() v');
  const ingest=(p:Record<string,unknown>)=>one<Ingest>('select public.worship_song_ingest($1::jsonb) v',[JSON.stringify(p)]);
  const command=(c:Record<string,unknown>)=>one<{ok:boolean;songs:string[]}>('select public.worship_song_command($1::jsonb) v',[JSON.stringify(c)]);
  await admin();
  const pastDay=await one<string>(`select ((begins_at at time zone 'America/Los_Angeles')::date)::text v from app_private.worship_services where id='${PAST}'`);
  const nowDay=await one<string>(`select ((begins_at at time zone 'America/Los_Angeles')::date)::text v from app_private.worship_services where id='${NOW}'`);
  const pastKey=pastDay+'_morning';
  const signal=(songs:string[],extra:Record<string,unknown>={})=>({setlistId:pastKey,date:pastDay,serviceLabel:'Morning',worshipType:'Sabbath Day',songs,sender:'Fictional Sender',markedAt:Date.now(),messageId:'fictional-1',...extra});

  await t.test('the catalog is loaded by the server only, by key, never deleting',async()=>{
   await as(102);await denied(()=>one('select public.worship_song_catalog_load($1::jsonb) v',[JSON.stringify({songs:SONGS})]),'42501');
   await server();
   assert.deepEqual(await one('select public.worship_song_catalog_load($1::jsonb) v',[JSON.stringify({songs:SONGS})]),{added:4,updated:0,unchanged:0,titlesKept:[],total:4});
   assert.deepEqual(await one('select public.worship_song_catalog_load($1::jsonb) v',[JSON.stringify({songs:[{...SONGS[1],durationSec:151}]})]),{added:0,updated:1,unchanged:0,titlesKept:[],total:4});
   await denied(()=>one('select public.worship_song_catalog_load($1::jsonb) v',[JSON.stringify({songs:[{id:'Bad Key',number:'9',title:'x',durationSec:5}]})]),'22023');
   const catalog=await one<{songs:{id:string;number:string}[]}>('select public.worship_song_catalog() v');
   assert.deepEqual(catalog.songs.map(s=>s.id),['001','002','003','appx-2']);
  });
  await admin();
  const id=(key:string)=>one<string>('select id::text v from app_private.worship_songs where song_key=$1',[key]);
  // The presider seat is placed directly (its department rules are tested elsewhere).
  await db.exec(`
   set session_replication_role=replica;
   insert into app_private.worship_assignments(service_id,duty_id,member_id) values('${PAST}','presider','${member(101)}');
   set session_replication_role=origin;
   insert into app_private.worship_programs(service_id,status,version) values('${PAST}','confirmed',1),('${NOW}','confirmed',1);
   insert into app_private.worship_program_items(service_id,section,position,song_id) values
    ('${PAST}','preparation',1,'${await id('001')}'),('${PAST}','glory',1,'${await id('002')}'),('${NOW}','preparation',1,'${await id('003')}');
  `);

  await t.test('presiders and song editors read the book; a confirmed plan counts from 3 hours after the start',async()=>{
   await as(103);await denied(()=>book(),'42501');
   await as(101);let b=await book();
   assert.equal(b.canEdit,false);
   const times=Object.fromEntries(b.songs.map(s=>[s.key,s.times]));
   assert.deepEqual(times,{'001':1,'002':1,'003':0,'appx-2':0},'the service that started an hour ago does not count yet');
   assert.equal(b.songs.find(s=>s.key==='001')!.last,pastDay);
   await as(102);b=await book();assert.equal(b.canEdit,true);
  });

  await t.test('Signal adds songs once per service, keeps the plan, and replays answer success',async()=>{
   await as(101);await denied(()=>ingest(signal(['001'])),'42501');
   await server();
   let r=await ingest(signal(['001','appx-2']));
   assert.equal(r.created,true);assert.equal(r.setlistId,pastKey);
   assert.deepEqual(r.historyAdded,['appx-2'],'001 already counted from the plan');
   assert.deepEqual(r.songs,['001','002','appx-2'],'the plan first, then what Signal added');
   assert.equal(r.historyRows,3);
   assert.deepEqual(r.stats.map(s=>[s.songKey,s.timesSung]),[['001',1],['002',1],['appx-2',1]]);
   r=await ingest(signal(['appx-2'],{messageId:'fictional-2'}));
   assert.equal(r.created,false);assert.deepEqual(r.historyAdded,[]);
   await denied(()=>ingest(signal(['001'],{setlistId:pastDay+'_evening'})),'22023');
   await denied(()=>ingest(signal(['001'],{date:'2001-01-01',setlistId:'2001-01-01_morning'})),'22023');
   await denied(()=>ingest(signal(['NOT A KEY'])),'22023');
   await denied(()=>ingest(signal([])),'22023');
   await denied(()=>ingest({...signal(['001']),extra:true}),'22023');
   await admin();
   assert.equal(await one<string>(`select worship_type v from app_private.worship_setlists where setlist_key='${pastKey}'`),'Passover','a planned feast stays a feast');
   await server();
   const counts=await one<{setlists:number;signalSetlists:number;historyRows:number;latestSignalSetlistId:string}>('select public.worship_song_ingest_counts() v');
   assert.equal(counts.signalSetlists,1);assert.equal(counts.latestSignalSetlistId,pastKey);
  });

  await t.test('history is per song, newest first, without who posted',async()=>{
   await as(101);
   const h=await one<{entries:{setlist:string;date:string;label:string;worship:string;source:string}[]}>('select public.worship_song_history($1) v',['appx-2']);
   assert.deepEqual(h.entries.map(e=>[e.setlist,e.source,e.worship]),[[pastKey,'signal','Passover']]);
   const list=await one<{setlists:{key:string;songs:string[];sources:string[]}[]}>('select public.worship_setlist_history($1::date,$2::date) v',[pastDay,nowDay]);
   assert.deepEqual(list.setlists.map(s=>[s.key,s.songs]),[[pastKey,['001','002','appx-2']]]);
   assert.ok(!JSON.stringify(list).includes('Fictional Sender'),'the sender name never reaches a member');
   await denied(()=>one('select public.worship_setlist_history($1::date,$2::date) v',[pastDay,'2099-01-01']),'22023');
  });

  await t.test('song editors record and correct a service that stands alone; a plan is changed in the plan',async()=>{
   await as(101);await denied(()=>command({op:'record',date:pastDay,label:'Evening',worship:'Sabbath Day',songs:['003']}),'42501');
   await as(102);
   const r=await command({op:'record',date:pastDay,label:'Evening',worship:'Sabbath Day',songs:['003','003']});
   assert.deepEqual(r.songs,['003']);
   await denied(()=>command({op:'record',date:pastDay,label:'Evening',worship:'Sabbath Day',songs:['999']}),'23514');
   await denied(()=>command({op:'record',date:'2099-01-01',label:'Evening',worship:'Sabbath Day',songs:['003']}),'22023');
   assert.equal((await book()).songs.find(s=>s.key==='003')!.times,1);
   await denied(()=>command({op:'remove',setlist:pastKey,song:'002'}),'23514');
   await command({op:'remove',setlist:pastDay+'_evening',song:'003'});
   assert.equal((await book()).songs.find(s=>s.key==='003')!.times,0);
   await admin();assert.equal(await one<number>("select count(*)::int v from app_private.worship_audit where operation like 'songs.%'"),2);
  });

  await t.test('lyrics are loaded by the server and read only by presiders, song editors and the owner',async()=>{
   await server();
   const loaded=await one<{received:number;stored:number}>('select public.worship_song_lyrics_load($1::jsonb) v',[JSON.stringify({lyrics:[{id:'001',body:'A made up line about morning light\nand a second made up line'},{id:'appx-2',body:'Another invented verse'}]})]);
   assert.equal(loaded.stored,2);
   await as(103);await denied(()=>one('select public.worship_lyrics_search($1) v',['morning light']),'42501');
   await as(101);
   const found=await one<{matches:{key:string;line:string}[]}>('select public.worship_lyrics_search($1) v',['MORNING   light']);
   assert.deepEqual(found.matches.map(m=>m.key),['001']);
   assert.ok(found.matches[0].line.includes('morning light'));
   await denied(()=>one('select public.worship_lyrics_search($1) v',['ab']),'22023');
   assert.equal((await one<{body:string}>('select public.worship_lyrics($1) v',['appx-2'])).body,'Another invented verse');
   assert.equal((await book()).lyrics,2);
  });

  await t.test('private tables stay closed to members and to the server key',async()=>{
   for(const who of [()=>as(102),server]){
    await who();
    for(const table of ['worship_song_lyrics','worship_setlists','worship_setlist_songs','worship_song_ingest_log'])await denied(()=>db.query('select * from app_private.'+table),'42501');
   }
  });
 }finally{await db.close();}
});
