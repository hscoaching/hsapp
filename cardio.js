/* © 2026 HS Coaching – Tous droits réservés. */
/* Blocs cardio : logique pure (validation, description, chronologie, préréglages) + formulaire coach (openForm, navigateur seulement). */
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

  /* ---------- Formulaire coach : conversions pures (testées sous Node) ---------- */

  function parseNum(v) {
    if (v == null) return null;
    var t = String(v).trim().replace(',', '.');
    if (t === '') return null;
    return Number(t);
  }
  function fold(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); }
  function str(v) { return v == null ? '' : String(v); }
  function minStr(secs) { return secs == null ? '' : String(Math.round(secs / 60 * 100) / 100); }

  function presetMatches(spec, name) {
    if (!spec || spec.type !== 'int' || spec.sets !== 1 || num(spec.set_rest_s, 0) !== 0) return false;
    if (name === 'tabata') return spec.work_s === 20 && num(spec.rest_s, 0) === 10 && spec.reps === 8;
    if (name === 'emom') return spec.work_s + num(spec.rest_s, 0) === 60;
    return false;
  }

  var REST_MSG = 'Indique la récup (mets 0 s\'il n\'y en a pas).';
  var SET_REST_MSG = 'Indique le repos entre les séries (mets 0 s\'il n\'y en a pas).';

  /* vals : valeurs brutes des champs (chaînes). Renvoie {spec, error}. */
  function formToSpec(type, vals, presetName) {
    vals = vals || {};
    if (TYPES.indexOf(type) < 0) return { spec: null, error: 'Choisis un type de bloc cardio.' };
    var g = function (k) { return parseNum(vals[k]); };
    var spec = { type: type }, err = null;
    function need(k, msg) { var v = g(k); if (v === null && !err) err = msg; return v; }
    if (type === 'int') {
      spec.work_s = need('work_s', 'Indique le temps d\'effort.');
      spec.rest_s = need('rest_s', REST_MSG);
      spec.reps = need('reps', 'Indique le nombre de répétitions.');
      spec.sets = need('sets', 'Indique le nombre de séries.');
      var sr = g('set_rest_min');
      if (sr === null && spec.sets > 1 && !err) err = SET_REST_MSG;
      spec.set_rest_s = sr === null ? 0 : Math.round(sr * 60);
    } else if (type === 'cont') {
      var d = need('duration_min', 'Indique la durée.');
      spec.duration_s = d === null ? null : Math.round(d * 60);
    } else {
      if (type === 'dist') spec.distance_m = need('distance_m', 'Indique la distance.');
      else spec.calories = need('calories', 'Indique le nombre de calories.');
      spec.sets = need('sets', 'Indique le nombre de séries.');
      spec.rest_s = need('rest_s', REST_MSG);
    }
    var it = String(vals.intensity || '').trim();
    if (it) spec.intensity = it;
    if (err) return { spec: null, error: err };
    if (presetName && presetMatches(spec, presetName)) spec.preset = presetName;
    err = validate(spec);
    return err ? { spec: null, error: err } : { spec: spec, error: null };
  }

  function specToForm(spec) {
    spec = spec || {};
    return {
      work_s: str(spec.work_s), rest_s: str(spec.rest_s), reps: str(spec.reps), sets: str(spec.sets),
      set_rest_min: minStr(spec.set_rest_s), duration_min: minStr(spec.duration_s),
      distance_m: str(spec.distance_m), calories: str(spec.calories), intensity: str(spec.intensity)
    };
  }

  function machineList(exercises) {
    return (exercises || []).filter(function (e) {
      return e && e.id && (fold(e.category) === 'cardio' || fold(e.name) === 'air bike');
    }).map(function (e) { return { id: e.id, name: e.name }; })
      .sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'fr'); });
  }

  /* ---------- Formulaire coach : interface (navigateur uniquement) ---------- */

  var INTENSITIES = {
    int: ['À fond', 'Fort (RPE 8-9)', 'Modéré'],
    cont: ['Zone 2 (tu peux parler)', 'Modéré', 'Fort'],
    dist: ['À fond', 'Fort (RPE 8-9)', 'Modéré'],
    cal: ['À fond', 'Fort (RPE 8-9)', 'Modéré']
  };
  var DEFAULTS = {
    int: { work_s: '30', rest_s: '30', reps: '8', sets: '1', set_rest_min: '2', intensity: 'À fond' },
    cont: { duration_min: '20', intensity: 'Zone 2 (tu peux parler)' },
    dist: { distance_m: '500', sets: '4', rest_s: '90', intensity: 'Fort (RPE 8-9)' },
    cal: { calories: '15', sets: '5', rest_s: '60', intensity: 'À fond' }
  };
  var TYPE_LABELS = { int: 'Intervalles', cont: 'Continu', dist: 'Distance', cal: 'Calories' };
  var FIELDS = {
    int: [['work_s', 'Effort', 's'], ['rest_s', 'Récup', 's'], ['reps', 'Répétitions', '×'], ['sets', 'Séries', '×'], ['set_rest_min', 'Repos entre séries', 'min', 'wide']],
    cont: [['duration_min', 'Durée', 'min', 'wide']],
    dist: [['distance_m', 'Distance', 'm'], ['sets', 'Séries', '×'], ['rest_s', 'Récup', 's', 'wide']],
    cal: [['calories', 'Calories', 'kcal'], ['sets', 'Séries', '×'], ['rest_s', 'Récup', 's', 'wide']]
  };
  var CSS = '.hc-ov{position:fixed;top:0;right:0;bottom:0;left:0;z-index:9000;background:rgba(0,0,0,.72);display:flex;align-items:flex-end;justify-content:center}' +
    '@media (min-width:700px){.hc-ov{align-items:center}}' +
    '.hc-sh{background:var(--bg,#0b0b0c);color:var(--ink,#f5f5f5);border:1px solid var(--line,#2c2c30);border-radius:0;width:100%;max-width:520px;max-height:94vh;overflow-y:auto;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));box-sizing:border-box;font-family:inherit}' +
    '.hc-sh *{box-sizing:border-box}' +
    '.hc-hd{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:14px}' +
    '.hc-hd h2{font-family:Cinzel,serif;text-transform:uppercase;font-size:20px;letter-spacing:.04em;line-height:1.1;margin:0}' +
    '.hc-day{color:var(--ink-muted,#9a9a9e);font-size:13px;margin-top:4px}' +
    '.hc-x{background:0 0;border:1px solid var(--line,#2c2c30);border-radius:0;color:var(--ink,#f5f5f5);width:38px;height:38px;font-size:16px;cursor:pointer;flex:none}' +
    '.hc-lb{display:block;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-muted,#9a9a9e);margin:14px 0 6px}' +
    '.hc-sh select,.hc-sh input{width:100%;min-height:46px;background:var(--surface-2,#1f2024);color:var(--ink,#f5f5f5);border:1px solid var(--line,#2c2c30);border-radius:0;padding:0 12px;font:inherit;font-size:16px;-webkit-appearance:none;appearance:none}' +
    '.hc-sh select{background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-position:calc(100% - 18px) 20px,calc(100% - 13px) 20px;background-size:5px 5px;background-repeat:no-repeat;padding-right:34px}' +
    '.hc-types{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
    '.hc-types button,.hc-chip{min-height:46px;background:0 0;color:var(--ink,#f5f5f5);border:1px solid var(--line,#2c2c30);border-radius:0;font:inherit;font-weight:700;font-size:13px;letter-spacing:.08em;text-transform:uppercase;cursor:pointer}' +
    '.hc-types button.on,.hc-chip.on{background:var(--ink,#f5f5f5);color:var(--bg,#0b0b0c);border-color:var(--ink,#f5f5f5)}' +
    '.hc-chips{display:flex;gap:8px;margin-top:14px}.hc-chip{flex:1;min-height:38px;font-size:12px}' +
    '.hc-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}.hc-grid .wide{grid-column:1/-1}' +
    '.hc-in{position:relative}.hc-in input{padding-right:44px}.hc-in i{position:absolute;right:12px;top:50%;transform:translateY(-50%);font-style:normal;color:var(--ink-muted,#9a9a9e);font-size:13px;pointer-events:none}' +
    '.hc-pv{border:1px solid var(--line,#2c2c30);padding:12px 14px;margin-top:18px}' +
    '.hc-pv b{display:block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-muted,#9a9a9e);margin-bottom:6px}' +
    '.hc-pv p{margin:0;font-size:15px;line-height:1.4}.hc-pv small{display:block;margin-top:6px;color:var(--ink-muted,#9a9a9e);font-size:13px}' +
    '.hc-go{display:block;width:100%;min-height:52px;margin-top:16px;background:var(--ink,#f5f5f5);color:var(--bg,#0b0b0c);border:0;border-radius:0;font:inherit;font-weight:700;letter-spacing:.1em;text-transform:uppercase;font-size:14px;cursor:pointer}' +
    '.hc-err{color:#ff6b5e;font-size:14px;margin-top:10px;min-height:1em}';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }

  /* opts : {existing:{spec, exercise_id}|null, machines:[{id,name}], onSave(spec, exercise_id), day?} */
  function openForm(opts) {
    opts = opts || {};
    var doc = root.document;
    if (!doc.getElementById('hcCss')) {
      var st = doc.createElement('style'); st.id = 'hcCss'; st.textContent = CSS; doc.head.appendChild(st);
    }
    var old = doc.getElementById('hcOverlay'); if (old) old.remove();
    var ex = opts.existing && opts.existing.spec ? opts.existing : null;
    var machines = (opts.machines || []).slice();
    var exId = ex ? ex.exercise_id : (machines[0] && machines[0].id);
    var type = ex && TYPES.indexOf(ex.spec.type) >= 0 ? ex.spec.type : 'int';
    var vals = {}; TYPES.forEach(function (t) { vals[t] = Object.assign({}, DEFAULTS[t]); });
    if (ex) vals[type] = Object.assign({}, DEFAULTS[type], specToForm(ex.spec));
    var presetName = ex && ex.spec.preset ? ex.spec.preset : null;

    var ov = doc.createElement('div'); ov.className = 'hc-ov'; ov.id = 'hcOverlay';
    ov.innerHTML = '<div class="hc-sh" role="dialog" aria-modal="true" aria-labelledby="hcTitle">' +
      '<div class="hc-hd"><div><h2 id="hcTitle">' + (ex ? 'Modifier le bloc cardio' : 'Ajouter un bloc cardio') + '</h2>' +
      (opts.day ? '<div class="hc-day">' + esc(opts.day) + '</div>' : '') + '</div>' +
      '<button type="button" class="hc-x" data-a="close" aria-label="Fermer">✕</button></div>' +
      '<label class="hc-lb" for="hcMachine">Machine</label><select id="hcMachine">' +
      (machines.length ? machines.map(function (m) { return '<option value="' + esc(m.id) + '"' + (m.id === exId ? ' selected' : '') + '>' + esc(m.name) + '</option>'; }).join('')
        : '<option value="">Aucune machine cardio dans la bibliothèque</option>') + '</select>' +
      '<span class="hc-lb">Type de bloc</span><div class="hc-types">' +
      TYPES.map(function (t) { return '<button type="button" data-t="' + t + '">' + TYPE_LABELS[t] + '</button>'; }).join('') + '</div>' +
      '<div id="hcFields"></div>' +
      '<div class="hc-pv"><b>Ce que verra le client</b><p id="hcDesc"></p><small id="hcDur"></small></div>' +
      '<button type="button" class="hc-go" data-a="save">' + (ex ? 'Enregistrer' : 'Ajouter au programme') + '</button>' +
      '<div class="hc-err" id="hcErr" role="alert"></div></div>';
    doc.body.appendChild(ov);
    var $ = function (id) { return doc.getElementById(id); };

    function machineName() {
      var id = $('hcMachine').value;
      for (var i = 0; i < machines.length; i++) if (machines[i].id === id) return machines[i].name;
      return '';
    }
    function readFields() {
      var box = $('hcFields');
      [].forEach.call(box.querySelectorAll('[data-k]'), function (el) { vals[type][el.getAttribute('data-k')] = el.value; });
    }
    function renderFields() {
      var v = vals[type], list = INTENSITIES[type].slice();
      if (v.intensity && list.indexOf(v.intensity) < 0) list.push(v.intensity);
      if (!v.intensity) v.intensity = list[0];
      var h = '';
      if (type === 'int') {
        h += '<div class="hc-chips"><button type="button" class="hc-chip" data-p="tabata">Tabata</button><button type="button" class="hc-chip" data-p="emom">EMOM</button></div>';
      }
      h += '<div class="hc-grid">' + FIELDS[type].map(function (f) {
        return '<div class="' + (f[3] || '') + '"><label class="hc-lb" for="hc_' + f[0] + '">' + f[1] + '</label><div class="hc-in">' +
          '<input id="hc_' + f[0] + '" data-k="' + f[0] + '" type="text" inputmode="' + (/min$/.test(f[0]) ? 'decimal' : 'numeric') + '" value="' + esc(v[f[0]]) + '"><i>' + f[2] + '</i></div></div>';
      }).join('') + '</div>';
      h += '<label class="hc-lb" for="hc_intensity">Intensité</label><select id="hc_intensity" data-k="intensity">' +
        list.map(function (o) { return '<option' + (o === v.intensity ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
      $('hcFields').innerHTML = h;
      [].forEach.call(ov.querySelectorAll('.hc-types button'), function (b) { b.classList.toggle('on', b.getAttribute('data-t') === type); });
      update();
    }
    function current() { readFields(); return formToSpec(type, vals[type], type === 'int' ? presetName : null); }
    function update() {
      var r = current();
      var kept = r.spec && r.spec.preset ? r.spec.preset : null;
      [].forEach.call(ov.querySelectorAll('.hc-chip'), function (b) { b.classList.toggle('on', b.getAttribute('data-p') === kept); });
      if (r.spec) {
        $('hcDesc').textContent = describe(r.spec, machineName());
        var tot = totalSeconds(r.spec);
        $('hcDur').textContent = tot != null ? 'Durée du bloc : ' + fmtDur(tot) + ' · chrono automatique' : 'Le client valide chaque série quand il a fini';
      } else {
        $('hcDesc').textContent = 'Complète les champs pour voir la phrase.';
        $('hcDur').textContent = '';
      }
      $('hcErr').textContent = '';
      return r;
    }
    function close() { ov.remove(); doc.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    function applyPreset(name) {
      var mins;
      if (name === 'emom') {
        var cur = presetName === 'emom' ? vals.int.reps : '10';
        var ans = root.prompt ? root.prompt('EMOM : combien de minutes ?', cur) : cur;
        if (ans === null) return;
        mins = parseInt(String(ans).trim(), 10);
        if (!(mins >= 1)) { $('hcErr').textContent = 'Indique un nombre de minutes.'; return; }
      }
      var p = preset(name, mins);
      vals.int = Object.assign({}, vals.int, specToForm(p));
      presetName = name;
      renderFields();
    }
    function save() {
      var r = update();
      var mid = $('hcMachine').value;
      var err = !mid ? 'Choisis une machine.' : r.error;
      if (err) { $('hcErr').textContent = err; return; }
      var spec = r.spec;
      close();
      if (opts.onSave) opts.onSave(spec, mid);
    }

    ov.addEventListener('click', function (e) {
      if (e.target === ov) return close();
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      if (b.getAttribute('data-a') === 'close') return close();
      if (b.getAttribute('data-a') === 'save') return save();
      var t = b.getAttribute('data-t');
      if (t) { readFields(); type = t; return renderFields(); }
      var p = b.getAttribute('data-p');
      if (p) return applyPreset(p);
    });
    ov.addEventListener('input', update);
    ov.addEventListener('change', update);
    doc.addEventListener('keydown', onKey);
    renderFields();
    return { close: close };
  }

  var api = {
    validate: validate, describe: describe, totalSeconds: totalSeconds, timeline: timeline, preset: preset, legacyFields: legacyFields,
    formatDuration: fmtDur, formToSpec: formToSpec, specToForm: specToForm, presetMatches: presetMatches, machineList: machineList, openForm: openForm
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HSCardio = api;
})(this);
