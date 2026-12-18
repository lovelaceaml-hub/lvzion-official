import {redirect} from 'next/navigation';
import {requireMember} from '../../../lib/server/supabase';
import MothersLoveMember from '../../../components/mothers-love/member';
import {signInTo} from '../../../lib/sign-in-return';
import '../../../components/mothers-love/mothers-love.css';
export const dynamic='force-dynamic';
export const metadata={title:'Mother\'s Love · LV Zion',robots:{index:false,follow:false}};
export default async function Page(){
 try{await requireMember();}catch{redirect(signInTo('mothers-love'));}
 return <MothersLoveMember/>;
}
