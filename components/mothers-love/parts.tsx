'use client';
import {useCallback,useEffect,useId,useRef,useState} from 'react';
import {EXPRESSIONS,MAX_MESSAGE,MAX_NAME,expressionById} from '../../lib/mothers-love/catalog';
import {parseFeed,type Feed,type FeedItem} from '../../lib/mothers-love/contract';
import {countGraphemes} from '../../lib/public-kit/graphemes';
import {needsHold} from '../../lib/public-kit/hold';
import {useKeepPlace} from '../keep-place';
import {recognitionPicture,shareRecognition} from './share-picture';

export type Mode='public'|'member';
const base=(mode:Mode)=>mode==='member'?'/api/mothers-love/member':'/api/mothers-love';
export class RequestError extends Error{
 constructor(message:string,readonly status:number){super(message);}
}
export async function readJSON(response:Response){
 let data:unknown;try{data=await response.json();}catch{throw Error('The server answer could not be read. Try again.');}
 if(!response.ok){const p=data as {error?:unknown};throw new RequestError(typeof p?.error==='string'?p.error:'That did not work. Try again.',response.status);}
 return data;
}
const post=(url:string,body:unknown)=>fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}).then(readJSON);
export function when(value:string){
 const d=new Date(value);if(Number.isNaN(d.getTime()))return '';
 return new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(d);
}

export function ExpressionChips({ids,small}:{ids:number[];small?:boolean}){
 return <ul className="ml-chips" data-small={small||undefined} aria-label="Expressions">{ids.map(id=>{const e=expressionById(id);return e&&<li key={id} style={{'--ml-tint':e.color} as React.CSSProperties}>
  <img src={`/mothers-love/icons/icon${id}.png`} alt="" width={18} height={18}/><span>{e.name}</span></li>;})}</ul>;
}

function HeartButton({item,onToggle,disabled}:{item:FeedItem;onToggle:()=>void;disabled?:boolean}){
 return <button type="button" className="ml-heart" aria-pressed={item.liked} disabled={disabled} onClick={onToggle}
  aria-label={`${item.liked?'Remove your heart':'Send a heart'}. ${item.hearts} ${item.hearts===1?'heart':'hearts'}`}>
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 4.3 2.4.7-1.2 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21Z" fill={item.liked?'currentColor':'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>
  <span>{item.hearts}</span></button>;
}
function ShareButton({item}:{item:FeedItem}){
 const [state,setState]=useState<''|'busy'|'saved'|'failed'|'ready'>('');
 const prepared=useRef<File|null>(null);
 async function share(){
  setState('busy');
  try{
   const file=prepared.current??new File([await recognitionPicture(item)],'mothers-love.png',{type:'image/png'});
   const result=await shareRecognition(file);
   prepared.current=result==='ready'?file:null;
   setState(result==='saved'||result==='ready'?result:'');
  }catch{setState('failed');}
 }
 return <button type="button" className="ml-share" disabled={state==='busy'} aria-label={state==='ready'?`Open share menu for the recognition to ${item.recipient}`:`Share the recognition to ${item.recipient} as a picture`}
  onClick={()=>void share()}>
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
  <span role="status">{state==='busy'?'Preparing…':state==='saved'?'Saved':state==='failed'?'Retry share':state==='ready'?'Open share menu':'Share'}</span></button>;
}
export function RecognitionCard({item,onHeart,busy,preview=false}:{item:FeedItem;onHeart?:(item:FeedItem)=>void;busy?:boolean;preview?:boolean}){
 return <article className="ml-card" data-featured={item.featured||undefined}>
  <header><p className="ml-to">To <strong>{item.recipient}</strong></p>{item.featured&&<span className="ml-featured">Featured</span>}</header>
  <p className="ml-message">{item.message}</p>
  <ExpressionChips ids={item.expressionIds} small/>
  {!preview&&<footer><time dateTime={item.firstPublishedAt}>{when(item.firstPublishedAt)}</time><span className="ml-card-actions"><ShareButton key={JSON.stringify([item.recipient,item.message,item.expressionIds])} item={item}/>{onHeart&&<HeartButton item={item} disabled={busy} onToggle={()=>onHeart(item)}/>}</span></footer>}
 </article>;
}

/** The feed's cards. The card being read stays put when the phone folds, opens or turns. */
export function RecognitionList({items,busy,onHeart}:{items:FeedItem[];busy:boolean;onHeart:(item:FeedItem)=>void}){
 const list=useRef<HTMLDivElement>(null);
 useKeepPlace(list,'.ml-card');
 return <div ref={list} className="ml-list">{items.map(i=><RecognitionCard key={i.id} item={i} busy={busy} onHeart={onHeart}/>)}</div>;
}

/** Latest 100 with Show older; checks for new ones every 10 seconds while the page is visible. */
export function useFeed(mode:Mode){
 const [feed,setFeed]=useState<Feed|null>(null),[older,setOlder]=useState<FeedItem[]>([]),[error,setError]=useState(''),[end,setEnd]=useState(false),[busy,setBusy]=useState('');
 const olderCount=useRef(0);olderCount.current=older.length;
 const refresh=useRef<AbortController|null>(null),operation=useRef('');
 const page=useCallback(async(after?:FeedItem,signal?:AbortSignal)=>parseFeed(await readJSON(await fetch(after?`${base(mode)}?beforeAt=${encodeURIComponent(after.firstPublishedAt)}&beforeId=${after.id}`:base(mode),{cache:'no-store',signal}))),[mode]);
 // A page or heart action cancels an older refresh so it cannot overwrite the result.
 const load=useCallback(async()=>{
  if(operation.current)return;
  refresh.current?.abort();
  const controller=new AbortController();
  refresh.current=controller;
  const {signal}=controller;
  try{
   const f=await page(undefined,signal);
   let rest:FeedItem[]=[],last=f.items.length===100?f.items[99]:undefined,done=f.items.length<100;
   try{
    while(!done&&last&&rest.length<olderCount.current){
     const n=await page(last,signal);
     if(n.settings.version!==f.settings.version){rest=[];break;}
     rest=[...rest,...n.items];done=n.items.length<100;last=n.items.at(-1);
    }
   }catch(e){
    // Keep the fresh head visible even when an older page cannot be checked.
    if(!signal.aborted){setFeed(f);setOlder([]);setEnd(f.items.length<100);}
    throw e;
   }
   if(!signal.aborted){setFeed(f);setOlder(rest);setEnd(done);setError('');}
  }
  catch(e){if(!signal.aborted)setError(e instanceof Error?e.message:'Recognitions could not be loaded.');}
  finally{if(refresh.current===controller)refresh.current=null;}
 },[page]);
 useEffect(()=>{
  void load();
  const tick=()=>{if(document.visibilityState==='visible'&&!refresh.current)void load();};
  const t=window.setInterval(tick,10000);document.addEventListener('visibilitychange',tick);
  return()=>{window.clearInterval(t);document.removeEventListener('visibilitychange',tick);refresh.current?.abort();};
 },[load]);
 const items=feed?[...feed.items,...older.filter(o=>!feed.items.some(i=>i.id===o.id))]:[];
 function begin(action:string){
  if(operation.current)return false;
  operation.current=action;refresh.current?.abort();setBusy(action);setError('');
  return true;
 }
 function finish(){operation.current='';setBusy('');}
 async function more(){
  const last=items.at(-1);if(!last||!feed||!begin('older'))return;
  let refreshNeeded=false;
  try{
   const f=await page(last);
   if(f.settings.version!==feed.settings.version){
    setFeed({...f,items:[]});setOlder([]);setEnd(true);refreshNeeded=true;
   }else{
    const seen=new Set(items.map(i=>i.id));
    setOlder(o=>[...o,...f.items.filter(i=>!seen.has(i.id))]);setEnd(f.items.length<100);
   }
  }
  catch(e){setError(e instanceof Error?e.message:'Older recognitions could not be loaded.');}
  finally{finish();if(refreshNeeded)void load();}
 }
 async function heart(item:FeedItem){
  if(!begin(item.id))return;
  const apply=(liked:boolean,hearts:number)=>{const f=(i:FeedItem)=>i.id===item.id?{...i,liked,hearts}:i;setFeed(x=>x&&{...x,items:x.items.map(f)});setOlder(o=>o.map(f));};
  apply(!item.liked,item.hearts+(item.liked?-1:1));
  try{const r=await post(`${base(mode)}/heart`,{id:item.id,liked:!item.liked}) as {liked:boolean;hearts:number};apply(r.liked,r.hearts);}
  catch(e){apply(item.liked,item.hearts);setError(e instanceof Error?e.message:'The heart could not be saved.');}
  finally{finish();}
 }
 return {feed,items,error,end:end||items.length===0,busy,more,heart,reload:load};
}

type Draft={submittedName:string;recipient:string;message:string;expressionIds:number[];requestKey:string};
const DRAFT='lvz-ml-draft';
const fresh=():Draft=>({submittedName:'',recipient:'',message:'',expressionIds:[],requestKey:crypto.randomUUID()});
/**
 * The send form: name (visitors only; members are named automatically), who you are thanking, one to nine
 * expressions and a message up to 500 characters, then a preview, then a receipt. A half-written
 * recognition stays in this tab across a reload. A retry after a poor connection never sends twice.
 */
export function SendForm({mode,memberName,open,onSent,onSending,recent}:{mode:Mode;memberName?:string;open:boolean;onSent?:()=>void;onSending?:(sending:boolean)=>void;recent?:FeedItem[]}){
 const [d,setD]=useState<Draft|null>(null),[step,setStep]=useState<'edit'|'preview'|'sending'|'done'>('edit'),[error,setError]=useState(''),[result,setResult]=useState<'published'|'held'|null>(null);
 const first=useRef(true);
 const messageLimit=useId();
 const form=useRef<HTMLFormElement>(null),heading=useRef<HTMLHeadingElement>(null);
 const previousStep=useRef(step);
 useKeepPlace(form);
 useEffect(()=>{
  if(step===previousStep.current)return;
  previousStep.current=step;
  if(step==='edit')form.current?.querySelector('input')?.focus();
  if(step==='preview'||step==='done')heading.current?.focus();
 },[step]);
 useEffect(()=>{try{const s=sessionStorage.getItem(DRAFT);setD(s?{...fresh(),...JSON.parse(s)}:fresh());}catch{setD(fresh());}},[]);
 useEffect(()=>{if(!d)return;if(first.current){first.current=false;return;}try{sessionStorage.setItem(DRAFT,JSON.stringify(d));}catch{/* private mode */}},[d]);
 if(!d)return <p className="ml-hint" role="status">Loading form…</p>;
 if(!open&&step!=='done')return <div className="ml-closed" role="status">Sending is closed.</div>;
 const edit=(patch:Partial<Draft>)=>{setD({...d,...patch,requestKey:crypto.randomUUID()});setError('');};
 const nameLeft=MAX_NAME-countGraphemes(d.submittedName.trim()),toLeft=MAX_NAME-countGraphemes(d.recipient.trim()),msgLeft=MAX_MESSAGE-countGraphemes(d.message.trim());
 const ready=(mode==='member'||(d.submittedName.trim()&&nameLeft>=0))&&d.recipient.trim()&&toLeft>=0&&d.message.trim()&&msgLeft>=0&&d.expressionIds.length>0;
 const willHold=needsHold(mode==='member'?memberName:d.submittedName,d.recipient,d.message);
 async function send(){
  setStep('sending');setError('');onSending?.(true);
  try{
   const r=await post(mode==='member'?'/api/mothers-love/member/send':'/api/mothers-love/send',
    {...(mode==='public'?{submittedName:d!.submittedName}:{}),recipient:d!.recipient,message:d!.message,expressionIds:d!.expressionIds,requestKey:d!.requestKey}) as {status:'published'|'held'};
   setResult(r.status);setStep('done');try{sessionStorage.removeItem(DRAFT);}catch{/* ignore */}onSent?.();
  }catch(e){setError(e instanceof Error?e.message:'It could not be sent. Try again.');setStep('preview');}
  finally{onSending?.(false);}
 }
 if(step==='done')return <div className="ml-receipt">
  <h3 ref={heading} tabIndex={-1}>Thank you</h3>
  <p role="status">{result==='held'?'Your recognition is waiting for a reviewer and will appear once it is checked.':'Your recognition is published.'}</p>
  <button type="button" className="ml-primary" onClick={()=>{setD(fresh());setStep('edit');setResult(null);}}>Send another</button>
  {recent&&recent.length>0&&<><h4>Recently shared</h4><div className="ml-list">{recent.slice(0,3).map(i=><RecognitionCard key={i.id} item={i}/>)}</div></>}
 </div>;
 if(step!=='edit')return <div className="ml-preview">
  <h3 ref={heading} tabIndex={-1}>Check before sending</h3>
  <p className="ml-hint">{mode==='member'?`Sending as ${memberName}.`:`From ${d.submittedName.trim()}. Your name is seen only by reviewers.`}</p>
  <RecognitionCard preview item={{id:'preview',recipient:d.recipient.trim(),message:d.message.trim(),expressionIds:[...d.expressionIds].sort((a,b)=>a-b),firstPublishedAt:new Date().toISOString(),featured:false,hearts:0,liked:false}}/>
  {willHold&&<p className="ml-hint" role="note">This wording will wait for a reviewer before it appears.</p>}
  {error&&<p className="ml-error" role="alert">{error}</p>}
  <div className="ml-actions"><button type="button" className="ml-secondary" disabled={step==='sending'} onClick={()=>setStep('edit')}>Edit</button>
   <button type="button" className="ml-primary" disabled={step==='sending'} onClick={()=>void send()}>{step==='sending'?'Sending…':'Send'}</button></div>
 </div>;
 return <form ref={form} className="ml-form" onSubmit={e=>{e.preventDefault();if(ready)setStep('preview');}}>
  {mode==='member'?<p className="ml-hint">Sending as <strong>{memberName}</strong>.</p>:
   <label className="ml-field"><span>Your name</span><input value={d.submittedName} maxLength={400} autoComplete="name" onChange={e=>edit({submittedName:e.target.value})}/>
    <small>Seen only by reviewers. {nameLeft<0?`${-nameLeft} too many`:''}</small></label>}
  <label className="ml-field"><span>Who are you thanking?</span><input value={d.recipient} maxLength={400} onChange={e=>edit({recipient:e.target.value})}/>{toLeft<0&&<small>{-toLeft} too many</small>}</label>
  <fieldset className="ml-field ml-pick"><legend>Which expressions did they show?</legend>
   {EXPRESSIONS.map(e=><label key={e.id} style={{'--ml-tint':e.color} as React.CSSProperties}>
    <input type="checkbox" checked={d.expressionIds.includes(e.id)} onChange={x=>edit({expressionIds:x.target.checked?[...d.expressionIds,e.id]:d.expressionIds.filter(i=>i!==e.id)})}/>
    <img src={`/mothers-love/icons/icon${e.id}.png`} alt="" width={22} height={22}/><span><strong>{e.phrase}</strong><small>{e.principle}</small></span></label>)}
  </fieldset>
  <label className="ml-field"><span>Message</span><textarea rows={5} aria-describedby={messageLimit} aria-invalid={msgLeft<0||undefined} value={d.message} onChange={e=>edit({message:e.target.value})}/>
   <small id={messageLimit}>{msgLeft>=0?`${msgLeft} characters left`:`${-msgLeft} characters too many`}</small></label>
  {willHold&&<p className="ml-hint" role="note">This wording will wait for a reviewer before it appears.</p>}
  <button type="submit" className="ml-primary" disabled={!ready}>Preview</button>
 </form>;
}
