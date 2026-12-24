import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPayload,mapNames,namesIn,readBackup,summary,type Person} from '../../scripts/worship-import/import-plan.ts';
import {compare,type LvzService} from '../../scripts/worship-import/side-by-side.ts';
import {nameKey} from '../../lib/worship-duty/sheet-paste.ts';
import {backup,FAR,LATER,PAST,PAST2,SOON} from '../fixtures/worship-import-backup.ts';
// The import's reading, name map check and payload, and the side by side comparison, on a made-up backup.
const id=(n:number)=>`44444444-4444-4444-8444-${String(n).padStart(12,'0')}`;
const people:Person[]=['Ava','Ben','Cara','Devin','Eira','Finn','Gina','Hugo','Isla'].map((n,i)=>({memberId:id(101+i),name:n+' Example',status:i===5?'inactive':'active',departments:i===0?['Usher Brothers']:[]}));

test('the backup is read into services, rosters, settings and setlists; the rest is only counted',()=>{
 const d=readBackup(backup());
 assert.deepEqual(d.services.map(s=>[s.date,s.label,s.time,s.duties.length]),[[PAST,'Morning','09:00',3],[PAST2,'Evening','19:30',2],[SOON,'Morning','09:00',3]]);
 assert.deepEqual(d.takes.map(t=>t.duty),['Usher #1','Usher #2','Usher #2']);
 assert.deepEqual(d.weeklyAway,[{name:'Ava Example',period:'Evening'},{name:'Ava Example',period:'Early Morning'}]);
 assert.deepEqual(d.daysOff.map(x=>x.day).sort(),[SOON,LATER].sort(),'"*" is the whole day');
 assert.deepEqual(d.serviceAvailability,[{name:'Ava Example',day:SOON,label:'Morning',available:true},{name:'Ava Example',day:FAR,label:'Afternoon',available:false}],
  'one service keeps its own setting, also on a day with no service in the backup');
 assert.deepEqual(d.defaults,[{duty:'Usher #1',name:'Ava Example'}]);
 assert.deepEqual(d.pairs,[{a:'Usher #1',b:'Lobby Security'}]);
 assert.deepEqual(d.manualOnly,[{name:'Cara Example',department:'usher-brothers'}]);
 assert.deepEqual(d.setlists,[{date:PAST,label:'Morning',worship:'Sabbath Day',songs:['001','002','001']}]);
 assert.equal(d.notMoved.requests,1);assert.equal(d.notMoved.coverAsks,1);assert.equal(d.notMoved.notifyPrefs,1);
 assert.equal(d.notMoved['services that are cancelled or unreadable'],1);
 assert.equal(d.notMoved['inactive roster entries'],1);
 assert.equal(d.notMoved['song plans for services still to come'],1,'a planned list is not song history');
});

test('song history from the day of the move: a list marked sung counts, a plan or an unmarked list does not',()=>{
 const day='2027-01-09',doc=(label:string,status?:string)=>({date:day,serviceLabel:label,songs:['001'],...(status?{status}:{})});
 const d=readBackup({documents:{'setlists/a':doc('Morning','sung'),'setlists/b':doc('Afternoon'),'setlists/c':doc('Evening','planned')}},day);
 assert.deepEqual(d.setlists.map(s=>s.label),['Morning']);
 assert.equal(d.notMoved['song plans for services still to come'],2);
});

test('a service with no kind of worship is a Sabbath Day, as everywhere in lvz.app',()=>{
 const d=readBackup({documents:{'schedule/x':{date:'2027-01-09',service:'Morning',assignments:{}}}},'2027-01-01');
 assert.equal(d.services[0].worship,'Sabbath Day');
});

test('a roster member with no duties yet is still checked and placed in their department',()=>{
 const d=readBackup({documents:{'departments/usher-brothers/members/u9':{departmentId:'usher-brothers',memberName:'Isla Example',duties:[],active:true}}},'2027-01-01');
 assert.deepEqual(namesIn(d),['Isla Example']);
 const {ids}=mapNames(namesIn(d),people);
 assert.deepEqual(buildPayload(d,ids,{dryRun:true,placeMembers:true,people}).memberships,[{memberId:id(109),department:'usher-brothers'}]);
});

test('the name map check settles each name once, or says why not; a private map settles the rest',()=>{
 const d=readBackup(backup());
 const names=namesIn(d);
 assert.equal(names.length,6,'spacing and case do not make a second name');
 let r=mapNames(names,people);
 assert.deepEqual(r.problems,[{name:'Zed Nobody',reason:'unknown'}]);
 assert.equal(r.ids.get(nameKey('Ben example')),id(102));
 const twin=[...people,{memberId:id(120),name:'Gina  Example',status:'active',departments:[]}];
 assert.deepEqual(mapNames(names,twin).problems.map(p=>p.reason).sort(),['shared','unknown']);
 r=mapNames(names,twin,{'Gina Example':id(107),'zed nobody':'skip'});
 assert.deepEqual(r.problems,[]);assert.equal(r.ids.get(nameKey('Gina Example')),id(107));assert.equal(r.ids.get(nameKey('Zed Nobody')),null);
 assert.deepEqual(mapNames(names,people,{'Zed Nobody':id(999)}).problems,[{name:'Zed Nobody',reason:'bad-map'}]);
 assert.ok(mapNames(['Ava Example'],people,{},true).problems.some(p=>p.reason==='undecided'),'with the match list, an undecided name is never matched by its spelling');
 const s=summary(d,mapNames(names,people).problems);
 assert.equal(s.unknownNames,1);assert.ok(!JSON.stringify(s).includes('Example'),'the printed summary has no names');
});

test('the payload carries member ids, never names, and unmatched duties stay empty',()=>{
 const d=readBackup(backup());const {ids}=mapNames(namesIn(d),people);
 const p=buildPayload(d,ids,{dryRun:true,placeMembers:true,people});
 assert.ok(!JSON.stringify(p).includes('Example'));
 assert.deepEqual(p.services[0].duties,[{duty:'Usher #1',memberId:id(101)},{duty:'Usher #2',memberId:null},{duty:'Lobby Security',memberId:id(102)}]);
 assert.deepEqual(p.takes,[{memberId:id(101),duty:'Usher #1'},{memberId:id(101),duty:'Usher #2'},{memberId:id(103),duty:'Usher #2'}]);
 assert.deepEqual(p.memberships,[{memberId:id(103),department:'usher-brothers'}],'Ava is already placed');
 assert.equal(buildPayload(d,ids,{dryRun:false}).memberships,undefined);
});

test('side by side: no differences when lvz.app matches, and each kind of difference is named without names',()=>{
 const d=readBackup(backup());const {ids}=mapNames(namesIn(d),people);
 const duties={'usher #1':'usher_1','usher #2':'usher_2','lobby security':'lobby_security','sermon':'opening_prayer'};
 const lvz=[{date:SOON,time:'09:00',label:'Morning',worship:'Sabbath Day',duties:{usher_1:id(101),usher_2:id(103)}}];
 const range={from:SOON,to:SOON};
 const clean=compare(d,lvz,ids,duties,range);
 assert.deepEqual(clean.differences.map(x=>x.kind),['duty-unknown'],'only the made-up "Not A Duty" cell');
 assert.equal(clean.cells,2);
 const changed=compare(d,[{...lvz[0],time:'10:00',duties:{usher_1:id(102),lobby_security:id(102)}}],ids,duties,range);
 assert.deepEqual(changed.differences.map(x=>x.kind).sort(),['duty-different','duty-extra','duty-missing','duty-unknown','time']);
 const missing=compare(d,[{date:SOON,time:'19:30',label:'Evening',worship:'Third Day',duties:{}}],ids,duties,range);
 assert.deepEqual(missing.differences.map(x=>x.kind).sort(),['duty-unknown','missing-in-lvz','only-in-lvz']);
 const otherKind=compare(d,[{...lvz[0],worship:'Third Day'}],ids,duties,range);
 assert.deepEqual(otherKind.differences.map(x=>x.kind).sort(),['duty-unknown','worship'],'a different kind of worship is a difference');
 const twice=compare(d,[{...lvz[0],time:'10:00',duties:{}},lvz[0]],ids,duties,range);
 assert.deepEqual(twice.differences.map(x=>x.kind).sort(),['duty-unknown','only-in-lvz'],'a second service at the same date and label is reported');
 assert.ok(!JSON.stringify(changed).includes('Example'));
});

test('conflicting duty aliases block a match even when the last name is assigned',()=>{
 const date='2027-01-09',range={from:date,to:date};
 const aliases={sermon:'opening_prayer','opening prayer':'opening_prayer'};
 const fixture=(name:string)=>readBackup({documents:{'schedule/a':{
  date,service:'Morning',time:'09:00',assignments:{Sermon:'Ava Example','Opening Prayer':name},
 }}});
 const lvz=[{date,time:'09:00',label:'Morning',worship:'Sabbath Day',duties:{opening_prayer:id(102)}}];
 const old=fixture('Ben Example'),{ids}=mapNames(namesIn(old),people);
 const result=compare(old,lvz,ids,aliases,range);
 assert.equal(result.cells,2);
 assert.ok(result.differences.some(x=>x.kind==='duty-alias-conflict'));
 assert.ok(!JSON.stringify(result).includes('Example'));
 const same=fixture('Ava Example');
 assert.deepEqual(compare(same,[{...lvz[0],duties:{opening_prayer:id(101)}}],ids,aliases,range),
  {differences:[],services:1,cells:2},'two names for the same duty and member agree');
});

test('a matching target cannot hide defaulted clocks or discarded source assignments',()=>{
 const date='2027-01-09',range={from:date,to:date};
 const schedule={date,service:'Morning'};
 const old=readBackup({documentCount:5,documents:{
  'schedule/a':{...schedule,time:'invalid clock',assignments:{'Usher #1':'Ava Example','secret invalid label':{name:'Ben Example'},'':'Cara Example',Open:null,Empty:''}},
  'schedule/b':{...schedule,service:'Evening',assignments:[]},
  'schedule/c':{...schedule,service:'private invalid label'},
  'schedule/d':{...schedule,date:'2027-02-30'},
  'schedule/e':{...schedule,date:'2027-02-06',service:'Morning',time:'invalid clock',assignments:{}},
 }});
 const {ids}=mapNames(namesIn(old),people);
 const lvz:LvzService[]=[
  {date,time:'09:00',label:'Morning',worship:'Sabbath Day',duties:{usher_1:id(101)}},
  {date,time:'19:30',label:'Evening',worship:'Sabbath Day',duties:{}},
 ];
 const result=compare(old,lvz,ids,{'usher #1':'usher_1'},range);
 assert.deepEqual(result.differences.map(x=>x.kind).sort(),[
  'source-assignment-unreadable','source-assignment-unreadable','source-assignment-unreadable',
  'source-service-unreadable','source-service-unreadable','source-time-defaulted','source-time-invalid',
 ]);
 assert.ok(!JSON.stringify(result).includes('private'));
 assert.ok(!JSON.stringify(result).includes('Example'));
});

test('missing documents, row count mismatches, duplicate services and invalid local clocks appear as differences',()=>{
 const range={from:'2027-01-01',to:'2027-12-31'};
 const kinds=(fixture:unknown)=>compare(readBackup(fixture),[],new Map(),{},range).differences.map(x=>x.kind);
 assert.deepEqual(kinds({}),['backup-unreadable']);
 assert.deepEqual(kinds({documents:{},documentCount:1}),['source-row-count']);
 const service={date:'2027-01-09',service:'Morning',time:'09:00',assignments:{}};
 const found=kinds({documents:{
  'schedule/a':service,'schedule/b':service,
  'schedule/c':{...service,date:'2027-03-14',time:'02:30'},
  'schedule/d':{...service,date:'2027-11-07',time:'01:30'},
  'schedule/a/nested/unhandled':service,
 }});
 assert.equal(found.filter(kind=>kind==='source-time-invalid').length,2);
 assert.ok(found.includes('source-service-duplicate'));
 assert.ok(found.includes('source-service-unreadable'));
});
