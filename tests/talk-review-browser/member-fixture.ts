import {cookies} from 'next/headers';

const ids={
 pending:'10000000-0000-4000-8000-000000000041',
 history:'10000000-0000-4000-8000-000000000042',
 reporter:'10000000-0000-4000-8000-000000000043',
};
const createdAt='2026-12-18T23:00:00Z';
const closedAt='2026-12-19T00:30:00Z';
const reporter={id:ids.reporter,name:'Fictional Casey Lin'};
const unrelated={roomName:'Fictional private room',file:'Fictional attachment.pdf',context:'Fictional surrounding message'};
type Resolution='dismissed'|'removed';
const testState=globalThis as typeof globalThis&{talkReviewFixture?:Map<string,Resolution>};
const resolutions=testState.talkReviewFixture??=new Map<string,Resolution>();
const ok=(data:unknown)=>({data,error:null});
const error=(code:string)=>({data:null,error:{code}});

export async function memberClient(){
 const jar=await cookies();
 const role=jar.get('review-role')?.value;
 if(!role||role==='signed-out')return null;
 const key=jar.get('review-fixture')?.value??'default';
 const allowed=role==='owner'||role==='moderator';
 return {rpc:async(name:string,args:Record<string,unknown>={})=>{
  if(role==='missing')return error('PGRST202');
  const outcome=resolutions.get(key);
  const open={id:ids.pending,createdAt,closedAt:outcome?closedAt:null,outcome:outcome??null};
  const history={id:ids.history,createdAt,closedAt,outcome:'expired'};
  if(name==='talk_report_queue')return ok({openCount:allowed&&!outcome?1:0,cases:allowed?
   [{...open,reporter,text:'Fictional queue-only private text',...unrelated},{...history,reporter,...unrelated}]:[]});
  if(!allowed||args.p_report_id!==ids.pending&&args.p_report_id!==ids.history)return error('42501');
  if(name==='talk_report_get'){
   const row=args.p_report_id===ids.history?history:open;
   return ok({...row,reporter,reason:'Fictional personal information report',text:'Fictional reported post',
    canRemove:row.closedAt===null,...unrelated});
  }
  if(name==='talk_report_resolve'){
   if(outcome||args.p_report_id!==ids.pending)return error('23505');
   if(args.p_confirm!==true||args.p_outcome!=='removed'&&args.p_outcome!=='dismissed')return error('22023');
   resolutions.set(key,args.p_outcome);
   return ok({id:ids.pending,outcome:args.p_outcome});
  }
  throw new Error('Unexpected fictional RPC');
 }};
}
