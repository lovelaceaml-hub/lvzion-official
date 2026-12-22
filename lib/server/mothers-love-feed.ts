import 'server-only';
import type {DisplayMothersLove} from '../continuous-display/live-contract';
import {tvLatest} from '../mothers-love/server';

// A failed native read must leave Church Display available without a welcome cue.
export async function latestMothersLove():Promise<DisplayMothersLove|null>{
 try{return await tvLatest();}catch{return null;}
}
