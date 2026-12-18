import test from 'node:test';
import assert from 'node:assert/strict';
import {publicInstallPageview} from '../lib/public-page-analytics.ts';

const install='https://lvz.app/install';
test('only a clean direct public install view is sent',()=>{
 const page={type:'pageview' as const,url:install};
 assert.deepEqual(publicInstallPageview(page,install,''),page);
 const withExtra={...page,privateValue:'example'};
 assert.deepEqual(publicInstallPageview(withExtra,install,''),page);
 assert.equal(publicInstallPageview({...page,url:'/install'},install,'')?.url,install);
 for(const url of ['/members','/sign-in','/concert/ticket/example','/install?token=sample','/install#sample','https://example.invalid/install','/install/']){
  assert.equal(publicInstallPageview({...page,url},install,''),null);
 }
 assert.equal(publicInstallPageview({type:'event',url:install},install,''),null);
 assert.equal(publicInstallPageview(page,install+'?secret=sample',''),null);
 assert.equal(publicInstallPageview(page,install,'https://example.invalid/path?secret=sample'),null);
});
