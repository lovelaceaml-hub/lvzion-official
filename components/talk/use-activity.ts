'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {ActivityView} from '../../lib/talk/activity-view';

type State={status:'loading'|'hidden'|'signed-out'|'denied'|'error'}|{status:'ready';view:ActivityView};

export function useActivity(){
 const [state,setState]=useState<State>({status:'loading'});
 const pending=useRef<AbortController|null>(null);
 const refresh=useCallback(async()=>{
  pending.current?.abort();
  const controller=new AbortController();
  pending.current=controller;
  setState({status:'loading'});
  try{
   const response=await fetch('/api/talk/activity/view',{cache:'no-store',signal:controller.signal});
   if(controller.signal.aborted)return;
   if(!response.ok){
    setState({status:response.status===404?'hidden':response.status===401?'signed-out':response.status===403?'denied':'error'});
    return;
   }
   const view:ActivityView=await response.json();
   if(!Array.isArray(view.items))throw new Error('Invalid Activity response');
   if(!controller.signal.aborted)setState({status:'ready',view});
  }catch{
   if(!controller.signal.aborted)setState({status:'error'});
  }
 },[]);
 useEffect(()=>{
  const onVisible=()=>{if(document.visibilityState==='visible')void refresh();};
  const onRestore=(event:PageTransitionEvent)=>{if(event.persisted)onVisible();};
  void refresh();
  window.addEventListener('focus',onVisible);
  window.addEventListener('pageshow',onRestore);
  document.addEventListener('visibilitychange',onVisible);
  return()=>{
   pending.current?.abort();
   window.removeEventListener('focus',onVisible);
   window.removeEventListener('pageshow',onRestore);
   document.removeEventListener('visibilitychange',onVisible);
  };
 },[refresh]);
 return {state,refresh};
}
