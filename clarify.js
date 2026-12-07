// Dragon's Favor — "Mechanical clarifications": a collapsed panel on every row saying, in plain words, how the game
// actually plays it. Built from the game's effect mapping (editor_data.js: UNMAKING_EFFECTS), its keyword and symbol
// rules (UNMAKING_RULES, read from the game's tooltips) and a few rules that belong to each kind of row.
'use strict';

/** Split at a separator, ignoring separators inside [ ]. */
function splitTop(s, sep) {
  const out = []; let depth = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '[') depth++;
    if (c === ']') depth--;
    if (depth === 0 && s.startsWith(sep, i)) { out.push(cur); cur = ''; i += sep.length - 1; continue; }
    cur += c;
  }
  out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}

const KW_NAMES = ['Chord', 'Story', 'Harmony', 'Melody', 'Rhythm', 'Concoction', 'Catalyst', 'Brew', 'Fusion', 'Bond',
  'Shroud', 'Phantom', 'Lifeless', 'Seance', 'Agony', 'Grimoire', 'Refound', 'Ritual', 'Rune', 'Bountiful', 'Patient', 'Unstable'];
(window.UNMAKING_KEYWORDS || []).forEach(k => { if (!KW_NAMES.includes(k.name)) KW_NAMES.push(k.name); });   // (the game's newer keywords too)

/** An amount token → words ("fog" → "the Fog on this card"). */
function amountWords(a) {
  if (a == null || a === '') return '1';
  let m = /^(.*?)(?:([*/+])(\d+))?(?:<(\d+))?$/.exec(a);
  let base = m[1], op = m[2], k = m[3], cap = m[4];
  const names = {
    fog: 'the Fog on this card', filled_other: 'the other Skills you have filled this round', filled_before: 'the other Skills you have filled this round',
    skills: 'your Skills', tomes: 'your Tomes', forgot_round: 'the Skills you forgot this round', rerolled_distinct: 'the different dice values you rerolled this round',
    conv_round: 'the Conviction you gained this round', lost_round: 'the Resolve you lost this round', missing: 'your missing Resolve',
    defeated_stretch: 'the adversaries unmade this stretch', defeated_total: 'the adversaries unmade this journey', distinct_kw: 'the different keywords among your Skills',
    bond_hosts: 'your Skills with a Bond beneath them', rounds_owned: 'the rounds you have had this card', dsum: 'the total of the dice on this card',
    d0: 'the value of the die on this card', tellstones: 'your Tellstones', concoctions_other: 'your other Concoctions', fives: 'your Skills with five dice slots',
    fives_filled: 'your filled five-slot Skills', pool: 'the dice in your pool', filled_contraptions: 'your filled Contraptions', repeated_effects: 'the repeated effects this round',
    fortitude: 'your Fortitude', conviction: 'your Conviction', forgotten_pile: 'the Skills in the forgotten pile', all: 'any number of', any: 'any number of',
    'r:lastlose': 'the Resolve just lost', 'r:firstlose': 'the first Resolve lost this round',
  };
  let w;
  if (/^\d+$/.test(base)) w = base;
  else if (base.startsWith('kw:')) w = `your ${base.slice(3)} Skills`;
  else w = names[base] || base.replace(/_/g, ' ');
  if (/^\d+$/.test(base) && !op) return base;
  let out = /^\d+$/.test(base) ? base : `one for each of ${w}`;
  if (base === 'all' || base === 'any') out = 'any number of';
  if (op === '*') out = `${k} for each of ${w}`;
  if (op === '/') out = `one for every ${k} of ${w}`;
  if (op === '+') out += ` plus ${k}`;
  if (cap) out += ` (at most ${cap})`;
  return out;
}

function condWords(c) {
  const known = {
    has_bond: 'this card has a Bond beneath it', all_filled: 'all your Skills are filled', self_despair_round: 'you caused yourself to lose Resolve this round',
    forgot_seance_round: 'you forgot a Seance Skill this round', used_ritual_rune: 'you used a Ritual or Rune Skill this round', countdown0: 'its Catalyst countdown is at 0',
  };
  if (known[c]) return known[c];
  const m = /^(\w+)\s*(>=|<=|==|>|<)\s*(\d+)$/.exec(c);
  if (m) return `${amountWords(m[1])} is ${{ '>=': 'at least', '<=': 'at most', '==': 'exactly', '>': 'more than', '<': 'less than' }[m[2]]} ${m[3]}`;
  return c.replace(/_/g, ' ');
}

/** One op (or op list) → words. */
function opsWords(body) {
  return splitTop(body, ';').map(opWords).join('; then ');
}

function kids(s) { const i = s.indexOf('['); return i < 0 ? [] : splitTop(s.slice(i + 1, s.lastIndexOf(']')), '@'); }

function opWords(o) {
  const head = o.indexOf('[') >= 0 ? o.slice(0, o.indexOf('[')).trim() : o.trim();
  const [v, ...args] = head.split(/\s+/);
  const a = args[0], n = amountWords(a);
  const ks = kids(o);
  const plural = (w, x) => x === '1' ? w : w + (w.endsWith('Die') ? '' : 's');
  switch (v) {
    case 'die': return `gain ${n} ${n === '1' ? 'Die' : 'Dice'}`;
    case 'die_any': return `gain ${n} ${n === '1' ? 'Die' : 'Dice'} of any value you choose`;
    case 'die_face': return `gain ${args[1] || '1'} die showing ${a}`;
    case 'die_next': return `gain ${n} Dice next round`;
    case 'die_face_next': return `gain a ${a} next round`;
    case 'conv': return `gain ${n} Conviction`;
    case 'conv_next': return `gain ${n} Conviction next round`;
    case 'conv_bonus3': return 'gain Conviction equal to the bonus Conviction on the offered Skills';
    case 'fort': return `gain ${n} Fortitude`;
    case 'heal': return `heal ${n} Resolve`;
    case 'heal_pct': return `heal ${a}% of your maximum Resolve`;
    case 'max_resolve': return `raise your maximum Resolve by ${a}`;
    case 'lose': case 'suffer': return `lose ${n} Resolve (you cause it yourself: Fortitude can't stop it)`;
    case 'skill': return `gain ${n} ${n === '1' ? 'Skill' : 'Skills'} (drawn from the pool)`;
    case 'skill_kw': return `gain a Skill with ${a}`;
    case 'reroll': return a === 'all' ? 'reroll any number of your dice' : `reroll up to ${n} of your dice`;
    case 'reroll_all': return 'reroll all your dice';
    case 'flip': return a === 'all' || a === 'any' ? 'flip any number of your dice (1↔6, 2↔5, 3↔4)' : `flip up to ${n} of your dice (1↔6, 2↔5, 3↔4)`;
    case 'flip_all': return 'flip all your dice';
    case 'set': return `set up to ${n} of your dice to any value`;
    case 'set_all': return 'set all your dice to any value';
    case 'clear': return `clear ${n === '1' ? 'one of your filled Skills' : n + ' filled Skills'} (its dice go back; it can be filled again)`;
    case 'clear_self': return 'clear this card';
    case 'forget_self': return 'forget this card';
    case 'forget': return `forget ${n === '1' ? 'one of your Skills' : n + ' of your Skills'}`;
    case 'opt_forget': return `you may forget ${n === '1' ? 'another Skill' : n + ' other Skills'} to ${ks.map(opsWords).join(', ')}`;
    case 'forget_any': return 'forget any number of your Skills';
    case 'created': return `gain ${args[1] && args[1] !== '1' ? args[1] + ' ' : 'a '}“${(a || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}”`;
    case 'twin': return 'gain a Twin Memory (an exact copy) of one of your Skills';
    case 'twin_self': return 'gain a Twin Memory of this card';
    case 'twin_two': return 'gain Twin Memories of two of your Skills';
    case 'toxin_here': return 'put a Toxin beneath this card (when it is filled, gain a Die)';
    case 'toxin': return 'put a Toxin beneath one of your Skills' + (a === 'nobond' ? ' without a Bond' : '');
    case 'grant_kw': return `give ${args[1] === 'solo' ? 'your Solo Skills' : 'one of your Skills'} ${a} this round`;
    case 'resolve_last_if1': return 'resolve the last Skill you filled this round again, if it took only one die';
    case 'resolve_kw_filled': return `resolve your filled ${a} Skills again`;
    case 'resolve_prev_round': return 'resolve the Skills you filled last round again';
    case 'resolve_forgotten': return 'forget one of your Skills and resolve it';
    case 'resolve_filled': return 'resolve one of your filled Skills again';
    case 'resolve_self': case 'resolve_again': return 'resolve this card again';
    case 'choose': return `choose ${n === '1' ? 'one' : n} of: ${ks.map(opsWords).join(' / ')}`;
    case 'or': return `either ${ks.map(opsWords).join(', or ')}`;
    case 'if': return `if ${condWords(args.join(' '))}: ${ks.map(opsWords).join(', ')}`;
    case 'may': return `you may ${ks.map(opsWords).join(', ')}`;
    case 'repeat': return `${ks.map(opsWords).join(', ')} — ${n} times`;
    case 'fog_add': return `put ${n} Fog on this card`;
    case 'lose_die': return 'lose a Die';
    case 'split': return 'gain two dice that add up to this die (as evenly as possible)';
    case 'may_reroll': return `you may reroll ${n === '1' ? 'a die' : n + ' dice'}`;
    case 'round_flag': return `for the rest of this round: ${a.replace(/_/g, ' ')} (see its text)`;
    case 'next_round': return `next round: ${ks.map(opsWords).join(', ')}`;
    case 'skill_from_forgotten': return `take ${n} Skill${n === '1' ? '' : 's'} back from the forgotten pile${args[1] ? ', giving them ' + args[1] : ''}`;
    case 'dice_value_choice': return `depending on the value of the dice here: ${ks.map(opsWords).join(' / ')}`;
    case 'tellstone': return 'choose a keyword and gain its Tellstones';
    case 'flip_unstable': return 'turn over one of your Unstable Skills';
    case 'restore_fog': return `restore ${n} Fog to your Rites`;
    case 'absolution': return 'forget up to 3 of your Skills';
    case 'bonus_reroll': return 'reroll the bonus Conviction on your next offer';
    case 'reward_dice_bonus': return `the Skills in your next offer each carry ${n} bonus Dice`;
    case 'forget_offer': return a === 'gain' ? 'the Skills in your next offer are forgotten instead, and you gain the Conviction and Dice they carried' : 'the other offered Skills go to the forgotten pile';
    case 'discard_offer': return 'the other offered Skills go back to the pool';
    case 'offer_extra': return `your next offer shows ${n} more Skill${n === '1' ? '' : 's'}`;
    case 'defeat_enemy': return 'the active adversary is unmade (its requirements count as met)';
    case 'add_enemy': return 'one more adversary joins this stretch';
    case 'spellbook': return 'gain a Spellbook';
    case 'reroll_gain_value': return 'reroll one of your dice, then gain Conviction equal to its new value';
    case 'set_match': return `set up to ${n} of your dice to the value of the die on this card`;
    case 'skill_phantom': return 'gain a random Phantom Skill';
    case 'swap_with_deck': return 'look at the top five Skills of the pool and swap this card for one of them';
    case 'set_value_of': return 'set that die to any value';
    case 'die_any_plus_tellstones': return 'gain a Die of any value for each of your Tellstones';
    case 'sacrifice_rite': return 'forget up to three of your Skills';
    case 'nothing': return 'no effect of its own';
    case 'special': return `a special rule handled in code (${(a || '').replace(/_/g, ' ')})`;
    case 'log': return '';
    default: return (v || '').replace(/_/g, ' ') + (args.length ? ' ' + args.join(' ') : '');
  }
}

const SECTION_LABEL = {
  '': 'When filled', 'red+': 'Red text — also resolves if its red slots are paid', 'red=': 'Red text — replaces the rest if its red slots are paid',
  'blue+': 'Red text (Rhythm) — also resolves when filled as your 4th or later Skill this round', 'blue=': 'Red text (Rhythm) — replaces the rest when filled as your 4th or later Skill this round',
  gain: 'When gained', act: 'Its button (once each round)', act2: 'Second step (once each round)', start: 'At the start of each round', end: 'At the end of each round',
  forgotten: 'When forgotten', enter: 'When you enter this stance', exit: 'When you leave this stance',
  onfill: 'Whenever you fill a Skill', onforget: 'Whenever you forget one of your other Skills', onlose: 'Whenever you lose Resolve',
  ondespair: 'Whenever you cause yourself to lose Resolve', onconv: 'Whenever you gain Conviction', onfort: 'Whenever you gain Fortitude',
  ongainskill: 'Whenever you gain a Skill', ondefeat: 'Whenever you unmake an adversary', onreroll: 'Whenever you reroll a die',
};

/** A mapping line → [label, words] pairs, plus extras (duration, protected, statics) and the note. */
function readMapping(line) {
  const out = [], extras = []; let note = '';
  splitTop(line, '|').forEach(sec => {
    const m = /^([a-z0-9+=]+):\s*(.*)$/s.exec(sec);
    let head = '', body = sec;
    if (m && (SECTION_LABEL[m[1]] !== undefined || ['note', 'text', 'icon', 'name', 'art', 'slots', 'kw', 'static', 'protected', 'duration', 'impl', 'pair', 'components', 'cost'].includes(m[1]))) { head = m[1]; body = m[2]; }
    if (head === 'note') { note = body; return; }
    if (head === 'pair') {
      const other = ((window.UNMAKING_SNAPSHOT || {}).Skills || []).find(r => r.ID === body.trim());
      extras.push(`Unstable: its other side is ${other ? other.Name : body.trim()}. You choose which side is up when you gain it, and it turns over at the end of every round (it stays the same card, with its Fog).`);
      return;
    }
    if (['text', 'icon', 'name', 'art', 'slots', 'kw', 'impl', 'cost'].includes(head)) return;
    if (head === 'protected') { extras.push("Can't be forgotten or sacrificed."); return; }
    if (head === 'duration') { extras.push(`Lasts ${body} rounds, then is forgotten.`); return; }
    if (head === 'components') { extras.push('Starts with: ' + body.split(',').map(x => x.trim().replace(/^CP-/, '').replace(/_[a-z_]+_d+$/, '').replace(/_/g, ' ').replace(/w/g, c => c.toUpperCase())).join(', ') + '.'); return; }
    if (head === 'static') { body.split(',').map(x => x.trim()).filter(Boolean).forEach(st => { if (/^COST\d=/.test(st)) extras.push(`Costs ${st.split('=')[1]} Conviction (${st.startsWith('COST1') ? 'first' : 'second'} step).`); else if (st === 'UNSTABLE_BACK') extras.push('The back face: never offered on its own (the front is offered, and you pick the side when you gain it).'); else if (st !== 'PERSIST') extras.push(`A rule of its own, applied by the game (${st.replace(/_/g, ' ').toLowerCase()}).`); else extras.push('Not cleared at round end; activate it once a round while it is filled.'); }); return; }
    const words = opsWords(body);
    if (words) out.push([SECTION_LABEL[head] ?? head, words]);
  });
  return { out, extras, note };
}

const KIND_RULES = {
  skill: ['Fill it by placing dice that match its slots (drag them, or click the card to send them). When every required slot is filled it resolves.',
    'Filled Skills are cleared at the end of the round, ready to fill again next round.'],
  created: ['A created card: it is never offered in the road\'s offer and can\'t be sacrificed.'],
  component: ['A character card: it starts in play for its character and is never offered or sacrificed.'],
  rite: ['Offered at the start of a round, beside two Skills. Taking it resolves it once, right away; it is not kept.'],
  sanct: { Invocation: ['Kept for the rest of the journey. Use it once each round from the right panel by paying its Conviction cost.'],
    Boon: ['A permanent passive effect for the rest of the journey.'], Service: ['Happens once, when you choose it at the sanctuary.'] },
  enemy: ['Commit dice to its requirements and Conviction to its total; it is unmade the moment all are met (no hit points).',
    'Looming Affliction applies only while it is the adversary in front of you.',
    'Tribulation: at the end of each round it still stands, you suffer that much Despair. Fortitude absorbs Despair first.',
    'Any adversary can appear in any stretch (their Stretch column is ignored), in a random order, each once per journey; each stretch ends with its own Archon (the Archon whose Stretch column names it).',
    'Later stretches buff it: per stretch past the first, +1 die requirement (another of a face it already asks for; one more matching die if all match; any face if it asks for none), +1 Conviction and +1 Despair at round end (added to the base of scaling Tribulations too).'],
  character: ['Each stretch brings as many adversaries as this character\'s Path cards, then the Archon.'],
};

/** The collapsed "Mechanical clarifications" panel for a row. */
function clarifyBox(rec) {
  const kind = TABS[rec.tab].kind;
  if (kind === 'rule') return null;
  const id = gameIdFor(rec);
  const line = (window.UNMAKING_EFFECTS || {})[id] || '';
  const rules = window.UNMAKING_RULES || { kw: {}, sym: {} };
  const items = [];
  const li = (t, cls) => items.push(`<li${cls ? ` class="${cls}"` : ''}>${t}</li>`);

  if (line) {
    const { out, extras, note } = readMapping(line);
    out.forEach(([label, words]) => li(`<b>${esc(label)}:</b> ${esc(words.charAt(0).toUpperCase() + words.slice(1))}.`));
    extras.forEach(x => li(esc(x)));
    if (note) li(`<b>How the game reads it:</b> ${esc(note)}`, 'note');
  } else if (kind !== 'enemy' && kind !== 'character') li('<i>Not mapped into the game yet — mark it Update and ask Claude to implement the sheet.</i>');

  // keywords and slots
  if (kind === 'skill') {
    parseKeywords(val(rec, 'Keyword')).forEach(k => li(`<b>${esc(k)}</b> — ${esc(((rules.kw || {})[k] || KW_RULE[k] || '').replace(/^\w+ — /, ''))}`));
    const slots = parseSlots(val(rec, 'Dice slots'));
    if (slots.some(s => s.red)) li(`<b>Red slots</b> — ${esc((rules.sym || {}).Red ? rules.sym.Red.replace(/^.*? — /, '') : 'optional: pay them all together with the rest to resolve the red text.')} Clicking the card pays them too when you have the dice.`);
    if (slots.some(s => s.face === 0)) li(`<b>Matching slots</b> — ${esc((rules.sym || {}).Match ? rules.sym.Match.replace(/^.*? — /, '') : 'every matching slot takes dice of the same value.')}`);
    if (!slots.length) li('<b>No dice slots</b> — its text is always in effect; if it has an action, use its button (or click the card).');
    if (+val(rec, 'Sacrifice') > 0) li(`<b>Sacrifice ${+val(rec, 'Sacrifice')}</b> — to take it, forget that many of your other permanent Skills (not created, protected or temporary ones). If you can't, you can't take it.`);
    if (+val(rec, 'Duration') > 0) li(`<b>Duration ${+val(rec, 'Duration')}</b> — it lasts that many rounds (counting the round you take it) and is then forgotten, used or not.`);
  }
  if (kind === 'created' && id.startsWith('CR-tellstones')) li('There is a Tellstones card for every keyword: Prophecy lets you choose which keyword yours counts.');

  // the rules of its kind
  let kr = KIND_RULES[kind];
  if (kind === 'sanct') kr = KIND_RULES.sanct[val(rec, 'Type')] || [];
  (kr || []).forEach(t => li(esc(t)));
  if (kind === 'rite' && id === 'RT-harmony') li('<b>Only offered once you have an Unstable Skill</b> (it has nothing to flip otherwise).');
  if (kind === 'rite' && /offered/i.test(val(rec, 'Updated effect')) && /discard/i.test(val(rec, 'Updated effect'))) li('<b>Note:</b> “discard the offered Skills” does nothing now (the other offered Skills go back to the pool anyway), so the game uses the replacement shown above. Update the sheet text to match.', 'note');
  if (kind === 'sanct' && /restore.*fog.*rites/i.test(val(rec, 'Effect'))) li('<b>Never offered at the moment:</b> Rites are no longer carried, so there is no Fog to restore.', 'note');
  if (kind === 'character') {
    const cid = CHAR_FILE(val(rec, 'Name')).replace('char_', '');
    const paths = (window.PATH_CARDS || {})[cid === 'terror' ? 'forsaken' : cid === 'the_waves' ? 'the_wind' : cid] || 4;
    li(`<b>${paths} Path cards</b> → ${paths} adversaries in each of the three stretches, then an Archon.`);
    li('Starts with three Invocations: the Empty Palm and two more at random.');
    li('The ability itself is played by the game\'s own code for this character (see the Inspector in the game for notes).');
  }
  if (kind === 'enemy' && /archon/i.test(val(rec, 'Source'))) li('<b>Archon</b> — always the last adversary of a stretch (the Archon of the stretch in its Stretch column); unmaking the third Archon wins the journey (survive to the end of that round).');

  if (!items.length) return null;
  const d = document.createElement('details');
  d.className = 'clarify';
  d.innerHTML = `<summary>Mechanical clarifications</summary><ul>${items.join('')}</ul>`;
  return d;
}
