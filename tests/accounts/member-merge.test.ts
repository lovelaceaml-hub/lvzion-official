import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseMergeCommand,parseRosterCheck,reasonText,rosterLines,suggestedKeep,type PairMember} from '../../lib/member-merge.ts';

const A='11111111-1111-4111-8111-000000000001',B='11111111-1111-4111-8111-000000000002',R='22222222-2222-4222-8222-000000000001';
const person=(id:string,extra:Partial<PairMember>={}):PairMember=>({id,name:'Ava Example',status:'active',place:'Demo Group A',hasLogin:false,...extra});

test('merge commands are checked before they reach the database',()=>{
 assert.deepEqual(parseMergeCommand({requestId:R,action:'merge',keepId:A,mergeId:B,reason:'  Same person here '}),{requestId:R,action:'merge',keepId:A,mergeId:B,reason:'Same person here'});
 assert.throws(()=>parseMergeCommand({requestId:R,action:'merge',keepId:A,mergeId:A,reason:'Same person here'}));
 assert.throws(()=>parseMergeCommand({requestId:R,action:'merge',keepId:A,mergeId:B,reason:'no'}));
 assert.throws(()=>parseMergeCommand({requestId:'x',action:'undo',mergeId:B,reason:'Wrong person'}));
 assert.throws(()=>parseMergeCommand({requestId:R,action:'delete',mergeId:B,reason:'Wrong person'}));
 assert.equal(parseMergeCommand({requestId:R,action:'undo',mergeId:B,reason:'Wrong person'}).action,'undo');
});

test('the roster answer is read defensively',()=>{
 const check=parseRosterCheck({owner:true,counts:{active:8,pairs:1,sameName:1},pairs:[{a:person(A),b:person(B,{status:'intake',hasLogin:true}),reasons:['name','bogus']}],merges:[]});
 assert.deepEqual(check.pairs[0].reasons,['name']);
 assert.equal(check.counts.sameEmail,0);
 assert.throws(()=>parseRosterCheck({counts:{},pairs:'no',merges:[]}));
 assert.throws(()=>parseRosterCheck({counts:{},pairs:[{a:{},b:person(B),reasons:[]}],merges:[]}));
});

test('plain words and the default record to keep',()=>{
 assert.equal(reasonText(['name','email','phone']),'Same name, email and phone number');
 assert.equal(reasonText(['phone']),'Same phone number');
 assert.equal(suggestedKeep({a:person(A,{status:'intake'}),b:person(B),reasons:['name']}),B);
 assert.equal(suggestedKeep({a:person(A),b:person(B,{hasLogin:true}),reasons:['name']}),B);
 assert.equal(rosterLines({active:8,unassigned:1,inactive:0,withLogin:3,unplaced:0,noContact:2,pairs:0,sameName:0,sameEmail:0,samePhone:0,liveMerges:0})[1].note,'none found');
});

test('the duplicate screen never receives contact details',async()=>{
 const sql=await readFile('supabase/migrations/20261218171500_member_duplicate_merge.sql','utf8');
 const card=sql.slice(sql.indexOf('card as ('),sql.indexOf('select jsonb_build_object(',sql.indexOf('card as (')));
 assert.doesNotMatch(card,/email|phone/);
});
