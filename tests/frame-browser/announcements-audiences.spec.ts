// Announcements with audiences at phone and Duo-inner size: Pinned, Latest and Starting later sections, the
// audience picker, public and TV switches only for notices to everyone (never pre-ticked), and the app's own
// confirmation sheet for Remove. Fictional data only; the harness is scripts/test-app-frame-browser.mjs.
import {test,expect,type Page} from '@playwright/test';

const shots=process.env.LVZ_SCREENSHOT_DIR;
const id=(n:number)=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const GROUP='22222222-2222-4222-8222-000000000001',UNIT='33333333-3333-4333-8333-000000000001';
const item=(n:number,extra:Record<string,unknown>={})=>({id:id(n),title:`Fictional notice ${n}`,body:'A made-up message.',link:null,public:false,onTv:false,pinned:false,
 startsOn:null,endsOn:null,createdAt:'2026-12-16T18:00:00Z',audience:{kind:'everyone',id:null,name:null},canRemove:true,canPin:true,...extra});
const workspace=(manager:boolean,acknowledgments=false)=>({today:'2026-12-18',canPost:true,canPostEveryone:manager,
 groups:[{id:GROUP,name:'Demo Group A',units:[{id:UNIT,name:'Demo Unit A1'}]}],departments:manager?[{id:'66666666-6666-4666-8666-000000000001',name:'Demo Hospitality'}]:[],
 items:[item(1,{pinned:true,public:true,onTv:true,link:'https://example.invalid/notice',...(acknowledgments?{canAcknowledge:true}:{})}),item(2,{audience:{kind:'group',id:GROUP,name:'Demo Group A'}}),item(3,{startsOn:'2026-12-25',public:manager,onTv:manager}),item(4,{public:true,onTv:manager,held:manager})]});

async function open(page:Page,manager:boolean,sent:unknown[],acknowledgments=false){
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));
 await page.route('**/api/members/experience',r=>r.fulfill({json:{modules:[],activities:[],notifications:[],favorites:[],favoriteVersion:0}}));
 await page.route('**/api/announcements',r=>r.fulfill({json:workspace(manager,acknowledgments)}));
 await page.route('**/api/announcements/command',async r=>{sent.push(r.request().postDataJSON());await r.fulfill({json:{ok:true,id:id(9)}});});
 await page.goto('/modules/announcements');
}

for(const [size,viewport] of [['phone',{width:390,height:664}],['duo-inner',{width:760,height:700}]] as const)test.describe(size,()=>{
 test.use({viewport});

 test('Manager: sections, audience picker, deliberate public and TV switches',async({page})=>{
  const sent:Record<string,unknown>[]=[];await open(page,true,sent,true);
  for(const name of ['Pinned','Latest','Starting later'])await expect(page.getByRole('heading',{level:2,name,exact:true})).toBeVisible();
  await expect(page.getByText('Everyone and public').first()).toBeVisible();
  await expect(page.getByText('Demo Group A',{exact:true})).toBeVisible();
  await expect(page.getByText('Starts Fri, Dec 25')).toBeVisible();
  await expect(page.getByRole('button',{name:'Unpin'})).toHaveCount(1);
  await expect(page.getByText('Held for review')).toHaveCount(1);
  const pinned=page.getByRole('region',{name:'Pinned'});
  await expect(pinned.getByText('Everyone and public',{exact:true})).toBeVisible();
  await expect(pinned.getByText('Public',{exact:true})).toHaveCount(0);
  await expect(pinned.getByText('On the TV',{exact:true})).toBeVisible();
  await expect(pinned.getByRole('link',{name:'Open link'})).toHaveAttribute('href','https://example.invalid/notice');
  const scheduled=page.getByRole('region',{name:'Starting later'});
  await expect(scheduled.getByText('TV scheduled',{exact:true})).toBeVisible();
  await expect(scheduled.getByText('Everyone and public',{exact:true})).toHaveCount(0);
  const held=page.locator('#notice-'+id(4));
  await expect(held.getByText('On the TV',{exact:true})).toHaveCount(0);
  await expect(held.getByText('Everyone and public',{exact:true})).toHaveCount(0);
  for(const target of [
   page.getByRole('link',{name:'Open link'}),
   page.getByRole('button',{name:'Got it',exact:true}).first(),
   page.getByRole('button',{name:'Unpin'}),
   page.getByRole('button',{name:'Release'}),
   page.getByRole('button',{name:'Remove',exact:true}).first(),
  ]){
   const box=await target.boundingBox();
   expect(box?.width).toBeGreaterThanOrEqual(44);
   expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole('button',{name:'Release'}).click();
  await expect.poll(()=>sent.at(-1)).toMatchObject({op:'release',id:id(4)});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if(shots)await page.screenshot({path:`${shots}/announcements-audiences-${size}.png`,animations:'disabled'});

  await page.getByRole('button',{name:'New announcement'}).click();
  const sheet=page.getByRole('dialog',{name:'New announcement'});
  await expect(sheet.getByRole('textbox',{name:'Title'})).toBeFocused();
  const publicly=sheet.getByRole('checkbox',{name:/Also show publicly/}),tv=sheet.getByRole('checkbox',{name:/Show on the church TV/});
  const close=sheet.getByRole('button',{name:'Close new announcement'});
  // The wide sheet scales in from 96%; measure the settled interactive target.
  await expect.poll(async()=>{
   const box=await close.boundingBox();
   return box?Math.min(box.width,box.height):0;
  }).toBeGreaterThanOrEqual(44);
  for(const label of await sheet.locator('.an-check').all()){
   const box=await label.boundingBox();
   expect(box?.width).toBeGreaterThanOrEqual(44);
   expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  await expect(publicly).not.toBeChecked();await expect(tv).not.toBeChecked();
  if(shots)await page.screenshot({path:`${shots}/announcements-new-${size}.png`,animations:'disabled'});
  await sheet.getByRole('textbox',{name:'Title'}).fill('Fictional shit notice');
  await publicly.check();
  await expect(sheet.getByText('A manager must release it before it can appear',{exact:false})).toBeVisible();
  await publicly.uncheck();
  await sheet.getByRole('textbox',{name:'Title'}).fill('Fictional unit notice');
  await sheet.getByRole('button',{name:/Who is it for/}).click();
  await page.getByRole('option',{name:'Demo Group A · Demo Unit A1'}).click();
  await expect(publicly).toHaveCount(0);await expect(tv).toHaveCount(0);
  await sheet.getByRole('button',{name:'Post announcement'}).click();
  await expect(sheet).toBeHidden();
  expect(sent.at(-1)).toMatchObject({op:'post',title:'Fictional unit notice',audience:{kind:'unit',id:UNIT},public:false,onTv:false,pinned:false});

  await page.getByRole('button',{name:'Remove'}).first().click();
  const confirm=page.getByRole('dialog',{name:'Remove announcement'});
  await expect(confirm.getByRole('button',{name:'Keep it'})).toBeFocused();
  await confirm.getByRole('button',{name:'Keep it'}).click();
  await expect(confirm).toBeHidden();
  const before=sent.length;
  await page.getByRole('button',{name:'Remove'}).first().click();
  await confirm.getByRole('button',{name:'Remove',exact:true}).click();
  await expect(confirm).toBeHidden();
  expect(sent.length).toBe(before+1);expect(sent.at(-1)).toMatchObject({op:'remove',id:id(1)});
 });

 test('Group leader: posts only to their group and units, no public or TV switch',async({page})=>{
  const sent:Record<string,unknown>[]=[];await open(page,false,sent);
  await expect(page.getByText('Public',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Release'})).toHaveCount(0);
  await page.getByRole('button',{name:'New announcement'}).click();
  const sheet=page.getByRole('dialog',{name:'New announcement'});
  await expect(sheet.getByRole('checkbox',{name:/Also show publicly/})).toHaveCount(0);
  await sheet.getByRole('button',{name:/Who is it for/}).click();
  await expect(page.getByRole('option')).toHaveText(['Demo Group A','Demo Group A · Demo Unit A1']);
  await page.getByRole('option',{name:'Demo Group A',exact:true}).click();
  await expect(page.getByRole('option')).toHaveCount(0);
  await sheet.getByRole('textbox',{name:'Title'}).fill('Fictional group notice');
  await sheet.getByRole('checkbox',{name:/Pin to the top/}).check();
  await sheet.getByRole('button',{name:'Post announcement'}).click();
  await expect(sheet).toBeHidden();
  expect(sent.at(-1)).toMatchObject({audience:{kind:'group',id:GROUP},public:false,onTv:false,pinned:true});
 });
});

test('Got it retries a lost response, confirms once, and clears a notice after audience access changes',async({page})=>{
 await open(page,false,[]);
 let saved=false;
 let revoked=false;
 const requests:unknown[]=[];
 await page.route('**/api/announcements',r=>r.fulfill({json:{...workspace(false),items:[
  item(1,{canAcknowledge:!revoked,acknowledged:saved,acknowledgmentCount:14}),
  ...(!revoked?[item(2,{canAcknowledge:true})]:[]),
 ]}}));
 await page.route('**/api/announcements/command',async r=>{
  const input=r.request().postDataJSON();
  requests.push(input);
  if(input.id===id(2)){
   revoked=true;
   return r.fulfill({status:404,json:{error:'That announcement is no longer available for acknowledgment.'}});
  }
  if(!saved){
   saved=true;
   return r.abort('connectionreset');
  }
  return r.fulfill({json:{ok:true,id:input.id}});
 });
 await page.reload();
 const buttons=page.getByRole('button',{name:'Got it',exact:true});
 await buttons.first().focus();
 await page.keyboard.press('Enter');
 await expect(page.getByText('Could not confirm. Tap Got it to retry.')).toBeVisible();
 await buttons.first().click();
 await expect(page.getByRole('button',{name:'Acknowledged',exact:true})).toHaveAttribute('aria-disabled','true');
 await expect(page.getByRole('status').filter({hasText:'Acknowledgment saved.'})).toHaveCount(1);
 expect(requests).toEqual([{op:'acknowledge',id:id(1)},{op:'acknowledge',id:id(1)}]);
 // Reopen the notice from the same destination Talk Activity links to.
 await page.goto('/modules/announcements#notice-'+id(1));
 await page.reload();
 const linked=page.locator('#notice-'+id(1));
 await expect(linked).toBeFocused();
 await expect(linked.getByRole('button',{name:'Acknowledged'})).toBeDisabled();
 expect(requests).toHaveLength(2);
 await expect(page.getByText('14 acknowledgments')).toHaveCount(0);
 await page.locator('#notice-'+id(2)).getByRole('button',{name:'Got it',exact:true}).click();
 await expect(page.getByText('Fictional notice 2',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('main').getByRole('alert')).toHaveText('That announcement is no longer available for acknowledgment.');
 expect(requests.at(-1)).toEqual({op:'acknowledge',id:id(2)});
 await page.goto('/modules/announcements#notice-'+id(2));
 await page.reload();
 await expect(page.getByRole('status').filter({hasText:'This announcement is no longer available.'})).toBeVisible();
 await page.goto('/modules/announcements#notice-'+id(1));
 await expect(linked).toBeFocused();
 await expect(page.getByText('This announcement is no longer available.')).toHaveCount(0);
});

test('Got it counts stay within the current manager workspace and missing migration hides controls',async({page})=>{
 await open(page,true,[]);
 await expect(page.getByRole('heading',{name:'Announcements',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Got it',exact:true})).toHaveCount(0);
 await expect(page.getByText('Fictional notice 1',{exact:true})).toBeVisible();

 let status=200;
 let manager=true;
 await page.route('**/api/announcements',r=>{
  expect(r.request().headers()['x-lvz-announcements-acknowledgments']).toBe('1');
  return r.fulfill({status,json:status===403?{error:'Forbidden'}:{
   ...workspace(manager),items:[item(1,{canAcknowledge:true,acknowledgmentCount:0})],
  }});
 });
 await page.reload();
 await expect(page.getByText('0 acknowledgments',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Got it',exact:true})).toBeVisible();
 manager=false;
 await page.getByRole('button',{name:'Refresh'}).click();
 await expect(page.getByText('0 acknowledgments',{exact:true})).toHaveCount(0);
 await expect(page.getByText('Fictional notice 1',{exact:true})).toBeVisible();
 status=403;
 await page.getByRole('button',{name:'Refresh'}).click();
 await expect(page.getByRole('main').getByRole('alert')).toHaveText('Announcements are not available for this account.');
 await expect(page.getByText('Fictional notice 1',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'New announcement'})).toHaveCount(0);
});

test('Narrow Announcements sheet keeps long labels readable and retries a failed removal',async({page})=>{
 await page.setViewportSize({width:320,height:640});
 await open(page,true,[]);
 const longGroup='Fictional hospitality and building access group for Saturday volunteers';
 await page.route('**/api/announcements',r=>r.fulfill({json:{
  ...workspace(true),groups:[{id:GROUP,name:longGroup,units:[]}],
  items:[item(1,{title:'Fictional'.repeat(13),canAcknowledge:true})],
 }}));
 const attempts:unknown[]=[];
 await page.route('**/api/announcements/command',async r=>{
  attempts.push(r.request().postDataJSON());
  await r.fulfill(attempts.length===1?{status:503,json:{error:'Try removing this announcement again.'}}:{json:{ok:true,id:id(1)}});
 });
 await page.reload();
 await page.evaluate(()=>{
  const root=document.documentElement;
  const style=getComputedStyle(root);
  for(const size of ['xs','sm','md','lg','xl','2xl','3xl']){
   const token='--lvz-text-'+size;
   root.style.setProperty(token,parseFloat(style.getPropertyValue(token))*2+'px');
  }
 });
 await page.getByRole('button',{name:'New announcement'}).click();
 const composer=page.getByRole('dialog',{name:'New announcement'});
 await expect(composer.getByRole('textbox',{name:'Title'})).toBeFocused();
 await composer.getByRole('button',{name:/Who is it for/}).press('ArrowDown');
 await page.getByRole('listbox').press('ArrowDown');
 await page.getByRole('listbox').press('Enter');
 await expect(composer.getByRole('button',{name:/Who is it for/})).toContainText(longGroup);
 expect(await composer.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await page.keyboard.press('Escape');
 await expect(composer).toBeHidden();
 await page.getByRole('button',{name:'Remove',exact:true}).click();
 const confirm=page.getByRole('dialog',{name:'Remove announcement'});
 expect(await confirm.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await confirm.getByRole('button',{name:'Remove',exact:true}).click();
 await expect(confirm.getByRole('alert')).toHaveText('Try removing this announcement again.');
 await confirm.getByRole('button',{name:'Remove',exact:true}).click();
 await expect(confirm).toBeHidden();
 expect(attempts).toHaveLength(2);
 expect(attempts[1]).toEqual(attempts[0]);
});

test('Duo pairs current notice groups only with enough reading space',async({page})=>{
 await page.setViewportSize({width:466,height:678});
 await open(page,true,[]);
 const body='Long fictional announcement. '.repeat(16)+'End of the notice.';
 let member=false;
 let hasPinned=true;
 await page.route('**/api/announcements',r=>r.fulfill({json:{
  ...workspace(!member),canPost:!member,items:[
   ...(hasPinned?[item(1,{pinned:true,body,canRemove:!member,canPin:!member,canAcknowledge:true})]:[]),
   item(2,{canRemove:!member,canPin:!member}),
   ...(!member?[item(3,{startsOn:'2026-12-25'})]:[]),
  ],
 }}));
 await page.reload();
 const pinned=page.getByRole('region',{name:'Pinned'});
 const latest=page.getByRole('region',{name:'Latest'});
 const countColumns=()=>page.locator('.an-current').evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length);
 for(const [width,height,columns] of [[320,640,1],[390,844,1],[466,678,1],[669,951,2],[951,669,2]]){
  await page.setViewportSize({width,height});
  await expect.poll(countColumns).toBe(columns);
  await expect(pinned.getByText(/End of the notice/)).toBeVisible();
  await expect(latest.getByText('Fictional notice 2')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.setViewportSize({width:669,height:951});
 await page.evaluate(()=>document.documentElement.setAttribute('data-lvz-beside',''));
 await expect.poll(countColumns).toBe(1);
 await page.evaluate(()=>{
  const root=document.documentElement;
  root.removeAttribute('data-lvz-beside');
  root.dataset.lvzScheme='dark';
  root.style.setProperty('--lvz-text-md','32px');
  root.style.setProperty('--lvz-text-sm','28px');
 });
 await expect.poll(countColumns).toBe(1);
 await page.evaluate(()=>{
  document.documentElement.style.removeProperty('--lvz-text-md');
  document.documentElement.style.removeProperty('--lvz-text-sm');
 });
 await expect.poll(countColumns).toBe(2);
 await pinned.getByRole('button',{name:'Remove',exact:true}).click();
 const confirm=page.getByRole('dialog',{name:'Remove announcement'});
 await expect(confirm.getByRole('button',{name:'Keep it'})).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(confirm).toBeHidden();

 member=true;
 await page.reload();
 await expect.poll(countColumns).toBe(2);
 await expect(page.getByRole('button',{name:'New announcement'})).toHaveCount(0);
 await expect(page.getByRole('region',{name:'Starting later'})).toHaveCount(0);
 await pinned.getByRole('button',{name:'Got it'}).focus();
 await expect(pinned.getByRole('button',{name:'Got it'})).toBeFocused();

 hasPinned=false;
 await page.reload();
 await expect.poll(countColumns).toBe(1);
 await expect(pinned).toHaveCount(0);
});
