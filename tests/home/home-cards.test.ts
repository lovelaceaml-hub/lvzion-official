import test from 'node:test';
import assert from 'node:assert/strict';
import {freeRoomsNow as roomsForDay,nextDuty,parseHidden} from '../../lib/home/cards.ts';

const base={ready:true,bookingsOpen:true,day:'2026-12-15',today:'2026-12-15',nowMinute:600,open:540,close:1260,
 resources:[{id:'a',name:'Room A',kind:'room'},{id:'b',name:'Room B',kind:'room'},{id:'c',name:'Room C',kind:'room',active:false},{id:'t',name:'TV',kind:'tv'}],bookings:[],blocks:[]};
const freeRoomsNow=(raw:unknown)=>roomsForDay(raw,base.day);
test('free rooms now: busy, closed, soon-taken and non-rooms are left out',()=>{
 assert.deepEqual(freeRoomsNow(base),[{id:'a',name:'Room A',until:1260},{id:'b',name:'Room B',until:1260}]);
 assert.deepEqual(freeRoomsNow({...base,bookings:[{resourceId:'a',start:590,end:660,state:'confirmed'},{resourceId:'b',start:700,end:760,state:'confirmed'}]}),[{id:'b',name:'Room B',until:700}]);
 assert.deepEqual(freeRoomsNow({...base,bookings:[{resourceIds:['a','b'],resourceId:'a',start:540,end:660,state:'confirmed'}]}),[]);
 assert.deepEqual(freeRoomsNow({...base,bookings:[{resourceId:'a',start:540,end:660,state:'cancelled'}]}).length,2);
 assert.deepEqual(freeRoomsNow({...base,blocks:[{start:540,end:700}]}),[]);
 assert.deepEqual(freeRoomsNow({...base,blocks:[{start:540,end:700,resourceId:'a'}]}),[{id:'b',name:'Room B',until:1260}]);
 assert.deepEqual(freeRoomsNow({...base,bookings:[{resourceId:'a',start:610,end:660,state:'confirmed'}]}),[{id:'b',name:'Room B',until:1260}],'free less than 15 minutes is left out');
 assert.deepEqual(freeRoomsNow({...base,nowMinute:1270}),[]);
 assert.deepEqual(freeRoomsNow({...base,day:'2026-12-16'}),[]);
 assert.deepEqual(freeRoomsNow({...base,bookingsOpen:false}),[]);
 assert.deepEqual(freeRoomsNow({...base,ready:false}),[]);
 assert.deepEqual(freeRoomsNow({...base,ready:undefined}),[]);
 assert.deepEqual(freeRoomsNow({...base,bookingsOpen:undefined}),[]);
 assert.deepEqual(freeRoomsNow({...base,day:'2026-12-16',today:'2026-12-16'}),[]);
 assert.deepEqual(freeRoomsNow({...base,bookings:[{resourceIds:['a','b'],resourceId:'a',start:540,end:660,state:'confirmed',hold:true}]}),[]);
 assert.deepEqual(freeRoomsNow({...base,firstDay:'2026-12-16'}),[]);
 assert.deepEqual(freeRoomsNow({...base,bookings:[{resourceId:'a',start:540,end:630,state:'ended'}]}),[{id:'b',name:'Room B',until:1260}]);
 assert.deepEqual(freeRoomsNow({...base,bookings:null}),[]);
 assert.deepEqual(freeRoomsNow(null),[]);
});
test('next duty skips ended ones and other kinds',()=>{
 const i=(day:string,start:string,end:string,kind='duty')=>({key:day+start,kind,source:'',day,start,end,title:'D'+day+start,meta:''}) as never;
 assert.equal(nextDuty([i('2026-12-15','08:00','09:00'),i('2026-12-15','11:00','12:00','room'),i('2026-12-16','08:00','09:00')],'2026-12-15','10:00')?.title,'D2026-12-1608:00');
 assert.equal(nextDuty([i('2026-12-15','09:00','11:00')],'2026-12-15','10:00')?.title,'D2026-12-1509:00');
 assert.equal(nextDuty([],'2026-12-15','10:00'),null);
});
test('hidden cards: only known ids, once each',()=>{
 assert.deepEqual(parseHidden('["rooms-now","rooms-now","nope",3]'),['rooms-now']);
 assert.deepEqual(parseHidden('bad'),[]);assert.deepEqual(parseHidden(null),[]);
});
