import {body,reply} from '../../../lib/server/http';
import {memberClient,signInRequired} from '../../../lib/server/member-route';
import {searchTerm} from '../../../lib/app-search';
export const dynamic='force-dynamic';
/**
 * Header search. POST, so what a member looks for never lands in an address or a hosting log. It saves nothing.
 * The database answers only what this member can already open.
 */
export async function POST(request:Request){
 let q:string|null;
 try{const input=await body(request,1024);if(Object.keys(input).some(key=>key!=='q'))throw Error();q=searchTerm(input.q);}
 catch{return reply({error:'That search could not be read.'},400);}
 if(!q)return reply({error:'Type 2 to 80 letters.'},400);
 const client=await memberClient();if(!client)return signInRequired();
 const {data,error}=await client.rpc('app_search',{p_query:q});
 if(error)return reply({error:'Search is unavailable right now.'},error.code==='42501'?403:error.code==='22023'?400:503);
 return reply(data);
}
