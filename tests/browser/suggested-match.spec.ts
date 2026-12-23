// Manage › Placement with fictional data: a new sign-up and the records it may belong to.
// The rules are tested in tests/accounts/first-sign-in-database.test.ts; this checks the screen.
import {expect,test,type Page} from '@playwright/test';
import {id} from '../../lib/demo';
import {enrollmentLeaderPreview,fictionalEnrollment} from '../../lib/enrollment-demo';

const record=(n:number,name:string,why:string|undefined,leads=false)=>({id:id(4,n),name,place:'Demo Group A',leads,...(why?{why}:{})});
async function open(page:Page,matches=[record(120,'Jo Example','same'),record(121,'Jordan Example','first',true)]){
 const sent:Record<string,unknown>[]=[];
 await page.route('**/api/members',r=>r.fulfill({json:enrollmentLeaderPreview()}));
 await page.route('**/api/members/drive',r=>r.fulfill({status:403,json:{error:'No.'}}));
 await page.route('**/api/members/signup-matches',r=>r.fulfill({json:{waiting:[{id:fictionalEnrollment.id,concert:{name:'Jo Example',leader:'Eira Example'},matches}],records:[...matches.map(({why:_,...m})=>m),record(130,'Hugo Example',undefined)]}}));
 await page.route('**/api/members/duplicates',r=>{if(r.request().method()==='POST'){sent.push(r.request().postDataJSON());return r.fulfill({json:{ok:true}});}return r.fulfill({status:403,json:{error:'No.'}});});
 await page.goto('/members/manage?tab=manage&view=placement');
 return sent;
}
for(const [width,height] of [[320,740],[390,844],[669,951],[951,669]])test('the approver sees the evidence and joins the records in one tap at '+width+'px',async({page},info)=>{
 await page.setViewportSize({width,height});
 const sent=await open(page);
 const person=page.getByRole('article',{name:fictionalEnrollment.name});
 await expect(person.getByText(fictionalEnrollment.email)).toBeVisible();
 await expect(person.getByText('Concert RSVP with this email: Jo Example, leader Eira Example')).toBeVisible();
 await expect(person.getByText('Demo Group A · Same name')).toBeVisible();
 await expect(person.getByText('This record leads others. Check with them first.')).toBeVisible();
 await expect(person.getByText('New member? Place them')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('match-'+width+'.png'),fullPage:true});
 const same=person.getByRole('button',{name:'Same person as Jo Example'});
 expect((await same.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await same.click();
 await expect.poll(()=>sent.length).toBe(1);
 expect(sent[0]).toMatchObject({action:'merge',keepId:id(4,120),mergeId:fictionalEnrollment.id,reason:'Suggested match confirmed: same name'});
 await expect(page.getByText('They sign in once more.',{exact:false})).toBeVisible();
});
test('with no suggestion the approver can still pick from the roster or place them as new',async({page})=>{
 const sent=await open(page,[]);
 const person=page.getByRole('article',{name:fictionalEnrollment.name});
 await expect(person.getByRole('button',{name:'Verify and assign member'})).toBeVisible();
 await person.getByText('Already on the roster?').click();
 await person.getByRole('button',{name:/^Member record/}).click();
 await person.getByRole('option',{name:/Hugo Example/}).click();
 await person.getByRole('button',{name:'Same person'}).click();
 await expect.poll(()=>sent.length).toBe(1);
 expect(sent[0]).toMatchObject({keepId:id(4,130),reason:'Matched by hand from the roster'});
});
