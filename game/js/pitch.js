// The 3D world of Dawn Pitch 3D: renderer, dawn sky, a striped pitch whose canvas
// texture carries every painted marking, netted goals, stands, a crowd that jumps
// when a goal goes in, and floodlights. Static beauty lives here; the match lives
// in game.js. No file leaves the game/ folder: every texture is drawn in code.
import { PITCH } from './logic.js';

const SURROUND_X = 9; // grass apron beyond each goal line
const SURROUND_Z = 8; // grass apron beyond each touchline
const WORLD_L = PITCH.length + SURROUND_X * 2;
const WORLD_W = PITCH.width + SURROUND_Z * 2;

/** The pitch painting: two greens in mowing stripes, then every line in white. */
function pitchTexture() {
  const S = 24; // canvas pixels per metre
  const cv = document.createElement('canvas');
  cv.width = Math.round(WORLD_L * S);
  cv.height = Math.round(WORLD_W * S);
  const g = cv.getContext('2d');
  const ox = SURROUND_X * S; // pitch origin inside the canvas
  const oz = SURROUND_Z * S;
  // Apron: a deeper green all round. The first pitch read pale and washed
  // out on the contact sheet, so every green here is a shade deeper than the
  // original: the stripes keep their contrast, the lawn keeps its colour.
  g.fillStyle = '#1f6330';
  g.fillRect(0, 0, cv.width, cv.height);
  // Mowing stripes along x, alternating deep dawn greens.
  const stripeW = 4 * S;
  for (let i = 0; i * stripeW < PITCH.length * S; i++) {
    g.fillStyle = i % 2 === 0 ? '#2f9040' : '#288238';
    g.fillRect(ox + i * stripeW, oz, stripeW, PITCH.width * S);
  }
  g.strokeStyle = '#f7f7f2';
  g.fillStyle = '#f7f7f2';
  g.lineWidth = Math.max(2, 0.12 * S);
  const X = (x) => ox + (x + PITCH.length / 2) * S;
  const Z = (z) => oz + (z + PITCH.width / 2) * S;
  const line = (x1, z1, x2, z2) => {
    g.beginPath();
    g.moveTo(X(x1), Z(z1));
    g.lineTo(X(x2), Z(z2));
    g.stroke();
  };
  const L = PITCH.length / 2;
  const W = PITCH.width / 2;
  line(-L, -W, L, -W);
  line(-L, W, L, W);
  line(-L, -W, -L, W);
  line(L, -W, L, W);
  line(0, -W, 0, W); // halfway line
  g.beginPath();
  g.arc(X(0), Z(0), 9.15 * S, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(X(0), Z(0), 4, 0, Math.PI * 2);
  g.fill();
  for (const dir of [-1, 1]) {
    const gx = dir * L; // goal line x
    const inner = gx - dir * PITCH.penaltyDepth;
    const six = gx - dir * PITCH.sixYardDepth;
    // Penalty box and six-yard box.
    g.strokeRect(Math.min(X(gx), X(inner)), Z(-PITCH.penaltyWidth / 2), Math.abs(X(inner) - X(gx)), PITCH.penaltyWidth * S);
    g.strokeRect(Math.min(X(gx), X(six)), Z(-PITCH.sixYardWidth / 2), Math.abs(X(six) - X(gx)), PITCH.sixYardWidth * S);
    // Penalty spot and the arc outside the box.
    const spotX = gx - dir * 8;
    g.beginPath();
    g.arc(X(spotX), Z(0), 4, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    const a = Math.acos(PITCH.penaltyDepth - 8 > 0 ? (PITCH.penaltyDepth - 8) / 9.15 : 0);
    if (dir < 0) g.arc(X(spotX), Z(0), 9.15 * S, -a, a);
    else g.arc(X(spotX), Z(0), 9.15 * S, Math.PI - a, Math.PI + a);
    g.stroke();
    // Corner arcs.
    for (const cz of [-W, W]) {
      g.beginPath();
      g.arc(X(gx), Z(cz), 1 * S, 0, Math.PI * 2);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 8;
  return tex;
}

/** A net's see-through grid, drawn once and reused on every net panel. */
function netTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 2;
  for (let i = 0; i <= 128; i += 16) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 128);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i);
    g.lineTo(128, i);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** One goal: white posts and bar, netted box behind the line. dir=+1 faces -x play. */
function buildGoal(dir, netTex) {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.44, 10);
  const gx = dir * (PITCH.length / 2);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(gx, 1.22, side * (PITCH.goalWidth / 2));
    post.castShadow = true;
    group.add(post);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, PITCH.goalWidth + 0.14, 10), postMat);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(gx, 2.44, 0);
  bar.castShadow = true;
  group.add(bar);
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false,
  });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.goalWidth, 2.44), netMat);
  back.rotation.y = Math.PI / 2;
  back.position.set(gx + dir * PITCH.goalDepth, 1.22, 0);
  group.add(back);
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.goalDepth, PITCH.goalWidth), netMat);
  roof.rotation.x = Math.PI / 2;
  roof.rotation.z = Math.PI / 2;
  roof.position.set(gx + dir * (PITCH.goalDepth / 2), 2.44, 0);
  group.add(roof);
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.goalDepth, 2.44), netMat);
    wall.position.set(gx + dir * (PITCH.goalDepth / 2), 1.22, side * (PITCH.goalWidth / 2));
    group.add(wall);
  }
  return group;
}

/**
 * The crowd: one InstancedMesh of fans on both long stands and both end
 * stands. The first crowd (1,600 small fans, long stands only) read as a
 * thin coloured ribbon behind the pitch, and the bare end stands showed as
 * empty grey slabs in the goal shot — so the fans are bigger, packed
 * tighter, ten rows deep, and the ends are filled too.
 */
function buildCrowd(scene) {
  const COUNT = 2600;
  const geo = new THREE.BoxGeometry(0.52, 0.88, 0.36);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const inst = new THREE.InstancedMesh(geo, mat, COUNT);
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const palette = [0xff8c42, 0x2456e0, 0xf2f0e6, 0xd94f3d, 0x3fa7d6, 0xf2c94c, 0x7bc47f, 0xe6e6fa].map(
    (c) => new THREE.Color(c),
  );
  const fans = [];
  const dummy = new THREE.Object3D();
  const rand = (() => { let s = 1234567; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  let i = 0;
  const seatFan = (x, y, z) => {
    if (i >= COUNT) return;
    fans.push({ x: x + (rand() - 0.5) * 0.3, y, z, phase: rand() * Math.PI * 2 });
    dummy.position.set(fans[i].x, y, z);
    dummy.rotation.y = Math.abs(z) > Math.abs(x) ? 0 : Math.PI;
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    inst.setColorAt(i, palette[Math.floor(rand() * palette.length)]);
    i++;
  };
  for (const side of [-1, 1]) {
    for (let row = 0; row < 10 && i < COUNT; row++) {
      const z = side * (PITCH.width / 2 + SURROUND_Z + 1.5 + row * 1.05);
      const y = 1.1 + row * 0.85;
      for (let x = -PITCH.length / 2 - 4; x <= PITCH.length / 2 + 4 && i < COUNT; x += 0.82) {
        seatFan(x, y, z);
      }
    }
  }
  // End stands: six rows behind each goal, so the goal shot has a crowd
  // behind the net instead of a bare slab.
  for (const side of [-1, 1]) {
    for (let row = 0; row < 6 && i < COUNT; row++) {
      const x = side * (PITCH.length / 2 + SURROUND_X + 1.5 + row * 1.05);
      const y = 1.1 + row * 0.85;
      for (let z = -PITCH.width / 2 - 4; z <= PITCH.width / 2 + 4 && i < COUNT; z += 0.82) {
        seatFan(x, y, z);
      }
    }
  }
  inst.count = i;
  scene.add(inst);
  let party = 0; // seconds of celebration left
  return {
    celebrate() {
      party = 3;
    },
    /**
     * Freeze the whole crowd at the peak of one shared jump, for the staged
     * goal screenshot. The live celebration gives every fan a random phase,
     * which reads as scattered bobbing — half the stand is seated at any
     * instant. Here every fan is airborne at nearly the same height (a small
     * two-step alternation keeps it from looking stamped), so the stand
     * reads as one crowd reacting together.
     */
    celebratePose() {
      const d = new THREE.Object3D();
      for (let k = 0; k < fans.length; k++) {
        const f = fans[k];
        d.position.set(f.x, f.y + 0.55 + (k % 2) * 0.08, f.z);
        d.updateMatrix();
        inst.setMatrixAt(k, d.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
    },
    update(dt, elapsed) {
      if (party <= 0) return;
      party -= dt;
      const d = new THREE.Object3D();
      for (let k = 0; k < fans.length; k++) {
        const f = fans[k];
        const jump = Math.max(0, Math.sin(elapsed * 9 + f.phase)) * 0.42;
        d.position.set(f.x, f.y + jump, f.z);
        d.updateMatrix();
        inst.setMatrixAt(k, d.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (party <= 0) {
        // Settle everyone back into their seats.
        for (let k = 0; k < fans.length; k++) {
          d.position.set(fans[k].x, fans[k].y, fans[k].z);
          d.updateMatrix();
          inst.setMatrixAt(k, d.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

/** Tiered stands around the pitch, in dusk blue-grey with a warm rim. */
function buildStands(scene) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x35405c, roughness: 0.9 });
  const rim = new THREE.MeshStandardMaterial({ color: 0xffb347, roughness: 0.7 });
  for (const side of [-1, 1]) {
    for (let tier = 0; tier < 3; tier++) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(PITCH.length + 18, 0.9, 2.6), tier === 2 ? rim : mat);
      stand.position.set(0, 0.45 + tier * 0.85, side * (PITCH.width / 2 + SURROUND_Z + 1.2 + tier * 1.15));
      scene.add(stand);
    }
    const endGeo = new THREE.BoxGeometry(2.6, 0.9, PITCH.width + 10);
    for (let tier = 0; tier < 2; tier++) {
      const stand = new THREE.Mesh(endGeo, mat);
      stand.position.set(side * (PITCH.length / 2 + SURROUND_X + 1.2 + tier * 1.15), 0.45 + tier * 0.85, 0);
      scene.add(stand);
    }
  }
}

/**
 * Builds renderer, scene and camera on `canvas`, fills the scene, and returns the
 * pieces game.js drives: the crowd (celebrate on goals) and the camera rig.
 */
export function createWorld3D(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  // Dawn sky: a warm gradient painted once.
  const skyCv = document.createElement('canvas');
  skyCv.width = 4;
  skyCv.height = 256;
  const sg = skyCv.getContext('2d');
  const grad = sg.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#69a3dd');
  grad.addColorStop(0.55, '#c4dcf5');
  grad.addColorStop(0.8, '#ffe3b3');
  grad.addColorStop(1, '#ffd9a0');
  sg.fillStyle = grad;
  sg.fillRect(0, 0, 4, 256);
  scene.background = new THREE.CanvasTexture(skyCv);
  scene.fog = new THREE.Fog(0xf3e2c2, 90, 190);

  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(0, 27, 40);

  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x2f6b34, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd28a, 1.5); // warmer, stronger: dawn, not noon haze
  sun.position.set(-38, 42, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -55;
  sun.shadow.camera.right = 55;
  sun.shadow.camera.top = 40;
  sun.shadow.camera.bottom = -40;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbfd9ff, 0.35);
  fill.position.set(30, 24, -30);
  scene.add(fill);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_L, WORLD_W),
    new THREE.MeshStandardMaterial({ map: pitchTexture(), roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const netTex = netTexture();
  scene.add(buildGoal(1, netTex));
  scene.add(buildGoal(-1, netTex));
  buildStands(scene);
  const crowd = buildCrowd(scene);

  // Floodlight pylons in the corners, lamps glowing against the dawn.
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2b3245, roughness: 0.6, metalness: 0.4 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe9a8, emissiveIntensity: 1.6 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 13, 8), poleMat);
      pole.position.set(sx * (PITCH.length / 2 + 6), 6.5, sz * (PITCH.width / 2 + 5));
      scene.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 0.4), lampMat);
      head.position.set(sx * (PITCH.length / 2 + 6), 13.2, sz * (PITCH.width / 2 + 5));
      head.lookAt(0, 0, 0);
      scene.add(head);
    }
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  return { renderer, scene, camera, crowd };
}
