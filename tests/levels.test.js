const test = require('node:test'), assert = require('node:assert');
const E = require('../engine.js');
for (const [n, size, courts] of [[8, 1, 1], [8, 1, 4], [12, 2, 1], [12, 2, 3], [5, 2, 3]]) test(`a level of ${n}, ${size === 2 ? 'doubles' : 'singles'}, on ${courts} court(s)`, () => {
  const units = Array.from({ length: n }, (_, i) => 'p' + i), H = []; let sat = [];
  for (let r = 0; r < 6; r++) {
    const ms = E.nextRound({ units, size, courts, history: H, sat }).round.matches;
    assert.equal(ms.length, Math.min(courts, Math.floor(n / (2 * size))));
    H.push(...ms); const on = ms.flatMap(m => [...m.a, ...m.b]); sat = units.filter(u => !on.includes(u));
  }
  const c = units.map(u => H.filter(m => [...m.a, ...m.b].includes(u)).length); assert.ok(Math.max(...c) - Math.min(...c) <= 1, c.join());
});
test('doubles: both partners get the full team score', () => {
  const s = E.standings({ entries: [...'ABCD'].map(id => ({ id, name: id })), score: 'games', matches: [{ a: ['A', 'B'], b: ['C', 'D'], status: 'done', rows: [{ a: 6, b: 3 }] }, { a: ['A', 'C'], b: ['B', 'D'], status: 'done', rows: [{ a: 2, b: 6 }] }] });
  assert.deepEqual(Object.fromEntries(s.map(r => [r.id, r.value])), { A: 8, B: 12, C: 5, D: 9 });
});
test('capacity respects teams', () => assert.equal(E.capacity({ units: ['a', 'b', 'c', 'd'], teamOf: { a: 1, b: 1, c: 1, d: 2 } }), 1));
