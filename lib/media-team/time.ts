const parts = new Intl.DateTimeFormat('en-CA', {
 timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit',
 hour:'2-digit',minute:'2-digit',hourCycle:'h23',
});
const label = (year:boolean)=>new Intl.DateTimeFormat('en-US', {
 timeZone:'America/Los_Angeles',weekday:'short',month:'short',day:'numeric',...(year?{year:'numeric'}:{}),
 hour:'numeric',minute:'2-digit',
} as const);
const thisYear=label(false),otherYear=label(true);
export function pacificInput(value:string){
 const p=Object.fromEntries(parts.formatToParts(new Date(value)).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
/** Las Vegas time, with the year only when it is not the current one. */
export function pacificDisplay(value:string,now=new Date()){
 const sameYear=pacificInput(value).slice(0,4)===pacificInput(now.toISOString()).slice(0,4);
 return (sameYear?thisYear:otherYear).format(new Date(value));
}
export function fromPacific(value:string){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;
 const utc=Date.parse(value+'Z');
 if(!Number.isFinite(utc))return null;
 const matched=[7,8].map(hours=>new Date(utc+hours*3_600_000).toISOString())
  .filter(candidate=>pacificInput(candidate)===value);
 // Reject spring gaps and fall overlaps; a coordinator can choose an unambiguous time.
 return matched.length===1?matched[0]:null;
}
export function dueThisWeek(value:string,now=new Date()){
 const today=pacificInput(now.toISOString()).slice(0,10);
 const base=new Date(today+'T00:00Z');
 base.setUTCDate(base.getUTCDate()-((base.getUTCDay()+6)%7));
 const start=base.toISOString().slice(0,10);
 base.setUTCDate(base.getUTCDate()+7);
 const end=base.toISOString().slice(0,10);
 const day=pacificInput(value).slice(0,10);
 return day>=start&&day<end;
}
