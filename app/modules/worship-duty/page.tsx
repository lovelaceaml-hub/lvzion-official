import {redirect} from 'next/navigation';
import {requireMember} from '../../../lib/server/supabase';
import {worshipOperationalEnabled} from '../../../lib/worship-duty/activation';
import {parseModuleFeed} from '../../../lib/app-runtime';
import ConnectedWorkspace from '../../../components/worship-duty/connected-workspace';
import {EmptyState,Glass,PageHeading} from '../../../components/ui-kit';
import {CalendarDays} from '../../../components/home-icons';
import '../../../components/worship-duty/worship-duty.css';
import {signInTo} from '../../../lib/sign-in-return';
export const dynamic='force-dynamic';
export const metadata={title:'Worship Duty · LV Zion',robots:{index:false,follow:false}};
function Notice({children}:{children:string}){
 return <div className="ui-page wd-page"><main className="ui-main ui-narrow wd-main"><PageHeading eyebrow="Prepare to serve" title="Worship Duty"/><Glass className="wd-state"><EmptyState icon={<CalendarDays/>} title="Worship Duty is not available" action={<a className="ui-button ui-button-secondary" href="/members">Back to My Week</a>}>{children}</EmptyState></Glass></main></div>;
}
export default async function Page(){
 let client;
 try{client=await requireMember();}catch{redirect(signInTo('worship-duty'));}
 if(!worshipOperationalEnabled(process.env))return <Notice>Worship Duty is not activated. Your existing assignments are unchanged.</Notice>;
 const {data,error}=await client.rpc('member_module_home');
 if(error)return <Notice>Unable to verify module access. Please sign in again.</Notice>;
 let guidance;
 try{
  const feed=parseModuleFeed(data);
  const worship=feed.modules.find(m=>m.route==='/modules/worship-duty');
  if(worship?.guidance)guidance=feed.activities.filter(a=>a.section==='guidance-teachers');
  if(!worship)return <Notice>Access to this module has not been assigned to your member account.</Notice>;
 }catch{return <Notice>Module access could not be verified.</Notice>;}
 const setup=await client.rpc('worship_setup_workspace');
 return <ConnectedWorkspace guidance={guidance} canSetup={!setup.error}/>;
}
