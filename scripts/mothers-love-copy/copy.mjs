#!/usr/bin/env node
// Mother's Love one-time copy: old site to lvz.app (one app plan A2, slice 5).
// Each real run on a hosted database needs Anthony's yes for that run (AGENTS.md, "One-time data moves"),
// asked for by the coordinator as a named request. Nothing here runs by itself.
//
//   node scripts/mothers-love-copy/copy.mjs export  --out <file>                 (reads OLD_DATABASE_URL, read only)
//   node scripts/mothers-love-copy/copy.mjs counts  --in <file>                  (counts only, no names or messages)
//   node scripts/mothers-love-copy/copy.mjs import  --in <file> [--dry-run]      (writes LVZ_DATABASE_URL in one transaction)
//   node scripts/mothers-love-copy/copy.mjs compare --in <file>                  (one by one comparison, counts only)
//   node scripts/mothers-love-copy/copy.mjs sync    --in <file> [--dry-run]      (switch-day catch-up from a newer export)
//
// Rollback after the switch only (ml-p09): copy back what lvz.app has that the old site does not.
//   node scripts/mothers-love-copy/copy.mjs export-back  --since <ISO time> --out <file>   (reads LVZ_DATABASE_URL, read only)
//   node scripts/mothers-love-copy/copy.mjs import-back  --in <file> [--dry-run]           (writes OLD_WRITE_DATABASE_URL)
//   node scripts/mothers-love-copy/copy.mjs compare-back --in <file> --baseline <old export> (reads OLD_DATABASE_URL; counts only)
//
// Connection strings come only from the environment (never arguments, files or logs) and must use
// sslmode=verify-full. The export file holds real names and messages: it is written with owner-only access,
// must stay outside the repository and is deleted once the comparison passes.
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
import {EXPORT_SQL,compareBackSql,compareSql,exportBackSql,exportCounts,importBackSql,importSql,reportBackMatches,reportMatches,syncSql} from './sql.mjs';

const [command,...rest]=process.argv.slice(2);
const flag=name=>{const i=rest.indexOf(name);return i>=0?rest[i+1]:undefined;};
const fail=message=>{console.error(message);process.exit(1);};
const repo=resolve(new URL('../..',import.meta.url).pathname);

function url(name){
 const value=process.env[name];
 if(!value)fail(`Set ${name} in the environment (never on the command line).`);
 if(!/[?&]sslmode=verify-full(&|$)/.test(value))fail(`${name} must use sslmode=verify-full (strict TLS).`);
 return value;
}
function psql(connection,sql,{readOnly=false}={}){
 const env={...process.env,PGOPTIONS:readOnly?'-c default_transaction_read_only=on':process.env.PGOPTIONS??''};
 const out=spawnSync('psql',[connection,'-X','-q','-A','-t','-v','ON_ERROR_STOP=1'],{input:sql,env,encoding:'utf8',maxBuffer:256*1024*1024});
 if(out.error)fail('psql could not start: '+out.error.message);
 // Server errors can echo record values. Only display known copy guard codes and counts.
 if(out.status!==0){
  const guard=/^ERROR:\s+(ML_COPY_(?:ALREADY_DONE|NOT_DONE|ID_CLASH|NATIVE_HEART_CONFLICT \(\d+\)|BACK_RECORD_CONFLICT|BACK_MISSING_SOURCE|BACK_HEART_CONFLICT))\s*$/m.exec(out.stderr)?.[1];
  fail(guard?'The database refused the step: '+guard:'The database refused the step. Database details were withheld.');
 }
 return out.stdout.trim();
}
function file(name,mustExist){
 const path=flag(name);if(!path)fail(`Give ${name} <file>.`);
 const full=resolve(path);
 if(full.startsWith(repo+'/'))fail('Keep the copy file outside the repository: it holds real names and messages.');
 if(mustExist){const mode=statSync(full).mode&0o077;if(mode)fail('The copy file must be readable by its owner only (chmod 600).');}
 return full;
}

if(command==='export'){
 const out=file('--out',false);
 const text=psql(url('OLD_DATABASE_URL'),EXPORT_SQL,{readOnly:true});
 const data=JSON.parse(text);
 writeFileSync(out,text,{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({exported:exportCounts(data)}));
}else if(command==='counts'){
 console.log(JSON.stringify(exportCounts(JSON.parse(readFileSync(file('--in',true),'utf8')))));
}else if(command==='import'){
 const text=readFileSync(file('--in',true),'utf8');
 const dryRun=rest.includes('--dry-run');
 psql(url('LVZ_DATABASE_URL'),importSql(text,{dryRun}));
 console.log(JSON.stringify({imported:!dryRun,dryRun,counts:exportCounts(JSON.parse(text))}));
}else if(command==='compare'){
 const text=readFileSync(file('--in',true),'utf8');
 const report=JSON.parse(psql(url('LVZ_DATABASE_URL'),compareSql(text),{readOnly:true}));
 console.log(JSON.stringify({matches:reportMatches(report),...report}));
 if(!reportMatches(report))process.exit(2);
}else if(command==='sync'){
 const text=readFileSync(file('--in',true),'utf8');
 const dryRun=rest.includes('--dry-run');
 psql(url('LVZ_DATABASE_URL'),syncSql(text,{dryRun}));
 console.log(JSON.stringify({synced:!dryRun,dryRun,counts:exportCounts(JSON.parse(text))}));
}else if(command==='export-back'){
 const since=flag('--since');if(!since)fail('Give --since <switch time>.');
 const sql=exportBackSql(since),out=file('--out',false);
 const text=psql(url('LVZ_DATABASE_URL'),sql,{readOnly:true});
 const data=JSON.parse(text);
 writeFileSync(out,text,{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({exported:{recognitions:data.recognitions.length,hearts:data.hearts.length}}));
}else if(command==='import-back'){
 const text=readFileSync(file('--in',true),'utf8');
 const dryRun=rest.includes('--dry-run');
 psql(url('OLD_WRITE_DATABASE_URL'),importBackSql(text,{dryRun}));
 const data=JSON.parse(text);
 console.log(JSON.stringify({importedBack:!dryRun,dryRun,recognitions:data.recognitions.length,hearts:data.hearts.length}));
}else if(command==='compare-back'){
 const text=readFileSync(file('--in',true),'utf8');
 const baseline=readFileSync(file('--baseline',true),'utf8');
 const report=JSON.parse(psql(url('OLD_DATABASE_URL'),compareBackSql(text,baseline),{readOnly:true}));
 const ok=reportBackMatches(report);
 console.log(JSON.stringify({matches:ok,...report}));
 if(!ok)process.exit(2);
}else fail('Use export, counts, import, compare, sync, export-back, import-back or compare-back.');
