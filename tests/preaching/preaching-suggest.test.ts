// Preaching Suggest teams and Cast lots: shared hour, everyone once, threes only to avoid leaving someone out.
import test from 'node:test';
import assert from 'node:assert/strict';
import {suggestTeams,type SuggestMember} from '../../lib/preaching/suggest.ts';

const week='2027-01-04';// a Monday
const weekly=(weekday:number,from:string,to:string)=>({kind:'weekly' as const,weekday,from,to});
const m=(id:string,...ranges:SuggestMember['ranges'])=>({id,name:'Member '+id,ranges});

test('pairs members who share a continuous hour; the hardest to place goes first',()=>{
 const r=suggestTeams({week,from:week,members:[m('a',weekly(2,'10:00','12:00')),m('b',weekly(2,'11:00','13:00'),weekly(4,'09:00','12:00')),m('c',weekly(4,'10:00','11:30'))],busy:[]});
 assert.deepEqual(r.teams,[{date:'2027-01-07',from:'10:00',to:'11:30',members:['c','b']}]);
 assert.deepEqual(r.left,['a'],'nobody else shares an hour with the one left');
});

test('a three is made only so that nobody is left out',()=>{
 const r=suggestTeams({week,from:week,members:['a','b','c'].map(id=>m(id,weekly(6,'09:00','12:00'))),busy:[]});
 assert.equal(r.teams.length,1);assert.equal(r.teams[0].members.length,3);assert.deepEqual(r.left,[]);
});

test('half an hour together is not enough',()=>{
 const r=suggestTeams({week,from:week,members:[m('a',weekly(1,'10:00','11:00')),m('b',weekly(1,'10:30','12:00'))],busy:[]});
 assert.equal(r.teams.length,0);assert.deepEqual(r.left.sort(),['a','b']);
});

test('the window is cut to two hours and a date range counts only on its day',()=>{
 const r=suggestTeams({week,from:week,members:[m('a',{kind:'date',date:'2027-01-06',from:'08:00',to:'14:00'}),m('b',weekly(3,'09:00','15:00'))],busy:[]});
 assert.deepEqual(r.teams,[{date:'2027-01-06',from:'09:00',to:'11:00',members:r.teams[0].members}]);
});

test('days before the first allowed day and existing sessions are skipped',()=>{
 const busy=[{start:'2027-01-07T18:00:00.000Z',end:'2027-01-07T20:00:00.000Z',members:['a']}];// 10:00 to 12:00 in Las Vegas
 const r=suggestTeams({week,from:'2027-01-05',members:[m('a',weekly(1,'10:00','12:00'),weekly(4,'10:00','12:00')),m('b',weekly(1,'10:00','12:00'),weekly(4,'10:00','12:00'))],busy});
 assert.equal(r.teams.length,0,'Monday is before the first allowed day and Thursday is taken');
});

test('members with fewer sessions this week go first',()=>{
 const busy=[{start:'2027-01-09T18:00:00.000Z',end:'2027-01-09T19:00:00.000Z',members:['a']}];
 const all=['a','b','c','d'].map(id=>m(id,weekly(2,'10:00','12:00')));
 const r=suggestTeams({week,from:week,members:all,busy});
 assert.equal(r.teams.length,2);
 assert.ok(!r.teams[0].members.includes('a')||r.teams[0].members[0]!=='a','the busier member is not first');
});

test('a draw repeats with the same seed and can differ with another',()=>{
 const all=['a','b','c','d','e','f'].map(id=>m(id,weekly(5,'10:00','12:00')));
 const one=suggestTeams({week,from:week,members:all,busy:[],seed:7}),again=suggestTeams({week,from:week,members:all,busy:[],seed:7});
 assert.deepEqual(one,again);
 const seen=new Set(Array.from({length:12},(_,s)=>JSON.stringify(suggestTeams({week,from:week,members:all,busy:[],seed:s}).teams.map(t=>[...t.members].sort()))));
 assert.ok(seen.size>1,'different seeds give different teams');
 for(const t of one.teams)assert.ok(t.members.length===2);
});

test('a third member can join later in a long shared window',()=>{
 const r=suggestTeams({week,from:week,members:[m('a',weekly(2,'09:00','13:00')),m('b',weekly(2,'09:00','13:00')),m('c',weekly(2,'11:00','13:00'))],busy:[]});
 assert.equal(r.teams.length,1);assert.equal(r.teams[0].members.length,3);
 assert.deepEqual([r.teams[0].from,r.teams[0].to],['11:00','13:00']);
});

test('sessions in other weeks do not change who goes first',()=>{
 const busy=[{start:'2027-01-12T18:00:00.000Z',end:'2027-01-12T19:00:00.000Z',members:['a']}];// the next week
 const one=suggestTeams({week,from:week,members:['a','b','c'].map(id=>m(id,weekly(3,'10:00','12:00'))).slice(0,2),busy});
 const two=suggestTeams({week,from:week,members:['a','b','c'].map(id=>m(id,weekly(3,'10:00','12:00'))).slice(0,2),busy:[]});
 assert.deepEqual(one,two);
 assert.equal(one.teams[0].members[0],'a','a is not moved back for a session in another week');
});

test('today counts only from the time given',()=>{
 const ab=['a','b'].map(id=>m(id,weekly(1,'09:00','12:00')));
 assert.deepEqual(suggestTeams({week,from:week,notBefore:'10:02',members:ab,busy:[]}).teams.map(t=>[t.from,t.to]),[['10:05','12:00']]);
 assert.equal(suggestTeams({week,from:week,notBefore:'11:30',members:ab,busy:[]}).teams.length,0,'less than an hour left today');
});
