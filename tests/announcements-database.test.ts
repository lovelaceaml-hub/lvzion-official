import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Focused Announcements checks on the real migrations with the fictional seed only.
// Never connects to Supabase or any hosted service.
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
type Item={id:string;title:string;body:string|null;link:string|null;public:boolean;endsOn:string|null;canRemove:boolean};
type Workspace={today:string;canPost:boolean;items:Item[]};
type Feed={today:string;items:Record<string,unknown>[]};

test('Announcements database: members read, managers post and remove, public feed shows only public current ones',async()=>{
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
 const cmd=(as:number,input:Record<string,unknown>,requestId=randomUUID())=>{actor=as;return call<{ok:boolean;id:string}>('select public.announcements_command($1::jsonb) v',[JSON.stringify({requestId,...input})]);};
 const feed=()=>call<Feed>('select public.public_announcements() v',[],'service_role');
 const denied=async(fn:()=>Promise<unknown>,code='42501')=>{await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code);checks++;};
 const post=(extra:Record<string,unknown>={})=>({op:'post',title:'Choir practice moved',body:null,link:null,public:true,endsOn:null,...extra});
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  eq(Number((await db.query<{n:number}>('select count(*) n from app_private.announcements')).rows[0].n),0,'nothing seeded');
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'an-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,103)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,103)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'an_'||n from generate_series(101,103)n;
   insert into app_private.module_access_grants(member_id,module_id,permission,reason)
    values('${mid(101)}',(select id from app_private.app_modules where module_key='announcements'),'manager','Fictional announcements manager');`);

  // Signed-out callers and the browser roles cannot read the public feed function directly.
  actor=0;await assert.rejects(db.query('select public.announcements_workspace()'));checks++;
  await assert.rejects(call('select public.public_announcements() v',[],'anon'));checks++;
  await assert.rejects(call('select public.public_announcements() v'));checks++;

  // Every signed-in member reads; only a manager posts.
  let w=await read(102);eq(w.canPost,false);eq(w.items,[]);
  w=await read(101);eq(w.canPost,true);
  await denied(()=>cmd(102,post()));

  const today=(await feed()).today;
  const yesterday=(await db.query<{d:string}>("select to_char(app_private.announcements_today()-1,'YYYY-MM-DD') d")).rows[0].d;
  const first=await cmd(101,post({body:'Practice is at 6 PM this week.',link:'https://lvz.app/modules/announcements'}));ok(first.ok);
  const fixed=randomUUID(),again=await cmd(101,post({title:'Members only note',public:false,endsOn:today}),fixed);
  eq(await cmd(101,post({title:'Members only note',public:false,endsOn:today}),fixed),again,'a repeated request returns the same receipt');
  // A last day in the past is refused; an older notice that has passed its last day is hidden.
  await denied(()=>cmd(101,post({title:'Past notice',endsOn:yesterday})),'22023');
  await db.query(`insert into app_private.announcements(title,public,ends_on,author_id) values('Past notice',true,$1::date,'${mid(101)}')`,[yesterday]);

  // Bad input is refused by the database too.
  await assert.rejects(cmd(101,post({title:'   '})));checks++;
  await assert.rejects(cmd(101,post({link:'http://example.invalid'})));checks++;
  await denied(()=>cmd(101,{op:'post',title:'x',public:'yes'}),'22023');
  await denied(()=>cmd(101,{op:'archive'}),'22023');

  // Members see current ones, newest first; expired ones are gone.
  w=await read(103);
  eq(w.items.map(i=>i.title),['Members only note','Choir practice moved']);
  eq(w.items.every(i=>!i.canRemove),true);
  // The public feed shows only public current ones, with no author detail.
  let f=await feed();
  eq(f.items.map(i=>i.title),['Choir practice moved']);
  eq(Object.keys(f.items[0]).sort(),['body','endsOn','id','link','postedAt','title']);

  // Removing: managers only, once.
  await denied(()=>cmd(102,{op:'remove',id:first.id}));
  ok((await cmd(101,{op:'remove',id:first.id})).ok);
  await denied(()=>cmd(101,{op:'remove',id:first.id}),'P0002');
  f=await feed();eq(f.items,[]);
  eq((await read(103)).items.map(i=>i.title),['Members only note']);
  console.log(`announcements database checks: ${checks}`);
 }finally{await db.close();}
});
