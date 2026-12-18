import {ANNOUNCEMENTS_ROUTE} from '../home/pinned.ts';

export type AnnouncementActivityItem = {
 id: `announcement:${string}`;
 kind: 'notice';
 announcementId: string;
 title: string;
 occurredAt: string;
 href: typeof ANNOUNCEMENTS_ROUTE;
};

type MemberRpc = (name:'announcements_acknowledgment_workspace')=>PromiseLike<{data:unknown;error:unknown}>;

const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const DATE=/^\d{4}-\d{2}-\d{2}$/;

function record(value:unknown):value is Record<string,unknown>{
 return typeof value==='object'&&value!==null&&!Array.isArray(value);
}

/**
 * Call with the current signed-in member's RPC client on each Activity read.
 * The database's canAcknowledge flag checks the actual audience without manager or author read access.
 * Only unacknowledged notices appear. A failed read yields an empty list so callers can keep Talk Activity available.
 */
export async function readAnnouncementActivity(rpc:MemberRpc):Promise<AnnouncementActivityItem[]>{
 let result:Awaited<ReturnType<MemberRpc>>;
 try{result=await rpc('announcements_acknowledgment_workspace');}
 catch{return [];}
 if(result.error||!record(result.data))return [];
 const {items,today}=result.data;
 if(!Array.isArray(items)||typeof today!=='string'||!DATE.test(today))return [];

 const pending=new Map<string,AnnouncementActivityItem>();
 const excluded=new Set<string>();
 for(const row of items){
  if(!record(row)||typeof row.id!=='string'||!ID.test(row.id))continue;
  const announcementId=row.id.toLowerCase();
  const {title,createdAt,startsOn,endsOn}=row;
  const created=typeof createdAt==='string'?Date.parse(createdAt):NaN;
  const inWindow=(startsOn===null||(typeof startsOn==='string'&&DATE.test(startsOn)&&startsOn<=today))
   &&(endsOn===null||(typeof endsOn==='string'&&DATE.test(endsOn)&&today<=endsOn));
  if(row.canAcknowledge!==true||row.acknowledged!==false||!inWindow||typeof title!=='string'||!title.trim()||!Number.isFinite(created)){
   // If copies disagree, the denied, acknowledged, or invalid copy wins.
   excluded.add(announcementId);
   pending.delete(announcementId);
   continue;
  }
  if(excluded.has(announcementId)||pending.has(announcementId))continue;
  pending.set(announcementId,{
   id:`announcement:${announcementId}`,kind:'notice',announcementId,title:title.trim(),
   occurredAt:new Date(created).toISOString(),href:ANNOUNCEMENTS_ROUTE,
  });
 }
 return [...pending.values()].sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt)||a.id.localeCompare(b.id));
}
