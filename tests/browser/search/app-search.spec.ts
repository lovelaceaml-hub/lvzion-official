// Header search over the whole app: apps and chats from the drawer, then what /api/search may show this member.
// Answered with fictional results; who may find what is proven in tests/search/app-search-database.test.ts.
import {expect,test,type Page} from '@playwright/test';
import {openStudyRoute} from '../study-route-fixture';
import {openWorship} from '../worship-route-fixture';
import {openMyWeek} from '../my-week-fixture';

const id=(n:number)=>'70000000-0000-4000-8000-'+String(n).padStart(12,'0');
const none={people:[],announcements:[],posts:[],services:[],songs:[]};
const full={
 people:[{id:id(1),name:'Fictional Harper',group:'Group A',managed:false}],
 announcements:[{id:id(3),title:'Harper picnic in the park',line:'Saturday after the third service',at:'2026-12-20T18:00:00Z'}],
 posts:[{id:id(4),spaceId:id(5),parentId:null,line:'Harper is bringing the chairs and the long table for everyone who comes early',who:'Fictional One',kind:'group',space:'Group A',at:'2026-12-20T18:00:00Z'}],
 services:[{id:id(7),title:'Sabbath Day',period:'Morning',at:'2026-12-26T17:00:00Z'}],
 songs:Array.from({length:9},(_,i)=>({id:id(20+i),title:'Made Up Song '+i,code:'NS '+i})),
};
async function drawer(page:Page,answer:(q:string)=>unknown){
 const asked:string[]=[];
 await page.route('**/api/search',async r=>{const q=(r.request().postDataJSON() as {q:string}).q;asked.push(q);const a=answer(q);await r.fulfill(a?{json:a}:{status:503,json:{error:'no'}});});
 await openStudyRoute(page,{nowMinute:855});
 await page.getByRole('banner',{name:'Application header'}).getByRole('button',{name:/Search/}).click();
 const menu=page.getByRole('dialog',{name:'Menu'});
 return{asked,menu,field:menu.getByRole('searchbox',{name:'Search the app'})};
}

for(const [name,size,scheme] of [['phone',{width:390,height:844},'light'],['small',{width:320,height:640},'dark'],['duo',{width:890,height:640},'light']] as const)
 test(`results are grouped by kind and open in place: ${name}`,async({page})=>{
  await page.setViewportSize(size);await page.emulateMedia({colorScheme:scheme});
  const {asked,menu,field}=await drawer(page,()=>full);
  await expect(field).toBeFocused();
  await field.pressSequentially('harper',{delay:20});
  const results=menu.getByRole('navigation',{name:'Search results'});
  await expect(results.getByRole('link',{name:/Fictional Harper/})).toHaveAttribute('href','/members/manage?tab=people#person-'+id(1));
  await expect(results.getByRole('heading',{level:2})).toHaveText(['People','Announcements','Talk','Services','Songs']);
  await expect(results.getByRole('link',{name:/bringing the chairs/})).toHaveAttribute('href','/talk/'+id(5)+'#m-'+id(4));
  await expect(results.getByText('More match. Add a word to narrow it down.')).toHaveCount(1);
  await expect(results.getByRole('link',{name:/Made Up Song/})).toHaveCount(8);
  // Typing sends the finished words once, not every letter.
  expect(asked).toEqual(['harper']);
  expect(await results.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  expect(await results.getByRole('link').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().height>=44))).toBe(true);
  if(process.env.LVZ_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.LVZ_SCREENSHOT_DIR}/search-${name}.png`});
  await field.fill('');
  await expect(menu.getByRole('navigation',{name:'Apps and recent chats'})).toBeVisible();
  await expect(menu.getByText('Fictional Harper')).toHaveCount(0);
 });

test('one line says when nothing matches or the search failed',async({page})=>{
 const {asked,menu,field}=await drawer(page,q=>q==='zzz'?none:null);
 await field.fill('z');await page.waitForTimeout(500);expect(asked).toEqual([]);
 await field.fill('zzz');await expect(menu.getByRole('status')).toHaveText('Nothing found.');
 await field.fill('zzzz');await expect(menu.getByRole('status')).toHaveText('Only apps and chats could be searched. Try again.');
});

test('a song found opens in the Presider song book',async({page})=>{
 await openWorship(page,'manager');
 await page.goto('/worship-duty-preview?goto=songs&song=NS%203');
 await expect(page.getByRole('heading',{name:'Presider',level:1})).toBeVisible();
 await expect(page.getByRole('searchbox',{name:'Find a song'})).toHaveValue('NS 3');
 await expect(page).toHaveURL('/worship-duty-preview');
});

test('a person found opens the group list with that name',async({page})=>{
 await openMyWeek(page,{actor:103,path:'/members/manage?tab=people',waitForWeek:false});
 const card=page.getByRole('searchbox').first();await expect(card).toBeVisible();
 const person=await page.evaluate(async()=>((await(await fetch('/api/members')).json()) as {directory:{id:string;name:string}[]}).directory[0]);
 await page.evaluate(h=>{window.location.hash=h;},'person-'+person.id);
 await expect(card).toHaveValue(person.name);
 await expect(page).toHaveURL('/members/manage?tab=people');
});
