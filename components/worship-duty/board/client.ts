'use client';
// Talks to /api/worship-duty/board. Every answer is checked on arrival; a refusal keeps the server's plain sentence.
import {WorshipError,parseBoard,parseCatalog,parseSwapOptions} from '../../../lib/worship-duty/board-contract';
import type {Board,SwapOptions} from '../../../lib/worship-duty/board-contract';
import {parsePlan,type PlanData} from '../../../lib/worship-duty/plan-contract';
export type WriteGroup='duty'|'cover'|'board'|'catalog'|'services'|'manage'|'batch';
export type BoardClient={board:(from:string,to:string)=>Promise<Board>;swapOptions:(serviceId:string,dutyId:string)=>Promise<SwapOptions>;plan:(department:string,from:string,to:string)=>Promise<PlanData>;catalog:()=>Promise<Board['catalog']>;write:(group:WriteGroup,command:Record<string,unknown>)=>Promise<unknown>};
const URL_BASE='/api/worship-duty/board';
async function call(input:string,init?:RequestInit){
 let response:Response;
 try{response=await fetch(input,{credentials:'same-origin',cache:'no-store',...init});}catch{throw new WorshipError('You seem to be offline. Nothing was saved.',0,'offline');}
 let data:unknown=null;try{data=await response.json();}catch{/* handled below */}
 if(!response.ok){const o=(data&&typeof data==='object'?data:{}) as {error?:string;code?:string};throw new WorshipError(o.error??'Worship Duty is unavailable right now.',response.status,o.code??'unavailable');}
 return data;
}
export function createBoardClient():BoardClient{
 return{
  board:async(from,to)=>parseBoard(await call(`${URL_BASE}?read=board&from=${from}&to=${to}`)),
  swapOptions:async(serviceId,dutyId)=>parseSwapOptions(await call(`${URL_BASE}?read=swapOptions&serviceId=${encodeURIComponent(serviceId)}&dutyId=${encodeURIComponent(dutyId)}`)),
  plan:async(department,from,to)=>parsePlan(await call(`${URL_BASE}?read=plan&department=${encodeURIComponent(department)}&from=${from}&to=${to}`)),
  catalog:async()=>parseCatalog(await call(`${URL_BASE}?read=catalog`)),
  write:async(group,command)=>call(URL_BASE,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({group,command})}),
 };
}
