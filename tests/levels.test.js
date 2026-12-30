const test = require('node:test'), assert = require('node:assert');
const E = require('../engine.js');
function play(sizes, { size = 1, courts, rounds }) {
  const groups = sizes.map((n, g) => ({ units: Array.from({ length: n }, (_, i) => `L${g}-${i}`) })), H = [], all = groups.flatMap(g => g.units); let sat = [];
  for (let r = 0; r < rounds; r++) {
    const c = E.shareCourts({ groups, size, courts, history: H, sat }), now = [];
    assert.ok(c.reduce((x, y) => x + y, 0) <= courts);
    groups.forEach((g, i) => { if (c[i]) now.push(...E.nextRound({ units: g.units, size, courts: c[i], history: H.filter(m => g.units.includes(m.a[0])), sat }).round.matches); });
    H.push(...now); const on = now.flatMap(m => [...m.a, ...m.b]); sat = all.filter(u => !on.includes(u));
  }
  H.forEach(m => assert.equal(new Set([...m.a, ...m.b].map(u => u.split('-')[0])).size, 1, 'levels never mix'));
  return { ...E.repeats(H), c: all.map(u => H.filter(m => [...m.a, ...m.b].includes(u)).length) };
}
const spread = c => Math.max(...c) - Math.min(...c);
test('singles: four levels share too few courts evenly', () => { const r = play([6, 6, 6, 6], { courts: 5, rounds: 6 }); assert.equal(r.opp, 1); assert.ok(spread(r.c) <= 1, r.c.join()); });
test('singles: uneven level sizes still get equal play', () => { const r = play([4, 8, 6], { courts: 4, rounds: 6 }); assert.ok(spread(r.c) <= 1, r.c.join()); });
test('doubles: levels take turns when courts are short', () => { const r = play([8, 8, 8], { size: 2, courts: 3, rounds: 8 }); assert.equal(r.part, 1); assert.ok(spread(r.c) <= 1, r.c.join()); });
test('a level that is too small gets no court', () => assert.deepEqual(E.shareCourts({ groups: [{ units: ['a'] }, { units: ['b', 'c', 'd'] }], courts: 4 }), [0, 1]));
test('capacity respects teams', () => assert.equal(E.capacity({ units: ['a', 'b', 'c', 'd'], teamOf: { a: 1, b: 1, c: 1, d: 2 } }), 1));
