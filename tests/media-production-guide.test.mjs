import test from 'node:test';
import assert from 'node:assert/strict';
import {extractProductionGuide,validateGuideSnapshot,readGuideSnapshot,GUIDE_MARKER} from '../lib/media-team/production-guide.mjs';
const fixtureImage='data:image/jpeg;base64,AAAA';
test('recap guide reads literal current gallery and all storyboard records but never executes embedded code',()=>{
 const html='<script>globalThis.guideTestExecuted=true;const DATA = '+JSON.stringify({scenes:[{id:'s1',title:'Synthetic scene'},{id:'s2',title:'Synthetic hold'}],effects:[{title:'Move',build:'Duration 8 frames'}]})+';const CURRENT_VISUALS='+JSON.stringify([{key:'a',title:'Reference',status:'design preview',scenes:['s1'],src:fixtureImage},{key:'b',title:'Unplaced reference',status:'Received · not placed',scenes:['s1','s2'],src:fixtureImage}])+';const PRODUCTION_CURRENT={stamp:"Current snapshot",checkpoints:[["Opening","Working","Synthetic"]],links:{directory:"https://docs.google.com/spreadsheets/d/fictionalSheet123/edit"},assets:[]};throw Error("never runs");</script>';
 const data=extractProductionGuide(html);
 assert.equal(data.sections[0].cards[0].image,fixtureImage);
 assert.equal(data.sections[1].cards[0].imageRef,'a');
 assert.match(data.sections[1].cards[1].detail,/No current visual verified/);
 assert.equal(data.sections[3].cards[0].title,'Opening');
 assert.equal(data.sections[4].cards[0].link,'https://docs.google.com/spreadsheets/d/fictionalSheet123/edit');
 assert.equal(globalThis.guideTestExecuted,undefined);
});
test('concert guide reads literal project data, not historical library or executable script',()=>{
 const guide={format:'lvz.media/1',brief:{title:'Synthetic concert',revision:'Revision 2'},sections:[{title:'Opening',picture:'photo:one'}],beats:[{title:'Same opening reference',picture:'photo:one'}],colors:[{title:'Grade',picture:'look:0',before:'base:0'}],privateReview:{movies:[{title:'Current film',url:'https://drive.google.com/file/d/fictionalGuide0123/view?resourcekey=private'}]},versions:[{title:'Earlier cut'}]};
 const html='<script type="application/json" id="project">'+JSON.stringify(guide)+'</script><script type="application/json" id="library">'+JSON.stringify({footage:{photos:{one:fixtureImage},looks:[{live:fixtureImage,base:fixtureImage}]}})+'</script><script id="application">throw Error("never runs")</script>';
 const data=extractProductionGuide(html);
 assert.equal(data.revision,'Revision 2');
 assert.equal(data.sections[0].title,'Current exported reviews');
 assert.equal(data.sections[0].cards[0].link,'https://drive.google.com/file/d/fictionalGuide0123/view');
 assert.ok(data.sections.some(s=>s.title==='Versions & history'));
 assert.equal(data.sections.at(-1).cards.length,3);
 assert.equal(data.sections.find(s=>s.title==='Storyboard & beats').cards[0].imageRef,'photo:one');
 assert.equal(data.sections.find(s=>s.title==='Color & design').cards[0].beforeRef,'base:0');
});
test('reject executable literals, ambiguous source and unsafe links and image types',()=>{
 assert.throws(()=>extractProductionGuide('const DATA = {a:alert(1)};const CURRENT_VISUALS=[];'));
 assert.throws(()=>extractProductionGuide('const DATA = {};const DATA = {};const CURRENT_VISUALS=[];'));
 const snapshot=validateGuideSnapshot({format:GUIDE_MARKER,sections:[{title:'Synthetic',cards:[{title:'<script>alert(1)</script>',link:'javascript:alert(1)',image:'data:image/svg+xml;base64,AAAA'}]}]});
 assert.equal(snapshot.sections[0].cards[0].link,'');
 assert.equal(snapshot.sections[0].cards[0].image,'');
 assert.equal(snapshot.sections[0].cards[0].title,'<script>alert(1)</script>'); // React renders text, never HTML.
});
test('snapshot transport enforces limits and only deserializes recognized data',async()=>{
 const data={format:GUIDE_MARKER,title:'Synthetic',sections:[{title:'Example',cards:[]}]};
 const raw=JSON.stringify(data);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),b=>b.toString(16).padStart(2,'0')).join('');
 assert.equal((await readGuideSnapshot(new Response(raw),digest)).title,'Synthetic');
 await assert.rejects(readGuideSnapshot(new Response(raw),'a'.repeat(64)),/digest mismatch/);
 await assert.rejects(readGuideSnapshot(new Response('<html>invalid</html>')));
 await assert.rejects(readGuideSnapshot(new Response('{}',{headers:{'Content-Length':'30000000'}})));
});
