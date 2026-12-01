const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const files = ['programmes.html', 'admin-programmes.js'];
const near = (s, i) => s.slice(Math.max(0, i - 300), i + 300).includes('cardio:');

for (const f of files) {
  const s = fs.readFileSync(path.join(root, f), 'utf8');
  test(f + ': every program_exercises POST payload carries cardio', () => {
    const re = /variant_exercise_id:/g;
    let m, n = 0;
    while ((m = re.exec(s))) {
      if (!s.slice(Math.max(0, m.index - 400), m.index).includes('program_id:')) continue;
      n++;
      assert.ok(near(s, m.index), f + ' payload at ' + m.index + ' lacks cardio:');
    }
    assert.ok(n > 0, 'no payload found in ' + f);
  });
  test(f + ': every row->draft mapping keeps cardio', () => {
    const re = /variant_id:\w+\.variant_exercise_id/g;
    let m, n = 0;
    while ((m = re.exec(s))) {
      n++;
      assert.ok(near(s, m.index), f + ' mapping at ' + m.index + ' lacks cardio:');
    }
    assert.ok(n > 0);
  });
}
test('programmes.html: addProgramExerciseFor takes a cardio param and callers pass it', () => {
  const s = fs.readFileSync(path.join(root, 'programmes.html'), 'utf8');
  assert.match(s, /function addProgramExerciseFor\(e,t,s,n,r,a,i,o,l,c,d,cd\)/);
  const calls = [...s.matchAll(/await addProgramExerciseFor\([^)]*\)/g)];
  assert.ok(calls.length >= 3);
  for (const c of calls) assert.ok(/cardio/.test(c[0]), 'call lacks cardio: ' + c[0]);
});
test('programmes.html: guest add/update reach a _cardio RPC when the item has cardio', () => {
  const s = fs.readFileSync(path.join(root, 'programmes.html'), 'utf8');
  assert.match(s, /rpc\(\s*\w+\?"guest_add_program_exercise_cardio":"guest_add_program_exercise_ext"|cd\?rpc\("guest_add_program_exercise_cardio"/);
  assert.ok(s.includes('guest_add_program_exercise_cardio'), 'no guest add cardio RPC');
  const upd = [...s.matchAll(/"guest_update_program_exercise_cardio"/g)];
  assert.ok(upd.length >= 1, 'no guest update cardio RPC');
  assert.ok(/guest_update_program_exercise_cardio[^;]{0,600}p_cardio:/.test(s), 'update lacks p_cardio');
  // each cardio RPC call carries p_cardio
  for (const m of s.matchAll(/rpc\("guest_(add|update)_program_exercise_cardio",\{[^}]*\}/g)) assert.ok(m[0].includes('p_cardio:'), 'lacks p_cardio');
});
