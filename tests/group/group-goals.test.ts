import test from 'node:test';
import assert from 'node:assert/strict';
import {ContractError,commandFailure,entrySummary,hours,isHubOp,parseCommand,parseHubCommand,percent,periodLabel} from '../../lib/group-goals/contract.ts';
import {moduleStyleFor} from '../../lib/module-styles.ts';

const rid='51000000-0000-4000-8000-000000000001',gid='22222222-2222-4222-8222-000000000001',uid='33333333-3333-4333-8333-000000000001';
const log={op:'log.save',requestId:rid,logId:null,expectedVersion:null,date:'2026-12-01',preachingTimes:1,preachingMinutes:90,peoplePreached:4,studies:1,fruits:0,note:null};
const goal={op:'goal.save',requestId:rid,goalId:null,expectedVersion:null,scope:'group',groupId:gid,unitId:null,metric:'studies',target:10,period:'week',startsOn:'2026-12-01',endsOn:null,title:null};

test('commands accept only their own fields; actor and member fields are rejected',()=>{
 assert.equal(parseCommand(log).op,'log.save');
 for(const extra of [{memberId:gid},{actorId:gid},{groupId:gid}])assert.throws(()=>parseCommand({...log,...extra}),ContractError);
 assert.throws(()=>parseCommand({...goal,memberId:gid}),ContractError);
 assert.throws(()=>parseCommand({...log,op:'log.purge'}),ContractError);
 assert.throws(()=>parseCommand({...log,requestId:'nope'}),ContractError);
});
test('activity needs at least one number within limits and a real date',()=>{
 assert.throws(()=>parseCommand({...log,preachingTimes:0,preachingMinutes:0,peoplePreached:0,studies:0}),/at least one/);
 assert.throws(()=>parseCommand({...log,studies:-1}),ContractError);
 assert.throws(()=>parseCommand({...log,preachingMinutes:1441}),ContractError);
 assert.throws(()=>parseCommand({...log,date:'2026-02-30'}),ContractError);
 assert.throws(()=>parseCommand({...log,logId:rid}),ContractError,'an edit needs its version');
 assert.equal((parseCommand({...log,note:'  Fictional note  '}) as {note:string}).note,'Fictional note');
});
test('goals: unit scope needs a unit; custom periods need an end',()=>{
 assert.throws(()=>parseCommand({...goal,scope:'unit'}),ContractError);
 assert.equal(parseCommand({...goal,scope:'unit',unitId:uid}).op,'goal.save');
 assert.throws(()=>parseCommand({...goal,period:'custom'}),/end date/);
 assert.throws(()=>parseCommand({...goal,period:'custom',endsOn:'2026-11-01'}),/on or after/);
 assert.throws(()=>parseCommand({...goal,target:0}),ContractError);
 assert.throws(()=>parseCommand({...goal,metric:'baptisms'}),ContractError);
});
test('the old board commands are retired (the board lives in Talk) and reactions are for entries only',()=>{
 assert.throws(()=>parseCommand({op:'post.create',requestId:rid,groupId:gid,unitId:null,body:'Line one',pinned:false}),/Unknown action/);
 assert.throws(()=>parseCommand({op:'react',requestId:rid,targetType:'post',targetId:gid,kind:'heart',on:true}),ContractError);
 assert.throws(()=>parseCommand({op:'react',requestId:rid,targetType:'log',targetId:gid,kind:'like',on:true}),ContractError);
 assert.equal(parseCommand({op:'react',requestId:rid,targetType:'log',targetId:gid,kind:'amen',on:true}).op,'react');
});
test('database errors map to plain messages without details',()=>{
 assert.equal(commandFailure({message:'GG_STALE',code:'40001'}).status,409);
 assert.equal(commandFailure({message:'anything',code:'42501'}).code,'GG_DENIED');
 assert.equal(commandFailure({message:'internal detail'}).status,503);
 assert.doesNotMatch(commandFailure({message:'internal detail'}).error,/internal/);
});
test('display helpers',()=>{
 assert.equal(hours(90),'1.5');assert.equal(hours(120),'2');
 assert.equal(percent(5,4),100);assert.equal(percent(1,4),25);
 assert.equal(entrySummary({preachingTimes:1,preachingMinutes:60,peoplePreached:1,studies:2,fruits:0}),'1 time preaching · 1 hour · 1 person preached to · 2 Bible studies');
 assert.equal(periodLabel({period:'month',periodStart:'2026-12-01',periodEnd:'2026-12-31'}),'December');
 assert.equal(moduleStyleFor('/modules/group-goals')?.key,'group-goals');
});

test('Our Group areas: students, care, attendance and events accept only their own fields',()=>{
 const student={op:'student.save',requestId:rid,studentId:null,expectedVersion:null,contactId:null,name:'Fictional Student',stage:'studying',lessons:2,nextStep:null,nextOn:null,note:null};
 assert.equal(parseHubCommand(student).op,'student.save');
 assert.throws(()=>parseHubCommand({...student,teacherId:gid}),ContractError);
 assert.throws(()=>parseHubCommand({...student,stage:'graduated'}),ContractError);
 assert.throws(()=>parseHubCommand({...student,name:'A'}),/at least 2/);
 // A service from the shared church list carries only its id (og-d04); typed gatherings keep date and name.
 assert.deepEqual(parseHubCommand({op:'service.create',requestId:rid,groupId:gid,churchServiceId:gid}),{op:'service.create',requestId:rid,groupId:gid,churchServiceId:gid});
 assert.throws(()=>parseHubCommand({op:'service.create',requestId:rid,groupId:gid,churchServiceId:gid,title:'Fictional'}),ContractError);
 assert.equal(parseHubCommand({op:'service.create',requestId:rid,groupId:gid,date:'2026-12-19',title:'Fictional gathering'}).op,'service.create');
 const care={op:'care.save',requestId:rid,careId:null,expectedVersion:null,groupId:gid,kind:'prayer',aboutMemberId:null,title:'Fictional request',details:null,visibility:'group'};
 assert.equal(parseHubCommand(care).op,'care.save');
 assert.throws(()=>parseHubCommand({...care,visibility:'public'}),ContractError);
 const event={op:'event.save',requestId:rid,eventId:null,expectedVersion:null,groupId:gid,unitId:null,kind:'preaching',title:'Fictional outing',date:'2026-12-05',startTime:'10:00',endTime:'09:00',place:null,details:null};
 assert.throws(()=>parseHubCommand(event),/after the start/);
 assert.equal(parseHubCommand({...event,endTime:'12:00'}).op,'event.save');
 assert.throws(()=>parseHubCommand({op:'attendance.mark',requestId:rid,serviceId:gid,memberId:uid,status:'late'}),ContractError);
 assert.equal((parseHubCommand({op:'rsvp',requestId:rid,eventId:gid,answer:null}) as {answer:null}).answer,null);
 assert.ok(isHubOp('care.pray'));assert.ok(!isHubOp('log.save'));
});
