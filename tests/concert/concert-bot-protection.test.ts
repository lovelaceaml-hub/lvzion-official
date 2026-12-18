import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('both public registration POST routes retain the client and server bot checks', async () => {
 const client = await readFile('instrumentation-client.ts', 'utf8');
 for (const name of ['rsvp', 'registration']) {
  assert.ok(client.includes(`{path:'/api/concert/${name}',method:'POST',advancedOptions:{checkLevel:'basic'}}`), name);
  const route = await readFile(`app/api/concert/${name}/route.ts`, 'utf8');
  const post = route.slice(route.indexOf('export async function POST'));
  assert.match(post, /await verifyHuman\(\)/, name);
  const firstPostWritePath = post.indexOf(name === 'rsvp' ? 'await limit(' : 'await consumeLoginLimit(');
  assert.ok(firstPostWritePath > post.indexOf('await verifyHuman()'), name);
 }
});
