import {WORK_MISSION_PATH,workMissionPageTeam} from './work-mission.ts';

const OUR_GROUP='/modules/group-goals';
const OLD_GOSPEL='/modules/gospel-planning';
const WORSHIP='/modules/worship-duty';
const OLD_GUIDANCE='/modules/guidance-teachers';

type Destination={route:string;label:string;query?:string};
type CatalogEntry={route:string;name:string;shortName:string};
const normalize=(text:string)=>text.trim().toLowerCase().replace(/\s+/g,' ');

/** Pass only routing context Little uses, without arbitrary queries, fragments or record IDs. */
export function assistantPage(page:string|null|undefined):string|undefined{
 const [path,search]=page?.split('#',1)[0].split('?')??[];
 if(!path||!/^\/(?!\/)[\w\-/]{0,199}$/.test(path))return undefined;
 const params=new URLSearchParams(search);
 if(path===OLD_GUIDANCE)return WORSHIP;
 if(path===OLD_GOSPEL)return OUR_GROUP+(params.get('tab')==='manage'?'?section=roles':'?section=plan');
 if(path===OUR_GROUP){
  const section=params.get('section');
  if(section==='plan'||section==='roles')return path+'?section='+section;
 }
 if(path===WORK_MISSION_PATH){
  const team=workMissionPageTeam(path+(search?'?'+search:''));
  if(team)return path+'?team='+team;
 }
 return path;
}

/** A deliberate open command, distinct from questions about records or requests to change them. */
export function navigationRequest(message:string):string|undefined{
 const text=normalize(message).replace(/[.!?]$/,'');
 if(text==='join a gathering')return 'work mission';
 return /^(?:open|go to) (\S.*)$/.exec(text)?.[1];
}

export function navigationDestination(target:string,modules:readonly CatalogEntry[],page:string|undefined):Destination|undefined{
 const teamRequest=/^work mission (brothers|sisters)$/.exec(target)?.[1];
 const currentTeam=workMissionPageTeam(page);
 const mission=teamRequest||['work mission','work mission prayer','morning prayer','morning prayer gathering'].includes(target);
 let entry:CatalogEntry|undefined;
 if(mission){
  entry=modules.find(m=>m.route===WORK_MISSION_PATH);
  if(!entry)return;
  const team=teamRequest??currentTeam;
  return {route:entry.route,label:team?'Work Mission · '+(team==='brothers'?'Brothers':'Sisters'):'Work Mission',query:team?'team='+team:undefined};
 }
 if(['gospel plan','gospel planning','groups & gospel planning'].includes(target)){
  if(modules.some(m=>m.route===OUR_GROUP))return {route:OUR_GROUP,label:'Gospel review and plan',query:'section=plan'};
  return;
 }
 if(target==='guidance teachers'){
  if(modules.some(m=>m.route===WORSHIP))return {route:WORSHIP,label:'Worship Duty'};
  return;
 }
 if(target==='our group')entry=modules.find(m=>m.route===OUR_GROUP);
 else{
  const matches=modules.filter(m=>m.route!==OLD_GOSPEL&&m.route!==OLD_GUIDANCE&&[m.name,m.shortName].some(name=>normalize(name)===target));
  if(matches.length===1)entry=matches[0];
 }
 // Even catalog entries use the same route shape enforced by the member experience endpoint.
 if(entry&&/^\/modules\/[a-z][a-z0-9-]{2,48}$/.test(entry.route))return {route:entry.route,label:entry.name};
}
