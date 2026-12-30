{
const { nextRound, names, capacity, repeats, tally, standings } = Engine;
const KEY = 'tennis-round-robin.v1';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
const nice = d => { const [y, m, x] = String(d).split('-').map(Number); return y && m && x ? new Date(y, m - 1, x).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
const many = (n, w) => n + ' ' + (n === 1 ? w : w === 'match' ? 'matches' : w + 's');
const tidy = s => String(s).trim().replace(/\s+/g, ' ').slice(0, 40);
const like = (a, b) => a.toLowerCase() === b.toLowerCase();
const SCORES = {
  games: ['Games won', 'Most games won across all matches', 'Games'],
  sets: ['Sets won', 'Most sets won across all matches', 'Sets'],
  points: ['Total points', 'Most points won across all matches', 'Points'],
  pct: ['Points % difference', 'Points won against opponents’ points', '% diff']
};
const LEVELS = ['Novice', 'Intermediate', 'High Intermediate', 'Advanced'];
const lv = x => (LEVELS.includes(x) ? x : '');
const lname = l => l || 'No level set';
const levelSelect = (id, val, more = '') => `<select id="${id}" ${more}><option value="">Level</option>${LEVELS.map(l => `<option${l === val ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
const rowWord = s => (s === 'games' || s === 'sets' ? 'Set' : 'Game');

/* ---------- saved data ---------- */
let db = { roster: [], events: [], draft: null }, canSave = true;
function check(d) {
  if (!d || !Array.isArray(d.roster) || !Array.isArray(d.events)) throw new Error('Not a backup from this app');
  const str = x => typeof x === 'string', list = Array.isArray;
  const okMatch = m => m && str(m.id) && list(m.a) && list(m.b) && list(m.rows) && m.rows.every(r => r && typeof r === 'object') && ['open', 'done', 'excluded'].includes(m.status);
  if (!d.roster.every(p => p && str(p.id) && str(p.name))) throw new Error('The player list in this backup is damaged');
  if (!d.events.every(t => t && str(t.id) && str(t.name) && SCORES[t.score] && list(t.players) && t.players.every(p => p && str(p.id) && str(p.name)) && list(t.teams) && list(t.pairs) && t.pairs.every(p => p && str(p.a) && str(p.b)) && (!t.setup || (list(t.setup.sel) && list(t.setup.teams) && t.setup.teams.length > 1 && t.setup.teamOf && typeof t.setup.teamOf === 'object')) && list(t.rounds) && t.rounds.every(r => r && list(r.matches) && r.matches.every(okMatch))))
    throw new Error('A tournament in this backup is damaged');
  return d;
}
try { const s = localStorage.getItem(KEY); if (s) db = { draft: null, ...check(JSON.parse(s)) }; }
catch (e) { try { const raw = localStorage.getItem(KEY); if (raw) localStorage.setItem(KEY + '.damaged', raw); } catch {} }
/* Older versions made every round up front. Rounds now come one shuffle at a time, so keep
   everything up to the first round without scores and drop the untouched ones after it. */
function byRound(t) {
  if (t.byRound) return t;
  if (!t.done) t.rounds.length = Math.min(t.rounds.length, t.rounds.reduce((x, r, i) => (r.matches.some(m => m.status !== 'open') ? i : x), -1) + 2);
  delete t.stale; t.byRound = true; return t;
}
/* Older versions had one court count for everyone. Split it between the levels playing. */
function splitCourts(x, players) {
  if (!x || x.courtsBy) return;
  const l = [...new Set(players.map(p => lv(p.level)))], n = Math.max(1, Math.floor((x.courts || 2) / Math.max(1, l.length)));
  x.courtsBy = Object.fromEntries(l.map(k => [k, n]));
}
const upgrade = t => { byRound(t); splitCourts(t, t.players); splitCourts(t.setup, t.players); };
db.events.forEach(upgrade);
if (db.draft) splitCourts(db.draft, db.draft.sel.map(id => db.roster.find(p => p.id === id)).filter(Boolean));
function save(t) {
  if (t) t.updated = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(db)); canSave = true; }
  catch { if (canSave) toast('This device is not letting the app save. Copy a backup before closing.'); canSave = false; }
}
let toastTimer;
function toast(m) { const el = $('toast'); el.textContent = m; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 3200); }

/* ---------- tournament helpers ---------- */
const isPairs = t => t.format === 'doubles' && t.partners === 'fixed';
const isTeams = t => t.format === 'singles' && t.rank === 'team';
const sizeOf = t => (t.format === 'doubles' && t.partners === 'rotating' ? 2 : 1);
const person = (t, id) => t.players.find(p => p.id === id);
const pname = (t, id) => person(t, id)?.name ?? 'Unknown';
const lines = (t, u) => { const p = t.pairs.find(x => x.id === u); return p ? [pname(t, p.a), pname(t, p.b)] : [pname(t, u)]; };
const sideNames = (t, s) => s.flatMap(u => lines(t, u));
const isOut = (t, u) => { const p = t.pairs.find(x => x.id === u); return p ? p.out || person(t, p.a)?.out || person(t, p.b)?.out : person(t, u)?.out; };
const units = t => (isPairs(t) ? t.pairs : t.players).map(x => x.id).filter(u => !isOut(t, u));
const lonely = t => (isPairs(t) ? t.players.filter(p => !p.out && !t.pairs.some(x => !x.out && (x.a === p.id || x.b === p.id))) : []);
/* A player's level, or a pair's: partners share one, and if it later changes the higher counts. */
const levelOf = (t, u) => { const p = t.pairs.find(x => x.id === u); return p ? LEVELS[Math.max(...[p.a, p.b].map(x => LEVELS.indexOf(person(t, x)?.level)))] || '' : lv(person(t, u)?.level); };
const grouped = (l, f) => [...LEVELS, ''].map(level => ({ level, items: l.filter(x => f(x) === level) })).filter(g => g.items.length);
const hasLevels = t => t.players.some(p => lv(p.level));
/* Every level has its own courts, one unless the coach says otherwise. */
const courtsFor = (x, level) => x.courtsBy?.[level] ?? 1;
const playing = t => grouped(units(t), u => levelOf(t, u)).map(g => g.level);
const totalCourts = t => playing(t).reduce((n, l) => n + courtsFor(t, l), 0);
const teamMap = t => (isTeams(t) ? Object.fromEntries(t.players.map(p => [p.id, p.team])) : {});
const allMatches = t => t.rounds.flatMap(r => r.matches);
const open = l => l.filter(m => m.status === 'open').length;
const fresh = r => r.matches.every(m => m.status === 'open');
const sitting = (t, r) => { const on = new Set(r.matches.flatMap(m => [...m.a, ...m.b])); return units(t).filter(u => !on.has(u)); };
const countLine = n => `<p class="count">No. of Players: <b>${n}</b></p>`;
const table = (t, teams = isTeams(t), level = null) => standings({
  entries: (teams ? t.teams : isPairs(t) ? t.pairs.map(p => ({ id: p.id, name: lines(t, p.id).join(' / '), out: isOut(t, p.id) })) : t.players).filter(x => level === null || levelOf(t, x.id) === level),
  matches: allMatches(t), score: t.score, keyOf: teams ? id => person(t, id)?.team : x => x
});
/* One table per level, or a single one for teams and for tournaments without levels. */
const tables = (t, teams = isTeams(t)) => (teams || !hasLevels(t) ? [{ level: null, rows: table(t, teams) }]
  : grouped(isPairs(t) ? t.pairs : t.players, x => levelOf(t, x.id)).map(({ level }) => ({ level, rows: table(t, false, level) })));
const winners = rows => rows.filter(r => r.rank === 1 && r.played);
const pctText = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
const valueText = (t, r) => (t.score === 'pct' ? pctText(r.value) : r.value);
const kind = t => (t.format === 'singles' ? (isTeams(t) ? 'Singles, team scoring' : 'Singles') : isPairs(t) ? 'Doubles, fixed partners' : 'Doubles, rotating partners');
const curRound = t => Math.max(0, t.rounds.length - 1);

/* ---------- where we are ---------- */
/* set-up in progress: a new tournament (kept if the app closes) or a saved one being edited */
let edit = null;
const D = () => (edit ? edit.d : db.draft);
let view = 'home', evId = null, tab = 'matches', roundAt = 0, installer = null, offline = false;
const ev = () => db.events.find(t => t.id === evId);
const framed = (() => { try { return window.top !== window; } catch { return true; } })();
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function go(v, id) { view = v; if (id) { evId = id; tab = ev().done ? 'standings' : 'matches'; roundAt = curRound(ev()); } render(); scrollTo(0, 0); }

const small = (act, label = 'Edit') => `<button class="mini" data-act="${act}">${label}</button>`;
/* big: a page of its own, with a large title. Otherwise the title stays small above the round or results. */
const top = (title, sub, back, extra = '', big = true) => `<header class="bar${big ? ' page' : ''}"><div class="wrap">${back ? `<button class="back" data-act="${back}" aria-label="Back"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M13 3 6 10l7 7"/></svg></button>` : ''}<div class="grow"><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>${extra}</div></header>`;
const opt = (name, val, cur, label, small, off) => `<label class="opt"${off ? ' style="opacity:.45"' : ''}><input type="radio" name="${name}" id="${name}-${val}" value="${val}"${cur === val ? ' checked' : ''}${off ? ' disabled' : ''}>${label}${small ? `<small>${small}</small>` : ''}</label>`;
const stepper = (id, label, v) => `<div class="step" role="group" aria-label="${label}"><button type="button" id="${id}-less" data-act="step" data-k="${id}" data-d="-1" aria-label="Fewer ${label}">−</button><output class="num">${v}</output><button type="button" id="${id}-more" data-act="step" data-k="${id}" data-d="1" aria-label="More ${label}">+</button></div>`;

/* ---------- home ---------- */
const home = () => `<div class="hero"><svg viewBox="0 330 390 454" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
  <path fill="#0c3454" d="M-3000 330H3390V1200H-3000Z"/><path fill="#134a71" d="M154 330H236L445 740H-55Z"/><path fill="#1b5f8f" d="M144 349H246L309 474H81Z"/>
  <g fill="none" stroke="#fff"><path stroke-width="1.5" d="M154.2 330H235.8"/><path stroke-width="1.8" d="M157 349.1H233"/><path stroke-width="4" d="M109.1 474.5H280.9"/><path stroke-width="3" d="M195 349.1V474.5"/></g>
  <path fill="#fff" d="M154 330H155.6L-46 740H-58ZM236 330H234.4L436 740H448ZM164 330H165.4L13 740H2ZM226 330H224.6L377 740H388Z"/><path fill="#fff" d="M-60 736H450V748H-60Z"/>
  <path fill="#061a2a" fill-opacity=".72" d="M113 374H277V388H113Z"/><path fill="none" stroke="#fff" stroke-width="3" d="M113 374H277M113 371V391M277 371V391"/>
  <ellipse class="shade" cx="292" cy="622" rx="46" ry="9" fill="#061a2a" fill-opacity=".6"/>
  <g class="ball"><circle cx="292" cy="540" r="46" fill="#57c68b"/><path fill="none" stroke="#fff" stroke-width="5" d="M258 509C284 520 292 552 276 583M326 571C300 560 292 528 308 497"/></g></svg>
  <img class="logo" src="logo.svg" width="104" height="52" alt="Rideau Sports Centre"><h1>Tennis <br>Tournament</h1><button class="go" data-act="new">Create new tournament</button></div><nav class="tabs home" aria-label="Main"><button data-act="list">Tournaments</button><button data-act="roster">Players</button><button data-act="settings">Settings</button></nav>`;

/* ---------- tournaments on this device ---------- */
function progress(t) {
  if (!t.rounds.length) return `Not started, ${many(t.players.length, 'player')}`;
  if (t.done) { const w = tables(t).map(g => [g.level, winners(g.rows).map(r => r.name).join(', ')]).filter(x => x[1]); return !w.length ? 'Finished' : w[0][0] === null ? 'Won by ' + w[0][1] : 'Winners: ' + w.map(([l, n]) => `${n} (${lname(l)})`).join(', '); }
  const m = allMatches(t); return `Round ${t.rounds.length}. ${open(m) ? many(open(m), 'match') + ' to score' : 'All matches scored'}`;
}
function listView() {
  const evs = [...db.events].sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.updated || 0) - (a.updated || 0));
  const group = (title, l, now) => (l.length ? `<section><h2>${title}</h2><ul class="events${now ? ' now' : ''}">${l.map(t => `<li><button class="t" data-act="open" data-id="${esc(t.id)}"><b>${esc(t.name)}</b><span class="soft small">${esc(nice(t.date))}. ${kind(t)}</span><span class="small st">${esc(progress(t))}</span></button></li>`).join('')}</ul></section>` : '');
  return top('Tournaments', '', 'home') + `<main class="wrap">${evs.length ? group('Current tournaments', evs.filter(t => !t.done), 1) + group('Past tournaments', evs.filter(t => t.done))
    : '<section><h2>No tournaments yet</h2><p class="soft">Tournaments you create on this device are listed here. Open a sample to see how scoring works.</p><div class="row"><button class="go" data-act="new">Create new tournament</button><button data-act="sample">Open a sample</button></div></section>'}</main>`;
}

/* ---------- settings ---------- */
function settings() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const how = framed ? 'You are trying a preview. It needs a connection. The installed version works without cell service or Wi-Fi.'
    : installed ? 'Installed on this device.'
    : ios ? 'In Safari, tap Share, then “Add to Home Screen”. After that it opens like any other app, with no signal needed.'
    : /android/i.test(navigator.userAgent) ? 'Open the browser menu and choose “Install app” or “Add to Home screen”.'
    : 'In Chrome or Edge, use the install icon in the address bar. In Safari on a Mac, choose File, then “Add to Dock”.';
  return top('Settings', '', 'home') + `<main class="wrap">
  <section><h2>Backup</h2><p class="soft">Everything is stored only on this device. Save a backup to keep a copy or move to another device.</p><div class="row"><button data-act="backup">Back up</button><button data-act="restore">Restore</button></div></section>
  <section><h2>${framed ? 'Preview' : 'Offline use'}</h2><p class="soft">${how}</p>${offline ? '<p><b>Saved for offline use.</b></p>' : ''}${installer ? '<button class="go" data-act="install">Install</button>' : ''}</section></main>`;
}

/* ---------- players ---------- */
let find = '';
const sorted = l => [...l].sort((a, b) => a.name.localeCompare(b.name));
/* A level belongs to the player, so every tournament still being played follows it. */
function setLevel(id, level) {
  const r = db.roster.find(p => p.id === id); if (r) r.level = level;
  for (const t of db.events) if (!t.done) {
    const p = person(t, id), k = t.setup?.known?.find(x => x.id === id); if (!p) continue;
    p.level = level; if (k) k.level = level; if (!t.rounds.length) applySetup(t, t.setup); t.updated = Date.now();
  }
}
function addRoster(name, level = '') {
  const old = db.roster.find(p => like(p.name, name)); if (old) return old;
  const p = { id: uid(), name, level }; db.roster.push(p); return p;
}
function rosterRows() {
  const l = sorted(db.roster).filter(p => p.name.toLowerCase().includes(find.toLowerCase()));
  return l.length ? `<ul class="list">${l.map(p => `<li><span class="nm">${esc(p.name)}<small class="${lv(p.level) ? 'soft' : 'unset'}">${lname(lv(p.level))}</small></span><button class="plain" data-act="rename" data-id="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">Edit</button></li>`).join('')}</ul>`
    : `<p class="soft">${db.roster.length ? 'New player. Choose a level, then tap Add.' : 'No players yet. Anyone you add to a tournament is saved here too.'}</p>`;
}
const roster = () => top('Players', `No. of Players: ${db.roster.length}`, 'home') + `<main class="wrap">
  <p class="note"><b>Everyone you’ve saved.</b> You can add any of them to any tournament. To see who’s in one tournament, open that tournament.</p>
  <form data-form="roster" class="combo"><input id="roster-name" aria-label="Find or add a player" placeholder="Find or add a player" autocomplete="off" maxlength="40" value="${esc(find)}">${levelSelect('lv-roster', '', 'aria-label="Level"')}<button class="go">Add</button></form>
  <section id="roster-rows">${rosterRows()}</section></main>`;

/* ---------- type-ahead: picking a name fills the box, Add puts them in ---------- */
const combo = { draft: { q: '', i: -1 }, late: { q: '', i: -1 } };
const taken = w => (w === 'draft' ? draftEvent(D()) : ev()).players;
function choices(w) {
  const q = combo[w].q.trim().toLowerCase(), inn = taken(w);
  const score = n => (n === q ? 0 : n.startsWith(q) ? 1 : n.split(' ').some(x => x.startsWith(q)) ? 2 : n.includes(q) ? 3 : 9);
  return sorted(db.roster).filter(p => !inn.some(x => x.id === p.id || like(x.name, p.name))).map(p => ({ name: p.name, level: lv(p.level), s: score(p.name.toLowerCase()) })).filter(p => p.s < 9).sort((a, b) => a.s - b.s);
}
const comboBox = (w, label) => `<form data-form="${w}" class="combo"><input id="add-${w}" data-combo="${w}" role="combobox" aria-expanded="false" aria-controls="opts-${w}" aria-autocomplete="list" aria-label="${label}" placeholder="${label}" value="${esc(combo[w].q)}" autocomplete="off" autocapitalize="words" maxlength="40">${levelSelect('lv-' + w, combo[w].level, `data-lv="${w}" aria-label="Level"`)}<button class="go" id="go-${w}">Add</button><ul id="opts-${w}" role="listbox" aria-label="Saved players" hidden></ul></form>`;
/* Typing or picking a saved player shows their level; it can be changed before adding. */
function syncLevel(w) {
  const c = combo[w], p = db.roster.find(x => like(x.name, tidy(c.q)));
  if (p && lv(p.level)) { c.level = p.level; c.auto = true; } else if (c.auto) { c.level = ''; c.auto = false; }
  $('lv-' + w).value = c.level || '';
}
function openCombo(w, on = true) {
  const ul = $('opts-' + w), inp = $('add-' + w); if (!ul) return;
  const c = combo[w], l = on ? choices(w) : [], q = tidy(c.q);
  const note = on && q && !l.length ? (taken(w).some(p => like(p.name, q)) ? 'Already in this tournament' : 'New player. Choose a level, then tap Add.') : '';
  ul.innerHTML = l.map((o, i) => `<li role="option" id="op-${w}-${i}" aria-selected="${i === c.i}" data-act="choose" data-w="${w}" data-i="${i}">${esc(o.name)}${o.level ? ` <small class="soft">${o.level}</small>` : ''}</li>`).join('') + (note ? `<li class="soft">${note}</li>` : '');
  ul.hidden = !ul.innerHTML; inp.setAttribute('aria-expanded', !ul.hidden);
  c.i >= 0 && l.length ? inp.setAttribute('aria-activedescendant', `op-${w}-${c.i}`) : inp.removeAttribute('aria-activedescendant');
  $(`op-${w}-${c.i}`)?.scrollIntoView({ block: 'nearest' });
}
function fill(w, i) { const c = combo[w], o = choices(w)[i]; if (!o) return; c.q = $('add-' + w).value = o.name; c.i = -1; syncLevel(w); openCombo(w, false); }
function addTyped(w) {
  const c = combo[w], name = tidy(c.q); if (!name) return $('add-' + w).focus();
  if (taken(w).some(p => like(p.name, name))) return toast(`${name} is already in. Add an initial if this is someone else.`);
  const level = lv($('lv-' + w).value);
  if (!level) { toast(`Choose a level for ${name}, then tap Add.`); return $('lv-' + w).focus(); }
  const p = addRoster(name, level); if (p.level !== level) setLevel(p.id, level);
  Object.assign(c, { q: '', i: -1, level: '', auto: false });
  if (w === 'late') join(ev(), p); else { D().sel.push(p.id); save(); render(); toast(`${p.name} added.`); }
  /* Show them landing in the list. On a phone, leaving the box also puts the keyboard away. */
  if (!dlg.open) $((matchMedia('(pointer:coarse)').matches ? 'go-' : 'add-') + w)?.focus({ preventScroll: true });
  const b = document.querySelector(`main [data-id="${CSS.escape(p.id)}"]`); (b?.closest('li') || b)?.classList.add('new');
}

/* ---------- set-up ---------- */
const blank = () => ({ name: '', date: today(), format: 'singles', partners: 'rotating', rank: 'individual', score: 'games', courtsBy: {}, sel: [], teams: [{ id: 'A', name: 'Team A' }, { id: 'B', name: 'Team B' }], teamOf: {}, rounds: 0 });
function draftEvent(d) {
  const seen = {}, team = l => { const n = seen[l] = (seen[l] ?? -1) + 1; return d.teams[(n + Math.max(0, LEVELS.indexOf(l))) % d.teams.length].id; };
  const players = d.sel.map(id => db.roster.find(p => p.id === id) || d.known?.find(p => p.id === id)).filter(Boolean).map(p => { const level = lv(p.level), auto = team(level); return { id: p.id, name: p.name, level, team: d.teams.some(t => t.id === d.teamOf[p.id]) ? d.teamOf[p.id] : auto }; });
  const pairs = [];
  if (d.format === 'doubles' && d.partners === 'fixed') for (const { items: l } of grouped(players, p => p.level)) for (let i = 0; i + 1 < l.length; i += 2) pairs.push({ id: 'pair-' + l[i].id, a: l[i].id, b: l[i + 1].id });
  return { id: uid(), name: d.name, date: d.date, format: d.format, partners: d.partners, rank: d.rank, score: d.score, courtsBy: { ...d.courtsBy }, players, pairs, teams: d.format === 'singles' && d.rank === 'team' ? d.teams.map(x => ({ ...x })) : [], rounds: [] };
}
/* Players only meet others of their level, so each level needs enough of its own. */
const levelGroups = t => grouped(units(t), u => levelOf(t, u)).map(({ level, items }) => ({ level, units: items, cap: capacity({ units: items, size: sizeOf(t), teamOf: teamMap(t) }) }));
function enough(t) {
  if (levelGroups(t).some(g => g.cap)) return '';
  const same = hasLevels(t) ? ' of the same level' : '';
  if (isTeams(t) && units(t).length > 1) return `Put players${same} in at least 2 teams.`;
  return isPairs(t) ? `Add at least 4 players${same} to make 2 pairs.` : `Add at least ${2 * sizeOf(t)} players${same}.`;
}
/* Levels that will sit out until they have enough. */
function shortLevels(t) {
  if (!hasLevels(t) || enough(t)) return '';
  const l = levelGroups(t).filter(g => !g.cap).map(g => (isTeams(t) && g.units.length > 1 ? `${lname(g.level)} needs players in 2 teams` : `${lname(g.level)} needs ${many(isPairs(t) ? 1 : 2 * sizeOf(t) - g.units.length, isPairs(t) ? 'more pair' : 'more player')}`));
  return l.length ? `<p class="note">${l.join('. ')}. They sit out until then.</p>` : '';
}
const unsetNote = l => { const n = l.filter(p => !p.out && !lv(p.level)); return n.length ? `<section class="note"><p><b>Set a level for:</b></p><ul class="list">${n.map(p => `<li><span class="nm">${esc(p.name)}</span>${levelSelect('ul-' + esc(p.id), '', `data-level="${esc(p.id)}" style="width:52%" aria-label="Level for ${esc(p.name)}"`)}</li>`).join('')}</ul></section>` : ''; };
/* Put saved set-up options onto a tournament that hasn't started. */
function applySetup(t, d) {
  const n = draftEvent(d); d.known = n.players.map(({ id, name, level }) => ({ id, name, level }));
  n.teams.forEach((x, i) => (x.name = tidy(x.name) || 'Team ' + (i + 1)));
  return Object.assign(t, n, { id: t.id || n.id, name: tidy(d.name) || (d.format === 'singles' ? 'Singles round robin' : 'Doubles round robin'), setup: d });
}
function newEvent() {
  const d = D(), t = draftEvent(d);
  const about = d.format === 'singles' ? (d.rank === 'team' ? 'Each player’s score counts for their team.' : 'Each player is ranked on their own.') : d.partners === 'fixed' ? 'Partners stay together. Both get the full team score, and the pair is ranked.' : 'Partners change each round. Both partners get the full team score, and each player is ranked.';
  return top(edit ? 'Edit tournament' : 'New tournament', '', 'leave') + `<main class="wrap form">
  <section class="opts"><label>Tournament name<input id="d-name" data-d="name" value="${esc(d.name)}" placeholder="Saturday round robin" maxlength="60" autocomplete="off"></label><label>Date<input id="d-date" data-d="date" type="date" value="${esc(d.date)}"></label></section>
  <section><h2>Players</h2>${countLine(t.players.length)}${comboBox('draft', 'Type a player’s name')}
  ${t.players.length ? grouped(t.players, p => p.level).map(g => `<div class="lvl"><h3>${lname(g.level)} <span class="soft">${g.items.length}</span></h3><div class="chips">${g.items.map(p => `<button class="chip" data-act="unpick" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">${esc(p.name)}<svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg></button>`).join('')}</div></div>`).join('') : '<p class="soft small">You can also add players later.</p>'}${unsetNote(t.players)}</section>
  ${courtsBox(t)}
  <fieldset><legend><h2>Format</h2></legend><div class="opts two">${opt('format', 'singles', d.format, 'Singles')}${opt('format', 'doubles', d.format, 'Doubles')}</div>
  <div class="opts two">${d.format === 'singles' ? opt('rank', 'individual', d.rank, 'Individuals') + opt('rank', 'team', d.rank, 'Teams') : opt('partners', 'rotating', d.partners, 'Rotating partners') + opt('partners', 'fixed', d.partners, 'Fixed partners')}</div><p class="soft small">${about}</p></fieldset>
  ${isPairs(t) && t.players.length ? `<section><div class="row"><h2 class="grow">Pairs</h2></div>${t.pairs.length ? `<ul class="list">${t.pairs.map((p, i) => `<li><span class="num" style="font-size:24px;width:24px">${i + 1}</span><div class="nm"><small class="soft">${lname(levelOf(t, p.id))}</small><div class="row no">${[p.a, p.b].map((u, k) => `<select id="slot-${2 * i + k}" data-slot="${esc(u)}" aria-label="Pair ${i + 1}, player ${k + 1}">${t.players.filter(q => q.level === person(t, u).level).map(q => `<option value="${esc(q.id)}"${q.id === u ? ' selected' : ''}>${esc(q.name)}</option>`).join('')}</select>`).join('')}</div></div></li>`).join('')}</ul>` : ''}${t.pairs.length > 1 ? '<button data-act="random">Pick partners at random</button>' : ''}${lonely(t).length ? `<p class="note">${esc(lonely(t).map(p => p.name).join(', '))} ${lonely(t).length > 1 ? 'need partners' : 'needs a partner'} of the same level. You can add one later.</p>` : ''}</section>` : ''}
  ${isTeams(t) ? `<section><div class="row"><h2 class="grow">Teams</h2>${stepper('teams', 'teams', d.teams.length)}</div><div class="opts two">${d.teams.map((x, i) => `<input id="tn-${i}" data-tn="${i}" aria-label="Name of team ${i + 1}" value="${esc(x.name)}" maxlength="30">`).join('')}</div>${t.players.length ? `<ul class="list">${grouped(t.players, p => p.level).flatMap(g => g.items).map(p => `<li><span class="nm">${esc(p.name)}<small class="soft">${lname(p.level)}</small></span>${teamSelect(t, p, 'draft')}</li>`).join('')}</ul><button data-act="random">Pick teams at random</button>` : ''}${unevenTeams(t) ? '<p class="note">Teams are uneven, so the bigger team may play more. The app shows matches played for each team.' + (d.score === 'points' ? ' Points % difference is fairer here.' : '') + '</p>' : ''}</section>` : ''}
  <fieldset><legend><h2>Winner decided by</h2></legend><div class="opts two">${Object.entries(SCORES).map(([k, s]) => opt('score', k, d.score, s[0])).join('')}</div><p class="soft small">${SCORES[d.score][1]}.</p></fieldset>
  ${edit ? '' : '<button class="plain bad" data-act="discard">Clear and start over</button>'}
  <div class="savebar"><button class="go wide" data-act="save-event">Save tournament</button></div></main>`;
}
function courtsBox(t) {
  const G = levelGroups(t), n = totalCourts(t);
  const row = (l, i) => { const g = G.find(x => x.level === l); return !l && !g ? '' : `<li><span class="nm">${lname(l)}<small class="soft">${!g ? 'No players' : `${many(t.players.filter(p => !p.out && lv(p.level) === l).length, 'player')}. ${g.cap ? `Can fill ${many(g.cap, 'court')}` : 'Not enough to play yet'}`}</small></span>${stepper('court-' + i, `${lname(l)} courts`, courtsFor(t, l))}</li>`; };
  return `<section><h2>Courts</h2><p class="count">Courts in play: <b>${n}</b></p><ul class="list">${[...LEVELS, ''].map(row).join('')}</ul><p class="soft small">Each level plays on its own courts. Extra players sit out and go first in the next round.</p></section>`;
}
/* A saved tournament before its match-ups exist. */
function readyView(t) {
  const need = enough(t), wait = lonely(t), fact = (k, v) => `<div><span class="soft small">${k}</span><b>${v}</b></div>`;
  const who = isPairs(t) ? [...t.pairs.map(p => p.id), ...wait.map(p => p.id)] : t.players.map(p => p.id);
  const tag = u => (isTeams(t) ? t.teams.find(x => x.id === person(t, u).team)?.name ?? '' : wait.some(p => p.id === u) ? 'Needs a partner' : '');
  return top(t.name, nice(t.date), 'list', small('edit')) + `<main class="wrap form">
  <div class="facts">${fact('Format', kind(t))}${fact('Winner decided by', SCORES[t.score][0])}${fact('Courts in play', totalCourts(t))}${fact('No. of Players', t.players.length)}</div>
  <section><h2>${isPairs(t) ? 'Pairs' : 'Players'}</h2>${who.length ? grouped(who, u => levelOf(t, u)).map(g => `<div class="lvl"><h3>${lname(g.level)}${isPairs(t) ? '' : ` <span class="soft">${g.items.length}</span>`}<span class="side-note">${many(courtsFor(t, g.level), 'court')}</span></h3><ul class="names">${g.items.map(u => `<li>${esc(lines(t, u).join(' / '))}${tag(u) ? `<small class="soft">${esc(tag(u))}</small>` : ''}</li>`).join('')}</ul></div>`).join('') : '<p class="soft">None yet. Tap Edit to add them.</p>'}</section>
  ${unsetNote(t.players)}${need ? `<p class="note">${need}</p>` : shortLevels(t)}
  <button class="plain bad" data-act="delete">Delete tournament</button>
  <div class="savebar"><button class="go wide" data-act="shuffle"${need ? ' disabled' : ''}>Shuffle players for round 1</button></div></main>`;
}
const unevenTeams = t => { const c = t.teams.map(x => t.players.filter(p => p.team === x.id && !p.out).length); return t.players.length > 0 && Math.max(...c) !== Math.min(...c); };
const teamSelect = (t, p, where) => `<select style="width:46%" id="team-${esc(p.id)}" data-team="${esc(p.id)}" data-where="${where}" aria-label="Team for ${esc(p.name)}">${t.teams.map(x => `<option value="${esc(x.id)}"${x.id === p.team ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;

/* ---------- tournament ---------- */
function eventView() {
  const t = ev(); if (!t) { view = 'list'; return listView(); }
  if (!t.rounds.length) return readyView(t);
  const tabs = t.done ? { standings: 'Results', matches: 'Matches' } : { matches: 'Matches', standings: 'Standings', players: 'Players' };
  if (!tabs[tab] && (t.done || tab !== 'options')) tab = 'standings';
  const wait = lonely(t);
  return top(t.name, `${nice(t.date)}. ${kind(t)}`, tab === 'options' ? 'close-edit' : 'list', t.done || tab === 'options' ? '' : small('open-edit'), false) + `<nav class="tabs" aria-label="Tournament">${Object.entries(tabs).map(([k, v]) => `<button data-act="tab" data-id="${k}"${tab === k ? ' aria-current="page"' : ''}>${v}</button>`).join('')}</nav><main class="wrap">
  ${wait.length && !t.done && tab === 'players' ? `<section class="note"><p><b>${esc(wait.map(p => p.name).join(', '))}</b> ${wait.length > 1 ? 'have' : 'has'} no partner yet.</p>${pairable(t).length ? '<button data-act="pair-up">Choose partners</button>' : '<p>Add another player of the same level to make a pair.</p>'}</section>` : ''}
  ${{ matches, standings: standView, players: playersView, options: optionsView }[tab](t)}</main>`;
}
function matches(t) {
  const last = t.rounds.length - 1; roundAt = Math.max(0, Math.min(roundAt, last));
  const r = t.rounds[roundAt], sit = t.done || roundAt < last ? [] : sitting(t, r), next = last + 2;
  const end = `<button class="wide" data-act="finish"${allMatches(t).some(m => m.status === 'done') ? '' : ' disabled'}>Finish tournament</button>`;
  const levels = [...LEVELS, ''].filter(l => r.matches.some(m => lv(m.level) === l) || sit.some(u => levelOf(t, u) === l)), plain = levels.length === 1 && !levels[0];
  return `<section><div class="round-head${t.rounds.length > 3 ? ' many' : ''}"><h2>Round ${roundAt + 1}</h2><div class="rounds" role="group" aria-label="Rounds">${t.rounds.map((q, i) => `<button id="rd-${i}" data-act="round" data-i="${i}" aria-label="Round ${i + 1}" class="${open(q.matches) ? '' : 'done'}"${i === roundAt ? ' aria-current="true"' : ''}>${i + 1}</button>`).join('')}</div></div>
  <div class="lvls">${levels.map(l => { const ms = r.matches.filter(m => lv(m.level) === l), out = sit.filter(u => levelOf(t, u) === l);
    return `<div class="lvl">${plain ? '' : `<h3>${lname(l)}</h3>`}${ms.length ? `<div class="courts">${ms.map(m => court(t, m, r.matches.indexOf(m))).join('')}</div>` : ''}${out.length ? `<p class="sit"><b>Sitting out:</b> ${esc(out.map(u => lines(t, u).join(' / ')).join(', '))}</p>` : ''}</div>`; }).join('')}</div></section>
  ${!t.done && roundAt === last ? shortLevels(t) : ''}
  ${t.done ? '' : roundAt < last ? `<button class="wide" data-act="round" data-i="${last}">Go to round ${last + 1}</button>`
    : !open(r.matches) ? `<div class="savebar over"><button class="go wide" data-act="shuffle">Shuffle players for round ${next}</button>${end}</div>`
    : `<section><button class="wide" data-act="shuffle">Shuffle players for round ${next}</button>${fresh(r) ? `<div class="row"><button class="grow" data-act="reshuffle">Shuffle round ${last + 1} again</button><button class="plain bad" data-act="undo-round">Remove round</button></div>` : ''}${end}</section>`}`;
}
function court(t, m, i) {
  const s = tally(m.rows, t.score), done = m.status === 'done', off = m.status === 'excluded', set = rowWord(t.score) === 'Set';
  const side = (ids, v, w) => `<span class="side${done && w ? ' win' : ''}"><span class="who">${ids.map(u => lines(t, u).map(esc).join('&nbsp;/ ') + (isOut(t, u) && !done ? ' <small>(withdrew)</small>' : '')).join('&nbsp;/ ')}</span>${done ? `<span class="num">${v}</span>` : ''}</span>`;
  const detail = done && (m.rows.length > 1 || t.score === 'sets') ? m.rows.map(r => `${+r.a || 0}-${+r.b || 0}${r.tb ? ' tiebreak' : ''}`).join(', ') : '';
  const foot = done ? detail : off ? 'Not counted' : t.done ? 'No score' : '';
  return `<button class="court${off ? ' off' : ''}" id="m-${esc(m.id)}" data-act="match" data-id="${esc(m.id)}"${t.done ? ' disabled' : ''}><span class="cap"><span>Court ${m.court || i + 1}</span>${done ? `<span class="unit">${t.score === 'sets' ? 'Sets' : set ? 'Games' : 'Points'}</span>` : ''}</span><span class="card">${side(m.a, s.a, s.win > 0)}${side(m.b, s.b, s.win < 0)}${foot ? `<span class="foot">${foot}</span>` : done ? '' : '<span class="cta">Enter score</span>'}</span></button>`;
}
function rankTable(t, rows) {
  const pct = t.score === 'pct', pts = pct || t.score === 'points';
  const line = r => (pct ? `Played ${r.played}. Won ${r.won}, lost ${r.lost}` : `Won ${r.won}, lost ${r.lost}. ${pts ? `${r.f} points for, ${r.a} against` : `${r.f} for, ${r.a} against`}`) + (r.shared ? '. Shared place' : r.by ? '. Ahead on ' + r.by : '');
  return `<table><thead><tr><th><span aria-label="Rank">#</span></th><th>${isTeams(t) && rows[0]?.team === undefined ? 'Team' : isPairs(t) ? 'Pair' : 'Player'}</th><th>${pct ? 'Points' : 'Played'}</th><th>${SCORES[t.score][2]}</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.rank === 1 && r.played ? 'lead' : ''}"><td>${r.played ? r.rank : '–'}</td><td><b>${esc(r.name)}</b><small>${r.out ? 'Withdrew. ' : ''}${r.played ? line(r) : 'Not played yet'}</small></td><td>${!pct ? r.played : r.played ? `<span aria-label="${r.f} for, ${r.a} against">${r.f}–${r.a}</span>` : '–'}</td><td class="main">${r.played ? valueText(t, r) : '–'}</td></tr>`).join('')}</tbody></table>`;
}
/* A winner's name fills the spotlight: its longest word sets the size, and longer names start smaller. */
const nameSize = n => `--fit:${Math.min(16, Math.max(...n.split(' ').map(w => w.length)))};--most:${n.length > 28 ? 34 : n.length > 14 ? 44 : n.length > 8 ? 58 : 80}px`;
const beam = i => `<svg class="beam" viewBox="0 0 390 232" preserveAspectRatio="none" aria-hidden="true"><path d="${i % 2 ? 'M226 0H270L344 232H48Z' : 'M120 0H164L348 232H46Z'}"/></svg><svg class="floor" viewBox="0 0 390 30" preserveAspectRatio="none" aria-hidden="true"><ellipse cx="195" cy="30" rx="172" ry="28"/></svg>`;
function standView(t) {
  const T = tables(t), team = isTeams(t), left = open(allMatches(t)), any = T.some(g => g.rows.some(r => r.played));
  const uneven = T.some(({ rows }) => { const l = rows.filter(r => !r.out); return rows.filter(r => r.played).length > 1 && new Set(l.map(r => r.played)).size > 1; });
  const cards = t.done ? T.map(g => ({ ...g, win: winners(g.rows) })).filter(g => g.win.length) : [];
  const withTeam = r => ({ ...r, name: `${r.name} (${t.teams.find(x => x.id === r.team)?.name ?? ''})` });
  const block = ({ level, rows }) => (level === null ? rankTable(t, rows) : `<div class="lvl"><h3>${lname(level)}</h3>${rankTable(t, rows)}</div>`);
  return `${cards.length ? `<div class="champs">${cards.map((g, i) => { const n = g.win.map(r => r.name).join(' and ').replaceAll(' / ', '\u00a0/ '); return `<div class="champ">${beam(i)}<h2>${g.level === null ? '' : lname(g.level) + ' '}${g.win.length > 1 ? (g.level === null ? 'Shared win' : 'shared win') : g.level === null ? 'Winner' : 'winner'}</h2><p class="big" style="${nameSize(n)}">${esc(n)}</p><p>${SCORES[t.score][0]}: <b>${valueText(t, g.win[0])}</b></p></div>`; }).join('')}</div>` : ''}
  <section><h2 class="lead-title">${t.done ? 'Final results' : 'Standings'}</h2><p class="soft">${SCORES[t.score][1]}.${t.done ? '' : left ? ` ${many(left, 'match')} still to score.` : ' All matches are in.'}</p>${T.map(block).join('')}</section>
  ${uneven && t.score !== 'pct' ? `<p class="note">Some have played more matches than others, which helps them in a total.${t.score === 'points' && !t.done ? ' You can switch to points % difference with Edit.' : ''}</p>` : ''}
  ${team ? `<section><h2>Players</h2>${tables(t, false).map(g => block({ level: g.level, rows: g.rows.map(withTeam) })).join('')}</section>` : ''}
  <div class="row"><button data-act="share">Share results</button>${t.done ? '<button class="plain bad" data-act="delete">Delete</button>' : `<button class="go" data-act="finish"${any ? '' : ' disabled'}>Finish tournament</button>`}</div>`;
}
function playersView(t) {
  const act = p => (t.done ? '' : p.out ? `<button class="plain" data-act="rejoin" data-id="${esc(p.id)}">Rejoin</button>` : `<button class="plain bad" data-act="withdraw" data-id="${esc(p.id)}" aria-label="Withdraw ${esc(p.name)}">Withdraw</button>`);
  const li = p => `<li><span class="nm">${esc(p.name)}${p.out ? ' <span class="soft">(withdrew)</span>' : ''}${isTeams(t) ? `<small class="soft">${esc(t.teams.find(x => x.id === p.team)?.name ?? '')}</small>` : ''}</span>${act(p)}</li>`;
  const lvl = (g, row) => `<div class="lvl">${hasLevels(t) ? `<h3>${lname(g.level)} <span class="soft">${g.items.length}</span></h3>` : ''}<ul class="list">${g.items.map(row).join('')}</ul></div>`;
  return `<section><h2>Players</h2>${countLine(t.players.filter(p => !p.out).length)}${comboBox('late', 'Type a player’s name')}<p class="soft small">New players join at the next shuffle.</p></section>
  ${unsetNote(t.players)}
  ${isPairs(t) ? `<section><h2>Pairs</h2>${grouped(t.pairs, p => levelOf(t, p.id)).map(g => lvl(g, p => `<li><span class="nm">${esc(lines(t, p.id).join(' / '))}${isOut(t, p.id) ? ' <span class="soft">(withdrew)</span>' : ''}</span>${isOut(t, p.id) ? `<button class="plain" data-act="pair-in" data-id="${esc(p.id)}">Rejoin</button>` : `<button class="plain bad" data-act="pair-out" data-id="${esc(p.id)}">Withdraw</button>`}</li>`)).join('')}</section>${lonely(t).length ? `<section><h2>Without a partner</h2>${grouped(lonely(t), p => lv(p.level)).map(g => lvl(g, li)).join('')}</section>` : ''}`
    : `<section>${grouped(t.players, p => lv(p.level)).map(g => lvl(g, li)).join('')}</section>`}`;
}
function optionsView(t) {
  const any = allMatches(t).some(m => m.status === 'done'), fam = s => (s === 'games' || s === 'sets' ? 1 : 2), q = repeats(allMatches(t).filter(m => m.status !== 'excluded'));
  const times = n => (n === 2 ? 'at most twice' : `up to ${n} times`);
  return `<section><h2>Details</h2><div class="opts"><label>Name<input id="o-name" data-o="name" value="${esc(t.name)}" maxlength="60"></label><label>Date<input id="o-date" data-o="date" type="date" value="${esc(t.date)}"></label></div></section>
  <fieldset><legend><h2>How the winner is decided</h2></legend><div class="opts">${Object.entries(SCORES).map(([k, s]) => opt('o-score', k, t.score, s[0], s[1], t.done || (any && fam(k) !== fam(t.score)))).join('')}</div>${any ? '<p class="soft small">Set scores can’t be converted to points once scores are in.</p>' : ''}</fieldset>
  ${courtsBox(t)}
  <section><h2>Match-ups so far</h2><p>${isPairs(t) || t.format === 'singles' ? `The same opponents ${q.opp <= 1 ? 'haven’t met twice' : 'have met ' + times(q.opp)}.` : `The same partners ${q.part <= 1 ? 'haven’t played together twice' : 'have played together ' + times(q.part)}. The same opponents ${q.opp <= 1 ? 'haven’t met twice' : 'have met ' + times(q.opp)}.`}</p></section>
  <section><h2>Ties</h2><p class="soft">${isPairs(t) || t.format === 'singles' ? 'Two level on score: the winner of their own match goes first.' : 'Two level on score: whoever did better when they faced each other goes first.'} Then ${t.score === 'pct' ? 'total points' : '% difference'} decides. If still level, they share the place.</p></section>
  <button class="bad" data-act="delete">Delete tournament</button>`;
}

function render() {
  const f = document.activeElement?.id, bar = document.querySelector('.rounds')?.scrollLeft;
  $('app').innerHTML = { home, list: listView, roster, settings, new: newEvent, event: eventView }[view]();
  if (f && f !== 'app') $(f)?.focus({ preventScroll: true });
  const rs = document.querySelector('.rounds'), c = rs?.querySelector('[aria-current]');
  if (c) { rs.scrollLeft = bar || 0; const a = c.offsetLeft - rs.offsetLeft; if (a < rs.scrollLeft || a + 60 > rs.scrollLeft + rs.clientWidth) rs.scrollLeft = a - 80; }
}

/* ---------- pop-up sheet ---------- */
let sheet = null;
const dlg = $('sheet');
function show(s) { sheet = s; draw(); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
function draw() { const f = document.activeElement?.id; dlg.innerHTML = `<div class="in">${sheet.html()}</div>`; if (f) $(f)?.focus({ preventScroll: true }); }
function shut() { sheet = null; if (dlg.open) dlg.close(); }
dlg.addEventListener('close', () => { sheet = null; });
dlg.addEventListener('click', e => { if (e.target === dlg) shut(); });
const ask = (title, text, yes, fn, bad) => show({ html: () => `<h2 id="sheet-title">${esc(title)}</h2><p>${esc(text)}</p><div class="row"><button class="${bad ? 'bad' : 'go'}" data-act="yes">${esc(yes)}</button><button data-act="shut">Cancel</button></div>`, yes: () => { shut(); fn(); } });

/* score entry */
function openMatch(id) {
  const t = ev(), m = allMatches(t).find(x => x.id === id);
  const s = { m, rows: m.rows.length ? m.rows.map(r => ({ ...r })) : [{ a: '', b: '' }], err: '' };
  s.html = () => {
    const word = rowWord(t.score), A = sideNames(t, m.a).join(' / '), B = sideNames(t, m.b).join(' / ');
    const cell = (i, k, who) => `<div class="pm"><button type="button" data-act="bump" data-i="${i}" data-k="${k}" data-d="-1" aria-label="One less for ${esc(who)}">−</button><input id="s-${i}-${k}" data-i="${i}" data-s="${k}" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" placeholder="0" aria-label="${esc(who)}, ${word.toLowerCase()} ${i + 1}" value="${esc(s.rows[i][k])}"><button type="button" data-act="bump" data-i="${i}" data-k="${k}" data-d="1" aria-label="One more for ${esc(who)}">+</button></div>`;
    return `<h2 id="sheet-title">Enter score</h2><div class="score"><div class="who">${esc(A)}</div><div class="who">${esc(B)}</div></div>
    ${s.rows.map((r, i) => `<div class="set"><div class="h"><span>${r.tb ? 'Match tiebreak' + (t.score === 'games' ? ' (counts as 1 game)' : '') : s.rows.length > 1 || word === 'Set' ? word + ' ' + (i + 1) : 'Points'}</span>${s.rows.length > 1 ? `<button type="button" class="plain" data-act="del-row" data-i="${i}">Remove</button>` : ''}</div><div class="score">${cell(i, 'a', A)}${cell(i, 'b', B)}</div></div>`).join('')}
    ${s.rows.length < 7 ? `<div class="row"><button type="button" data-act="add-row">Add ${word.toLowerCase()}</button>${word === 'Set' ? '<button type="button" data-act="add-tb">Add match tiebreak</button>' : ''}</div>` : ''}
    ${s.err ? `<p role="alert" class="note warn">${esc(s.err)}</p>` : ''}
    <button class="go wide" data-act="save-score">Save score</button>
    <div class="row">${m.status === 'open' ? '<button class="plain" data-act="swap">Change players</button><button class="plain" data-act="exclude">No-show: don’t count</button>' : `<button class="plain" data-act="clear">${m.status === 'excluded' ? 'Put match back' : 'Clear score'}</button>`}<button class="plain" data-act="shut">Cancel</button></div>`;
  };
  show(s);
}
/* swapping players by hand */
function openSwap(m) {
  const t = ev(), r = t.rounds.find(x => x.matches.includes(m)), all = [...new Set([...units(t).filter(u => levelOf(t, u) === lv(m.level)), ...m.a, ...m.b])];
  const where = u => { const i = r.matches.findIndex(x => x.a.includes(u) || x.b.includes(u)); return i < 0 ? 'sitting out' : 'court ' + (r.matches[i].court || i + 1); };
  const locked = new Set(r.matches.filter(x => x.status !== 'open').flatMap(x => [...x.a, ...x.b]));
  show({ m, html: () => `<h2 id="sheet-title">Change players</h2><p class="soft">${hasLevels(t) ? `Showing ${lv(m.level) || 'players with no level'}. ` : ''}Anyone already on another court in this round trades places.</p>${['a', 'b'].map(k => `<fieldset><legend>${k === 'a' ? 'Left side' : 'Right side'}</legend>${m[k].map((u, i) => `<select id="sw-${k}-${i}" data-swap="${k}" data-i="${i}" aria-label="${k === 'a' ? 'Left' : 'Right'} side, position ${i + 1}">${all.filter(v => !locked.has(v)).map(v => `<option value="${esc(v)}"${v === u ? ' selected' : ''}>${esc(lines(t, v).join(' / '))} (${where(v)})</option>`).join('')}</select>`).join('')}</fieldset>`).join('')}<button class="go wide" data-act="shut">Done</button>` });
}
/* People without a partner who share a level with someone else waiting. */
const pairable = t => grouped(lonely(t), p => lv(p.level)).filter(g => g.items.length > 1).flatMap(g => g.items);
function openPair() {
  const t = ev(), w = pairable(t), s = { a: w[0].id }, mates = () => w.filter(p => p.id !== s.a && lv(p.level) === lv(person(t, s.a).level));
  const sel = (k, l) => `<select id="pp-${k}" data-pp="${k}" aria-label="Partner ${k === 'a' ? 1 : 2}">${l.map(p => `<option value="${esc(p.id)}"${p.id === s[k] ? ' selected' : ''}>${esc(p.name)}${lv(p.level) ? ` (${p.level})` : ''}</option>`).join('')}</select>`;
  s.html = () => { const l = mates(); if (!l.some(p => p.id === s.b)) s.b = l[0].id; return `<h2 id="sheet-title">Choose partners</h2>${sel('a', w)}${sel('b', l)}<button class="go wide" data-act="do-pair">Make this pair</button><button class="plain" data-act="shut">Cancel</button>`; };
  show(s);
}
function openRename(id) {
  const p = db.roster.find(x => x.id === id);
  show({ id, html: () => `<h2 id="sheet-title">Edit player</h2><form data-form="rename" style="padding:0"><input id="rename" aria-label="Player name" value="${esc(p.name)}" maxlength="40" autocomplete="off"><label style="margin-top:14px">Level${levelSelect('rename-level', lv(p.level))}</label><div class="row" style="margin-top:16px"><button class="go">Save</button><button type="button" data-act="shut">Cancel</button><button type="button" class="plain bad" data-act="unroster" data-id="${esc(id)}">Remove player</button></div></form>` });
}

/* ---------- shuffling ---------- */
/* The set-up form's options, taken back from a tournament, so round 1 can be undone. */
function toSetup(t) {
  const inn = t.players.filter(p => !p.out), order = t.pairs.filter(p => !isOut(t, p.id)).flatMap(p => [p.a, p.b]);
  return { ...blank(), name: t.name, date: t.date, format: t.format, partners: t.partners, rank: t.rank, score: t.score, courtsBy: { ...t.courtsBy },
    sel: [...order, ...inn.map(p => p.id).filter(id => !order.includes(id))], teams: t.teams.length > 1 ? t.teams : blank().teams, teamOf: isTeams(t) ? teamMap(t) : {}, known: inn.map(({ id, name, level }) => ({ id, name, level })) };
}
/* One shuffle makes the round for every level: each level is matched on its own, on its own courts. */
function makeRound(t, old) {
  const last = t.rounds.at(-1), bare = l => l.map(({ a, b }) => ({ a, b })), size = sizeOf(t), teamOf = teamMap(t);
  const history = bare(allMatches(t).filter(m => m.status !== 'excluded')), sat = last ? sitting(t, last) : [], groups = levelGroups(t);
  const plan = {}, matches = []; let first = 1;
  groups.forEach(g => {
    const courts = courtsFor(t, g.level), from = first; first += courts;
    if (!g.cap) return;
    const mine = l => l.filter(m => [...m.a, ...m.b].some(u => g.units.includes(u))), H = mine(history), o = { units: g.units, size, teamOf, courts, history: H, sat };
    const was = old ? mine(bare(old.matches)) : [], key = x => JSON.stringify([g.units, g.units.map(u => teamOf[u]), courts, x]), had = t.plan?.[g.level];
    /* Rounds already thought out are used only while nothing they relied on has changed. */
    const x = nextRound(o, had?.key === key([...H, ...was]) ? [...had.queue, ...(was.length ? [{ matches: was }] : [])] : [], was.length ? { matches: was } : null);
    plan[g.level] = { key: key([...H, ...bare(x.round.matches)]), queue: x.queue };
    x.round.matches.forEach((m, i) => matches.push({ id: uid(), court: from + i, a: m.a, b: m.b, rows: [], status: 'open', level: g.level }));
  });
  t.rounds.push({ id: uid(), matches }); t.plan = plan; delete t.setup;
}
let shuffling = false;
function shuffleRound(t, again) {
  const why = enough(t); if (why) return toast(why);
  if (shuffling) return; shuffling = true; toast('Shuffling…');
  setTimeout(() => {
    shuffling = false;
    const old = again ? t.rounds.pop() : null; makeRound(t, old); save(t); go('event', t.id);
    toast(old && JSON.stringify(names(old)) === JSON.stringify(names(t.rounds.at(-1))) ? 'These are already the freshest match-ups.' : `Round ${t.rounds.length} is ready.`);
  }, 30);
}

/* ---------- backup and sharing ---------- */
const backupText = () => JSON.stringify({ app: 'tennis-round-robin', version: 1, roster: db.roster, events: db.events });
async function copy(text, ok) { try { await navigator.clipboard.writeText(text); toast(ok); } catch { show({ html: () => `<h2 id="sheet-title">Copy this text</h2><textarea id="copy-text" rows="10" readonly>${esc(text)}</textarea><button data-act="shut">Close</button>` }); } }
async function saveFile() {
  const name = `tennis-backup-${today()}.json`, f = new File([backupText()], name, { type: 'application/json' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 9000);
}
function restore(text) {
  let d; try { d = check(JSON.parse(text)); } catch (e) { sheet.err = e instanceof SyntaxError ? 'That isn’t a backup from this app.' : e.message + '.'; return draw(); }
  let add = 0, upd = 0;
  for (const p of d.roster) { const q = db.roster.find(q => q.id === p.id || like(q.name, p.name)); if (!q) db.roster.push({ id: p.id, name: p.name, level: lv(p.level) }); else if (!lv(q.level)) q.level = lv(p.level); }
  for (const t of d.events) { const i = db.events.findIndex(x => x.id === t.id); upgrade(t); if (i < 0) { db.events.push(t); add++; } else if ((t.updated || 0) > (db.events[i].updated || 0)) { db.events[i] = t; upd++; } }
  save(); shut(); render(); toast(`Restored ${many(add, 'tournament')}${upd ? `, updated ${upd}` : ''}.`);
}
function resultText(t) {
  return [`${t.name}, ${nice(t.date)}`, `${t.done ? 'Final standings' : 'Standings so far'} by ${SCORES[t.score][0].toLowerCase()}`, '',
    ...tables(t).flatMap(({ level, rows }) => { const l = rows.filter(r => r.played); return l.length ? [...(level === null ? [] : [lname(level)]), ...l.map(r => `${r.rank}. ${r.name}: ${valueText(t, r)}`), ''] : []; }),
    ...t.rounds.flatMap((r, i) => { const l = r.matches.filter(m => m.status === 'done'); return l.length ? [`Round ${i + 1}`, ...l.map(m => `${sideNames(t, m.a).join(' / ')} v ${sideNames(t, m.b).join(' / ')}: ${m.rows.map(q => `${+q.a || 0}-${+q.b || 0}`).join(', ')}`)] : []; })].join('\n');
}
function sample() {
  const N = ['Ana', 'Ben', 'Carla', 'Dev', 'Elena', 'Frank', 'Grace', 'Hugo'], d = blank();
  const t = { ...draftEvent(d), name: 'Sample: doubles social', format: 'doubles', partners: 'rotating', score: 'pct', teams: [], pairs: [], players: N.map((name, i) => ({ id: uid(), name, level: LEVELS[i < 4 ? 1 : 3] })) };
  t.byRound = true;
  for (let i = 0; i < 3; i++) makeRound(t);
  const S = [[21, 15], [18, 21], [21, 12], [21, 19], [16, 21]];
  t.rounds.slice(0, 3).flatMap(r => r.matches).slice(0, 5).forEach((m, i) => { m.rows = [{ a: S[i][0], b: S[i][1] }]; m.status = 'done'; });
  db.events.push(t); save(t); go('event', t.id);
}

/* ---------- actions ---------- */
/* Add someone to a saved tournament, started or not. False if they're already in. */
function enrol(t, p) {
  if (t.players.some(q => q.id === p.id || like(q.name, p.name))) return false;
  if (!t.rounds.length) { t.setup.sel.push(p.id); applySetup(t, t.setup); }
  else {
    const n = { id: p.id, name: p.name, level: lv(p.level) }, count = x => t.players.filter(q => q.team === x.id && !q.out).reduce((c, q) => c + (lv(q.level) === n.level ? 100 : 1), 0);
    if (isTeams(t)) n.team = [...t.teams].sort((a, b) => count(a) - count(b))[0].id;
    t.players.push(n);
  }
  save(t); return true;
}
function join(t, p) {
  if (!enrol(t, p)) return toast(`${p.name} is already in. Add an initial if this is someone else.`);
  render(); const n = person(t, p.id);
  if (isTeams(t)) show({ html: () => `<h2 id="sheet-title">Team for ${esc(n.name)}</h2>${teamSelect(t, n, 'event').replace('width:46%', '')}<button class="go wide" data-act="shut">Done</button>` });
  else toast(`${n.name} added.`);
}
const ACT = {
  update() { location.reload(); },
  home() { go('home'); }, list() { go('list'); }, settings() { go('settings'); },
  roster() { find = ''; go('roster'); },
  choose(d) { fill(d.w, +d.i); },
  leave() {
    if (!edit) return go('home');
    const back = () => { const id = edit.id; edit = null; go('event', id); };
    JSON.stringify(edit.d) === edit.was ? back() : ask('Leave without saving?', 'Your changes to this tournament will be lost.', 'Leave', back, 1);
  },
  new() { edit = null; Object.assign(combo.draft, { q: '', level: '', auto: false }); db.draft ||= blank(); save(); go('new'); },
  edit() { const t = ev(), d = structuredClone(t.setup); d.name = t.name; edit = { id: t.id, d, was: JSON.stringify(d) }; Object.assign(combo.draft, { q: '', level: '', auto: false }); go('new'); },
  'open-edit'() { tab = 'options'; render(); scrollTo(0, 0); }, 'close-edit'() { ACT.tab({ id: 'matches' }); },
  open(d) { Object.assign(combo.late, { q: '', level: '', auto: false }); go('event', d.id); }, sample, shut, yes() { sheet.yes(); },
  tab(d) { tab = d.id; if (tab === 'matches') roundAt = curRound(ev()); render(); scrollTo(0, 0); },
  round(d) { roundAt = +d.i; render(); },
  async install() { installer.prompt(); await installer.userChoice; installer = null; render(); },
  /* roster */
  rename(d) { openRename(d.id); },
  unroster(d) { const p = db.roster.find(x => x.id === d.id); ask(`Remove ${p.name}?`, 'They come off your saved list. Past tournaments keep their results.', 'Remove', () => { db.roster = db.roster.filter(x => x !== p); if (db.draft) db.draft.sel = db.draft.sel.filter(x => x !== p.id); save(); render(); }, 1); },
  /* set-up */
  unpick(d) { const s = D(); s.sel = s.sel.filter(x => x !== d.id); save(); render(); },
  random() { const d = D(); for (let i = d.sel.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [d.sel[i], d.sel[j]] = [d.sel[j], d.sel[i]]; } d.teamOf = {}; for (const p of draftEvent(d).players) d.teamOf[p.id] = p.team; save(); render(); },
  step(x) {
    const by = +x.d, lim = (v, a, b) => Math.max(a, Math.min(b, v));
    if (x.k.startsWith('court-')) { const o = view === 'new' ? D() : ev(), l = LEVELS[+x.k.slice(6)] || ''; o.courtsBy = { ...o.courtsBy, [l]: lim(courtsFor(o, l) + by, 1, 20) }; save(view === 'new' ? null : o); return render(); }
    const d = D();
    if (x.k === 'teams') { const n = lim(d.teams.length + by, 2, 8); while (d.teams.length < n) { const c = 'ABCDEFGH'[d.teams.length]; d.teams.push({ id: c, name: 'Team ' + c }); } d.teams.length = n; d.teamOf = {}; }
    save(); render();
  },
  discard() { ask('Clear this form?', 'Your saved players stay on the Players page.', 'Clear', () => { db.draft = blank(); save(); render(); scrollTo(0, 0); }, 1); },
  'save-event'() {
    const d = D(); let t = edit && db.events.find(x => x.id === edit.id);
    if (!t) db.events.push(t = {});
    applySetup(t, d); t.byRound = true; if (edit) edit = null; else db.draft = null;
    save(t); try { navigator.storage?.persist?.().catch(() => {}); } catch {}
    go('event', t.id); toast('Tournament saved.');
  },
  shuffle() {
    const t = ev(), n = t.rounds.length ? open(t.rounds.at(-1).matches) : 0;
    n ? ask(`Shuffle for round ${t.rounds.length + 1}?`, `Round ${t.rounds.length} still has ${many(n, 'match')} without a score. You can go back and enter ${n === 1 ? 'it' : 'them'} later.`, 'Shuffle', () => shuffleRound(t)) : shuffleRound(t);
  },
  reshuffle() { shuffleRound(ev(), true); },
  'undo-round'() { const t = ev(); ask(`Remove round ${t.rounds.length}?`, 'It has no scores yet. You can shuffle again whenever you’re ready.', 'Remove', () => { t.rounds.pop(); delete t.plan; if (!t.rounds.length) applySetup(t, toSetup(t)); save(t); go('event', t.id); }); },
  /* tournament */
  match(d) { openMatch(d.id); }, 'pair-up': openPair,
  bump(d) { const r = sheet.rows[+d.i]; r[d.k] = Math.max(0, Math.min(999, (+r[d.k] || 0) + +d.d)); $(`s-${d.i}-${d.k}`).value = r[d.k]; },
  'add-row'() { sheet.rows.push({ a: '', b: '' }); draw(); }, 'add-tb'() { sheet.rows.push({ a: '', b: '', tb: true }); draw(); },
  'del-row'(d) { sheet.rows.splice(+d.i, 1); draw(); },
  'save-score'() {
    const t = ev(), rows = sheet.rows.filter(r => r.a !== '' || r.b !== '').map(r => ({ a: +r.a || 0, b: +r.b || 0, ...(r.tb ? { tb: true } : {}) })).filter(r => r.a || r.b);
    if (!rows.length) { sheet.err = 'Enter a score first.'; return draw(); }
    if (rows.some(r => r.tb && r.a === r.b)) { sheet.err = 'A match tiebreak needs a winner.'; return draw(); }
    Object.assign(sheet.m, { rows, status: 'done' }); save(t); shut(); render(); toast('Score saved.');
  },
  clear() { Object.assign(sheet.m, { rows: [], status: 'open' }); save(ev()); shut(); render(); },
  exclude() { Object.assign(sheet.m, { rows: [], status: 'excluded' }); save(ev()); shut(); render(); toast('This match won’t count.'); },
  swap() { openSwap(sheet.m); },
  'do-pair'() { const t = ev(), { a, b } = sheet; if (a === b) return toast('Choose two different players.'); t.pairs.push({ id: 'pair-' + uid(), a, b }); save(t); shut(); render(); },
  withdraw(d) { const t = ev(), p = person(t, d.id); ask(`Withdraw ${p.name}?`, 'Scores already entered still count. They’re left out from the next shuffle.', 'Withdraw', () => { p.out = true; save(t); render(); }); },
  rejoin(d) { const t = ev(); person(t, d.id).out = false; save(t); render(); },
  'pair-out'(d) { const t = ev(); ask('Withdraw this pair?', 'Scores already entered still count. They’re left out from the next shuffle.', 'Withdraw', () => { const p = t.pairs.find(x => x.id === d.id); person(t, p.a).out = person(t, p.b).out = p.out = true; save(t); render(); }); },
  'pair-in'(d) { const t = ev(), p = t.pairs.find(x => x.id === d.id); person(t, p.a).out = person(t, p.b).out = p.out = false; save(t); render(); },
  finish() { const t = ev(), n = allMatches(t).filter(m => m.status === 'open').length; ask('Finish tournament?', (n ? `${many(n, 'match')} without a score won’t count. ` : '') + 'It moves to past tournaments, where results can’t be edited.', 'Finish', () => { t.done = true; tab = 'standings'; save(t); render(); scrollTo(0, 0); }); },
  delete() { const t = ev(); ask(`Delete ${t.name}?`, 'All its scores go too. This can’t be undone.', 'Delete', () => { db.events = db.events.filter(x => x !== t); save(); go('list'); }, 1); },
  async share() { const x = resultText(ev()); if (!framed && navigator.share) { try { await navigator.share({ text: x }); return; } catch (e) { if (e.name === 'AbortError') return; } } copy(x, 'Results copied. Paste them into a message.'); },
  /* backup */
  backup() { show({ html: () => `<h2 id="sheet-title">Back up</h2><p>Includes ${many(db.roster.length, 'player')} and ${many(db.events.length, 'tournament')}.</p>${framed ? '' : '<button class="go wide" data-act="save-file">Save backup file</button>'}<button class="wide" data-act="copy-backup">Copy backup as text</button><button class="plain" data-act="shut">Close</button>` }); },
  'save-file': saveFile, 'copy-backup'() { copy(backupText(), 'Backup copied.'); },
  restore() { show({ err: '', html() { return `<h2 id="sheet-title">Restore</h2><p>This adds to what’s here. If a tournament is on both, the newer one is kept.</p><label>Backup file<input id="rs-file" type="file" accept=".json,application/json"></label><label>Or paste backup text<textarea id="rs-text" rows="4"></textarea></label>${this.err ? `<p role="alert" class="note warn">${esc(this.err)}</p>` : ''}<div class="row"><button class="go" data-act="do-restore">Restore</button><button data-act="shut">Cancel</button></div>`; } }); },
  async 'do-restore'() { const f = $('rs-file').files[0]; restore(f ? await f.text() : $('rs-text').value); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACT[b.dataset.act](b.dataset); });
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target.dataset.form;
  if (combo[f]) return addTyped(f);
  const input = e.target.querySelector('input'), name = tidy(input.value);
  if (!name) return input.focus();
  if (f === 'rename') {
    const id = sheet.id; if (db.roster.some(p => p.id !== id && like(p.name, name))) return toast('Someone already has that name.');
    db.roster.find(p => p.id === id).name = name;
    for (const t of db.events) { const p = person(t, id); if (p) { p.name = name; t.updated = Date.now(); } const k = t.setup?.known?.find(x => x.id === id); if (k) k.name = name; }
    setLevel(id, lv($('rename-level').value)); save(); shut(); return render();
  }
  const had = db.roster.some(p => like(p.name, name)), level = lv($('lv-roster').value);
  if (!had && !level) { toast(`Choose a level for ${name}, then tap Add.`); return $('lv-roster').focus(); }
  const p = addRoster(name, level);
  if (f === 'roster') { find = ''; save(); render(); toast(had ? `${p.name} is already saved. Use Edit to change them, or add an initial if this is someone else.` : `${p.name} added.`); }
});
document.addEventListener('input', e => {
  const x = e.target, d = x.dataset;
  if (d.combo) { combo[d.combo].q = x.value; combo[d.combo].i = -1; syncLevel(d.combo); openCombo(d.combo); }
  if (x.id === 'roster-name') { find = x.value.trim(); $('roster-rows').innerHTML = rosterRows(); }
  if (d.s) { x.value = x.value.replace(/\D/g, ''); sheet.rows[+d.i][d.s] = x.value; }
  if (d.d && view === 'new' && x.tagName === 'INPUT') { D()[d.d] = x.value; save(); }
  if (d.tn) { D().teams[+d.tn].name = x.value; save(); }
});
document.addEventListener('focusin', e => { if (e.target.dataset?.s) e.target.select(); });
/* The list opens on a tap, typing or the arrow keys. Focus alone must not open it: it would cover who was just added. */
document.addEventListener('click', e => { if (e.target.dataset?.combo) openCombo(e.target.dataset.combo); });
document.addEventListener('focusout', e => { if (e.target.dataset?.combo) openCombo(e.target.dataset.combo, false); });
/* Tapping a suggestion must not close the list before the tap lands. */
document.addEventListener('mousedown', e => { if (e.target.closest('[role=listbox]')) e.preventDefault(); });
document.addEventListener('keydown', e => {
  const w = e.target.dataset?.combo; if (!w) return;
  const c = combo[w], n = choices(w).length;
  if (e.key === 'Escape') openCombo(w, false);
  if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); c.i = e.key === 'ArrowDown' ? (c.i + 1) % n : (Math.max(c.i, 0) + n - 1) % n; openCombo(w); }
  if (e.key === 'Enter') { e.preventDefault(); c.i >= 0 ? fill(w, c.i) : addTyped(w); }
});
document.addEventListener('change', e => {
  const x = e.target, d = x.dataset, t = ev();
  if (x.type === 'radio') {
    if (x.name === 'o-score') { t.score = x.value; save(t); }
    else { D()[x.name] = x.value; save(); }
    return render();
  }
  /* No redraw while leaving a text box: it would swallow the tap that caused it. */
  if (d.tn) { const id = D().teams[+d.tn].id; document.querySelectorAll('select[data-team] option').forEach(o => { if (o.value === id) o.textContent = x.value; }); return; }
  if (d.o) { const v = d.o === 'name' ? tidy(x.value) : x.value; if (v) t[d.o] = v; else x.value = t[d.o]; save(t); document.querySelector('header h1').textContent = t.name; document.querySelector('header p').textContent = `${nice(t.date)}. ${kind(t)}`; return; }
  if (d.slot) { const s = D().sel, i = s.indexOf(d.slot), j = s.indexOf(x.value); [s[i], s[j]] = [s[j], s[i]]; save(); return render(); }
  if (d.team) { if (d.where === 'draft') { for (const p of draftEvent(D()).players) D().teamOf[p.id] = p.team; D().teamOf[d.team] = x.value; save(); } else { person(t, d.team).team = x.value; save(t); } return render(); }
  if (d.pp) { sheet[d.pp] = x.value; draw(); }
  if (d.lv) { combo[d.lv].level = x.value; combo[d.lv].auto = false; }
  if (d.level) { setLevel(d.level, lv(x.value)); save(); return render(); }
  if (d.swap) {
    const m = sheet.m, r = t.rounds.find(q => q.matches.includes(m)), old = m[d.swap][+d.i], nu = x.value;
    for (const q of r.matches) for (const k of ['a', 'b']) q[k] = q[k].map(u => (u === old ? nu : u === nu ? old : u));
    save(t); render(); draw();
  }
});

/* ---------- offline and install ---------- */
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; if (view === 'settings') render(); });
if (!framed && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const first = !navigator.serviceWorker.controller;
  /* A newer copy has finished saving. This page keeps working on the old one until they choose to reload. */
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!first) $('update').innerHTML = '<div><span>New version ready</span><button data-act="update">Update</button></div>'; });
  /* An installed app can stay open for days, so look again each time it comes back into view. */
  document.addEventListener('visibilitychange', () => { if (!document.hidden) navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => {}); });
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { offline = true; const say = () => ($('toast').classList.contains('on') ? setTimeout(say, 1000) : toast('Saved for offline use.')); if (first) say(); if (view === 'settings') render(); }).catch(() => {});
}
render();
}
