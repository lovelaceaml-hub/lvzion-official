#!/usr/bin/env node
// Offline only. Keep the masked Firestore input and the optional row plan outside the repository.
import {readFile,writeFile,realpath} from 'node:fs/promises';
import {dirname,isAbsolute,join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildLoad,parseSeed} from '../lib/worship-duty/song-load.ts';
import {planSongHistory} from './worship-import/song-history-plan.ts';

const args=process.argv.slice(2);
const value=name=>{const index=args.indexOf(name);return index<0?undefined:args[index+1];};
const repo=await realpath(fileURLToPath(new URL('..',import.meta.url)));
async function outside(file,output=false){
 if(!file||!isAbsolute(file))throw new Error('Use absolute paths outside the repository.');
 const resolved=output?join(await realpath(dirname(file)),relative(dirname(file),file)):await realpath(file);
 const root=dirname(resolved);
 const child=relative(repo,root);
 if(child===''||(child!=='..'&&!child.startsWith('../')&&!isAbsolute(child)))throw new Error('Keep song files outside the repository.');
 return resolved;
}
async function json(file){
 try{return JSON.parse(await readFile(file,'utf8'));}catch{throw new Error('A song input could not be read as JSON.');}
}
try{
 if(args.includes('--apply'))throw new Error('This planner only prepares a local row plan.');
 const catalog=await outside(value('--catalog')), history=await outside(value('--history'));
 const lyrics=value('--lyrics')?await json(await outside(value('--lyrics'))):null;
 const planned=buildLoad(parseSeed(await readFile(catalog,'utf8')),lyrics?.songs??null,{addMissing:true});
 const report=planSongHistory(await json(history),new Set(planned.songs.map(s=>s.id)));
 const out=value('--out');
 if(out)await writeFile(await outside(out,true),JSON.stringify({setlists:report.setlists,songRows:report.songRows}),{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({dryRun:true,...report.counts}));
}catch(error){
 // Parsing and filesystem errors can expose input values or paths. Only print controlled validation text.
 const detail=error instanceof Error?error.message:'';
 console.error(/^(Invalid (song|standalone)|Song history |A historical setlist |Duplicate or conflicting |A song input |Use absolute |Keep song |This planner )/.test(detail)?detail:'Song history could not be planned.');
 process.exitCode=1;
}
