import 'server-only';
import {parseModuleFeed} from '../app-runtime';
import {worshipOperationalEnabled} from '../worship-duty/activation';
import {WORSHIP} from '../worship-duty/guidance';
import type {requireMember} from './supabase';

/** Both the parent and its legacy scheduling permission must still be open. */
export async function guidanceAvailable(member:Awaited<ReturnType<typeof requireMember>>){
 if(!worshipOperationalEnabled(process.env))return false;
 const {data,error}=await member.rpc('member_module_home');
 if(error)return false;
 return parseModuleFeed(data).modules.some(m=>m.route===WORSHIP&&m.guidance);
}
