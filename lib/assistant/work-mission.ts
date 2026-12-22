import type {Action} from '../morning-prayer/domain.ts';

export const WORK_MISSION_TEAMS=['brothers','sisters'] as const;
export type WorkMissionTeam=typeof WORK_MISSION_TEAMS[number];
export const isWorkMissionTeam=(value:unknown):value is WorkMissionTeam=>value==='brothers'||value==='sisters';
export const workMissionTeamLabel=(team:WorkMissionTeam)=>team==='brothers'?'Brothers':'Sisters';
export const WORK_MISSION_PATH='/modules/work-mission-prayer';

export function workMissionPageTeam(page:string|null|undefined):WorkMissionTeam|undefined{
 const [path,search]=page?.split('#',1)[0].split('?')??[];
 if(path!==WORK_MISSION_PATH||!search)return undefined;
 const values=new URLSearchParams(search).getAll('team');
 return values.length===1&&isWorkMissionTeam(values[0])?values[0]:undefined;
}

const capabilities:Record<Action['type'],string>={
 volunteer:'volunteer_host',request_change:'view_schedule',withdraw:'view_schedule',review:'review_requests',
 assign:'manage_schedule',unassign:'manage_schedule',confirm_host:'view_schedule',schedule:'manage_schedule',
 material_draft:'edit_materials',material_publish:'publish_materials',
};

/** Proposal guard. The selected team's database rechecks capability and target ownership on Yes. */
export function canProposeWorkMission(data:unknown,action:Action,expectedVersion:number):boolean{
 if(!data||typeof data!=='object')return false;
 const view=data as Record<string,unknown>;
 const grants=view.capabilities;
 if(view.version!==expectedVersion||!Array.isArray(grants)||!grants.includes('view_schedule')||!grants.includes(capabilities[action.type]))return false;
 const hasId=(key:string,id:string)=>{
  const rows=view[key];
  return Array.isArray(rows)&&rows.some(row=>row&&typeof row==='object'&&row.id===id);
 };
 const occurrence=(id:string)=>['occurrences','openDates','upcoming','ownHosting'].some(key=>hasId(key,id));
 if('occurrenceIds' in action)return action.occurrenceIds.every(occurrence);
 if('occurrenceId' in action)return occurrence(action.occurrenceId);
 if('requestId' in action)return hasId('requests',action.requestId);
 if('materialId' in action)return hasId('drafts',action.materialId);
 return true;
}
