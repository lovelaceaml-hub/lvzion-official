import assert from 'node:assert/strict';
import {test} from 'node:test';
import {preachingAlerts,alertSession} from '../../lib/preaching/alerts.ts';
import type {Session,Workspace} from '../../lib/preaching/contract.ts';

const now=Date.parse('2026-12-16T18:00:00Z');// 10:00 in Las Vegas, a Wednesday
const at=(h:number)=>new Date(now+h*3600_000).toISOString();
function session(id:string,o:Partial<Session>&{self?:Partial<Session['participants'][number]>}={}):Session{
 const {self,...rest}=o;
 return {id,version:1,start:at(2),end:at(3),phase:'published',origin:'member',needsPartner:false,mine:true,createdBySelf:true,creator:'You',
  leads:false,reviewed:false,rejectReason:null,place:null,changeReason:null,report:null,
  participants:[{id:'m',name:'You',self:true,response:'accepted',responseVersion:1,reconfirm:false,free:null,dayCheck:null,...self}],...rest};
}
const ws=(mine:Session[],review:Session[]|null=null)=>({mine,review} as unknown as Workspace);

test('items for answering, the day check, results and reviews, without names or notes',()=>{
 const items=preachingAlerts(ws([
  session('a',{self:{response:'pending'}}),
  session('b'),
  session('c',{start:at(-3),end:at(-2)}),
  session('d',{self:{dayCheck:{answer:'coming',version:1,at:at(-1)}}}),
  session('e',{start:at(30),end:at(31)}),
 ],[session('r',{mine:false,leads:true}),session('s',{mine:false,leads:true,reviewed:true}),session('p',{mine:false,leads:true,phase:'proposal',start:at(-2),end:at(-1)})]),now);
 assert.deepEqual(items.map(i=>[i.key,i.state]),[
  ['preach:respond:a','bell'],['preach:day:b','bell'],['preach:report:c','info'],['preach:review:r','mail']]);
 assert.ok(items.every(i=>!i.clearsOnSeen&&!/You/.test(i.title+i.detail)));
 assert.equal(alertSession('preach:review:r'),'r');
});
test('nothing waiting gives no items',()=>{assert.deepEqual(preachingAlerts(ws([]),now),[]);});
