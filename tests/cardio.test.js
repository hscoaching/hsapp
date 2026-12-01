const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../cardio.js');

const sprint = { type: 'int', work_s: 6, rest_s: 24, reps: 6, sets: 2, set_rest_s: 240, intensity: 'À fond' };
const cont = { type: 'cont', duration_s: 1200, intensity: 'Zone 2 (tu peux parler)' };
const dist = { type: 'dist', distance_m: 500, sets: 4, rest_s: 90, intensity: 'Fort (RPE 8-9)' };
const cal = { type: 'cal', calories: 15, sets: 5, rest_s: 60, intensity: 'À fond' };

test('describe', () => {
  assert.equal(C.describe(sprint, 'Air bike'), 'Air bike : 2 séries de 6 × 6 s, 24 s de récup, 4 min entre les séries. À fond.');
  assert.equal(C.describe(cont, 'Vélo'), 'Vélo : 20 min en continu. Zone 2 (tu peux parler).');
  assert.equal(C.describe(dist, 'Rameur'), 'Rameur : 4 × 500 m, 90 s de récup. Fort (RPE 8-9).');
  assert.equal(C.describe(cal, 'Air bike'), 'Air bike : 5 × 15 calories, 60 s de récup. À fond.');
});
test('describe one set / no intensity / min+s', () => {
  const one = Object.assign({}, sprint, { sets: 1 });
  const d = C.describe(one, 'Air bike');
  assert.ok(!d.includes('entre les séries'));
  assert.equal(d, 'Air bike : 6 × 6 s, 24 s de récup. À fond.');
  assert.equal(C.describe({ type: 'cont', duration_s: 90 }, 'Vélo'), 'Vélo : 1 min 30 s en continu.');
});
test('totalSeconds', () => {
  assert.equal(C.totalSeconds(sprint), 2 * (6 * 6 + 5 * 24) + 240);
  assert.equal(C.totalSeconds(sprint), 552);
  assert.equal(C.totalSeconds(cont), 1200);
  assert.equal(C.totalSeconds(dist), null);
  assert.equal(C.totalSeconds(cal), null);
});
test('timeline int', () => {
  const t = C.timeline(sprint);
  assert.equal(t.length, 24);
  assert.deepEqual(t[0], { kind: 'go', secs: 10, set: 0, rep: 0 });
  assert.equal(t.filter(s => s.kind === 'eff').length, 12);
  const big = t.filter(s => s.kind === 'big');
  assert.equal(big.length, 1);
  assert.equal(big[0].secs, 240);
  assert.equal(t[t.length - 1].kind, 'eff');
  const iBig = t.findIndex(s => s.kind === 'big');
  assert.equal(t[iBig - 1].kind, 'eff');
  assert.equal(t[iBig + 1].kind, 'eff');
  assert.equal(t[1].set, 1); assert.equal(t[1].rep, 1);
});
test('timeline cont / dist', () => {
  assert.deepEqual(C.timeline(cont), [
    { kind: 'go', secs: 10, set: 0, rep: 0 },
    { kind: 'eff', secs: 1200, set: 1, rep: 1 }]);
  const t = C.timeline(dist);
  assert.equal(t.filter(s => s.kind === 'manual').length, 4);
  const rec = t.filter(s => s.kind === 'rec');
  assert.equal(rec.length, 3);
  assert.ok(rec.every(s => s.secs === 90));
  assert.ok(!t.some(s => s.kind === 'go'));
  assert.equal(t[0].secs, null);
  assert.equal(t[t.length - 1].kind, 'manual');
});
test('preset', () => {
  assert.deepEqual(C.preset('tabata'), { type: 'int', preset: 'tabata', work_s: 20, rest_s: 10, reps: 8, sets: 1, set_rest_s: 0, intensity: 'À fond' });
  const e = C.preset('emom', 10);
  assert.equal(e.reps, 10);
  assert.equal(e.work_s + e.rest_s, 60);
  assert.equal(e.preset, 'emom');
  assert.equal(e.type, 'int');
  assert.equal(e.sets, 1);
  assert.equal(C.validate(e), null);
  assert.equal(C.validate(C.preset('tabata')), null);
});
test('validate', () => {
  [sprint, cont, dist, cal].forEach(s => assert.equal(C.validate(s), null));
  assert.equal(typeof C.validate(Object.assign({}, sprint, { work_s: 0 })), 'string');
  assert.equal(typeof C.validate(Object.assign({}, sprint, { sets: 0 })), 'string');
  assert.equal(typeof C.validate({ work_s: 5, sets: 1 }), 'string');
  assert.equal(typeof C.validate({ type: 'zzz' }), 'string');
  assert.equal(typeof C.validate(Object.assign(C.preset('emom', 5), { work_s: 70 })), 'string');
  assert.equal(typeof C.validate(Object.assign({}, sprint, { rest_s: -1 })), 'string');
  assert.equal(typeof C.validate(Object.assign({}, sprint, { reps: 2.5 })), 'string');
  assert.equal(C.validate(null) !== null, true);
});
test('legacyFields', () => {
  assert.deepEqual(C.legacyFields(sprint), { sets: 2, reps: '6 × 6 s' });
  assert.deepEqual(C.legacyFields(cont), { sets: 1, reps: '20 min' });
  assert.deepEqual(C.legacyFields(dist), { sets: 4, reps: '500 m' });
  assert.deepEqual(C.legacyFields(cal), { sets: 5, reps: '15 calories' });
});
test('validate caps (bloc démesuré refusé)', () => {
  const w = (base, k, v) => C.validate(Object.assign({}, base, { [k]: v }));
  // limites incluses
  assert.equal(w(sprint, 'work_s', 3600), null);
  assert.equal(w(sprint, 'rest_s', 3600), null);
  assert.equal(w(sprint, 'reps', 100), null);
  assert.equal(w(sprint, 'sets', 20), null);
  assert.equal(w(sprint, 'set_rest_s', 3600), null);
  assert.equal(w(cont, 'duration_s', 14400), null);
  assert.equal(w(dist, 'distance_m', 50000), null);
  assert.equal(w(dist, 'sets', 20), null);
  assert.equal(w(dist, 'rest_s', 3600), null);
  assert.equal(w(cal, 'calories', 2000), null);
  assert.equal(w(cal, 'sets', 20), null);
  assert.equal(w(cal, 'rest_s', 3600), null);
  // au-delà : message en français
  assert.equal(w(sprint, 'work_s', 3601), 'Le temps d\'effort ne peut pas dépasser 1 h.');
  assert.equal(w(sprint, 'rest_s', 3601), 'Le temps de récup ne peut pas dépasser 1 h.');
  assert.equal(w(sprint, 'reps', 100000), 'Le nombre de répétitions ne peut pas dépasser 100.');
  assert.equal(w(sprint, 'sets', 21), 'Le nombre de séries ne peut pas dépasser 20.');
  assert.equal(w(sprint, 'set_rest_s', 3601), 'La récup entre les séries ne peut pas dépasser 1 h.');
  assert.equal(w(cont, 'duration_s', 14401), 'La durée ne peut pas dépasser 4 h.');
  assert.equal(w(dist, 'distance_m', 50001), 'La distance ne peut pas dépasser 50 km (50 000 m).');
  assert.equal(w(dist, 'sets', 21), 'Le nombre de séries ne peut pas dépasser 20.');
  assert.equal(w(dist, 'rest_s', 3601), 'Le temps de récup ne peut pas dépasser 1 h.');
  assert.equal(w(cal, 'calories', 2001), 'Le nombre de calories ne peut pas dépasser 2000.');
  assert.equal(w(cal, 'sets', 21), 'Le nombre de séries ne peut pas dépasser 20.');
  assert.equal(w(cal, 'rest_s', 3601), 'Le temps de récup ne peut pas dépasser 1 h.');
  // les plafonds passent après les contrôles de type (une valeur non entière reste signalée comme telle)
  assert.match(w(sprint, 'reps', 'abc'), /nombre entier/);
  // le plus gros bloc autorisé reste une chronologie raisonnable
  const big = { type: 'int', work_s: 3600, rest_s: 3600, reps: 100, sets: 20, set_rest_s: 3600 };
  assert.equal(C.validate(big), null);
  assert.ok(C.timeline(big).length < 5000);
});
