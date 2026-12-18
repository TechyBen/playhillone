// The kid on the skateboard, built from boxes. Faces -z (down the hill); the camera sees his back.
import * as THREE from 'three';
import { lam } from './world.js';

const SKIN = '#e2a77f', SHIRT = '#1f5566', SHORTS = '#a8a79e', SOCK = '#3d3a2b', SHOE = '#2b2724', HAIR = '#d8b26a';

function part(w, h, d, color, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

export function makeKid() {
  const root = new THREE.Group();   // sits on the road; yaw and pitch go here
  root.rotation.order = 'YXZ';

  const board = new THREE.Group();
  part(0.22, 0.03, 0.74, '#e8dcb6', 0, 0.085, 0, board);
  for (const z of [-0.25, 0.25]) {
    part(0.16, 0.03, 0.05, '#8d8c88', 0, 0.06, z, board);
    for (const x of [-0.085, 0.085]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.035, 8), lam('#7c2b1f'));
      w.rotation.z = Math.PI / 2; w.position.set(x, 0.035, z); board.add(w);
    }
  }
  root.add(board);

  const rider = new THREE.Group();
  rider.position.y = 0.1;
  root.add(rider);

  const legs = [-1, 1].map(side => {
    const g = new THREE.Group();
    g.position.set(side * 0.085, 0.46, side * 0.05);
    part(0.085, 0.2, 0.09, SKIN, 0, -0.17, 0, g);
    part(0.095, 0.12, 0.1, SOCK, 0, -0.31, 0, g);
    part(0.1, 0.07, 0.17, SHOE, 0, -0.39, -0.02, g);
    rider.add(g);
    return g;
  });

  const hips = new THREE.Group();
  hips.position.y = 0.46;
  part(0.3, 0.17, 0.19, SHORTS, 0, 0.03, 0, hips);
  rider.add(hips);

  const torso = new THREE.Group();
  torso.position.y = 0.1;
  hips.add(torso);
  part(0.34, 0.33, 0.21, SHIRT, 0, 0.16, 0, torso);
  part(0.2, 0.04, 0.16, SHIRT, 0, 0.34, 0.01, torso);

  const arms = [-1, 1].map(side => {
    const g = new THREE.Group();
    g.position.set(side * 0.2, 0.29, 0);
    part(0.11, 0.13, 0.12, SHIRT, 0, -0.05, 0, g);
    part(0.07, 0.28, 0.07, SKIN, 0, -0.24, 0, g);
    part(0.07, 0.07, 0.06, SKIN, 0, -0.41, -0.01, g);
    torso.add(g);
    return g;
  });

  const head = new THREE.Group();
  head.position.y = 0.34;
  torso.add(head);
  part(0.07, 0.06, 0.07, SKIN, 0, 0.03, 0, head);
  const face = new THREE.Mesh(new THREE.IcosahedronGeometry(0.105, 1), lam(SKIN, { flatShading: true }));
  face.position.y = 0.14; face.castShadow = true; head.add(face);
  const hair = new THREE.Mesh(new THREE.IcosahedronGeometry(0.112, 1), lam(HAIR, { flatShading: true }));
  hair.position.set(0, 0.16, 0.015); hair.scale.set(1, 0.92, 1); hair.castShadow = true; head.add(hair);

  return { root, board, rider, legs, hips, torso, arms, head };
}

// st: { tuck 0..1, brake 0..1, lean (rad), wobble 0..1, t }
export function poseKid(k, st) {
  const { tuck, brake, lean, wobble, t } = st;
  k.hips.position.y = 0.46 - tuck * 0.1;
  for (const l of k.legs) { l.position.y = 0.46 - tuck * 0.1; l.scale.y = 1 - tuck * 0.2; l.rotation.set(0, 0, 0); }
  // braking: the back (right) foot comes off and drags behind
  const rl = k.legs[1];
  rl.position.x = 0.085 + brake * 0.1;
  rl.position.z = 0.05 + brake * 0.12;
  rl.rotation.x = -brake * 0.45;
  rl.scale.y = 1 - tuck * 0.2 + brake * 0.3;
  k.torso.rotation.x = -0.08 - tuck * 0.5 + brake * 0.12;
  k.rider.rotation.z = lean;
  k.arms.forEach((a, i) => {
    const side = i ? 1 : -1;
    a.rotation.z = side * (0.28 + brake * 0.35 + wobble * (0.6 + 0.5 * Math.sin(t * 13 + i * 2)));
    a.rotation.x = tuck * 0.7;
  });
  k.head.rotation.x = tuck * 0.35;
}
