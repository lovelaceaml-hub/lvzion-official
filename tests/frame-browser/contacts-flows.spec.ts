// Contacts, the Bible study half (one app plan A5): log in a few taps, plan a study, share with a chosen member,
// what a shared member sees, removing an entry through the app's sheet, and two panes on the iPhone Duo inner screen.
// Fictional data only; the harness is scripts/test-app-frame-browser.mjs.
import {test,expect,type Page} from '@playwright/test';
import {ME,PARTNER,card,contactsApi,pid,recordOf} from './contacts-fixture';

const nav=(page:Page)=>page.getByRole('navigation',{name:'Main navigation'});
async function openPerson(page:Page,name:string){
 await nav(page).getByRole('button',{name:'People',exact:true}).click();
 await page.getByRole('button',{name:new RegExp(name)}).first().click();
 await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
}

test('a quiet person on Today: open, log a call with no answer in four taps',async({page})=>{
 const api=await contactsApi(page,[card(1,{quietDays:12})]);
 await page.goto('/modules/contacts');
 await expect(page.getByRole('heading',{name:'Quiet 7+ days'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Call Example Person 1'})).toHaveAttribute('href','tel:5550101');
 await page.getByRole('button',{name:/Example Person 1/}).click();
 await page.getByRole('button',{name:'Log',exact:true}).click();
 await page.getByRole('button',{name:'Called',exact:true}).click();
 await page.getByRole('button',{name:'No answer',exact:true}).click();
 await page.getByRole('button',{name:'Save',exact:true}).click();
 await expect(page.getByText('Logged.')).toBeVisible();
 const sent=api.commands.at(-1)!;
 expect(sent.operation).toBe('log');expect(sent.id).toBe(pid(1));expect(sent.version).toBe(1);
 expect(sent.data).toMatchObject({kind:'call',outcome:'no_answer'});
 expect(Number.isFinite(Date.parse(sent.data.at))).toBe(true);
});

test('plan a study: it starts at the next lesson and is assigned to me',async({page})=>{
 const api=await contactsApi(page,[card(1,{progress:{ea:[1,2]}})]);
 await page.goto('/modules/contacts');
 await openPerson(page,'Example Person 1');
 await expect(page.getByText('Next: EA 3')).toBeVisible();
 await page.getByRole('button',{name:'Plan a next step'}).click();
 const tomorrow=new Date(Date.now()+86400000);
 const date=[tomorrow.getFullYear(),tomorrow.getMonth()+1,tomorrow.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
 await page.getByLabel('Date',{exact:true}).fill(date);
 await page.getByLabel('Time',{exact:true}).fill('18:30');
 await page.getByRole('button',{name:'Save',exact:true}).click();
 const sent=api.commands.at(-1)!;
 expect(sent.operation).toBe('schedule');
 expect(sent.data.due).toBe(await page.evaluate(day=>new Date(day+'T18:30').toISOString(),date));
 expect(sent.data).toMatchObject({target:ME,kind:'study',mode:'in_person',course:'ea',lessons:'3',text:'Bible study'});
});

test('share with a chosen member after a warning in the app sheet',async({page})=>{
 const api=await contactsApi(page,[card(1)],{members:[{id:PARTNER,name:'Example Member'}]});
 await page.goto('/modules/contacts');
 await openPerson(page,'Example Person 1');
 await page.getByRole('button',{name:'Share',exact:true}).click();
 await expect(page.getByText('Only you can see this contact.')).toBeVisible();
 await page.getByLabel('Find a member').fill('Ex');
 await page.getByRole('button',{name:'Share with Example Member',exact:true}).click();
 const sheet=page.getByRole('dialog',{name:'Share with Example Member?'});
 await expect(sheet).toContainText('will see the phone number, notes and everything logged');
 await expect(sheet.getByRole('button',{name:'Cancel'})).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(sheet).not.toBeVisible();
 expect(api.commands).toHaveLength(0);
 await page.getByRole('button',{name:'Share with Example Member',exact:true}).click();
 await sheet.getByRole('button',{name:'Share',exact:true}).click();
 await expect.poll(()=>api.commands.at(-1)?.operation).toBe('share');
 expect(api.commands.at(-1)!.data).toEqual({target:PARTNER});
});

test('a shared member sees everything but only owner-free actions',async({page})=>{
 const shared=card(1,{role:'shared',ownerName:'Example Owner',ownerId:PARTNER});
 const api=await contactsApi(page,[shared]);
 api.records.set(pid(1),recordOf(shared,{notes:[{id:pid(90),author:PARTNER,authorName:'Example Owner',at:'2026-12-10T18:00:00.000Z',text:'Example note'}]}));
 await page.goto('/modules/contacts');
 await openPerson(page,'Example Person 1');
 await expect(page.getByText('Shared with you by Example Owner')).toBeVisible();
 await expect(page.getByText('Example note')).toBeVisible();
 await expect(page.getByRole('button',{name:'Log',exact:true})).toBeEnabled();
 for(const name of ['Edit details','Share','Do not contact','Find possible matches'])await expect(page.getByRole('button',{name,exact:true})).toHaveCount(0);
});

test('removing a wrong entry asks in the app sheet, never the browser box',async({page})=>{
 page.on('dialog',d=>{throw new Error('A browser dialog opened: '+d.message());});
 const person=card(1);
 const api=await contactsApi(page,[person]);
 api.records.set(pid(1),recordOf(person,{activityTotal:1,activities:[{id:pid(80),kind:'study',outcome:null,mode:'virtual',response:null,note:null,at:'2026-12-17T18:00:00.000Z',author:ME,authorName:'Me',lessons:[{course:'sm',lesson:2}]}]}));
 await page.goto('/modules/contacts');
 await openPerson(page,'Example Person 1');
 await expect(page.getByText('You studied SM 2')).toBeVisible();
 await page.getByRole('button',{name:'Remove this entry'}).click();
 await page.getByRole('dialog',{name:'Remove this entry?'}).getByRole('button',{name:'Remove entry'}).click();
 await expect.poll(()=>api.commands.at(-1)?.operation).toBe('remove-log');
 expect(api.commands.at(-1)!.data).toEqual({target:pid(80)});
});

test.describe('iPhone Duo inner screen',()=>{
 test.use({viewport:{width:669,height:951}});
 test('the list stays on the left and the person opens on the right, in equal halves',async({page})=>{
  await contactsApi(page,[card(1),card(2)]);
  await page.goto('/modules/contacts');
  await openPerson(page,'Example Person 2');
  const list=await page.getByRole('region',{name:'Contacts'}).boundingBox(),pane=await page.getByRole('region',{name:'Example Person 2'}).boundingBox();
  expect(list&&pane).toBeTruthy();
  expect(list!.x+list!.width).toBeLessThanOrEqual(pane!.x);
  expect(Math.abs(list!.width-pane!.width)).toBeLessThan(24);
  await expect(page.getByRole('button',{name:/Example Person 1/})).toBeVisible();
 });
});

test('from My Week: a planned study opens the study log for that person, once',async({page})=>{
 await contactsApi(page,[card(1,{progress:{ea:[1,2]}}),card(2)]);
 await page.addInitScript(id=>{if(!sessionStorage.getItem('seen')){sessionStorage.setItem('seen','1');sessionStorage.setItem('lvz-contacts-open',JSON.stringify({id,log:'study'}));}},pid(1));
 await page.goto('/modules/contacts');
 await expect(page.getByRole('heading',{name:'Log something'})).toBeVisible();
 await expect(page.getByText('Example Person 1').first()).toBeVisible();
 await expect(page.getByRole('button',{name:'Studied',exact:true})).toHaveAttribute('aria-pressed','true');
 expect(await page.evaluate(()=>sessionStorage.getItem('lvz-contacts-open'))).toBeNull();
});

test('a note that fails to save stays in the box to try again',async({page})=>{
 const api=await contactsApi(page,[card(1)]);
 await page.goto('/modules/contacts');
 await openPerson(page,'Example Person 1');
 const box=page.getByRole('textbox',{name:'Add a note'});
 await box.fill('Example note to keep');
 api.failNext=true;
 await page.getByRole('button',{name:'Save note'}).click();
 await expect(page.getByRole('alert').first()).toBeVisible();
 await expect(box).toHaveValue('Example note to keep');
 await page.getByRole('button',{name:'Save note'}).click();
 await expect(page.getByText('Saved.')).toBeVisible();
 await expect(box).toHaveValue('');
 expect(api.commands.at(-1)!.requestId).toBe(api.commands.at(-2)!.requestId);
});

test('the slower answer for an earlier person never replaces the person opened last',async({page})=>{
 await contactsApi(page,[card(1),card(2)]);
 await page.route('**/api/contacts/record',async r=>{const {id}=JSON.parse(r.request().postData()??'{}');if(id===pid(1))await new Promise(f=>setTimeout(f,800));await r.fallback();});
 await page.goto('/modules/contacts');
 await nav(page).getByRole('button',{name:'People',exact:true}).click();
 await page.getByRole('button',{name:/Example Person 1/}).first().click();
 await page.getByRole('button',{name:/Example Person 2/}).first().click();
 await expect(page.getByRole('heading',{name:'Example Person 2',exact:true})).toBeVisible();
 await page.waitForTimeout(1000);
 await expect(page.getByRole('heading',{name:'Example Person 2',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Example Person 1',exact:true})).toHaveCount(0);
});

test('coming back to the app on Studies reads Studies again',async({page})=>{
 await contactsApi(page,[card(1)],{studies:{recent:[],progress:[]}});
 await page.goto('/modules/contacts');
 await nav(page).getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Studies',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Studies',exact:true})).toBeVisible();
 const again=page.waitForRequest('**/api/contacts/studies');
 await page.evaluate(()=>{
  const set=(v:boolean)=>Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});
  set(true);document.dispatchEvent(new Event('visibilitychange'));
  set(false);document.dispatchEvent(new Event('visibilitychange'));
 });
 await again;
 await expect(page.getByText('No studies or visits in the last 30 days')).toBeVisible();
 await expect(page.getByRole('heading',{name:'Studies',exact:true})).toBeVisible();
});

test('member search hides obsolete results and retries a failed lookup',async({page})=>{
 await contactsApi(page,[card(1)],{members:[{id:PARTNER,name:'Example Member'}]});
 let fail=true;
 await page.route('**/api/contacts/people',r=>{
  if(JSON.parse(r.request().postData()??'{}').query==='Exa'&&fail){
   fail=false;
   return r.fulfill({status:503,json:{error:'Unavailable'}});
  }
  return r.fallback();
 });
 await page.goto('/modules/contacts');
 await openPerson(page,'Example Person 1');
 await page.getByRole('button',{name:'Share',exact:true}).click();
 const search=page.getByRole('searchbox',{name:'Find a member'});
 const share=page.getByRole('button',{name:'Share with Example Member'});
 await search.fill('Ex');
 await expect(share).toBeVisible();
 await search.fill('Exa');
 await expect(share).toHaveCount(0);
 await expect(page.getByRole('region',{name:'Share',exact:true}).getByRole('alert')).toHaveText('Member search is unavailable.');
 await page.getByRole('button',{name:'Retry search'}).click();
 await expect(share).toBeVisible();
});

for(const width of [320,390,669]){
 test(`the study handoff stays readable at ${width}px with large text`,async({page})=>{
  const person=card(1,{name:'Fictional Alexandria Estrella Montgomery-Washington'});
  await page.setViewportSize({width,height:860});
  await page.addInitScript(id=>sessionStorage.setItem('lvz-contacts-open',JSON.stringify({id,log:'study'})),person.id);
  await contactsApi(page,[person]);
  await page.goto('/modules/contacts');
  const form=page.getByRole('region',{name:'Log something'});
  await expect(form.getByRole('heading',{name:'Log something'})).toBeFocused();
  await expect(form.getByText(person.name)).toBeVisible();
  await page.addStyleTag({content:'.ct-form-card :is(button,label, input, textarea,legend){font-size:1.5rem} .ct-heading .ui-eyebrow{font-size:1.5rem}'});
  await page.evaluate(()=>document.documentElement.setAttribute('data-lvz-scheme','dark'));
  await form.getByRole('button',{name:/Course/}).focus();
  await page.keyboard.press('Enter');
  const options=page.getByRole('listbox');
  await expect(options).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(options).toBeHidden();
  await expect(form.getByRole('button',{name:'Save',exact:true})).toBeVisible();
  expect(await form.locator('.ct-form-card').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
 });
}

test('compact Contacts keeps people and stage filters reachable on a 320px phone',async({page})=>{
 await page.setViewportSize({width:320,height:820});
 const people=[card(1),card(2,{name:'Fictional Alexandria Estrella Montgomery-Washington'})];
 await contactsApi(page,people);
 await page.goto('/modules/contacts');
 await nav(page).getByRole('button',{name:'People',exact:true}).click();
 const first=page.getByRole('button',{name:/Example Person 1/});
 const row=await first.boundingBox();
 expect(row?.height).toBeGreaterThanOrEqual(44);
 expect(row?.height).toBeLessThanOrEqual(54);
 const longName=page.getByText(people[1].name,{exact:true});
 await expect(longName).toBeVisible();
 expect(await longName.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
 await first.focus();
 await page.keyboard.press('Enter');
 const record=page.getByRole('region',{name:'Example Person 1'});
 await expect(record.getByRole('heading',{name:'Example Person 1'})).toBeFocused();
 await expect(record.getByRole('heading',{name:'Courses'})).toHaveCount(0);
 await expect(record.getByRole('heading',{name:'History'})).toHaveCount(0);
 await expect(record.getByRole('button',{name:'Plan a next step'})).toBeVisible();
 await record.getByRole('button',{name:'Back'}).click();
 await expect(first).toBeFocused();
 await page.getByRole('group',{name:'By stage'}).getByRole('button',{name:/^Active/}).click();
 await expect(page.getByRole('group',{name:'By stage'}).getByRole('button',{name:/^Active/})).toHaveAttribute('aria-pressed','true');
});

for(const [width,height] of [[669,951],[951,669]]){
 test(`Duo ${width}×${height} keeps the list action clear and resets a switched record`,async({page})=>{
  await page.setViewportSize({width,height});
  const first=card(1),second=card(2,{name:'Fictional Alexandria Estrella Montgomery-Washington'});
  const api=await contactsApi(page,[first,second]);
  api.records.set(first.id,recordOf(first,{notes:Array.from({length:20},(_,i)=>({
   id:pid(100+i),author:ME,authorName:'Me',at:'2026-12-20T18:00:00.000Z',text:'Fictional note '+i
  }))}));
  await page.goto('/modules/contacts');
  await openPerson(page,first.name);
  const pane=page.locator('.ct-record-pane');
  const add=page.getByRole('button',{name:'Add contact'});
  const addBox=await add.boundingBox(),paneBox=await pane.boundingBox();
  expect(addBox&&paneBox).toBeTruthy();
  expect(addBox!.x+addBox!.width).toBeLessThanOrEqual(paneBox!.x);
  await pane.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  expect(await pane.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
  const next=page.getByRole('button',{name:new RegExp(second.name)});
  await next.focus();
  await page.keyboard.press('Enter');
  const heading=pane.getByRole('heading',{name:second.name});
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  expect(await pane.evaluate(el=>el.scrollTop)).toBe(0);
 });
}

test('a study draft survives Little beside Contacts and the Duo outer screen',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 const person=card(1,{name:'Fictional Alexandria Estrella Montgomery-Washington'});
 await contactsApi(page,[person]);
 await page.goto('/modules/contacts');
 await openPerson(page,person.name);
 await page.getByRole('button',{name:'Log',exact:true}).click();
 await page.getByRole('button',{name:'Studied',exact:true}).click();
 const list=page.getByRole('region',{name:'Contacts',exact:true});
 const form=page.getByRole('region',{name:'Log something'});
 const note=form.getByRole('textbox',{name:/Note/});
 await note.fill('A fictional study draft');
 await expect(list).toBeVisible();
 await page.evaluate(()=>{
  document.documentElement.setAttribute('data-lvz-beside','');
  document.querySelector<HTMLElement>('.ct-page')!.style.width='calc(100vw - 320px)';
 });
 await expect(list).toBeHidden();
 await expect(note).toHaveValue('A fictional study draft');
 expect(await form.locator('.ct-form-card').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
 await page.evaluate(()=>{
  document.documentElement.removeAttribute('data-lvz-beside');
  document.querySelector<HTMLElement>('.ct-page')!.style.removeProperty('width');
 });
 await page.setViewportSize({width:466,height:678});
 await expect(list).toBeHidden();
 await expect(note).toHaveValue('A fictional study draft');
 await page.setViewportSize({width:669,height:951});
 await expect(list).toBeVisible();
 await expect(note).toHaveValue('A fictional study draft');
});

test('opening a different person on Duo does not carry over a private note draft',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 const api=await contactsApi(page,[card(1),card(2)]);
 await page.goto('/modules/contacts');
 await openPerson(page,'Example Person 1');
 const note=page.getByRole('textbox',{name:'Add a note'});
 await note.fill('Draft for the first person');
 await page.getByRole('button',{name:/Example Person 2/}).click();
 await expect(page.getByRole('heading',{name:'Example Person 2',exact:true})).toBeFocused();
 await expect(note).toHaveValue('');
 expect(api.commands).toHaveLength(0);
});

test('completing a study offers a study log with its planned course and lessons',async({page})=>{
 const person=card(1,{progress:{ea:[1,2]}});
 const api=await contactsApi(page,[person]);
 const step={id:pid(80),assignee:ME,assigneeName:'Me',due:new Date().toISOString(),action:'Bible study',
  state:'scheduled',kind:'study',mode:'virtual',course:'sm',lessons:[4,5],completedAt:null,reason:null};
 api.records.set(person.id,recordOf(person,{followUps:[step]}));
 await page.goto('/modules/contacts');
 await openPerson(page,person.name);
 await page.getByRole('button',{name:'Done',exact:true}).click();
 const form=page.getByRole('region',{name:'Log something'});
 await expect(form.getByRole('button',{name:'Studied',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(form.getByLabel('Lessons (optional)')).toHaveValue('4, 5');
 await form.getByRole('button',{name:'Save',exact:true}).click();
 await expect(page.getByText('Logged.')).toBeVisible();
 expect(api.commands.map(c=>c.operation)).toEqual(['complete','log']);
 expect(api.commands[1].data).toMatchObject({kind:'study',mode:'virtual',course:'sm',lessons:'4,5'});
});

test('a late search result cannot replace results for the current query',async({page})=>{
 await contactsApi(page,[card(1),card(2)]);
 let releaseFirst!:()=>void;
 const later=new Promise<void>(resolve=>{releaseFirst=resolve;});
 let finishFirst!:()=>void;
 const finished=new Promise<void>(resolve=>{finishFirst=resolve;});
 await page.route('**/api/contacts/list',async route=>{
  const query=route.request().postDataJSON().query;
  if(query==='Person 1')await later;
  await route.fallback();
  if(query==='Person 1')finishFirst();
 });
 await page.goto('/modules/contacts');
 await nav(page).getByRole('button',{name:'People',exact:true}).click();
 const search=page.getByRole('searchbox',{name:'Search people'});
 const firstRequest=page.waitForRequest(req=>req.url().endsWith('/contacts/list')&&req.postDataJSON().query==='Person 1');
 await search.fill('Person 1');
 await firstRequest;
 await search.fill('Person 2');
 await expect(page.getByRole('button',{name:/Example Person 1/})).toHaveCount(0);
 const lateResponse=page.waitForResponse(res=>res.url().endsWith('/contacts/list')&&res.request().postDataJSON().query==='Person 1');
 releaseFirst();
 await finished;
 await (await lateResponse).finished();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await expect(page.getByRole('button',{name:/Example Person 2/})).toBeVisible();
 await expect(page.getByRole('button',{name:/Example Person 1/})).toHaveCount(0);
});

test('returning from a call reopens the contact once and preselects call logging',async({page})=>{
 const person=card(1,{quietDays:12});
 const api=await contactsApi(page,[person]);
 await page.setViewportSize({width:390,height:820});
 await page.goto('/modules/contacts');
 const link=page.getByRole('link',{name:'Call Example Person 1'});
 await link.evaluate(el=>el.addEventListener('click',event=>event.preventDefault(),{once:true}));
 await link.click();
 await page.evaluate(()=>{
  const set=(v:boolean)=>Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});
  set(true);document.dispatchEvent(new Event('visibilitychange'));
  set(false);document.dispatchEvent(new Event('visibilitychange'));
 });
 await expect(page.getByRole('heading',{name:person.name})).toBeFocused();
 await page.getByRole('button',{name:'Log it',exact:true}).click();
 await expect(page.getByRole('button',{name:'Called',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.getByRole('button',{name:'Back',exact:true}).click();
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(page.getByRole('heading',{name:'Today',exact:true})).toBeVisible();
 expect(api.commands).toHaveLength(0);
});
