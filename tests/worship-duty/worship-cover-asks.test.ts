import test from 'node:test';
import assert from 'node:assert/strict';
import {askLine,parseCoverAsks,type CoverAskLed} from '../../lib/worship-duty/cover-ask-contract.ts';
import {READS,WRITES} from '../../lib/worship-duty/board-handler.ts';
const base:CoverAskLed={askId:'33333333-3333-4333-8333-000000000001',serviceId:'22222222-2222-4222-8222-000000000001',dutyId:'usher_1',startsAt:'2026-12-20T20:00:00Z',status:'asking',closedReason:null,asked:'Fictional B',expiresAt:'2026-12-19T20:00:00Z',waiting:2,tried:[]};
test('the leader line says it the duty app way',()=>{
 assert.equal(askLine(base),'Asked Fictional B, waiting · 2 more after');
 assert.equal(askLine({...base,waiting:0}),'Asked Fictional B, waiting');
 assert.equal(askLine({...base,status:'accepted',tried:[{name:'Fictional C',outcome:'accepted'}]}),'Fictional C accepted');
 assert.equal(askLine({...base,status:'declined',tried:[{name:'Fictional B',outcome:'declined'},{name:'Fictional C',outcome:'declined'}]}),'Fictional C declined, no one else to ask');
 assert.equal(askLine({...base,status:'expired',tried:[{name:'Fictional B',outcome:'timeout'}]}),'Fictional B did not answer');
 assert.equal(askLine({...base,status:'closed',closedReason:'duty changed'}),'Closed: duty changed');
});
test('answers are checked on arrival',()=>{
 assert.throws(()=>parseCoverAsks({now:'x',forMe:[],led:[{...base,status:'odd'}],needs:[]}));
 assert.deepEqual(parseCoverAsks({now:'x',forMe:[],led:[],needs:[]}).needs,[]);
});
test('cover reads and writes are whitelisted',()=>{
 assert.deepEqual(READS.coverCandidates.args({serviceId:base.serviceId,dutyId:'usher_1'}),{p_service:base.serviceId,p_duty:'usher_1'});
 assert.throws(()=>READS.coverCandidates.args({serviceId:'x',dutyId:'usher_1'}));
 assert.deepEqual(WRITES.coverAsk,{rpc:'worship_cover_ask_command',ops:['ask','stop','answer']});
});
