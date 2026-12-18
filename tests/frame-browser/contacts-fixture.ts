// Fictional Contacts API for the isolated browser harness (scripts/test-app-frame-browser.mjs). It answers with the
// shapes the real /api/contacts routes send after projection. No real person, phone or note is used.
import type {Page,Route} from '@playwright/test';
export const ME='33333333-3333-4333-8333-000000000001',PARTNER='33333333-3333-4333-8333-000000000002';
export const pid=(n:number)=>`22222222-2222-4222-8222-${String(n).padStart(12,'0')}`;
type Card=Record<string,unknown>&{id:string;name:string;version:number};
export function card(n:number,extra:Record<string,unknown>={}):Card{
 return {id:pid(n),version:1,name:`Example Person ${n}`,ownerId:ME,lifecycle:'active',preferred:'phone',doNotContact:false,archived:false,
  role:'owner',ownerName:null,phone:`555-01${String(n).padStart(2,'0')}`,quietDays:n,progress:{},sharedCount:0,next:null,...extra};
}
const filters=['open','new','active','paused','closed','archived','all','shared','quiet','dnc'];
export type ContactsFixture={people:Card[];commands:{operation:string;data:Record<string,string>;id:string;version:number;requestId:string}[];deny:boolean;failNext?:boolean;records:Map<string,Record<string,unknown>>};
export function recordOf(c:Card,extra:Record<string,unknown>={}){
 return {...c,metAt:null,metWith:null,metOn:null,createdAt:'2026-12-01T18:00:00.000Z',activityTotal:0,activities:[],notes:[],followUps:[],phoneChanges:[],shares:[],...extra};
}
export async function contactsApi(page:Page,people:Card[],options:{today?:Record<string,unknown>;studies?:Record<string,unknown>;members?:{id:string;name:string}[]}={}){
 const state:ContactsFixture={people,commands:[],deny:false,records:new Map()};
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));
 await page.route('**/api/members/experience',r=>r.fulfill({json:{modules:[],activities:[],notifications:[],favorites:[],favoriteVersion:0}}));
 const body=(r:Route)=>JSON.parse(r.request().postData()??'{}');
 const deny=(r:Route)=>r.fulfill({status:403,json:{error:'Denied'}});
 await page.route('**/api/contacts/list',r=>{
  if(state.deny)return deny(r);
  const {query,filter='open'}=body(r);const q=(query??'').toLowerCase();
  const visible=state.people.filter(p=>(!q||p.name.toLowerCase().includes(q))&&(filter==='all'||filter==='open'&&!p.archived&&p.lifecycle!=='closed'||filter==='shared'&&p.role==='shared'||filter==='quiet'&&Number(p.quietDays)>=7||p.lifecycle===filter));
  const counts=Object.fromEntries(filters.map(f=>[f,0]));counts.open=counts.all=state.people.length;counts.shared=state.people.filter(p=>p.role==='shared').length;counts.quiet=state.people.filter(p=>Number(p.quietDays)>=7).length;
  return r.fulfill({json:{memberId:ME,canCreate:true,quietSetting:7,counts,contacts:visible.slice(0,100),more:false}});
 });
 await page.route('**/api/contacts/today',r=>state.deny?deny(r):r.fulfill({json:{quietSetting:7,next:[],quiet:state.people.filter(p=>Number(p.quietDays)>=7).slice(0,30),week:{studies:2,reachOuts:5,visits:0,church:1},...options.today}}));
 await page.route('**/api/contacts/studies',r=>state.deny?deny(r):r.fulfill({json:{recent:[],progress:[],...options.studies}}));
 await page.route('**/api/contacts/record',r=>{
  if(state.deny)return deny(r);
  const {id}=body(r);const c=state.people.find(p=>p.id===id);
  return c?r.fulfill({json:state.records.get(id)??recordOf(c)}):deny(r);
 });
 await page.route('**/api/contacts/people',r=>r.fulfill({json:(options.members??[]).filter(m=>m.name.toLowerCase().includes(String(body(r).query).toLowerCase()))}));
 await page.route('**/api/contacts/settings',r=>r.fulfill({json:{quietDays:body(r).quietDays??7}}));
 await page.route('**/api/contacts/duplicates',r=>r.fulfill({json:[]}));
 await page.route('**/api/contacts/command',r=>{
  const c=body(r);state.commands.push(c);
  if(state.failNext){state.failNext=false;return r.fulfill({status:503,json:{error:'Try again'}});}
  const person=state.people.find(p=>p.id===c.id);
  if(c.operation==='create'){state.people.push(card(state.people.length+1,{id:c.id,name:c.data.name,quietDays:0}));}
  else if(person)person.version=Number(person.version)+1;
  return r.fulfill({json:{id:c.id,version:(person?.version as number)??1}});
 });
 return state;
}
