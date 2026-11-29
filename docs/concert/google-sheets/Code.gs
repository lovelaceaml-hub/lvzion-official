// Google Apps Script web app for the organizer's private concert spreadsheet.
// Each notification fetches the current committed workbook from LV Zion and
// rewrites the Attendance and Invitations tabs (headings on row 4, data from row 5).
// Row 3 holds the sheet's own COUNTIF totals; the script only stamps E3 with the sync time.
const TABS = {
  Attendance: {
    key: 'attendees',
    fields: ['attendee', 'type', 'party', 'invited_by', 'group_leader', 'invitation', 'registered', 'attendance', 'checked_in'],
    headings: ['Attendee', 'Member or guest', 'Party', 'Invited by', 'Group leader', 'Invitation', 'Registered · Pacific', 'Attendance', 'Checked in · Pacific']
  },
  Invitations: {
    key: 'invitations',
    fields: ['guest', 'invited_by', 'relationship', 'first_visit', 'vip', 'created', 'delivery', 'registration', 'attendance', 'checked_in'],
    headings: ['Guest', 'Invited by', 'Relationship', 'First visit', 'VIP', 'Invited · Pacific', 'Invitation delivery', 'Registration', 'Attendance', 'Checked in · Pacific']
  }
};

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
      const values = rows.map(row => tab.fields.map(field => {
        const text = String(row[field] == null ? '' : row[field]);
        return /^[=+@\-\t\r]/.test(text) ? "'" + text : text;
      }));
      const lastRow = Math.max(sheet.getLastRow(), 4 + values.length);
      if (lastRow > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), lastRow - sheet.getMaxRows());
      while (values.length < lastRow - 4) values.push(new Array(width).fill(''));
      if (values.length) sheet.getRange(5, 1, values.length, width).setValues(values);

      sheet.getRange(3, 5).setValue(stamp).setNumberFormat('mmm d, yyyy h:mm AM/PM');
    }
    SpreadsheetApp.flush();
    return reply(true);
  } catch (_) {
    return reply(false);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
