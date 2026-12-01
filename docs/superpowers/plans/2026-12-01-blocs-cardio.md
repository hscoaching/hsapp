# Blocs cardio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a coach add a cardio block (intervalles, continu, distance, calories, raccourcis Tabata/EMOM) to a program in a few fields, and let the client run it with an automatic full-screen chrono.

**Architecture:** One nullable `jsonb` column `program_exercises.cardio` carries the block settings. A new plain-JS file `cardio.js` holds all cardio logic (description text, timeline, validation, presets) and the two UIs (coach form, client chrono), exposed as `window.HSCardio` and as a CommonJS module for Node tests. Existing pages only call into it and carry the `cardio` field through their save/copy paths.

**Tech Stack:** Static HTML/JS on GitHub Pages (no build step, files edited as-is), Supabase REST, Node 22 `node --test` for the pure logic.

**Spec:** `docs/superpowers/specs/2026-12-01-blocs-cardio-design.md`

## Global Constraints

- Column: `program_exercises.cardio jsonb null`. Null = normal exercise, behaviour unchanged.
- Spec shape: `{type:"int"|"cont"|"dist"|"cal", work_s, rest_s, reps, sets, set_rest_s, preset?:"tabata"|"emom", duration_s, distance_m, calories, intensity}`.
- Tabata = `work_s 20, rest_s 10, reps 8, sets 1, set_rest_s 0`. EMOM = `work_s + rest_s = 60`, `reps` = minutes, `sets 1`.
- Mise en route before timed blocks: 10 s.
- Theme: black/white, Cinzel uppercase titles, square corners, as in the approved mockups. Effort screen white background with « FONCE » ; récup screen black.
- Copy is French, plain words, no jargon for clients (« Fonce », « Récup », « Grosse récup », « Ensuite : … », « Série faite », « Bloc suivant »).
- Intensity lists: Intervalles/Calories `À fond`, `Fort (RPE 8-9)`, `Modéré` ; Continu `Zone 2 (tu peux parler)`, `Modéré`, `Fort`.
- Every release bumps `CACHE_NAME` in `sw.js` (`hs-coaching-v570` → `v571`) and adds new files to `APP_SHELL`; commit messages end with ` (v571)`.

## Review Focus

1. Phone locks or the tab goes to background mid-block → on return the chrono shows the right phase (time computed from `Date.now()`, not tick counts).
2. Coach leaves a field empty or at 0 (effort 0 s, 0 séries) → form refuses with an inline French message, nothing saved.
3. A program without any cardio block → every screen renders exactly as before.
4. Coach duplicates or copies a program to a client → cardio settings are still there.
5. EMOM with effort longer than the minute (e.g. 70 s) → refused by validation.

---

### Task 1: Database column

**Files:** Supabase migration `add_program_exercises_cardio` (project `rvftqdbdibfylauartii`).

**Produces:** column `program_exercises.cardio jsonb` (nullable, no default).

- [ ] **Step 1:** Apply migration `alter table public.program_exercises add column if not exists cardio jsonb;`
- [ ] **Step 2:** Verify: `select column_name, data_type, is_nullable from information_schema.columns where table_name='program_exercises' and column_name='cardio';` → one row `jsonb`, `YES`. Check RLS policies on the table are column-agnostic (`select polname, pg_get_expr(polqual, polrelid) from pg_policy where polrelid='public.program_exercises'::regclass;`).

### Task 2: `cardio.js` core logic

**Files:**
- Create: `cardio.js`
- Create: `tests/cardio.test.js`

**Produces (on `window.HSCardio` and `module.exports`):**
- `validate(spec) -> string|null` — French error message or null.
- `describe(spec, machineName) -> string` — client sentence.
- `totalSeconds(spec) -> number|null` — null for `dist`/`cal`.
- `timeline(spec) -> Array<{kind:"go"|"eff"|"rec"|"big"|"manual", secs:number|null, set:number, rep:number}>` — starts with `{kind:"go",secs:10}` for `int`/`cont`; `manual` steps (secs null) for each `dist`/`cal` set, followed by `rec` steps.
- `preset(name:"tabata"|"emom", minutes?:number) -> spec` (type `int`).
- `legacyFields(spec) -> {sets:number, reps:string}` — values written in the classic columns for old screens.

- [ ] **Step 1: Write failing tests** `tests/cardio.test.js` (`node:test`, `node:assert/strict`, `require('../cardio.js')`):
  - `describe({type:'int',work_s:6,rest_s:24,reps:6,sets:2,set_rest_s:240,intensity:'À fond'},'Air bike')` === `'Air bike : 2 séries de 6 × 6 s, 24 s de récup, 4 min entre les séries. À fond.'`
  - `describe({type:'cont',duration_s:1200,intensity:'Zone 2 (tu peux parler)'},'Vélo')` === `'Vélo : 20 min en continu. Zone 2 (tu peux parler).'`
  - `describe({type:'dist',distance_m:500,sets:4,rest_s:90,intensity:'Fort (RPE 8-9)'},'Rameur')` === `'Rameur : 4 × 500 m, 90 s de récup. Fort (RPE 8-9).'`
  - `describe({type:'cal',calories:15,sets:5,rest_s:60,intensity:'À fond'},'Air bike')` === `'Air bike : 5 × 15 calories, 60 s de récup. À fond.'`
  - one set → no « entre les séries » part.
  - `totalSeconds` of the sprint spec === `2*(6*6+5*24)+240` (= 552); of the `dist` spec === null.
  - `timeline` of the sprint spec: length 1+2*11+1 = 24, first `go` 10 s, contains exactly 12 `eff`, one `big` of 240 s, no trailing `rec` after the last `eff` of a set.
  - `timeline` of the `dist` spec: 4 `manual` and 3 `rec` of 90 s, no `go`.
  - `preset('tabata')` deep-equals Global Constraints values; `preset('emom',10)` gives `reps 10`, `work_s + rest_s === 60`.
  - `validate` returns a string for: `work_s 0`, `sets 0`, missing `type`, EMOM `work_s 70`; returns null for every valid spec above.
  - `legacyFields` of the sprint spec → `{sets:2, reps:'6 × 6 s'}`.
- [ ] **Step 2:** Run `node --test tests/` → FAIL (module missing).
- [ ] **Step 3:** Implement the six functions in `cardio.js`, wrapped so it works both ways: `(function(root){ … if(typeof module!=='undefined')module.exports=api; else root.HSCardio=api; })(this);`. Durations ≥ 60 s print as `N min` (`M min S s` when not round), under 60 as `N s`.
- [ ] **Step 4:** Run `node --test tests/` → all PASS.
- [ ] **Step 5:** Commit `Blocs cardio : logique de base et tests (v571)`.

### Task 3: Carry `cardio` through saves and copies

**Files:** Modify `programmes.html` (`saveProgramExercises`, `addProgramExercisesBulk`, `addProgramExerciseFor`, `duplicateProgram`, draft builders `addDraftExercise`/`groupByDay`), `admin-programmes.js` (`saveProgramForm`, `duplicateProgram`, draft mapping that builds `{…, variant_id, label…}` from rows).

**Consumes:** column from Task 1. **Produces:** draft items carry `.cardio` (object or null); every `program_exercises` POST payload includes `cardio: item.cardio || null`.

- [ ] **Step 1: Failing check** — add `tests/payloads.test.js`: read both files as text, find every object literal posted to `/rest/v1/program_exercises` (regex on `variant_exercise_id:`), assert each match is within 300 chars of `cardio:`. Run → FAIL.
- [ ] **Step 2:** Add `cardio` to each row→draft mapping and each draft→payload mapping. Normal rows keep `cardio:null`.
- [ ] **Step 3:** `node --test tests/` → PASS.
- [ ] **Step 4:** Manual: in Supabase, set a `cardio` value on one line of a test program owned by Batata, duplicate it from both the coach screen and `admin.html`, then `select cardio from program_exercises where program_id='<copie>'` → value present.
- [ ] **Step 5:** Commit `Blocs cardio : réglages gardés à l'enregistrement et à la copie (v571)`.

### Task 4: Coach form

**Files:** Modify `cardio.js` (UI part), `admin-programmes.js` (`renderDraftList` / `draftEditPanel`), `programmes.html` (`renderEditProgram` draft list), `admin.html` and `programmes.html` (`<script src="cardio.js">` before the page scripts), `sw.js` (`APP_SHELL` + `cardio.js`).

**Consumes:** `validate`, `describe`, `totalSeconds`, `preset`, `legacyFields`. **Produces:** `HSCardio.openForm({existing:{spec,exercise_id}|null, machines:Array<{id,name}>, onSave:(spec, exercise_id)=>void})`.

- [ ] **Step 1:** Implement `openForm` as an in-page sheet matching the approved mockup: Machine select (exercises of category `Cardio` + « Air bike »), 4 type buttons, type-specific number fields, Tabata/EMOM chips inside Intervalles (EMOM asks minutes), intensity select, live preview (`describe` + `totalSeconds` line or « Le client valide chaque série quand il a fini »), « Ajouter au programme ». On save: `validate`; error → inline red text under the button, no close.
- [ ] **Step 2:** In both draft lists add a button « + Bloc cardio » next to the existing add-exercise button; `onSave` pushes a draft item `{exercise_id, sets, reps (from legacyFields), rest:0, cardio:spec, day_label: current day}`. Draft rows with `cardio` show the `describe` sentence instead of `sets × reps`, and tapping them reopens `openForm` with `existing`.
- [ ] **Step 3:** Manual check in a desktop and a 380 px window (`python3 -m http.server` + Playwright if available, else ask Hugo to test on the deployed preview): create each of the 4 types + Tabata + EMOM, save, reopen, values intact; empty effort shows the error.
- [ ] **Step 4:** Commit `Blocs cardio : création côté coach (v571)`.

### Task 4b: Guests (sans compte) keep cardio blocks

Added 2026-12-01 at Hugo's request: people without an account must have the feature too.

**Files:** Supabase migration `guest_cardio_rpcs`; modify `programmes.html` (guest branches of `addProgramExerciseFor` / `saveProgramExercises` / `addProgramExercisesBulk` / update path).

**Consumes:** `cardio` on draft items (Task 3). **Produces:** RPCs `guest_add_program_exercise_cardio(p_token uuid, p_program_id uuid, p_exercise_id uuid, p_order_index int, p_sets int, p_reps text, p_rest_seconds int, p_notes text, p_day_label text, p_superset_group int, p_variant_id uuid, p_cardio jsonb) returns uuid` and `guest_update_program_exercise_cardio(p_token uuid, p_id uuid, p_exercise_id uuid, p_order_index int, p_sets int, p_reps text, p_rest_seconds int, p_day_label text, p_superset_group int, p_variant_id uuid, p_cardio jsonb) returns void` — same ownership checks and `security definer` / `search_path public` as the existing `_ext` versions, plus the `cardio` column. `guest_program_exercises` already returns `setof program_exercises`, so reads need nothing.

- [ ] **Step 1:** Apply the migration (copy the `_ext` bodies, add `cardio`), `grant execute … to anon, authenticated` like the `_ext` functions.
- [ ] **Step 2:** In the guest code paths, call the `_cardio` RPC when the item has `cardio`, the existing `_ext` RPC otherwise (normal exercises unchanged).
- [ ] **Step 3:** Extend `tests/payloads.test.js`: every guest add/update call site that has an item with `cardio` reaches a `_cardio` RPC name. Run `node --test` → PASS.
- [ ] **Step 4:** SQL check as controller: create a throwaway guest profile + program, call `guest_add_program_exercise_cardio` with a spec, then `guest_program_exercises` returns it with `cardio`; delete the throwaway rows.
- [ ] **Step 5:** Commit `Blocs cardio : aussi pour les personnes sans compte (v571)`.

Task 5 must log guest results through the existing guest set-logging RPC (`guest_log_set_t`, which takes `p_duration_seconds`) when there is no account.

### Task 5: Client chrono

**Files:** Modify `cardio.js`, `programmes.html` (`renderSession`, `logSetFor` call site).

**Consumes:** `timeline`, `describe`. **Produces:** `HSCardio.runBlock(container, spec, {machineName, onDone:(result:{elapsed_s:number, value:number|null, feel:"Facile"|"Dur"|"À fond"|null})=>void, onQuit:()=>void})`.

- [ ] **Step 1:** In `renderSession`, an exercise with `cardio` renders a card (machine name, `describe` sentence, « Démarrer ») instead of set lines.
- [ ] **Step 2:** Implement `runBlock` per the approved mockup: phase start time stored as `Date.now()`; display recomputed every 200 ms and on `visibilitychange`, skipping phases already elapsed (Review Focus 1). Segment bars per répétition, « Série x/y », « Ensuite : … », Pause / Passer / Quitter. `manual` steps show « Série faite ». Bip (WebAudio 880 Hz, 150 ms) + `navigator.vibrate?.(200)` at each phase change; `navigator.wakeLock?.request('screen')` on start, released on end/quit. End screen: optional number (« Calories sur ton meilleur sprint » for `int`/`cal`, « Temps total » for `dist`, hidden for `cont`) + 3 feel buttons + « Bloc suivant ».
- [ ] **Step 3:** `onDone` logs one set through the existing `logSetFor` path: `sec = elapsed_s`, reps = `value` when type `cal`, else null; `feel` appended to the exercise's live note via the existing notes path. The session then marks the exercise done like any other.
- [ ] **Step 4:** Manual run on the sprint block with a temporarily shortened spec (`work_s 2, rest_s 3`): order of phases, bip, background tab 10 s then return lands on the right phase, quit mid-block logs nothing.
- [ ] **Step 5:** Commit `Blocs cardio : chrono en séance (v571)`.

### Task 6: Show the sentence everywhere else

**Files:** Modify `export.js`, `account.js`, `admin-clients.js`, `session-report.js`; add `<script src="cardio.js">` to `compte.html` (and `seances.html` if it lists program lines).

**Consumes:** `describe`.

- [ ] **Step 1:** Where a program line prints `sets`/`reps` (PDF export, client sheet, account export, session report), print `HSCardio.describe(row.cardio, name)` when `row.cardio` is set; unchanged otherwise.
- [ ] **Step 2:** Manual: export to PDF the test program with one cardio block and one normal exercise → sentence for the block, normal line identical to before.
- [ ] **Step 3:** Commit `Blocs cardio : affichage dans les exports et comptes rendus (v571)`.

### Task 7: Release and Hugo's program

**Files:** `sw.js`; data in `program_exercises` for program `45c5e641-0aa0-465a-9e4b-396a6671d5cd`.

- [ ] **Step 1:** Bump `CACHE_NAME` to `hs-coaching-v571`, confirm `cardio.js` in `APP_SHELL`; `node --test tests/` → PASS.
- [ ] **Step 2:** Update Hugo's program: replace lines 16–17 (air bike activation + sprints) by one line `cardio={type:'int',work_s:6,rest_s:24,reps:6,sets:2,set_rest_s:240,intensity:'À fond'}` on exercise Air bike, and line 18 (rameur) by `cardio={type:'int',work_s:180,rest_s:120,reps:3,sets:1,set_rest_s:0,intensity:'Fort (RPE 8-9)'}`; set `sets`/`reps` from `legacyFields`; renumber `order_index`. Leave marche du fermier and planche unchanged.
- [ ] **Step 3:** Push only after Hugo says so; then check the deployed page loads `cardio.js` and the Wednesday session shows the two cards.
