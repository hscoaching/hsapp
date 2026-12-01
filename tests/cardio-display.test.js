const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../cardio.js');

const sprint = { type: 'int', work_s: 6, rest_s: 24, reps: 6, sets: 2, set_rest_s: 240, intensity: 'À fond' };
const cal = { type: 'cal', calories: 15, sets: 5, rest_s: 60, intensity: 'À fond' };

test('resultText: duration as « 3 min 50 s », never as a set with reps/kg', () => {
  assert.equal(C.resultText({ duration_seconds: 230, reps: null }, sprint), '3 min 50 s');
  assert.equal(C.resultText({ duration_seconds: 240 }, sprint), '4 min');
  assert.equal(C.resultText({ duration_seconds: 45 }, null), '45 s');
  assert.equal(C.resultText({ duration_seconds: 1200 }, { type: 'cont', duration_s: 1200 }), '20 min');
});

test('resultText: reps are calories only for the cal type', () => {
  assert.equal(C.resultText({ duration_seconds: 300, reps: 62 }, cal), '5 min · 62 cal');
  assert.equal(C.resultText({ duration_seconds: 300, reps: 62 }, sprint), '5 min');
  assert.equal(C.resultText({ duration_seconds: 300, reps: null }, cal), '5 min');
});

test('resultText: no duration gives an empty string', () => {
  assert.equal(C.resultText({}, sprint), '');
});

test('describeRow: sentence for cardio lines, null for normal lines', () => {
  assert.equal(C.describeRow({ cardio: sprint }, 'Air bike'), 'Air bike : 2 séries de 6 × 6 s, 24 s de récup, 4 min entre les séries. À fond.');
  assert.equal(C.describeRow({ cardio: sprint }), '2 séries de 6 × 6 s, 24 s de récup, 4 min entre les séries. À fond.');
  assert.equal(C.describeRow({ cardio: null, sets: 3, reps: '10' }, 'Squat'), null);
  assert.equal(C.describeRow({ sets: 3 }, 'Squat'), null);
  assert.equal(C.describeRow(null, 'x'), null);
});

test('cardioByExercise: keeps the first cardio spec per exercise, ignores normal rows', () => {
  const rows = [
    { exercise_id: 1, cardio: null },
    { exercise_id: 2, cardio: sprint },
    { exercise_id: 2, cardio: cal },
    { exercise_id: 3 }
  ];
  assert.deepEqual(C.cardioByExercise(rows), { 2: sprint });
  assert.deepEqual(C.cardioByExercise(null), {});
});

test('loadCardioMap: one select per program, cached, only the needed columns', async () => {
  const calls = [];
  const req = async (p) => { calls.push(p); return [{ exercise_id: 7, cardio: sprint }, { exercise_id: 8, cardio: null }]; };
  C._resetCardioCache();
  const a = await C.loadCardioMap(req, 'P1');
  const b = await C.loadCardioMap(req, 'P1');
  assert.deepEqual(a, { 7: sprint });
  assert.equal(b, a);
  assert.deepEqual(calls, ['/rest/v1/program_exercises?select=exercise_id,cardio&program_id=eq.P1&cardio=not.is.null']);
  await C.loadCardioMap(req, 'P2');
  assert.equal(calls.length, 2);
});

test('loadCardioMap: no program or failing request gives an empty map and is not cached', async () => {
  C._resetCardioCache();
  assert.deepEqual(await C.loadCardioMap(async () => { throw new Error('x'); }, null), {});
  let n = 0;
  const flaky = async () => { n++; if (n === 1) throw new Error('offline'); return [{ exercise_id: 1, cardio: sprint }]; };
  assert.deepEqual(await C.loadCardioMap(flaky, 'P9'), {});
  assert.deepEqual(await C.loadCardioMap(flaky, 'P9'), { 1: sprint });
});

test('loadCardioMaps: one entry per distinct program of the sessions, one select each', async () => {
  C._resetCardioCache();
  const calls = [];
  const req = async (p) => { calls.push(p); return p.indexOf('P1') >= 0 ? [{ exercise_id: 5, cardio: sprint }] : []; };
  const maps = await C.loadCardioMaps(req, [{ program_id: 'P1' }, { program_id: 'P1' }, { program_id: 'P2' }, { program_id: null }, null]);
  assert.deepEqual(maps, { P1: { 5: sprint }, P2: {} });
  assert.equal(calls.length, 2);
  assert.deepEqual(await C.loadCardioMaps(req, null), {});
});
