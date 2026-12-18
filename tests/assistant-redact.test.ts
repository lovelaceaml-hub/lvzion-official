import test from 'node:test';
import assert from 'node:assert/strict';
import {withoutFields} from '../lib/assistant/redact.ts';
import {AREAS} from '../lib/assistant/areas.ts';

test('Little never receives listed fields, and nothing else is lost', ()=>{
 const hub={students:[{name:'Student A',stage:'lesson 3',note:'private'}],care:[{id:1,title:'prayer text',details:'care text',status:'open'}],note:'top note stays'};
 assert.deepEqual(withoutFields(hub,['students.note','care.title','care.details']),
  {students:[{name:'Student A',stage:'lesson 3'}],care:[{id:1,status:'open'}],note:'top note stays'});
 const plan={requests:[{id:1,events:[{at:'x',body:'overseer text'}]}],body:'stays'};
 assert.deepEqual(withoutFields(plan,['requests.events.body']),{requests:[{id:1,events:[{at:'x'}]}],body:'stays'});
 assert.deepEqual(withoutFields({a:{b:[{reason:'r',keep:1}]},reason:'top'},['**.reason']),{a:{b:[{keep:1}]}});
 assert.equal(withoutFields('text',['a']),'text');
 assert.deepEqual(withoutFields({a:1},undefined),{a:1});
});

test('Group areas hide care, student, log and overseer text', ()=>{
 const area=(id:string)=>AREAS.find(a=>a.id===id)!;
 assert.deepEqual(area('group-hub').neverRead,['students.note','care.title','care.details']);
 assert.deepEqual(area('gospel-planning').neverRead,['requests.events.body']);
 assert.deepEqual(area('group-goals').neverRead,['activity.note','myEntries.note']);
});

test('Preaching hides availability, answers, reasons, notes, counts and favorites', ()=>{
 const area=AREAS.find(a=>a.id==='preaching')!;
 const ws={mine:[{id:1,start:'s',place:{label:'Park',address:'1 Main'},changeReason:'r',rejectReason:'r',
   participants:[{name:'A',response:'accepted',free:true,dayCheck:{answer:'cannot'}}],report:{outcome:'done',note:'n',counts:{a:1}}}],
  availability:{version:2,ranges:[{kind:'weekly'}]},led:[{id:2,availability:{ranges:[]}}],
  requests:[{label:'Spot',note:'n',reason:'r',status:'declined'}],favorites:{places:[1],regions:['x']},places:[{label:'Park'}]};
 assert.deepEqual(withoutFields(ws,area.neverRead),{mine:[{id:1,start:'s',place:{label:'Park',address:'1 Main'},
   participants:[{name:'A',response:'accepted'}],report:{outcome:'done'}}],
  availability:{version:2},led:[{id:2,availability:{}}],requests:[{label:'Spot',status:'declined'}],places:[{label:'Park'}]});
});
