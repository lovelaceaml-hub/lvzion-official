export const MEMBER_HOME='/members';
export const MY_WEEK='/members?view=week';
export const NOTIFICATIONS='/members?view=notifications';
export const MANAGE='/members/manage?tab=manage';
export const MY_GROUP='/members/manage?tab=people';
export const PROFILE='/members/manage?tab=profile';

const tools=['members','placement','departments','access','drive','duplicates'] as const;
export type ManagementTool=typeof tools[number];
export type MemberPage='home'|'week'|'notifications'|'people'|'manage'|'profile';
export type MemberLocation={page:MemberPage;tool?:ManagementTool;calendar?:boolean;workspaceDefault?:boolean};
export type MemberQuery=Record<string,string|string[]|undefined>;
export const manageTool=(tool:ManagementTool)=>MANAGE+'&view='+tool;

export function memberLocation(workspace:boolean,query:MemberQuery):MemberLocation{
 const first=(key:string)=>Array.isArray(query[key])?query[key][0]:query[key];
 const view=first('view'),tab=first('tab');
 if(!workspace){
  if(view==='week'||view==='calendar')return {page:'week',calendar:view==='calendar'||first('mode')==='calendar'};
  return {page:view==='notifications'?'notifications':'home'};
 }
 if(tab==='week'||tab==='people'||tab==='profile')return {page:tab};
 const tool=tools.find(tool=>tool===view);
 return {page:'manage',tool,workspaceDefault:tab!=='manage'&&!tool};
}
