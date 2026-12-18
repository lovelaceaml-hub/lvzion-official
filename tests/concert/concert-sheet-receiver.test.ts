import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const receiver = readFileSync(new URL('../../docs/concert/google-sheets/Code.gs', import.meta.url), 'utf8');

const HEADINGS: Record<string, string[]> = {
  Attendance: ['Arrived', 'Attendee', 'Member or guest', 'VIP', 'Party', 'Invited by', 'Group leader', 'Invitation', 'Registered · Pacific', 'Checked in · Pacific'],
  Invitations: ['Arrived', 'Guest', 'Invited by', 'Relationship', 'First visit', 'VIP', 'Invited · Pacific', 'Invitation delivery', 'Registration', 'Checked in · Pacific'],
};

function fakeSheet(name: string) {
  const state = {name, cells: [] as unknown[][], boxes: 0, writes: 0, stamped: false, headings: HEADINGS[name] ?? []};
  const range = (row: number | string, _col?: number, rows = 1) => ({
    getDisplayValues: () => [state.headings],
    setValues: (values: unknown[][]) => { assert.equal(row, 5); state.cells = JSON.parse(JSON.stringify(values)); state.writes++; },
    insertCheckboxes: () => { state.boxes = rows; },
    removeCheckboxes: () => {},
    setValue: () => ({setNumberFormat: () => { state.stamped = true; }}),
  });
  return {state, sheet: {
    getLastRow: () => 4 + state.cells.length, getMaxRows: () => 1000, insertRowsAfter: () => {},
    getRange: range,
  }};
}

test('notifications rewrite the Attendance and Invitations tabs with arrival check boxes', () => {
  let snapshot: Record<string, unknown> = {
    sheetId: 'test',
    attendees: [{attendee: '=Synthetic guest', type: 'Guest', attendance: 'Registered', registered: '2026-12-06 15:10', checked_in: ''}],
    invitations: [{guest: 'Invited Guest', invited_by: 'Host', registration: 'Not registered', attendance: ''}],
  };
  const tabs = {Attendance: fakeSheet('Attendance'), Invitations: fakeSheet('Invitations'), Overview: fakeSheet('Overview')};
  let requests = 0, locked = false, status = 200, savedId = '';
  const token = 'v1.1796598000.' + 'a'.repeat(43);
  const receive = runInNewContext(receiver + '\ndoPost', {
    ContentService: {createTextOutput: (value: string) => ({setMimeType: () => JSON.parse(value)}), MimeType: {JSON: 'json'}},
    LockService: {getScriptLock: () => ({tryLock: () => (locked = true), hasLock: () => locked, releaseLock: () => { locked = false; }})},
    PropertiesService: {getScriptProperties: () => ({setProperty: (_key: string, value: string) => { savedId = value; }})},
    UrlFetchApp: {fetch: (url: string, options: {headers: {Authorization: string}}) => {
      assert.equal(url, 'https://lvz.app/api/concert/sheet-snapshot'); assert.ok(locked); requests++;
      const ok = options.headers.Authorization === 'Bearer ' + token;
      return {getResponseCode: () => ok ? status : 401, getContentText: () => JSON.stringify(snapshot)};
    }},
    SpreadsheetApp: {openById: (id: string) => {
      assert.equal(id, 'test');
      return {getSheetByName: (name: keyof typeof tabs) => tabs[name]?.sheet ?? null};
    }, flush: () => {}},
  });
  const send = (value = token) => receive({postData: {contents: JSON.stringify({token: value})}}).ok;
  const attendance = tabs.Attendance.state, invitations = tabs.Invitations.state;

  assert.equal(send('bogus'), false); assert.equal(requests, 0);
  assert.ok(send()); assert.ok(send());
  assert.equal(savedId, 'test');
  assert.equal(attendance.cells.length, 1);
  assert.equal(attendance.cells[0][0], false, 'not arrived yet');
  assert.equal(attendance.cells[0][1], "'=Synthetic guest", 'formula-like names are written as text');
  assert.equal(attendance.boxes, 1);
  assert.equal(invitations.cells[0][1], 'Invited Guest');
  assert.ok(attendance.stamped && tabs.Overview.state.stamped);

  (snapshot.attendees as Record<string, string>[])[0].attendance = 'Checked in';
  (snapshot.attendees as Record<string, string>[])[0].checked_in = '2026-12-06 16:25';
  assert.ok(send());
  assert.equal(attendance.cells[0][0], true, 'a scan ticks the box');
  assert.equal(attendance.cells[0][9], '2026-12-06 16:25');

  status = 503; assert.equal(send(), false); assert.equal(attendance.writes, 3); assert.equal(locked, false);

  status = 200; snapshot = {...snapshot, attendees: []};
  assert.ok(send()); assert.deepEqual(attendance.cells, [['', '', '', '', '', '', '', '', '', '']], 'a cancelled row is cleared');

  tabs.Attendance.state.headings = ['Somebody moved a column'];
  assert.equal(send(), false, 'a changed heading row stops the write');
  assert.equal(attendance.writes, 4);
});
