/**
 * Announcements request/response contract. The server parses every command before the database
 * rechecks the manager grant. Browser types are a convenience only.
 */
/** Who a notice is for. Public and TV are separate switches that only a notice for everyone may carry. */
export type AudienceKind='everyone'|'group'|'unit'|'department';
export type Audience={kind:AudienceKind;id:string|null;name:string|null};
export type Item={id:string;title:string;body:string|null;link:string|null;public:boolean;onTv:boolean;pinned:boolean;held:boolean;startsOn:string|null;endsOn:string|null;
 createdAt:string;audience:Audience;canRemove:boolean;canPin:boolean;
 canAcknowledge?:boolean;acknowledged?:boolean;acknowledgmentCount?:number};
export type Place={id:string;name:string};
/** groups and departments list only what this member may post to (all for a manager, their own groups for a group leader). */
export type Workspace={today:string;canPost:boolean;canPostEveryone:boolean;groups:(Place&{units:Place[]})[];departments:Place[];items:Item[]};
export type FeedItem={id:string;title:string;body:string|null;link:string|null;endsOn:string|null;postedAt:string};
export type Feed={version:1;today:string;items:FeedItem[]};
export type Command=
 |{op:'post';requestId:string;title:string;body:string|null;link:string|null;audience:{kind:AudienceKind;id:string|null};
   public:boolean;onTv:boolean;pinned:boolean;startsOn:string|null;endsOn:string|null}
 |{op:'remove';requestId:string;id:string}
 |{op:'pin';requestId:string;id:string;pinned:boolean}
 |{op:'release';requestId:string;id:string}
 |{op:'acknowledge';id:string};

export class ContractError extends Error{}
const fail=(message='Check the details and try again.'):never=>{throw new ContractError(message);};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL=/[\u0000-\u001f\u007f]/;
type Json=Record<string,unknown>;
function object(value:unknown):Json{if(!value||typeof value!=='object'||Array.isArray(value))fail();return value as Json;}
function only(input:Json,keys:string[]){if(Object.keys(input).some(k=>!keys.includes(k)))fail();}
function uuid(value:unknown,message?:string){if(typeof value!=='string'||!UUID.test(value))fail(message);return (value as string).toLowerCase();}
function date(value:unknown,label='last day'){
 if(value===null||value===undefined||value==='')return null;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))fail(`Choose a valid ${label}.`);
 const d=new Date((value as string)+'T00:00:00Z');if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==value)fail(`Choose a valid ${label}.`);
 return value as string;
}
const KINDS:AudienceKind[]=['everyone','group','unit','department'];
function audience(value:unknown){
 // Requests from before audiences existed carry none: they are for everyone.
 if(value===undefined)return {kind:'everyone' as AudienceKind,id:null};
 const input=object(value);only(input,['kind','id']);
 const kind=input.kind as AudienceKind;if(!KINDS.includes(kind))fail('Choose who this is for.');
 if(kind==='everyone'){if(input.id!==null&&input.id!==undefined)fail();return {kind,id:null};}
 return {kind,id:uuid(input.id,'Choose who this is for.')};
}
function flag(value:unknown){if(value===undefined)return false;if(typeof value!=='boolean')fail();return value as boolean;}
function text(value:unknown,max:number,label:string,required:boolean){
 if(value===null||value===undefined)return required?fail(`Add a ${label}.`):null;
 if(typeof value!=='string')fail();
 const s=(value as string).trim();
 if(!s)return required?fail(`Add a ${label}.`):null;
 if(s.length>max)fail(`Keep the ${label} under ${max} characters.`);
 return s;
}
export function isLink(value:string){
 try{const u=new URL(value);return u.protocol==='https:'&&!/\s/.test(value)&&value.length<=500;}catch{return false;}
}
export function parseCommand(value:unknown):Command{
 const input=object(value);
 if(input.op==='post'){
  only(input,['op','requestId','title','body','link','audience','public','onTv','pinned','startsOn','endsOn']);
  const title=text(input.title,120,'title',true) as string;
  if(CONTROL.test(title))fail('Keep the title on one line.');
  const link=text(input.link,500,'link',false);
  if(link!==null&&!isLink(link))fail('Use a link that starts with https://');
  if(typeof input.public!=='boolean')fail();
  const to=audience(input.audience),onTv=flag(input.onTv);
  if((input.public||onTv)&&to.kind!=='everyone')fail('Only a notice for everyone can be public or on the TV.');
  const startsOn=date(input.startsOn,'first day'),endsOn=date(input.endsOn);
  if(startsOn&&endsOn&&endsOn<startsOn)fail('Choose a last day on or after the first day.');
  return {op:'post',requestId:uuid(input.requestId),title,body:text(input.body,1000,'message',false),link,audience:to,
   public:input.public as boolean,onTv,pinned:flag(input.pinned),startsOn,endsOn};
 }
 if(input.op==='acknowledge'){
  only(input,['op','id']);
  return {op:'acknowledge',id:uuid(input.id)};
 }
 if(input.op==='release'){
  only(input,['op','requestId','id']);
  return {op:'release',requestId:uuid(input.requestId),id:uuid(input.id)};
 }
 if(input.op==='pin'){
  only(input,['op','requestId','id','pinned']);
  if(typeof input.pinned!=='boolean')fail();
  return {op:'pin',requestId:uuid(input.requestId),id:uuid(input.id),pinned:input.pinned as boolean};
 }
 if(input.op==='remove'){
  only(input,['op','requestId','id']);
  return {op:'remove',requestId:uuid(input.requestId),id:uuid(input.id)};
 }
 return fail();
}
function str(v:unknown){return typeof v==='string'?v:null;}
const places=(value:unknown):Place[]=>Array.isArray(value)?value.map(object).map(p=>({id:String(p.id),name:String(p.name??'')})):[];
function audienceOf(value:unknown):Audience{
 const a=value&&typeof value==='object'?value as Json:{};
 const kind=KINDS.includes(a.kind as AudienceKind)?a.kind as AudienceKind:'everyone';
 return {kind,id:str(a.id),name:str(a.name)};
}
export function parseWorkspace(value:unknown):Workspace{
 const w=object(value);
 const manager=w.canPostEveryone===true;
 const items=Array.isArray(w.items)?w.items.map(object).map(i=>({id:String(i.id),title:String(i.title??''),body:str(i.body),link:str(i.link),public:i.public===true,
  onTv:i.onTv===true,pinned:i.pinned===true,held:i.held===true,startsOn:str(i.startsOn),endsOn:str(i.endsOn),createdAt:String(i.createdAt??''),audience:audienceOf(i.audience),
  canRemove:i.canRemove===true,canPin:i.canPin===true,canAcknowledge:i.canAcknowledge===true,
  acknowledged:i.canAcknowledge===true&&i.acknowledged===true,
  acknowledgmentCount:manager&&typeof i.acknowledgmentCount==='number'&&Number.isSafeInteger(i.acknowledgmentCount)&&i.acknowledgmentCount>=0?i.acknowledgmentCount:undefined})):[];
 const groups=Array.isArray(w.groups)?w.groups.map(object).map(g=>({id:String(g.id),name:String(g.name??''),units:places(g.units)})):[];
 return {today:String(w.today??''),canPost:w.canPost===true,canPostEveryone:manager,groups,departments:places(w.departments),items};
}
/** A short label for who a notice is for, as members see it under the title. */
export function audienceLabel(item:Pick<Item,'audience'|'public'>):string{
 const {kind,name}=item.audience;
 if(kind==='everyone')return item.public?'Everyone and public':'Everyone';
 return name||{group:'Group',unit:'Unit',department:'Department'}[kind];
}
/** The public widget feed and the church TV list share this shape: only fields that are safe for anyone with the address. */
export function toFeed(value:unknown):Feed{
 const w=object(value);
 const items=Array.isArray(w.items)?w.items.map(object).slice(0,20).map(i=>({id:String(i.id),title:String(i.title??''),body:str(i.body),link:str(i.link),endsOn:str(i.endsOn),postedAt:String(i.postedAt??'')})):[];
 return {version:1,today:String(w.today??''),items};
}
const messages:Record<string,[number,string]>={
 ANN_INVALID:[400,'Check the details and try again.'],
 ANN_NOT_FOUND:[404,'That announcement was already removed or released.'],
 ANN_DENIED:[403,'Only an announcements manager can do that.'],
 ANN_WIDE_ONLY:[400,'Only a manager can make a notice for everyone public or show it on the TV.'],
 ANN_PAST:[400,'Choose a first day from today on, and a last day on or after it.'],
};
export function commandFailure(error:{message?:string;code?:string}|null|undefined):{status:number;code:string;error:string}{
 const code=Object.keys(messages).find(key=>error?.message===key)??(error?.code==='42501'?'ANN_DENIED':error?.code==='22023'||error?.code==='23514'||error?.code==='22007'||error?.code==='22008'?'ANN_INVALID':error?.code==='P0002'?'ANN_NOT_FOUND':'UNAVAILABLE');
 const [status,message]=messages[code]??[503,'Announcements are unavailable right now. Try again shortly.'];
 return {status,code,error:message};
}

/** Audience choices this member may post to, as picker options ("kind:id"). */
export function audienceOptions(w:Workspace):{value:string;label:string}[]{
 const out:{value:string;label:string}[]=[];
 if(w.canPostEveryone)out.push({value:'everyone:',label:'Everyone'});
 for(const g of w.groups){out.push({value:'group:'+g.id,label:g.name});for(const u of g.units)out.push({value:'unit:'+u.id,label:`${g.name} · ${u.name}`});}
 for(const d of w.departments)out.push({value:'department:'+d.id,label:`${d.name} department`});
 return out;
}
/** A request id that also works on plain http church Wi-Fi addresses, where crypto.randomUUID is missing. */
export function newRequestId():string{
 return typeof crypto!=='undefined'&&'randomUUID' in crypto?crypto.randomUUID():'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(Number(c)^(Math.random()*16>>Number(c)/4)).toString(16));
}
