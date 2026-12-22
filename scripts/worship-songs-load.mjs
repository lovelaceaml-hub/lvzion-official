#!/usr/bin/env node
// Owner-run song book and lyrics load into lvz.app (Worship Duty Slice 3). Dry run by default: prints counts only.
//   node --experimental-strip-types scripts/worship-songs-load.mjs --catalog song-seed.js [--lyrics accompaniment-lyrics.json] [--add-missing] [--apply]
// --add-missing adds songs that are in the lyrics file but not the catalog (the Appendix songs, sl-d04 a); a song with
// no length gets 3:00 and is counted as "lengthUnknown" so it can be corrected. --apply needs NEXT_PUBLIC_SUPABASE_URL
// and SUPABASE_SECRET_KEY in the environment (never in a file) and a yes from the coordinator for that run.
// Input files stay outside Git. Nothing is deleted; a sung song keeps its title.
import {readFile} from 'node:fs/promises';
import {buildLoad,parseSeed} from '../lib/worship-duty/song-load.ts';
// A file that is not valid JSON is reported by name only: the parser's own message can quote the private text.
const readJson=async(path,what)=>{const text=await readFile(path,'utf8');try{return JSON.parse(text);}catch{throw new Error(`${what} is not valid JSON.`);}};
const args=process.argv.slice(2),flag=n=>args.includes(n),value=n=>{const i=args.indexOf(n);return i>=0?args[i+1]:undefined;};
try{
 const catalogPath=value('--catalog');if(!catalogPath)throw new Error('Name the catalog file with --catalog.');
 const seed=parseSeed(await readFile(catalogPath,'utf8'));
 const lyricsPath=value('--lyrics');
 const lyrics=lyricsPath?(await readJson(lyricsPath,'The lyrics file')).songs:null;
 const load=buildLoad(seed,lyrics,{addMissing:flag('--add-missing')});
 console.log(JSON.stringify({dryRun:!flag('--apply'),...load.report},null,1));
 if(flag('--apply')){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
  if(!url||!key)throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY for this run.');
  const rpc=async(fn,body)=>{const r=await fetch(`${url}/rest/v1/rpc/${fn}`,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw new Error(`${fn} failed (${r.status}).`);return r.json();};
  console.log(JSON.stringify({catalog:await rpc('worship_song_catalog_load',{p:{songs:load.songs}})}));
  for(let i=0;i<load.lyrics.length;i+=100){const part=await rpc('worship_song_lyrics_load',{p:{lyrics:load.lyrics.slice(i,i+100)}});if(i+100>=load.lyrics.length)console.log(JSON.stringify({lyrics:part}));}
 }
}catch(e){console.error(e instanceof Error?e.message:'The load could not complete.');process.exitCode=1;}
