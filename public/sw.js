/* LV Zion: cache only this public offline page and generic icons. Never cache application data. */
'use strict';
const CACHE_NAME = 'lvz-public-offline-v2';
const ASSETS = ['/offline.html','/icons/lvz-192.png','/icons/lvz-512.png','/icons/lvz-maskable-512.png'];
self.addEventListener('install', event => {
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE_NAME);
  for(const path of ASSETS){
   const request=new Request(new URL(path,self.location.origin),{credentials:'omit',cache:'reload'});
   const response=await fetch(request);
   if(!response.ok||response.redirected||new URL(response.url).origin!==self.location.origin||new URL(response.url).pathname!==path)throw new Error('Public offline asset unavailable');
   if(path==='/offline.html'&&!(await response.clone().text()).includes('data-lvz-offline="public-only"'))throw new Error('Unexpected offline asset');
   await cache.put(path,response);
  }
  // This update only changes the public fallback, so open app tabs can keep running.
  await self.skipWaiting();
 })());
});
// Settings > Notifications asks a waiting update to take over at once, so the worker that shows notifications is active.
self.addEventListener('message',event=>{
 if(event.origin===self.location.origin&&event.data&&event.data.type==='lvz-activate')event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('lvz-public-offline-')&&key!==CACHE_NAME)await caches.delete(key);
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 // Auth, API, POST bodies, cross-origin calls, and all non-navigation requests bypass the cache.
 if(request.method!=='GET'||request.mode!=='navigate'||url.origin!==self.location.origin||/^\/(api|auth)(\/|$)/.test(url.pathname))return;
 event.respondWith((async()=>{
  try{return await fetch(request);}catch{
   const fallback=await caches.match('/offline.html',{cacheName:CACHE_NAME});
   const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
   if(fallback){
    headers['Content-Type']='text/html; charset=utf-8';
    const policy=fallback.headers.get('Content-Security-Policy');
    if(policy)headers['Content-Security-Policy']=policy;
    return new Response(fallback.body,{status:503,headers});
   }
   headers['Content-Type']='text/plain; charset=utf-8';
   return new Response('You are offline. Reconnect to open LV Zion.',{status:503,headers});
  }
 })());
});
// Phone notifications (docs/notifications/PRIVACY.md). The text arrives encrypted for this phone and is shown as is;
// nothing is stored. A tap opens only a page of this app.
self.addEventListener('push',event=>{
 let data={};
 try{data=event.data?event.data.json()??{}:{};}catch{data={};}
 // A user-visible push still needs a notification after its deadline. Discard all stale details.
 if(typeof data.expiresAt==='number'&&data.expiresAt<=Date.now()){
  data={body:'Open LV Zion to check for updates.',tag:'lvz-expired'};
 }
 const title=typeof data.title==='string'&&data.title?data.title.slice(0,80):'LV Zion';
 const body=typeof data.body==='string'?data.body.slice(0,180):'You have an update.';
 const url=typeof data.url==='string'&&/^\/(?!\/)[A-Za-z0-9/_?=&.-]*$/.test(data.url)?data.url:'/members';
 const tag=typeof data.tag==='string'?data.tag.slice(0,60):undefined;
 event.waitUntil(self.registration.showNotification(title,{body,tag,renotify:false,icon:'/icons/lvz-192.png',badge:'/icons/lvz-192.png',data:{url}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const path=event.notification.data&&typeof event.notification.data.url==='string'&&/^\/(?!\/)/.test(event.notification.data.url)?event.notification.data.url:'/members';
 const target=new URL(path,self.location.origin).href;
 event.waitUntil((async()=>{
  const open=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of open){
   if(new URL(client.url).origin===self.location.origin&&'focus'in client){
    await client.focus();
    if('navigate'in client)await client.navigate(target).catch(()=>{});
    return;
   }
  }
  await self.clients.openWindow(target);
 })());
});
