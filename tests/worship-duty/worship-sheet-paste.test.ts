import test from 'node:test';
import assert from 'node:assert/strict';
import {inferYear,matchName,matchPaste,nameKey,parseTable,sheetCells,sheetDate} from '../../lib/worship-duty/sheet-paste.ts';
import type {PlanData} from '../../lib/worship-duty/plan-contract.ts';
import type {Catalog} from '../../lib/worship-duty/board-contract.ts';
// Drafting a month from pasted sheet rows (thread A1 Slice 5). Made-up people and dates only.
const id=(n:number)=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;

test('copied cells and CSV both read, quotes and line breaks included',()=>{
 assert.deepEqual(parseTable('Date\tService\tDuty\tMember\nSat, Jan 02\tMorning\tUsher #1\t"Ana ""A"" Example"\n\n'),[['Date','Service','Duty','Member'],['Sat, Jan 02','Morning','Usher #1','Ana "A" Example']]);
 assert.deepEqual(parseTable('a,"b,c",d\r\n1,"two\nlines",3'),[['a','b,c','d'],['1','two\nlines','3']]);
});

test('dates without a year take the year their weekday fits',()=>{
 assert.deepEqual(sheetDate('Sat, Jan 02'),{year:null,month:0,day:2,weekday:6});
 assert.deepEqual(sheetDate('Sat Jan 02'),{year:null,month:0,day:2,weekday:6});
 assert.deepEqual(sheetDate('May 02'),{year:null,month:4,day:2,weekday:null});
 assert.deepEqual(sheetDate('2027-01-02'),{year:2027,month:0,day:2,weekday:null});
 assert.equal(sheetDate('Feb 30'),null);assert.equal(sheetDate('Someday'),null);
 assert.equal(inferYear(0,2,'2026-12-18',6),'2027-01-02','January 2 2027 is a Saturday');
 assert.equal(inferYear(11,19,'2026-12-18',6),'2026-12-19');
 assert.equal(inferYear(0,2,'2026-12-18',null),'2027-01-02','closest without a weekday');
});

test('rows become one cell per duty, with plain warnings and blank members skipped',()=>{
 const rows=parseTable(['Date\tService\tWorship\tTime\tDuty\tMember','Sat, Jan 02\tMorning\tSabbath Day\t10:00 AM\tUsher #1\tAna Example',
  'Sat, Jan 02\tMorning\tSabbath Day\t10:00 AM\tUsher #2\t','Sat, Jan 09\tEvening\tThird Day\t8:00 PM\tUsher #1\tBen Example',
  'Someday\tEvening\tThird Day\t8:00 PM\tUsher #1\tBen Example','Sat, Jan 02\tMorning\tSabbath Day\t\tChoir Song\t001'].join('\n'));
 const {cells,warnings}=sheetCells(rows,'2026-12-18');
 assert.deepEqual(cells,[{row:2,date:'2027-01-02',label:'Morning',worship:'Sabbath Day',duty:'Usher #1',member:'Ana Example'}]);
 assert.deepEqual(warnings,['Rows for "Sat, Jan 09" were skipped: Third Day is on a Tuesday.','"Someday" is not a date this tool reads.']);
 assert.match(sheetCells(parseTable('Date\tDuty\nx\ty'),'2026-12-18').warnings[0],/needs Date, Service, Duty and Member/);
 assert.match(sheetCells(parseTable('Date\tDate\tService\tDuty\tMember'),'2026-12-18').warnings[0],/appears twice/);
});

test('names match without case, spaces or accents, and never guess between two people',()=>{
 assert.equal(nameKey('  José   EXAMPLE '),'jose example');
 const people=[{name:'Ana Example'},{name:'Ben Example'},{name:'Ben  example'}];
 assert.deepEqual(matchName(people,'ana example'),{person:people[0]});
 assert.deepEqual(matchName(people,'Ben Example'),{reason:'shared'});
 assert.deepEqual(matchName(people,'Cy Example'),{reason:'unknown'});
});

const later=new Date(Date.now()+20*86400000),day=later.toISOString().slice(0,10);
const sheetDay=later.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'2-digit',timeZone:'UTC'});
const catalog:Catalog={version:1,names:{'Back Usher':'usher_back'},departments:[
 {key:'Usher Brothers',label:'Usher Brothers',separate:false,active:true,duties:[{id:'usher_1',label:'Usher #1',kind:'usher',applies:'always',active:true},{id:'usher_back',label:'Usher Back',kind:'usher',applies:'always',active:true}]},
 {key:'Prayer',label:'Prayer',separate:false,active:true,duties:[{id:'closing_prayer',label:'Closing Prayer',kind:'prayer',applies:'always',active:true}]}]};
const plan:PlanData={now:new Date().toISOString(),department:'Usher Brothers',from:day.slice(0,8)+'01',to:day,version:1,pairVersion:0,owner:false,
 duties:[{id:'usher_1',label:'Usher #1',kind:'usher',active:true},{id:'usher_back',label:'Usher Back',kind:'usher',active:true}],defaults:{},pairs:[],
 roster:[{memberId:id(1),name:'Ana Example',active:true,duties:['usher_1','usher_back'],manualOnly:false,weeklyAway:[],unavailable:[]},
  {memberId:id(2),name:'Ben Example',active:true,duties:['usher_1'],manualOnly:false,weeklyAway:[],unavailable:[]},
  {memberId:id(3),name:'Cy Example',active:false,duties:['usher_1'],manualOnly:false,weeklyAway:[],unavailable:[]}],
 services:[{id:id(10),worship:'Sabbath Day',period:'Morning',startsAt:later.toISOString(),date:day,status:'published',version:3,inRange:true,applies:['usher_1','usher_back'],assignments:{usher_1:id(2)}},
  {id:id(11),worship:'Sabbath Day',period:'Evening',startsAt:new Date(later.getTime()+8*3600000).toISOString(),date:day,status:'draft',version:1,inRange:true,applies:['usher_1'],assignments:{usher_1:id(1)}}]};

test('what the sheet would change in one department, and every row that cannot be used',()=>{
 const rows=[['Date','Service','Worship','Duty','Member'],
  [sheetDay,'Morning','','Usher #1','ana example'],[sheetDay,'Morning','','Back Usher','Ana Example'],[sheetDay,'Evening','','Usher #1','Ana Example'],
  [sheetDay,'Morning','','Closing Prayer','Someone Else'],[sheetDay,'Morning','','Usher #9','Ana Example'],[sheetDay,'Afternoon','','Usher #1','Ana Example'],
  [sheetDay,'Morning','','Usher Back','Ben Example'],[sheetDay,'Evening','','Usher #1','Cy Example'],[sheetDay,'Morning','','Usher #1','Dee Example'],[sheetDay,'Morning','','Back Usher','Ana Example']];
 const {cells}=sheetCells(rows,new Date().toISOString().slice(0,10));
 assert.equal(cells.length,10);
 const r=matchPaste(cells,plan,catalog);
 assert.deepEqual(r.proposals,[{serviceId:id(10),duty:'usher_1',key:id(1),name:'Ana Example',replaces:'Ben Example'},{serviceId:id(10),duty:'usher_back',key:id(1),name:'Ana Example',replaces:null}]);
 assert.equal(r.same,1);assert.equal(r.otherDepartments,1);
 assert.deepEqual(r.problems.map(p=>p.reason),['No duty has this name.','No such service this month.','Ben Example does not take this duty yet (People).','Cy Example cannot use Worship Duty right now.','No one in this department has this name.','This duty appears twice; the first row is kept.']);
});

test('names in any script match exactly and an empty name matches nobody',()=>{
 const people=[{name:'김민수'},{name:'Ana Núñez'}];
 assert.deepEqual(matchName(people,'이영희'),{reason:'unknown'});
 assert.deepEqual(matchName(people,' 김민수 '),{person:people[0]});
 assert.deepEqual(matchName(people,'ana nunez'),{person:people[1]});
 assert.deepEqual(matchName([{name:'---'}],'...'),{reason:'unknown'});
});
