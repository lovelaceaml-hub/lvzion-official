// The module sign-up point (one app plan hm-p02): the shared frame reads modules only through
// lib/frame/modules.ts, and the sheep orders items the same way for every module.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {alertsFrom,SHEEP_ORDER} from '../lib/frame/sheep.ts';
import {SHEEP_ORDER as WORSHIP_ORDER} from '../lib/worship-duty/alerts.ts';
import {FRAME_MODULES} from '../lib/frame/modules.ts';
import {moduleStyles} from '../lib/module-styles.ts';

const FRAME=['components/app-frame.tsx','components/frame-drawer.tsx','components/assistant/host.tsx','components/assistant/sheet.tsx','lib/frame/registry.ts','lib/frame/sheep.ts','lib/frame/events.ts'];
const MODULE_FOLDERS=/from '[./]*(?:lib|components)\/(?:worship-duty|contacts|morning-prayer|study-rooms|mothers-love|announcements|talk|gospel-planning|group-goals|continuous-display|concert)\//;

test('the frame imports no module code', ()=>{
 for(const file of FRAME){
  const source=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  for(const line of source.split('\n').filter(l=>/^\s*(import|export)\b.*from '/.test(l)))
   assert.doesNotMatch(line.replace(/'\.\.\/\.\.\//,"'../"),MODULE_FOLDERS,file+': '+line);
 }
});

test('modules register once, by a known module key', ()=>{
 const ids=FRAME_MODULES.map(m=>m.id),keys=new Set(moduleStyles.map(m=>m.key));
 assert.equal(new Set(ids).size,ids.length);
 for(const id of ids)assert.ok(keys.has(id),id+' is not a module key in lib/module-styles.ts');
});

test('the sheep picks the most important item and keeps one order', ()=>{
 assert.equal(WORSHIP_ORDER,SHEEP_ORDER);
 assert.deepEqual(alertsFrom([]),{state:'white',label:'Ask Little Assistant',items:[]});
 const a=alertsFrom([
  {state:'check',key:'ok',title:'Your request was approved',detail:'',clearsOnSeen:true},
  {state:'warning',key:'w',title:'Songs not confirmed',detail:'',clearsOnSeen:false},
  {state:'bell',key:'b',title:'You serve today',detail:'',clearsOnSeen:false},
 ]);
 assert.equal(a.state,'warning');
 assert.equal(a.label,'Ask Little Assistant: songs not confirmed');
 assert.deepEqual(a.items.map(i=>i.key),['w','b','ok']);
});
