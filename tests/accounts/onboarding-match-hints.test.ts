import assert from 'node:assert/strict';
import test from 'node:test';
import {matchListHints} from '../../lib/onboarding-match-hints.ts';
import type {DriveMember,MatchRow} from '../../lib/onboarding-drive.ts';

function row(name:string,id='source',extra:Partial<MatchRow>={}):MatchRow{
 return {id,name,state:'open',version:1,note:null,decidedAt:null,decidedBy:null,
  suggestedId:null,memberId:null,sharedRecord:false,...extra};
}
function person(name:string,id='member',extra:Partial<DriveMember>={}):DriveMember{
 return {id,name,status:'active',place:'Fictional group',hasLogin:false,...extra};
}
const hint=(name:string,members:DriveMember[])=>matchListHints({rows:[row(name)],members}).get('source');

test('exact full names tolerate casing and spacing',()=>{
 assert.deepEqual(hint('AVA  EXAMPLE',[person('Ava Example')]),{kind:'exact',memberId:'member'});
});
test('word and dotted titles, accents and punctuation give a token lead',()=>{
 assert.deepEqual(hint('Elder Ava Exámple',[person('Ava Example')]),{kind:'tokens',memberId:'member'});
 assert.deepEqual(hint('S. Ava Example',[person('Ava Example')]),{kind:'tokens',memberId:'member'});
});
test('an exact first name and surname initial can suggest a member with a middle name',()=>{
 assert.deepEqual(hint('Deacon Ava E.',[person('Ava Marie Example')]),{kind:'initial',memberId:'member'});
});
test('a middle initial, first initial, typo or reversed tokens give no lead',()=>{
 for(const name of ['Ava B. Example','A. Example','Awa Example','Example Ava'])
  assert.deepEqual(hint(name,[person('Ava Example')]),{kind:'none'});
});
test('duplicate names and competing surname initials stay ambiguous across status and placement',()=>{
 assert.deepEqual(hint('Ava Example',[person('Ava Example','one'),person('Ava Example','two',{status:'intake',place:'Unassigned'})]),{kind:'ambiguous'});
 assert.deepEqual(hint('Ava E.',[person('Ava Example','one'),person('Ava Emerson','two',{hasLogin:true})]),{kind:'ambiguous'});
});
test('historical stored hints and current resolved records do not create another suggestion',()=>{
 const suggested=row('Ava Example','source',{suggestedId:'stale'});
 assert.deepEqual(matchListHints({rows:[suggested],members:[person('Ava Old','stale')]}).get('source'),{kind:'none'});
 assert.deepEqual(matchListHints({
  rows:[suggested,row('Another Source','confirmed',{state:'confirmed',memberId:'active'})],
  members:[person('Ava Example','active')],
 }).get('source'),{kind:'used'});
});


test('known honorific prefixes and bare first names are advisory for unique active placed members',()=>{
 const roster=[person('Ava Example','active',{placementCategory:'Fictional category'}),
  person('Ava Intake','intake',{status:'intake',placementCategory:'Fictional category'}),
  person('Ava Unplaced','unplaced')];
 for(const source of ['S. Ava','B Ava','D. Ava','M. Ava','E. Ava','Brother Ava','Pastor Ava','Ava'])
  assert.deepEqual(hint(source,roster),{kind:'first',memberId:'active'});
});

test('explicit Brothers and Sisters placement can disambiguate and reject conflicting leads',()=>{
 const sister=person('Ava Example','sister',{placementCategory:'Student Sisters'});
 const brother=person('Ava Emery','brother',{place:'Group A · Brothers',placementCategory:'Brothers/Sisters'});
 assert.deepEqual(hint('S Ava',[sister,brother]),{kind:'first',memberId:'sister'});
 assert.deepEqual(hint('B. Ava',[sister,brother]),{kind:'first',memberId:'brother'});
 assert.deepEqual(hint('Brother Ava',[sister]),{kind:'none'});
 assert.deepEqual(hint('Sister Ava',[brother]),{kind:'none'});
 assert.deepEqual(hint('Ava',[sister,brother]),{kind:'ambiguous'});
});

test('other source rows and confirmed matches can suppress weak first-name leads',()=>{
 const members=[person('Ava Example','same',{placementCategory:'Sisters'})];
 const first=row('Ava','first');
 const titled=row('S. Ava','titled');
 const confirmed=row('Legacy Member','confirmed',{state:'confirmed',memberId:'same'});
 assert.deepEqual(matchListHints({rows:[first,titled],members}).get('first'),{kind:'ambiguous'});
 assert.deepEqual(matchListHints({rows:[first,titled],members}).get('titled'),{kind:'ambiguous'});
 assert.deepEqual(matchListHints({rows:[first,confirmed],members}).get('first'),{kind:'used'});
});
