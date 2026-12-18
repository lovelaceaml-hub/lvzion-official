// The owner's one-time song book and lyrics load (one app plan, move list "the song catalog"; sl-d04 a adds the
// Appendix songs). Pure: turns the duty app's song-seed file and the lyrics file into what the database load
// functions take, and a report of counts only. No titles or lyrics are printed or committed.
export type SeedSong={id:string;number:string;category?:string;title:string;durationSec:number};
export type LyricSong={id:string;number?:string;category?:string;title?:string;duration?:string;lyrics?:string};
export const songKey=(id:string)=>id.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');

/** Reads song-seed.js (window.SONG_SEED = {...}) or a JSON file with {songs:[...]}. */
export function parseSeed(text:string):SeedSong[]{
 const start=text.indexOf('{'),end=text.lastIndexOf('}');
 if(start<0||end<start)throw new Error('No song list found.');
 const body=text.slice(start,end+1);
 let data:unknown;
 try{data=JSON.parse(body);}catch{
  // song-seed.js is a JavaScript object literal: quote its keys and drop trailing commas, nothing is run.
  data=JSON.parse(body.replace(/\/\/[^\n]*/g,'').replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g,'$1"$2":').replace(/,(\s*[}\]])/g,'$1'));
 }
 const songs=(data as {songs?:unknown}).songs;
 if(!Array.isArray(songs))throw new Error('No song list found.');
 return songs as SeedSong[];
}
const seconds=(mmss?:string)=>{const m=/^(\d{1,2}):(\d{2})$/.exec(mmss??'');return m?Number(m[1])*60+Number(m[2]):0;};

export function buildLoad(seed:SeedSong[],lyrics:LyricSong[]|null,options:{addMissing:boolean;defaultSeconds?:number}){
 const songs=new Map<string,{id:string;number:string;category?:string;title:string;durationSec:number}>();
 for(const s of seed){const key=songKey(s.id);if(!key||songs.has(key))throw new Error('Duplicate or empty song id in the catalog.');songs.set(key,{id:key,number:s.number,...(s.category?{category:s.category}:{}),title:s.title,durationSec:s.durationSec});}
 let added=0,guessedLength=0;const lyricRows:{id:string;body:string}[]=[];
 for(const l of lyrics??[]){
  const key=songKey(l.id);if(!key)continue;
  if(!songs.has(key)&&options.addMissing&&l.title){
   const length=seconds(l.duration);if(!length)guessedLength++;
   songs.set(key,{id:key,number:l.number??l.id,...(l.category?{category:l.category}:{}),title:l.title,durationSec:length||(options.defaultSeconds??180)});added++;
  }
  if(l.lyrics&&l.lyrics.trim())lyricRows.push({id:key,body:l.lyrics.slice(0,20000)});
 }
 const report={catalog:seed.length,addedFromLyrics:added,lengthUnknown:guessedLength,songs:songs.size,lyrics:lyricRows.length,lyricsWithoutSong:lyricRows.filter(r=>!songs.has(r.id)).length};
 return{songs:[...songs.values()],lyrics:lyricRows,report};
}
