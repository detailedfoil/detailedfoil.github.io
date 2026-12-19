// The workshop around the car: walls, roller door, strip lights, tool wall, chest and shelving.
// Walls and ceiling face inwards only, so when the camera swings outside the room the near wall disappears.
import { THREE, M, box, rbox, cyl, grp, canvasTex } from './core.js';

export function buildGarage(garage) {
  const W = { x0: -6.6, x1: 7.4, z0: -5.2, z1: 5.2, h: 4.1 };
  const wallTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#c9ccd0'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5d6369'; g.fillRect(0, h * 0.70, w, h * 0.30);
    g.fillStyle = '#e0b21c'; g.fillRect(0, h * 0.69, w, h * 0.012);
    g.strokeStyle = 'rgba(0,0,0,0.07)'; g.lineWidth = 2;
    for (let x = 0; x <= w; x += w / 4) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    const id = g.getImageData(0, 0, w, h), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 10; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(id, 0, 0);
  });
  const wallMat = (rep) => { const t = wallTex.clone(); t.needsUpdate = true; t.repeat.set(rep, 1); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, metalness: 0 }); };
  const wall = (len, x, z, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, W.h), wallMat(len / 3.2));
    m.position.set(x, W.h / 2, z); m.rotation.y = ry; m.receiveShadow = false; garage.add(m); return m;
  };
  wall(W.z1 - W.z0, W.x0, 0, Math.PI / 2);
  wall(W.x1 - W.x0, (W.x0 + W.x1) / 2, W.z0, 0);
  wall(W.x1 - W.x0, (W.x0 + W.x1) / 2, W.z1, Math.PI);
  // front wall with the roller door in it
  const doorTex = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#8f969d'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { g.fillStyle = '#a7aeb5'; g.fillRect(0, y, w, 6); g.fillStyle = '#6f767c'; g.fillRect(0, y + 13, w, 3); }
  });
  doorTex.repeat.set(3, 1);
  const front = grp(garage, W.x1, 0, 0);
  const fw = new THREE.MeshStandardMaterial({ map: (() => { const t = wallTex.clone(); t.needsUpdate = true; t.repeat.set(0.6, 1); return t; })(), roughness: 0.92 });
  for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, W.h), fw); m.position.set(0, W.h / 2, s * 4.3); m.rotation.y = -Math.PI / 2; front.add(m); }
  const lintel = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 0.6), fw); lintel.position.set(0, W.h - 0.3, 0); lintel.rotation.y = -Math.PI / 2; front.add(lintel);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(6.8, W.h - 0.6), new THREE.MeshStandardMaterial({ map: doorTex, metalness: 0.5, roughness: 0.5 }));
  door.position.set(0.05, (W.h - 0.6) / 2, 0); door.rotation.y = -Math.PI / 2; front.add(door);
  box(front, M.steelDark, 0.12, W.h - 0.6, 0.1, -0.02, (W.h - 0.6) / 2, 3.42);
  box(front, M.steelDark, 0.12, W.h - 0.6, 0.1, -0.02, (W.h - 0.6) / 2, -3.42);
  // ceiling and strip lights
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W.x1 - W.x0, W.z1 - W.z0), new THREE.MeshStandardMaterial({ color: 0x9da2a8, roughness: 1 }));
  ceil.position.set((W.x0 + W.x1) / 2, W.h, 0); ceil.rotation.x = Math.PI / 2; garage.add(ceil);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xf4f7ff });
  const lampHousing = new THREE.MeshStandardMaterial({ color: 0xdedfe0, roughness: 0.6 });
  for (const x of [-3.6, -0.6, 2.4, 5.2]) for (const z of [-2.2, 0, 2.2]) {
    box(garage, lampHousing, 1.55, 0.06, 0.2, x, W.h - 0.06, z);
    box(garage, lampMat, 1.5, 0.012, 0.13, x, W.h - 0.095, z);
  }
  // tool wall above the bench
  const toolTex = canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = '#3e4a56'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let y = 12; y < h; y += 24) for (let x = 12; x < w; x += 24) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#c7ccd1'; g.strokeStyle = '#c7ccd1';
    for (let i = 0; i < 9; i++) {
      const x = 70 + i * 52, len = 110 + i * 14;
      g.fillRect(x - 5, 60, 10, len); g.beginPath(); g.arc(x, 56, 14, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(x, 64 + len, 11, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#d23b2c';
    for (let i = 0; i < 6; i++) { const x = 600 + i * 62; g.fillRect(x - 9, 70, 18, 120); g.fillStyle = '#b8bec4'; g.fillRect(x - 3, 190, 6, 90); g.fillStyle = i % 2 ? '#d23b2c' : '#e7b416'; }
    g.fillStyle = '#e7b416'; g.fillRect(70, 360, 280, 46); g.fillStyle = '#1d1f22'; g.fillRect(90, 372, 240, 22);
    g.fillStyle = '#b8bec4';
    for (let i = 0; i < 10; i++) { g.beginPath(); g.arc(620 + (i % 5) * 70, 360 + Math.floor(i / 5) * 70, 18 + (i % 5) * 3, 0, Math.PI * 2); g.fill(); }
  });
  const toolWall = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshStandardMaterial({ map: toolTex, roughness: 0.8 }));
  toolWall.position.set(-3.6, 1.75, W.z0 + 0.03); garage.add(toolWall);
  // workbench under the tool wall
  const bench = grp(garage, -3.6, 0, W.z0 + 0.42);
  box(bench, M.steelDark, 2.4, 0.05, 0.7, 0, 0.92, 0);
  box(bench, M.liftPaint, 2.3, 0.82, 0.62, 0, 0.45, 0.02);
  for (let i = 0; i < 4; i++) box(bench, M.steelDark, 0.5, 0.008, 0.6, -0.84 + i * 0.56, 0.62, 0.33);
  rbox(bench, M.red, 0.42, 0.2, 0.22, 0.02, -0.7, 1.05, -0.05);
  cyl(bench, M.steelDark, 0.06, 0.06, 0.3, 'y', 0.55, 1.1, 0.05, 16);
  rbox(bench, M.plasticGrey, 0.3, 0.12, 0.2, 0.02, 0.1, 1.01, 0.08);
  // red tool chest
  const chest = grp(garage, 0.9, 0, W.z0 + 0.38);
  rbox(chest, M.red, 1.1, 1.0, 0.55, 0.02, 0, 0.55, 0);
  rbox(chest, M.red, 1.1, 0.45, 0.5, 0.02, 0, 1.3, -0.02);
  for (let i = 0; i < 6; i++) box(chest, M.steelDark, 1.0, 0.012, 0.02, 0, 0.18 + i * 0.15, 0.28);
  for (let i = 0; i < 3; i++) box(chest, M.chrome, 0.5, 0.02, 0.03, 0, 1.15 + i * 0.12, 0.25);
  for (const x of [-0.45, 0.45]) for (const z of [-0.2, 0.2]) cyl(chest, M.rubber, 0.04, 0.04, 0.03, 'x', x, 0.04, z, 12);
  // shelving with parts boxes on the back wall
  const shelf = grp(garage, W.x0 + 0.3, 0, 2.6);
  for (const s of [1, -1]) for (const dz of [-0.9, 0.9]) box(shelf, M.liftPaint, 0.04, 2.2, 0.04, s * 0.2, 1.1, dz);
  for (let i = 0; i < 4; i++) {
    const y = 0.25 + i * 0.6;
    box(shelf, M.steelDark, 0.45, 0.025, 1.84, 0, y, 0);
    for (let j = 0; j < 4; j++) if ((i + j) % 3 !== 0) rbox(shelf, M.cardboard, 0.34, 0.22 + ((i * 7 + j) % 3) * 0.05, 0.36, 0.01, 0, y + 0.13 + ((i * 7 + j) % 3) * 0.025, -0.65 + j * 0.43);
  }
  // tyre stack in the corner
  const tyres = grp(garage, W.x0 + 0.6, 0, -3.8);
  for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.1, 12, 32), M.tyre); t.rotation.x = Math.PI / 2; t.position.y = 0.1 + i * 0.205; tyres.add(t); }
  // oil drum and drain pan
  const drum = grp(garage, 5.6, 0, -4.3);
  cyl(drum, M.blue, 0.29, 0.29, 0.88, 'y', 0, 0.44, 0, 28);
  for (const y of [0.29, 0.59]) cyl(drum, M.steelDark, 0.3, 0.3, 0.025, 'y', 0, y, 0, 28);
  cyl(drum, M.steelDark, 0.04, 0.04, 0.02, 'y', 0.15, 0.885, 0.05, 10);
  const pan = grp(garage, 5.0, 0, -3.6);
  cyl(pan, M.yellow, 0.36, 0.3, 0.12, 'y', 0, 0.06, 0, 24);
  cyl(pan, M.steelDark, 0.04, 0.04, 0.9, 'y', 0, 0.5, 0, 10);
  cyl(pan, M.yellow, 0.2, 0.06, 0.15, 'y', 0, 1.0, 0, 18);
  return {
    lamps: lampMat,
    setDark(on) { lampMat.color.setHex(on ? 0x1a1c20 : 0xf4f7ff); },
    bounds: W,
  };
}
