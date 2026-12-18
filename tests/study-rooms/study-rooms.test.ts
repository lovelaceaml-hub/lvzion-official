import test from'node:test';import assert from'node:assert/strict';
import{readFile}from'node:fs/promises';import{STARTS_LATER,notOpenYet,addDay,dayKey,vegasDay,parseBookingCommand,validRange,startOptions,endOptions,demoSchedule,simulate,purposes}from'../../lib/study-rooms/domain.ts';
const day='2026-10-14',s=()=>demoSchedule(day),id=(n:number)=>'92000000-0000-4000-8000-'+String(n).padStart(12,'0');
const reservation=()=>({requestId:crypto.randomUUID(),action:'reserve' as const,resourceId:id(1),day,start:600,end:660,purpose:'contact' as const,detail:'Example contact'});
test('study rooms purpose order matches the selected flow',()=>assert.deepEqual(purposes.map(p=>p.label),['Contact','New Member','Other']));
test('Las Vegas day is not UTC day after local evening',()=>assert.equal(vegasDay(new Date('2026-10-15T02:00:00Z')),'2026-10-14'));
test('date parsing rejects overflow and invalid shape',()=>{assert.equal(dayKey(day),day);for(const date of ['2026-02-30','today','2026-13-01'])assert.throws(()=>dayKey(date));assert.equal(addDay('2026-10-31',1),'2026-11-01');});
test('room availability removes occupied starts and caps end at next booking',()=>{assert(!startOptions(s(),id(1)).includes(720));assert.deepEqual(endOptions(s(),id(1),660),[690,720]);});
test('adjacent slots are valid but partial overlaps are rejected',()=>{assert(validRange(s(),id(1),660,720));assert(validRange(s(),id(1),780,840));assert(!validRange(s(),id(1),690,750));});
test('every weekday starts without inferred restrictions',()=>{for(let n=0;n<7;n++){const x=demoSchedule(addDay(day,n));assert.deepEqual(x.blocks,[]);assert(validRange(x,id(1),600,660));assert(validRange(x,id(1),1140,1200));}});
test('explicitly supplied restrictions block only the configured grid',()=>{const x={...s(),blocks:[{start:1080,end:1140,label:'Fictional cleaning'}]};assert(!startOptions(x,id(1)).includes(1080));assert(!validRange(x,id(1),1050,1110));assert(validRange(x,id(1),1140,1200));});
test('past time, invalid slots and booking horizon are rejected',()=>{const x={...s(),nowMinute:601};assert(!validRange(x,id(1),600,660));assert(!validRange(x,id(1),620,680));assert(!validRange({...x,day:addDay(day,4)},id(1),600,660));});
test('private identity and force override fields rejected',()=>{for(const k of ['memberId','authUserId','force','role','takeover'])assert.throws(()=>parseBookingCommand({...reservation(),[k]:'forged'}));});
test('a booking request validates purpose lengths and exact times',()=>{assert.equal(parseBookingCommand(reservation()).purpose,'contact');for(const update of [{detail:''},{detail:'x'.repeat(121)},{start:605},{end:600},{purpose:'hold'}])assert.throws(()=>parseBookingCommand({...reservation(),...update}));});
test('simulator reserves, cancels and retains history',()=>{const x=simulate(s(),reservation());const booking=x.bookings.at(-1)!;assert(booking.mine);assert(!validRange(x,id(1),600,660));const y=simulate(x,{requestId:crypto.randomUUID(),action:'cancel',expectedVersion:1,bookingId:booking.id,reason:'Changed fictional plan'});assert.equal(y.bookings.length,x.bookings.length);assert.equal(y.bookings.at(-1)?.state,'cancelled');assert(validRange(y,id(1),600,660));});
test('simulator refuses another member cancellation and past cancellation',()=>{assert.throws(()=>simulate(s(),{requestId:crypto.randomUUID(),action:'cancel',expectedVersion:1,bookingId:s().bookings[0].id,reason:'Attempt to cancel another'}));const x={...s(),nowMinute:1100};assert.throws(()=>simulate(x,{requestId:crypto.randomUUID(),action:'cancel',expectedVersion:1,bookingId:x.bookings[1].id,reason:'Old booking attempt'}));});
test('holds require separate reservation-manager authority',()=>{const hold={requestId:crypto.randomUUID(),action:'hold',resourceId:id(1),day,start:600,end:660,reason:'Fictional maintenance hold'};assert.throws(()=>simulate(s(),hold));assert.equal(simulate({...s(),canManage:true},hold).bookings.at(-1)?.hold,true);});
test('a free slot stays open for the grace the server gives, and not a minute more',()=>{const at=(nowMinute:number,startGrace?:number)=>validRange({...s(),nowMinute,startGrace},id(1),600,660);assert(at(619,20));assert(at(620,20));assert(!at(621,20));assert(!at(601));assert(!at(601,0));const taken={...s(),nowMinute:735,startGrace:20};assert(!validRange(taken,id(1),720,750));});
test('days before the first bookable day are closed; the day itself and no limit are open',()=>{
 const first=addDay(day,2),on=(n:number,firstDay?:string|null)=>({...demoSchedule(addDay(day,n),day),firstDay});
 for(const none of [undefined,null]){assert(!notOpenYet(on(0,none)));assert(validRange(on(0,none),id(1),600,660));}
 for(const n of [0,1]){assert(notOpenYet(on(n,first)));assert(!validRange(on(n,first),id(1),600,660));assert.deepEqual(startOptions(on(n,first),id(1)),[]);}
 for(const n of [2,3]){assert(!notOpenYet(on(n,first)));assert(validRange(on(n,first),id(1),600,660));}
});
test('the simulator refuses early reserves, holds and moves, and keeps cancel, end early and a move to an allowed day',()=>{
 const first=addDay(day,2),early={...s(),firstDay:first,canManage:true,nowMinute:975},mine=early.bookings[1].id,change={requestId:crypto.randomUUID(),bookingId:mine,expectedVersion:1,reason:'Fictional change of plans'};
 const move={...change,action:'reschedule',resourceId:id(1),start:1080,end:1140,purpose:'contact',detail:'Example contact'};
 assert.throws(()=>simulate(early,{...reservation(),start:1080,end:1140}),{message:STARTS_LATER});
 assert.throws(()=>simulate(early,{requestId:crypto.randomUUID(),action:'hold',resourceId:id(1),day,start:1080,end:1140,reason:'Fictional maintenance hold'}),{message:STARTS_LATER});
 assert.throws(()=>simulate({...early,nowMinute:540},{...move,day}),{message:STARTS_LATER});
 assert.equal(simulate({...early,day:first,nowMinute:540},{...move,day:first}).bookings[1].day,first);
 assert.equal(simulate(early,{...change,action:'end_early'}).bookings[1].state,'ended');
 assert.equal(simulate(early,{...change,action:'cancel'}).bookings[1].state,'cancelled');
});
test('the app looks for the exact refusal the database raises',async()=>{
 assert((await readFile('supabase/migrations/20261217010000_study_rooms_first_day.sql','utf8')).includes(`raise exception ''${STARTS_LATER}''`));
});
