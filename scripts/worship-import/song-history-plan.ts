import {validDate,vegasToday} from '../../lib/las-vegas-time.ts';

type Use = {date:string;service:string;backfilled?:boolean};
type SourceSetlist = {date:string;serviceLabel:string;worshipType?:string;worship?:string;status:string;songs:string[]};
export type SongHistorySource = {
 capturedAt:string;
 setlists:Record<string,SourceSetlist>;
 songStats:Record<string,{songId:string;timesSung:number;history:Use[]}>;
};
const songPattern=/^[a-z0-9][a-z0-9-]{0,119}$/;
const servicePattern=/^[a-z0-9][a-z0-9_-]{0,119}$/;

export function planSongHistory(source:SongHistorySource,catalog:ReadonlySet<string>){
 const capture=new Date(source?.capturedAt);
 if(!Number.isFinite(capture.getTime())||!source.setlists||!source.songStats)throw new Error('Invalid song history snapshot.');
 const through=vegasToday(capture);
 const uses=new Map<string,{date:string;songs:Set<string>;backfill:boolean}>();
 for(const [key,stats] of Object.entries(source.songStats)){
  if(!songPattern.test(key)||!catalog.has(key)||key!==stats.songId)throw new Error('Song history is missing a catalog match.');
  if(!Array.isArray(stats.history)||stats.timesSung!==stats.history.length)throw new Error('Song history totals do not match the stored entries.');
  for(const event of stats.history){
   const {service,date}=event;
   if(!servicePattern.test(service)||typeof date!=='string'||!validDate(date)||date>through)throw new Error('Invalid song service key or date.');
   const backfill=service===`backfill-${date}-${key}`;
   if((event.backfilled||service.startsWith('backfill-'))&&!backfill)throw new Error('Invalid standalone song history key.');
   const list=uses.get(service)??{date,songs:new Set<string>(),backfill};
   if(list.date!==date||list.backfill!==backfill||list.songs.has(key))throw new Error('Duplicate or conflicting song history entries.');
   list.songs.add(key);
   uses.set(service,list);
  }
 }
 const setlists:{setlist_key:string;sung_on:string;service_label:string;worship_type:string;source:'import'}[]=[];
 const songRows:{setlist_key:string;position:number;song_key:string}[]=[];
 let backfills=0,sungListsWithoutHistory=0,historyOnlySongs=0,setlistOnlySongs=0,alternateServiceKeys=0;
 for(const [key,{date,songs,backfill}] of uses){
  const sourceList=source.setlists[key];
  if(!backfill&&(!sourceList||sourceList.status!=='sung'||sourceList.date!==date))throw new Error('Song history has no matching sung setlist.');
  if(songs.size>60)throw new Error('A historical setlist exceeds target capacity.');
  const label=backfill?'Manual history':sourceList.serviceLabel?.trim();
  const worship=backfill?'Worship':(sourceList.worshipType??sourceList.worship)?.trim()||'Worship';
  if(!label||label.length>40||worship.length>120)throw new Error('A historical setlist has invalid display fields.');
  if(!backfill&&!Array.isArray(sourceList.songs))throw new Error('A historical setlist has no song order.');
  const original=new Set(backfill?[]:sourceList.songs);
  const ordered=[...original].filter(song=>songs.has(song));
  const missing=[...songs].filter(song=>!original.has(song)).sort();
  if(backfill)backfills++;
  else {
   if(key!==date+'_'+label.toLowerCase().replace(/[^a-z0-9]+/g,'-'))alternateServiceKeys++;
   historyOnlySongs+=missing.length;
  }
  for(const song of original)if(!songs.has(song))setlistOnlySongs++;
  setlists.push({setlist_key:key,sung_on:date,service_label:label,worship_type:worship,source:'import'});
  [...ordered,...missing].forEach((song,index)=>songRows.push({setlist_key:key,song_key:song,position:index+1}));
 }
 for(const [key,list] of Object.entries(source.setlists))if(list.status==='sung'&&!uses.has(key)){
  if(!Array.isArray(list.songs))throw new Error('A historical setlist has no song order.');
  sungListsWithoutHistory++;
  setlistOnlySongs+=new Set(list.songs).size;
 }
 return {setlists,songRows,counts:{setlists:setlists.length,uses:songRows.length,backfills,alternateServiceKeys,historyOnlySongs,setlistOnlySongs,sungListsWithoutHistory,
  plannedLists:Object.values(source.setlists).filter(list=>list.status==='planned').length}};
}
