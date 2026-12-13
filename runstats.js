// Dragon's Favor editor — Run stats page. Reads the sheet's Runs tab (anonymous reports the game sends for players who
// chose to share) through the same web app and key as the rest of the editor, and works out who wins with what:
// characters, character x discipline, disciplines, Skills (offered, taken, held, win rate), adversaries, Artificer
// upgrades, Invocations and Boons, and the recent runs themselves.
'use strict';

const RS = { open: false, runs: null, loading: false, error: '', version: '', character: '', sort: {}, minN: 1 };

// ----- the button beside the tabs ----------------------------------------------------------------------------
(function hookTabs() {
  const base = renderTabs;
  renderTabs = function () {
    base();
    const b = document.createElement('button');
    b.className = 'runstats-tab' + (RS.open ? ' on' : '');
    b.textContent = 'Run stats';
    b.onclick = () => { RS.open = !RS.open; if (RS.open && !RS.runs) loadRuns(); renderRunStats(); renderTabs(); };
    $('#tabs').appendChild(b);
  };
})();

function rsSection() {
  let sec = document.getElementById('runstats');
  if (!sec) { sec = document.createElement('section'); sec.id = 'runstats'; document.body.appendChild(sec); }
  return sec;
}

async function loadRuns() {
  RS.loading = true; RS.error = ''; renderRunStats();
  try {
    if (!S.url || !S.key) throw new Error('Link the sheet first (the ⚙ button).');
    const r = await fetch(S.url + '?runs=1&key=' + encodeURIComponent(S.key), { cache: 'no-store' });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'The sheet said no.');
    const t = j.runs || { headers: [], rows: [] };
    const ci = t.headers.indexOf('Report'), ri = t.headers.indexOf('Received');
    RS.runs = t.rows.map(row => {
      let rep = {};
      try { rep = JSON.parse(row.cells[ci] || '{}'); } catch (e) { rep = {}; }
      rep._received = row.cells[ri] || '';
      return rep;
    }).filter(r => r.character);
  } catch (e) { RS.error = String(e.message || e); }
  RS.loading = false; renderRunStats();
}

// ----- maths -------------------------------------------------------------------------------------------------
const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '–';
const avg = (xs) => xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length) : 0;
const f1 = x => (Math.round(x * 10) / 10).toFixed(1);
function bump(map, key, fn) { if (!key) return; const o = map.get(key) || {}; fn(o); map.set(key, o); }

function filtered() {
  return (RS.runs || []).filter(r => (!RS.version || r.version === RS.version) && (!RS.character || r.character === RS.character));
}

function tables(runs) {
  const T = {};
  // characters
  const ch = new Map(), cd = new Map(), di = new Map();
  runs.forEach(r => {
    bump(ch, r.character, o => { o.n = (o.n || 0) + 1; o.w = (o.w || 0) + (r.won ? 1 : 0); (o.un = o.un || []).push(r.unmade || 0); (o.st = o.st || []).push(r.stretch || 0); (o.rd = o.rd || []).push(r.rounds || 0); (o.disc = o.disc || {})[r.discipline] = (o.disc[r.discipline] || 0) + 1; });
    const disc = r.discipline + (r.discipline_2 ? ' + ' + r.discipline_2 : '') + (r.random_discipline ? ' (random)' : '');
    bump(cd, r.character + ' · ' + disc, o => { o.ch = r.character; o.d = disc; o.n = (o.n || 0) + 1; o.w = (o.w || 0) + (r.won ? 1 : 0); (o.un = o.un || []).push(r.unmade || 0); });
    [r.discipline, r.discipline_2].filter(Boolean).forEach(d => bump(di, d, o => { o.n = (o.n || 0) + 1; o.w = (o.w || 0) + (r.won ? 1 : 0); (o.un = o.un || []).push(r.unmade || 0); }));
  });
  T.characters = { title: 'Characters', cols: ['Character', 'Runs', 'Win %', 'Avg unmade', 'Avg stretch', 'Avg rounds', 'Most picked discipline'],
    rows: [...ch].map(([k, o]) => [k, o.n, pct(o.w, o.n), f1(avg(o.un)), f1(avg(o.st)), f1(avg(o.rd)), Object.entries(o.disc).sort((a, b) => b[1] - a[1]).map(([d, n]) => `${d} (${n})`).slice(0, 2).join(', ')]) };
  T.chardisc = { title: 'Character × discipline', cols: ['Character', 'Discipline', 'Runs', 'Win %', 'Avg unmade'],
    rows: [...cd].map(([k, o]) => [o.ch, o.d, o.n, pct(o.w, o.n), f1(avg(o.un))]) };
  T.disciplines = { title: 'Disciplines', cols: ['Discipline', 'Runs', 'Win %', 'Avg unmade'],
    rows: [...di].map(([k, o]) => [k, o.n, pct(o.w, o.n), f1(avg(o.un))]) };
  // skills: offered, taken, pick rate, held at the end, win rate when held
  const sk = new Map();
  runs.forEach(r => {
    const offeredHere = new Set(), takenHere = new Set();
    (r.offers || []).forEach(o => {
      (o.offered || []).forEach(n => { if (!n.startsWith('Rite of ')) bump(sk, n, s => s.off = (s.off || 0) + 1); offeredHere.add(n); });
      if (o.took && !o.took.startsWith('Rite of ')) { bump(sk, o.took, s => s.took = (s.took || 0) + 1); takenHere.add(o.took); }
    });
    takenHere.forEach(n => bump(sk, n, s => { s.tr = (s.tr || 0) + 1; s.tw = (s.tw || 0) + (r.won ? 1 : 0); }));
    new Set(r.skills_end || []).forEach(n => bump(sk, n, s => { s.held = (s.held || 0) + 1; s.hw = (s.hw || 0) + (r.won ? 1 : 0); (s.hun = s.hun || []).push(r.unmade || 0); }));
    new Set(r.start_skills || []).forEach(n => bump(sk, n, s => s.start = (s.start || 0) + 1));
  });
  T.skills = { title: 'Skills', cols: ['Skill', 'Offered', 'Taken', 'Pick %', 'Started with', 'Held at end (runs)', 'Win % when held', 'Avg unmade when held', 'Win % when taken'],
    rows: [...sk].map(([k, s]) => [k, s.off || 0, s.took || 0, pct(s.took || 0, s.off || 0), s.start || 0, s.held || 0, pct(s.hw || 0, s.held || 0), s.held ? f1(avg(s.hun)) : '–', pct(s.tw || 0, s.tr || 0)]) };
  // rites taken from offers
  const rt = new Map();
  runs.forEach(r => (r.offers || []).forEach(o => {
    (o.offered || []).filter(n => n.startsWith('Rite of ')).forEach(n => bump(rt, n, s => s.off = (s.off || 0) + 1));
    if (o.took && o.took.startsWith('Rite of ')) bump(rt, o.took, s => s.took = (s.took || 0) + 1);
  }));
  T.rites = { title: 'Rites (on the road)', cols: ['Rite', 'Offered', 'Taken', 'Pick %'], rows: [...rt].map(([k, s]) => [k, s.off || 0, s.took || 0, pct(s.took || 0, s.off || 0)]) };
  // adversaries
  const ad = new Map();
  runs.forEach(r => {
    (r.adversaries || []).forEach(a => bump(ad, a.name, s => { s.met = (s.met || 0) + 1; s.un = (s.un || 0) + (a.unmade ? 1 : 0); (s.rd = s.rd || []).push(a.rounds || 0); }));
    if (!r.won && r.ended_by) bump(ad, r.ended_by, s => s.ended = (s.ended || 0) + 1);
  });
  T.adversaries = { title: 'Adversaries', cols: ['Adversary', 'Met', 'Unmade %', 'Avg rounds facing it', 'Runs it ended'],
    rows: [...ad].map(([k, s]) => [k, s.met || 0, pct(s.un || 0, s.met || 0), s.rd ? f1(avg(s.rd)) : '–', s.ended || 0]) };
  // presence tables: Artificer upgrades, Invocations, Boons
  function presence(field, title, label) {
    const m = new Map();
    runs.forEach(r => new Set(r[field] || []).forEach(n => bump(m, n, s => { s.n = (s.n || 0) + 1; s.w = (s.w || 0) + (r.won ? 1 : 0); (s.un = s.un || []).push(r.unmade || 0); })));
    return { title, cols: [label, 'Runs', 'Win %', 'Avg unmade'], rows: [...m].map(([k, s]) => [k, s.n, pct(s.w, s.n), f1(avg(s.un))]) };
  }
  T.upgrades = presence('artificer_upgrades', 'Artificer upgrades (runs that installed it)', 'Upgrade');
  T.invocations = presence('invocations', 'Invocations (held at the end)', 'Invocation');
  T.boons = presence('boons', 'Boons', 'Boon');
  return T;
}

// ----- drawing -----------------------------------------------------------------------------------------------
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function num(v) { const s = String(v).replace('%', ''); return s === '–' ? -1 : isNaN(+s) ? null : +s; }

function tableHtml(key, t) {
  const st = RS.sort[key] || { col: 1, dir: -1 };
  const minN = RS.minN;
  let rows = t.rows.filter(r => (typeof r[1] === 'number' ? r[1] : 0) >= minN || key === 'chardisc');
  rows.sort((a, b) => {
    const x = a[st.col], y = b[st.col], nx = num(x), ny = num(y);
    const c = nx !== null && ny !== null ? nx - ny : String(x).localeCompare(String(y));
    return c * st.dir;
  });
  const head = t.cols.map((c, i) => `<th data-t="${key}" data-c="${i}" class="${st.col === i ? (st.dir > 0 ? 'asc' : 'desc') : ''}">${esc(c)}</th>`).join('');
  const body = rows.map(r => '<tr>' + r.map(v => `<td>${esc(v)}</td>`).join('') + '</tr>').join('');
  return `<div class="rs-card${key === 'skills' ? ' rs-full' : ''}"><h3>${esc(t.title)} <span>${rows.length}</span></h3><div class="rs-scroll"><table><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${t.cols.length}" class="rs-empty">No runs yet.</td></tr>`}</tbody></table></div></div>`;
}

function renderRunStats() {
  const sec = rsSection();
  document.body.classList.toggle('rs-on', RS.open);
  sec.style.display = RS.open ? 'block' : 'none';
  if (!RS.open) return;
  const all = RS.runs || [];
  const versions = [...new Set(all.map(r => r.version))].sort().reverse();
  const chars = [...new Set(all.map(r => r.character))].sort();
  const runs = filtered();
  const wins = runs.filter(r => r.won).length;
  const players = new Set(runs.map(r => r.player)).size;
  const opt = (vals, cur, none) => `<option value="">${none}</option>` + vals.map(v => `<option${v === cur ? ' selected' : ''}>${esc(v)}</option>`).join('');
  let html = `<div class="rs-bar">
    <b>Run stats</b>
    <label>Version <select id="rsVer">${opt(versions, RS.version, 'all')}</select></label>
    <label>Character <select id="rsChar">${opt(chars, RS.character, 'all')}</select></label>
    <label>Hide rows under <input id="rsMin" type="number" min="1" value="${RS.minN}" style="width:4em"> runs</label>
    <button class="btn" id="rsReload">⟳ Reload runs</button>
    <span class="rs-note">${RS.loading ? 'Loading…' : RS.error ? esc(RS.error) : `${all.length} runs in the sheet`}</span></div>`;
  html += `<div class="rs-sum">
    <div><span>${runs.length}</span>runs</div><div><span>${players}</span>players</div><div><span>${pct(wins, runs.length)}</span>won</div>
    <div><span>${f1(avg(runs.map(r => r.unmade || 0)))}</span>avg unmade</div><div><span>${f1(avg(runs.map(r => r.stretch || 0)))}</span>avg stretch</div>
    <div><span>${f1(avg(runs.map(r => r.minutes || 0)))}</span>avg minutes</div></div>`;
  const T = tables(runs);
  html += '<div class="rs-grid">' + ['characters', 'disciplines', 'chardisc', 'adversaries', 'skills', 'rites', 'upgrades', 'invocations', 'boons'].map(k => tableHtml(k, T[k])).join('') + '</div>';
  // the recent runs themselves
  const recent = runs.slice(-40).reverse();
  html += `<div class="rs-card rs-wide"><h3>Recent runs <span>${recent.length}</span></h3>` + recent.map((r, i) => `<details><summary>${esc(r._received)} · ${esc(r.character)} (${esc(r.discipline)}${r.peril ? ', Peril ' + r.peril : ''}) · ${r.won ? 'WON' : 'lost to ' + esc(r.ended_by || '?')} · stretch ${r.stretch}, ${r.unmade} unmade, ${r.rounds} rounds · v${esc(r.version)}</summary><pre>${esc(JSON.stringify(r, null, 1))}</pre></details>`).join('') + '</div>';
  sec.innerHTML = html;
  sec.querySelectorAll('th[data-t]').forEach(th => th.onclick = () => {
    const k = th.dataset.t, c = +th.dataset.c, cur = RS.sort[k] || { col: 1, dir: -1 };
    RS.sort[k] = { col: c, dir: cur.col === c ? -cur.dir : -1 }; renderRunStats();
  });
  $('#rsVer').onchange = e => { RS.version = e.target.value; renderRunStats(); };
  $('#rsChar').onchange = e => { RS.character = e.target.value; renderRunStats(); };
  $('#rsMin').onchange = e => { RS.minN = Math.max(1, +e.target.value || 1); renderRunStats(); };
  $('#rsReload').onclick = () => loadRuns();
}
