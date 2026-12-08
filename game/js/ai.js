// Every footballer the user is not steering is driven from here, once a frame:
// the carrier dribbles, passes under pressure and winds up a telegraphed shot in
// range; two team-mates press the carrier together while the rest fall back into
// a shifted shape; everyone else hunts space; keepers track the ball across their
// mouth and dive at shots. Movement is only an intention (mx, mz, mspeed) —
// game.js steps it, with stamina having the final say on how fast legs move.
//
// The match difficulty (ctx.diff) only scales the speeds chosen below: overall
// AI pace (speed), how hard the two pressers close (press), and how fast the
// keepers react (keeper). Pro is 1.0 everywhere — the match exactly as it was
// before difficulties existed. No decision in this file reads the difficulty;
// it never changes WHAT a player chooses, only how fast he carries it out.
import { PITCH, clamp, distanceToGoal } from './logic.js';

export const SPEED = {
  walk: 3.1,
  jog: 5.2,
  run: 7.3,
  press: 8.1,
  keeper: 6.2,
  dive: 11.5,
};

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** The difficulty multipliers in force, Pro (all 1.0) when ctx carries none. */
const diffOf = (ctx) => ctx.diff ?? { speed: 1, press: 1, keeper: 1 };

function seek(p, tx, tz, speed) {
  p.mx = tx - p.x;
  p.mz = tz - p.z;
  const d = Math.hypot(p.mx, p.mz);
  if (d < 0.4) {
    p.mx = 0;
    p.mz = 0;
    p.mspeed = 0;
  } else {
    p.mspeed = speed;
  }
}

/** The two outfielders of `team` nearest the ball: its pressers and ball-chasers. */
export function twoNearest(team, ball) {
  return team
    .filter((p) => p.role !== 'GK')
    .sort((a, b) => dist(a, ball) - dist(b, ball))
    .slice(0, 2);
}

/** Where a player with no urgent job should be: home, slid toward the ball's side. */
function shapeTarget(p, ball, attacking) {
  const slide = attacking ? 0.34 : 0.22;
  // Homes are stored in pitch coordinates; slide the whole shape along x with play.
  const tx = p.home.x * (1 - slide) + ball.x * slide + (attacking && p.role === 'FWD' ? p.attackDir * 5 : 0);
  const tz = p.home.z + ball.z * 0.18;
  return { tx, tz };
}

/** Finds a little grass: nudges a support target away from the nearest marker. */
function intoSpace(p, tx, tz, opponents) {
  let nearest = null;
  let nd = Infinity;
  for (const o of opponents) {
    const d = Math.hypot(o.x - tx, o.z - tz);
    if (d < nd) {
      nd = d;
      nearest = o;
    }
  }
  if (nearest && nd < 4.5) {
    tx += (tx - nearest.x) * 0.5;
    tz += (tz - nearest.z) * 0.5;
  }
  return { tx: clamp(tx, -PITCH.length / 2 + 1, PITCH.length / 2 - 1), tz: clamp(tz, -PITCH.width / 2 + 1, PITCH.width / 2 - 1) };
}

function controlCarrier(p, ctx) {
  const { ball, opponents } = ctx;
  if (p.windup > 0) {
    // Telegraphing the shot: standing over the ball, leg drawn back. game.js fires it.
    p.mx = 0;
    p.mz = 0;
    p.mspeed = 0;
    return;
  }
  const goalX = p.attackDir * (PITCH.length / 2);
  // Dribble at the goal, bending away from whoever is closest.
  let tx = goalX;
  let tz = p.laneZ;
  let nearest = null;
  let nd = Infinity;
  for (const o of opponents) {
    const d = dist(o, p);
    if (d < nd) {
      nd = d;
      nearest = o;
    }
  }
  if (nearest && nd < 6) {
    tz += (p.z - nearest.z) * 0.9;
    tx = p.x + p.attackDir * 8;
  }
  seek(p, tx, tz, (nd < 5 ? SPEED.run : SPEED.jog) * diffOf(ctx).speed);
  p.think -= ctx.dt;
  if (p.think > 0) return;
  p.think = 0.35 + ctx.rng() * 0.4;
  const dGoal = distanceToGoal(p.x, p.z, p.attackDir);
  if (dGoal < 14) {
    p.windup = 0.45; // the defence and the keeper get their fair warning
    p.shotPower = clamp(0.45 + (14 - dGoal) / 15, 0.45, 0.95);
  } else if (nearest && nd < 3.6 && ctx.rng() < 0.78) {
    ctx.doPass(p);
  } else if (ctx.rng() < 0.2) {
    p.laneZ = clamp(p.z + (ctx.rng() - 0.5) * 16, -12, 12);
  }
}

function controlKeeper(p, ctx) {
  const { ball } = ctx;
  const goalX = -p.attackDir * (PITCH.length / 2);
  p.diving = false;
  if (ball.owner === p) {
    p.mx = 0;
    p.mz = 0;
    p.mspeed = 0;
    p.holdT -= ctx.dt;
    if (p.holdT <= 0) ctx.keeperPunt(p);
    return;
  }
  const shotComing =
    !ball.owner &&
    Math.sign(ball.vx) === Math.sign(goalX - ball.x) &&
    Math.abs(ball.vx) > 6 &&
    Math.abs(ball.x - goalX) < 17 &&
    Math.abs(ball.z) < 9;
  if (shotComing) {
    const t = Math.abs((goalX - ball.x) / ball.vx);
    let iz = clamp(ball.z + ball.vz * t, -PITCH.goalWidth / 2 - 0.6, PITCH.goalWidth / 2 + 0.6);
    iz = p.z + (iz - p.z) * 0.82; // he reads most of it — a true corner still beats him
    p.diving = Math.abs(iz - p.z) > 1.1;
    seek(p, goalX + p.attackDir * 1.1, iz, (p.diving ? SPEED.dive : SPEED.keeper) * diffOf(ctx).keeper);
    return;
  }
  const tx = goalX + p.attackDir * 1.1; // a step in front of his own line
  const tz = clamp(ball.z * (Math.abs(ball.x - goalX) < 20 ? 0.62 : 0.35), -3.3, 3.3);
  seek(p, tx, tz, SPEED.keeper * diffOf(ctx).keeper);
}

/**
 * Drives one AI player for this frame. `ctx` carries the ball, both teams, the
 * seeded rng, the frame's dt, this team's two pressers, and the action callbacks
 * (doPass, doShoot is fired by game.js when a windup ends, keeperPunt).
 */
export function controlPlayer(p, ctx) {
  const { ball } = ctx;
  const diff = diffOf(ctx);
  if (p.role === 'GK') return controlKeeper(p, ctx);
  if (ball.owner === p) return controlCarrier(p, ctx);

  const myBall = ball.owner && ball.owner.side === p.side;
  if (ball.owner && !myBall) {
    // Defending: the chosen two press together; the rest hold a goal-side shape.
    if (ctx.pressers.has(p.id)) {
      const c = ball.owner;
      seek(p, c.x + c.vx * 0.12, c.z + c.vz * 0.12, SPEED.press * diff.press);
      p.pressing = true;
      return;
    }
    p.pressing = false;
    const { tx, tz } = shapeTarget(p, ball, false);
    seek(p, tx, tz, (dist(p, { x: tx, z: tz }) > 6 ? SPEED.jog : SPEED.walk) * diff.speed);
    return;
  }
  if (!ball.owner) {
    // Loose ball: the two nearest go and win it, the rest keep the shape.
    if (ctx.pressers.has(p.id)) {
      seek(p, ball.x, ball.z, SPEED.run * diff.speed);
      return;
    }
    const { tx, tz } = shapeTarget(p, ball, false);
    seek(p, tx, tz, SPEED.walk * diff.speed);
    return;
  }
  // Our ball, not mine: support the move, in space, ahead when I am a forward.
  p.pressing = false;
  const base = shapeTarget(p, ball, true);
  const { tx, tz } = intoSpace(p, base.tx, base.tz, ctx.opponents);
  seek(p, tx, tz, (dist(p, { x: tx, z: tz }) > 7 ? SPEED.jog : SPEED.walk) * diff.speed);
}
