import 'server-only';
import {parseModuleFeed} from '../app-runtime';
import type {memberClient} from './supabase';

export async function mediaTeamAvailability(client:NonNullable<Awaited<ReturnType<typeof memberClient>>>){
 const {data,error}=await client.rpc('member_module_home');
 if(error)return error.code==='42501'?'denied':'unavailable';
 try{return parseModuleFeed(data).modules.some(module=>module.route==='/modules/media-team')?'available':'denied';}
 catch{return 'unavailable';}
}
