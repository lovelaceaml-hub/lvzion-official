import 'server-only';
import {requireMember} from '../server/supabase';
import {body} from '../server/http';
import {settings} from '../server/config';
import {contactsReleaseEnabled} from '../server/contacts';
import {worshipOperationalEnabled} from '../worship-duty/activation';
import {WorshipError} from '../worship-duty/validate';
import {AREAS} from './areas';
import {assistantConfigured,claudeAi} from './claude';
import type {AssistantDependencies,RpcClient} from './handler';

async function authorize():Promise<RpcClient>{
 if(!assistantConfigured(process.env))throw new WorshipError('Little Assistant is not turned on yet.',503,'disabled');
 try{settings();}catch{throw new WorshipError('Little Assistant is not ready yet.',503,'disabled');}
 try{return await requireMember();}catch{throw new WorshipError('Sign in to an authorized member account.',401,'session');}
}
/** Areas whose module has its own release switch follow it; the rest are gated by their database functions. */
function areas():ReadonlySet<string>{
 const off=new Set<string>();
 if(!worshipOperationalEnabled(process.env))for(const a of AREAS)if(a.id.startsWith('worship-'))off.add(a.id);
 if(!contactsReleaseEnabled())off.add('contacts');
 return new Set(AREAS.map(a=>a.id).filter(id=>!off.has(id)));
}
export const assistantDependencies:AssistantDependencies={authorize,readBody:request=>body(request,8192),ai:claudeAi,areas};
