/**
 * Talk request and response contract (docs/talk/README.md). The server parses every command with parseTalkCommand
 * before the database rechecks who may read, post and look after each space. Browser types are a convenience only.
 */
export const MAX_TEXT=2000;
export const MAX_FILES=6;
export const MAX_FILE_BYTES=15*1024*1024;
/** What may be attached, and how it shows. Matches the talk-files bucket and app_private.talk_command. */
export const FILE_TYPES:Record<string,'image'|'file'>={
 'image/jpeg':'image','image/png':'image','image/webp':'image','image/gif':'image','image/heic':'image','image/heif':'image',
 'application/pdf':'file','text/plain':'file',
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'file',
 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'file',
 'application/vnd.openxmlformats-officedocument.presentationml.presentation':'file',
};
export const ACCEPT=Object.keys(FILE_TYPES).join(',');

export type Reaction={emoji:string;count:number;mine:boolean};
export type TalkFile={id:string;name:string;mime:string;size:number;kind:'image'|'file'};
export type Message={id:string;spaceId:string;kind:'message'|'milestone';body:string|null;pinned:boolean;authorId:string|null;authorName:string|null;
 createdAt:string;edited:boolean;mine:boolean;canEdit:boolean;canRemove:boolean;canPin:boolean;files:TalkFile[];reactions:Reaction[]};
export type SpaceInfo={id:string;kind:'group'|'unit';name:string;groupId:string;groupName:string;unitId:string|null;leader:boolean;canPost:boolean;who:string};
export type SpaceView={space:SpaceInfo;me:{id:string;name:string};readAt:string|null;messages:Message[];more:boolean;pinned:Message[]};
export type InboxSpace={id:string;kind:'group'|'unit';name:string;groupId:string;groupName:string;unitId:string|null;unread:number;lastAt:string|null;leader:boolean};
export type Inbox={spaces:InboxSpace[]};

export type TalkCommand=
 |{op:'message.post';requestId:string;spaceId:string;body:string|null;fileIds:string[];pinned:boolean}
 |{op:'message.edit';requestId:string;messageId:string;body:string|null}
 |{op:'message.remove';requestId:string;messageId:string}
 |{op:'message.pin';requestId:string;messageId:string;pinned:boolean}
 |{op:'react';requestId:string;messageId:string;emoji:string;on:boolean}
 |{op:'read';requestId:string;spaceId:string;at:string}
 |{op:'file.start';requestId:string;spaceId:string;name:string;mime:string;size:number};
export type TalkOp=TalkCommand['op'];
export type TalkInput<O extends TalkOp>=Omit<Extract<TalkCommand,{op:O}>,'requestId'|'op'>;

export class ContractError extends Error{}
const fail=(message='Check the details and try again.'):never=>{throw new ContractError(message);};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Json=Record<string,unknown>;
export const isUuid=(value:unknown):value is string=>typeof value==='string'&&UUID.test(value);
function uuid(value:unknown):string{if(!isUuid(value))fail();return value as string;}
function keys(value:Json,list:string[]){
 for(const key of Object.keys(value))if(!list.includes(key))fail();
 for(const key of list)if(!(key in value))fail();
}
function bool(value:unknown):boolean{if(typeof value!=='boolean')fail();return value as boolean;}
/** Message text keeps line breaks and refuses other control characters. Empty means none. */
export function text(value:unknown):string|null{
 if(value===null)return null;
 if(typeof value!=='string'||value.length>MAX_TEXT+200)fail();
 const trimmed=(value as string).trim();
 if(trimmed.length>MAX_TEXT)fail('Shorten the message to '+MAX_TEXT+' characters or fewer.');
 if(/[\u0000-\u0009\u000b-\u001f\u007f]/.test(trimmed))fail();
 return trimmed||null;
}
/**
 * Any emoji (Anthony's choice tk-d08, 2026-12-18): one emoji, including skin tones, flags and joined sequences
 * such as a family. Plain letters, digits and words are refused, so a reaction never carries a message.
 */
const EMOJI=/^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200d|\ufe0f|\u20e3|[\u{e0020}-\u{e007f}])+$/u;
export function isEmoji(value:unknown):value is string{
 if(typeof value!=='string'||!value||[...value].length>16)return false;
 return EMOJI.test(value)&&/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value)&&!/[\x00-\x7f]/.test(value);
}
/** The first emoji in what the member typed or pasted (any emoji the phone keyboard has). */
export function firstEmoji(input:string):string|null{
 const Seg=(Intl as unknown as {Segmenter?:new(l?:string,o?:{granularity:string})=>{segment:(s:string)=>Iterable<{segment:string}>}}).Segmenter;
 const parts=Seg?[...new Seg(undefined,{granularity:'grapheme'}).segment(input.trim())].map(s=>s.segment):[...input.trim()];
 return parts.find(isEmoji)??null;
}

function fileName(value:unknown):string{
 if(typeof value!=='string')fail();
 const name=(value as string).trim().slice(0,120);
 if(!name||/[\u0000-\u001f\u007f/\\]/.test(name))fail('Rename the file and try again.');
 return name;
}

export function parseTalkCommand(input:unknown):TalkCommand{
 if(!input||typeof input!=='object'||Array.isArray(input))fail();
 const p=input as Json,requestId=uuid(p.requestId);
 switch(p.op){
  case 'message.post':{
   keys(p,['op','requestId','spaceId','body','fileIds','pinned']);
   if(!Array.isArray(p.fileIds)||p.fileIds.length>MAX_FILES)fail('Attach up to '+MAX_FILES+' pictures or files.');
   const fileIds=[...new Set((p.fileIds as unknown[]).map(uuid))];
   const body=text(p.body);
   if(!body&&!fileIds.length)fail('Write something first.');
   return {op:'message.post',requestId,spaceId:uuid(p.spaceId),body,fileIds,pinned:bool(p.pinned)};
  }
  case 'message.edit':keys(p,['op','requestId','messageId','body']);return {op:'message.edit',requestId,messageId:uuid(p.messageId),body:text(p.body)};
  case 'message.remove':keys(p,['op','requestId','messageId']);return {op:'message.remove',requestId,messageId:uuid(p.messageId)};
  case 'message.pin':keys(p,['op','requestId','messageId','pinned']);return {op:'message.pin',requestId,messageId:uuid(p.messageId),pinned:bool(p.pinned)};
  case 'react':
   keys(p,['op','requestId','messageId','emoji','on']);
   if(!isEmoji(p.emoji))fail('Choose an emoji.');
   return {op:'react',requestId,messageId:uuid(p.messageId),emoji:p.emoji as string,on:bool(p.on)};
  case 'read':
   keys(p,['op','requestId','spaceId','at']);
   if(typeof p.at!=='string'||!/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/.test(p.at)||Number.isNaN(Date.parse(p.at)))fail();
   return {op:'read',requestId,spaceId:uuid(p.spaceId),at:p.at as string};
  case 'file.start':{
   keys(p,['op','requestId','spaceId','name','mime','size']);
   if(typeof p.mime!=='string'||!(p.mime in FILE_TYPES))fail('Pictures, PDF, Word, Excel, PowerPoint and text files can be shared.');
   if(!Number.isSafeInteger(p.size)||(p.size as number)<1)fail();
   if((p.size as number)>MAX_FILE_BYTES)fail('Files can be up to 15 MB.');
   return {op:'file.start',requestId,spaceId:uuid(p.spaceId),name:fileName(p.name),mime:p.mime as string,size:p.size as number};
  }
 }
 return fail('Unknown action.');
}

/** A saved command answers with the row it touched. */
export function isSavedReceipt(value:unknown):value is {ok:true;id:string}{
 return !!value&&typeof value==='object'&&(value as Json).ok===true&&isUuid((value as Json).id);
}

const messages:Record<string,[number,string]>={
 TALK_DENIED:[403,'This conversation is not open to you right now. Your group or role may have changed.'],
 TALK_EMPTY:[400,'Write something or add a picture first.'],
 TALK_LIMIT:[429,'That is a lot for one day. Try again tomorrow.'],
 TALK_FILE:[409,'That picture or file is no longer waiting to be sent. Add it again.'],
 TALK_FILE_TYPE:[400,'Pictures, PDF, Word, Excel, PowerPoint and text files can be shared.'],
 TALK_INVALID:[400,'Check the details and try again.'],
 GG_INVALID:[400,'Check the details and try again.'],
};
export function talkFailure(error:{message?:string;code?:string}|null|undefined):{status:number;code:string;error:string}{
 const code=Object.keys(messages).find(key=>error?.message===key)??(error?.code==='42501'?'TALK_DENIED':error?.code==='22023'?'TALK_INVALID':'UNAVAILABLE');
 const [status,message]=messages[code]??[503,'Talk is unavailable right now. Try again shortly.'];
 return {status,code:code==='GG_INVALID'?'TALK_INVALID':code,error:message};
}

// ---- Display helpers (pure; shared by the page and tests) ----
const ZONE='America/Los_Angeles';
const dayOf=(iso:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(iso));
/** "Today", "Yesterday" or "Wednesday, December 16" in Las Vegas time. */
export function dayDivider(iso:string,now=new Date()):string{
 const day=dayOf(iso),today=dayOf(now.toISOString()),yesterday=dayOf(new Date(now.getTime()-864e5).toISOString());
 if(day===today)return 'Today';
 if(day===yesterday)return 'Yesterday';
 return new Intl.DateTimeFormat('en-US',{timeZone:ZONE,weekday:'long',month:'long',day:'numeric'}).format(new Date(iso));
}
export const timeOf=(iso:string)=>new Intl.DateTimeFormat('en-US',{timeZone:ZONE,hour:'numeric',minute:'2-digit'}).format(new Date(iso));
export const sameDay=(a:string,b:string)=>dayOf(a)===dayOf(b);
/** Messages from one person within five minutes of each other share one name line. */
export function startsGroup(previous:Message|undefined,current:Message):boolean{
 if(!previous||previous.kind!==current.kind||current.kind==='milestone')return true;
 if(previous.authorId!==current.authorId||!sameDay(previous.createdAt,current.createdAt))return true;
 return Date.parse(current.createdAt)-Date.parse(previous.createdAt)>5*60000;
}
export function fileSize(bytes:number):string{
 if(bytes<1024)return bytes+' B';
 if(bytes<1024*1024)return Math.round(bytes/1024)+' KB';
 return (Math.round(bytes/1024/1024*10)/10)+' MB';
}
/** A database time in microseconds: JavaScript dates stop at milliseconds, the database keeps six digits. */
export function micros(iso:string):number{
 const ms=Date.parse(iso);
 const extra=/\.\d{3}(\d{1,3})/.exec(iso)?.[1]??'';
 return ms*1000+(extra?Number(extra.padEnd(3,'0')):0);
}
/** Where the New line goes: the first message from someone else after the read position. */
export function firstUnread(messages:Message[],readAt:string|null,meId:string):string|null{
 const since=readAt?micros(readAt):-Infinity;
 return messages.find(m=>m.authorId!==meId&&micros(m.createdAt)>since)?.id??null;
}
