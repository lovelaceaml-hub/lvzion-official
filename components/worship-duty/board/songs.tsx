'use client';
// Songs inside Worship Duty (thread A1 Slice 3), after the duty app's compact song planner: one search line for
// number, title or lyrics with a category filter, each song with its length and an age circle (red within 10 days,
// yellow within 31, grey after, an empty ring when never sung) that opens when it was sung. The Songs section in
// Presider adds the services and their songs, the rarely sung list, and a song editor's record of a past service.
import {useEffect,useMemo,useState} from 'react';
import type {BoardClient} from './client';
import {ageOf,ageWords,categories,findSongs,inSongCategory,rarelySung,type BookSong,type SetlistHistory,type SongBook,type SongHistory} from '../../../lib/worship-duty/song-contract';
import {WorshipError} from '../../../lib/worship-duty/validate';
import {vegasDay,addDays,dayShort} from '../../../lib/worship-duty/board-contract';
import Picker from '../../picker';
import './board.css';

const LABELS=['Early Morning','Morning','Afternoon','Evening','Commemoration'];
const minutes=(s:number)=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const errorText=(e:unknown)=>e instanceof WorshipError?e.message:'Songs are unavailable right now.';

/** The song book for this member, loaded once. Null while loading; an error sentence when it cannot load. */
export function useSongBook(client?:BoardClient,reload=0){
 const [book,setBook]=useState<SongBook|null>(null),[error,setError]=useState('');
 useEffect(()=>{if(!client)return;let live=true;client.songBook().then(b=>{if(live){setBook(b);setError('');}}).catch(e=>{if(live){if(e instanceof WorshipError&&(e.status===401||e.status===403))setBook(null);setError(errorText(e));}});return()=>{live=false;};},[client,reload]);
 return{book,error};
}

export function AgeDot({song,today,open,onToggle}:{song:{times:number;last:string|null;title:string};today:string;open?:boolean;onToggle?:()=>void}){
 const words=ageWords(song,today);
 return onToggle
  ?<button type="button" className="wds-age" data-age={ageOf(song,today)} aria-expanded={!!open} aria-label={`${words}. When it was sung: ${song.title}`} onClick={onToggle}>{song.times||''}</button>
  :<span className="wds-age" data-age={ageOf(song,today)} title={words}><span aria-hidden="true">{song.times||''}</span><span className="ui-visually-hidden">{words}</span></span>;
}

function HistoryDetail({client,songKey}:{client:BoardClient;songKey:string}){
 const [history,setHistory]=useState<SongHistory|null>(null),[error,setError]=useState('');
 useEffect(()=>{let live=true;client.songHistory(songKey).then(h=>{if(live)setHistory(h);}).catch(e=>{if(live)setError(errorText(e));});return()=>{live=false;};},[client,songKey]);
 if(error)return <p className="wds-detail" role="alert">{error}</p>;
 if(!history)return <p className="wds-detail" role="status">Loading…</p>;
 if(!history.entries.length)return <p className="wds-detail">Never sung.</p>;
 return <ul className="wds-detail">{history.entries.map(e=><li key={e.setlist}><span>{dayShort(e.date)}</span><span>{e.worship} · {e.label}</span>{e.source==='signal'&&<span className="wds-from">From Signal</span>}</li>)}</ul>;
}

/** One search line (number, title or lyrics), a category filter and the matching songs. */
export function SongFinder({book,client,today,label,onPick,chosen=[],statsKeys,find=''}:{book:SongBook;client:BoardClient;today:string;label:string;onPick?:(song:BookSong)=>void;chosen?:string[];statsKeys?:ReadonlySet<string>;/** What the search line starts with. */find?:string}){
 const [query,setQuery]=useState(find),[category,setCategory]=useState('All'),[open,setOpen]=useState(''),[limit,setLimit]=useState(60);
 const [lookup,setLookup]=useState<{query:string;matches:{key:string;line:string}[];error?:boolean}>();
 const q=query.trim();
 const searchLyrics=q.length>=3&&q.length<=80&&book.lyrics>0&&!/^#?\s*\d+$/.test(q);
 useEffect(()=>{
  if(!searchLyrics)return;
  let active=true;
  const timer=setTimeout(()=>{
   client.lyricsSearch(q).then(result=>{if(active)setLookup({query:q,matches:result.matches});})
    .catch(()=>{if(active)setLookup({query:q,matches:[],error:true});});
  },350);
  return()=>{active=false;clearTimeout(timer);};
 },[q,searchLyrics,client]);
 const byKey=useMemo(()=>new Map(book.songs.map(s=>[s.key,s])),[book.songs]);
 const direct=useMemo(()=>findSongs(book.songs,q,category),[book.songs,q,category]);
 const directKeys=new Set(direct.map(s=>s.key));
 const lyrics=searchLyrics&&lookup?.query===q?lookup:undefined;
 const fromLyrics=(lyrics?.matches??[]).flatMap(({key,line})=>{
  const song=byKey.get(key);
  return song&&inSongCategory(song,category)&&!directKeys.has(key)?[{song,line}]:[];
 });
 const results=[...direct.map(song=>({song,line:undefined})),...fromLyrics];
 const row=(s:BookSong,line?:string)=><li key={s.key} data-chosen={chosen.includes(s.id)||undefined}>
  <div className="wds-row">
   {onPick?<button type="button" className="wds-pick" onClick={()=>onPick(s)} aria-label={`${chosen.includes(s.id)?'Chosen: ':'Choose '}${s.code} ${s.title}`}><span className="wds-num">{s.code}</span><span className="wds-title" title={s.title}>{s.title}{line&&<small>{line}</small>}</span></button>
    :<span className="wds-pick"><span className="wds-num">{s.code}</span><span className="wds-title" title={s.title}>{s.title}{line&&<small>{line}</small>}</span></span>}
   <span className="wds-time">{minutes(s.seconds)}</span>
   {(!statsKeys||statsKeys.has(s.id))&&<AgeDot song={s} today={today} open={open===s.key} onToggle={()=>setOpen(open===s.key?'':s.key)}/>}
  </div>
  {open===s.key&&<HistoryDetail key={book.now} client={client} songKey={s.key}/>}
 </li>;
 return <div className="wds-finder">
  <div className="wds-search-row">
   <Picker label="Song category" hideLabel value={category} options={['All',...categories(book.songs)].map(c=>({value:c,label:c==='All'?'All songs':c}))} onChange={value=>{setCategory(value);setLimit(60);}}/>
   <input type="search" className="ui-input wds-search" aria-label={label} placeholder={book.lyrics?'Title, #, lyrics':'Title or number'} value={query} onChange={e=>{const next=e.target.value;setQuery(next);if(next.trim()!==q){setLookup(undefined);setLimit(60);}}} autoComplete="off"/>
  </div>
  {results.length>0&&<ol className="wds-list" aria-label="Songs">{results.slice(0,limit).map(m=>row(m.song,m.line))}</ol>}
  {searchLyrics&&!lyrics?<p className="wds-empty" role="status">Searching lyrics…</p>
   :lyrics?.error?<p className="wds-empty" role="status">Lyrics search is unavailable.</p>
   :!results.length&&<p className="wds-empty" role="status">{book.songs.length?'No songs match.':'The song book is empty.'}</p>}
  {results.length>limit&&<button type="button" className="ui-button ui-button-quiet" onClick={()=>setLimit(limit+120)}>Show more songs ({results.length-limit})</button>}
 </div>;
}

/** Presider's Songs section: the book, services and their songs, rarely sung, and a song editor's record. */
export function SongsSection({client,book,error,onChanged,find}:{client:BoardClient;book:SongBook|null;error:string;onChanged:()=>void;find?:string}){
 const [view,setView]=useState<'book'|'history'|'rare'>('book');
 const today=vegasDay(new Date());
 return <section className="wds" aria-labelledby="wds-title">
  <h2 id="wds-title" className="wdb-label">Songs</h2>
  {error?<div className="wds-empty"><p role="alert">{error}</p>
   <button type="button" className="ui-button ui-button-secondary" onClick={onChanged}>Reload songs</button>
  </div>:!book?<p className="wds-empty" role="status">Loading songs…</p>:<>
   <div className="ui-tabs wds-tabs" role="tablist" aria-label="Songs">
    {([['book','Song book'],['history','Services'],['rare','Rarely sung']] as const).map(([k,t])=><button key={k} type="button" role="tab" className="ui-tab" aria-selected={view===k} onClick={()=>setView(k)}>{t}</button>)}
   </div>
   {view==='book'&&<SongFinder book={book} client={client} today={today} label="Find a song" find={find}/>}
   {view==='rare'&&<RareList book={book} today={today}/>}
   {view==='history'&&<ServicesHistory book={book} client={client} today={today} onChanged={onChanged}/>}
  </>}
 </section>;
}

function RareList({book,today}:{book:SongBook;today:string}){
 const list=rarelySung(book.songs,today).slice(0,40);
 if(!list.length)return <p className="wds-empty">{book.songs.length?'Every song was sung in the last 90 days.':'No songs in the book.'}</p>;
 return <><p className="wds-note">Not sung for 90 days or more, oldest first.</p>
  <ol className="wds-list" aria-label="Rarely sung songs">{list.map(s=><li key={s.key}><div className="wds-row"><span className="wds-pick"><span className="wds-num">{s.code}</span><span className="wds-title" title={s.title}>{s.title}</span></span><span className="wds-time">{minutes(s.seconds)}</span><AgeDot song={s} today={today}/></div></li>)}</ol></>;
}

function ServicesHistory({book,client,today,onChanged}:{book:SongBook;client:BoardClient;today:string;onChanged:()=>void}){
 const [end,setEnd]=useState(today),[data,setData]=useState<SetlistHistory|null>(null),[error,setError]=useState(''),[recording,setRecording]=useState(false),[count,setCount]=useState(0);
 const from=addDays(end,-89);
 useEffect(()=>{let live=true;setData(null);setError('');client.setlists(from,end).then(d=>{if(live)setData(d);}).catch(e=>{if(live)setError(errorText(e));});return()=>{live=false;};},[client,from,end,count]);
 const byKey=useMemo(()=>new Map(book.songs.map(s=>[s.key,s])),[book.songs]);
 const remove=async(setlist:string,song:string)=>{try{await client.write('songs',{op:'remove',setlist,song});setCount(n=>n+1);onChanged();}catch(e){setError(errorText(e));}};
 return <>
  <div className="wdb-monthbar wdb-monthbar-small"><button type="button" className="wdb-round" aria-label="Earlier services" onClick={()=>setEnd(addDays(from,-1))}>‹</button><h3>{dayShort(from)} to {dayShort(end)}</h3><button type="button" className="wdb-round" aria-label="Later services" disabled={end>=today} onClick={()=>setEnd(addDays(end,90)>today?today:addDays(end,90))}>›</button></div>
  {book.canEdit&&!recording&&<button type="button" className="ui-button ui-button-secondary" onClick={()=>setRecording(true)}>Record a past service</button>}
  {book.canEdit&&recording&&<RecordForm book={book} client={client} today={today} onDone={saved=>{setRecording(false);if(saved){setCount(n=>n+1);onChanged();}}}/>}
  {error&&<p className="ui-notice" data-tone="warning" role="alert">{error}</p>}
  {!data?error?<button type="button" className="ui-button ui-button-secondary" onClick={()=>setCount(n=>n+1)}>Reload services</button>:<p className="wds-empty" role="status">Loading services…</p>
   :!data.setlists.length?<p className="wds-empty">No songs recorded in this period.</p>:
   <ul className="wds-services" aria-label="Services and their songs">{data.setlists.map(s=><li key={s.key}>
    <strong>{dayShort(s.date)} · {s.worship} · {s.label}</strong>{s.sources.includes('signal')&&<span className="wds-from">From Signal</span>}
    <ol>{s.songs.map(k=>{const song=byKey.get(k);return <li key={k}><span className="wds-num">{song?.code??k}</span><span className="wds-title">{song?.title??'Song not in the book'}</span>
     {book.canEdit&&!s.sources.every(x=>x==='plan')&&<button type="button" className="ui-button ui-button-quiet" aria-label={`Remove ${song?.title??k} from ${dayShort(s.date)}`} onClick={()=>void remove(s.key,k)}>Remove</button>}</li>;})}</ol>
   </li>)}</ul>}
 </>;
}

function RecordForm({book,client,today,onDone}:{book:SongBook;client:BoardClient;today:string;onDone:(saved:boolean)=>void}){
 const [date,setDate]=useState(today),[label,setLabel]=useState('Morning'),[worship,setWorship]=useState('Sabbath Day'),[songs,setSongs]=useState<BookSong[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const save=async()=>{setBusy(true);setError('');try{await client.write('songs',{op:'record',date,label,worship,songs:songs.map(s=>s.key)});onDone(true);}catch(e){setError(errorText(e));}finally{setBusy(false);}};
 return <div className="wds-record" role="group" aria-label="Record a past service">
  <div className="wdb-manage-bar">
   <label className="ui-field">Date<input type="date" className="ui-input" max={today} value={date} onChange={e=>setDate(e.target.value)}/></label>
   <Picker label="Service time" value={label} options={LABELS.map(l=>({value:l,label:l}))} onChange={setLabel}/>
   <label className="ui-field">Kind of service<input className="ui-input" maxLength={120} value={worship} onChange={e=>setWorship(e.target.value)}/></label>
  </div>
  {songs.length>0&&<ol className="wds-chosen" aria-label="Songs to record">{songs.map(s=><li key={s.key}>{s.code} {s.title}<button type="button" className="ui-button ui-button-quiet" aria-label={`Take off ${s.title}`} onClick={()=>setSongs(songs.filter(x=>x!==s))}>Take off</button></li>)}</ol>}
  <SongFinder book={book} client={client} today={today} label="Find a song to record" chosen={songs.map(s=>s.id)} onPick={s=>setSongs(songs.includes(s)?songs:[...songs,s])}/>
  {error&&<p className="ui-notice" data-tone="warning" role="alert">{error}</p>}
  <div className="wd-actions"><button type="button" className="ui-button" disabled={busy||!songs.length||!worship.trim()} onClick={()=>void save()}>Record {songs.length||''} {songs.length===1?'song':'songs'}</button><button type="button" className="ui-button ui-button-secondary" onClick={()=>onDone(false)}>Cancel</button></div>
 </div>;
}
