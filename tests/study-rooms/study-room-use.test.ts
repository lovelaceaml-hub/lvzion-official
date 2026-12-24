import assert from 'node:assert/strict';
import test from 'node:test';
import {busiest,hoursText,parseRoomUse} from '../../lib/study-rooms/use.ts';
import {parseBookingCommand} from '../../lib/study-rooms/domain.ts';
import {AREAS} from '../../lib/assistant/areas.ts';

const id='50000000-0000-4000-8000-000000000001';
test('room use keeps only counts, hours and room names',()=>{
 const raw={weeks:4,from:'2026-11-26',to:'2026-12-23',bookings:1,minutes:60,cancelled:0,released:0,bumped:0,days:Array(7).fill(0),hours:Array(13).fill(0),rooms:[{name:'Room 1',bookings:1,minutes:60,booker:'Fictional'}],member:'Fictional'};
 assert.doesNotMatch(JSON.stringify(parseRoomUse(raw)),/Fictional/);
 for(const bad of [null,{},{...raw,days:[1]},{...raw,bookings:-1},{...raw,rooms:[null]}])assert.throws(()=>parseRoomUse(bad));
 assert.deepEqual(busiest([0,3,1,3]),[1,3]);assert.deepEqual(busiest([0,0]),[]);assert.equal(hoursText(90),'1.5 hr');
});
test('a contact fits only a Contact booking made on the form, never through Little',()=>{
 const book={requestId:id,action:'reserve',resourceIds:[id],day:'2026-12-26',start:600,end:660,purpose:'contact',detail:'Private contact',contactId:id};
 assert.equal(parseBookingCommand(book).contactId,id);
 for(const bad of [{...book,purpose:'other'},{...book,contactId:'x'},{...book,contactId:null},{requestId:id,action:'note',bookingId:id,note:'x',contactId:id}])assert.throws(()=>parseBookingCommand(bad));
 const rooms=AREAS.find(a=>a.id==='study-rooms')!;
 assert.throws(()=>rooms.write!(book));assert.ok(rooms.write!({...book,contactId:undefined}));
});
