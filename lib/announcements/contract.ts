/**
 * Announcements request/response contract. The server parses every command before the database
 * rechecks the manager grant. Browser types are a convenience only.
 */
export type Item={id:string;title:string;body:string|null;link:string|null;public:boolean;endsOn:string|null;createdAt:string;canRemove:boolean};
export type Workspace={today:string;canPost:boolean;items:Item[]};
export type FeedItem={id:string;title:string;body:string|null;link:string|null;endsOn:string|null;postedAt:string};
export type Feed={version:1;today:string;items:FeedItem[]};
export type Command=
 |{op:'post';requestId:string;title:string;body:string|null;link:string|null;public:boolean;endsOn:string|null}
 |{op:'remove';requestId:string;id:string};

export class ContractError extends Error{}
const fail=(message='Check the details and try again.'):never=>{throw new ContractError(message);};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL=/[\u0000-\u001f\u007f]/;
type Json=Record<string,unknown>;
function object(value:unknown):Json{if(!value||typeof value!=='object'||Array.isArray(value))fail();return value as Json;}
function only(input:Json,keys:string[]){if(Object.keys(input).some(k=>!keys.includes(k)))fail();}
function uuid(value:unknown,message?:string){if(typeof value!=='string'||!UUID.test(value))fail(message);return (value as string).toLowerCase();}
function date(value:unknown){
 if(value===null||value===undefined||value==='')return null;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))fail('Choose a valid last day.');
 const d=new Date((value as string)+'T00:00:00Z');if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==value)fail('Choose a valid last day.');
 return value as string;
}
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
  only(input,['op','requestId','title','body','link','public','endsOn']);
  const title=text(input.title,120,'title',true) as string;
  if(CONTROL.test(title))fail('Keep the title on one line.');
  const link=text(input.link,500,'link',false);
  if(link!==null&&!isLink(link))fail('Use a link that starts with https://');
  if(typeof input.public!=='boolean')fail();
  return {op:'post',requestId:uuid(input.requestId),title,body:text(input.body,1000,'message',false),link,public:input.public as boolean,endsOn:date(input.endsOn)};
 }
 if(input.op==='remove'){
  only(input,['op','requestId','id']);
  return {op:'remove',requestId:uuid(input.requestId),id:uuid(input.id)};
 }
 return fail();
}
function str(v:unknown){return typeof v==='string'?v:null;}
export function parseWorkspace(value:unknown):Workspace{
 const w=object(value);
 const items=Array.isArray(w.items)?w.items.map(object).map(i=>({id:String(i.id),title:String(i.title??''),body:str(i.body),link:str(i.link),public:i.public===true,
  endsOn:str(i.endsOn),createdAt:String(i.createdAt??''),canRemove:i.canRemove===true})):[];
 return {today:String(w.today??''),canPost:w.canPost===true,items};
}
/** The public widget feed: only fields that are safe for anyone with the address. */
export function toFeed(value:unknown):Feed{
 const w=object(value);
 const items=Array.isArray(w.items)?w.items.map(object).slice(0,20).map(i=>({id:String(i.id),title:String(i.title??''),body:str(i.body),link:str(i.link),endsOn:str(i.endsOn),postedAt:String(i.postedAt??'')})):[];
 return {version:1,today:String(w.today??''),items};
}
const messages:Record<string,[number,string]>={
 ANN_INVALID:[400,'Check the details and try again.'],
 ANN_NOT_FOUND:[404,'That announcement was already removed.'],
 ANN_DENIED:[403,'Only an announcements manager can do that.'],
};
export function commandFailure(error:{message?:string;code?:string}|null|undefined):{status:number;code:string;error:string}{
 const code=Object.keys(messages).find(key=>error?.message===key)??(error?.code==='42501'?'ANN_DENIED':error?.code==='22023'||error?.code==='23514'||error?.code==='22007'||error?.code==='22008'?'ANN_INVALID':error?.code==='P0002'?'ANN_NOT_FOUND':'UNAVAILABLE');
 const [status,message]=messages[code]??[503,'Announcements are unavailable right now. Try again shortly.'];
 return {status,code,error:message};
}
