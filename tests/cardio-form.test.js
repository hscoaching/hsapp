const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../cardio.js');

const intVals = { work_s: '6', rest_s: '24', reps: '6', sets: '2', set_rest_min: '4', intensity: 'À fond' };

test('formToSpec int', () => {
  const r = C.formToSpec('int', intVals);
  assert.equal(r.error, null);
  assert.deepEqual(r.spec, { type: 'int', work_s: 6, rest_s: 24, reps: 6, sets: 2, set_rest_s: 240, intensity: 'À fond' });
});
test('formToSpec int: set rest in decimal minutes, comma accepted', () => {
  const r = C.formToSpec('int', Object.assign({}, intVals, { set_rest_min: '1,5' }));
  assert.equal(r.spec.set_rest_s, 90);
});
test('formToSpec cont: minutes to seconds', () => {
  const r = C.formToSpec('cont', { duration_min: '20', intensity: 'Zone 2 (tu peux parler)' });
  assert.equal(r.error, null);
  assert.deepEqual(r.spec, { type: 'cont', duration_s: 1200, intensity: 'Zone 2 (tu peux parler)' });
});
test('formToSpec dist / cal', () => {
  assert.deepEqual(C.formToSpec('dist', { distance_m: '500', sets: '4', rest_s: '90', intensity: 'Fort (RPE 8-9)' }).spec,
    { type: 'dist', distance_m: 500, sets: 4, rest_s: 90, intensity: 'Fort (RPE 8-9)' });
  assert.deepEqual(C.formToSpec('cal', { calories: '15', sets: '5', rest_s: '60', intensity: 'À fond' }).spec,
    { type: 'cal', calories: 15, sets: 5, rest_s: 60, intensity: 'À fond' });
});
test('formToSpec: empty rest is an error, explicit 0 is allowed', () => {
  const e = C.formToSpec('int', Object.assign({}, intVals, { rest_s: '' }));
  assert.equal(e.spec, null);
  assert.match(e.error, /récup/i);
  assert.equal(C.formToSpec('int', Object.assign({}, intVals, { rest_s: '0' })).spec.rest_s, 0);
  assert.match(C.formToSpec('int', Object.assign({}, intVals, { set_rest_min: ' ' })).error, /repos entre/i);
  assert.match(C.formToSpec('dist', { distance_m: '500', sets: '4', rest_s: '' }).error, /récup/i);
  assert.match(C.formToSpec('cal', { calories: '15', sets: '5', rest_s: '' }).error, /récup/i);
});
test('formToSpec: one set needs no rest between sets', () => {
  const r = C.formToSpec('int', Object.assign({}, intVals, { sets: '1', set_rest_min: '' }));
  assert.equal(r.error, null);
  assert.equal(r.spec.set_rest_s, 0);
});
test('formToSpec: empty effort is an error', () => {
  const r = C.formToSpec('int', Object.assign({}, intVals, { work_s: '' }));
  assert.equal(r.spec, null);
  assert.match(r.error, /effort/i);
});
test('formToSpec: no intensity -> no key', () => {
  const r = C.formToSpec('cont', { duration_min: '10', intensity: '' });
  assert.deepEqual(r.spec, { type: 'cont', duration_s: 600 });
});
test('formToSpec: preset kept only while values match', () => {
  const tab = C.specToForm(C.preset('tabata'));
  assert.equal(C.formToSpec('int', tab, 'tabata').spec.preset, 'tabata');
  assert.equal(C.formToSpec('int', Object.assign({}, tab, { reps: '6' }), 'tabata').spec.preset, undefined);
  const emom = C.specToForm(C.preset('emom', 12));
  assert.equal(C.formToSpec('int', emom, 'emom').spec.preset, 'emom');
  assert.equal(C.formToSpec('int', Object.assign({}, emom, { work_s: '30', rest_s: '30', reps: '15' }), 'emom').spec.preset, 'emom');
  const broken = C.formToSpec('int', Object.assign({}, emom, { work_s: '45' }), 'emom');
  assert.equal(broken.error, null);
  assert.equal(broken.spec.preset, undefined);
});
test('specToForm round trip', () => {
  const specs = [
    { type: 'int', work_s: 6, rest_s: 24, reps: 6, sets: 2, set_rest_s: 240, intensity: 'À fond' },
    { type: 'int', work_s: 30, rest_s: 0, reps: 5, sets: 3, set_rest_s: 90 },
    { type: 'cont', duration_s: 1200, intensity: 'Modéré' },
    { type: 'dist', distance_m: 500, sets: 4, rest_s: 90, intensity: 'Fort (RPE 8-9)' },
    { type: 'cal', calories: 15, sets: 5, rest_s: 60, intensity: 'À fond' },
    C.preset('tabata'), C.preset('emom', 8)];
  specs.forEach(s => {
    const r = C.formToSpec(s.type, C.specToForm(s), s.preset);
    assert.equal(r.error, null);
    assert.deepEqual(r.spec, s);
  });
  assert.equal(C.specToForm({ type: 'int', work_s: 6, rest_s: 24, reps: 6, sets: 2, set_rest_s: 90 }).set_rest_min, '1.5');
});
test('machineList: Cardio category + Air bike, sorted', () => {
  const ex = [
    { id: 'a', name: 'Squat', category: 'Jambes' },
    { id: 'b', name: 'Rameur', category: 'Cardio' },
    { id: 'c', name: 'Air Bike', category: 'Jambes' },
    { id: 'd', name: 'Vélo', category: 'cardio' },
    { id: 'e', name: 'Air squat', category: 'Jambes' }];
  assert.deepEqual(C.machineList(ex), [{ id: 'c', name: 'Air Bike' }, { id: 'b', name: 'Rameur' }, { id: 'd', name: 'Vélo' }]);
  assert.deepEqual(C.machineList(null), []);
});
test('formatDuration', () => {
  assert.equal(C.formatDuration(552), '9 min 12 s');
  assert.equal(C.formatDuration(45), '45 s');
});
