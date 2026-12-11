import 'server-only';
import {reply} from '../server/http';
export {memberClient} from '../server/supabase';

export const SIGN_IN_REQUIRED='Authorized sign-in required.';
export const MANAGER_REQUIRED='Reservation-manager access required.';
export const signInRequired=()=>reply({error:SIGN_IN_REQUIRED},401);
