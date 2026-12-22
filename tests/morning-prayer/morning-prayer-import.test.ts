import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCsv,parseSheetDate,parseSchedule,parsePwp,parts,readingLink} from '../../lib/morning-prayer/import.ts';
// Fictional names and wording only.
test('CSV reader handles quotes, commas and line breaks, and refuses broken files',()=>{
 assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\n"two\nlines",z\n'),[['a','b'],['x, y','say "hi"'],['two\nlines','z']]);
 assert.throws(()=>parseCsv('a,b\n"open,c\n'));
 assert.throws(()=>parseCsv('<!DOCTYPE html><html>'));
 assert.throws(()=>parseCsv('a,b"c\n'));
});
test('dates read in the three sheet formats and only real days pass',()=>{
 assert.equal(parseSheetDate('2027-01-04'),'2027-01-04');
 assert.equal(parseSheetDate('1/4/2027'),'2027-01-04');
 assert.equal(parseSheetDate('Mon, Jan 04, 2027'),'2027-01-04');
 assert.equal(parseSheetDate('2028-02-29'),'2028-02-29');
 assert.equal(parseSheetDate('2/29/2027'),'');
 assert.equal(parseSheetDate('13/1/2027'),'');
 assert.equal(parseSheetDate('Holiday'),'');
});
test('schedule rows map hosts, events and readings',()=>{
 const csv=['Date,Host,Event,Daily Reading,Chapter Link,Chapter Title',
  '1/4/2027,B. Ava Example,,Fictional 1,https://watv.org/fictional/,Fictional title',
  '1/5/2027,VOLUNTEER,,Fictional 2,(No direct link),',
  '1/6/2027,PRAY DAILY APP,,,,',
  '1/7/2027,,Fictional Feast,,,',
  '1/9/2027,,,,,',
  '1/8/2027,Ben Example,,,http://watv.org/x,',
  '1/8/2027,Cara Example,,,https://watv.org.example.com/x,',
  'Week 2,,,,,'].join('\n');
 const {rows,problems}=parseSchedule(csv);
 assert.deepEqual(rows.map(r=>r.date),['2027-01-04','2027-01-05','2027-01-06','2027-01-07','2027-01-08']);
 assert.deepEqual(rows[0].host,{kind:'name',name:'B. Ava Example'});
 assert.equal(rows[0].readingUrl,'https://watv.org/fictional/');
 assert.deepEqual(rows[1].host,{kind:'open'});assert.equal(rows[1].readingUrl,'');
 assert.deepEqual(rows[2].host,{kind:'app_day'});
 assert.deepEqual(rows[3].host,{kind:'open'});assert.equal(rows[3].eventLabel,'Fictional Feast');
 assert.deepEqual(rows[4].host,{kind:'name',name:'Cara Example'});assert.equal(rows[4].readingUrl,'');
 assert.equal(problems.length,4,problems.join(' | '));
 assert.throws(()=>parseSchedule('Day,Who\n1/4/2027,x'));
});
test('PWP days group into weeks, with the year set by the card month at a year end',()=>{
 const head='Month,Week,Date,Weekly PWP #1,Weekly PWP #2,Monthly PWP #1,Monthly PWP #2,Monthly PWP #3';
 const day=(m:number,w:string,d:string,extra='Fictional weekly one,Fictional weekly two,Fictional theme,Fictional quote,Fictional activity')=>m+','+w+','+d+','+extra;
 const csv=[head,day(12,'5W','12/27/2026'),day(1,'1W','12/28/2026'),day(1,'1W','12/29/2026',',,,,'),day(1,'1W','1/3/2027'),day(1,'2W','1/4/2027'),
  day(1,'3W','1/11/2027',',,Fictional theme,Fictional quote,Fictional activity'),day(2,'1W','2/1/2027','see www.example.com,b,c,d,e')].join('\n');
 const {rows,problems}=parsePwp(csv);
 assert.deepEqual(rows.map(r=>[r.key,r.startsOn,r.endsOn]),[['pwp-2026-12-week-5','2026-12-27','2026-12-27'],['pwp-2027-01-week-1','2026-12-28','2027-01-03'],['pwp-2027-01-week-2','2027-01-04','2027-01-04']]);
 assert.deepEqual(rows[1].body,{title:'Fictional theme',summary:'Fictional quote',items:['Fictional weekly one','Fictional weekly two','Fictional activity'],sourceLabel:'Monthly PWP card'});
 assert.equal(problems.length,2,problems.join(' | '));
});
test('reading links and parts',()=>{
 assert.equal(readingLink('https://english.watv.org/x'),'https://english.watv.org/x');
 assert.equal(readingLink('https://evilwatv.org/x'),'');
 assert.deepEqual(parts([1,2,3,4,5],2),[[1,2],[3,4],[5]]);
 assert.equal(parts(Array.from({length:261},(_,i)=>i)).length,5);
});
