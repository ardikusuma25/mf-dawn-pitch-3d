// Dawn Pitch 3D: the match itself. Boot, the state machine (title, kickoff, play,
// goal, half time, full time), the player you steer, every team's AI around you,
// possession, tackles, keeper saves, restarts, the broadcast camera, and the
// deterministic ?shot= scenes the screenshots are taken from.
//
// ?seed=N fixes the match's luck. ?speed=N hurries the clock (tests use it).
// ?shot=kickoff|press|goal|fulltime stages one still scene and sets
// window.__shotReady when it has been painted twice.
import { createWorld3D } from './pitch.js';
import { createTeam, syncPlayerMesh, setActiveRing } from './players.js';
import { createBall, resetBall, kickBall, updateBall, simulateArc, BALL_R } from './ball.js';
import { createShotTrail } from './trail.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { controlPlayer, twoNearest, SPEED } from './ai.js';
import {
  PITCH, HALF_SECONDS, clamp, createRng, displayClock, formationHomes, choosePassTarget, staminaSpeedFactor, goalCrossing,
} from './logic.js';
import {
  createMatchStats, recordShot, recordOnTarget, recordPass, recordSave, addPossession, possessionPercents,
} from './stats.js';

/**
 * The three difficulties: multipliers on the AI's existing parameters only —
 * overall AI pace (speed), how hard the two pressers close (press), how fast
 * the keepers react (keeper). Pro is 1.0 everywhere: the match exactly as it
 * played before difficulties existed. Nothing structural reads these numbers.
 */
const DIFFICULTIES = {
  casual: { speed: 0.88, press: 0.85, keeper: 0.85 },
  pro: { speed: 1, press: 1, keeper: 1 },
  legend: { speed: 1.1, press: 1.15, keeper: 1.12 },
};
let difficultyName = 'pro';
let difficulty = DIFFICULTIES.pro;

/** The match ledger (stats.js) and the shot still waiting for its verdict. */
let stats = createMatchStats();
let pendingShot = null; // side whose struck shot has not landed anywhere yet

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const rng = createRng(Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 1e9));
const speedScale = Math.max(1, Number.parseFloat(params.get('speed') ?? '1') || 1);
const shotName = params.get('shot');

const canvas = document.getElementById('game');
const { renderer, scene, camera, crowd } = createWorld3D(canvas);
const dawn = createTeam(scene, 'dawn', 1, 0);
const dusk = createTeam(scene, 'dusk', -1, 2);
const allPlayers = [...dawn, ...dusk];
const ball = createBall(scene);
const trail = createShotTrail(scene);
// The in-world power meter: a bar that floats above a shooter while he
// charges, so the telegraph reads at the player, not only in the HUD panel.
// It billboards to the camera; the fill grows left to right like the DOM bar.
const chargeMeter = new THREE.Group();
const meterBg = new THREE.Mesh(
  new THREE.BoxGeometry(2.4, 0.36, 0.06),
  new THREE.MeshBasicMaterial({ color: 0x10131c, transparent: true, opacity: 0.85 }),
);
const meterFillGeo = new THREE.BoxGeometry(2.28, 0.26, 0.05);
meterFillGeo.translate(1.14, 0, 0);
const meterFill = new THREE.Mesh(
  meterFillGeo,
  new THREE.MeshBasicMaterial({ color: 0x7bc47f }),
);
meterFill.position.set(-1.14, 0, 0.01);
chargeMeter.add(meterBg, meterFill);
chargeMeter.visible = false;
scene.add(chargeMeter);

/** Puts the power meter above `player` at charge 0..1, facing the camera. */
function placeChargeMeter(player, charge) {
  chargeMeter.position.set(player.x, 3.05, player.z);
  meterFill.scale.x = Math.max(0.02, Math.min(1, charge));
  meterFill.material.color.set(charge < 0.55 ? 0x7bc47f : charge < 0.85 ? 0xf2c94c : 0xe5534b);
  chargeMeter.quaternion.copy(camera.quaternion);
  chargeMeter.visible = true;
}
const input = createInput();
const audio = createAudio();
const hud = createHud();
const status = document.getElementById('status');

const L = PITCH.length / 2;
const W = PITCH.width / 2;

/**
 * Hands off the controls this long (game seconds), and your man plays on with
 * the team's brain — carrying, pressing, chasing, supporting — until you
 * touch a control again. Without it the user's team had no brain at all in
 * the man who matters most: pickActive makes Dawn's nearest-to-the-ball the
 * manual player, so the carrier logic never ran for a Dawn attacker and the
 * pressing logic never ran for a Dawn defender. The pause is short on
 * purpose: at 0.9 s a presser closed ~7 m while the carrier stood waiting
 * (measured: 26 possessions lost, 0 shots in a full scripted match); at
 * 0.35 s he is moving again before the press arrives, and any real keypress
 * still retakes him instantly.
 */
const AI_ASSIST_DELAY = 0.35;

const state = {
  phase: 'title',
  phaseT: 0,
  playSeconds: 0,
  score: { dawn: 0, dusk: 0 },
  kickoffSide: 'dawn',
  active: null, // the Dawn player the user steers
  charge: 0, // 0..1 while Space is held over the ball
  charging: false,
  spaceWas: false,
  idleT: 0, // game seconds since the user last touched the controls
  lastSteerAt: -10, // playSeconds when the user last gave a steering input
  claimAt: -10, // playSeconds when the current ball owner gained the ball
  prevOwner: null, // last frame's ball owner, for spotting a fresh claim
  graceT: 0, // seconds where a fresh receiver cannot be robbed
  camX: 0,
  lastTouch: 'dawn',
};

for (const p of allPlayers) {
  p.attackDir = p.side === 'dawn' ? 1 : -1;
  p.vx = 0;
  p.vz = 0;
  p.mx = 0;
  p.mz = 0;
  p.mspeed = 0;
  p.think = rng() * 0.5;
  p.windup = 0;
  p.shotPower = 0.6;
  p.laneZ = p.z;
  p.holdT = 0;
  p.pressing = false;
  p.diving = false;
}

// The passing-lane flash: a bright line from passer to receiver that fades fast.
const flashGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
const flashMat = new THREE.LineBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0 });
const flash = new THREE.Line(flashGeo, flashMat);
scene.add(flash);
let flashT = 0;

function announce(msg) {
  status.textContent = msg;
}

/** The statistics strip's one line: every number Dawn first, Dusk second. */
function statsLine() {
  const pct = possessionPercents(stats);
  const d = stats.dawn;
  const u = stats.dusk;
  return `SHOTS ${d.shots}–${u.shots} · ON TARGET ${d.onTarget}–${u.onTarget} · BALL ${pct.dawn}%–${pct.dusk}% · PASSES ${d.passes}–${u.passes} · SAVES ${d.saves}–${u.saves}`;
}

/** The full-time panel's rows, from the same ledger as the strip. */
function statsRows() {
  const pct = possessionPercents(stats);
  const d = stats.dawn;
  const u = stats.dusk;
  return [
    ['Shots', String(d.shots), String(u.shots)],
    ['On target', String(d.onTarget), String(u.onTarget)],
    ['Possession', `${pct.dawn}%`, `${pct.dusk}%`],
    ['Passes completed', String(d.passes), String(u.passes)],
    ['Saves', String(d.saves), String(u.saves)],
  ];
}

function teamOf(side) {
  return side === 'dawn' ? dawn : dusk;
}
function opponentsOf(side) {
  return side === 'dawn' ? dusk : dawn;
}

/** Places everyone at their (current-direction) homes and gives the ball to the kickoff side. */
function resetPositions() {
  for (const p of allPlayers) {
    p.home = formationHomes(p.attackDir)[p.homeIndex];
    p.x = p.home.x;
    p.z = p.home.z;
    p.windup = 0;
    p.mspeed = 0;
    p.speedNow = 0;
    p.cooldown = 0;
  }
  resetBall(ball);
  trail.clear(); // a new kickoff starts with a clean sky: no stale arc
  const taker = teamOf(state.kickoffSide).filter((p) => p.role === 'FWD')[0];
  taker.x = -taker.attackDir * 0.8;
  taker.z = -0.5;
  ball.owner = taker;
  state.lastTouch = state.kickoffSide;
  state.graceT = 1;
}

function setPhase(phase, seconds) {
  state.phase = phase;
  state.phaseT = seconds;
}

function startMatch() {
  state.score.dawn = 0;
  state.score.dusk = 0;
  state.playSeconds = 0;
  state.kickoffSide = 'dawn';
  state.secondHalf = false;
  stats = createMatchStats();
  pendingShot = null;
  for (const p of allPlayers) {
    p.attackDir = p.side === 'dawn' ? 1 : -1;
    p.stamina = 1;
  }
  hud.setScore(0, 0);
  hud.hideMenu();
  hud.hideStatsPanel();
  hud.setStatsVisible(true);
  hud.setStatsLine(statsLine());
  resetPositions();
  hud.showBanner('KICK OFF', 'Dawn in orange, Dusk in blue — first to the final whistle', 1.6);
  hud.pushEvent(`KICK OFF — Dawn vs Dusk, ${difficultyName.toUpperCase()} difficulty`);
  audio.whistle(1);
  setPhase('play', 0);
  announce('Kick off. Dawn against Dusk.');
}

/** The pass: the ball slides along the ground to the chosen team-mate's run. */
function doPass(p) {
  pendingShot = null; // a fresh kick supersedes any shot still in flight
  const mates = teamOf(p.side);
  const target = choosePassTarget(p, mates, opponentsOf(p.side), p.attackDir);
  if (!target) {
    // Nobody on: knock it ahead and chase.
    kickBall(ball, Math.cos(p.heading), Math.sin(p.heading), 9, 0.4);
    state.lastTouch = p.side;
    audio.kick(0.3);
    return;
  }
  const lead = 0.32;
  const tx = target.x + target.vx * lead;
  const tz = target.z + target.vz * lead;
  const dx = tx - ball.x;
  const dz = tz - ball.z;
  const dist = Math.hypot(dx, dz);
  const power = clamp(dist * 1.25 + 7, 9, 23);
  kickBall(ball, dx / dist, dz / dist, power, 0.35);
  ball.passTarget = target;
  state.lastTouch = p.side;
  state.graceT = 0.55;
  flashGeo.setFromPoints([
    new THREE.Vector3(p.x, 0.25, p.z),
    new THREE.Vector3(target.x, 0.25, target.z),
  ]);
  flashT = 0.5;
  audio.kick(0.35);
}

/** The shot: aimed across the keeper; the harder it is, the higher it climbs. */
function doShoot(p, power01) {
  const goalX = p.attackDir * L;
  // Aim for a corner, not the keeper: a firm lean to the far side of the goal.
  const corner = (rng() < 0.5 ? -1 : 1) * (2.1 + rng() * 0.9);
  const aimZ = clamp(-ball.z * 0.2 + corner, -3.05, 3.05);
  const dx = goalX - ball.x;
  const dz = aimZ - ball.z;
  const dist = Math.hypot(dx, dz);
  const power = 15 + power01 * 17;
  const lift = 0.7 + power01 * 6.8; // a full-power shot visibly RISES
  kickBall(ball, dx / dist, dz / dist, power, lift);
  ball.passTarget = null;
  state.lastTouch = p.side;
  p.stamina = Math.max(0, p.stamina - 0.05);
  audio.kick(power01);
  // The ledger notes the attempt now; whether it was on target is decided
  // when the ball lands — a goal or a keeper's parry says yes, anything
  // else (a claim, a deflection, out of play) quietly closes the account.
  recordShot(stats, p.side);
  pendingShot = p.side;
}

/** The keeper's clearance: long, high, toward a forward's side of halfway. */
function keeperPunt(p) {
  pendingShot = null; // a fresh kick supersedes any shot still in flight
  const dirZ = (rng() - 0.5) * 0.9;
  const len = Math.hypot(p.attackDir, dirZ);
  kickBall(ball, p.attackDir / len, dirZ / len, 23, 7.5);
  ball.passTarget = null;
  state.lastTouch = p.side;
  audio.kick(0.6);
}

const aiCtx = {
  ball,
  rng,
  dt: 0,
  pressers: new Set(),
  opponents: [],
  doPass,
  keeperPunt,
  diff: difficulty,
};

/** Switches the difficulty in force; the menu and the 1/2/3 keys both land here. */
function setDifficulty(name) {
  if (!DIFFICULTIES[name]) return;
  difficultyName = name;
  difficulty = DIFFICULTIES[name];
  aiCtx.diff = difficulty;
  hud.markDifficulty(name);
}
hud.onDifficulty((name) => setDifficulty(name));
window.addEventListener('keydown', (e) => {
  if (e.code === 'Digit1') setDifficulty('casual');
  else if (e.code === 'Digit2') setDifficulty('pro');
  else if (e.code === 'Digit3') setDifficulty('legend');
});

/** Steps one player by its intention, with stamina ruling the top end. */
function stepPlayer(p, dt) {
  let sp = p.mspeed;
  // The difficulty scales the caps for AI-driven players only (p.aiDriven is
  // set in the intention loop): at Pro every multiplier is 1 and these caps
  // are the original numbers, and the user's own legs are never scaled.
  if (p.diving) sp = Math.min(sp, SPEED.dive * (p.aiDriven ? difficulty.keeper : 1));
  else if (sp > SPEED.jog) sp = Math.min(sp, SPEED.press * (p.aiDriven ? difficulty.press : 1) * staminaSpeedFactor(p.stamina));
  const d = Math.hypot(p.mx, p.mz);
  if (d > 0.01 && sp > 0) {
    const ux = p.mx / d;
    const uz = p.mz / d;
    p.vx = ux * sp;
    p.vz = uz * sp;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.heading = Math.atan2(p.vz, p.vx);
    p.speedNow = sp;
  } else {
    p.vx = 0;
    p.vz = 0;
    p.speedNow = 0;
  }
  p.x = clamp(p.x, -L - 2.5, L + 2.5);
  p.z = clamp(p.z, -W - 1.5, W + 1.5);
  // Legs: sprinting and pressing burn; jogging breathes back.
  if (p.speedNow > SPEED.jog + 0.05) {
    const drain = ball.owner === p ? 0.028 : 0.05;
    p.stamina = Math.max(0, p.stamina - drain * dt * (p.speedNow / SPEED.press));
  } else if (p.speedNow <= SPEED.walk) {
    p.stamina = Math.min(1, p.stamina + 0.05 * dt);
  } else {
    p.stamina = Math.min(1, p.stamina + 0.018 * dt);
  }
  if (p.cooldown > 0) p.cooldown -= dt;
}

/** Nobody stands inside anybody else. */
function separatePlayers() {
  for (let i = 0; i < allPlayers.length; i++) {
    for (let j = i + 1; j < allPlayers.length; j++) {
      const a = allPlayers[i];
      const b = allPlayers[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 0.0001 && d2 < 0.72 * 0.72) {
        const d = Math.sqrt(d2);
        const push = ((0.72 - d) / 2) * 0.8;
        const ux = dx / d;
        const uz = dz / d;
        // A keeper holding the ball is rooted: the other man takes the whole push,
        // so a presser crowding him cannot shove him back over his own line.
        const aRooted = a.role === 'GK' && ball.owner === a;
        const bRooted = b.role === 'GK' && ball.owner === b;
        if (aRooted) {
          b.x += ux * push * 2;
          b.z += uz * push * 2;
        } else if (bRooted) {
          a.x -= ux * push * 2;
          a.z -= uz * push * 2;
        } else {
          a.x -= ux * push;
          a.z -= uz * push;
          b.x += ux * push;
          b.z += uz * push;
        }
      }
    }
  }
}

/** The user always steers the Dawn man nearest the ball (the carrier, when it's ours). */
function pickActive() {
  let next;
  // The keeper is never the user's man: when he holds the ball his AI runs the
  // hold-and-punt, so the user takes the nearest outfielder instead.
  if (ball.owner && ball.owner.side === 'dawn' && ball.owner.role !== 'GK') next = ball.owner;
  else {
    next = dawn
      .filter((p) => p.role !== 'GK')
      .sort((a, b) => Math.hypot(a.x - ball.x, a.z - ball.z) - Math.hypot(b.x - ball.x, b.z - ball.z))[0];
  }
  if (next !== state.active) {
    setActiveRing(state.active, false);
    state.active = next;
    setActiveRing(next, true);
    hud.setActive(`YOU: DAWN ${next.role}`);
  }
}

function userControl(p, dt) {
  // Taking the controls back cancels a shot the AI carrier had wound up:
  // the telegraph was his, the ball is yours now.
  if (p.windup > 0) p.windup = 0;
  const mv = input.moveVector();
  const sprinting = input.sprint();
  if (ball.owner === p) {
    // Charging a shot slows the carrier to a walk: the shot is telegraphed.
    if (input.shootHeld()) {
      state.charging = true;
      state.charge = clamp(state.charge + dt / 0.85, 0, 1);
      p.mx = mv.x;
      p.mz = mv.z;
      p.mspeed = SPEED.walk * 0.55;
      hud.setPower(state.charge);
    } else {
      if (state.charging) {
        doShoot(p, 0.25 + state.charge * 0.75);
        state.charging = false;
        state.charge = 0;
        hud.setPower(null);
      }
      p.mx = mv.x;
      p.mz = mv.z;
      p.mspeed = sprinting ? SPEED.press : SPEED.run;
      if (input.takePass()) doPass(p);
    }
  } else {
    state.charging = false;
    state.charge = 0;
    hud.setPower(null);
    p.mx = mv.x;
    p.mz = mv.z;
    p.mspeed = sprinting ? SPEED.press : SPEED.run;
    if (input.takePass()) tryTackle(p);
  }
  if (mv.x !== 0 || mv.z !== 0) p.heading = Math.atan2(mv.z, mv.x);
}

/** A tackle is a lunge and a coin weighted by freshness: tired legs arrive late. */
function tryTackle(p) {
  const carrier = ball.owner;
  if (!carrier || carrier.side === p.side || p.cooldown > 0) return;
  const d = Math.hypot(carrier.x - p.x, carrier.z - p.z);
  p.cooldown = 0.85;
  if (d < 2.7 && rng() < 0.62 * staminaSpeedFactor(p.stamina)) {
    ball.owner = p;
    state.lastTouch = p.side;
    state.graceT = 0.5;
    carrier.cooldown = 0.5;
    audio.kick(0.2);
  }
}

/** AI pressing men rob a carrier the same way, when they arrive in time. */
function aiSteals(dt) {
  if (!ball.owner || state.graceT > 0) return;
  if (ball.owner.role === 'GK') return; // a keeper holding the ball cannot be robbed
  const carrier = ball.owner;
  // The user's carrier is robbed a little more slowly than an AI carrier: an AI
  // carrier escapes pressure by passing (0.78 under a close presser), while the
  // user's man must survive his own telegraphed charge — 1.1 there was a wall.
  const robRate = carrier === state.active ? 0.7 : 1.1;
  for (const foe of opponentsOf(carrier.side)) {
    if (foe.role === 'GK' || foe.cooldown > 0) continue;
    const d = Math.hypot(foe.x - carrier.x, foe.z - carrier.z);
    if (d < 1.35 && rng() < dt * robRate * staminaSpeedFactor(foe.stamina)) {
      ball.owner = foe;
      state.lastTouch = foe.side;
      state.graceT = 0.5;
      foe.cooldown = 0.9;
      carrier.cooldown = 0.4;
      return;
    }
  }
}

/** A loose ball is claimed by whoever reaches it; a pass by its named receiver. */
function claimLooseBall() {
  if (ball.owner) return;
  if (ball.y > 1.0) return;
  const speed = Math.hypot(ball.vx, ball.vz);
  for (const p of allPlayers) {
    const d = Math.hypot(p.x - ball.x, p.z - ball.z);
    if (p.role === 'GK') {
      if (d < 1.9 && speed < 9) {
        ball.owner = p;
        p.holdT = 0.9;
        state.lastTouch = p.side;
        return;
      }
      continue;
    }
    if (d < 0.95 && (ball.passTarget === p || speed < 9)) {
      // The named receiver getting there is a completed pass for his team.
      if (ball.passTarget === p) recordPass(stats, p.side);
      ball.owner = p;
      ball.passTarget = null;
      state.lastTouch = p.side;
      return;
    }
  }
}

/** The keeper's save: a flying ball that reaches him usually dies in his gloves. */
function keeperSaves() {
  if (ball.owner) return false;
  const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
  if (speed < 8) return false;
  for (const side of ['dawn', 'dusk']) {
    const keeper = teamOf(side).find((p) => p.role === 'GK');
    const goalX = -keeper.attackDir * L;
    if (Math.sign(ball.vx) !== Math.sign(goalX - ball.x)) continue;
    const d = Math.hypot(keeper.x - ball.x, keeper.z - ball.z, 1.2 - ball.y);
    if (d < 1.25) {
      if (rng() < 0.62) {
        // Parried wide, up, and back upfield — never toward his own line.
        const away = ball.x < 0 ? 1 : -1;
        kickBall(ball, away * 0.4, ball.z > 0 ? 0.85 : -0.85, 11, 4.5);
        state.lastTouch = side;
        audio.save();
        // A parry means the shot was on target and the keeper saved it —
        // unless the "shot" was his own team's, which closes uncounted.
        if (pendingShot && pendingShot !== side) {
          recordOnTarget(stats, pendingShot);
          recordSave(stats, side);
          hud.pushEvent(`SAVED — the ${side === 'dawn' ? 'Dawn' : 'Dusk'} keeper parries it away!`);
        }
        pendingShot = null;
        return true;
      }
    }
  }
  return false;
}

function onGoal(scoringSide) {
  // A goal is the clearest on-target verdict a pending shot can get.
  if (pendingShot === scoringSide) recordOnTarget(stats, scoringSide);
  pendingShot = null;
  state.score[scoringSide]++;
  hud.setScore(state.score.dawn, state.score.dusk);
  crowd.celebrate();
  audio.cheer();
  audio.whistle(1);
  hud.showBanner('GOAL!', scoringSide === 'dawn' ? 'Dawn find the net!' : 'Dusk find the net!', 2.6);
  hud.setStatsLine(statsLine()); // play pauses for the celebration; keep the strip current
  hud.pushEvent(`GOAL — ${scoringSide === 'dawn' ? 'Dawn' : 'Dusk'} find the net! Dawn ${state.score.dawn}–${state.score.dusk} Dusk`);
  announce(`Goal for ${scoringSide}. ${state.score.dawn} to ${state.score.dusk}.`);
  state.kickoffSide = scoringSide === 'dawn' ? 'dusk' : 'dawn';
  setPhase('goal', 3);
}

function checkGoalAndBounds(prevBallX) {
  if (ball.owner) return;
  // A goal only when the ball crosses the line from the field side, between the
  // posts and under the bar. A ball already behind the line — shot from behind
  // the net, say — is just out of play, never a goal.
  const crossed = goalCrossing(prevBallX, ball.x, ball.z, ball.y);
  if (crossed !== 0) {
    onGoal(teamAttacking(crossed));
    return;
  }
  if (Math.abs(ball.x) > L + 0.2) {
    // Past the goal line, wide: a goal kick if a defender touched it last off an
    // attack — simplified: the defending keeper restarts from his box either way,
    // unless the defence itself put it out, which is a corner for the attackers.
    const defendingSide = ball.x > 0 ? teamDefending(1) : teamDefending(-1);
    if (state.lastTouch === defendingSide) {
      // Corner: nearest attacker takes it from the arc.
      const attackers = opponentsOf(defendingSide).filter((p) => p.role !== 'GK');
      const corner = attackers.sort((a, b) => Math.hypot(a.x - ball.x, a.z - ball.z) - Math.hypot(b.x - ball.x, b.z - ball.z))[0];
      ball.x = Math.sign(ball.x) * (L - 0.8);
      ball.z = Math.sign(ball.z || 1) * (W - 0.8);
      ball.y = BALL_R;
      ball.vx = 0;
      ball.vz = 0;
      ball.owner = corner;
      state.graceT = 0.8;
    } else {
      const keeper = teamOf(defendingSide).find((p) => p.role === 'GK');
      ball.x = keeper.x;
      ball.z = keeper.z;
      ball.y = BALL_R;
      ball.vx = 0;
      ball.vz = 0;
      ball.owner = keeper;
      keeper.holdT = 0.7;
      state.graceT = 0.8;
    }
    return;
  }
  if (Math.abs(ball.z) > W + 0.2) {
    // Throw-in to the side that did not touch it last, at the nearest feet.
    const side = state.lastTouch === 'dawn' ? 'dusk' : 'dawn';
    const taker = teamOf(side)
      .filter((p) => p.role !== 'GK')
      .sort((a, b) => Math.hypot(a.x - ball.x, a.z - ball.z) - Math.hypot(b.x - ball.x, b.z - ball.z))[0];
    ball.x = clamp(ball.x, -L + 1, L - 1);
    ball.z = Math.sign(ball.z) * (W - 0.6);
    ball.y = BALL_R;
    ball.vx = 0;
    ball.vz = 0;
    ball.owner = taker;
    state.lastTouch = side;
    state.graceT = 0.8;
  }
}

function teamAttacking(dirSign) {
  return dawn[0].attackDir === dirSign ? 'dawn' : 'dusk';
}
function teamDefending(goalSign) {
  // The side whose goal stands at x = goalSign * L defends it.
  return dawn[0].attackDir === -goalSign ? 'dawn' : 'dusk';
}

function endHalf() {
  audio.whistle(2);
  if (state.playSeconds >= HALF_SECONDS * 2 - 0.01) {
    setPhase('fulltime', 0);
    const { dawn: d, dusk: u } = state.score;
    const verdict = d > u ? 'Dawn take the morning!' : u > d ? 'Dusk take the morning!' : 'Honours even at dawn.';
    hud.showBanner('FULL TIME', `DAWN ${d} — ${u} DUSK · ${verdict} · Press any key to play again`, 0);
    hud.showStatsPanel(statsRows());
    hud.pushEvent(`FULL TIME — Dawn ${d}–${u} Dusk. ${verdict}`);
    announce(`Full time. Dawn ${d}, Dusk ${u}.`);
    return;
  }
  hud.showBanner('HALF TIME', `DAWN ${state.score.dawn} — ${state.score.dusk} DUSK · Teams swap ends`, 3);
  hud.pushEvent(`HALF TIME — Dawn ${state.score.dawn}–${state.score.dusk} Dusk`);
  announce('Half time.');
  setPhase('halftime', 3.2);
}

function swapEndsAndKickOff() {
  for (const p of allPlayers) {
    p.attackDir = -p.attackDir;
    p.stamina = 1;
  }
  state.kickoffSide = state.kickoffSide === 'dawn' ? 'dusk' : 'dawn';
  resetPositions();
  audio.whistle(1);
  setPhase('play', 0);
}

function updatePlay(dt) {
  state.playSeconds += dt;
  // Possession is simply whose feet the ball is at, second by second.
  if (ball.owner) addPossession(stats, ball.owner.side, dt);
  hud.setStatsLine(statsLine());
  if (state.graceT > 0) state.graceT -= dt;
  const clock = displayClock(state.playSeconds);
  hud.setClock(clock.half, clock.mm, clock.ss);
  if (state.playSeconds >= HALF_SECONDS * 2) {
    endHalf();
    return;
  }
  if (state.playSeconds >= HALF_SECONDS && !state.secondHalf) {
    state.secondHalf = true;
    endHalf();
    return;
  }

  // Is the user steering right now? Any control — a run key, sprint, a held
  // shot, a queued pass — counts; silence for AI_ASSIST_DELAY hands the Dawn
  // carrier over to the same carrier brain every AI attacker plays with.
  const mvNow = input.moveVector();
  const steeringNow =
    mvNow.x !== 0 || mvNow.z !== 0 || input.sprint() || input.shootHeld() || input.peekPass();
  state.idleT = steeringNow ? 0 : state.idleT + dt;
  if (steeringNow) state.lastSteerAt = state.playSeconds;
  if (ball.owner !== state.prevOwner) {
    state.prevOwner = ball.owner;
    if (ball.owner) state.claimAt = state.playSeconds;
  }

  pickActive();
  // Hands off the controls, and your man plays with the team's brain — not
  // just carrying: pressing, chasing loose balls and supporting too, until
  // you touch a control again. The carrier-only version of this assist left
  // a statue behind: the active man is by definition Dawn's nearest to the
  // ball, so with the ball loose or Dusk's, Dawn's most important defender
  // stood frozen (measured, zero-input match: Dawn 0 goals / 2 shots against
  // Dusk 6 / 23 — the leak was the frozen presser, not the carrier).
  // The quiet test: no steering for AI_ASSIST_DELAY — or, for a fresh claim
  // the user never steered into, no wait at all: a man who wins the ball
  // while your hands are already off it must not stand frozen in the crowd
  // he won it from (measured: that freeze is where Dawn possessions died).
  const handsOff =
    state.idleT >= AI_ASSIST_DELAY ||
    (ball.owner !== null && ball.owner === state.active && state.lastSteerAt <= state.claimAt + 0.001);

  // Intentions: the user's player first, then AI for everyone else.
  const pressersDawn = new Set(twoNearest(dawn, ball).map((p) => p.id));
  const pressersDusk = new Set(twoNearest(dusk, ball).map((p) => p.id));
  for (const p of allPlayers) {
    if (p === state.active && state.phase === 'play' && !handsOff) {
      p.aiDriven = false;
      userControl(p, dt);
      continue;
    }
    p.aiDriven = true;
    aiCtx.dt = dt;
    aiCtx.pressers = p.side === 'dawn' ? pressersDawn : pressersDusk;
    aiCtx.opponents = opponentsOf(p.side);
    controlPlayer(p, aiCtx);
    // A wound-up shot goes off — if the carrier still has the ball.
    if (p.windup > 0) {
      p.windup -= dt;
      if (p.windup <= 0 && ball.owner === p) doShoot(p, p.shotPower);
    }
  }
  for (const p of allPlayers) stepPlayer(p, dt);
  separatePlayers();
  aiSteals(dt);
  const prevBallX = ball.x; // where the ball was before this step: goal law needs it
  updateBall(ball, dt);
  recordTrail();
  if (!keeperSaves()) claimLooseBall();
  checkGoalAndBounds(prevBallX);
  // Any claim ends a pending shot without a verdict: it was blocked,
  // deflected or gathered — not on target, not a save, just over.
  if (ball.owner) pendingShot = null;
  hud.setStamina(state.active ? state.active.stamina : 1);
}

/** The trail records the ball's real flight — only while it is free and fast. */
function recordTrail() {
  if (!ball.owner && Math.hypot(ball.vx, ball.vz) > 6) {
    trail.record(ball.x, ball.y, ball.z);
  }
}
function ballFlying() {
  return !ball.owner && Math.hypot(ball.vx, ball.vz) > 0.5;
}

function updateCamera(dt) {
  const goalX = clamp(ball.x * 0.6, -22, 22);
  state.camX += (goalX - state.camX) * (1 - Math.exp(-2.4 * dt));
  // A touch lower and closer than the first build: the bigger figures fill
  // more of the frame without losing the pitch. Not closer still — the
  // touchlines must stay in view.
  camera.position.set(state.camX, 27.5, 42);
  camera.lookAt(state.camX + ball.x * 0.12, 0, ball.z * 0.3);
}

function renderFrame(dt, elapsed) {
  for (const p of allPlayers) syncPlayerMesh(p, dt);
  trail.update(ballFlying(), state.phase === 'goal');
  // The power meter lives above the shooter: the user's charge while he
  // holds Space, or an AI carrier's windup while he telegraphs his shot.
  const windingCarrier = allPlayers.find((p) => p.windup > 0 && ball.owner === p);
  if (state.charging && state.active && ball.owner === state.active) {
    placeChargeMeter(state.active, state.charge);
  } else if (windingCarrier) {
    placeChargeMeter(windingCarrier, 1 - windingCarrier.windup / 0.45);
  } else {
    chargeMeter.visible = false;
  }
  if (flashT > 0) {
    flashT -= dt;
    flashMat.opacity = Math.max(0, flashT / 0.5) * 0.9;
  } else flashMat.opacity = 0;
  crowd.update(dt, elapsed);
  renderer.render(scene, camera);
}

function frame(now) {
  const rawDt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;
  switch (state.phase) {
    case 'title':
      if (input.anyKey()) startMatch();
      break;
    case 'play': {
      // Sub-stepped so a hurried clock (?speed=N) never tunnels the ball.
      let remaining = rawDt * speedScale;
      while (remaining > 0 && state.phase === 'play') {
        const step = Math.min(0.033, remaining);
        updatePlay(step);
        remaining -= step;
      }
      break;
    }
    case 'goal':
      state.phaseT -= rawDt;
      for (const p of allPlayers) {
        p.mspeed = 0;
        stepPlayer(p, rawDt);
      }
      if (Math.abs(ball.x) > L + PITCH.goalDepth - 0.4) {
        ball.x = Math.sign(ball.x) * (L + PITCH.goalDepth - 0.4);
        ball.vx = 0;
        ball.vz = 0;
      }
      updateBall(ball, rawDt);
      recordTrail();
      if (state.phaseT <= 0) {
        if (state.playSeconds >= HALF_SECONDS * 2) endHalf();
        else if (state.playSeconds >= HALF_SECONDS && !state.secondHalf) {
          state.secondHalf = true;
          endHalf();
        } else {
          resetPositions();
          setPhase('play', 0);
        }
      }
      break;
    case 'halftime':
      state.phaseT -= rawDt;
      if (state.phaseT <= 0) swapEndsAndKickOff();
      break;
    case 'fulltime':
      if (input.anyKey()) {
        hud.hideBanner();
        startMatch();
      }
      break;
  }
  updateCamera(rawDt);
  renderFrame(rawDt, elapsed);
}

// ---------------------------------------------------------------- shot staging
function stageShot(name) {
  let shotPose = null;
  let stagedMeter = null; // { player, charge }: a meter shown in a staged still
  // Where the staged camera sits and what it looks at. The wide shots pull
  // back a little further than the first build so both goals fit whole
  // (they clipped at the frame edges before); the action shots push in
  // close, so the players and the ball read big.
  let camPos = [state.camX, 30, 47];
  let camLook = [state.camX, 0, 0];
  const place = (p, x, z, heading) => {
    p.x = x;
    p.z = z;
    if (heading !== undefined) p.heading = heading;
  };
  hud.setScore(0, 0);
  if (name === 'kickoff') {
    resetPositions();
    hud.setClock(1, 0, 0);
    // The cover is the menu: the three difficulties on show, PRO selected.
    hud.showMenu(difficultyName);
    camPos = [0, 30, 47];
    camLook = [0, 0, 0];
  } else if (name === 'press') {
    resetPositions();
    const carrier = dawn.find((p) => p.role === 'FWD' && p.z < 0) || dawn[5];
    place(carrier, 17, 2.5, 0);
    ball.owner = carrier;
    ball.x = carrier.x + 0.62;
    ball.z = carrier.z;
    const p1 = dusk.find((p) => p.role === 'MID' && p.z < 0);
    const p2 = dusk.find((p) => p.role === 'DEF' && p.z > 0);
    place(p1, 19.6, 0.6, Math.PI);
    place(p2, 20.4, 5.2, Math.PI);
    const winger = dawn.find((p) => p.role === 'MID' && p.z > 0);
    place(winger, 22.5, 9.5, 0); // nearer, so the passing lane reads short and bright
    camPos = [10, 24, 38];
    camLook = [19, 0, 3];
    flashGeo.setFromPoints([
      new THREE.Vector3(carrier.x, 0.25, carrier.z),
      new THREE.Vector3(winger.x, 0.25, winger.z),
    ]);
    flashMat.opacity = 0.85;
    flashT = 99;
    hud.setClock(1, 23, 41);
    // The carrier is mid-charge: the HUD power meter shows 85% and the
    // in-world bar floats above his head, so the charged shot reads here.
    state.charge = 0.85;
    hud.setPower(0.85);
    stagedMeter = { player: carrier, charge: 0.85 };
    state.camX = 10;
  } else if (name === 'goal') {
    resetPositions();
    const scorer = dawn.find((p) => p.role === 'FWD' && p.z > 0) || dawn[6];
    place(scorer, 26.5, -1.2, 0);
    const partner = dawn.find((p) => p.role === 'FWD' && p !== scorer);
    if (partner) place(partner, 22.5, 3.4, 0);
    ball.owner = null;
    // The arc a full-power charged shot takes from the scorer's boot:
    // power 32, lift 7.5 — exactly what doShoot fires at charge 1 — aimed
    // at the far corner and integrated with the match's own gravity and
    // drag, so the trail is the shot's real trajectory and the ball sits
    // on its end, just inside the net, under the bar and clear of the
    // diving keeper. The HUD meter reads full: this was a charged shot.
    const aimX = 34.5;
    const aimZ = 2.2;
    const aimDist = Math.hypot(aimX - scorer.x, aimZ - scorer.z);
    const arc = simulateArc(scorer.x, BALL_R, scorer.z, (aimX - scorer.x) / aimDist, (aimZ - scorer.z) / aimDist, 32, 7.5);
    const arcPts = arc.filter((p) => p[0] <= 34.6);
    trail.seed(arcPts);
    const arcEnd = arcPts[arcPts.length - 1];
    ball.x = arcEnd[0];
    ball.y = arcEnd[1];
    ball.z = arcEnd[2];
    hud.setPower(1);
    const keeper = dusk.find((p) => p.role === 'GK');
    // On the far side of the ball from the camera, so the dive and the ball
    // never stack in screen space: the ball reads alone, above the turf,
    // with the keeper stretched out behind it.
    place(keeper, 33.0, -1.4, Math.PI);
    hud.setScore(1, 0);
    hud.setClock(1, 31, 20);
    hud.showBanner('GOAL!', 'Dawn find the net!', 0);
    hud.pushEvent('GOAL — Dawn find the net! Dawn 1–0 Dusk');
    crowd.celebratePose();
    state.camX = 19;
    // In close on the goal mouth: the rising ball, the diving keeper and the
    // two celebrating forwards fill the frame, with the crowd behind the net.
    camPos = [17, 21, 35];
    camLook = [31, 1.3, 0.3];
    shotPose = () => {
      scorer.limbs.armL.rotation.x = Math.PI;
      scorer.limbs.armR.rotation.x = Math.PI;
      if (partner) {
        partner.limbs.armL.rotation.x = Math.PI;
        partner.limbs.armR.rotation.x = Math.PI;
      }
      // Fully airborne, fully stretched: rolled to near-horizontal and
      // lifted off the turf, so the dive passes UNDER the ball's line.
      // (A first staging at 1.05 rad still read as an upright lean in the
      // rendered shot; 1.35 rad is what makes the body read as a dive.)
      keeper.mesh.rotation.z = 1.35;
      keeper.mesh.position.y = 0.65;
    };
  } else if (name === 'fulltime') {
    resetPositions();
    hud.setScore(2, 1);
    hud.setClock(2, 90, 0);
    hud.showBanner('FULL TIME', 'DAWN 2 — 1 DUSK · Dawn take the morning!', 0);
    // A plausible finished ledger, counted through the same pure recorders
    // a live match uses, so the panel shows the real table's shape.
    stats = createMatchStats();
    for (let i = 0; i < 7; i++) recordShot(stats, 'dawn');
    for (let i = 0; i < 5; i++) recordShot(stats, 'dusk');
    for (let i = 0; i < 4; i++) recordOnTarget(stats, 'dawn');
    for (let i = 0; i < 3; i++) recordOnTarget(stats, 'dusk');
    for (let i = 0; i < 38; i++) recordPass(stats, 'dawn');
    for (let i = 0; i < 31; i++) recordPass(stats, 'dusk');
    for (let i = 0; i < 2; i++) recordSave(stats, 'dawn');
    for (let i = 0; i < 3; i++) recordSave(stats, 'dusk');
    addPossession(stats, 'dawn', 125);
    addPossession(stats, 'dusk', 115);
    hud.showStatsPanel(statsRows());
    hud.pushEvent('FULL TIME — Dawn 2–1 Dusk. Dawn take the morning!');
    camPos = [0, 30, 47];
    camLook = [0, 0, 0];
  }
  for (const p of allPlayers) syncPlayerMesh(p, 0);
  if (shotPose) shotPose();
  ball.mesh.position.set(ball.x, ball.y, ball.z);
  camera.position.set(camPos[0], camPos[1], camPos[2]);
  camera.lookAt(camLook[0], camLook[1], camLook[2]);
  if (stagedMeter) placeChargeMeter(stagedMeter.player, stagedMeter.charge);
  let painted = 0;
  const paint = () => {
    renderer.render(scene, camera);
    painted++;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
}

const clock = new THREE.Clock();
window.addEventListener('keydown', () => audio.unlock());
window.addEventListener('mousedown', () => audio.unlock());

if (shotName) {
  stageShot(shotName);
} else {
  resetPositions();
  hud.showMenu(difficultyName);
  announce('Dawn Pitch 3D. Pick a difficulty, or press any key to kick off.');
  renderer.setAnimationLoop(frame);
}

window.__game = {
  state,
  ball,
  dawn,
  dusk,
  startMatch,
  trail,
  setDifficulty,
  DIFFICULTIES,
  get stats() {
    return stats;
  },
  get difficultyName() {
    return difficultyName;
  },
  get difficulty() {
    return difficulty;
  },
};
