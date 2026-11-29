/**
 * THE LONG UNMAKING — sheet script (Extensions → Apps Script → Code.gs).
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

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Unmaking')
    .addItem('Set up for the editor', 'setUpForEditor')
    .addItem('Editor link and key', 'showEditorLink')
    .addSeparator()
    .addItem('Mark all rows on this tab Good', 'markTabGood')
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
  var ss = SpreadsheetApp.getActiveSpreadsheet();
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
