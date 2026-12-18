import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
// Plan B2 / cd-d04 a: once both switches have happened (Study Rooms: LVZ_ROOMS_TV_SOURCE=lvz; Mother's Love:
// NEXT_PUBLIC_LVZ_MOTHERS_LOVE_TV=native), the church TV reads nothing outside lvz.app. Every server read the TV
// route makes goes through one of these modules; with both switches set, none of them may call fetch.
test('with both switches set, the TV route reads nothing outside lvz.app',async t=>{
 process.env.LVZ_ROOMS_TV_SOURCE='lvz';
 process.env.NEXT_PUBLIC_LVZ_MOTHERS_LOVE_TV='native';
 t.after(()=>{delete process.env.LVZ_ROOMS_TV_SOURCE;delete process.env.NEXT_PUBLIC_LVZ_MOTHERS_LOVE_TV;});
 const {registerHooks}=await import('node:module');
 const hook=registerHooks({resolve(specifier,context,resolve){
  return resolve(specifier,specifier==='server-only'?{...context,conditions:[...context.conditions,'react-server']}:context);
 }});
 t.after(()=>hook.deregister());
 const outside=t.mock.method(globalThis,'fetch',async()=>{throw Error('An outside read was attempted');});
 const contract=await import('../../lib/continuous-display/live-contract.ts');
 assert.equal(contract.MOTHERS_LOVE_NATIVE,true);
 assert.equal(contract.MOTHERS_LOVE_TV,'/mothers-love/tv');
 const {todaysRooms}=await import('../../lib/server/rooms-feed.ts');
 const now=Date.parse('2026-12-19T18:00:00Z');
 const own={date:'2026-12-19',bookings:[{room:'Room 1',start:'10:00',end:'11:00'}]};
 assert.deepEqual(await todaysRooms(now,async()=>own),own);
 const {tvNotices,tvServices}=await import('../../lib/server/display-sources.ts');
 await tvNotices(now,async()=>({items:[]}));await tvServices(now,async()=>({date:'2026-12-19',services:[]}));
 assert.equal(outside.mock.callCount(),0);
 // The Mother's Love feed module switches on the same flag: after the switch its only source is this app's records.
 const ml=await readFile(new URL('../../lib/server/mothers-love-feed.ts',import.meta.url),'utf8');
 assert.match(ml,/if\(MOTHERS_LOVE_NATIVE\)\{try\{return await tvLatest\(\);\}/);
 // The TV route imports no other reader.
 const route=await readFile(new URL('../../app/api/display/device/route.ts',import.meta.url),'utf8');
 const readers=[...route.matchAll(/from '([^']+)'/g)].map(m=>m[1]).filter(p=>p.includes('/lib/server/'));
 assert.deepEqual(readers.sort(),['../../../../lib/server/config','../../../../lib/server/display','../../../../lib/server/display-sources',
  '../../../../lib/server/http','../../../../lib/server/mothers-love-feed','../../../../lib/server/rooms-feed','../../../../lib/server/supabase'].sort());
 assert.ok(!/https?:\/\//.test(route),'the TV route names no outside address');
});
