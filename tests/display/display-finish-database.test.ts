import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
// Church Display finish (B2): the two new slide kinds, the Mother's Love service length, and today's services for
// the TV with departments only. Fictional data; the worship and church services tables are minimal stand-ins with
// the columns this migration reads.
test('display finish SQL: notices and serving slides, service length, services today without names',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema app_private;create schema storage;
   create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table public.members(id uuid primary key,status text default 'active',display_name text);
   create table app_private.app_modules(id uuid primary key,module_key text,status text,approved_at timestamptz);
   create table app_private.module_access_grants(module_id uuid,member_id uuid,permission text,ended_at timestamptz,granted_at timestamptz default now());
   create function app_private.current_member_id() returns uuid language sql stable as 'select null::uuid';
   create table app_private.church_services(id uuid primary key default gen_random_uuid(),kind text,label text,starts_at timestamptz,ends_at timestamptz,place text default 'Main Sanctuary',status text default 'scheduled');
   create table app_private.worship_services(id uuid primary key default gen_random_uuid(),church_service_id uuid,status text);
   create table app_private.worship_departments(department_key text primary key,label text,sort_order int);
   create table app_private.worship_duties(id text primary key,department_key text);
   create table app_private.worship_assignments(service_id uuid,duty_id text,member_id uuid);`);
  for(const path of ['20261014223341_continuous_display_live_schema.sql','20261014230147_continuous_display_operations.sql','20261015004620_continuous_display_motion_r4.sql',
   '20261113220000_display_media_rooms.sql','20261113235000_display_mothers_love.sql','20261115150000_display_rotation.sql','20261219030000_display_finish.sql'])
   await db.exec(await readFile(new URL('../../supabase/migrations/'+path,import.meta.url),'utf8'));
  const valid=async(items:unknown)=>(await db.query<{v:boolean}>('select display_private.valid_items($1::jsonb) v',[JSON.stringify(items)])).rows[0].v;
  const base={style:'editorial',title:'Item'};
  // Earlier kinds keep their rules.
  assert.equal(await valid([{...base,id:'text-1',kind:'announcement',body:'Hello',duration:15},{...base,id:'rooms-1',kind:'rooms',duration:20,rotate:true}]),true);
  // Notices and serving slides carry no content of their own; the TV reads it on the server.
  assert.equal(await valid([{...base,id:'news-1',kind:'notices',duration:120}]),true);
  assert.equal(await valid([{...base,id:'news-1',kind:'notices',duration:121}]),false);
  assert.equal(await valid([{...base,id:'news-1',kind:'notices',duration:20,rows:[]}]),false);
  assert.equal(await valid([{...base,id:'serve-1',kind:'serving',duration:60}]),true);
  assert.equal(await valid([{...base,id:'serve-1',kind:'serving',duration:61}]),false);
  assert.equal(await valid([{...base,id:'serve-1',kind:'serving',duration:15,names:['Someone']}]),false);
  // The service length belongs to the Mother's Love slide only, in its own range.
  assert.equal(await valid([{...base,id:'ml-1',kind:'mothers-love',duration:120,serviceDuration:300}]),true);
  assert.equal(await valid([{...base,id:'ml-1',kind:'mothers-love',duration:120,serviceDuration:19}]),false);
  assert.equal(await valid([{...base,id:'ml-1',kind:'mothers-love',duration:120,serviceDuration:30.5}]),false);
  assert.equal(await valid([{...base,id:'ml-1',kind:'mothers-love',duration:120,serviceDuration:'300'}]),false);
  assert.equal(await valid([{...base,id:'rooms-1',kind:'rooms',duration:20,serviceDuration:60}]),false);
  // Today's services: times, service and department names only, published Worship Duty only, cancelled left out.
  const member='11111111-1111-4111-8111-111111111111';
  await db.query(`insert into public.members(id,display_name) values($1,'Fictional Member')`,[member]);
  await db.exec(`insert into app_private.worship_departments values('Worship','Worship',1),('Lobby','Lobby',4),('Media','Media',6);
   insert into app_private.worship_duties values('presider','Worship'),('lobby_1','Lobby'),('media_1','Media');`);
  const today=(await db.query<{d:string}>(`select (now() at time zone 'America/Los_Angeles')::date::text d`)).rows[0].d;
  const at=(hour:number)=>`(('${today}'::date+make_interval(mins=>${Math.round(hour*60)}))::timestamp at time zone 'America/Los_Angeles')`;
  const one=(await db.query<{id:string}>(`insert into app_private.church_services(kind,label,starts_at,ends_at) values('Sabbath Day Worship','Morning',${at(9)},${at(11)}) returning id`)).rows[0].id;
  const two=(await db.query<{id:string}>(`insert into app_private.church_services(kind,label,starts_at,ends_at,place) values('Sabbath Day Worship','Afternoon',${at(15)},${at(17)},'Chapel') returning id`)).rows[0].id;
  await db.exec(`insert into app_private.church_services(kind,label,starts_at,ends_at,status) values('Cancelled Worship','Evening',${at(19)},${at(21)},'cancelled');
   insert into app_private.church_services(kind,label,starts_at,ends_at) values('Tomorrow Worship','Morning',${at(33)},${at(35)});
   insert into app_private.church_services(kind,label,starts_at,ends_at) values('Late Worship','Evening',${at(-3)},${at(-0.5)});`);
  const w1=(await db.query<{id:string}>(`insert into app_private.worship_services(church_service_id,status) values($1,'published') returning id`,[one])).rows[0].id;
  const w2=(await db.query<{id:string}>(`insert into app_private.worship_services(church_service_id,status) values($1,'draft') returning id`,[two])).rows[0].id;
  await db.query(`insert into app_private.worship_assignments values($1,'media_1',$3),($1,'presider',$3),($1,'lobby_1',null),($2,'presider',$3)`,[w1,w2,member]);
  const out=(await db.query<{v:{date:string;services:{name:string;label:string;place:string;departments:string[];startsAt:string;endsAt:string}[]}}>('select public.display_tv_services_today() v')).rows[0].v;
  assert.equal(out.date,today);
  assert.deepEqual(out.services.map(s=>[s.name,s.label,s.place,s.departments]),[
   ['Late Worship','Evening','Main Sanctuary',[]],
   ['Sabbath Day Worship','Morning','Main Sanctuary',['Worship','Media']],
   ['Sabbath Day Worship','Afternoon','Chapel',[]],
  ]);
  assert.match(out.services[0].startsAt,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.ok(!JSON.stringify(out).includes('Fictional Member')&&!JSON.stringify(out).includes(member));
  // Only the server's service role may read it.
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role);
   await assert.rejects(db.query('select public.display_tv_services_today()'),/permission denied/i);
   await db.exec('reset role');
  }
 }finally{await db.close();}
});
