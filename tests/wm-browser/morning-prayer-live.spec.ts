import {test,expect,type Page} from '@playwright/test';
import {vegasInstant,vegasToday} from '../../lib/morning-prayer/time';
const caps=['view_schedule','join_gathering','volunteer_host','review_requests','manage_schedule','view_materials','edit_materials','publish_materials'];
const id=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const nextDate=()=>new Date(Date.now()+86400000).toISOString().slice(0,10);
function fixture(manager=true,date=nextDate()){
 const occ={id:id(1),date,originalDate:date,startsAt:vegasInstant(date,'07:00'),endsAt:vegasInstant(date,'07:30'),timezone:'America/Los_Angeles',kind:'gathering',host:'Host needed',isMine:false,hostConfirmed:false,verified:true,revision:1};
 return {version:1,occurrences:[occ],upcoming:[occ],ownHosting:[{...occ,host:'You',isMine:true}],requests:[],materials:[],drafts:[],eligibleHosts:[],capabilities:manager?caps:['view_schedule','view_materials'],timezone:'America/Los_Angeles',setupComplete:true,joinWindowMinutes:10,meetingStates:[{occurrenceId:id(1),ready:false,configured:false}],materialCatalog:[{key:'reading-draft',kind:'reading',revision:1,body:{title:'Fictional draft title',summary:'Fictional source wording',items:['Fictional point'],sourceLabel:'Fictional chapter 1'}}]};
}
async function setup(page:Page,manager=true,date=nextDate()){
 let data=fixture(manager,date);const commands:any[]=[];
 await page.route('**/api/morning-prayer?**',r=>r.fulfill({json:data}));
 await page.route('**/api/morning-prayer/access',async r=>{
  if(r.request().method()==='GET')return r.fulfill(manager?{json:{ownerId:id(10),version:data.version,members:[{id:id(11),name:'Fictional Member',status:'active',placement:'Fictional Group',enabled:true,capabilities:[],moduleAccess:false,hostEligible:false}]}}:{status:403,json:{error:'Denied'}});
  commands.push(r.request().postDataJSON());data={...data,version:data.version+1};await r.fulfill({json:{version:data.version}});
 });
 for(const path of ['command','batch','meeting','setup','hosting','details'])await page.route('**/api/morning-prayer/'+path,async r=>{
  commands.push(r.request().postDataJSON());data={...data,version:data.version+1};await r.fulfill({json:{version:data.version}});
 });
 await page.goto('/modules/work-mission-prayer');
 await expect(page.getByRole('heading',{name:'Your next gathering'})).toBeVisible();
 return {commands,setData:(value:Record<string,unknown>)=>{data=value as typeof data;},get data(){return data;}};
}
/** Opens a popover picker by its label and chooses one option. */
async function pick(scope:Page|ReturnType<Page['getByTestId']>,label:string,option:string){
 await scope.getByRole('button',{name:new RegExp('^'+label+' ')}).click();
 await scope.getByRole('option',{name:option}).click();
}
async function useMonthTextFallback(page:Page){
 await page.addInitScript(()=>{
  const descriptor=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'type')!;
  Object.defineProperty(HTMLInputElement.prototype,'type',{...descriptor,set(value:string){descriptor.set!.call(this,value==='month'?'text':value);}});
  const setAttribute=Element.prototype.setAttribute;
  Element.prototype.setAttribute=function(name:string,value:string){setAttribute.call(this,name,this instanceof HTMLInputElement&&name==='type'&&value==='month'?'text':value);};
 });
}
test('real client supports Home Schedule Me Manage across phone and tablet widths',async({page})=>{
 await setup(page);
 await page.getByRole('button',{name:'Schedule',exact:true}).click();
 await expect(page.getByRole('group',{name:'Days this week'})).toBeVisible();
 await page.getByRole('button',{name:'Month',exact:true}).click();
 await expect(page.getByRole('region',{name:'Monthly Morning Prayer gathering calendar'})).toBeVisible();
 await page.getByRole('button',{name:'Me',exact:true}).click();
 await expect(page.getByRole('button',{name:'Confirm hosting'})).toBeVisible();
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 await expect(page.getByText('Meeting link',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Recurring Zoom join link')).toBeHidden();
 for(const width of [320,390,768,1024]){
  await page.setViewportSize({width,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
 }
});
test('recurrence previews exact weekdays and requires confirmation before writing',async({page})=>{
 const f=await setup(page);await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 const panel=page.getByTestId('wm-bulk-schedule');
 await panel.locator('summary').click();
 await panel.getByLabel('First date').fill(nextDate());
 await panel.getByLabel('Last date').fill(nextDate());
 const labels=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
 await panel.getByLabel(labels[new Date(nextDate()+'T12:00:00Z').getUTCDay()],{exact:true}).check();
 await panel.getByRole('button',{name:'Preview selected dates'}).click();
 await expect(panel.getByRole('button',{name:/Save .* dates/})).toBeDisabled();
 await panel.getByLabel('I verified this selected range against the official schedule.').check();
 await panel.getByRole('button',{name:/Save .* dates/}).click();
 await expect.poll(()=>f.commands.length).toBe(1);
 expect(f.commands[0].occurrences).toHaveLength(1);
 expect(f.commands[0].occurrences[0].date).toBe(nextDate());
});
test('unpublished draft can be corrected and edits reset source attestation',async({page})=>{
 const f=await setup(page);await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 await page.getByRole('button',{name:'Materials',exact:true}).click();
 const panel=page.getByTestId('wm-revision-editor');
 await panel.locator('summary').click();
 await pick(panel,'Material to revise','Fictional draft title');
 await panel.getByLabel('I checked this revision against the approved source.').check();
 await panel.getByLabel('Title',{exact:true}).fill('Fictional corrected title');
 await expect(panel.getByLabel('I checked this revision against the approved source.')).not.toBeChecked();
 await panel.getByRole('button',{name:'Create reviewable correction'}).click();
 await expect.poll(()=>f.commands.length).toBe(1);
 expect(f.commands[0].action).toMatchObject({type:'material_draft',key:'reading-draft',sourceChecked:false,body:{title:'Fictional corrected title'}});
});
test('owner permissions use explicit capability choices',async({page})=>{
 const f=await setup(page);await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 await page.getByRole('button',{name:'People',exact:true}).click();
 const panel=page.getByTestId('wm-member-access');
 await pick(panel,'Member','Fictional Member · Fictional Group');
 await pick(panel,'Access level','Host');
 await expect(panel.getByRole('button',{name:'Access level Host',exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'Save access'}).click();
 await expect.poll(()=>f.commands.length).toBe(1);
 expect(f.commands[0].action).toMatchObject({type:'grant',memberId:id(11)});
 expect(f.commands[0].action.capabilities).toContain('volunteer_host');
 expect(f.commands[0].action.capabilities).not.toContain('review_requests');
});
test('member has no manager controls and denied refresh clears private state',async({page})=>{
 await setup(page,false);
 await expect(page.getByRole('button',{name:'Manage',exact:true})).toHaveCount(0);
 await page.route('**/api/morning-prayer?**',r=>r.fulfill({status:403,json:{error:'Access revoked'}}));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.locator('main [role=alert]')).toContainText('Access revoked');
 await expect(page.getByRole('heading',{name:'Your next gathering'})).toHaveCount(0);
});
test('older refresh cannot restore a private schedule after a newer denial',async({page})=>{
 const f=await setup(page);let release:()=>void=()=>{};
 const held=new Promise<void>(r=>{release=r;});let calls=0;
 await page.route('**/api/morning-prayer?**',async r=>{
  calls++;if(calls===1){await held;await r.fulfill({json:f.data}).catch(()=>{});}
  else await r.fulfill({status:403,json:{error:'Access revoked'}});
 });
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect.poll(()=>calls).toBe(1);
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.locator('main [role=alert]')).toContainText('Access revoked');release();
 await expect(page.getByRole('heading',{name:'Your next gathering'})).toHaveCount(0);
});

test('Manage starts with focused sections and closed setup forms',async({page})=>{
 await setup(page);await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 await expect(page.getByLabel('Start (Las Vegas)',{exact:true})).toBeHidden();
 await expect(page.getByLabel('Recurring Zoom join link')).toBeHidden();
 await expect(page.getByTestId('wm-revision-editor')).toHaveCount(0);
 await expect(page.getByTestId('wm-member-access')).toHaveCount(0);
 await page.getByRole('button',{name:'Materials',exact:true}).click();
 await expect(page.getByTestId('wm-bulk-schedule')).toHaveCount(0);
 await expect(page.getByLabel('Title',{exact:true})).toBeHidden();
 await expect(page.getByText('New reading or PWP',{exact:true})).toBeVisible();
});
test('PWP draft uses month and week choices without exposing database keys',async({page})=>{
 const f=await setup(page);await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 await page.getByRole('button',{name:'Materials',exact:true}).click();
 await page.getByText('New reading or PWP',{exact:true}).click();
 await expect(page.getByLabel('Unique material key')).toHaveCount(0);
 await page.getByLabel('PWP month').fill('2026-12');
 const weeks=page.getByRole('button',{name:/^Week Week/});
 await weeks.press('ArrowDown');
 const weekOptions=page.getByRole('listbox',{name:'Week',exact:true});
 await expect(weekOptions).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(weeks).toBeFocused();
 await pick(page,'Week','Week 3');
 await page.getByLabel('Title',{exact:true}).fill('Fictional December PWP');
 await page.getByLabel('Summary',{exact:true}).fill('Fictional source wording');
 await page.getByLabel('Activities or points (one per line, up to five)').fill('Fictional activity');
 await page.getByLabel('Source',{exact:true}).fill('Fictional approved chapter');
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect.poll(()=>f.commands.length).toBe(1);
 expect(f.commands[0].action).toMatchObject({type:'create_material',kind:'pwp',key:'pwp-2026-12-week-3',sourceChecked:false});
 await expect(page.getByLabel('Title',{exact:true})).toHaveValue('');
});
test('reading drafts receive separate private identifiers for each successful create',async({page})=>{
 const f=await setup(page);await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 await page.getByRole('button',{name:'Materials',exact:true}).click();
 await page.getByText('New reading or PWP',{exact:true}).click();
 await pick(page,'Type','Daily reading');
 for(let n=1;n<=2;n++){
  await page.getByLabel('Title',{exact:true}).fill('Fictional reading '+n);
  await page.getByLabel('Summary',{exact:true}).fill('Fictional source wording');
  await page.getByLabel('Activities or points (one per line, up to five)').fill('Fictional point');
  await page.getByLabel('Source',{exact:true}).fill('Fictional source');
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await expect.poll(()=>f.commands.length).toBe(n);
  await expect(page.getByLabel('Title',{exact:true})).toHaveValue('');
 }
 expect(f.commands[0].action.key).not.toBe(f.commands[1].action.key);
 expect(f.commands[0].action.key).toMatch(/^reading-[0-9a-f-]+$/);
});
test('accepted save with unavailable readback never reports a confirmed saved result',async({page})=>{
 const f=await setup(page);await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 const panel=page.getByTestId('wm-bulk-schedule');await panel.locator('summary').click();
 await panel.getByLabel('First date').fill(nextDate());await panel.getByLabel('Last date').fill(nextDate());
 await panel.getByLabel(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(nextDate()+'T12:00:00Z').getUTCDay()],{exact:true}).check();
 await panel.getByRole('button',{name:'Preview selected dates'}).click();
 await panel.getByLabel('I verified this selected range against the official schedule.').check();
 await page.route('**/api/morning-prayer?**',r=>r.fulfill({status:503,json:{error:'Refresh unavailable'}}));
 await panel.getByRole('button',{name:/Save .* dates/}).click();
 await expect.poll(()=>f.commands.length).toBe(1);
 await expect(page.locator('main [role=status]')).toContainText('Change accepted. Refresh to confirm the result.');
 await expect(page.locator('main [role=alert]')).toContainText('Refresh unavailable');
});
test('clean interface supports keyboard disclosure and phone/desktop evidence',async({page})=>{
 await setup(page);
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:'/tmp/lvz-wm-simple-home-phone.png'});
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 const summary=page.getByTestId('wm-bulk-schedule').locator('summary');
 await summary.focus();await page.keyboard.press('Enter');
 await expect(page.getByLabel('First date')).toBeVisible();
 await page.keyboard.press('Enter');
 await expect(page.getByLabel('First date')).toBeHidden();
 await page.screenshot({path:'/tmp/lvz-wm-simple-manage-phone.png'});
 await page.setViewportSize({width:1280,height:900});
 await page.screenshot({path:'/tmp/lvz-wm-simple-manage-desktop.png'});
});
test('publication keeps full source review available before the publish action',async({page})=>{
 const f=await setup(page);
 f.setData({...f.data,drafts:[{...f.data.materialCatalog[0],id:id(21),sourceState:'checked'}]} as any);
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 await page.getByRole('button',{name:'Materials',exact:true}).click();
 await expect(page.getByRole('button',{name:'Publish',exact:true})).toBeHidden();
 await page.getByText('Review draft',{exact:true}).click();
 await expect(page.getByText('Fictional point',{exact:true})).toBeVisible();
 await expect(page.getByText('Source: Fictional chapter 1',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 await expect.poll(()=>f.commands.length).toBe(1);
 expect(f.commands[0].action).toMatchObject({type:'material_publish',materialId:id(21)});
});
test('new material form blocks empty required details before sending a command',async({page})=>{
 const f=await setup(page);await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 await page.getByRole('button',{name:'Materials',exact:true}).click();
 await page.getByText('New reading or PWP',{exact:true}).click();
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect(page.getByLabel('Title',{exact:true})).toBeFocused();
 expect(f.commands).toHaveLength(0);
});
test('month text fallback keeps partial entries editable and loads only complete months',async({page})=>{
 await useMonthTextFallback(page);
 await setup(page);await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 const month=page.getByLabel('Month',{exact:true});
 const newYear = Number((await month.inputValue()).slice(0, 4)) + 1;
 const nextJanuary = newYear + '-01';
 const reads:string[]=[];
 page.on('request',request=>{if(request.url().includes('/api/morning-prayer?'))reads.push(request.url());});
 await expect(month).toHaveAttribute('type','text');
 await month.fill('2026-');
 await expect(month).toHaveValue('2026-');
 await expect(page.getByTestId('wm-bulk-schedule')).toBeVisible();
 expect(reads).toHaveLength(0);
 await month.fill('2026-99');
 await expect(month).toHaveValue('2026-99');
 expect(reads).toHaveLength(0);
 await month.fill(nextJanuary);
 await expect.poll(()=>reads.some(url=>url.includes('from='+nextJanuary+'-01&to='+nextJanuary+'-31'))).toBe(true);
 await expect(month).toHaveValue(nextJanuary);
 await expect(page.locator('main [role=alert]')).toHaveCount(0);
});
test('PWP text fallback rejects an invalid month before creating a draft',async({page})=>{
 await useMonthTextFallback(page);
 const f=await setup(page);await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 await page.getByRole('button',{name:'Materials',exact:true}).click();
 await page.getByText('New reading or PWP',{exact:true}).click();
 const month=page.getByLabel('PWP month');
 await expect(month).toHaveAttribute('type','text');
 await month.fill('2026-99');
 await page.getByLabel('Title',{exact:true}).fill('Fictional title');
 await page.getByLabel('Summary',{exact:true}).fill('Fictional summary');
 await page.getByLabel('Activities or points (one per line, up to five)').fill('Fictional point');
 await page.getByLabel('Source',{exact:true}).fill('Fictional source');
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect(month).toBeFocused();
 expect(await month.evaluate(element=>(element as HTMLInputElement).validity.patternMismatch)).toBe(true);
 expect(f.commands).toHaveLength(0);
});
test('persistent Home links home and a deliberate swipe changes tabs without wrapping',async({page})=>{
 await setup(page);
 await expect(page.getByRole('link',{name:'Home',exact:true})).toHaveAttribute('href','/members');
 const content=page.locator('main [data-testid=wm-content]');
 const swipe=async(dx:number,dy=0,ms=150)=>content.evaluate(async(el,[dx,dy,ms])=>{
  const touch=(x:number,y:number)=>new Touch({identifier:1,target:el,clientX:x,clientY:y});
  el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[touch(200,300)],changedTouches:[touch(200,300)]}));
  await new Promise(r=>setTimeout(r,ms));
  el.dispatchEvent(new TouchEvent('touchend',{bubbles:true,touches:[],changedTouches:[touch(200+dx,300+dy)]}));
 },[dx,dy,ms]);
 const current=()=>page.locator('nav[aria-label="Main navigation"] [aria-current=page]');
 await swipe(80);await expect(page.getByRole('heading',{name:'Your next gathering'})).toBeVisible();
 await swipe(-80);await expect(current()).toHaveText('Schedule');
 await swipe(-40);await expect(current()).toHaveText('Schedule');
 await swipe(-80,70);await expect(current()).toHaveText('Schedule');
 await swipe(-80,0,700);await expect(current()).toHaveText('Schedule');
});

test('January 4 ordinary member can see Materials and use Join before 7 AM Pacific',async({page})=>{
 const date='2027-01-04';
 const zoom='https://zoom.us/j/12345678901?pwd=Fictional.1';
 await page.clock.setFixedTime(new Date(vegasInstant(date,'06:29')));
 const f=await setup(page,false,date);
 const occ=f.data.occurrences[0];
 const member={...f.data,occurrences:[occ],upcoming:[occ],ownHosting:[],joinWindowMinutes:30,
  capabilities:['join_gathering','view_materials','view_schedule'],
  materials:[{key:'reading-member',kind:'reading',revision:1,body:{title:'Fictional reading',summary:'Fictional wording',items:['Fictional point'],sourceLabel:'Fictional chapter 2'}}]};
 f.setData({...member,meetingStates:[{occurrenceId:occ.id,ready:false,configured:false}]});
 await page.reload();
 const join=page.getByRole('button',{name:'Join the gathering'});
 await expect(page.getByRole('heading',{name:'Your next gathering'})).toBeVisible();
 await expect(join).toHaveCount(0);

 await page.clock.setFixedTime(new Date(vegasInstant(date,'06:45')));
 f.setData({...member,meetingStates:[{occurrenceId:occ.id,ready:true,configured:false}]});
 await page.reload();
 await expect(join.first()).toBeVisible();
 const more=page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true});
 await more.click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Materials',exact:true}).click();
 await expect(page.getByText('Fictional reading')).toBeVisible();
 await more.click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Overview',exact:true}).click();
 await page.route('**/api/morning-prayer/join',async route=>{
  expect(route.request().postDataJSON()).toEqual({occurrenceId:occ.id});
  await route.fulfill({json:{joinUrl:zoom}});
 });
 await page.route('https://zoom.us/**',route=>route.fulfill({contentType:'text/html',body:'<p>Fictional meeting destination</p>'}));
 await join.first().click();
 await expect(page).toHaveURL(zoom);
 await expect(page.getByText('Fictional meeting destination')).toBeVisible();
});
test('a manager saves one recurring Zoom link with a dotted passcode and can stop one date',async({page})=>{
 const f=await setup(page);
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 const panel=page.getByTestId('wm-meeting-access');
 await panel.locator('summary').click();
 await expect(panel.getByTestId('wm-series-state')).toHaveText(/Not set/);
 const save=panel.getByRole('button',{name:'Save recurring link'});
 await panel.getByLabel('Recurring Zoom join link').fill('https://us02web.zoom.us/j/12345678901?pwd=Fictional.1');
 await expect(save).toBeDisabled();
 await panel.getByLabel("I checked this is the gathering's current Zoom link.").check();
 await save.click();
 await expect.poll(()=>f.commands.length).toBe(1);
 expect(f.commands[0].action).toEqual({type:'set_series_meeting',url:'https://us02web.zoom.us/j/12345678901?pwd=Fictional.1'});
 await expect(panel.getByLabel('Recurring Zoom join link')).toHaveValue('');
 f.setData({...f.data,seriesMeeting:{set:true,setAt:new Date().toISOString()},meetingStates:[{occurrenceId:id(1),ready:false,configured:true,source:'series'}]});
 await page.getByRole('button',{name:'Schedule',exact:true}).first().click();
 await pick(panel,'Upcoming gathering','Confirmed date');
 await expect(panel.getByTestId('wm-date-meeting-state')).toHaveText(/recurring link/);
 page.once('dialog',d=>d.accept());
 await panel.getByRole('button',{name:'Stop joining this date'}).click();
 await expect.poll(()=>f.commands.length).toBe(2);
 expect(f.commands[1].action).toEqual({type:'revoke_meeting',occurrenceId:id(1)});
 expect(JSON.stringify(f.data)).not.toContain('Fictional.1');
});
test('hosting: change request carries a reason, a coordinator assigns a name only and pauses a member',async({page})=>{
 const f=await setup(page);
 const occ=f.data.occurrences[0];
 f.setData({...f.data,ownHosting:[{...occ,host:'You',isMine:true,hostConfirmed:true}],eligibleHosts:[{id:id(20),name:'Fictional Host',canSignIn:false}],pausedHosts:[]});
 await page.reload();
 await expect(page.getByRole('heading',{name:'Your next gathering'})).toBeVisible();
 await page.getByRole('button',{name:'Me',exact:true}).click();
 await page.getByRole('button',{name:'Request a change'}).click();
 await page.getByLabel('Reason (optional, only coordinators see it)').fill('Fictional\ntrip  ');
 await page.getByRole('button',{name:'Send request'}).click();
 await expect.poll(()=>f.commands.length).toBe(1);
 expect(f.commands[0].action).toEqual({type:'request_change',occurrenceId:id(1),note:'Fictional trip'});
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 await page.locator('summary').filter({hasText:/Tue|Wed|Thu|Fri|Sat|Sun|Mon/}).first().click();
 await page.getByRole('button',{name:/^Host /}).click();
 await expect(page.getByRole('option',{name:'Fictional Host (cannot sign in yet)'})).toBeVisible();
 await page.keyboard.press('Escape');
 await page.getByLabel('Or a name only, for someone not in LV Zion').fill('Fictional Guest');
 await page.getByRole('button',{name:'Assign name'}).click();
 await expect.poll(()=>f.commands.length).toBe(2);
 expect(f.commands[1].action).toEqual({type:'assign',occurrenceId:id(1),hostName:'Fictional Guest'});
 const pause=page.getByTestId('wm-host-pause');
 await pause.locator('summary').click();
 await pick(pause,'Member','Fictional Host');
 await pause.getByRole('button',{name:'Pause hosting'}).click();
 await expect.poll(()=>f.commands.length).toBe(3);
 expect(f.commands[2].action).toEqual({type:'pause_host',memberId:id(20)});
});
test('Home shows the event, reading link and the PWP week dated for today; a manager saves date details',async({page})=>{
 const f=await setup(page);
 const today=vegasToday(),[y,m]=today.split('-').map(Number),next=new Date(Date.UTC(y,m,1)).toISOString().slice(0,7);
 const back=new Date(Date.parse(today+'T12:00:00Z')-86400000).toISOString().slice(0,10),ahead=new Date(Date.parse(today+'T12:00:00Z')+86400000).toISOString().slice(0,10);
 const d=f.data as any,occ={...d.occurrences[0],eventLabel:'Fictional Feast Day',readingRef:'Fictional Book 3',readingTitle:'Fictional chapter',readingUrl:'https://watv.org/fictional/'};
 // The week dated for today is filed under next month's card, as happens near a month end.
 const pwp={key:'pwp-'+next+'-week-1',kind:'pwp',revision:1,startsOn:back,endsOn:ahead,body:{title:'Fictional theme',summary:'Fictional monthly quote',items:['Fictional weekly one','Fictional weekly two','Fictional monthly activity'],sourceLabel:'Fictional PWP card'}};
 f.setData({...d,occurrences:[occ],upcoming:[occ],materials:[pwp],materialCatalog:[pwp]});
 await page.reload();
 const hero=page.getByRole('region',{name:/Weekly focus/});
 await expect(hero.getByRole('heading',{name:/Weekly focus/})).toContainText(new Intl.DateTimeFormat('en-US',{month:'long',timeZone:'UTC'}).format(new Date(next+'-01T12:00:00Z')));
 await expect(hero.getByRole('button',{name:'Week 1'})).toHaveAttribute('aria-pressed','true');
 await expect(hero.getByRole('list',{name:'Week 1 activities'}).getByRole('listitem')).toHaveText(['Fictional weekly one','Fictional weekly two']);
 await expect(hero.getByText('About this month')).toBeVisible();
 await expect(hero.getByText('Fictional monthly activity')).toBeVisible();
 await expect(hero.getByRole('link',{name:'Record your PWP card'})).toHaveAttribute('href','https://wm.watv.org/login.wmc');
 await expect(page.getByTestId('wm-next-event')).toHaveText('Fictional Feast Day');
 await expect(page.getByRole('link',{name:'Fictional Book 3: Fictional chapter'}).first()).toHaveAttribute('href','https://watv.org/fictional/');
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 await page.getByRole('heading',{name:'Gatherings this month'}).waitFor();
 const row=page.locator('details').filter({has:page.getByTestId('wm-date-details')}).first();
 await row.locator('summary').click();
 const box=row.getByTestId('wm-date-details');
 await expect(box.getByLabel('Event (optional)')).toHaveValue('Fictional Feast Day');
 await box.getByLabel('Event (optional)').fill('');
 await box.getByLabel('Reading link (watv.org)').fill('https://english.watv.org/fictional');
 await box.getByRole('button',{name:'Save event and reading'}).click();
 await expect.poll(()=>f.commands.at(-1)?.action).toEqual({type:'date_details',occurrenceId:occ.id,eventLabel:'',readingRef:'Fictional Book 3',readingTitle:'Fictional chapter',readingUrl:'https://english.watv.org/fictional'});
 await page.getByRole('button',{name:'Materials',exact:true}).click();
 const dates=page.getByTestId('wm-pwp-dates');
 await dates.locator('summary').click();
 await pick(dates,'PWP week','week 1');
 await expect(dates.getByLabel('First day')).toHaveValue(back);
 await dates.getByLabel('Last day').fill(ahead);
 await dates.getByRole('button',{name:'Save week dates'}).click();
 await expect.poll(()=>f.commands.at(-1)?.action).toEqual({type:'pwp_dates',key:pwp.key,startsOn:back,endsOn:ahead});
});
test('yearly import: review the schedule file, save it in parts, then PWP weeks as drafts and publish',async({page})=>{
 const f=await setup(page);
 const saves:any[]=[];
 await page.route('**/api/morning-prayer/import/preview',async r=>{
  const rows=r.request().postDataJSON().rows as any[];
  await r.fulfill({json:{version:7,missing:['2027-01-08'],rows:rows.map((x,i)=>({date:x.date,kind:x.host.kind==='app_day'?'app_day':'gathering',
   hostName:x.host.name??null,match:x.host.kind==='name'?(i===1?'name':'member'):null,losesHost:i===2,eventLabel:x.eventLabel||null,
   status:i===1?'conflict':i===2?'update':'new'}))}});
 });
 await page.route('**/api/morning-prayer/import',async r=>{
  const body=r.request().postDataJSON();saves.push(body);
  await r.fulfill({json:{version:body.expectedVersion+1,added:body.action.rows?.length??body.action.weeks?.length??0,updated:0,unchanged:0,kept:[],published:2}});
 });
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Manage',exact:true}).click();
 const panel=page.getByTestId('wm-schedule-import');
 await panel.locator('summary').click();
 const lines=['Date,Host,Event,Daily Reading,Chapter Link,Chapter Title'];
 for(let i=0;i<70;i++){const d=new Date(Date.UTC(2027,0,4+i)).toISOString().slice(0,10);
  lines.push(d+','+(i===0?'B. Fictional Host':i===1?'Fictional Visitor':i===3?'PRAY DAILY APP':'VOLUNTEER')+','+(i===0?'Fictional Feast':'')+',Fictional 1,'+(i===2?'https://watv.org.example.com/x':'https://watv.org/f/')+',');}
 await panel.getByLabel('Schedule file (CSV)').setInputFiles({name:'schedule-2027.csv',mimeType:'text/csv',buffer:Buffer.from(lines.join('\n'))});
 await expect(panel.getByRole('list',{name:'Problems in the file'})).toContainText('not a watv.org page');
 await panel.getByRole('button',{name:'Review 70 dates'}).click();
 const review=panel.getByRole('definition');
 await expect(panel.getByText('Kept: changed in the app',{exact:true}).first()).toBeVisible();
 await expect(panel.getByText('1 dates would lose their host.')).toBeVisible();
 await expect(panel.getByRole('list',{name:'Dates to check'})).toContainText('Fictional Visitor (name only)');
 await expect(review.first()).toHaveText('68');
 const save=panel.getByRole('button',{name:'Save the schedule'});
 await expect(save).toBeDisabled();
 await panel.getByLabel('I checked these dates and hosts against the official schedule.').check();
 await save.click();
 await expect.poll(()=>saves.length).toBe(2);
 expect(saves.map(s=>[s.expectedVersion,s.action.type,s.action.rows.length,s.action.checked])).toEqual([[7,'schedule_import',62,true],[8,'schedule_import',8,true]]);
 expect(saves[0].action.rows[0]).toEqual({date:'2027-01-04',host:{kind:'name',name:'B. Fictional Host'},eventLabel:'Fictional Feast',readingRef:'Fictional 1',readingTitle:'',readingUrl:'https://watv.org/f/'});
 expect(saves[0].action.rows[3].host).toEqual({kind:'app_day'});
 await expect(page.getByText(/Schedule saved: 70 added/)).toBeVisible();
 await page.getByRole('button',{name:'Materials',exact:true}).click();
 const pwp=page.getByTestId('wm-pwp-import');
 await pwp.locator('summary').click();
 const head='Month,Week,Date,Weekly PWP #1,Weekly PWP #2,Monthly PWP #1,Monthly PWP #2,Monthly PWP #3';
 const row=(w:string,d:string)=>'1,'+w+','+d+',Fictional weekly one,Fictional weekly two,Fictional theme,Fictional quote,Fictional activity';
 await pwp.getByLabel('PWP file (CSV)').setInputFiles({name:'pwp-2027.csv',mimeType:'text/csv',buffer:Buffer.from([head,row('1W','12/28/2026'),row('1W','1/3/2027'),row('2W','1/4/2027')].join('\n'))});
 await pwp.getByLabel('I checked these weeks against the PWP card.').check();
 await pwp.getByRole('button',{name:'Save 2 weeks as drafts'}).click();
 await expect.poll(()=>saves.length).toBe(3);
 expect(saves[2].action.weeks.map((w:any)=>[w.key,w.startsOn,w.endsOn])).toEqual([['pwp-2027-01-week-1','2026-12-28','2027-01-03'],['pwp-2027-01-week-2','2027-01-04','2027-01-04']]);
 await pwp.getByRole('button',{name:'Publish all checked drafts'}).click();
 await expect.poll(()=>saves.at(-1)?.action).toEqual({type:'publish_checked'});
 await expect(page.getByText('Published 2 drafts.')).toBeVisible();
 void f;
});


test('volunteering drops a date that gains a host during refresh',async({page})=>{
 const f=await setup(page);
 f.setData({...f.data,openDates:f.data.occurrences});
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.getByRole('button',{name:'Schedule',exact:true}).click();
 const dates=page.getByRole('group',{name:'Open dates'});
 await dates.getByRole('checkbox').check();
 const submit=page.getByRole('button',{name:'Request to host',exact:true});
 await expect(submit).toBeEnabled();
 f.setData({...f.data,openDates:f.data.occurrences.map(o=>({...o,host:'Fictional Host'}))});
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(submit).toHaveCount(0);
 await expect(page.getByText('No open dates to host this month or next.')).toBeVisible();
 expect(f.commands).toHaveLength(0);
});


test('the compact overview keeps every date reachable on a 320px phone',async({page})=>{
 await page.setViewportSize({width:320,height:720});
 await setup(page);
 const strip=page.getByRole('group',{name:'The next seven days'});
 const dates=strip.getByRole('button');
 await expect(dates).toHaveCount(7);
 const boxes=await dates.evaluateAll(buttons=>buttons.map(button=>{
  const {width,height,top}=button.getBoundingClientRect();
  return {width,height,top};
 }));
 expect(boxes.every(({width,height})=>width>=44&&height>=44)).toBe(true);
 expect(boxes[4].top).toBeGreaterThan(boxes[0].top);
 await dates.last().focus();
 await page.keyboard.press('Enter');
 await expect(page.getByRole('heading',{name:'Host schedule'})).toBeVisible();
});

test('Duo keeps the schedule beside an open gathering and phones keep one pane',async({page})=>{
 const date='2027-01-04';
 await page.setViewportSize({width:669,height:951});
 await page.clock.setFixedTime(new Date(vegasInstant(date,'06:00')));
 const f=await setup(page,true,date);
 const later='2027-01-05';
 const second={...f.data.occurrences[0],id:id(2),date:later,originalDate:later,
  startsAt:vegasInstant(later,'07:00'),endsAt:vegasInstant(later,'07:30'),host:'Fictional second host'};
 f.setData({...f.data,occurrences:[...f.data.occurrences,second]});
 await page.evaluate(()=>dispatchEvent(new Event('focus')));
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Schedule',exact:true}).click();
 const list=page.getByTestId('wm-schedule-list');
 const pane=page.getByRole('region',{name:'Selected gathering'});
 const first=list.getByRole('button',{name:/Mon 4 · Open host/});
 const secondRow=list.getByRole('list',{name:'Gatherings this week'}).getByRole('button',{name:/Fictional second host/});
 const secondHost=pane.getByRole('heading',{name:'Hosted by Fictional second host',exact:true});
 await expect(secondRow).toBeVisible();
 await first.focus();
 await page.keyboard.press('Enter');
 const back=pane.getByRole('button',{name:'Schedule',exact:true});
 await expect(back).toBeFocused();
 await expect(pane.getByRole('button',{name:'Request to host this date'})).toBeVisible();

 for(const size of [{width:669,height:951},{width:951,height:669}]){
  await page.setViewportSize(size);
  await expect(list).toBeVisible();
  const [left,right]=await Promise.all([list.boundingBox(),pane.boundingBox()]);
  expect(left).not.toBeNull();
  expect(right).not.toBeNull();
  expect(Math.abs(left!.width-right!.width)).toBeLessThanOrEqual(1);
  expect(left!.x+left!.width).toBeLessThan(right!.x);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width+1);
 }

 await secondRow.press('Enter');
 await expect(secondHost).toBeVisible();
 await expect(pane.getByRole('button',{name:'Request to host this date'})).toHaveCount(0);

 for(const size of [{width:466,height:678},{width:390,height:844},{width:320,height:720}]){
  await page.setViewportSize(size);
  await expect(list).toBeHidden();
  await expect(secondHost).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width+1);
 }

 await page.setViewportSize({width:669,height:951});
 await page.evaluate(()=>document.documentElement.setAttribute('data-lvz-beside',''));
 await expect(list).toBeHidden();
 await expect(pane).toBeVisible();
 await page.evaluate(()=>document.documentElement.removeAttribute('data-lvz-beside'));
 await expect(list).toBeVisible();
 await back.click();
 await expect(pane).toHaveCount(0);
 await expect(secondRow).toBeFocused();
});

test('Work Mission chooses a team before loading, remembers it, and scopes every request',async({page})=>{
 const reads:string[]=[];
 const brothers=fixture(true),sisters=fixture(false);
 brothers.upcoming[0]={...brothers.upcoming[0],host:'Fictional Brothers Host'};
 sisters.upcoming[0]={...sisters.upcoming[0],host:'Fictional Sisters Host'};
 await page.route('**/api/morning-prayer**',async route=>{
  const url=new URL(route.request().url()),team=url.searchParams.get('team');
  expect(['brothers','sisters']).toContain(team);
  reads.push(url.pathname+'?team='+team);
  if(url.pathname.endsWith('/access'))return route.fulfill({status:403,json:{error:'Access denied'}});
  if(url.pathname.endsWith('/import/preview')){
   const rows=route.request().postDataJSON().rows as {date:string}[];
   return route.fulfill({json:{version:1,missing:[],rows:rows.map(({date})=>({date,status:'new',kind:'gathering',
    hostName:null,match:null,losesHost:false,eventLabel:null,movedTo:null,reviewKey:'fixture-date'}))}});
  }
  if(url.pathname.endsWith('/import'))return route.fulfill({json:{version:2,added:1}});
  if(url.pathname.endsWith('/command')||url.pathname.endsWith('/meeting'))return route.fulfill({json:{version:2}});
  return route.fulfill({json:{...(team==='brothers'?brothers:sisters),team}});
 });
 await page.goto('/modules/work-mission-teams-fixture');
 await expect(page.getByText('Choose a team to see its schedule.')).toBeVisible();
 expect(reads).toEqual([]);
 const team=page.getByRole('group',{name:'Team'});
 const chooseBrothers=team.getByRole('button',{name:'Brothers',exact:true});
 await expect(team.getByRole('button')).toHaveCount(2);
 await chooseBrothers.focus();
 await chooseBrothers.press('Enter');
 await expect(chooseBrothers).toHaveAttribute('aria-pressed','true');
 await expect(page).toHaveURL(/team=brothers$/);
 await expect(page.getByText('Fictional Brothers Host').first()).toBeVisible();
 if(process.env.LVZ_SCREENSHOT_DIR)await page.screenshot({path:process.env.LVZ_SCREENSHOT_DIR+'/work-mission-brothers.png',animations:'disabled'});
 await page.setViewportSize({width:951,height:850});
 await page.getByRole('navigation',{name:'Morning Prayer sections'}).getByRole('button',{name:'Me',exact:true}).click();
 await page.getByRole('button',{name:'Confirm hosting'}).click();
 await expect.poll(()=>reads.includes('/api/morning-prayer/command?team=brothers')).toBe(true);
 await page.getByRole('navigation',{name:'Morning Prayer sections'}).getByRole('button',{name:'Manage',exact:true}).click();
 await expect.poll(()=>reads.includes('/api/morning-prayer/access?team=brothers')).toBe(true);
 const meeting=page.getByTestId('wm-meeting-access');
 await meeting.locator('summary').click();
 await meeting.getByRole('button',{name:'Save joining window'}).click();
 await expect.poll(()=>reads.includes('/api/morning-prayer/meeting?team=brothers')).toBe(true);
 const schedule=page.getByTestId('wm-schedule-import');
 await schedule.locator('summary').click();
 await schedule.getByLabel('Schedule file (CSV)').setInputFiles({name:'fictional.csv',mimeType:'text/csv',
  buffer:Buffer.from('Date,Host,Event,Daily Reading,Chapter Link,Chapter Title\n2027-01-04,VOLUNTEER,,,,')});
 await schedule.getByRole('button',{name:'Review 1 dates'}).click();
 await schedule.getByLabel('I checked these dates and hosts against the official schedule.').check();
 await schedule.getByRole('button',{name:'Save the schedule'}).click();
 await expect.poll(()=>reads.includes('/api/morning-prayer/import?team=brothers')).toBe(true);
 expect(reads).toContain('/api/morning-prayer/import/preview?team=brothers');
 await page.getByRole('group',{name:'Team'}).getByRole('button',{name:'Sisters',exact:true}).click();
 await expect(page.getByText('Fictional Sisters Host').first()).toBeVisible();
 await expect(page.getByText('Fictional Brothers Host')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Confirm hosting'})).toHaveCount(0);
 for(const [width,height] of [[320,780],[390,844],[669,951]]){
  await page.setViewportSize({width,height});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const gathering=page.getByRole('region',{name:'Your next gathering'});
  const week=page.getByRole('region',{name:'This week'});
  const [left,right]=await Promise.all([gathering.boundingBox(),week.boundingBox()]);
  if(width>=669)expect(right!.x).toBeGreaterThan(left!.x);
  else expect(right!.x).toBeCloseTo(left!.x,0);
  if(process.env.LVZ_SCREENSHOT_DIR)await page.screenshot({path:process.env.LVZ_SCREENSHOT_DIR+'/work-mission-'+width+'.png',animations:'disabled'});
 }
 await page.goto('/modules/work-mission-teams-fixture');
 await expect(page.getByText('Fictional Sisters Host').first()).toBeVisible();
 await page.goto('/modules/work-mission-teams-fixture?team=brothers');
 await expect(page.getByText('Fictional Brothers Host').first()).toBeVisible();
 for(const query of ['team=invalid','team=brothers&team=sisters']){
  await page.goto('/modules/work-mission-teams-fixture?'+query);
  await expect(page.getByText('Choose a team to see its schedule.')).toBeVisible();
 }
});

test('changing teams clears an open gathering and suppresses an old Zoom response',async({page})=>{
 const date=vegasToday();
 const data=fixture(true,date);
 data.meetingStates[0]={occurrenceId:id(1),ready:true,configured:true};
 let releaseJoin!:()=>void;
 const holdJoin=new Promise<void>(resolve=>{releaseJoin=resolve;});
 const external:string[]=[];
 await page.route('https://**',r=>{external.push(r.request().url());return r.abort();});
 await page.route('**/api/morning-prayer?**',r=>r.fulfill({json:{...data,team:new URL(r.request().url()).searchParams.get('team')}}));
 await page.route('**/api/morning-prayer/join?team=brothers',async r=>{
  await holdJoin;
  await r.fulfill({json:{joinUrl:'https://example.zoom.us/j/123456789'}}).catch(()=>{});
 });
 await page.goto('/modules/work-mission-teams-fixture?team=brothers');
 await page.getByRole('button',{name:'View gathering'}).first().click();
 const joinRequested=page.waitForRequest(r=>r.url().includes('/api/morning-prayer/join?team=brothers'));
 await page.getByRole('button',{name:'Join the gathering'}).click();
 const oldJoin=await joinRequested;
 const aborted=page.waitForEvent('requestfailed',{predicate:r=>r===oldJoin});
 await page.getByRole('group',{name:'Team'}).getByRole('button',{name:'Sisters',exact:true}).click();
 await aborted;
 await expect(page.getByRole('heading',{name:'Your next gathering'})).toBeVisible();
 await expect(page.getByTestId('actual-gathering')).toHaveCount(0);
 releaseJoin();
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())));
 expect(external.filter(url=>url.includes('zoom.us'))).toEqual([]);
 await expect(page).toHaveURL(/team=sisters$/);
});


test('an expired team view offers to sign back in to the same team',async({page})=>{
 let expired=false;
 await page.route('**/api/morning-prayer?**',route=>{
  expect(new URL(route.request().url()).searchParams.get('team')).toBe('sisters');
  return expired?route.fulfill({status:401,json:{error:'Sign in to continue.'}}):route.fulfill({json:{...fixture(true),team:'sisters'}});
 });
 await page.goto('/modules/work-mission-teams-fixture?team=sisters');
 await expect(page.getByRole('heading',{name:'Your next gathering'})).toBeVisible();
 expired=true;
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.locator('main').getByRole('link',{name:'Sign in',exact:true})).toHaveAttribute('href','/sign-in?continue=work-mission-sisters');
 await expect(page.getByRole('heading',{name:'Your next gathering'})).toHaveCount(0);
});

test('the owner can appoint and remove a team leader who has no sign-in yet',async({page})=>{
 const records={brothers:{...fixture(true),team:'brothers'},sisters:{...fixture(true),team:'sisters'}};
 const appointments={brothers:false,sisters:false};
 const writes:{team:string;type:string;memberId:string}[]=[];
 await page.route('**/api/morning-prayer**',route=>{
  const url=new URL(route.request().url());
  const value=url.searchParams.get('team');
  if(value!=='brothers'&&value!=='sisters')return route.fulfill({status:400});
  const workspace=records[value];
  if(!url.pathname.endsWith('/access'))return route.fulfill({json:workspace});
  if(route.request().method()==='GET')return route.fulfill({json:{ownerId:id(10),version:workspace.version,members:[],
   teamLeaders:[{id:id(11),name:'Fictional Future Leader',appointed:appointments[value],canAppoint:true,accountLinked:false,signInReady:false}],
  }});
  const {action}=route.request().postDataJSON();
  writes.push({team:value,...action});
  appointments[value]=action.type==='team_leader_appoint';
  workspace.version++;
  return route.fulfill({json:{version:workspace.version}});
 });
 await page.setViewportSize({width:951,height:850});
 await page.goto('/modules/work-mission-teams-fixture?team=brothers');
 const openPeople=async()=>{
  await page.getByRole('navigation',{name:'Morning Prayer sections'}).getByRole('button',{name:'Manage',exact:true}).click();
  await page.getByRole('button',{name:'People',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Team leaders'})).toBeVisible();
 };
 await openPeople();
 await pick(page,'Appoint team leader','Fictional Future Leader · Waiting for linked sign-in');
 await page.getByRole('button',{name:'Appoint leader',exact:true}).click();
 const remove=page.getByRole('button',{name:'Remove team appointment for Fictional Future Leader'});
 await expect(remove).toBeVisible();
 expect(writes).toEqual([{team:'brothers',type:'team_leader_appoint',memberId:id(11)}]);

 await page.getByRole('group',{name:'Team'}).getByRole('button',{name:'Sisters',exact:true}).click();
 await openPeople();
 await expect(remove).toHaveCount(0);
 await page.getByRole('group',{name:'Team'}).getByRole('button',{name:'Brothers',exact:true}).click();
 await openPeople();
 await expect(remove).toBeVisible();
 page.once('dialog',dialog=>dialog.accept());
 await remove.click();
 await expect(remove).toHaveCount(0);
 expect(writes.at(-1)).toEqual({team:'brothers',type:'team_leader_remove',memberId:id(11)});
 await page.setViewportSize({width:320,height:780});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('first gathering setup opens the right controls and keeps team readiness separate',async({page})=>{
 const teams=['brothers','sisters'] as const;
 type Team=typeof teams[number];
 const today=vegasToday(),date=new Date(Date.UTC(+today.slice(0,4),+today.slice(5,7),4)).toISOString().slice(0,10);
 const version:Record<Team,number>={brothers:1,sisters:20};
 const booked=new Set<Team>(),confirmed=new Set<Team>(),linked=new Set<Team>();
 let canManage=true;
 const writes:{team:Team;type:string}[]=[];
 await page.route('**/api/morning-prayer**',async route=>{
  const url=new URL(route.request().url()),team=url.searchParams.get('team') as Team;
  expect(teams).toContain(team);
  const path=url.pathname.split('/').at(-1);
  if(path==='access'||(!canManage&&route.request().method()==='POST'))return route.fulfill({status:403,json:{error:'Access denied'}});
  const base=fixture(canManage,date),occ={...base.occurrences[0],verified:confirmed.has(team)};
  if(path==='morning-prayer'){
   const inMonth=url.searchParams.get('from')===date.slice(0,7)+'-01';
   return route.fulfill({json:{...base,team,version:version[team],ownHosting:[],upcoming:booked.has(team)?[occ]:[],
    occurrences:booked.has(team)&&inMonth?[occ]:[],seriesMeeting:canManage?{set:linked.has(team),setAt:null}:null}});
  }
  const payload=route.request().postDataJSON();
  expect(payload.expectedVersion).toBe(version[team]);
  if(path==='batch'){
   expect(payload.occurrences).toHaveLength(1);
   expect(payload.occurrences[0].date).toBe(date);
   booked.add(team);
  }else if(path==='command'){
   expect(payload.action).toEqual({type:'schedule',occurrenceId:occ.id,mode:'verify'});
   confirmed.add(team);
  }else if(path==='meeting'){
   expect(payload.action).toEqual({type:'set_series_meeting',url:'https://zoom.us/j/'+(team==='brothers'?'12345678901':'12345678902')});
   linked.add(team);
  }else throw new Error('Unexpected write: '+path);
  writes.push({team,type:path!});
  return route.fulfill({json:{version:++version[team]}});
 });
 await page.setViewportSize({width:320,height:800});
 await page.goto('/modules/work-mission-teams-fixture?team=brothers');
 const selectTeam=(team:Team)=>page.getByRole('group',{name:'Team'}).getByRole('button',{name:team==='brothers'?'Brothers':'Sisters',exact:true}).click();
 const home=async()=>{
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();
  await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Overview',exact:true}).click();
 };
 for(const team of teams){
  if(team==='sisters')await selectTeam(team);
  await expect(page.getByText('No gatherings scheduled yet')).toBeVisible();
  await page.getByRole('button',{name:'Add a gathering',exact:true}).click();
  const add=page.locator('#wm-add-gathering');
  await expect(add.locator('summary')).toBeFocused();
  await expect(add.getByLabel('Date',{exact:true})).toHaveValue('');
  const save=add.getByRole('button',{name:'Save gathering'});
  await expect(save).toBeDisabled();
  await add.getByLabel('Date',{exact:true}).fill(date);
  await save.click();
  const row=page.locator('#wm-managed-'+date);
  await expect(row.locator('summary')).toBeFocused();
  await expect(page.getByLabel('Month',{exact:true})).toHaveValue(date.slice(0,7));
  await row.getByRole('button',{name:'Confirm date'}).click();
  await expect(row.locator('summary')).toContainText('Open');
  await home();
  await page.getByRole('button',{name:'Recurring Zoom link needed'}).click();
  const meeting=page.getByTestId('wm-meeting-access'),link=meeting.getByLabel('Recurring Zoom join link');
  await expect(meeting.locator('summary')).toBeFocused();
  await expect(meeting.getByTestId('wm-series-state')).toHaveText('Not set.');
  await expect(link).toHaveValue('');
  const value='https://zoom.us/j/'+(team==='brothers'?'12345678901':'12345678902');
  await link.fill(value);
  await page.setViewportSize({width:669,height:951});
  await page.locator('.wd-sheep-button').click();
  const little=page.locator('dialog.wd-assist');
  await expect(little).toHaveAttribute('data-beside','true');
  await expect(link).toHaveValue(value);
  const [fieldBox,littleBox]=await Promise.all([link.boundingBox(),little.boundingBox()]);
  expect(fieldBox!.x+fieldBox!.width).toBeLessThanOrEqual(littleBox!.x);
  await little.getByRole('button',{name:'Close Little Assistant'}).click();
  await page.setViewportSize({width:320,height:800});
  await expect(link).toHaveValue(value);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  await meeting.getByLabel("I checked this is the gathering's current Zoom link.").check();
  await meeting.getByRole('button',{name:'Save recurring link'}).click();
  await expect(meeting.getByTestId('wm-series-state')).toHaveText(/Set\. Used/);
  await expect(link).toHaveValue('');
 }
 await selectTeam('brothers');
 await expect(page.getByRole('heading',{name:'Your next gathering'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Recurring Zoom link needed'})).toHaveCount(0);
 expect(writes).toEqual(teams.flatMap(team=>['batch','command','meeting'].map(type=>({team,type}))));

 canManage=false;
 booked.clear();
 linked.clear();
 await page.reload();
 for(const team of teams){
  if(team==='sisters')await selectTeam(team);
  await expect(page.getByText('No gatherings scheduled yet')).toBeVisible();
  await expect(page.getByRole('button',{name:'Add a gathering',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Recurring Zoom link needed'})).toHaveCount(0);
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();
  const more=page.getByRole('dialog',{name:'More options'});
  await expect(more.getByRole('button',{name:'Manage',exact:true})).toHaveCount(0);
  await more.getByRole('button',{name:'Overview',exact:true}).click();
 }
});
