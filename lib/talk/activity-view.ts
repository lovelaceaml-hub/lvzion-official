import type {AnnouncementActivityItem} from '../announcements/activity';
import {audienceLabel,parseWorkspace} from '../announcements/contract';
import {isUuid} from './contract';

export type ActivityItem={
 id:string;kind:'mention'|'reply'|'reaction'|'notice';title:string;scope:string;occurredAt:string;href:string;
};
export type ActivityView={items:ActivityItem[];talkAvailable:boolean;hasMore:boolean};

const record=(value:unknown)=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
const validTime=(value:unknown):value is string=>typeof value==='string'&&Number.isFinite(Date.parse(value));

function talkItem(value:unknown):ActivityItem|null{
 const row=record(value);
 if(!row)return null;
 const {id,kind,spaceId,messageId,threadId,actorName,spaceName,occurredAt}=row;
 if((kind!=='mention'&&kind!=='reply'&&kind!=='reaction')||typeof id!=='string'||
  !isUuid(spaceId)||!isUuid(messageId)||(threadId!==null&&!isUuid(threadId))||
  typeof actorName!=='string'||typeof spaceName!=='string'||!validTime(occurredAt))return null;
 const action=kind==='mention'?'mentioned you':kind==='reply'?'replied to you':threadId?'reacted to your reply':'reacted to your post';
 return {id,kind,title:actorName+' '+action,scope:spaceName,occurredAt,
  href:'/talk/'+spaceId+(threadId?'#thread-'+threadId:'#m-'+messageId)};
}

function noticeItems(notices:AnnouncementActivityItem[],workspace:unknown):ActivityItem[]{
 // The helper owns eligibility. Workspace metadata is used only to label its authorized IDs.
 let labels=new Map<string,string>();
 try{labels=new Map(parseWorkspace(workspace).items.map(item=>[item.id.toLowerCase(),audienceLabel(item)]));}
 catch{/* The eligible links can still render without a scope label. */}
 return notices.map(({id,kind,announcementId,title,occurredAt,href})=>{
  const label=labels.get(announcementId);
  return {id,kind,title,scope:label?'Announcement · '+label:'Announcement',occurredAt,href:href+'#notice-'+announcementId};
 });
}

export function activityView(talk:unknown,notices:AnnouncementActivityItem[],workspace:unknown):ActivityView{
 const feed=record(talk);
 const talkAvailable=Array.isArray(feed?.items);
 const items=(Array.isArray(feed?.items)?feed.items.map(talkItem).filter(item=>item!==null):[]).concat(noticeItems(notices,workspace));
 items.sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)||a.id.localeCompare(b.id));
 return {items:items.slice(0,50),talkAvailable,hasMore:feed?.hasMore===true||items.length>50};
}
