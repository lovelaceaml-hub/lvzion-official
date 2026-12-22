// Worship Duty rebuilt in lvz.app, Slice 3: songs in Presider. One search line (number, title or lyrics), age
// circles that open when a song was sung, the Glory song picked into its slot, services with their songs, the
// rarely sung list and a song editor's record. Answered with fictional data (worship-fixture.ts).
import {test,expect,type Page} from '@playwright/test';
import {openWorship} from './worship-route-fixture';
import {songBookFixture} from './worship-fixture';

async function openPresider(page:Page){
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Presider'}).click();
 await expect(page.getByText('Preparation',{exact:true})).toBeVisible();
}

test('Presider: pick the Glory song from one search line, with age circles and history',async({page})=>{
 const mock=await openWorship(page,'manager');
 await openPresider(page);
 await page.getByRole('button',{name:'Pick the Glory song'}).click();
 const finder=page.getByRole('searchbox',{name:'Find a Glory song'});
 await expect(finder).toBeVisible();
 const plan=page.locator('.wd-songs').filter({has:finder});
 // Age circles: red within 10 days, yellow within 31, grey after, an empty ring when never sung.
 await expect(plan.getByRole('button',{name:/Sung 3 times, last 4 days ago/})).toHaveAttribute('data-age','red');
 await expect(plan.getByRole('button',{name:/Sung 2 times, last 3 weeks ago/})).toHaveAttribute('data-age','yellow');
 await expect(plan.getByRole('button',{name:/Sung 1 time, last 7 months ago/})).toHaveAttribute('data-age','grey');
 await expect(plan.getByRole('button',{name:/Never sung/})).toHaveAttribute('data-age','never');
 await plan.getByRole('button',{name:/Sung 3 times/}).click();
 await expect(plan.getByText('From Signal')).toBeVisible();
 await finder.fill('two');
 await expect(plan.getByRole('button',{name:/^Choose NS 2 Sample Song Two/})).toBeVisible();
 await expect(plan.getByRole('button',{name:/^Choose NS 1/})).toHaveCount(0);
 await plan.getByRole('button',{name:/^Choose NS 2 Sample Song Two/}).click();
 // One line, short label, and an X instead of Change (Anthony, 2026-12-19).
 await expect(page.getByRole('button',{name:'Change the Glory song'})).toHaveCount(0);
 await expect(page.locator('.wds-slot-label',{hasText:/^Glory$/})).toBeVisible();
 // The X takes the song off and starts choosing again. Lyrics: presiders find a song by a line of its words.
 await page.getByRole('button',{name:'Remove the Glory song'}).click();
 await expect(page.getByRole('button',{name:'Choosing the Glory song'})).toBeVisible();
 await page.getByRole('searchbox',{name:'Find a Glory song'}).fill('morning light');
 await expect(page.getByText('a made up line about the morning light')).toBeVisible();
 await finder.fill('morning light ');
 await expect(page.getByText('a made up line about the morning light')).toBeVisible();
 await page.getByRole('searchbox',{name:'Find a Glory song'}).fill('two');
 await page.getByRole('button',{name:/^Choose NS 2 Sample Song Two/}).click();
 await expect(page.getByRole('button',{name:'Remove the Glory song'})).toBeVisible();
 await page.getByRole('button',{name:'Save plan'}).click();
 const saved=mock.commands.find(c=>c.op==='program') as {items:{section:string;songId:string}[]}|undefined;
 expect(saved?.items).toContainEqual({section:'glory',position:1,songId:'77777777-7777-4777-8777-000000000002'});
});

test('Songs: services with their songs, rarely sung, and a song editor records a past service',async({page})=>{
 const mock=await openWorship(page,'manager',{songEditor:true});
 await openPresider(page);
 const songs=page.getByRole('region',{name:'Songs'});
 await songs.getByRole('tab',{name:'Rarely sung'}).click();
 const rare=songs.getByRole('list',{name:'Rarely sung songs'});
 await expect(rare.getByText('Sample Song Four')).toBeVisible();
 await expect(rare.getByText('Sample Song Three')).toBeVisible();
 await expect(rare.getByText('Sample Song One')).toHaveCount(0);
 await songs.getByRole('tab',{name:'Services'}).click();
 const list=songs.getByRole('list',{name:'Services and their songs'});
 await expect(list.getByText('Sample Song Two')).toBeVisible();
 await expect(list.getByText('From Signal')).toBeVisible();
 await list.getByRole('button',{name:/Remove Sample Song Two/}).click();
 expect(mock.boardCommands.at(-1)).toMatchObject({group:'songs',command:{op:'remove',song:'ns-2'}});
 await songs.getByRole('button',{name:'Record a past service'}).click();
 const form=songs.getByRole('group',{name:'Record a past service'});
 await form.getByRole('searchbox',{name:'Find a song to record'}).fill('four');
 await form.getByRole('button',{name:/^Choose NS 4/}).click();
 await form.getByRole('button',{name:'Record 1 song'}).click();
 expect(mock.boardCommands.at(-1)).toMatchObject({group:'songs',command:{op:'record',label:'Morning',worship:'Sabbath Day',songs:['ns-4']}});
});

test('Members who are not song editors see no record or remove controls',async({page})=>{
 await openWorship(page,'manager');
 await openPresider(page);
 const songs=page.getByRole('region',{name:'Songs'});
 await songs.getByRole('tab',{name:'Services'}).click();
 await expect(songs.getByText('Sample Song Two')).toBeVisible();
 await expect(songs.getByRole('button',{name:'Record a past service'})).toHaveCount(0);
 await expect(songs.getByRole('button',{name:/Remove /})).toHaveCount(0);
});

test('a song editor with no service to plan still reaches Songs',async({page})=>{
 await openWorship(page,'white',{songEditor:true});
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Presider',exact:true}).click();
 await expect(page.getByText('No services to plan.',{exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Songs'})).toBeVisible();
});

for(const width of [320,390,768]){
 test(`Presider keeps the song search and clear control usable at ${width}px`,async({page},info)=>{
  await page.setViewportSize({width,height:844});
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
  await openWorship(page,'manager');
  await openPresider(page);
  await page.getByRole('button',{name:'Pick the Glory song'}).click();
  const finder=page.getByRole('searchbox',{name:'Find a Glory song'});
  await finder.fill('two');
  await page.getByRole('button',{name:/^Choose NS 2 Sample Song Two/}).click();
  const clear=page.getByRole('button',{name:'Remove the Glory song'});
  await clear.scrollIntoViewIfNeeded();
  const slot=page.locator('.wds-slot').filter({has:clear});
  await slot.evaluate(el=>{
   const title=el.querySelector<HTMLElement>('.wds-title');
   if(title){title.textContent='Fictional preparation and worship song with an unusually long title';title.style.fontSize='150%';}
  });
  const bounds=await clear.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(width);
  expect(bounds!.width).toBeGreaterThanOrEqual(44);
  await info.attach(`presider-${width}`,{body:await page.screenshot({animations:'disabled'}),contentType:'image/png'});
  await clear.focus();
  await page.keyboard.press('Enter');
  await expect(finder).toBeVisible();
 });
}

test('recorded history refreshes the open plan picker without losing the draft',async({page})=>{
 const mock=await openWorship(page,'manager',{songEditor:true});
 await page.route(/\/api\/worship-duty\/board\?read=songBook$/,async route=>{
  const book=songBookFixture(Date.now(),true);
  if(mock.boardCommands.some(c=>c.command.op==='record')){
   Object.assign(book.songs[3],{times:1,last:new Date().toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'})});
  }
  await route.fulfill({json:book});
 });
 await openPresider(page);
 await page.getByRole('button',{name:'Pick the Glory song'}).click();
 const finder=page.getByRole('searchbox',{name:'Find a Glory song'});
 await finder.fill('NS-002');
 await page.getByRole('button',{name:/^Choose NS 2 Sample Song Two/}).click();
 await page.getByRole('button',{name:'Add preparation songs'}).click();
 const prep=page.getByRole('searchbox',{name:'Find a Preparation song'});
 await prep.fill('four');
 await expect(page.getByRole('button',{name:'Never sung. When it was sung: Sample Song Four',exact:true}).first()).toBeVisible();
 const songs=page.getByRole('region',{name:'Songs'});
 await songs.getByRole('tab',{name:'Services'}).click();
 await songs.getByRole('button',{name:'Record a past service'}).click();
 const form=songs.getByRole('group',{name:'Record a past service'});
 await form.getByRole('searchbox').fill('four');
 await form.getByRole('button',{name:/^Choose NS 4/}).click();
 await form.getByRole('button',{name:'Record 1 song'}).click();
 await expect(page.getByRole('button',{name:'Sung 1 time, last today. When it was sung: Sample Song Four'})).toBeVisible();
 await expect(prep).toHaveValue('four');
 await expect(page.getByRole('button',{name:'Remove the Glory song'})).toBeVisible();
 expect(mock.commands).toHaveLength(0);
});

test('Presider keeps the draft and search when Little takes the second pane',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await openWorship(page,'manager');
 await openPresider(page);
 await page.getByRole('button',{name:'Pick the Glory song'}).click();
 await page.getByRole('searchbox',{name:'Find a Glory song'}).fill('two');
 await page.getByRole('button',{name:/^Choose NS 2/}).click();
 await page.getByRole('button',{name:'Add preparation songs'}).click();
 const finder=page.getByRole('searchbox',{name:'Find a Preparation song'});
 await finder.fill('four');
 const plan=page.locator('.wds-plan-pane');
 const songs=page.getByRole('region',{name:'Songs'});
 const planBefore=await plan.boundingBox();
 expect((await songs.boundingBox())!.x).toBeGreaterThanOrEqual(planBefore!.x+planBefore!.width-1);
 await page.locator('.wd-sheep-button').click();
 const panel=page.locator('dialog.wd-assist');
 await expect(panel).toHaveAttribute('data-beside','true');
 await expect.poll(async()=> (await plan.boundingBox())!.x+(await plan.boundingBox())!.width).toBeLessThanOrEqual((await panel.boundingBox())!.x+1);
 await expect(finder).toHaveValue('four');
 await panel.getByRole('button',{name:'Close Little Assistant'}).click();
 await page.setViewportSize({width:390,height:844});
 await expect(finder).toHaveValue('four');
 await expect(page.getByRole('button',{name:'Remove the Glory song'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
