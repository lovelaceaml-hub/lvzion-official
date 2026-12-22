// Manage › Match list with fictional data. The member workspace and the match list answers are made up here
// (the database rules are tested in tests/accounts/accounts-onboarding-drive-database.test.ts); this checks the screen.
import {expect,test,type Page} from '@playwright/test';
import {demoWorkspace,id,initialDemo} from '../../lib/demo';
import type {MatchRow} from '../../lib/onboarding-drive';

const row=(n:number,name:string,state:MatchRow['state'],extra:Partial<MatchRow>={}):MatchRow=>({id:id(7,n),name,state,version:1,note:null,decidedAt:null,decidedBy:null,suggestedId:null,memberId:null,sharedRecord:false,...extra});
function drive(owner:boolean,approved=false){
 return {source:'worship-duty',owner,
  approval:approved?{approvedAt:'2026-12-18T18:00:00Z',approvedBy:'Eira Example',rows:3,current:true}:null,
  rows:[row(1,'Mystery Person','exception',{note:'Not sure who this is',decidedBy:'Cara Example'}),row(2,'Ava Example','open',{suggestedId:id(4,101)}),row(3,'Ben Example','confirmed',{memberId:id(4,102)})],
  members:[{id:id(4,101),name:'Ava Example',status:'active',place:'Demo Group A · Demo Unit A1',hasLogin:true},{id:id(4,102),name:'Ben Example',status:'active',place:'Demo Group A · Demo Unit A2',hasLogin:false}],
  readiness:{activeMembers:8,withLogin:3,placed:8,openInvitations:1,unassigned:0,rows:3,open:1,exceptions:1,confirmed:1,skipped:0,confirmedWithLogin:0,confirmedMembers:1}};
}
async function open(page:Page,{owner=true,approved=false,driveStatus=200,snapshot=drive(owner,approved)}={}){
 const sent:Record<string,unknown>[]=[];
 await page.route('**/api/members',r=>r.fulfill({json:demoWorkspace(initialDemo(),id(4,105))}));
 await page.route('**/api/members/drive',async r=>{
  if(r.request().method()==='POST'){sent.push(r.request().postDataJSON());return r.fulfill({json:{ok:true}});}
  return driveStatus===200?r.fulfill({json:snapshot}):r.fulfill({status:driveStatus,json:{error:'Only group leaders and the owner check the match list.'}});
 });
 await page.goto('/members/manage?tab=manage&view=drive');
 return sent;
}

test('a verifier sees readiness, the queue first and can confirm a suggestion',async({page})=>{
 const sent=await open(page,{owner:false});
 await expect(page.getByRole('heading',{name:'Match list'})).toBeVisible();
 await expect(page.getByText('3 of 8')).toBeVisible();
 await expect(page.getByText('Mystery Person')).toBeVisible();
 await expect(page.getByRole('button',{name:'Approve the list'})).toHaveCount(0);
 await page.getByRole('button',{name:/To check/}).click();
 await page.getByText('Ava Example',{exact:true}).first().click();
 await page.getByRole('button',{name:'Confirm'}).click();
 await expect.poll(()=>sent.length).toBe(1);
 expect(sent[0]).toMatchObject({action:'confirm',id:id(7,2),expectedVersion:1,memberId:id(4,101)});
});

test('the owner adds pasted names and cannot approve while names are open',async({page})=>{
 const sent=await open(page);
 await expect(page.getByRole('button',{name:'Approve the list'})).toBeDisabled();
 await page.getByLabel('Add names from the duty app').fill('Cara  Example\ncara example\nDevin Example');
 await page.getByRole('button',{name:'Add names'}).click();
 await expect.poll(()=>sent.length).toBe(1);
 expect(sent[0]).toMatchObject({action:'load',names:['Cara Example','Devin Example']});
});

test('a stale match review starts again with the refreshed row',async({page})=>{
 const initial=drive(false);
 const refreshed=drive(false);
 refreshed.rows[1]={...refreshed.rows[1],version:2};
 refreshed.members.push({...refreshed.members[0],id:id(4,109),place:'Demo Group B'});
 let stale=true;
 await page.route('**/api/members',route=>route.fulfill({json:demoWorkspace(initialDemo(),id(4,105))}));
 await page.route('**/api/members/drive',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:stale?initial:refreshed});
  stale=false;
  return route.fulfill({status:409,json:{error:'This name changed. Check it again.'}});
 });
 await page.goto('/members/manage?tab=manage&view=drive');
 await page.getByRole('button',{name:/To check/}).click();
 await page.getByText('Ava Example',{exact:true}).first().click();
 await page.getByRole('button',{name:'Confirm',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'This name changed'})).toBeVisible();
 await expect(page.getByText('Several records match. Check placement and identity.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Confirm',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Match to this record',exact:true})).toBeDisabled();
});

for(const [source,caption] of [['Sister Ava E.','Check surname initial'],['S. Ava','Possible match']]){
 test(source+' produces a lead that must be chosen explicitly',async({page})=>{
 const snapshot=drive(false);
 snapshot.rows[1]={...snapshot.rows[1],name:source,suggestedId:null};
 Object.assign(snapshot.members[0],{placementCategory:'Sisters'});
 const sent:Record<string,unknown>[]=[];
 await page.route('**/api/members',route=>route.fulfill({json:demoWorkspace(initialDemo(),id(4,105))}));
 await page.route('**/api/members/drive',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:snapshot});
  sent.push(route.request().postDataJSON());
  return route.fulfill({json:{ok:true}});
 });
 await page.goto('/members/manage?tab=manage&view=drive');
 await page.getByRole('button',{name:/To check/}).click();
 await expect(page.getByText(caption+': Ava Example · Demo Group A · Demo Unit A1')).toBeVisible();
 await page.getByText(source,{exact:true}).click();
 const confirm=page.getByRole('button',{name:'Match to this record',exact:true});
 await expect(confirm).toBeDisabled();
 expect(sent).toHaveLength(0);
 await page.getByLabel('Find a member record').fill('Demo Unit A1');
 await page.getByRole('button',{name:/^Member record /}).click();
 await page.getByRole('option',{name:/^Ava Example/}).click();
 await confirm.click();
 await expect.poll(()=>sent.length).toBe(1);
 expect(sent[0]).toMatchObject({action:'confirm',memberId:id(4,101),expectedVersion:1});
 });
}

test('an approved list is locked',async({page})=>{
 await open(page,{approved:true});
 await expect(page.getByText('Approved by Eira Example')).toBeVisible();
 await expect(page.getByLabel('Add names from the duty app')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Withdraw approval'})).toBeDisabled();
});

test('people who do not verify never see the Match list',async({page})=>{
 await open(page,{driveStatus:403});
 await expect(page.getByRole('button',{name:'Match list'})).toHaveCount(0);
});

test('the lobby help card is for signed-in members only',async({page})=>{
 const response=await page.goto('/members/help-card');
 expect(new URL(page.url()).pathname).toBe('/sign-in');
 expect(response?.ok()).toBe(true);
});

test('owner reviews held slots on a narrow phone and retains the result beside Little',async({page})=>{
 await page.setViewportSize({width:320,height:760});
 const requests:unknown[]=[];
 await page.route('**/api/members/drive/roster',route=>{
  requests.push(route.request().postDataJSON());
  return route.fulfill({json:{historical:16,upcoming:3,previouslyAttached:0,result:'list-approval'}});
 });
 await open(page);
 await page.getByRole('button',{name:/Done/}).click();
 const match=page.getByRole('button',{name:/Ben Example/});
 await match.focus();
 await page.keyboard.press('Enter');
 const review=page.getByRole('region',{name:'Roster review'});
 await expect(review.getByRole('heading')).toBeFocused();
 await review.getByRole('button',{name:'Check held duties'}).click();
 await expect(review.getByText('Held duties · 16 historical · 3 upcoming')).toBeVisible();
 await expect(review.getByText(/Finish the remaining matches and approve the list/)).toBeVisible();
 expect(requests).toEqual([{id:id(7,3),expectedVersion:1}]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

 await page.setViewportSize({width:669,height:951});
 const list=page.locator('.drive-rows');
 expect((await review.boundingBox())!.x).toBeGreaterThanOrEqual((await list.boundingBox())!.x+(await list.boundingBox())!.width-1);
 await page.locator('.wd-sheep-button').click();
 const little=page.getByRole('dialog',{name:'Little Assistant'});
 await expect(little).toHaveAttribute('data-beside','true');
 const [left,detail,assistant]=await Promise.all([list.boundingBox(),review.boundingBox(),little.boundingBox()]);
 expect(detail!.y).toBeGreaterThanOrEqual(left!.y+left!.height);
 expect(detail!.x+detail!.width).toBeLessThanOrEqual(assistant!.x+1);
 await little.getByRole('button',{name:'Close Little Assistant'}).click();
 await expect(review.getByText('Held duties · 16 historical · 3 upcoming')).toBeVisible();
 expect(requests).toHaveLength(1);
});

test('approved match stays locked while the owner can review an upcoming conflict',async({page})=>{
 await page.route('**/api/members/drive/roster',route=>route.fulfill({
  json:{historical:16,upcoming:3,previouslyAttached:1,result:'upcoming-overlap'},
 }));
 await open(page,{approved:true});
 await page.getByRole('button',{name:/Ben Example/}).click();
 const review=page.getByRole('region',{name:'Roster review'});
 await review.getByRole('button',{name:'Check held duties'}).click();
 await expect(review.getByText('Upcoming conflict. The member already serves at an overlapping service.')).toBeVisible();
 await expect(review.getByText('Previously attached · 1')).toBeVisible();
 await expect(review.getByText('Held slots stay occupied until final attachment.')).toBeVisible();
 await expect(review.getByText('Review identity match')).toHaveCount(0);
});

test('verifiers can open a confirmed row without seeing owner roster controls',async({page})=>{
 await open(page,{owner:false});
 await page.getByRole('button',{name:/Done/}).click();
 await page.getByRole('button',{name:/Ben Example/}).click();
 await expect(page.getByRole('button',{name:'Start over'})).toBeVisible();
 await expect(page.getByRole('region',{name:'Roster review'})).toHaveCount(0);
});


test('switching confirmed matches with the same version clears the identity reason',async({page})=>{
 const snapshot=drive(true);
 snapshot.rows[1]=row(2,'Ava Example','confirmed',{memberId:id(4,101)});
 Object.assign(snapshot.readiness,{open:0,confirmed:2,confirmedMembers:2,confirmedWithLogin:1});
 const sent=await open(page,{snapshot});
 await page.getByRole('button',{name:/Done/}).click();
 await page.getByRole('button',{name:/Ava Example/}).click();
 const review=page.getByRole('region',{name:'Roster review'});
 await review.getByText('Review identity match').click();
 const reason=review.getByRole('textbox',{name:'Reason'});
 await reason.fill('Reason for the first match');
 await expect(review.getByRole('button',{name:'Leave out'})).toBeEnabled();

 await page.getByRole('button',{name:/Ben Example/}).click();
 await expect(reason).toHaveValue('');
 await expect(review.getByRole('button',{name:'Leave out'})).toBeDisabled();
 expect(sent).toHaveLength(0);
});
