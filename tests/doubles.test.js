const test = require('node:test'), assert = require('node:assert');
const E = require('../engine.js');
/* Fixed random numbers, so results are repeatable. With truly random ones, about 1 in 60 schedules for 12 players over 8 rounds has two people meet a third time. */
const seeded = (s = 1) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ids = n => Array.from({ length: n }, (_, i) => 'p' + i);
const flat = R => R.flatMap(r => r.matches);
const plays = (R, u) => { const c = Object.fromEntries(u.map(x => [x, 0])); flat(R).forEach(m => [...m.a, ...m.b].forEach(x => c[x]++)); return Object.values(c); };
const spread = a => Math.max(...a) - Math.min(...a);
const clean = R => R.forEach(r => { const s = r.matches.flatMap(m => [...m.a, ...m.b]); assert.equal(new Set(s).size, s.length, 'nobody is on two courts'); });

for (const [n, r, opp] of [[8, 7, 2], [9, 9, 2], [12, 8, 2], [12, 11, 2], [13, 13, 2], [16, 8, 2], [6, 5, 4], [5, 5, 2], [20, 8, 2]]) test(`rotating doubles, ${n} players, ${r} rounds`, () => {
  const units = ids(n), R = E.schedule({ units, size: 2, courts: 8, rounds: r, rand: seeded() }); clean(R);
  const q = E.repeats(flat(R)); assert.equal(q.part, 1, 'partners never repeat'); assert.ok(q.opp <= opp, 'opponent repeats ' + q.opp);
  assert.ok(spread(plays(R, units)) <= 1);
});
