import {redirect} from 'next/navigation';

/**
 * Groups & Gospel Planning joined Our Group in the group merge (one app plan, build thread B1, 2026-12-18).
 * The old address stays so saved links and Home Screen shortcuts keep working: it opens Our Group at the
 * Gospel plan section (or Gospel roles for ?tab=manage). Preaching sessions are in the Preaching module.
 */
export default async function GospelPlanningMoved({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const tab=(await searchParams).tab;
 redirect('/modules/group-goals?section='+(tab==='manage'?'roles':'plan'));
}
