import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readServiceYear,serviceYearRange} from '../../lib/worship-duty/service-year.ts';

const entry=(i:number,date:string,startsAt:string,endsAt:string,place='Example Hall',status='scheduled')=>({
 id:`44444444-4444-4444-8444-${String(i).padStart(12,'0')}`,date,startsAt,endsAt,place,status,
 kind:'Example service',label:'Evening',worshipServiceId:null,
});

test('a Las Vegas year includes boundary overlaps without adding adjacent-year records',()=>{
 assert.deepEqual(serviceYearRange('2028'),{
  start:'2028-01-01',end:'2028-12-31',from:'2027-12-31',to:'2029-01-01',
 });
 const previous=entry(1,'2027-12-31','2028-01-01T07:30:00Z','2028-01-01T09:00:00Z');
 const overlap=entry(2,'2028-01-01','2028-01-01T08:30:00Z','2028-01-01T09:30:00Z');
 const adjacent=entry(3,'2028-01-01','2028-01-01T09:30:00Z','2028-01-01T11:30:00Z');
 const differentPlace=entry(4,'2028-01-01','2028-01-01T08:30:00Z','2028-01-01T09:30:00Z','Other Hall');
 const cancelled=entry(5,'2028-01-01','2028-01-01T10:30:00Z','2028-01-01T11:30:00Z','Example Hall','cancelled');
 const rows=readServiceYear({services:[adjacent,cancelled,differentPlace,previous,overlap]},'2028');
 assert.deepEqual(rows.map(row=>[row.id,row.overlap,row.cancelled]),[
  [differentPlace.id,false,false],[overlap.id,true,false],[adjacent.id,false,false],[cancelled.id,false,true],
 ]);
});

test('an empty year is valid and duplicate or mismatched records fail closed',()=>{
 assert.deepEqual(readServiceYear({services:[]},'2028'),[]);
 const record=entry(1,'2028-01-01','2028-01-01T08:30:00Z','2028-01-01T09:30:00Z');
 assert.throws(()=>readServiceYear({services:[record,record]},'2028'),/could not be verified/);
 assert.throws(()=>readServiceYear({services:[{...record,date:'2028-01-02'}]},'2028'),/could not be verified/);
});
