import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {handleSheetExport} from '../../lib/worship-duty/sheet-export-handler.ts';
const token='t'.repeat(40),data={duties:['Usher #1'],rows:[{date:'2027-02-02',time:'19:30',service:'Evening',worship:'Third Day',choirSong:null,names:['=Ava Example']}]};
const ask=(header?:string,query='')=>new Request('https://lvz.app/api/worship-duty/sheet-export'+query,{headers:header?{authorization:'Bearer '+header}:{}});
const deps=(configured:string|undefined,calls:unknown[]=[],error:{message:string}|null=null)=>({token:()=>configured,rpc:()=>async(fn:string,args?:Record<string,unknown>)=>{calls.push([fn,args]);return{data,error};}});

test('the Sheet copy is off without a token, refuses a wrong one, and reads one fixed range',async()=>{
 const calls:unknown[]=[];
 assert.equal((await handleSheetExport(ask(),deps(token,calls))).status,401);
 assert.equal((await handleSheetExport(ask('x'.repeat(40)),deps(token,calls))).status,401);
 assert.equal((await handleSheetExport(ask(token),deps(undefined,calls))).status,503);
 assert.equal((await handleSheetExport(ask('short'),deps('short',calls))).status,503);
 assert.equal((await handleSheetExport(ask(token,'?from=2020-01-01'),deps(token,calls))).status,400);
 assert.equal(calls.length,0);
 const good=await handleSheetExport(ask(token),deps(token,calls),'2027-02-15');
 assert.equal(good.status,200);assert.equal(good.headers.get('cache-control'),'no-store');assert.deepEqual(await good.json(),data);
 assert.deepEqual(calls,[['worship_sheet_export',{p_from:'2027-02-01',p_to:'2028-02-02'}]]);
 const bad=await handleSheetExport(ask(token),deps(token,[],{message:'private detail'}));
 assert.equal(bad.status,500);assert.doesNotMatch(await bad.text(),/private/);
});

test('the Sheet script writes only its own tab, keeps the last copy on a failure and never runs a name as a formula',async()=>{
 const code=await readFile('docs/worship-duty/google-sheets/Code.gs','utf8');
 let status=200,written:unknown[][]|null=null,cleared=0;const opened:string[]=[];
 const range={setValue:()=>range,setValues:(v:unknown[][])=>{written=v;return range;}};
 const sheet={getMaxRows:()=>1,getMaxColumns:()=>1,insertRowsAfter(){},insertColumnsAfter(){},clearContents(){cleared++;},getRange:()=>range,setFrozenRows(){}};
 const context=vm.createContext({JSON,Array,String,Error,Date,
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>token})},
  UrlFetchApp:{fetch:()=>({getResponseCode:()=>status,getContentText:()=>JSON.stringify(data)})},
  Utilities:{formatDate:()=>'Feb 2, 7:00 PM'},
  SpreadsheetApp:{getActive:()=>({getSheetByName:(n:string)=>{opened.push(n);return sheet;}})}});
 vm.runInContext(code,context);
 vm.runInContext('copySchedule()',context);
 assert.deepEqual(JSON.parse(JSON.stringify(written)),[['Date','Time','Service','Worship','Choir song','Usher #1'],['2027-02-02','19:30','Evening','Third Day','',"'=Ava Example"]]);
 assert.deepEqual(opened,['From lvz.app']);
 status=503;
 assert.throws(()=>vm.runInContext('copySchedule()',context),/last copy was kept/);
 assert.equal(cleared,1);
});
