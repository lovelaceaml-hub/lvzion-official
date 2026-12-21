import {redirect} from 'next/navigation';
import {requireMember} from '../../../../lib/server/supabase';
import {guidanceAvailable} from '../../../../lib/server/guidance-access';
import {dateValue} from '../../../../lib/guidance-teachers/domain';
import {WORSHIP} from '../../../../lib/worship-duty/guidance';
import GuidanceWorkspace from '../../../../components/guidance-teachers/workspace';
import '../../../../styles/guidance-teachers-tokens.css';
import {signInTo} from '../../../../lib/sign-in-return';

export const dynamic='force-dynamic';
export const metadata={title:'Guidance Teachers · Worship Duty · LV Zion',robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{date?:string|string[]}>}){
 let member;
 try{member=await requireMember();}catch{redirect(signInTo('guidance-teachers'));}
 if(!await guidanceAvailable(member))redirect(WORSHIP);
 const {date}=await searchParams;
 let initialDate;
 try{if(date)initialDate=dateValue(date);}catch{/* Open today for invalid calendar links. */}
 return <GuidanceWorkspace initialDate={initialDate}/>;
}
