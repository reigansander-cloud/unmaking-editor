/**
 * DRAGON'S FAVOR — sheet script (Extensions → Apps Script → Code.gs).
 *
 * Adds an "Unmaking" menu:
 *   • Set up for the editor  — gives every content tab a Status column (Good / Update / Delete / Idea),
 *                               a Status dropdown, and gives Skills an Art column (picture number) so pictures
 *                               stay with their Skill even if rows are inserted or sorted.
 *   • Editor link and key     — the two things to paste into the Unmaking Editor (see EditorApi.gs).
 *   • Mark all rows on this tab Good
 * Editing a row by hand marks it Update (Idea and Delete rows keep their status), like the Glimpses sheet.
 */

var CONTENT_TABS = ['Skills', 'Characters', 'Character components', 'Created skills', 'Rites', 'Adversaries', 'Sanctuary', 'Rules'];
var STATUSES = ['Good', 'Update', 'Delete', 'Idea'];

// The sheet this script serves. Bound scripts use the open sheet; a standalone copy uses this ID.
var SHEET_ID = '1W_7__md1kC2KcHKbiwL2nfCqQpel9NyKeFhKnBBVd8Q';
function ss_() { var s = null; try { s = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {} return s || SpreadsheetApp.openById(SHEET_ID); }

/** Edit and open triggers that work whether or not the script is bound to the sheet. Safe to run twice. */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (['onEdit', 'onOpen'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('onEdit').forSpreadsheet(SHEET_ID).onEdit().create();
  ScriptApp.newTrigger('onOpen').forSpreadsheet(SHEET_ID).onOpen().create();
}

var SNAPSHOT_URL = 'https://reigansander-cloud.github.io/unmaking-editor/editor_data.js';

/**
 * Fills a new, empty sheet with the game's content: every tab, every row, with Status and Art columns.
 * Reads the snapshot published with the editor (editor_data.js). Run it once from the script editor.
 * It refuses to touch a tab that already has rows, so it can't overwrite edits.
 */
function importContentFromSite() {
  var js = UrlFetchApp.fetch(SNAPSHOT_URL + '?v=' + Date.now()).getContentText();
  var start = js.indexOf('window.UNMAKING_SNAPSHOT = ') + 'window.UNMAKING_SNAPSHOT = '.length;
  var end = js.indexOf(';\nwindow.UNMAKING_EFFECTS');
  var data = JSON.parse(js.slice(start, end));
  var ss = ss_();
  var made = [];
  CONTENT_TABS.forEach(function (name, ti) {
    var rows = data[name] || [];
    var sh = ss.getSheetByName(name);
    if (!sh) {
      // reuse the blank first sheet for the first tab
      var first = ss.getSheets()[0];
      if (ti === 0 && first.getLastRow() === 0) { sh = first; sh.setName(name); }
      else sh = ss.insertSheet(name);
    }
    if (sh.getLastRow() > 1) { made.push(name + ': already has rows, left alone'); return; }
    var headers = [];
    rows.forEach(function (r) { Object.keys(r).forEach(function (k) { if (k !== '_row' && headers.indexOf(k) < 0) headers.push(k); }); });
    if (name === 'Skills' && headers.indexOf('Art') < 0) headers.splice(headers.indexOf('ID') + 1, 0, 'Art');
    if (headers.indexOf('Status') < 0) headers.push('Status');
    var values = [headers];
    rows.forEach(function (r, i) {
      values.push(headers.map(function (h) {
        if (h === 'Art' && !r.Art) return i + 1;
        if (h === 'Status' && !r.Status) return 'Good';
        var v = r[h] == null ? '' : String(r[h]);
        return v;
      }));
    });
    var rg = sh.getRange(1, 1, values.length, headers.length);
    rg.setNumberFormat('@');
    rg.setValues(values);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#2a1d17').setFontColor('#e6c48a');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, Math.max(1, values.length - 1), headers.length).setVerticalAlignment('top').setWrap(true);
    made.push(name + ': ' + (values.length - 1) + ' rows');
  });
  SpreadsheetApp.flush();
  setUpForEditorQuiet_();
  try { installTriggers(); made.push('triggers installed'); } catch (e) { made.push('triggers: ' + e.message); }
  Logger.log(made.join('\n'));
  return made.join('\n');
}

/** setUpForEditor without the alert (used after the import). */
function setUpForEditorQuiet_() {
  var ss = ss_();
  CONTENT_TABS.forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return;
    var col = headerMap_(sh);
    if (!col['Status']) return;
    var rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUSES.concat(['Converted', 'Review', 'New']), true).setAllowInvalid(true).build();
    sh.getRange(2, col['Status'], Math.max(sh.getMaxRows() - 1, 1), 1).setDataValidation(rule);
  });
}

/** Writes the editor key to the execution log (View → Logs). */
function logEditorKey() { Logger.log('Editor key: ' + editorKey_()); }

function onOpen() {
  try { SpreadsheetApp.getUi(); } catch (e) { return; }
  SpreadsheetApp.getUi().createMenu('Unmaking')
    .addItem('Set up for the editor', 'setUpForEditor')
    .addItem('Editor link and key', 'showEditorLink')
    .addSeparator()
    .addItem('Mark all rows on this tab Good', 'markTabGood')
    .addItem('Remove Delete rows (every tab)', 'removeDeleteRows')
    .addItem('Add the Clarification column', 'addClarificationColumn')
    .addItem('Change the editor key', 'resetEditorKey')
    .addToUi();
}

function headerMap_(sh) {
  var lastCol = Math.max(1, sh.getLastColumn());
  var h = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var m = {};
  h.forEach(function (x, i) { if (x !== '' && !(x in m)) m[x] = i + 1; });
  return m;
}

function setUpForEditor() {
  var ss = ss_();
  var done = [];
  CONTENT_TABS.forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return;
    var col = headerMap_(sh);
    var rows = Math.max(sh.getLastRow() - 1, 0);
    if (!col['Status']) {
      sh.insertColumnAfter(sh.getLastColumn());
      var c = sh.getLastColumn() + 0;
      c = sh.getLastColumn();
      sh.getRange(1, c).setValue('Status').setFontWeight('bold');
      if (rows > 0) sh.getRange(2, c, rows, 1).setValue('Good');
      col = headerMap_(sh);
      done.push(name + ': Status column');
    }
    var rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUSES.concat(['Converted', 'Review', 'New']), true).setAllowInvalid(true).build();
    sh.getRange(2, col['Status'], Math.max(sh.getMaxRows() - 1, 1), 1).setDataValidation(rule);
    if (name === 'Skills' && !col['Art']) {
      sh.insertColumnAfter(col['ID'] || 1);
      var a = (col['ID'] || 1) + 1;
      sh.getRange(1, a).setValue('Art').setFontWeight('bold');
      if (rows > 0) {
        var nums = [];
        for (var i = 0; i < rows; i++) nums.push([i + 1]);
        sh.getRange(2, a, rows, 1).setValues(nums);
      }
      sh.setColumnWidth(a, 50);
      done.push('Skills: Art column (pictures 1–' + rows + ')');
    }
    sh.setFrozenRows(1);
  });
  SpreadsheetApp.getUi().alert('Ready for the editor.\n\n' + (done.length ? done.join('\n') : 'Everything was already set up.') +
    '\n\nNext: Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone), then Unmaking → Editor link and key.');
}

/** Hand edits mark the row Update (except Idea / Delete rows, and edits to the Status column itself). */
function onEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet();
  if (CONTENT_TABS.indexOf(sh.getName()) < 0 || e.range.getRow() < 2) return;
  var col = headerMap_(sh);
  if (!col['Status'] || e.range.getColumn() === col['Status']) return;
  for (var r = e.range.getRow(); r < e.range.getRow() + e.range.getNumRows(); r++) {
    var st = sh.getRange(r, col['Status']);
    var v = String(st.getValue());
    if (v !== 'Idea' && v !== 'Delete') st.setValue('Update');
  }
}

function markTabGood() {
  var sh = SpreadsheetApp.getActiveSheet();
  var col = headerMap_(sh);
  if (!col['Status'] || sh.getLastRow() < 2) return;
  var rg = sh.getRange(2, col['Status'], sh.getLastRow() - 1, 1);
  var v = rg.getValues().map(function (r) { return [r[0] === 'Delete' || r[0] === 'Idea' ? r[0] : 'Good']; });
  rg.setValues(v);
}

/** Removes every row marked Delete, on every content tab (bottom up, so the rows above keep their place). */
function removeDeleteRows() {
  var ss = ss_(), gone = [];
  CONTENT_TABS.forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) return;
    var col = headerMap_(sh);
    if (!col['Status']) return;
    var st = sh.getRange(2, col['Status'], sh.getLastRow() - 1, 1).getValues();
    var n = 0;
    for (var i = st.length - 1; i >= 0; i--) if (String(st[i][0]).trim() === 'Delete') { sh.deleteRow(i + 2); n++; }
    if (n) gone.push(name + ': ' + n);
  });
  var msg = gone.length ? 'Removed ' + gone.join(', ') : 'No rows were marked Delete.';
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) {}
  return msg;
}

/** Gives every content tab a "Clarification" column (at the end), where the editor saves your own notes on how a row
 *  should work. Safe to run twice. */
function addClarificationColumn() {
  var ss = ss_(), added = [];
  CONTENT_TABS.forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh || sh.getLastColumn() < 1) return;
    if (headerMap_(sh)['Clarification']) return;
    sh.getRange(1, sh.getLastColumn() + 1).setValue('Clarification');
    added.push(name);
  });
  var msg = added.length ? 'Clarification column added to ' + added.join(', ') : 'Every tab already has a Clarification column.';
  Logger.log(msg);
  return msg;
}
