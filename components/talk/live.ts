'use client';
import {useEffect,useRef,useState} from 'react';

type Live={url:string;key:string;token:string;expiresAt:number|null};
/**
 * Listens for "something changed" on one Talk space (private Realtime topic talk:<space id>). The signal carries no
 * text: the page reloads the space through the normal, access checked read. Returns whether the live link is up,
 * so the page can fall back to refreshing on its own. The Supabase client loads only on Talk pages. onSeen gets the
 * time someone read up to (the "seen" signal), so a writer's Seen by counts can move.
 */
export function useTalkLive(spaceId:string|null,onSignal:()=>void,onSeen?:(at:string)=>void):boolean{
 const [live,setLive]=useState(false);
 const signal=useRef(onSignal),seen=useRef(onSeen);
 useEffect(()=>{signal.current=onSignal;seen.current=onSeen;},[onSignal,onSeen]);
 useEffect(()=>{
  if(!spaceId)return;
  let stopped=false,renew:number|undefined,debounce:number|undefined;
  let cleanup:(()=>void)|undefined;
  const ask=async():Promise<Live|null>=>{
   try{
    const r=await fetch('/api/talk/live',{cache:'no-store'});
    if(!r.ok)return null;
    const d=await r.json() as Partial<Live>;
    return typeof d.url==='string'&&typeof d.key==='string'&&typeof d.token==='string'?{url:d.url,key:d.key,token:d.token,expiresAt:typeof d.expiresAt==='number'?d.expiresAt:null}:null;
   }catch{return null;}
  };
  const refresh=()=>{
   if(stopped||debounce!==undefined)return;
   debounce=window.setTimeout(()=>{debounce=undefined;signal.current();},250);
  };
  void (async()=>{
   const first=await ask();
   if(!first||stopped)return;
   const {createClient}=await import('@supabase/supabase-js');
   if(stopped)return;
   const client=createClient(first.url,first.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
   cleanup=()=>client.realtime.disconnect();
   await client.realtime.setAuth(first.token);
   if(stopped)return;
   // Sessions last about an hour; fetch a fresh token a minute before this one ends.
   const plan=(expiresAt:number|null)=>{
    const wait=expiresAt?Math.max(30000,expiresAt*1000-Date.now()-60000):45*60000;
    renew=window.setTimeout(async()=>{
     const next=await ask();
     if(stopped)return;
     if(next){
      try{await client.realtime.setAuth(next.token);if(!stopped)plan(next.expiresAt);return;}catch{}
     }
     if(!stopped){setLive(false);refresh();}
    },wait);
   };
   plan(first.expiresAt);
   const channel=client.channel('talk:'+spaceId,{config:{private:true}})
    .on('broadcast',{event:'changed'},refresh)
    .on('broadcast',{event:'seen'},(message:{payload?:{at?:unknown}})=>{const at=message.payload?.at;if(typeof at==='string')seen.current?.(at);})
    .subscribe(status=>{
     if(stopped)return;
     setLive(status==='SUBSCRIBED');
     // Broadcasts missed before joining or while disconnected cannot be replayed.
     if(status==='SUBSCRIBED')refresh();
    });
   cleanup=()=>{void client.removeChannel(channel);client.realtime.disconnect();};
   if(stopped)cleanup();
  })().catch(()=>{
   if(!stopped){cleanup?.();setLive(false);}
  });
  return()=>{stopped=true;window.clearTimeout(renew);window.clearTimeout(debounce);cleanup?.();setLive(false);};
 },[spaceId]);
 return live;
}
