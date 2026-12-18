// playhillone: roll down the hill, stop on the pier, don't go in.
import * as THREE from 'three';
import { L, S0, END, TEE, PIER_X, ROAD, roadSlope, groundY, onPier, buildWorld, makeHazards, makeGulls } from './world.js';
import { makeKid, poseKid } from './kid.js';

const $ = id => document.getElementById(id);
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#cfe1dc');
scene.fog = new THREE.Fog('#bcd8d2', 70, 520);
const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 1400);

scene.add(new THREE.HemisphereLight('#fff4de', '#6f6a58', 1.5));
const sun = new THREE.DirectionalLight('#fff1d4', 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(512, 512);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 40 });
sun.shadow.bias = -0.002;
scene.add(sun, sun.target);
// Far light for the houses' own shading (no shadows; only the kid casts).
const fill = new THREE.DirectionalLight('#fff1d4', 0.6);
fill.position.set(8, 10, -6);
scene.add(fill);

const world = buildWorld(scene);
const gulls = makeGulls(scene);
const kid = makeKid();
scene.add(kid.root);

// Particles: dust from the dragging shoe, spray from the sea.
function particles(color, size, n) {
  const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), life = new Float32Array(n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color, size, sizeAttenuation: true }));
  pts.frustumCulled = false;
  scene.add(pts);
  let next = 0;
  return {
    emit(p, v, spread) {
      const i = next; next = (next + 1) % n;
      pos.set([p.x, p.y, p.z], i * 3);
      vel.set([v.x + (Math.random() - 0.5) * spread, v.y + Math.random() * spread, v.z + (Math.random() - 0.5) * spread], i * 3);
      life[i] = 0.6 + Math.random() * 0.8;
    },
    tick(dt, grav) {
      for (let i = 0; i < n; i++) {
        if (life[i] <= 0) { pos[i * 3 + 1] = -99; continue; }
        life[i] -= dt;
        vel[i * 3 + 1] -= grav * dt;
        for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i * 3 + k] * dt;
      }
      g.attributes.position.needsUpdate = true;
    },
  };
}
const dust = particles('#b5ab98', 0.06, 120);
const spray = particles('#f4fbf8', 0.18, 160);

// ---------- state ----------
let seed = 1 + Math.floor(Math.random() * 99999);
let hazards = makeHazards(scene, seed);
let best = null;
try { const b = parseFloat(localStorage.getItem('playhillone.best')); if (b >= 0) best = b; } catch {}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ best, seed }));
hot?.ready?.(d => { if (d?.best != null && (best == null || d.best < best)) best = d.best; showBest(); });

const S = { mode: 'ready', s: 0, x: 0, v: 0, psi: 0, sole: 1, still: 0, t: 0, wobble: 0, lean: 0, brakeAmt: 0, tuckAmt: 0 };
const B = { vel: new THREE.Vector3(), spin: 0, time: 0, why: '', splashed: false, bs: 0, bx: 0, bv: 0, by: 0 };
const keys = { left: false, right: false, brake: false, tuck: false };

function reset() {
  Object.assign(S, { mode: 'ready', s: 0, x: 0, v: 0, psi: 0, sole: 1, still: 0, wobble: 0, lean: 0, brakeAmt: 0, tuckAmt: 0 });
  kid.root.add(kid.rider);
  kid.rider.position.set(0, 0.1, 0);
  kid.rider.rotation.set(0, 0, 0);
  for (const h of hazards.list) h.hit = false;
  gulls.reset();
  card('ready');
  snapCam = true;
}
function go() { if (S.mode === 'ready') { S.mode = 'ride'; S.v = 1.2; card(null); } }
function newHill() { hazards.dispose(); seed = 1 + Math.floor(Math.random() * 99999); hazards = makeHazards(scene, seed); reset(); }

// ---------- riding ----------
const fwd = new THREE.Vector3();
function ride(dt) {
  const steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const braking = keys.brake && S.sole > 0;
  S.brakeAmt += ((braking ? 1 : 0) - S.brakeAmt) * Math.min(1, dt * 10);
  S.tuckAmt += ((keys.tuck && !braking ? 1 : 0) - S.tuckAmt) * Math.min(1, dt * 6);

  const ang = S.s < L ? Math.atan(-roadSlope(S.s)) : 0;
  const drag = 0.012 - S.tuckAmt * 0.005;
  let a = 9.81 * Math.sin(ang) * Math.cos(S.psi) - (S.v > 0 ? 0.12 : 0) - drag * S.v * S.v;
  if (braking) { a -= 3.2; S.sole = Math.max(0, S.sole - dt / 8); }
  S.v = Math.max(0, S.v + a * dt);

  const rate = steer * 1.8 / (1 + S.v * 0.05);
  S.psi += rate * dt;
  if (!steer) S.psi -= S.psi * Math.min(1, dt * 0.7);
  if (S.v < 1) S.psi -= S.psi * Math.min(1, dt * 1.5);
  S.psi = Math.max(-1.3, Math.min(1.3, S.psi));
  S.lean += (-steer * 0.28 * Math.min(1, S.v / 6) - S.lean) * Math.min(1, dt * 8);

  const s0 = S.s;
  S.x += S.v * Math.sin(S.psi) * dt;
  S.s += S.v * Math.cos(S.psi) * dt;
  const lateral = S.v * Math.abs(Math.sin(S.psi));

  const wall = (lo, hi, name, hard) => {
    if (S.x > lo && S.x < hi) return false;
    if (lateral > hard) return bail(name);
    S.x = Math.max(lo, Math.min(hi, S.x));
    S.psi *= -0.3; S.v *= 0.85; S.wobble = 1;
    return false;
  };

  if (S.s < L) {
    if (S.x < -ROAD + 0.2) wall(-ROAD + 0.2, 99, 'Clipped the kerb', 2.4);
    if (S.x > ROAD - 0.2) wall(-99, ROAD - 0.2, 'Ran onto the verge and into the fence', 2.4);
  } else if (S.s < S0) {
    wall(-29, 29, 'Hit the railing', 3);
  }
  if (S.mode !== 'ride') return;
  if (s0 < S0 && S.s >= S0 && Math.abs(S.x - PIER_X) > 2.05) return bail('Over the railing and into the sea', true);
  if (S.s >= S0 && S.s <= END) {
    if (S.s < END - TEE) { if (Math.abs(S.x - PIER_X) > 2.05) wall(PIER_X - 2.05, PIER_X + 2.05, 'Over the pier rail', 99); }
    else wall(PIER_X - 2.05, PIER_X + 8.85, 'Over the pier rail', 99);
  }
  if (S.s > END) return bail('Straight off the end of the pier', true);

  for (const h of hazards.list) {
    if (h.hit || Math.abs(S.s - h.s) > h.r || Math.abs(S.x - h.x) > h.r) continue;
    h.hit = true;
    if ((h.kind === 'pebble' && S.v > 5.5) || (h.kind === 'drain' && S.v > 4)) return bail(h.kind === 'pebble' ? 'A pebble stopped the wheels' : 'A wheel caught in the drain');
    S.v *= 0.8; S.wobble = 1;
  }
  S.wobble = Math.max(0, S.wobble - dt * 1.2);

  if (braking && S.v > 0.5) {
    fwd.set(Math.sin(S.psi), 0, -Math.cos(S.psi));
    const p = kidWorld();
    dust.emit({ x: p.x + 0.18, y: p.y + 0.03, z: p.z + 0.3 }, { x: fwd.x * S.v * 0.3, y: 0.3, z: fwd.z * S.v * 0.3 }, 0.8);
  }

  if (S.v < 0.15 && S.s > L - 12) { S.still += dt; if (S.still > 0.7) finish(); } else S.still = 0;
}

function kidWorld() { return new THREE.Vector3(S.x, groundY(S.s, S.x), -S.s); }

function bail(why, sea = false) {
  S.mode = 'bail';
  B.why = why; B.time = 0; B.splashed = false;
  B.bs = S.s; B.bx = S.x; B.bv = S.v; B.by = groundY(S.s, S.x);
  fwd.set(Math.sin(S.psi), 0, -Math.cos(S.psi));
  scene.attach(kid.rider);
  B.vel.copy(fwd).multiplyScalar(S.v * (sea ? 0.9 : 0.75));
  B.vel.y = sea ? 2.2 : 1.6 + S.v * 0.05;
  if (sea && S.s < S0 + 1) B.vel.y = 3.2;
  B.spin = 2 + S.v * 0.6;
  return true;
}

function tumble(dt) {
  B.time += dt;
  const r = kid.rider;
  B.vel.y -= 9.81 * dt;
  r.position.addScaledVector(B.vel, dt);
  r.rotation.x -= B.spin * dt;
  const g = groundY(-r.position.z, r.position.x);
  if (g < 0) {
    if (r.position.y < 0.2) {
      if (!B.splashed) { B.splashed = true; for (let i = 0; i < 90; i++) spray.emit({ x: r.position.x, y: 0.1, z: r.position.z }, { x: 0, y: 3.5, z: 0 }, 3.2); }
      B.vel.multiplyScalar(Math.max(0, 1 - dt * 4)); B.vel.y = Math.max(B.vel.y, -0.6);
      r.position.y = Math.max(r.position.y, -0.55); B.spin *= 0.9;
    }
  } else if (r.position.y < g + 0.12) {
    r.position.y = g + 0.12;
    B.vel.y = Math.abs(B.vel.y) * 0.25;
    B.vel.x *= 0.6; B.vel.z *= 0.6;
    B.spin *= 0.6;
  }
  // the board keeps rolling on its own
  B.bv = Math.max(0, B.bv - 3 * dt);
  B.bs += B.bv * Math.cos(S.psi) * dt; B.bx += B.bv * Math.sin(S.psi) * dt;
  const bg = groundY(B.bs, B.bx);
  B.by = bg < 0 ? Math.max(B.by - 7 * dt, -0.03) : bg;
  kid.root.position.set(B.bx, B.by, -B.bs);
  if (B.time > 2.2 && !shown) card('bail');
}

function finish() {
  S.mode = 'done';
  const d = Math.max(0, END - S.s);
  if (best == null || d < best) { best = d; try { localStorage.setItem('playhillone.best', String(best)); } catch {} }
  card('done', d);
}

// ---------- camera ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let snapCam = true;
function aimCamera(dt) {
  const s = S.mode === 'bail' ? Math.min(-kid.rider.position.z, S.s) : S.s;
  const x = S.mode === 'bail' ? S.x : S.x;
  const hd = S.psi * 0.3;
  const fx = Math.sin(hd), fz = -Math.cos(hd);
  const back = 3.2, ahead = 20;
  const p = new THREE.Vector3(x - fx * back, Math.max(groundY(s - back, x), groundY(s, x), 3) + 2.9, -s - fz * back);
  const look = new THREE.Vector3(x + fx * ahead, Math.max(groundY(s + ahead, x), 0) - 1.5, -s + fz * ahead);
  if (S.mode === 'bail') look.lerp(kid.rider.position, 0.35);
  const k = snapCam ? 1 : 1 - Math.exp(-dt * 5);
  snapCam = false;
  camPos.lerp(p, k); camLook.lerp(look, k);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
}

// ---------- HUD ----------
const hud = { speed: $('speed'), sole: $('sole'), dist: $('dist'), best: $('best') };
function showBest() { hud.best.textContent = best == null ? 'none yet' : `${best.toFixed(1)} m from the end`; }
let shown = false;
function card(kind, d) {
  shown = !!kind;
  const c = $('card');
  c.hidden = !kind;
  if (!kind) return;
  const ttl = $('cardTitle'), txt = $('cardText'), btn = $('cardGo');
  $('cardNew').hidden = kind === 'ready';
  if (kind === 'ready') {
    ttl.textContent = 'Down to the pier';
    txt.textContent = 'Roll down the hill and stop on the pier, as close to the end as you dare. Drag your shoe to brake, but the sole wears thin. Carve side to side to scrub speed. Mind the pebbles and the drains.';
    btn.textContent = 'Roll';
  } else if (kind === 'bail') {
    ttl.textContent = B.splashed ? 'Splash!' : 'Ouch!';
    txt.textContent = B.why + '.';
    btn.textContent = 'Back to the top';
  } else {
    ttl.textContent = d < 0.6 ? 'Toes over the edge!' : S.s < S0 ? 'Stopped short' : d < 3 ? 'Right at the end' : 'Stopped on the pier';
    txt.textContent = S.s < S0 ? `${(S0 - S.s).toFixed(1)} m before the pier, ${d.toFixed(1)} m from the end.` : `${d.toFixed(1)} m from the end of the pier.` + (best === d ? ' Your best.' : '');
    btn.textContent = 'Again';
  }
  showBest();
  setTimeout(() => btn.focus({ preventScroll: true }), 0);
}
$('cardGo').addEventListener('click', () => { if (S.mode === 'ready') go(); else reset(); });
$('cardNew').addEventListener('click', newHill);

// ---------- input ----------
const map = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'brake', KeyS: 'brake', ArrowUp: 'tuck', KeyW: 'tuck' };
addEventListener('keydown', e => {
  if (map[e.code]) { keys[map[e.code]] = true; e.preventDefault(); }
  if (e.code === 'Space' || e.code === 'Enter') { if (S.mode === 'ready') go(); else if (S.mode !== 'ride' && shown) reset(); e.preventDefault(); }
  if (e.code === 'KeyR') reset();
});
addEventListener('keyup', e => { if (map[e.code]) keys[map[e.code]] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
for (const b of document.querySelectorAll('[data-k]')) {
  const k = b.dataset.k;
  const on = e => { keys[k] = true; b.classList.add('on'); go(); e.preventDefault(); };
  const off = () => { keys[k] = false; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, off);
  b.addEventListener('contextmenu', e => e.preventDefault());
}

// ---------- loop ----------
function resize() {
  const w = innerWidth, h = innerHeight, px = Math.max(1, Math.round(h / 300));
  renderer.setSize(Math.ceil(w / px), Math.ceil(h / px), false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  S.t += dt;
  // fixed physics substeps
  const n = Math.ceil(dt / (1 / 120));
  for (let i = 0; i < n; i++) {
    if (S.mode === 'ride') ride(dt / n);
    else if (S.mode === 'bail') tumble(dt / n);
  }
  if (S.mode === 'ready' || S.mode === 'ride' || S.mode === 'done') {
    const ang = S.s < L ? Math.atan(-roadSlope(S.s)) : 0;
    kid.root.position.set(S.x, groundY(S.s, S.x), -S.s);
    kid.root.rotation.set(-ang, -S.psi, 0);
    kid.rider.rotation.x = ang * 0.6;
    poseKid(kid, { tuck: S.tuckAmt, brake: S.brakeAmt, lean: S.lean + Math.sin(S.t * 11) * S.wobble * 0.12, wobble: S.wobble, t: S.t });
    if (S.mode === 'ready') kid.rider.position.y = 0.1 + Math.sin(S.t * 2) * 0.004;
  }
  world.tick(S.t);
  gulls.tick(dt, S.t, S.mode === 'bail' ? -kid.rider.position.z : S.s);
  dust.tick(dt, 2);
  spray.tick(dt, 9.81);
  aimCamera(dt);
  const kp = kid.root.position;
  sun.position.set(kp.x + 7, kp.y + 12, kp.z - 5);
  sun.target.position.copy(kp);

  hud.speed.textContent = Math.round(S.v * 3.6);
  hud.sole.style.width = (S.sole * 100).toFixed(1) + '%';
  hud.sole.parentElement.classList.toggle('low', S.sole < 0.25);
  hud.dist.textContent = Math.max(0, END - S.s).toFixed(0);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
reset();
showBest();
requestAnimationFrame(frame);
window.__hill = { S, keys, go, reset, B, get hazards() { return hazards; } };
