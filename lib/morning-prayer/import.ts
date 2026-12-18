// Reads the yearly Morning Prayer schedule and PWP files (CSV saved from the church's sheets) into
// rows the server reviews. Same columns and date formats as the old Morning Prayer Gathering sheets.
// Nothing here writes: the manager reviews the server's preview, then saves it in parts.

export type ImportHost={kind:'name';name:string}|{kind:'open'}|{kind:'app_day'};
export type ScheduleRow={date:string;host:ImportHost;eventLabel:string;readingRef:string;readingTitle:string;readingUrl:string};
export type PwpWeek={key:string;startsOn:string;endsOn:string;body:{title:string;summary:string;items:string[];sourceLabel:string}};
export type Parsed<T>={rows:T[];problems:string[]};

/** Most dates the server takes in one save. */
export const IMPORT_PART=62;
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const norm=(value:unknown)=>String(value??'').replace(/\s+/g,' ').trim();

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside quotes. Throws on a broken quote. */
export function parseCsv(text:string):string[][]{
 const src=text.replace(/^\uFEFF/,''),rows:string[][]=[];
 if(/^\s*</.test(src))throw new Error('This is a web page, not a CSV file.');
 let row:string[]=[],field='',quoted=false,i=0;
 while(i<src.length){
  const c=src[i];
  if(quoted){
   if(c==='"'){if(src[i+1]==='"'){field+='"';i+=2;continue;}quoted=false;i++;continue;}
   field+=c;i++;continue;
  }
  if(c==='"'){if(field!=='')throw new Error('A quote appears in the middle of a field on line '+(rows.length+1)+'.');quoted=true;i++;continue;}
  if(c===','){row.push(field);field='';i++;continue;}
  if(c==='\r'||c==='\n'){row.push(field);rows.push(row);row=[];field='';i+=c==='\r'&&src[i+1]==='\n'?2:1;continue;}
  field+=c;i++;
 }
 if(quoted)throw new Error('A quoted field is not closed.');
 if(field!==''||row.length){row.push(field);rows.push(row);}
 return rows.filter(r=>r.some(x=>x.trim()!==''));
}

/** "2026-01-05", "1/5/2026" or "Mon, Jan 05, 2026" to YYYY-MM-DD; '' when it is not a real day. */
export function parseSheetDate(value:string){
 const s=norm(value);let y:number,m:number,d:number,match;
 if((match=/^(\d{4})-(\d{2})-(\d{2})/.exec(s)))[y,m,d]=[+match[1],+match[2],+match[3]];
 else if((match=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)))[y,m,d]=[+match[3],+match[1],+match[2]];
 else if((match=/^(?:[A-Za-z]{3},\s*)?([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s))&&MONTHS.includes(match[1].toLowerCase()))
  [y,m,d]=[+match[3],MONTHS.indexOf(match[1].toLowerCase())+1,+match[2]];
 else return '';
 const date=new Date(Date.UTC(y,m-1,d));
 return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d?date.toISOString().slice(0,10):'';
}

const column=(head:string[],names:string[])=>{const lower=head.map(x=>norm(x).toLowerCase());for(const n of names){const i=lower.indexOf(n);if(i>=0)return i;}return -1;};
const cell=(row:string[],i:number)=>i>=0&&i<row.length?norm(row[i]):'';
/** A reading link the server will accept: https on watv.org or a subdomain. Anything else is left out. */
export function readingLink(value:string){
 try{const u=new URL(value);return u.protocol==='https:'&&/(^|[.])watv[.]org$/.test(u.hostname)&&!u.username&&!u.password&&!u.port&&value.length<=300?value:'';}
 catch{return '';}
}
const weekday=(date:string)=>{const d=new Date(date+'T12:00:00Z').getUTCDay();return d>0&&d<6;};

/** The Schedule sheet: Date, Host, Event, Daily Reading, Chapter Link, Chapter Title. */
export function parseSchedule(text:string):Parsed<ScheduleRow>{
 const rows=parseCsv(text),head=rows[0]||[],problems:string[]=[];
 const ci={date:column(head,['date']),host:column(head,['host']),event:column(head,['event']),
  reading:column(head,['daily reading','reading']),url:column(head,['chapter link','link']),title:column(head,['chapter title','title'])};
 if(ci.date<0||ci.host<0)throw new Error('The schedule file needs Date and Host columns.');
 const byDate=new Map<string,ScheduleRow>();
 rows.slice(1).forEach((r,index)=>{
  const raw=cell(r,ci.date),date=parseSheetDate(raw),line=index+2;
  if(!date){if(raw)problems.push('Line '+line+': "'+raw+'" is not a date, so it was left out.');return;}
  const host=cell(r,ci.host),event=cell(r,ci.event).slice(0,80);
  if(!host&&!(weekday(date)&&event))return;
  if(byDate.has(date))problems.push('Line '+line+': '+date+' appears twice; the last one is used.');
  const urlText=cell(r,ci.url),url=readingLink(urlText);
  if(urlText&&!url&&/^https?:/i.test(urlText))problems.push('Line '+line+': the reading link is not a watv.org page, so it was left out.');
  const upper=host.toUpperCase();
  byDate.set(date,{date,eventLabel:event,readingRef:cell(r,ci.reading).slice(0,120),readingTitle:cell(r,ci.title).slice(0,120),readingUrl:url,
   host:upper==='PRAY DAILY APP'?{kind:'app_day'}:upper==='VOLUNTEER'||!host?{kind:'open'}:{kind:'name',name:host.slice(0,60)}});
 });
 return {rows:[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)),problems};
}

/**
 * The PWP sheet: one row per day with Month, Week ("1W" to "5W"), Date and the weekly and monthly
 * activities. Days group into weeks. A week near a year end belongs to the card's month, so a
 * December 29 day on January's card files under next year.
 */
export function parsePwp(text:string,sourceLabel='Monthly PWP card'):Parsed<PwpWeek>{
 const rows=parseCsv(text),head=rows[0]||[],problems:string[]=[];
 const ci={month:column(head,['month']),week:column(head,['week']),date:column(head,['date']),
  w1:column(head,['weekly pwp #1']),w2:column(head,['weekly pwp #2']),theme:column(head,['monthly pwp #1']),
  quote:column(head,['monthly pwp #2']),activity:column(head,['monthly pwp #3'])};
 if(ci.month<0||ci.week<0||ci.date<0)throw new Error('The PWP file needs Month, Week and Date columns.');
 type Acc={key:string;startsOn:string;endsOn:string;w1:string;w2:string;theme:string;quote:string;activity:string};
 const weeks=new Map<string,Acc>();
 for(const r of rows.slice(1)){
  const date=parseSheetDate(cell(r,ci.date)),month=Number(cell(r,ci.month)),week=/^([1-5])\s*w?$/i.exec(cell(r,ci.week));
  if(!date||!week||!Number.isInteger(month)||month<1||month>12)continue;
  let year=Number(date.slice(0,4));const dateMonth=Number(date.slice(5,7));
  if(month-dateMonth>6)year--;else if(dateMonth-month>6)year++;
  const key='pwp-'+year+'-'+String(month).padStart(2,'0')+'-week-'+week[1];
  const w=weeks.get(key)||{key,startsOn:date,endsOn:date,w1:'',w2:'',theme:'',quote:'',activity:''};
  if(date<w.startsOn)w.startsOn=date;if(date>w.endsOn)w.endsOn=date;
  w.w1||=cell(r,ci.w1);w.w2||=cell(r,ci.w2);w.theme||=cell(r,ci.theme);w.quote||=cell(r,ci.quote);w.activity||=cell(r,ci.activity);
  weeks.set(key,w);
 }
 const out:PwpWeek[]=[];
 for(const w of [...weeks.values()].sort((a,b)=>a.key.localeCompare(b.key))){
  const label=w.key.replace(/^pwp-(\d{4})-(\d{2})-week-(\d)$/,'$1-$2 week $3');
  const span=(Date.parse(w.endsOn)-Date.parse(w.startsOn))/86400000;
  const missing=[!w.theme&&'theme',!w.quote&&'quote',!w.w1&&'weekly activity 1',!w.w2&&'weekly activity 2',!w.activity&&'monthly activity'].filter(Boolean);
  if(missing.length){problems.push('PWP '+label+' was left out: no '+missing.join(', ')+'.');continue;}
  if(span>13){problems.push('PWP '+label+' was left out: its days cover more than two weeks.');continue;}
  const body={title:w.theme.slice(0,100),summary:w.quote.slice(0,400),items:[w.w1,w.w2,w.activity].map(x=>x.slice(0,240)),sourceLabel};
  if(/(https?:\/\/|www[.]|@|passcode|password|access_token|<[a-z!/])/i.test(JSON.stringify(body))){problems.push('PWP '+label+' was left out: it holds a web or email address.');continue;}
  out.push({key:w.key,startsOn:w.startsOn,endsOn:w.endsOn,body});
 }
 return {rows:out,problems};
}

/** Splits rows into the parts the server saves one at a time. */
export const parts=<T,>(rows:T[],size=IMPORT_PART)=>Array.from({length:Math.ceil(rows.length/size)},(_,i)=>rows.slice(i*size,i*size+size));
