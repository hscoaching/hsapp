const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../cardio.js');

const sprint = { type: 'int', work_s: 6, rest_s: 24, reps: 6, sets: 2, set_rest_s: 240, intensity: 'À fond' };
const short = { type: 'int', work_s: 2, rest_s: 3, reps: 2, sets: 2, set_rest_s: 4, intensity: 'À fond' };
const emom = { type: 'int', preset: 'emom', work_s: 40, rest_s: 20, reps: 10, sets: 1, set_rest_s: 0, intensity: 'Fort (RPE 8-9)' };
const cont = { type: 'cont', duration_s: 1200, intensity: 'Zone 2 (tu peux parler)' };
const dist = { type: 'dist', distance_m: 500, sets: 4, rest_s: 90, intensity: 'Fort (RPE 8-9)' };
const cal = { type: 'cal', calories: 15, sets: 5, rest_s: 60, intensity: 'À fond' };

test('advance: stays in the current phase before its end', () => {
  const tl = C.timeline(short);
  assert.deepEqual(C.advance(tl, 0, 1000, 1000 + 9999), { idx: 0, phaseStart: 1000, done: false, moved: 0 });
});

test('advance: crosses phase ends and keeps exact phase starts (background tab)', () => {
  const tl = C.timeline(short); // go10 eff2 rec3 eff2 big4 eff2 rec3 eff2
  // 10 + 2 + 3 = 15 s later we are at the start of eff 1/2 rep 2
  const r = C.advance(tl, 0, 0, 15000);
  assert.equal(r.idx, 3);
  assert.equal(r.phaseStart, 15000);
  assert.equal(r.moved, 3);
  assert.equal(r.done, false);
  const r2 = C.advance(tl, 0, 0, 16500);
  assert.equal(r2.idx, 3);
  assert.equal(r2.phaseStart, 15000);
});

test('advance: finishing returns done with the exact end time', () => {
  const tl = C.timeline(short);
  const total = 10 + C.totalSeconds(short);
  const r = C.advance(tl, 0, 0, total * 1000 + 60000);
  assert.equal(r.done, true);
  assert.equal(r.idx, tl.length);
  assert.equal(r.phaseStart, total * 1000);
});

test('advance: stops on a manual step (waits for « Série faite »)', () => {
  const tl = C.timeline(dist); // manual rec manual rec ...
  assert.deepEqual(C.advance(tl, 0, 0, 999999), { idx: 0, phaseStart: 0, done: false, moved: 0 });
  const r = C.advance(tl, 1, 0, 200000); // rec 90 s then manual
  assert.equal(r.idx, 2);
  assert.equal(r.phaseStart, 90000);
});

test('remainingMs', () => {
  const tl = C.timeline(short);
  assert.equal(C.remainingMs(tl, 0, 0, 2500), 7500);
  assert.equal(C.remainingMs(tl, 0, 0, 20000), 0);
  assert.equal(C.remainingMs(C.timeline(dist), 0, 0, 5000), null);
});

test('clock: mm:ss, countdown rounds up', () => {
  assert.equal(C.clock(7500), '00:08');
  assert.equal(C.clock(7500, true), '00:07');
  assert.equal(C.clock(0), '00:00');
  assert.equal(C.clock(240000), '04:00');
  assert.equal(C.clock(3725000, true), '62:05');
});

test('upNext', () => {
  const tl = C.timeline(sprint);
  assert.equal(C.upNext(sprint, tl, 0), 'Ensuite : sprint 1/6');
  assert.equal(C.upNext(sprint, tl, 1), 'Ensuite : récup 24 s');
  assert.equal(C.upNext(sprint, tl, 2), 'Ensuite : sprint 2/6');
  const iBig = tl.findIndex(s => s.kind === 'big');
  assert.equal(C.upNext(sprint, tl, iBig - 1), 'Ensuite : grosse récup 4 min');
  assert.equal(C.upNext(sprint, tl, iBig), 'Ensuite : série 2/2 · sprint 1/6');
  assert.equal(C.upNext(sprint, tl, tl.length - 1), 'Fin du bloc');
  assert.equal(C.upNext(emom, C.timeline(emom), 0), 'Ensuite : effort 1/10');
  const tc = C.timeline(cont);
  assert.equal(C.upNext(cont, tc, 0), 'Ensuite : 20 min en continu');
  const td = C.timeline(dist);
  assert.equal(C.upNext(dist, td, 0), 'Ensuite : récup 90 s');
  assert.equal(C.upNext(dist, td, 1), 'Ensuite : série 2/4 · 500 m');
  assert.equal(C.upNext(cal, C.timeline(cal), 1), 'Ensuite : série 2/5 · 15 calories');
});

test('view: header, word and subline per phase', () => {
  const tl = C.timeline(sprint);
  assert.deepEqual(C.view(sprint, tl, 0), { mode: 'rest', head: 'Échauffement', word: 'Mise en route', sub: 'Accélère doucement' });
  assert.deepEqual(C.view(sprint, tl, 1), { mode: 'effort', head: 'Série 1/2', word: 'FONCE', sub: 'Sprint 1/6 · À fond' });
  assert.deepEqual(C.view(sprint, tl, 2), { mode: 'rest', head: 'Série 1/2', word: 'Récup', sub: 'Respire, relâche' });
  const iBig = tl.findIndex(s => s.kind === 'big');
  assert.deepEqual(C.view(sprint, tl, iBig), { mode: 'rest', head: 'Série 1/2', word: 'Grosse récup', sub: 'Bois, marche, respire' });
  assert.equal(C.view(sprint, tl, iBig + 1).head, 'Série 2/2');
  const tc = C.timeline(cont);
  assert.deepEqual(C.view(cont, tc, 1), { mode: 'effort', head: 'En continu', word: "C'est parti", sub: 'Zone 2 (tu peux parler)' });
  const td = C.timeline(dist);
  assert.deepEqual(C.view(dist, td, 2), { mode: 'manual', head: 'Série 2/4', word: '500 m', sub: 'Fort (RPE 8-9)' });
  assert.equal(C.view(cal, C.timeline(cal), 0).word, '15 calories');
  const noInt = Object.assign({}, sprint, { intensity: '' });
  assert.equal(C.view(noInt, C.timeline(noInt), 1).sub, 'Sprint 1/6');
  assert.equal(C.view(emom, C.timeline(emom), 1).sub, 'Effort 1/10 · Fort (RPE 8-9)');
});

test('segments: one per effort, done / current / todo, new set flag', () => {
  const tl = C.timeline(short); // go eff rec eff big eff rec eff
  const st = i => C.segments(tl, i).map(s => s.state[0]).join('');
  assert.equal(C.segments(tl, 0).length, 4);
  assert.deepEqual(C.segments(tl, 0).map(s => s.newSet), [false, false, true, false]);
  assert.equal(st(0), 'tttt');
  assert.equal(st(1), 'cttt');
  assert.equal(st(2), 'dttt');
  assert.equal(st(4), 'ddtt');
  assert.equal(st(7), 'dddc');
  assert.equal(st(8), 'dddd');
  assert.equal(C.segments(C.timeline(dist), 2).map(s => s.state[0]).join(''), 'dctt');
});

test('endField: label of the optional number on the end screen', () => {
  assert.equal(C.endField(sprint), 'Calories sur ton meilleur sprint');
  assert.equal(C.endField(cal), 'Calories sur ton meilleur sprint');
  assert.equal(C.endField(dist), 'Temps total (min)');
  assert.equal(C.endField(cont), null);
  assert.equal(C.endField(emom), 'Calories sur ton meilleur effort');
});

test('parseValue', () => {
  assert.equal(C.parseValue(''), null);
  assert.equal(C.parseValue('  '), null);
  assert.equal(C.parseValue('18'), 18);
  assert.equal(C.parseValue('8,5'), 8.5);
  assert.equal(C.parseValue('abc'), null);
  assert.equal(C.parseValue('-3'), null);
  assert.equal(C.parseValue('0'), null);
});

test('logPlan: what the session logs for a finished or stopped block', () => {
  assert.deepEqual(C.logPlan(cal, { elapsed_s: 400, value: 17, feel: 'Dur', done: 5, total: 5, stopped: false }), { sec: 400, reps: 17, note: '5/5 séries · Dur' });
  assert.deepEqual(C.logPlan(sprint, { elapsed_s: 552, value: 18, feel: 'À fond', done: 12, total: 12, stopped: false }), { sec: 552, reps: null, note: '12/12 sprints · À fond · meilleur sprint 18 cal' });
  assert.deepEqual(C.logPlan(sprint, { elapsed_s: 150, value: null, feel: 'Dur', done: 4, total: 12, stopped: true }), { sec: 150, reps: null, note: '4/12 sprints · arrêté · Dur' });
  assert.deepEqual(C.logPlan(dist, { elapsed_s: 900, value: 8.5, feel: null, done: 2, total: 4, stopped: true }), { sec: 900, reps: null, note: '2/4 séries · arrêté · temps total 8,5 min' });
  assert.deepEqual(C.logPlan(cont, { elapsed_s: 730, value: null, feel: null, done: 12, total: 20, stopped: true }), { sec: 730, reps: null, note: '12/20 min · arrêté' });
  assert.deepEqual(C.logPlan(cont, { elapsed_s: 0, value: null, feel: null }), { sec: 1, reps: null, note: null });
  assert.equal(C.logPlan(cal, { elapsed_s: 400, value: 17.6, feel: null }).reps, 18);
  assert.equal(C.logPlan(emom, { elapsed_s: 600, done: 10, total: 10 }).note, '10/10 efforts');
  assert.equal(C.logPlan(emom, { elapsed_s: 600, value: 14, done: 10, total: 10 }).note, '10/10 efforts · meilleur effort 14 cal');
});

test('progress: efforts / sets completed vs planned at phase idx', () => {
  const tl = C.timeline(sprint); // go, eff1, rec, eff2, ...
  assert.deepEqual(C.progress(sprint, tl, 0, 0), { done: 0, total: 12 });
  assert.deepEqual(C.progress(sprint, tl, 1, 5000), { done: 0, total: 12 }); // effort in progress does not count
  assert.deepEqual(C.progress(sprint, tl, 2, 0), { done: 1, total: 12 });
  const iBig = tl.findIndex(s => s.kind === 'big');
  assert.deepEqual(C.progress(sprint, tl, iBig, 0), { done: 6, total: 12 });
  assert.deepEqual(C.progress(sprint, tl, tl.length, 0), { done: 12, total: 12 });
  const td = C.timeline(dist);
  assert.deepEqual(C.progress(dist, td, 0, 99999), { done: 0, total: 4 });
  assert.deepEqual(C.progress(dist, td, 1, 0), { done: 1, total: 4 });
  assert.deepEqual(C.progress(dist, td, 4, 0), { done: 2, total: 4 });
  const tc = C.timeline(cont);
  assert.deepEqual(C.progress(cont, tc, 0, 9000), { done: 0, total: 20 });
  assert.deepEqual(C.progress(cont, tc, 1, 12 * 60000 + 59000), { done: 12, total: 20 });
  assert.deepEqual(C.progress(cont, tc, 1, 99 * 60000), { done: 20, total: 20 });
  assert.deepEqual(C.progress(cont, tc, tc.length, 0), { done: 20, total: 20 });
});

test('progressText', () => {
  assert.equal(C.progressText(sprint, { done: 4, total: 12 }), '4 sprints sur 12');
  assert.equal(C.progressText(sprint, { done: 1, total: 12 }), '1 sprint sur 12');
  assert.equal(C.progressText(dist, { done: 2, total: 4 }), '2 séries sur 4');
  assert.equal(C.progressText(cont, { done: 12, total: 20 }), '12 min sur 20');
  assert.equal(C.progressText(emom, { done: 3, total: 10 }), '3 efforts sur 10');
});

test('cardio.js still loads in Node without a DOM and exports runBlock', () => {
  assert.equal(typeof C.runBlock, 'function');
});
