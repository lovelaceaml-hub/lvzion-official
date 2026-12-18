'use client';

import {createContext,useCallback,useContext,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {useParams,usePathname} from 'next/navigation';
import {FrameControls} from '../app-frame';
import {isUuid} from '../../lib/talk/contract';
import TalkInbox from './inbox';

const TalkWorkspaceContext=createContext<{denySpace:(id:string,status:number)=>void;allowSpace:(id:string)=>void}|null>(null);
export const useTalkWorkspace=()=>useContext(TalkWorkspaceContext);

export const talkFrameControls={
 title:'Talk',module:'talk',
 left:{label:'My Week',icon:'calendar' as const,href:'/members'},
 right:{label:'Talk',icon:'chat' as const,href:'/talk',active:true},
};

export default function TalkWorkspace({children}:{children:ReactNode}){
 const pathname=usePathname();
 const {space}=useParams<{space?:string}>();
 const selected=typeof space==='string'&&isUuid(space)?space.toLowerCase():null;
 const active=pathname==='/talk'||typeof space==='string';
 const [denied,setDenied]=useState<ReadonlySet<string>>(()=>new Set());
 const [signedOut,setSignedOut]=useState(false);
 const inbox=useRef<HTMLElement>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 const lastSpace=useRef<string|null>(null);
 const denySpace=useCallback((id:string,status:number)=>{
  if(status===401)setSignedOut(true);
  setDenied(previous=>previous.has(id)?previous:new Set([...previous,id]));
  // Close Little's shared dialog before moving focus into the unavailable state.
  document.querySelector<HTMLDialogElement>('dialog.wd-assist[open]')?.close();
 },[]);
 const allowSpace=useCallback((id:string)=>{
  setSignedOut(false);
  setDenied(previous=>{
   if(!previous.has(id))return previous;
   const next=new Set(previous);next.delete(id);return next;
  });
 },[]);
 const context=useMemo(()=>({denySpace,allowSpace}),[allowSpace,denySpace]);
 useLayoutEffect(()=>{
  if(!active)return;
  if(selected){lastSpace.current=selected;return;}
  const previous=lastSpace.current;
  lastSpace.current=null;
  if(previous)(inbox.current?.querySelector<HTMLAnchorElement>('a[data-talk-room="'+previous+'"]')??heading.current)?.focus();
 },[active,selected]);

 if(!active)return children;
 return <TalkWorkspaceContext.Provider value={context}>
  <main className="ui-main talk-page talk-workspace" data-talk-v2="" data-open={pathname!=='/talk'?'true':undefined}>
   <FrameControls {...talkFrameControls}/>
   <div className="talk-workspace-layout">
    <nav ref={inbox} className="talk-workspace-inbox" aria-label="Talk conversations">
     <header className="ui-heading talk-heading"><h1 tabIndex={-1} ref={heading}>Talk</h1></header>
     {signedOut?<p className="talk-empty-box">Sign in to see your conversations.</p>:<TalkInbox navigation={{selected,denied}}/>}
    </nav>
    <section className="talk-workspace-detail" aria-label="Conversation">
     {pathname==='/talk'?<p className="talk-empty-box">Choose a conversation.</p>:children}
    </section>
   </div>
  </main>
 </TalkWorkspaceContext.Provider>;
}
