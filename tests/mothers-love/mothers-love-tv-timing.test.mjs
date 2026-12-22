import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createContext,runInContext} from 'node:vm';

const stage=readFileSync(new URL('../../public/mothers-love/tv/core/stage.js',import.meta.url),'utf8');
const noop=()=>{};
function runtime(){
 const context=createContext({
  S:{s:1,sceneAge:0,sceneDwellAge:0,playing:true,still:false,mode:'normal',t:0,privacyAt:Infinity,
   dwell:{1:60},playlist:[{id:1},{id:2}],queue:[]},
  document:{hidden:false},active:null,transition:null,frozen:false,lastFrame:0,playbackRate:1,
  heartRenderer:null,tickBubbleEntrance:noop,tickSlots:noop,tickSpeech:noop,tickTributes:noop,
  tickHearts:noop,tickEvent:noop,tickFeeds:noop,tickNumbers:noop,updateHeader:noop,
  updateSceneCountdown:noop,drawAtmosphere:noop,requestAnimationFrame:noop,
 });
 runInContext(stage+'\nrequestScene=id=>{S.s=id;};',context);
 let ts=1;
 runInContext('frame(1)',context);
 return {context,step(ms,num=1){for(let i=0;i<num;i++){ts+=ms;runInContext(`frame(${ts})`,context);}}};
}

test('a 60-second slide advances on visible elapsed time at 4 FPS while motion steps stay bounded',()=>{
 const {context:{S},step}=runtime();
 step(250,239);
 assert.equal(S.s,1);
 assert.equal(S.sceneDwellAge,59.75);
 assert.ok(S.sceneAge<16);
 step(250);
 assert.equal(S.s,2);
});

test('dwell excludes arrivals, hidden time, stillness, and rotation or playback pauses',()=>{
 const {context,step}=runtime();
 const {S,document}=context;
 step(250,4);
 for(const [owner,key,blocked,restored] of [
  [context,'active',{},null],[document,'hidden',true,false],[S,'still',true,false],
  [S,'pauseRotation',true,false],[S,'playing',false,true],
 ]){
  owner[key]=blocked;
  step(250,4);
  assert.equal(S.sceneDwellAge,1,key);
  owner[key]=restored;
 }
 step(250,4);
 assert.equal(S.sceneDwellAge,2);
});

test('transition completion consumes no dwell, and a controlled timeline counts its steps once',()=>{
 const {context,step}=runtime();
 const {S}=context;
 context.transition={};
 runInContext('tickTransition=()=>{transition=null;}',context);
 step(250);
 assert.equal(S.sceneDwellAge,0);
 S.clockControlled=true;
 step(250,12);
 assert.equal(S.sceneDwellAge,0);
 runInContext('coordinator(3)',context);
 assert.equal(S.sceneDwellAge,3);
});

test('orb text reads every page at its full cadence while physics uses bounded steps',()=>{
 const {context,step}=runtime();
 const message={textContent:'Page one'},indicator={textContent:'01 / 03 · CONTINUED'};
 const actor={life:'steady',reading:{pages:['Page one','Page two','Page three'],index:0,at:0,duration:9},
  el:{querySelector(selector){return selector==='.message'?message:indicator;}}};
 Object.assign(context,{
  V:{clock:0,readingClock:0,root:{isConnected:true},actors:[actor]},
  integrateFloaters:noop,
 });
 for(const file of ['motion','orbs']){
  runInContext(readFileSync(new URL(`../../public/mothers-love/tv/core/${file}.js`,import.meta.url),'utf8'),context);
 }
 runInContext('registerScene(1,{floaters:true});renderFloaters=()=>{};drawSceneFX=()=>{};',context);
 step(250,35);
 assert.equal(message.textContent,'Page one');
 step(250);
 assert.equal(message.textContent,'Page two');
 context.S.still=true;
 step(250,60);
 assert.equal(message.textContent,'Page two');
 context.S.still=false;
 step(250,35);
 assert.equal(message.textContent,'Page two');
 step(250);
 assert.equal(message.textContent,'Page three');
 assert.equal(indicator.textContent,'03 / 03 · COMPLETE');
 step(250,35);
 assert.equal(message.textContent,'Page three');
 step(250);
 assert.equal(message.textContent,'Page one');
 assert.equal(context.V.readingClock,27);
 assert.ok(context.V.clock<8);
});

test('the full configured eleven-scene rotation wraps only after the last slide',()=>{
 const {context:{S},step}=runtime();
 const order=[1,2,4,5,8,6,7,9,10,11,12];
 S.playlist=order.map(id=>({id}));
 for(const id of order)S.dwell[id]=id===2?180:60;
 for(const [index,id] of order.entries()){
  assert.equal(S.s,id);
  step(250,S.dwell[id]*4-1);
  assert.equal(S.s,id);
  step(250);
  assert.equal(S.s,order[(index+1)%order.length]);
  S.sceneDwellAge=0; // requestScene stub records the new scene without its DOM work.
 }
});

test('a stale snapshot clears records but recovery restarts the interrupted slide',()=>{
 const {context}=runtime();
 const {S}=context;
 Object.assign(S,{s:5,sceneDwellAge:37,sceneControlled:false,snapshotRevision:1,pool:[{id:'fictional'}]});
 const playlist=[{id:1},{id:5},{id:8}];
 Object.assign(context,{usableSnapshot:value=>!!value,
  setStateFromSnapshot:(snapshot,control)=>({mode:snapshot?'normal':control.status==='quiet'?'neutral':'offline',
   s:snapshot&&playlist.some(entry=>entry.id===context.S.s)?context.S.s:1,
   sceneControlled:false,snapshotRevision:snapshot?1:null,playlist,pool:snapshot?[{id:'fictional'}]:[],queue:[],t:0}),
  initFeed:noop,applyStill:noop,refreshNumbers:noop,renderQueue:noop,$:()=>null,performance:{now:()=>1},
  feedLanes:[],V:{actors:[],planets:[]},
 });
 const host=readFileSync(new URL('../../public/mothers-love/tv/core/host.js',import.meta.url),'utf8');
 runInContext(host+`
 clearPresentation=()=>{S.pool=[];};
 renderNow=id=>{S.s=id;S.sceneDwellAge=0;};
 applySnapshotPayload(null,{status:'unavailable'});
 applySnapshotPayload(null,{status:'unavailable'});
 `,context);
 assert.equal(context.S.mode,'offline');
 assert.equal(context.S.pool.length,0);
 runInContext("applySnapshotPayload({},{status:'ready'});",context);
 assert.equal(context.S.s,5);
 assert.equal(context.S.sceneDwellAge,0);
 runInContext("applySnapshotPayload(null,{status:'quiet'});applySnapshotPayload({},{status:'ready'});",context);
 assert.equal(context.S.s,1);
});

test('Featured starts its second expression after 15 seconds at 2 FPS',()=>{
 const {context,step}=runtime();
 Object.assign(context.S,{s:4,dwell:{4:60},playlist:[{id:4}]});
 Object.assign(context,{V:{featuredAdvanced:false,flipping:false},advances:0});
 const featured=readFileSync(new URL('../../public/mothers-love/tv/scenes/featured.js',import.meta.url),'utf8');
 runInContext(featured+'\nfeaturedAdvance=()=>{advances++;};',context);
 step(500,29);
 assert.equal(context.advances,0);
 step(500);
 assert.equal(context.advances,1);
 assert.ok(context.S.sceneAge<2);
 step(500,29);
 assert.equal(context.advances,1);
});

test('speech reading time uses elapsed seconds but its fade keeps bounded steps',()=>{
 const {context,step}=runtime();
 const bubble={el:{classList:{add:noop}},duration:6,age:0,phase:'showing',fadeAge:0};
 context.V={speech:[bubble]};
 const speech=readFileSync(new URL('../../public/mothers-love/tv/core/speech.js',import.meta.url),'utf8');
 runInContext(speech,context);
 step(500,11);
 assert.equal(bubble.phase,'showing');
 step(500);
 assert.equal(bubble.phase,'fading_out');
 step(500,2);
 assert.equal(bubble.fadeAge,.13);
});

test('Featured completes both CSS animation events before the fallback timers',()=>{
 const {context}=runtime();
 const classes=new Set(),listeners=new Set(),timers=new Set();
 const panel={
  isConnected:true,closest:()=>null,
  classList:{add:name=>classes.add(name),remove:name=>classes.delete(name)},
  addEventListener:(_,fn)=>listeners.add(fn),
  removeEventListener:(_,fn)=>listeners.delete(fn),
 };
 const finish=target=>[...listeners].forEach(fn=>fn({target}));
 Object.assign(context.S,{s:4,sceneAge:15,sceneDwellAge:15});
 Object.assign(context,{
  V:{actors:[],flipping:false},sceneRoot:{querySelector:()=>panel},
  log:noop,slots:[],chooseRandom:()=>null,
  setTimeout:fn=>{timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn),
 });
 const featured=readFileSync(new URL('../../public/mothers-love/tv/scenes/featured.js',import.meta.url),'utf8');
 runInContext(featured+'\nfeaturedUpdatePanelContent=()=>{};featuredUpdateEyebrow=()=>{};featuredAdvance();',context);
 assert.ok(classes.has('flip-out'));
 finish({}); // A child animation must not end the panel's current phase.
 assert.ok(classes.has('flip-out'));
 finish(panel);
 assert.ok(classes.has('flip-in'));
 assert.equal(timers.size,1);
 finish(panel);
 assert.equal(context.V.flipping,false);
 assert.equal(classes.size,0);
 assert.equal(timers.size,0);
 assert.equal(listeners.size,0);
 assert.equal(runInContext('FEATURED_FLIP_CANCEL',context),null);
});
