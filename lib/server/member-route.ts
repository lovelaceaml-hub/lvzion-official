import 'server-only';
import {reply} from './http';
export {memberClient} from './supabase';

/** The reply every member route gives a signed-out or unauthorized caller. */
export const signInRequired=()=>reply({code:'SIGN_IN',error:'An active, authorized member sign-in is required.'},401);
