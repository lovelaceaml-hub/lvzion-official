const channelId=/^[CG][A-Z0-9]{6,20}$/;

// Both an explicit server opt-in and a coordinator-approved channel ID are required.
export function slackChannelAllowed(id:string,config:{enabled?:string;approvedChannels?:string}):boolean{
 return config.enabled==='true'&&channelId.test(id)&&
  (config.approvedChannels??'').split(',').map(value=>value.trim()).includes(id);
}

export function isRestrictedSlackChannel(id:string,channel:unknown):boolean{
 if(!channel||typeof channel!=='object')return false;
 const c=channel as Record<string,unknown>;
 return c.id===id&&channelId.test(id)&&c.is_private===true&&c.is_member===true&&
  (c.is_channel===true||c.is_group===true)&&c.is_im===false&&c.is_mpim===false&&
  c.is_archived===false&&c.is_shared===false&&c.is_ext_shared===false&&
  c.is_org_shared===false&&c.is_pending_ext_shared===false;
}
