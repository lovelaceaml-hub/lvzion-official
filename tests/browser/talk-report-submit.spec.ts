import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {join} from 'node:path';
import {expect,test} from '@playwright/test';
import {member,openGroupGoals} from './group-goals-route-fixture';

const reportId='aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const captureDir=process.env.LVZ_TALK_REPORT_SCREENSHOTS;
const locationFor=async()=>{
 const listener=createServer();
 const ready=once(listener,'listening');
 listener.listen(0,'127.0.0.1');
 await ready;
 const address=listener.address();
 if(!address||typeof address==='string')throw new Error('Expected a loopback port.');
 await new Promise<void>(resolve=>listener.close(()=>resolve()));
 return address.port;
};

test('Report post is hidden by default',async({page})=>{
 const fixture=await openGroupGoals(page,{as:member.ben,path:'/talk'});
 try{
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await page.getByPlaceholder('Message Demo Group A').fill('Fictional post with moderation disabled');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  await page.getByRole('button',{name:/Actions for/}).click();
  const actions=page.getByRole('dialog',{name:'Message actions'});
  await expect(actions.getByRole('button',{name:'Copy text'})).toBeVisible();
  await expect(actions.getByRole('button',{name:'Report post'})).toHaveCount(0);
 }finally{await fixture.close();}
});

for(const v2 of [false,true])test(`members report posts and replies with Talk v2=${v2}`,async({page})=>{
 test.setTimeout(55000);
 await page.emulateMedia({reducedMotion:'reduce'});
 const port=await locationFor(),origin='http://127.0.0.1:'+port;
 const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{
  env:{...process.env,LVZ_TALK_MODERATION_ENABLED:'true',LVZ_TALK_V2_ENABLED:String(v2),LVZ_MEMBER_SYSTEM_ENABLED:'false',LVZ_SELF_SERVICE_SIGNUP_ENABLED:'false'},
  stdio:'ignore',
 });
 try{
  await expect.poll(()=>fetch(origin+'/talk').then(r=>r.ok).catch(()=>false),{timeout:20000}).toBe(true);
  const fixture=await openGroupGoals(page,{as:member.ben,path:origin+'/talk'});
  try{
   const board=page.getByRole('link',{name:/Demo Group A board/});
   const url=origin+(await board.getAttribute('href'))!;
   await board.click();
   await page.getByPlaceholder('Message Demo Group A').fill('Fictional Saturday setup post');
   await page.getByRole('button',{name:'Send',exact:true}).click();
   const post=page.locator('.talk-msg').filter({hasText:'Fictional Saturday setup post'});
   const postId=(await post.getAttribute('id'))!.slice(2);
   await post.getByRole('button',{name:/Actions for/}).click();
   await page.getByRole('dialog',{name:'Message actions'}).getByRole('button',{name:'Reply'}).click();
   const replies=page.getByRole('dialog',{name:'Replies'});
   await replies.getByPlaceholder('Reply').fill('Fictional follow-up about setup');
   await replies.getByRole('button',{name:'Send reply'}).click();
   const reply=replies.locator('.talk-msg').filter({hasText:'Fictional follow-up about setup'});
   const replyId=(await reply.getAttribute('id'))!.slice(2);
   await replies.getByRole('button',{name:'Close replies view'}).click();

   fixture.use(member.isla);
   await page.goto(origin+'/talk');
   await page.goto(url);
   const requests:unknown[]=[];
   let allow=true;
   await page.route('**/api/talk/reports',async route=>{
    requests.push(route.request().postDataJSON());
    if(!allow)return route.fulfill({status:403,json:{code:'REPORT_DENIED'}});
    return requests.length===1?route.fulfill({status:503,json:{code:'UNAVAILABLE'}}):route.fulfill({json:{id:reportId}});
   });
   const postActions=post.getByRole('button',{name:/Actions for/});
   await postActions.focus();
   await page.keyboard.press('Enter');
   const entry=page.getByRole('dialog',{name:'Message actions'}).getByRole('button',{name:'Report post'});
   await entry.focus();
   await page.keyboard.press('Enter');
   const report=page.getByRole('dialog',{name:'Report this post'});
   const reason=report.getByRole('button',{name:/^Reason/});
   const options=report.getByRole('listbox',{name:'Reason'});
   const details=report.getByRole('textbox',{name:'Details'});
   const submit=report.getByRole('button',{name:'Submit report'});
   await expect(reason).toBeFocused();
   await expect(report).toContainText('Authorized reviewers can see your identity');
   await expect(report.getByText('Required for Something else.')).toHaveCount(0);
   await expect(report).toContainText('The post stays visible during review');
   if(v2){
    for(const [width,height] of [[320,740],[390,844],[466,678],[669,951],[951,669]]){
     await page.setViewportSize({width,height});
     const box=(await report.boundingBox())!;
     expect(box.x).toBeGreaterThanOrEqual(0);
     expect(box.x+box.width).toBeLessThanOrEqual(width+1);
     expect(box.y+box.height).toBeLessThanOrEqual(height+1);
     if(width>=640)expect(box.x).toBeGreaterThanOrEqual(width/2);
    }
    await page.setViewportSize({width:669,height:951});
    await page.evaluate(()=>{document.documentElement.dataset.lvzBeside='';});
    const beside=(await report.boundingBox())!;
    expect(beside.x+beside.width).toBeLessThanOrEqual(669/2);
    await expect(reason).toBeFocused();
    await page.evaluate(()=>{delete document.documentElement.dataset.lvzBeside;});
    await page.setViewportSize({width:390,height:844});
   }
   await page.keyboard.press('ArrowDown');
   await expect(options).toBeFocused();
   await page.keyboard.press('Escape');
   await expect(reason).toBeFocused();
   await expect(report).toBeVisible();
   await page.keyboard.press('Escape');
   await expect(report).toBeHidden();
   await postActions.click();
   await entry.click();
   await submit.click();
   await expect(report.getByRole('alert')).toHaveText('Choose a reason.');
   await expect(reason).toBeFocused();
   await page.keyboard.press('ArrowDown');
   await expect(options).toBeFocused();
   await page.keyboard.press('ArrowDown');
   await page.keyboard.press('ArrowDown');
   await page.keyboard.press('Enter');
   await expect(reason).toHaveAccessibleName('Reason Something else');
   await expect(report.getByText('Required for Something else.')).toBeVisible();
   await expect(reason).toBeFocused();
   await submit.click();
   await expect(report.getByRole('alert')).toHaveText('Add details for Something else.');
   await expect(details).toBeFocused();
   expect(requests).toHaveLength(0);
   await details.fill('Fictional extra detail');
   if(v2){
    await page.setViewportSize({width:320,height:740});
    await page.evaluate(()=>{
     const viewport=window.visualViewport!;
     Object.defineProperties(viewport,{height:{configurable:true,value:260},offsetTop:{configurable:true,value:44}});
     viewport.dispatchEvent(new Event('resize'));
    });
    const keyboardBox=(await report.boundingBox())!;
    expect(keyboardBox.y).toBeGreaterThanOrEqual(44);
    expect(keyboardBox.y+keyboardBox.height).toBeLessThanOrEqual(305);
    await expect(details).toBeFocused();
    await expect(details).toHaveValue('Fictional extra detail');
    await submit.scrollIntoViewIfNeeded();
    const submitBox=(await submit.boundingBox())!;
    expect(submitBox.y+submitBox.height).toBeLessThanOrEqual(305);
    await page.evaluate(()=>{
     Reflect.deleteProperty(visualViewport!,'height');
     Reflect.deleteProperty(visualViewport!,'offsetTop');
     visualViewport!.dispatchEvent(new Event('resize'));
    });
   }
   if(v2&&captureDir)await page.screenshot({path:join(captureDir,'talk-report-submission.png')});
   await submit.click();
   await expect(report.getByRole('alert')).toHaveText('Could not submit the report. Try again.');
   await expect(details).toHaveValue('Fictional extra detail');
   if(v2&&captureDir)await page.screenshot({path:join(captureDir,'talk-report-retry.png')});
   await submit.click();
   await expect(report).toBeHidden();
   await expect(post).toBeVisible();
   await expect(page.getByText('Report submitted. The post stays visible during review.')).toBeVisible();
   expect(requests).toEqual(Array(2).fill({messageId:postId,reason:'Something else · Fictional extra detail'}));

   await page.goto(origin+'/talk');
   await page.goto(url+'#thread-'+postId);
   await reply.getByRole('button',{name:/Actions for/}).click();
   await entry.click();
   await reason.click();
   await options.getByRole('option',{name:'Personal information',exact:true}).click();
   await submit.click();
   await expect(report).toBeHidden();
   await expect(reply).toBeVisible();
   expect(requests.at(-1)).toEqual({messageId:replyId,reason:'Personal information'});

   await reply.getByRole('button',{name:/Actions for/}).click();
   await entry.click();
   await reason.click();
   await options.getByRole('option',{name:'Something else',exact:true}).click();
   await details.fill('Fictional draft to discard');
   allow=false;
   fixture.use(member.cara);
   await submit.click();
   await expect(report).toHaveCount(0);
   await expect(page.getByText('Not available right now',{exact:true})).toBeVisible();
   await expect(post).toHaveCount(0);
   await expect(reply).toHaveCount(0);
   await expect(page.getByText('Fictional draft to discard')).toHaveCount(0);
  }finally{await fixture.close();}
 }finally{
  if(server.exitCode===null&&server.signalCode===null){
   const done=once(server,'exit');server.kill();await done;
  }
 }
});
