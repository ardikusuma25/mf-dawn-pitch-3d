// Behaviour tests for the pure match statistics (game/js/stats.js): no DOM, no THREE.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createMatchStats,
  recordShot,
  recordOnTarget,
  recordPass,
  recordSave,
  addPossession,
  possessionPercents,
} from '../game/js/stats.js';

test('createMatchStats starts every counter at zero for both teams', () => {
  const s = createMatchStats();
  for (const side of ['dawn', 'dusk']) {
    assert.deepEqual(s[side], { shots: 0, onTarget: 0, passes: 0, saves: 0, possessionSeconds: 0 });
  }
});

test('recorders count per team and never touch the other team', () => {
  const s = createMatchStats();
  recordShot(s, 'dawn');
  recordShot(s, 'dawn');
  recordShot(s, 'dusk');
  recordOnTarget(s, 'dawn');
  recordPass(s, 'dusk');
  recordPass(s, 'dusk');
  recordPass(s, 'dusk');
  recordSave(s, 'dawn');
  assert.equal(s.dawn.shots, 2);
  assert.equal(s.dusk.shots, 1);
  assert.equal(s.dawn.onTarget, 1);
  assert.equal(s.dusk.onTarget, 0);
  assert.equal(s.dawn.passes, 0);
  assert.equal(s.dusk.passes, 3);
  assert.equal(s.dawn.saves, 1);
  assert.equal(s.dusk.saves, 0);
});

test('addPossession accumulates seconds and ignores non-positive time', () => {
  const s = createMatchStats();
  addPossession(s, 'dawn', 12.5);
  addPossession(s, 'dawn', 7.5);
  addPossession(s, 'dusk', 10);
  addPossession(s, 'dawn', 0);
  addPossession(s, 'dawn', -3);
  assert.equal(s.dawn.possessionSeconds, 20);
  assert.equal(s.dusk.possessionSeconds, 10);
});

test('possessionPercents splits evenly before any ball is held', () => {
  assert.deepEqual(possessionPercents(createMatchStats()), { dawn: 50, dusk: 50 });
});

test('possessionPercents are whole percents that always sum to 100', () => {
  const s = createMatchStats();
  addPossession(s, 'dawn', 20);
  addPossession(s, 'dusk', 10);
  assert.deepEqual(possessionPercents(s), { dawn: 67, dusk: 33 });
  const t = createMatchStats();
  addPossession(t, 'dawn', 1);
  addPossession(t, 'dusk', 2);
  const p = possessionPercents(t);
  assert.deepEqual(p, { dawn: 33, dusk: 67 });
  assert.equal(p.dawn + p.dusk, 100);
  const u = createMatchStats();
  addPossession(u, 'dusk', 45);
  assert.deepEqual(possessionPercents(u), { dawn: 0, dusk: 100 });
});
