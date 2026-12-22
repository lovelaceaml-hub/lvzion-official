import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadBatches,namesFromPaste,parseDrive,parseMatchCommand,readinessLines} from '../../lib/onboarding-drive.ts';

const id='aaaaaaaa-aaaa-4aaa-8aaa-000000000001',req='bbbbbbbb-bbbb-4bbb-8bbb-000000000001';

test('pasted names are tidied, repeated names kept once and short ones skipped',()=>{
 assert.deepEqual(namesFromPaste('Ava  Example\n  ava example\r\nB\nBen Example\tCara Example, Devin Example\n\n'),{names:['Ava Example','Ben Example','Cara Example','Devin Example'],skipped:2});
 assert.deepEqual(namesFromPaste('   '),{names:[],skipped:0});
 assert.deepEqual(loadBatches(Array.from({length:401},(_,i)=>'Name '+i)).map(b=>b.length),[400,1]);
});

test('commands are checked before they reach the database',()=>{
 assert.deepEqual(parseMatchCommand({requestId:req,action:'confirm',id,expectedVersion:1,memberId:id}),{requestId:req,action:'confirm',id,expectedVersion:1,memberId:id});
 assert.deepEqual(parseMatchCommand({requestId:req,action:'exception',id,expectedVersion:2,note:' Not sure '}),{requestId:req,action:'exception',id,expectedVersion:2,note:'Not sure'});
 assert.throws(()=>parseMatchCommand({requestId:req,action:'exception',id,expectedVersion:2,note:' '}),/reason/);
 assert.throws(()=>parseMatchCommand({requestId:req,action:'confirm',id,expectedVersion:0,memberId:id}),/row/);
 assert.throws(()=>parseMatchCommand({requestId:'x',action:'approve'}),/request/);
 assert.throws(()=>parseMatchCommand({requestId:req,action:'load',names:[]}),/400/);
 assert.throws(()=>parseMatchCommand({requestId:req,action:'drop'}),/request/);
 assert.deepEqual(parseMatchCommand({requestId:req,action:'approve',extra:1}),{requestId:req,action:'approve'});
});

test('the drive answer is read defensively',()=>{
 const drive=parseDrive({source:'worship-duty',owner:true,approval:null,
  rows:[{id,name:'Ava Example',state:'open',version:1,note:null,decidedAt:null,decidedBy:null,suggestedId:id,memberId:null,sharedRecord:false}],
  members:[{id,name:'Ava Example',status:'active',place:'Demo Group A',hasLogin:true}],
  readiness:{activeMembers:9,withLogin:4,placed:8,openInvitations:1,unassigned:0,rows:1,open:1,exceptions:0,confirmed:0,skipped:0,confirmedWithLogin:0,confirmedMembers:0}});
 assert.equal(drive.rows[0].suggestedId,id);
 assert.equal(readinessLines(drive.readiness)[0].value,'4 of 9');
 assert.equal(readinessLines(drive.readiness)[3].note,'1 still to check');
 assert.throws(()=>parseDrive({source:'worship-duty',rows:[{id,name:'X',state:'odd',version:1}],members:[],readiness:{}}),/could not be read/);
 assert.throws(()=>parseDrive(null),/could not be read/);
});

test('the shared sign-in has no Concert step, links or styles',async()=>{
 const [route,page,form,concertRoute,concertPage]=await Promise.all(['app/api/auth/sign-in/route.ts','app/sign-in/page.tsx','components/sign-in-form.tsx','app/api/concert/route.ts','app/concert/sign-in/page.tsx'].map(p=>readFile(p,'utf8')));
 assert.doesNotMatch(route,/rpc\('concert_member_intake'/);
 assert.doesNotMatch(page,/concert\.css/);
 assert.match(page,/redirect\('\/concert\/sign-in'\)/);
 assert.match(form,/\{concert&&<p className="lvz-auth-alt"><a className="ui-link" href="\/concert\/setup">/);
 assert.match(concertRoute,/await linkConcertRegistration\(client,me\);/);
 assert.match(concertPage,/concert\.css/);
});

test('leader forms reuse one request id when tapped again',async()=>{
 const panel=await readFile('components/onboarding-panel.tsx','utf8');
 assert.doesNotMatch(panel,/execute\(\{action,payload,requestId:crypto\.randomUUID\(\)\}\)/);
 assert.match(panel,/requestId:commandRetry\.current\.id/);
});
