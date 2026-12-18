// Our Group's Gospel plan and Gospel roles sections (Groups & Gospel Planning joined Our Group in the group
// merge, one app plan B1). They follow the December 2026 look: small grey section labels, rows without
// dividers, soft grey empty boxes and the app's sheets. Every capture runs the real migrations in a disposable
// PGlite database (tests/browser/group-goals-route-fixture.ts) with fictional members, and the sample records
// below are created through the real command route, so states and counts are what the SQL returns.
import {test,type Page} from '@playwright/test';
import {type AtlasScreen} from './shared';
import {openGroupGoals,member as people,mid} from '../../browser/group-goals-route-fixture';
import {mondayOf,vegasDay} from '../../../lib/gospel-planning/contract';

type Group=Awaited<ReturnType<typeof openGroupGoals>>;
let counter=0;
async function command(page:Page,action:string,payload:Record<string,unknown>){
 const requestId='70000000-0000-4000-8000-'+String(++counter).padStart(12,'0');
 const result=await page.evaluate(async body=>{const r=await fetch('/api/gospel-planning/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {ok:r.ok,body:await r.text()};},{action,requestId,payload});
 if(!result.ok)throw Error(action+' failed: '+result.body);
}
/** Isla's group: a published plan with a newer draft, and a request to the overseer. */
async function groupWeek(gg:Group,page:Page){
 const w=mondayOf(vegasDay());
 await gg.as(people.isla);
 await command(page,'plan.save',{week:w,expected:0,review:'Example review: sessions this week were planned at approved public places.',plan:'Example plan: two partner sessions in the library lobby on weekday mornings.',nextAction:'Example: confirm partners by Wednesday',responsibleId:mid(people.ava)});
 await command(page,'plan.publish',{week:w,expected:1});
 await command(page,'plan.save',{week:w,expected:1,review:'Example review: sessions this week were planned at approved public places.',plan:'Example plan: two partner sessions in the library lobby, and one in the park pavilion.',nextAction:'Example: confirm partners by Wednesday',responsibleId:mid(people.ava)});
 await command(page,'request.create',{week:w,reviewerId:mid(people.eira),body:'Example request: guidance on pairing new members for their first sessions.'});
}
async function open(page:Page,as:number,path:string,seed=false){
 test.setTimeout(180000);
 const gg=await openGroupGoals(page,{as,gospel:true,path});
 if(seed){await groupWeek(gg,page);await gg.as(as);}
 return gg;
}
const why='Fictional members and "Example" records are created through the real command route against the real migrations in a disposable database; real members see only their authorized records.';

const screens:AtlasScreen[]=[
 {name:'group-gospel-plan-leader',title:'Our Group, Gospel plan (group leader)',atlas:'organization-members',path:'/modules/group-goals?section=plan',setup:p=>open(p,people.isla,'/modules/group-goals?section=plan',true),wide:true,
  notes:'The week switch, Gospel review counts from Preaching (no names), the published plan with the leader draft and its Publish pill, and the overseer request row. '+why},
 {name:'group-gospel-plan-member',title:'Our Group, Gospel plan (member)',atlas:'organization-members',path:'/modules/group-goals?section=plan',setup:p=>open(p,people.gina,'/modules/group-goals?section=plan',true),
  notes:'An ordinary member sees the published review and plan only; drafts, counts and overseer requests stay with leaders. '+why},
 {name:'group-gospel-plan-empty',title:'Our Group, Gospel plan (nothing yet)',atlas:'organization-members',path:'/modules/group-goals?section=plan',setup:p=>open(p,people.isla,'/modules/group-goals?section=plan'),
  notes:'Neutral grey empty boxes, one sentence each. '+why},
 {name:'group-gospel-roles',title:'Our Group, Gospel roles (manager)',atlas:'mission-manage',path:'/modules/group-goals?section=roles',setup:p=>open(p,people.hugo,'/modules/group-goals?section=roles'),
  notes:'Publisher and Overseer rows (the fixture grants Isla Publisher and Eira Overseer) with the Assign role pill. Managing opens no plan or request. '+why},
];
export default screens;
