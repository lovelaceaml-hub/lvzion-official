#!/usr/bin/env node
// Roster only. No song payload, member grants or guessed identity mapping.
//   node scripts/worship-roster-holds.mjs load --backup /private/roster.json [--apply]
//   node scripts/worship-roster-holds.mjs compare --backup /private/roster.json --from YYYY-MM-DD --to YYYY-MM-DD
//   node scripts/worship-roster-holds.mjs attach --match-id UUID --match-version N [--apply]
import {readFile} from 'node:fs/promises';
import {isAbsolute,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validDate,vegasToday} from '../lib/las-vegas-time.ts';
import {nameKey} from '../lib/worship-duty/sheet-paste.ts';
import {namesIn,readBackup} from './worship-import/import-plan.ts';
import {compare,inspectSource} from './worship-import/side-by-side.ts';

const [mode,...args]=process.argv.slice(2);
const flag=key=>args.includes(key);
const value=key=>flag(key)?args[args.indexOf(key)+1]:undefined;
const byKind=issues=>issues.reduce((counts,issue)=>({...counts,[issue.kind]:(counts[issue.kind]??0)+1}),{});
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.SUPABASE_SECRET_KEY;
async function rpc(name,body){
 const response=await fetch(`${url}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!response.ok)throw new Error(`${name} failed (${response.status}).`);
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
 if(mode!=='load'&&mode!=='compare')throw new Error('Choose load, compare or attach.');
 const source=await schedule();
 // Compare source labels as source labels. This map never contains member IDs.
 const labels=new Map(namesIn(source).map(name=>[nameKey(name),nameKey(name)]));
 const day=vegasToday();
 const from=mode==='compare'?value('--from'):day,to=mode==='compare'?value('--to'):day;
 if(!from||!to||!validDate(from)||!validDate(to)||from>to)throw new Error('Choose a valid comparison date range.');
 const baseline=await rpc('worship_roster_hold_compare',{p_from:from,p_to:to});
 if(mode==='load'){
  const {diffs}=inspectSource(source,labels,baseline.names);
  if(diffs.length){console.log(JSON.stringify({sourceIssues:byKind(diffs)}));process.exitCode=2;return;}
  const services=source.services.map(({date,time,label,worship,duties})=>({date,time,label,worship,duties}));
  console.log(JSON.stringify(await rpc('worship_roster_hold_load',{p:{dryRun:!flag('--apply'),services}})));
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
try{await main();}catch(e){console.error(e instanceof Error&&/^(?:worship_roster_hold_\w+ failed|Use an absolute|Could not read|Set the Supabase|Give the approved|Choose |Worship Duty must be enabled)/.test(e.message)?e.message:'Roster operation failed.');process.exitCode=1;}
