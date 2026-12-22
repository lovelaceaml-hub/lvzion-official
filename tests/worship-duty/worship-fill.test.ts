// Fill, ported with its tests from the duty app (worship-duty-app tests/unit/fill.test.mjs): who it proposes
// for each empty duty in each of its four ways, and the rules it must never break on 400 made-up months.
// Duty names are lvz.app's keys (Sermon is opening_prayer, Prayer of Thanks is thanks_prayer). Fictional people only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fill,fillDuties,canTake,canAlsoServe,doubleDuties,prayerOf,rulesFromCatalog,workload,suggestReplacements,type FillProfile,type FillService} from '../../lib/worship-duty/fill.ts';
import {CATALOG,DEPARTMENTS,PRAYERS,USHERS,TEACHERS,hasDuty} from '../../lib/worship-duty/domain.ts';

const kindOf=(id:string)=>PRAYERS.includes(id as never)?'prayer':USHERS.includes(id as never)?'usher':TEACHERS.includes(id as never)?'teacher':id==='opening_prayer'?'opening':'ordinary';
const catalog={departments:DEPARTMENTS.map(key=>({key,active:true,duties:CATALOG.filter(d=>d.department===key).map(d=>({id:d.id,kind:kindOf(d.id),active:true}))}))};
const rules=rulesFromCatalog(catalog);
const departmentOf=(duty:string)=>rules.department(duty);
const TIMES:Record<string,string>={'Early Morning':'05:00',Morning:'10:00',Afternoon:'14:30',Evening:'19:30'};

function profile(_department:string,name:string,duties:string[],extra:{away?:string[];active?:boolean;manualOnly?:boolean;awayAt?:(s:FillService)=>boolean}={}):FillProfile{
 const away=new Set(extra.away??[]);
 return{key:name,name,active:extra.active??true,duties,manualOnly:extra.manualOnly??false,available:s=>!away.has(s.date)&&!(extra.awayAt?.(s))};
}
const away=(dates:string[])=>({away:dates});
const rostersFor=(rosters:Record<string,FillProfile[]>)=>(duty:string)=>rosters[departmentOf(duty)]??[];
function service(date:string,label='Morning',assignments:Record<string,string>={},worship='Sabbath Day'):FillService&{worship:string;label:string}{
 return{id:date+'_'+label.toLowerCase().replace(/ /g,'-'),date,kind:worship+'|'+label,startsAt:Date.parse(`${date}T${TIMES[label]}:00Z`),assignments,worship,label};
}
const picks=(r:ReturnType<typeof fill>)=>r.proposals.map(p=>[p.serviceId,p.duty,p.name]);
const names=(r:ReturnType<typeof fill>)=>r.proposals.map(p=>p.name);
const run=(services:FillService[],duties:string[]|((s:FillService)=>readonly string[]),rosterFor:(d:string)=>readonly FillProfile[],stats:Record<string,{past8?:number;upcoming?:number;last?:string}>,options:Parameters<typeof fill>[5]={})=>fill(rules,services,duties,rosterFor,stats,options);

test('Fill gives each empty duty to the least-served member who can take it, one duty each',()=>{
 const sisters=['usher_door','usher_front'];
 const roster=[profile('Usher Sisters','S. Leah',sisters,away(['2026-09-19'])),profile('Usher Sisters','S. Naomi',sisters),profile('Usher Sisters','S. Esther',sisters),profile('Usher Sisters','S. Grace',['usher_front'])];
 const services=[service('2026-09-26','Morning',{usher_door:'S. Esther'}),service('2026-09-12'),service('2026-09-19')];
 const stats={'S. Leah':{past8:1,upcoming:0,last:'2026-08-29'},'S. Naomi':{past8:1,upcoming:0,last:'2026-08-01'},'S. Esther':{past8:2,upcoming:1,last:'2026-08-22'}};
 const result=run(services,sisters,()=>roster,stats);
 assert.deepEqual(picks(result),[
  ['2026-09-12_morning','usher_door','S. Naomi'],['2026-09-12_morning','usher_front','S. Grace'],
  ['2026-09-19_morning','usher_door','S. Naomi'],['2026-09-19_morning','usher_front','S. Grace'],
  ['2026-09-26_morning','usher_front','S. Leah'],
 ]);
 assert.equal(result.proposals[0].key,'S. Naomi');
 assert.deepEqual(result.unfilled,[]);
 const none=run([service('2026-09-19')],['usher_door'],()=>roster.slice(0,1),{});
 assert.deepEqual([none.proposals.length,none.unfilled],[0,[{serviceId:'2026-09-19_morning',duty:'usher_door',reason:'away'}]]);
});

test('Fill spreads a month evenly and avoids two services on one day',()=>{
 const people=['S. Ada','S. Bea','S. Cora','S. Dina','S. Eva','S. Fay'];
 const roster=people.map(n=>profile('Usher Sisters',n,['usher_door','usher_front','usher_back']));
 const services=['2026-10-03','2026-10-10','2026-10-17','2026-10-24'].flatMap(d=>['Morning','Afternoon','Evening'].map(l=>service(d,l)));
 const result=run(services,['usher_door','usher_front','usher_back'],()=>roster,{});
 assert.equal(result.proposals.length,36);
 assert.deepEqual(result.unfilled,[]);
 assert.deepEqual(people.map(n=>names(result).filter(x=>x===n).length),[6,6,6,6,6,6]);
 const perDay:Record<string,number>={};
 for(const p of result.proposals){const k=p.serviceId.slice(0,10)+p.name;perDay[k]=(perDay[k]??0)+1;}
 assert.ok(Object.values(perDay).every(c=>c<=2));
});

test('Auto counts the duties already served earlier in the month and earlier that day',()=>{
 const roster=['S. Ada','S. Bea'].map(n=>profile('Usher Sisters',n,['usher_door']));
 const history=[service('2026-10-03','Morning',{usher_door:'S. Ada'}),service('2026-10-03','Evening',{usher_door:'S. Ada'})];
 assert.deepEqual(names(run([service('2026-10-10'),service('2026-10-17')],['usher_door'],()=>roster,{},{history})),['S. Bea','S. Bea']);
 const day=[service('2026-10-01','Evening',{usher_door:'S. Bea'},'Third Day'),service('2026-10-02','Evening',{usher_door:'S. Bea'},'Prayer Week'),service('2026-10-03','Morning',{usher_door:'S. Ada'})];
 assert.deepEqual(names(run([service('2026-10-03','Evening')],['usher_door'],()=>roster,{},{history:day})),['S. Bea']);
});

function brothers(){
 const duties=['usher_1','usher_2','lobby_security'];
 return{
  Worship:[profile('Worship','B. Adam',['thanks_prayer','closing_prayer']),profile('Worship','B. Eli',['thanks_prayer','closing_prayer']),profile('Worship','E. Joseph',['presider'])],
  'Usher Brothers':[profile('Usher Brothers','B. Adam',duties),profile('Usher Brothers','B. Cal',duties),profile('Usher Brothers','B. Dan',duties)],
 } as Record<string,FillProfile[]>;
}

test('in every mode, an usher duty goes first to the member praying in that service',()=>{
 const rosters=brothers();
 const stats={'B. Adam':{past8:6,upcoming:2,last:'2026-09-26'}};
 const history=[service('2026-09-26','Morning',{usher_1:'B. Adam'})];
 for(const mode of ['pattern','auto','rotation','random'] as const){
  const result=run([service('2026-10-03','Morning',{closing_prayer:'B. Adam'})],['usher_1','usher_2','lobby_security'],rostersFor(rosters),stats,{mode,history,random:()=>0.99});
  const given=Object.fromEntries(result.proposals.map(p=>[p.duty,p.name]));
  assert.equal(given.usher_1,'B. Adam',mode);
  assert.notEqual(given.usher_2,'B. Adam',mode);
  assert.notEqual(given.lobby_security,'B. Adam',mode);
  assert.deepEqual(result.unfilled,[],mode);
 }
});

test('a prayer Fill proposes is matched too, and the prayers come first whatever order the duties are given',()=>{
 const result=run([service('2026-10-03','Evening',{},'Third Day')],['usher_1','closing_prayer'],rostersFor(brothers()),{'B. Eli':{past8:9,upcoming:0,last:'2026-09-29'}});
 assert.deepEqual(picks(result),[['2026-10-03_evening','closing_prayer','B. Adam'],['2026-10-03_evening','usher_1','B. Adam']]);
});

test('a member praying is not matched when they cannot usher then, and the prayers lead',()=>{
 const rosters=brothers();
 rosters['Usher Brothers'][0]=profile('Usher Brothers','B. Adam',['usher_1'],away(['2026-10-03']));
 const result=run([service('2026-10-03','Morning',{closing_prayer:'B. Adam'})],['usher_1'],rostersFor(rosters),{});
 assert.notEqual(names(result)[0],'B. Adam');
 const prayers=run([service('2026-10-10','Morning',{usher_1:'B. Adam'})],['closing_prayer'],rostersFor(brothers()),{});
 assert.deepEqual(names(prayers),['B. Eli']);
});

test('when no one is free, Fill moves its own picks to fill the duty, even both duties of a pair',()=>{
 const rosters={
  Worship:[profile('Worship','B. Adam',['closing_prayer']),profile('Worship','B. Eli',['closing_prayer'])],
  'Usher Brothers':[profile('Usher Brothers','B. Adam',['usher_1']),profile('Usher Brothers','B. Cal',['usher_1'])],
  Lobby:[profile('Lobby','B. Adam',['lobby_1']),profile('Lobby','B. Dan',['lobby_1','lobby_2'])],
 };
 const stats={'B. Eli':{past8:9},'B. Cal':{past8:9},'B. Dan':{past8:9}};
 const result=run([service('2026-10-03')],['closing_prayer','usher_1','lobby_1','lobby_2'],rostersFor(rosters),stats);
 assert.deepEqual(picks(result).map(([,d,n])=>d+': '+n),['closing_prayer: B. Eli','usher_1: B. Cal','lobby_1: B. Adam','lobby_2: B. Dan']);
 assert.deepEqual(result.unfilled,[]);
 const sisters={'Usher Sisters':[profile('Usher Sisters','S. Ada',['usher_door','usher_front']),profile('Usher Sisters','S. Bea',['usher_door'])]};
 assert.deepEqual(names(run([service('2026-10-03')],['usher_door','usher_front'],rostersFor(sisters),{'S. Bea':{past8:9}})),['S. Bea','S. Ada']);
});

test('Opening Prayer goes to its default in every mode, and the default gets no other duty',()=>{
 const rosters={
  Worship:[profile('Worship','E. Simon',['presider','opening_prayer','closing_prayer']),profile('Worship','B. Adam',['opening_prayer','closing_prayer']),profile('Worship','E. Joseph',['presider'])],
  'Usher Brothers':[profile('Usher Brothers','E. Simon',['usher_1']),profile('Usher Brothers','B. Cal',['usher_1'])],
 };
 const stats={'E. Simon':{past8:2,upcoming:0,last:'2026-09-29'},'E. Joseph':{past8:9,upcoming:9},'B. Cal':{past8:9,upcoming:9}};
 const history=[service('2026-09-29','Evening',{opening_prayer:'E. Simon'},'Third Day')];
 const services=[service('2026-10-03'),service('2026-10-03','Evening'),service('2026-10-06','Evening',{},'Third Day')];
 for(const mode of ['pattern','auto','rotation','random'] as const){
  const result=run(services,['presider','opening_prayer','closing_prayer','usher_1'],rostersFor(rosters),stats,{mode,history,random:()=>0,defaults:{opening_prayer:'E. Simon'}});
  assert.deepEqual(picks(result).map(([id,d,n])=>id.slice(5)+' '+d+': '+n),[
   '10-03_morning presider: E. Joseph','10-03_morning opening_prayer: E. Simon','10-03_morning closing_prayer: B. Adam','10-03_morning usher_1: B. Cal',
   '10-03_evening presider: E. Joseph','10-03_evening opening_prayer: E. Simon','10-03_evening closing_prayer: B. Adam','10-03_evening usher_1: B. Cal',
   '10-06_evening presider: E. Joseph','10-06_evening opening_prayer: E. Simon','10-06_evening closing_prayer: B. Adam','10-06_evening usher_1: B. Cal'],mode);
 }
 const guest=run([service('2026-10-10','Morning',{opening_prayer:'P. Paul'})],['presider','usher_1'],rostersFor(rosters),stats,{defaults:{opening_prayer:'E. Simon'}});
 assert.deepEqual(names(guest),['E. Joseph','B. Cal']);
});

test('when the default cannot give the Opening Prayer, it stays empty for the leader to fill by hand',()=>{
 const rosters={Worship:[profile('Worship','E. Simon',['opening_prayer'],away(['2026-10-10'])),profile('Worship','B. Adam',['opening_prayer'])]};
 const result=run([service('2026-10-03'),service('2026-10-10')],['opening_prayer'],rostersFor(rosters),{},{defaults:{opening_prayer:'E. Simon'}});
 assert.deepEqual(picks(result),[['2026-10-03_morning','opening_prayer','E. Simon']]);
 assert.deepEqual(result.unfilled,[{serviceId:'2026-10-10_morning',duty:'opening_prayer',reason:'default'}]);
 const missing=run([service('2026-10-03')],['opening_prayer'],rostersFor(rosters),{},{defaults:{opening_prayer:'P. Paul'}});
 assert.deepEqual([missing.proposals,missing.unfilled.map(u=>u.reason)],[[],['default']]);
 assert.deepEqual(names(run([service('2026-10-10')],['opening_prayer'],rostersFor(rosters),{})),['B. Adam']);
});

test('Rotation: whoever has waited longest goes first, people tied go by name, and someone away goes first next time',()=>{
 const roster=['S. Ada','S. Bea','S. Cora','S. Dina'].map(n=>profile('Usher Sisters',n,['usher_door'],n==='S. Dina'?away(['2026-10-17']):{}));
 const history=[service('2026-09-26','Morning',{usher_door:'S. Bea'})];
 const services=['2026-10-03','2026-10-10','2026-10-17','2026-10-24','2026-10-31'].map(d=>service(d));
 assert.deepEqual(names(run(services,['usher_door'],()=>roster,{},{mode:'rotation',history})),['S. Ada','S. Cora','S. Bea','S. Dina','S. Ada']);
 assert.deepEqual(names(run(services,['usher_door'],()=>roster,{},{mode:'random',random:()=>0.99})),['S. Dina','S. Dina','S. Cora','S. Dina','S. Dina']);
});

test('Rotation: someone already on later that month waits, and the Presider and Opening Prayer take turns of their own',()=>{
 const sisters=['S. Ada','S. Bea','S. Cora'].map(n=>profile('Usher Sisters',n,['usher_door','usher_front','usher_back']));
 const lastMonth=[service('2026-09-26','Morning',{usher_door:'S. Ada',usher_front:'S. Bea',usher_back:'S. Cora'})];
 const services=[service('2026-10-03'),service('2026-10-10'),service('2026-10-17','Morning',{usher_door:'S. Ada'})];
 assert.deepEqual(names(run(services,['usher_door'],()=>sisters,{},{mode:'rotation',history:lastMonth})),['S. Bea','S. Cora']);
 const worship=[profile('Worship','E. Joseph',['presider','opening_prayer','closing_prayer']),profile('Worship','E. Simon',['presider','opening_prayer']),profile('Worship','B. Adam',['opening_prayer','closing_prayer'])];
 const history=[service('2026-09-26','Morning',{presider:'E. Joseph',opening_prayer:'E. Simon',closing_prayer:'B. Adam'})];
 const result=run([service('2026-10-03')],['presider','opening_prayer','closing_prayer'],()=>worship,{},{mode:'rotation',history});
 assert.deepEqual(picks(result).map(([,d,n])=>d+': '+n),['presider: E. Simon','opening_prayer: B. Adam','closing_prayer: E. Joseph']);
});

test('Rotation: an usher duty matched to a prayer is not a turn',()=>{
 const services=[service('2026-10-03','Morning',{closing_prayer:'B. Adam'}),service('2026-10-10')];
 assert.deepEqual(names(run(services,['usher_1','usher_2'],rostersFor(brothers()),{},{mode:'rotation'})),['B. Adam','B. Cal','B. Adam','B. Dan']);
});

test('Fill says why a duty stayed empty, Manual only included',()=>{
 const rosters={'Usher Sisters':[profile('Usher Sisters','S. Ada',['usher_door','usher_front'],away(['2026-10-10'])),profile('Usher Sisters','S. Bea',['usher_door'])]};
 const result=run([service('2026-10-10')],['usher_door','usher_front','usher_back'],rostersFor(rosters),{});
 assert.deepEqual(result.unfilled,[{serviceId:'2026-10-10_morning',duty:'usher_front',reason:'away'},{serviceId:'2026-10-10_morning',duty:'usher_back',reason:'nobody'}]);
 const busy=run([service('2026-10-17','Morning',{usher_door:'S. Bea'})],['usher_front'],rostersFor({'Usher Sisters':[profile('Usher Sisters','S. Bea',['usher_door','usher_front'])]}),{});
 assert.deepEqual(busy.unfilled,[{serviceId:'2026-10-17_morning',duty:'usher_front',reason:'serving'}]);
 const manual=run([service('2026-10-17')],['usher_front'],rostersFor({'Usher Sisters':[profile('Usher Sisters','S. Bea',['usher_front'],{manualOnly:true})]}),{});
 assert.deepEqual(manual.unfilled.map(u=>u.reason),['manual']);
 assert.deepEqual(run([],['usher_door'],()=>[],{}),{proposals:[],unfilled:[]});
});

test('a Children\'s Teachers place may be held with one usher duty, as the database allows',()=>{
 const rosters={'Children\'s Teachers':[profile('Children\'s Teachers','S. Ada',['teacher_small_1'])],'Usher Sisters':[profile('Usher Sisters','S. Ada',['usher_door'])]};
 const result=run([service('2026-10-03')],['usher_door','teacher_small_1'],rostersFor(rosters),{});
 assert.deepEqual(names(result),['S. Ada','S. Ada']);
 assert.equal(rules.allowedTogether(['teacher_small_1','usher_door']),true);
 assert.equal(rules.allowedTogether(['teacher_small_1','lobby_1']),false);
 assert.equal(rulesFromCatalog(catalog,['lobby_1|teacher_small_1']).allowedTogether(['teacher_small_1','lobby_1']),true);
});

test('Fill looks at every duty a kind of service has had in the past year',()=>{
 const has=(s:FillService,d:string)=>{const x=s as ReturnType<typeof service>;return hasDuty({worship:x.worship,period:x.label},d as never);};
 const past=[service('2026-09-26','Evening',{usher_door:'S. Ada',usher_back:'S. Bea'}),service('2026-09-19','Evening',{usher_door:'S. Ada',presider:'B. Adam'})];
 const duties=fillDuties(rules,past,'2026-10-01',has);
 assert.deepEqual(duties(service('2026-10-10','Evening')),['presider','usher_door','usher_back']);
 const prayerWeek=duties(service('2026-10-13','Evening',{},'Prayer Week'));
 assert.ok(prayerWeek.includes('usher_front')&&prayerWeek.includes('opening_prayer'));
 assert.ok(!prayerWeek.includes('closing_prayer')&&!prayerWeek.includes('thanks_prayer'));
});

test('suggestions put someone praying first for an usher duty, then the lightest load, and leave Manual only out',()=>{
 const rosters=brothers();
 rosters['Usher Brothers'][2]=profile('Usher Brothers','B. Dan',['usher_1'],{manualOnly:true});
 const s=service('2026-10-03','Morning',{closing_prayer:'B. Adam'});
 const list=suggestReplacements(rules,s,'usher_1',rosters['Usher Brothers'],{'B. Adam':{past8:9}});
 assert.deepEqual(list.map(p=>p.name),['B. Adam','B. Cal']);
});

/* ---- made-up months ---- */
function seeded(seed:number){let state=seed>>>0;return()=>{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
const LABELS=['Early Morning','Morning','Afternoon','Evening'];
const WORSHIPS=['Sabbath Day','Sabbath Day','Third Day','Prayer Week','Pentecost'];
const PEOPLE=['B. Amos','B. Boaz','B. Caleb','B. Dan','B. Ezra','B. Gad','S. Ada','S. Bea','S. Cora','S. Dina','S. Eva','E. Joseph','D. Miriam','M. Ruth'];

function madeUpMonth(seed:number){
 const rand=seeded(seed);
 const pick=<T>(list:readonly T[])=>list[Math.floor(rand()*list.length)];
 const some=<T>(list:readonly T[],chance:number)=>list.filter(()=>rand()<chance);
 const day=(n:number)=>'2026-10-'+String(n).padStart(2,'0');
 const rosters:Record<string,FillProfile[]>={};
 for(const dept of DEPARTMENTS.slice(0,5)){
  const all=CATALOG.filter(d=>d.department===dept).map(d=>d.id as string);
  rosters[dept]=some(PEOPLE,0.55).map(name=>{
   const awayDays=new Set(some([3,6,10,13,17,20,24,27,31],0.2).map(day));
   const awayLabels=new Set(some(LABELS,0.25));
   const duties=some(all,0.7);
   return profile(dept,name,duties.length?duties:[all[0]],{active:rand()<0.85,awayAt:s=>awayDays.has(s.date)||awayLabels.has((s as ReturnType<typeof service>).label)});
  });
 }
 const makeService=(date:string,label:string)=>{
  const made=service(date,label,{},pick(WORSHIPS));const a:Record<string,string>={};
  for(const d of rules.order)if(hasDuty({worship:made.worship,period:label},d as never)&&rand()<0.25)a[d]=pick(PEOPLE);
  return{...made,assignments:a};
 };
 const known=new Map<string,ReturnType<typeof service>>();
 const add=(m:ReturnType<typeof service>)=>{if(!known.has(m.id))known.set(m.id,m);return known.get(m.id)!;};
 for(let n=0;n<6;n++)add(makeService(rand()<0.5?'2026-09-'+String(1+Math.floor(rand()*30)).padStart(2,'0'):day(1+Math.floor(rand()*3)),pick(LABELS)));
 const toFill:ReturnType<typeof service>[]=[];
 const count=4+Math.floor(rand()*9);
 for(let n=0;n<count;n++){const m=add(makeService(day(4+Math.floor(rand()*28)),pick(LABELS)));if(!toFill.includes(m))toFill.push(m);}
 const shuffle=<T>(list:T[])=>list.map(x=>[rand(),x] as const).sort((a,b)=>a[0]-b[0]).map(([,x])=>x);
 const wanted=new Map(toFill.map(m=>[m.id,shuffle(some(rules.order.filter(d=>hasDuty({worship:m.worship,period:m.label},d as never)&&rosters[departmentOf(d)]),0.8))]));
 const takers=(rosters.Worship??[]).map(p=>p.key);
 const defaults:Record<string,string>=rand()<0.5?{}:{opening_prayer:rand()<0.8&&takers.length?pick(takers):pick(PEOPLE)};
 return{services:toFill,history:[...known.values()],rosters,defaults,dutiesFor:(m:FillService)=>wanted.get(m.id)??[],rosterFor:rostersFor(rosters),
  mode:pick(['pattern','auto','rotation','random'] as const),random:seeded(seed*7+1)};
}

function checkFill(sc:ReturnType<typeof madeUpMonth>,result:ReturnType<typeof fill>,label:string){
 const byId=new Map(sc.services.map(m=>[m.id,m]));
 const defaultKeys=new Set(Object.values(sc.defaults));
 const allowed=(p:FillProfile,duty:string)=>sc.defaults[duty]?p.key===sc.defaults[duty]:!defaultKeys.has(p.key);
 const candidates=(duty:string)=>sc.rosterFor(duty).filter(p=>allowed(p,duty));
 const finals=new Map(sc.services.map(m=>[m.id,{...m.assignments} as Record<string,string>]));
 const before=new Map(sc.services.map(m=>[m.id,{...m.assignments} as Record<string,string>]));
 const proposed=new Set<string>(),empty=new Set<string>();
 for(const item of result.proposals){
  const key=item.serviceId+'|'+item.duty,made=byId.get(item.serviceId)!;
  assert.ok(made,label);assert.ok(!proposed.has(key),label+': one proposal per duty');proposed.add(key);
  assert.ok(sc.dutiesFor(made).includes(item.duty),label+': a duty Fill was asked about');
  assert.ok(!made.assignments[item.duty],label+': a duty that was empty');
  const person=sc.rosterFor(item.duty).find(p=>p.key===item.key);
  assert.ok(person&&person.name===item.name,label+': someone on the department list');
  assert.ok(allowed(person!,item.duty),label+': not the default or a default elsewhere');
  assert.ok(canTake(person,made,item.duty),label+': can take the duty then');
  const state=before.get(item.serviceId)!;
  assert.ok(canAlsoServe(rules,state,item.key,item.duty),label+': may hold it with their other duties');
  const later=result.proposals.filter(o=>o.serviceId===item.serviceId&&rules.order.indexOf(o.duty)>rules.order.indexOf(item.duty));
  assert.ok(later.every(o=>result.proposals.indexOf(o)>result.proposals.indexOf(item)),label+': catalog order');
  state[item.duty]=item.key;finals.get(item.serviceId)![item.duty]=item.key;
 }
 for(const item of result.unfilled){
  const key=item.serviceId+'|'+item.duty;
  assert.ok(!proposed.has(key)&&!empty.has(key),label+': filled or empty, once');empty.add(key);
  assert.ok((sc.defaults[item.duty]?['default','serving']:['nobody','away','serving']).includes(item.reason),label+': a reason');
  const made=byId.get(item.serviceId)!,final=finals.get(item.serviceId)!;
  assert.ok(!candidates(item.duty).some(p=>canTake(p,made,item.duty)&&canAlsoServe(rules,final,p.key,item.duty)),label+': '+item.duty+' left empty although someone could take it');
  const swap=result.proposals.filter(o=>o.serviceId===item.serviceId).find(o=>{
   const mover=candidates(item.duty).find(p=>p.key===o.key);
   if(!mover||!canTake(mover,made,item.duty))return false;
   const moved:Record<string,string>={...final,[o.duty]:''};
   if(!canAlsoServe(rules,moved,o.key,item.duty))return false;
   moved[item.duty]=o.key;
   return candidates(o.duty).some(p=>p.key!==o.key&&canTake(p,made,o.duty)&&canAlsoServe(rules,moved,p.key,o.duty));
  });
  assert.equal(swap,undefined,label+': '+item.duty+' left empty though a pick could move to it');
 }
 for(const item of result.proposals){
  const final=finals.get(item.serviceId)!;
  if(!rules.isUsher(item.duty)||prayerOf(rules,final,item.key))continue;
  const passed=candidates(item.duty).find(p=>prayerOf(rules,final,p.key)&&canAlsoServe(rules,final,p.key,item.duty)&&canTake(p,byId.get(item.serviceId)!,item.duty));
  assert.equal(passed,undefined,label+': passed over someone praying there');
 }
 for(const made of sc.services){
  for(const duty of sc.dutiesFor(made))if(!made.assignments[duty])assert.ok(proposed.has(made.id+'|'+duty)||empty.has(made.id+'|'+duty),label+': skipped');
  const was=new Set(doubleDuties(rules,made.assignments).map(d=>d.key));
  for(const d of doubleDuties(rules,finals.get(made.id)!))assert.ok(was.has(d.key)&&d.duties.every(x=>made.assignments[x]===d.key),label+': Fill made a double duty');
 }
}

test('Fill never breaks a rule, on 400 made-up months in every mode',()=>{
 for(let seed=1;seed<=400;seed++){
  const sc=madeUpMonth(seed);
  const stats=workload(sc.history,'2026-10-04');
  const options={mode:sc.mode,history:sc.history,random:sc.random,defaults:sc.defaults};
  const result=fill(rules,sc.services,sc.dutiesFor,sc.rosterFor,stats,options);
  checkFill(sc,result,`seed ${seed} (${sc.mode})`);
  if(sc.mode!=='random')assert.deepEqual(fill(rules,sc.services,sc.dutiesFor,sc.rosterFor,stats,options),result,`seed ${seed}: the same every time`);
 }
});

test('the server\'s year of usual duties counts for a kind with no recent service',()=>{
 const has=(s:FillService,d:string)=>{const x=s as ReturnType<typeof service>;return hasDuty({worship:x.worship,period:x.label},d as never);};
 const next=service('2026-10-10','Evening');
 const duties=fillDuties(rules,[],'2026-10-01',has,{[next.kind]:['usher_door']});
 assert.deepEqual(duties(next),['usher_door']);
});
