// Dragon's Favor — content editor. Reads and writes the Google Sheet through its EditorApi web app (like the
// Glimpses editor). Without a link it browses the built-in snapshot and keeps edits in this browser.
'use strict';

const $ = s => document.querySelector(s);
const STORE = 'unmaking-editor-v1';

// ----- what each tab is -----------------------------------------------------------------------------------
const TABS = {
  'Skills': { label: 'Skills', id: 'ID', title: 'Name', kind: 'skill' },
  'Created skills': { label: 'Created', id: 'Name', title: 'Name', kind: 'created' },
  'Character components': { label: 'Components', id: 'Name', title: 'Name', kind: 'component' },
  'Characters': { label: 'Characters', id: 'Name', title: 'Name', kind: 'character' },
  'Adversaries': { label: 'Adversaries', id: 'ID', title: 'Name', kind: 'enemy' },
  'Rites': { label: 'Rites', id: 'Name', title: 'Name', kind: 'rite' },
  'Sanctuary': { label: 'Sanctuary', id: 'Name', title: 'Name', kind: 'sanct' },
  'Rules': { label: 'Rules', id: 'Topic', title: 'Topic', kind: 'rule' },
};
const STATUS_COLOR = { Good: 'var(--s-good)', Update: 'var(--s-update)', Delete: 'var(--s-delete)', Idea: 'var(--s-idea)', Review: 'var(--s-review)', New: 'var(--s-new)', Converted: 'var(--s-good)' };
const FAMILY_PREFIX = { Inspiration: 'IN', Ingenuity: 'IG', Sorrow: 'SO', Prophecy: 'PR', Transcendence: 'TR', New: 'NW' };
const CHAR_FILE = n => 'char_' + n.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').replace(/^the_fading$/, 'fading');

const S = {
  url: '', key: '', local: false,
  data: null,          // { tabs: { name: { headers, rows: [{row, cells}] } }, sheet }
  tab: 'Skills', ref: null, filter: '', chips: {},
  drafts: {},          // ref -> { tab, row, match, values: {header: value} }
  saving: false, loadedAt: null,
};
let _zoom = 0.7, _saveTimer = null;

// ----- storage --------------------------------------------------------------------------------------------
function loadStore() {
  try {
    const st = JSON.parse(localStorage.getItem(STORE) || '{}');
    S.url = st.url || (window.SHEET_LINK && window.SHEET_LINK.url) || '';
    S.key = st.key || (window.SHEET_LINK && window.SHEET_LINK.key) || '';
    S.local = !!st.local;
    S.drafts = st.drafts || {};
    S.tab = st.tab && TABS[st.tab] ? st.tab : 'Skills';
    if (st.data) S.data = st.data;
  } catch (e) { /* first visit */ }
}
function saveStore() {
  localStorage.setItem(STORE, JSON.stringify({ url: S.url, key: S.key, local: S.local, drafts: S.drafts, tab: S.tab, data: S.local ? null : S.data }));
}

// ----- data ------------------------------------------------------------------------------------------------
function snapshotData() {
  const snap = window.UNMAKING_SNAPSHOT || {};
  const tabs = {};
  Object.keys(TABS).forEach(name => {
    const rows = snap[name] || [];
    const headers = [];
    rows.forEach(r => Object.keys(r).forEach(k => { if (k !== '_row' && !headers.includes(k)) headers.push(k); }));
    if (name === 'Skills' && !headers.includes('Art')) headers.splice(1, 0, 'Art');
    if (!headers.includes('Status')) headers.push('Status');
    tabs[name] = {
      headers,
      rows: rows.map((r, i) => ({ row: r._row || i + 2, cells: headers.map(h => h === 'Art' && name === 'Skills' && !r.Art ? String(i + 1) : h === 'Status' && !r.Status ? 'Good' : String(r[h] ?? '')) })),
    };
  });
  return { tabs, sheet: 'built-in snapshot' };
}
function tabData(tab) { return S.data && S.data.tabs[tab] ? S.data.tabs[tab] : { headers: [], rows: [] }; }
function H(tab, name) { const hs = tabData(tab).headers; const i = hs.indexOf(name); return i; }
function refOf(tab, row) { return tab + '#' + row; }
function records(tab) {
  const t = tabData(tab), out = [];
  t.rows.forEach(r => {
    const ref = refOf(tab, r.row);
    const base = {}; t.headers.forEach((h, i) => { if (h) base[h] = r.cells[i] ?? ''; });
    out.push(makeRec(tab, ref, r.row, base));
  });
  Object.entries(S.drafts).forEach(([ref, d]) => { if (d.tab === tab && d.row === 0) out.push(makeRec(tab, ref, 0, {})); });
  return out;
}
function makeRec(tab, ref, row, base) {
  const d = S.drafts[ref];
  const cur = Object.assign({}, base, d ? d.values : {});
  return { tab, ref, row, base, cur, dirty: !!(d && Object.keys(d.values).some(k => String(d.values[k]) !== String(base[k] ?? ''))) };
}
function record(ref) { const tab = ref.split('#')[0]; return records(tab).find(r => r.ref === ref) || null; }
function val(rec, h) { return String(rec.cur[h] ?? ''); }
function setVal(ref, h, v) {
  const rec = record(ref); if (!rec) return;
  const cfg = TABS[rec.tab];
  if (!S.drafts[ref]) S.drafts[ref] = { tab: rec.tab, row: rec.row, match: rec.row ? { column: cfg.id, value: rec.base[cfg.id] ?? '' } : null, values: {} };
  S.drafts[ref].values[h] = v;
  saveStore();
  updateHud(); refreshListItem(ref); renderPreview();
  const f = document.querySelector(`[data-ref="${CSS.escape(ref)}"][data-h="${CSS.escape(h)}"]`) || document.querySelector(`[data-h="${CSS.escape(h)}"]`);
  if (f) f.closest('.f')?.classList.toggle('changed', String(v) !== String(rec.base[h] ?? ''));
  if (!S.local) scheduleAutoSave();
}
function dirtyRefs() { return Object.keys(S.drafts).filter(ref => { const r = record(ref); return r && r.dirty; }); }

// ----- talking to the sheet --------------------------------------------------------------------------------
async function api(method, body) {
  if (method === 'GET') {
    const r = await fetch(S.url + '?key=' + encodeURIComponent(S.key), { cache: 'no-store' });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'The sheet refused.');
    return j;
  }
  // text/plain keeps the request "simple" so Apps Script needs no CORS preflight
  const r = await fetch(S.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ key: S.key }, body)) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'The sheet refused.');
  return j;
}
async function reload(quiet) {
  if (S.local || !S.url) { S.data = snapshotData(); renderAll(); setConn('local', 'Browsing the snapshot (not linked)'); return; }
  setConn('busy', 'Loading…');
  try {
    const j = await api('GET');
    S.data = { tabs: j.tabs, sheet: j.sheet }; S.loadedAt = j.at;
    rebindDrafts(); saveStore(); renderAll();
    setConn('ok', 'Linked: ' + j.sheet);
    if (!quiet) toast('Loaded fresh from the sheet.');
  } catch (e) {
    setConn('bad', 'Can\'t reach the sheet');
    if (!S.data) S.data = snapshotData();
    renderAll();
    toast(/failed to fetch/i.test(e.message) ? 'Couldn\'t reach the sheet. Check the link (⚙).' : e.message, true);
  }
}
/** After the sheet changes under us, point drafts at the rows that still hold the same thing. */
function rebindDrafts() {
  Object.entries(S.drafts).forEach(([ref, d]) => {
    if (!d.row || !d.match) return;
    const t = tabData(d.tab), ci = t.headers.indexOf(d.match.column);
    const here = t.rows.find(r => r.row === d.row);
    if (here && String(here.cells[ci]) === String(d.match.value)) return;
    const found = t.rows.find(r => String(r.cells[ci]) === String(d.match.value));
    if (found) { delete S.drafts[ref]; d.row = found.row; S.drafts[refOf(d.tab, found.row)] = d; }
  });
}
function scheduleAutoSave() { clearTimeout(_saveTimer); _saveTimer = setTimeout(() => save(dirtyRefs(), true), 1300); }
async function save(refs, auto) {
  if (S.local) { toast('Not linked: your edits are kept in this browser. Link the sheet (⚙) to save them there.'); return; }
  if (!refs.length || S.saving) return;
  S.saving = true; updateHud(); setConn('busy', 'Saving…');
  const edits = refs.map(ref => {
    const d = S.drafts[ref], rec = record(ref);
    const values = {};
    Object.entries(d.values).forEach(([h, v]) => { if (String(v) !== String(rec.base[h] ?? '')) values[h] = v; });
    return { tab: d.tab, row: d.row, match: d.match, values, ref };
  });
  try {
    const j = await api('POST', { edits });
    let bad = 0;
    j.results.forEach(res => {
      if (!res.ok) { bad++; toast(res.error, true); return; }
      const t = tabData(res.tab);
      const existing = t.rows.find(r => r.row === res.row);
      if (existing) existing.cells = res.cells; else t.rows.push({ row: res.row, cells: res.cells });
      const wasRef = res.ref, newRef = refOf(res.tab, res.row);
      // Keep anything typed while this save was on its way: only the values the sheet now holds are done.
      const d = S.drafts[wasRef], sentVals = (edits.find(e => e.ref === wasRef) || {}).values || {};
      delete S.drafts[wasRef];
      if (d) {
        Object.keys(d.values).forEach(h => { if (h in sentVals && String(d.values[h]) === String(sentVals[h])) delete d.values[h]; });
        if (Object.keys(d.values).length) {
          const cfg = TABS[res.tab], ci = t.headers.indexOf(cfg.id);
          d.row = res.row; d.match = { column: cfg.id, value: ci >= 0 ? (res.cells[ci] ?? '') : '' };
          S.drafts[newRef] = d;
        }
      }
      if (S.ref === wasRef) S.ref = newRef;
    });
    saveStore();
    setConn('ok', 'Linked: ' + (S.data.sheet || 'sheet'));
    if (!auto && !bad) toast('Saved to the sheet. Those rows are marked Update.');
  } catch (e) {
    setConn('bad', 'Save failed'); toast(e.message, true);
  } finally {
    S.saving = false; renderList(); updateHud();
    // Rebuilding the form under someone's cursor throws them out of the field, so only refresh it when idle.
    if (typing()) refreshChangedMarks(); else renderForm();
    if (dirtyRefs().length) scheduleAutoSave();
  }
}
/** True while a field of the form has the keyboard. */
function typing() { const a = document.activeElement; return !!(a && a.closest && a.closest('#form') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); }
/** Re-mark which fields differ from the sheet, without rebuilding them. */
function refreshChangedMarks() {
  const rec = S.ref ? record(S.ref) : null; if (!rec) return;
  document.querySelectorAll('#form [data-h]').forEach(f => {
    const h = f.dataset.h;
    f.closest('.f')?.classList.toggle('changed', String(val(rec, h)) !== String(rec.base[h] ?? ''));
  });
}

// ----- chrome ----------------------------------------------------------------------------------------------
function setConn(kind, text) { const c = $('#conn'); c.className = kind; c.textContent = text; }
let _toastT;
function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = 'show' + (bad ? ' bad' : ''); clearTimeout(_toastT); _toastT = setTimeout(() => t.className = '', 3400); }
function updateHud() {
  const n = dirtyRefs().length, b = $('#saveAll');
  b.disabled = !n || S.saving || S.local;
  b.textContent = S.saving ? 'Saving…' : S.local ? (n ? `${n} kept in browser` : 'Not linked') : n ? `Save ${n} change${n > 1 ? 's' : ''}` : 'All saved ✓';
  renderTabs();
}
function renderAll() { renderTabs(); renderFilters(); renderList(); renderForm(); renderPreview(); updateHud(); }
function renderTabs() {
  const nav = $('#tabs'); nav.innerHTML = '';
  Object.entries(TABS).forEach(([name, cfg]) => {
    const b = document.createElement('button');
    if (name === S.tab) b.className = 'on';
    const dirty = Object.keys(S.drafts).some(ref => S.drafts[ref].tab === name && record(ref)?.dirty);
    b.innerHTML = `${cfg.label}<span class="count">${tabData(name).rows.length}</span>${dirty ? '<span class="dirty"></span>' : ''}`;
    b.onclick = () => { S.tab = name; S.ref = null; S.chips = {}; saveStore(); renderAll(); };
    nav.appendChild(b);
  });
}

// ----- catalogue -------------------------------------------------------------------------------------------
function chipDefs() {
  const recs = records(S.tab);
  const defs = [];
  const statuses = [...new Set(recs.map(r => val(r, 'Status')).filter(Boolean))];
  if (statuses.length) defs.push({ key: 'Status', values: statuses, color: v => STATUS_COLOR[v] });
  if (S.tab === 'Skills') {
    defs.push({ key: 'Source family', values: [...new Set(recs.map(r => val(r, 'Source family')).filter(Boolean))] });
    defs.push({ key: 'kw', label: 'Keyword', values: ['none', ...KEYWORDS.filter(k => recs.some(r => parseKeywords(val(r, 'Keyword')).includes(k)))], color: v => KW_COLOR[v] });
  }
  if (S.tab === 'Adversaries') defs.push({ key: 'Stretch', values: ['1', '2', '3'] });
  if (S.tab === 'Sanctuary') defs.push({ key: 'Type', values: ['Invocation', 'Service', 'Boon'] });
  return defs;
}
function renderFilters() {
  const box = $('#filters'); box.innerHTML = '';
  chipDefs().forEach(def => def.values.forEach(v => {
    const b = document.createElement('button');
    const on = S.chips[def.key] === v;
    b.className = 'chip' + (on ? ' on' : '');
    b.innerHTML = (def.color && def.color(v) ? `<span class="dot" style="background:${def.color(v)}"></span>` : '') + esc(v);
    b.title = (def.label || def.key) + ': ' + v;
    b.onclick = () => { if (on) delete S.chips[def.key]; else S.chips[def.key] = v; renderFilters(); renderList(); };
    box.appendChild(b);
  }));
}
function visibleRecords() {
  const q = S.filter.trim().toLowerCase();
  return records(S.tab).filter(r => {
    for (const [k, v] of Object.entries(S.chips)) {
      if (k === 'kw') { const ks = parseKeywords(val(r, 'Keyword')); if (v === 'none' ? ks.length : !ks.includes(v)) return false; }
      else if (val(r, k) !== v) return false;
    }
    if (!q) return true;
    return Object.values(r.cur).some(x => String(x).toLowerCase().includes(q));
  });
}
function itemTitle(r) { const cfg = TABS[r.tab]; return val(r, cfg.title) || val(r, cfg.id) || '(new)'; }
function itemSub(r) {
  switch (TABS[r.tab].kind) {
    case 'skill': return [val(r, 'ID'), val(r, 'Source family'), parseKeywords(val(r, 'Keyword')).join(', '), val(r, 'Dice slots').trim()].filter(Boolean).join(' · ');
    case 'enemy': return `Stretch ${val(r, 'Stretch')} · ${val(r, 'Dice requirements')} · ${val(r, 'Conviction')} Conviction`;
    case 'character': return `${val(r, 'Dice')} dice · ${val(r, 'Starting skills')} skills`;
    case 'sanct': return val(r, 'Type') + (val(r, 'Conviction cost') ? ` · ${val(r, 'Conviction cost')} Conviction` : '');
    case 'rule': return val(r, 'Proposed rule');
    default: return cleanText(val(r, 'Updated effect'), val(r, 'Name'));
  }
}
function thumbHtml(r) {
  const kind = TABS[r.tab].kind;
  if (kind === 'skill') {
    const k = parseKeywords(val(r, 'Keyword'))[0];
    return `<div class="thumb">${k ? `<div class="kwb" style="background:${KW_COLOR[k]}"></div>` : ''}<img src="art/skill_${String(artNo(r)).padStart(3, '0')}.webp" alt="" loading="lazy" onerror="this.remove()"></div>`;
  }
  if (kind === 'enemy') return `<div class="thumb"><img src="art/enemy_${String(enemyArt(r)).padStart(3, '0')}.webp" alt="" loading="lazy" onerror="this.remove()"></div>`;
  if (kind === 'character') return `<div class="thumb"><img src="art/${CHAR_FILE(val(r, 'Name'))}.webp" alt="" loading="lazy" onerror="this.remove()"></div>`;
  if (kind === 'sanct' || kind === 'rite') return `<div class="thumb"><img src="art/${iconFor(r)}.webp" alt="" loading="lazy" onerror="this.remove()"></div>`;
  return '';
}
function renderList() {
  const list = $('#list'); list.innerHTML = '';
  const recs = visibleRecords();
  if (!recs.length) { list.innerHTML = '<div class="empty">Nothing matches.</div>'; return; }
  const frag = document.createDocumentFragment();
  recs.forEach(r => frag.appendChild(listItem(r)));
  list.appendChild(frag);
}
function listItem(r) {
  const d = document.createElement('div');
  d.className = 'item' + (r.ref === S.ref ? ' on' : '');
  d.dataset.ref = r.ref;
  const st = val(r, 'Status');
  d.innerHTML = thumbHtml(r) + `<div class="txt"><div class="nm">${esc(itemTitle(r))}</div><div class="sub">${esc(itemSub(r))}</div></div>` +
    (r.dirty ? '<span class="unsaved" title="Not saved yet"></span>' : '') + (st ? `<span class="st" style="background:${STATUS_COLOR[st] || '#ccc'}">${esc(st)}</span>` : '');
  d.onclick = () => select(r.ref);
  return d;
}
function refreshListItem(ref) {
  const old = document.querySelector(`#list .item[data-ref="${CSS.escape(ref)}"]`);
  const r = record(ref);
  if (old && r) old.replaceWith(listItem(r));
}
function select(ref) {
  S.ref = ref;
  document.querySelectorAll('#list .item').forEach(x => x.classList.toggle('on', x.dataset.ref === ref));
  renderForm(); renderPreview();
}

// ----- new rows ----------------------------------------------------------------------------------------------
function nextId(family) {
  const pre = FAMILY_PREFIX[family] || 'NEW';
  const used = records('Skills').map(r => val(r, 'ID')).filter(x => x.startsWith(pre + '-') || x.startsWith('NEW-')).map(x => +x.replace(/\D/g, '') || 0);
  return (pre === 'IG' ? 'IN' : pre) + '-' + String(Math.max(0, ...used) + 1).padStart(3, '0');
}
function newItem() {
  const ref = S.tab + '#new' + Date.now();
  const cfg = TABS[S.tab];
  const values = { Status: 'Update' };
  if (S.tab === 'Skills') Object.assign(values, { ID: nextId('New'), Name: 'New Skill', 'Source family': 'New', 'Dice slots': '[Match] [Match]', 'Updated effect': 'Gain 2 Die', Sacrifice: '0', Art: String(firstFreeArt()) });
  else if (S.tab === 'Adversaries') Object.assign(values, { ID: 'E-' + String(records('Adversaries').length + 1).padStart(2, '0'), Name: 'New Adversary', Stretch: '1', Conviction: '3', 'Dice requirements': '1×2; 4×2', Source: 'New' });
  else values[cfg.title] = 'New ' + cfg.label.replace(/s$/, '');
  S.drafts[ref] = { tab: S.tab, row: 0, match: null, values };
  saveStore(); renderList(); select(ref); updateHud();
  if (!S.local) scheduleAutoSave();
}

// ----- forms -------------------------------------------------------------------------------------------------
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function fieldset(parent, legend) { const f = el('fieldset'); f.appendChild(el('legend', null, esc(legend))); parent.appendChild(f); return f; }
function field(rec, h, label, opt = {}) {
  const box = el('div', 'f' + (String(val(rec, h)) !== String(rec.base[h] ?? '') && rec.row ? ' changed' : ''));
  box.appendChild(el('label', null, esc(label || h)));
  let input;
  if (opt.options) {
    input = el('select');
    const opts = [...opt.options]; if (val(rec, h) && !opts.includes(val(rec, h))) opts.unshift(val(rec, h));
    opts.forEach(o => { const op = el('option', null, esc(o)); op.value = o; if (o === val(rec, h)) op.selected = true; input.appendChild(op); });
    input.onchange = () => setVal(rec.ref, h, input.value);
  } else if (opt.long) {
    input = el('textarea'); input.value = val(rec, h); input.rows = opt.rows || 3;
    input.oninput = () => setVal(rec.ref, h, input.value);
  } else {
    input = el('input'); input.type = opt.number ? 'number' : 'text'; input.value = val(rec, h);
    if (opt.number) input.min = 0;
    input.oninput = () => setVal(rec.ref, h, input.value);
  }
  input.dataset.h = h; input.dataset.ref = rec.ref;
  box.appendChild(input);
  if (opt.hint) box.appendChild(el('div', 'hint', opt.hint));
  return box;
}
function statusField(rec) {
  const box = el('div', 'f');
  box.appendChild(el('label', null, 'Status'));
  const pick = el('div', 'status-pick');
  const cur = val(rec, 'Status');
  ['Good', 'Update', 'Delete', 'Idea', ...(['Review', 'New', 'Converted'].includes(cur) ? [cur] : [])].forEach(s => {
    const b = el('button', s === cur ? 'on' : '', esc(s));
    if (s === cur) b.style.background = STATUS_COLOR[s];
    b.title = { Good: 'In the game as written', Update: 'Changed: needs implementing in the game', Delete: 'Leave it out of the game', Idea: 'Not in the game yet' }[s] || '';
    b.onclick = () => { setVal(rec.ref, 'Status', s); renderForm(); };
    pick.appendChild(b);
  });
  box.appendChild(pick);
  return box;
}
function keywordField(rec) {
  const box = el('div', 'f');
  box.appendChild(el('label', null, 'Keywords (click to add or remove; a Skill can have several; the first sets the card\'s ink)'));
  const cur = parseKeywords(val(rec, 'Keyword'));
  const grid = el('div', 'kw-pick');
  ['none', ...KEYWORDS].forEach(k => {
    const on = k === 'none' ? cur.length === 0 : cur.includes(k);
    const b = el('button', on ? 'on' : '', (k === 'none' ? '' : `<span class="sym" style="background:${KW_COLOR[k]};-webkit-mask-image:url(art/kw_${k.toLowerCase()}.webp);mask-image:url(art/kw_${k.toLowerCase()}.webp)"></span>`) + k);
    if (k !== 'none') b.title = KW_RULE[k];
    b.onclick = () => {
      // toggling: none clears them all; any other adds or removes that one (kept in the order chosen)
      let next = k === 'none' ? [] : cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k];
      setVal(rec.ref, 'Keyword', next.join(', ')); renderForm();
    };
    grid.appendChild(b);
  });
  box.appendChild(grid);
  if (val(rec, 'Keyword') && cur.join(', ') !== val(rec, 'Keyword').trim()) box.appendChild(el('div', 'hint', 'As written in the sheet: ' + esc(val(rec, 'Keyword'))));
  return box;
}
let _red = false;
function slotsField(rec, h = 'Dice slots') {
  const box = el('div', 'f');
  box.appendChild(el('label', null, 'Dice slots (click a slot to remove it)'));
  const slots = parseSlots(val(rec, h));
  const ed = el('div', 'slots-ed');
  if (!slots.length) ed.appendChild(el('span', 'none', 'No dice cost: a passive card'));
  slots.forEach((s, i) => {
    const d = el('div', 'sl' + (s.red ? ' red' : ''), `<img src="art/${s.face ? 'slot_' + s.face : 'slot_match'}.webp" alt="">`);
    d.title = (s.face ? 'Needs a ' + s.face : 'Matching') + (s.red ? ' (red)' : '') + ' — click to remove';
    d.onclick = () => { slots.splice(i, 1); setVal(rec.ref, h, slots.length ? ' ' + slotsText(slots) : 'Passive / see text'); renderForm(); };
    ed.appendChild(d);
  });
  box.appendChild(ed);
  const add = el('div', 'slot-add');
  [1, 2, 3, 4, 5, 6, 0].forEach(f => {
    const b = el('button', null, `<img src="art/${f ? 'slot_' + f : 'slot_match'}.webp" alt="">`);
    b.title = 'Add ' + (f ? 'a ' + f : 'a matching slot') + (_red ? ' (red)' : '');
    b.onclick = () => { slots.push({ face: f, red: _red }); setVal(rec.ref, h, ' ' + slotsText(slots)); renderForm(); };
    add.appendChild(b);
  });
  const tog = el('button', 'tog' + (_red ? ' on' : ''), 'Red (Story)');
  tog.title = 'New slots are red: optional, paid together to resolve the red text';
  tog.onclick = () => { _red = !_red; renderForm(); };
  add.appendChild(tog);
  const clr = el('button', 'tog', 'Passive');
  clr.title = 'No dice cost';
  clr.onclick = () => { setVal(rec.ref, h, 'Passive / see text'); renderForm(); };
  add.appendChild(clr);
  box.appendChild(add);
  box.appendChild(el('div', 'hint', 'As text: ' + esc(val(rec, h) || '(none)')));
  return box;
}
function effectField(rec, h = 'Updated effect', label = 'Effect (what the card does)') {
  const box = field(rec, h, label, { long: true, rows: 4, hint: 'Use " / " for a new line, {red: …} for Story/Catalyst red text and {blue: …} for Rhythm blue text. The words Die, Conviction, Fortitude, Despair, Resolve and Fog become icons. Wither now reads as gaining Fortitude.' });
  const bar = el('div', 'sym-bar');
  ['Gain 2 Die', 'Gain 3 Conviction', 'Gain 4 Fortitude', 'Suffer 2 Despair', 'Heal 3 Resolve', 'Reroll any number of dice', 'Flip up to 2 dice', 'Gain a Skill', 'Forget a Skill to ', '{red: }', '{blue: }', ' / '].forEach(s => {
    const b = el('button', null, esc(s.trim() || s));
    b.onclick = () => {
      const ta = box.querySelector('textarea'), at = ta.selectionStart ?? ta.value.length;
      ta.value = ta.value.slice(0, at) + s + ta.value.slice(ta.selectionEnd ?? at);
      ta.focus(); ta.selectionStart = ta.selectionEnd = at + s.length;
      setVal(rec.ref, h, ta.value);
    };
    bar.appendChild(b);
  });
  box.appendChild(bar);
  return box;
}
/** A character's own cards (stances, contraptions, wares...): the ones its game line lists, and any whose name
 *  ends "(Character N)". Each is edited right here (it saves to the Character components tab). */
function charComponents(rec) {
  const name = val(rec, 'Name'), short = name.replace(/^The\s+/i, '').toLowerCase();
  const line = (window.UNMAKING_EFFECTS || {})[gameIdFor(rec)] || '';
  const listed = ((/components:\s*([^|]*)/.exec(line) || [])[1] || '').split(',').map(x => x.trim()).filter(Boolean);
  // cards they turn into: a Lycanthropy card's front, the Pilgrim's later Dunes
  listed.slice().forEach(x => { if (x.endsWith('_card_back')) listed.push(x.replace('_card_back', '')); });
  if (listed.includes('CP-first_dune')) listed.push('CP-second_dune', 'CP-third_dune', 'CP-world_shrine');
  return records('Character components').filter(c => {
    const n = val(c, 'Name'), m = /\(([^)]*?)\s*\d*\)\s*$/.exec(n);
    return listed.includes(gameIdFor(c)) || (m && m[1].trim().toLowerCase().replace(/^the\s+/, '') === short);
  });
}
function charSkillsSection(form, rec) {
  const f = fieldset(form, 'Character skills');
  const cards = charComponents(rec);
  if (!cards.length) f.appendChild(el('div', 'hint', 'This character has no cards of its own.'));
  cards.forEach(c => {
    const box = el('div', 'charskill');
    const head = el('div', 'charskill-head');
    head.appendChild(el('b', null, esc(val(c, 'Name') || 'New card')));
    const open = el('button', 'btn small', 'Open in Components');
    open.onclick = () => { S.tab = 'Character components'; S.chips = {}; S.ref = c.ref; saveStore(); renderAll(); select(c.ref); };
    head.appendChild(open);
    box.appendChild(head);
    box.appendChild(field(c, 'Name'));
    if (H('Character components', 'Dice slots') >= 0) box.appendChild(slotsField(c));
    box.appendChild(effectField(c));
    f.appendChild(box);
  });
  const add = el('button', 'btn small', '+ Add a card for this character');
  add.onclick = () => {
    const ref = 'Character components#new' + Date.now();
    const n = cards.length + 1, who = val(rec, 'Name').replace(/^The\s+/i, '');
    S.drafts[ref] = { tab: 'Character components', row: 0, match: null, values: { Name: `New Card (${who} ${n})`, 'Dice slots': '', 'Updated effect': '', Status: 'Update' } };
    saveStore(); renderForm(); updateHud();
    if (!S.local) scheduleAutoSave();
  };
  f.appendChild(add);
  f.appendChild(el('div', 'hint', 'A new card is saved to the sheet; tell Claude to give it to the character in the game.'));
}
function readOnly(parent, label, text) { if (!text) return; const b = el('div', 'f'); b.appendChild(el('label', null, esc(label))); b.appendChild(el('div', 'ro', esc(text))); parent.appendChild(b); }

function gameIdFor(rec) {
  const kind = TABS[rec.tab].kind, name = val(rec, 'Name');
  const slug = s => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  // (the Discipline Expansion's cards keep their own IDs in the game: PE-, PF-, DV-, TR-)
  if (kind === 'skill' && /^(PE|PF|DV|TR)-d+$/.test(val(rec, 'ID').trim())) return val(rec, 'ID').trim();
  if (kind === 'skill') { const fam = FAMILY_PREFIX[val(rec, 'Source family')] || 'SK'; return fam + '-' + (val(rec, 'ID').match(/\d+/) || ['0'])[0].padStart(3, '0'); }
  if (kind === 'created') return 'CR-' + slug(name);
  if (kind === 'component') return 'CP-' + slug(name.replace(/\s*\(×\d+\)/, ''));
  if (kind === 'rite') return 'RT-' + slug(name);
  if (kind === 'sanct') return 'SA-' + slug(name);
  if (kind === 'character') return 'char:' + slug(name).replace(/^the_fading$/, 'fading');
  return '';
}
function mappingBox(rec) {
  const id = gameIdFor(rec);
  if (!id) return null;
  const line = (window.UNMAKING_EFFECTS || {})[id];
  const st = val(rec, 'Status');
  const b = el('div', 'mapping' + (line ? '' : ' none'));
  if (line) {
    const note = (line.match(/note:\s*([^|]*)/) || [])[1];
    b.innerHTML = `<b>In the game</b> as <span style="font-family:monospace">${esc(id)}</span>${st === 'Update' ? ' — <span class="danger">changed since: needs implementing</span>' : ''}` +
      (note ? `<br>Reading used: ${esc(note.trim())}` : '') + `<code>${esc(line.replace(/\s*\|\s*note:[^|]*/, ''))}</code>`;
  } else b.innerHTML = `<b>Not in the game yet.</b> Mark it <i>Update</i> and ask Claude to implement the sheet; its effect gets mapped to game rules then.`;
  return b;
}

function renderForm() {
  const form = $('#form'); form.innerHTML = '';
  const rec = S.ref ? record(S.ref) : null;
  if (!rec) { welcome(form); return; }
  const cfg = TABS[rec.tab];
  form.appendChild(el('h2', null, esc(itemTitle(rec))));
  const meta = el('div', 'meta', `${esc(cfg.label)} · ${rec.row ? 'sheet row ' + rec.row : '<b>new row</b>'}${rec.dirty ? ' · <span style="color:var(--s-update)">unsaved changes</span>' : ''}`);
  if (rec.dirty && rec.row) {
    const rv = el('button', 'btn small', 'Undo my changes');
    rv.onclick = () => { delete S.drafts[rec.ref]; saveStore(); renderAll(); };
    meta.appendChild(rv);
  }
  form.appendChild(meta);
  if (cfg.kind === 'character') {
    const u = fieldset(form, 'Unlock');
    if (H(rec.tab, 'Unlock condition') >= 0) u.appendChild(field(rec, 'Unlock condition', 'Unlock condition', { long: true, rows: 2, hint: 'How the player unlocks this character (blank = available from the start).' }));
    else u.appendChild(el('div', 'hint', 'Add an "Unlock condition" column to the Characters tab of the sheet, then reload.'));
  }
  const top = fieldset(form, 'Row');
  top.appendChild(statusField(rec));
  const mb = mappingBox(rec); if (mb) top.appendChild(mb);
  const cb = clarifyBox(rec); if (cb) top.appendChild(cb);
  // your own clarification: how it should work wherever the card's words could be read more than one way (saved to
  // the sheet's Clarification column; the game is built to follow it)
  if (H(rec.tab, 'Clarification') >= 0) top.appendChild(field(rec, 'Clarification', 'Your clarification', { long: true, rows: 3, hint: 'How this should work where the text could be read more than one way. Saving marks the row Update, so it gets put in the game.' }));
  else top.appendChild(el('div', 'hint', 'Add a "Clarification" column to the ' + esc(rec.tab) + ' tab of the sheet, then reload, to type clarifications here.'));
  const h = rec.tab;
  if (cfg.kind === 'skill') {
    const f = fieldset(form, 'Card');
    const r2 = el('div', 'row2'); r2.appendChild(field(rec, 'Name')); r2.appendChild(field(rec, 'ID', 'ID', { hint: 'Keep IDs unique within a family.' })); f.appendChild(r2);
    const r3 = el('div', 'row3');
    r3.appendChild(field(rec, 'Source family', 'Family', { options: ['Inspiration', 'Ingenuity', 'Sorrow', 'Prophecy', 'Transcendence', 'New'] }));
    r3.appendChild(field(rec, 'Sacrifice', 'Sacrifice', { number: true, hint: 'Skills to forget to gain it' }));
    r3.appendChild(field(rec, 'Duration', 'Duration', { number: true, hint: 'Rounds it lasts (blank = for good)' }));
    f.appendChild(r3);
    f.appendChild(keywordField(rec));
    f.appendChild(slotsField(rec));
    f.appendChild(effectField(rec));
    const a = fieldset(form, 'Picture');
    const ab = el('div', 'f'); ab.appendChild(el('label', null, `Picture #${artNo(rec)}`));
    const pb = el('button', 'btn', 'Choose a picture…'); pb.onclick = () => openArtPick(rec); ab.appendChild(pb);
    if (H('Skills', 'Art') < 0) ab.appendChild(el('div', 'hint', 'The sheet has no Art column yet (Unmaking menu → Set up for the editor), so the picture follows the row order.'));
    a.appendChild(ab);
    const o = fieldset(form, 'Original Dragon\'s Favor card');
    readOnly(o, val(rec, 'Original card') || 'Original', val(rec, 'Original text'));
  } else if (cfg.kind === 'created' || cfg.kind === 'component' || cfg.kind === 'rite') {
    const f = fieldset(form, 'Card');
    f.appendChild(field(rec, 'Name'));
    if (H(h, 'Dice slots') >= 0) f.appendChild(slotsField(rec));
    f.appendChild(effectField(rec));
    const o = fieldset(form, 'Original');
    readOnly(o, 'Original text', val(rec, 'Original text'));
  } else if (cfg.kind === 'character') {
    const f = fieldset(form, 'Character');
    f.appendChild(field(rec, 'Name'));
    const r3 = el('div', 'row3');
    r3.appendChild(field(rec, 'Dice', 'Dice each round', { number: true }));
    r3.appendChild(field(rec, 'Starting skills', 'Starting Skills', { number: true }));
    r3.appendChild(field(rec, 'Max Resolve', 'Max Resolve', { number: true }));
    f.appendChild(r3);
    f.appendChild(effectField(rec, 'Updated ability', 'Ability'));
    charSkillsSection(form, rec);
    const o = fieldset(form, 'Original');
    readOnly(o, 'Original text', val(rec, 'Original text')); readOnly(o, 'Original stats', val(rec, 'Original stats'));
  } else if (cfg.kind === 'enemy') {
    const f = fieldset(form, 'Adversary');
    const r2 = el('div', 'row2'); r2.appendChild(field(rec, 'Name')); r2.appendChild(field(rec, 'ID')); f.appendChild(r2);
    const r3 = el('div', 'row3');
    r3.appendChild(field(rec, 'Stretch', 'Stretch', { options: ['1', '2', '3'] }));
    r3.appendChild(field(rec, 'Conviction', 'Conviction needed', { number: true }));
    r3.appendChild(field(rec, 'Source', 'Source', { hint: 'Contains "Archon" for the stretch\'s last adversary' }));
    f.appendChild(r3);
    f.appendChild(field(rec, 'Dice requirements', 'Dice requirements', { hint: 'Like "2×3; 4×4" (three 2s and four 4s), "9 matching", or "None".' }));
    f.appendChild(field(rec, 'Looming Affliction', 'Looming Affliction', { long: true, rows: 2 }));
    f.appendChild(field(rec, 'Tribulation', 'Tribulation (round end)', { long: true, rows: 2, hint: '"Suffer N Despair" sets the damage. Extra conditions are hand-coded per adversary.' }));
  } else if (cfg.kind === 'sanct') {
    const f = fieldset(form, 'Offering');
    f.appendChild(field(rec, 'Name'));
    const r2 = el('div', 'row2');
    r2.appendChild(field(rec, 'Type', 'Type', { options: ['Invocation', 'Service', 'Boon'] }));
    r2.appendChild(field(rec, 'Conviction cost', 'Conviction cost', { number: true }));
    f.appendChild(r2);
    f.appendChild(effectField(rec, 'Effect', 'Effect'));
  } else {
    const f = fieldset(form, 'Rule');
    f.appendChild(field(rec, 'Topic'));
    f.appendChild(field(rec, 'Proposed rule', 'Rule', { long: true, rows: 6 }));
  }
  // anything else in the sheet
  const shown = new Set([...form.querySelectorAll('[data-h]')].map(x => x.dataset.h).concat(['Status', 'Original text', 'Original card', 'Original stats', 'Art', 'Keyword']));
  const rest = tabData(h).headers.filter(x => x && !shown.has(x));
  if (rest.length) { const f = fieldset(form, 'Other columns'); rest.forEach(x => f.appendChild(field(rec, x))); }
}
function welcome(form) {
  const w = el('div', 'welcome');
  const linked = !S.local && S.url;
  w.innerHTML = `<h2>Dragon's Favor</h2>
    <p>Pick a row on the left to edit it. The preview on the right shows it as the game draws it.</p>
    <p>${linked ? 'Edits save to the sheet by themselves a moment after you stop typing, and mark the row <b>Update</b>.' : '<b>Not linked to the sheet.</b> You\'re browsing the built-in snapshot; edits stay in this browser until you link the sheet (⚙).'}</p>
    <p>When rows are marked Update, ask Claude to <i>implement the sheet</i>: it pulls the sheet, maps any new effects to game rules, runs the tests and marks the rows Good.</p>
    <p style="color:var(--faint)">Keys: Ctrl+S save · Ctrl+F search · Alt+↑/↓ next row</p>`;
  form.appendChild(w);
}

// ----- pictures ----------------------------------------------------------------------------------------------
function artNo(rec) {
  const a = +val(rec, 'Art');
  if (a > 0) return a;
  const all = records('Skills'); const i = all.findIndex(r => r.ref === rec.ref);
  return i >= 0 ? i + 1 : 1;
}
function firstFreeArt() { const used = new Set(records('Skills').map(artNo)); for (let i = 1; i <= 330; i++) if (!used.has(i)) return i; return 1; }
function enemyArt(rec) { const i = records('Adversaries').findIndex(r => r.ref === rec.ref); return i >= 0 ? i + 1 : 1; }
function iconFor(rec) {
  const line = (window.UNMAKING_EFFECTS || {})[gameIdFor(rec)] || '';
  return (line.match(/icon:\s*(\w+)/) || [])[1] || (TABS[rec.tab].kind === 'rite' ? 'ico_rite' : 'ico_invocation');
}
function openArtPick(rec) {
  const grid = $('#artGrid'); grid.innerHTML = '';
  const cur = artNo(rec);
  const used = new Set(records('Skills').filter(r => r.ref !== rec.ref).map(artNo));
  for (let i = 1; i <= 330; i++) {
    const b = el('button', (i === cur ? 'on' : '') + (used.has(i) ? ' used' : ''), `<span>${i}</span><img src="art/skill_${String(i).padStart(3, '0')}.webp" loading="lazy" alt="">`);
    b.title = used.has(i) ? `#${i} (already used by another Skill)` : `#${i}`;
    b.onclick = () => { setVal(rec.ref, 'Art', String(i)); $('#artPick').close(); renderForm(); };
    grid.appendChild(b);
  }
  $('#artPick').showModal();
}

// ----- preview -----------------------------------------------------------------------------------------------
function renderPreview() {
  const stage = $('#stage'); stage.innerHTML = '';
  const rec = S.ref ? record(S.ref) : null;
  if (!rec) { stage.appendChild(el('div', 'cap', 'The selected row appears here as it looks in the game.')); return; }
  const kind = TABS[rec.tab].kind;
  if (kind === 'skill' || kind === 'created' || kind === 'component' || kind === 'rite') {
    const name = val(rec, 'Name').replace(/\s*\(×\d+\)/, '').replace(/\s*\((Artificier|Devout|Dragon Mage|Fading|Gunslinger|Vendor)\s*\d*\)/, '');
    const c = {
      name, kind,
      keywords: kind === 'skill' ? parseKeywords(val(rec, 'Keyword')) : [],
      slots: parseSlots(val(rec, 'Dice slots')),
      text: cleanText(val(rec, 'Updated effect'), name),
      art: kind === 'skill' ? artNo(rec) : '', sacrifice: val(rec, 'Sacrifice'), duration: val(rec, 'Duration'),
    };
    if (kind === 'rite') c.artFile = `art/${iconFor(rec)}.webp`;
    { const lit = cardEl(c); lit.classList.add('lit'); stage.appendChild(scaled(lit, 600, 430, _zoom * 1.2)); stage.appendChild(el('div', 'cap', kind === 'rite' ? 'A Rite: offered beside two Skills each round, resolved once when taken.' : 'Lit: how it glows when you can fill it.')); }
    if (c.keywords.length) stage.appendChild(el('div', 'cap', c.keywords.map(k => `<b style="color:${KW_COLOR[k]}">${k}</b> — ${esc(KW_RULE[k])}`).join('<br>')));
    // the same card dimmed, as it looks when you can't fill it
    if (kind === 'skill') { const dim = cardEl(c); dim.style.filter = 'brightness(.5) drop-shadow(0 10px 20px rgba(0,0,0,.55))'; stage.appendChild(scaled(dim, 600, 430, _zoom * 0.6)); stage.appendChild(el('div', 'cap', 'Dimmed: how it looks when you don\'t have the dice.')); }
  } else if (kind === 'enemy') {
    stage.appendChild(foeEl({ name: val(rec, 'Name'), archon: /archon/i.test(val(rec, 'Source')), art: enemyArt(rec), req: val(rec, 'Dice requirements'),
      conv: val(rec, 'Conviction'), aff: val(rec, 'Looming Affliction'), trib: val(rec, 'Tribulation'), stretch: val(rec, 'Stretch') }));
  } else if (kind === 'character') {
    const cid = CHAR_FILE(val(rec, 'Name')).replace('char_', '');
    const paths = (window.PATH_CARDS || {})[cid === 'terror' ? 'forsaken' : cid === 'the_waves' ? 'the_wind' : cid] || 4;
    stage.appendChild(tileEl({ portrait: true, icon: 'char_' + cid, name: val(rec, 'Name'), kind: `${val(rec, 'Dice')} dice each round · ${val(rec, 'Starting skills')} starting Skills · ${val(rec, 'Max Resolve') || 60} Resolve · ${paths} adversaries a stretch, then the Archon`, text: cleanText(val(rec, 'Updated ability'), val(rec, 'Name')) }));
  } else if (kind === 'sanct') {
    stage.appendChild(tileEl({ icon: iconFor(rec), name: val(rec, 'Name'), kind: val(rec, 'Type') + (val(rec, 'Type') === 'Invocation' ? ` · ${val(rec, 'Conviction cost') || 0} Conviction each use` : ''), text: cleanText(val(rec, 'Effect'), '') }));
  } else stage.appendChild(tileEl({ icon: 'ico_skill', name: val(rec, 'Topic'), kind: 'Rule', text: val(rec, 'Proposed rule') }));
}

// ----- setup dialog -------------------------------------------------------------------------------------------
function openSetup() {
  $('#setUrl').value = S.url; $('#setKey').value = S.key; $('#setMsg').textContent = ''; $('#setMsg').className = 'msg';
  if (!$('#setup').open) $('#setup').showModal();
}
async function testSetup() {
  const url = $('#setUrl').value.trim(), key = $('#setKey').value.trim(), msg = $('#setMsg');
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url) || !/\/exec\/?$/.test(url)) { msg.textContent = 'Use the web app link from Deploy → Manage deployments (https://script.google.com/macros/s/…/exec).'; msg.className = 'msg bad'; return; }
  if (!key) { msg.textContent = 'Paste the key too.'; msg.className = 'msg bad'; return; }
  const old = [S.url, S.key, S.local];
  S.url = url; S.key = key; S.local = false;
  msg.textContent = 'Trying…'; msg.className = 'msg';
  try {
    const j = await api('GET');
    S.data = { tabs: j.tabs, sheet: j.sheet };
    rebindDrafts(); saveStore();
    msg.textContent = `Linked to “${j.sheet}”.`; msg.className = 'msg ok';
    setConn('ok', 'Linked: ' + j.sheet); renderAll();
    if (dirtyRefs().length) scheduleAutoSave();
    setTimeout(() => $('#setup').close(), 700);
  } catch (e) {
    [S.url, S.key, S.local] = old;
    msg.textContent = /failed to fetch/i.test(e.message) ? 'Couldn\'t reach the sheet. Check it\'s the /exec link and the web app is deployed for "Anyone".' : e.message;
    msg.className = 'msg bad';
  }
}

// ----- start -------------------------------------------------------------------------------------------------
function start() {
  loadStore();
  $('#search').oninput = e => { S.filter = e.target.value; renderList(); };
  $('#newItem').onclick = newItem;
  $('#saveAll').onclick = () => save(dirtyRefs());
  $('#reload').onclick = () => reload();
  $('#settings').onclick = openSetup;
  $('#setTest').onclick = testSetup;
  $('#setClose').onclick = () => $('#setup').close();
  $('#setLocal').onclick = () => { S.local = true; saveStore(); $('#setup').close(); reload(true); };
  $('#artClose').onclick = () => $('#artPick').close();
  $('#zoomIn').onclick = () => { _zoom = Math.min(1.3, _zoom + 0.1); renderPreview(); };
  $('#zoomOut').onclick = () => { _zoom = Math.max(0.35, _zoom - 0.1); renderPreview(); };
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(dirtyRefs()); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && !$('#setup').open) { e.preventDefault(); $('#search').focus(); $('#search').select(); }
    else if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const items = [...document.querySelectorAll('#list .item')];
      const i = items.findIndex(x => x.classList.contains('on'));
      const next = items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (next) { select(next.dataset.ref); next.scrollIntoView({ block: 'nearest' }); }
    }
  });
  if (!S.data) S.data = snapshotData();
  renderAll();
  if (S.local) reload(true);
  else if (S.url && S.key) reload(true);
  else { setConn('', 'Not linked'); openSetup(); }
  // stay in step with the sheet
  setInterval(() => { if (!S.local && S.url && !S.saving && !dirtyRefs().length && !document.hidden && !typing()) reload(true); }, 45000);
  window.addEventListener('beforeunload', () => { if (!S.local && dirtyRefs().length) save(dirtyRefs(), true); });
}
document.addEventListener('DOMContentLoaded', start);
