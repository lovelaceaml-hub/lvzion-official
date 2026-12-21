import {test,expect} from '@playwright/test';
import {openWorship} from './worship-route-fixture';

test('Apps uses both halves and keeps the query and order editor through a fold',async({page},info)=>{
 await page.setViewportSize({width:669,height:951});
 await openWorship(page,'white');
 await page.getByRole('button',{name:'Open apps',exact:true}).click();
 const sheet=page.getByRole('dialog',{name:'Apps',exact:true});
 const rows=sheet.locator('.lvz-app-row');
 await expect(rows.first()).toBeVisible();
 const pair=()=>rows.evaluateAll(list=>list.slice(0,2).map(el=>el.getBoundingClientRect().toJSON()));
 const [a,b]=await pair();
 expect(a.right).toBeLessThanOrEqual(669/2);
 expect(b.left).toBeGreaterThanOrEqual(669/2);
 expect(a.y).toBeCloseTo(b.y,0);
 await info.attach('apps-open',{body:await page.screenshot({animations:'disabled'}),contentType:'image/png'});
 const find=sheet.getByRole('searchbox');
 await find.fill('Study');
 await sheet.getByRole('button',{name:'Edit favorites'}).click();
 const order=sheet.locator('.lvz-switcher-order');
 await expect(order).toBeVisible();
 expect((await order.boundingBox())!.x).toBeLessThan((await rows.first().boundingBox())!.x);
 await page.setViewportSize({width:466,height:678});
 await expect(find).toHaveValue('Study');
 await expect(sheet.getByRole('button',{name:'Done'})).toBeVisible();
 await expect.poll(async()=> (await order.boundingBox())!.y < (await rows.first().boundingBox())!.y).toBe(true);
 await find.fill('');
 const [c,d]=await pair();
 expect(c.x).toBeCloseTo(d.x,0);
 await page.setViewportSize({width:951,height:669});
 await expect.poll(async()=> (await order.boundingBox())!.x < (await rows.first().boundingBox())!.x).toBe(true);
 await sheet.getByRole('button',{name:'Done'}).click();
 await expect.poll(async()=> (await pair())[1].left).toBeGreaterThanOrEqual(951/2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('drawer updates stay inside the drawer and scroll on short screens',async({page})=>{
 await page.setViewportSize({width:678,height:390});
 await openWorship(page,'white');
 await page.getByRole('button',{name:'Open menu',exact:true}).click();
 const drawer=page.locator('dialog.app-frame-drawer');
 await drawer.locator('.whats-new-bell').click();
 const updates=drawer.locator('.whats-new-pop');
 await expect(updates).toBeVisible();
 await expect.poll(async()=>{
  const a=(await drawer.boundingBox())!,b=(await updates.boundingBox())!;
  return b.x>=a.x&&b.x+b.width<=a.x+a.width+1&&b.y+b.height<=390;
 }).toBe(true);
 const last=updates.locator('a,button').last();
 await last.focus();
 await expect(last).toBeInViewport();
 await expect(last).toBeFocused();
});

test('an open service picker fits the page next to Little',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await openWorship(page,'manager');
 await page.locator('.wd-sheep-button').click();
 const panel=page.locator('dialog.wd-assist');
 await expect(panel).toHaveAttribute('data-beside','true');
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Presider',exact:true}).click();
 await page.getByRole('button',{name:'Service (Las Vegas time)'}).click();
 const popup=page.getByRole('listbox',{name:'Service (Las Vegas time)'});
 await expect(popup).toBeVisible();
 await expect.poll(async()=>{
  const menu=(await popup.boundingBox())!,assistant=(await panel.boundingBox())!;
  return menu.width>180&&menu.x>=0&&menu.x+menu.width<=assistant.x;
 }).toBe(true);
});

test('shared dialogs use one reported segment even when the generic stylesheet loads last',async({page})=>{
 const session=await page.context().newCDPSession(page);
 await session.send('Emulation.setDeviceMetricsOverride',{
  width:669,height:951,deviceScaleFactor:1,mobile:true,
  displayFeature:{orientation:'vertical',offset:320,maskLength:29},
 });
 await session.send('Emulation.setDevicePostureOverride',{posture:{type:'folded'}});
 await openWorship(page,'white');
 // Exercise both styles of page sheet against the actual shell. Lazy routes
 // can add a per-app width or the generic .ui-sheet rule after frame styles.
 await page.addStyleTag({content:'.talk-thread{width:50vw;max-width:none;margin:0 0 0 auto}.ui-sheet{width:100%;max-width:560px;margin:auto}'});
 const inspect=()=>page.evaluate(()=>{
  const content=document.querySelector('.app-frame-content')!;
  return ['talk-thread','talk-report-sheet','sr-dialog','lvz-switcher'].map(cls=>{
   const sheet=document.createElement('dialog');
   sheet.className='ui-sheet '+cls;
   sheet.textContent='Example';
   content.appendChild(sheet);
   sheet.showModal();
   const {left,right}=sheet.getBoundingClientRect();
   sheet.close();sheet.remove();
   return [Math.round(left),Math.round(right)];
  });
 });
 expect(await inspect()).toEqual(Array(4).fill([349,669]));
 await page.locator('.wd-sheep-button').click();
 await expect(page.locator('dialog.wd-assist')).toHaveAttribute('data-beside','true');
 expect(await inspect()).toEqual(Array(4).fill([0,320]));
});
