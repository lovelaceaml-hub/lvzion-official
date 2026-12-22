'use client';
import {RecognitionCard,useFeed} from './parts';
/** Public feed: latest 100, Show older, hearts once per browser, new ones every 10 seconds. */
export default function PublicFeed(){
 const {feed,items,error,end,busy,more,heart,reload}=useFeed('public');
 if(!feed&&!error)return <p className="ml-hint" role="status">Loading recognitions…</p>;
 if(feed&&!feed.settings.live)return <div className="ml-closed" role="status">Mother's Love is not open yet.</div>;
 return <>
  {error&&<p className="ml-error" role="alert">{error}</p>}
  {error&&!feed&&<button type="button" className="ml-secondary" onClick={()=>void reload()}>Try again</button>}
  {feed?.settings.collectionOpen&&<p><a className="ml-primary" href="/mothers-love/send">Send a recognition</a></p>}
  {feed&&(items.length?<div className="ml-list">{items.map(i=><RecognitionCard key={i.id} item={i} busy={Boolean(busy)} onHeart={heart}/>)}</div>
   :<div className="ml-closed" role="status">{feed.settings.mode==='neutral'?'Recognitions are resting for now.':'No recognitions yet.'}</div>)}
  {!end&&<p className="ml-more"><button type="button" className="ml-secondary" disabled={Boolean(busy)} onClick={()=>void more()}>{busy==='older'?'Loading…':'Show older'}</button></p>}
 </>;
}
