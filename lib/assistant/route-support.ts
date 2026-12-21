import 'server-only';
import {authAdminClient,requireMember} from '../server/supabase';
import {parseModuleFeed} from '../app-runtime';
import {guidanceAvailable} from '../server/guidance-access';
import {body} from '../server/http';
import {contactsReleaseEnabled} from '../server/contacts';
import {worshipOperationalEnabled} from '../worship-duty/activation';
import {WorshipError} from '../worship-duty/validate';
import {AREAS} from './areas';
import {assistantConfigured,openaiAi,openaiAttachmentAi} from './openai';
import {assistantAccess,pilotAreas} from './pilot';
import type {AssistantDependencies,RpcClient} from './handler';

const assistantServerWrites=new Set(['assistant_reply_v2','assistant_release_v2','assistant_answer_v2','assistant_settle_v2','assistant_note_v2']);

async function authorize():Promise<RpcClient>{
 if(!assistantConfigured(process.env))throw new WorshipError('Little Assistant is not turned on yet.',503,'disabled');
 let admin:ReturnType<typeof authAdminClient>;
 try{admin=authAdminClient();}catch{throw new WorshipError('Little Assistant is not ready yet.',503,'disabled');}
 try{
  const member=await requireMember();
  const actor=await member.rpc('my_membership_id');
  if(actor.error||typeof actor.data!=='string')throw new Error('Membership access unavailable');
  const access=assistantAccess(process.env,actor.data);
  if(access==='denied')throw new WorshipError('Little Assistant is not turned on for this account.',503,'disabled');
  return {readOnlyPilot:access==='pilot',rpc:async(name,args)=>{
   if(assistantServerWrites.has(name))return admin.rpc(name,{...args,p_actor:actor.data});
   if(name.startsWith('guidance_teachers_')&&!await guidanceAvailable(member))return {data:null,error:{code:'42501'}};
   const result=await member.rpc(name,args);
   if(name==='member_module_home'&&!result.error)return {data:parseModuleFeed(result.data),error:null};
   return result;
  }};
 }catch(error){if(error instanceof WorshipError)throw error;throw new WorshipError('Sign in to an authorized member account.',401,'session');}
}
/** Areas whose module has its own release switch follow it; the rest are gated by their database functions. */
function areas(pilot?:boolean):ReadonlySet<string>{
 const off=new Set<string>();
 if(!worshipOperationalEnabled(process.env))for(const a of AREAS)if(a.id.startsWith('worship-')||a.id==='guidance-teachers')off.add(a.id);
 if(!contactsReleaseEnabled())off.add('contacts');
 const available=new Set(AREAS.map(a=>a.id).filter(id=>!off.has(id)));
 return pilot ? pilotAreas(available) : available;
}
export const assistantDependencies:AssistantDependencies={authorize,readBody:body,ai:openaiAi,attachmentAi:openaiAttachmentAi,areas};
