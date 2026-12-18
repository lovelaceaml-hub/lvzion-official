import test from 'node:test';import assert from 'node:assert/strict';
import {driveLink} from '../lib/media-team/model.ts';
import {fromPacific,pacificDisplay,dueThisWeek} from '../lib/media-team/time.ts';
test('only expected Google Drive URLs, without public sharing keys or redirect data',()=>{
 const good='https://drive.google.com/file/d/FictionalCut0123/view';
 assert.equal(driveLink(good+'?usp=share&resourcekey=example#fragment'),good);
 for(const bad of ['https://drive.google.com.attacker.invalid/file/d/FictionalCut0123/view','https://user@drive.google.com/file/d/FictionalCut0123/view',
  'https://drive.google.com/open?id=FictionalCut0123','javascript:alert(1)','https://docs.google.com/document/d/FictionalCut0123','https://drive.google.com/anything'])assert.equal(driveLink(bad),null);
});
test('schedule uses Pacific time, validates DST and includes the whole current Monday–Sunday',()=>{
 assert.equal(fromPacific('2027-01-08T14:00'),'2027-01-08T22:00:00.000Z');
 assert.equal(fromPacific('2027-07-08T14:00'),'2027-07-08T21:00:00.000Z');
 assert.equal(fromPacific('2027-03-14T02:30'),null);
 assert.equal(fromPacific('2027-11-07T01:30'),null);
 assert.match(pacificDisplay('2027-01-08T22:00:00Z'),/2:00 PM PST/);
 const now=new Date('2027-01-04T10:00:00Z');
 assert.equal(dueThisWeek('2027-01-04T08:00:00Z',now),true);
 assert.equal(dueThisWeek('2027-01-04T07:59:00Z',now),false);
});
