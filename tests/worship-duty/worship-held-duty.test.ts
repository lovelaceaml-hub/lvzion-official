import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseBoard,tasksFor} from '../../lib/worship-duty/board-contract.ts';
import {parseWorkspace} from '../../lib/worship-duty/api-contract.ts';
import {checks,parsePlan,runFill,saveChunks} from '../../lib/worship-duty/plan-contract.ts';
import {matchPaste} from '../../lib/worship-duty/sheet-paste.ts';
import {planCheck} from '../../lib/assistant/worship-little.ts';
import {boardFixture,fixture,planFixture,sid,THIRD} from '../browser/worship-fixture.ts';

test('held board labels obey visibility and do not become personal or cover duties',()=>{
 const raw=parseBoard(boardFixture('manager'));
 const d=raw.services[0].duties[1];
 Object.assign(d,{name:'Fictional Prior Roster',memberId:null,filled:true,matchPending:true,canCover:true,isMine:true});
 const manager=parseBoard(raw);
 assert.equal(manager.services[0].duties[1].name,'Fictional Prior Roster');
 assert.equal(manager.services[0].duties[1].isMine,false);
 assert.ok(!tasksFor(manager).cover.some(c=>c.service.id===sid(1)&&c.duty.dutyId===d.dutyId));
 assert.equal(parseBoard({...raw,me:{...raw.me,placed:false,manages:[]}}).services[0].duties[1].name,'Assigned member');
 assert.throws(()=>parseBoard({...raw,services:[{...raw.services[0],duties:[{...d,memberId:THIRD}]}]}));
 const workspace=parseWorkspace(fixture('manager').workspace);
 Object.assign(workspace.services[0].assignments[1],{name:d.name,memberId:null,filled:true,matchPending:true,isMine:true});
 const assignment=parseWorkspace(workspace).services[0].assignments[1];
 assert.equal(assignment.name,d.name);
 assert.equal(assignment.isMine,false);
 assert.equal(assignment.filled,true);
});

test('held duties are excluded from vacancy, Fill, Paste, save batches and Little proposals',()=>{
 const catalog=parseBoard(boardFixture('manager')).catalog;
 const plan=parsePlan(planFixture('manager','Usher Sisters'));
 const s=plan.services.find(x=>x.id===sid(1))!;
 s.heldDutyIds=['usher_front'];
 const draft=runFill(plan,catalog,'auto');
 assert.ok(!draft.proposals.some(x=>x.serviceId===s.id&&x.duty==='usher_front'));
 const pending=checks(plan,catalog).list.filter(x=>x.serviceId===s.id&&x.duties.includes('usher_front'));
 assert.deepEqual(pending.map(x=>[x.kind,x.memberId]),[['pending',null]]);
 const paste=matchPaste([{row:2,date:s.date,label:s.period,worship:'',duty:'Usher Front',member:'Fictional Member C'}],plan,catalog);
 assert.equal(paste.proposals.length,0);
 assert.match(paste.problems[0].reason,/Match pending/);
 assert.deepEqual(saveChunks(plan,[{serviceId:s.id,duty:'usher_front',key:THIRD}]),[]);
 assert.match(JSON.stringify(planCheck([{serviceId:s.id,dutyId:'usher_front',memberId:THIRD,expectedVersion:s.version}],plan)),/match is pending/);
});
