import test from 'node:test';
import assert from 'node:assert/strict';
import {withoutFields} from '../../lib/assistant/redact.ts';
import {AREAS} from '../../lib/assistant/areas.ts';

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

test('Little may not propose an edit that would replace text or availability it never read', ()=>{
 const blind=(id:string,command:unknown)=>{const a=AREAS.find(x=>x.id===id)!;return a.blind!(a.write!(command));};
 const req='00000000-0000-4000-8000-000000000001',id='00000000-0000-4000-8000-000000000002',group='00000000-0000-4000-8000-000000000003';
 const log={op:'log.save',requestId:req,expectedVersion:null,date:'2026-12-18',preachingTimes:1,preachingMinutes:30,peoplePreached:2,studies:0,fruits:0,note:null};
 assert.equal(blind('group-goals',{...log,logId:null}),false);
 assert.equal(blind('group-goals',{...log,logId:id,expectedVersion:1}),true);
 const student={op:'student.save',requestId:req,expectedVersion:null,contactId:null,name:'Student A',stage:'met',lessons:0,nextStep:null,nextOn:null,note:null};
 assert.equal(blind('group-hub',{...student,studentId:null}),false);
 assert.equal(blind('group-hub',{...student,studentId:id,expectedVersion:1}),true);
 const care={op:'care.save',requestId:req,expectedVersion:null,groupId:group,kind:'prayer',aboutMemberId:null,title:'Prayer',details:null,visibility:'group'};
 assert.equal(blind('group-hub',{...care,careId:null}),false);
 assert.equal(blind('group-hub',{...care,careId:id,expectedVersion:1}),true);
 assert.equal(blind('preaching',{requestId:req,action:'availability.save',payload:{expected:0,ranges:[]}}),true);
 assert.equal(blind('preaching',{requestId:req,action:'report.save',payload:{id,expected:1,expectedReport:0,outcome:'completed',note:''}}),false);
 assert.equal(blind('preaching',{requestId:req,action:'report.save',payload:{id,expected:1,expectedReport:1,outcome:'completed',note:'',reason:'fix'}}),true);
});
