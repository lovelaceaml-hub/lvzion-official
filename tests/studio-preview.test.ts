import assert from 'node:assert/strict';
import {test} from 'node:test';
import {applyStudioScheme, parseStudioPreview} from '../lib/studio/preview.ts';
import {studioOwnerStatus} from '../lib/studio/preview-owner.ts';

const request = {v: 1, path: '/members', theme: 'dark', density: 'compact', scale: 120, accent: 'teal', layout: 'split'};
const hash = (input: unknown) => '#lvz-studio=' + Buffer.from(JSON.stringify(input)).toString('base64url');

test('preview accepts the exact versioned payload and exact page', () => {
  assert.deepEqual(parseStudioPreview(hash(request), '/members'), request);
  for (const edit of [
    {v: '1'}, {path: '/members?tab=profile'}, {path: 'https://lvz.app/members'},
    {theme: 'system'}, {scale: '120'}, {scale: 115}, {density: 'dense'},
    {accent: '#fff'}, {layout: 'grid'}, {order: []}, {hidden: []},
  ]) {
    assert.equal(parseStudioPreview(hash({...request, ...edit}), '/members'), null);
  }
  for (const malformed of [
    hash(request) + '&extra=1', hash(request) + '\n', hash(request) + '=',
    hash(request) + '#section', '#LVZ-studio=' + hash(request).split('=')[1],
    '#lvz-studio=' + 'A'.repeat(513), '#lvz-studio=not-json',
  ]) {
    assert.equal(parseStudioPreview(malformed, '/members'), null);
  }
  assert.equal(parseStudioPreview(hash(request), '/members/manage'), null);
});

test('even a matching payload cannot target excluded or unimplemented pages', () => {
  for (const path of [
    '/', '/sign-in', '/install', '/concert/rsvp', '/modules/concert/scan',
    '/modules/mothers-love/manage', '/mothers-love/tv', '/display', '/qr',
    '/worship-duty-preview', '/talk/a-conversation', '/modules/arbitrary-key',
    '/members/help-card', '/members/manage/unknown', '/members/', '/members%2fmanage',
  ]) {
    assert.equal(parseStudioPreview(hash({...request, path}), path), null, path);
  }
});

test('owner verification fails closed and never reads owner data for a missing member', async () => {
  const member = {};
  const requireMember = async () => member;
  const status = await studioOwnerStatus(async () => { throw new Error('denied'); }, () => {
    assert.fail('should not call the owner check without membership');
  });
  assert.equal(status, 401);
  assert.equal(await studioOwnerStatus(requireMember, async client => {
    assert.equal(client, member);
    return {data: {modules: []}, error: null};
  }), 200);
  assert.equal(await studioOwnerStatus(requireMember, async () => ({
    data: null, error: {code: '42501'},
  })), 403);
  assert.equal(await studioOwnerStatus(requireMember, async () => ({data: null, error: null})), 503);
  assert.equal(await studioOwnerStatus(requireMember, async () => {throw new Error('unavailable');}), 503);
});

test('explicit theme restores device appearance including changes during preview', () => {
  const root = {dataset: {lvzScheme: 'dark'}} as unknown as HTMLElement;
  let scheme = applyStudioScheme(root, 'light');
  assert.equal(root.dataset.lvzScheme, undefined);
  scheme.restore();
  assert.equal(root.dataset.lvzScheme, 'dark');
  scheme = applyStudioScheme(root, 'dark');
  delete root.dataset.lvzScheme;
  scheme.refresh();
  assert.equal(root.dataset.lvzScheme, 'dark');
  scheme.restore();
  assert.equal(root.dataset.lvzScheme, undefined);
});
