import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLoad,parseSeed,songKey} from '../../lib/worship-duty/song-load.ts';
// Made-up songs only. Real titles and lyrics never enter the repository.
const SEED=`// header
window.SONG_SEED = {
  songs: [
    { id: "001", number: "001", category: "Festival", title: "Made Up One", durationSec: 124 },
    { id: "appx-2", number: "Appx. 2", category: "Glory", title: "Made Up Appendix", durationSec: 177 },
  ],
};`;
test('song-seed.js is read as data, keys match the duty app',()=>{
 const seed=parseSeed(SEED);
 assert.equal(seed.length,2);assert.equal(seed[1].title,'Made Up Appendix');
 assert.equal(songKey('Appx. 12'),'appx-12');assert.equal(songKey('001'),'001');
});
test('lyrics attach by key; missing Appendix songs are added only when asked, with unknown lengths counted',()=>{
 const lyrics=[{id:'001',lyrics:'invented words'},{id:'Appx. 2',lyrics:'more invented words'},{id:'Appx. 3',number:'Appx. 3',category:'Appendix',title:'Made Up Three',duration:'',lyrics:'other words'}];
 let r=buildLoad(parseSeed(SEED),lyrics,{addMissing:false});
 assert.deepEqual(r.report,{catalog:2,addedFromLyrics:0,lengthUnknown:0,songs:2,lyrics:3,lyricsWithoutSong:1});
 r=buildLoad(parseSeed(SEED),lyrics,{addMissing:true});
 assert.deepEqual(r.report,{catalog:2,addedFromLyrics:1,lengthUnknown:1,songs:3,lyrics:3,lyricsWithoutSong:0});
 assert.deepEqual(r.songs.at(-1),{id:'appx-3',number:'Appx. 3',category:'Appendix',title:'Made Up Three',durationSec:180});
 assert.throws(()=>buildLoad([{id:'1',number:'1',title:'a',durationSec:1},{id:'1',number:'1',title:'b',durationSec:1}],null,{addMissing:false}));
});
