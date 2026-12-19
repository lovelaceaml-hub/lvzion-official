import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBoard} from '../../lib/worship-duty/board-contract.ts';
import {boardFixture} from '../browser/worship-fixture.ts';
import {parseWorkspace} from '../../lib/worship-duty/api-contract.ts';
import {parseSetupState} from '../../lib/worship-duty/setup-contract.ts';
import {allDepartments,departmentOf,dutyLabel} from '../../lib/worship-duty/domain.ts';
import {computeAlerts} from '../../lib/worship-duty/alerts.ts';
import type {Duty} from '../../lib/worship-duty/domain.ts';

// The catalog is editable (owner-added duties and departments), so the older screens must not refuse it.
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
test('the workspace accepts more than 80 duties and an owner-added duty and department',()=>{
 const assignments=Array.from({length:81},(_,i)=>({dutyId:i===0?'lobby_greeter':`duty_${i}x`,filled:false,isMine:false,memberId:null,name:'',availabilityConflict:null}));
 const ws=parseWorkspace({memberId:id(1),timezone:'America/Los_Angeles',now:'2027-01-01T00:00:00Z',manageDepartments:['Demo Hospitality'],
  services:[{id:id(2),worship:'Sabbath Day',period:'Morning',startsAt:'2027-01-02T17:00:00Z',endsAt:'2027-01-02T19:00:00Z',status:'published',version:1,canPlan:false,assignments}],
  requests:[],daysOff:[],availabilityVersion:0,programs:[]});
 assert.equal(ws.services[0].assignments.length,81);
 assert.equal(dutyLabel('lobby_greeter' as Duty),'Lobby greeter');
 assert.throws(()=>parseWorkspace({...JSON.parse(JSON.stringify(ws)),services:[{...ws.services[0],assignments:[{...assignments[0],dutyId:'Bad Key'}]}]}));
});
test('the board accepts a service with more than 80 catalog duties',()=>{
 const base=parseBoard(boardFixture('white'));
 const service=base.services[0];
 const duties=Array.from({length:81},(_,i)=>({...service.duties[0],dutyId:`duty_${i}x`}));
 assert.equal(parseBoard({...base,services:[{...service,duties}]}).services[0].duties.length,81);
});
test('Setup accepts a department the owner added',()=>{
 const s=parseSetupState({version:1,departments:['Usher Brothers','Demo Hospitality'],membersHasMore:false,songsHasMore:false,servicesHasMore:false,services:[],songs:[],
  members:[{id:id(3),name:'Ava Example',departments:['Demo Hospitality'],duties:['lobby_greeter'],hasAccess:true,managerDepartments:[],manualDepartments:[],songEditor:false,availabilityVersion:0,serviceAvailability:[]}]});
 assert.deepEqual(s.departments,['Usher Brothers','Demo Hospitality']);
});
test('with the catalog in the workspace, an owner-added duty shows under its own department and counts for its leaders',()=>{
 const now=new Date().toISOString(),start=new Date(Date.now()+2*86400000).toISOString(),end=new Date(Date.now()+2*86400000+7200000).toISOString();
 const ws=parseWorkspace({memberId:id(1),timezone:'America/Los_Angeles',now,manageDepartments:['Demo Hospitality'],
  services:[{id:id(2),worship:'Sabbath Day',period:'Morning',startsAt:start,endsAt:end,status:'published',version:1,canPlan:false,
   assignments:[{dutyId:'lobby_greeter',filled:false,isMine:false,memberId:null,name:'',availabilityConflict:null}]}],
  requests:[],daysOff:[],availabilityVersion:0,programs:[],duties:[{id:'usher_1',label:'Usher #1',department:'Usher Brothers'},{id:'lobby_greeter',label:'Lobby Greeter',department:'Demo Hospitality'}]});
 assert.equal(dutyLabel('lobby_greeter' as Duty),'Lobby Greeter');
 assert.equal(departmentOf('lobby_greeter' as Duty),'Demo Hospitality');
 assert.ok(allDepartments().includes('Demo Hospitality' as never));
 assert.ok(computeAlerts(ws,null).items.some(i=>i.key==='empty'),'its leaders see the open duty');
});
