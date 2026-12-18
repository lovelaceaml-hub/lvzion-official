#!/usr/bin/env node
// The one-time Worship Duty import from the duty app (one app plan, thread A1; ov-d01, wd-d09). Dry run by default.
//   node --experimental-strip-types scripts/worship-import.mjs --backup /abs/duty-backup.json [--names /abs/name-map.json]
//        [--report /abs/report.json] [--place-members] [--apply]
// --backup is the file the duty app's functions/scripts/export-firestore-backup.js writes from the live project.
// --names is a private map {"old spelling": "member id" | "skip"} for names the check cannot settle.
// --report writes the names that need a decision to a private file (mode 600); the screen only ever shows counts.
// --place-members also adds members to the departments their duty app roster shows (Organization placement).
// Every file stays outside Git. NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY come from the environment for
// this run only. Nothing is written without --apply, and --apply refuses while any name is unsettled. Each run
// (dry or not) is recorded by the database without names. Running it against the hosted database needs Anthony's
// yes for that run, through the coordinator.
import {readFile,writeFile} from 'node:fs/promises';
import {isAbsolute,resolve} from 'node:path';
import {buildPayload,mapNames,namesIn,readBackup,summary} from './worship-import/import-plan.ts';
const args=process.argv.slice(2),flag=n=>args.includes(n),value=n=>{const i=args.indexOf(n);return i>=0?args[i+1]:undefined;};
const repo=resolve(new URL('..',import.meta.url).pathname);
const outside=p=>{if(!p||!isAbsolute(p))throw new Error('Give absolute paths.');if(resolve(p).startsWith(repo))throw new Error('Keep import files outside the repository.');return p;};
try{
 const backup=JSON.parse(await readFile(outside(value('--backup')),'utf8'));
 const map=value('--names')?JSON.parse(await readFile(outside(value('--names')),'utf8')):{};
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
 if(!url||!key)throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY for this run.');
 const rpc=async(fn,body)=>{const r=await fetch(`${url}/rest/v1/rpc/${fn}`,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw new Error(`${fn} failed (${r.status}).`);return r.json();};
 const data=readBackup(backup);
 const {people}=await rpc('worship_import_people',{});
 const {ids,problems}=mapNames(namesIn(data),people,map);
 if(value('--report'))await writeFile(outside(value('--report')),JSON.stringify({problems},null,1),{mode:0o600});
 console.log(JSON.stringify({check:summary(data,problems)},null,1));
 const apply=flag('--apply');
 if(apply&&problems.some(p=>p.reason!=='inactive'))throw new Error('Settle every name first (see --report), then run --apply again.');
 const payload=buildPayload(data,ids,{dryRun:!apply,placeMembers:flag('--place-members'),people});
 const totals={};const refused=[];
 // A dry run is one call, so it sees its own setup before rolling back. A real run sends the setup first, then
 // services and setlists in parts of 200, each committed on its own (a second run changes nothing).
 const parts=apply?[{...payload,services:[],setlists:[]}]:[payload];
 if(apply)for(let i=0;i<payload.services.length;i+=200)parts.push({dryRun:payload.dryRun,capturedAt:payload.capturedAt,services:payload.services.slice(i,i+200)});
 if(apply)for(let i=0;i<payload.setlists.length;i+=200)parts.push({dryRun:payload.dryRun,capturedAt:payload.capturedAt,setlists:payload.setlists.slice(i,i+200)});
 for(const part of parts){const r=await rpc('worship_import_load',{p:part});for(const [k,v] of Object.entries(r.counts))totals[k]=(totals[k]??0)+v;refused.push(...r.refused);}
 console.log(JSON.stringify({dryRun:!apply,loaded:totals,refused:refused.length,refusedByReason:refused.reduce((m,x)=>({...m,[x.reason]:(m[x.reason]??0)+1}),{})},null,1));
}catch(e){console.error(e instanceof Error?e.message:'The import could not complete.');process.exitCode=1;}
