// Google Apps Script for the church's duty Sheet, used from the Worship Duty switch on.
// Every hour it copies the schedule from lvz.app into the tab named in TAB. lvz.app is the master: nothing typed in
// that tab goes back, and it is overwritten on the next run. The other tabs are never touched.
// Setup: docs/worship-duty/SWITCH-RUNBOOK.md. The token is a script property (WORSHIP_SHEET_EXPORT_TOKEN), never text here.
const TAB = 'From lvz.app';
const FIXED = ['Date', 'Time', 'Service', 'Worship', 'Choir song'];

function cell_(value) {
  const text = String(value == null ? '' : value);
  return /^[=+@\-\t\r]/.test(text) ? "'" + text : text;
}

function copySchedule() {
  const token = PropertiesService.getScriptProperties().getProperty('WORSHIP_SHEET_EXPORT_TOKEN');
  if (!token) throw new Error('Add the token in Project Settings, Script properties.');
  const response = UrlFetchApp.fetch('https://lvz.app/api/worship-duty/sheet-export', {
    headers: {Authorization: 'Bearer ' + token}, followRedirects: false, muteHttpExceptions: true
  });
  // On any failure the last good copy stays, and Google emails the script owner about the failed run.
  if (response.getResponseCode() !== 200) throw new Error('lvz.app answered ' + response.getResponseCode() + '. The last copy was kept.');
  const data = JSON.parse(response.getContentText());
  if (!Array.isArray(data.duties) || !Array.isArray(data.rows) || !data.rows.length) throw new Error('No schedule came back. The last copy was kept.');
  const table = [FIXED.concat(data.duties)].concat(data.rows.map(row =>
    [row.date, row.time, row.service, row.worship, row.choirSong].concat(row.names))).map(row => row.map(cell_));
  const width = table[0].length;
  if (table.some(row => row.length !== width)) throw new Error('The schedule did not line up. The last copy was kept.');

  const book = SpreadsheetApp.getActive();
  const sheet = book.getSheetByName(TAB) || book.insertSheet(TAB);
  const height = table.length + 1;
  if (sheet.getMaxRows() < height) sheet.insertRowsAfter(sheet.getMaxRows(), height - sheet.getMaxRows());
  if (sheet.getMaxColumns() < width) sheet.insertColumnsAfter(sheet.getMaxColumns(), width - sheet.getMaxColumns());
  sheet.clearContents();
  sheet.getRange(1, 1).setValue('Copied from lvz.app ' + Utilities.formatDate(new Date(), 'America/Los_Angeles', 'MMM d, h:mm a') + '. Make changes in lvz.app.');
  sheet.getRange(2, 1, table.length, width).setValues(table);
  sheet.setFrozenRows(2);
}

// Run once from the editor. Running it again replaces the timer instead of adding a second one.
function installHourlyCopy() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'copySchedule').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('copySchedule').timeBased().everyHours(1).create();
  copySchedule();
}
