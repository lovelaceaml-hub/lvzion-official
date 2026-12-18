import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

test('import CLI blocks integrity issues before the loader and accepts legitimate blank slots',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'worship-import-cli-'));
 const backup=join(dir,'fictional.json');
 const calls:{name:string;body:Record<string,unknown>}[]=[];
 const server=createServer(async(req,res)=>{
  let body='';
  for await(const chunk of req)body+=chunk;
  const name=req.url?.split('/').at(-1)??'';
  calls.push({name,body:JSON.parse(body)});
  const responses:Record<string,unknown>={
   worship_import_people:{people:[
    {name:'Ava Example',memberId:'fictional-a',status:'active',departments:[]},
    {name:'Ben Example',memberId:'fictional-b',status:'active',departments:[]},
   ]},
   worship_import_compare:{names:{sermon:'opening_prayer','opening prayer':'opening_prayer'}},
   worship_import_load:{counts:{},refused:[]},
  };
  res.setHeader('Content-Type','application/json');
  if(!Object.hasOwn(responses,name))res.statusCode=404;
  res.end(JSON.stringify(responses[name]??{}));
 });
 try{
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const addr=server.address();
  assert.ok(addr&&typeof addr==='object');
  const env={...process.env,NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:'+addr.port,SUPABASE_SECRET_KEY:'fictional'};
  const run=async(apply:boolean)=>new Promise<{code:number|string|null|undefined;stdout:string;stderr:string}>(resolve=>{
   calls.length=0;
   const args=['scripts/worship-import.mjs','--backup',backup];
   if(apply)args.push('--apply');
   execFile(process.execPath,args,{env},(error,stdout,stderr)=>resolve({code:error?error.code:0,stdout,stderr}));
  });
  const service={date:'2027-01-09',service:'Morning',time:'09:00'};
  await writeFile(backup,JSON.stringify({documents:{
   'schedule/conflict':{...service,assignments:{Sermon:'Ava Example','Opening Prayer':'Ben Example'}},
   'schedule/bad-start':{...service,service:'Evening',time:'25:00',assignments:{}},
   'schedule/defaulted-start':{...service,service:'Afternoon',time:null,assignments:{}},
   'schedule/dropped':{...service,service:'Early Morning',assignments:{Sermon:{name:'Ava Example'}}},
   'schedule/unreadable':{...service,date:'2027-02-30'},
  }}));
  for(const apply of [false,true]){
   const result=await run(apply);
   assert.equal(result.code,2);
   assert.deepEqual(JSON.parse(result.stdout).sourceIssuesByKind,{
    'duty-alias-conflict':1,'source-time-invalid':1,'source-time-defaulted':1,
    'source-assignment-unreadable':1,'source-service-unreadable':1,
   });
   assert.ok(!JSON.stringify(result).includes('Example'));
   assert.deepEqual(calls.map(call=>call.name),['worship_import_people','worship_import_compare']);
  }
  await writeFile(backup,JSON.stringify({documents:{'schedule/clean':{
   ...service,assignments:{'Opening Prayer':'Ben Example',Blank:' ',Open:null},
  }}}));
  for(const apply of [false,true]){
   const result=await run(apply);
   assert.equal(result.code,0,result.stderr);
   const loads=calls.filter(call=>call.name==='worship_import_load');
   assert.equal(loads.length,apply?2:1);
   const payload=loads.at(-1)?.body.p;
   assert.deepEqual(payload&&typeof payload==='object'&&'services' in payload?payload.services:undefined,[{
    date:service.date,label:service.service,time:service.time,worship:'Sabbath Day',
    duties:[{duty:'Opening Prayer',memberId:'fictional-b'}],
   }]);
   assert.ok(loads.every(call=>Object.hasOwn(call.body.p as object,'dryRun')));
   assert.ok(loads.every(call=>(call.body.p as {dryRun:boolean}).dryRun===!apply));
  }
 }finally{
  if(server.listening)await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  await rm(dir,{recursive:true,force:true});
 }
});
