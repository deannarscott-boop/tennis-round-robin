/* Tournament rules: match-ups and standings. No screen code here, so it can be tested alone. */
(function (root) {
  const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

  /* Known ideal doubles rotations: round one, then each player steps along by one.
     Everyone partners everyone once and opposes everyone twice. -1 stays put. */
  const IDEAL = {
    8: [0, 1, 2, 4, 3, 6, -1, 5], 9: [1, 2, 3, 6, 4, 8, 5, 7],
    12: [0, 1, 2, 5, 3, 7, 8, 10, 4, 9, -1, 6], 13: [1, 4, 2, 7, 3, 12, 6, 8, 5, 11, 9, 10]
  };

  /* Build rounds that repeat opponents and partners as little as possible.
     units: ids that take a place on court (players, or fixed pairs)
     size: units per side (2 only for rotating doubles)
     teamOf: id -> team; teammates are kept apart
     history: matches already kept, [{a:[ids], b:[ids]}] */
  function schedule({ units, size = 1, teamOf = {}, courts = 1, rounds = 1, history = [], effort = 1, rand = Math.random }) {
    const n = units.length, per = 2 * size, m = Math.min(courts, Math.floor(n / per));
    if (m < 1 || rounds < 1) return [];
    const at = new Map(units.map((u, i) => [u, i]));
    const slots = per * m, OPP = 1, PART = 3, PLAY = 6, MATE = 60, TEAM = 0.2;
    const mate = (i, j) => { const t = teamOf[units[i]]; return t != null && t === teamOf[units[j]]; };

    const teams = [...new Set(units.map(u => teamOf[u]))], tm = units.map(u => teams.indexOf(teamOf[u])), g = teams.length;

    function run(start, hot) {
      const meet = new Int16Array(g * g);
      const opp = new Int16Array(n * n), part = new Int16Array(n * n), play = new Int16Array(n);
      const bump = (arr, i, j, s, w) => {
        const o = arr[i * n + j]; arr[i * n + j] = arr[j * n + i] = o + s;
        return w * ((o + s) * (o + s) - o * o);
      };
      const side = (ids, s) => {
        let c = 0;
        for (let x = 0; x < ids.length; x++) {
          const o = play[ids[x]]; play[ids[x]] = o + s; c += PLAY * ((o + s) * (o + s) - o * o);
          for (let y = x + 1; y < ids.length; y++) c += bump(part, ids[x], ids[y], s, PART);
        }
        return c;
      };
      const game = (a, b, s) => {
        let c = side(a, s) + side(b, s);
        for (const i of a) for (const j of b) {
          c += bump(opp, i, j, s, OPP) + (mate(i, j) ? s * MATE : 0);
          if (g > 2) { const x = Math.min(tm[i], tm[j]) * g + Math.max(tm[i], tm[j]), o = meet[x]; meet[x] = o + s; c += TEAM * ((o + s) * (o + s) - o * o); }
        }
        return c;
      };
      for (const h of history) {
        const f = l => l.filter(u => at.has(u)).map(u => at.get(u));
        game(f(h.a), f(h.b), 1);
      }
      const R = start.map(r => r.slice());
      const put = (r, k, s) => { const o = k * per; return game(R[r].slice(o, o + size), R[r].slice(o + size, o + per), s); };
      let cost = 0;
      for (let r = 0; r < R.length; r++) for (let k = 0; k < m; k++) cost += put(r, k, 1);
      let best = cost, keep = R.map(r => r.slice());
      const steps = Math.round(effort * Math.min(260000, 25000 + rounds * n * 700));
      for (let s = 0; s < steps; s++) {
        const T = hot * Math.pow(0.03, s / steps);
        const r = (rand() * R.length) | 0, i = (rand() * slots) | 0, j = (rand() * n) | 0;
        if (i === j) continue;
        const ki = (i / per) | 0, kj = j < slots ? (j / per) | 0 : -1;
        if (ki === kj && ((i % per) < size) === ((j % per) < size)) continue;
        const swap = () => { const x = R[r][i]; R[r][i] = R[r][j]; R[r][j] = x; };
        const flip = () => {
          let d = put(r, ki, -1); if (kj >= 0 && kj !== ki) d += put(r, kj, -1);
          swap();
          d += put(r, ki, 1); if (kj >= 0 && kj !== ki) d += put(r, kj, 1);
          return d;
        };
        const d = flip();
        if (d > 0 && rand() >= Math.exp(-d / T)) { flip(); continue; }
        cost += d;
        if (cost < best) { best = cost; keep = R.map(q => q.slice()); }
      }
      return { best, keep };
    }

    const shuffled = () => { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const starts = [];
    if (size === 1) {
      /* The classic circle rotation: everyone meets everyone once. */
      const ring = shuffled(); if (n % 2) ring.push(-1);
      const all = [];
      for (let r = 0; r < ring.length - 1; r++) {
        for (let k = 0; k < ring.length / 2; k++) all.push([ring[k], ring[ring.length - 1 - k], r]);
        ring.splice(1, 0, ring.pop());
      }
      /* Two equal teams: slide one line past the other. */
      const groups = {}; units.forEach((u, i) => (groups[teamOf[u]] ||= []).push(i));
      const g = Object.values(groups);
      const lists = [all.filter(x => x[0] >= 0 && x[1] >= 0 && !mate(x[0], x[1]))];
      if (g.length === 2 && g[0].length === g[1].length) {
        const L = []; g[0].forEach((_, r) => g[0].forEach((a, k) => L.push([a, g[1][(k + r) % g[1].length], r]))); lists.unshift(L);
      }
      for (const list of lists) {
        let pool = [], plays = Array(n).fill(0); const out = [];
        for (let r = 0; r < rounds; r++) {
          if (!pool.length) pool = list.slice();
          const used = new Set(), row = [];
          pool.sort((x, y) => x[2] - y[2]);
          for (let k = 0; k < pool.length && row.length < slots;) {
            const [a, b] = pool[k];
            if (used.has(a) || used.has(b)) { k++; continue; }
            used.add(a).add(b); row.push(a, b); plays[a]++; plays[b]++; pool.splice(k, 1);
          }
          for (const i of shuffled().sort((a, b) => plays[a] - plays[b])) if (!used.has(i)) row.push(i);
          out.push(row);
        }
        starts.push([out, 0.4]);
      }
    }
    if (size === 2 && IDEAL[n] && slots === IDEAL[n].length) {
      const who = shuffled(), g = n % 4 ? n : n - 1;
      const step = (x, r) => x < 0 ? n - 1 : n === 9 ? ((((x / 3) | 0) + ((r / 3) | 0)) % 3) * 3 + ((x + r) % 3) : (x + r) % g;
      starts.push([Array.from({ length: rounds }, (_, r) => {
        const row = IDEAL[n].map(x => step(x, r % g));
        for (let i = 0; i < n; i++) if (!row.includes(i)) row.push(i);
        return row.map(i => who[i]);
      }), 0.4]);
    }
    starts.push([Array.from({ length: rounds }, shuffled), 6], [Array.from({ length: rounds }, shuffled), 6]);
    let top = null;
    for (const [s, hot] of starts) { const x = run(s, hot); if (!top || x.best < top.best) top = x; }
    return top.keep.map(r => ({
      matches: Array.from({ length: m }, (_, k) => ({
        a: r.slice(k * per, k * per + size).map(i => units[i]),
        b: r.slice(k * per + size, k * per + per).map(i => units[i])
      }))
    }));
  }

  /* Rounds needed for everyone to meet (or, with rotating partners, to partner) everyone once. */
  function fullRounds({ units, size = 1, teamOf = {}, courts = 1 }) {
    const n = units.length, m = Math.min(courts, Math.floor(n / (2 * size)));
    if (m < 1) return 1;
    let pairs = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++)
      if (teamOf[units[i]] == null || teamOf[units[i]] !== teamOf[units[j]]) pairs++;
    return Math.max(1, Math.ceil(pairs / (m * size)));
  }

  /* Shuffle one round. It looks ahead so later shuffles stay fresh too, and hands back
     the rounds it has in mind as `queue`; pass that in next time if nothing has changed.
     Whoever has played least always gets a court first, and nobody in `sat` (who sat out
     the last round) sits again if it can be helped. */
  function nextRound(o, queue = [], avoid = null) {
    const { units, size = 1, teamOf = {}, courts = 1, history = [], sat = [], rand = Math.random } = o;
    const plays = Object.fromEntries(units.map(u => [u, 0])), met = {}, paired = {};
    const each = (m, f) => { for (const a of m.a) for (const b of m.b) f(met, pairKey(a, b), 1); for (const x of [m.a, m.b]) if (x.length === 2) f(paired, pairKey(x[0], x[1]), 3); };
    for (const m of history) { [...m.a, ...m.b].forEach(u => { if (u in plays) plays[u]++; }); each(m, (t, k) => (t[k] = (t[k] || 0) + 1)); }
    const same = r => avoid && JSON.stringify(names(r)) === JSON.stringify(names(avoid));
    const fair = r => {
      const on = new Set(r.matches.flatMap(m => [...m.a, ...m.b])), off = units.filter(u => !on.has(u));
      return Math.max(...[...on].map(u => plays[u])) <= Math.min(Infinity, ...off.map(u => plays[u]));
    };
    const cost = r => { let c = 0; for (const m of r.matches) { each(m, (t, k, w) => { const n = t[k] || 0; c += w * n * (n + 1); }); for (const a of m.a) for (const b of m.b) if (teamOf[a] != null && teamOf[a] === teamOf[b]) c += 99; }
      const on = new Set(r.matches.flatMap(m => [...m.a, ...m.b])); return c + sat.filter(u => u in plays && !on.has(u)).length / 2; };
    const pick = list => {
      const ok = list.filter(r => fair(r) && !same(r)); if (!ok.length) return null;
      const low = Math.min(...ok.map(cost)), best = ok.filter(r => cost(r) === low);
      return { round: best[(rand() * best.length) | 0], cost: low };
    };
    const kept = pick(queue);
    if (kept) return { round: kept.round, queue: queue.filter(r => r !== kept.round) };
    const per = Math.max(1, Math.min(courts, Math.floor(units.length / (2 * size)))), done = Math.ceil(history.length / per);
    const ahead = Math.max(1, Math.min(8, fullRounds(o) - done));
    let top = null;
    const offer = R => { const p = pick(R); if (p && (!top || p.cost < top.cost)) top = { ...p, queue: R.filter(r => r !== p.round) }; };
    offer(schedule({ ...o, rounds: ahead }));
    if (!top || top.cost > 0) for (let k = 0; k < 3; k++) offer(schedule({ ...o, rounds: 1 }));
    if (!top) top = { round: schedule({ ...o, rounds: 1 })[0], queue: [] };
    return { round: top.round, queue: top.queue };
  }
  /* Most matches a group can play at once; teammates can't meet. */
  function capacity({ units, size = 1, teamOf = {} }) {
    const c = {}; for (const u of units) if (teamOf[u] != null) c[teamOf[u]] = (c[teamOf[u]] || 0) + 1;
    return Math.max(0, Math.min(Math.floor(units.length / (2 * size)), units.length - Math.max(0, ...Object.values(c))));
  }
  /* Split the courts between levels: each court goes to the level whose next players have
     played least, then to whoever sat out last time. Returns courts per group. */
  function shareCourts({ groups, size = 1, teamOf = {}, courts = 1, history = [], sat = [], rand = Math.random }) {
    const per = 2 * size, plays = {};
    for (const m of history) for (const u of [...m.a, ...m.b]) plays[u] = (plays[u] || 0) + 1;
    const G = groups.map(g => ({ n: 0, cap: capacity({ units: g.units, size, teamOf }), line: g.units.map(u => (plays[u] || 0) - (sat.includes(u) ? 0.4 : 0)).sort((x, y) => x - y) }));
    for (let k = 0; k < courts; k++) {
      let best = null;
      for (const g of G) if (g.n < g.cap) {
        const next = g.line.slice(g.n * per, g.n * per + per), need = next.reduce((x, y) => x + y, 0) / per + rand() * 0.01;
        if (!best || need < best.need) best = { g, need };
      }
      if (!best) break;
      best.g.n++;
    }
    return G.map(g => g.n);
  }
  /* A round without regard to court order or sides. */
  const names = r => r.matches.map(m => [[...m.a].sort().join('+'), [...m.b].sort().join('+')].sort().join(' v ')).sort();

  /* How often the busiest pairing happens. */
  function repeats(matches) {
    const o = {}, p = {}, inc = (m, a, b) => { const k = pairKey(a, b); m[k] = (m[k] || 0) + 1; };
    for (const { a, b } of matches) {
      for (const x of a) for (const y of b) inc(o, x, y);
      for (const s of [a, b]) if (s.length === 2) inc(p, s[0], s[1]);
    }
    const max = m => Math.max(0, ...Object.values(m));
    return { opp: max(o), part: max(p) };
  }

  /* One match in the chosen unit. A match tiebreak counts as one game. */
  function tally(rows, score) {
    let a = 0, b = 0, sa = 0, sb = 0;
    for (const r of rows || []) {
      const x = +r.a || 0, y = +r.b || 0;
      if (x > y) sa++; else if (y > x) sb++;
      if (r.tb && score === 'games') { if (x > y) a++; else if (y > x) b++; } else { a += x; b += y; }
    }
    const win = Math.sign(sa - sb) || Math.sign(a - b);
    return score === 'sets' ? { a: sa, b: sb, win } : { a, b, win };
  }

  const pctOf = (f, a) => (f + a ? (100 * (f - a)) / (f + a) : 0);

  /* entries: [{id, name}]; keyOf maps a court unit to the entry it scores for. */
  function standings({ entries, matches, score, keyOf = x => x }) {
    const T = new Map(entries.map(e => [e.id, { ...e, played: 0, won: 0, lost: 0, f: 0, a: 0 }]));
    const h2h = {};
    for (const m of matches) {
      if (m.status !== 'done') continue;
      const t = tally(m.rows, score);
      const A = [...new Set(m.a.map(keyOf))], B = [...new Set(m.b.map(keyOf))];
      const add = (ids, f, a, w) => ids.forEach(id => {
        const r = T.get(id); if (!r) return;
        r.played++; r.f += f; r.a += a; if (w > 0) r.won++; else if (w < 0) r.lost++;
      });
      add(A, t.a, t.b, t.win); add(B, t.b, t.a, -t.win);
      for (const x of A) for (const y of B) if (x !== y) {
        h2h[x + '>' + y] = (h2h[x + '>' + y] || 0) + t.a - t.b;
        h2h[y + '>' + x] = (h2h[y + '>' + x] || 0) + t.b - t.a;
      }
    }
    const rows = [...T.values()];
    for (const r of rows) {
      r.pct = pctOf(r.f, r.a);
      r.value = score === 'pct' ? r.pct : r.f;
      r.second = score === 'pct' ? r.f : r.pct;
    }
    const same = (x, y) => Math.abs(x - y) < 1e-9;
    rows.sort((x, y) => (y.played > 0) - (x.played > 0) || y.value - x.value || x.name.localeCompare(y.name));
    const out = [];
    for (let i = 0; i < rows.length;) {
      let j = i + 1;
      while (j < rows.length && same(rows[j].value, rows[i].value) && (rows[j].played > 0) === (rows[i].played > 0)) j++;
      const g = rows.slice(i, j);
      const direct = g.length === 2 ? h2h[g[0].id + '>' + g[1].id] || 0 : 0;
      if (direct) { if (direct < 0) g.reverse(); g[0].by = 'head-to-head'; }
      else if (g.length > 1) g.sort((x, y) => y.second - x.second || x.name.localeCompare(y.name));
      g.forEach((r, k) => {
        const tie = k > 0 && !direct && same(r.second, g[k - 1].second);
        r.rank = tie ? g[k - 1].rank : i + k + 1;
        if (tie) r.shared = g[k - 1].shared = true;
        else if (k > 0 && !direct) g[k - 1].by = score === 'pct' ? 'total points' : '% difference';
        out.push(r);
      });
      i = j;
    }
    return out;
  }

  const api = { schedule, nextRound, capacity, shareCourts, names, fullRounds, repeats, tally, standings, pctOf };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
