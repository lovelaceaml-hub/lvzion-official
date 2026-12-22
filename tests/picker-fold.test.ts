import assert from 'node:assert/strict';
import {test} from 'node:test';
import {usesCompactLayout} from '../lib/module-styles.ts';
import {pickerHorizontalPlacement} from '../lib/picker-fold.ts';

const viewport={left:0,right:690};
const fold=[{left:0,right:330},{left:360,right:690}] as const;

test('keeps each open Picker on its trigger side of the hinge',()=>{
 assert.deepEqual(pickerHorizontalPlacement({left:240,right:320},viewport,fold),{left:12,width:306});
 assert.deepEqual(pickerHorizontalPlacement({left:370,right:450},viewport,fold),{left:372,width:306});
 assert.deepEqual(pickerHorizontalPlacement({left:315,right:365},viewport,fold),{left:12,width:306});
});

test('preserves ordinary phone and desktop positions',()=>{
 assert.deepEqual(pickerHorizontalPlacement({left:220,right:305},{left:0,right:320}),{left:12,width:296});
 assert.deepEqual(pickerHorizontalPlacement({left:720,right:820},{left:0,right:1280}),{left:720,width:360});
});

test('uses the ordinary viewport with missing, zero or overlapping segment bounds',()=>{
 const anchor={left:240,right:320};
 for(const segments of [
  undefined,
  [{left:NaN,right:NaN},fold[1]],
  [{left:-1,right:-1},fold[1]],
  [{left:0,right:0},fold[1]],
  [fold[0],{left:315,right:690}],
 ] as const){
  assert.deepEqual(pickerHorizontalPlacement(anchor,viewport,segments),{left:240,width:360});
 }
});

test('intersects the trigger segment with the panned visual viewport',()=>{
 assert.deepEqual(pickerHorizontalPlacement({left:240,right:320},{left:200,right:480},fold),{left:212,width:106});
 assert.deepEqual(pickerHorizontalPlacement({left:370,right:450},{left:200,right:480},fold),{left:372,width:96});
 assert.deepEqual(pickerHorizontalPlacement({left:370,right:450},{left:360,right:372},fold),{left:365.5,width:1});
 assert.equal(pickerHorizontalPlacement({left:240,right:320},{left:360,right:570},fold),null);
});

test('enables segment placement on core routes and excludes themed routes and outputs',()=>{
 for(const route of ['/members/manage','/modules/study-rooms','/modules/continuous-display','/talk']) assert.equal(usesCompactLayout(route),true);
 for(const route of ['/concert/rsvp','/modules/concert/scan','/modules/mothers-love/manage','/mothers-love/tv','/qr','/display']) assert.equal(usesCompactLayout(route),false);
});

test('intersects the active page beside Little with the fold and the panned viewport',()=>{
 const trigger={left:220,right:307};
 assert.deepEqual(pickerHorizontalPlacement(trigger,viewport,undefined,{left:0,right:334.5}),{left:12,width:310.5});
 assert.deepEqual(pickerHorizontalPlacement(trigger,{left:80,right:460},fold,{left:0,right:345}),{left:92,width:226});
 assert.deepEqual(pickerHorizontalPlacement(trigger,viewport,undefined,{left:76,right:320}),{left:88,width:220});
 assert.equal(pickerHorizontalPlacement(trigger,{left:340,right:669},undefined,{left:0,right:334.5}),null);
});
