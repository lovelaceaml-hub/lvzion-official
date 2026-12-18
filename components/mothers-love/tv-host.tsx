'use client';
import {useEffect,useRef,useState} from 'react';

/**
 * Mother's Love TV host (slice 4). It loads the 11-screen renderer in a sandboxed frame (no network, no same
 * origin), opens a private message channel to it, and every second hands it the latest snapshot from
 * /api/mothers-love/tv (read every 5 seconds) with a clock that follows the server's time.
 * The campaign song plays softly while this page is open, which inside Church Display is only during the
 * Mother's Love turn (ml-d07). Quiet and Neutral show the calm screen and stop the song.
 */
const VERSION='color-polish-v6';
const RENDERER='/mothers-love/tv/renderer.html';
const POLL_MS=5000,STALE_MS=60000,VOLUME=0.35;
type Snapshot={serverTime?:string;settings?:{mode?:string};recognitions?:{id:string;hearts?:number}[];hearts?:number;presentation?:{enabled?:boolean}};
type Channel={nonce:string;port:MessagePort;sequence:number;ready:boolean};

export function tvStatus(snapshot:Snapshot|null,stale:boolean):'ready'|'quiet'|'unavailable'{
 if(!snapshot||stale||snapshot.presentation?.enabled!==true)return 'unavailable';
 return snapshot.settings?.mode==='normal'?'ready':'quiet';
}
function welcomeId(){
 const v=new URLSearchParams(window.location.search).get('welcome');
 return v&&/^[A-Za-z0-9-]{8,128}$/.test(v)?v:undefined;
}

export default function MothersLoveTv({qrDataUrl,submissionUrl,songUrl}:{qrDataUrl:string;submissionUrl:string;songUrl:string|null}){
 const frame=useRef<HTMLIFrameElement>(null),channel=useRef<Channel|null>(null),audio=useRef<HTMLAudioElement>(null);
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const clock=useRef<{server:number;perf:number;received:number}|null>(null);
 const [tick,setTick]=useState(0);
 // The renderer frame is created only after hydration: a server-rendered frame can finish loading before React
 // attaches onLoad, and then the bootstrap is never sent and the TV stays blank.
 const [mounted,setMounted]=useState(false);
 useEffect(()=>setMounted(true),[]);

 // Read the snapshot every 5 seconds; a failed read keeps the last one until it is a minute old.
 useEffect(()=>{
  let alive=true,busy=false;
  async function load(){
   if(busy)return;busy=true;
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
   try{
    const r=await fetch('/api/mothers-love/tv',{cache:'no-store',signal:controller.signal});
    if(!r.ok)throw Error('unavailable');
    const data=await r.json() as Snapshot;
    const server=Date.parse(String(data.serverTime));
    if(alive&&Number.isFinite(server)){clock.current={server,perf:performance.now(),received:Date.now()};setSnapshot(data);}
   }catch{/* keep the last snapshot until it goes stale */}
   finally{clearTimeout(timer);busy=false;}
  }
  void load();
  const poll=setInterval(()=>void load(),POLL_MS),beat=setInterval(()=>setTick(t=>t+1),1000);
  return()=>{alive=false;clearInterval(poll);clearInterval(beat);};
 },[]);

 const stale=!clock.current||Date.now()-clock.current.received>STALE_MS;
 const status=tvStatus(snapshot,stale);

 // Hand the renderer the newest state.
 useEffect(()=>{
  const c=channel.current;if(!c?.ready)return;
  c.sequence+=1;
  const nowMs=clock.current?clock.current.server+(performance.now()-clock.current.perf):Date.now();
  const counts:Record<string,number>={};for(const r of snapshot?.recognitions??[])if(typeof r.hearts==='number')counts[r.id]=r.hearts;
  c.port.postMessage({version:VERSION,type:'color-polish:update',nonce:c.nonce,sequence:c.sequence,
   snapshot:status==='ready'?snapshot:null,
   control:{nowMs,status,source:'live',playing:true,reactionCounts:counts,reactionTotal:status==='ready'&&typeof snapshot?.hearts==='number'?snapshot.hearts:null,
    submissionUrl,qrDataUrl,...(welcomeId()?{welcomeId:welcomeId()}:{})}});
 },[tick,snapshot,status,qrDataUrl,submissionUrl]);

 // The song: on while the campaign shows normally; a blocked start waits for the first tap or key.
 useEffect(()=>{
  const a=audio.current;if(!a)return;
  if(status!=='ready'){a.pause();return;}
  a.volume=VOLUME;
  const start=()=>{void a.play().catch(()=>{});};
  start();
  window.addEventListener('pointerdown',start,{capture:true});window.addEventListener('keydown',start,{capture:true});window.addEventListener('blur',start);
  return()=>{window.removeEventListener('pointerdown',start,{capture:true});window.removeEventListener('keydown',start,{capture:true});window.removeEventListener('blur',start);};
 },[status,songUrl]);
 useEffect(()=>()=>audio.current?.pause(),[]);

 function onLoad(){
  channel.current?.port.close();
  const nonce=crypto.randomUUID(),mc=new MessageChannel();
  const c:Channel={nonce,port:mc.port1,sequence:0,ready:false};channel.current=c;
  mc.port1.onmessage=e=>{const v=e.data as Record<string,unknown>|null;
   if(v&&v.version===VERSION&&v.type==='color-polish:ready'&&v.nonce===nonce&&v.sequence===0&&!c.ready){c.ready=true;setTick(t=>t+1);}};
  mc.port1.start();
  frame.current?.contentWindow?.postMessage({version:VERSION,type:'color-polish:bootstrap',nonce,sequence:0},'*',[mc.port2]);
 }
 useEffect(()=>()=>channel.current?.port.close(),[]);

 return <main className="ml-tv" data-status={status} style={{position:'fixed',inset:0,background:'#fff9ed'}}>
  {mounted&&<iframe ref={frame} src={RENDERER} title="The Words of Mother's Love" sandbox="allow-scripts" referrerPolicy="no-referrer" onLoad={onLoad}
   style={{width:'100%',height:'100%',border:0,display:'block'}}/>}
  {songUrl&&<audio ref={audio} src={songUrl} loop preload="auto"/>}
 </main>;
}
