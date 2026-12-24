import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {everyone,mid,scheduleBefore} from '../worship-duty/fast-read-fixture.ts';

// Header search may only ever answer what the same member's own pages already show. The word "zebra" is written
// everywhere text can live, then each fictional member searches for it, and every row is checked against the page
// it opens, read as that member. Never connects to Supabase or any hosted service.
type Row=Record<string,unknown>;
type Answer=Record<'people'|'announcements'|'posts'|'services'|'songs',Row[]>;
const groupA='22222222-2222-4222-8222-000000000001',groupB='22222222-2222-4222-8222-000000000002',unitA='33333333-3333-4333-8333-000000000001';
const has=(v:unknown,words='zebra')=>words.split(' ').every(w=>String(v??'').toLowerCase().includes(w));
const ids=(rows:Row[])=>rows.map(r=>String(r.id)).sort();

test('search finds what the member can open and nothing else',async()=>{
 const {db,read}=await scheduleBefore(null);
 const ask=async(n:number,q:string)=>read(n,`select public.app_search('${q.replaceAll("'","''")}') v`);
 const found=async(n:number,q='zebra')=>{const r=await ask(n,q);assert.ok(r.answer,`${n} may search: ${JSON.stringify(r)}`);return r.answer as unknown as Answer;};
 const page=async(n:number,sql:string)=>(await read(n,`select ${sql} v`)).answer as Row|undefined;
 try{
  await db.exec(`
   update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now());
   update app_private.talk_group_leaders_settings set enabled=true;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(109)}','group_leader','${groupA}',now()-interval '1 day');
   -- People: everyone gets the word in their name, an inactive member and an app test member too.
   update public.members set display_name=display_name||' Zebra';
   insert into public.members(id,display_name,status) values('${mid(120)}','Gone Zebra','inactive'),('${mid(121)}','Made Up Zebra','test');
   insert into public.member_placements(member_id,group_id,unit_id,started_at) values('${mid(120)}','${groupA}',null,now()-interval '2 days');
   -- One Talk post in every space, a reply under it, and one removed post.
   insert into app_private.talk_messages(space_id,author_id,kind,body) select id,'${mid(101)}','message','A striped zebra by the river in '||kind from app_private.talk_spaces;
   insert into app_private.talk_messages(space_id,author_id,kind,body,parent_id) select space_id,'${mid(101)}','message','Reply about the zebra',id from app_private.talk_messages where parent_id is null;
   insert into app_private.talk_messages(space_id,author_id,kind,body,deleted_at) select id,'${mid(101)}','message',null,now() from app_private.talk_spaces;
   -- One notice per audience, one ended, one removed, one written ahead.
   insert into app_private.announcements(title,body,audience,group_id,unit_id,department_id,author_id,public,ends_on,starts_on,removed_at) values
    ('Zebra for everyone','x','everyone',null,null,null,'${mid(111)}',false,null,null,null),
    ('Group notice','The zebra is here','group','${groupB}',null,null,'${mid(111)}',false,null,null,null),
    ('Zebra unit notice','x','unit',null,'${unitA}',null,'${mid(111)}',false,null,null,null),
    ('Zebra department notice','x','department',null,null,'66666666-6666-4666-8666-000000000002','${mid(111)}',false,null,null,null),
    ('Zebra that ended','x','everyone',null,null,null,'${mid(111)}',false,current_date-3,null,null),
    ('Zebra removed','x','everyone',null,null,null,'${mid(111)}',false,null,null,now()),
    ('Zebra next month','x','everyone',null,null,null,'${mid(111)}',false,null,current_date+30,null);
   update app_private.worship_services set worship_type='Zebra Day';
   update app_private.worship_songs set title='Zebra test song';
   insert into app_private.worship_song_lyrics(song_key,body) select song_key,'a giraffe line only lyrics have' from app_private.worship_songs;
   -- Private text that has no place in general search.
   insert into app_private.gg_care(group_id,created_by,kind,visibility,title,details) values('${groupA}','${mid(101)}','prayer','group','Secret ostrich','ostrich'),('${groupB}','${mid(103)}','visit','leaders','Secret ostrich','ostrich');
  `);
  assert.equal((await ask(106,'zebra')).refused,'42501','an inactive member is refused');
  let refusedSongs=0,readers=0;const seen=new Set<string>();
  for(const n of everyone.filter(n=>n<112&&n!==106)){
   const got=await found(n);
   const w=await page(n,'public.member_workspace()') as {directory:Row[];managedMembers:Row[]}|undefined;
   const open=new Set([...w?.directory??[],...w?.managedMembers??[]].filter(p=>has(p.name)).map(p=>String(p.id)));
   assert.ok(got.people.every(p=>open.has(String(p.id))),n+': every person is in the member’s own lists');
   assert.equal(got.people.length,Math.min(9,open.size),n+': and every person in those lists is found');
   for(const p of got.people)assert.equal(p.managed,!w!.directory.some(d=>d.id===p.id),n+': a row opens the list that holds the person');
   assert.ok(got.people.every(p=>Object.keys(p).sort().join()==='group,id,managed,name'),'names and group only');

   const notices=(await page(n,'public.announcements_workspace()') as {items:Row[]}).items.filter(i=>has(i.title)||has(i.body));
   assert.deepEqual(ids(got.announcements),ids(notices),n+': the same notices as the Announcements page');

   const spaces=(await db.query<{id:string}>('select id from app_private.talk_spaces')).rows.map(s=>s.id);
   const readable:string[]=[];for(const s of spaces)if(await page(n,`public.talk_space('${s}',null)`))readable.push(s);
   assert.ok(got.posts.every(p=>readable.includes(String(p.spaceId))),n+': every post is in a space the member can open');
   for(const p of got.posts)seen.add(String(p.kind));
   if(n===110)assert.deepEqual(got.posts,[],'an unplaced sign-up finds no posts');

   const services=(await page(n,'public.worship_workspace_v2()') as {services:Row[]}).services.filter(s=>s.status==='published').map(s=>s.id);
   assert.ok(got.services.length>0&&got.services.every(s=>services.includes(s.id)),n+': published services on the member’s own schedule');

   const book=await page(n,'public.worship_song_book()');
   assert.equal(got.songs.length,book?1:0,n+': songs only for who may open the song book');
   if(book)readers++;else refusedSongs++;
   for(const secret of ['ostrich','giraffe']){const none=await found(n,secret);assert.ok(Object.values(none).every(rows=>!rows.length),`${n}: ${secret} is not searchable`);}
  }
  assert.ok(readers>0&&refusedSongs>0,'both kinds of member were checked for songs');
  for(const kind of ['group','unit','department','group_leaders'])assert.ok(seen.has(kind),'someone found a post in a '+kind+' space');
  assert.ok(!(await found(111)).people.some(p=>p.id===mid(121)),'the test member is never found, not even by the owner');

  // Members of group B never find group A's board, and an ordinary member never finds the leader room.
  const mine=async(n:number)=>(await db.query<{kind:string;group_id:string|null;unit_id:string|null}>('select kind,group_id,unit_id from app_private.talk_spaces where id=any($1)',[(await found(n)).posts.map(p=>p.spaceId)])).rows;
  const placed=(await db.query<{member_id:string;group_id:string}>(`select member_id,group_id from public.member_placements where ended_at is null and member_id='${mid(108)}'`)).rows[0];
  const rows=await mine(108);
  assert.ok(rows.length&&rows.every(r=>r.kind!=='group_leaders'&&(r.kind!=='group'||r.group_id===placed.group_id)));

  // Words in any order, letters with a meaning in SQL patterns, curly quotes, and too little or too much text.
  assert.ok((await found(107,'river striped')).posts.length>0);
  assert.ok(Object.values(await found(107,'%%')).every(r=>!r.length)&&Object.values(await found(107,'__')).every(r=>!r.length));
  await db.query(`update public.members set display_name='Pat O’Example' where id='${mid(107)}'`);
  assert.equal((await found(107,"o'ex")).people.length,1);
  for(const q of ['z',' z ','',' '.repeat(5),'z'.repeat(81)])assert.equal((await ask(107,q)).refused,'22023',JSON.stringify(q));

  // Access that ends, ends here too.
  const before=(await found(108)).posts.map(p=>p.spaceId);
  await db.exec(`begin;update public.member_placements set ended_at=now() where member_id='${mid(108)}' and ended_at is null;
   insert into public.member_placements(member_id,group_id,unit_id,started_at) values('${mid(108)}','${groupA}','${unitA}',now());commit;`);
  const moved=await mine(108),left=(await db.query<{id:string}>(`select id from app_private.talk_spaces where group_id='${groupB}' or unit_id in (select id from public.church_units where group_id='${groupB}')`)).rows.map(s=>s.id);
  assert.ok(before.some(s=>left.includes(String(s)))&&moved.length>0&&moved.every(r=>r.kind==='department'||r.group_id!==groupB),'after a move the old group’s posts are gone');
  assert.ok((await found(108)).posts.every(p=>!left.includes(String(p.spaceId))));
  await db.exec(`update app_private.app_modules set status='draft' where module_key in ('announcements','group-goals','worship-duty')`);
  const off=await found(107);
  assert.deepEqual([off.announcements,off.posts,off.services,off.songs],[[],[],[],[]],'an app that is switched off is not searched');
  await db.exec(`update app_private.account_links set enabled=false where member_id='${mid(107)}'`);
  assert.equal((await ask(107,'zebra')).refused,'42501');
  const grants=(await db.query<{anon:boolean;server:boolean;helper:boolean}>(`select has_function_privilege('anon','public.app_search(text)','execute') anon,has_function_privilege('service_role','public.app_search(text)','execute') server,
   has_function_privilege('authenticated','app_private.search_line(text,text)','execute') helper`)).rows[0];
  assert.deepEqual(grants,{anon:false,server:false,helper:false});

  await db.exec(await readFile('scripts/rollback/app-search.sql','utf8'));
  assert.equal((await db.query(`select 1 from pg_proc where proname in ('app_search','search_line')`)).rows.length,0,'the undo removes everything');
 }finally{await db.close();}
});
