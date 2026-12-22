// Worship Duty redesign: which sheep the round button shows, its label, and the Little Assistant client.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {computeAlerts,parseSeen,seenFrom,SHEEP_ORDER} from '../../lib/worship-duty/alerts.ts';
import {parseWorkspace} from '../../lib/worship-duty/api-contract.ts';
import {AssistantError,createAssistantTransport,parseChat,parseChatList} from '../../lib/worship-duty/assistant-client.ts';
import {fixture,sid,type Scenario} from '../browser/worship-fixture.ts';

const alertsFor=(scenario:Scenario)=>{const f=fixture(scenario);return computeAlerts(parseWorkspace(f.workspace),f.seen);};

test('each scenario lights its own sheep with a label that says why',()=>{
 const expected:Record<Exclude<Scenario,'manager'>,[string,RegExp]>={
  white:['white',/^Ask Little Assistant$/],
  guidance:['white',/^Ask Little Assistant$/],
  info:['info',/^Ask Little Assistant: you have a new duty$/],
  check:['check',/^Ask Little Assistant: your request was approved$/],
  warning:['warning',/^Ask Little Assistant: 2 change requests waiting$/],
  x:['x',/^Ask Little Assistant: a duty needs a replacement$/],
  bell:['bell',/^Ask Little Assistant: you serve tomorrow$/],
  sync:['sync',/^Ask Little Assistant: one of your duties changed$/],
 };
 for(const [scenario,[state,label]] of Object.entries(expected)){
  const alerts=alertsFor(scenario as Scenario);
  assert.equal(alerts.state,state,scenario);
  assert.match(alerts.label,label,scenario);
 }
});

test('the most important item wins and every item is listed in priority order',()=>{
 const alerts=alertsFor('manager');
 assert.equal(alerts.state,'x');
 const order=alerts.items.map(i=>SHEEP_ORDER.indexOf(i.state));
 assert.deepEqual(order,[...order].sort((a,b)=>a-b));
 assert.deepEqual(alerts.items.map(i=>i.key),['empty','requests','conflicts','songs','soon']);
});

test('a first visit lights nothing new, and opening the assistant clears the seen items',()=>{
 const f=fixture('info'),data=parseWorkspace(f.workspace);
 assert.equal(computeAlerts(data,null).state,'white');
 assert.equal(computeAlerts(data,f.seen).state,'info');
 assert.equal(computeAlerts(data,seenFrom(data)).state,'white');
 const approved=parseWorkspace(fixture('check').workspace);
 assert.equal(computeAlerts(approved,seenFrom(approved)).state,'white');
});

test('leader items stay until handled even after they are seen',()=>{
 const data=parseWorkspace(fixture('warning').workspace);
 assert.equal(computeAlerts(data,seenFrom(data)).state,'warning');
});

test('the seen record survives only in a valid shape',()=>{
 assert.equal(parseSeen(null),null);
 assert.equal(parseSeen('not json'),null);
 assert.equal(parseSeen('{"duties":1}'),null);
 assert.deepEqual(parseSeen(JSON.stringify({duties:[{key:sid(1)+':usher_door',startsAt:'2026-12-12T20:00:00Z'},{bad:true}],requests:['a',2]})),{duties:[{key:sid(1)+':usher_door',startsAt:'2026-12-12T20:00:00Z'}],requests:['a']});
});

const reply=(status:number,body:unknown)=>async()=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});

test('the assistant client reads the documented answers',async()=>{
 const calls:{url:string;body?:string}[]=[];
 const fetcher=(async(url:string,init?:RequestInit)=>{
  calls.push({url,body:init?.body as string|undefined});
  if(url.endsWith('/ask'))return reply(200,{chatId:'c1',reply:'Do you want to confirm this action?',proposal:{id:'p1',summary:'Ask your leader',changes:[{kind:'request',label:'Request a change',serviceId:'x'}]},remaining:27})();
  if(url.endsWith('/confirm'))return reply(200,{reply:'Done.',saved:true,remaining:27})();
  return reply(200,{recent:[{id:'c1',title:'Usher',updatedAt:'2026-12-11T18:00:00.000Z'}],archived:[],remaining:27})();
 }) as unknown as typeof fetch;
 const api=createAssistantTransport(fetcher);
 const asked=await api.ask('Can I be off Saturday?');
 assert.equal(asked.proposal?.status,'pending');
 assert.deepEqual(asked.proposal?.changes,[{kind:'request',label:'Request a change'}]);
 assert.deepEqual(JSON.parse(calls[0].body!),{message:'Can I be off Saturday?'});
 await api.ask('And Sunday?','c1');
 assert.deepEqual(JSON.parse(calls[1].body!),{chatId:'c1',message:'And Sunday?'});
 assert.deepEqual(await api.confirm('p1','yes'),{reply:'Done.',saved:true,remaining:27});
 const list=await api.chats();assert.equal(list.recent[0].title,'Usher');assert.deepEqual(list.topics,[]);
});

test('limit, disabled and broken answers become plain errors',async()=>{
 const limited=createAssistantTransport(reply(429,{error:'You have used today’s 30 questions.',code:'limit',remaining:0}) as unknown as typeof fetch);
 await assert.rejects(limited.ask('Hi'),(e:AssistantError)=>e.code==='limit'&&e.remaining===0&&e.status===429);
 const off=createAssistantTransport(reply(503,{error:'Off.',code:'disabled'}) as unknown as typeof fetch);
 await assert.rejects(off.chats(),(e:AssistantError)=>e.code==='disabled');
 const broken=createAssistantTransport(reply(200,{recent:'nope'}) as unknown as typeof fetch);
 await assert.rejects(broken.chats(),(e:AssistantError)=>e.code==='unavailable');
 const down=createAssistantTransport((async()=>{throw new TypeError('network');}) as unknown as typeof fetch);
 await assert.rejects(down.ask('Hi'),(e:AssistantError)=>e.code==='connection');
 assert.throws(()=>parseChatList({recent:[],archived:[],remaining:-1}));
 assert.equal(parseChat({id:'c',title:'t',archived:false,messages:[{role:'assistant',text:'x',at:'2026-12-11T00:00:00Z',proposal:{id:'p',summary:'s',changes:[],status:'accepted'}}]}).messages[0].proposal?.status,'accepted');
});

test('server topics keep their kind, and an unknown kind reads as an update',()=>{
 const list=parseChatList({recent:[],archived:[],remaining:3,topics:[{kind:'reminder',title:'You serve Saturday',flag:'',detail:'Usher Door',ask:'Tell me'},{kind:'other',title:'Something',flag:'',detail:'',ask:''},{title:7}]});
 assert.deepEqual(list.topics.map(t=>t.kind),['reminder','update']);
});
