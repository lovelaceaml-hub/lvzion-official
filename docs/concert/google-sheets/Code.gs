// Google Apps Script web app for the organizer's private concert spreadsheet.
// Each notification fetches the current committed workbook from LV Zion and
// rewrites the Attendance and Invitations tabs (headings on row 4, data from row 5).
// Column A is a check box that the app ticks when a ticket is scanned or checked in.
// Totals, highlights and the Overview tab are the sheet's own formulas and rules;
// the script only writes rows and stamps the sync time in F2.
const ARRIVED = '__arrived';
const TABS = {
  Attendance: {
    key: 'attendees',
    fields: [ARRIVED, 'attendee', 'type', 'vip', 'party', 'invited_by', 'group_leader', 'invitation', 'registered', 'checked_in'],
    headings: ['Arrived', 'Attendee', 'Member or guest', 'VIP', 'Party', 'Invited by', 'Group leader', 'Invitation', 'Registered · Pacific', 'Checked in · Pacific']
  },
  Invitations: {
    key: 'invitations',
    fields: [ARRIVED, 'guest', 'invited_by', 'relationship', 'first_visit', 'vip', 'created', 'delivery', 'registration', 'checked_in'],
    headings: ['Arrived', 'Guest', 'Invited by', 'Relationship', 'First visit', 'VIP', 'Invited · Pacific', 'Invitation delivery', 'Registration', 'Checked in · Pacific']
  }
};

function cell_(row, field) {
  if (field === ARRIVED) return row.attendance === 'Checked in';
  const text = String(row[field] == null ? '' : row[field]);
  return /^[=+@\-\t\r]/.test(text) ? "'" + text : text;
}

function doPost(e) {
  const reply = ok => ContentService.createTextOutput(JSON.stringify({ok: ok}))
    .setMimeType(ContentService.MimeType.JSON);
  const lock = LockService.getScriptLock();
  try {
    const request = JSON.parse(e.postData.contents);
    if (typeof request.token !== 'string' || !/^v1\.\d{10}\.[A-Za-z0-9_-]{43}$/.test(request.token)) return reply(false);
    if (!lock.tryLock(8000)) return reply(false);
    const response = UrlFetchApp.fetch('https://lvz.app/api/concert/sheet-snapshot', {
      method: 'post',
      headers: {Authorization: 'Bearer ' + request.token},
      followRedirects: false,
      muteHttpExceptions: true
    });
    if (response.getResponseCode() !== 200) return reply(false);
    const snapshot = JSON.parse(response.getContentText());
    if (typeof snapshot.sheetId !== 'string') return reply(false);
    const book = SpreadsheetApp.openById(snapshot.sheetId);
    PropertiesService.getScriptProperties().setProperty('sheetId', snapshot.sheetId);

    const sheets = {};
    for (const name of Object.keys(TABS)) {
      const tab = TABS[name];
      const sheet = book.getSheetByName(name);
      if (!sheet || !Array.isArray(snapshot[tab.key])) return reply(false);
      const headings = sheet.getRange(4, 1, 1, tab.headings.length).getDisplayValues()[0];
      if (headings.join('|') !== tab.headings.join('|')) return reply(false);
      sheets[name] = sheet;
    }

    const stamp = new Date();
    for (const name of Object.keys(TABS)) {
      const tab = TABS[name];
      const sheet = sheets[name];
      const width = tab.fields.length;
      const rows = snapshot[tab.key];
      const values = rows.map(row => tab.fields.map(field => cell_(row, field)));
      const lastRow = Math.max(sheet.getLastRow(), 4 + values.length);
      if (lastRow > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), lastRow - sheet.getMaxRows());
      const filled = values.length;
      while (values.length < lastRow - 4) values.push(new Array(width).fill(''));
      if (filled) sheet.getRange(5, 1, filled, 1).insertCheckboxes();
      if (values.length > filled) sheet.getRange(5 + filled, 1, values.length - filled, 1).removeCheckboxes();
      if (values.length) sheet.getRange(5, 1, values.length, width).setValues(values);
      sheet.getRange(2, 6).setValue(stamp).setNumberFormat('mmm d, h:mm AM/PM');
    }
    const feedbackSheet = book.getSheetByName('Feedback');
    if (feedbackSheet && Array.isArray(snapshot.feedback)) {
      const fields = ['name', 'rating', 'highlight', 'comment', 'future_updates', 'email', 'submitted'];
      const values = snapshot.feedback.map(row => fields.map(field => cell_(row, field)));
      const lastRow = Math.max(feedbackSheet.getLastRow(), 4 + values.length);
      if (lastRow > feedbackSheet.getMaxRows()) feedbackSheet.insertRowsAfter(feedbackSheet.getMaxRows(), lastRow - feedbackSheet.getMaxRows());
      while (values.length < lastRow - 4) values.push(new Array(fields.length).fill(''));
      if (values.length) feedbackSheet.getRange(5, 1, values.length, fields.length).setValues(values);
      feedbackSheet.getRange(2, 6).setValue(stamp).setNumberFormat('mmm d, h:mm AM/PM');
    }
    const overview = book.getSheetByName('Overview');
    if (overview) overview.getRange('F2').setValue(stamp).setNumberFormat('mmm d, h:mm AM/PM');
    SpreadsheetApp.flush();
    return reply(true);
  } catch (_) {
    return reply(false);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

// Daily summary email to the script owner at 8 PM Pacific until the day after the concert.
// Run installDailySummary once from the editor to create the trigger.
const CONCERT_START = new Date('2026-12-06T16:30:00-08:00');
const SUMMARY_END = new Date('2026-12-07T21:00:00-08:00');

function installDailySummary() {
  removeDailySummary_();
  ScriptApp.newTrigger('dailySummary').timeBased().atHour(20).nearMinute(0).everyDays(1)
    .inTimezone('America/Los_Angeles').create();
}

function removeDailySummary_() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'dailySummary')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

function rows_(sheet, width) {
  const count = sheet.getLastRow() - 4;
  if (count < 1) return [];
  return sheet.getRange(5, 1, count, width).getValues().filter(row => row[1] !== '');
}

function esc_(value) {
  return String(value).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
}

function dailySummary() {
  if (new Date() > SUMMARY_END) { removeDailySummary_(); return; }
  const id = PropertiesService.getScriptProperties().getProperty('sheetId');
  if (!id) return;
  const book = SpreadsheetApp.openById(id);
  const people = rows_(book.getSheetByName('Attendance'), 10);
  const invites = rows_(book.getSheetByName('Invitations'), 10);
  const since = new Date(Date.now() - 24 * 3600 * 1000);
  const fresh = people.filter(r => r[8] instanceof Date && r[8] >= since);
  const freshInvites = invites.filter(r => r[6] instanceof Date && r[6] >= since);
  const count = (list, index, value) => list.filter(r => r[index] === value).length;
  const members = count(people, 2, 'Member'), guests = count(people, 2, 'Guest');
  const vips = people.filter(r => r[3] !== '').length, arrived = people.filter(r => r[0] === true).length;
  const awaiting = count(invites, 8, 'Not registered');
  const ymd = d => new Date(Utilities.formatDate(d, 'America/Los_Angeles', 'yyyy-MM-dd') + 'T00:00:00Z');
  const days = Math.max(0, Math.round((ymd(CONCERT_START) - ymd(new Date())) / 86400000));
  const when = days > 1 ? days + ' days to go' : days === 1 ? 'tomorrow' : 'concert day';

  const cell = 'padding:6px 10px;border-bottom:1px solid #E1E6EE;font:14px Arial';
  const head = 'padding:6px 10px;background:#0B285E;color:#fff;font:bold 13px Arial;text-align:left';
  const table = (titles, list) => list.length
    ? '<table style="border-collapse:collapse;width:100%;margin:6px 0 18px">' +
      '<tr>' + titles.map(t => '<th style="' + head + '">' + t + '</th>').join('') + '</tr>' +
      list.map(r => '<tr>' + r.map(v => '<td style="' + cell + '">' + esc_(v) + '</td>').join('') + '</tr>').join('') +
      '</table>'
    : '<p style="font:14px Arial;color:#6B7280;margin:6px 0 18px">None in the last 24 hours.</p>';
  const tile = (label, value, color) => '<td style="padding:10px;text-align:center;background:#FCF9ED;border-top:3px solid #C61451">' +
    '<div style="font:bold 11px Arial;color:#6B7280">' + label + '</div>' +
    '<div style="font:bold 26px Arial;color:' + color + '">' + value + '</div></td>';

  const html = '<div style="max-width:680px">' +
    '<div style="background:#0B285E;color:#fff;padding:14px 16px;font:bold 18px Arial">The Words of Mother\u2019s Love \u00b7 daily update</div>' +
    '<p style="font:14px Arial;color:#1F2937">' + when + ' \u00b7 Sunday, December 6 at 4:30 PM</p>' +
    '<table style="border-collapse:separate;border-spacing:4px;width:100%"><tr>' +
    tile('Registered', people.length, '#0B285E') + tile('Members', members, '#0B285E') + tile('Guests', guests, '#C61451') +
    tile('VIPs', vips, '#D9A521') + tile('Awaiting RSVP', awaiting, '#0B285E') + (arrived ? tile('Arrived', arrived, '#2E7D4F') : '') +
    '</tr></table>' +
    '<h3 style="font:bold 15px Arial;color:#0B285E;margin:18px 0 0">New registrations (' + fresh.length + ')</h3>' +
    table(['Name', 'Member or guest', 'Invited by', 'Group leader'], fresh.map(r => [r[1], r[2] + (r[3] ? ' \u2605' : ''), r[5], r[6]])) +
    '<h3 style="font:bold 15px Arial;color:#0B285E;margin:0">New invitations (' + freshInvites.length + ')</h3>' +
    table(['Guest', 'Invited by', 'Delivery'], freshInvites.map(r => [r[1], r[2], r[7]])) +
    '<p><a href="' + book.getUrl() + '" style="font:bold 14px Arial;color:#C61451">Open the concert sheet</a></p></div>';

  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    subject: 'Concert update: ' + fresh.length + ' new today \u00b7 ' + people.length + ' registered \u00b7 ' + when,
    htmlBody: html,
    name: 'LV Zion concert sheet'
  });
}
