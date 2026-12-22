import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCommand,PrayerError,validateMaterial} from '../../lib/morning-prayer/domain.ts';
const oid=(day:string)=>`occ-2026-10-${day}`;
const throws=(fn:()=>unknown,code:string)=>assert.throws(fn,(e:unknown)=>e instanceof PrayerError&&e.code===code);
const command=(action:Record<string,unknown>)=>({key:'test-key',expectedVersion:1,action});

test('MPG multi-date requests are normalized and duplicates rejected',()=>{
 assert.deepEqual(parseCommand(command({type:'volunteer',occurrenceIds:[oid('20'),oid('15')]})).action,{type:'volunteer',occurrenceIds:[oid('15'),oid('20')]});
 throws(()=>parseCommand(command({type:'volunteer',occurrenceIds:[oid('15'),oid('15')]})),'DUPLICATE_DATE');
});
test('MPG malicious identity, state and extra fields rejected',()=>{
 for(const cmd of [{key:'x',expectedVersion:1,actorId:'reviewer',action:{type:'withdraw',requestId:'demo-request'}},command({type:'volunteer',occurrenceIds:[oid('15')],approved:true}),command({type:'activate'}),{key:'x',expectedVersion:0,action:{type:'withdraw',requestId:'demo-request'}}])
  throws(()=>parseCommand(cmd),'INVALID_COMMAND');
});
test('MPG schedule moves need valid timestamps and other modes take none',()=>{
 throws(()=>parseCommand(command({type:'schedule',occurrenceId:oid('16'),mode:'move',startsAt:'2026-02-30T07:00:00-07:00',endsAt:'2026-02-30T08:00:00-07:00'})),'INVALID_TIME');
 throws(()=>parseCommand(command({type:'schedule',occurrenceId:oid('16'),mode:'cancel',startsAt:'2026-10-16T07:00:00-07:00'})),'INVALID_COMMAND');
 assert.equal(parseCommand(command({type:'schedule',occurrenceId:oid('16'),mode:'move',startsAt:'2026-10-16T07:30:00-07:00',endsAt:'2026-10-16T08:00:00-07:00'})).action.type,'schedule');
});
test('MPG material wording with links or credentials is rejected',()=>{
 const body={title:'Example',summary:'Fictional',items:['Placeholder'],sourceLabel:'Fictional source'};
 assert.deepEqual(validateMaterial(body),body);
 throws(()=>validateMaterial({...body,summary:'https://example.invalid/?passcode=private'}),'PRIVATE_OR_UNSAFE_CONTENT');
 throws(()=>validateMaterial({...body,extra:true}),'INVALID_COMMAND');
});
