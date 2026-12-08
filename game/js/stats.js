// Pure match statistics for Dawn Pitch 3D: no DOM, no THREE, so Node can test
// it. game.js does the recording — a shot when a boot swings, a completed pass
// when the named receiver claims the ball, a save when a keeper parries, and
// possession seconds while a team holds the ball — and this file only counts.
// Nothing here decides anything: the numbers describe the match, they never
// steer it.

/** One team's empty ledger. */
function emptyLedger() {
  return { shots: 0, onTarget: 0, passes: 0, saves: 0, possessionSeconds: 0 };
}

/** A fresh ledger for both teams: every counter at zero. */
export function createMatchStats() {
  return { dawn: emptyLedger(), dusk: emptyLedger() };
}

/** A shot was struck by `side` (on target is decided later, when it lands). */
export function recordShot(stats, side) {
  stats[side].shots += 1;
}

/** A shot by `side` needed the keeper or found the net: it was on target. */
export function recordOnTarget(stats, side) {
  stats[side].onTarget += 1;
}

/** A pass by `side` reached the team-mate it was aimed at. */
export function recordPass(stats, side) {
  stats[side].passes += 1;
}

/** The keeper of `side` parried a shot away. */
export function recordSave(stats, side) {
  stats[side].saves += 1;
}

/** `side` held the ball for `seconds` more of match time. */
export function addPossession(stats, side, seconds) {
  if (seconds > 0) stats[side].possessionSeconds += seconds;
}

/**
 * Possession as whole percents that always sum to 100. Before a ball has
 * been held at all the honest answer is an even split.
 */
export function possessionPercents(stats) {
  const dawnSecs = stats.dawn.possessionSeconds;
  const duskSecs = stats.dusk.possessionSeconds;
  const total = dawnSecs + duskSecs;
  if (total <= 0) return { dawn: 50, dusk: 50 };
  const dawnPct = Math.round((dawnSecs / total) * 100);
  return { dawn: dawnPct, dusk: 100 - dawnPct };
}
