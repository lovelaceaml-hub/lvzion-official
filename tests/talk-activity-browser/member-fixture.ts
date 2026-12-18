import {cookies} from 'next/headers';

const n=(suffix:number)=>'10000000-0000-4000-8000-'+String(suffix).padStart(12,'0');
const at='2026-12-18T23:30:00.000Z';
const talk=[
 {id:'reply',kind:'reply',spaceId:n(1),messageId:n(2),threadId:n(3),actorName:'Casey Lin',spaceName:'North Valley Unit 2 chat',occurredAt:at},
 {id:'mention',kind:'mention',spaceId:n(1),messageId:n(4),threadId:null,actorName:'Morgan Reed',spaceName:'North Valley group board',occurredAt:'2026-12-18T22:40:00.000Z'},
 {id:'reaction',kind:'reaction',spaceId:n(5),messageId:n(6),threadId:null,actorName:'Riley Park',spaceName:'Media and Weekend Service team',occurredAt:'2026-12-18T22:20:00.000Z'},
];
const notices={
 today:'2026-12-18',canPost:false,canPostEveryone:false,groups:[],departments:[],
 items:[
  {id:n(7),title:'Updated arrival time',body:'Fictional notice body',createdAt:'2026-12-18T23:40:00.000Z',
   audience:{kind:'group',id:n(8),name:'North Valley group'},canAcknowledge:true,acknowledged:false,startsOn:null,endsOn:null},
  {id:n(9),title:'Manager preview only',body:'Fictional manager preview',createdAt:at,
   audience:{kind:'department',id:n(10),name:'Other department'},canAcknowledge:false,acknowledged:false,startsOn:null,endsOn:null},
 ],
};
const scenario=async()=>(await cookies()).get('lvz-activity-fixture')?.value;
export async function memberClient(){
 const mode=await scenario();
 if(mode==='signed-out')return null;
 return {rpc:async(name:string)=>{
  if(name==='talk_activity'){
   if(mode==='missing-talk'||mode==='missing-both')return {data:null,error:{code:'PGRST202'}};
   if(mode==='denied')return {data:null,error:{code:'42501'}};
   if(mode==='offline')return {data:null,error:{code:'XX000'}};
   return {data:{items:mode==='revoked'?talk.slice(2):mode==='empty'?[]:talk,hasMore:false},error:null};
  }
  if(name==='announcements_acknowledgment_workspace'){
   if(mode==='missing-notices'||mode==='missing-both')return {data:null,error:{code:'42883'}};
   return {data:mode==='empty'||mode==='revoked'?{...notices,items:[]}:notices,error:null};
  }
  throw Error('Unexpected fixture RPC');
 }};
}
export async function noticeFixture(){
 const mode=await scenario();
 return mode==='revoked'?{...notices,items:[]}:notices;
}
