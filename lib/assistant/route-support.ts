import 'server-only';
import {requireMember} from '../server/supabase';
import {body} from '../server/http';
import {settings} from '../server/config';
import {worshipOperationalEnabled} from '../worship-duty/activation';
import {WorshipError} from '../worship-duty/validate';
import {assistantConfigured,claudeAi} from './claude';
import type {AssistantDependencies,RpcClient} from './handler';

async function authorize():Promise<RpcClient>{
 if(!worshipOperationalEnabled(process.env)||!assistantConfigured(process.env))throw new WorshipError('Duty Assistant is not turned on yet.',503,'disabled');
 try{settings();}catch{throw new WorshipError('Duty Assistant configuration is not ready.',503,'disabled');}
 try{return await requireMember();}catch{throw new WorshipError('Sign in to an authorized member account.',401,'session');}
}
export const assistantDependencies:AssistantDependencies={authorize,readBody:request=>body(request,8192),ai:claudeAi};
