import ConnectedWorkspace from '../../components/worship-duty/connected-workspace';
import SetupWorkspace from '../../components/worship-duty/setup-workspace';
import '../../components/worship-duty/worship-duty.css';
/**
 * Local test harness for the Worship Duty screens and Duty Assistant. Browser tests answer
 * /api/worship-duty and /api/assistant with fictional data; proxy.ts sends production to sign-in.
 */
export const metadata={title:'Worship Duty preview · LV Zion',robots:{index:false,follow:false}};
export default async function WorshipDutyPreview({searchParams}:{searchParams:Promise<{view?:string}>}){
 return (await searchParams).view==='setup'?<SetupWorkspace/>:<ConnectedWorkspace/>;
}
