import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import test from 'node:test';
import {returnPath,signInFrom,signInTo,workMissionSignInTo,type ReturnApp} from '../lib/sign-in-return.ts';

test('a listed app returns to its own page',()=>{
 assert.equal(returnPath('study-rooms'),'/modules/study-rooms');
 assert.equal(returnPath('concert'),'/modules/concert');
 assert.equal(signInTo('study-rooms'),'/sign-in?continue=study-rooms');
});
test('addresses, paths and unknown names are refused',()=>{
 for(const name of [undefined,null,'','https://evil.example','//evil.example','/\\evil.example','javascript:alert(1)','/modules/study-rooms','../members','study-rooms/../../evil','study-rooms?x=1','study-rooms ','STUDY-ROOMS','members','constructor','__proto__','0',0,{},['study-rooms'],['study-rooms','https://evil.example']])
  assert.equal(returnPath(name),null,JSON.stringify(name)??'undefined');
});
test('the header link keeps the app being shown, and is plain anywhere else',()=>{
 assert.equal(signInFrom('/modules/study-rooms'),'/sign-in?continue=study-rooms');
 assert.equal(signInFrom('/modules/study-rooms/members'),'/sign-in?continue=study-rooms');
 for(const path of [null,'/','/members','/modules/','/modules/study-rooms-old','/modules/unknown','//evil.example/modules/study-rooms'])assert.equal(signInFrom(path),'/sign-in',String(path));
});
const talkPages=new Map([
 ['talk','/talk'],['talk-activity','/talk/activity'],['talk-saved','/talk/saved'],
 ['talk-scheduled','/talk/scheduled'],['talk-threads','/talk/threads'],['talk-settings','/talk/settings'],['talk-reports','/talk/reports'],
]);
test('Talk returns to its inbox and named views using fixed destinations',()=>{
 for(const [name,path] of talkPages){
  assert.equal(returnPath(name),path);
  assert.equal(signInFrom(path),'/sign-in?continue='+name);
  assert.ok(existsSync('app'+path+'/page.tsx'),path);
 }
 assert.equal(returnPath('/talk/saved'),null);
 assert.equal(signInFrom('/talk/saved/extra'),'/sign-in');
 assert.equal(returnPath('/talk/settings'),null);
 assert.equal(returnPath('/talk/reports'),null);
 assert.equal(signInFrom('/talk/settings/extra'),'/sign-in');
});

const fixedPages=new Map([
 ['studio-workbench','/studio/workbench'],
 ['studio','/studio'],
 ['members-manage','/members/manage?tab=manage'],
 ['members-people','/members/manage?tab=people'],
 ['members-profile','/members/manage?tab=profile'],
 ['members-help-card','/members/help-card'],
]);
test('Studio and account returns resolve only to fixed internal destinations',()=>{
 for(const [name,destination] of fixedPages){
  assert.equal(returnPath(name),destination);
  assert.equal(signInFrom(destination),'/sign-in?continue='+name);
  assert.ok(existsSync('app'+destination.split('?')[0]+'/page.tsx'),destination);
  assert.equal(returnPath(destination),null);
  assert.equal(returnPath([name]),null);
 }
 assert.equal(signInFrom('/members/manage'),'/sign-in?continue=members-manage');
 for(const name of ['Studio','studio/extra','studio?next=//example.invalid','members-manage&tab=profile']){
  assert.equal(returnPath(name),null);
 }
 assert.equal(signInFrom('/studio/extra'),'/sign-in');
});

test('Work Mission team returns allow only two exact destinations when the split is on',()=>{
 for(const team of ['brothers','sisters']){
  const token='work-mission-'+team;
  assert.equal(workMissionSignInTo(team,true),'/sign-in?continue='+token);
  assert.equal(returnPath(token,true),'/modules/work-mission-prayer?team='+team);
  assert.equal(workMissionSignInTo(team,false),'/sign-in?continue=work-mission-prayer');
  assert.equal(returnPath(token,false),null);
 }
 for(const value of [null,undefined,'','Brothers','sisters ','brothers&team=sisters',
  '/modules/work-mission-prayer?team=sisters','//example.invalid',['brothers'],['brothers','sisters'],{}]){
  assert.equal(workMissionSignInTo(value,true),'/sign-in?continue=work-mission-prayer');
  assert.equal(returnPath(value,true),null);
 }
 for(const value of ['work-mission-sisters/extra','work-mission-brothers?next=//example.invalid',['work-mission-sisters']]){
  assert.equal(returnPath(value,true),null);
 }
});

test('every sign-in link in an app names a real page on the list',()=>{
 const files=['app','components'].flatMap(root=>readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f.endsWith('.tsx')).map(f=>root+'/'+f));
 const used=new Set<string>();
 for(const file of files){
  const source=readFileSync(file,'utf8');
  assert.ok(!source.includes('/sign-in?continue='),file+' should use signInTo');
  for(const [,name] of source.matchAll(/signInTo\('([^']*)'\)/g)){
   used.add(name);
   assert.equal(returnPath(name),fixedPages.get(name)??talkPages.get(name)??'/modules/'+name,file);
   assert.equal(signInTo(name as ReturnApp),'/sign-in?continue='+name);
 }
 }
 for(const name of ['announcements','concert','contacts','continuous-display','group-goals','media-team','mothers-love','preaching','study-rooms','work-mission-prayer','worship-duty']){
  assert.ok(used.has(name),name+' offers the return');
  assert.ok(existsSync(`app/modules/${name}/page.tsx`),name);
 }
 // Gospel Planning joined Our Group (group merge): its old address only redirects, but stays on the list
 // so an older sign-in link still returns there and lands in Our Group.
 assert.ok(!used.has('gospel-planning'));assert.equal(returnPath('gospel-planning'),'/modules/gospel-planning');
 assert.ok(used.has('talk-activity'));
 assert.ok(!used.has('guidance-teachers'));
 assert.equal(returnPath('guidance-teachers'),'/modules/worship-duty');
 for(const name of ['studio','studio-workbench','members-manage','members-help-card'])assert.ok(used.has(name));
 assert.equal(used.size,16);
});
