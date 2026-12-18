type WorkspaceRpc = 'announcements_workspace' | 'announcements_acknowledgment_workspace';

export function acknowledgmentRpcMissing(error: {code?: string} | null): boolean {
 return error?.code==='PGRST202'||error?.code==='42883';
}

export async function readAnnouncementsWorkspace<T extends {error:{code?:string}|null}>(
 rpc:(name:WorkspaceRpc)=>PromiseLike<T>, acknowledgments:boolean,
):Promise<T>{
 if(acknowledgments){
  const result=await rpc('announcements_acknowledgment_workspace');
  if(!acknowledgmentRpcMissing(result.error))return result;
 }
 return await rpc('announcements_workspace');
}
