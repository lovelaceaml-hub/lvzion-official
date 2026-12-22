/**
 * The personal calendar link's file (docs/notifications/PRIVACY.md section 3). Pure, so tests and the route share it.
 * Each entry: title, time, place and the app's name, with a reminder one hour before (plan suggestion ss-s01).
 */
export type FeedItem={uid:string;title:string;location:string|null;app:string;startsAt:string;endsAt:string;allDay?:boolean;route?:string};
/** The Las Vegas calendar date of an instant, as YYYYMMDD. */
const vegasDate=(ms:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms)).replace(/-/g,'');

const stamp=(ms:number)=>new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
export const escapeText=(s:string)=>s.replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n');
/** Lines longer than 75 bytes continue on the next line with a leading space (RFC 5545 3.1). */
export function fold(line:string):string{
 const bytes=new TextEncoder();
 if(bytes.encode(line).length<=75)return line;
 const parts:string[]=[];let current='';
 for(const ch of line){
  if(bytes.encode(current+ch).length>(parts.length?74:75)){parts.push(current);current=ch;}
  else current+=ch;
 }
 parts.push(current);
 return parts.join('\r\n ');
}
const uidPattern=/^[ap]-[0-9a-f-]{36}$/;
const prayerTeamRoutes=new Set(['/modules/work-mission-prayer?team=brothers','/modules/work-mission-prayer?team=sisters']);

export function calendarFeed(items:readonly FeedItem[],made=Date.now()):string{
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//LV Zion//My calendar//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH',
  'X-WR-CALNAME:LV Zion','X-WR-TIMEZONE:America/Los_Angeles','REFRESH-INTERVAL;VALUE=DURATION:PT1H','X-PUBLISHED-TTL:PT1H'];
 for(const i of items){
  const from=Date.parse(i.startsAt),to=Date.parse(i.endsAt);
  if(!uidPattern.test(i.uid)||!Number.isFinite(from)||!Number.isFinite(to)||to<=from||!i.title)continue;
  // A whole day is a date, so phones show it as all day in any time zone; its reminder is 6 PM the evening before.
  const when=i.allDay?['DTSTART;VALUE=DATE:'+vegasDate(from),'DTEND;VALUE=DATE:'+vegasDate(to)]:['DTSTART:'+stamp(from),'DTEND:'+stamp(to)];
  // A Study Rooms booking can be added after its start during the booking grace period.
  // Keep the event, but do not publish a room alarm whose trigger has already passed.
  const remind=i.route!=='/modules/study-rooms'||from-3_600_000>made;
  lines.push('BEGIN:VEVENT','UID:'+i.uid+'@lvz.app','DTSTAMP:'+stamp(made),...when,
   'SUMMARY:'+escapeText(i.title.slice(0,150)),...(i.location?['LOCATION:'+escapeText(i.location.slice(0,140))]:[]),
   'DESCRIPTION:'+escapeText(i.app.slice(0,80)),
   ...(i.uid.startsWith('p-')&&i.route&&prayerTeamRoutes.has(i.route)?['URL:https://lvz.app'+i.route]:[]),
   ...(remind?['BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+escapeText(i.title.slice(0,150)),'TRIGGER:'+(i.allDay?'-PT6H':'-PT1H'),'END:VALARM']:[]),
   'END:VEVENT');
 }
 return [...lines,'END:VCALENDAR'].map(fold).join('\r\n')+'\r\n';
}

/** The calendar link a member copies. webcal opens the phone's subscribe screen; https works everywhere else. */
export const TOKEN=/^[0-9a-f]{64}$/;
export function calendarAddress(origin:string,token:string):{https:string;webcal:string}{
 if(!TOKEN.test(token))throw new Error('Invalid calendar link');
 const https=origin.replace(/\/$/,'')+'/api/calendar/'+token+'.ics';
 return {https,webcal:https.replace(/^https?:/,'webcal:')};
}
/** "abc….ics" or "abc…" from the address; anything else is refused before the database is asked. */
export function tokenFromPath(segment:string):string|null{
 const token=segment.endsWith('.ics')?segment.slice(0,-4):segment;
 return TOKEN.test(token)?token:null;
}
