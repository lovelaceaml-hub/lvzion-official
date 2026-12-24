// Little's "Ask me" bubble and the side bar never cover something to tap or type in (coordinator's release condition,
// 2026-12-24). Busy screens with fictional data, on ordinary phones and both iPhone Duo screens.
import {test,expect,type Page} from '@playwright/test';
import {member,openGroupGoals} from './group-goals-route-fixture';
import {openStudyRoute} from './study-route-fixture';
import {openWorship} from './worship-route-fixture';

/** Controls that sit under the bubble or the bar right now, by name. */
const covered=(page:Page)=>page.evaluate(()=>{
 const found=new Set<string>();
 for(const over of document.querySelectorAll<HTMLElement>('.wd-sheep-ask[data-open],.app-frame[data-rail]>.app-frame-nav')){
  const box=over.getBoundingClientRect();
  for(const control of document.querySelectorAll<HTMLElement>('.app-frame a,.app-frame button,.app-frame input,.app-frame textarea,.app-frame select')){
   if(over.contains(control)||control.closest('dialog,.wd-sheep-button,.wd-sheep-ask,.app-frame-nav')||!control.checkVisibility({visibilityProperty:true}))continue;
   const r=control.getBoundingClientRect(),x=Math.max(r.left,box.left),y=Math.max(r.top,box.top),right=Math.min(r.right,box.right),bottom=Math.min(r.bottom,box.bottom);
   if(right-x<2||bottom-y<2)continue;
   // A control scrolled out of its own panel is not on screen, so ask the browser what is really there.
   for(const px of [x+1,(x+right)/2,right-1])for(const py of [y+1,(y+bottom)/2,bottom-1])
    if(document.elementsFromPoint(px,py).some(el=>control.contains(el)))found.add(over.className+' over '+(control.getAttribute('aria-label')??control.textContent??control.tagName).trim().slice(0,60));
  }
 }
 // Little itself stays off the bar, whatever a page does to lift it.
 const nav=document.querySelector('.app-frame-nav')?.getBoundingClientRect(),sheep=document.querySelector('.wd-sheep-button')?.getBoundingClientRect();
 if(nav&&sheep&&Math.min(nav.right,sheep.right)-Math.max(nav.left,sheep.left)>2&&Math.min(nav.bottom,sheep.bottom)-Math.max(nav.top,sheep.top)>2)found.add('Little over the bar');
 return[...found];
});
const SIZES=[[320,640],[390,844],[466,678],[678,466],[669,951],[951,669]] as const;
const SCREENS:[string,(page:Page)=>Promise<unknown>][]=[
 ['Worship Duty',page=>openWorship(page,'manager')],
 ['Study Rooms',async page=>{await openStudyRoute(page,{nowMinute:855});}],
 ['Our Group',page=>openGroupGoals(page,{as:member.isla})],
 ['a Talk conversation',async page=>{await openGroupGoals(page,{as:member.isla,path:'/talk'});await page.getByRole('link',{name:/Demo Group A board/}).click();await expect(page.getByPlaceholder(/^Message /)).toBeVisible();}],
];
// A new page for each size: after several resizes the emulated phone stays pinch-zoomed, and taps miss.
for(const [name,open] of SCREENS)for(const [width,height] of SIZES)test(`${name} at ${width} x ${height}: the bubble and the side bar cover no control`,async({page})=>{
 await page.setViewportSize({width,height});
 await open(page);
 const talk=name==='a Talk conversation',tabs=page.locator('.app-frame-nav>:is(a,button)');
 let seen=0;
 if(!talk)await expect(tabs.first()).toBeEnabled();
 await page.waitForTimeout(400);
 for(let tab=0;tab<(talk?1:3);tab++){
  if(!talk){const t=tabs.nth(tab);if(await t.getAttribute('href')||await t.isDisabled())continue;await t.click();}
  for(const move of [0,.5,-.25,9]){
   if(move)await page.evaluate(by=>{for(const el of [document.scrollingElement!,...document.querySelectorAll('.app-frame-content *')])if(el.scrollHeight>el.clientHeight+20)el.scrollBy({top:by*innerHeight,behavior:'instant'});},move);
   await page.waitForTimeout(650);
   if(await page.locator('.wd-sheep-ask[data-open]').count())seen++;
   expect(await covered(page),`tab ${tab+1}, scrolled by ${move}`).toEqual([]);
  }
 }
 expect(await page.evaluate(()=>visualViewport!.scale)).toBe(1);
 if(talk)await expect(page.getByPlaceholder(/^Message /)).toBeInViewport();
 // Little is still offered somewhere. Our Group on a side-bar screen keeps its main button there, so only the sheep shows.
 if(!talk&&name!=='Our Group')expect(seen).toBeGreaterThan(0);
});
