import {test,expect,type Page} from '@playwright/test';
import {member,mid,openGroupGoals} from './group-goals-route-fixture';

const groupA='22222222-2222-4222-8222-000000000001';
const unitA1='33333333-3333-4333-8333-000000000001';
const carePath='/modules/group-goals?section=care';
const snapshots=process.env.LVZ_SCREENSHOT_DIR;
const capture=async(page:Page,name:string)=>{
 if(snapshots)await page.screenshot({path:`${snapshots}/${name}.png`,fullPage:true});
};

test('a member corrects their own daily prayers and replies after Answered',async({page})=>{
 let loseSave=true;
 let holdSave: (()=>Promise<void>)|null=null;
 let releaseSave:()=>void=()=>{};
 const workspace=await openGroupGoals(page,{as:member.gina,path:carePath,prayer:{
  onCounts:async({method})=>{
   if(method==='POST'&&loseSave){loseSave=false;return {status:503,json:{error:'Fictional interruption'}};}
   if(method==='POST'&&holdSave)await holdSave();
   return undefined;
  },
 }});
 try{
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Set a prayer topic'}).click();
  const form=page.getByRole('dialog',{name:'Prayer request'});
  const title='Strength for a family caring for a recovering relative';
  await form.getByLabel('Title').fill(title);
  await form.getByLabel('Details (optional)').fill('Please keep the family in your prayers this week.');
  await form.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByText(title,{exact:true})).toBeVisible();
  const seeded=await workspace.db.query<{id:string;today:string;earlier:string}>(`
   update app_private.gg_care set created_at=(app_private.gg_today()-2+time '12:00') at time zone 'America/Los_Angeles'
   where title=$1 returning id,app_private.gg_today()::text today,(app_private.gg_today()-1)::text earlier`,[title]);
  const topic=seeded.rows[0];
  await workspace.db.query(`
   insert into app_private.gg_prayer_counts(prayer_id,member_id,activity_on,count,version)
   values($1,$2,$3,2,1),($1,$4,$3,3,1),($1,$4,$5,4,1)`,
   [topic.id,mid(member.gina),topic.today,mid(member.eira),topic.earlier]);
  await workspace.as(member.gina);

  await page.getByRole('button',{name:'Prayer counts',exact:true}).click();
  const panel=page.getByRole('region',{name:'Prayer count'});
  const count=panel.getByRole('spinbutton',{name:'Prayers on this day'});
  await expect(panel.getByLabel(/^Date/)).toHaveValue(topic.today);
  await expect(count).toHaveValue('2');
  await expect(count).toHaveAccessibleDescription(/Your group can see your name and prayer counts/);
  await expect(panel.getByLabel('Topic totals')).toContainText('2 days · 9 prayers');
  const contributors=panel.getByRole('region',{name:'Contributors'});
  const rows=contributors.locator('summary');
  await expect(rows).toHaveText([/Eira Example.*2 days · 7 prayers/,/Gina Example.*1 day · 2 prayers/]);
  await rows.first().click();
  await expect(contributors.getByRole('table')).toContainText('4');
  await panel.getByText('Daily history',{exact:true}).click();
  await page.setViewportSize({width:320,height:720});
  await expect(count).toBeVisible();
  expect(await panel.evaluate(element=>element.scrollWidth)).toBeLessThanOrEqual((await panel.boundingBox())!.width+1);
  await capture(page,'prayer-topic-phone');
  await count.fill('6');
  await page.setViewportSize({width:669,height:900});
  const listBounds=await page.locator('.gg-posts').boundingBox(),panelBounds=await panel.boundingBox();
  expect(panelBounds?.x).toBeGreaterThan((listBounds?.x??0)+(listBounds?.width??0)-1);
  await capture(page,'prayer-topic-duo');
  await page.evaluate(()=>document.documentElement.setAttribute('data-lvz-beside',''));
  const topicBounds=await page.locator('.gg-posts > li').first().boundingBox();
  expect((await panel.boundingBox())!.y).toBeGreaterThanOrEqual(topicBounds!.y+topicBounds!.height);
  await expect(count).toHaveValue('6');
  await page.evaluate(()=>document.documentElement.removeAttribute('data-lvz-beside'));
  await page.setViewportSize({width:390,height:844});
  await expect(count).toHaveValue('6');
  const returned=page.waitForResponse(response=>response.url().endsWith('/counts')&&response.request().method()==='GET');
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await returned;
  await expect(count).toHaveValue('6');

  await panel.getByLabel(/^Date/).fill(topic.earlier);
  await expect(count).toHaveValue('0');
  await panel.getByLabel(/^Date/).fill(topic.today);
  await expect(count).toHaveValue('6');
  await panel.getByLabel(/^Date/).fill(topic.earlier);
  await expect(count).toHaveValue('0');
  await panel.getByRole('button',{name:'Add one prayer'}).click();
  await panel.getByRole('button',{name:'Save count'}).click();
  await expect(panel.getByRole('alert')).toContainText('The save could not be confirmed');
  await expect(count).toHaveValue('1');
  await panel.getByRole('button',{name:'Save count'}).click();
  await expect(panel.getByText('Count saved.')).toBeVisible();
  await expect(panel.getByLabel('Topic totals')).toContainText('2 days · 10 prayers');
  const savedEarlier=await workspace.db.query<{count:number;version:number}>(`
   select count,version from app_private.gg_prayer_counts
   where prayer_id=$1 and member_id=$2 and activity_on=$3`,[topic.id,mid(member.gina),topic.earlier]);
  expect(savedEarlier.rows).toEqual([{count:1,version:1}]);
  await count.fill('0');
  const heldSave=new Promise<void>(resolve=>{
   holdSave=()=>new Promise<void>(finish=>{releaseSave=finish;resolve();});
  });
  await panel.getByRole('button',{name:'Save count'}).click();
  await heldSave;
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(panel.getByRole('status')).toContainText('Loading prayer counts');
  await expect(panel.getByRole('region',{name:'Contributors'})).toHaveCount(0);
  releaseSave();
  await expect(panel.getByText('Count cleared.')).toBeVisible();
  await expect(panel.getByLabel('Topic totals')).toContainText('2 days · 9 prayers');
  await panel.getByLabel(/^Date/).fill(topic.today);
  await expect(count).toHaveValue('6');
  await panel.getByRole('button',{name:'Close',exact:true}).click();
  await expect(page.getByRole('button',{name:'Prayer counts'})).toBeFocused();

  await page.getByRole('button',{name:'Answered',exact:true}).click();
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await page.getByRole('button',{name:'Reply',exact:true}).click();
  const replies=page.getByRole('region',{name:'Replies'});
  await replies.getByLabel('Write a reply').fill('We are thinking of you.');
  await replies.getByRole('button',{name:'Post reply'}).click();
  await expect(replies.getByText('We are thinking of you.')).toBeVisible();
  await expect(replies.getByText('Reply posted.')).toBeVisible();
 }finally{releaseSave();await workspace.close();}
});

test('named prayer counts disappear on access changes and never appear for row-scoped readers',async({page})=>{
 let pauseNext=false,failRead=false,release:()=>void=()=>{},entered:()=>void=()=>{};
 const holdNextRead=()=>{
  pauseNext=true;
  return new Promise<void>(resolve=>{entered=resolve;});
 };
 const workspace=await openGroupGoals(page,{as:member.gina,path:carePath,prayer:{
  onCounts:async({method})=>{
   if(method==='GET'&&failRead){failRead=false;return {status:503,json:{error:'Fictional refresh failure'}};}
   if(method==='GET'&&pauseNext){
    pauseNext=false;
    await new Promise<void>(resolve=>{release=resolve;entered();});
   }
   return undefined;
  },
 }});
 try{
  const topic=(await workspace.db.query<{id:string}>(`
   insert into app_private.gg_care(group_id,unit_id,kind,title,visibility,created_by)
   values($1,$2,'prayer','A shared prayer topic','group',$3) returning id`,
   [groupA,unitA1,mid(member.gina)])).rows[0].id;
  await workspace.db.query(`insert into app_private.gg_prayer_counts(prayer_id,member_id,activity_on,count,version)
   values($1,$2,app_private.gg_today(),3,1)`,[topic,mid(member.eira)]);
  await workspace.db.query("insert into app_private.role_assignments(member_id,role_key,unit_id,appointed_at) values($1,'unit_leader',$2,now()-interval '1 day')",
   [mid(member.hugo),unitA1]);
  await workspace.as(member.gina);
  await page.getByRole('button',{name:'Prayer counts'}).click();
  await expect(page.getByRole('region',{name:'Contributors'})).toContainText('Eira Example');
  const sharedPanel=page.getByRole('region',{name:'Prayer count'});
  const focusRead=holdNextRead();
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await focusRead;
  await expect(sharedPanel.getByRole('status')).toContainText('Loading prayer counts');
  await expect(sharedPanel.getByText('Eira Example',{exact:true})).toHaveCount(0);
  release();
  await expect(sharedPanel.getByText('Eira Example',{exact:true})).toBeVisible();

  failRead=true;
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(sharedPanel.getByRole('alert')).toContainText('Prayer details could not load');
  await expect(sharedPanel.getByText('Eira Example',{exact:true})).toHaveCount(0);
  await sharedPanel.getByRole('button',{name:'Try again'}).click();
  await expect(sharedPanel.getByText('Eira Example',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Close',exact:true}).click();

  const earlierRead=holdNextRead();
  await page.getByRole('button',{name:'Prayer counts'}).click();
  await earlierRead;
  await workspace.as(member.cara);
  release();
  await expect(page.getByText('Eira Example',{exact:true})).toHaveCount(0);
  const namedURL='/api/group-goals/prayers/'+topic+'/counts';
  await expect.poll(()=>page.evaluate(url=>fetch(url).then(response=>response.status),namedURL)).toBe(403);

  await workspace.as(member.hugo);
  await page.locator('.gg-switchers').getByRole('button',{name:/^Group /}).click();
  await page.getByRole('option',{name:/Demo Group A/}).click();
  await page.getByRole('button',{name:'Prayer counts'}).click();
  const panel=page.getByRole('region',{name:'Prayer count'});
  await expect(panel.getByLabel('Topic totals')).toContainText('1 day · 3 prayers');
  await expect(panel.getByRole('region',{name:'Contributors'})).toHaveCount(0);
  await expect(panel.getByRole('spinbutton')).toHaveAccessibleDescription(/contributes to the group total/);
  await expect(page.getByRole('button',{name:'Reply',exact:true})).toHaveCount(0);
  const rowScoped=await page.evaluate(url=>fetch(url).then(response=>response.json()),namedURL);
  expect(rowScoped.prayerId).toBe(topic);
  expect(rowScoped).not.toHaveProperty('people');

  await workspace.db.query("update app_private.role_assignments set ended_at=now() where member_id=$1 and role_key='unit_leader' and unit_id=$2",
   [mid(member.hugo),unitA1]);
  const deniedWorkspace=page.waitForResponse(response=>{
   const url=new URL(response.url());
   return url.pathname==='/api/group-goals'&&url.searchParams.get('group')===groupA;
  });
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  expect((await deniedWorkspace).status()).toBe(403);
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Not available right now');
  await expect(panel).toHaveCount(0);
  await expect.poll(()=>page.evaluate(url=>fetch(url).then(response=>response.status),namedURL)).toBe(403);
 }finally{release();await workspace.close();}
});


test('a count draft keeps its Las Vegas day and version through refresh',async({page})=>{
 let followingDay:string|undefined;
 const workspace=await openGroupGoals(page,{as:member.gina,path:carePath,prayer:{
  onCounts:async({method,result})=>followingDay&&method==='GET'?{json:{...(result as object),today:followingDay}}:undefined,
 }});
 try{
  const topic=(await workspace.db.query<{id:string;today:string;tomorrow:string}>(`
   insert into app_private.gg_care(group_id,kind,title,visibility,created_by)
   values($1,'prayer','A prayer through midnight','group',$2)
   returning id,app_private.gg_today()::text today,(app_private.gg_today()+1)::text tomorrow`,
   [groupA,mid(member.gina)])).rows[0];
  const laterSnapshot=async()=>{
   const result=page.waitForResponse(r=>r.url().endsWith('/counts')&&r.request().method()==='GET');
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await result;
  };
  await workspace.as(member.gina);
  await page.getByRole('button',{name:'Prayer counts'}).click();
  const panel=page.getByRole('region',{name:'Prayer count'});
  const date=panel.getByLabel(/^Date/);
  const count=panel.getByRole('spinbutton');
  await expect(date).toHaveValue(topic.today);
  await count.fill('4');
  followingDay=topic.tomorrow;
  await laterSnapshot();
  await expect(date).toHaveAttribute('max',topic.tomorrow);
  await expect(date).toHaveValue(topic.today);
  await expect(count).toHaveValue('4');
  await panel.getByRole('button',{name:'Save count'}).click();
  await expect(panel.getByText('Count saved.')).toBeVisible();
  const saved=await workspace.db.query<{date:string;count:number}>(
   'select activity_on::text date,count from app_private.gg_prayer_counts where prayer_id=$1',[topic.id]);
  expect(saved.rows).toEqual([{date:topic.today,count:4}]);

  await count.fill('5');
  await workspace.db.query('update app_private.gg_prayer_counts set count=7,version=version+1 where prayer_id=$1',[topic.id]);
  await laterSnapshot();
  await expect(panel.getByRole('alert')).toContainText('changed to 7');
  await expect(date).toHaveValue(topic.today);
  await expect(count).toHaveValue('5');
  await expect(panel.getByRole('button',{name:'Save count'})).toBeDisabled();
  await panel.getByRole('button',{name:'Review latest count'}).click();
  await expect(count).toHaveValue('7');
  await expect(date).toHaveValue(topic.today);
 }finally{await workspace.close();}
});
