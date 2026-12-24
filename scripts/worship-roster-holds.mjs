#!/usr/bin/env node
// Roster only. No song payload, member grants or guessed identity mapping.
//   node scripts/worship-roster-holds.mjs load --backup /private/roster.json [--apply]
//   node scripts/worship-roster-holds.mjs compare --backup /private/roster.json --from YYYY-MM-DD --to YYYY-MM-DD
//   node scripts/worship-roster-holds.mjs refresh --backup /private/roster.json --from YYYY-MM-DD --to YYYY-MM-DD [--apply]
//   node scripts/worship-roster-holds.mjs attach --match-id UUID --match-version N [--apply]
//   node scripts/worship-roster-holds.mjs attach-all [--apply]
//   node scripts/worship-roster-holds.mjs release-unmatched [--match-id UUID ...] [--apply]
//        --match-id also opens the upcoming duties of a confirmed match that attach-all listed as blocked
// Switch day order: docs/worship-duty/SWITCH-RUNBOOK.md. Every --apply on the hosted database needs Anthony's yes for that run.
import {readFile} from 'node:fs/promises';
import {isAbsolute,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validDate,vegasToday} from '../lib/las-vegas-time.ts';
import {nameKey} from '../lib/worship-duty/sheet-paste.ts';
import {namesIn,readBackup} from './worship-import/import-plan.ts';
import {compare,inspectSource} from './worship-import/side-by-side.ts';
import {refreshPayload} from './worship-import/switch-day.ts';

const [mode,...args]=process.argv.slice(2);
const flag=key=>args.includes(key);
const value=key=>flag(key)?args[args.indexOf(key)+1]:undefined;
const byKind=issues=>issues.reduce((counts,issue)=>({...counts,[issue.kind]:(counts[issue.kind]??0)+1}),{});
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.SUPABASE_SECRET_KEY;
async function rpc(name,body){
 const response=await fetch(`${url}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!response.ok){
  // The database's own reason is safe to show for these functions: it never quotes a name.
  const reason=name.startsWith('worship_roster_hold_')?(await response.json().catch(()=>({}))).message:undefined;
  const error=new Error(`${name} failed (${response.status}).${typeof reason==='string'?' '+reason:''}`);
  throw Object.assign(error,{reason});
 }
 return response.json();
}
async function schedule(){
 const path=value('--backup');
 if(!path||!isAbsolute(path)||!relative(fileURLToPath(new URL('..',import.meta.url)),path).startsWith('../'))throw new Error('Use an absolute backup path outside the repository.');
 try{return readBackup(JSON.parse(await readFile(path,'utf8')));}
 catch{throw new Error('Could not read the private backup.');}
}
async function main(){
 if(!url||!key)throw new Error('Set the Supabase URL and server key for this run.');
 if(flag('--apply')&&process.env.LVZ_WORSHIP_DUTY_ENABLED!=='true')throw new Error('Worship Duty must be enabled for an apply run.');
 if(mode==='attach'){
  const id=value('--match-id'),version=Number(value('--match-version'));
  if(!id||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)||!Number.isSafeInteger(version)||version<1)throw new Error('Give the approved match row id and version.');
  console.log(JSON.stringify(await rpc('worship_roster_hold_attach',{p_match_id:id,p_expected_version:version,p_dry_run:!flag('--apply')})));
  return;
 }
 if(mode==='attach-all'){
  // One member at a time, so one refused name never holds up the others. Match ids only, never names.
  const totals={matches:0,pastAttached:0,upcomingAttached:0,alreadyAttached:0},blocked=[];
  for(const match of await rpc('worship_switch_matches',{})){
   if(match.state!=='confirmed'||!match.held)continue;
   try{
    const done=await rpc('worship_roster_hold_attach',{p_match_id:match.id,p_expected_version:match.version,p_dry_run:!flag('--apply')});
    totals.matches++;for(const k of ['pastAttached','upcomingAttached','alreadyAttached'])totals[k]+=done[k];
   }catch(error){blocked.push({matchId:match.id,held:match.held,reason:error.reason??'request failed'});}
  }
  console.log(JSON.stringify({dryRun:!flag('--apply'),...totals,blocked},null,1));
  if(blocked.length)process.exitCode=2;
  return;
 }
 if(mode==='release-unmatched'){
  const ids=args.flatMap((a,i)=>a==='--match-id'?[args[i+1]]:[]);
  if(ids.some(id=>!/^[0-9a-f-]{36}$/i.test(id??'')))throw new Error('Give the approved match ids.');
  const result=await rpc('worship_roster_hold_release',{p_dry_run:!flag('--apply'),p_match_ids:ids});
  console.log(JSON.stringify(result,null,1));
  if(result.namesNotListed)process.exitCode=2;
  return;
 }
 if(!['load','compare','refresh'].includes(mode))throw new Error('Choose load, compare, refresh, attach, attach-all or release-unmatched.');
 const source=await schedule();
 // Compare source labels as source labels. This map never contains member IDs.
 const labels=new Map(namesIn(source).map(name=>[nameKey(name),nameKey(name)]));
 const day=vegasToday(),ranged=mode!=='load';
 const from=ranged?value('--from'):day,to=ranged?value('--to'):day;
 if(!from||!to||!validDate(from)||!validDate(to)||from>to)throw new Error('Choose a valid comparison date range.');
 const baseline=await rpc('worship_roster_hold_compare',{p_from:from,p_to:to});
 if(mode==='load'){
  const {diffs}=inspectSource(source,labels,baseline.names);
  if(diffs.length){console.log(JSON.stringify({sourceIssues:byKind(diffs)}));process.exitCode=2;return;}
  const services=source.services.map(({date,time,label,worship,duties})=>({date,time,label,worship,duties}));
  console.log(JSON.stringify(await rpc('worship_roster_hold_load',{p:{dryRun:!flag('--apply'),services}})));
  return;
 }
 if(mode==='refresh'){
  const {diffs}=inspectSource(source,labels,baseline.names,{from,to});
  if(diffs.length){console.log(JSON.stringify({sourceIssues:byKind(diffs)}));process.exitCode=2;return;}
  const result=await rpc('worship_roster_hold_refresh',{p:refreshPayload(source,from,to,!flag('--apply'))});
  console.log(JSON.stringify(result,null,1));
  if(result.conflicts.length||result.namesNotListed)process.exitCode=2;
  return;
 }
 const services=baseline.services.map(service=>({...service,duties:{
  ...Object.fromEntries(Object.entries(service.duties).map(([duty,id])=>[duty,'member:'+id])),
  ...Object.fromEntries(Object.entries(service.legacyDuties).map(([duty,label])=>[duty,nameKey(label)])),
 }}));
 const report=compare(source,services,labels,baseline.names,{from,to});
 // Names that normalize alike still need exact audit parity.
 const serviceKey=s=>[s.date,s.label,s.time].join('|');
 const recorded=new Map(baseline.services.map(s=>[serviceKey(s),s.legacyDuties]));
 for(const s of source.services.filter(s=>s.date>=from&&s.date<=to)){
  const target=recorded.get(serviceKey(s));
  for(const {duty,name} of s.duties){
   const id=baseline.names[duty.toLowerCase()],label=target?.[id];
   if(typeof label==='string'&&label!==name&&nameKey(label)===nameKey(name)){
    report.differences.push({date:s.date,label:s.label,duty:id,kind:'duty-different'});
   }
  }
 }
 console.log(JSON.stringify({services:report.services,cells:report.cells,differences:byKind(report.differences)}));
 if(report.differences.length)process.exitCode=2;
}
try{await main();}catch(e){console.error(e instanceof Error&&/^(?:worship_roster_hold_\w+ failed|Use an absolute|Could not read|worship_switch_matches failed|Set the Supabase|Give the approved|Choose |Worship Duty must be enabled)/.test(e.message)?e.message:'Roster operation failed.');process.exitCode=1;}
