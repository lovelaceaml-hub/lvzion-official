import test from 'node:test';
import assert from 'node:assert/strict';
import {ContractError,commandFailure,entrySummary,hours,parseCommand,percent,periodLabel} from '../lib/group-goals/contract.ts';
import {moduleStyleFor} from '../lib/module-styles.ts';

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
test('posts keep line breaks but refuse other control characters and empty text',()=>{
 const post={op:'post.create',requestId:rid,groupId:gid,unitId:null,body:'Line one\nLine two',pinned:false};
 assert.equal((parseCommand(post) as {body:string}).body,'Line one\nLine two');
 assert.throws(()=>parseCommand({...post,body:'   '}),ContractError);
 assert.throws(()=>parseCommand({...post,body:'bad\u0007'}),ContractError);
 assert.throws(()=>parseCommand({...post,body:'x'.repeat(1001)}),ContractError);
 assert.throws(()=>parseCommand({op:'react',requestId:rid,targetType:'post',targetId:gid,kind:'like',on:true}),ContractError);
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
