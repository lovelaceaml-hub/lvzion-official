import ConnectedWorkspace from '../../components/worship-duty/connected-workspace';
import '../../components/worship-duty/worship-duty.css';
/**
 * Local test harness for the Worship Duty screens and Duty Assistant. Browser tests answer
 * /api/worship-duty and /api/assistant with fictional data; proxy.ts sends production to sign-in.
 */
export const metadata={title:'Worship Duty preview · LV Zion',robots:{index:false,follow:false}};
export default function WorshipDutyPreview(){return <ConnectedWorkspace/>;}
