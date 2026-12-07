// Pure match logic for Dawn Pitch 3D: no DOM, no THREE, so Node can test it.
// The pitch lies along +x: Dawn attacks +x in the first half, Dusk attacks -x.
// Units are metres-ish; z is across the pitch, y is up (rendering lives elsewhere).

/** The playing surface and the goals that end it. */
export const PITCH = {
  length: 68, // goal line to goal line, along x
  width: 44, // touchline to touchline, along z
  goalWidth: 7.32,
  goalDepth: 2.2,
  penaltyDepth: 12,
  penaltyWidth: 26,
  sixYardDepth: 4.5,
  sixYardWidth: 14,
};

/** One half of real play, in seconds; the match clock scales it to 45 match minutes. */
export const HALF_SECONDS = 120;
/** Match minutes shown for one half of real play. */
export const HALF_MATCH_MINUTES = 45;

/** A tiny deterministic RNG (mulberry32): same seed, same match, for tests and screenshots. */
export function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;

/**
 * How much of a player's full speed their legs still have. A tired presser arrives
 * a step late: at zero stamina only ~72% of top speed remains.
 */
export function staminaSpeedFactor(stamina) {
  return 0.72 + 0.28 * clamp(stamina, 0, 1);
}

/** The scoreboard clock for `playSeconds` of elapsed play (breaks not included). */
export function displayClock(playSeconds) {
  const total = clamp(playSeconds, 0, HALF_SECONDS * 2);
  const half = total < HALF_SECONDS ? 1 : 2;
  const inHalf = half === 1 ? total : total - HALF_SECONDS;
  const matchSeconds = (inHalf / HALF_SECONDS) * HALF_MATCH_MINUTES * 60 + (half === 2 ? HALF_MATCH_MINUTES * 60 : 0);
  return { half, mm: Math.floor(matchSeconds / 60), ss: Math.floor(matchSeconds % 60) };
}

/**
 * Home positions for one side. `dir` is the direction the team attacks (+1 Dawn,
 * -1 Dusk); homes are given in pitch coordinates, keeper first.
 */
export function formationHomes(dir) {
  const L = PITCH.length / 2;
  const homes = [
    { role: 'GK', x: -L + 1.6, z: 0 },
    { role: 'DEF', x: -L * 0.62, z: -9 },
    { role: 'DEF', x: -L * 0.62, z: 9 },
    { role: 'MID', x: -L * 0.18, z: -11 },
    { role: 'MID', x: -L * 0.18, z: 11 },
    { role: 'FWD', x: L * 0.28, z: -6 },
    { role: 'FWD', x: L * 0.28, z: 6 },
  ];
  return homes.map((h) => ({ role: h.role, x: h.x * dir, z: h.z }));
}

/**
 * The pass a coach would pick: forward progress and space around the receiver
 * count for a lot, raw distance against a little. The carrier is never a target.
 * Returns the chosen teammate object, or null when nobody can receive.
 */
export function choosePassTarget(carrier, teammates, opponents, attackDir) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate === carrier || mate.id === carrier.id) continue;
    if (mate.role === 'GK') continue;
    const dx = mate.x - carrier.x;
    const dz = mate.z - carrier.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 3) continue; // too close to be a pass
    let nearest = Infinity;
    for (const opp of opponents) {
      nearest = Math.min(nearest, Math.hypot(opp.x - mate.x, opp.z - mate.z));
    }
    const forward = dx * attackDir;
    const score = forward * 1.6 + Math.min(nearest, 14) * 1.1 - dist * 0.35;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** Distance from a point to the centre of the goal a team attacks. */
export function distanceToGoal(x, z, attackDir) {
  return Math.hypot(PITCH.length / 2 - x * attackDir, z);
}

/**
 * Did the ball just score? A goal counts only when the ball CROSSES a goal line
 * from the field side — between the posts and under the bar (2.44 m). A ball that
 * was already behind the line (released there, or dribbled round the back of the
 * net) can never score, however it moves afterwards. `prevX` is the ball's x
 * before this step, `x` its x now. Returns 1 for the +x goal, -1 for the -x
 * goal, 0 for no goal.
 */
export function goalCrossing(prevX, x, z, y) {
  const L = PITCH.length / 2;
  if (Math.abs(z) >= PITCH.goalWidth / 2 || y >= 2.44) return 0;
  if (prevX <= L && x > L) return 1;
  if (prevX >= -L && x < -L) return -1;
  return 0;
}
