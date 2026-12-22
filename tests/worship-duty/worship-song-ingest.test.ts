import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {handleSongIngest,ingestAuthorized,type IngestRpc} from '../../lib/worship-duty/song-ingest-handler.ts';
import {READS,WRITES} from '../../lib/worship-duty/board-handler.ts';

const TOKEN='t'.repeat(40);
const URL_='https://lvz.example.invalid/api/worship-duty/song-ingest';
const payload={setlistId:'2026-12-12_morning',date:'2026-12-12',serviceLabel:'Morning',worshipType:'Sabbath Day',songs:['001'],sender:'Fictional Sender',markedAt:1,messageId:'m1'};
function harness(answer:{data?:unknown;error?:{code?:string;message?:string}|null}={data:{ok:true}},token:string|undefined=TOKEN){
 const calls:{fn:string;args?:Record<string,unknown>}[]=[];
 const rpc:IngestRpc=async(fn,args)=>{calls.push({fn,args});return{data:answer.data??null,error:answer.error??null};};
 return{calls,deps:{token:()=>token,rpc:()=>rpc}};
}
const post=(body:string,auth:string|null='Bearer '+TOKEN,extra:Record<string,string>={})=>new Request(URL_,{method:'POST',body,headers:{...(auth?{authorization:auth}:{}),'content-type':'application/json',...extra}});

test('the token is compared in constant time, and a missing token never reveals the setup',()=>{
 assert.equal(ingestAuthorized(null,TOKEN),'denied');
 assert.equal(ingestAuthorized(null,undefined),'denied');
 assert.equal(ingestAuthorized('Bearer x',undefined),'unconfigured');
 assert.equal(ingestAuthorized('Bearer x','short'),'unconfigured');
 assert.equal(ingestAuthorized('Bearer '+TOKEN.slice(1)+'u',TOKEN),'denied');
 assert.equal(ingestAuthorized('Bearer '+TOKEN,TOKEN),'ok');
});

test('a posted service goes to the database function whole; refusals answer a short code',async()=>{
 let h=harness();
 let r=await handleSongIngest(post(JSON.stringify(payload)),h.deps);
 assert.equal(r.status,200);assert.deepEqual(h.calls,[{fn:'worship_song_ingest',args:{p:payload}}]);
 h=harness({error:{code:'22023',message:'setlist_id_mismatch'}});
 r=await handleSongIngest(post(JSON.stringify(payload)),h.deps);
 assert.equal(r.status,422);assert.deepEqual(await r.json(),{error:{code:'setlist_id_mismatch',message:'That setlist was not accepted.'}});
 h=harness({error:{code:'PGRST202',message:'Could not find the function'}});
 assert.equal((await handleSongIngest(post(JSON.stringify(payload)),h.deps)).status,503,'held and retried before the migration is applied');
 h=harness({error:{code:'XX000',message:'Fictional Sender broke it'}});
 r=await handleSongIngest(post(JSON.stringify(payload)),h.deps);
 assert.equal(r.status,500);assert.ok(!(await r.text()).includes('Fictional Sender'),'never echoes names');
});

test('wrong token, no token configured, bad JSON and oversize bodies are refused before the database',async()=>{
 const h=harness();
 assert.equal((await handleSongIngest(post('{}','Bearer nope'),h.deps)).status,401);
 assert.equal((await handleSongIngest(post('{}',null),h.deps)).status,401);
 assert.equal((await handleSongIngest(post('{}'),harness({},'').deps)).status,503);
 assert.equal((await handleSongIngest(post('{nope'),h.deps)).status,400);
 assert.equal((await handleSongIngest(post('[1]'),h.deps)).status,400);
 assert.equal((await handleSongIngest(post('{"a":"'+'x'.repeat(70000)+'"}'),h.deps)).status,413);
 assert.equal((await handleSongIngest(post('{}','Bearer '+TOKEN,{'content-length':'999999'}),h.deps)).status,413);
 assert.equal((await handleSongIngest(new Request(URL_+'?x=1',{method:'POST',body:'{}',headers:{authorization:'Bearer '+TOKEN}}),h.deps)).status,400);
 assert.equal(h.calls.length,0);
});

test('GET answers counts, or the song book for the tool with ?catalog=1',async()=>{
 const h=harness({data:{ok:true}});
 const get=(q='')=>handleSongIngest(new Request(URL_+q,{headers:{authorization:'Bearer '+TOKEN}}),h.deps);
 assert.equal((await get()).status,200);assert.equal((await get('?catalog=1')).status,200);
 assert.equal((await get('?catalog=2')).status,400);assert.equal((await get('?other=1')).status,400);
 assert.deepEqual(h.calls.map(c=>c.fn),['worship_song_ingest_counts','worship_song_catalog']);
});

test('song reads and writes on the board are whitelisted and bounded',()=>{
 assert.deepEqual(READS.songHistory.args({key:'appx-2'}),{p_key:'appx-2'});
 assert.throws(()=>READS.songHistory.args({key:'Bad Key'}));
 assert.throws(()=>READS.lyricsSearch.args({q:'ab'}));
 assert.deepEqual(READS.lyricsSearch.args({q:' morning light '}),{p_query:'morning light'});
 assert.deepEqual(READS.setlists.args({from:'2026-12-01',to:'2026-12-31'}),{p_from:'2026-12-01',p_to:'2026-12-31'});
 assert.deepEqual(WRITES.songs,{rpc:'worship_song_command',ops:['record','remove']});
});

test('the route uses the server key only for the tool, with its own token, and names no old address',async()=>{
 const s=await readFile('app/api/worship-duty/song-ingest/route.ts','utf8');
 assert.match(s,/WORSHIP_SONG_INGEST_TOKEN/);assert.match(s,/authAdminClient/);assert.doesNotMatch(s,/CRON_SECRET|requireMember/);
 const h=await readFile('lib/worship-duty/song-ingest-handler.ts','utf8');
 assert.doesNotMatch(h+s,/vercel\.app|web\.app|firebase/i);
});
