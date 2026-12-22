import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readAnnouncementActivity} from '../../lib/announcements/activity.ts';

const TODAY='2026-12-18';
const id=(n:number)=>`d1111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const fixture=(n:number,overrides:Record<string,unknown>={})=>({
 id:id(n),title:`Fictional notice ${n}`,createdAt:'2026-12-17T18:00:00+00:00',startsOn:null,endsOn:null,
 canAcknowledge:true,acknowledged:false,...overrides,
});
const workspace=(items:unknown[])=>({data:{today:TODAY,items},error:null});

test('Activity uses the member acknowledgment RPC and returns a minimal, deduplicated notice shape',async()=>{
 const calls:string[]=[];
 const items=await readAnnouncementActivity(async name=>{
  calls.push(name);
  return workspace([
   fixture(3),
   fixture(2,{startsOn:TODAY,endsOn:TODAY,createdAt:'2026-12-18T01:30:00-08:00',
    audience:{kind:'group',id:id(9),name:'Fictional Group'},public:false,held:true,acknowledgmentCount:2,
    body:'Members-only details',link:'https://example.invalid',readerIds:[id(8)]}),
   fixture(2,{id:id(2).toUpperCase(),title:'Duplicate row'}),
   fixture(1),
  ]);
 });
 assert.deepEqual(calls,['announcements_acknowledgment_workspace']);
 assert.deepEqual(items.map(row=>row.announcementId),[id(2),id(1),id(3)]);
 assert.deepEqual(items[0],{
  id:`announcement:${id(2)}`,kind:'notice',announcementId:id(2),title:'Fictional notice 2',
  occurredAt:'2026-12-18T09:30:00.000Z',href:'/modules/announcements',
 });
});

test('Activity drops manager or author read access alone, acknowledged items, and notices outside today',async()=>{
 const response=workspace([
  fixture(1,{canAcknowledge:false,canPin:true,canRemove:true,acknowledgmentCount:6}),
  fixture(2,{acknowledged:true}),
  fixture(3,{startsOn:'2026-12-19'}),
  fixture(4,{endsOn:'2026-12-17'}),
  fixture(5,{canAcknowledge:undefined}),
  fixture(6,{acknowledged:undefined}),
  fixture(7,{startsOn:'bad'}),
  fixture(8,{createdAt:'bad'}),
  fixture(9,{title:'  '}),
  null,
  {id:'bad'},
 ]);
 assert.deepEqual(await readAnnouncementActivity(async()=>response),[]);
});

test('Each Activity read reflects a saved acknowledgment, a lost audience, and a removed notice',async()=>{
 const accessible=[fixture(1),fixture(2),fixture(3),fixture(4)];
 let snapshot=workspace(accessible);
 const rpc=async()=>snapshot;
 assert.equal((await readAnnouncementActivity(rpc)).length,4);
 snapshot=workspace([fixture(1,{acknowledged:true}),fixture(2,{canAcknowledge:false}),fixture(4)]);
 assert.deepEqual((await readAnnouncementActivity(rpc)).map(item=>item.announcementId),[id(4)]);
});

test('Conflicting duplicate rows cannot bring an ineligible or acknowledged notice back',async()=>{
 const pending=fixture(1),revoked=fixture(1,{canAcknowledge:false});
 const pending2=fixture(2),acknowledged=fixture(2,{acknowledged:true});
 const response=workspace([revoked,pending,pending2,acknowledged,pending2,fixture(3)]);
 assert.deepEqual((await readAnnouncementActivity(async()=>response)).map(item=>item.announcementId),[id(3)]);
});

test('Unavailable RPCs, revoked sessions, and invalid responses yield no Activity rows',async()=>{
 for(const code of ['PGRST202','42501','XX000']){
  assert.deepEqual(await readAnnouncementActivity(async()=>({...workspace([fixture(1)]),error:{code}})),[]);
 }
 assert.deepEqual(await readAnnouncementActivity(async()=>{throw Error('Network unavailable');}),[]);
 assert.deepEqual(await readAnnouncementActivity(async()=>({data:{items:[fixture(1)]},error:null})),[]);
});
