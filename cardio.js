/* © 2026 HS Coaching – Tous droits réservés. */
/* Blocs cardio : logique pure (validation, description, chronologie, préréglages). */
(function (root) {
  'use strict';

  var GO_SECS = 10;
  var TYPES = ['int', 'cont', 'dist', 'cal'];

  function isInt(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }
  function fmtDur(s) {
    if (s < 60) return s + ' s';
    var m = Math.floor(s / 60), r = s % 60;
    return r ? m + ' min ' + r + ' s' : m + ' min';
  }
  function num(v, d) { return v == null ? d : v; }

  function validate(spec) {
    if (!spec || typeof spec !== 'object') return 'Bloc cardio invalide.';
    if (TYPES.indexOf(spec.type) < 0) return 'Choisis un type de bloc cardio.';
    function pos(v, label) { return isInt(v) && v >= 1 ? null : label + ' doit être un nombre entier supérieur à 0.'; }
    function nonNeg(v, label) { return isInt(v) && v >= 0 ? null : label + ' doit être un nombre entier positif ou nul.'; }
    var e;
    if (spec.type === 'int') {
      e = pos(spec.work_s, 'Le temps d\'effort') || nonNeg(num(spec.rest_s, 0), 'Le temps de récup') ||
        pos(spec.reps, 'Le nombre de répétitions') || pos(spec.sets, 'Le nombre de séries') ||
        nonNeg(num(spec.set_rest_s, 0), 'La récup entre les séries');
      if (e) return e;
      if (spec.preset === 'emom' && spec.work_s + num(spec.rest_s, 0) !== 60) return 'En EMOM, effort + récup doivent faire 60 s.';
      return null;
    }
    if (spec.type === 'cont') return pos(spec.duration_s, 'La durée');
    if (spec.type === 'dist') {
      return pos(spec.distance_m, 'La distance') || pos(spec.sets, 'Le nombre de séries') || nonNeg(num(spec.rest_s, 0), 'Le temps de récup');
    }
    return pos(spec.calories, 'Le nombre de calories') || pos(spec.sets, 'Le nombre de séries') || nonNeg(num(spec.rest_s, 0), 'Le temps de récup');
  }

  function describe(spec, machineName) {
    var head = machineName ? machineName + ' : ' : '';
    var body, rest = num(spec.rest_s, 0);
    if (spec.type === 'int') {
      var seq = spec.reps + ' × ' + fmtDur(spec.work_s);
      if (spec.sets > 1) seq = spec.sets + ' séries de ' + seq;
      body = seq + (rest ? ', ' + rest + ' s de récup' : '');
      if (spec.sets > 1 && spec.set_rest_s) body += ', ' + fmtDur(spec.set_rest_s) + ' entre les séries';
    } else if (spec.type === 'cont') {
      body = fmtDur(spec.duration_s) + ' en continu';
    } else {
      var what = spec.type === 'dist' ? spec.distance_m + ' m' : spec.calories + ' calories';
      body = spec.sets + ' × ' + what + (rest ? ', ' + rest + ' s de récup' : '');
    }
    return head + body + '.' + (spec.intensity ? ' ' + spec.intensity + '.' : '');
  }

  function totalSeconds(spec) {
    if (spec.type === 'cont') return spec.duration_s;
    if (spec.type !== 'int') return null;
    var rest = num(spec.rest_s, 0);
    return spec.sets * (spec.reps * spec.work_s + (spec.reps - 1) * rest) + (spec.sets - 1) * num(spec.set_rest_s, 0);
  }

  function timeline(spec) {
    var t = [], s, r;
    if (spec.type === 'cont') {
      t.push({ kind: 'go', secs: GO_SECS, set: 0, rep: 0 });
      t.push({ kind: 'eff', secs: spec.duration_s, set: 1, rep: 1 });
      return t;
    }
    if (spec.type === 'int') {
      var rest = num(spec.rest_s, 0), setRest = num(spec.set_rest_s, 0);
      t.push({ kind: 'go', secs: GO_SECS, set: 0, rep: 0 });
      for (s = 1; s <= spec.sets; s++) {
        for (r = 1; r <= spec.reps; r++) {
          t.push({ kind: 'eff', secs: spec.work_s, set: s, rep: r });
          if (r < spec.reps && rest > 0) t.push({ kind: 'rec', secs: rest, set: s, rep: r });
        }
        if (s < spec.sets && setRest > 0) t.push({ kind: 'big', secs: setRest, set: s, rep: spec.reps });
      }
      return t;
    }
    var rec = num(spec.rest_s, 0);
    for (s = 1; s <= spec.sets; s++) {
      t.push({ kind: 'manual', secs: null, set: s, rep: 1 });
      if (s < spec.sets && rec > 0) t.push({ kind: 'rec', secs: rec, set: s, rep: 1 });
    }
    return t;
  }

  function preset(name, minutes) {
    if (name === 'tabata') {
      return { type: 'int', preset: 'tabata', work_s: 20, rest_s: 10, reps: 8, sets: 1, set_rest_s: 0, intensity: 'À fond' };
    }
    if (name === 'emom') {
      return { type: 'int', preset: 'emom', work_s: 40, rest_s: 20, reps: isInt(minutes) && minutes > 0 ? minutes : 10, sets: 1, set_rest_s: 0, intensity: 'Fort (RPE 8-9)' };
    }
    throw new Error('Préréglage inconnu : ' + name);
  }

  function legacyFields(spec) {
    if (spec.type === 'int') return { sets: spec.sets, reps: spec.reps + ' × ' + fmtDur(spec.work_s) };
    if (spec.type === 'cont') return { sets: 1, reps: fmtDur(spec.duration_s) };
    if (spec.type === 'dist') return { sets: spec.sets, reps: spec.distance_m + ' m' };
    return { sets: spec.sets, reps: spec.calories + ' calories' };
  }

  var api = { validate: validate, describe: describe, totalSeconds: totalSeconds, timeline: timeline, preset: preset, legacyFields: legacyFields };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HSCardio = api;
})(this);
