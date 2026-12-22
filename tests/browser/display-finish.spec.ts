import {test,expect,type Page}from '@playwright/test';
// Church Display finish (one app plan B2). Fictional playlist, announcements and services only.
const at=Date.parse('2026-12-19T10:00:00-08:00');
const service={startsAt:new Date(at+30*60000).toISOString(),endsAt:new Date(at+150*60000).toISOString(),name:'Sabbath Day Worship',label:'Morning',place:'Main Sanctuary',departments:['Worship','Media']};
const packet=(extra:Record<string,unknown>)=>({paired:true,screen:'Lobby Display',version:7,serverTime:new Date(at).toISOString(),leaseUntil:new Date(at+30000).toISOString(),
 operatingHours:[],overrideSlideId:null,overrideUntil:null,motionMode:'standard',rooms:null,mothersLove:null,...extra});
async function tv(page:Page,body:Record<string,unknown>,release?:()=>string){
 await page.setViewportSize({width:1920,height:1080});
 await page.clock.install({time:new Date(at)});
 await page.route('**/api/display/device',route=>route.fulfill({status:200,contentType:'application/json',
  headers:release?{'X-LVZ-Release':release()}:{},body:JSON.stringify(body)}));
}
test('announcements from the app, then a serving board with departments and no names',async({page})=>{
 await tv(page,packet({
  slides:[
   {id:'news-1',kind:'notices',style:'editorial',title:'Announcements',duration:8},
   {id:'serve-1',kind:'serving',style:'editorial',title:'Serving today',duration:15},
  ],
  notices:{items:[{id:'aaaaaaaa-0001',title:'Fictional choir practice',body:'Saturday at 3 PM in the chapel.'},{id:'aaaaaaaa-0002',title:'Fictional picnic',body:null}]},
  services:{date:'2026-12-19',services:[service]},
 }));
 await page.goto('/display');
 const news=page.getByRole('region',{name:'Announcements'});
 await expect(news.getByRole('listitem')).toHaveCount(2);
 await expect(news.getByText('Fictional choir practice')).toBeVisible();
 await page.clock.runFor(8500);
 const serving=page.getByRole('region',{name:'Serving today'});
 await expect(serving).toBeVisible();
 await expect(serving.getByText('Saturday, December 19')).toBeVisible();
 await expect(serving.getByRole('listitem')).toHaveCount(1);
 await expect(serving.getByRole('listitem')).toContainText('10:30 AM');
 await expect(serving.getByRole('listitem')).toContainText('Worship · Media');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('a slide with nothing to show is skipped, and the Mother\'s Love slide plays longer around services',async({page})=>{
 await page.route(/\/mothers-love\/tv(?:\?.*)?$/,route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Fictional TV</title><main>Fictional</main>'}));
 await tv(page,packet({
  slides:[
   {id:'news-1',kind:'notices',style:'editorial',title:'Announcements',duration:20},
   {id:'ml-1',kind:'mothers-love',style:'editorial',title:"The Words of Mother's Love",duration:20,serviceDuration:40},
   {id:'text-1',kind:'announcement',style:'editorial',title:'Fictional welcome',body:'Welcome to the fictional church.',duration:10},
  ],
  notices:{items:[]},services:{date:'2026-12-19',services:[service]},mothersLove:{latestId:null,latestAt:null},
 }));
 await page.goto('/display');
 // No announcements: straight to Mother's Love.
 await expect(page.locator('iframe.cd-ml-frame')).toBeVisible();
 await expect(page.getByRole('region',{name:'Announcements'})).toHaveCount(0);
 // Thirty minutes before a service, the 40 second service length applies instead of 20.
 await page.clock.runFor(25000);
 await expect(page.locator('iframe.cd-ml-frame')).toBeVisible();
 await page.clock.runFor(16000);
 await expect(page.getByRole('region',{name:'Fictional welcome'})).toBeVisible();
});
test('a featured announcements slide with nothing to show does not hold the screen',async({page})=>{
 await tv(page,packet({
  slides:[
   {id:'news-1',kind:'notices',style:'editorial',title:'Announcements',duration:20},
   {id:'text-1',kind:'announcement',style:'editorial',title:'Fictional welcome',body:'Welcome to the fictional church.',duration:10},
  ],
  overrideSlideId:'news-1',overrideUntil:new Date(at+600000).toISOString(),notices:{items:[]},
 }));
 await page.goto('/display');
 await expect(page.getByRole('region',{name:'Fictional welcome'})).toBeVisible();
 await expect(page.getByRole('region',{name:'Announcements'})).toHaveCount(0);
});
test('a Mother\'s Love frame that never loads is skipped instead of left blank',async({page})=>{
 await page.route(/\/mothers-love\/tv(?:\?.*)?$/,()=>{/* never answers */});
 await tv(page,packet({
  slides:[
   {id:'ml-1',kind:'mothers-love',style:'editorial',title:"The Words of Mother's Love",duration:600},
   {id:'text-1',kind:'announcement',style:'editorial',title:'Fictional welcome',body:'Welcome to the fictional church.',duration:10},
  ],mothersLove:{latestId:null,latestAt:null},
 }));
 await page.goto('/display',{waitUntil:'domcontentloaded'});
 await expect(page.locator('iframe.cd-ml-frame')).toBeAttached();
 await page.clock.runFor(21000);
 await expect(page.getByRole('region',{name:'Fictional welcome'})).toBeVisible();
});
test('a featured Mother\'s Love frame that never loads gives the screen back',async({page})=>{
 await page.route(/\/mothers-love\/tv(?:\?.*)?$/,()=>{/* never answers */});
 await tv(page,packet({
  slides:[
   {id:'ml-1',kind:'mothers-love',style:'editorial',title:"The Words of Mother's Love",duration:600},
   {id:'text-1',kind:'announcement',style:'editorial',title:'Fictional welcome',body:'Welcome to the fictional church.',duration:10},
  ],mothersLove:{latestId:null,latestAt:null},overrideSlideId:'ml-1',overrideUntil:new Date(at+1500000).toISOString(),
 }));
 await page.goto('/display',{waitUntil:'domcontentloaded'});
 await expect(page.locator('iframe.cd-ml-frame')).toBeAttached();
 await page.clock.runFor(21000);
 await expect(page.getByRole('region',{name:'Fictional welcome'})).toBeVisible();
 await page.clock.runFor(5000);
 await expect(page.locator('iframe.cd-ml-frame')).toHaveCount(0);
});
test('the TV reloads itself at a slide change once a new release answers twice',async({page})=>{
 let calls=0;
 await tv(page,packet({slides:[
  {id:'text-1',kind:'announcement',style:'editorial',title:'Fictional one',body:'First.',duration:30},
  {id:'text-2',kind:'announcement',style:'editorial',title:'Fictional two',body:'Second.',duration:30},
 ]}),()=>'release-a');
 await page.unroute('**/api/display/device');
 await page.route('**/api/display/device',route=>{calls++;return route.fulfill({status:200,contentType:'application/json',
  headers:{'X-LVZ-Release':calls<=1?'release-a':'release-b'},body:JSON.stringify(packet({slides:[
   {id:'text-1',kind:'announcement',style:'editorial',title:'Fictional one',body:'First.',duration:30},
   {id:'text-2',kind:'announcement',style:'editorial',title:'Fictional two',body:'Second.',duration:30}]}))});});
 let loads=0;page.on('load',()=>{loads++;});
 await page.goto('/display');
 await expect(page.getByRole('region',{name:'Fictional one'})).toBeVisible();
 // Two checks see the new release (12 and 24 seconds); the page waits for the slide change at 30 seconds.
 await page.clock.runFor(12500);
 await expect.poll(()=>calls).toBe(2);
 await page.clock.runFor(12000);
 await expect.poll(()=>calls).toBe(3);
 expect(loads).toBe(1);
 await page.clock.runFor(6000);
 await expect.poll(()=>loads).toBe(2);
});
test('phone editor adds the announcements and serving slides and a service length for Mother\'s Love',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const now=Date.now(),iso=(shift:number)=>new Date(now+shift).toISOString();
 const screenId='30000000-0000-4000-8000-000000000001',writes:Record<string,unknown>[]=[];
 const screen={id:screenId,label:'Lobby Display',enabled:true,draftVersion:1,items:[] as unknown[],startsAt:iso(-3600000),endsAt:iso(604800000),
  approvedVersion:null,publishedVersion:0,publishedAt:null,publishedUntil:null,devices:[],history:[],configVersion:0,operatingHours:[],
  publishedItems:[],overrideSlideId:null,overrideUntil:null};
 let refuse=false;
 await page.route('**/api/display/manage',async route=>{
  if(route.request().method()==='GET'){await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({screens:[screen]})});return;}
  const command=route.request().postDataJSON();
  writes.push(command);
  if(refuse){await route.fulfill({status:403,contentType:'text/html',body:'<html>Forbidden</html>'});return;}
  screen.items=command.slides;
  screen.draftVersion++;
  await route.fulfill({json:{draftVersion:screen.draftVersion}});
 });
 await page.goto('/display-operations-review');
 await page.getByRole('button',{name:'Announcements',exact:true}).click();
 await expect(page.getByText('Shows notices marked “Show on the church TV”, pinned first. Group, unit and department notices stay private. The TV skips this slide when empty.')).toBeVisible();
 await page.getByRole('button',{name:'Add serving today'}).click();
 await expect(page.getByText('Shows today’s services and the departments serving, without names. The TV skips this slide when no services remain.')).toBeVisible();
 await page.getByRole('button',{name:"Add mother's love"}).click();
 await page.getByLabel('Around services (seconds, optional)').fill('300');
 await page.getByRole('button',{name:'Save draft'}).click();
 await expect.poll(()=>writes.some(w=>w.action==='save')).toBeTruthy();
 const save=writes.find(w=>w.action==='save') as {slides:Record<string,unknown>[]};
 expect(save.slides.map(s=>s.kind)).toEqual(['notices','serving','mothers-love']);
 expect(save.slides[2].serviceDuration).toBe(300);
 // A refusal without a JSON body says what happened instead of a parsing error.
 await expect(page.getByRole('button',{name:'Save draft'})).toBeDisabled();
 await expect(page.getByLabel('Around services (seconds, optional)')).toHaveValue('300');
 refuse=true;
 await page.getByRole('button',{name:'Add announcements',exact:true}).click();
 await page.getByRole('button',{name:'Save draft'}).click();
 await expect(page.getByText('You can no longer change this display. Ask the display owner for access.')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
