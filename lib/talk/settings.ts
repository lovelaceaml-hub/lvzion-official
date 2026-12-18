import type {InboxSpace,TalkNotificationLevel} from './contract';

export type TalkQuietHours={enabled:boolean;start:string|null;end:string|null};
export type TalkSettingsView={
 spaces:(Pick<InboxSpace,'id'|'kind'|'name'>&{level:TalkNotificationLevel})[]|null;
 quietHours:TalkQuietHours|null;
 ordinaryText:boolean|null;
 showDetails:boolean|null;
};

const clock=/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
export function isTalkQuietHours(value:unknown):value is TalkQuietHours{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const {enabled,start,end}=value as Record<string,unknown>;
 if(Object.keys(value).length!==3||typeof enabled!=='boolean')return false;
 if(start===null&&end===null)return !enabled;
 return typeof start==='string'&&typeof end==='string'&&start.length===5&&end.length===5&&clock.test(start)&&clock.test(end)&&start!==end;
}
