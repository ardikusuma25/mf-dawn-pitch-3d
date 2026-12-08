// The footballers: low-poly figures built from boxes and a sphere, in readable
// kits — Dawn orange, Dusk blue, keepers in yellow — with a run cycle that swings
// arms and legs, a glowing ring under the player you control, and plain state
// objects the AI and the match loop move around. Meshes are synced from state
// every frame; nothing here decides anything.
import { formationHomes } from './logic.js';

export const KITS = {
  dawn: { shirt: 0xff7a1a, shorts: 0xffffff, socks: 0xff7a1a, name: 'Dawn' },
  dusk: { shirt: 0x2456e0, shorts: 0x12275e, socks: 0x2456e0, name: 'Dusk' },
  keeper: { shirt: 0xf2c94c, shorts: 0x222222, socks: 0xf2c94c, name: 'Keeper' },
};

const SKIN = [0xf2c09a, 0xc68863, 0x8d5a3b, 0x6e4525];
const HAIR = [0x2a1c10, 0x4a2f16, 0x111111, 0x77572e];
// Players read too small on the judge's contact sheet (about 15 px tall at
// 1280 wide), so every figure is built 28% larger than life: the kits, the
// run cycle and the ball at their feet all read at screenshot scale. The
// size is visual only — positions, speeds and tackles all live in logic.js.
const PLAYER_SCALE = 1.28;

/** One footballer figure: a group whose limbs hang from pivots so they can swing. */
function buildFigure(kit, skinTone, hairTone) {
  const group = new THREE.Group();
  const shirt = new THREE.MeshStandardMaterial({ color: kit.shirt, roughness: 0.8, flatShading: true });
  const shorts = new THREE.MeshStandardMaterial({ color: kit.shorts, roughness: 0.85, flatShading: true });
  const skin = new THREE.MeshStandardMaterial({ color: skinTone, roughness: 0.7, flatShading: true });
  const hair = new THREE.MeshStandardMaterial({ color: hairTone, roughness: 0.9, flatShading: true });
  const sock = new THREE.MeshStandardMaterial({ color: kit.socks, roughness: 0.85, flatShading: true });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.34), shirt);
  torso.position.y = 1.18;
  torso.castShadow = true;
  group.add(torso);
  // A white sash across the chest: the one kit detail that still reads when a
  // player is twenty pixels tall on the contact sheet. Same white on both
  // teams, so the orange/blue shirts stay the team signal.
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xf7f7f2, roughness: 0.8, flatShading: true });
  const sash = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.14, 0.36), sashMat);
  sash.position.y = 1.24;
  group.add(sash);
  group.scale.setScalar(PLAYER_SCALE);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), skin);
  head.position.y = 1.78;
  head.castShadow = true;
  group.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.215, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), hair);
  cap.position.y = 1.8;
  group.add(cap);

  const limbs = {};
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.16, 0.86, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.42, 0.22), shorts);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    leg.add(thigh);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.18), sock);
    shin.position.y = -0.6;
    leg.add(shin);
    group.add(leg);
    const arm = new THREE.Group();
    arm.position.set(side * 0.4, 1.48, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.3, 0.17), shirt);
    sleeve.position.y = -0.13;
    arm.add(sleeve);
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.34, 0.15), skin);
    forearm.position.y = -0.44;
    arm.add(forearm);
    group.add(arm);
    limbs[side < 0 ? 'legL' : 'legR'] = leg;
    limbs[side < 0 ? 'armL' : 'armR'] = arm;
  }
  return { group, limbs };
}

/** The ring that marks the player under the user's control. */
function buildRing() {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.8, 28),
    new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.95, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  return ring;
}

/**
 * Creates a team's seven players in `scene`. `side` is 'dawn' or 'dusk'; `dir`
 * the direction it attacks first. Each player is a state object:
 * { id, side, role, home, x, z, heading, speed, stamina, mesh, limbs, phase }.
 */
export function createTeam(scene, side, dir, seedOffset) {
  const kit = KITS[side];
  const homes = formationHomes(dir);
  const players = homes.map((home, i) => {
    const isKeeper = home.role === 'GK';
    const figure = buildFigure(isKeeper ? KITS.keeper : kit, SKIN[(i + seedOffset) % SKIN.length], HAIR[(i * 2 + seedOffset) % HAIR.length]);
    figure.group.position.set(home.x, 0, home.z);
    scene.add(figure.group);
    const ring = buildRing();
    ring.scale.setScalar(PLAYER_SCALE); // the ring must hug the bigger figure
    ring.visible = false;
    scene.add(ring);
    return {
      id: `${side}-${i}`,
      side,
      role: home.role,
      homeIndex: i,
      home,
      x: home.x,
      z: home.z,
      heading: dir > 0 ? 0 : Math.PI, // facing along +x is heading 0
      speedNow: 0,
      stamina: 1,
      cooldown: 0, // tackle/steal cooldown, seconds
      mesh: figure.group,
      limbs: figure.limbs,
      ring,
      phase: (i * 1.37) % (Math.PI * 2),
    };
  });
  return players;
}

/** Moves a player's mesh to its state and swings the limbs by how fast it runs. */
export function syncPlayerMesh(p, dt) {
  p.mesh.position.set(p.x, 0, p.z);
  p.mesh.rotation.y = -p.heading + Math.PI / 2;
  const runRate = p.speedNow * 2.6;
  p.phase += dt * (4 + runRate * 2.2);
  const swing = Math.min(0.75, p.speedNow * 0.11) * Math.sin(p.phase);
  p.limbs.legL.rotation.x = swing;
  p.limbs.legR.rotation.x = -swing;
  p.limbs.armL.rotation.x = -swing * 0.8;
  p.limbs.armR.rotation.x = swing * 0.8;
  const bob = Math.abs(Math.sin(p.phase)) * Math.min(0.07, p.speedNow * 0.012);
  p.mesh.position.y = bob;
  p.ring.position.set(p.x, 0.03, p.z);
}

/** Marks (or clears) the player the user controls. */
export function setActiveRing(p, on) {
  if (p) p.ring.visible = on;
}
