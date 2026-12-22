/**
 * Talk request and response contract (docs/talk/README.md). The server parses every command with parseTalkCommand
 * before the database rechecks who may read, post and look after each space. Browser types are a convenience only.
 */
export const MAX_TEXT=2000;
export const MAX_FILES=6;
export const MAX_FILE_BYTES=15*1024*1024;
export const MAX_MENTIONS=20;
export const MAX_PINS=5;
/** Small polls: the question, 2 to 6 choices, and an optional closing time up to 30 days ahead. */
export const POLL_QUESTION=300;
export const POLL_OPTION=80;
export const POLL_MAX=6;
export const POLL_DAYS=30;
/** Asking before naming this many people or more at once (plan rule f28). */
export const MANY_PEOPLE=10;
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
export type Mention={id:string;name:string};
export type Message={id:string;spaceId:string;kind:'message'|'milestone'|'card';body:string|null;pinned:boolean;authorId:string|null;authorName:string|null;
 createdAt:string;edited:boolean;mine:boolean;canEdit:boolean;canRemove:boolean;canPin:boolean;files:TalkFile[];reactions:Reaction[];
 /** Removed, but kept as a line because replies under it are still open. */
 removed:boolean;parentId:string|null;canReply:boolean;canClose:boolean;repliesClosed:boolean;
 replyCount:number;lastReplyAt:string|null;replyNew:number;muted:boolean;
 mentions:Mention[];mentionLeaders:boolean;mentionAll:boolean;forMe:boolean;
 /** Set when this message is a forwarded card. It always shows the original as it is now. */
 forward?:Forward|null;
 /** Only on your own messages: how many others have read up to it (tk-f45). */
 seenBy?:number;
 /** The reader's own saved mark and reminder. */
 saved?:boolean;remindAt?:string|null;
 /** A small poll: the message text is the question. */
 poll?:Poll|null;
 /** A module's card (no writer, no text): the live state of the record it points at. */
 card?:Card|null};
/** Cover card in a duty department space: never says who asked off or why. */
export type CoverCard={card:'cover';serviceId:string;dutyId:string;duty:string;department:string;worship:string;period:string;startsAt:string;
 state:'open'|'filled'|'past'|'gone';offered:boolean;canOffer:boolean};
/** The week's services in a department space, posted on Sunday (tk-s07). */
export type WeekCard={card:'week';weekStart:string;department:string;services:{serviceId:string;worship:string;period:string;startsAt:string;places:number;open:number;mine:string[]}[]};
export type Card=CoverCard|WeekCard;
export type SpaceKind='group'|'unit'|'department'|'group_leaders';
/** How a space is named in lists: a group's board, a unit's chat, a department's team space. */
export const spaceTitle=(kind:SpaceKind,name:string)=>kind==='group'?name+' board':kind==='unit'?name+' chat':kind==='department'?name+' team':name;
/** The top of a department space: its next service with open places, and whether the Sunday post is on. */
export type DepartmentInfo={key:string;weekly:boolean;next:{serviceId:string;worship:string;period:string;startsAt:string;open:number}|null};
export type Poll={options:{text:string;count:number;mine:boolean}[];multi:boolean;closesAt:string|null;closed:boolean;voters:number;canClose:boolean};
/** Your own posts waiting to go out, soonest first, then any that could not be sent. */
export type ScheduledView={items:{id:string;spaceId:string;spaceKind:SpaceKind;spaceName:string;body:string;sendAt:string;createdAt:string;notSent:'access'|'limit'|null}[]};
export const SCHEDULE_DAYS=30;
export type PollVoters={options:{text:string;people:{id:string;name:string}[]}[]};
export type SavedView={items:{spaceId:string;spaceKind:SpaceKind;spaceName:string;savedAt:string;remindAt:string|null;due:boolean;message:Message}[];due:number};
export type Seen={people:{id:string;name:string}[];of:number};
/** A forwarded original: its text, who wrote it and where. canOpen when the reader can open that space. */
export type Forward={removed:true}|{removed:false;id:string;parentId:string|null;spaceId:string;spaceName:string;authorName:string|null;
 createdAt:string;edited:boolean;body:string|null;files:number;canOpen:boolean};
export type Person={id:string;name:string;leader:boolean};
export type SpaceInfo={id:string;kind:SpaceKind;name:string;groupId:string|null;groupName:string|null;unitId:string|null;leader:boolean;canPost:boolean;who:string;department?:DepartmentInfo|null};
/** people comes with the newest page only: the members who can read the space, for @mentions. */
export type SpaceView={space:SpaceInfo;me:{id:string;name:string};readAt:string|null;messages:Message[];more:boolean;pinned:Message[];people?:Person[]};
export type ThreadView={spaceId:string;spaceName:string;message:Message;readAt:string|null;following:boolean;replies:Message[];
 /** Older replies left out (only the newest 500 are sent). */
 earlier:number};
export type InboxSpace={id:string;kind:SpaceKind;name:string;groupId:string|null;groupName:string|null;unitId:string|null;unread:number;forYou:number;lastAt:string|null;leader:boolean};
export type Inbox={spaces:InboxSpace[]};
export type Unread={spaces:number;forYou:number};
/** The threads inbox: followed threads across spaces, newest reply first (at most 50), and how many have new replies. */
export type ThreadsView={threads:{spaceId:string;spaceKind:SpaceKind;spaceName:string;message:Message}[];newThreads:number};

export type TalkNotificationLevel='everything'|'for_me'|'muted';
export type TalkPreferences={spaces:{spaceId:string;level:TalkNotificationLevel}[]};

export type TalkCommand=
 |{op:'message.post';requestId:string;spaceId:string;body:string|null;fileIds:string[];pinned:boolean;
   parentId?:string;mentions?:string[];mentionLeaders?:boolean;mentionAll?:boolean}
 |{op:'message.edit';requestId:string;messageId:string;body:string|null}
 |{op:'message.remove';requestId:string;messageId:string}
 |{op:'message.pin';requestId:string;messageId:string;pinned:boolean}
 |{op:'react';requestId:string;messageId:string;emoji:string;on:boolean}
 |{op:'read';requestId:string;spaceId:string;at:string}
 |{op:'message.forward';requestId:string;messageId:string;spaceId:string;body?:string|null}
 |{op:'message.save';requestId:string;messageId:string;saved:boolean;remindAt?:string|null}
 |{op:'poll.create';requestId:string;spaceId:string;question:string;options:string[];multi:boolean;closesAt?:string|null}
 |{op:'poll.vote';requestId:string;messageId:string;choices:number[]}
 |{op:'poll.close';requestId:string;messageId:string}
 |{op:'space.level';requestId:string;spaceId:string;level:TalkNotificationLevel}
 |{op:'department.weekly';requestId:string;spaceId:string;on:boolean}
 |{op:'schedule.create';requestId:string;spaceId:string;body:string;sendAt:string}
 |{op:'schedule.cancel';requestId:string;scheduleId:string}
 |{op:'thread.close';requestId:string;messageId:string;closed:boolean}
 |{op:'thread.mute';requestId:string;messageId:string;muted:boolean}
 |{op:'thread.read';requestId:string;messageId:string;at:string}
 |{op:'file.start';requestId:string;spaceId:string;name:string;mime:string;size:number};
export type TalkOp=TalkCommand['op'];
export type TalkInput<O extends TalkOp>=Omit<Extract<TalkCommand,{op:O}>,'requestId'|'op'>;

export class ContractError extends Error{}
const fail=(message='Check the details and try again.'):never=>{throw new ContractError(message);};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Json=Record<string,unknown>;
export const isUuid=(value:unknown):value is string=>typeof value==='string'&&UUID.test(value);
function uuid(value:unknown):string{if(!isUuid(value))fail();return value as string;}
function keys(value:Json,list:string[],optional:string[]=[]){
 for(const key of Object.keys(value))if(!list.includes(key)&&!optional.includes(key))fail();
 for(const key of list)if(!(key in value))fail();
}
const TIME=/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/;
function time(value:unknown):string{
 if(typeof value!=='string'||value.length>40||!TIME.test(value)||Number.isNaN(Date.parse(value)))fail();
 return value as string;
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

/** A poll question or choice: one line, trimmed, not empty. */
function pollText(value:unknown,max:number,empty:string):string{
 if(typeof value!=='string'||value.length>max+200)fail();
 const v=(value as string).trim();
 if(!v)fail(empty);
 if(v.length>max)fail('Shorten it to '+max+' characters or fewer.');
 if(/[\u0000-\u001f\u007f]/.test(v))fail();
 return v;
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
   keys(p,['op','requestId','spaceId','body','fileIds','pinned'],['parentId','mentions','mentionLeaders','mentionAll']);
   if(!Array.isArray(p.fileIds)||p.fileIds.length>MAX_FILES)fail('Attach up to '+MAX_FILES+' pictures or files.');
   const fileIds=[...new Set((p.fileIds as unknown[]).map(uuid))];
   const body=text(p.body);
   if(!body&&!fileIds.length)fail('Write something first.');
   const out:TalkCommand={op:'message.post',requestId,spaceId:uuid(p.spaceId),body,fileIds,pinned:bool(p.pinned)};
   if('parentId' in p){out.parentId=uuid(p.parentId);if(out.pinned)fail('Replies cannot be pinned.');}
   if('mentions' in p){
    if(!Array.isArray(p.mentions)||p.mentions.length>MAX_MENTIONS)fail('Name up to '+MAX_MENTIONS+' people in one message.');
    out.mentions=[...new Set((p.mentions as unknown[]).map(uuid))];
   }
   if('mentionLeaders' in p)out.mentionLeaders=bool(p.mentionLeaders);
   if('mentionAll' in p)out.mentionAll=bool(p.mentionAll);
   return out;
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
   return {op:'read',requestId,spaceId:uuid(p.spaceId),at:time(p.at)};
  case 'message.forward':{
   keys(p,['op','requestId','messageId','spaceId'],['body']);
   const out:TalkCommand={op:'message.forward',requestId,messageId:uuid(p.messageId),spaceId:uuid(p.spaceId)};
   if('body' in p)out.body=text(p.body);
   return out;
  }
  case 'message.save':{
   keys(p,['op','requestId','messageId','saved'],['remindAt']);
   const out:TalkCommand={op:'message.save',requestId,messageId:uuid(p.messageId),saved:bool(p.saved)};
   if('remindAt' in p)out.remindAt=p.remindAt===null?null:time(p.remindAt);
   if(!out.saved&&out.remindAt)fail();
   return out;
  }
  case 'poll.create':{
   keys(p,['op','requestId','spaceId','question','options','multi'],['closesAt']);
   const question=pollText(p.question,POLL_QUESTION,'Write the question first.');
   if(!Array.isArray(p.options)||p.options.length<2||p.options.length>POLL_MAX)fail('Give 2 to '+POLL_MAX+' choices.');
   const options=(p.options as unknown[]).map(o=>pollText(o,POLL_OPTION,'Fill in every choice or remove the empty ones.'));
   if(new Set(options.map(o=>o.toLowerCase())).size!==options.length)fail('Each choice needs to be different.');
   const out:TalkCommand={op:'poll.create',requestId,spaceId:uuid(p.spaceId),question,options,multi:bool(p.multi)};
   if('closesAt' in p)out.closesAt=p.closesAt===null?null:time(p.closesAt);
   return out;
  }
  case 'poll.vote':{
   keys(p,['op','requestId','messageId','choices']);
   if(!Array.isArray(p.choices)||p.choices.length>POLL_MAX||(p.choices as unknown[]).some(c=>!Number.isInteger(c)||(c as number)<0||(c as number)>=POLL_MAX))fail();
   return {op:'poll.vote',requestId,messageId:uuid(p.messageId),choices:[...new Set(p.choices as number[])]};
  }
  case 'poll.close':keys(p,['op','requestId','messageId']);return {op:'poll.close',requestId,messageId:uuid(p.messageId)};
  case 'space.level':{
   keys(p,['op','requestId','spaceId','level']);
   const level=p.level;
   if(level==='everything'||level==='for_me'||level==='muted'){
    return {op:'space.level',requestId,spaceId:uuid(p.spaceId),level};
   }
   return fail();
  }
  case 'department.weekly':keys(p,['op','requestId','spaceId','on']);return {op:'department.weekly',requestId,spaceId:uuid(p.spaceId),on:bool(p.on)};
  case 'schedule.create':{
   keys(p,['op','requestId','spaceId','body','sendAt']);
   const body=text(p.body);
   if(!body)fail('Write something first.');
   return {op:'schedule.create',requestId,spaceId:uuid(p.spaceId),body:body as string,sendAt:time(p.sendAt)};
  }
  case 'schedule.cancel':keys(p,['op','requestId','scheduleId']);return {op:'schedule.cancel',requestId,scheduleId:uuid(p.scheduleId)};
  case 'thread.close':keys(p,['op','requestId','messageId','closed']);return {op:'thread.close',requestId,messageId:uuid(p.messageId),closed:bool(p.closed)};
  case 'thread.mute':keys(p,['op','requestId','messageId','muted']);return {op:'thread.mute',requestId,messageId:uuid(p.messageId),muted:bool(p.muted)};
  case 'thread.read':keys(p,['op','requestId','messageId','at']);return {op:'thread.read',requestId,messageId:uuid(p.messageId),at:time(p.at)};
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
 TALK_CLOSED:[409,'Replies to this message are closed.'],
 TALK_MENTION:[400,'Only people who can read this conversation can be named.'],
 TALK_POLL:[400,'A poll needs a question and 2 to 6 different choices.'],
 TALK_POLL_TIME:[400,'Choose a closing time from a few minutes to 30 days ahead.'],
 TALK_POLL_CLOSED:[409,'This poll is closed.'],
 TALK_SCHEDULE_TIME:[400,'Choose a time from a minute to 30 days ahead.'],
 TALK_SCHEDULE_GONE:[409,'That post has already gone out or was cancelled.'],
 TALK_REMIND:[400,'Choose a reminder time from now to a year ahead.'],
 TALK_EDIT_LATE:[409,'Messages can be changed for 24 hours after they are sent.'],
 TALK_PIN_LIMIT:[409,'Up to '+MAX_PINS+' messages can be pinned. Unpin one first.'],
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

// ---- Mentions ----
/** A name as typed in a message: @ followed by the person's display name. */
export const mentionText=(name:string)=>'@'+name;
/** Is "@Name" in the text as a whole name (so "@Anna Example" does not match inside "@Anna Exampleton")? */
export function hasName(body:string,name:string):boolean{
 const needle=mentionText(name);
 for(let i=body.indexOf(needle);i>=0;i=body.indexOf(needle,i+1)){
  const after=body.slice(i+needle.length,i+needle.length+2);
  if(!after||!/^[\p{L}\p{N}]/u.test(after))return true;
 }
 return false;
}
/**
 * Who a message names. A name shared by two people names only the ones picked from the list (picked holds their
 * ids), so typing or picking one never notifies the other. Your own name never counts.
 */
export function namedIn(body:string,people:Mention[],meId='',picked:ReadonlySet<string>=new Set()):string[]{
 return people.filter(p=>p.id!==meId&&hasName(body,p.name)
  &&(picked.has(p.id)||!people.some(o=>o.id!==p.id&&o.name===p.name))).map(p=>p.id);
}
/** The word being typed after an @ at the cursor, or null when the cursor is not in a mention. */
export function mentionQuery(body:string,cursor:number):{start:number;query:string}|null{
 const before=body.slice(0,cursor);
 const at=before.lastIndexOf('@');
 if(at<0||(at>0&&!/\s/.test(before[at-1])))return null;
 const query=before.slice(at+1);
 if(query.length>40||/\n/.test(query)||/\s\s/.test(query))return null;
 return {start:at,query};
}
export type Piece={text:string;mention?:'person'|'me'|'group'};
/** Splits message text so @names, @leaders and @everyone can be shown in bold. */
export function mentionPieces(body:string,m:Pick<Message,'mentions'|'mentionLeaders'|'mentionAll'>,meId:string):Piece[]{
 const marks:{at:number;len:number;kind:'person'|'me'|'group'}[]=[];
 const mark=(needle:string,kind:'person'|'me'|'group')=>{
  for(let i=body.indexOf(needle);i>=0;i=body.indexOf(needle,i+needle.length))
   if(!marks.some(x=>i<x.at+x.len&&x.at<i+needle.length))marks.push({at:i,len:needle.length,kind});
 };
 for(const p of [...m.mentions].sort((a,b)=>b.name.length-a.name.length))mark(mentionText(p.name),p.id===meId?'me':'person');
 if(m.mentionLeaders)mark('@leaders','group');
 if(m.mentionAll)mark('@everyone','group');
 marks.sort((a,b)=>a.at-b.at);
 const out:Piece[]=[];let i=0;
 for(const x of marks){if(x.at>i)out.push({text:body.slice(i,x.at)});out.push({text:body.slice(x.at,x.at+x.len),mention:x.kind});i=x.at+x.len;}
 if(i<body.length)out.push({text:body.slice(i)});
 return out;
}
/** "1 vote" or "4 votes". */
export const voteLabel=(n:number)=>n===1?'1 vote':n+' votes';
/** A choice's share of the people who voted, as a whole percent. */
export const pollShare=(count:number,voters:number)=>voters?Math.round(count*100/voters):0;
/** The choices after tapping one: a single-choice poll swaps (or clears) it, a several-choice poll toggles it. */
export function pollChoices(p:Pick<Poll,'options'|'multi'>,tapped:number):number[]{
 const mine=p.options.flatMap((o,i)=>o.mine?[i]:[]);
 if(!p.multi)return mine.length===1&&mine[0]===tapped?[]:[tapped];
 return mine.includes(tapped)?mine.filter(i=>i!==tapped):[...mine,tapped].sort((a,b)=>a-b);
}
/** "1 reply" or "4 replies". */
export const replyLabel=(n:number)=>n===1?'1 reply':n+' replies';
/** A service's day and time in Las Vegas: "Sat, Dec 20, 10:00 AM". */
export const serviceWhen=(iso:string)=>new Intl.DateTimeFormat('en-US',{timeZone:ZONE,weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(iso));
/** "2 open places", "1 open place" or "All filled". */
export const openLabel=(n:number)=>n===0?'All filled':n===1?'1 open place':n+' open places';
