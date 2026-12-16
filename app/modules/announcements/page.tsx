import {redirect} from 'next/navigation';
import {requireMember} from '../../../lib/server/supabase';
import AnnouncementsWorkspace from '../../../components/announcements/workspace';
export const dynamic='force-dynamic';
export const metadata={title:'Announcements · LV Zion',robots:{index:false,follow:false}};
export default async function Page(){
 try{await requireMember();}catch{redirect('/sign-in');}
 return <AnnouncementsWorkspace/>;
}
