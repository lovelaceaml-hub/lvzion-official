import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planSongHistory,type SongHistorySource} from '../../scripts/worship-import/song-history-plan.ts';

const day='2026-12-19', service=day+'_morning-legacy', backfill='backfill-'+day+'-song-c';
const catalog=new Set(['song-a','song-b','song-c','song-removed']);
function fixture():SongHistorySource{
 return {
  capturedAt:'2026-12-21T15:00:00Z',
  setlists:{
   [service]:{date:day,status:'sung',serviceLabel:'Morning',worshipType:'Sabbath Day',songs:['song-removed','song-b']},
   [day+'_evening']:{date:day,status:'sung',serviceLabel:'Evening',songs:['song-removed']},
   '2026-12-28_morning':{date:'2026-12-28',status:'planned',serviceLabel:'Morning',songs:['song-a']},
  },
  songStats:{
   'song-a':{songId:'song-a',timesSung:1,history:[{date:day,service}]},
   'song-b':{songId:'song-b',timesSung:1,history:[{date:day,service}]},
   'song-c':{songId:'song-c',timesSung:1,history:[{date:day,service:backfill,backfilled:true}]},
  },
 };
}
test('counted history preserves exact legacy keys and keeps remaining songs in their original order',()=>{
 const plan=planSongHistory(fixture(),catalog);
 assert.deepEqual(plan.songRows,[
  {setlist_key:service,song_key:'song-b',position:1},
  {setlist_key:service,song_key:'song-a',position:2},
  {setlist_key:backfill,song_key:'song-c',position:1},
 ]);
 assert.deepEqual(plan.setlists.map(row=>[row.setlist_key,row.service_label,row.source]),[
  [service,'Morning','import'],[backfill,'Manual history','import'],
 ]);
 assert.deepEqual(plan.counts,{setlists:2,uses:3,backfills:1,alternateServiceKeys:1,historyOnlySongs:1,setlistOnlySongs:2,sungListsWithoutHistory:1,plannedLists:1});
});
test('history fails closed on unknown songs, duplicate uses, bad backfills and unresolved services',()=>{
 assert.throws(()=>planSongHistory(fixture(),new Set(['song-a'])),/catalog match/);
 const history=fixture();
 history.songStats['song-a'].history.push({date:day,service});
 assert.throws(()=>planSongHistory(history,catalog),/totals/);
 history.songStats['song-a'].timesSung=2;
 assert.throws(()=>planSongHistory(history,catalog),/Duplicate or conflicting/);
 const incorrect=fixture();
 incorrect.songStats['song-c'].history[0].service='backfill-2026-12-18-song-c';
 assert.throws(()=>planSongHistory(incorrect,catalog),/standalone/);
 const missing=fixture();
 delete missing.setlists[service];
 assert.throws(()=>planSongHistory(missing,catalog),/matching sung setlist/);
});
