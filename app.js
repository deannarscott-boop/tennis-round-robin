{
const { schedule, fullRounds, repeats, tally, standings } = Engine;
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
const rowWord = s => (s === 'games' || s === 'sets' ? 'Set' : 'Game');

/* ---------- saved data ---------- */
let db = { roster: [], events: [], draft: null }, canSave = true;
function check(d) {
  if (!d || !Array.isArray(d.roster) || !Array.isArray(d.events)) throw new Error('Not a backup from this app');
  const str = x => typeof x === 'string', list = Array.isArray;
  const okMatch = m => m && str(m.id) && list(m.a) && list(m.b) && list(m.rows) && m.rows.every(r => r && typeof r === 'object') && ['open', 'done', 'excluded'].includes(m.status);
  if (!d.roster.every(p => p && str(p.id) && str(p.name))) throw new Error('The player list in this backup is damaged');
  if (!d.events.every(t => t && str(t.id) && str(t.name) && SCORES[t.score] && list(t.players) && t.players.every(p => p && str(p.id) && str(p.name)) && list(t.teams) && list(t.pairs) && t.pairs.every(p => p && str(p.a) && str(p.b)) && list(t.rounds) && t.rounds.every(r => r && list(r.matches) && r.matches.every(okMatch))))
    throw new Error('A tournament in this backup is damaged');
  return d;
}
try { const s = localStorage.getItem(KEY); if (s) db = { draft: null, ...check(JSON.parse(s)) }; }
catch (e) { try { const raw = localStorage.getItem(KEY); if (raw) localStorage.setItem(KEY + '.damaged', raw); } catch {} }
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
const teamMap = t => (isTeams(t) ? Object.fromEntries(t.players.map(p => [p.id, p.team])) : {});
const setup = t => ({ units: units(t), size: sizeOf(t), teamOf: teamMap(t), courts: t.courts });
const allMatches = t => t.rounds.flatMap(r => r.matches);
const minUnits = t => 2 * sizeOf(t);
const newRounds = list => list.map(r => ({ id: uid(), matches: r.matches.map(m => ({ id: uid(), a: m.a, b: m.b, rows: [], status: 'open' })) }));
const table = (t, teams = isTeams(t)) => standings({
  entries: teams ? t.teams : isPairs(t) ? t.pairs.map(p => ({ id: p.id, name: lines(t, p.id).join(' / '), out: isOut(t, p.id) })) : t.players,
  matches: allMatches(t), score: t.score, keyOf: teams ? id => person(t, id)?.team : x => x
});
const pctText = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
const valueText = (t, r) => (t.score === 'pct' ? pctText(r.value) : r.value);
const kind = t => (t.format === 'singles' ? (isTeams(t) ? 'Singles, team scoring' : 'Singles') : isPairs(t) ? 'Doubles, fixed partners' : 'Doubles, rotating partners');
const curRound = t => { const i = t.rounds.findIndex(r => r.matches.some(m => m.status === 'open')); return i < 0 ? Math.max(0, t.rounds.length - 1) : i; };
const lastScored = t => t.rounds.reduce((x, r, i) => (r.matches.some(m => m.status !== 'open') ? i : x), -1);

/* ---------- where we are ---------- */
let view = 'home', evId = null, tab = 'matches', roundAt = 0, installer = null, offline = false;
const ev = () => db.events.find(t => t.id === evId);
const framed = (() => { try { return window.top !== window; } catch { return true; } })();
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function go(v, id) { view = v; if (id) { evId = id; tab = 'matches'; roundAt = curRound(ev()); } render(); scrollTo(0, 0); }

const top = (title, sub, back) => `<header class="bar"><div class="wrap">${back ? `<button class="back" data-act="home" aria-label="Back to tournaments"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M13 3 6 10l7 7"/></svg></button>` : ''}<div class="grow"><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div></div></header>`;
const opt = (name, val, cur, label, small, off) => `<label class="opt"${off ? ' style="opacity:.45"' : ''}><input type="radio" name="${name}" id="${name}-${val}" value="${val}"${cur === val ? ' checked' : ''}${off ? ' disabled' : ''}>${label}${small ? `<small>${small}</small>` : ''}</label>`;
const stepper = (id, label, v) => `<div class="step" role="group" aria-label="${label}"><button type="button" id="${id}-less" data-act="step" data-k="${id}" data-d="-1" aria-label="Fewer ${label}">−</button><output class="num">${v}</output><button type="button" id="${id}-more" data-act="step" data-k="${id}" data-d="1" aria-label="More ${label}">+</button></div>`;

/* ---------- home ---------- */
function home() {
  const evs = [...db.events].sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.updated || 0) - (a.updated || 0));
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const how = framed ? 'You are trying a preview. It needs a connection. The installed version works without cell service or Wi-Fi.'
    : ios ? 'In Safari, tap Share, then “Add to Home Screen”. After that it opens like any other app, with no signal needed.'
    : /android/i.test(navigator.userAgent) ? 'Open the browser menu and choose “Install app” or “Add to Home screen”.'
    : 'In Chrome or Edge, use the install icon in the address bar. In Safari on a Mac, choose File, then “Add to Dock”.';
  return top('Tennis round robin', 'Match-ups, scores and standings') + `<main class="wrap">
  <button class="go wide" data-act="new">${db.draft ? 'Continue new tournament' : 'New tournament'}</button>
  <section><h2>Tournaments</h2>${evs.length ? `<ul class="list">${evs.map(t => { const m = allMatches(t), d = m.filter(x => x.status !== 'open').length; const w = t.done ? table(t).filter(r => r.rank === 1 && r.played) : [];
    return `<li><button class="t" data-act="open" data-id="${esc(t.id)}"><b>${esc(t.name)}</b><span class="soft small">${esc(nice(t.date))}. ${kind(t)}. ${t.done ? (w.length ? 'Won by ' + esc(w.map(r => r.name).join(', ')) : 'Finished') : `${d} of ${m.length} matches scored`}</span></button></li>`; }).join('')}</ul>`
    : `<p class="soft">Nothing here yet. Start a tournament, or open a sample to see how scoring works.</p><button data-act="sample">Open a sample</button>`}</section>
  <section><h2>Your players</h2><p class="soft">${db.roster.length ? many(db.roster.length, 'player') + ' saved. Pick from them when you set up a tournament.' : 'Save your regulars once and pick them for each tournament.'}</p><div class="row"><button data-act="roster">Manage players</button></div></section>
  <section><h2>Backup</h2><p class="soft">Everything is stored only on this device. Save a backup to keep a copy or move to another device.</p><div class="row"><button data-act="backup">Back up</button><button data-act="restore">Restore</button></div></section>
  ${installed ? '' : `<section class="note"><h3>${framed ? 'Preview' : 'Install on this device'}</h3><p>${how}</p>${offline && !framed ? '<p><b>Saved for offline use.</b></p>' : ''}${installer ? '<button class="go" data-act="install">Install</button>' : ''}</section>`}
  </main>`;
}

/* ---------- roster ---------- */
const roster = () => top('Your players', 'Saved on this device', 1) + `<main class="wrap">
  <form data-form="roster" class="row no"><input id="roster-name" aria-label="Player name" placeholder="Player name" autocomplete="off" maxlength="40"><button class="go">Add</button></form>
  ${db.roster.length ? `<ul class="list">${sorted(db.roster).map(p => `<li><span class="nm">${esc(p.name)}</span><button class="plain" data-act="rename" data-id="${esc(p.id)}" aria-label="Rename ${esc(p.name)}">Rename</button><button class="plain bad" data-act="unroster" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">Remove</button></li>`).join('')}</ul>` : '<p class="soft">No players yet. Add names ahead of time, or on the day.</p>'}</main>`;
const sorted = l => [...l].sort((a, b) => a.name.localeCompare(b.name));
function addRoster(name) {
  const old = db.roster.find(p => like(p.name, name)); if (old) return old;
  const p = { id: uid(), name }; db.roster.push(p); return p;
}

/* ---------- set-up ---------- */
const blank = () => ({ name: '', date: today(), format: 'singles', partners: 'rotating', rank: 'individual', score: 'games', courts: 2, sel: [], teams: [{ id: 'A', name: 'Team A' }, { id: 'B', name: 'Team B' }], teamOf: {}, rounds: 0 });
function draftEvent(d) {
  const players = d.sel.map(id => db.roster.find(p => p.id === id)).filter(Boolean).map((p, i) => ({ id: p.id, name: p.name, team: d.teams.some(t => t.id === d.teamOf[p.id]) ? d.teamOf[p.id] : d.teams[i % d.teams.length].id }));
  const pairs = [];
  if (d.format === 'doubles' && d.partners === 'fixed') for (let i = 0; i + 1 < players.length; i += 2) pairs.push({ id: 'pair-' + players[i].id, a: players[i].id, b: players[i + 1].id });
  return { id: uid(), name: d.name, date: d.date, format: d.format, partners: d.partners, rank: d.rank, score: d.score, courts: d.courts, players, pairs, teams: d.format === 'singles' && d.rank === 'team' ? d.teams.map(x => ({ ...x })) : [], rounds: [] };
}
const fullOf = t => { const s = setup(t); return s.units.length < minUnits(t) ? 0 : fullRounds(s); };
const planned = (d, t) => d.rounds || Math.min(fullOf(t), 10);
function enough(t) {
  if (units(t).length < minUnits(t)) return isPairs(t) ? 'Add at least 4 players to make 2 pairs.' : sizeOf(t) === 2 ? 'Add at least 4 players.' : 'Add at least 2 players.';
  if (isTeams(t) && new Set(units(t).map(u => person(t, u).team)).size < 2) return 'Put players in at least 2 teams.';
  return '';
}
function newEvent() {
  const d = db.draft, t = draftEvent(d), full = fullOf(t), n = planned(d, t), need = enough(t);
  return top('New tournament', '', 1) + `<main class="wrap">
  <section class="opts"><label>Name<input id="d-name" data-d="name" value="${esc(d.name)}" placeholder="Saturday round robin" maxlength="60" autocomplete="off"></label><label>Date<input id="d-date" data-d="date" type="date" value="${esc(d.date)}"></label></section>
  <fieldset><legend><h2>Format</h2></legend><div class="opts two">${opt('format', 'singles', d.format, 'Singles')}${opt('format', 'doubles', d.format, 'Doubles')}</div>
  ${d.format === 'singles' ? `<div class="opts two">${opt('rank', 'individual', d.rank, 'Individuals', 'Each player is ranked')}${opt('rank', 'team', d.rank, 'Teams', 'Players score for a team')}</div>`
    : `<div class="opts two">${opt('partners', 'rotating', d.partners, 'Rotating partners', 'Each player is ranked')}${opt('partners', 'fixed', d.partners, 'Fixed partners', 'Each pair is ranked')}</div>`}</fieldset>
  <fieldset><legend><h2>How the winner is decided</h2></legend><div class="opts">${Object.entries(SCORES).map(([k, s]) => opt('score', k, d.score, s[0], s[1])).join('')}</div></fieldset>
  <section><h2>Players <span class="soft">${t.players.length || ''}</span></h2>
  <form data-form="draft-player" class="row no"><input id="draft-player" aria-label="New player name" placeholder="Add a new name" autocomplete="off" maxlength="40"><button>Add</button></form>
  ${db.roster.length ? `<p class="soft small">Tap everyone who is playing.</p><div class="chips">${sorted(db.roster).map(p => `<button id="chip-${esc(p.id)}" data-act="pick" data-id="${esc(p.id)}" aria-pressed="${d.sel.includes(p.id)}">${esc(p.name)}</button>`).join('')}</div><div class="row"><button class="plain" data-act="pick-all">Select all</button><button class="plain" data-act="pick-none">Clear</button></div>` : ''}</section>
  ${isPairs(t) && t.players.length ? `<section><div class="row"><h2 class="grow">Pairs</h2><button data-act="shuffle">Shuffle</button></div><ul class="list">${t.pairs.map((p, i) => `<li><span class="num" style="font-size:24px;width:24px">${i + 1}</span>${[0, 1].map(k => `<select id="slot-${2 * i + k}" data-slot="${2 * i + k}" aria-label="Pair ${i + 1}, player ${k + 1}">${t.players.map(q => `<option value="${esc(q.id)}"${q.id === (k ? p.b : p.a) ? ' selected' : ''}>${esc(q.name)}</option>`).join('')}</select>`).join('')}</li>`).join('')}</ul>${lonely(t).length ? `<p class="note warn">${esc(lonely(t)[0].name)} needs a partner. You can start without one and pair them up later.</p>` : ''}</section>` : ''}
  ${isTeams(t) ? `<section><div class="row"><h2 class="grow">Teams</h2>${stepper('teams', 'teams', d.teams.length)}</div><div class="opts">${d.teams.map((x, i) => `<input id="tn-${i}" data-tn="${i}" aria-label="Name of team ${i + 1}" value="${esc(x.name)}" maxlength="30">`).join('')}</div>${t.players.length ? `<ul class="list">${t.players.map(p => `<li><span class="nm">${esc(p.name)}</span>${teamSelect(t, p, 'draft')}</li>`).join('')}</ul><button data-act="shuffle">Shuffle teams</button>` : ''}${unevenTeams(t) ? '<p class="note">Teams are uneven, so the bigger team may play more. The app shows matches played for each team.' + (d.score === 'points' ? ' Points % difference is fairer here.' : '') + '</p>' : ''}</section>` : ''}
  <section><div class="row"><h2 class="grow">Courts</h2>${stepper('courts', 'courts', d.courts)}</div><div class="row"><h2 class="grow">Rounds</h2>${full ? stepper('rounds', 'rounds', n) : '<span class="soft">Add players first</span>'}</div>
  ${full ? `<p class="soft">${full === 1 ? '1 round lets' : full + ' rounds let'} everyone ${sizeOf(t) === 2 ? 'partner' : isTeams(t) ? 'play every opponent' : 'play'} ${isTeams(t) ? '' : 'everyone '}once.${n < full ? ' With fewer rounds, repeats are still avoided.' : n > full ? ' Extra rounds bring repeats.' : ''}</p>` : ''}</section>
  ${need ? `<p class="soft">${need}</p>` : ''}
  <button class="go wide" data-act="create"${need ? ' disabled' : ''}>Create match-ups</button>
  <button class="plain bad" data-act="discard">Discard this set-up</button></main>`;
}
const unevenTeams = t => { const c = t.teams.map(x => t.players.filter(p => p.team === x.id && !p.out).length); return t.players.length > 0 && Math.max(...c) !== Math.min(...c); };
const teamSelect = (t, p, where) => `<select style="width:46%" id="team-${esc(p.id)}" data-team="${esc(p.id)}" data-where="${where}" aria-label="Team for ${esc(p.name)}">${t.teams.map(x => `<option value="${esc(x.id)}"${x.id === p.team ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;

/* ---------- tournament ---------- */
function eventView() {
  const t = ev(); if (!t) { view = 'home'; return home(); }
  const tabs = { matches: 'Matches', standings: 'Standings', players: 'Players', options: 'Options' };
  const wait = lonely(t);
  return top(t.name, `${nice(t.date)}. ${kind(t)}`, 1) + `<nav class="tabs" aria-label="Tournament">${Object.entries(tabs).map(([k, v]) => `<button data-act="tab" data-id="${k}"${tab === k ? ' aria-current="page"' : ''}>${v}</button>`).join('')}</nav><main class="wrap">
  ${t.stale && !t.done && tab !== 'options' ? `<section class="note warn"><p><b>Players have changed.</b> Update the match-ups that haven’t been played yet.</p><button data-act="rebuild">Update match-ups</button></section>` : ''}
  ${wait.length && !t.done && tab === 'players' ? `<section class="note"><p><b>${esc(wait.map(p => p.name).join(', '))}</b> ${wait.length > 1 ? 'have' : 'has'} no partner yet.</p>${wait.length > 1 ? '<button data-act="pair-up">Choose partners</button>' : '<p>Add one more player to make a pair.</p>'}</section>` : ''}
  ${{ matches, standings: standView, players: playersView, options: optionsView }[tab](t)}</main>`;
}
function matches(t) {
  roundAt = Math.min(roundAt, t.rounds.length - 1);
  const r = t.rounds[Math.max(0, roundAt)]; if (!r) return '<p class="soft">No match-ups yet.</p>';
  const on = new Set(r.matches.flatMap(m => [...m.a, ...m.b])), sit = units(t).filter(u => !on.has(u));
  const left = allMatches(t).filter(m => m.status === 'open').length;
  return `<div class="rounds" role="group" aria-label="Rounds">${t.rounds.map((q, i) => `<button id="rd-${i}" data-act="round" data-i="${i}" aria-label="Round ${i + 1}" class="${q.matches.every(m => m.status !== 'open') ? 'done' : ''}"${i === roundAt ? ' aria-current="true"' : ''}>${i + 1}</button>`).join('')}</div>
  <section><h2>Round ${roundAt + 1} of ${t.rounds.length}</h2><div class="courts">${r.matches.map((m, i) => court(t, m, i)).join('')}</div>${sit.length ? `<p><b>Sitting out:</b> ${esc(sit.map(u => lines(t, u).join(' / ')).join(', '))}</p>` : ''}</section>
  ${r.matches.every(m => m.status !== 'open') ? (left ? `<button class="go wide" data-act="next">${roundAt === t.rounds.length - 1 ? 'Go to unscored matches' : 'Go to the next open round'}</button>` : `<button class="go wide" data-act="tab" data-id="standings">See standings</button>`) : ''}`;
}
function court(t, m, i) {
  const s = tally(m.rows, t.score), done = m.status === 'done', off = m.status === 'excluded', set = rowWord(t.score) === 'Set';
  const side = (ids, v, w) => `<span class="side${done && w ? ' win' : ''}">${ids.map(u => lines(t, u).map(n => `<span>${esc(n)}</span>`).join('') + (isOut(t, u) && !done ? '<small>(withdrew)</small>' : '')).join('')}${done ? `<span class="num">${v}</span>` : ''}</span>`;
  const detail = done && (m.rows.length > 1 || t.score === 'sets') ? m.rows.map(r => `${+r.a || 0}-${+r.b || 0}${r.tb ? ' tiebreak' : ''}`).join(', ') : '';
  return `<button class="court${off ? ' off' : ''}" id="m-${esc(m.id)}" data-act="match" data-id="${esc(m.id)}"${t.done ? ' disabled style="opacity:1"' : ''}><span class="cap"><span>Court ${i + 1}</span>${done ? `<span>${detail || (set ? 'Games' : 'Points')}</span>` : off ? '<span>Not counted</span>' : '<span class="cta">Enter score</span>'}</span><span class="play">${side(m.a, s.a, s.win > 0)}${side(m.b, s.b, s.win < 0)}</span></button>`;
}
function rankTable(t, rows) {
  const pts = t.score === 'pct' || t.score === 'points';
  return `<table><thead><tr><th><span aria-label="Rank">#</span></th><th>${isTeams(t) && rows[0]?.team === undefined ? 'Team' : isPairs(t) ? 'Pair' : 'Player'}</th><th>Played</th><th>${SCORES[t.score][2]}</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.rank === 1 && r.played ? 'lead' : ''}"><td>${r.played ? r.rank : '–'}</td><td><b>${esc(r.name)}</b><small>${r.out ? 'Withdrew. ' : ''}${r.played ? `Won ${r.won}, lost ${r.lost}. ${pts ? `${r.f} points for, ${r.a} against` : `${r.f} for, ${r.a} against`}` : 'Not played yet'}${!r.played ? '' : r.shared ? '. Shared place' : r.by ? '. Ahead on ' + r.by : ''}</small></td><td>${r.played}</td><td class="main">${r.played ? valueText(t, r) : '–'}</td></tr>`).join('')}</tbody></table>`;
}
function standView(t) {
  const rows = table(t), left = allMatches(t).filter(m => m.status === 'open').length, played = rows.filter(r => r.played), win = played.filter(r => r.rank === 1);
  const uneven = played.length > 1 && new Set(rows.filter(r => !r.out).map(r => r.played)).size > 1;
  return `${t.done && win.length ? `<div class="champ"><h3>${win.length > 1 ? 'Shared win' : 'Winner'}</h3><p class="big">${esc(win.map(r => r.name).join(' and '))}</p><p>${SCORES[t.score][0]}: ${valueText(t, win[0])}</p></div>` : ''}
  <section><h2>${t.done ? 'Final standings' : 'Standings'}</h2><p class="soft">${SCORES[t.score][1]}.${t.done ? '' : left ? ` ${many(left, 'match')} still to score.` : ' All matches are in.'}</p>${rankTable(t, rows)}</section>
  ${uneven && t.score !== 'pct' ? `<p class="note">Some have played more matches than others, which helps them in a total.${t.score === 'points' ? ' You can switch to points % difference in Options.' : ''}</p>` : ''}
  ${isTeams(t) ? `<section><h2>Players</h2>${rankTable(t, table(t, false).map(r => ({ ...r, name: `${r.name} (${t.teams.find(x => x.id === r.team)?.name ?? ''})` })))}</section>` : ''}
  <div class="row"><button data-act="share">Share results</button>${t.done ? '<button data-act="reopen">Reopen to edit</button>' : `<button class="go" data-act="finish"${played.length ? '' : ' disabled'}>Finish tournament</button>`}</div>`;
}
function playersView(t) {
  const act = p => (t.done ? '' : p.out ? `<button class="plain" data-act="rejoin" data-id="${esc(p.id)}">Rejoin</button>` : `<button class="plain bad" data-act="withdraw" data-id="${esc(p.id)}" aria-label="Withdraw ${esc(p.name)}">Withdraw</button>`);
  const li = p => `<li><span class="nm">${esc(p.name)}${p.out ? ' <span class="soft">(withdrew)</span>' : ''}</span>${act(p)}</li>`;
  const spare = db.roster.filter(p => !t.players.some(q => q.id === p.id || like(q.name, p.name)));
  return `${t.done ? '' : `<section><h2>Add a player</h2><form data-form="late" class="row no"><input id="late" aria-label="Player name" placeholder="Newcomer’s name" autocomplete="off" maxlength="40"><button class="go">Add</button></form>${spare.length ? `<p class="soft small">Or tap someone you’ve saved:</p><div class="chips">${sorted(spare).map(p => `<button data-act="late-pick" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div>` : ''}</section>`}
  ${isTeams(t) ? t.teams.map(x => { const l = t.players.filter(p => p.team === x.id); return `<section class="team"><h2>${esc(x.name)} <span class="soft">${l.length}</span></h2><ul class="list">${l.map(li).join('')}</ul></section>`; }).join('')
    : isPairs(t) ? `<section><h2>Pairs</h2><ul class="list">${t.pairs.map(p => `<li><span class="nm">${esc(lines(t, p.id).join(' / '))}${isOut(t, p.id) ? ' <span class="soft">(withdrew)</span>' : ''}</span>${t.done ? '' : isOut(t, p.id) ? `<button class="plain" data-act="pair-in" data-id="${esc(p.id)}">Rejoin</button>` : `<button class="plain bad" data-act="pair-out" data-id="${esc(p.id)}">Withdraw</button>`}</li>`).join('')}</ul></section>${lonely(t).length ? `<section><h2>Without a partner</h2><ul class="list">${lonely(t).map(li).join('')}</ul></section>` : ''}`
    : `<section><h2>Players <span class="soft">${t.players.filter(p => !p.out).length}</span></h2><ul class="list">${t.players.map(li).join('')}</ul></section>`}`;
}
function optionsView(t) {
  const any = allMatches(t).some(m => m.status === 'done'), fam = s => (s === 'games' || s === 'sets' ? 1 : 2), q = repeats(allMatches(t).filter(m => m.status !== 'excluded'));
  const times = n => (n <= 1 ? 'never' : n === 2 ? 'at most twice' : `up to ${n} times`);
  return `<section><h2>Details</h2><div class="opts"><label>Name<input id="o-name" data-o="name" value="${esc(t.name)}" maxlength="60"></label><label>Date<input id="o-date" data-o="date" type="date" value="${esc(t.date)}"></label></div></section>
  <fieldset><legend><h2>How the winner is decided</h2></legend><div class="opts">${Object.entries(SCORES).map(([k, s]) => opt('o-score', k, t.score, s[0], s[1], t.done || (any && fam(k) !== fam(t.score)))).join('')}</div>${any ? '<p class="soft small">Set scores can’t be converted to points once scores are in.</p>' : ''}</fieldset>
  <section><h2>Match-ups</h2><p>${isPairs(t) || t.format === 'singles' ? `The same opponents ${q.opp <= 1 ? 'never meet twice' : 'meet ' + times(q.opp)}.` : `The same partners ${q.part <= 1 ? 'never play together twice' : 'play together ' + times(q.part)}. The same opponents meet ${q.opp <= 1 ? 'only once' : times(q.opp)}.`}</p>${t.done ? '' : '<button data-act="rebuild">Change rounds, courts or match-ups</button>'}</section>
  <section><h2>Ties</h2><p class="soft">${isPairs(t) || t.format === 'singles' ? 'Two level on score: the winner of their own match goes first.' : 'Two level on score: whoever did better when they faced each other goes first.'} Then ${t.score === 'pct' ? 'total points' : '% difference'} decides. If still level, they share the place.</p></section>
  <button class="bad" data-act="delete">Delete tournament</button>`;
}

function render() {
  const f = document.activeElement?.id, bar = document.querySelector('.rounds')?.scrollLeft;
  $('app').innerHTML = { home, roster, new: newEvent, event: eventView }[view]();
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
  const t = ev(), r = t.rounds.find(x => x.matches.includes(m)), all = [...new Set([...units(t), ...m.a, ...m.b])];
  const where = u => { const i = r.matches.findIndex(x => x.a.includes(u) || x.b.includes(u)); return i < 0 ? 'sitting out' : 'court ' + (i + 1); };
  const locked = new Set(r.matches.filter(x => x.status !== 'open').flatMap(x => [...x.a, ...x.b]));
  show({ m, html: () => `<h2 id="sheet-title">Change players</h2><p class="soft">Anyone already on another court in this round trades places.</p>${['a', 'b'].map(k => `<fieldset><legend>${k === 'a' ? 'Left side' : 'Right side'}</legend>${m[k].map((u, i) => `<select id="sw-${k}-${i}" data-swap="${k}" data-i="${i}" aria-label="${k === 'a' ? 'Left' : 'Right'} side, position ${i + 1}">${all.filter(v => !locked.has(v)).map(v => `<option value="${esc(v)}"${v === u ? ' selected' : ''}>${esc(lines(t, v).join(' / '))} (${where(v)})</option>`).join('')}</select>`).join('')}</fieldset>`).join('')}<button class="go wide" data-act="shut">Done</button>` });
}
/* rebuilding unplayed rounds */
function openRebuild() {
  const t = ev(), low = lastScored(t) + 1, why = enough(t);
  if (why) return toast(why + (isPairs(t) ? '' : ' Then update the match-ups.'));
  const s = { from: low, left: Math.max(1, t.rounds.length - low), courts: t.courts };
  s.html = () => `<h2 id="sheet-title">Update match-ups</h2>${low < t.rounds.length ? `<label>Start from<select id="rb-from" data-rb="from">${t.rounds.map((r, i) => (i < low ? '' : `<option value="${i}"${i === s.from ? ' selected' : ''}>Round ${i + 1}</option>`)).join('')}</select></label><p class="soft">Earlier rounds stay as they are. If a round is already on court, start from the one after it.</p>` : '<p class="soft">Every round has scores, so this adds new rounds at the end.</p>'}
    <div class="row"><b class="grow">Rounds to play</b>${stepper('rb-left', 'rounds', s.left)}</div><div class="row"><b class="grow">Courts</b>${stepper('rb-courts', 'courts', s.courts)}</div>
    <button class="go wide" data-act="do-rebuild">Update match-ups</button><button class="plain" data-act="shut">Cancel</button>`;
  show(s);
}
function openPair() {
  const t = ev(), w = lonely(t), s = { a: w[0].id, b: w[1].id };
  const sel = k => `<select id="pp-${k}" data-pp="${k}" aria-label="Partner ${k === 'a' ? 1 : 2}">${w.map(p => `<option value="${esc(p.id)}"${p.id === s[k] ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
  s.html = () => `<h2 id="sheet-title">Choose partners</h2>${sel('a')}${sel('b')}<button class="go wide" data-act="do-pair">Make this pair</button><button class="plain" data-act="shut">Cancel</button>`;
  show(s);
}
function openRename(id) {
  const p = db.roster.find(x => x.id === id);
  show({ id, html: () => `<h2 id="sheet-title">Rename player</h2><form data-form="rename" style="padding:0"><input id="rename" aria-label="Player name" value="${esc(p.name)}" maxlength="40" autocomplete="off"><div class="row" style="margin-top:16px"><button class="go">Save name</button><button type="button" data-act="shut">Cancel</button></div></form>` });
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
  for (const p of d.roster) if (!db.roster.some(q => q.id === p.id || like(q.name, p.name))) db.roster.push({ id: p.id, name: p.name });
  for (const t of d.events) { const i = db.events.findIndex(x => x.id === t.id); if (i < 0) { db.events.push(t); add++; } else if ((t.updated || 0) > (db.events[i].updated || 0)) { db.events[i] = t; upd++; } }
  save(); shut(); render(); toast(`Restored ${many(add, 'tournament')}${upd ? `, updated ${upd}` : ''}.`);
}
function resultText(t) {
  return [`${t.name}, ${nice(t.date)}`, `${t.done ? 'Final standings' : 'Standings so far'} by ${SCORES[t.score][0].toLowerCase()}`, '', ...table(t).filter(r => r.played).map(r => `${r.rank}. ${r.name}: ${valueText(t, r)}`), '',
    ...t.rounds.flatMap((r, i) => { const l = r.matches.filter(m => m.status === 'done'); return l.length ? [`Round ${i + 1}`, ...l.map(m => `${sideNames(t, m.a).join(' / ')} v ${sideNames(t, m.b).join(' / ')}: ${m.rows.map(q => `${+q.a || 0}-${+q.b || 0}`).join(', ')}`)] : []; })].join('\n');
}
function sample() {
  const N = ['Ana', 'Ben', 'Carla', 'Dev', 'Elena', 'Frank', 'Grace', 'Hugo'], d = blank();
  const t = { ...draftEvent(d), name: 'Sample: doubles social', format: 'doubles', partners: 'rotating', score: 'pct', teams: [], pairs: [], players: N.map(name => ({ id: uid(), name })) };
  t.rounds = newRounds(schedule({ ...setup(t), rounds: 7 }));
  const S = [[21, 15], [18, 21], [21, 12], [21, 19], [16, 21]];
  t.rounds.slice(0, 3).flatMap(r => r.matches).slice(0, 5).forEach((m, i) => { m.rows = [{ a: S[i][0], b: S[i][1] }]; m.status = 'done'; });
  db.events.push(t); save(t); go('event', t.id);
}

/* ---------- actions ---------- */
function join(t, p) {
  if (t.players.some(q => q.id === p.id || like(q.name, p.name))) return toast(`${p.name} is already in. Add an initial if this is someone else.`);
  const n = { id: p.id, name: p.name };
  if (isTeams(t)) n.team = [...t.teams].sort((a, b) => t.players.filter(q => q.team === a.id && !q.out).length - t.players.filter(q => q.team === b.id && !q.out).length)[0].id;
  t.players.push(n); if (!isPairs(t)) t.stale = true;
  save(t); render();
  if (isTeams(t)) show({ html: () => `<h2 id="sheet-title">Team for ${esc(n.name)}</h2>${teamSelect(t, n, 'event').replace('width:46%', '')}<button class="go wide" data-act="shut">Done</button>` });
  else toast(`${n.name} added.`);
}
const ACT = {
  home() { go('home'); }, roster() { go('roster'); },
  new() { db.draft ||= blank(); save(); go('new'); },
  open(d) { go('event', d.id); }, sample, shut, yes() { sheet.yes(); },
  tab(d) { tab = d.id; if (tab === 'matches') roundAt = curRound(ev()); render(); scrollTo(0, 0); },
  round(d) { roundAt = +d.i; render(); },
  next() { roundAt = curRound(ev()); render(); scrollTo(0, 0); },
  async install() { installer.prompt(); await installer.userChoice; installer = null; render(); },
  /* roster */
  rename(d) { openRename(d.id); },
  unroster(d) { const p = db.roster.find(x => x.id === d.id); ask(`Remove ${p.name}?`, 'They come off your saved list. Past tournaments keep their results.', 'Remove', () => { db.roster = db.roster.filter(x => x !== p); if (db.draft) db.draft.sel = db.draft.sel.filter(x => x !== p.id); save(); render(); }, 1); },
  /* set-up */
  pick(d) { const s = db.draft.sel, i = s.indexOf(d.id); i < 0 ? s.push(d.id) : s.splice(i, 1); db.draft.rounds = 0; save(); render(); },
  'pick-all'() { const s = db.draft.sel; db.draft.sel = [...s, ...sorted(db.roster).map(p => p.id).filter(i => !s.includes(i))]; db.draft.rounds = 0; save(); render(); },
  'pick-none'() { db.draft.sel = []; db.draft.rounds = 0; save(); render(); },
  shuffle() { const d = db.draft; for (let i = d.sel.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [d.sel[i], d.sel[j]] = [d.sel[j], d.sel[i]]; } d.sel.forEach((id, i) => (d.teamOf[id] = d.teams[i % d.teams.length].id)); save(); render(); },
  step(x) {
    const by = +x.d, lim = (v, a, b) => Math.max(a, Math.min(b, v));
    if (x.k.startsWith('rb-')) { const k = x.k.slice(3); sheet[k] = lim(sheet[k] + by, 1, 40); return draw(); }
    const d = db.draft;
    if (x.k === 'courts') { d.courts = lim(d.courts + by, 1, 20); d.rounds = 0; }
    if (x.k === 'rounds') d.rounds = lim(planned(d, draftEvent(d)) + by, 1, 40);
    if (x.k === 'teams') { const n = lim(d.teams.length + by, 2, 8); while (d.teams.length < n) { const c = 'ABCDEFGH'[d.teams.length]; d.teams.push({ id: c, name: 'Team ' + c }); } d.teams.length = n; d.teamOf = {}; d.rounds = 0; }
    save(); render();
  },
  discard() { ask('Discard this set-up?', 'Your saved players stay.', 'Discard', () => { db.draft = null; save(); go('home'); }, 1); },
  create() {
    const d = db.draft, t = draftEvent(d); if (enough(t)) return;
    t.name = tidy(d.name) || (t.format === 'singles' ? 'Singles round robin' : 'Doubles round robin'); t.teams.forEach((x, i) => (x.name = tidy(x.name) || 'Team ' + (i + 1)));
    t.rounds = newRounds(schedule({ ...setup(t), rounds: planned(d, t) }));
    db.events.push(t); db.draft = null; save(t); try { navigator.storage?.persist?.().catch(() => {}); } catch {} go('event', t.id);
  },
  /* tournament */
  match(d) { openMatch(d.id); }, rebuild: openRebuild, 'pair-up': openPair,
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
  'do-rebuild'() {
    const t = ev(), s = sheet, keep = t.rounds.slice(0, s.from);
    t.courts = s.courts;
    t.rounds = [...keep, ...newRounds(schedule({ ...setup(t), rounds: s.left, history: keep.flatMap(r => r.matches).filter(m => m.status !== 'excluded') }))];
    t.stale = false; save(t); shut(); tab = 'matches'; roundAt = s.from; render(); scrollTo(0, 0); toast('Match-ups updated.');
  },
  'do-pair'() { const t = ev(), { a, b } = sheet; if (a === b) return toast('Choose two different players.'); t.pairs.push({ id: 'pair-' + uid(), a, b }); t.stale = true; save(t); shut(); render(); },
  'late-pick'(d) { join(ev(), db.roster.find(p => p.id === d.id)); },
  withdraw(d) { const t = ev(), p = person(t, d.id); ask(`Withdraw ${p.name}?`, 'Scores already entered still count. You’ll then update the remaining match-ups.', 'Withdraw', () => { p.out = true; t.stale = true; save(t); render(); }); },
  rejoin(d) { const t = ev(); person(t, d.id).out = false; if (!isPairs(t)) t.stale = true; save(t); render(); },
  'pair-out'(d) { const t = ev(); ask('Withdraw this pair?', 'Scores already entered still count. You’ll then update the remaining match-ups.', 'Withdraw', () => { const p = t.pairs.find(x => x.id === d.id); person(t, p.a).out = person(t, p.b).out = p.out = true; t.stale = true; save(t); render(); }); },
  'pair-in'(d) { const t = ev(), p = t.pairs.find(x => x.id === d.id); person(t, p.a).out = person(t, p.b).out = p.out = false; t.stale = true; save(t); render(); },
  finish() { const t = ev(), n = allMatches(t).filter(m => m.status === 'open').length; ask('Finish tournament?', (n ? `${many(n, 'match')} without a score won’t count. ` : '') + 'Scores are locked, and you can reopen it later.', 'Finish', () => { t.done = true; save(t); render(); scrollTo(0, 0); }); },
  reopen() { const t = ev(); t.done = false; save(t); render(); },
  delete() { const t = ev(); ask(`Delete ${t.name}?`, 'All its scores go too. This can’t be undone.', 'Delete', () => { db.events = db.events.filter(x => x !== t); save(); go('home'); }, 1); },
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
  const f = e.target.dataset.form, input = e.target.querySelector('input'), name = tidy(input.value);
  if (!name) return input.focus();
  if (f === 'rename') {
    const id = sheet.id; if (db.roster.some(p => p.id !== id && like(p.name, name))) return toast('Someone already has that name.');
    db.roster.find(p => p.id === id).name = name;
    for (const t of db.events) { const p = person(t, id); if (p) { p.name = name; t.updated = Date.now(); } }
    save(); shut(); return render();
  }
  const had = db.roster.some(p => like(p.name, name)), p = addRoster(name);
  if (f === 'roster') { save(); render(); if (had) toast(`${p.name} is already saved. Add an initial if this is someone else.`); }
  if (f === 'draft-player') { if (db.draft.sel.includes(p.id)) toast(`${p.name} is already in. Add an initial if this is someone else.`); else { db.draft.sel.push(p.id); db.draft.rounds = 0; } save(); render(); }
  if (f === 'late') join(ev(), p);
});
document.addEventListener('input', e => {
  const x = e.target, d = x.dataset;
  if (d.s) { x.value = x.value.replace(/\D/g, ''); sheet.rows[+d.i][d.s] = x.value; }
  if (d.d && view === 'new' && x.tagName === 'INPUT') { db.draft[d.d] = x.value; save(); }
  if (d.tn) { db.draft.teams[+d.tn].name = x.value; save(); }
});
document.addEventListener('focusin', e => { if (e.target.dataset?.s) e.target.select(); });
document.addEventListener('change', e => {
  const x = e.target, d = x.dataset, t = ev();
  if (x.type === 'radio') {
    if (x.name === 'o-score') { t.score = x.value; save(t); }
    else { db.draft[x.name] = x.value; if (x.name !== 'score') db.draft.rounds = 0; save(); }
    return render();
  }
  if (d.tn) return render();
  if (d.o) { const v = d.o === 'name' ? tidy(x.value) : x.value; if (v) t[d.o] = v; save(t); return render(); }
  if (d.slot) { const s = db.draft.sel, i = +d.slot, j = s.indexOf(x.value); [s[i], s[j]] = [s[j], s[i]]; save(); return render(); }
  if (d.team) { if (d.where === 'draft') { db.draft.sel.forEach((id, i) => (db.draft.teamOf[id] ||= db.draft.teams[i % db.draft.teams.length].id)); db.draft.teamOf[d.team] = x.value; db.draft.rounds = 0; save(); } else { person(t, d.team).team = x.value; t.stale = true; save(t); } return render(); }
  if (d.rb) { const end = sheet.from + sheet.left; sheet.from = +x.value; sheet.left = Math.max(1, end - sheet.from); return draw(); }
  if (d.pp) sheet[d.pp] = x.value;
  if (d.swap) {
    const m = sheet.m, r = t.rounds.find(q => q.matches.includes(m)), old = m[d.swap][+d.i], nu = x.value;
    for (const q of r.matches) for (const k of ['a', 'b']) q[k] = q[k].map(u => (u === old ? nu : u === nu ? old : u));
    save(t); render(); draw();
  }
});

/* ---------- offline and install ---------- */
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; if (view === 'home') render(); });
if (!framed && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { offline = true; if (view === 'home') render(); }).catch(() => {});
}
render();
}
