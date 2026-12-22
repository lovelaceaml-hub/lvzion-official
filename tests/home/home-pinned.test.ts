import test from 'node:test';
import assert from 'node:assert/strict';
import {pinnedNotice} from '../../lib/home/pinned.ts';
import type {Item} from '../../lib/announcements/contract.ts';

const item=(over:Partial<Item>):Item=>({id:'1',title:'Notice',body:null,link:null,public:false,onTv:false,pinned:false,held:false,startsOn:null,endsOn:null,
 createdAt:'2026-12-18T00:00:00Z',audience:{kind:'everyone',id:null,name:null},canRemove:false,canPin:false,...over});

test('Home shows the first pinned notice that is showing today', ()=>{
 const today='2026-12-18';
 assert.equal(pinnedNotice([],today),null);
 assert.equal(pinnedNotice([item({})],today),null);
 assert.equal(pinnedNotice([item({pinned:true,startsOn:'2026-12-20'})],today),null);
 assert.equal(pinnedNotice([item({pinned:true,endsOn:'2026-12-17'})],today),null);
 assert.equal(pinnedNotice([item({pinned:true,title:'  '})],today),null);
 assert.equal(pinnedNotice([item({id:'a',pinned:true,startsOn:'2026-12-25'}),item({id:'b'}),item({id:'c',pinned:true,startsOn:today,endsOn:today})],today)?.id,'c');
});
