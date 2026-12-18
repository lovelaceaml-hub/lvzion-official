/** Request-shape checks for Morning Prayer commands. The database derives the actor and enforces every permission. */
import {validDate} from './time.ts';
export type MaterialBody = { title: string; summary: string; items: string[]; sourceLabel: string };
export class PrayerError extends Error { readonly code: string; constructor(code: string) { super(code); this.code = code; this.name = 'PrayerError'; } }
const fail = (code: string): never => { throw new PrayerError(code); };
function instant(value: string): number { if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !validDate(value.slice(0,10)) || !Number.isFinite(Date.parse(value))) fail('INVALID_TIME'); return Date.parse(value); }
export function validateMaterial(input: unknown): MaterialBody {
  const v=record(input); exact(v,['title','summary','items','sourceLabel']);
  const body={title:text(v.title,100),summary:text(v.summary,400),items:list(v.items,1,5).map(x=>text(x,240)),sourceLabel:text(v.sourceLabel,100)};
  if (/(?:https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|<[^>]*>|\b(?:passcode|password|access_token)\b)/i.test(JSON.stringify(body))) fail('PRIVATE_OR_UNSAFE_CONTENT');
  return body;
}
function record(v:unknown):Record<string,unknown>{ if(!v||typeof v!=='object'||Array.isArray(v))fail('INVALID_COMMAND'); return v as Record<string,unknown>; }
function exact(v:Record<string,unknown>,keys:string[]){ if(Object.keys(v).some(k=>!keys.includes(k)))fail('INVALID_COMMAND'); }
function text(v:unknown,max:number,empty=false):string { if(typeof v!=='string'||v.length>max||(!empty&&!v.trim())||/[\u0000-\u001f]/.test(v))fail('INVALID_COMMAND');return (v as string).trim(); }
function id(v:unknown):string { const x=text(v,100);if(!/^[a-zA-Z0-9-]+$/.test(x))fail('INVALID_COMMAND');return x; }
function list(v:unknown,min:number,max:number):unknown[]{if(!Array.isArray(v)||v.length<min||v.length>max)fail('INVALID_COMMAND');return v as unknown[];}
export type Action = {type:'volunteer';occurrenceIds:string[]} | {type:'request_change';occurrenceId:string;note:string} | {type:'withdraw';requestId:string} | {type:'review';requestId:string;decision:'approve'|'decline'} | {type:'assign';occurrenceId:string;memberId?:string;hostName?:string} | {type:'unassign';occurrenceId:string} | {type:'confirm_host';occurrenceId:string} | {type:'schedule';occurrenceId:string;mode:'cancel'|'app_day'|'move'|'verify';startsAt?:string;endsAt?:string} | {type:'material_draft';key:string;body:MaterialBody;sourceChecked:boolean} | {type:'material_publish';materialId:string};
export type Command={key:string;expectedVersion:number;action:Action};
export function parseCommand(input:unknown):Command {
  const v=record(input); exact(v,['key','expectedVersion','action']);const key=id(v.key);if(!Number.isSafeInteger(v.expectedVersion)||Number(v.expectedVersion)<1)fail('INVALID_COMMAND');
  const a=record(v.action),type=a.type;let action:Action;
  switch(type){
    case 'volunteer': {exact(a,['type','occurrenceIds']);const ids=list(a.occurrenceIds,1,12).map(id);if(new Set(ids).size!==ids.length)fail('DUPLICATE_DATE');action={type,occurrenceIds:ids.sort()};break;}
    case 'request_change':exact(a,['type','occurrenceId','note']);action={type,occurrenceId:id(a.occurrenceId),note:text(a.note??'',200,true)};break;
    case 'withdraw':exact(a,['type','requestId']);action={type,requestId:id(a.requestId)};break;
    case 'review':exact(a,['type','requestId','decision']);if(a.decision!=='approve'&&a.decision!=='decline')fail('INVALID_COMMAND');action={type,requestId:id(a.requestId),decision:a.decision as 'approve'|'decline'};break;
    case 'assign':{exact(a,['type','occurrenceId','memberId','hostName']);if((a.memberId===undefined)===(a.hostName===undefined))fail('INVALID_COMMAND');
      const name=a.hostName===undefined?undefined:text(a.hostName,60).replace(/\s+/g,' ');
      action=name===undefined?{type,occurrenceId:id(a.occurrenceId),memberId:id(a.memberId)}:{type,occurrenceId:id(a.occurrenceId),hostName:name};break;}
    case 'unassign':exact(a,['type','occurrenceId']);action={type,occurrenceId:id(a.occurrenceId)};break;
    case 'confirm_host':exact(a,['type','occurrenceId']);action={type,occurrenceId:id(a.occurrenceId)};break;
    case 'schedule':exact(a,['type','occurrenceId','mode','startsAt','endsAt']);if(!['cancel','app_day','move','verify'].includes(String(a.mode)))fail('INVALID_COMMAND');action={type,occurrenceId:id(a.occurrenceId),mode:a.mode as 'cancel'|'app_day'|'move'|'verify'};if(a.mode==='move'){action.startsAt=text(a.startsAt,40);action.endsAt=text(a.endsAt,40);instant(action.startsAt);instant(action.endsAt);}else if(a.startsAt!==undefined||a.endsAt!==undefined)fail('INVALID_COMMAND');break;
    case 'material_draft':exact(a,['type','key','body','sourceChecked']);if(typeof a.sourceChecked!=='boolean')fail('INVALID_COMMAND');action={type,key:id(a.key),body:validateMaterial(a.body),sourceChecked:a.sourceChecked as boolean};break;
    case 'material_publish':exact(a,['type','materialId']);action={type,materialId:id(a.materialId)};break;
    default:return fail('INVALID_COMMAND');
  }
  return{key,expectedVersion:Number(v.expectedVersion),action};
}
