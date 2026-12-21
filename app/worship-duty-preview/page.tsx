import {vegasDay} from '../../lib/worship-duty/board-contract';
import GuidanceWorkspace from '../../components/guidance-teachers/workspace';
import '../../styles/guidance-teachers-tokens.css';
import ConnectedWorkspace from '../../components/worship-duty/connected-workspace';
import SetupWorkspace from '../../components/worship-duty/setup-workspace';
import '../../components/worship-duty/worship-duty.css';
/**
 * Local test harness for the Worship Duty screens and Duty Assistant. Browser tests answer
 * /api/worship-duty and /api/assistant with fictional data; proxy.ts sends production to sign-in.
 */
export const metadata={title:'Worship Duty preview · LV Zion',robots:{index:false,follow:false}};
export default async function WorshipDutyPreview({searchParams}:{searchParams:Promise<{view?:string}>}){
 const {view}=await searchParams;
 if(view==='setup')return <SetupWorkspace/>;
 if(view==='teachers')return <GuidanceWorkspace/>;
 if(view==='teaching')return <ConnectedWorkspace guidance={[{id:'example',title:'Example service',date:vegasDay(Date.now()),startTime:'09:00',endTime:'10:00',context:'Guidance Teacher 1',location:'Main Sanctuary',source:'fictional',section:'guidance-teachers'}]}/>;
 return <ConnectedWorkspace/>;
}
