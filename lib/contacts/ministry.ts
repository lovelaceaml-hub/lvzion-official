/** Pure helpers for the Bible study half of Contacts: counters, lessons, history lines and quiet days.
 * Rebuilt from the Bible Study Contact Tracker's rules (src/lib/logic.ts) with its quirks fixed:
 * the next lesson is the lowest one not yet studied, a course is complete only when every lesson is done,
 * and scheduling or stage changes never count as contact (the database works out quiet days). */
import {courseByKey,courses} from './courses.ts';
import type {CourseKey} from './courses.ts';
import type {Activity,ActivityKind,LessonRef,Outcome,StudyMode} from './server-contract.ts';

export type Counters={calls:number;noAnswer:number;texts:number;noReply:number;calledBack:number;textedBack:number;studiesInPerson:number;studiesVirtual:number;met:number;church:number};
/** The ten counters on a contact, from its (not removed) activity log. */
export function counters(activities:readonly Pick<Activity,'kind'|'outcome'|'mode'>[]):Counters{
 const c:Counters={calls:0,noAnswer:0,texts:0,noReply:0,calledBack:0,textedBack:0,studiesInPerson:0,studiesVirtual:0,met:0,church:0};
 for(const a of activities){
  if(a.kind==='call'){if(a.outcome==='they_called')c.calledBack++;else{c.calls++;if(a.outcome==='no_answer')c.noAnswer++;}}
  else if(a.kind==='text'){if(a.outcome==='they_texted')c.textedBack++;else{c.texts++;if(a.outcome==='no_reply')c.noReply++;}}
  else if(a.kind==='study'){if(a.mode==='virtual')c.studiesVirtual++;else c.studiesInPerson++;}
  else if(a.kind==='visit')c.met++;
  else if(a.kind==='church')c.church++;
 }
 return c;
}
export const counterLabels:readonly [keyof Counters,string][]=[
 ['calls','Calls'],['noAnswer','No answer'],['texts','Texts'],['noReply','No reply'],['calledBack','Called back'],
 ['textedBack','Texted back'],['studiesInPerson','Studies in person'],['studiesVirtual','Studies online'],['met','Met in person'],['church','Came to church']];

export type CourseProgress={key:CourseKey;name:string;short:string;total:number;done:number;next:number|null;complete:boolean;nextTitle:string|null};
/** Progress in one course from the lessons studied. next is the lowest lesson not yet studied. */
export function courseProgress(key:CourseKey,done:readonly number[]=[]):CourseProgress{
 const course=courseByKey(key);if(!course)throw new Error('Unknown course');
 const total=course.lessons.length,set=new Set(done.filter(n=>Number.isInteger(n)&&n>=1&&n<=total));
 let next:number|null=null;for(let n=1;n<=total;n++)if(!set.has(n)){next=n;break;}
 return {key,name:course.name,short:course.short,total,done:set.size,next,complete:next===null,nextTitle:next===null?null:course.lessons[next-1]};
}
/** Courses with any progress, in course order. */
export function startedCourses(progress:Partial<Record<CourseKey,readonly number[]>>):CourseProgress[]{
 return courses.filter(c=>(progress[c.key]?.length??0)>0).map(c=>courseProgress(c.key,progress[c.key]));
}
/** "EA 3/50 · SM 1/20", or "Not started". */
export function progressLine(progress:Partial<Record<CourseKey,readonly number[]>>):string{
 const started=startedCourses(progress);
 return started.length?started.map(p=>`${p.short} ${p.done}/${p.total}`).join(' · '):'Not started';
}
/** "EA 4 The Savior of Each Age and the New Name" for one lesson, "EA 4, 5 + SM 2" for several. */
export function lessonsLabel(lessons:readonly LessonRef[]):string{
 if(!lessons.length)return '';
 const byCourse=new Map<CourseKey,number[]>();
 for(const l of lessons){const list=byCourse.get(l.course)??[];list.push(l.lesson);byCourse.set(l.course,list);}
 return [...byCourse].map(([key,nums])=>{
  const course=courseByKey(key);const sorted=[...nums].sort((a,b)=>a-b);
  const label=(course?.short??key.toUpperCase())+' '+sorted.join(', ');
  return lessons.length===1&&course?label+' '+course.lessons[sorted[0]-1]:label;
 }).join(' + ');
}
/** Parses "3, 4,5" or "3-5" into lesson numbers within a course; null when invalid. */
export function parseLessonInput(key:CourseKey,input:string):number[]|null{
 const course=courseByKey(key);if(!course)return null;
 const out=new Set<number>();
 for(const part of input.split(',').map(s=>s.trim()).filter(Boolean)){
  const range=/^(\d{1,3})\s*-\s*(\d{1,3})$/.exec(part);
  if(range){const a=Number(range[1]),b=Number(range[2]);if(a>b||b-a>9)return null;for(let n=a;n<=b;n++)out.add(n);}
  else if(/^\d{1,3}$/.test(part))out.add(Number(part));else return null;
 }
 const list=[...out].sort((a,b)=>a-b);
 if(!list.length||list.length>10||list.some(n=>n<1||n>course.lessons.length))return null;
 return list;
}

const outcomeWords:Record<Outcome,string>={answered:'answered',no_answer:'no answer',they_called:'they called',replied:'they replied',no_reply:'no reply',they_texted:'they texted'};
const modeWords:Record<StudyMode,string>={in_person:'in person',virtual:'online'};
/** One history line, from the reader's point of view ("You" for their own entries). */
export function activityLine(a:Pick<Activity,'kind'|'outcome'|'mode'|'lessons'|'author'|'authorName'>,contactName:string,me:string):string{
 const who=a.author===me?'You':a.authorName;
 switch(a.kind){
  case 'call':return a.outcome==='they_called'?`${contactName} called`:`${who} called: ${outcomeWords[a.outcome??'answered']}`;
  case 'text':return a.outcome==='they_texted'?`${contactName} texted`:`${who} texted: ${outcomeWords[a.outcome??'replied']}`;
  case 'study':{const lessons=lessonsLabel(a.lessons);return `${who} studied${lessons?' '+lessons:''} (${modeWords[a.mode??'in_person']})`;}
  case 'visit':return `${who} met them in person`;
  case 'church':return `${contactName} came to church`;
 }
}
export const activityNames:Record<ActivityKind,string>={call:'Called',text:'Texted',study:'Studied',visit:'Met in person',church:'Came to church'};
/** "Today", "1 day", "12 days". */
export const quietLabel=(days:number)=>days<=0?'Today':days===1?'1 day':`${days} days`;
/** tel: and sms: links open the member's own phone app; lvz.app never calls or messages anyone. */
export function phoneHref(kind:'tel'|'sms',phone:string|null):string|null{
 if(!phone)return null;const digits=phone.replace(/[^\d+]/g,'');
 return digits.replace(/\D/g,'').length>=3?`${kind}:${digits}`:null;
}
