#!/usr/bin/env node
// Talk load check (plan step tk-p04, pl-09): 300 made-up members in one group, on the real migrations in PGlite.
// FICTIONAL DATA ONLY. Never connects to Supabase or any hosted service. Not part of npm test: run it on its own with
//   node scripts/talk-load-check.mjs [members]
// It measures what the database does for live updates: the Realtime join check for every member, a burst of posts
// and reactions with their text free signals, and the reload every open page makes after a signal. PGlite runs
// Postgres single threaded in WebAssembly, so its times are an upper bound for the hosted database.
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

const N=Number(process.argv[2]??300);
const groupA='22222222-2222-4222-8222-000000000001';
const units=['33333333-3333-4333-8333-000000000001','33333333-3333-4333-8333-000000000002'];
const pad=n=>String(n).padStart(12,'0');
const member=n=>'44444444-4444-4444-8444-'+pad(n),user=n=>'99999999-9999-4999-8999-'+pad(n),session=n=>'aaaaaaaa-aaaa-4aaa-8aaa-'+pad(n);
const stats=list=>{const s=[...list].sort((a,b)=>a-b),at=q=>s[Math.min(s.length-1,Math.floor(q*s.length))];
 return {n:s.length,p50:+at(0.5).toFixed(2),p95:+at(0.95).toFixed(2),max:+s.at(-1).toFixed(2),total:+s.reduce((a,b)=>a+b,0).toFixed(0)};};

const db=new PGlite();
try{
 const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
 for(const path of ['supabase/tests/bootstrap.sql',...all.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql'])
  await db.exec(await readFile(path,'utf8'));
 // Made-up members 1001..1000+N, all in Demo Group A, half in each unit.
 const ids=Array.from({length:N},(_,i)=>1001+i);
 await db.exec(`
  insert into public.members(id,display_name,status) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'Load Member '||n,'active' from generate_series(1001,${1000+N}) n;
  insert into public.member_placements(id,member_id,group_id,unit_id,started_at)
   select gen_random_uuid(),('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'${groupA}',
    (case when n%2=0 then '${units[0]}' else '${units[1]}' end)::uuid,now()-interval '10 days' from generate_series(1001,${1000+N}) n;
  insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'load-'||n||'@example.invalid',now()-interval '1 day' from generate_series(1001,${1000+N}) n;
  insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(1001,${1000+N}) n;
  insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'load_'||n from generate_series(1001,${1000+N}) n;`);
 const board=(await db.query(`select id from app_private.talk_spaces where kind='group' and group_id='${groupA}'`)).rows[0].id;
 const as=async(n,sql,params=[])=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,[user(n),JSON.stringify({sub:user(n),session_id:session(n)})]);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql,params)).rows[0]?.v;
 });
 const timed=async fn=>{const t=performance.now();const v=await fn();return [performance.now()-t,v];};

 // 1. Every member opens the board: the Realtime join check (the realtime.messages policy calls talk_can_listen).
 const joins=[];let allowed=0;
 for(const n of ids){const [ms,ok]=await timed(()=>as(n,'select public.talk_can_listen($1) v',['talk:'+board]));joins.push(ms);if(ok)allowed++;}

 // 2. A busy minute: 60 posts and 120 reactions from random members, each with its text free signal.
 const before=Number((await db.query(`select count(*)::int n from realtime.messages`)).rows[0].n);
 const posts=[],reacts=[],messageIds=[];
 for(let i=0;i<60;i++){
  const n=ids[(i*7)%N];
  const [ms,r]=await timed(()=>as(n,'select public.talk_command($1::jsonb) v',[JSON.stringify({op:'message.post',requestId:randomUUID(),spaceId:board,body:'Load check message '+i,fileIds:[],pinned:false})]));
  posts.push(ms);messageIds.push(r.id);
 }
 for(let i=0;i<120;i++){
  const n=ids[(i*13)%N];
  const [ms]=await timed(()=>as(n,'select public.talk_command($1::jsonb) v',[JSON.stringify({op:'react',requestId:randomUUID(),messageId:messageIds[i%60],emoji:'🙏',on:true})]));
  reacts.push(ms);
 }
 const signals=Number((await db.query(`select count(*)::int n from realtime.messages`)).rows[0].n)-before;
 const leaks=Number((await db.query(`select count(*)::int n from realtime.messages where payload::text like '%Load check%'`)).rows[0].n);

 // 3. After a signal every open page reloads the board once (the page waits 250 ms to fold signals together).
 const reloads=[];
 for(const n of ids){const [ms]=await timed(()=>as(n,'select public.talk_space($1::uuid,null) v',[board]));reloads.push(ms);}
 // 4. The header dot: every member's unread count.
 const unread=[];
 for(const n of ids){const [ms]=await timed(()=>as(n,'select public.talk_unread() v'));unread.push(ms);}

 const report={members:N,joinAllowed:allowed,joinCheckMs:stats(joins),postMs:stats(posts),reactionMs:stats(reacts),
  signalsSent:signals,signalsWithText:leaks,reloadAfterSignalMs:stats(reloads),unreadMs:stats(unread)};
 console.log(JSON.stringify(report,null,1));
 const ok=allowed===N&&leaks===0&&signals>=180;
 console.log(ok?'Talk load check passed.':'Talk load check FAILED.');
 process.exitCode=ok?0:1;
}finally{await db.close();}
