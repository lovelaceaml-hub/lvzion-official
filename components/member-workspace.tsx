'use client';
/**
 * Member workspace.
 * Tabs: My Week, My Group, Manage (leaders only) and Profile. Manage is split into the
 * areas the signed-in person is authorized for. My Week is the same screen as the Home Week view. Content is real data or an empty state.
 */
import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import type {Action,Command,Person,Workspace} from '../lib/contracts';
import './members.css';
import {FrameControls} from './app-frame';
import {useSwipeTabs} from '../lib/use-swipe-tabs';
import OnboardingPanel from './onboarding-panel';
import OnboardingDrive from './onboarding-drive';
import {parseDrive,type Drive} from '../lib/onboarding-drive';
import MemberMerge from './member-merge';
import {parseRosterCheck,type MergeCommand,type RosterCheck} from '../lib/member-merge';
import type {InvitationInput} from './onboarding-panel';
import OrganizationPanel from './organization-panel';
import ShareSignInLink from './share-sign-in-link';
import {parseNotSignedIn,type NotSignedIn} from '../lib/not-signed-in';
import PlacementPicker,{MemberFormPicker} from './placement-picker';
import LeadershipForm from './leadership-form';
import {groupPath,placementPath,unitPath} from '../lib/organization';
import {canManage} from '../lib/member-experience';
import {MANAGE,manageTool,type ManagementTool} from '../lib/home/member-area';
import type {ModuleFeed} from '../lib/app-runtime';
import MemberManageOverview from './member-manage-overview';
import MyWeek,{weekRange} from './my-week';
import {useMyWeek} from '../lib/my-week/use-my-week';
import {useMemberFeed} from '../lib/use-member-workspace';
import {postJson} from '../lib/post-json';
import {EmptyState,Glass,IconBox,PageHeading,QuickGrid,Row,SearchField,SectionHeader,Segmented,Tag} from './ui-kit';
import {ChevronLeft,ChevronRight,ClipboardCheck,ClipboardList,Contrast,FileText,MapPin,ShieldCheck,UsersRound} from './home-icons';

type Props={data:Workspace;workMissionTeams?:boolean;execute:(command:Command)=>Promise<void>;demo?:boolean;invite?:(p:InvitationInput)=>Promise<void>;merge?:(c:MergeCommand&{requestId:string})=>Promise<void>;
 areaPage?:'people'|'manage'|'profile';requestedTool?:ManagementTool;frame?:ReactNode;areaFeed?:ModuleFeed;areaFeedReady?:boolean;areaFeedFailed?:boolean};
type Tab='week'|'people'|'manage'|'profile';
type View=ManagementTool;
type Circle='group'|'departments'|'unassigned';

const roleName=(role:string)=>role.replaceAll('_',' ');
const plural=(n:number,one:string,many:string)=>n+' '+(n===1?one:many);
function appointmentScope(w:Workspace,appointment:Workspace['appointments'][number]){
 if(appointment.unitId)return w.units.some(u=>u.id===appointment.unitId)?unitPath(w,appointment.unitId):'Unit unavailable';
 if(appointment.groupId)return w.groups.some(g=>g.id===appointment.groupId)?groupPath(w,appointment.groupId):'Group unavailable';
 return w.departments.find(d=>d.id===appointment.departmentId)?.name;
}
const viewCopy:Record<View,{title:string;lede?:string}>={
 members:{title:'Members'},
 placement:{title:'Placement'},
 departments:{title:'Departments'},
 access:{title:'Access review',lede:'Verify each person before deciding on access.'},
 drive:{title:'Match list',lede:'Match each duty app name to the right member record.'},
 duplicates:{title:'Duplicates'},
};

export default function MemberWorkspace({data:w,execute,demo=false,invite,merge,areaPage,requestedTool,frame,areaFeed,areaFeedReady=false,areaFeedFailed=false,workMissionTeams=false}:Props){
 const unified=areaPage!==undefined;
 const [legacyTab,setTab]=useState<Tab>('week');const tab=areaPage??legacyTab;const [selectedId,setSelectedId]=useState<string|null>(null);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 const [search,setSearch]=useState('');const [memberSearch,setMemberSearch]=useState('');const [circle,setCircle]=useState<Circle>('group');
 const [view,setView]=useState<View|null>(null);const [contactsOpen,setContactsOpen]=useState(false);
 const selected=w.managedMembers.find(person=>person.id===selectedId);
 const [feed]=useMemberFeed(demo||unified?null:w);
 const [opened,setOpened]=useState(false); // the address decides the first tab, so My Week waits for it
 const week=useMyWeek({activities:feed.activities,modules:feed.modules,enabled:opened&&tab==='week',demo,workMissionTeams});
 const commandRetry=useRef<{body:string;id:string}|null>(null);
 // The onboarding match list: shown only when the database says this person verifies it.
 const [drive,setDrive]=useState<Drive|null>(null);
 const loadDrive=async()=>{if(demo)return;try{const r=await fetch('/api/members/drive',{cache:'no-store'});setDrive(r.ok?parseDrive(await r.json()):null);}catch{setDrive(null);}};
 const manage=canManage(w);const perms=w.permissions;const managesMembers=perms.memberManagement||perms.organization;
 const dialog=useRef<HTMLDialogElement>(null);
 const editorTrigger=useRef<HTMLElement|null>(null);
 useEffect(()=>{if(selected&&!dialog.current?.open)dialog.current?.showModal();},[selected]);
 function openEditor(id:string){
  editorTrigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  setMessage('');
  setSelectedId(id);
 }
 function closeEditor(){
  dialog.current?.close();
  setSelectedId(null);
  editorTrigger.current?.focus();
  editorTrigger.current=null;
 }
 function cancelEditor(){
  setMessage('');
  closeEditor();
 }
 useEffect(()=>{if(unified)return;const params=new URLSearchParams(window.location.search);const requested=params.get('tab');const area=params.get('view');
  if(requested&&['week','people','manage','profile'].includes(requested))setTab(requested as Tab);else if(manage&&window.location.pathname==='/members/manage')setTab('manage');
  if(area&&['members','placement','departments','access','drive','duplicates'].includes(area))setView(area as View);setOpened(true);},[manage,unified]);
 // A person chosen in the header search arrives as #person-<id>: the list opens with that name filled in.
 useEffect(()=>{
  const open=()=>{
   const hit=/^#person-([0-9a-f-]{36})$/.exec(window.location.hash);if(!hit)return;
   const mine=w.directory.find(p=>p.id===hit[1]),managed=w.managedMembers.find(p=>p.id===hit[1]);
   if(mine){setCircle('group');setSearch(mine.name);}
   if(managed){setMemberFilter('everyone');setMemberSearch(managed.name);}
   window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);
  };
  open();window.addEventListener('hashchange',open);return()=>window.removeEventListener('hashchange',open);
 },[w]);
 const [owner,setOwner]=useState(false);
 const [toolsReady,setToolsReady]=useState(false);
 const [notSignedIn,setNotSignedIn]=useState<NotSignedIn|null>(null);const [memberFilter,setMemberFilter]=useState<'everyone'|'waiting'>('everyone');
 const [roster,setRoster]=useState<RosterCheck|null>(null);
 const loadRoster=async()=>{if(demo)return;try{const r=await fetch('/api/members/duplicates',{cache:'no-store'});setRoster(r.ok?parseRosterCheck(await r.json()):null);}catch{setRoster(null);}};
 useEffect(()=>{if(!unified&&manage){void loadDrive();void loadRoster();}},[manage,unified]);
 useEffect(()=>{
  if(!unified||!manage||tab!=='manage')return;
  const controller=new AbortController();
  const get=async <T,>(path:string,parse:(raw:unknown)=>T):Promise<T|null>=>{
   try{
    const response=await fetch(path,{cache:'no-store',signal:controller.signal});
    return response.ok?parse(await response.json()):null;
   }catch{return null;}
  };
  setToolsReady(false);
  void Promise.all([
   get('/api/members/drive',parseDrive),get('/api/members/duplicates',parseRosterCheck),
   get('/api/module-switches',()=>true),managesMembers?get('/api/members/not-signed-in',parseNotSignedIn):null,
  ]).then(([match,duplicates,switches,waiting])=>{
   if(controller.signal.aborted)return;
   setDrive(match);setRoster(duplicates);setOwner(switches===true);setNotSignedIn(waiting);setToolsReady(true);
  });
  return ()=>controller.abort();
 },[manage,managesMembers,tab,unified,w]);
 async function send(action:Action,payload:Record<string,string>){const body=JSON.stringify({action,payload});if(commandRetry.current?.body!==body)commandRetry.current={body,id:crypto.randomUUID()};setBusy(true);setMessage('');try{await execute({action,payload,requestId:commandRetry.current.id});commandRetry.current=null;setMessage(demo?'Fictional change saved for this session.':'Change saved.');if(selected)closeEditor();}catch(e){setMessage(e instanceof Error?e.message:'Change failed.');}finally{setBusy(false);}}
 function submit(e:React.FormEvent<HTMLFormElement>,action:Action,extra:Record<string,string>={}){e.preventDefault();void send(action,{...Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string,string>,...extra});}
 const groupName=w.groups.find(g=>g.id===w.self.groupId)?.name;
 const candidates=[...new Map([...w.directory,...w.managedMembers,...w.departments.flatMap(d=>d.members)].map(m=>[m.id,m])).values()];
 const waitingMembers=perms.organization?w.unassignedMembers??[]:[];
 const reviewCount=waitingMembers.length+w.transfers.filter(t=>t.canDecide).length;
 const placementAction=reviewCount?'Review placement ('+reviewCount+')':'View placement workspace';
 const endableAppointments=w.appointments.filter(r=>!r.endedAt&&r.memberId!==w.self.id&&
  ['group_leader','unit_leader','pastoral_staff','member_administrator'].includes(r.role));
 const managedDepartments=w.departments.filter(d=>d.canManage);
 const views=([
  ['members','Members',<UsersRound key="i"/>,managesMembers],
  ['placement','Placement',<MapPin key="i"/>,perms.organization||w.transfers.length>0],
  ['departments','Departments',<ClipboardList key="i"/>,perms.departmentAdmin||managedDepartments.length>0],
  ['access','Access',<ShieldCheck key="i"/>,perms.organization||perms.memberManagement||perms.technical],
  ['drive','Match list',<ClipboardCheck key="i"/>,drive!==null],
  ['duplicates','Duplicates',<UsersRound key="i"/>,roster!==null],
 ] as const).filter(v=>v[3]);
 const area=unified?views.find(v=>v[0]===requestedTool)?.[0]:views.find(v=>v[0]===view)?.[0]??views[0]?.[0]??'members';
 const tabKeys:Tab[]=['week','people',...(manage?['manage' as const]:[]),'profile'];
 const go=(next:Tab)=>{setTab(next);setMessage('');};
 const swipe=useSwipeTabs(tabKeys,tab,go);
 const openPlacement=()=>{if(unified){window.location.assign(manageTool('placement'));return;}setTab('manage');setView('placement');setMessage('');window.scrollTo({top:0});};

 // My Group: directory, departments and (for organization leaders) unassigned signups.
 const circles=([['group','My group'],...(w.departments.length?[['departments','Departments']]:[]),...(perms.organization?[['unassigned','Unassigned']]:[])] as [Circle,string][]);
 const query=search.trim().toLowerCase();const matches=(name:string)=>name.toLowerCase().includes(query);
 const waitingIds=new Set(notSignedIn?.memberIds);const waitingCount=w.managedMembers.filter(p=>waitingIds.has(p.id)).length;
 const showWaiting=notSignedIn!==null&&memberFilter==='waiting';
 const matchingMembers=w.managedMembers.filter(p=>(!showWaiting||waitingIds.has(p.id))&&p.name.toLowerCase().includes(memberSearch.trim().toLowerCase()));
 const managedById=new Map(w.managedMembers.map(m=>[m.id,m]));
 const personRow=(p:Person,detail?:ReactNode,end?:ReactNode)=>{const editable=managedById.get(p.id);
  return <li key={p.id}><Row title={p.name} detail={detail??(editable?.unitId?w.units.find(u=>u.id===editable.unitId)?.name:undefined)} end={p.id===w.self.id?<Tag>You</Tag>:end} onClick={editable?()=>openEditor(editable.id):undefined}/></li>;};

 const statusTag=(p:Person)=>p.status==='inactive'?<Tag>Inactive</Tag>:p.status==='intake'?<Tag tone="warning">Unassigned</Tag>:null;
 const audit=w.audit.length>0&&<Glass className="member-card member-audit" aria-labelledby="member-audit-title">
  <SectionHeader id="member-audit-title" title="Recent changes" note={w.audit.length?plural(w.audit.length,'entry','entries'):undefined}/>
  <ul className="ui-list">{w.audit.map(e=><li className="audit-row" key={e.id}><IconBox><FileText size={20}/></IconBox><span className="ui-row-body"><strong>{e.action.replaceAll('.',' / ')}</strong><small>{e.reason}</small><small>{new Date(e.at).toLocaleString()}</small></span></li>)}</ul>
 </Glass>;

 const heading=tab==='week'?{eyebrow:weekRange(week.days),title:'My Week',lede:week.summary}
  :tab==='people'?{eyebrow:undefined,title:'Member directory',lede:groupName?`Names only · ${groupName}`:'Names only. Contact details stay private.'}
  :tab==='manage'?(area?{eyebrow:undefined,...viewCopy[area]}:{eyebrow:'Your responsibilities',title:'Manage'})
  :{eyebrow:undefined,title:'My profile',lede:undefined};

 return <main className="members-app" data-member-area={unified||undefined} {...(unified?{}:swipe)}>{frame??<FrameControls name={w.self.name} module={tab==='profile'?null:'members'} title={tab==='profile'?'Profile':'Members'} left={{label:'My Group',icon:'people',onClick:()=>go('people'),active:tab==='people'}} right={{label:'Profile',icon:'user',onClick:()=>go('profile'),active:tab==='profile'}} more={manage?[{label:'Manage',icon:'people',onClick:()=>go('manage')}]:[]}/>}
 {demo&&<a className="demo-experience-link" href="/experience-preview">Preview Home and My Week →</a>}
 {demo&&<p className="demo-note">Fictional preview · Changes stay in this page session · Not a real login</p>}
 {unified&&tab==='manage'&&requestedTool&&<a className="ui-text-action member-manage-back" href={MANAGE}><ChevronLeft size={18}/>Back to Manage</a>}
 <PageHeading eyebrow={heading.eyebrow} title={heading.title} lede={heading.lede}/>
 {!unified&&<nav className="member-tabs ui-segmented" aria-label="Member navigation">{([['week','My Week'],['people','My Group'],...(manage?[['manage','Manage']]:[]),['profile','Profile']] as [Tab,string][]).map(([key,label])=><button type="button" key={key} aria-current={tab===key?'page':undefined} onClick={()=>go(key)}>{label}</button>)}</nav>}
 {!selected&&message&&<p role="status" className="ui-notice member-message">{message}</p>}

 {tab==='week'&&<div className="member-view"><MyWeek week={week}/></div>}

 {tab==='people'&&<div className="member-view member-detail">
  <SearchField label="Find a name" placeholder="Find a name" value={search} onChange={e=>setSearch(e.target.value)}/>
  {circles.length>1&&<Segmented label="Directory view" options={circles} value={circle} onChange={setCircle}/>}
  {circle==='group'&&<Glass tight as="section" aria-label="Your group directory" className="member-group-directory"><ul className="ui-list name-list">{w.directory.filter(p=>matches(p.name)).map(p=>personRow(p))}</ul>
   {!w.directory.some(p=>matches(p.name))&&<EmptyState icon={<UsersRound/>} title={query?'No matching names':'No names yet'}>{query?'Try another spelling.':'Members appear here once they are placed in your group.'}</EmptyState>}</Glass>}
  {circle==='departments'&&w.departments.map(d=><Glass tight as="section" key={d.id} aria-label={d.name} className="member-circle"><SectionHeader level={3} title={d.name} note={plural(d.members.length,'member','members')}/>
   <ul className="ui-list">{d.members.filter(p=>matches(p.name)).map(p=>personRow(p))}</ul></Glass>)}
  {circle==='unassigned'&&<Glass tight as="section" aria-label="Unassigned signups">{waitingMembers.some(m=>matches(m.name))?<ul className="ui-list">{waitingMembers.filter(m=>matches(m.name)).map(m=><li key={m.id}><Row title={m.name}/></li>)}</ul>
   :<EmptyState icon={<UsersRound/>} title={query&&waitingMembers.length?'No matching names':'No members are waiting'}/>}</Glass>}
  {manage&&views.some(v=>v[0]==='placement')&&<button type="button" className="ui-button ui-button-secondary ui-button-block member-cta" onClick={openPlacement}>{placementAction}<ChevronRight size={20}/></button>}
 </div>}

 {unified&&tab==='manage'&&!requestedTool&&<MemberManageOverview workspace={w} feed={areaFeed}
  tools={views.map(([id,label,icon])=>({id,label,icon,detail:id==='members'&&waitingCount?waitingCount+' not signed in yet':undefined}))} owner={owner} loading={manage&&!toolsReady} feedReady={areaFeedReady} feedFailed={areaFeedFailed}/>}
 {unified&&tab==='manage'&&requestedTool&&!area&&<EmptyState icon={<ShieldCheck/>}
  title={manage&&!toolsReady?'Checking access…':'This tool is unavailable'} role={manage&&!toolsReady?'status':undefined}/>}
 {tab==='manage'&&(!unified||area)&&<div className="member-view member-detail">
  {!unified&&views.length>1&&<QuickGrid label="Management areas" items={views.map(([key,label,icon])=>({key,label,icon,current:area===key,onClick:()=>{setView(key);setMessage('');}}))}/>}
  {area==='members'&&<div className="member-duo-panes">
   {perms.memberManagement&&<section className="member-card member-directory" aria-labelledby="members-managed-title">
    <SectionHeader id="members-managed-title" title="Members you manage" note={plural(w.managedMembers.length,'member','members')}/>
    {notSignedIn&&<Segmented label="Show" value={memberFilter} onChange={setMemberFilter} options={[['everyone','Everyone'],['waiting','Not signed in · '+waitingCount]]}/>}
    {unified&&toolsReady&&!notSignedIn&&<p className="member-quiet">Who has signed in could not load.</p>}
    {showWaiting&&notSignedIn&&waitingCount>0&&<ShareSignInLink link={notSignedIn.link}/>}
    <SearchField label="Find a member" placeholder="Find a member" value={memberSearch} onChange={e=>setMemberSearch(e.target.value)}/>
    <div className="ui-glass ui-glass-tight"><ul className="ui-list name-list">{matchingMembers.map(p=><li key={p.id}><Row className="member-row" title={p.name} detail={p.status==='intake'?undefined:placementPath(w,p.groupId,p.unitId)} end={statusTag(p)} onClick={()=>openEditor(p.id)}/></li>)}</ul>
     {!w.managedMembers.length&&<EmptyState icon={<UsersRound/>} title="No members in your scope"/>}
     {!!w.managedMembers.length&&!matchingMembers.length&&<EmptyState icon={<UsersRound/>} title={showWaiting&&!waitingCount?'Everyone has signed in':'No matching members'}/>}
     <details className="member-disclosure"><summary>{demo?'Add a fictional member':'Add a member record'}</summary><form onSubmit={e=>submit(e,'member.create')}><label>Name<input name="name" required minLength={2} maxLength={120}/></label><PlacementPicker data={w} manageableOnly unitLabel="Primary unit"/><Reason/><button disabled={busy||!(w.units.some(u=>u.canManage)||w.groups.some(g=>g.canManage))}>Create member record</button><p className="fine-print">Creates a member record without a login.</p></form></details>
    </div>
    {views.some(v=>v[0]==='placement')&&<button type="button" className="ui-button ui-button-secondary ui-button-block member-cta" onClick={openPlacement}>{placementAction}<ChevronRight size={20}/></button>}
   </section>}
   {perms.organization&&<Glass className="member-card" aria-labelledby="members-leadership-title"><SectionHeader id="members-leadership-title" title="Organizational leadership"/>
    <details className="member-disclosure"><summary>Appoint organizational leadership</summary><LeadershipForm data={w} busy={busy} onSubmit={e=>submit(e,'role.appoint')}/></details>
    {endableAppointments.length>0&&<details className="member-disclosure"><summary>End an appointment</summary><form onSubmit={e=>submit(e,'role.end')}>
     <MemberFormPicker label="Appointment to end" name="id" required disabled={busy} options={[
      {value:'',label:'Choose an appointment'},
      ...endableAppointments.map(r=>({value:r.id,label:[managedById.get(r.memberId)?.name??'Member',roleName(r.role),appointmentScope(w,r)].filter(Boolean).join(' · ')})),
     ]}/><Reason/><button disabled={busy}>End appointment</button></form></details>}
   </Glass>}
  </div>}
  {area==='placement'&&<div className={w.transfers.length||w.unassignedMembers?.length?'member-duo-panes':'member-view'}>
   <div className="member-duo-queue">
   <OnboardingPanel view="placement" data={w} execute={execute} merge={merge} demo={demo} invite={invite??(async()=>{throw new Error('Invitation delivery unavailable.');})}/>
   {!!w.transfers.length&&<Glass className="member-card" aria-labelledby="members-transfers-title">
    <SectionHeader id="members-transfers-title" title="Pending transfers" note={plural(w.transfers.length,'request','requests')}/>
    {w.transfers.map(t=>{
     const canCancel=t.requestedBy===w.self.id;
     return <article className="sub-card" key={t.id} aria-label={'Transfer for '+t.name}>
      <Row title={t.name} detail={'Destination: '+placementPath(w,t.groupId,t.unitId)}/>
      {!t.canDecide&&<p className="fine-print">Waiting for the receiving group</p>}
      {(t.canDecide||canCancel)&&<form onSubmit={e=>submit(e,'transfer.decide',{id:t.id})}>
       <MemberFormPicker label="Transfer decision" name="decision" required disabled={busy} options={[
        {value:'',label:'Choose a decision'},
        ...(t.canDecide?[{value:'accepted',label:'Accept into receiving group'},{value:'rejected',label:'Reject request'}]:[]),
        ...(canCancel?[{value:'cancelled',label:'Cancel my request'}]:[]),
       ]}/><Reason/><button disabled={busy}>Record decision</button>
      </form>}
     </article>;
    })}
   </Glass>}
   </div>
   <OrganizationPanel data={w} execute={execute}/>
  </div>}
  {area==='departments'&&<>
   {managedDepartments.map(d=><DepartmentCard key={d.id} name={d.name} id={d.id} members={d.members}>
    <details className="member-disclosure"><summary>Change membership</summary><form onSubmit={e=>submit(e,'department.membership',{departmentId:d.id})}><MemberFormPicker label="Visible member" name="memberId" required disabled={busy} placeholder="No visible members"
 options={candidates.map(p=>({value:p.id,label:p.name}))}/>
 <MemberFormPicker label="Change" name="operation" disabled={busy} options={[{value:'add',label:'Add membership'},{value:'end',label:'End membership'}]}/><Reason/><button disabled={busy}>Update department</button></form></details>
   </DepartmentCard>)}
   <OnboardingPanel view="departments" data={w} execute={execute} demo={demo} invite={invite??(async()=>{throw new Error('Invitation delivery unavailable.');})}/>
  </>}
  {area==='drive'&&drive&&<OnboardingDrive drive={drive} reload={loadDrive}/>}
  {area==='duplicates'&&roster&&<MemberMerge check={roster} reload={loadRoster}/>}
  {area==='access'&&<>
   <OnboardingPanel view="access" data={w} execute={execute} demo={demo} invite={invite??(async()=>{throw new Error('Invitation delivery unavailable.');})}/>
   {perms.technical&&<Glass className="member-card member-callout" aria-labelledby="members-technical-title"><ShieldCheck size={24}/><div><h2 id="members-technical-title">Technical administration</h2><p>Your technical appointment does not grant access to church member management or department records. A separate scoped appointment is required.</p></div></Glass>}
  </>}
  {audit}
 </div>}

 {tab==='profile'&&<div className="member-view member-detail">
  <section className="member-profile-summary"><h2>{w.self.name}</h2><Tag>{w.self.status==='inactive'?'Inactive member':'Active member'}</Tag></section>
  <Glass tight><ul className="ui-list">
   <li><Row lead={<IconBox><MapPin size={22}/></IconBox>} title="My placement" detail={placementPath(w,w.self.groupId,w.self.unitId)}/></li>
   <li><button type="button" className="ui-row" aria-expanded={contactsOpen} aria-controls="member-contacts" onClick={()=>setContactsOpen(!contactsOpen)}><IconBox><FileText size={22}/></IconBox><span className="ui-row-body"><strong>Contact information</strong><small>{[w.contacts.email,w.contacts.phone].filter(Boolean).join(' · ')||'Add your own private contact details'}</small></span><ChevronRight size={18} className={contactsOpen?'member-chevron-open':undefined}/></button></li>
   <li><Row href="/appearance" lead={<IconBox><Contrast size={22}/></IconBox>} title="Appearance" detail="Light, dark or match this device"/></li>
  </ul></Glass>
  {contactsOpen&&<Glass id="member-contacts" className="member-card" aria-labelledby="member-contacts-title"><SectionHeader id="member-contacts-title" title="Contact information"/><form onSubmit={e=>submit(e,'profile.contacts',{memberId:w.self.id})}><label>Personal email<input type="email" name="email" maxLength={254} defaultValue={w.contacts.email??''}/></label><label>Phone<input type="tel" name="phone" maxLength={30} defaultValue={w.contacts.phone??''}/></label><Reason/><button disabled={busy}>Save my contact details</button><p className="fine-print">These are private profile contacts. This does not change your verified sign-in email.</p></form></Glass>}
  {(w.departments.length>0||w.appointments.some(r=>r.memberId===w.self.id&&!r.endedAt))&&<Glass tight aria-labelledby="member-roles-title" as="section" className="member-roles"><SectionHeader id="member-roles-title" title="Roles and departments"/>
   <ul className="ui-list">
    {w.departments.map(d=><li key={d.id}><Row lead={<IconBox><ClipboardList size={22}/></IconBox>} title={d.name} detail="Department" end={<Tag>{d.canManage?'Management assigned':'Member'}</Tag>}/></li>)}
    {w.appointments.filter(r=>r.memberId===w.self.id&&!r.endedAt).map(r=><li key={r.id}><Row lead={<IconBox><ShieldCheck size={22}/></IconBox>} title={roleName(r.role)} detail={appointmentScope(w,r)} end={r.effective?undefined:<Tag tone="warning">Inactive scope</Tag>}/></li>)}
   </ul>
   <p className="fine-print">Leadership follows the scope of each appointment.</p>
  </Glass>}
  {!demo&&<button type="button" className="ui-button ui-button-secondary ui-button-block member-cta" onClick={async()=>{const r=await postJson('/api/auth/sign-out',{});if(r.ok)location.assign('/sign-in');else setMessage('Sign-out failed. Please try again.');}}>Sign out</button>}
 </div>}

 {selected&&<dialog ref={dialog} onCancel={e=>{e.preventDefault();cancelEditor();}} aria-label="Manage member" className="ui-sheet member-dialog" data-no-swipe><div className="ui-sheet-body">
  <div className="member-dialog-head"><div><h2>{selected.name}</h2><p>{placementPath(w,selected.groupId,selected.unitId)}</p></div><button type="button" className="ui-button ui-button-secondary" onClick={cancelEditor} aria-label="Close member editor">Close</button></div>
  {message&&<p role="alert" className="ui-notice member-message">{message}</p>}
  <div className="ui-glass"><form onSubmit={e=>submit(e,'member.rename',{memberId:selected.id})}><label>Official display name<input name="name" defaultValue={selected.name} required minLength={2} maxLength={120}/></label><Reason/><button disabled={busy}>Save name</button></form></div>
  {selected.status!=='intake'&&<details className="member-disclosure ui-glass"><summary>Change primary placement</summary><form onSubmit={e=>{e.preventDefault();const p=Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string,string>;const destGroup=w.units.find(u=>u.id===p.unitId)?.parentId??p.groupId;void send(destGroup!==selected.groupId&&!perms.organization?'transfer.request':'member.move',{...p,memberId:selected.id});}}><PlacementPicker data={w} excludeUnitId={selected.unitId} unitLabel="Destination unit"/><Reason/><button disabled={busy}>Submit placement change</button><p className="fine-print">Cross-group moves need receiving-group acceptance unless a separately authorized administrator transfers directly.</p></form></details>}
  {perms.organization&&selected.status!=='intake'&&selected.id!==w.self.id&&<details className="member-disclosure ui-glass"><summary>Change active status</summary><form onSubmit={e=>submit(e,'member.status',{memberId:selected.id,status:selected.status==='active'?'inactive':'active'})}><Reason/><button disabled={busy}>{selected.status==='active'?'Make inactive':'Reactivate'}</button><p className="fine-print">History is retained. Suspended sessions do not regain access after reactivation; a fresh sign-in is required.</p></form></details>}
 </div></dialog>}
 </main>;
}
/** Department card: icon, name, real member count, permission tag and a secondary pill that opens the members. */
function DepartmentCard({id,name,members,children}:{id:string;name:string;members:Person[];children:ReactNode}){
 const [open,setOpen]=useState(false);
 return <Glass className="member-card member-department" aria-labelledby={'dept-'+id}>
  <SectionHeader id={'dept-'+id} title={name} note={plural(members.length,'member','members')}/>
  <button type="button" className="ui-button ui-button-secondary member-toggle" aria-expanded={open} aria-controls={'dept-body-'+id} onClick={()=>setOpen(!open)}>{open?'Hide members':'View members'}<ChevronRight size={20} className={open?'member-chevron-open':undefined}/></button>
  {open&&<div className="member-department-body" id={'dept-body-'+id}>{members.length?<ul className="ui-list">{members.map(m=><li key={m.id}><Row title={m.name}/></li>)}</ul>:<p className="member-quiet">No members yet.</p>}{children}</div>}
 </Glass>;
}
function Reason(){return <label>Reason for this change<input name="reason" required minLength={5} maxLength={500} placeholder="Explain what changed and why"/></label>;}
