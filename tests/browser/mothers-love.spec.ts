import {expect,test,type Page,type Route} from '@playwright/test';

// Mother's Love public pages on a phone, with the API answered by fictional data in the browser.
// The server runs with the member system off; nothing reaches a database or the old site.
const id=(n:number)=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const at=(n:number)=>new Date(Date.UTC(2026,11,18,20,0,0)-n*60000).toISOString();
const item=(n:number,extra:Record<string,unknown>={})=>({id:id(n),recipient:`Fictional Friend ${n}`,message:`Thank you for the fictional kindness ${n}.\nSecond line kept.`,expressionIds:[1,(n%9)+1],firstPublishedAt:at(n),featured:false,hearts:n%3,liked:false,...extra});
type State={live:boolean;open:boolean;mode:string;items:ReturnType<typeof item>[];sent:Record<string,unknown>[];hearts:Record<string,unknown>[]};
async function api(page:Page,state:State){
 await page.route('**/api/mothers-love**',async(route:Route)=>{
  const req=route.request();const url=new URL(req.url());
  const settings={version:1,mode:state.mode,collectionOpen:state.open&&state.live,live:state.live};
  if(url.pathname==='/api/mothers-love'&&req.method()==='GET'){
   const before=url.searchParams.get('beforeId');
   const list=before?state.items.slice(state.items.findIndex(i=>i.id===before)+1):state.items;
   return route.fulfill({json:{serverTime:new Date().toISOString(),settings,items:state.live&&state.mode!=='neutral'?list.slice(0,100):[]}});
  }
  if(url.pathname==='/api/mothers-love/heart'){
   const b=req.postDataJSON();state.hearts.push(b);const it=state.items.find(i=>i.id===b.id)!;it.liked=b.liked;it.hearts+=b.liked?1:-1;
   return route.fulfill({json:{ok:true,id:b.id,liked:b.liked,hearts:it.hearts}});
  }
  if(url.pathname==='/api/mothers-love/send'){
   const b=req.postDataJSON();state.sent.push(b);
   return route.fulfill({json:{ok:true,id:id(999),status:/shit/i.test(b.message)?'held':'published',repeat:false}});
  }
  return route.fulfill({status:404,json:{error:'not in fixture'}});
 });
}
const fresh=(over:Partial<State>={}):State=>({live:true,open:true,mode:'normal',items:Array.from({length:130},(_,i)=>item(i+1)),sent:[],hearts:[],...over});

test('public campaign has one banner and a named campaign navigation',async({page})=>{
 await api(page,fresh({items:[]}));
 await page.goto('/mothers-love/send');
 await expect(page.getByRole('banner')).toHaveCount(1);
 await expect(page.getByRole('banner')).toHaveAccessibleName('Application header');
 const campaign=page.getByRole('region',{name:"THE WORDS OF MOTHER'S LOVE"});
 await expect(campaign.getByRole('navigation',{name:"Mother's Love"}).getByRole('link',{name:'Recognitions'})).toBeVisible();
 await expect(page.getByRole('main').getByLabel('Who are you thanking?')).toBeVisible();
});

test('feed shows the newest 100 in full, Show older reaches the rest, hearts once per browser',async({page})=>{
 const state=fresh();await api(page,state);
 await page.goto('/mothers-love');
 await expect(page.getByRole('heading',{level:1,name:"THE WORDS OF MOTHER'S LOVE"})).toBeVisible();
 await expect(page.getByText("Where a mother's love resides, peace abides.")).toBeVisible();
 await expect(page.locator('.ml-card')).toHaveCount(100);
 await expect(page.locator('.ml-card').first()).toContainText('Second line kept.');
 await page.getByRole('button',{name:'Show older'}).click();
 await expect(page.locator('.ml-card')).toHaveCount(130);
 await expect(page.getByRole('button',{name:'Show older'})).toHaveCount(0);
 const first=page.locator('.ml-card').first().locator('.ml-heart');
 await expect(first).toHaveAttribute('aria-pressed','false');
 await first.click();
 await expect(first).toHaveAttribute('aria-pressed','true');
 await expect(first).toContainText('2');
 expect(state.hearts).toEqual([{id:id(1),liked:true}]);
 // Comfortable tap target on a phone.
 const box=await first.boundingBox();expect(box!.height).toBeGreaterThanOrEqual(44);
});

test('an overlapping feed refresh cannot discard the older page',async({page})=>{
 await api(page,fresh());
 await page.goto('/mothers-love');
 await expect(page.locator('.ml-card')).toHaveCount(100);
 let release!:()=>void;
 const held=new Promise<void>(resolve=>{release=resolve;});
 const isHead=(request:{url():string})=>new URL(request.url()).pathname==='/api/mothers-love'&&!new URL(request.url()).search;
 const feedRequest=page.waitForRequest(isHead);
 const aborted=page.waitForEvent('requestfailed',isHead);
 await page.route('**/api/mothers-love',async route=>{await held;await route.abort().catch(()=>{});},{times:1});
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await feedRequest;
 try{
  await page.getByRole('button',{name:'Show older'}).click();
  await expect(page.locator('.ml-card')).toHaveCount(130);
  await aborted;
 }finally{release();}
 await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
});

test('a failed send-page read can be retried without a reload',async({page})=>{
 await api(page,fresh({items:[]}));
 await page.route('**/api/mothers-love',route=>route.fulfill({status:503,json:{error:'Feed unavailable.'}}),{times:1});
 await page.goto('/mothers-love/send');
 await expect(page.getByRole('main').getByRole('alert')).toHaveText('Feed unavailable.');
 await page.getByRole('button',{name:'Try again'}).click();
 await expect(page.getByLabel('Who are you thanking?')).toBeVisible();
 await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
});

test('sending: pick expressions, preview, then a receipt; a bad word waits for review',async({page})=>{
 const state=fresh({items:[item(1)]});await api(page,state);
 await page.goto('/mothers-love/send');
 const preview=page.getByRole('button',{name:'Preview'});
 await expect(preview).toBeDisabled();
 await page.getByLabel('Your name').fill('Fictional Sender');
 await page.getByLabel('Who are you thanking?').fill('Fictional Teacher');
 await page.getByRole('checkbox',{name:/Please, after you\./}).check();
 await page.getByRole('checkbox',{name:/How Are You\?/}).check();
 await page.getByLabel('Message').fill('Thank you for waiting for everyone.');
 await expect(page.getByText(/characters left/)).toBeVisible();
 await preview.focus();
 await preview.press('Enter');
 await expect(page.getByRole('heading',{name:'Check before sending'})).toBeFocused();
 await expect(page.locator('.ml-preview').getByRole('button',{name:/Share the recognition/})).toHaveCount(0);
 await expect(page.getByText('From Fictional Sender. Your name is seen only by reviewers.')).toBeVisible();
 await page.getByRole('button',{name:'Send'}).click();
 await expect(page.getByRole('heading',{name:'Thank you'})).toBeFocused();
 await expect(page.getByText('Your recognition is published.')).toBeVisible();
 expect(state.sent).toHaveLength(1);
 expect(state.sent[0]).toMatchObject({submittedName:'Fictional Sender',recipient:'Fictional Teacher',expressionIds:[5,1]});
 expect(String(state.sent[0].requestKey)).toMatch(/^[0-9a-f-]{36}$/);
 // A second one with bad language: told up front, then held.
 await page.getByRole('button',{name:'Send another'}).click();
 await page.getByLabel('Your name').fill('Fictional Sender');
 await page.getByLabel('Who are you thanking?').fill('Fictional Cook');
 await page.getByRole('checkbox',{name:/Thank you\. It's all thanks to you/}).check();
 await page.getByLabel('Message').fill('That was a shit hot meal, thank you.');
 await expect(page.getByText('This wording will wait for a reviewer before it appears.')).toBeVisible();
 await page.getByRole('button',{name:'Preview'}).click();
 await page.getByRole('button',{name:'Send'}).click();
 await expect(page.getByText(/waiting for a reviewer/)).toBeVisible();
});

test('a half-written recognition survives a reload in the same tab, and limits are counted as people see them',async({page})=>{
 await api(page,fresh({items:[]}));
 await page.goto('/mothers-love/send');
 await page.getByLabel('Who are you thanking?').fill('Fictional Neighbor');
 await page.getByLabel('Message').fill('👍🏽'.repeat(499));
 await expect(page.getByText('1 characters left')).toBeVisible();
 await page.reload();
 await expect(page.getByLabel('Who are you thanking?')).toHaveValue('Fictional Neighbor');
});

test('closed, resting and not-yet-open states say so plainly',async({page})=>{
 const state=fresh({open:false,items:[item(1)]});await api(page,state);
 await page.goto('/mothers-love/send');
 await expect(page.getByText('Sending is closed.')).toBeVisible();
 await page.goto('/mothers-love');
 await expect(page.getByRole('link',{name:'Send a recognition'})).toHaveCount(0);
 state.mode='neutral';await page.reload();
 await expect(page.getByText('Recognitions are resting for now.')).toBeVisible();
 state.live=false;await page.reload();
 await expect(page.getByText("Mother's Love is not open yet.")).toBeVisible();
});

test('guides: the nine expressions word for word, and the sharing guide',async({page})=>{
 await page.goto('/mothers-love/expressions');
 await expect(page.locator('.ml-expressions li')).toHaveCount(9);
 await expect(page.getByRole('heading',{name:"I'll pray (or root) for you. Everything will go well."})).toBeVisible();
 await page.goto('/mothers-love/sharing');
 await expect(page.getByText('Only reviewers see your name.',{exact:false})).toBeVisible();
 await expect(page.getByText('No AI reviews recognitions.',{exact:false})).toBeVisible();
});

test('share as a picture: drawn in the browser with recipient, message and expressions, never the sender',async({page})=>{
 const state=fresh({items:[item(1)]});await api(page,state);
 await page.goto('/mothers-love');
 const share=page.getByRole('button',{name:'Share the recognition to Fictional Friend 1 as a picture'});
 const box=await share.boundingBox();expect(box!.height).toBeGreaterThanOrEqual(44);
 const download=page.waitForEvent('download');
 await share.click();
 const file=await download;
 expect(file.suggestedFilename()).toBe('mothers-love.png');
 const bytes=await (await import('node:fs/promises')).readFile(await file.path());
 expect(bytes.subarray(1,4).toString()).toBe('PNG');
 // 1080 x 1350, read from the PNG header.
 expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual([1080,1350]);
 await expect(share).toContainText('Saved');
});

test('a prepared picture can reopen native sharing with a fresh tap',async({page})=>{
 await api(page,fresh({items:[item(1)]}));
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'canShare',{value:()=>true});
  Object.defineProperty(navigator,'userActivation',{configurable:true,value:{isActive:false}});
  Object.defineProperty(navigator,'share',{value:async({files}:ShareData)=>{
   if(!navigator.userActivation.isActive||files?.[0]?.type!=='image/png')throw new Error('Invalid share');
   document.body.dataset.pictureShared=files[0].name;
  }});
 });
 await page.goto('/mothers-love');
 await page.getByRole('button',{name:/Share the recognition/}).click();
 const ready=page.getByRole('button',{name:/Open share menu for the recognition/});
 await expect(ready).toBeVisible();
 await page.evaluate(()=>Object.defineProperty(navigator,'userActivation',{value:{isActive:true}}));
 await ready.click();
 await expect(page.locator('body')).toHaveAttribute('data-picture-shared','mothers-love.png');
});

test('share as a picture: long names, many line breaks, text without spaces and all nine expressions still fit',async({page})=>{
 const names='Fictional Friend Ava, Fictional Friend Ben, Fictional Friend Cara and Devin';
 const a=item(2,{recipient:names,message:('Thank you\n').repeat(40).trim()+' last fictional words',expressionIds:[1,2,3,4,5,6,7,8,9]});
 const b=item(3,{message:'\u611f\u8b1d'.repeat(150)});
 const state=fresh({items:[a,b]});await api(page,state);
 await page.goto('/mothers-love');
 for(const [n,to] of [[2,names],[3,'Fictional Friend 3']] as const){
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:`Share the recognition to ${to} as a picture`}).click();
  const file=await download;
  if(process.env.ML_SHARE_PICTURE_OUT)await file.saveAs(process.env.ML_SHARE_PICTURE_OUT+'-'+n+'.png');
  const bytes=await (await import('node:fs/promises')).readFile(await file.path());
  expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual([1080,1350]);
 }
});


test('campaign controls fit narrow screens and remain usable with larger text in dark mode',async({page},testInfo)=>{
 await api(page,fresh({items:[item(1,{recipient:'FictionalRecipient'.repeat(5),featured:true})]}));
 for(const width of [320,390]){
  await page.setViewportSize({width,height:740});
  await page.emulateMedia({colorScheme:width===390?'dark':'light'});
  await page.goto('/mothers-love');
  await expect(page.getByRole('button',{name:/Share the recognition/})).toBeVisible();
  const nav=page.getByRole('navigation',{name:"Mother's Love"});
  for(const link of await nav.getByRole('link').all())expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.locator('.ml-warm').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(width);
  const feedPicture=await page.locator('.ml-warm').screenshot({path:testInfo.outputPath('campaign-'+width+'.png'),animations:'disabled'});
  await testInfo.attach('Campaign '+width,{body:feedPicture,contentType:'image/png'});
  await page.goto('/mothers-love/send');
  await expect(page.getByLabel('Who are you thanking?')).toBeVisible();
  await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
  expect(await page.locator('.ml-main').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(width-32);
  await page.getByLabel('Your name').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Who are you thanking?')).toBeFocused();
 }
});

test('folding, opening and turning the phone keep the card being read and the field being typed in',async({page})=>{
 const state=fresh();
 for(const [n,i] of state.items.entries())if(n%2)i.message='A longer fictional thank you. '.repeat(9);
 await api(page,state);
 await page.setViewportSize({width:466,height:678});
 await page.goto('/mothers-love');
 const cards=page.locator('.ml-card');await expect(cards).toHaveCount(100);
 const card=cards.nth(40);
 await card.evaluate(el=>window.scrollTo(0,el.getBoundingClientRect().top+scrollY-120));
 await page.waitForTimeout(100);
 for(const [width,height] of [[669,951],[951,669],[466,678],[678,466]] as const){
  await page.setViewportSize({width,height});
  await expect.poll(async()=>Math.abs((await card.boundingBox())!.y-120),{message:`card at ${width}px`}).toBeLessThan(3);
 }
 // Scrolling on right after a fold is never undone.
 await page.setViewportSize({width:466,height:678});
 await page.mouse.move(200,300);await page.mouse.wheel(0,300);
 await expect.poll(async()=>(await card.boundingBox())!.y).toBeLessThan(-150);
 await page.waitForTimeout(600);
 expect((await card.boundingBox())!.y).toBeLessThan(-150);
 // Side by side, a short card keeps its own spacing: its chips do not stretch to the taller neighbor.
 await page.setViewportSize({width:669,height:951});
 const heights=await page.locator('.ml-chips li').evaluateAll(list=>list.map(el=>el.getBoundingClientRect().height));
 expect(Math.max(...heights)-Math.min(...heights)).toBeLessThan(1);

 await page.goto('/mothers-love/send');
 const message=page.getByRole('textbox',{name:/Message/});
 await message.fill('A fictional draft.');
 for(const [width,height] of [[951,669],[466,678],[669,951],[678,466]] as const){
  await page.setViewportSize({width,height});
  await expect(message,`field at ${width}px`).toBeInViewport({ratio:.9});
  await expect(message).toBeFocused();await expect(message).toHaveValue('A fictional draft.');
 }
});
