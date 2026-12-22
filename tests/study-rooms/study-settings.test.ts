import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStudySettings} from '../../lib/study-rooms/settings.ts';

const memberId='44444444-4444-4444-8444-000000000101';
test('owner settings accept only the five exact changes',()=>{
 assert.deepEqual(parseStudySettings({action:'booking.set',on:false}),{action:'booking.set',on:false});
 assert.deepEqual(parseStudySettings({action:'grace.set',on:true}),{action:'grace.set',on:true});
 assert.deepEqual(parseStudySettings({action:'manager.add',memberId}),{action:'manager.add',memberId});
 assert.deepEqual(parseStudySettings({action:'firstDay.set',day:'2027-01-04'}),{action:'firstDay.set',day:'2027-01-04'});
 assert.deepEqual(parseStudySettings({action:'firstDay.set',day:null}),{action:'firstDay.set',day:null});
 for(const bad of [{action:'firstDay.set'},{action:'firstDay.set',day:''},{action:'firstDay.set',day:'2027-02-30'},{action:'firstDay.set',day:'tomorrow'},{action:'firstDay.set',day:5},{action:'firstDay.set',day:null,on:true},{action:'booking.set',on:null},null,[],{},{action:'booking.set'},{action:'booking.set',on:'true'},{action:'booking.set',on:true,memberId},{action:'manager.add',memberId:'x'},{action:'manager.remove',memberId,on:true},{action:'owner.add',memberId}])
  assert.throws(()=>parseStudySettings(bad),/Invalid/);
});
