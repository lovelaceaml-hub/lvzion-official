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
