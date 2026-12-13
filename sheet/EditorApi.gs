/**
 * DRAGON'S FAVOR — the link between the Unmaking Editor (web page) and this sheet.
 * Its own file (EditorApi.gs) next to Code.gs. Deploy once: Deploy → New deployment → Web app →
 * Execute as: Me, Who has access: Anyone. Unmaking menu → Editor link and key shows what to paste into the editor.
 * Only someone with both the link and the key can read or change the sheet through it.
 *
 * GET  ?key=K  → every content tab (headers + rows as displayed)
 * GET  ?key=K&runs=1 → the Runs tab (run stats sent by the game), for the editor's Run stats page
 * POST {key, edits:[{tab, row, match:{column, value}, values:{header: text}, status}]}
 * POST {runReport:{...}, token}  (no key) → one row added to the Runs tab. This is all the game can do here: it can't
 *      read or change anything, and the content tabs can't be reached this way.
 *      row 0 = a new row at the bottom. match makes sure the row still holds the same thing (rows move when
 *      someone sorts or inserts); if not, the row is found by match. Saving marks the row Update
 *      (Idea and Delete rows keep theirs) unless a status is given.
 */

var EDITOR_TABS = ['Skills', 'Characters', 'Character components', 'Created skills', 'Rites', 'Adversaries', 'Sanctuary', 'Rules'];

function editorKey_() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('EDITOR_KEY');
  if (!key) { key = Utilities.getUuid().replace(/-/g, '').slice(0, 12); props.setProperty('EDITOR_KEY', key); }
  return key;
}

function showEditorLink() {
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (err) { url = ''; }
  var html = HtmlService.createHtmlOutput(
    '<div style="font:14px Arial;line-height:1.5">' +
    '<b>Link</b> (Deploy → Manage deployments → the web app URL, ending in /exec):<br>' +
    '<input style="width:100%" readonly onclick="this.select()" value="' + url + '"><br><br>' +
    '<b>Key</b>:<br><input style="width:100%;font-size:18px" readonly onclick="this.select()" value="' + editorKey_() + '">' +
    '<p style="color:#666">Paste both into the Unmaking Editor (the ⚙ button). Keep the key private: with it and the link, ' +
    'anyone could change this sheet.</p></div>').setWidth(460).setHeight(260);
  SpreadsheetApp.getUi().showModalDialog(html, 'Unmaking Editor link');
}

function resetEditorKey() { PropertiesService.getScriptProperties().deleteProperty('EDITOR_KEY'); showEditorLink(); }

function out_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function tab_(sheet) {
  var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return { headers: [], rows: [] };
  var values = sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    if (values[i].join('') === '') continue;
    rows.push({ row: i + 1, cells: values[i] });
  }
  return { headers: values[0], rows: rows };
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (String(p.key || '') !== editorKey_()) return out_({ ok: false, error: 'That key is wrong. Unmaking menu → Editor link and key shows the right one.' });
  var ss = ss_();
  if (p.runs) { var rs = ss.getSheetByName(RUNS_TAB); return out_({ ok: true, runs: rs ? tab_(rs) : { headers: [], rows: [] }, at: new Date().toISOString() }); }
  var tabs = {};
  EDITOR_TABS.forEach(function (name) { var sh = ss.getSheetByName(name); if (sh) tabs[name] = tab_(sh); });
  return out_({ ok: true, tabs: tabs, sheet: ss.getName(), at: new Date().toISOString() });
}

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'Could not read what the editor sent.' }); }
  if (body && body.runReport) return addRun_(body);   // (from the game: no key needed, and it can only add a row to Runs)
  if (String(body.key || '') !== editorKey_()) return out_({ ok: false, error: 'That key is wrong.' });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = ss_();
    var results = [];
    (body.edits || []).forEach(function (edit) {
      try { results.push(apply_(ss, edit)); }
      catch (err) { results.push({ ok: false, tab: edit.tab, row: edit.row, ref: edit.ref, error: String(err.message || err) }); }
    });
    SpreadsheetApp.flush();
    return out_({ ok: true, results: results });
  } finally { lock.releaseLock(); }
}

function apply_(ss, edit) {
  if (EDITOR_TABS.indexOf(edit.tab) < 0) throw new Error('The editor can only change ' + EDITOR_TABS.join(', ') + '.');
  var sh = ss.getSheetByName(edit.tab);
  if (!sh) throw new Error('There is no ' + edit.tab + ' tab.');
  var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
  var col = {};
  headers.forEach(function (h, i) { if (h !== '' && !(h in col)) col[h] = i + 1; });
  var row = Number(edit.row) || 0;
  var m = edit.match;
  if (row > 0 && m && m.column && col[m.column]) {
    var here = String(sh.getRange(row, col[m.column]).getDisplayValue()).trim();
    if (here !== String(m.value).trim()) {
      row = 0;
      var vals = sh.getRange(1, col[m.column], sh.getLastRow(), 1).getDisplayValues();
      for (var i = 1; i < vals.length; i++) if (String(vals[i][0]).trim() === String(m.value).trim()) { row = i + 1; break; }
      if (!row) throw new Error('Couldn\'t find "' + m.value + '" on ' + edit.tab + ' any more (renamed or deleted in the sheet?). Reload and try again.');
    }
  }
  var isNew = row === 0;
  if (isNew) row = sh.getLastRow() + 1;
  var values = edit.values || {};
  Object.keys(values).forEach(function (h) {
    if (!col[h]) return;
    var v = values[h] == null ? '' : String(values[h]);
    var cell = sh.getRange(row, col[h]);
    if (/^-?\d+(\.\d+)?$/.test(v)) cell.setValue(Number(v));
    else { cell.setNumberFormat('@'); cell.setValue(v); }
  });
  if (col['Status']) {
    var st = sh.getRange(row, col['Status']);
    var cur = String(st.getValue());
    if (edit.status) st.setValue(edit.status);
    else if (isNew) st.setValue('Update');
    else if (cur !== 'Idea' && cur !== 'Delete') st.setValue('Update');
  }
  return { ok: true, tab: edit.tab, ref: edit.ref, row: row, cells: sh.getRange(row, 1, 1, sh.getLastColumn()).getDisplayValues()[0] };
}

// ---------------------------------------------------------------- run stats (sent by the game)
var RUNS_TAB = 'Runs';
var RUNS_TOKEN = 'dragons-favor-runs-v1';
var RUNS_COLS = ['Received', 'Version', 'Player', 'Character', 'Discipline', 'Discipline 2', 'Random', 'Peril', 'Won',
  'Stretch', 'Rounds', 'Unmade', 'Ended by', 'Minutes', 'Report'];

function addRun_(body) {
  if (body.token !== RUNS_TOKEN) return out_({ ok: false, error: 'ignored' });
  var r = body.runReport || {};
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = ss_();
    var sh = ss.getSheetByName(RUNS_TAB);
    if (!sh) { sh = ss.insertSheet(RUNS_TAB); sh.appendRow(RUNS_COLS); sh.setFrozenRows(1); }
    function s(v, n) { return v === undefined || v === null ? '' : String(v).slice(0, n || 200); }
    var json = JSON.stringify(r);
    if (json.length > 48000) json = json.slice(0, 48000);   // (a cell holds 50,000 characters)
    sh.appendRow([new Date(), s(r.version), s(r.player, 40), s(r.character), s(r.discipline), s(r.discipline_2), r.random_discipline ? 'yes' : '',
      Number(r.peril) || 0, r.won ? 'yes' : 'no', Number(r.stretch) || 0, Number(r.rounds) || 0, Number(r.unmade) || 0, s(r.ended_by), Number(r.minutes) || 0, json]);
    return out_({ ok: true });
  } finally { lock.releaseLock(); }
}
