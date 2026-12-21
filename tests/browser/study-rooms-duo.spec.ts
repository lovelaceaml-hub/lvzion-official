import {expect,test} from '@playwright/test';
import {demoSchedule,vegasDay} from '../../lib/study-rooms/domain';
import {openStudyRoute} from './study-route-fixture';

test('the open Duo keeps booking choices beside one booking and its actions',async({page})=>{
 const today=vegasDay();
 const demo=demoSchedule(today,today);
 const second={...demo.bookings[1],id:'93000000-0000-4000-8000-000000000011',resourceId:demo.resources[2].id,start:1080,end:1140,detail:'Fictional second contact',version:1};
 await page.setViewportSize({width:669,height:951});
 await openStudyRoute(page,{extra:[second]});
 await page.getByRole('button',{name:'Bookings',exact:true}).click();

 const choices=page.getByRole('list',{name:'Bookings for this date'});
 const detail=page.getByRole('region',{name:'Selected booking'});
 await expect(choices.getByRole('button',{name:/Room 2/})).toHaveAttribute('aria-pressed','true');
 await expect(detail.getByText('Example contact',{exact:false})).toBeVisible();
 const choiceBox=await choices.boundingBox(),detailBox=await detail.boundingBox();
 expect(choiceBox&&detailBox&&choiceBox.x+choiceBox.width<=detailBox.x).toBeTruthy();

 const other=choices.getByRole('button',{name:/Room 3/});
 await other.focus();
 await other.press('Space');
 await expect(other).toBeFocused();
 await expect(other).toHaveAttribute('aria-pressed','true');
 await expect(detail.getByText('Fictional second contact',{exact:false})).toBeVisible();
 await expect(detail.getByRole('button',{name:'Edit / reschedule'})).toBeEnabled();
 // Keep a draft on the second booking alive in both resize directions.
 await page.setViewportSize({width:390,height:844});
 await expect(choices).toHaveCount(0);
 await page.locator('.sr-my-list article').filter({hasText:'Fictional second contact'}).getByRole('button',{name:'Edit / reschedule'}).click();
 const editor=page.getByRole('dialog',{name:'Change reservation'});
 await editor.getByLabel('Reason for change').fill('Keep this unsaved reason');
 await page.setViewportSize({width:669,height:951});
 await expect(page.locator('.sr-booking-panes')).toHaveCount(1);
 await expect(editor.getByLabel('Reason for change')).toHaveValue('Keep this unsaved reason');
 await page.setViewportSize({width:466,height:678});
 await expect(page.locator('.sr-booking-panes')).toHaveCount(0);
 await expect(editor.getByLabel('Reason for change')).toHaveValue('Keep this unsaved reason');
 await page.keyboard.press('Escape');
 await page.setViewportSize({width:669,height:951});
 await expect(other).toHaveAttribute('aria-pressed','true');
 await detail.getByRole('button',{name:'Cancel reservation',exact:true}).click();
 const confirm=page.getByRole('dialog',{name:'Cancel reservation'});
 await confirm.getByLabel('Reason',{exact:true}).fill('Fictional plans changed');
 await confirm.getByRole('button',{name:'Confirm cancellation'}).click();
 await expect(detail.getByText('Cancelled',{exact:true})).toBeVisible();
 await expect(choices.getByRole('button',{name:/Room 2/})).toContainText('Confirmed');

 await page.evaluate(()=>document.documentElement.setAttribute('data-lvz-beside',''));
 await expect(detail).toHaveCount(0);
 await expect(page.locator('.sr-my-list article')).toHaveCount(2);
 await page.evaluate(()=>document.documentElement.removeAttribute('data-lvz-beside'));
 await expect(detail.getByText('Cancelled',{exact:true})).toBeVisible();

 await page.setViewportSize({width:951,height:669});
 await expect(detail).toBeVisible();
 await page.setViewportSize({width:466,height:678});
 await expect(detail).toHaveCount(0);
 await expect(page.locator('.sr-my-list article')).toHaveCount(2);
});

test('the timetable and Reserve fit narrow screens and Little beside the schedule',async({page})=>{
 await page.setViewportSize({width:320,height:740});
 await openStudyRoute(page);
 for(const [width,height] of [[320,740],[390,844],[466,678],[669,951],[951,669]]){
  await page.setViewportSize({width,height});
  const planner=page.getByLabel('Full-day resource schedule; scroll horizontally for more resources');
  await expect(planner).toBeVisible();
  await expect(page.getByRole('button',{name:'Reserve',exact:true})).toBeInViewport();
 }
 await page.setViewportSize({width:669,height:951});
 await page.evaluate(()=>{
  document.documentElement.setAttribute('data-lvz-beside','');
  document.documentElement.style.fontSize='200%';
 });
 await page.emulateMedia({colorScheme:'dark'});
 const reserve=page.getByRole('button',{name:'Reserve',exact:true});
 await expect(reserve).toBeInViewport();
 const box=await reserve.boundingBox();
 expect(box&&box.x+box.width<=335).toBeTruthy();
 await reserve.press('Enter');
 await expect(page.getByRole('dialog',{name:'Reserve a resource'})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(reserve).toBeFocused();
});
