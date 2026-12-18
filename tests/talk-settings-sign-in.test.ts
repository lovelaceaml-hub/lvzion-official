import assert from 'node:assert/strict';
import test from 'node:test';
import {returnPath,signInFrom} from '../lib/sign-in-return.ts';

test('Talk settings uses a fixed sign-in destination',()=>{
 assert.equal(signInFrom('/talk/settings'),'/sign-in?continue=talk-settings');
 assert.equal(returnPath('talk-settings'),'/talk/settings');
 assert.equal(returnPath('/talk/settings'),null);
 assert.equal(signInFrom('/talk/settings/extra'),'/sign-in');
});
