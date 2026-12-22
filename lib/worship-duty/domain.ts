// Default duty catalog (9 departments, 31 duties) and service policies. The owner can edit the catalog in
// lvz.app; PostgreSQL (worship_catalog) is authoritative and screens read it from there.
export const CATALOG = [
 {id:'presider',label:'Presider',department:'Worship'},
 {id:'opening_prayer',label:'Opening Prayer',department:'Worship'},
 {id:'thanks_prayer',label:'Thanks Prayer',department:'Worship'},
 {id:'closing_prayer',label:'Closing Prayer',department:'Worship'},
 {id:'usher_door',label:'Usher Door',department:'Usher Sisters'},
 {id:'usher_front',label:'Usher Front',department:'Usher Sisters'},
 {id:'usher_back',label:'Usher Back',department:'Usher Sisters'},
 {id:'usher_1',label:'Usher #1',department:'Usher Brothers'},
 {id:'usher_2',label:'Usher #2',department:'Usher Brothers'},
 {id:'lobby_security',label:'Lobby Security',department:'Usher Brothers'},
 {id:'lobby_1',label:'Lobby Desk #1',department:'Lobby'},
 {id:'lobby_2',label:'Lobby Desk #2',department:'Lobby'},
 {id:'translation_1',label:'Translation #1',department:'Translation'},
 {id:'translation_2',label:'Translation #2',department:'Translation'},
 {id:'media_1',label:'Media Booth #1',department:'Media'},
 {id:'media_2',label:'Media Booth #2',department:'Media'},
 {id:'parking_1',label:'Parking #1',department:'Parking Lot'},
 {id:'parking_2',label:'Parking #2',department:'Parking Lot'},
 {id:'parking_3',label:'Parking #3',department:'Parking Lot'},
 {id:'parking_4',label:'Parking #4',department:'Parking Lot'},
 {id:'parking_5',label:'Parking #5',department:'Parking Lot'},
 {id:'offering_1',label:'Offering #1',department:'Offering'},
 {id:'offering_2',label:'Offering #2',department:'Offering'},
 {id:'offering_3',label:'Offering #3',department:'Offering'},
 {id:'offering_4',label:'Offering #4',department:'Offering'},
 {id:'offering_5',label:'Offering #5',department:'Offering'},
 {id:'offering_6',label:'Offering #6',department:'Offering'},
 {id:'teacher_small_1',label:'Small Sanctuary #1',department:"Children's Teachers"},
 {id:'teacher_small_2',label:'Small Sanctuary #2',department:"Children's Teachers"},
 {id:'teacher_main_1',label:'Main Sanctuary #1',department:"Children's Teachers"},
 {id:'teacher_main_2',label:'Main Sanctuary #2',department:"Children's Teachers"}
] as const;
/** Stored names from the old duty app and the Sheet, mapped to today's duty (the database keeps the full table). */
export const OLD_NAMES:Readonly<Record<string,Duty>>={'Sermon':'opening_prayer','Prayer of Thanks':'thanks_prayer'};
export type Duty = typeof CATALOG[number]['id'];
export type Department = typeof CATALOG[number]['department'];
export const PERIODS = ['Early Morning','Morning','Afternoon','Evening','Commemoration'] as const;
export type Period = typeof PERIODS[number];
export const DUTY_IDS:readonly Duty[] = CATALOG.map(x=>x.id);
export const DEPARTMENTS:Department[] = [...new Set(CATALOG.map(x=>x.department))];
export const PRAYERS:readonly Duty[] = ['thanks_prayer','closing_prayer'];
export const USHERS:readonly Duty[] = ['usher_door','usher_front','usher_back','usher_1','usher_2'];
export const TEACHERS:readonly Duty[] = ['teacher_small_1','teacher_small_2','teacher_main_1','teacher_main_2'];
// An owner-added duty is not in the built-in list: the workspace sends the catalog (learnDuties), so it shows with its
// own name and department; before that, its key as words.
const LEARNED=new Map<string,{id:Duty;label:string;department:Department}>();
export function learnDuties(list:readonly {id:string;label:string;department:string}[]){
 for(const d of list)if(!CATALOG.some(x=>x.id===d.id))LEARNED.set(d.id,{id:d.id as Duty,label:d.label,department:d.department as Department});
}
/** The built-in departments, then any the owner added that a known duty belongs to. */
export const allDepartments=():Department[]=>[...new Set([...DEPARTMENTS,...[...LEARNED.values()].map(d=>d.department)])];
const meta = (id:Duty)=>CATALOG.find(x=>x.id===id)??LEARNED.get(id)??{id,label:String(id).replace(/_/g,' ').replace(/^./,c=>c.toUpperCase()),department:'Other' as Department};
export const dutyLabel = (id:Duty)=>roleLabel(id,meta(id).label);
export const departmentOf = (id:Duty)=>meta(id).department;
const clean = (s:string)=>s.trim().replace(/\s+/g,' ').toLowerCase();
export const pairKey = (a:Duty,b:Duty)=>[a,b].sort().join('|');
// The saved department key is also used for eligibility, planning and imports.
// A Guidance Teacher sits with the children during worship.
export const guidanceDepartment="Children's Teachers";
export const departmentLabel=(key:string)=>key===guidanceDepartment?'Guidance Teachers':key;
export const guidanceRole='Sit with the children during worship.';
export const isGuidanceDuty=(id:string)=>TEACHERS.some(d=>d===id);
export const roleLabel=(id:string,slot:string)=>isGuidanceDuty(id)?'Guidance Teacher · '+slot:slot;
/** Normally one duty per service; a prayer or a Children's Teachers place may pair with one usher duty. Opening Prayer never pairs. */
export function allowedTogether(duties:readonly Duty[],approvedPairs:readonly string[]=[]):boolean {
 if(duties.some(d=>!CATALOG.some(x=>x.id===d))||new Set(duties).size!==duties.length||duties.length>2)return false;
 if(duties.length<2)return true;
 if(duties.includes('opening_prayer'))return false;
 const [a,b]=duties;
 const companion=(x:Duty)=>PRAYERS.includes(x)||TEACHERS.includes(x);
 return (companion(a)&&USHERS.includes(b))||(companion(b)&&USHERS.includes(a))||approvedPairs.includes(pairKey(a,b));
}
export function hasChoir(worship:string):boolean {return ['sabbath day','third day'].includes(clean(worship));}
export function hasThanks(s:{worship:string;period:string}):boolean {
 const w=clean(s.worship)||'sabbath day';
 return clean(s.period)==='morning'&&(w==='sabbath day'||!['sabbath day','third day','prayer week','preaching week'].includes(w));
}
/** Thanks Prayer and Closing Prayer only exist for some services; every other catalog duty always applies. */
export function hasDuty(s:{worship:string;period:string},d:Duty):boolean {
 if(d==='thanks_prayer')return hasThanks(s);
 if(d==='closing_prayer')return hasChoir(s.worship||'Sabbath Day');
 return CATALOG.some(x=>x.id===d);
}
