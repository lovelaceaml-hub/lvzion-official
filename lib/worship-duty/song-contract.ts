// Songs inside Worship Duty (sl-d01 b, thread A1 Slice 3): the song book with how often and when each song was
// sung, one song's history, services and their songs, and lyrics search for presiders. Every answer is checked
// on arrival. The age circle follows the duty app (Anthony, 2026-12-12): red within 10 days, yellow within 31,
// grey after that, an empty ring when never sung.
import {WorshipError} from './validate.ts';
export {WorshipError};

export type BookSong={id:string;key:string;code:string;title:string;seconds:number;category:string|null;active:boolean;times:number;last:string|null};
export type SongBook={now:string;canEdit:boolean;lyrics:number;songs:BookSong[]};
export type SongHistory={key:string;entries:{setlist:string;date:string;label:string;worship:string;source:'plan'|'signal'|'manual'|'import'}[]};
export type Setlist={key:string;date:string;label:string;worship:string;sources:string[];songs:string[]};
export type SetlistHistory={from:string;to:string;setlists:Setlist[]};
export type LyricsMatches={query:string;matches:{key:string;line:string}[]};
export type Age='red'|'yellow'|'grey'|'never';

const bad=()=>{throw new WorshipError('Worship Duty sent an unexpected answer. Reload and try again.',502,'contract');};
const obj=(v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:bad() as never;
const arr=(v:unknown,max:number)=>Array.isArray(v)&&v.length<=max?v:bad() as never;
const str=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max?v:bad() as never;
const num=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:bad() as never;
const bool=(v:unknown)=>typeof v==='boolean'?v:bad() as never;
const day=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:bad() as never;
const key=(v:unknown)=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,119}$/.test(v)?v:bad() as never;
const SOURCES=['plan','signal','manual','import'] as const;

export function parseSongBook(raw:unknown):SongBook{
 const o=obj(raw);
 return{now:str(o.now,40),canEdit:bool(o.canEdit),lyrics:num(o.lyrics),songs:arr(o.songs,1200).map(v=>{const s=obj(v);
  return{id:str(s.id,40),key:key(s.key),code:str(s.code,30),title:str(s.title,150),seconds:num(s.seconds),category:s.category===null?null:str(s.category,40),active:bool(s.active),times:num(s.times),last:s.last===null?null:day(s.last)};})};
}
export function parseSongHistory(raw:unknown):SongHistory{
 const o=obj(raw);
 return{key:key(o.key),entries:arr(o.entries,200).map(v=>{const e=obj(v),source=str(e.source,10);if(!(SOURCES as readonly string[]).includes(source))bad();
  return{setlist:str(e.setlist,120),date:day(e.date),label:str(e.label,40),worship:str(e.worship,120),source:source as SongHistory['entries'][number]['source']};})};
}
export function parseSetlists(raw:unknown):SetlistHistory{
 const o=obj(raw);
 return{from:day(o.from),to:day(o.to),setlists:arr(o.setlists,2000).map(v=>{const s=obj(v);
  return{key:str(s.key,120),date:day(s.date),label:str(s.label,40),worship:str(s.worship,120),sources:arr(s.sources,4).map(x=>str(x,10)),songs:arr(s.songs,120).map(key)};})};
}
export function parseLyrics(raw:unknown):LyricsMatches{
 const o=obj(raw);
 return{query:str(o.query,80),matches:arr(o.matches,40).map(v=>{const m=obj(v);return{key:key(m.key),line:str(m.line,200)};})};
}

/** Whole days between two Las Vegas dates (YYYY-MM-DD). */
export function daysBetween(from:string,to:string){return Math.round((Date.parse(to+'T12:00:00Z')-Date.parse(from+'T12:00:00Z'))/86400000);}
export function ageOf(song:{times:number;last:string|null},today:string):Age{
 if(!song.times||!song.last)return 'never';
 const days=daysBetween(song.last,today);
 return days<=10?'red':days<=31?'yellow':'grey';
}
const songCodeOrder = new Intl.Collator('en', {numeric:true, sensitivity:'base'});
const compareSongs = (a:BookSong,b:BookSong) =>
 songCodeOrder.compare(a.code,b.code)||songCodeOrder.compare(a.title,b.title)||a.key.localeCompare(b.key);

const plural=(n:number,word:string)=>`${n} ${word}${n===1?'':'s'}`;
export function ageWords(song:{times:number;last:string|null},today:string){
 if(!song.times||!song.last)return 'Never sung';
 const days=daysBetween(song.last,today);
 const when=days<=0?'today':days===1?'yesterday':days<14?`${days} days ago`:days<62?`${Math.round(days/7)} weeks ago`:`${Math.round(days/30.4)} months ago`;
 return `Sung ${plural(song.times,'time')}, last ${when}`;
}
/** Songs not sung for 90 days or more (never sung first), for the rarely sung list (sl-s05). */
export function rarelySung(songs:BookSong[],today:string,days=90){
 return songs.filter(s=>s.active&&(!s.last||daysBetween(s.last,today)>=days))
  .sort((a,b)=>(a.last??'').localeCompare(b.last??'')||compareSongs(a,b));
}
export function inSongCategory(song:BookSong,category:string){
 return song.active&&(category==='All'||song.category===category||(category==='Appendix'&&song.key.startsWith('appx-')));
}

// Normalize punctuation and padding within each numeric part (e.g. “NS 002” and “ns-2”).
const searchCode=(text:string)=>text.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/\d+/g,digits=>digits.replace(/^0+(?=\d)/,''));

export function findSongs(songs:BookSong[],query:string,category='All'){
 const q=query.normalize('NFKC').trim().toLowerCase().replace(/^#\s*/,'');
 const code=searchCode(q);
 const exact=(song:BookSong)=>!!code&&searchCode(song.code)===code;
 return songs.filter(s=>inSongCategory(s,category)&&(!q||exact(s)||s.title.normalize('NFKC').toLowerCase().includes(q)))
  .sort((a,b)=>Number(exact(b))-Number(exact(a))||compareSongs(a,b));
}

export function categories(songs:BookSong[]){
 const names=new Set<string>();
 for(const song of songs){
  if(!song.active)continue;
  if(song.category&&song.category!=='All')names.add(song.category);
  if(song.key.startsWith('appx-'))names.add('Appendix');
 }
 return [...names].sort();
}
