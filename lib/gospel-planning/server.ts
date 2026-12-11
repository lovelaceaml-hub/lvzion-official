import 'server-only';
import {reply} from '../server/http';
export {memberClient} from '../server/supabase';

export const signInRequired=()=>reply({code:'SIGN_IN',error:'An active, authorized member sign-in is required.'},401);
