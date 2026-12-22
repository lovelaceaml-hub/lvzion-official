import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('the TV route uses only native feeds once the separate Study Rooms source is switched',async t=>{
 const previousRoomsSource=process.env.LVZ_ROOMS_TV_SOURCE;
 process.env.LVZ_ROOMS_TV_SOURCE='lvz';
 t.after(()=>{if(previousRoomsSource===undefined)delete process.env.LVZ_ROOMS_TV_SOURCE;else process.env.LVZ_ROOMS_TV_SOURCE=previousRoomsSource;});
 const {registerHooks}=await import('node:module');
 const hook=registerHooks({resolve(specifier,context,resolve){
  return resolve(specifier,specifier==='server-only'?{...context,conditions:[...context.conditions,'react-server']}:context);
 }});
 t.after(()=>hook.deregister());
 const outside=t.mock.method(globalThis,'fetch',async()=>{throw Error('An outside read was attempted');});
 const {todaysRooms}=await import('../../lib/server/rooms-feed.ts');
 const now=Date.parse('2026-12-19T18:00:00Z');
 const own={date:'2026-12-19',bookings:[{room:'Room 1',start:'10:00',end:'11:00'}]};
 assert.deepEqual(await todaysRooms(now,async()=>own),own);
 const {tvNotices,tvServices}=await import('../../lib/server/display-sources.ts');
 await tvNotices(now,async()=>({items:[]}));await tvServices(now,async()=>({date:'2026-12-19',services:[]}));
 assert.equal(outside.mock.callCount(),0);
 // Mother's Love always reads its native snapshot. The same-origin TV can still be framed by Church Display.
 const ml=await readFile(new URL('../../lib/server/mothers-love-feed.ts',import.meta.url),'utf8');
 const visual=await readFile(new URL('../../components/display-visual.tsx',import.meta.url),'utf8');
 const contract=await readFile(new URL('../../lib/continuous-display/live-contract.ts',import.meta.url),'utf8');
 const headers=await readFile(new URL('../../next.config.ts',import.meta.url),'utf8');
 assert.match(ml,/return await tvLatest\(\)/);
 assert.match(visual,/const src='\/mothers-love\/tv'\+/);
 assert.doesNotMatch([ml,visual,contract,headers].join('\n'),/mothers-love\.vercel\.app|NEXT_PUBLIC_LVZ_MOTHERS_LOVE_TV/);
 // The TV route imports no other reader.
 const route=await readFile(new URL('../../app/api/display/device/route.ts',import.meta.url),'utf8');
 const readers=[...route.matchAll(/from '([^']+)'/g)].map(m=>m[1]).filter(p=>p.includes('/lib/server/'));
 assert.deepEqual(readers.sort(),['../../../../lib/server/config','../../../../lib/server/display','../../../../lib/server/display-sources',
  '../../../../lib/server/http','../../../../lib/server/mothers-love-feed','../../../../lib/server/rooms-feed','../../../../lib/server/supabase'].sort());
 assert.ok(!/https?:\/\//.test(route),'the TV route names no outside address');
});
