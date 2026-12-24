import type {ReactNode} from 'react';
import type {Workspace} from '../lib/contracts';
import type {ModuleFeed} from '../lib/app-runtime';
import {actionNotices} from '../lib/member-experience';
import {reviewCounts} from '../lib/home/needs-you';
import {MEMBER_HOME,manageTool,type ManagementTool} from '../lib/home/member-area';
import {Check,Grid2X2,ShieldCheck} from './home-icons';
import ModuleIcon from './module-icon';
import {EmptyState,Glass,IconBox,Row,SectionHeader} from './ui-kit';
import './member-manage-overview.css';

type Tool={id:ManagementTool;label:string;icon:ReactNode;detail?:string};

function moduleTool(route:string){
 if(route==='/modules/worship-duty')return route+'?tab=manage';
 if(route==='/modules/mothers-love')return route+'/manage';
 if(route==='/modules/gospel-planning')return '/modules/group-goals?section=plan';
 return route;
}

export default function MemberManageOverview({workspace,feed,tools,owner,loading,feedReady,feedFailed}:{
 workspace:Workspace;feed?:ModuleFeed;tools:readonly Tool[];owner:boolean;loading:boolean;feedReady:boolean;feedFailed:boolean;
}){
 const modules=(feed?.modules??[]).filter(m=>m.canManage);
 const notices=actionNotices(workspace);
 const placements=notices.filter(n=>n.source==='transfer'||n.id.startsWith('enrollment-')).length;
 const accounts=notices.length-placements;
 const toolIds=new Set(tools.map(t=>t.id));
 const reviews=reviewCounts({leadership:0,notices:feed?.notifications??[],modules});
 const queues=[
  ...(placements&&toolIds.has('placement')?[{key:'placement',label:'Placement requests',count:placements,href:manageTool('placement')}]:[]),
  ...(accounts&&toolIds.has('access')?[{key:'access',label:'Account requests',count:accounts,href:manageTool('access')}]:[]),
  ...reviews.map(r=>({key:r.key,label:r.name,count:r.count,href:moduleTool(r.route!)})),
 ];
 const checking=loading||!feedReady&&!feedFailed;
 const anyTools=tools.length>0||modules.length>0||owner;
 return <div className="member-view member-manage-overview">
  {feedFailed&&<div className="ui-notice lvz-feed-problem" data-tone="warning" role="alert">
   <span>App tools and reviews could not load.</span>
   <button type="button" className="ui-button ui-button-secondary" onClick={()=>window.location.reload()}>Try again</button>
  </div>}
  <div className="member-manage-columns">
  {(queues.length>0||!feedFailed)&&<section aria-labelledby="member-review-title">
   <div className={queues.length?undefined:'ui-visually-hidden'}><SectionHeader title="To review" id="member-review-title"/></div>
   <Glass tight>
    {queues.length?<ul className="ui-list">{queues.map(q=><li key={q.key}><Row href={q.href}
     lead={<IconBox><ShieldCheck size={20}/></IconBox>} title={q.label} end={<span className="ui-count">{q.count}</span>}/></li>)}</ul>
     :<EmptyState icon={<Check/>} title={checking?'Loading reviews…':'No pending reviews'} role={checking?'status':undefined}/>}
   </Glass>
  </section>}
  <section aria-labelledby="member-tools-title">
   <SectionHeader title="Tools" id="member-tools-title"/>
   <Glass tight>
    {anyTools?<ul className="ui-list">
     {tools.map(tool=><li key={tool.id}><Row href={manageTool(tool.id)} lead={<IconBox>{tool.icon}</IconBox>} title={tool.id==='access'?'Account access':tool.label} detail={tool.detail}/></li>)}
     {owner&&<li><Row href="/settings/apps" lead={<IconBox><ShieldCheck size={20}/></IconBox>} title="App access"/></li>}
     {owner&&<li><Row href="/studio" lead={<IconBox><Grid2X2 size={20}/></IconBox>} title="LVZ Studio"/></li>}
     {modules.map(m=><li key={m.id}><Row href={moduleTool(m.route)} lead={<IconBox><ModuleIcon route={m.route} size={20}/></IconBox>} label={m.name+' tools'} title={m.name}/></li>)}
    </ul>:<EmptyState icon={<ShieldCheck/>} title={checking?'Loading tools…':feedFailed?'Tools unavailable':'No management tools available'}
     role={checking?'status':undefined} action={!checking&&<a className="ui-button ui-button-secondary" href={MEMBER_HOME}>Home</a>}/>}
   </Glass>
  </section>
  </div>
 </div>;
}
