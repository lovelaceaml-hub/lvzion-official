import {expect,test,type WebSocketRoute} from '@playwright/test';
import {member,mid,openGroupGoals} from './group-goals-route-fixture';

const department='66666666-6666-4666-8666-000000000001';
const service='dddddddd-dddd-4ddd-8ddd-000000000001';

test('an open Talk department catches service changes, missed events and lost access',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.ben});
 try{
  await gg.db.exec(`
   insert into app_private.app_modules(module_key,display_name,short_name,route_path,status,approved_at)
    select 'worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()
    where not exists(select 1 from app_private.app_modules where module_key='worship-duty');
   insert into public.departments(id,name) values('${department}','Fictional Ushers') on conflict do nothing;
   update app_private.worship_departments set department_id='${department}' where department_key='Usher Brothers';
   delete from public.department_memberships;
   insert into public.department_memberships(member_id,department_id,started_at)
    values('${mid(member.ben)}','${department}',now()-interval '1 day');
   insert into app_private.worship_qualifications(member_id,duty_id) values('${mid(member.ben)}','usher_1');
   insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status)
    values('${service}','Third Day','Evening',now()+interval '1 day',now()+interval '1 day 2 hours','published');`);
  const {id:space}=(await gg.db.query<{id:string}>(`select id from app_private.talk_spaces where department_key='Usher Brothers'`)).rows[0];
  const topic='talk:'+space;
  await gg.db.query(`select app_private.talk_post_card($1,'cover',$2,'usher_1',null)`,[space,service]);
  await gg.db.query(`
   select app_private.talk_post_card($1,'week',null,null,(begins_at at time zone 'America/Los_Angeles')::date)
   from app_private.worship_services where id=$2`,[space,service]);

  // Keep the production client and channel protocol. Only the remote socket and token endpoint are simulated.
  const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({exp:4102444800})).toString('base64url'),'fictional'].join('.');
  await page.route('**/api/talk/live',r=>r.fulfill({json:{url:'https://talk.example.invalid',key:'fictional',token,expiresAt:null}}));
  let socket:WebSocketRoute|undefined, arrayFrames=false, joins=0;
  await page.routeWebSocket('wss://talk.example.invalid/**',ws=>{
   ws.onMessage(raw=>{
    const frame=JSON.parse(raw.toString());
    const [joinRef,ref,channel,event,payload]=Array.isArray(frame)?frame:[null,frame.ref,frame.topic,frame.event,frame.payload];
    if(event==='phx_join'){
     expect(channel).toBe('realtime:'+topic);
     expect(payload.config.private).toBe(true);
     socket=ws;arrayFrames=Array.isArray(frame);joins++;
    }
    if(event!=='phx_join'&&event!=='heartbeat')return;
    const reply={status:'ok',response:{}};
    ws.send(JSON.stringify(Array.isArray(frame)?[joinRef,ref,channel,'phx_reply',reply]:{ref,topic:channel,event:'phx_reply',payload:reply}));
   });
  });
  const changed=async(sql:string)=>{
   await gg.db.exec('delete from realtime.messages');
   await gg.db.exec(sql);
   const {rows}=await gg.db.query<{event:string;payload:object;private:boolean}>(
    'select event,payload,private from realtime.messages where topic=$1',[topic]);
   expect(rows).toEqual([{event:'changed',payload:{space},private:true}]);
   const payload={type:'broadcast',event:rows[0].event,payload:rows[0].payload};
   const channel='realtime:'+topic;
   const frame=JSON.stringify(arrayFrames?[null,null,channel,'broadcast',payload]:{topic:channel,event:'broadcast',payload});
   for(let i=0;i<3;i++)socket!.send(frame);
  };
  await page.clock.install();
  await page.goto('/talk/'+space);
  await expect(page.locator('.talk[data-live=true]')).toBeVisible();
  const next=page.getByRole('region',{name:'Next service'});
  const cover=page.getByRole('group',{name:'Usher #1 needs cover'});
  const week=page.getByRole('group',{name:'This week in Usher Brothers'});
  await expect(cover.getByRole('button',{name:'I can cover'})).toBeEnabled();
  await expect(week.getByRole('listitem')).toHaveCount(1);
  await changed(`update app_private.worship_services set period='Morning' where id='${service}'`);
  await expect(next).toContainText('Third Day Morning');
  await expect(cover).toContainText('Third Day Morning');
  await expect(week.getByRole('listitem')).toContainText('Third Day Morning');
  await expect(week).toHaveCount(1);
  await expect(cover).toHaveCount(1);

  await changed(`update app_private.worship_services set status='cancelled' where id='${service}'`);
  await expect(next).toContainText('No services scheduled yet.');
  await expect(week).toContainText('No services this week any more.');
  await expect(page.getByRole('group',{name:'Usher #1 is no longer scheduled'})).toHaveCount(1);
  await expect(page.getByRole('button',{name:'I can cover'})).toHaveCount(0);

  // Miss the republish signal, then reconnect without navigating.
  await gg.db.exec(`update app_private.worship_services set status='published' where id='${service}'`);
  await socket!.close({code:4000,reason:'Test reconnect'});
  await expect.poll(()=>joins).toBeGreaterThan(1);
  const offer=cover.getByRole('button',{name:'I can cover'});
  await expect(offer).toBeEnabled();
  await gg.db.exec(`update app_private.worship_services set status='cancelled' where id='${service}'`);
  const staleOffer=page.waitForResponse(r=>r.url().endsWith('/api/worship-duty/cover'));
  await offer.click();
  expect((await staleOffer).status()).toBe(409);
  await expect(page.getByRole('group',{name:'Usher #1 is no longer scheduled'})).toBeVisible();
  expect((await gg.db.query('select 1 from app_private.worship_cover_offers')).rows).toHaveLength(0);

  // No broadcast or user interaction when the department membership ends.
  await gg.db.query('update public.department_memberships set ended_at=now() where member_id=$1',[mid(member.ben)]);
  await page.clock.fastForward(60000);
  await expect(page.getByText('Not available right now')).toBeVisible();
  await expect(week).toHaveCount(0);
  await expect(next).toHaveCount(0);
 }finally{await gg.close();}
});
