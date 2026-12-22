'use client';
import {useCallback,useEffect,useRef} from 'react';

/** Keep only the latest read, including when the browser restores a Talk screen. */
export function useTalkRefresh(read:(signal:AbortSignal)=>Promise<boolean>){
 const current=useRef<AbortController|null>(null);
 const refresh=useCallback(async()=>{
  current.current?.abort();
  const controller=new AbortController();
  current.current=controller;
  const accepted=await read(controller.signal);
  return accepted&&!controller.signal.aborted;
 },[read]);

 useEffect(()=>{
  const onVisible=()=>{if(document.visibilityState==='visible')void refresh();};
  const onRestore=(event:PageTransitionEvent)=>{if(event.persisted)onVisible();};
  void refresh();
  window.addEventListener('focus',onVisible);
  window.addEventListener('pageshow',onRestore);
  document.addEventListener('visibilitychange',onVisible);
  return()=>{
   current.current?.abort();
   window.removeEventListener('focus',onVisible);
   window.removeEventListener('pageshow',onRestore);
   document.removeEventListener('visibilitychange',onVisible);
  };
 },[refresh]);

 return refresh;
}

/** Appointment changes can revoke a visible private-room cache without a browser focus event. */
export function useLeaderRoomRecheck(hasPrivateRooms:boolean,refresh:()=>Promise<unknown>){
 useEffect(()=>{
  if(!hasPrivateRooms)return;
  const timer=window.setInterval(()=>{
   if(document.visibilityState==='visible')void refresh();
  },60_000);
  return()=>window.clearInterval(timer);
 },[hasPrivateRooms,refresh]);
}
