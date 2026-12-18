/**
 * Fictional sample content for the Home concept preview (/experience-preview) only. The live Home never imports this
 * file, so none of it ships with the member app (plan hm-p01). Preview pages redirect to sign-in in production.
 */
import {addCalendarDays} from './member-experience.ts';
import type {MemberActivity,ModuleEntry} from './member-experience.ts';

export function activitiesForPreview(today:string):MemberActivity[]{
 return [
  {id:'fictional-01',title:'Example Activity 01',date:today,startTime:'09:00',endTime:'10:00',context:'Personal schedule concept',location:'Sample location',source:'fictional'},
  {id:'fictional-02',title:'Example Activity 02',date:addCalendarDays(today,1),startTime:'17:30',endTime:'18:30',context:'Group activity concept',location:'Sample location',source:'fictional'},
  {id:'fictional-03',title:'Example Activity 03',date:addCalendarDays(today,3),startTime:'15:00',endTime:'16:00',context:'Department activity concept',source:'fictional'},
  {id:'fictional-04',title:'Example Activity 04',date:addCalendarDays(today,6),startTime:'18:00',endTime:'19:00',context:'Future approved module concept',source:'fictional'}
 ];
}
export function conceptModules():ModuleEntry[]{
 return [
  {id:'concept-a',name:'Example Module A',shortName:'A',description:'Navigation and favorites interaction only. Not an official application.',accent:'#52718c',status:'fictional-concept'},
  {id:'concept-b',name:'Example Module B',shortName:'B',description:'Concept landing page. No connected data or actions.',accent:'#957344',status:'fictional-concept'},
  {id:'concept-c',name:'Example Module C',shortName:'C',description:'Concept landing page. Not approved for launch.',accent:'#5f8174',status:'fictional-concept'},
  {id:'concept-d',name:'Example Module D',shortName:'D',description:'Concept landing page. No church records or assignments.',accent:'#9d7481',status:'fictional-concept'}
 ];
}
/** What the preview hands to MemberHome. */
export type SampleHome={activities:(today:string)=>MemberActivity[];modules:ModuleEntry[];favorites:string[]};
export const SAMPLE_HOME:SampleHome={activities:activitiesForPreview,modules:conceptModules(),favorites:['concept-a','concept-b']};
