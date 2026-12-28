const test = require('node:test'), assert = require('node:assert');
const E = require('../engine.js');
const M = (a, b, ...rows) => ({ a: [a], b: [b], status: 'done', rows: rows.map(([a, b, tb]) => ({ a, b, tb })) });
const en = l => [...l].map(id => ({ id, name: id }));
test('games, sets and match tiebreak', () => {
  const r = [{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 10, b: 7, tb: true }];
  assert.deepEqual(E.tally(r, 'games'), { a: 10, b: 10, win: 1 }); assert.deepEqual(E.tally(r, 'sets'), { a: 2, b: 1, win: 1 });
});
test('total and % difference can pick different winners', () => {
  const ms = [M('A', 'B', [21, 19]), M('A', 'C', [21, 18]), M('B', 'C', [21, 5])];
  const p = E.standings({ entries: en('ABC'), matches: ms, score: 'points' }), q = E.standings({ entries: en('ABC'), matches: ms, score: 'pct' });
  assert.equal(p[0].id, 'A'); assert.equal(p[0].value, 42); assert.equal(q[0].id, 'B');
  assert.ok(Math.abs(q[0].value - 100 * (40 - 26) / 66) < 1e-9);
});
test('shutout and unplayed do not break %', () => {
  const s = E.standings({ entries: en('ABC'), matches: [M('A', 'B', [11, 0])], score: 'pct' });
  assert.deepEqual(s.map(r => [r.id, r.value]), [['A', 100], ['B', -100], ['C', 0]]);
});
test('ties: head-to-head, then second measure, then shared', () => {
  const h = E.standings({ entries: en('ABCD'), matches: [M('B', 'A', [6, 4]), M('A', 'C', [6, 0]), M('B', 'D', [4, 6])], score: 'games' });
  assert.equal(h[0].id, 'B'); assert.equal(h[0].by, 'head-to-head');
  const s = E.standings({ entries: en('ABCD'), matches: [M('A', 'B', [6, 3]), M('C', 'D', [6, 3])], score: 'games' });
  assert.deepEqual(s.map(r => r.rank), [1, 1, 3, 3]);
});
test('excluded matches are ignored; teams pool their players', () => {
  const ms = [M('A', 'C', [6, 2]), M('B', 'D', [3, 6]), { ...M('A', 'D', [6, 0]), status: 'excluded' }];
  const s = E.standings({ entries: en('XY'), matches: ms, score: 'games', keyOf: p => 'AB'.includes(p) ? 'X' : 'Y' });
  assert.deepEqual(s.map(r => [r.id, r.f, r.a]), [['X', 9, 8], ['Y', 8, 9]]);
});
