const test = require('node:test'), assert = require('node:assert');
const E = require('../engine.js');
const ids = n => Array.from({ length: n }, (_, i) => 'p' + i);
const flat = R => R.flatMap(r => r.matches);
const plays = (R, u) => { const c = Object.fromEntries(u.map(x => [x, 0])); flat(R).forEach(m => [...m.a, ...m.b].forEach(x => c[x]++)); return Object.values(c); };
const spread = a => Math.max(...a) - Math.min(...a);
const clean = R => R.forEach(r => { const s = r.matches.flatMap(m => [...m.a, ...m.b]); assert.equal(new Set(s).size, s.length, 'nobody is on two courts'); });

for (const [k, g] of [[4, 2], [6, 2], [8, 2], [4, 3]]) test(`${g} teams of ${k}: teammates kept apart`, () => {
  const units = ids(k * g), teamOf = Object.fromEntries(units.map((u, i) => [u, 't' + (i % g)])), o = { units, teamOf, courts: 12 };
  const R = E.schedule({ ...o, rounds: E.fullRounds(o) }); clean(R);
  flat(R).forEach(m => assert.notEqual(teamOf[m.a[0]], teamOf[m.b[0]])); assert.equal(E.repeats(flat(R)).opp, 1);
});
test('late arrivals: kept rounds are respected', () => {
  const u = ids(8), first = E.schedule({ units: u, courts: 8, rounds: 7 }).slice(0, 2), all = [...u, 'x', 'y'];
  const R = E.schedule({ units: all, courts: 8, rounds: 6, history: flat(first) }); clean(R);
  assert.equal(E.repeats([...flat(first), ...flat(R)]).opp, 1);
});
