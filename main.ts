/**
 * Dawn Pitch 3D — hand-in program for the make.fun soccer bounty.
 *
 * What lives in this repository:
 *   game/         the playable match. Plain static files (an index page plus
 *                 ES modules and a vendored three.js build) that a desktop
 *                 browser runs fully offline; nothing is fetched at play time.
 *   screenshots/  four JPEG stills of the game, named so the first one in
 *                 alphabetical order is the cover image.
 *
 * What running this file does:
 *   1. sanity-checks the entry on disk (entry page present, stills present
 *      and inside the size limit) and stops with a plain-language complaint
 *      before anything is copied when a check fails;
 *   2. copies game/ and screenshots/ into the output directory;
 *   3. asks the vendored library in vendor/makefun-game.ts to summarise the
 *      copied tree into dossier.json, the document the judges read;
 *   4. prints a one-line summary of what was handed in.
 *
 * Run it from the repository root:
 *   node main.ts                                  (grader: writes to /output)
 *   MAKEFUN_OUTPUT_DIR=out node main.ts           (local rehearsal)
 * Preview the game itself with:  node serve.ts    then open localhost:8080.
 */

import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The contest's ceilings, handed to buildDossier unchanged. */
const CAPS_FOR_THIS_CONTEST: DossierCaps = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 50_331_648,
  game_path_max_bytes: 1_000,
};

/** Extensions this entry accepts for its stills. */
const STILL_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg']);

/** Directory this file sits in; game/ and screenshots/ are its neighbours. */
const repoDir = fileURLToPath(new URL('.', import.meta.url));

/** Where the hand-in is assembled: the grader's /output, or a local stand-in. */
const targetDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Raise a problem in words a human can act on, tagged as ours. */
function complain(message: string): Error {
  return new Error(`dawn-pitch-3d hand-in: ${message}`);
}

/**
 * Look at the stills folder before any copying happens. Every still must be
 * a PNG or JPEG, there must be three or four of them, and none may exceed
 * the per-image byte limit. Returns the accepted file names, sorted, so the
 * cover is names[0].
 */
function checkStills(folder: string): string[] {
  if (!existsSync(folder)) {
    throw complain('screenshots/ is missing; the entry needs three or four stills of the game.');
  }
  const names = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && STILL_EXTENSIONS.has(extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort();
  if (names.length < 3 || names.length > CAPS_FOR_THIS_CONTEST.screenshots.max) {
    throw complain(`screenshots/ holds ${names.length} image(s); this contest takes 3 or 4.`);
  }
  const limit = CAPS_FOR_THIS_CONTEST.screenshots.max_bytes;
  for (const name of names) {
    const bytes = statSync(join(folder, name)).size;
    if (bytes > limit) {
      throw complain(`screenshots/${name} weighs ${bytes} bytes; one still may be at most ${limit} bytes.`);
    }
  }
  return names;
}

/** The game tree must at least contain the page a browser opens. */
function checkGameTree(folder: string): void {
  if (!existsSync(join(folder, 'index.html'))) {
    throw complain('game/index.html is missing; without it there is no game to hand in.');
  }
}

/** Extensions whose bytes count as written text when summarising the game. */
const TEXT_EXTENSIONS = new Set(['.html', '.js', '.mjs', '.css', '.json']);

/**
 * Walk a copied game tree once and measure it: how many files it holds, how
 * many bytes they occupy altogether, and how many of those bytes are text
 * (pages, scripts, styles) rather than binary payload such as the vendored
 * engine build.
 */
function measureGameTree(folder: string): { files: number; bytes: number; textBytes: number } {
  let files = 0;
  let bytes = 0;
  let textBytes = 0;
  const pending = [folder];
  while (pending.length > 0) {
    const current = pending.pop() as string;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        pending.push(path);
      } else if (entry.isFile()) {
        const size = statSync(path).size;
        files += 1;
        bytes += size;
        if (TEXT_EXTENSIONS.has(extname(entry.name).toLowerCase())) textBytes += size;
      }
    }
  }
  return { files, bytes, textBytes };
}

/** Assemble the hand-in and leave a short printed record of what went in. */
function handIn(): void {
  const gameSource = join(repoDir, 'game');
  const stillsSource = join(repoDir, 'screenshots');

  // Refuse early, in our own words, when the entry on disk is not whole.
  checkGameTree(gameSource);
  const stills = checkStills(stillsSource);

  mkdirSync(targetDir, { recursive: true });
  cpSync(gameSource, join(targetDir, 'game'), { recursive: true });
  cpSync(stillsSource, join(targetDir, 'screenshots'), { recursive: true });

  let dossierText: string;
  try {
    dossierText = buildDossier(targetDir, CAPS_FOR_THIS_CONTEST);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(complain(`the dossier builder refused this entry — ${err.message}`).message);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
  const dossierPath = join(targetDir, 'dossier.json');
  writeFileSync(dossierPath, dossierText);

  const stats = measureGameTree(join(targetDir, 'game'));
  const dossierBytes = statSync(dossierPath).size;
  console.log(
    `dawn-pitch-3d handed in: ${stats.files} game files (${stats.bytes} bytes, ` +
      `${stats.textBytes} of them text), ${stills.length} stills, dossier.json ${dossierBytes} bytes.`,
  );
}

handIn();
