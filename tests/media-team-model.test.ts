import {mediaRequestIds} from '../lib/media-team/requests.ts';
import test from 'node:test';import assert from 'node:assert/strict';
import {driveLink} from '../lib/media-team/model.ts';
import {fromPacific,pacificDisplay,dueThisWeek} from '../lib/media-team/time.ts';
test('only expected Google Drive URLs, without public sharing keys or redirect data',()=>{
 const good='https://drive.google.com/file/d/FictionalCut0123/view';
 assert.equal(driveLink(good+'?usp=share&resourcekey=example#fragment'),good);
 assert.equal(driveLink('https://drive.google.com/drive/u/2/folders/FictionalFolder0123/?usp=sharing'),
  'https://drive.google.com/drive/folders/FictionalFolder0123');
 for(const bad of ['https://drive.google.com.attacker.invalid/file/d/FictionalCut0123/view','https://user@drive.google.com/file/d/FictionalCut0123/view',
  'https://drive.google.com/open?id=FictionalCut0123','javascript:alert(1)','https://docs.google.com/document/d/FictionalCut0123','https://drive.google.com/anything'])assert.equal(driveLink(bad),null);
});
test('schedule uses Pacific time, validates DST and includes the whole current Monday–Sunday',()=>{
 assert.equal(fromPacific('2027-01-08T14:00'),'2027-01-08T22:00:00.000Z');
 assert.equal(fromPacific('2027-07-08T14:00'),'2027-07-08T21:00:00.000Z');
 assert.equal(fromPacific('2027-03-14T02:30'),null);
 assert.equal(fromPacific('2027-11-07T01:30'),null);
 const january=new Date('2027-01-01T08:00:00Z'),december=new Date('2027-01-01T07:59:00Z');
 assert.equal(pacificDisplay('2027-01-08T22:00:00Z',january),'Fri, Jan 8, 2:00 PM');
 assert.equal(pacificDisplay('2027-01-08T22:00:00Z',december),'Fri, Jan 8, 2027, 2:00 PM');
 assert.equal(pacificDisplay('2027-07-08T21:00:00Z',january),'Thu, Jul 8, 2:00 PM');
 const now=new Date('2027-01-04T10:00:00Z');
 assert.equal(dueThisWeek('2027-01-04T08:00:00Z',now),true);
 assert.equal(dueThisWeek('2027-01-04T07:59:00Z',now),false);
});

test('request IDs survive unchanged retries and are discarded on confirmation or access loss',()=>{
 let count=0;
 const requests=mediaRequestIds(()=>String(++count));
 const first=requests.begin('discussion',{event:'example',body:'Original'});
 const retry=requests.begin('discussion',{body:'Original',event:'example'});
 const changed=requests.begin('discussion',{event:'example',body:'Edited'});
 const otherAction=requests.begin('decision',{event:'example',body:'Original'});
 assert.equal(retry.id,first.id);
 assert.equal(new Set([first.id,changed.id,otherAction.id]).size,3);
 assert.equal(retry.confirm(),true);
 assert.notEqual(requests.begin('discussion',{event:'example',body:'Original'}).id,first.id);
 assert.equal(first.confirm(),false);
 requests.clear();
 assert.equal(changed.confirm(),false);
 assert.notEqual(requests.begin('discussion',{event:'example',body:'Edited'}).id,changed.id);
});
