import {redirect} from 'next/navigation';
import {requireMember} from '../../../lib/server/supabase';
import GuidanceWorkspace from '../../../components/guidance-teachers/workspace';
import '../../../styles/guidance-teachers-tokens.css';
import {signInTo} from '../../../lib/sign-in-return';
export const dynamic='force-dynamic';
export const metadata={title:'Guidance Teachers · LV Zion',robots:{index:false,follow:false}};
export default async function Page(){
 try{await requireMember();}catch{redirect(signInTo('guidance-teachers'));}
 return <GuidanceWorkspace/>;
}
