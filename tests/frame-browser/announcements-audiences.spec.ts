// Announcements with audiences at phone and Duo-inner size: Pinned, Latest and Starting later sections, the
// audience picker, public and TV switches only for notices to everyone (never pre-ticked), and the app's own
// confirmation sheet for Remove. Fictional data only; the harness is scripts/test-app-frame-browser.mjs.
import {test,expect,type Page} from '@playwright/test';

const shots=process.env.LVZ_SCREENSHOT_DIR;
const id=(n:number)=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const GROUP='22222222-2222-4222-8222-000000000001',UNIT='33333333-3333-4333-8333-000000000001';
const item=(n:number,extra:Record<string,unknown>={})=>({id:id(n),title:`Fictional notice ${n}`,body:'A made-up message.',link:null,public:false,onTv:false,pinned:false,
 startsOn:null,endsOn:null,createdAt:'2026-12-16T18:00:00Z',audience:{kind:'everyone',id:null,name:null},canRemove:true,canPin:true,...extra});
const workspace=(manager:boolean)=>({today:'2026-12-18',canPost:true,canPostEveryone:manager,
 groups:[{id:GROUP,name:'Demo Group A',units:[{id:UNIT,name:'Demo Unit A1'}]}],departments:manager?[{id:'66666666-6666-4666-8666-000000000001',name:'Demo Hospitality'}]:[],
 items:[item(1,{pinned:true,public:true,onTv:true}),item(2,{audience:{kind:'group',id:GROUP,name:'Demo Group A'}}),item(3,{startsOn:'2026-12-25'}),item(4,{public:true,held:manager})]});

async function open(page:Page,manager:boolean,sent:unknown[]){
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));
 await page.route('**/api/members/experience',r=>r.fulfill({json:{modules:[],activities:[],notifications:[],favorites:[],favoriteVersion:0}}));
 await page.route('**/api/announcements',r=>r.fulfill({json:workspace(manager)}));
 await page.route('**/api/announcements/command',async r=>{sent.push(r.request().postDataJSON());await r.fulfill({json:{ok:true,id:id(9)}});});
 await page.goto('/modules/announcements');
}

for(const [size,viewport] of [['phone',{width:390,height:664}],['duo-inner',{width:760,height:700}]] as const)test.describe(size,()=>{
 test.use({viewport});

 test('Manager: sections, audience picker, deliberate public and TV switches',async({page})=>{
  const sent:Record<string,unknown>[]=[];await open(page,true,sent);
  for(const name of ['Pinned','Latest','Starting later'])await expect(page.getByRole('heading',{level:2,name,exact:true})).toBeVisible();
  await expect(page.getByText('Everyone and public').first()).toBeVisible();
  await expect(page.getByText('Demo Group A',{exact:true})).toBeVisible();
  await expect(page.getByText('Starts Fri, Dec 25')).toBeVisible();
  await expect(page.getByRole('button',{name:'Unpin'})).toHaveCount(1);
  await expect(page.getByText('Held for review')).toHaveCount(1);
  await page.getByRole('button',{name:'Release'}).click();
  await expect.poll(()=>sent.at(-1)).toMatchObject({op:'release',id:id(4)});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if(shots)await page.screenshot({path:`${shots}/announcements-audiences-${size}.png`,animations:'disabled'});

  await page.getByRole('button',{name:'New announcement'}).click();
  const sheet=page.getByRole('dialog',{name:'New announcement'});
  await expect(sheet).toBeVisible();
  const publicly=sheet.getByRole('checkbox',{name:/Also show publicly/}),tv=sheet.getByRole('checkbox',{name:/Show on the church TV/});
  await expect(publicly).not.toBeChecked();await expect(tv).not.toBeChecked();
  if(shots)await page.screenshot({path:`${shots}/announcements-new-${size}.png`,animations:'disabled'});
  await sheet.getByRole('textbox',{name:'Title'}).fill('Fictional shit notice');
  await publicly.check();
  await expect(sheet.getByText('This has words that hold it for review.',{exact:false})).toBeVisible();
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
  await expect(confirm).toBeVisible();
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
