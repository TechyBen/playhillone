// The street, the houses either side, the pier and the sea.
// Downhill runs along -z: a distance s down the street sits at z = -s.
import * as THREE from 'three';
import { Rng, valueNoise } from './core/rng.js';

export const L = 170;          // length of the hill (m)
export const H = 62;           // drop from the top to the pier (m)
export const PIER_Y = 3;       // pier deck height above the sea
export const PIER_X = 1;       // pier centre line
export const S0 = L + 3.5;     // where the pier starts (the railing line)
export const PL = 60;          // pier length
export const END = S0 + PL;    // the open end of the pier
export const TEE = 7;          // depth of the T at the end, which widens to the right
export const ROAD = 5;         // half width of the road

// Steepest at the top, easing to flat at the bottom.
export function roadY(s) {
  if (s <= 0) return PIER_Y + H;
  if (s >= L) return PIER_Y;
  return PIER_Y + H * Math.pow(1 - s / L, 1.35);
}
export function roadSlope(s) { // dy/ds
  if (s <= 0 || s >= L) return 0;
  return -1.35 * H / L * Math.pow(1 - s / L, 0.35);
}
export function onPier(s, x) {
  if (s < S0 || s > END) return false;
  const dx = x - PIER_X;
  if (s > END - TEE) return dx > -2.2 && dx < 9;
  return Math.abs(dx) < 2.2;
}
export function groundY(s, x) {
  if (s < L) return roadY(s) + (x < -ROAD ? 0.15 : 0);
  if (s < S0) return PIER_Y;
  return onPier(s, x) ? PIER_Y : -6;
}

// PS1 look: snap every vertex to a coarse screen grid.
const snap = sh => {
  sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\n gl_Position.xy = floor(gl_Position.xy / gl_Position.w * vec2(160.0, 120.0)) / vec2(160.0, 120.0) * gl_Position.w;');
};
export function lam(color, o = {}) {
  const m = new THREE.MeshLambertMaterial({ color, ...o });
  m.onBeforeCompile = snap;
  return m;
}

function tex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(g, w, h, base, shades, n, seed) {
  const r = new Rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { g.fillStyle = r.pick(shades); g.fillRect(r.int(0, w - 1), r.int(0, h - 1), 1, 1); }
}

const T = {
  asphalt: tex(64, 64, (g, w, h) => {
    speckle(g, w, h, '#77767a', ['#6a696c', '#828185', '#5f5e61', '#8b8a8c'], 1800, 3);
    g.strokeStyle = '#5a595c'; g.beginPath(); g.moveTo(10, 0); g.lineTo(14, 22); g.lineTo(9, 40); g.stroke();
  }),
  pavement: tex(32, 32, (g, w, h) => {
    speckle(g, w, h, '#d3c9b6', ['#c8bea9', '#dcd3c2', '#bfb5a2'], 300, 5);
    g.fillStyle = '#b2a894'; g.fillRect(0, 0, w, 1);
  }),
  kerb: tex(16, 16, (g, w, h) => speckle(g, w, h, '#c4bba8', ['#b0a794', '#d3cab8'], 60, 6)),
  brick: tex(32, 32, (g, w, h) => {
    g.fillStyle = '#b89276'; g.fillRect(0, 0, w, h);
    const r = new Rng(9);
    for (let y = 0; y < h; y += 4) for (let x = (y / 4 % 2) * 4 - 4; x < w; x += 8) {
      g.fillStyle = r.pick(['#c9a284', '#d1ab8c', '#bf9878', '#c59c7f']);
      g.fillRect(x + 1, y + 1, 7, 3);
    }
  }),
  grass: tex(32, 32, (g, w, h) => speckle(g, w, h, '#86a356', ['#779449', '#93b062', '#6d8a40'], 400, 11)),
  planks: tex(32, 32, (g, w, h) => {
    speckle(g, w, h, '#c3b8a2', ['#b8ad97', '#cdc3ae', '#aea38c'], 200, 13);
    g.fillStyle = '#958a74'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  }),
  sea: tex(128, 128, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = valueNoise(x / 9, y / 3, 21, w / 9, h / 3) * 0.7 + valueNoise(x / 3, y / 1.5, 22, w / 3, h / 1.5) * 0.3;
      const i = (y * w + x) * 4, k = n > 0.78 ? 1.35 : 0.8 + n * 0.4;
      img.data[i] = 34 * k; img.data[i + 1] = 138 * k; img.data[i + 2] = 132 * k; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }),
};
function rep(t, x, y) { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; }

// A strip between two cross-section points a(s) and b(s), each [x, y], swept down the street.
function ribbon(s0, s1, n, fa, fb, mat, uvs = 4) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const s = s0 + (s1 - s0) * i / n, a = fa(s), b = fb(s);
    pos.push(a[0], a[1], -s, b[0], b[1], -s);
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
    uv.push(0, s / uvs, w / uvs, s / uvs);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

export function buildWorld(scene) {
  const r = new Rng(7);
  const ds = THREE.DoubleSide;
  const top = -40, n = 160;
  const y = roadY;

  // Road, gutter kerb, pavement and land either side.
  scene.add(ribbon(top, S0, n, s => [-ROAD, y(s)], s => [ROAD, y(s)], lam('#fff', { map: T.asphalt })));
  scene.add(ribbon(top, L, n, s => [-ROAD, y(s)], s => [-ROAD, y(s) + 0.15], lam('#fff', { map: T.kerb, side: ds })));
  scene.add(ribbon(top, L, n, s => [-8.2, y(s) + 0.15], s => [-ROAD, y(s) + 0.15], lam('#fff', { map: rep(T.pavement, 1, 1), side: ds }), 1.5));
  scene.add(ribbon(top, L, n, s => [ROAD, y(s)], s => [7, y(s) + 0.1], lam('#fff', { map: T.grass, side: ds })));
  scene.add(ribbon(top, S0, n, s => [-80, y(s) + 0.6], s => [-8.2, y(s) + 0.15], lam('#fff', { map: T.grass, side: ds }), 6));
  scene.add(ribbon(top, S0, n, s => [7, y(s) + 0.1], s => [80, y(s) + 0.8], lam('#fff', { map: T.grass, side: ds }), 6));
  // Concrete apron at the bottom, then the sea wall.
  const apron = box(160, 0.4, S0 - L, lam('#fff', { map: rep(T.pavement, 20, 1) }), 0, PIER_Y - 0.2, -(L + S0) / 2);
  apron.receiveShadow = true; scene.add(apron);
  scene.add(box(160, PIER_Y + 1, 0.6, lam('#9d9584'), 0, (PIER_Y - 1) / 2, -S0 + 0.3));

  // Low brick wall along the back of the left pavement, with pillars.
  scene.add(ribbon(top, L, n, s => [-8.2, y(s) + 0.15], s => [-8.2, y(s) + 1.1], lam('#fff', { map: T.brick, side: ds }), 1.5));
  const pillarM = lam('#fff', { map: T.brick });
  for (let s = 4; s < L - 2; s += 9) scene.add(box(0.5, 1.6, 0.5, pillarM, -8.2, y(s) + 0.8, -s));

  // White picket fence along the right verge, one instanced mesh.
  const white = lam('#eeeae0');
  const pickets = [];
  for (let s = top; s < L - 1; s += 0.22) pickets.push(s);
  const pk = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.8, 0.06), white, pickets.length);
  const mx = new THREE.Matrix4();
  pickets.forEach((s, i) => { mx.makeTranslation(7, y(s) + 0.5, -s); pk.setMatrixAt(i, mx); });
  scene.add(pk);
  scene.add(ribbon(top, L - 1, n, s => [7, y(s) + 0.65], s => [7, y(s) + 0.72], white));

  // Houses: terraced down the hill, brick plinth below, walls, hipped terracotta roof.
  const walls = ['#e9dcb7', '#b9c98a', '#efe9dc', '#d9c9a0', '#c7d39b'];
  const roofs = ['#d9622f', '#e0703a', '#cf5a2a'];
  const plinthM = lam('#fff', { map: T.brick });
  const glass = lam('#2f3a35');
  for (const side of [-1, 1]) {
    for (let s = 2 + r.float(0, 6); s < L - 2; s += r.float(12, 15)) {
      const w = r.float(7, 10), d = r.float(9, 11), x = side * (side < 0 ? 14 : 13) + side * r.float(0, 3);
      const gU = y(s - d / 2), gD = y(s + d / 2), floor = gU + 0.4;
      const hBase = floor - gD + 0.5;
      scene.add(box(w + 0.4, hBase, d + 0.4, plinthM, x, gD - 0.5 + hBase / 2, -s));
      const wall = box(w, 3, d, lam(r.pick(walls)), x, floor + 1.5, -s);
      wall.castShadow = true; scene.add(wall);
      // windows on the street side and the downhill end
      scene.add(box(0.05, 1.1, 1.6, glass, x - side * (w / 2 + 0.01), floor + 1.6, -s + d * 0.2));
      scene.add(box(1.8, 1.1, 0.05, glass, x - side * w * 0.15, floor + 1.6, -s - d / 2 - 0.01));
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 4), lam(r.pick(roofs), { flatShading: true }));
      roof.rotation.y = Math.PI / 4;
      roof.scale.set((w + 1.2) / 1.414, r.float(2.2, 3), (d + 1.2) / 1.414);
      roof.position.set(x, floor + 3 + roof.scale.y / 2, -s);
      roof.castShadow = true; scene.add(roof);
      if (r.chance(0.5)) scene.add(box(0.7, 1.8, 0.7, plinthM, x + side * w * 0.2, floor + 4.2, -s + d * 0.2));
    }
  }
  // Trees and shrubs on the right.
  const leaf = [lam('#4f7a35', { flatShading: true }), lam('#628c3f', { flatShading: true })];
  for (let i = 0; i < 26; i++) {
    const s = r.float(0, L - 4), x = r.float(8, 22), k = r.float(0.8, 2.4);
    const t = new THREE.Mesh(new THREE.IcosahedronGeometry(k, 0), r.pick(leaf));
    t.position.set(x, y(s) + k * 0.8, -s); t.castShadow = true;
    scene.add(t);
  }

  // Power poles on the left pavement, with sagging wires.
  const poleM = lam('#8a7a66');
  const poles = [];
  for (let s = 6; s < L; s += 48) {
    const p = box(0.32, 10, 0.32, poleM, -6.9, y(s) + 5, -s);
    p.castShadow = true; scene.add(p);
    scene.add(box(2.4, 0.15, 0.15, poleM, -6.9, y(s) + 9.4, -s));
    poles.push([s, y(s) + 9.5]);
  }
  poles.push([S0 + 1, PIER_Y + 7]);
  scene.add(box(0.3, 7.5, 0.3, poleM, -6.9, PIER_Y + 3.4, -(S0 - 1)));
  const wireM = new THREE.LineBasicMaterial({ color: '#3b3a36' });
  for (let i = 0; i + 1 < poles.length; i++) for (const dx of [-1.1, 0, 1.1]) {
    const [s0, y0] = poles[i], [s1, y1] = poles[i + 1], pts = [];
    for (let k = 0; k <= 16; k++) { const u = k / 16; pts.push(new THREE.Vector3(-6.9 + dx, y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * 1.2, -(s0 + (s1 - s0) * u))); }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireM));
  }

  // The railing across the bottom of the street, with a gap onto the pier.
  const railM = lam('#f3f1ea');
  const railRun = (x0, x1, s, h = 1) => {
    scene.add(box(Math.abs(x1 - x0), 0.08, 0.08, railM, (x0 + x1) / 2, PIER_Y + h, -s));
    scene.add(box(Math.abs(x1 - x0), 0.06, 0.06, railM, (x0 + x1) / 2, PIER_Y + h * 0.5, -s));
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1) + 0.01; x += 1.5) scene.add(box(0.08, h, 0.08, railM, x, PIER_Y + h / 2, -s));
  };
  railRun(-30, PIER_X - 2.2, S0);
  railRun(PIER_X + 2.2, 30, S0);
  const railAlong = (x, s0, s1, h = 1) => {
    scene.add(box(0.08, 0.08, s1 - s0, railM, x, PIER_Y + h, -(s0 + s1) / 2));
    scene.add(box(0.06, 0.06, s1 - s0, railM, x, PIER_Y + h * 0.5, -(s0 + s1) / 2));
    for (let s = s0; s <= s1 + 0.01; s += 2) scene.add(box(0.08, h, 0.08, railM, x, PIER_Y + h / 2, -s));
  };

  // The pier: deck, piles, rails along both sides, a T at the end to the right; the end is open.
  const deckM = lam('#fff', { map: rep(T.planks, 1, 1) });
  const deck = box(4.4, 0.3, PL, deckM, PIER_X, PIER_Y - 0.15, -(S0 + PL / 2));
  deck.receiveShadow = true; scene.add(deck);
  const tee = box(11.2, 0.3, TEE, deckM, PIER_X + 3.4, PIER_Y - 0.15, -(END - TEE / 2));
  tee.receiveShadow = true; scene.add(tee);
  const pileM = lam('#5d5346');
  for (let s = S0 + 3; s < END; s += 5) for (const dx of [-2, 2]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 8, 6), pileM);
    p.position.set(PIER_X + dx, PIER_Y - 4.2, -s); scene.add(p);
  }
  railAlong(PIER_X - 2.2, S0, END - 1);
  railAlong(PIER_X + 2.2, S0, END - TEE);
  railRun(PIER_X + 2.2, PIER_X + 9, END - TEE);
  railAlong(PIER_X + 9, END - TEE, END);
  // a little landing stage hanging off the T
  scene.add(box(2.2, 0.2, 3, deckM, PIER_X + 10.4, 0.6, -(END - 3)));

  // The sea, a buoy and a moored boat.
  const seaT = rep(T.sea, 60, 60);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), lam('#fff', { map: seaT }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0, -(S0 + 700));
  scene.add(sea);
  const buoy = new THREE.Group();
  buoy.add(box(0.7, 1, 0.7, lam('#e9e6dc'), 0, 0.5, 0), box(0.2, 1.2, 0.2, lam('#c43b2a'), 0, 1.6, 0));
  buoy.position.set(26, 0, -(S0 + 150)); scene.add(buoy);
  const boat = new THREE.Group();
  boat.add(box(2.2, 0.8, 5.5, lam('#f2efe6'), 0, 0.3, 0), box(1.4, 0.8, 1.8, lam('#3a6f86'), 0, 1.1, 0.6));
  boat.position.set(-50, 0, -(S0 + 260)); boat.rotation.y = 0.5; scene.add(boat);

  return {
    tick(t) {
      seaT.offset.set(Math.sin(t * 0.13) * 0.05, t * 0.012);
      buoy.rotation.z = Math.sin(t * 1.3) * 0.08;
      boat.position.y = Math.sin(t * 0.9) * 0.08;
    },
  };
}

// Pebbles and drain grates that catch a wheel. Seeded, so a layout can be replayed.
export function makeHazards(scene, seed) {
  const r = new Rng(seed);
  const group = new THREE.Group();
  const list = [];
  const stone = lam('#d8d4c8', { flatShading: true });
  for (let i = 0; i < 24; i++) {
    const s = r.float(18, L - 12), x = r.float(-4.3, 4.3);
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), stone);
    m.position.set(x, roadY(s) + 0.07, -s); m.rotation.set(r.float(0, 3), r.float(0, 3), 0);
    m.castShadow = true;
    group.add(m);
    list.push({ kind: 'pebble', s, x, r: 0.32 });
  }
  const grate = lam('#6b3a2e');
  for (const s of [40 + r.float(0, 20), 105 + r.float(0, 20), 170 + r.float(0, 20)]) {
    const m = box(0.8, 0.02, 1.1, grate, -4.5, roadY(s) + 0.01, -s);
    m.rotation.x = Math.atan(-roadSlope(s));
    group.add(m);
    for (let k = -0.4; k <= 0.4; k += 0.16) group.add(box(0.8, 0.03, 0.05, lam('#3c201a'), -4.5, roadY(s - k) + 0.02, -(s - k)));
    list.push({ kind: 'drain', s, x: -4.5, r: 0.55 });
  }
  scene.add(group);
  return { list, dispose() { scene.remove(group); } };
}

// Gulls standing on the pier rail; they lift off when the skater comes close.
export function makeGulls(scene) {
  const body = lam('#f4f3ee'), wingM = lam('#cfd3d4', { side: THREE.DoubleSide });
  const gulls = [];
  for (const [s, x] of [[S0 + 18, PIER_X - 2.2], [S0 + 31, PIER_X + 2.2], [S0 + 46, PIER_X - 2.2], [END - 2, PIER_X + 9]]) {
    const g = new THREE.Group();
    g.add(box(0.12, 0.13, 0.32, body, 0, 0.1, 0), box(0.1, 0.1, 0.1, body, 0, 0.2, -0.15), box(0.04, 0.03, 0.08, lam('#e6b23a'), 0, 0.19, -0.23));
    const wl = box(0.5, 0.02, 0.18, wingM, -0.27, 0.15, 0), wr = box(0.5, 0.02, 0.18, wingM, 0.27, 0.15, 0);
    wl.visible = wr.visible = false;
    g.add(wl, wr);
    g.position.set(x, PIER_Y + 1.05, -s);
    scene.add(g);
    gulls.push({ g, wl, wr, s, x, fly: 0, home: g.position.clone() });
  }
  return {
    reset() { for (const q of gulls) { q.fly = 0; q.g.position.copy(q.home); q.wl.visible = q.wr.visible = false; q.g.rotation.set(0, 0, 0); } },
    tick(dt, t, s) {
      for (const q of gulls) {
        if (!q.fly && s > q.s - 9 && s < q.s + 2) q.fly = 0.001;
        if (!q.fly) continue;
        q.fly += dt;
        q.wl.visible = q.wr.visible = true;
        const f = Math.sin(t * 18) * 0.7;
        q.wl.rotation.z = f; q.wr.rotation.z = -f;
        q.g.position.y += dt * 2.2; q.g.position.x += dt * (q.x < PIER_X ? -3 : 3); q.g.position.z -= dt * 2;
      }
    },
  };
}
