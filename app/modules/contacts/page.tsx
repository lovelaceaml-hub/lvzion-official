import {notFound,redirect} from 'next/navigation';
import {requireMember} from '../../../lib/server/supabase';
import {contactsReleaseEnabled} from '../../../lib/server/contacts';
import ContactsLiveWorkspace from '../../../components/contacts/live-workspace';
import {signInTo} from '../../../lib/sign-in-return';
export const dynamic='force-dynamic';
export const metadata={title:'Contacts | LV Zion Official',robots:{index:false,follow:false}};
export default async function Page(){
 try{await requireMember();}catch{redirect(signInTo('contacts'));}
 if(!contactsReleaseEnabled())notFound();
 return <ContactsLiveWorkspace/>;
}
