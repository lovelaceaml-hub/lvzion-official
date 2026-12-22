'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {newRequestId} from './kit';

type Notice={error:boolean;text:string};
type State<T>={data:T|null;notice:Notice|null;busy:boolean;denied:boolean};

export function usePrayerRequest<T>(endpoint:string,read:(value:unknown)=>T,refreshMs?:number){
 const [state,setState]=useState<State<T>>({data:null,notice:null,busy:true,denied:false});
 const active=useRef<AbortController|null>(null);
 const saving=useRef(false);
 const recheckAfterSave=useRef(false);
 const attempt=useRef<{key:string;id:string}|null>(null);

 const begin=useCallback(()=>{
  active.current?.abort();
  const request=new AbortController();
  active.current=request;
  return request;
 },[]);

 const denied=useCallback((text:string)=>{
  recheckAfterSave.current=false;
  attempt.current=null;
  setState({data:null,busy:false,denied:true,notice:{error:true,text}});
 },[]);

 const load=useCallback(async(notice:Notice|null=null,before?:string,append?:(previous:T,next:T)=>T,silent=false,keepSnapshot=false)=>{
  const request=begin();
  saving.current=false;
  recheckAfterSave.current=false;
  if(!silent)setState(previous=>({data:before||keepSnapshot?previous.data:null,notice,busy:true,denied:false}));
  try{
   const response=await fetch(endpoint+(before?'?before='+encodeURIComponent(before):''),{cache:'no-store',signal:request.signal});
   const value=await response.json().catch(()=>null);
   if(request.signal.aborted||document.visibilityState==='hidden')return;
   if([401,403,404].includes(response.status)){
    denied(value?.error??'This prayer is no longer available to you.');
    return;
   }
   if(!response.ok)throw new Error();
   const next=read(value);
   setState(previous=>({data:append&&previous.data?append(previous.data,next):next,notice:silent?previous.notice:notice,busy:false,denied:false}));
  }catch{
   if(!request.signal.aborted&&document.visibilityState!=='hidden'){
    setState({data:null,busy:false,denied:false,notice:{error:true,text:notice?
     notice.text+' Prayer details could not be refreshed.':'Prayer details could not load. Try again.'}});
   }
  }
 },[begin,denied,endpoint,read]);

 useEffect(()=>{
  void load();
  const conceal=()=>setState({data:null,notice:null,busy:true,denied:false});
  const returnToPage=()=>{
   if(document.visibilityState!=='visible')return;
   if(saving.current){
    recheckAfterSave.current=true;
    conceal();
   }else void load();
  };
  const interval=refreshMs?window.setInterval(()=>{
   if(document.visibilityState==='visible'&&!saving.current)void load(null,undefined,undefined,true);
  },refreshMs):undefined;
  const visibility=()=>{
   if(document.visibilityState==='visible'){returnToPage();return;}
   if(!saving.current)active.current?.abort();
   conceal();
  };
  const restored=(event:PageTransitionEvent)=>{if(event.persisted)returnToPage();};
  window.addEventListener('focus',returnToPage);
  window.addEventListener('pageshow',restored);
  document.addEventListener('visibilitychange',visibility);
  return()=>{
   active.current?.abort();
   if(interval!==undefined)window.clearInterval(interval);
   window.removeEventListener('focus',returnToPage);
   window.removeEventListener('pageshow',restored);
   document.removeEventListener('visibilitychange',visibility);
  };
 },[load,refreshMs]);

 async function save(input:object,success:string,refreshOnConflict=false,onConfirmed?:()=>void){
  if(saving.current)return false;
  saving.current=true;
  const request=begin();
  const key=JSON.stringify(input);
  if(attempt.current?.key!==key)attempt.current={key,id:newRequestId()};
  setState(previous=>({...previous,notice:null,busy:true}));
  let failure:Notice|null=null;
  try{
   const response=await fetch(endpoint,{method:'POST',cache:'no-store',signal:request.signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,requestId:attempt.current.id})});
   const value=await response.json().catch(()=>null);
   if(request.signal.aborted)return false;
   if([401,403,404].includes(response.status)){
    denied(value?.error??'This prayer is no longer available to you.');
    return false;
   }
   if(!response.ok){
    if(response.status>=500)throw new Error();
    attempt.current=null;
    failure={error:true,text:value?.error??'This could not be saved. Try again.'};
    if(response.status===409&&refreshOnConflict){await load(failure);return false;}
    setState(previous=>({...previous,busy:false,notice:failure}));
    return false;
   }
   if(!value||typeof value!=='object')throw new Error();
   attempt.current=null;
   onConfirmed?.();
   await load({error:false,text:success},undefined,undefined,false,true);
   return true;
  }catch{
   failure={error:true,text:'The save could not be confirmed. Retry to check the result.'};
   if(!request.signal.aborted)setState(previous=>({...previous,busy:false,notice:failure}));
   return false;
  }finally{
   if(active.current===request){
    saving.current=false;
    if(recheckAfterSave.current&&document.visibilityState==='visible')void load(failure);
   }
  }
 }
 return {...state,load,save};
}
