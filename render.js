// Dragon's Favor — previews drawn like the game: the parchment card with its keyword strip (the keyword's
// pigment, its symbol cut out in parchment), the title banner, the picture on the left in its gold frame, the
// ability beside it (resources, dice, reroll, flip and keywords shown as their symbols) and large dice slots
// across the foot. Rites are drawn as dark violet cards.
'use strict';

const KEYWORDS = ['Chord', 'Story', 'Harmony', 'Melody', 'Rhythm', 'Concoction', 'Catalyst', 'Brew', 'Fusion', 'Bond',
  'Shroud', 'Phantom', 'Lifeless', 'Seance', 'Agony', 'Grimoire', 'Refound', 'Ritual', 'Rune', 'Bountiful', 'Patient', 'Unstable'];

// the same pigments as the game (Unmaking.Godot/Scripts/Art.cs)
const KW_COLOR = {
  Chord: '#b02a1e', Story: '#7d1a35', Harmony: '#5e2a5a', Melody: '#6b55a0', Rhythm: '#1f3f80', Concoction: '#c2551e',
  Catalyst: '#a87a1c', Brew: '#17665f', Fusion: '#4c6a28', Bond: '#7a3d1c', Shroud: '#1c2b4f', Phantom: '#9a5a68',
  Lifeless: '#2b2927', Seance: '#2f5648', Agony: '#5a1414', Grimoire: '#4c3420', Refound: '#5d5c55', Ritual: '#6e1f2c',
  Rune: '#3e5868', Bountiful: '#7e7a1f', Patient: '#2a6aa8', Unstable: '#54287e',
};

const KW_RULE = {
  Chord: 'The first time all your Chord Skills are filled each round, gain a Conviction for each.',
  Story: 'May also fill its red slots (paid together) to resolve its red text.',
  Harmony: 'Resolves again for each other Harmony Skill you have (at most 3 more).',
  Melody: 'When gained: this round and next, gain a Die whenever you fill a Skill.',
  Rhythm: 'Filled as your 4th+ Skill this round: its red text resolves too.',
  Concoction: 'While you have one, you hold an Exotic Brew that resolves all Concoctions.',
  Catalyst: 'A die counts down on it each round end; at 0 its red text wakes.',
  Brew: 'At the end of each round, place a Fog here. The Fog is cleared when a new stretch begins.',
  Fusion: 'When gained, may stack with another Fusion; the top resolves twice.',
  Bond: 'Placed beneath another Skill: adds its dice to that cost and resolves with it.',
  Shroud: 'When gained, forget any number of Skills for a Fog each.',
  Phantom: 'Forgotten after it resolves, or at round end.',
  Lifeless: 'Whenever you forget a Skill, a star falls into an empty slot here. A star fills any slot (a matching one too, without fixing the number). If the stars fill it, it resolves. Stars clear at round end.',
  Seance: 'Forget this any time to flip any number of dice.',
  Agony: 'As it is filled, suffer 1 Despair (Fortitude blocks it).',
  Grimoire: 'When gained, also gain a Tome.',
  Refound: 'Dice may be placed a few at a time across rounds; resolves when full.',
  Ritual: 'Up to 4 fills a round; the nth fill resolves n times.',
  Rune: 'Forget this any time to resolve it without dice.',
  Bountiful: 'When gained, each Skill in your next offer carries a bonus Die.',
  Patient: 'When filled with no Fog, may store a Fog instead; spend it to resolve.',
  Unstable: 'Two faces; turns over at each round end.',
};

// the keywords the game has added since (the Discipline Expansion's…): their names, pigments and rules come from the
// game with the editor's data (UNMAKING_KEYWORDS, UNMAKING_RULES), so they appear as options as soon as it is rebuilt
(window.UNMAKING_KEYWORDS || []).forEach(k => {
  if (!KEYWORDS.includes(k.name)) KEYWORDS.push(k.name);
  if (!KW_COLOR[k.name]) KW_COLOR[k.name] = k.color;
  const rule = ((window.UNMAKING_RULES && window.UNMAKING_RULES.kw) || {})[k.name];
  if (!KW_RULE[k.name]) KW_RULE[k.name] = rule ? rule.replace(new RegExp('^' + k.name + '\\s*[—-]\\s*'), '') : '';
});

/** "Story (red banjo) – bottom corner" → ['Story'] (inline mentions don't count, like the game). */
function parseKeywords(raw) {
  const r = String(raw || '').trim();
  if (!r || /^(none|inline)/i.test(r)) return [];
  const out = [];
  r.split(';').forEach(seg => {
    if (/inline/i.test(seg)) return;
    KEYWORDS.forEach(k => { if (new RegExp('\\b' + k + '\\b').test(seg) && !out.includes(k)) out.push(k); });
  });
  return out;
}

/** " [4] [5] [5 red]" → [{face:4},{face:5},{face:5, red:true}]; face 0 = a Match slot. */
function parseSlots(raw) {
  const r = String(raw || '');
  if (!r.trim() || /passive/i.test(r)) return [];
  const s = r.replace(/\([^()]*\)/g, '');
  const out = [];
  const re = /\[(\d|Match)(\s+red)?\](\s*×\s*(\d+))?/g;
  let m;
  while ((m = re.exec(s))) {
    const n = m[4] ? +m[4] : 1;
    for (let i = 0; i < n; i++) out.push({ face: m[1] === 'Match' ? 0 : +m[1], red: !!m[2] });
  }
  return out;
}
function slotsText(list) { return list.map(s => '[' + (s.face ? s.face : 'Match') + (s.red ? ' red' : '') + ']').join(' '); }

/** Text as the game shows it: the title line dropped, bracketed icons named, Wither read as Fortitude. */
function cleanText(raw, name) {
  let t = String(raw || '');
  t = t.replace(/\[sic[^\]]*\]/g, '');
  KEYWORDS.forEach(k => { t = t.replace(new RegExp('\\[[^\\]]*?' + k + '[^\\]]*\\]', 'g'), k); });
  t = t.replace(/\[adjust[^\]]*\]/g, 'Flip').replace(/\[black spiral[^\]]*\]/g, 'Reroll').replace(/\[black (winged|angular)[^\]]*\]/g, 'Ritual');
  t = t.replace(/\(no (printed )?words\)\s*[–-]?\s*(effect shown as (two symbols:)?)?/gi, '').replace(/\(symbol only, no words\)/g, '');
  t = t.replace(/\[1\]'s/g, '1s').replace(/\[1\]/g, '1').replace(/\[2\]'s/g, '2s').replace(/\[3\]'s/g, '3s');
  let lines = t.split('/').map(l => l.trim()).filter(Boolean);
  let nm = String(name || '').replace(/\s*\(.*?\)/g, '').trim();
  while (lines.length && nm) {
    const a = lines[0].replace(/[^A-Za-z]/g, '').toUpperCase(), b = nm.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (a && (b.startsWith(a) || a === b)) { nm = b.slice(a.length); lines.shift(); if (!nm) break; } else break;
  }
  // each separate effect on its own line (as in the game): a printed line that starts with an effect word is a new line,
  // unless the line before runs on; a new sentence is a new line too
  const FRESH = /^((Gain|Reroll|Flip|Forget|Lose|Suffer|Heal|Clear|Place|Remove|Resolve|Double|Set|Choose|Once|Each|Every|When|Whenever|If|At|After|On|This|Next|You|Your|Don't|Cannot|Track|Then)\b|\d[-–\d]*:)/;
  const RUNON = /(\b(and|or|to|a|an|the|of|then|if|for|per|your|that|this|with|when|on|in|at|may|immediately|freely|filled|another|other|any|all|last)|[,:])$/i;
  // a list of choices ("-gain a Die   -Flip a die"): each option on its own line, as a bullet (as in the game)
  lines = lines.flatMap(l => l.split(/\s{2,}(?=-)/)).map(l => l.replace(/^\s*-\s*/, '• ')).filter(l => l.trim());
  t = lines.map(l => l.replace(/\s+/g, ' ').trim()).reduce((acc, l, i) => i === 0 ? l : acc + ((l.startsWith('• ') || FRESH.test(l)) && !(RUNON.test(acc.trimEnd()) && !l.startsWith('• ')) ? '\n' : ' ') + l, '');
  t = t.replace(/([.!])\s+(?=[A-Z])/g, '$1\n').replace(/[ \t]+/g, ' ').trim();
  // red text starts its own line (as in the game)
  t = t.replace(/(\S)[ \t]*\{red:/g, '$1\n{red:');
  // Wither is retired in the game: it reads as gaining Fortitude
  t = t.replace(/including self-Withering/g, 'including self-inflicted Despair')
    .replace(/Wither yourself for (\d+)\s*\(suffer \1 Despair\)/g, 'suffer $1 Despair')
    .replace(/Wither (\d+)\s*[×x]\s*Fog/g, 'Gain Fortitude equal to Fog')
    .replace(/Wither (\d+) more/g, 'gain $1 more Fortitude')
    .replace(/(^|[.!:/]\s)Wither (\d+)/g, '$1Gain $2 Fortitude')
    .replace(/Wither (\d+)/g, 'gain $1 Fortitude').replace(/Wither/g, 'Fortitude');
  return t;
}

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/** Card text → HTML: resources, dice, reroll, flip and keywords drawn as their symbols in place of the word (as
 *  in the game). "Resolve" stays a word when it is the verb. A doubled Fog symbol is one Fog. dark = on a dark card. */
function textHtml(t, dark) {
  let h = esc(t).replace(/\bFog(\s+Fog\b)+/g, 'Fog').replace(/\n/g, '<br>');
  h = h.replace(/\{red:\s*(.*?)\}/gs, '<span class="redtext" style="color:#c2321f">$1</span>').replace(/\{blue:\s*(.*?)\}/g, '<span style="color:#2a52a0">$1</span>');
  const img = (file, title) => `<img class="ico" src="art/${file}.webp" alt="${title}" title="${title}">`;
  KEYWORDS.forEach(k => { h = h.replace(new RegExp('(?<![\\w/"=])' + k + '\\b(?![^<]*>)', 'g'), `<span class="kw" title="${esc(k + ' — ' + KW_RULE[k])}">${img('kw_' + k.toLowerCase(), k)}</span>`); });
  const icons = { Conviction: 'ico_conviction', Fortitude: 'ico_fortitude', Despair: 'ico_despair', Fog: 'ico_fog' };
  Object.entries(icons).forEach(([w, ic]) => { h = h.replace(new RegExp('(?<![\\w/"=])' + w + '\\b(?![^<]*>)', 'g'), img(ic, w)); });
  h = h.replace(/(?<![\w\/"=])Resolve\b(?![^<]*>)(?!\s+(Skills?|it|the|this|that|these|those|all|them|any|each|a|an|one|another|your|its|again|twice)\b)/g, img('ico_resolve', 'Resolve'));
  h = h.replace(/(?<![\w\/"=])(Dice|Die)\b(?![^<]*>)/g, img(dark ? 'ico_die_light' : 'ico_die', 'Dice'));
  h = h.replace(/(?<![\w\/"=_])[Rr]eroll\b(?![^<]*>)/g, img(dark ? 'ico_reroll_light' : 'ico_reroll', 'Reroll'));
  h = h.replace(/(?<![\w\/"=_])[Ff]lip\b(?![^<]*>)/g, img(dark ? 'ico_flip_light' : 'ico_flip', 'Flip'));
  return h;
}

/**
 * A card element (600×430, like the game). c = { name, kind: 'skill'|'created'|'component'|'rite', keywords[], slots[],
 *  text, art (number or ''), sacrifice, duration, artFile (override) }
 */
function cardEl(c) {
  const rite = c.kind === 'rite';
  const passive = c.slots.length === 0;
  const el = document.createElement('div');
  const bare = c.kind === 'component';   // a character's own card: no keyword bar
  el.className = 'ucard' + (rite ? ' rite' : '') + (bare ? ' bare' : '');
  const strip = rite ? 'kwstrip_unstable' : c.keywords.length ? 'kwstrip_' + c.keywords[0].toLowerCase() : 'kwstrip_plain';
  let h = bare ? '<div class="body"></div>' : `<div class="body"></div><img class="strip" src="art/${strip}.webp" alt="">`;
  if (!bare) c.keywords.slice(0, 3).forEach((k, i) => {
    // (a bold cut of the symbol, where there is one: fine strokes thin away on the strip, as in the game)
    const sym = 'kw_' + k.toLowerCase() + ((window.UNMAKING_SHELF_SYMS || []).includes(k.toLowerCase()) ? '_shelf' : '');
    h += `<div class="sym" title="${esc(k + ' — ' + KW_RULE[k])}" style="top:${26 + i * 66}px;-webkit-mask-image:url(art/${sym}.webp);mask-image:url(art/${sym}.webp)"></div>`;
  });
  h += `<img class="banner" src="art/card_banner.webp" alt=""><div class="title">${esc(c.name || '(no name)')}</div>`;
  const art = c.artFile || (c.art ? `art/skill_${String(c.art).padStart(3, '0')}.webp` : '');
  h += `<div class="artbox">${art ? `<img class="${rite ? 'sigil' : 'pic'}" src="${art}" alt="" onerror="this.remove()">` : ''}</div><div class="artframe"></div><div class="rule"></div>`;
  const t = c.text || (passive && !rite ? 'No printed effect.' : '');
  const icons = (t.match(/\b(Conviction|Fortitude|Resolve|Despair|Fog|Dice|Die|[Rr]eroll|[Ff]lip)\b/g) || []).length + KEYWORDS.filter(k => t.includes(k)).length;
  const fs = Math.max(14, Math.min(25, Math.sqrt((204 * 184) / Math.max(1, (t.length + 2 * icons) * 0.85))));
  h += `<div class="text" style="font-size:${fs.toFixed(1)}px"><span>${textHtml(t, rite)}</span></div>`;
  if (passive) h += `<div class="passive">${rite ? 'RITE · RESOLVED ONCE' : 'PASSIVE'}</div>`;
  else {
    const n = c.slots.length, sz = Math.min(104, (478 - 10 * (n - 1)) / n), two = sz < 62;
    h += `<div class="slots${two ? ' two' : ''}" style="--sz:${two ? 60 : sz}px">` + c.slots.map(s => `<img class="${s.red ? 'red' : ''}" src="art/${s.face ? 'slot_' + s.face : 'slot_match'}.webp" title="${s.face ? 'Needs a ' + s.face : 'Matching: all these take the same value'}${s.red ? ' (red: optional, pays for the red text)' : ''}" alt="">`).join('') + '</div>';
  }
  const badges = [];
  if (+c.sacrifice > 0) badges.push(`<div class="badge red" title="Sacrifice: forget this many other Skills to gain it"><img src="art/ico_sacrifice.webp" alt="">Sacrifice ${+c.sacrifice}</div>`);
  if (+c.duration > 0) badges.push(`<div class="badge" title="Duration: lasts this many rounds"><img src="art/ico_duration.webp" alt="">${+c.duration} rounds</div>`);
  if (badges.length) h += `<div class="badges">${badges.join('')}</div>`;
  el.innerHTML = h;
  return el;
}

/** Scale an element of a given natural size into a box. */
function scaled(el, w, h, zoom) {
  const box = document.createElement('div');
  box.style.width = (w * zoom) + 'px'; box.style.height = (h * zoom) + 'px'; box.style.flex = 'none';
  el.style.transform = `scale(${zoom})`;
  box.appendChild(el);
  return box;
}

function foeEl(e) {
  const el = document.createElement('div');
  el.className = 'foe';
  const req = [];
  String(e.req || '').split(';').map(x => x.trim()).filter(Boolean).forEach(p => {
    let m = p.match(/^(\d)\s*[×x]\s*(\d+)$/);
    if (m) { for (let i = 0; i < +m[2]; i++) req.push(+m[1]); return; }
    m = p.match(/^(\d+)\s+matching$/i);
    if (m) for (let i = 0; i < +m[1]; i++) req.push(0);
  });
  el.innerHTML = `<h3 class="${e.archon ? 'archon' : ''}">${esc(e.name || '(no name)')}${e.archon ? '<br><small>ARCHON</small>' : ''}</h3>` +
    (e.art ? `<img class="portrait" src="art/enemy_${String(e.art).padStart(3, '0')}.webp" alt="" onerror="this.remove()">` : '') +
    `<div class="req">${req.map(f => `<img src="art/${f ? 'slot_' + f : 'slot_match'}.webp" alt="">`).join('') || '<i>No dice requirements</i>'}</div>` +
    `<p><img src="art/ico_conviction.webp" style="width:22px;vertical-align:-5px"> <b>Conviction</b> ${esc(e.conv || 0)}</p>` +
    `<p><b>Looming Affliction</b><br>${textHtml(e.aff || '')}</p><p><b>Tribulation</b> (round end)<br>${textHtml(e.trib || '')}</p>` +
    `<p style="color:#6b5a44;font-size:13px">Stretch ${esc(e.stretch || '?')}</p>`;
  return el;
}

function tileEl(t) {
  const el = document.createElement('div');
  el.className = 'tile' + (t.portrait ? ' portrait' : '');
  el.innerHTML = `<img src="art/${t.icon}.webp" alt="" onerror="this.style.visibility='hidden'"><h3>${esc(t.name || '(no name)')}</h3><div class="kind">${esc(t.kind)}</div><div>${textHtml(t.text || '')}</div>`;
  return el;
}
