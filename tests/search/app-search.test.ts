import assert from 'node:assert/strict';
import test from 'node:test';
import {parseSearch,searchTerm,SEARCH_SHOWN} from '../../lib/app-search.ts';

const id=(n:number)=>'70000000-0000-4000-8000-'+String(n).padStart(12,'0');
const none={people:[],announcements:[],posts:[],services:[],songs:[]};
const now=new Date('2026-12-24T18:00:00Z');

test('the words sent are one line of 2 to 80 letters',()=>{
 assert.equal(searchTerm('  Morning \n  light '),'Morning light');
 for(const raw of ['',' a ','x'.repeat(81),'x'.repeat(5000),null,7,{}])assert.equal(searchTerm(raw),null);
 assert.equal(searchTerm('빛나'),'빛나');
});

test('each result opens in its own place and empty kinds are left out',()=>{
 assert.deepEqual(parseSearch(none,now),[]);
 const sections=parseSearch({...none,
  people:[{id:id(1),name:'Fictional One',group:'Group A',managed:false},{id:id(2),name:'Fictional Two',group:null,managed:true}],
  announcements:[{id:id(3),title:'Picnic',line:null,at:'2026-12-20T18:00:00Z'}],
  posts:[{id:id(4),spaceId:id(5),parentId:null,line:'Bring chairs',who:'Fictional One',kind:'group',space:'Group A',at:'2025-12-20T18:00:00Z'},
   {id:id(6),spaceId:id(5),parentId:id(4),line:'I have two',who:'Fictional Two',kind:'group',space:'Group A',at:'2026-12-21T18:00:00Z'}],
  services:[{id:id(7),title:'Sabbath Day',period:'Morning',at:'2026-12-26T17:00:00Z'}],
  songs:[{id:id(8),title:'Made Up Song',code:'NS 12'}]},now);
 assert.deepEqual(sections.map(s=>s.label),['People','Announcements','Talk','Services','Songs']);
 assert.deepEqual(sections.flatMap(s=>s.rows.map(r=>r.href)),[
  '/members/manage?tab=people#person-'+id(1),'/members/manage?tab=manage&view=members#person-'+id(2),
  '/modules/announcements#notice-'+id(3),'/talk/'+id(5)+'#m-'+id(4),'/talk/'+id(5)+'#thread-'+id(4),
  '/modules/worship-duty?goto=soon&service='+id(7),'/modules/worship-duty?goto=songs&song=NS%2012']);
 assert.equal(sections[0].rows[1].detail,'Unassigned');
 assert.equal(sections[1].rows[0].detail,'Dec 20');
 assert.match(sections[2].rows[0].detail!,/Dec 20, 2025$/);
 assert.match(sections[3].rows[0].detail!,/^Sat, Dec 26, 9:00/);
});

test('one more than fits says there is more, and a broken answer is refused',()=>{
 const songs=Array.from({length:SEARCH_SHOWN+1},(_,i)=>({id:id(i+1),title:'Song '+i,code:'NS '+i}));
 const [section]=parseSearch({...none,songs},now);
 assert.equal(section.rows.length,SEARCH_SHOWN);assert.equal(section.more,true);
 for(const raw of [null,[],{},{...none,songs:[{id:'x',title:'a',code:'b'}]},{...none,posts:[{id:id(1),spaceId:'../x'}]}])
  assert.throws(()=>parseSearch(raw,now));
});
