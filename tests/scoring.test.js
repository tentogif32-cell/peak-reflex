const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/scoring.js');

test('combo multiplier grows 10% per hit and caps at x2', () => {
  assert.strictEqual(S.comboMult(0), 1);
  assert.strictEqual(S.comboMult(5), 1.5);
  assert.strictEqual(S.comboMult(10), 2);
  assert.strictEqual(S.comboMult(40), 2);
  assert.strictEqual(S.comboMult(-3), 1);
});

test('flick rewards speed, bullseyes and combos', () => {
  assert.strictEqual(S.flickPoints(0, 1000, 0, 0), 250);        // instant bullseye
  assert.strictEqual(S.flickPoints(500, 1000, 0.9, 0), 150);    // half the time, edge hit
  assert.strictEqual(S.flickPoints(1000, 1000, 0.9, 0), 100);   // last moment
  assert.strictEqual(S.flickPoints(5000, 1000, 0.9, 0), 100);   // never below base
  assert.strictEqual(S.flickPoints(0, 1000, 0, 10), 500);       // full combo doubles it
  assert.ok(S.flickPoints(300, 1000, 0.2, 3) > S.flickPoints(600, 1000, 0.2, 3));
});

test('snap call rewards fast decisions', () => {
  assert.strictEqual(S.snapPoints(0, 1000, 0), 200);
  assert.strictEqual(S.snapPoints(1000, 1000, 0), 120);
  assert.strictEqual(S.snapPoints(0, 1000, 10), 400);
});

test('track rate doubles after four seconds of lock', () => {
  assert.strictEqual(S.trackRate(0), 260);
  assert.strictEqual(S.trackRate(2), 390);
  assert.strictEqual(S.trackRate(4), 520);
  assert.strictEqual(S.trackRate(30), 520);
});

test('tiers cover every score and report the next step', () => {
  assert.strictEqual(S.tierFor(0).name, 'Ground Level');
  assert.strictEqual(S.tierFor(5999).name, 'Ground Level');
  assert.strictEqual(S.tierFor(6000).name, 'Control Tower');
  assert.deepStrictEqual(S.tierFor(10500).next, { name: 'Cloudline', need: 500 });
  assert.strictEqual(S.tierFor(99999).name, 'Orbit');
  assert.strictEqual(S.tierFor(99999).next, null);
});

test('tags are three safe characters', () => {
  assert.strictEqual(S.sanitizeTag('ace'), 'ACE');
  assert.strictEqual(S.sanitizeTag('a!b@c#d'), 'ABC');
  assert.strictEqual(S.sanitizeTag('z'), 'Z__');
  assert.strictEqual(S.sanitizeTag(''), 'AAA');
  assert.strictEqual(S.sanitizeTag(null), 'AAA');
  assert.strictEqual(S.sanitizeTag('<b>'), 'B__');
  assert.strictEqual(S.sanitizeTag('fuk'), '???');
});

test('ranking sorts by score, earlier run wins ties, and filters by day', () => {
  const d1 = new Date(2027, 0, 10, 12, 0).getTime(), d2 = new Date(2027, 0, 11, 9, 0).getTime();
  const entries = [
    { tag: 'AAA', score: 5000, ts: d1 + 2000 },
    { tag: 'BBB', score: 9000, ts: d1 + 1000 },
    { tag: 'CCC', score: 5000, ts: d1 },
    { tag: 'DDD', score: 20000, ts: d2 }
  ];
  assert.deepStrictEqual(S.ranked(entries).map(e => e.tag), ['DDD', 'BBB', 'CCC', 'AAA']);
  assert.deepStrictEqual(S.ranked(entries, S.dayKey(d1)).map(e => e.tag), ['BBB', 'CCC', 'AAA']);
  assert.strictEqual(S.rankOf(entries, 9500, S.dayKey(d1)), 1);
  assert.strictEqual(S.rankOf(entries, 9000, S.dayKey(d1)), 2);   // ties rank behind the earlier run
  assert.strictEqual(S.rankOf(entries, 100, S.dayKey(d1)), 4);
  assert.strictEqual(S.rankOf([], 100, S.dayKey(d1)), 1);
});

test('day key uses the local calendar day', () => {
  assert.strictEqual(S.dayKey(new Date(2027, 0, 5, 23, 59).getTime()), '2027-01-05');
  assert.strictEqual(S.dayKey(new Date(2027, 0, 6, 0, 1).getTime()), '2027-01-06');
});

test('CSV export has a header and one row per run, best first', () => {
  const ts = new Date(2027, 0, 10, 12, 0).getTime();
  const csv = S.toCSV([
    { tag: 'LOW', score: 10, tier: 'Ground Level', flick: 4, track: 3, snap: 3, ts },
    { tag: 'TOP', score: 900, tier: 'Ground Level', flick: 400, track: 300, snap: 200, ts: ts + 1 }
  ]).split('\n');
  assert.strictEqual(csv[0], 'tag,score,tier,flick,track,snap,played_at');
  assert.strictEqual(csv.length, 3);
  assert.ok(csv[1].startsWith('TOP,900,'));
});

test('the generator is deterministic for a seed', () => {
  const a = S.rng(42), b = S.rng(42), c = S.rng(43);
  const seqA = [a(), a(), a()], seqB = [b(), b(), b()], seqC = [c(), c(), c()];
  assert.deepStrictEqual(seqA, seqB);
  assert.notDeepStrictEqual(seqA, seqC);
  seqA.forEach(v => assert.ok(v >= 0 && v < 1));
});
