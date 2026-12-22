#!/usr/bin/env node
// Side by side check of the duty app and lvz.app Worship Duty (one app plan, thread A1; C1: a full month with no known
// differences before the switch). Read only on both sides.
//   node --experimental-strip-types scripts/worship-compare.mjs --backup /abs/duty-backup.json --from 2027-01-01 --to 2027-01-31 [--names /abs/name-map.json]
// Prints dates, service labels, duty ids and counts only, never names. Needs NEXT_PUBLIC_SUPABASE_URL and
// SUPABASE_SECRET_KEY in the environment for this run; files stay outside Git.
import {readFile} from 'node:fs/promises';
import {isAbsolute,resolve} from 'node:path';
import {mapNames,namesIn,readBackup} from './worship-import/import-plan.ts';
import {validDate} from '../lib/las-vegas-time.ts';
import {compare} from './worship-import/side-by-side.ts';
// A file that is not valid JSON is reported by name only: the parser's own message can quote the private text.
const readJson=async(path,what)=>{const text=await readFile(path,'utf8');try{return JSON.parse(text);}catch{throw new Error(`${what} is not valid JSON.`);}};
const args=process.argv.slice(2),value=n=>{const i=args.indexOf(n);return i>=0?args[i+1]:undefined;};
const repo=resolve(new URL('..',import.meta.url).pathname);
const outside=p=>{if(!p||!isAbsolute(p))throw new Error('Give absolute paths.');if(resolve(p).startsWith(repo))throw new Error('Keep these files outside the repository.');return p;};
try{
 const from=value('--from'),to=value('--to');if(!from||!to||!validDate(from)||!validDate(to)||from>to)throw new Error('Give a valid --from and --to date range in YYYY-MM-DD order.');
 const data=readBackup(await readJson(outside(value('--backup')),'The backup'));
 const map=value('--names')?await readJson(outside(value('--names')),'The name map'):{};
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
 if(!url||!key)throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY for this run.');
 const rpc=async(fn,body)=>{const r=await fetch(`${url}/rest/v1/rpc/${fn}`,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw new Error(`${fn} failed (${r.status}).`);return r.json();};
 const {people}=await rpc('worship_import_people',{});
 const {ids}=mapNames(namesIn(data),people,map);
 const lvz=await rpc('worship_import_compare',{p_from:from,p_to:to});
 const r=compare(data,lvz.services,ids,lvz.names,{from,to});
 console.log(JSON.stringify({from,to,services:r.services,duties:r.cells,differences:r.differences.length,
  byKind:r.differences.reduce((m,d)=>({...m,[d.kind]:(m[d.kind]??0)+1}),{}),list:r.differences.slice(0,200)},null,1));
 if(r.differences.length)process.exitCode=2;
}catch(e){console.error(e instanceof Error?e.message:'The check could not complete.');process.exitCode=1;}
