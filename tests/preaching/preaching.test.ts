// Preaching contract: strict command parsing, member-facing errors and the readable session status.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {COUNT_KEYS,commandFailure,ContractError,mondayOf,nextAction,parseCommand,placeLoad,rangeLabel,sessionStatus,weekKey,
 type Participant,type Session} from '../../lib/preaching/contract.ts';
import {moduleStyleFor} from '../../lib/module-styles.ts';

const id=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const rid='52000000-0000-4000-8000-000000000001';
const cmd=(action:string,payload:Record<string,unknown>)=>parseCommand({action,requestId:rid,payload});
const when={date:'2026-12-22',from:'10:00',to:'12:00',placeId:id(900)};

test('commands accept only their own fields; actor and role fields are refused',()=>{
 assert.deepEqual(cmd('session.create',{...when,participants:[id(1),id(2)]}).payload,{...when,participants:[id(1),id(2)]});
 for(const extra of [{actorId:id(1)},{groupId:id(2)},{role:'group_leader'},{phase:'published'}])
  assert.throws(()=>cmd('session.create',{...when,participants:[id(1)],...extra}),ContractError);
 assert.throws(()=>parseCommand({action:'session.delete',requestId:rid,payload:{}}),ContractError);
 assert.throws(()=>parseCommand({action:'place.retire',requestId:'nope',payload:{id:id(1),expected:1}}),ContractError);
 assert.deepEqual(cmd('session.create',{...when,participants:[id(1)],needsPartner:true}).payload.needsPartner,true);
 assert.throws(()=>cmd('session.create',{...when,participants:[id(1)],needsPartner:'yes'}),ContractError);
});

test('leader-entered availability needs a method and a reason; a member entry carries neither',()=>{
 const ranges=[{kind:'weekly',weekday:6,from:'09:00',to:'12:00'}];
 assert.ok(cmd('availability.save',{expected:0,ranges}));
 assert.throws(()=>cmd('availability.save',{expected:0,ranges,method:'phone'}),ContractError);
 assert.throws(()=>cmd('availability.save',{expected:0,ranges,memberId:id(3),method:'phone'}),ContractError);
 assert.ok(cmd('availability.save',{expected:0,ranges,memberId:id(3),method:'phone',reason:'Asked by phone'}));
 assert.throws(()=>cmd('availability.save',{expected:0,ranges:Array(22).fill(ranges[0])}),ContractError);
});

test('a result correction needs a reason; rejecting needs one too',()=>{
 const base={id:id(5),expected:2,outcome:'completed',note:''};
 assert.ok(cmd('report.save',{...base,expectedReport:0}));
 assert.throws(()=>cmd('report.save',{...base,expectedReport:1}),ContractError);
 assert.ok(cmd('report.save',{...base,expectedReport:1,reason:'Wrong outcome'}));
 assert.throws(()=>cmd('session.reject',{id:id(5),expected:1,reason:''}),ContractError);
 assert.throws(()=>cmd('place.add',{label:'X',region:'',area:'',address:'',kind:'casino',teamLimit:null}),ContractError);
});

test('favorites and place suggestions: strict fields; a decision either adds a place or gives a reason',()=>{
 assert.deepEqual(cmd('favorite.place',{placeId:id(9),on:true}).payload,{placeId:id(9),on:true});
 assert.throws(()=>cmd('favorite.place',{placeId:id(9),on:'yes'}),ContractError);
 assert.throws(()=>cmd('favorite.region',{region:'',on:true}),ContractError);
 assert.ok(cmd('request.add',{label:'Fictional Corner',region:'',area:'',address:'',note:''}));
 assert.throws(()=>cmd('request.add',{label:'X',region:'',area:'',address:'',note:''}),ContractError);
 assert.throws(()=>cmd('request.add',{label:'Fictional Corner',region:'',area:'',address:'',note:'',memberId:id(1)}),ContractError);
 const add={id:id(5),expected:1,decision:'add',label:'Fictional Corner',region:'',area:'',address:'',kind:'grocery',teamLimit:null};
 assert.equal(cmd('request.decide',add).payload.kind,'grocery');
 assert.throws(()=>cmd('request.decide',{...add,reason:'x'}),ContractError);
 assert.throws(()=>cmd('request.decide',{id:id(5),expected:1,decision:'decline',reason:''}),ContractError);
 assert.throws(()=>cmd('request.decide',{id:id(5),expected:1,decision:'maybe',reason:'x'}),ContractError);
});

test('database errors map to plain replies without details',()=>{
 assert.equal(commandFailure({message:'PR_OVERLAP'}).status,409);
 assert.equal(commandFailure({message:'PR_DENIED'}).status,403);
 assert.equal(commandFailure({code:'42501'}).code,'PR_DENIED');
 const unknown=commandFailure({message:'relation app_private.preach_sessions does not exist'});
 assert.equal(unknown.status,503);assert.doesNotMatch(unknown.error,/preach_|relation/);
});

const person=(n:number,self:boolean,response:Participant['response']):Participant=>({id:id(n),name:'Fictional '+n,self,response,responseVersion:1,reconfirm:false,free:true});
function session(over:Partial<Session>={}):Session{
 return {id:id(50),version:1,start:'2026-12-22T18:00:00Z',end:'2026-12-22T20:00:00Z',phase:'published',origin:'member',needsPartner:false,
  place:{id:id(900),label:'Fictional Park',region:'North',area:'',address:''},participants:[person(1,true,'accepted'),person(2,false,'pending')],
  mine:true,leads:false,reviewed:false,report:null,changeReason:null,rejectReason:null,...over} as Session;
}

test('status: a missing answer stays pending and never becomes a result',()=>{
 const before=Date.parse('2026-12-22T10:00:00Z'),after=Date.parse('2026-12-23T10:00:00Z');
 assert.equal(sessionStatus(session(),before).label,'Awaiting partner');
 assert.equal(sessionStatus(session({participants:[person(1,true,'pending'),person(2,false,'accepted')]}),before).label,'Awaiting you');
 assert.equal(nextAction(session({participants:[person(1,true,'pending'),person(2,false,'accepted')]}),before),'respond');
 assert.equal(sessionStatus(session(),after).label,'Result needed');
 assert.equal(nextAction(session(),after),'report');
 assert.equal(nextAction(session({participants:[person(1,true,'pending')]}),after),null);
 assert.equal(sessionStatus(session({needsPartner:true,participants:[person(1,true,'accepted')]}),before).label,'Partner needed');
 assert.equal(sessionStatus(session({phase:'rejected',rejectReason:'Clashes with service'}),before).detail,'A leader did not approve it: Clashes with service');
});

test('place load counts overlapping teams only, for a warning',()=>{
 const s=(n:number,start:string,end:string)=>({id:id(n),start,end,place:{id:id(900)}});
 const list=[s(1,'2026-12-22T18:00:00Z','2026-12-22T20:00:00Z'),s(2,'2026-12-22T20:00:00Z','2026-12-22T21:00:00Z')];
 assert.equal(placeLoad(list,id(900),'2026-12-22T19:00:00Z','2026-12-22T20:00:00Z'),1);
 assert.equal(placeLoad(list,id(900),'2026-12-22T19:00:00Z','2026-12-22T20:00:00Z',id(1)),0);
 assert.equal(placeLoad(list,id(901),'2026-12-22T19:00:00Z','2026-12-22T20:00:00Z'),0);
});

test('weeks start on Monday and ranges read plainly',()=>{
 assert.equal(mondayOf('2026-12-20'),'2026-12-14');
 assert.equal(weekKey('2026-12-14'),'2026-12-14');
 assert.throws(()=>weekKey('2026-12-15'),ContractError);
 assert.equal(rangeLabel({kind:'weekly',weekday:6,from:'09:00',to:'12:30'}),'Every Saturday, 9:00 AM to 12:30 PM');
});

test('the module has its own route, style and sign-in return; the old Gospel Planning address no longer holds sessions',async()=>{
 assert.equal(moduleStyleFor('/modules/preaching')?.key,'preaching');
 const gospel=await readFile('app/modules/gospel-planning/page.tsx','utf8');
 assert.match(gospel,/redirect\('\/modules\/group-goals/,'Gospel Planning joined Our Group (group merge)');
 assert.doesNotMatch(gospel,/gospel-planning\/preaching/);
 const route=await readFile('app/api/preaching/command/route.ts','utf8');
 assert.match(route,/parseCommand/);assert.match(route,/memberClient/);
});

test('publishing a week takes 1 to 40 distinct sessions with their versions',()=>{
 const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',rid='33333333-3333-4333-8333-333333333333';
 const ok=parseCommand({action:'week.publish',requestId:rid,payload:{sessions:[{id,expected:1},{id:other,expected:2}]}});
 assert.deepEqual(ok.payload,{sessions:[{id,expected:1},{id:other,expected:2}]});
 for(const sessions of [[],[{id,expected:1},{id,expected:1}],[{id,expected:1,phase:'published'}],Array.from({length:41},()=>({id,expected:1}))])
  assert.throws(()=>parseCommand({action:'week.publish',requestId:rid,payload:{sessions}}),ContractError);
});

test('the day-of check takes Coming or Cannot with its version; joining takes the session version only',()=>{
 const id='11111111-1111-4111-8111-111111111111',rid='33333333-3333-4333-8333-333333333333';
 assert.deepEqual(parseCommand({action:'day.check',requestId:rid,payload:{id,expected:2,expectedCheck:0,answer:'cannot'}}).payload,{id,expected:2,expectedCheck:0,answer:'cannot'});
 assert.throws(()=>parseCommand({action:'day.check',requestId:rid,payload:{id,expected:2,expectedCheck:0,answer:'maybe'}}),ContractError);
 assert.deepEqual(parseCommand({action:'session.join',requestId:rid,payload:{id,expected:1}}).payload,{id,expected:1});
 assert.throws(()=>parseCommand({action:'session.join',requestId:rid,payload:{id,expected:1,memberId:id}}),ContractError);
});

test('people preached to: only the 20 categories, 0 to 99, zeros dropped, none when not held',()=>{
 const id='11111111-1111-4111-8111-111111111111',rid='33333333-3333-4333-8333-333333333333';
 const base={id,expected:1,expectedReport:0,outcome:'completed',note:''};
 assert.deepEqual(parseCommand({action:'report.save',requestId:rid,payload:{...base,counts:{men_30s:2,women_20s:0}}}).payload.counts,{men_30s:2});
 for(const counts of [{teens:1},{men_30s:100},{men_30s:-1},{men_30s:1.5}])
  assert.throws(()=>parseCommand({action:'report.save',requestId:rid,payload:{...base,counts}}),ContractError);
 assert.throws(()=>parseCommand({action:'report.save',requestId:rid,payload:{...base,outcome:'not-held',counts:{men_30s:1}}}),ContractError);
 assert.throws(()=>parseCommand({action:'report.save',requestId:rid,payload:{...base,counts:Object.fromEntries(COUNT_KEYS.map(k=>[k,99]))}}),/At most 999/);
});
