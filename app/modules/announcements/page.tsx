import {redirect} from 'next/navigation';
import {requireMember} from '../../../lib/server/supabase';
import AnnouncementsWorkspace from '../../../components/announcements/workspace';
import {signInTo} from '../../../lib/sign-in-return';
export const dynamic='force-dynamic';
export const metadata={title:'Announcements · LV Zion',robots:{index:false,follow:false}};
export default async function Page(){
 try{await requireMember();}catch{redirect(signInTo('announcements'));}
 return <AnnouncementsWorkspace/>;
}
