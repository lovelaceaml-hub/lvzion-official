// Manage › Duplicates with fictional data. The member workspace and roster check answers are made up here
// (the database rules are tested in tests/accounts/member-duplicate-merge-database.test.ts); this checks the screen.
import {expect,test,type Page} from '@playwright/test';
import {demoWorkspace,id,initialDemo} from '../../lib/demo';

const person=(n:number,name:string,extra:Record<string,unknown>={})=>({id:id(4,n),name,status:'active',place:'Demo Group A',hasLogin:false,...extra});
function check(withMerge=false){
 return {owner:true,
  counts:{active:8,unassigned:1,inactive:1,withLogin:3,unplaced:0,noContact:2,pairs:1,sameName:1,sameEmail:1,samePhone:0,liveMerges:withMerge?1:0},
  pairs:[{a:person(107,'Gina Example'),b:person(200,'Gina Example',{status:'intake',place:'Unassigned',hasLogin:true}),reasons:['name','email']}],
  merges:withMerge?[{id:id(8,1),kept:{id:id(4,108),name:'Hugo Example'},merged:{id:id(4,201),name:'Hugo Example'},reason:'Confirmed at church',mergedAt:'2026-12-18T18:00:00Z',mergedBy:'Eira Example',movedLogin:true,undoneAt:null}]:[]};
}
async function open(page:Page,{status=200,withMerge=false}={}){
 const sent:Record<string,unknown>[]=[];
 await page.route('**/api/members',r=>r.fulfill({json:demoWorkspace(initialDemo(),id(4,105))}));
 await page.route('**/api/members/drive',r=>r.fulfill({status:403,json:{error:'No.'}}));
 await page.route('**/api/members/duplicates',async r=>{
  if(r.request().method()==='POST'){sent.push(r.request().postDataJSON());return r.fulfill({json:{ok:true}});}
  return status===200?r.fulfill({json:check(withMerge)}):r.fulfill({status,json:{error:'Only pastoral staff, member administrators and the owner merge records.'}});
 });
 await page.goto('/members/manage?tab=manage&view=duplicates');
 return sent;
}

test('the roster check lists a pair and merges the new signup into the original record',async({page})=>{
 const sent=await open(page);
 await expect(page.getByRole('heading',{name:'Duplicates',exact:true})).toBeVisible();
 await expect(page.getByText('Same name and email')).toBeVisible();
 await page.getByRole('button',{name:/Gina Example.*Same name and email/}).click();
 await expect(page.getByRole('radio').first()).toBeChecked();
 const merge=page.getByRole('button',{name:'Merge into Gina Example'});
 await expect(merge).toBeDisabled();
 await page.getByLabel('How do you know it is the same person?').fill('Confirmed with her at church');
 await merge.click();
 await expect.poll(()=>sent.length).toBe(1);
 expect(sent[0]).toMatchObject({action:'merge',keepId:id(4,107),mergeId:id(4,200),reason:'Confirmed with her at church'});
});

test('a merge can be undone with a reason',async({page})=>{
 const sent=await open(page,{withMerge:true});
 await page.getByText('Hugo Example into Hugo Example').click();
 await page.getByLabel('Why the merge is undone').fill('Two different people');
 await page.getByRole('button',{name:'Undo merge'}).click();
 await expect.poll(()=>sent.length).toBe(1);
 expect(sent[0]).toMatchObject({action:'undo',mergeId:id(8,1),reason:'Two different people'});
});

test('people without organization authority never see Duplicates',async({page})=>{
 await open(page,{status:403});
 await expect(page.getByRole('button',{name:'Duplicates'})).toHaveCount(0);
});
