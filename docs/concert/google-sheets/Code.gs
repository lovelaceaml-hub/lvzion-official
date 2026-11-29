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
