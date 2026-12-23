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
test('coming services: published, not ended, next seven days, one line per day',async()=>{
 const {comingServices}=await import('../../lib/home/cards.ts');
 const s=(startsAt:string,endsAt:string,worship='Sabbath Day',status='published')=>({worship,startsAt,endsAt,status});
 const list=[
  s('2026-12-27T03:30:00Z','2026-12-27T05:30:00Z'), // Saturday 7:30 PM in Las Vegas
  s('2026-12-26T18:00:00Z','2026-12-26T20:00:00Z'), // Saturday 10:00 AM
  s('2026-12-26T22:30:00Z','2026-12-27T00:30:00Z'), // Saturday 2:30 PM
  s('2026-12-30T03:30:00Z','2026-12-30T05:30:00Z','Third Day'), // Tuesday 7:30 PM
  s('2026-12-30T03:30:00Z','2026-12-30T05:30:00Z','Third Day','draft'),
  s('2026-12-23T03:30:00Z','2026-12-23T05:30:00Z','Third Day'), // already over
  s('2027-01-02T18:00:00Z','2027-01-02T20:00:00Z'), // past the seven days
  s('not a time','2026-12-26T20:00:00Z'),
 ];
 assert.deepEqual(comingServices(list,'2026-12-23','12:00'),[
  {day:'2026-12-26',worship:'Sabbath Day',times:['10:00','14:30','19:30']},
  {day:'2026-12-29',worship:'Third Day',times:['19:30']},
 ]);
 assert.deepEqual(comingServices(list,'2026-12-26','12:30'),[
  {day:'2026-12-26',worship:'Sabbath Day',times:['14:30','19:30']},
  {day:'2026-12-29',worship:'Third Day',times:['19:30']},
 ],'a service that ended today is left out');
 assert.deepEqual(comingServices(list,'2026-12-26','11:00').at(0)?.times,['10:00','14:30','19:30'],'a service still going stays');
 assert.deepEqual(comingServices(null,'2026-12-23','12:00'),[]);
 assert.deepEqual(comingServices([s('2026-12-26T18:00:00Z','2026-12-26T20:00:00Z','Sabbath Day','cancelled')],'2026-12-23','12:00'),[]);
});
