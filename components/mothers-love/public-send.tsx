'use client';
import {SendForm,useFeed} from './parts';
export default function PublicSend({memberName}:{memberName?:string}){
 const {feed,items,error,reload}=useFeed(memberName?'member':'public');
 if(!feed&&!error)return <p className="ml-hint" role="status">Loading…</p>;
 if(feed&&!feed.settings.live)return <div className="ml-closed" role="status">Mother's Love is not open yet.</div>;
 return <section className="ml-send" aria-labelledby="ml-send-title">
  <h2 id="ml-send-title" className="ml-section">Send a recognition</h2>
  {error&&<p className="ml-error" role="alert">{error}</p>}
  {error&&!feed&&<button type="button" className="ml-secondary" onClick={()=>void reload()}>Try again</button>}
  {feed&&<SendForm mode={memberName?'member':'public'} memberName={memberName} open={feed.settings.collectionOpen} recent={items} onSent={()=>void reload()}/>}
 </section>;
}
