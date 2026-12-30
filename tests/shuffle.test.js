const test = require('node:test'), assert = require('node:assert');
const E = require('../engine.js');
const ids = n => Array.from({ length: n }, (_, i) => 'p' + i);
function play({ units, size = 1, courts, rounds, teamOf = {}, onRound = () => {} }) {
  const H = []; let q = [], sat = [];
  for (let r = 0; r < rounds; r++) {
    q = onRound(r, units) ? [] : q;
    const x = E.nextRound({ units, size, courts, teamOf, history: H, sat }, q); q = x.queue;
    const on = x.round.matches.flatMap(m => [...m.a, ...m.b]);
    assert.equal(new Set(on).size, on.length, 'nobody is on two courts');
    H.push(...x.round.matches); sat = units.filter(u => !on.includes(u));
  }
  const c = units.map(u => H.filter(m => [...m.a, ...m.b].includes(u)).length);
  return { ...E.repeats(H), H, spread: Math.max(...c) - Math.min(...c) };
}
for (const [n, courts, rounds] of [[8, 4, 7], [9, 4, 9], [10, 3, 8], [13, 4, 8], [20, 6, 8]]) test(`singles, ${n} players on ${courts} courts, shuffled ${rounds} times`, () => {
  const r = play({ units: ids(n), courts, rounds }); assert.equal(r.opp, 1); assert.ok(r.spread <= 1);
});
for (const [n, courts, rounds] of [[8, 2, 7], [9, 2, 8], [11, 2, 8], [16, 4, 8]]) test(`rotating doubles, ${n} players, shuffled ${rounds} times`, () => {
  const r = play({ units: ids(n), size: 2, courts, rounds }); assert.equal(r.part, 1); assert.ok(r.opp <= 2, 'opp ' + r.opp); assert.ok(r.spread <= 1);
});
test('two teams: teammates never meet, opponents never repeat', () => {
  const units = ids(12), teamOf = Object.fromEntries(units.map((u, i) => [u, i % 2])), r = play({ units, teamOf, courts: 6, rounds: 6 });
  assert.equal(r.opp, 1); r.H.forEach(m => assert.notEqual(teamOf[m.a[0]], teamOf[m.b[0]]));
});
test('three teams: team match-ups stay balanced too', () => {
  const units = ids(12), teamOf = Object.fromEntries(units.map((u, i) => [u, i % 3])), r = play({ units, teamOf, courts: 6, rounds: 6 }), c = {};
  r.H.forEach(m => { const k = [teamOf[m.a[0]], teamOf[m.b[0]]].sort().join(); c[k] = (c[k] || 0) + 1; });
  assert.equal(r.opp, 1); assert.ok(Math.max(...Object.values(c)) - Math.min(...Object.values(c)) <= 4, JSON.stringify(c));
});
test('latecomers join the next shuffle and get on court first', () => {
  const units = ids(8); let seen;
  const r = play({ units, size: 2, courts: 2, rounds: 7, onRound: (i, u) => i === 2 && u.push('x', 'y') });
  assert.equal(r.part, 1); for (const m of ['x', 'y']) assert.ok(r.H.slice(4, 6).some(q => [...q.a, ...q.b].includes(m)));
});
test('more rounds than pairings still works', () => { const r = play({ units: ids(4), courts: 2, rounds: 6 }); assert.equal(r.opp, 2); });
test('shuffling again gives something different', () => {
  const o = { units: ids(8), size: 2, courts: 2 }, a = E.nextRound(o), b = E.nextRound(o, [...a.queue, a.round], a.round);
  assert.notDeepEqual(E.names(a.round), E.names(b.round));
});
