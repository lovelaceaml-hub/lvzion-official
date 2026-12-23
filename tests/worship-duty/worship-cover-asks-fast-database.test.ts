import test from 'node:test';
import assert from 'node:assert/strict';
import {everyone,mid,scheduleBefore} from './fast-read-fixture.ts';

// Migration 20261225043000_worship_cover_asks_fast must change speed only: every kind of member gets the
// identical cover asks before and after. Never connects to Supabase or any hosted service.
test('cover asks are the same before and after the faster version',async()=>{
 const {db,read,apply}=await scheduleBefore('20261225043000_worship_cover_asks_fast.sql');
 // Asks in every state, for duties in a managed department and outside it, some already tried with others.
 await db.exec(`
  with cells as (select a.service_id,a.duty_id,a.member_id,a.version,row_number() over(order by s.begins_at,a.duty_id) n
    from app_private.worship_assignments a join app_private.worship_services s on s.id=a.service_id
    where s.status='published' and s.begins_at>now() and not a.legacy_held)
  insert into app_private.worship_cover_asks(service_id,duty_id,holder_id,assignment_version,mode,queue,asked_id,asked_at,expires_at,status,closed_reason,tried,created_by,created_at,updated_at)
   select service_id,duty_id,member_id,version,case when n%2=0 then 'one' else 'next' end,
    case when n%2=0 then '{}'::uuid[] else array['${mid(105)}','${mid(106)}']::uuid[] end,
    ('44444444-4444-4444-8444-'||lpad((101+n%10)::text,12,'0'))::uuid,now()-interval '1 hour',
    now()+case when n%5=0 then interval '-1 minute' else interval '1 day' end,
    (array['asking','accepted','declined','expired','stopped','closed'])[1+n%6],case when n%6 in (4,5) then 'filled another way' end,
    case when n%3=0 then jsonb_build_array(jsonb_build_object('memberId','${mid(103)}','outcome','declined'),jsonb_build_object('memberId','${mid(104)}','outcome','expired')) else '[]'::jsonb end,
    '${mid(102)}',now()-n*interval '1 minute',now()-case when n%7=0 then interval '40 days' else n*interval '1 minute' end
   from cells where n<=36;
 `);
 const strip=(v:unknown)=>JSON.parse(JSON.stringify(v,(k,x)=>k==='now'?undefined:x));
 const snapshot=async()=>{
  const out:Record<string,unknown>={};
  for(const n of everyone)out[String(n)]=strip(await read(n,'select public.worship_cover_asks_read() v'));
  return out;
 };
 try{
  const before=await snapshot();
  await apply();
  const after=await snapshot();
  for(const key of Object.keys(before))assert.deepEqual(after[key],before[key],'member '+key);
  type Asks={answer?:{forMe:unknown[];led:{status:string;tried:unknown[]}[];needs:unknown[]};refused?:string};
  const seen=(n:number)=>before[String(n)] as Asks;
  assert.ok(seen(112).refused,'a member without a login is refused');
  assert.ok(everyone.some(n=>seen(n).answer&&seen(n).answer!.forMe.length>0),'someone is being asked');
  assert.ok(seen(111).answer!.led.length>seen(102).answer!.led.length&&seen(102).answer!.led.length>0&&seen(101).answer!.led.length===0,'the owner, a manager and a member see different asks');
  assert.ok(seen(111).answer!.needs.length>seen(102).answer!.needs.length&&seen(102).answer!.needs.length>0&&seen(101).answer!.needs.length===0,'the owner, a manager and a member see different needs');
  assert.ok(new Set(seen(111).answer!.led.map(a=>a.status)).size>=5&&seen(111).answer!.led.some(a=>a.tried.length>0),'asks in every state, some already tried');
  await assert.rejects(apply(),/worship_cover_asks_fast/,'a second run is refused, not applied twice');
 }finally{await db.close();}
});
