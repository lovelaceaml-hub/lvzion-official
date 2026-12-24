#!/usr/bin/env node
// The one-time Worship Duty import from the duty app (one app plan, thread A1; ov-d01, wd-d09). Dry run by default.
//   node --experimental-strip-types scripts/worship-import.mjs --backup /abs/duty-backup.json [--names /abs/name-map.json]
//        [--match-list] [--report /abs/report.json] [--place-members] [--apply]
// --backup is the file the duty app's functions/scripts/export-firestore-backup.js writes from the live project.
// --names is a private map {"old spelling": "member id" | "skip"} for names the check cannot settle.
// --match-list uses the decisions of Manage, Match list instead of matching those names again; --names still wins.
// --report writes the names that need a decision to a private file (mode 600); the screen only ever shows counts.
// --place-members also adds members to the departments their duty app roster shows (Organization placement).
// Every file stays outside Git. NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY come from the environment for
// this run only. Source checks run before the loader. A dry run that reaches the loader records a receipt
// without names and rolls back its data changes. Running it against the hosted database needs Anthony's
// yes for that run, through the coordinator.
import {readFile,writeFile} from 'node:fs/promises';
import {isAbsolute,resolve} from 'node:path';
import {vegasToday} from '../lib/las-vegas-time.ts';
import {inspectSource} from './worship-import/side-by-side.ts';
import {buildPayload,mapNames,namesIn,readBackup,payloadParts,summary} from './worship-import/import-plan.ts';
import {matchNameMap} from './worship-import/switch-day.ts';
// A file that is not valid JSON is reported by name only: the parser's own message can quote the private text.
const readJson=async(path,what)=>{const text=await readFile(path,'utf8');try{return JSON.parse(text);}catch{throw new Error(`${what} is not valid JSON.`);}};
const args=process.argv.slice(2),flag=n=>args.includes(n),value=n=>{const i=args.indexOf(n);return i>=0?args[i+1]:undefined;};
const repo=resolve(new URL('..',import.meta.url).pathname);
const outside=p=>{if(!p||!isAbsolute(p))throw new Error('Give absolute paths.');if(resolve(p).startsWith(repo))throw new Error('Keep import files outside the repository.');return p;};
try{
 const backup=await readJson(outside(value('--backup')),'The backup');
 const map=value('--names')?await readJson(outside(value('--names')),'The name map'):{};
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
 if(!url||!key)throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY for this run.');
 const rpc=async(fn,body)=>{const r=await fetch(`${url}/rest/v1/rpc/${fn}`,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw new Error(`${fn} failed (${r.status}).`);return r.json();};
 const data=readBackup(backup);
 const {people}=await rpc('worship_import_people',{});
 const settled=flag('--match-list')?matchNameMap(await rpc('worship_switch_matches',{})):{};
 const {ids,problems}=mapNames(namesIn(data),people,{...settled,...map},flag('--match-list'));
 if(value('--report'))await writeFile(outside(value('--report')),JSON.stringify({problems},null,1),{mode:0o600});
 const day=vegasToday();
 const {names:catalog}=await rpc('worship_import_compare',{p_from:day,p_to:day});
 if(!catalog||typeof catalog!=='object'||Array.isArray(catalog))throw new Error('The duty catalog is unavailable.');
 const {diffs}=inspectSource(data,ids,catalog);
 // Unmatched people are checked below. An explicit name-map skip remains allowed.
 const sourceIssues=diffs.filter(issue=>issue.kind!=='name-unmatched');
 const byKind=sourceIssues.reduce((counts,{kind})=>({...counts,[kind]:(counts[kind]??0)+1}),{});
 console.log(JSON.stringify({check:summary(data,problems),sourceIssues:sourceIssues.length,sourceIssuesByKind:byKind},null,1));
 if(sourceIssues.length){
  console.error('Resolve the source schedule issues before running the loader.');
  process.exitCode=2;
 }else{
  const apply=flag('--apply');
  if(apply&&problems.some(p=>p.reason!=='inactive'))throw new Error('Settle every name first (see --report), then run --apply again.');
  const payload=buildPayload(data,ids,{dryRun:!apply,placeMembers:flag('--place-members'),people});
  const totals={};const refused=[];
  const parts=payloadParts(payload);
  for(const part of parts){const r=await rpc('worship_import_load',{p:part});for(const [k,v] of Object.entries(r.counts))totals[k]=(totals[k]??0)+v;refused.push(...r.refused);}
  console.log(JSON.stringify({dryRun:!apply,loaded:totals,refused:refused.length,refusedByReason:refused.reduce((m,x)=>({...m,[x.reason]:(m[x.reason]??0)+1}),{})},null,1));
 }
}catch(e){console.error(e instanceof Error?e.message:'The import could not complete.');process.exitCode=1;}
