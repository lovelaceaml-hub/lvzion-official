import {test,expect} from '@playwright/test';

const now=Date.parse('2026-10-14T18:00:00-07:00');
const date=(shift:number)=>new Date(now+shift).toISOString();
const intro={id:'welcome',kind:'announcement',style:'editorial',title:'Fictional welcome',
 body:'Illustrative content only.',duration:12};
const event={id:'sample-event',kind:'event',style:'event',title:'Fictional event',
 body:'Only for test',date:'2026-10-20',time:'3:00 PM',location:'Sample location',duration:12};
const baseScreen=()=>({
 id:'30000000-0000-4000-8000-000000000001',label:'Lobby Display',enabled:false,
 draftVersion:2,items:[intro,event],startsAt:date(-3600000),endsAt:date(604800000),
 approvedVersion:2,publishedVersion:2,publishedAt:date(-10000),
 publishedUntil:date(604800000),publishedFrom:date(-3600000),
 devices:[],history:[
  {id:'50000000-0000-4000-8000-000000000001',generation:2,publishedAt:date(-10000),until:date(604800000)},
  {id:'50000000-0000-4000-8000-000000000002',generation:1,publishedAt:date(-86400000),until:date(604800000)}
 ],configVersion:0,operatingHours:[],publishedItems:[intro,event],overrideSlideId:null as string|null,overrideUntil:null as string|null
});
test('fictional phone editor supports screen switching and versioned operating hours',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const screen=baseScreen(),writes:any[]=[];let screens:any[]=[screen];
 await page.route('**/api/display/manage',async route=>{
  if(route.request().method()==='GET'){
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({screens})});return;
  }
  const data=route.request().postDataJSON();writes.push(data);
  if(data.action==='hours'){const target=screens.find(s=>s.id===data.screenId);
   target.operatingHours=data.hours;target.configVersion++; }
  if(data.action==='createScreen'){const created={...baseScreen(),id:'30000000-0000-4000-8000-000000000002',label:data.label,enabled:false,
    draftVersion:0,items:[],approvedVersion:null,publishedVersion:0,history:[],publishedItems:[],devices:[],
    operatingHours:[],overrideSlideId:null,overrideUntil:null};screens=[...screens,created]; }
  await route.fulfill({status:200,contentType:'application/json',
   body:JSON.stringify(data.action==='createScreen'?{screenId:'30000000-0000-4000-8000-000000000002'}:{configVersion:1})});
 });
 await page.goto('/display-operations-review');await expect(page.getByRole('heading',{level:1,name:'Edit slides'})).toBeVisible();
 await page.locator('.ui-tabs').getByRole('button',{name:'Screens',exact:true}).click();
 await page.locator('summary',{hasText:'Operating hours'}).click();
 await page.getByLabel('Limit playback to selected hours').check();
 await page.getByRole('button',{name:'Save operating hours'}).click();
 await expect.poll(()=>writes.some(w=>w.action==='hours'&&w.hours.length===7)).toBeTruthy();
 await page.locator('summary',{hasText:'Add another display'}).click();
 await page.getByLabel('Display name').fill('Fellowship Hall TV');
 await page.getByRole('button',{name:'Add display'}).click();
 const chooser=page.getByRole('button',{name:'Choose display Fellowship Hall TV'});
 await expect(chooser).toBeVisible();
 await chooser.focus();
 await chooser.press('ArrowDown');
 const displays=page.getByRole('listbox',{name:'Choose display'});
 await expect(displays).toBeFocused();
 await expect(displays.getByRole('option',{name:'Fellowship Hall TV'})).toHaveAttribute('aria-selected','true');
 await displays.press('Escape');
 await expect(chooser).toBeFocused();
 await expect(page.getByText('Paired playback disabled')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('fictional owner can restore an approved version and emphasize only published text',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.clock.install({time:new Date(now)});
 const screen=baseScreen(),writes:any[]=[];
 page.on('dialog',dialog=>void dialog.accept());
 await page.route('**/api/display/manage',async route=>{
  if(route.request().method()==='GET'){
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({screens:[screen]})});return;
  }
  const data=route.request().postDataJSON();writes.push(data);
  if(data.action==='override'){screen.overrideSlideId=data.slideId;screen.overrideUntil=date(300000);}
  if(data.action==='clearOverride'){screen.overrideSlideId=null;screen.overrideUntil=null;}
  if(data.action==='restore'){screen.publishedVersion++;}
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true})});
 });
 await page.goto('/display-operations-review');
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 await expect(page.getByText('Fictional welcome').first()).toBeVisible();
 await page.getByRole('button',{name:'Feature approved slide'}).click();
 await expect.poll(()=>writes.some(w=>w.action==='override'&&w.slideId==='welcome'&&w.expectedGeneration===2)).toBeTruthy();
 await page.getByRole('button',{name:'End emphasis'}).click();
 await expect.poll(()=>writes.some(w=>w.action==='clearOverride')).toBeTruthy();
 await page.getByRole('button',{name:'Restore v1'}).click();
 await expect.poll(()=>writes.some(w=>w.action==='restore'&&w.expectedGeneration===2)).toBeTruthy();
});
test('fictional management never publishes unsaved per-slide scheduling edits',async({page})=>{
 await page.clock.install({time:new Date(now)});
 const screen=baseScreen(),writes:any[]=[];
 await page.route('**/api/display/manage',async route=>{
  if(route.request().method()==='GET'){
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({screens:[screen]})});return;
  }
  const data=route.request().postDataJSON();writes.push(data);
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({draftVersion:3})});
 });
 await page.goto('/display-operations-review');await page.getByRole('button',{name:'Fictional welcome Announcement',exact:false}).first().click();
 await page.getByLabel('Show only during specific dates and times').check();
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 await expect(page.getByRole('button',{name:'Publish approved playlist'})).toBeDisabled();
 await page.locator('.ui-tabs').getByRole('button',{name:'Content',exact:true}).click();
 await page.getByRole('button',{name:'Save draft'}).click();
 await expect.poll(()=>writes.some(w=>w.action==='save'&&w.slides[0].startsAt&&w.slides[0].endsAt)).toBeTruthy();
 expect(writes.every(w=>w.action!=='publish')).toBe(true);
});
test('paired player respects Las Vegas operating hours and immediate approved emphasis',async({page})=>{
 await page.setViewportSize({width:1920,height:1080});
 await page.clock.install({time:new Date(now)});
 let off=true,override=false,unavailable=false;
 await page.route('**/api/display/device',async route=>{
  if(unavailable){await route.fulfill({status:503,contentType:'application/json',body:'{}'});return;}
  // Route handlers run in Node, whose wall clock is not frozen by page.clock.
  const serverNow=await page.evaluate(()=>Date.now());
  const hours=Array.from({length:7},(_,day)=>({day,enabled:off?day!==3:true,start:420,end:1380}));
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
   paired:true,screen:'Lobby Display',version:1,serverTime:new Date(serverNow).toISOString(),
   leaseUntil:new Date(serverNow+30000).toISOString(),slides:[intro,event],
   operatingHours:hours,overrideSlideId:override?'sample-event':null,
   overrideUntil:override?new Date(serverNow+300000).toISOString():null
  })});
 });
 const firstPacket=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/display/device'&&response.ok());
 await page.goto('/display');await firstPacket;await page.clock.runFor(300);
 await expect(page.getByRole('heading',{name:'Welcome.'})).toBeVisible();
 off=false;await page.clock.runFor(12100);await expect(page.locator('.cd-style-editorial')).toBeVisible();
 override=true;await page.clock.runFor(12100);await expect(page.locator('.cd-style-event')).toBeVisible();
 override=false;await page.clock.runFor(12100);await expect(page.locator('.cd-style-editorial')).toBeVisible();
 unavailable=true;await page.clock.runFor(32000);await expect(page.getByRole('heading',{name:'Welcome.'})).toBeVisible();
 expect(await page.locator('.cd-slide').count()).toBe(1);
});
test('manager fits a 320px phone on every tab and a sideways swipe changes tabs',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.route('**/api/display/manage',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({screens:[baseScreen()]})}));
 await page.goto('/display-operations-review');await expect(page.getByRole('heading',{level:1,name:'Edit slides'})).toBeVisible();
 const sectionTabs=page.getByRole('navigation',{name:'Church Display sections'});
 expect(await sectionTabs.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 for(const tab of ['Content','Playlist','Publish','Screens']){
  await page.locator('.ui-tabs').getByRole('button',{name:tab,exact:true}).click();
  await expect(page.locator('.ui-tabs').getByRole('button',{name:tab,exact:true})).toHaveAttribute('aria-current','page');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.locator('.ui-tabs').getByRole('button',{name:'Content',exact:true}).click();
 await page.locator('.cd-layout').evaluate(el=>{
  const touch=(x:number)=>new Touch({identifier:1,target:el,clientX:x,clientY:300});
  el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[touch(260)],changedTouches:[touch(260)]}));
  el.dispatchEvent(new TouchEvent('touchend',{bubbles:true,touches:[],changedTouches:[touch(120)]}));
 });
 await expect(page.getByRole('button',{name:'Playlist',exact:true})).toHaveAttribute('aria-current','page');
});


test('display management preserves the draft revision on refresh and clears edits after access is lost',async({page})=>{
 await page.clock.install({time:new Date(now)});
 const screen=baseScreen();
 let allowed=true;
 let savedVersion:number|undefined;
 await page.route('**/api/display/manage',async route=>{
  if(route.request().method()==='POST'){
   savedVersion=route.request().postDataJSON().expectedVersion;
   return route.fulfill({status:409,json:{error:'The draft has changed.'}});
  }
  return route.fulfill(allowed?{json:{screens:[screen]}}:{status:403,json:{error:'Access denied'}});
 });
 await page.goto('/display-operations-review');
 const headline=page.getByLabel('Headline',{exact:true});
 await headline.fill('Fictional local edit');
 ++screen.draftVersion;
 async function focusAndRefresh(){
  await Promise.all([
   page.waitForResponse(res=>res.url().endsWith('/api/display/manage')),
   page.evaluate(()=>window.dispatchEvent(new Event('focus'))),
  ]);
 }
 await focusAndRefresh();
 await expect(headline).toHaveValue('Fictional local edit');
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect.poll(()=>savedVersion).toBe(screen.draftVersion-1);
 // The refused save's own message must land first, or it can replace the access message checked below.
 await expect(page.getByText('The draft has changed.')).toBeVisible();
 allowed=false;
 await focusAndRefresh();
 await expect(headline).toHaveCount(0);
 await expect(page.getByText('Display management is not available for this account.')).toBeVisible();
});


test('display loading, network recovery and a valid empty result are distinct',async({page})=>{
 let finishInitial!:()=>void;
 const initial=new Promise<void>(resolve=>{finishInitial=resolve;});
 let reads=0;
 await page.route('**/api/display/manage',async route=>{
  if(++reads===1){
   await initial;
   return route.fulfill({status:503,json:{error:'Fictional outage'}});
  }
  return route.fulfill({json:{screens:[]}});
 });
 await page.goto('/display-operations-review');
 await expect(page.getByText('Loading displays…')).toBeVisible();
 finishInitial();
 await expect(page.getByText('Couldn’t load displays',{exact:true})).toBeVisible();
 await expect(page.getByText('No displays assigned')).toHaveCount(0);
 await page.getByRole('button',{name:'Try again'}).click();
 await expect(page.getByText('No displays assigned')).toBeVisible();
 await expect(page.getByRole('button',{name:'Try again'})).toHaveCount(0);
});


test('pairing code wraps on a 320px phone at enlarged text and clears when expired',async({page})=>{
 await page.clock.install({time:new Date(now)});
 await page.setViewportSize({width:320,height:700});
 await page.route('**/api/display/manage',route=>route.fulfill({json:route.request().method()==='POST'
  ?{code:'ABCD-EFGH-JKLM',expiresInSeconds:300}:{screens:[baseScreen()]}}));
 await page.goto('/display-operations-review');
 await page.locator('.ui-tabs').getByRole('button',{name:'Screens',exact:true}).click();
 await page.addStyleTag({content:':root{--lvz-text-xl:44px;--lvz-text-2xl:56px}'});
 await page.getByRole('button',{name:'Create one-time pairing code'}).click();
 const code=page.locator('.cd-pair-code > strong');
 await expect(code).toHaveText('ABCD-EFGH-JKLM');
 const groups=await code.evaluate(el=>{
  const box=el.getBoundingClientRect();
  return Array.from(el.children,child=>{
   const group=child.getBoundingClientRect();
   return {inside:group.left>=box.left&&group.right<=box.right,top:group.top};
  });
 });
 expect(groups).toHaveLength(3);
 expect(groups.every(group=>group.inside)).toBe(true);
 expect(new Set(groups.map(group=>group.top)).size).toBeGreaterThan(1);
 await page.clock.fastForward(301000);
 await expect(code).toHaveCount(0);
 await expect(page.getByText('Pairing code expired. Create a new code.')).toBeVisible();
});


test('clock pickers save the chosen occurrence of a repeated Las Vegas hour',async({page})=>{
 await page.clock.install({time:new Date(now)});
 const screen={...baseScreen(),startsAt:'2026-11-01T08:30:00.000Z',endsAt:'2026-11-01T12:30:00.000Z',
  items:[{...intro,startsAt:'2026-11-01T08:45:00.000Z',endsAt:'2026-11-01T11:15:00.000Z'}]};
 await page.route('**/api/display/manage',route=>route.fulfill({json:route.request().method()==='POST'
  ?{draftVersion:3}:{screens:[screen]}}));
 await page.goto('/display-operations-review');
 for(const label of ['Start clock','Show from clock']){
  const trigger=page.getByRole('button',{name:label+' Daylight time (PDT)'});
  await trigger.focus();
  await trigger.press('ArrowDown');
  const options=page.getByRole('listbox',{name:label,exact:true});
  await expect(options).toBeFocused();
  await options.press('ArrowDown');
  await options.press('Enter');
  await expect(page.getByRole('button',{name:label+' Standard time (PST)'})).toBeFocused();
 }
 const saved=page.waitForRequest(request=>request.url().endsWith('/api/display/manage')&&request.method()==='POST');
 await page.getByRole('button',{name:'Save draft'}).click();
 expect((await saved).postDataJSON()).toMatchObject({
  action:'save',startsAt:'2026-11-01T09:30:00.000Z',endsAt:'2026-11-01T12:30:00.000Z',
  slides:[{startsAt:'2026-11-01T09:45:00.000Z',endsAt:'2026-11-01T11:15:00.000Z'}]
 });
});

test('Display uses both inner-screen columns and restores one column beside Little',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await page.route('**/api/display/manage',route=>route.fulfill({json:{screens:[baseScreen()]}}));
 await page.goto('/display-operations-review');
 await expect(page.getByRole('heading',{level:1,name:'Edit slides'})).toBeVisible();
 const layout=page.locator('.cd-layout');
 const geometry=()=>layout.evaluate(el=>{
  const preview=el.querySelector('.cd-side')!.getBoundingClientRect();
  const controls=el.querySelector('.cd-area-main')!.getBoundingClientRect();
  return {previewLeft:preview.left,previewRight:preview.right,previewWidth:preview.width,
   controlsRight:controls.right,controlsWidth:controls.width,stacked:preview.left===controls.left,
   overflows:document.documentElement.scrollWidth>innerWidth};
 });
 const headline=page.getByLabel('Headline',{exact:true});
 await headline.fill('Fictional draft kept while resizing');
 let bounds=await geometry();
 expect(bounds.previewLeft).toBeGreaterThan(bounds.controlsRight);
 expect(Math.abs(bounds.previewWidth-bounds.controlsWidth)).toBeLessThanOrEqual(1);
 await page.evaluate(()=>{
  document.documentElement.dataset.lvzBeside='';
  // The fictional review route may render without the member frame. Give it the same available width.
  document.querySelector<HTMLElement>('.cd-manage')!.style.maxWidth='min(100%, 50vw)';
 });
 await expect.poll(async()=>(await geometry()).stacked).toBe(true);
 bounds=await geometry();
 expect(bounds.previewRight).toBeLessThanOrEqual(669/2);
 expect(bounds.previewWidth).toBe(bounds.controlsWidth);
 await expect(headline).toHaveValue('Fictional draft kept while resizing');

 await page.evaluate(()=>{
  delete document.documentElement.dataset.lvzBeside;
  document.querySelector<HTMLElement>('.cd-manage')!.style.removeProperty('max-width');
 });
 for(const [width,height,stacked] of [[466,678,true],[390,844,true],[320,700,true],[951,669,false]] as const){
  await page.setViewportSize({width,height});
  await expect.poll(async()=>(await geometry()).stacked).toBe(stacked);
  expect((await geometry()).overflows).toBe(false);
 }
 await page.locator('.ui-tabs').getByRole('button',{name:'Publish',exact:true}).click();
 expect((await geometry()).previewLeft).toBeGreaterThan((await geometry()).controlsRight);
 await page.setViewportSize({width:669,height:951});
 await page.addStyleTag({content:':root{--lvz-text-md:32px}'});
 await expect.poll(async()=>(await geometry()).stacked).toBe(true);
 expect((await geometry()).overflows).toBe(false);
});

test('display recovers from a stale status without dropping the selected slide or edit',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 const screen={...baseScreen(),enabled:true,
  devices:[{id:'sample-tv',revoked:false,lastSeen:new Date().toISOString()}]};
 let readStatus=200;
 await page.route('**/api/display/manage',route=>route.fulfill(readStatus===200
  ?{json:{screens:[screen]}}:{status:readStatus,json:{error:'Fictional outage'}}));
 await page.goto('/display-operations-review');
 const tabs=page.getByRole('navigation',{name:'Church Display sections'});
 const select=page.getByRole('button',{name:/Fictional event Event/});
 await select.click();
 await tabs.getByRole('button',{name:'Screens',exact:true}).click();
 await expect(page.getByText('1 paired · 1 online')).toBeVisible();
 readStatus=422;
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.getByText('Couldn’t refresh. Showing the last loaded display state.')).toBeVisible();
 await expect(page.getByText('Unknown',{exact:true})).toBeVisible();
 const pair=page.getByRole('button',{name:'Create one-time pairing code'});
 await expect(pair).toBeDisabled();
 screen.devices[0].lastSeen=date(-3600000);
 readStatus=200;
 await page.getByRole('button',{name:'Refresh status'}).click();
 await expect(page.getByText('Offline',{exact:true})).toBeVisible();
 await expect(pair).toBeEnabled();
 await tabs.getByRole('button',{name:'Content',exact:true}).click();
 await expect(select).toHaveAttribute('aria-pressed','true');
 const headline=page.getByLabel('Headline',{exact:true});
 await headline.fill('Fictional local edit');
 const recovered=page.waitForResponse(response=>response.url().endsWith('/api/display/manage')&&response.ok());
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await recovered;
 await expect(headline).toHaveValue('Fictional local edit');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('fictional slide lists say when each slide stops',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.clock.install({time:new Date(now)});
 const slot=(id:string,title:string,shift?:number)=>({...event,id,title,...(shift?{startsAt:date(-172800000),endsAt:date(shift)}:{})});
 const screen={...baseScreen(),startsAt:date(-259200000),items:[intro,slot('open','Fictional open event'),slot('soon','Fictional dated event',86400000),slot('over','Fictional past event',-86400000)]};
 const writes:string[]=[];
 await page.route('**/api/display/manage',async route=>{
  if(route.request().method()!=='GET')writes.push(route.request().method());
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({screens:[screen]})});});
 await page.goto('/display-operations-review');
 const slide=(name:string)=>page.locator('.cd-slide-choice',{hasText:name}).locator('small');
 await expect(slide('Fictional welcome')).toHaveText('Announcement · 12s');
 await expect(slide('Fictional open event')).toContainText('no end date');
 await expect(slide('Fictional dated event')).toContainText('until Oct 15');
 await expect(slide('Fictional past event')).toContainText('ended Oct 13');
 if(process.env.LVZ_SHOTS)await page.locator('.cd-area-strip').screenshot({path:process.env.LVZ_SHOTS+'/slides.png'});
 await page.locator('.ui-tabs').getByRole('button',{name:'Playlist',exact:true}).click();
 await expect(page.locator('.cd-order',{hasText:'Fictional past event'})).toContainText('ended Oct 13');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(writes).toEqual([]);
});
