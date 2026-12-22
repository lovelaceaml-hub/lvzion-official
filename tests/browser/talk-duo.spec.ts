import {spawn,type ChildProcess} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {expect,test,type Page} from '@playwright/test';
import {member,openGroupGoals} from './group-goals-route-fixture';

async function loopbackPort(){
 const listener=createServer();
 const ready=once(listener,'listening');
 listener.listen(0,'127.0.0.1');
 await ready;
 const address=listener.address();
 if(!address||typeof address==='string')throw new Error('Expected a loopback port.');
 await new Promise<void>((resolve,reject)=>listener.close(error=>error?reject(error):resolve()));
 return address.port;
}

async function checkLeaderRoom(page:Page,roomUrl:string,fixture:Record<string,unknown>){
 const room=new URL(roomUrl);
 const original=fixture.space as {id:string};
 const leaderTitle='Demo Group A leaders';
 let allowed=true;
 await page.route('**/api/talk/space/'+original.id,route=>route.fulfill(allowed
  ?{json:{...fixture,space:{...original,kind:'group_leaders',name:leaderTitle},readAt:'2030-01-01T00:00:00Z'}}
  :{status:403,json:{error:'This conversation is no longer available.'}}));
 const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({exp:4102444800})).toString('base64url'),'fictional'].join('.');
 await page.route('**/api/talk/live',r=>r.fulfill({json:{url:'https://talk-leaders.example.invalid',key:'fictional',token,expiresAt:null}}));
 await page.routeWebSocket('wss://talk-leaders.example.invalid/**',socket=>{
  socket.onMessage(raw=>{
   const frame=JSON.parse(raw.toString());
   const [joinRef,ref,topic,event]=Array.isArray(frame)?frame:[null,frame.ref,frame.topic,frame.event];
   if(event!=='phx_join'&&event!=='heartbeat')return;
   const response={status:'ok',response:{}};
   socket.send(JSON.stringify(Array.isArray(frame)?[joinRef,ref,topic,'phx_reply',response]:{ref,topic,event:'phx_reply',payload:response}));
  });
 });
 await page.clock.install();
 await page.goto(room.href);
 await expect(page.getByRole('heading',{name:leaderTitle,exact:true})).toBeVisible();
 await expect(page.locator('.talk[data-live=true]')).toBeVisible();
 const draft=page.getByPlaceholder('Message '+leaderTitle);
 await draft.fill('Fictional leader room draft');
 await page.locator('.talk-msg').first().getByRole('button',{name:/Actions for/}).click();
 const actions=page.getByRole('dialog',{name:'Message actions'});
 await expect(actions).toBeVisible();
 await expect(actions.getByRole('button',{name:'Forward',exact:true})).toHaveCount(0);
 allowed=false;
 // The socket stays connected and sends no invalidation when the appointment ends.
 await page.clock.fastForward(60000);
 await expect(page.getByText('Not available right now',{exact:true})).toBeVisible();
 await expect(actions).toHaveCount(0);
 await expect(draft).toHaveCount(0);
 await expect(page.locator('.talk-msg')).toHaveCount(0);
}

test('Talk v2 is off by default and keeps the existing conversation route',async({page})=>{
 const fixture=await openGroupGoals(page,{as:member.ben,path:'/talk'});
 try{
  const board=page.getByRole('link',{name:/Demo Group A board/});
  await expect(board).toBeVisible();
  await expect(page.locator('[data-talk-v2]')).toHaveCount(0);
  await expect(page.locator('a[href="/talk/settings"],a[href="/talk/activity"]')).toHaveCount(0);
  await board.click();
  await expect(page.getByRole('heading',{name:'Demo Group A board'})).toBeVisible();
  await expect(page.getByPlaceholder('Message Demo Group A')).toBeVisible();
  await page.getByPlaceholder('Message Demo Group A').fill('Fictional leader room example');
  await page.getByPlaceholder('Message Demo Group A').focus();
  await page.evaluate(()=>{
   const viewport=visualViewport!;
   Object.defineProperty(viewport,'height',{configurable:true,value:innerHeight-250});
   viewport.dispatchEvent(new Event('resize'));
  });
  await expect(page.locator('.talk[data-talk-keyboard] .talk-dock')).toHaveCSS('bottom','250px');
  const send=page.getByRole('button',{name:'Send',exact:true});
  const target=(await send.boundingBox())!;
  const refresh=page.waitForResponse(r=>r.url().includes('/api/talk/space/')&&r.ok());
  await page.mouse.move(target.x+target.width/2,target.y+target.height/2);
  await page.mouse.down();
  try{
   await expect(send).toBeFocused();
   await expect(page.locator('.talk[data-talk-keyboard] .talk-dock')).toHaveCSS('bottom','250px');
   expect((await send.boundingBox())!.y).toBeCloseTo(target.y,0);
  }finally{await page.mouse.up();}
  const room=(await refresh).json();
  await expect(page.getByText('Fictional leader room example',{exact:true})).toBeVisible();

  await page.evaluate(()=>{
   const viewport=visualViewport!;
   Reflect.deleteProperty(viewport,'height');
   viewport.dispatchEvent(new Event('resize'));
  });
  await expect(page.locator('.talk[data-talk-keyboard]')).toHaveCount(0);

  await expect(board).toHaveCount(0);
  await checkLeaderRoom(page,page.url(),await room);
 }finally{await fixture.close();}
});

test.describe('Talk v2 on an isolated loopback server',()=>{
 let server:ChildProcess|undefined,origin:string;
 test.beforeAll(async()=>{
  const port=await loopbackPort();
  origin='http://127.0.0.1:'+port;
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{
   env:{...process.env,LVZ_TALK_V2_ENABLED:'true',LVZ_MEMBER_SYSTEM_ENABLED:'false',LVZ_SELF_SERVICE_SIGNUP_ENABLED:'false'},
   stdio:'ignore',
  });
  await expect.poll(async()=>fetch(origin+'/talk').then(r=>r.ok).catch(()=>false),{timeout:20000}).toBe(true);
 });
 test.afterAll(async()=>{
  if(server&&server.exitCode===null&&server.signalCode===null){
   const exited=once(server,'exit');
   server.kill();
   await exited;
  }
 });

 test('the persistent inbox refreshes for reads, new posts and Back',async({page})=>{
  const fixture=await openGroupGoals(page,{as:member.ben,path:origin+'/talk'});
  try{
   const inbox=page.getByRole('navigation',{name:'Talk conversations'});
   const board=inbox.getByRole('link',{name:/Demo Group A board/});
   await board.click();
   const draft=page.getByPlaceholder('Message Demo Group A');
   await draft.fill('Fictional unread board post');
   await page.getByRole('button',{name:'Send',exact:true}).click();
   const message=page.locator('.talk-msg').filter({hasText:'Fictional unread board post'});
   const id=(await message.getAttribute('id'))!.slice(2);
   await fixture.db.query("update app_private.talk_messages set created_at=now()-interval '2 days' where id=$1",[id]);

   fixture.use(member.gina);
   await page.goto(origin+'/talk');
   await page.setViewportSize({width:669,height:951});
   await expect(board).toHaveAccessibleName('Demo Group A board, 1 new');
   const timestamp=board.locator('small');
   const oldTime=await timestamp.textContent();
   await board.click();
   await expect(board).toHaveAccessibleName('Demo Group A board');
   await draft.fill('Fictional new activity');
   await page.getByRole('button',{name:'Send',exact:true}).click();
   await expect(timestamp).not.toHaveText(oldTime!);

   await page.setViewportSize({width:390,height:844});
   const refreshed=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/talk'&&response.ok());
   await page.getByRole('region',{name:'Conversation',exact:true}).getByRole('link',{name:'Talk',exact:true}).click();
   await refreshed;
   await expect(board).toBeVisible();
   await expect(board).toHaveAccessibleName('Demo Group A board');
  }finally{await fixture.close();}
 });

 test('long room names and both unread counts fit the Talk inbox',async({page})=>{
  const fixture=await openGroupGoals(page,{as:member.ben,path:origin+'/talk'});
  try{
   const name='Fictional North Valley Weekend Welcome and Visitor Orientation Team';
   const roomId='10000000-0000-4000-8000-000000000099';
   const inbox=page.getByRole('navigation',{name:'Talk conversations'});
   await page.route('**/api/talk',route=>route.fulfill({json:{spaces:[{
    id:roomId,kind:'unit',name,groupId:roomId,groupName:'Fictional North Valley',unitId:roomId,leader:true,
    unread:125,forYou:102,lastAt:'2026-12-18T20:00:00Z',
   }]}}));
   await page.reload();
   const room=inbox.getByRole('link',{name:name+' chat, 125 new, 102 for you'});
   await expect(room).toBeVisible();
   for(const width of [320,390,720]){
    await page.setViewportSize({width,height:950});
    await expect.poll(()=>room.evaluate(element=>element.scrollWidth<=element.clientWidth+1)).toBe(true);
    const [mention,unread]=await room.locator('.talk-count').all();
    const [first,second]=await Promise.all([mention.boundingBox(),unread.boundingBox()]);
    if(width===320)expect(first!.x).toBeLessThan(second!.x);
    else expect(first!.y).toBeLessThan(second!.y);
    await room.focus();
    await expect(room).toBeFocused();
    if(process.env.LVZ_SCREENSHOT_DIR)await page.screenshot({path:process.env.LVZ_SCREENSHOT_DIR+'/talk-inbox-'+width+'.png'});
   }
   await page.setViewportSize({width:320,height:850});
   await page.evaluate(()=>{
    document.documentElement.dataset.lvzScheme='dark';
    for(const size of ['xs','sm','md','lg']){
     const key='--lvz-text-'+size;
     const value=getComputedStyle(document.documentElement).getPropertyValue(key);
     document.documentElement.style.setProperty(key,parseFloat(value)*2+'px');
    }
   });
   await expect.poll(()=>room.evaluate(element=>element.scrollWidth<=element.clientWidth+1)).toBe(true);
   await expect.poll(()=>room.locator('.talk-count').evaluateAll(counts=>counts.every(count=>count.scrollHeight<=count.clientHeight+1))).toBe(true);
  }finally{await fixture.close();}
 });

 test('idle Talk lists drop leader-room items after appointment loss',async({page})=>{
  const fixture=await openGroupGoals(page,{as:member.isla,path:origin+'/talk'});
  try{
   const board={id:'10000000-0000-4000-8000-000000000001',kind:'group',name:'Fictional Valley',
    groupId:'10000000-0000-4000-8000-000000000099',groupName:'Fictional Valley',unitId:null,leader:true,
    unread:0,forYou:0,lastAt:null};
   const leader={...board,id:'10000000-0000-4000-8000-000000000002',kind:'group_leaders',name:'Fictional Valley leaders'};
   let appointed=true;
   let threadsRechecked=false;
   await page.clock.install();
   await page.route('**/api/talk',route=>route.fulfill({json:{spaces:appointed?[board,leader]:[board]}}));
   // Hold stale shortcut responses while the inbox independently rechecks room access.
   await page.route('**/api/talk/threads',route=>route.fulfill({json:{newThreads:threadsRechecked?60:61,threads:(threadsRechecked?[board]:[board,leader]).map(space=>({
    spaceId:space.id,spaceKind:space.kind,spaceName:space.name,message:{replyNew:1},
   }))}}));
   await page.route('**/api/talk/saved',route=>route.fulfill({json:{due:2,items:[board,leader].map(space=>({
    spaceId:space.id,due:true,remindAt:null,
   }))}}));
   await page.reload();
   const inbox=page.getByRole('navigation',{name:'Talk conversations'});
   const leaderRoom=inbox.getByRole('link',{name:'Fictional Valley leaders',exact:true});
   await expect(leaderRoom).toBeVisible();
   await expect(inbox.getByRole('link',{name:'Threads, 61 with new replies',exact:true})).toBeVisible();
   await expect(inbox.getByRole('link',{name:'Saved, 2 reminders due',exact:true})).toBeVisible();
   appointed=false;
   await page.clock.fastForward(60_000);
   await expect(leaderRoom).toHaveCount(0);
   await expect(inbox.getByRole('link',{name:'Threads',exact:true})).toBeVisible();
   await expect(inbox.getByRole('link',{name:'Saved, 1 reminder due',exact:true})).toBeVisible();
   threadsRechecked=true;
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await expect(inbox.getByRole('link',{name:'Threads, 60 with new replies',exact:true})).toBeVisible();
   await expect(inbox.getByRole('link',{name:'Fictional Valley board',exact:true})).toBeVisible();
   appointed=true;
   await page.route('**/api/talk/saved',route=>route.fulfill({json:{due:0,items:appointed?[{
    spaceId:leader.id,spaceKind:leader.kind,spaceName:leader.name,due:false,remindAt:null,savedAt:leader.lastAt,
    message:{id:'10000000-0000-4000-8000-000000000003',body:'Fictional private saved message'},
   }]:[]}}));
   await page.goto(origin+'/talk/saved');
   const saved=page.getByRole('heading',{name:'Fictional private saved message'});
   await expect(saved).toBeVisible();
   appointed=false;
   await page.clock.fastForward(60_000);
   await expect(saved).toHaveCount(0);
  }finally{await fixture.close();}
 });

 test('Talk panes and draft stay usable through folding, the side rail and the keyboard',async({page})=>{
  const fixture=await openGroupGoals(page,{as:member.ben,path:origin+'/talk'});
  try{
   const inbox=page.locator('nav.talk-workspace-inbox');
   const detail=page.getByRole('region',{name:'Conversation',exact:true});
   await page.getByRole('navigation',{name:'Talk conversations'}).getByRole('link',{name:/Demo Group A board/}).click();
   const input=detail.getByPlaceholder('Message Demo Group A');
   const dock=detail.locator('.talk-dock');
   await input.fill('Fictional draft across poses');
   for(const [width,height] of [[320,680],[390,844],[466,678],[669,951],[951,669]]){
    await page.setViewportSize({width,height});
    // The persistent inbox stays mounted even when a compact conversation hides it from the accessibility tree.
    await expect(inbox).toHaveCount(1);
    if(width>=640)await expect(inbox).toBeVisible();else await expect(inbox).toBeHidden();
    await expect(input).toHaveValue('Fictional draft across poses');
    await expect.poll(async()=>{
     const [box,pane]=await Promise.all([dock.boundingBox(),detail.boundingBox()]);
     return width<640?box!.x>=0&&box!.x+box!.width<=width:box!.x>=pane!.x-1&&box!.x+box!.width<=pane!.x+pane!.width+1;
    }).toBe(true);
   }
   await page.setViewportSize({width:669,height:951});
   await page.locator('.wd-sheep-button').click();
   const little=page.getByRole('dialog',{name:'Little Assistant'});
   await expect(little).toHaveAttribute('data-beside','true');
   await expect(inbox).toHaveCount(1);
   await expect(inbox).toBeHidden();
   await input.focus();
   await expect(input).toBeFocused();
   const [composer,assistant]=await Promise.all([dock.boundingBox(),little.boundingBox()]);
   expect(composer!.x+composer!.width).toBeLessThanOrEqual(assistant!.x+1);

   // Emulate the software keyboard shrinking the visual viewport without resizing the layout viewport.
   await page.evaluate(()=>{
    const viewport=visualViewport!;
    Object.defineProperty(viewport,'height',{configurable:true,value:innerHeight-300});
    viewport.dispatchEvent(new Event('resize'));
   });
   await expect(page.locator('.talk-workspace')).toHaveAttribute('data-talk-keyboard','');
   await expect.poll(async()=>{const box=(await dock.boundingBox())!;return box.y+box.height;}).toBeLessThanOrEqual(652);
   await page.evaluate(()=>{
    const viewport=visualViewport!;
    Reflect.deleteProperty(viewport,'height');
    viewport.dispatchEvent(new Event('resize'));
   });
   await expect(page.locator('.talk-workspace[data-talk-keyboard]')).toHaveCount(0);
   await little.getByRole('button',{name:'Close Little Assistant'}).click();
   await expect(inbox).toBeVisible();
   await expect(input).toHaveValue('Fictional draft across poses');
   await page.evaluate(()=>{
    document.documentElement.dataset.lvzScheme='dark';
    document.documentElement.style.setProperty('--lvz-text-md','32px');
   });
   await expect.poll(()=>detail.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  }finally{await fixture.close();}
 });

 test('Duo preserves history, writer-only Seen by and thread mute, then clears the revoked space',async({page})=>{
  test.setTimeout(65000);
  const fixture=await openGroupGoals(page,{as:member.ben,path:origin+'/talk'});
  try{
   const inbox=page.getByRole('navigation',{name:'Talk conversations'});
   const detail=page.getByRole('region',{name:'Conversation',exact:true});
   const board=inbox.getByRole('link',{name:/Demo Group A board/});
   await expect(board).toBeVisible();
   const room=(await board.getAttribute('href'))!;
   await expect(inbox.getByRole('link',{name:/^Talk settings/})).toHaveAttribute('href','/talk/settings');
   await expect(inbox.getByRole('link',{name:/^Activity/})).toHaveAttribute('href','/talk/activity');
   // The workspace needs no preferences call and the composer uses the existing Talk command.
   await page.route('**/api/talk/preferences',r=>r.fulfill({status:503,json:{error:'No preferences schema in this fixture.'}}));
   await board.focus();
   await page.keyboard.press('Enter');
   const title=detail.getByRole('heading',{name:'Demo Group A board'});
   await expect(title).toBeFocused();
   await expect(inbox).toBeHidden();
   await detail.getByRole('link',{name:'Talk',exact:true}).click();
   await expect(board).toBeFocused();
   await page.goBack();
   await expect(title).toBeFocused();
   await page.setViewportSize({width:669,height:951});
   await expect(board).toBeVisible();
   await expect(board).toHaveAttribute('aria-current','page');
   await expect.poll(async()=>{
    const [left,right]=await Promise.all([inbox.boundingBox(),detail.boundingBox()]);
    return Math.abs(left!.width-right!.width);
   }).toBeLessThan(2);
   await page.setViewportSize({width:951,height:669});
   await expect.poll(async()=>{
    const [left,right]=await Promise.all([inbox.boundingBox(),detail.boundingBox()]);
    return right!.width-left!.width;
   }).toBeGreaterThan(20);
   await page.setViewportSize({width:669,height:951});

   const draft=detail.getByPlaceholder('Message Demo Group A');
   await draft.fill('Fictional Duo welcome message');
   await detail.getByRole('button',{name:'Send',exact:true}).click();
   const message=detail.locator('.talk-msg').filter({hasText:'Fictional Duo welcome message'});
   await expect(message).toBeVisible();
   const anchor=(await message.getAttribute('id'))!;
   const threadLink=origin+room+'#thread-'+anchor.slice(2);

   fixture.use(member.isla);
   await page.goto(origin+'/talk');
   const read=page.waitForResponse(r=>r.url().endsWith('/api/talk/command')&&r.request().postDataJSON().op==='read'&&r.ok());
   await page.goto(origin+room+'#'+anchor);
   await expect(message).toBeFocused();
   await read;
   await expect(message.getByRole('button',{name:/Seen by/})).toHaveCount(0);
   await expect(inbox.getByRole('button',{name:/Seen by/})).toHaveCount(0);

   fixture.use(member.ben);
   await page.goto(origin+'/talk');
   await page.goto(threadLink);
   const thread=page.getByRole('dialog',{name:'Replies'});
   await expect(thread.getByText('Fictional Duo welcome message')).toBeVisible();
   const replyDock=thread.locator('.talk-thread-dock');
   await expect.poll(async()=>{
    const [panel,dock]=await Promise.all([thread.boundingBox(),replyDock.boundingBox()]);
    return Math.abs(panel!.y+panel!.height-dock!.y-dock!.height);
   }).toBeLessThan(24);
   await thread.getByRole('button',{name:'Mute thread'}).click();
   await expect(thread.getByRole('button',{name:'Unmute thread'})).toBeVisible();
   await page.reload();
   await expect(thread.getByRole('button',{name:'Unmute thread'})).toBeVisible();
   await thread.getByRole('button',{name:'Close replies view'}).click();
   await message.getByRole('button',{name:'Seen by 1'}).click();
   const seen=page.getByRole('dialog',{name:'Seen by'});
   await expect(seen.getByRole('listitem')).toHaveText(['Isla Example']);
   await seen.getByRole('button',{name:'Close'}).click();

   await page.locator('.wd-sheep-button').click();
   await expect(page.getByRole('dialog',{name:'Little Assistant'})).toHaveAttribute('data-beside','true');
   await expect(inbox).toBeHidden();
   await expect(draft).toBeVisible();
   await page.getByRole('button',{name:'Close Little Assistant'}).click();
   await expect(board).toBeVisible();

   await draft.fill('Fictional unsent draft');
   await message.getByRole('button',{name:/Actions for/}).click();
   await expect(page.getByRole('dialog',{name:'Message actions'})).toBeVisible();
   // Leave the last successful inbox response stale. A denied conversation must still redact its row immediately.
   await page.route(/\/api\/talk$/,r=>r.fulfill({status:503,json:{error:'Temporary inbox error.'}}));
   fixture.use(member.cara);
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await expect(detail.getByRole('heading',{name:'Not available right now'})).toBeFocused();
   await expect(page.getByRole('dialog',{name:'Message actions'})).toHaveCount(0);
   await expect(draft).toHaveCount(0);
   await expect(message).toHaveCount(0);
   await expect(board).toHaveCount(0);
   await page.evaluate(hash=>{location.hash=hash;},'#'+anchor);
   await expect(message).toHaveCount(0);
   await page.setViewportSize({width:466,height:678});
   await expect(detail.getByRole('heading',{name:'Not available right now'})).toBeVisible();
   await page.goto(origin+'/talk');
   await page.goto(threadLink);
   await expect(detail.getByRole('heading',{name:'Not available right now'})).toBeVisible();
   await page.goBack();
   await expect(message).toHaveCount(0);
  }finally{await fixture.close();}
 });
});
