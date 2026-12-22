import {expect,test,type Page} from '@playwright/test';

test.describe.configure({timeout:90_000});
const v2=process.env.LVZ_TALK_V2_ENABLED==='true';
const spaceId='10000000-0000-4000-8000-000000000021';
const messageId='10000000-0000-4000-8000-000000000022';
const room='Fictional private unit';
const text='Fictional saved private text';
const settings={spaces:[{id:spaceId,kind:'unit',name:room,level:'for_me'}],quietHours:{enabled:false,start:null,end:null},ordinaryText:false,showDetails:false};
const saved={items:[{spaceId,spaceKind:'unit',spaceName:room,remindAt:'2026-12-18T20:00:00.000Z',due:true,
 message:{id:messageId,parentId:null,authorName:'Fictional member',body:text}}],due:1};

function deferred(){
 let release!:()=>void;
 const waiting=new Promise<void>(resolve=>{release=resolve;});
 return {waiting,release};
}

async function ignoreTransportCancellation(page:Page){
 await page.route('**/api/**',route=>route.fulfill({status:404,json:{}}));
 // Deliberately deliver superseded work anyway to exercise the guards after fetch and JSON parsing.
 await page.addInitScript(()=>{
  const fetchRequest=window.fetch;
  window.fetch=(input,init)=>{
   const url=String(input);
   if(!/^\/api\/talk\/(?:saved|settings|command)$/.test(url))return fetchRequest(input,init);
   return fetchRequest(input,{...init,signal:undefined});
  };
 });
}

async function foreground(page:Page){
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
}

async function visibility(page:Page,state:'hidden'|'visible'){
 await page.evaluate(value=>{
  Object.defineProperty(document,'visibilityState',{configurable:true,value});
  document.dispatchEvent(new Event('visibilitychange'));
 },state);
}

async function deliverDelayed(page:Page,release:()=>void){
 const arrived=page.waitForResponse(response=>response.headers()['x-fixture-delayed']==='yes');
 release();
 await (await arrived).finished();
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
}

test('Settings removes a revoked label on tab return and ignores an older successful focus read',async({page})=>{
 test.skip(!v2);
 await ignoreTransportCancellation(page);
 const late=deferred();
 let reads=0, armed=false;
 await page.route('**/api/talk/settings',async route=>{
  if(!armed)return route.fulfill({json:settings});
  switch(++reads){
   case 1:
    await late.waiting;
    return route.fulfill({json:settings,headers:{'x-fixture-delayed':'yes'}});
   default: return route.fulfill({json:{...settings,spaces:[]}});
  }
 });
 try{
  await page.goto('/talk/settings');
  const roomLabel=page.getByText(room+' chat',{exact:true});
  await expect(roomLabel).toBeVisible();
  armed=true;
  await foreground(page);
  await expect.poll(()=>reads).toBe(1);
  await expect(roomLabel).toHaveCount(0);
  await visibility(page,'hidden');
  await visibility(page,'visible');
  await expect(page.getByText('Your spaces will appear here when you can access them.')).toBeVisible();
  await expect.poll(()=>reads).toBe(2);
  await deliverDelayed(page,late.release);
  await expect(roomLabel).toHaveCount(0);
 }finally{late.release();}
});

test('Settings shows the effective preview state when the saved Talk opt-in is paused',async({page})=>{
 test.skip(!v2);
 await page.setViewportSize({width:320,height:740});
 let showDetails=false;
 await page.route('**/api/talk/settings',route=>route.fulfill({json:{...settings,ordinaryText:true,showDetails}}));
 await page.goto('/talk/settings');
 const optIn=page.getByRole('checkbox',{name:'Show ordinary Talk message text'});
 await expect(optIn).toBeChecked();
 await expect(optIn).toBeEnabled();
 await expect(optIn).toHaveAccessibleDescription(/Ordinary message previews are off/);
 await expect(page.getByRole('link',{name:'Notifications settings'})).toHaveAttribute('href','/settings/notifications');
 showDetails=true;
 await foreground(page);
 await expect(optIn).toHaveAccessibleDescription(/Ordinary message previews are on/);

 const levels=page.getByRole('region',{name:'Space levels'});
 const alerts=page.getByRole('region',{name:'Phone alerts'});
 await page.setViewportSize({width:669,height:951});
 expect((await alerts.boundingBox())!.x).toBeGreaterThan((await levels.boundingBox())!.x);
 await optIn.focus();
 await page.evaluate(()=>{document.documentElement.dataset.lvzBeside='';});
 expect((await alerts.boundingBox())!.x).toBe((await levels.boundingBox())!.x);
 await expect(optIn).toBeFocused();
 await expect(optIn).toBeChecked();
});

test('Saved stays cleared when an older successful read arrives after a denied focus refresh',async({page})=>{
 await ignoreTransportCancellation(page);
 const late=deferred();
 let reads=0, armed=false;
 await page.route('**/api/talk/saved',async route=>{
  if(!armed)return route.fulfill({json:saved});
  switch(++reads){
   case 1:
    await late.waiting;
    return route.fulfill({json:saved,headers:{'x-fixture-delayed':'yes'}});
   default: return route.fulfill({status:403,json:{error:'Fictional access revoked.'}});
  }
 });
 try{
  await page.goto('/talk/saved');
  await expect(page.getByText(text,{exact:false})).toBeVisible();
  armed=true;
  await visibility(page,'hidden');
  await visibility(page,'visible');
  await expect.poll(()=>reads).toBe(1);
  await foreground(page);
  await expect(page.getByText('Fictional access revoked.')).toBeVisible();
  await expect.poll(()=>reads).toBe(2);
  await deliverDelayed(page,late.release);
  await expect(page.getByText(text,{exact:false})).toHaveCount(0);
  await expect(page.getByText('Fictional access revoked.')).toBeVisible();
 }finally{late.release();}
});

test('Settings discards a pending room update when a refreshed roster omits that room',async({page})=>{
 test.skip(!v2);
 await ignoreTransportCancellation(page);
 const late=deferred();
 let reads=0,writes=0,revoked=false;
 await page.route('**/api/talk/settings',route=>{
  if(!revoked)return route.fulfill({json:settings});
  reads++;
  return route.fulfill({json:{...settings,spaces:[]}});
 });
 await page.route('**/api/talk/command',async route=>{
  writes++;
  await late.waiting;
  await route.fulfill({json:{ok:true,id:spaceId},headers:{'x-fixture-delayed':'yes'}});
 });
 try{
  await page.goto('/talk/settings');
  await page.getByRole('button',{name:new RegExp(room)}).click();
  await page.getByRole('option',{name:'Muted'}).click();
  await expect.poll(()=>writes).toBe(1);
  revoked=true;
  await foreground(page);
  await expect(page.getByText('Your spaces will appear here when you can access them.')).toBeVisible();
  await deliverDelayed(page,late.release);
  await expect(page.getByText(room+' chat',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Space level saved.')).toHaveCount(0);
  expect(reads).toBe(1);
 }finally{late.release();}
});

test('Saved ignores a pending Done response after a tab return denies access',async({page})=>{
 await ignoreTransportCancellation(page);
 const late=deferred();
 let reads=0,writes=0,revoked=false;
 await page.route('**/api/talk/saved',route=>{
  if(!revoked)return route.fulfill({json:saved});
  reads++;
  return route.fulfill({status:403,json:{error:'Fictional access revoked.'}});
 });
 await page.route('**/api/talk/command',async route=>{
  writes++;
  await late.waiting;
  await route.fulfill({json:{ok:true,id:messageId},headers:{'x-fixture-delayed':'yes'}});
 });
 try{
  await page.goto('/talk/saved');
  await page.getByRole('button',{name:/Done with the reminder/}).click();
  await expect.poll(()=>writes).toBe(1);
  revoked=true;
  await visibility(page,'hidden');
  await visibility(page,'visible');
  await expect(page.getByText('Fictional access revoked.')).toBeVisible();
  await deliverDelayed(page,late.release);
  await expect(page.getByText(text,{exact:false})).toHaveCount(0);
  await expect(page.getByText('Reminder cleared.')).toHaveCount(0);
  expect(reads).toBe(1);
 }finally{late.release();}
});

test('Saved conceals private rows during tab restore and after an unavailable read',async({page})=>{
 await ignoreTransportCancellation(page);
 const late=deferred();
 let restoring=false,requested=false;
 await page.route('**/api/talk/saved',async route=>{
  if(!restoring)return route.fulfill({json:saved});
  requested=true;
  await late.waiting;
  return route.fulfill({status:503,json:{error:'Fictional service unavailable.'}});
 });
 try{
  await page.goto('/talk/saved');
  const privateRow=page.getByText(text,{exact:false});
  await expect(privateRow).toBeVisible();
  restoring=true;
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await expect.poll(()=>requested).toBe(true);
  await expect(privateRow).toHaveCount(0);
  late.release();
  await expect(page.getByText('Fictional service unavailable.')).toBeVisible();
  await expect(privateRow).toHaveCount(0);
  await expect(page.getByText(room,{exact:false})).toHaveCount(0);
 }finally{late.release();}
});

test('Studio preview blocks Talk keyboard writes, form submission, paste and links until exit',async({page})=>{
 test.skip(!v2);
 await ignoreTransportCancellation(page);
 const path='/talk/settings';
 const hash='#lvz-studio='+Buffer.from(JSON.stringify({
  v:1,path,theme:'dark',density:'inherit',scale:100,accent:'brand',layout:'auto',
 })).toString('base64url');
 const writes:Record<string,unknown>[]=[];
 const current={...settings,quietHours:{enabled:true,start:'21:00',end:'07:00'}};
 await page.route('**/api/studio/owner',route=>route.fulfill({json:{owner:true}}));
 await page.route('**/api/talk/settings',async route=>{
  if(route.request().method()==='POST')writes.push(route.request().postDataJSON());
  await route.fulfill({json:current});
 });
 await page.route('**/api/talk/command',async route=>{
  writes.push(route.request().postDataJSON());
  await route.fulfill({json:{ok:true}});
 });
 await page.goto(path);
 const save=page.getByRole('button',{name:'Save quiet hours'});
 const from=page.getByLabel('From',{exact:true});
 await from.fill('22:00');
 await expect(save).toBeEnabled();
 await page.evaluate(value=>{location.hash=value;},hash);
 const exit=page.getByRole('button',{name:'Exit read-only Studio preview'});
 await expect(exit).toBeVisible();
 await expect(page.locator('html')).toHaveAttribute('data-lvz-scheme','dark');
 await exit.focus();
 await page.keyboard.press('Tab');
 await expect(exit).not.toBeFocused();

 const picker=page.getByRole('button',{name:new RegExp(room)});
 await picker.press('ArrowDown');
 await expect(picker).toHaveAttribute('aria-expanded','false',{timeout:1500});
 await page.keyboard.press('ArrowDown');
 await page.keyboard.press('Enter');
 await save.press('Enter');
 await save.evaluate(button=>button.closest('form')?.requestSubmit());
 const pasteAllowed=await from.evaluate(input=>{
  const clipboardData=new DataTransfer();
  clipboardData.setData('text/plain','23:00');
  return input.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}));
 });
 expect(pasteAllowed).toBe(false);
 await expect(from).toHaveValue('22:00');
 const link=page.getByRole('link',{name:'Notifications settings',exact:true});
 await link.press('Enter');
 await expect(page).toHaveURL(/\/talk\/settings$/);
 expect(writes).toEqual([]);

 await exit.press('Enter');
 await expect(exit).toHaveCount(0);
 await expect(page.locator('html[data-lvz-scheme]')).toHaveCount(0);
 await expect(from).toHaveValue('22:00');
 await picker.press('ArrowDown');
 const options=page.getByRole('listbox');
 await expect(options).toBeFocused();
 await options.press('End');
 await options.press('Enter');
 await expect.poll(()=>writes.map(write=>write.op)).toEqual(['space.level']);
 await expect(save).toBeEnabled();
 await save.press('Enter');
 await expect.poll(()=>writes.map(write=>write.op)).toEqual(['space.level','quiet-hours']);
 expect(writes[1]).toMatchObject({enabled:true,start:'22:00',end:'07:00'});
 await link.press('Enter');
 await expect(page).toHaveURL(/\/settings\/notifications$/);
});
