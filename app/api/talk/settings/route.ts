import {memberClient,signInRequired} from '../../../../lib/gospel-planning/server';
import {body,reply} from '../../../../lib/server/http';
import {talkV2Enabled} from '../../../../lib/server/talk-v2';
import {talkFailure,type Inbox,type TalkPreferences} from '../../../../lib/talk/contract';
import {isTalkQuietHours,type TalkSettingsView} from '../../../../lib/talk/settings';

export const dynamic='force-dynamic';
const missing=(error:{code?:string}|null)=>error?.code==='PGRST202'||error?.code==='42883';

export async function GET(request:Request){
 if(!talkV2Enabled())return reply({error:'Talk settings are unavailable.'},404);
 if(new URL(request.url).search)return reply({error:'Unexpected query parameters.'},400);
 const client=await memberClient();
 if(!client)return signInRequired();
 const [inbox,preferences,alerts]=await Promise.all([
  client.rpc('talk_inbox',{p_group:null}),client.rpc('talk_preferences'),client.rpc('talk_alert_preferences'),
 ]);
 const error=inbox.error||(!missing(preferences.error)&&preferences.error)||(!missing(alerts.error)&&alerts.error);
 if(error){const failure=talkFailure(error);return reply(failure,failure.status);}
 const levels=new Map((preferences.data as TalkPreferences|null)?.spaces.map(space=>[space.spaceId,space.level]));
 const view:TalkSettingsView={
  spaces:preferences.error?null:(inbox.data as Inbox).spaces.flatMap(({id,kind,name})=>{
   const level=levels.get(id);
   return level?[{id,kind,name,level}]:[];
  }),
  quietHours:isTalkQuietHours(alerts.data?.quietHours)?alerts.data.quietHours:null,
  ordinaryText:typeof alerts.data?.ordinaryText==='boolean'?alerts.data.ordinaryText:null,
  showDetails:typeof alerts.data?.showDetails==='boolean'?alerts.data.showDetails:null,
 };
 return reply(view);
}

export async function POST(request:Request){
 if(!talkV2Enabled())return reply({error:'Talk settings are unavailable.'},404);
 const client=await memberClient();
 if(!client)return signInRequired();
 const command=await body(request,1024).catch(()=>null);
 if(!command)return reply({error:'Invalid Talk setting.'},400);
 const {op,...values}=command;
 let result;
 if(op==='quiet-hours'&&isTalkQuietHours(values)){
  result=await client.rpc('talk_set_quiet_hours',{p_enabled:values.enabled,p_start:values.start,p_end:values.end});
 }else if(op==='enable-shared-details'&&Object.keys(values).length===0){
  result=await client.rpc('talk_enable_shared_details');
 }else if(op==='ordinary-text'&&Object.keys(values).length===1&&typeof values.enabled==='boolean'){
  result=await client.rpc('talk_set_ordinary_text',{p_opt_in:values.enabled});
 }else{
  return reply({error:op==='quiet-hours'?'Choose different start and end times.':'Invalid Talk setting.'},400);
 }
 const {data,error}=result;
 if(missing(error))return reply({error:'This Talk setting is unavailable right now.'},503);
 if(error?.code==='40001')return reply({error:'Notification settings changed on another device. Try again.'},409);
 if(error?.message==='TALK_SHOW_DETAILS_REQUIRED')return reply({error:'Turn on Show details in Notifications before enabling Talk message text.'},409);
 if(error){const failure=talkFailure(error);return reply(failure,failure.status);}
 return reply(data);
}
