import test from 'node:test';
import assert from 'node:assert/strict';
import {currentPwp,readingLine,safeReadingUrl} from '../components/morning-prayer/shared.ts';
import type {Material,Occurrence} from '../components/morning-prayer/shared.ts';
const week=(key:string,startsOn:string|null,endsOn:string|null):Material=>({key,kind:'pwp',revision:1,startsOn,endsOn,body:{title:'Fictional theme',summary:'',items:[],sourceLabel:'Fictional'}});
test('Home picks the PWP week whose days hold today, across month and year ends',()=>{
 const weeks=[week('pwp-2026-12-week-4',null,null),week('pwp-2026-12-week-5','2026-12-21','2026-12-27'),week('pwp-2027-01-week-1','2026-12-28','2027-01-03'),week('pwp-2027-01-week-2','2027-01-04','2027-01-10')];
 assert.equal(currentPwp(weeks,'2026-12-27')?.key,'pwp-2026-12-week-5');
 assert.equal(currentPwp(weeks,'2026-12-31')?.key,'pwp-2027-01-week-1');
 assert.equal(currentPwp(weeks,'2027-01-03')?.key,'pwp-2027-01-week-1');
 assert.equal(currentPwp(weeks,'2027-01-04')?.key,'pwp-2027-01-week-2');
 assert.equal(currentPwp(weeks,'2026-12-20'),null,'an undated week is never chosen');
 assert.equal(currentPwp([{...weeks[2],kind:'reading'}],'2026-12-31'),null);
});
test('a reading link is shown only for https on watv.org',()=>{
 assert.equal(safeReadingUrl('https://watv.org/bible_word/x/'),'https://watv.org/bible_word/x/');
 assert.equal(safeReadingUrl('https://english.watv.org/x'),'https://english.watv.org/x');
 for(const bad of ['http://watv.org/x','https://watv.org.example.com/x','https://evilwatv.org/x','javascript:alert(1)','https://user@watv.org/x','https://watv.org:8443/x','',null,undefined])
  assert.equal(safeReadingUrl(bad),null,String(bad));
});
test('reading words join the reference and chapter title',()=>{
 const o={readingRef:'Fictional 1',readingTitle:'Fictional title'} as Occurrence;
 assert.equal(readingLine(o),'Fictional 1: Fictional title');
 assert.equal(readingLine({...o,readingTitle:null}),'Fictional 1');
 assert.equal(readingLine({} as Occurrence),'');
});
