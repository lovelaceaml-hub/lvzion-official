import {expect,test,type Page} from '@playwright/test';
import {NOW,openMyWeek} from './my-week-fixture';

type Answer={status:number;body?:unknown}|{error:true}|{invalidJson:true};

declare global {
 interface Window {
  fictionalLoveFeed:{
   requests:{signal:AbortSignal|null;finish:(answer:Answer)=>void}[];
   setVisibility:(value:DocumentVisibilityState)=>void;
  };
 }
}

const recognition=(recipient:string,mode='normal'):Answer=>({status:200,body:{
 settings:{live:true,mode},
 items:[{id:'fictional-recognition',recipient,message:'Thank you for the fictional welcome.',
  expressionIds:[1],firstPublishedAt:NOW}],
}});

async function openCard(page:Page){
 await page.clock.install({time:new Date(NOW)});
 await page.addInitScript(()=>{
  let visibility:DocumentVisibilityState='visible';
  Object.defineProperty(document,'visibilityState',{get:()=>visibility});
  const requests:Window['fictionalLoveFeed']['requests']=[];
  window.fictionalLoveFeed={requests,setVisibility(value){
   visibility=value;
   document.dispatchEvent(new Event('visibilitychange'));
  }};
  const fetchOriginal=window.fetch.bind(window);
  window.fetch=(input,options)=>{
   if(input!=='/api/mothers-love/member')return fetchOriginal(input,options);
   // Deliberately settle superseded requests even after abort, as a queued continuation could.
   return new Promise((resolve,reject)=>requests.push({signal:options?.signal??null,finish(answer){
    if('error' in answer)reject(new TypeError('Fictional connection failure'));
    else if('invalidJson' in answer)resolve(new Response('{',{status:200}));
    else resolve(Response.json(answer.body??null,{status:answer.status}));
   }}));
  };
 });
 await openMyWeek(page,{mothersLove:true,waitForWeek:false});
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();

 const requestCount=()=>page.evaluate(()=>window.fictionalLoveFeed.requests.length);
 return {
  card:page.getByRole('region',{name:"Mother's Love"}),
  requestCount,
  waitForCount:(count:number)=>expect.poll(requestCount).toBe(count),
  refresh:()=>page.clock.fastForward(60000),
  visibility:(value:DocumentVisibilityState)=>page.evaluate(value=>window.fictionalLoveFeed.setVisibility(value),value),
  returnEvent:(event:'focus'|'pageshow')=>page.evaluate(event=>{
   window.dispatchEvent(event==='focus'?new Event('focus'):new PageTransitionEvent('pageshow',{persisted:true}));
  },event),
  aborted:(index:number)=>page.evaluate(index=>window.fictionalLoveFeed.requests[index].signal?.aborted,index),
  async finish(index:number,answer:Answer){
   await page.evaluate(async({index,answer})=>{
    window.fictionalLoveFeed.requests[index].finish(answer);
    // Let the response, body decoding and React commit run before testing a missing card.
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
   },{index,answer});
  },
 };
}

for(const [reason,answer] of [
 ['Quiet',recognition('Quiet response item','quiet')],
 ['access loss',{status:403}],
] as const){
 test(`a stale success cannot restore Mother's Love after ${reason}`,async({page})=>{
  const feed=await openCard(page);
  await feed.waitForCount(1);
  await feed.finish(0,recognition('Fictional first recipient'));
  await expect(feed.card).toContainText('Fictional first recipient');

  await feed.refresh();
  await feed.waitForCount(2);
  await feed.refresh();
  await feed.waitForCount(3);
  expect(await feed.aborted(1)).toBe(true);
  await feed.finish(2,answer);
  await expect(feed.card).toHaveCount(0);
  await feed.finish(1,recognition('Fictional stale recipient'));
  await expect(feed.card).toHaveCount(0);
 });
}

test('refresh shows current data, clears on failures and recovers on tab restoration',async({page})=>{
 const feed=await openCard(page);
 await feed.waitForCount(1);
 await feed.finish(0,recognition('Fictional first recipient'));
 await expect(feed.card).toContainText('Fictional first recipient');

 await feed.refresh();
 await feed.waitForCount(2);
 await expect(feed.card).toContainText('Fictional first recipient');
 await feed.finish(1,recognition('Fictional updated recipient'));
 await expect(feed.card).toContainText('Fictional updated recipient');

 await feed.refresh();
 await feed.waitForCount(3);
 await feed.finish(2,{error:true});
 await expect(feed.card).toHaveCount(0);

 await feed.refresh();
 await feed.waitForCount(4);
 await feed.finish(3,recognition('Fictional recovered recipient'));
 await expect(feed.card).toContainText('Fictional recovered recipient');
 await feed.refresh();
 await feed.waitForCount(5);
 await feed.finish(4,{invalidJson:true});
 await expect(feed.card).toHaveCount(0);

 await feed.refresh();
 await feed.waitForCount(6);
 await feed.finish(5,recognition('Fictional recipient before hiding'));
 await expect(feed.card).toContainText('Fictional recipient before hiding');
 await feed.refresh();
 await feed.waitForCount(7);
 await feed.visibility('hidden');
 expect(await feed.aborted(6)).toBe(true);
 await expect(feed.card).toHaveCount(0);
 await feed.refresh();
 expect(await feed.requestCount()).toBe(7);
 await feed.visibility('visible');
 await feed.waitForCount(8);
 await feed.finish(7,recognition('Fictional recipient after return'));
 await feed.finish(6,recognition('Fictional result before return'));
 await expect(feed.card).toContainText('Fictional recipient after return');
});

for(const event of ['focus','pageshow'] as const){
 test(`${event} clears the cached card before confirming access without a visibility event`,async({page})=>{
  const feed=await openCard(page);
  await feed.waitForCount(1);
  await feed.finish(0,recognition('Fictional cached recipient'));
  await expect(feed.card).toContainText('Fictional cached recipient');
  await feed.refresh();
  await feed.waitForCount(2);

  await feed.returnEvent(event);
  await feed.waitForCount(3);
  await expect(feed.card).toHaveCount(0);
  expect(await feed.aborted(1)).toBe(true);
  await feed.finish(1,recognition('Fictional stale recipient'));
  await expect(feed.card).toHaveCount(0);
  await feed.finish(2,recognition('Fictional confirmed recipient'));
  await expect(feed.card).toContainText('Fictional confirmed recipient');
 });
}

test('leaving Home aborts the pending request and removes its refresh listeners',async({page})=>{
 const feed=await openCard(page);
 await feed.waitForCount(1);
 const tabs=page.locator('.lvz-period-tabs');
 await tabs.getByRole('button',{name:'Week',exact:true}).click();
 await expect.poll(()=>feed.aborted(0)).toBe(true);
 await feed.refresh();
 await feed.visibility('visible');
 await feed.returnEvent('focus');
 await feed.returnEvent('pageshow');
 expect(await feed.requestCount()).toBe(1);
 await feed.finish(0,recognition('Fictional unmounted recipient'));
 await expect(feed.card).toHaveCount(0);

 await tabs.getByRole('button',{name:'Today',exact:true}).click();
 await feed.waitForCount(2);
 await feed.finish(1,recognition('Fictional remounted recipient'));
 await expect(feed.card).toContainText('Fictional remounted recipient');
});
