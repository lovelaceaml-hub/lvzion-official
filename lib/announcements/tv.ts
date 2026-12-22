import 'server-only';
import {authAdminClient} from '../server/supabase';
import {toFeed,type Feed} from './contract';

/**
 * The church TV's announcements (plan decision an-d04): current notices for everyone that a manager marked
 * "Show on the church TV", pinned first, in the same shape as the public widget feed. Server only: there is
 * deliberately no public route for this list, because a TV notice need not be public. Church Display reads it
 * on the server when it builds the TV's slides.
 */
export async function tvAnnouncements():Promise<Feed>{
 const {data,error}=await authAdminClient().rpc('tv_announcements');
 if(error)throw error;
 return toFeed(data);
}
