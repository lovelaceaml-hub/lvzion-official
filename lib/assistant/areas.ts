// Every part of lvz.app Little Assistant can read or propose changes in. Each area reuses the module's
// own database functions and command parser, exactly as the module's own routes do, and always runs as
// the signed-in member, so each module's existing permission checks decide what is visible and allowed.
import {parseCommand as parseWorship} from '../worship-duty/api-contract.ts';
import {parseBookingCommand} from '../study-rooms/domain.ts';
import {parseCommand as parseGospel} from '../gospel-planning/contract.ts';
import {parseCommand as parsePreaching} from '../preaching/contract.ts';
import {parseCommand as parseGoals,parseHubCommand} from '../group-goals/contract.ts';
import {parseCommand as parseGuidance} from '../guidance-teachers/domain.ts';
import {parseCommand as parsePrayer} from '../morning-prayer/domain.ts';
import {parseDatabaseCommand as parseContacts} from '../contacts/server-contract.ts';
import {parseCommand as parseMember} from '../contracts.ts';
import {parseFeedbackCommand} from '../worship-duty/feedback-contract.ts';
import {planForLittle,songsForLittle} from './worship-little.ts';
import type {ProjectedArea} from './field-lists.ts';
/** Contacts changes Little may propose (docs/contacts/README.md, Little Assistant). Sharing and owner-only changes stay in the app. */
const LITTLE_CONTACTS=new Set(['create','interact','log','schedule','complete','reschedule','cancel-followup']);

export type RpcCall={rpc:string;args:Record<string,unknown>};
export type ReadOptions={today:string;date?:string;query?:string};
export type Area={
 id:ProjectedArea;label:string;
 /** Routes that belong to this area, for the optional `page` field. */
 pages:string[];
 /** What the area holds and, when it has a write, the shape of `command` for propose_change. */
 guide:string;
 read:(o:ReadOptions)=>RpcCall;
 /** Shapes what the module returned before Little sees it (checks still use the full answer). */
 view?:(data:unknown,o:ReadOptions)=>unknown;
 /** Keys Little must never receive, removed at any depth after view (lib/assistant/redact.ts). The module lists its own. */
 neverRead?:readonly string[];
 /** True when a command would replace a field in neverRead that Little never saw (an edit of an existing note, availability): Little may not propose it. */
 blind?:(call:RpcCall)=>boolean;
 /** Validates a proposed command with the module's own parser and returns the exact call its route makes. */
 write?:(command:unknown)=>RpcCall;
 /** The command field that carries the module's idempotency key, if any. */
 idKey?:'requestId'|'key';
};

const day=(v:string|undefined,today:string)=>v&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:today;
const monday=(iso:string)=>{const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10);};
const plus=(iso:string,n:number)=>{const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
/** Gives each new proposal its own idempotency key before the command is stored. */
export function withIdempotencyKey(area:Area,command:unknown):unknown{
 const key=area.idKey;
 return key&&command&&typeof command==='object'&&!Array.isArray(command)?{...command as Record<string,unknown>,[key]:crypto.randomUUID()}:command;
}
const MEMBER_ADMIN=['access.review','invitation.revoke','account.access','organization.rename','organization.archive'];

export const AREAS:Area[]=[
 {id:'apps',label:'Apps home',pages:['/','/apps','/home'],
  guide:'Which apps this member can open and their notices. Read only.',
  read:()=>({rpc:'member_module_home',args:{}})},
 {id:'members',idKey:'requestId',label:'Members and organization',pages:['/members'],
  guide:'The member\'s own profile, directory, departments, groups, units and, for leaders, members they manage. command is {action, payload, requestId?} exactly as the Members app sends it, e.g. {"action":"profile.contacts","payload":{"email":"...","phone":"..."}}.',
  read:()=>({rpc:'member_workspace',args:{}}),
  write:c=>{const x=parseMember(c);const rpc=x.action.startsWith('enrollment.')?'enrollment_command':MEMBER_ADMIN.includes(x.action)?'admin_command':'member_command';return{rpc,args:{p_action:x.action,p_payload:x.payload,p_request_id:x.requestId}};}},
 {id:'worship-duty',label:'Worship Duty',pages:['/modules/worship-duty'],
  guide:'Services, duties (dutyId), who serves (mine:true for the member\'s own), change requests, days off, song programs. command is one Worship command: {"op":"request","serviceId","dutyId","expectedVersion"} to ask to be replaced on an own duty; {"op":"withdraw","requestId"}; {"op":"availability","day","unavailable","expectedVersion":availabilityVersion}; leaders only: {"op":"assign","serviceId","dutyId","memberId" or null,"expectedVersion"}; presiders and song editors: {"op":"program",...} as described under worship-songs. expectedVersion is the service version (or availabilityVersion). When do I serve next and who serves a duty are answered from here.',
  read:()=>({rpc:'worship_workspace_v2',args:{}}),
  write:c=>{const x=parseWorship(c);if(x.op==='batch')throw new Error('Use worship-planning for a draft');if(x.op==='program'&&x.status!=='draft')throw new Error('Little saves song lists as drafts only');return{rpc:'worship_command',args:{p_command:x}};}},
 {id:'worship-songs',label:'Worship Duty: song book',pages:[],
  guide:'Presiders and song editors only: the song book with when each song was last sung, songs sung recently, and rested songs to suggest. query is a song title, number or category. To plan songs for a service, propose a worship-duty command {"op":"program","serviceId","expectedVersion":service version,"expectedProgramVersion":the program version or 0,"status":"draft","items":[{"section":"preparation"|"glory"|"thanks"|"choir","position":1..,"songId"}]} with the service\'s whole list (glory, thanks and choir have position 1 only). Never confirm a list for the presider; leave status draft. Avoid songs sung in the last 10 days; if one is chosen anyway, say so and offer the less recent ones.',
  read:()=>({rpc:'worship_song_book',args:{}}),
  view:(d,o)=>songsForLittle(d,o.query,o.today)},
 {id:'worship-planning',label:'Worship Duty: month planning for leaders',pages:[],
  guide:'Department leaders only: one department\'s services for one month, who takes which duty, who is away, and who serves now. query is the department name (from worship-duty manageDepartments), date any day in the month. command drafts several duties at once: {"op":"batch","changes":[{"serviceId","dutyId","memberId" or null,"expectedVersion"}]} (at most 40). A pasted sheet goes in Manage, Fill, Paste from a sheet; for a short list the member types, match names to people exactly and ask when a name is unclear.',
  read:o=>{const d=day(o.date,o.today),from=d.slice(0,8)+'01',end=new Date(Date.UTC(+d.slice(0,4),+d.slice(5,7),0)).toISOString().slice(0,10);return{rpc:'worship_plan_data',args:{p_department:(o.query??'').trim().slice(0,60),p_from:from,p_to:end}};},
  view:d=>planForLittle(d),
  write:c=>{const x=parseWorship(c);if(x.op!=='batch')throw new Error('Only a batch here');return{rpc:'worship_batch',args:{p_command:x}};}},
 {id:'worship-feedback',idKey:'requestId',label:'Worship Duty: feedback to the app owner',pages:[],
  guide:'Status of feedback to the app owner about Worship Duty. Read message text in Worship Duty. command sends one note in the member\'s own words, only when they ask to send feedback: {"op":"send","text","topic":"app"|"schedule"|"duties"|"manage"|"songs"|"little"}.',
  read:()=>({rpc:'worship_feedback_read',args:{}}),
  write:c=>({rpc:'worship_feedback_command',args:{p_command:{...parseFeedbackCommand(c),via:'little'}}})},
 {id:'study-rooms',idKey:'requestId',label:'Study Rooms',pages:['/modules/study-rooms'],
  guide:'Rooms, whiteboards and TVs and the bookings for one day (minutes after midnight). command is a booking command: {"action":"reserve","resourceId","day","start","end","purpose":"contact"|"new-member"|"other","detail"} or {"action":"cancel","bookingId","reason","expectedVersion"}. When firstDay is set, booking here starts on that day: never propose a reserve for an earlier day, and say that earlier days are still booked on the current booking page. Cancelling still works for any day.',
  read:o=>({rpc:'study_room_schedule',args:{p_day:day(o.date,o.today)}}),
  write:c=>({rpc:'study_room_command',args:{p_command:parseBookingCommand(c)}})},
 {id:'group-goals',idKey:'requestId',label:'Our Group: goals and progress',pages:['/modules/group-goals'],
  guide:'Group, unit and personal goals and logged preaching and Bible study progress. command e.g. {"op":"log.save","logId":null,"expectedVersion":null,"date","preachingTimes","preachingMinutes","peoplePreached","studies","fruits","note"}.',
  read:()=>({rpc:'group_goals_workspace',args:{p_group:null}}),
  neverRead:['activity.note','myEntries.note'],
  blind:c=>{const x=c.args.p_command as {op:string;logId?:string|null};return x.op==='log.save'&&x.logId!=null;},
  write:c=>({rpc:'group_goals_command',args:{p_command:parseGoals(c)}})},
 {id:'group-hub',idKey:'requestId',label:'Our Group: students, care and follow-ups, calendar and talk',pages:['/modules/group-goals'],
  guide:'Bible study students, prayer, care and follow-ups (leaders-only follow-ups replace Gospel Planning member updates), group calendar events and pinned posts. command is one group hub command (for example student.save or care.save) with the fields the Our Group app uses.',
  read:()=>({rpc:'group_hub_workspace',args:{p_group:null}}),
  neverRead:['students.note','care.title','care.details'],
  blind:c=>{const x=c.args.p_command as {op:string;studentId?:string|null;careId?:string|null};return (x.op==='student.save'&&x.studentId!=null)||(x.op==='care.save'&&x.careId!=null);},
  write:c=>({rpc:'group_hub_command',args:{p_command:parseHubCommand(c)}})},
 {id:'gospel-planning',idKey:'requestId',label:'Our Group: Gospel plan and requests for overseer',pages:['/modules/group-goals','/modules/gospel-planning'],
  guide:'The leaders\' weekly Gospel review and plan for the member\'s group, requests for overseer and Gospel roles, inside Our Group since the group merge. Preaching sessions are in the preaching area; follow-ups about members are care items in the group hub area. date picks the week. command is {action, payload, requestId?} with action plan.save, plan.publish, request.create, request.respond, request.reply, request.withdraw, capability.grant or capability.end.',
  read:o=>({rpc:'gospel_planning_workspace',args:{p_week:monday(day(o.date,o.today))}}),
  neverRead:['requests.events.body'],
  write:c=>{const x=parseGospel(c);return{rpc:'gospel_planning_command',args:{p_action:x.action,p_payload:x.payload,p_request_id:x.requestId}};}},
 {id:'preaching',idKey:'requestId',label:'Preaching',pages:['/modules/preaching'],
  guide:'The member\'s preaching sessions (mine), their group\'s published schedule, the places list and, for leaders, sessions to review. Availability, day-of answers, reasons, report notes and counts, place suggestion notes and favorites are never shown here. date picks the week. command is {action, payload, requestId?} as the Preaching app sends it, e.g. {"action":"session.respond","payload":{"id","expected":version,"expectedResponse":responseVersion,"response":"accepted"|"declined"}} or {"action":"session.create","payload":{"date","from":"HH:MM","to":"HH:MM","placeId","participants":[member ids including the member]}}.',
  read:o=>({rpc:'preaching_workspace',args:{p_week:monday(day(o.date,o.today))}}),
  // Availability, day-of answers, reasons, report notes and counts, place suggestion notes and favorites stay with the member and their leaders.
  neverRead:['**.ranges','**.free','**.dayCheck','**.changeReason','**.rejectReason','**.reason','**.note','**.counts','favorites'],
  blind:c=>c.args.p_action==='availability.save'||(c.args.p_action==='report.save'&&Number((c.args.p_payload as {expectedReport?:number}).expectedReport)>0),
  write:c=>{const x=parsePreaching(c);return{rpc:'preaching_command',args:{p_action:x.action,p_payload:x.payload,p_request_id:x.requestId}};}},
 {id:'guidance-teachers',idKey:'requestId',label:'Guidance Teachers',pages:['/modules/guidance-teachers'],
  guide:'Guidance teacher services and positions for one date. command e.g. {"op":"assign","serviceId","expectedVersion","location","position":1|2,"memberId" or null}.',
  read:o=>({rpc:'guidance_teachers_workspace',args:{p_date:day(o.date,o.today)}}),
  write:c=>({rpc:'guidance_teachers_command',args:{p_command:parseGuidance(c)}})},
 {id:'morning-prayer',idKey:'key',label:'Work Mission Prayer',pages:['/modules/work-mission-prayer'],
  guide:'Morning prayer meetings for the next two weeks and the member\'s part in them. command is {key, expectedVersion, action} as the prayer app sends it.',
  read:o=>{const from=day(o.date,o.today);return{rpc:'mpg_live_home',args:{p_from:from,p_to:plus(from,14)}};},
  write:c=>{const x=parsePrayer(c);return{rpc:'mpg_live_command',args:{p_expected:x.expectedVersion,p_key:x.key,p_action:x.action}};}},
 {id:'contacts',idKey:'requestId',label:'Contacts',pages:['/modules/contacts'],
  guide:'The member\'s nameless agenda for follow-ups on their own contacts. Open Contacts to look up a person or read a note. command is {id, version, requestId?, operation, data} as the Contacts app sends it. Little may only add a person, add a note, log a call, text, study, visit or church day, and plan, finish, move or cancel a next step; sharing, removing a share, removing a log entry, editing details, stage, do not contact and archive stay in the Contacts app.',
  read:()=>({rpc:'contacts_little_agenda_r1',args:{}}),
  write:c=>{const x=parseContacts(c);if(!LITTLE_CONTACTS.has(x.p_op))throw new Error('Open Contacts to do that');return{rpc:'contacts_little_command_r1',args:x};}},
 {id:'talk',label:'Talk: group boards, unit chats and duty department spaces',pages:['/talk'],
  guide:'The member\'s Talk spaces with how many messages are new and how many name them (forYou), and for one space the messages since they last read it (newOnly true, up to 100) or the last 30 when nothing is new, each with who, when, the text, replies with the newest few, polls and Worship Duty cards. query is the space name (for example "Demo Group A board", "Usher Brothers team"); leave it out for the space with the most new. Use it to summarise: decisions, questions waiting for the member (namesYou), times and places mentioned, and who said what. Read only: Little never posts, reacts or marks anything read; the member writes in Talk. Do not repeat long messages word for word.',
  read:o=>({rpc:'talk_little',args:{p_query:(o.query??'').trim().slice(0,80)||null}})},
 {id:'concert',label:'Event registration (concert)',pages:['/modules/concert'],
  guide:'The member\'s event invitations and tickets. Read only: registration and tickets stay in the event app.',
  read:()=>({rpc:'concert_workspace',args:{p_invite_digest:null}})},
 {id:'display',label:'Church Display',pages:['/modules/continuous-display','/display'],
  guide:'Church Display screens and playlists, for those who manage them. Read only: publishing stays in the Display app.',
  read:()=>({rpc:'display_management_state_r2',args:{}})}
];

export const areaById=(id:string,enabled:ReadonlySet<string>)=>AREAS.find(a=>a.id===id&&enabled.has(a.id));
/** The area for the member's current screen, longest matching route first. */
export function areaForPage(page:string|null,enabled:ReadonlySet<string>):Area|undefined{
 if(!page)return undefined;
 const path=page.split(/[?#]/)[0];
 return AREAS.filter(a=>enabled.has(a.id)).flatMap(a=>a.pages.map(p=>({a,p}))).filter(({p})=>p==='/'?path==='/':path===p||path.startsWith(p+'/'))
  .sort((x,y)=>y.p.length-x.p.length)[0]?.a;
}
