// Announcements and Contacts at phone and computer size: shared margins and heading, and a main action that
// never sits on the empty message. Fictional data only; the harness is scripts/test-app-frame-browser.mjs.
// LVZ_SCREENSHOT_DIR=<folder> also saves each state in light and dark.
import {test,expect,type Locator,type Page} from '@playwright/test';

const shots=process.env.LVZ_SCREENSHOT_DIR;
const sizes=[['phone',{width:390,height:664}],['desktop',{width:1400,height:723}]] as const;
const GUTTER=16;

async function capture(page:Page,name:string){
 if(!shots)return;
 for(const colorScheme of ['light','dark'] as const){
  await page.emulateMedia({colorScheme});
  // The app's theme script sets this; the harness has no theme script.
  await page.evaluate(dark=>{if(dark)document.documentElement.dataset.lvzScheme='dark';else delete document.documentElement.dataset.lvzScheme;},colorScheme==='dark');
  await page.screenshot({path:`${shots}/${name}-${colorScheme}.png`,animations:'disabled'});
 }
 await page.emulateMedia({colorScheme:'light'});
 await page.evaluate(()=>{delete document.documentElement.dataset.lvzScheme;});
}
async function frame(page:Page){
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));
 await page.route('**/api/members/experience',r=>r.fulfill({json:{modules:[],activities:[],notifications:[],favorites:[],favoriteVersion:0}}));
}
const box=async(target:Locator)=>{const b=await target.boundingBox();if(!b)throw Error('Not on screen');return b;};
async function apart(a:Locator,b:Locator){
 const [x,y]=[await box(a),await box(b)];
 expect(x.y>=y.y+y.height||y.y>=x.y+x.height||x.x>=y.x+y.width||y.x>=x.x+x.width,'the two must not overlap').toBe(true);
}
const fits=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
const toEnd=(page:Page)=>page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));

const notice=(n:number,canRemove:boolean)=>({id:`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`,title:`Fictional notice ${n}`,
 body:'A made-up message that is long enough to wrap onto a second line on a phone.',link:n===1?'https://example.invalid/notice':null,public:n%2===1,
 endsOn:n===1?'2026-12-31':null,createdAt:'2026-12-16T18:00:00Z',canRemove});
async function openAnnouncements(page:Page,canPost:boolean,count:number){
 await frame(page);
 await page.route('**/api/announcements',r=>r.fulfill({json:{today:'2026-12-16',canPost,items:Array.from({length:count},(_,i)=>notice(i+1,canPost))}}));
 await page.goto('/modules/announcements');
}

const person=(n:number)=>({id:`22222222-2222-4222-8222-${String(n).padStart(12,'0')}`,version:1,name:`Example Person ${n}`,ownerId:'33333333-3333-4333-8333-000000000001',
 lifecycle:'active',preferred:'phone',doNotContact:false,archived:false});
async function openContacts(page:Page,count:number){
 await frame(page);
 await page.route('**/api/contacts/workspace',r=>r.fulfill({json:{memberId:'33333333-3333-4333-8333-000000000001',canCreate:true,contacts:Array.from({length:count},(_,i)=>person(i+1)),nextCursor:null}}));
 await page.route('**/api/contacts/agenda',r=>r.fulfill({json:[]}));
 await page.goto('/modules/contacts');
}

for(const [size,viewport] of sizes)test.describe(size,()=>{
 test.use({viewport});

 for(const [who,canPost] of [['manager',true],['member',false]] as const)for(const count of [0,8]){
  test(`Announcements for a ${who}, ${count?'with notices':'empty'}: heading and margins`,async({page})=>{
   await openAnnouncements(page,canPost,count);
   const heading=page.getByRole('heading',{level:1,name:'Announcements',exact:true});
   await expect(heading).toBeVisible();
   const content=count?page.locator('.an-list'):page.locator('.ui-empty-state');
   await expect(content).toBeVisible();
   const [title,body]=[await box(heading),await box(content)];
   expect(body.x).toBeGreaterThanOrEqual(GUTTER);
   expect(body.x+body.width).toBeLessThanOrEqual(viewport.width-GUTTER);
   expect(Math.abs(title.x-body.x)).toBeLessThanOrEqual(1);
   expect(body.y).toBeGreaterThanOrEqual(title.y+title.height);
   expect(await fits(page)).toBe(true);
   const post=page.getByRole('button',{name:'New announcement'});
   await expect(post).toHaveCount(canPost?1:0);
   await expect(page.getByRole('button',{name:'Remove',exact:true})).toHaveCount(canPost?count:0);
   await capture(page,`announcements-${who}-${count?'list':'empty'}-${size}`);
   if(canPost){
    if(count)await toEnd(page);
    await apart(post,count?page.locator('.an-item').last():content);
   }
  });
 }

 test('Contacts: the main action never covers the empty message',async({page})=>{
  await openContacts(page,0);
  const add=page.getByRole('button',{name:'Add contact'}),message=page.getByText('People you add appear here with their next step.');
  await expect(message).toBeVisible();
  await expect(add).toHaveCount(1);
  await capture(page,`contacts-empty-${size}`);
  await apart(add,page.getByText('No contacts yet'));
  await apart(add,message);
  await message.scrollIntoViewIfNeeded();
  await apart(add,message);
  expect(await fits(page)).toBe(true);
  await add.click();
  await expect(page.getByRole('heading',{name:'Add contact'})).toBeVisible();
 });

 test('Contacts: a search without a match keeps its message clear too',async({page})=>{
  await openContacts(page,3);
  await page.getByPlaceholder('Search names').fill('Nobody');
  const message=page.getByText('Change the search or status, or load more contacts.');
  await expect(message).toBeVisible();
  await apart(page.getByRole('button',{name:'Add contact'}),message);
 });

 test('Contacts: with contacts the action stays pinned and the end of the list scrolls clear',async({page})=>{
  await openContacts(page,12);
  const add=page.getByRole('button',{name:'Add contact'});
  await expect(page.getByRole('button',{name:/Example Person 12/})).toBeVisible();
  const before=await box(add);
  expect(before.y+before.height).toBeLessThanOrEqual(viewport.height);
  await capture(page,`contacts-list-${size}`);
  await toEnd(page);
  expect((await box(add)).y).toBeCloseTo(before.y,0);
  await apart(add,page.getByText(/^12 contacts shown/));
 });
});
