import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStudySettings} from '../lib/study-rooms/settings.ts';

const memberId='44444444-4444-4444-8444-000000000101';
test('owner settings accept only the four exact changes',()=>{
 assert.deepEqual(parseStudySettings({action:'booking.set',on:false}),{action:'booking.set',on:false});
 assert.deepEqual(parseStudySettings({action:'grace.set',on:true}),{action:'grace.set',on:true});
 assert.deepEqual(parseStudySettings({action:'manager.add',memberId}),{action:'manager.add',memberId});
 for(const bad of [null,[],{},{action:'booking.set'},{action:'booking.set',on:'true'},{action:'booking.set',on:true,memberId},{action:'manager.add',memberId:'x'},{action:'manager.remove',memberId,on:true},{action:'owner.add',memberId}])
  assert.throws(()=>parseStudySettings(bad),/Invalid/);
});
