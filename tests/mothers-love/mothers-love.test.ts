import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CAMPAIGN_TAGLINE,CAMPAIGN_TITLE,EXPRESSIONS} from '../../lib/mothers-love/catalog.ts';
import {HOLD_WORDS,needsHold} from '../../lib/public-kit/hold.ts';
import {countGraphemes} from '../../lib/public-kit/graphemes.ts';
import {failure,parseCommand,parseCursor,parseFeed,parseHeart,parseManage,parseSend,parseTvCommand,TV_SCENES} from '../../lib/mothers-love/contract.ts';

const id='11111111-1111-4111-8111-111111111111';
test('catalog keeps the campaign wording and nine expressions',()=>{
 assert.equal(CAMPAIGN_TITLE,"THE WORDS OF MOTHER'S LOVE");
 assert.equal(CAMPAIGN_TAGLINE,"Where a mother's love resides, peace abides.");
 assert.deepEqual(EXPRESSIONS.map(e=>e.id),[1,2,3,4,5,6,7,8,9]);
 assert.equal(EXPRESSIONS[0].phrase,'How Are You?');
 assert.equal(EXPRESSIONS[6].phrase,"I'll pray (or root) for you. Everything will go well.");
 assert.ok(EXPRESSIONS.every(e=>/^#[0-9A-F]{6}$/.test(e.color)&&e.name&&e.principle&&e.example));
});
test('the hold list matches the database list and holds only bad language',async()=>{
 const sql=await readFile('supabase/migrations/20261218213000_mothers_love.sql','utf8');
 const m=sql.match(/public_text_needs_hold[\s\S]*?\\m\(([a-z|]+)\)\\M/);
 assert.ok(m);assert.deepEqual(m![1].split('|'),[...HOLD_WORDS]);
 assert.equal(needsHold('kept my secret, in the hospital, fighting the good fight','call 702 555 0100'),false);
 assert.equal(needsHold('Name','what the Shit'),true);
 assert.equal(needsHold('shitake mushrooms'),false,'whole words only');
});
test('send input: limits in graphemes, members named automatically, strict keys',()=>{
 const base={submittedName:'Fictional Sender',recipient:'Fictional Friend',message:'Thank you.',expressionIds:[3,1,3],requestKey:'abcdefgh-1234'};
 const v=parseSend(base,false);assert.deepEqual(v.expressionIds,[1,3]);assert.equal(v.submittedName,'Fictional Sender');
 assert.equal(parseSend({...base,submittedName:undefined},true).submittedName,null);
 assert.equal(countGraphemes('👍🏽'),1);
 assert.doesNotThrow(()=>parseSend({...base,message:'👍🏽'.repeat(500)},false));
 assert.throws(()=>parseSend({...base,message:'x'.repeat(501)},false),/500/);
 assert.throws(()=>parseSend({...base,submittedName:'x'.repeat(81)},false),/80/);
 assert.throws(()=>parseSend({...base,submittedName:'\u200b '},false),/your name/);
 assert.throws(()=>parseSend({...base,expressionIds:[]},false),/expression/);
 assert.throws(()=>parseSend({...base,expressionIds:[0]},false),/expression/);
 assert.throws(()=>parseSend({...base,requestKey:'short'},false));
 assert.throws(()=>parseSend({...base,extra:1},false));
});
test('hearts, cursors and manage queries are strict',()=>{
 assert.deepEqual(parseHeart({id,liked:true}),{id,liked:true});
 assert.throws(()=>parseHeart({id,liked:'yes'}));
 assert.deepEqual(parseCursor(new URLSearchParams('')),{beforeAt:null,beforeId:null});
 assert.equal(parseCursor(new URLSearchParams(`beforeAt=2026-12-18T00:00:00Z&beforeId=${id}`)).beforeId,id);
 assert.throws(()=>parseCursor(new URLSearchParams('beforeAt=x&beforeId='+id)));
 assert.throws(()=>parseCursor(new URLSearchParams('other=1')));
 assert.deepEqual(parseManage(new URLSearchParams('')),{view:'overview'});
 assert.deepEqual(parseManage(new URLSearchParams('view=list&page=2&status=held&expression=4&sort=newest')),{view:'list',page:2,status:'held',expression:4,sort:'newest'});
 assert.throws(()=>parseManage(new URLSearchParams('view=list&page=0')));
 assert.throws(()=>parseManage(new URLSearchParams('view=report&from=2026-12-02&to=2026-12-01')));
 assert.throws(()=>parseManage(new URLSearchParams('view=detail&id=1')));
});
test('commands: reasons required where the old app required them',()=>{
 const base={requestId:id,id,expectedVersion:2};
 assert.equal(parseCommand({...base,op:'publish'}).op,'publish');
 assert.throws(()=>parseCommand({...base,op:'hide'}),/reason/);
 assert.equal(parseCommand({...base,op:'delete',reason:'test'}).op,'delete');
 assert.throws(()=>parseCommand({...base,op:'edit',reason:'correction',fields:{}}),/Change something/);
 assert.deepEqual(parseCommand({...base,op:'edit',reason:'correction',fields:{expressionIds:[2,2,5]}}),{...base,op:'edit',reason:'correction',fields:{expressionIds:[2,5]}});
 assert.deepEqual(parseCommand({op:'settings',requestId:id,expectedVersion:1,mode:'quiet'}),{op:'settings',requestId:id,expectedVersion:1,mode:'quiet'});
 assert.throws(()=>parseCommand({op:'settings',requestId:id,expectedVersion:1}));
 assert.throws(()=>parseCommand({...base,op:'erase',reason:'test'}));
});
test('errors map to plain messages and the public feed carries no sender detail',()=>{
 assert.equal(failure({message:'ML_STALE'}).status,409);
 assert.equal(failure({code:'42501'}).code,'ML_DENIED');
 assert.equal(failure({message:'boom'}).status,503);
 const feed=parseFeed({serverTime:'t',settings:{version:2,mode:'quiet',collectionOpen:true,live:true},items:[{id,recipient:'R',message:'M',expressionIds:[1],firstPublishedAt:'t',featured:false,hearts:2,liked:true,submittedName:'Hidden'}]});
 assert.equal(feed.settings.mode,'quiet');
 assert.ok(!('submittedName' in feed.items[0]));
});
test('TV settings: every one of the 11 screens once, 12 to 180 seconds, at least one on',()=>{
 const id='0b1c2d3e-4f50-4617-8899-aabbccddeeff';
 const playlist=TV_SCENES.map(scene=>({id:scene,enabled:true,durationSeconds:60}));
 assert.equal(TV_SCENES.length,11);
 assert.deepEqual(parseTvCommand({requestId:id,expectedVersion:3,motion:'calm'}),{requestId:id,expectedVersion:3,motion:'calm'});
 assert.equal(parseTvCommand({requestId:id,expectedVersion:3,playlist}).playlist!.length,11);
 assert.throws(()=>parseTvCommand({requestId:id,expectedVersion:3}));
 assert.throws(()=>parseTvCommand({requestId:id,expectedVersion:3,playlist:playlist.slice(1)}),/Every screen/);
 assert.throws(()=>parseTvCommand({requestId:id,expectedVersion:3,playlist:playlist.map(e=>({...e,enabled:false}))}),/at least one/);
 assert.throws(()=>parseTvCommand({requestId:id,expectedVersion:3,playlist:playlist.map((e,i)=>i?e:{...e,durationSeconds:200})}),/12 to 180/);
 assert.throws(()=>parseTvCommand({requestId:id,expectedVersion:3,motion:'wild'}));
 assert.throws(()=>parseTvCommand({requestId:id,expectedVersion:3,pauseArrivals:'yes'}));
});
