import {zone,validDate,vegasInstant,vegasToday} from '../las-vegas-time.ts';
export {validDate,vegasInstant,vegasToday} from '../las-vegas-time.ts';

export function scheduleCandidates(from:string,to:string,days:number[],starts:string,ends:string,kind:'gathering'|'app_day'|'cancelled',today=vegasToday()){
 if(!validDate(from)||!validDate(to)||!Array.isArray(days)||days.length===0||days.some(n=>!Number.isInteger(n)||n<0||n>6))throw new Error('Choose a valid date range and weekdays.');
 const a=Date.parse(from+'T12:00:00Z'),b=Date.parse(to+'T12:00:00Z');
 if(b<a||b-a>180*86400000||a<Date.parse(today+'T12:00:00Z')||b>Date.parse(today+'T12:00:00Z')+180*86400000)throw new Error('Dates must be future and within the next 180 days.');
 const result:{date:string;startsAt:string;endsAt:string;timezone:'America/Los_Angeles';kind:typeof kind}[]=[];
 const chosen=new Set(days);
 for(let t=a;t<=b;t+=86400000){
  const d=new Date(t);
  if(!chosen.has(d.getUTCDay()))continue;
  const date=d.toISOString().slice(0,10),start=vegasInstant(date,starts),end=vegasInstant(date,ends);
  if(Date.parse(end)<=Date.parse(start))throw new Error('End time must be after start time.');
  result.push({date,startsAt:start,endsAt:end,timezone:zone,kind});
 }
 if(!result.length||result.length>62)throw new Error('Choose between 1 and 62 dates.');
 return result;
}
