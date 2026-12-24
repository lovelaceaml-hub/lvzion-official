// The three layout ideas Anthony asked for on 2026-12-24: one worship service per page with dots on the right, the
// closed iPhone Duo's floating bar with Little under it, and Little's "Ask me" bubble. Fictional data only.
import {test,expect,type Page} from '@playwright/test';
import {boardFixture,sid} from './worship-fixture';
import {openWorship} from './worship-route-fixture';

const TEAMS:[string,[string,string][]][]=[
 ['Usher Sisters',[['usher_door','Usher Door'],['usher_front','Usher Front'],['usher_back','Usher Back']]],
 ['Usher Brothers',[['usher_1','Usher #1'],['usher_2','Usher #2']]],
];
type Shape={services:Record<string,unknown>[];from:string;to:string;[key:string]:unknown};
/** A full month of made-up services, whatever month is asked for: 2 on every fourth day. The third has a long roster. */
async function openMonth(page:Page){
 await openWorship(page,'white');
 await page.route(/\/api\/worship-duty\/board\?read=board/,route=>{
  const q=new URL(route.request().url()).searchParams,month=q.get('from')!.slice(0,7),other=Number(month.slice(5,7))*100;
  const board=boardFixture('white') as Shape;
  board.services=[2,6,10,14,18,22,26].flatMap((day,i)=>[['Morning','17:00','18:30'],['Evening','20:00','21:30']].map(([period,start,end],k)=>{
   const n=i*2+k,date=`${month}-${String(day).padStart(2,'0')}`;
   return{id:sid(other+n+1),churchServiceId:null,worship:i%2?'Third Day':'Sabbath Day',period,startsAt:`${date}T${start}:00.000Z`,endsAt:`${date}T${end}:00.000Z`,place:'Main Sanctuary',note:null,status:'published',version:1,canPlan:false,
    duties:TEAMS.flatMap(([department,duties])=>Array.from({length:n===2?3:1},()=>duties).flat().map(([dutyId])=>({dutyId,department,memberId:null,name:'Fictional Member '+'BCDE'[dutyId.length%4],isMine:n===1&&dutyId==='usher_door',version:1,askedOff:false,needsCover:false,canCover:false,offered:false,conflict:false})))};
  }));
  return route.fulfill({json:board});
 });
 await page.reload();
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Schedule',exact:true}).click();
 // Next month always starts at its first service, whatever today is.
 await page.getByRole('button',{name:'Next month'}).click();
 await expect(page.locator('.wdb-page')).toHaveCount(14);
 await expect.poll(()=>lit(page)).toBe(1);
}
const pager=(page:Page)=>page.getByRole('region',{name:'Services, one per page'});
const lit=(page:Page)=>page.locator('.wdb-dots li').evaluateAll(list=>list.findIndex(li=>li.hasAttribute('data-current'))+1);
const topPage=(page:Page)=>pager(page).evaluate(el=>[...el.querySelectorAll<HTMLElement>('.wdb-page')].findIndex(p=>Math.abs(p.offsetTop-el.scrollTop)<2)+1);
const sheep=(page:Page)=>page.locator('.wd-sheep-button');
const swipe=(page:Page,pages:number)=>pager(page).evaluate((el,n)=>el.scrollBy({top:el.clientHeight*n,behavior:'smooth'}),pages);
/** Leaves room for the bubble whatever font the machine has: the page's own controls cannot be tapped, so none is in its way. */
const roomForBubble=(page:Page)=>page.addStyleTag({content:'.app-frame-content :is(a,button){pointer-events:none}'});
const shot=async(page:Page,name:string)=>{if(process.env.LVZ_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.LVZ_SCREENSHOT_DIR}/pages-${name}.png`});};

for(const [name,width,height] of [['phone',390,844],['closed Duo',466,678],['open Duo',669,951],['open Duo sideways',951,669]] as const)
 test(`${name}: a swipe moves one whole service and the dots follow`,async({page})=>{
  await page.setViewportSize({width,height});
  await openMonth(page);
  await expect(page.locator('.wdb-dots li')).toHaveCount(14);
  // The services fill what is left of the screen. Only a six-week month beside them may need a little scrolling.
  const box=(await pager(page).boundingBox())!;expect(box.y+box.height).toBeLessThanOrEqual(height);
  if(width<951)expect(await page.evaluate(()=>document.documentElement.scrollHeight-innerHeight)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await shot(page,name.replaceAll(' ','-'));
  // Six tenths of a page is enough; the pager finishes the turn on the next service.
  await swipe(page,.6);
  await expect.poll(()=>topPage(page)).toBe(2);
  expect(await lit(page)).toBe(2);
  await expect(page.locator('.wdb-page').nth(1).getByText('You',{exact:true})).toBeInViewport();
  await expect(page.locator('.wdb-turn')).toContainText('2 of 14');
  await swipe(page,-.6);
  await expect.poll(()=>topPage(page)).toBe(1);
 });

test('a service taller than the screen can be read to its end before the next one',async({page})=>{
 await page.setViewportSize({width:390,height:640});
 await openMonth(page);
 const third=page.locator('.wdb-page').nth(2),away=third.getByRole('button',{name:/^I'm away on/});
 await pager(page).evaluate(el=>el.scrollTo({top:el.querySelectorAll<HTMLElement>('.wdb-page')[2].offsetTop,behavior:'instant'}));
 await expect.poll(()=>lit(page)).toBe(3);
 expect((await third.boundingBox())!.height).toBeGreaterThan((await pager(page).boundingBox())!.height);
 await away.scrollIntoViewIfNeeded();await page.waitForTimeout(600);
 await expect(away).toBeInViewport();
 expect(await lit(page)).toBe(3);
});

test('the calendar button opens the month, and a chosen day comes back as its page',async({page})=>{
 await openMonth(page);
 await expect(page.locator('.wdb-grid')).toHaveCount(0);
 await page.getByRole('button',{name:'Month calendar'}).click();
 await page.locator('.wdb-cell:not([disabled])').filter({hasText:/^14$/}).click();
 await expect(page.locator('.wdb-dayp .wdb-service')).toHaveCount(2);
 await page.getByRole('button',{name:'Month calendar'}).click();
 await expect.poll(()=>topPage(page)).toBe(7);
 expect(await lit(page)).toBe(7);
});

test('opening and closing the Duo keeps the service being read, beside its day in the month',async({page})=>{
 await page.setViewportSize({width:466,height:678});
 await openMonth(page);
 await pager(page).evaluate(el=>el.scrollTo({top:el.querySelectorAll<HTMLElement>('.wdb-page')[8].offsetTop,behavior:'instant'}));
 await expect.poll(()=>lit(page)).toBe(9);
 await page.setViewportSize({width:669,height:951});
 await expect.poll(()=>topPage(page)).toBe(9);
 await expect(page.locator('.wdb-cell[aria-pressed="true"]')).toHaveText('18');
 // On the open screen a day turns the page beside it.
 await page.locator('.wdb-cell:not([disabled])').filter({hasText:/^22$/}).click();
 await expect.poll(()=>topPage(page)).toBe(11);
 await page.setViewportSize({width:466,height:678});
 await expect.poll(()=>topPage(page)).toBe(11);
 expect(await lit(page)).toBe(11);
});

test('the last service leads to the next month',async({page})=>{
 await openMonth(page);
 const title=await page.locator('.wdb-monthbar h2').textContent();
 await pager(page).evaluate(el=>el.scrollTo({top:el.scrollHeight,behavior:'instant'}));
 await expect.poll(()=>lit(page)).toBe(14);
 await page.locator('.wdb-next-month').click();
 await expect(page.locator('.wdb-monthbar h2')).not.toHaveText(title!);
 await expect.poll(()=>topPage(page)).toBe(1);
});

test('closed Duo: the bar floats on the right, Little sits right under it, and the page stays clear of both',async({page})=>{
 await page.setViewportSize({width:466,height:678});
 await openMonth(page);
 await expect(page.locator('.app-frame')).toHaveAttribute('data-rail','right');
 const bar=(await page.getByRole('navigation',{name:'Main navigation'}).boundingBox())!,little=(await sheep(page).boundingBox())!;
 expect(bar.width).toBeLessThanOrEqual(60);
 expect(bar.y).toBeGreaterThan(678/2);
 expect(little.y).toBeGreaterThanOrEqual(bar.y+bar.height);
 expect(little.y+little.height).toBeLessThanOrEqual(678);
 expect(Math.abs(little.x+little.width/2-(bar.x+bar.width/2))).toBeLessThan(1);
 const content=(await pager(page).boundingBox())!;
 expect(content.x+content.width).toBeLessThanOrEqual(bar.x);
});

test('Little stays in view closed, opens "Ask me" on scroll up or at a stop, and folds again',async({page})=>{
 await openMonth(page);
 await roomForBubble(page);
 const ask=page.locator('.wd-sheep-ask');
 await expect(ask).toHaveText('Ask me');
 // Screen readers and the keyboard meet Little once, as the button.
 await expect(ask).toHaveAttribute('aria-hidden','true');
 expect(await ask.locator('button').evaluateAll(list=>list.every(b=>b.tabIndex===-1))).toBe(true);
 await expect(ask).toBeVisible();
 // Little by little, as a finger moves the page: closed on the way down, but never gone.
 const drag=(step:number)=>page.evaluate(async by=>{const el=document.querySelector<HTMLElement>('.wdb-pages')!;el.style.scrollSnapType='none';for(let i=0;i<8;i++){el.scrollTop+=by;await new Promise(r=>setTimeout(r,30));}},step);
 await drag(30);
 await expect(sheep(page)).not.toHaveAttribute('data-asking',/./,{timeout:300});
 await expect(sheep(page)).toBeInViewport();
 await expect(sheep(page)).toHaveAttribute('data-asking','true',{timeout:2000});
 await drag(30);await drag(-20);
 await expect(sheep(page)).toHaveAttribute('data-asking','true',{timeout:300});
 await expect(sheep(page)).not.toHaveAttribute('data-asking',/./,{timeout:7000});
 await expect(ask).toBeHidden();
 await sheep(page).click();
 await expect(page.locator('dialog.wd-assist')).toHaveAttribute('open','');
});

test('every service can be reached by tapping and by keyboard, without a swipe',async({page})=>{
 await openMonth(page);
 const next=page.getByRole('button',{name:'Next service'}),before=page.getByRole('button',{name:'Previous service'});
 await expect(before).toBeDisabled();
 for(let n=2;n<=7;n++){await next.click();await expect.poll(()=>topPage(page)).toBe(n);}
 await next.focus();
 for(let n=8;n<=14;n++){await page.keyboard.press('Enter');await expect.poll(()=>topPage(page)).toBe(n);}
 await expect(next).toBeDisabled();
 await before.click();
 await expect.poll(()=>topPage(page)).toBe(13);
 // The services this member serves at stand out among the dots.
 expect(await page.locator('.wdb-dots li').evaluateAll(list=>list.flatMap((li,n)=>li.hasAttribute('data-mine')?[n+1]:[]))).toEqual([2]);
});

test('a finger scrolls a long service to its end before the page turns',async({page})=>{
 await page.setViewportSize({width:466,height:678});
 await openMonth(page);
 for(let n=0;n<2;n++)await page.getByRole('button',{name:'Next service'}).click();
 await expect.poll(()=>topPage(page)).toBe(3);
 const box=(await pager(page).boundingBox())!,touch=await page.context().newCDPSession(page);
 // Hold the finger still at the end, so what follows is the page settling and not a fling.
 const drag=async(by:number)=>{
  const x=box.x+box.width/2,y=box.y+box.height*.85;
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let k=1;k<=15;k++){await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-by*k/15}]});await page.waitForTimeout(16);}
  await page.waitForTimeout(80);
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForTimeout(900);
 };
 const third=page.locator('.wdb-page').nth(2),lastRow=third.locator('.wdb-team li').last();
 const left=()=>third.evaluate(el=>Math.round(el.getBoundingClientRect().bottom-el.parentElement!.getBoundingClientRect().bottom));
 await expect(lastRow).not.toBeInViewport();
 for(let n=0;n<12&&await left()>1;n++){
  const before=await left();await drag(150);
  expect(await lit(page)).toBe(3);
  expect(await left()).toBeLessThan(before);
 }
 // Every line has been on screen, and only the next swipe turns the page.
 await expect(lastRow).toBeInViewport({ratio:1});
 await drag(380);
 await expect.poll(()=>topPage(page)).toBe(4);
});

test('closing the bubble keeps it closed for the visit, and the sheep stays',async({page})=>{
 await openMonth(page);
 await roomForBubble(page);
 await expect(sheep(page)).toHaveAttribute('data-asking','true');
 await page.locator('.wd-sheep-ask-close').click();
 await expect(page.locator('.wd-sheep-ask')).toBeHidden();
 await page.reload();await roomForBubble(page);
 await expect(sheep(page)).toBeVisible();await page.waitForTimeout(1500);
 await expect(page.locator('.wd-sheep-ask')).toBeHidden();
});

test('a notice or a turned phone keeps the line being read',async({page})=>{
 await openMonth(page);
 for(let n=0;n<2;n++)await page.getByRole('button',{name:'Next service'}).click();
 await expect.poll(()=>topPage(page)).toBe(3);
 const into=()=>pager(page).evaluate(el=>Math.round(el.scrollTop-el.querySelectorAll<HTMLElement>('.wdb-page')[2].offsetTop));
 await pager(page).evaluate(el=>el.scrollBy({top:60,behavior:'instant'}));await page.waitForTimeout(300);
 const before=await into();expect(before).toBeGreaterThan(30);
 // A saved note above the board makes the pages shorter.
 await page.locator('.wdb-pager').evaluate(el=>{const note=document.createElement('p');note.style.height='52px';el.before(note);});
 await page.waitForTimeout(400);
 expect(Math.abs(await into()-before)).toBeLessThanOrEqual(2);
 await page.setViewportSize({width:390,height:600});await page.waitForTimeout(400);
 expect(Math.abs(await into()-before)).toBeLessThanOrEqual(2);
 expect(await lit(page)).toBe(3);
});

test('on a phone held sideways the whole page of a service can be reached',async({page})=>{
 await page.setViewportSize({width:667,height:375});
 await openMonth(page);
 const box=(await pager(page).boundingBox())!;
 expect(box.y+box.height).toBeLessThanOrEqual(375);
 const away=page.locator('.wdb-page').first().getByRole('button',{name:/^I'm away on/});
 await pager(page).evaluate(el=>el.scrollTo({top:el.querySelector<HTMLElement>('.wdb-page')!.offsetHeight-el.clientHeight,behavior:'instant'}));
 await page.waitForTimeout(400);
 await expect(away).toBeInViewport({ratio:1});
});

test('the bubble folds after the page under it stops scrolling',async({page})=>{
 await openWorship(page,'manager');
 await roomForBubble(page);
 const nav=page.getByRole('navigation',{name:'Main navigation'});
 await page.setViewportSize({width:390,height:640});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollHeight-innerHeight)).toBeGreaterThan(24);
 await expect(sheep(page)).toHaveAttribute('data-asking','true');
 await page.waitForTimeout(5000);
 await expect(sheep(page)).toHaveAttribute('data-asking','true');
 await nav.getByRole('button',{name:'Schedule',exact:true}).click();
 await expect(sheep(page)).not.toHaveAttribute('data-asking',/./,{timeout:9500});
});

test('the bubble comes as soon as the page has room for it',async({page})=>{
 // A page still drawing itself when the moment comes: a control lies in every place the bubble could take, then goes.
 await page.addInitScript(()=>addEventListener('DOMContentLoaded',()=>{
  const block=document.createElement('button');block.id='block';block.style.cssText='position:fixed;inset:0;opacity:0;pointer-events:auto;z-index:1';document.body.append(block);
 }));
 await openWorship(page,'white');
 await roomForBubble(page);
 await page.waitForTimeout(1200);
 await expect(page.locator('#block')).toHaveCount(1);
 await expect(sheep(page)).not.toHaveAttribute('data-asking',/./);
 await page.evaluate(()=>document.getElementById('block')!.remove());
 await expect(sheep(page)).toHaveAttribute('data-asking','true',{timeout:1500});
});
