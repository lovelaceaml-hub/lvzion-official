import {readFileSync} from 'node:fs';
import {expect,test} from '@playwright/test';

// Use the shipped rules with the workspace's pane structure, independent of member sign-in.
const styles=readFileSync('components/media-team/workspace.module.css','utf8').replace(/:global\(([^)]+)\)/g,'$1');
const shared=['styles/lvz-tokens.css','styles/lvz-ui.css'].map(file=>readFileSync(file,'utf8')).join('\n');
const paneFixture=`<meta name="viewport" content="width=device-width,initial-scale=1">
<style>${shared}${styles}</style>
<main class="ui-main workspace">
 <h1>Fictional Media Team project with a long rehearsal name</h1>
 <div class="panes">
  <div class="pane"><section class="section"><h2>Event brief</h2><a href="#files" class="ui-link">Project files</a></section></div>
  <section class="section"><h2>Assignments</h2><article class="task">
   <div class="taskHead"><h3>Review the opening video and the long lower-third titles</h3><span data-stage="review">In Review</span></div>
   <dl class="facts"><div><dt>Owner</dt><dd>Fictional-Member-With-A-Very-Long-Unbroken-Surname</dd></div></dl>
   <form class="form"><fieldset><label>Feedback<textarea></textarea></label><button type="button" class="ui-button">Save review</button></fieldset></form>
  </article></section>
 </div>
</main>`;

test('Media Team panes use both Duo halves and collapse beside Little',async({page})=>{
 await page.setContent(paneFixture);
 const brief=page.getByRole('heading',{name:'Event brief'});
 const assignments=page.getByRole('heading',{name:'Assignments'});
 for(const [width,height,split] of [[320,700,false],[390,844,false],[466,678,false],[669,951,true],[951,669,true]] as const){
  await page.setViewportSize({width,height});
  const left=(await brief.boundingBox())!,right=(await assignments.boundingBox())!;
  expect(left.x<right.x).toBe(split);
  expect(left.y===right.y).toBe(split);
  if(split)expect(right.x-(left.x+left.width)).toBeGreaterThanOrEqual(16);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.setViewportSize({width:669,height:951});
 await page.evaluate(()=>{
  document.documentElement.dataset.lvzBeside='';
  document.documentElement.dataset.lvzScheme='dark';
  document.body.style.width='334px';
  document.documentElement.style.fontSize='200%';
 });
 expect((await brief.boundingBox())!.x).toBe((await assignments.boundingBox())!.x);
 const feedback=page.getByRole('textbox',{name:'Feedback'});
 await feedback.focus();
 await page.keyboard.type('Fictional review note');
 await page.keyboard.press('Tab');
 const save=page.getByRole('button',{name:'Save review'});
 await expect(save).toBeFocused();
 const button=(await save.boundingBox())!;
 expect(button.height).toBeGreaterThanOrEqual(44);
 expect(button.x+button.width).toBeLessThanOrEqual(334);
});
