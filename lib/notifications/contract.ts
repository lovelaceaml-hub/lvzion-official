/**
 * Notification settings and commands shared by the Settings page, the API and tests (docs/notifications/PRIVACY.md).
 * The database checks everything again; this only refuses obviously wrong input early and names things for people.
 */
/**
 * Phones are reached only through the browsers' own push services, never any other address, so the sender can never be
 * pointed at another server. The database refuses the same addresses (push_subscriptions.endpoint check).
 * Google (Chrome, Android, most others), Mozilla (Firefox), Apple (Safari, iPhone) and Microsoft (Edge on Windows).
 */
export const PUSH_SERVICE=/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]{1,63}\.notify\.windows\.com)\/[!-~]+$/;
export const isPushService=(endpoint:string)=>endpoint.length<=1000&&PUSH_SERVICE.test(endpoint);

export const KINDS=[
 {key:'reminders',name:'Reminders',detail:'The evening before your duty, booking or hosting'},
 {key:'asks',name:'Asks for you',detail:'Cover asks and anything waiting on your answer'},
 {key:'changes',name:'Changes to your things',detail:'When your duty, booking or hosting changes'},
 {key:'announcements',name:'Announcements',detail:'New church announcements'},
 {key:'reviews',name:'Review queues',detail:'Items waiting for a manager',managers:true},
] as const;
export type Kind=typeof KINDS[number]['key'];
export type Preferences=Record<Kind,boolean>&{showDetails:boolean;version:number};
/** key: the first 16 hex digits of the SHA-256 of the phone's push address, so a page can tell which listed phone it is on. */
export type Device={id:string;label:string;createdAt:string;lastSentAt:string|null;key:string};
export type NotificationState={settings:Preferences;devices:Device[];manages:boolean;push:{available:boolean;publicKey:string|null}};

const obj=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('Invalid notification data');return v as Record<string,unknown>;};
const bool=(v:unknown)=>{if(typeof v!=='boolean')throw new Error('Invalid notification data');return v;};

export function parseState(raw:unknown):NotificationState{
 const p=obj(raw),s=obj(p.settings),push=obj(p.push);
 const settings={showDetails:bool(s.showDetails),version:Number(s.version)} as Preferences;
 if(!Number.isSafeInteger(settings.version)||settings.version<0)throw new Error('Invalid notification data');
 for(const k of KINDS)settings[k.key]=bool(s[k.key]);
 if(!Array.isArray(p.devices))throw new Error('Invalid notification data');
 const devices=p.devices.slice(0,10).map(d=>{const o=obj(d);return {id:String(o.id),label:String(o.label).slice(0,40),createdAt:String(o.createdAt),lastSentAt:o.lastSentAt==null?null:String(o.lastSentAt),key:typeof o.key==='string'&&/^[0-9a-f]{16}$/.test(o.key)?o.key:''};});
 return {settings,devices,manages:bool(p.manages),push:{available:bool(push.available),publicKey:typeof push.publicKey==='string'?push.publicKey:null}};
}

const base64url=/^[A-Za-z0-9_-]+={0,2}$/;
/** Only what each operation needs reaches the database. */
export function parseCommand(raw:unknown):Record<string,unknown>{
 const p=obj(raw),op=p.op;
 const only=(keys:string[])=>{if(Object.keys(p).some(k=>!keys.includes(k)))throw new Error('Invalid notification command');};
 if(op==='save'){
  only(['op','expectedVersion',...KINDS.map(k=>k.key),'showDetails']);
  if(!Number.isSafeInteger(p.expectedVersion)||(p.expectedVersion as number)<0)throw new Error('Invalid notification command');
  const out:Record<string,unknown>={op,expectedVersion:p.expectedVersion,showDetails:bool(p.showDetails)};
  for(const k of KINDS)out[k.key]=bool(p[k.key]);
  return out;
 }
 if(op==='subscribe'){
  only(['op','endpoint','p256dh','auth','label']);
  const endpoint=p.endpoint,key=p.p256dh,auth=p.auth,label=typeof p.label==='string'?p.label.trim().slice(0,40):'Phone';
  if(typeof endpoint!=='string'||endpoint.length>1000||!isPushService(endpoint))throw new Error('Invalid notification command');
  if(typeof key!=='string'||!base64url.test(key)||key.length<80||key.length>102)throw new Error('Invalid notification command');
  if(typeof auth!=='string'||!base64url.test(auth)||auth.length<16||auth.length>34)throw new Error('Invalid notification command');
  return {op,endpoint,p256dh:key,auth,label:label||'Phone'};
 }
 if(op==='unsubscribe'){
  only(['op','endpoint','id']);
  if(p.endpoint===undefined&&p.id===undefined)throw new Error('Invalid notification command');
  if(p.endpoint!==undefined&&(typeof p.endpoint!=='string'||p.endpoint.length>1000))throw new Error('Invalid notification command');
  if(p.id!==undefined&&(typeof p.id!=='string'||!/^[0-9a-f-]{36}$/i.test(p.id)))throw new Error('Invalid notification command');
  return {op,...(p.endpoint!==undefined?{endpoint:p.endpoint}:{}),...(p.id!==undefined?{id:p.id}:{})};
 }
 if(op==='test'){only(['op']);return {op};}
 throw new Error('Invalid notification command');
}

/** Database errors in plain words. */
export function failure(error:{code?:string;message?:string}|null|undefined):{status:number;error:string}{
 if(error?.code==='40001')return {status:409,error:'These settings changed on another device. They have been reloaded.'};
 if(error?.code==='42501')return {status:403,error:'Sign in again to change your notifications.'};
 if(error?.message==='Too many phones')return {status:422,error:'You can turn this on for up to 10 phones. Turn one off first.'};
 if(error?.message==='No phone')return {status:422,error:'Turn on phone notifications on this phone first.'};
 if(error?.code==='22023'||error?.code==='23514')return {status:400,error:'That could not be saved. Please try again.'};
 return {status:503,error:'Notifications are unavailable right now. Try again shortly.'};
}

/** A short name for this phone, from the browser's own description. Never sent anywhere but the member's list. */
export function deviceLabel(userAgent:string):string{
 if(/iPad/.test(userAgent))return 'iPad';
 if(/iPhone/.test(userAgent))return 'iPhone';
 if(/Android/.test(userAgent))return 'Android phone';
 if(/Macintosh/.test(userAgent))return 'Mac';
 if(/Windows/.test(userAgent))return 'Windows computer';
 return 'This device';
}
/** iPhone and iPad only deliver web notifications to an app added to the Home Screen. */
export function needsHomeScreen(userAgent:string,standalone:boolean):boolean{
 return /iPhone|iPad/.test(userAgent)&&!standalone;
}
/** The public key arrives as base64url text; the browser wants bytes. */
export function keyBytes(base64:string):Uint8Array<ArrayBuffer>{
 const padded=base64.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-base64.length%4)%4);
 const raw=atob(padded),out=new Uint8Array(new ArrayBuffer(raw.length));
 for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
 return out;
}

/** The same key the database lists for a phone (Device.key), worked out from this browser's push address. */
export async function endpointKey(endpoint:string):Promise<string>{
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(endpoint));
 return [...new Uint8Array(digest)].slice(0,8).map(b=>b.toString(16).padStart(2,'0')).join('');
}
