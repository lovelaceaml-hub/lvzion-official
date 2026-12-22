import assert from 'node:assert/strict';
import test from 'node:test';
import {AREAS,areaForPage} from '../../lib/assistant/areas.ts';
import {assistantPage,navigationDestination,navigationRequest} from '../../lib/assistant/navigation.ts';

const modules=[
 {route:'/modules/group-goals',name:'Our Group',shortName:'Group'},
 {route:'/modules/worship-duty',name:'Worship Duty',shortName:'Worship'},
 {route:'/modules/work-mission-prayer',name:'Morning Prayer',shortName:'Prayer'},
 {route:'/modules/contacts',name:'Contacts',shortName:'Contacts'},
];

test('explicit navigation uses the authorized catalog and current native destinations',()=>{
 assert.equal(navigationRequest('  Go to Gospel Planning. '),'gospel planning');
 assert.equal(navigationRequest('Can I open a booking tomorrow?'),undefined);
 assert.equal(navigationRequest('Join a gathering'),'work mission');
 assert.deepEqual(navigationDestination('gospel planning',modules,'/members'),{
  route:'/modules/group-goals',label:'Gospel review and plan',query:'section=plan',
 });
 assert.deepEqual(navigationDestination('guidance teachers',modules,'/members'),{
  route:'/modules/worship-duty',label:'Worship Duty',
 });
 assert.deepEqual(navigationDestination('contacts',modules,'/members'),{
  route:'/modules/contacts',label:'Contacts',
 });
 assert.equal(navigationDestination('gospel planning',[],'/members'),undefined);
 assert.equal(navigationDestination('guidance teachers',[{route:'/modules/guidance-teachers',name:'Guidance Teachers',shortName:'Guidance'}],'/members'),undefined);
 assert.equal(navigationDestination('contacts',[{route:'//invalid.example',name:'Contacts',shortName:'Contacts'}],'/members'),undefined);
});

test('Work Mission links use the open team, with an explicit team taking precedence',()=>{
 const page=assistantPage('/modules/work-mission-prayer','?team=sisters&other=discarded');
 assert.deepEqual(navigationDestination('work mission',modules,page),{
  route:'/modules/work-mission-prayer',label:'Work Mission · Sisters',query:'team=sisters',
 });
 assert.equal(navigationDestination('work mission brothers',modules,page)?.query,'team=brothers');
 assert.equal(navigationDestination('work mission',modules,'/members')?.query,undefined);
 assert.equal(assistantPage('/modules/work-mission-prayer','?team=sisters&team=brothers'),'/modules/work-mission-prayer');
});

test('page context resolves merged sections and matches native nested routes',()=>{
 const enabled=new Set(AREAS.map(area=>area.id));
 assert.equal(areaForPage('/modules/gospel-planning?tab=manage',enabled)?.id,'gospel-planning');
 assert.equal(areaForPage('/modules/group-goals?section=plan#heading',enabled)?.id,'gospel-planning');
 assert.equal(areaForPage('/modules/group-goals?section=students',enabled)?.id,'group-goals');
 assert.equal(areaForPage('/modules/guidance-teachers',enabled)?.id,'worship-duty');
 assert.equal(areaForPage('/modules/work-mission-prayer?team=sisters',enabled)?.id,'morning-prayer');
 assert.equal(areaForPage('/talk/example-space',enabled)?.id,'talk');
 assert.equal(areaForPage('/modules/worship-duty/setup',enabled)?.id,'worship-duty');
 assert.equal(areaForPage('/modules/worship-duty-other',enabled),undefined);
});
