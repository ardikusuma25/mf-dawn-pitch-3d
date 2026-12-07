// Behaviour tests for the pure match logic (game/js/logic.js): no DOM, no THREE.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createRng,
  staminaSpeedFactor,
  displayClock,
  choosePassTarget,
  formationHomes,
  goalCrossing,
  PITCH,
} from '../game/js/logic.js';

test('createRng is deterministic for a fixed seed', () => {
  const a = createRng(42);
  const b = createRng(42);
  const seqA = [a(), a(), a(), a()];
  const seqB = [b(), b(), b(), b()];
  assert.deepEqual(seqA, seqB);
  for (const v of seqA) assert.ok(v >= 0 && v < 1, 'rng values in [0,1)');
});

test('staminaSpeedFactor: a fresh player runs at full press speed, an exhausted one a step late', () => {
  assert.equal(staminaSpeedFactor(1), 1);
  assert.ok(staminaSpeedFactor(0) < 0.8, 'exhausted press is much slower');
  assert.ok(staminaSpeedFactor(0) > 0.5, 'but never frozen');
  assert.equal(staminaSpeedFactor(2), 1, 'clamps above 1');
  assert.equal(staminaSpeedFactor(-1), staminaSpeedFactor(0), 'clamps below 0');
});

test('displayClock maps 2 real minutes to a 45-minute half', () => {
  assert.deepEqual(displayClock(0), { half: 1, mm: 0, ss: 0 });
  assert.deepEqual(displayClock(60), { half: 1, mm: 22, ss: 30 });
  assert.deepEqual(displayClock(120), { half: 2, mm: 45, ss: 0 });
  assert.deepEqual(displayClock(240), { half: 2, mm: 90, ss: 0 });
  const late = displayClock(200);
  assert.equal(late.half, 2);
  assert.equal(late.mm, 75);
});

test('formationHomes gives 7 homes per side, keeper on the goal line, mirrored per team', () => {
  const dawn = formationHomes(1);
  const dusk = formationHomes(-1);
  assert.equal(dawn.length, 7);
  assert.equal(dusk.length, 7);
  assert.ok(dawn[0].x < -PITCH.length / 2 + 6, 'dawn keeper near dawn goal');
  assert.ok(dusk[0].x > PITCH.length / 2 - 6, 'dusk keeper near dusk goal');
  for (let i = 0; i < 7; i++) {
    assert.equal(dusk[i].x, -dawn[i].x, 'formations mirror');
    assert.equal(dusk[i].z, dawn[i].z);
  }
  const forwards = dawn.filter((p) => p.role === 'FWD');
  assert.equal(forwards.length, 2);
});

test('choosePassTarget prefers the open forward over the marked safe option', () => {
  const carrier = { x: 0, z: 0 };
  const marked = { x: -6, z: 0, id: 'back' }; // safe but backwards, closely marked
  const open = { x: 14, z: 6, id: 'wing' }; // forward and in space
  const opponents = [
    { x: -5.4, z: 0.6 }, // on top of the marked man
    { x: 4, z: -10 }, // far from the winger
  ];
  const pick = choosePassTarget(carrier, [marked, open], opponents, 1);
  assert.equal(pick.id, 'wing');
});

test('choosePassTarget never picks the carrier and returns null with no teammates', () => {
  const carrier = { x: 0, z: 0, id: 'me' };
  assert.equal(choosePassTarget(carrier, [carrier], [], 1), null);
  assert.equal(choosePassTarget(carrier, [], [], 1), null);
});

test('goalCrossing counts a ball that crosses the line from the field side, between the posts, under the bar', () => {
  const L = PITCH.length / 2;
  assert.equal(goalCrossing(L - 0.4, L + 0.3, 0, 1.1), 1, 'crossing into the +x goal counts');
  assert.equal(goalCrossing(-L + 0.4, -L - 0.3, -1.5, 0.6), -1, 'crossing into the -x goal counts');
  assert.equal(goalCrossing(L, L + 0.3, 3.6, 2.43), 1, 'just inside the post and just under the bar still counts');
});

test('goalCrossing refuses a ball that was already behind the line', () => {
  const L = PITCH.length / 2;
  assert.equal(goalCrossing(L + 2.2, L + 0.4, 0, 1.0), 0, 'released from behind the +x line: no goal');
  assert.equal(goalCrossing(-L - 2.2, -L - 0.4, 0, 1.0), 0, 'released from behind the -x line: no goal');
  assert.equal(goalCrossing(L + 2.2, L - 3, 0, 1.0), 0, 'coming back into the field is not a goal either');
});

test('goalCrossing refuses wide, high, and non-crossing balls', () => {
  const L = PITCH.length / 2;
  assert.equal(goalCrossing(L - 0.4, L + 0.3, PITCH.goalWidth / 2 + 0.4, 1.0), 0, 'wide of the post');
  assert.equal(goalCrossing(L - 0.4, L + 0.3, 0, 2.44), 0, 'over the bar');
  assert.equal(goalCrossing(L - 3, L - 0.5, 0, 1.0), 0, 'still in the field');
  assert.equal(goalCrossing(L + 0.5, L + 1.2, 0, 1.0), 0, 'already past the line, travelling deeper');
});
