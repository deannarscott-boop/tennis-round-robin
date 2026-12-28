const test = require('node:test'), assert = require('node:assert');
const E = require('../engine.js');
const ids = n => Array.from({ length: n }, (_, i) => 'p' + i);
const flat = R => R.flatMap(r => r.matches);
const plays = (R, u) => { const c = Object.fromEntries(u.map(x => [x, 0])); flat(R).forEach(m => [...m.a, ...m.b].forEach(x => c[x]++)); return Object.values(c); };
const spread = a => Math.max(...a) - Math.min(...a);
const clean = R => R.forEach(r => { const s = r.matches.flatMap(m => [...m.a, ...m.b]); assert.equal(new Set(s).size, s.length, 'nobody is on two courts'); });

for (let n = 3; n <= 24; n++) test(`singles, ${n} players: everyone meets once`, () => {
  const units = ids(n), o = { units, courts: 12 }; const rounds = E.fullRounds(o);
  const R = E.schedule({ ...o, rounds }); clean(R);
  assert.equal(E.repeats(flat(R)).opp, 1); assert.equal(flat(R).length, n * (n - 1) / 2); assert.equal(spread(plays(R, units)), 0);
});
for (const [n, c, r] of [[10, 3, 15], [8, 2, 14], [7, 2, 8], [12, 4, 10], [16, 5, 12]]) test(`singles, ${n} players on ${c} courts`, () => {
  const units = ids(n), R = E.schedule({ units, courts: c, rounds: r }); clean(R);
  assert.equal(E.repeats(flat(R)).opp, 1); assert.ok(spread(plays(R, units)) <= 1);
});
