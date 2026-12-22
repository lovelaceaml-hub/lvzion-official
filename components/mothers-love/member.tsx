'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {FrameControls} from '../app-frame';
import {Heart,Plus,X} from '../home-icons';
import {EmptyState,PageHeading} from '../ui-kit';
import {RecognitionCard,SendForm,useFeed} from './parts';

/** Member page inside the app frame (near-colorless lvz.app look; expression colors only as markers). */
export default function MothersLoveMember(){
 const {feed,items,error,end,busy,more,heart,reload}=useFeed('member');
 const [sending,setSending]=useState(false),[submitting,setSubmitting]=useState(false);const sheet=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const n=sheet.current;if(sending&&!n?.open)n?.showModal();if(!sending&&n?.open)n.close();},[sending]);
 const me=feed?.me;
 const controls=useMemo(()=>({left:{label:'Recognitions',icon:'heart' as const,active:true},
  right:me?.canReview?{label:'Manage',icon:'clipboard' as const,href:'/modules/mothers-love/manage'}:{label:'The nine expressions',short:'Guide',icon:'info' as const,href:'/mothers-love/expressions'}}),[me?.canReview]);
 return <div className="ui-page ml-member">
  <FrameControls title="Mother's Love" module="mothers-love" {...controls}/>
  <main className="ui-main ui-narrow">
   <PageHeading eyebrow="The Words of Mother's Love" title="Recognitions"/>
   {error&&<p className="ui-notice" data-tone="danger" role="alert">{error}</p>}
   {error&&!feed&&<button type="button" className="ui-button ui-button-quiet" onClick={()=>void reload()}>Try again</button>}
   {!feed&&!error&&<p className="ui-hint" role="status">Loading recognitions…</p>}
   {feed&&!feed.settings.collectionOpen&&<p className="ui-hint">Sending is closed.</p>}
   {feed&&(items.length?<div className="ml-list">{items.map(i=><RecognitionCard key={i.id} item={i} busy={Boolean(busy)} onHeart={heart}/>)}</div>
    :<EmptyState icon={<Heart/>} title={feed.settings.mode==='neutral'?'Recognitions are resting for now.':'No recognitions yet.'}/>)}
   {feed&&!end&&<p className="ml-more"><button type="button" className="ui-button ui-button-quiet" disabled={Boolean(busy)} onClick={()=>void more()}>{busy==='older'?'Loading…':'Show older'}</button></p>}
   <nav className="ml-links" aria-label="Mother’s Love resources"><a className="ui-link" href="/mothers-love/expressions">The nine expressions</a><a className="ui-link" href="/mothers-love/sharing">Sharing guide</a><a className="ui-link" href="/mothers-love">Public page</a></nav>
  </main>
  {feed?.settings.collectionOpen&&<div className="ui-primary-dock"><button type="button" className="ui-button" onClick={()=>setSending(true)}><Plus size={20}/>Send a recognition</button></div>}
  <dialog ref={sheet} onCancel={e=>{if(submitting)e.preventDefault();}} className="ui-sheet ml-sheet" aria-label="Send a recognition" onClose={()=>setSending(false)}>
   {sending&&feed&&<div className="ui-sheet-body">
    <header className="ml-sheet-head"><h2>Send a recognition</h2><button type="button" className="ml-close" aria-label="Close" disabled={submitting} onClick={()=>setSending(false)}><X size={20}/></button></header>
    <SendForm mode="member" memberName={me?.name} open={feed.settings.collectionOpen} onSending={setSubmitting} onSent={()=>void reload()}/>
   </div>}
  </dialog>
 </div>;
}
