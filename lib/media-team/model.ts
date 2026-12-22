export const mediaId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type TaskStage='todo'|'progress'|'review'|'approved'|'delivered';
export const taskStageLabel:Record<TaskStage,string>={todo:'To Do',progress:'In Progress',review:'In Review',approved:'Approved',delivered:'Delivered'};
export type Person={id:string;name:string;role?:'manager'|'participant';enabled?:boolean;can_sign_in?:boolean};
export type MediaEvent={id:string;title:string;brief:string;location:string;call_at:string;drive_url:string|null};
export type MediaTask={id:string;event_id:string;title:string;owner_id:string;backup_id:string|null;due_at:string;kind:'checklist'|'deliverable';state:TaskStage};
export type MediaVersion={task_id:string;version:number;drive_url:string;submitted_by:string;submitted_at:string;decision:'changes'|'approved'|null;note:string};
export type MediaNote={id:string;event_id:string;kind:'discussion'|'decision';author_name:string;body:string;created_at:string};
export type ProjectPerson=Person&{event_id:string;access_role?:'manager'|'participant'|null};
export type MediaView={actor:string;owner:boolean;role:'manager'|'participant';roster:Person[];events:MediaEvent[];
 people:ProjectPerson[];tasks:MediaTask[];versions:MediaVersion[];notes:MediaNote[]};

const drive=/^https:\/\/drive\.google\.com\/(?:drive\/folders\/[A-Za-z0-9_-]{8,150}|file\/d\/[A-Za-z0-9_-]{8,150}(?:\/view)?)$/;
export function driveLink(input:string){
 try{
  const u=new URL(input.trim());
  if(u.origin!=='https://drive.google.com'||u.username||u.password)return null;
  // Existing restricted file access rules still apply. Do not preserve share/resource keys.
  u.search='';u.hash='';
  u.pathname=u.pathname.replace(/^\/drive\/u\/\d+\/folders\//,'/drive/folders/').replace(/\/$/,'');
  return drive.test(u.href)?u.href:null;
 }catch{return null;}
}
