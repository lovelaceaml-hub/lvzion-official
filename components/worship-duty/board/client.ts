'use client';
// Talks to /api/worship-duty/board. Every answer is checked on arrival; a refusal keeps the server's plain sentence.
import {WorshipError,parseBoard,parseCatalog,parseSwapOptions} from '../../../lib/worship-duty/board-contract';
import type {Board,SwapOptions} from '../../../lib/worship-duty/board-contract';
import {parsePlan,type PlanData} from '../../../lib/worship-duty/plan-contract';
import {parseCoverAsks,parseCoverCandidates,type CoverAsks,type CoverCandidates} from '../../../lib/worship-duty/cover-ask-contract';
import {parseFeedback,type Feedback} from '../../../lib/worship-duty/feedback-contract';
import {parseLyrics,parseSetlists,parseSongBook,parseSongHistory,type LyricsMatches,type SetlistHistory,type SongBook,type SongHistory} from '../../../lib/worship-duty/song-contract';
export type WriteGroup='duty'|'cover'|'board'|'catalog'|'services'|'manage'|'batch'|'songs'|'coverAsk'|'feedback';
export type BoardClient={board:(from:string,to:string)=>Promise<Board>;swapOptions:(serviceId:string,dutyId:string)=>Promise<SwapOptions>;plan:(department:string,from:string,to:string)=>Promise<PlanData>;catalog:()=>Promise<Board['catalog']>;coverAsks:()=>Promise<CoverAsks>;feedback:()=>Promise<Feedback>;coverCandidates:(serviceId:string,dutyId:string)=>Promise<CoverCandidates>;songBook:()=>Promise<SongBook>;songHistory:(key:string)=>Promise<SongHistory>;setlists:(from:string,to:string)=>Promise<SetlistHistory>;lyricsSearch:(query:string)=>Promise<LyricsMatches>;lyrics:(key:string)=>Promise<{key:string;body:string|null}>;write:(group:WriteGroup,command:Record<string,unknown>)=>Promise<unknown>};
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
  coverAsks:async()=>parseCoverAsks(await call(`${URL_BASE}?read=coverAsks`)),
  feedback:async()=>parseFeedback(await call(`${URL_BASE}?read=feedback`)),
  coverCandidates:async(serviceId,dutyId)=>parseCoverCandidates(await call(`${URL_BASE}?read=coverCandidates&serviceId=${encodeURIComponent(serviceId)}&dutyId=${encodeURIComponent(dutyId)}`)),
  songBook:async()=>parseSongBook(await call(`${URL_BASE}?read=songBook`)),
  songHistory:async key=>parseSongHistory(await call(`${URL_BASE}?read=songHistory&key=${encodeURIComponent(key)}`)),
  setlists:async(from,to)=>parseSetlists(await call(`${URL_BASE}?read=setlists&from=${from}&to=${to}`)),
  lyricsSearch:async query=>parseLyrics(await call(`${URL_BASE}?read=lyricsSearch&q=${encodeURIComponent(query)}`)),
  lyrics:async key=>{const o=await call(`${URL_BASE}?read=lyrics&key=${encodeURIComponent(key)}`) as {key?:unknown;body?:unknown};if(typeof o?.key!=='string'||(o.body!==null&&typeof o.body!=='string'))throw new WorshipError('Worship Duty sent an unexpected answer.',502,'contract');return{key:o.key,body:o.body as string|null};},
  write:async(group,command)=>call(URL_BASE,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({group,command})}),
 };
}
