/* © 2026 HS Coaching – Tous droits réservés. */
/* Blocs cardio : logique pure (validation, description, chronologie, préréglages, chrono) + formulaire coach (openForm) et chrono en séance (runBlock), navigateur seulement. */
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

  /* Plafonds : un bloc démesuré (ex. 100 000 répétitions) gèlerait l'onglet en construisant la chronologie. */
  var MAX = { work_s: 3600, rest_s: 3600, reps: 100, sets: 20, set_rest_s: 3600, duration_s: 14400, distance_m: 50000, calories: 2000 };
  var MAX_MSG = {
    work_s: 'Le temps d\'effort ne peut pas dépasser 1 h.',
    rest_s: 'Le temps de récup ne peut pas dépasser 1 h.',
    reps: 'Le nombre de répétitions ne peut pas dépasser 100.',
    sets: 'Le nombre de séries ne peut pas dépasser 20.',
    set_rest_s: 'La récup entre les séries ne peut pas dépasser 1 h.',
    duration_s: 'La durée ne peut pas dépasser 4 h.',
    distance_m: 'La distance ne peut pas dépasser 50 km (50 000 m).',
    calories: 'Le nombre de calories ne peut pas dépasser 2000.'
  };

  function validate(spec) {
    if (!spec || typeof spec !== 'object') return 'Bloc cardio invalide.';
    if (TYPES.indexOf(spec.type) < 0) return 'Choisis un type de bloc cardio.';
    function pos(v, label) { return isInt(v) && v >= 1 ? null : label + ' doit être un nombre entier supérieur à 0.'; }
    function nonNeg(v, label) { return isInt(v) && v >= 0 ? null : label + ' doit être un nombre entier positif ou nul.'; }
    function caps(keys) {
      for (var i = 0; i < keys.length; i++) if (num(spec[keys[i]], 0) > MAX[keys[i]]) return MAX_MSG[keys[i]];
      return null;
    }
    var e;
    if (spec.type === 'int') {
      e = pos(spec.work_s, 'Le temps d\'effort') || nonNeg(num(spec.rest_s, 0), 'Le temps de récup') ||
        pos(spec.reps, 'Le nombre de répétitions') || pos(spec.sets, 'Le nombre de séries') ||
        nonNeg(num(spec.set_rest_s, 0), 'La récup entre les séries') ||
        caps(['work_s', 'rest_s', 'reps', 'sets', 'set_rest_s']);
      if (e) return e;
      if (spec.preset === 'emom' && spec.work_s + num(spec.rest_s, 0) !== 60) return 'En EMOM, effort + récup doivent faire 60 s.';
      return null;
    }
    if (spec.type === 'cont') return pos(spec.duration_s, 'La durée') || caps(['duration_s']);
    if (spec.type === 'dist') {
      return pos(spec.distance_m, 'La distance') || pos(spec.sets, 'Le nombre de séries') || nonNeg(num(spec.rest_s, 0), 'Le temps de récup') ||
        caps(['distance_m', 'sets', 'rest_s']);
    }
    return pos(spec.calories, 'Le nombre de calories') || pos(spec.sets, 'Le nombre de séries') || nonNeg(num(spec.rest_s, 0), 'Le temps de récup') ||
      caps(['calories', 'sets', 'rest_s']);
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
    '.hc-chips{display:flex;gap:8px}.hc-chip{flex:1;min-height:38px;font-size:12px}' +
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
      TYPES.map(function (t) { return '<button type="button" data-t="' + t + '" aria-pressed="false">' + TYPE_LABELS[t] + '</button>'; }).join('') + '</div>' +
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
        h += '<span class="hc-lb" id="hcPreLb">Préréglages</span><div class="hc-chips" role="group" aria-labelledby="hcPreLb"><button type="button" class="hc-chip" data-p="tabata" aria-pressed="false">Tabata</button><button type="button" class="hc-chip" data-p="emom" aria-pressed="false">EMOM</button></div>';
      }
      h += '<div class="hc-grid">' + FIELDS[type].map(function (f) {
        return '<div class="' + (f[3] || '') + '"><label class="hc-lb" for="hc_' + f[0] + '">' + f[1] + '</label><div class="hc-in">' +
          '<input id="hc_' + f[0] + '" data-k="' + f[0] + '" type="text" inputmode="' + (/min$/.test(f[0]) ? 'decimal' : 'numeric') + '" value="' + esc(v[f[0]]) + '"><i>' + f[2] + '</i></div></div>';
      }).join('') + '</div>';
      h += '<label class="hc-lb" for="hc_intensity">Intensité</label><select id="hc_intensity" data-k="intensity">' +
        list.map(function (o) { return '<option' + (o === v.intensity ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
      $('hcFields').innerHTML = h;
      [].forEach.call(ov.querySelectorAll('.hc-types button'), function (b) { var on = b.getAttribute('data-t') === type; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      update();
    }
    function current() { readFields(); return formToSpec(type, vals[type], type === 'int' ? presetName : null); }
    function update() {
      var r = current();
      var kept = r.spec && r.spec.preset ? r.spec.preset : null;
      [].forEach.call(ov.querySelectorAll('.hc-chip'), function (b) { var on = b.getAttribute('data-p') === kept; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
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

  /* ---------- Chrono en séance : logique pure (testée sous Node) ---------- */

  /* Avance dans la chronologie à partir de la phase idx commencée à phaseStart (ms) jusqu'à now.
     S'arrête sur une étape manuelle (secs null). Renvoie {idx, phaseStart, done, moved}. */
  function advance(tl, idx, phaseStart, now) {
    var moved = 0;
    while (idx < tl.length && tl[idx].secs != null && now >= phaseStart + tl[idx].secs * 1000) {
      phaseStart += tl[idx].secs * 1000; idx++; moved++;
    }
    return { idx: idx, phaseStart: phaseStart, done: idx >= tl.length, moved: moved };
  }
  function remainingMs(tl, idx, phaseStart, now) {
    var s = tl[idx];
    if (!s || s.secs == null) return null;
    return Math.max(0, s.secs * 1000 - (now - phaseStart));
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  /* mm:ss ; par défaut arrondi au-dessus (compte à rebours), up=true : arrondi en dessous (chrono qui monte). */
  function clock(ms, up) {
    var s = up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000);
    if (s < 0) s = 0;
    return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
  }
  function effWord(spec) { return spec.work_s > 30 ? 'effort' : 'sprint'; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function target(spec) { return spec.type === 'dist' ? spec.distance_m + ' m' : spec.calories + ' calories'; }
  function upNext(spec, tl, idx) {
    var n = tl[idx + 1];
    if (!n) return 'Fin du bloc';
    var w;
    if (n.kind === 'eff') {
      if (spec.type === 'cont') w = fmtDur(spec.duration_s) + ' en continu';
      else w = (n.rep === 1 && n.set > 1 ? 'série ' + n.set + '/' + spec.sets + ' · ' : '') + effWord(spec) + ' ' + n.rep + '/' + spec.reps;
    } else if (n.kind === 'rec') w = 'récup ' + n.secs + ' s';
    else if (n.kind === 'big') w = 'grosse récup ' + fmtDur(n.secs);
    else if (n.kind === 'manual') w = 'série ' + n.set + '/' + spec.sets + ' · ' + target(spec);
    else w = 'mise en route';
    return 'Ensuite : ' + w;
  }
  function view(spec, tl, idx) {
    var s = tl[idx], it = spec.intensity || '';
    var head = s.kind === 'go' ? 'Échauffement' : spec.type === 'cont' ? 'En continu' : 'Série ' + s.set + '/' + spec.sets;
    if (s.kind === 'go') return { mode: 'rest', head: head, word: 'Mise en route', sub: 'Accélère doucement' };
    if (s.kind === 'rec') return { mode: 'rest', head: head, word: 'Récup', sub: 'Respire, relâche' };
    if (s.kind === 'big') return { mode: 'rest', head: head, word: 'Grosse récup', sub: 'Bois, marche, respire' };
    if (s.kind === 'manual') return { mode: 'manual', head: head, word: target(spec), sub: it };
    if (spec.type === 'cont') return { mode: 'effort', head: head, word: "C'est parti", sub: it };
    return { mode: 'effort', head: head, word: 'FONCE', sub: cap(effWord(spec)) + ' ' + s.rep + '/' + spec.reps + (it ? ' · ' + it : '') };
  }
  /* Une barre par effort : state done | cur | todo ; newSet = première répétition d'une série suivante. */
  function segments(tl, idx) {
    var out = [];
    for (var i = 0; i < tl.length; i++) {
      var s = tl[i];
      if (s.kind !== 'eff' && s.kind !== 'manual') continue;
      out.push({ state: i < idx ? 'done' : i === idx ? 'cur' : 'todo', newSet: s.kind === 'eff' && s.set > 1 && s.rep === 1 });
    }
    return out;
  }
  function endField(spec) {
    if (spec.type === 'cont') return null;
    if (spec.type === 'dist') return 'Temps total (min)';
    return 'Calories sur ton meilleur ' + (spec.type === 'int' ? effWord(spec) : 'sprint');
  }
  function parseValue(v) {
    var n = parseNum(v);
    return n != null && isFinite(n) && n > 0 ? n : null;
  }
  /* Fait / prévu à la phase idx (phaseElapsedMs = temps passé dans cette phase) :
     efforts (int) ou séries (dist/cal) terminés ; minutes entières pour cont. */
  function progress(spec, tl, idx, phaseElapsedMs) {
    if (spec.type === 'cont') {
      var tot = Math.floor(spec.duration_s / 60);
      if (idx >= tl.length) return { done: tot, total: tot };
      var s = tl[idx];
      return { done: s && s.kind === 'eff' ? Math.min(tot, Math.floor(Math.max(0, phaseElapsedMs || 0) / 60000)) : 0, total: tot };
    }
    var done = 0, total = 0;
    for (var i = 0; i < tl.length; i++) {
      if (tl[i].kind !== 'eff' && tl[i].kind !== 'manual') continue;
      total++;
      if (i < idx) done++;
    }
    return { done: done, total: total };
  }
  function unitWord(spec, n) {
    if (spec.type === 'cont') return 'min';
    var w = spec.type === 'int' ? effWord(spec) : 'série';
    return n > 1 ? w + 's' : w;
  }
  /* « 4 sprints sur 12 », « 2 séries sur 4 », « 12 min sur 20 » */
  function progressText(spec, p) {
    return p.done + ' ' + unitWord(spec, p.done) + ' sur ' + p.total;
  }
  /* Ce que la séance enregistre pour un bloc fini ou arrêté : une série (sec, reps) + une ligne de note
     « 4/12 sprints · arrêté · Dur · meilleur sprint 18 cal ». */
  function logPlan(spec, res) {
    res = res || {};
    var v = res.value != null && res.value > 0 ? res.value : null, parts = [];
    if (res.total != null && res.done != null) parts.push(res.done + '/' + res.total + ' ' + unitWord(spec, res.total));
    if (res.stopped) parts.push('arrêté');
    if (res.feel) parts.push(res.feel);
    if (v != null && spec.type === 'int') parts.push('meilleur ' + effWord(spec) + ' ' + String(v).replace('.', ',') + ' cal');
    if (v != null && spec.type === 'dist') parts.push('temps total ' + String(v).replace('.', ',') + ' min');
    return {
      sec: Math.max(1, Math.round(res.elapsed_s || 0)),
      reps: spec.type === 'cal' && v != null ? Math.round(v) : null,
      note: parts.length ? parts.join(' · ') : null
    };
  }

  /* ---------- Chrono en séance : interface (navigateur uniquement) ---------- */

  var RUN_CSS = '.hcr-ov{position:fixed;top:0;right:0;bottom:0;left:0;z-index:9500;background:var(--bg,#0b0b0c);overflow-y:auto;-webkit-overflow-scrolling:touch}' +
    '.hcr{min-height:100%;max-width:560px;margin:0 auto;display:flex;flex-direction:column;gap:14px;padding:calc(16px + env(safe-area-inset-top,0px)) 16px calc(16px + env(safe-area-inset-bottom,0px));color:var(--ink,#f5f5f5);font-family:inherit;box-sizing:border-box}' +
    '.hcr *{box-sizing:border-box}' +
    '.hcr-top{display:flex;justify-content:space-between;align-items:baseline;gap:12px}' +
    '.hcr-mach{font-family:Cinzel,serif;text-transform:uppercase;font-size:20px;letter-spacing:.04em;line-height:1.1;font-weight:700}' +
    '.hcr-head{font-size:15px;font-weight:600;color:var(--ink-muted,#9a9a9e);white-space:nowrap;font-variant-numeric:tabular-nums}' +
    '.hcr-bars{display:flex;gap:4px}.hcr-bars i{flex:1;height:5px;background:var(--line,#2c2c30)}.hcr-bars i.d{background:var(--ink,#f5f5f5)}.hcr-bars i.c{background:#8a8a8e}.hcr-bars i.ns{margin-left:10px}' +
    '.hcr-box{flex:1;min-height:300px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:22px 14px;border:1px solid var(--line,#2c2c30);background:0 0;color:var(--ink,#f5f5f5)}' +
    '.hcr-box.eff{background:#fff;color:#000;border-color:#fff}' +
    '.hcr-word{font-family:Cinzel,serif;text-transform:uppercase;font-weight:700;font-size:clamp(40px,14vw,88px);line-height:1;letter-spacing:.03em}' +
    '.hcr-box.rest .hcr-word{font-size:clamp(28px,9vw,56px)}' +
    '.hcr-box.man .hcr-word{text-transform:none}' +
    '.hcr-time{font-size:clamp(84px,27vw,170px);font-weight:700;line-height:1;font-variant-numeric:tabular-nums;letter-spacing:-.02em;margin:12px 0 10px}' +
    '.hcr-sub{font-size:17px;font-weight:600;line-height:1.3;min-height:1.3em}.hcr-box.rest .hcr-sub{color:var(--ink-muted,#9a9a9e)}' +
    '.hcr-done{display:none;margin-top:20px;width:100%;min-height:64px;background:#000;color:#fff;border:0;border-radius:0;font:inherit;font-weight:700;font-size:18px;letter-spacing:.1em;text-transform:uppercase;cursor:pointer}' +
    '.hcr-box.man .hcr-done{display:block}' +
    '.hcr-next{font-size:16px;color:var(--ink-muted,#9a9a9e);text-align:center;font-variant-numeric:tabular-nums}' +
    '.hcr-btns{display:grid;grid-template-columns:1fr 1fr;gap:10px}' +
    '.hcr button{-webkit-tap-highlight-color:transparent}' +
    '.hcr-btns button,.hcr-feel button{min-height:58px;background:0 0;color:var(--ink,#f5f5f5);border:1px solid var(--ink,#f5f5f5);border-radius:0;font:inherit;font-weight:700;font-size:15px;letter-spacing:.1em;text-transform:uppercase;cursor:pointer}' +
    '.hcr-ask{display:none;border:1px solid var(--ink,#f5f5f5);padding:16px;text-align:center}.hcr.asking .hcr-ask{display:block}.hcr.asking .hcr-btns,.hcr.asking .hcr-quit{display:none}' +
    '.hcr-ask p{font-family:Cinzel,serif;text-transform:uppercase;font-size:20px;letter-spacing:.04em;margin:0 0 14px}.hcr-ask div{display:grid;grid-template-columns:1fr 1fr;gap:10px}' +
    '.hcr-ask button{min-height:56px;background:0 0;color:var(--ink,#f5f5f5);border:1px solid var(--ink,#f5f5f5);border-radius:0;font:inherit;font-weight:700;font-size:14px;letter-spacing:.08em;text-transform:uppercase;cursor:pointer}.hcr-ask button[data-a=stopyes]{background:var(--ink,#f5f5f5);color:var(--bg,#0b0b0c)}' +
    '.hcr-quit{align-self:center;background:0 0;border:0;color:var(--ink-muted,#9a9a9e);min-height:44px;padding:0 18px;font:inherit;font-size:14px;letter-spacing:.08em;text-transform:uppercase;cursor:pointer}' +
    '.hcr-end{justify-content:center}.hcr-end h2{font-family:Cinzel,serif;text-transform:uppercase;font-size:34px;letter-spacing:.04em;line-height:1.05;margin:0}' +
    '.hcr-sum{color:var(--ink-muted,#9a9a9e);font-size:16px;font-variant-numeric:tabular-nums}' +
    '.hcr-lb{display:block;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-muted,#9a9a9e);margin:10px 0 6px}' +
    '.hcr input{width:100%;min-height:54px;background:var(--surface-2,#1f2024);color:var(--ink,#f5f5f5);border:1px solid var(--line,#2c2c30);border-radius:0;padding:0 14px;font:inherit;font-size:20px;font-variant-numeric:tabular-nums;-webkit-appearance:none;appearance:none}' +
    '.hcr-feel{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}.hcr-feel button{font-size:13px;letter-spacing:.06em;border-color:var(--line,#2c2c30)}' +
    '.hcr-feel button.on{background:var(--ink,#f5f5f5);color:var(--bg,#0b0b0c);border-color:var(--ink,#f5f5f5)}' +
    '.hcr-go{width:100%;min-height:60px;margin-top:10px;background:var(--ink,#f5f5f5);color:var(--bg,#0b0b0c);border:0;border-radius:0;font:inherit;font-weight:700;font-size:16px;letter-spacing:.1em;text-transform:uppercase;cursor:pointer}';

  function noop() {}

  /* runBlock(container, spec, opts)
     opts : {machineName, onDone(result), onQuit()}.
     result : {elapsed_s:number, value:number|null, feel:"Facile"|"Dur"|"À fond"|null,
               done:number, total:number, stopped:boolean}
       done/total : efforts (int) ou séries (dist/cal) faits / prévus ; minutes entières pour cont.
       stopped : true si le bloc a été arrêté par « J'arrête là » (ou ask()) avant la fin.
     onQuit : arrêt confirmé sans rien de fait (rien à enregistrer).
     Renvoie {stop(), tick(), ask()} : stop() coupe tout sans rappel ; ask() ouvre « Arrêter le bloc ici ? »
     (comme le bouton, utilisé pour le geste retour). Le conteneur est vidé à la fin. */
  function runBlock(container, spec, opts) {
    opts = opts || {};
    var doc = container.ownerDocument || root.document, win = doc.defaultView || root, nav = win.navigator || {};
    if (!doc.getElementById('hcrCss')) {
      var st = doc.createElement('style'); st.id = 'hcrCss'; st.textContent = RUN_CSS; doc.head.appendChild(st);
    }
    var tl = timeline(spec), idx = 0, phaseStart = Date.now();
    var prevFocus = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;
    function focusEl(x) { try { if (x && x.focus) x.focus(); } catch (e) {} }
    var paused = false, pausedAt = 0, pausedWork = 0, workStart = tl[0].kind === 'go' ? null : phaseStart;
    var ended = false, finished = false, timer = null, lock = null, audio = null, asking = false, askWasPaused = false, lastIdx = -1;

    try { var AC = win.AudioContext || win.webkitAudioContext; if (AC) audio = new AC(); } catch (e) { audio = null; }
    function beep() {
      try {
        if (audio) {
          if (audio.state === 'suspended' && audio.resume) audio.resume().catch(noop);
          var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
          o.type = 'sine'; o.frequency.value = 880; g.gain.value = 0.25;
          o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.15);
        }
      } catch (e) {}
      try { if (typeof nav.vibrate === 'function') nav.vibrate(200); } catch (e) {}
    }
    function wake() {
      try {
        if (lock || !nav.wakeLock || typeof nav.wakeLock.request !== 'function') return;
        nav.wakeLock.request('screen').then(function (l) {
          if (ended || finished) { try { l.release().catch(noop); } catch (e) {} return; }
          lock = l;
          try { l.addEventListener('release', function () { if (lock === l) lock = null; }); } catch (e) {}
        }, noop);
      } catch (e) {}
    }
    function unwake() { var l = lock; lock = null; try { if (l) l.release().catch(noop); } catch (e) {} }

    container.innerHTML = '<div class="hcr" role="dialog" aria-modal="true" aria-label="Chrono du bloc cardio">' +
      '<div class="hcr-top"><span class="hcr-mach">' + esc(opts.machineName || 'Cardio') + '</span><span class="hcr-head"></span></div>' +
      '<div class="hcr-bars" aria-hidden="true"></div>' +
      '<div class="hcr-box"><div class="hcr-word" aria-live="polite"></div><div class="hcr-time" role="timer"></div><div class="hcr-sub"></div>' +
      '<button type="button" class="hcr-done" data-a="done">Série faite</button></div>' +
      '<div class="hcr-next"></div>' +
      '<div class="hcr-btns"><button type="button" data-a="pause">Pause</button><button type="button" data-a="skip">Passer</button></div>' +
      '<div class="hcr-ask" role="alertdialog" aria-label="Arrêter le bloc ici ?"><p>Arrêter le bloc ici ?</p><div>' +
      '<button type="button" data-a="stopyes">Oui, j\'arrête</button><button type="button" data-a="stopno">Continuer</button></div></div>' +
      '<button type="button" class="hcr-quit" data-a="quit">J\'arrête là</button></div>';
    var q = function (s) { return container.querySelector(s); };
    var root0 = q('.hcr'), el = { head: q('.hcr-head'), bars: q('.hcr-bars'), box: q('.hcr-box'), word: q('.hcr-word'), time: q('.hcr-time'), sub: q('.hcr-sub'), next: q('.hcr-next'), pause: q('[data-a=pause]'), quit: q('[data-a=quit]') };

    function render(now) {
      if (ended || finished) return;
      var v = view(spec, tl, idx), t = paused ? pausedAt : now;
      if (idx !== lastIdx) {
        lastIdx = idx;
        el.head.textContent = v.head;
        el.box.className = 'hcr-box ' + (v.mode === 'rest' ? 'rest' : v.mode === 'manual' ? 'eff man' : 'eff');
        el.word.textContent = v.word;
        el.next.textContent = upNext(spec, tl, idx);
        el.bars.innerHTML = segments(tl, idx).map(function (s) {
          return '<i class="' + (s.state === 'done' ? 'd' : s.state === 'cur' ? 'c' : '') + (s.newSet ? ' ns' : '') + '"></i>';
        }).join('');
      }
      el.sub.textContent = paused ? 'En pause' : v.sub;
      var rem = remainingMs(tl, idx, phaseStart, t);
      el.time.textContent = rem == null ? clock(t - phaseStart, true) : clock(rem);
      el.pause.textContent = paused ? 'Reprendre' : 'Pause';
    }
    function settlePause(now) {
      if (!paused) return 0;
      var d = Math.max(0, now - pausedAt);
      if (workStart !== null) pausedWork += d;
      pausedAt = now;
      return d;
    }
    function tick() {
      if (ended || finished) return;
      var now = Date.now();
      if (!paused) {
        var wasGo = idx === 0 && tl[0].kind === 'go', goStart = phaseStart;
        var r = advance(tl, idx, phaseStart, now);
        if (r.moved) {
          if (wasGo && workStart === null) workStart = goStart + tl[0].secs * 1000;
          idx = r.idx; phaseStart = r.phaseStart;
          beep();
          if (r.done) return finish(r.phaseStart);
        }
      }
      render(now);
    }
    function next() {
      var now = Date.now();
      settlePause(now);
      if (tl[idx] && tl[idx].kind === 'manual') paused = false;
      if (idx === 0 && tl[0].kind === 'go' && workStart === null) workStart = now;
      idx++; phaseStart = now;
      beep();
      if (idx >= tl.length) return finish(now);
      render(now);
    }
    function togglePause() {
      var now = Date.now();
      if (paused) { phaseStart += settlePause(now); paused = false; tick(); }
      else { tick(); if (finished || ended) return; paused = true; pausedAt = now; render(now); }
    }
    function stopTimers() {
      if (timer) { clearInterval(timer); timer = null; }
      doc.removeEventListener('visibilitychange', onVis);
      unwake();
    }
    function cleanup() {
      ended = true;
      stopTimers();
      try { if (audio && audio.close) audio.close().catch(noop); } catch (e) {}
      container.innerHTML = '';
      if (prevFocus && prevFocus !== doc.body && doc.contains(prevFocus) && !container.contains(prevFocus)) focusEl(prevFocus);
    }
    function finish(endT, stop) {
      finished = true;
      stopTimers();
      var elapsed = workStart === null ? 0 : Math.max(0, Math.round((endT - workStart - pausedWork) / 1000));
      var label = endField(spec), feel = null;
      var prog = stop ? stop : progress(spec, tl, tl.length, 0), stopped = !!stop;
      container.innerHTML = '<div class="hcr hcr-end" role="dialog" aria-modal="true" aria-labelledby="hcrEndT">' +
        '<div><h2 id="hcrEndT">' + (stopped ? 'Bloc arrêté' : 'Bloc terminé') + '</h2>' +
        (stopped ? '<div class="hcr-sum hcr-prog">' + progressText(spec, prog) + '</div>' : '') +
        '<div class="hcr-sum">' + esc(opts.machineName || '') + (opts.machineName ? ' · ' : '') + 'Durée ' + clock(elapsed * 1000, true) + '</div></div>' +
        (label ? '<div><label class="hcr-lb" for="hcrVal">' + label + ' <span style="text-transform:none;letter-spacing:0;font-weight:400">(facultatif)</span></label>' +
          '<input id="hcrVal" type="text" inputmode="decimal" autocomplete="off"></div>' : '') +
        '<div><span class="hcr-lb">Ressenti</span><div class="hcr-feel">' +
        ['Facile', 'Dur', 'À fond'].map(function (f) { return '<button type="button" data-f="' + f + '" aria-pressed="false">' + f + '</button>'; }).join('') +
        '</div></div><button type="button" class="hcr-go" data-a="next">Bloc suivant</button></div>';
      container.querySelector('.hcr-feel').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (!b) return;
        var f = b.getAttribute('data-f');
        feel = feel === f ? null : f;
        [].forEach.call(container.querySelectorAll('.hcr-feel button'), function (x) {
          var on = x.getAttribute('data-f') === feel; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
      container.querySelector('[data-a=next]').addEventListener('click', function () {
        if (ended) return;
        var inp = container.querySelector('#hcrVal');
        var res = { elapsed_s: elapsed, value: inp ? parseValue(inp.value) : null, feel: feel, done: prog.done, total: prog.total, stopped: stopped };
        cleanup();
        if (opts.onDone) opts.onDone(res);
      });
      focusEl(container.querySelector('[data-a=next]'));
    }
    function onVis() {
      if (doc.visibilityState === 'visible') { wake(); tick(); }
    }
    container.addEventListener('click', function (e) {
      if (ended || finished) return;
      var b = e.target.closest ? e.target.closest('button') : null;
      var a = b && b.getAttribute('data-a');
      if (asking) {
        if (a === 'stopno') {
          asking = false; root0.classList.remove('asking');
          if (!askWasPaused) togglePause();
          focusEl(el.pause);
        } else if (a === 'stopyes') {
          asking = false;
          var p = progress(spec, tl, idx, pausedAt - phaseStart);
          if (p.done > 0) return finish(pausedAt, p);
          cleanup(); if (opts.onQuit) opts.onQuit();
        }
        return;
      }
      if (a === 'pause') return togglePause();
      if (a === 'skip' || a === 'done') return next();
      if (a === 'quit') ask();
    });
    function ask() {
      if (ended || finished || asking) return;
      askWasPaused = paused;
      if (!paused) togglePause();
      if (finished || ended) return;
      asking = true; root0.classList.add('asking');
      focusEl(q('[data-a=stopyes]'));
    }
    doc.addEventListener('visibilitychange', onVis);
    wake();
    timer = setInterval(tick, 200);
    render(phaseStart);
    focusEl(el.pause);
    return { stop: cleanup, tick: tick, ask: ask };
  }

  /* ---------- Affichage dans les exports, fiches et comptes rendus ---------- */

  /* Phrase d'une ligne de programme, ou null si la ligne est un exercice normal. */
  function describeRow(row, machineName) {
    return row && row.cardio ? describe(row.cardio, machineName) : null;
  }

  /* Résultat enregistré d'un bloc (une série : duration_seconds, reps = calories pour le type cal). */
  function resultText(set, spec) {
    var sec = set && set.duration_seconds ? Math.round(Number(set.duration_seconds)) : 0;
    if (!(sec > 0)) return '';
    var t = fmtDur(sec);
    if (spec && spec.type === 'cal' && set.reps > 0) t += ' · ' + set.reps + ' cal';
    return t;
  }

  function cardioByExercise(rows) {
    var out = {};
    (rows || []).forEach(function (r) {
      if (r && r.cardio && out[r.exercise_id] == null) out[r.exercise_id] = r.cardio;
    });
    return out;
  }

  /* Quels exercices d'un programme sont des blocs cardio : un seul select par programme, gardé en mémoire. */
  var mapCache = {};
  function _resetCardioCache() { mapCache = {}; }
  function loadCardioMap(req, programId) {
    if (!programId) return Promise.resolve({});
    if (mapCache[programId]) return mapCache[programId];
    var p = Promise.resolve().then(function () {
      return req('/rest/v1/program_exercises?select=exercise_id,cardio&program_id=eq.' + encodeURIComponent(programId) + '&cardio=not.is.null');
    }).then(cardioByExercise).catch(function () { delete mapCache[programId]; return {}; });
    mapCache[programId] = p;
    return p;
  }

  /* Une carte par programme des séances données : { programId: { exerciseId: spec } }. */
  function loadCardioMaps(req, sessions) {
    var ids = [];
    (sessions || []).forEach(function (s) { if (s && s.program_id && ids.indexOf(s.program_id) < 0) ids.push(s.program_id); });
    return Promise.all(ids.map(function (id) { return loadCardioMap(req, id); })).then(function (maps) {
      var out = {};
      ids.forEach(function (id, i) { out[id] = maps[i]; });
      return out;
    });
  }

  var api = {
    validate: validate, describe: describe, totalSeconds: totalSeconds, timeline: timeline, preset: preset, legacyFields: legacyFields,
    formatDuration: fmtDur, formToSpec: formToSpec, specToForm: specToForm, presetMatches: presetMatches, machineList: machineList, openForm: openForm,
    advance: advance, remainingMs: remainingMs, clock: clock, upNext: upNext, view: view, segments: segments,
    endField: endField, parseValue: parseValue, progress: progress, progressText: progressText, logPlan: logPlan, runBlock: runBlock,
    describeRow: describeRow, resultText: resultText, cardioByExercise: cardioByExercise, loadCardioMap: loadCardioMap, loadCardioMaps: loadCardioMaps, _resetCardioCache: _resetCardioCache
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HSCardio = api;
})(this);
