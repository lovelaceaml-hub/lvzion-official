import {NextResponse} from 'next/server';
import {memberClient} from '../../../../../lib/gospel-planning/server';
import {isUuid} from '../../../../../lib/talk/contract';
import {talkFileUrl} from '../../../../../lib/server/talk';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const closed=()=>new NextResponse(null,{status:404,headers:{'Cache-Control':'private, no-store'}});

/** Opens a Talk picture or file: the database checks the member may read it, then a 5 minute signed link. */
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!isUuid(id))return closed();
 const client=await memberClient();
 if(!client)return closed();
 const {data,error}=await client.rpc('talk_file_open',{p_file:id});
 const file=data as {object?:unknown;name?:unknown;kind?:unknown}|null;
 if(error||typeof file?.object!=='string'||typeof file.name!=='string')return closed();
 const download=new URL(request.url).searchParams.has('download')||file.kind!=='image';
 const url=await talkFileUrl(file.object,file.name,download);
 if(!url)return closed();
 return new NextResponse(null,{status:302,headers:{Location:url,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
}
