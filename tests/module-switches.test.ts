import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSwitchCommand,parseSwitches,targetsFor} from '../lib/module-switches.ts';

const id='5f000000-0000-4000-8000-000000000001',req='6f000000-0000-4000-8000-000000000001';
test('module switches: a draft can only be opened, others go to every other status',()=>{
 assert.deepEqual(targetsFor('draft'),['approved']);
 assert.deepEqual(targetsFor('approved'),['paused','retired']);
 assert.deepEqual(targetsFor('paused'),['approved','retired']);
 assert.deepEqual(targetsFor('retired'),['approved','paused']);
});
test('module switches: commands are checked before they reach the database',()=>{
 assert.deepEqual(parseSwitchCommand({requestId:req,moduleId:id,status:'paused',expectedStatus:'approved',reason:'  Fixing  it  '}),
  {requestId:req,moduleId:id,status:'paused',expectedStatus:'approved',reason:'Fixing it'});
 assert.throws(()=>parseSwitchCommand({requestId:req,moduleId:id,status:'draft',expectedStatus:'approved',reason:'Fixing it'}),/open, pause or retire/);
 assert.throws(()=>parseSwitchCommand({requestId:req,moduleId:id,status:'paused',expectedStatus:'approved',reason:'ok'}),/reason/);
 assert.throws(()=>parseSwitchCommand({requestId:req,moduleId:id,status:'paused',expectedStatus:'paused',reason:'Fixing it'}),/already/);
 assert.throws(()=>parseSwitchCommand({requestId:'x',moduleId:id,status:'paused',expectedStatus:'approved',reason:'Fixing it'}),/Invalid/);
 assert.throws(()=>parseSwitchCommand({requestId:req,moduleId:id,status:'paused',expectedStatus:'approved',reason:'Fixing it',extra:1}),/Invalid/);
});
test('module switches: the list keeps only well formed rows',()=>{
 const out=parseSwitches({modules:[{id,key:'study-rooms',name:'Study Rooms',status:'paused',route:'/modules/study-rooms',updatedAt:'2026-12-18T10:00:00Z'},{id:'bad',key:'x',name:'X',status:'approved',route:'/x',updatedAt:'t'},{id,key:'k',name:'N',status:'closed',route:'/r',updatedAt:'t'}],
  log:[{id:1,at:'2026-12-18T11:00:00Z',module:'Study Rooms',from:'approved',to:'paused',reason:'Fixing it'},{id:2,at:'t',module:'M',from:'approved',to:'gone',reason:'r'}]});
 assert.equal(out.modules.length,1);assert.equal(out.log.length,1);
 assert.throws(()=>parseSwitches({modules:[]}),/Invalid/);
});

test('the old Guidance Teachers app has no owner switch',()=>{
 const legacy={id,name:'Guidance Teachers',key:'guidance-teachers',status:'approved',route:'/modules/guidance-teachers',updatedAt:'2026-12-21'};
 assert.deepEqual(parseSwitches({modules:[legacy],log:[]}).modules,[]);
});
