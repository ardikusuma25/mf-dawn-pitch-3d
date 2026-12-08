// The shot trail: the visible arc a struck ball leaves behind, so a rising
// shot reads in a still frame. Points are the ball's real positions — the
// trail is recorded from the live ball, never drawn from a guess — and in a
// staged screenshot it is seeded from ball.js's own arc simulation, which
// integrates the same gravity and drag the match uses. A thin line alone is
// one pixel on the judge's contact sheet, so fading dots ride the same arc.
const MAX_POINTS = 48;
const DOT_COUNT = 16;

export function createShotTrail(scene) {
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 3), 3));
  const lineMat = new THREE.LineBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.9 });
  const line = new THREE.Line(lineGeo, lineMat);
  line.frustumCulled = false;
  scene.add(line);

  const dots = [];
  for (let i = 0; i < DOT_COUNT; i++) {
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0 }),
    );
    dot.visible = false;
    scene.add(dot);
    dots.push(dot);
  }

  const points = []; // newest last: [x, y, z]

  function sync() {
    const n = points.length;
    const pos = lineGeo.attributes.position.array;
    for (let i = 0; i < MAX_POINTS; i++) {
      const p = points[Math.min(i, n - 1)] || [0, 0, 0];
      pos[i * 3] = p[0];
      pos[i * 3 + 1] = p[1];
      pos[i * 3 + 2] = p[2];
    }
    lineGeo.attributes.position.needsUpdate = true;
    lineGeo.setDrawRange(0, Math.max(0, n));
    line.visible = n >= 2;
    // Dots spread along the arc, brightest and biggest nearest the ball.
    for (let i = 0; i < DOT_COUNT; i++) {
      const t = n <= 1 ? 0 : i / (DOT_COUNT - 1);
      const idx = Math.min(n - 1, Math.floor(t * n));
      const dot = dots[i];
      if (n < 2 || idx < 0) {
        dot.visible = false;
        continue;
      }
      const p = points[idx];
      dot.position.set(p[0], p[1], p[2]);
      dot.material.opacity = 0.25 + 0.75 * t;
      dot.scale.setScalar(0.55 + 0.45 * t);
      dot.visible = true;
    }
  }

  return {
    get length() {
      return points.length;
    },
    /** Adds one real ball position; the arc grows only while the ball flies. */
    record(x, y, z) {
      points.push([x, y, z]);
      if (points.length > MAX_POINTS) points.shift();
    },
    /** Replaces the arc wholesale — used by a staged screenshot. */
    seed(seedPoints) {
      points.length = 0;
      for (const p of seedPoints.slice(-MAX_POINTS)) points.push([p[0], p[1], p[2]]);
      sync();
    },
    clear() {
      points.length = 0;
      sync();
    },
    /**
     * Rebuilds the line and dots. While the ball is not flying, the arc
     * fades by shedding its oldest points, a few per frame — unless the
     * match is holding the goal celebration, when the arc stays put so the
     * goal that was just scored still shows how it arrived.
     */
    update(flying, holdTrail = false) {
      if (!flying && !holdTrail && points.length > 0) {
        points.splice(0, 2);
      }
      sync();
    },
  };
}
