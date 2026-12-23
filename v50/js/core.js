// Shared helpers: materials, textures, geometry builders, part registry and geometry baking.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export { THREE };

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const D2R = Math.PI / 180;
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const smooth = (t) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------- cutaway plane
// Keeps the side where -x + c >= 0. Moved far away when the cutaway is off.
export const CLIP = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1e6);
export const CUT_ON = { value: 0 };

// ---------------------------------------------------------------- systems and parts
export const SYSTEM_LIST = [
  ['body', 'Body and glass', '#7f9cc4'],
  ['interior', 'Interior', '#b59a7a'],
  ['engine', 'Engine', '#d9a441'],
  ['intake', 'Air intake and fuel', '#5fb3a1'],
  ['exhaust', 'Exhaust', '#c8734a'],
  ['cooling', 'Cooling', '#4f9be0'],
  ['electrical', 'Electrical', '#d6c04a'],
  ['trans', 'Gearbox and driveline', '#9b7fd1'],
  ['fsusp', 'Front suspension and steering', '#6fbf5f'],
  ['rsusp', 'Rear suspension', '#4fb08a'],
  ['brakes', 'Brakes', '#d35757'],
  ['wheels', 'Wheels and tyres', '#9aa3ad'],
  ['chassis', 'Chassis and underbody', '#8c8c8c'],
];
export const SYS = {};
for (const [id, name, color] of SYSTEM_LIST) SYS[id] = { id, name, color, parts: [], visible: true };
export const PARTS = new Map();

export function part(id, name, sys, desc, parent, opts = {}) {
  if (!SYS[sys]) { console.warn('part ' + id + ': unknown system ' + sys); sys = 'chassis'; }
  if (PARTS.has(id)) { console.warn('duplicate part id ' + id); id = id + '_' + PARTS.size; }
  const g = new THREE.Group();
  g.name = id;
  g.userData = { part: true, id, name, sys, desc, explode: opts.explode || null, actions: opts.actions || null, specs: Array.isArray(opts.specs) ? Object.fromEntries(opts.specs) : (opts.specs || null) };
  if (opts.pos) g.position.copy(opts.pos);
  parent.add(g);
  PARTS.set(id, g);
  SYS[sys].parts.push(g);
  return g;
}
// marks a node so baking leaves it (and its children) alone, for anything that moves
export function dyn(o) { o.userData.dyn = true; return o; }
export function grp(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

// ---------------------------------------------------------------- textures
export function canvasTex(w, h, draw, { srgb = true, repeat = null } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}
function noise(g, w, h, amt, base) {
  const id = g.getImageData(0, 0, w, h), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amt; d[i] = clamp(d[i] + n, 0, 255); d[i + 1] = clamp(d[i + 1] + n, 0, 255); d[i + 2] = clamp(d[i + 2] + n, 0, 255); }
  g.putImageData(id, 0, 0);
}
export const TEX = {};
export function initTextures() {
  // tyre tread (bump map, wraps around the circumference along u)
  TEX.tread = canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#000';
    for (const y of [0.30, 0.47, 0.53, 0.70]) g.fillRect(0, y * h - 3, w, 6);
    const n = 64;
    for (let i = 0; i < n; i++) {
      const x = (i / n) * w;
      g.save(); g.translate(x, 0);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(5, 0); g.lineTo(14, 0.3 * h); g.lineTo(9, 0.3 * h); g.fill();
      g.beginPath(); g.moveTo(0, h); g.lineTo(5, h); g.lineTo(14, 0.7 * h); g.lineTo(9, 0.7 * h); g.fill();
      g.fillRect(3, 0.33 * h, 3, 0.12 * h); g.fillRect(9, 0.55 * h, 3, 0.12 * h);
      g.restore();
    }
  }, { srgb: false });
  // sidewall lettering (bump), u around the wheel
  TEX.sidewall = canvasTex(2048, 64, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    g.font = 'bold 34px Arial'; g.fillStyle = '#d0d0d0'; g.textBaseline = 'middle';
    const t = ['205/50 R17 89W', 'RADIAL TUBELESS', 'M+S', '205/50 R17 89W', 'DOT 2004', 'OUTSIDE'];
    for (let i = 0; i < t.length; i++) g.fillText(t[i], (i / t.length) * w + 20, h * 0.5);
  }, { srgb: false });
  // radiator / condenser core
  TEX.radiator = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = '#6d7379'; g.fillRect(x, 0, 5, h); }
    g.strokeStyle = '#c3c8cc'; g.lineWidth = 1;
    for (let y = 0; y < h; y += 4) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 2); g.stroke(); }
  });
  TEX.mesh = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#3a3a3a'; g.lineWidth = 7;
    for (let i = -w; i < w * 2; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke(); }
  });
  TEX.belt = canvasTex(64, 32, (g, w, h) => {
    g.fillStyle = '#151515'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2b2b2b'; g.fillRect(0, 0, w * 0.45, h);
  });
  TEX.ribbed = canvasTex(32, 64, (g, w, h) => {
    g.fillStyle = '#121212'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#262626'; for (let y = 0; y < h; y += 10) g.fillRect(0, y, w, 4);
  });
  TEX.floor = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#5b5f64'; g.fillRect(0, 0, w, h); noise(g, w, h, 14);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3;
    for (let i = 0; i <= w; i += w / 4) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  }, { repeat: [10, 10] });
  TEX.carpet = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#26272a'; g.fillRect(0, 0, w, h); noise(g, w, h, 30); }, { repeat: [6, 6] });
  TEX.fabric = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2c2d30'; g.fillRect(0, 0, w, h); noise(g, w, h, 22);
    g.fillStyle = 'rgba(255,255,255,0.03)'; for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
  }, { repeat: [3, 3] });
  TEX.tread.wrapT = THREE.ClampToEdgeWrapping;
  TEX.sidewall.wrapT = THREE.ClampToEdgeWrapping;
}
export function plateTex(text, yellow) {
  return canvasTex(520, 112, (g, w, h) => {
    g.fillStyle = yellow ? '#f6c90e' : '#f4f4f0'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d3a8a'; g.fillRect(0, 0, 44, h);
    g.fillStyle = '#f6c90e'; g.font = 'bold 18px Arial'; g.textAlign = 'center'; g.fillText('UK', 22, h - 16);
    g.fillStyle = '#111'; g.font = 'bold 78px "Arial Narrow", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2 + 20, h / 2 + 4);
  }, { srgb: true });
}

// ---------------------------------------------------------------- materials
export const M = {};
const cutMats = [];
function cutVariant(m, capColor = '0.78,0.16,0.10') {
  const c = m.clone();
  c.side = THREE.DoubleSide;
  c.clippingPlanes = [CLIP];
  c.onBeforeCompile = (sh) => {
    sh.uniforms.cutOn = CUT_ON;
    sh.fragmentShader = 'uniform float cutOn;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n if(!gl_FrontFacing && cutOn > 0.5) gl_FragColor = vec4(' + capColor + ',1.0);');
  };
  c.customProgramCacheKey = () => 'cut' + capColor;
  c.userData.cut = true;
  cutMats.push(c);
  return c;
}
export function initMaterials() {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const P = (o) => new THREE.MeshPhysicalMaterial(o);
  // Solid black under a polished clear coat. The paint swatches switch metalness for metallic finishes.
  M.paint = P({ color: 0x0b0d10, metalness: 0, roughness: .55, clearcoat: 1, clearcoatRoughness: .025, side: THREE.DoubleSide });
  M.paintInner = S({ color: 0x0d0e10, metalness: 0.3, roughness: 0.55, side: THREE.DoubleSide });
  M.trim = S({ color: 0x0e0f10, metalness: 0.1, roughness: 0.55, side: THREE.DoubleSide });
  M.trimGloss = P({ color: 0x050505, metalness: 0.2, roughness: 0.12, clearcoat: 0.6 });
  M.texturedBlack = S({ color: 0x161718, metalness: 0, roughness: 0.85, side: THREE.DoubleSide });
  M.chrome = S({ color: 0xe8ecef, metalness: 1, roughness: 0.06 });
  M.satin = S({ color: 0xb9bec4, metalness: 0.9, roughness: 0.28 });
  M.glass = P({ color: 0x1a2a30, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.44, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6 });
  M.glassTint = P({ color: 0x07090a, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6 });
  M.lens = P({ color: 0xffffff, metalness: 0, roughness: 0.0, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2 });
  M.reflector = S({ color: 0xd9dde2, metalness: 1, roughness: 0.15 });
  M.lampOff = S({ color: 0xf2f2ee, emissive: 0xfff3dc, emissiveIntensity: 0, roughness: 0.2 });
  M.redLens = P({ color: 0x8a0d0d, metalness: 0, roughness: 0.08, transparent: true, opacity: 0.85, emissive: 0xff1a10, emissiveIntensity: 0.0 });
  M.redLensDark = P({ color: 0x3a0606, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.9, emissive: 0xff2010, emissiveIntensity: 0.0 });
  M.amberLens = P({ color: 0xc07818, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.7, emissive: 0xff9a10, emissiveIntensity: 0 });
  M.clearLens = P({ color: 0xdfe4e8, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.5, emissive: 0xffffff, emissiveIntensity: 0 });
  M.rubber = S({ color: 0x141414, metalness: 0, roughness: 0.92 });
  M.tyre = S({ color: 0x161616, metalness: 0, roughness: 0.88 });
  M.alloy = S({ color: 0xc5c9cf, metalness: 0.76, roughness: 0.25 });
  M.alloyDark = S({ color: 0x5e6268, metalness: 0.9, roughness: 0.35 });
  M.alu = S({ color: 0xa9adb1, metalness: 0.75, roughness: 0.48 });
  M.aluDark = S({ color: 0x7d8186, metalness: 0.75, roughness: 0.52 });
  M.iron = S({ color: 0x4c4e51, metalness: 0.7, roughness: 0.62 });
  M.steel = S({ color: 0xc9ccd0, metalness: 0.95, roughness: 0.22 });
  M.steelDark = S({ color: 0x6b6e72, metalness: 0.85, roughness: 0.4 });
  M.zinc = S({ color: 0x9a9c8f, metalness: 0.8, roughness: 0.45 });
  M.brass = S({ color: 0xb58d3d, metalness: 0.9, roughness: 0.3 });
  M.copper = S({ color: 0xb06a3b, metalness: 0.9, roughness: 0.35 });
  M.plastic = S({ color: 0x1b1c1e, metalness: 0.05, roughness: 0.5 });
  M.plasticGrey = S({ color: 0x3c3f43, metalness: 0.05, roughness: 0.55 });
  M.plasticLight = S({ color: 0x8c9096, metalness: 0.05, roughness: 0.55 });
  M.plasticWhite = S({ color: 0xd9d6cc, metalness: 0, roughness: 0.45, transparent: true, opacity: 0.88 });
  M.yellow = S({ color: 0xe8b80c, metalness: 0, roughness: 0.4 });
  M.blue = S({ color: 0x2456a8, metalness: 0.1, roughness: 0.45 });
  M.red = S({ color: 0xa01818, metalness: 0.1, roughness: 0.45 });
  M.green = S({ color: 0x2e7a3a, metalness: 0.1, roughness: 0.45 });
  M.orange = S({ color: 0xd06a10, metalness: 0.1, roughness: 0.45 });
  M.hose = S({ color: 0x151617, metalness: 0, roughness: 0.75 });
  M.wire = S({ color: 0x0f0f10, metalness: 0, roughness: 0.6 });
  M.belt = S({ color: 0xffffff, map: TEX.belt, metalness: 0, roughness: 0.8 });
  M.ribbed = S({ color: 0xffffff, map: TEX.ribbed, metalness: 0, roughness: 0.8 });
  M.radiator = S({ color: 0xffffff, map: TEX.radiator, metalness: 0.6, roughness: 0.5 });
  M.condenser = S({ color: 0x8a8f95, map: TEX.radiator, metalness: 0.7, roughness: 0.45 });
  M.grilleMesh = S({ color: 0xffffff, map: TEX.mesh, metalness: 0.2, roughness: 0.6, side: THREE.DoubleSide });
  M.disc = S({ color: 0x8f9296, metalness: 0.85, roughness: 0.38 });
  M.discRust = S({ color: 0x6b5446, metalness: 0.6, roughness: 0.7 });
  M.caliper = S({ color: 0x3a3c3f, metalness: 0.6, roughness: 0.55 });
  M.exhaust = S({ color: 0x8c8780, metalness: 0.85, roughness: 0.45 });
  M.exhaustHot = S({ color: 0x6e5a4d, metalness: 0.8, roughness: 0.5 });
  M.heatShield = S({ color: 0xbfc2c4, metalness: 0.9, roughness: 0.35 });
  M.underseal = S({ color: 0x262729, metalness: 0.1, roughness: 0.85, side: THREE.DoubleSide });
  M.subframe = S({ color: 0x232426, metalness: 0.5, roughness: 0.55 });
  M.spring = S({ color: 0x1d1e20, metalness: 0.6, roughness: 0.4 });
  M.carpet = S({ color: 0xffffff, map: TEX.carpet, metalness: 0, roughness: 1, side: THREE.DoubleSide });
  M.fabric = S({ color: 0xffffff, map: TEX.fabric, metalness: 0, roughness: 0.95 });
  M.leather = S({ color: 0x232426, metalness: 0, roughness: 0.62 });
  M.dash = S({ color: 0x1f2022, metalness: 0, roughness: 0.75, side: THREE.DoubleSide });
  M.dashLight = S({ color: 0x55585c, metalness: 0.1, roughness: 0.7, side: THREE.DoubleSide });
  M.headliner = S({ color: 0x8d8a83, metalness: 0, roughness: 0.95, side: THREE.DoubleSide });
  M.aluTrim = S({ color: 0x9a9ea3, metalness: 0.85, roughness: 0.42, envMapIntensity: 0.5 });
  M.screen = S({ color: 0x050607, metalness: 0.2, roughness: 0.15, emissive: 0x0d2c3a, emissiveIntensity: 0.6 });
  M.oil = P({ color: 0x8a5a10, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.75 });
  M.coolant = P({ color: 0x2d7ad6, metalness: 0, roughness: 0.15, transparent: true, opacity: 0.65 });
  M.brakeFluid = P({ color: 0xc8a33a, metalness: 0, roughness: 0.15, transparent: true, opacity: 0.6 });
  M.battery = S({ color: 0x202224, metalness: 0.05, roughness: 0.55 });
  M.cardboard = S({ color: 0xc9b98a, metalness: 0, roughness: 0.9 });
  M.filter = S({ color: 0xe9dfb8, metalness: 0, roughness: 0.95 });
  M.liftPaint = S({ color: 0x1f5fae, metalness: 0.35, roughness: 0.5 });
  M.liftPad = S({ color: 0x1a1a1a, metalness: 0, roughness: 0.9 });
  M.floor = S({ color: 0xffffff, map: TEX.floor, metalness: 0.1, roughness: 0.42 });
  M.hl = S({ color: 0x000000, emissive: 0x2f7dff, emissiveIntensity: 0.0, transparent: true, opacity: 0.0 });
  M.ghost = S({ color: 0x9fb4cc, metalness: 0.2, roughness: 0.4, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });

  M.oil.clippingPlanes = [CLIP];
  // cut variants used by the cutaway view (engine and gearbox casings)
  for (const k of ['alu', 'aluDark', 'iron', 'plastic', 'plasticGrey', 'steelDark', 'rubber', 'exhaust', 'exhaustHot', 'heatShield', 'hose', 'zinc']) M[k + 'Cut'] = cutVariant(M[k]);
}
export function cutMaterials() { return cutMats; }

// ---------------------------------------------------------------- geometry builders
// All add a mesh to `parent` and return it. Axis is 'x', 'y' or 'z' for round things.
function orient(geo, axis) {
  if (axis === 'x') geo.rotateZ(-Math.PI / 2);
  else if (axis === 'z') geo.rotateX(Math.PI / 2);
  return geo;
}
export function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}
export function box(p, mat, w, h, d, x, y, z, rx, ry, rz) { return addMesh(p, new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz); }
export function rbox(p, mat, w, h, d, r, x, y, z, rx, ry, rz) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  return addMesh(p, new RoundedBoxGeometry(w, h, d, Math.max(w,h,d) > 0.2 && r > 0.008 ? 2 : 1, r), mat, x, y, z, rx, ry, rz);
}
export function cyl(p, mat, r1, r2, h, axis, x, y, z, seg = 24, open = false, rx, ry, rz) {
  return addMesh(p, orient(new THREE.CylinderGeometry(r1, r2, h, seg, 1, open), axis), mat, x, y, z, rx, ry, rz);
}
export function sph(p, mat, r, x, y, z, seg = 16) { return addMesh(p, new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.6 | 0)), mat, x, y, z); }
export function torus(p, mat, R, r, axis, x, y, z, seg = 32, rseg = 10, arc = Math.PI * 2, rx, ry, rz) {
  const g = new THREE.TorusGeometry(R, r, rseg, seg, arc);
  if (axis === 'x') g.rotateY(Math.PI / 2); else if (axis === 'y') g.rotateX(Math.PI / 2);
  return addMesh(p, g, mat, x, y, z, rx, ry, rz);
}
// lathe: profile is [[radius, height], ...] revolved around `axis`
// A profile that encloses a solid (starts and ends on the axis, or closes on itself) is always turned the right way out;
// an open one must run upwards along an outer face and downwards along an inner one.
export function lathe(p, mat, prof, axis, x, y, z, seg = 32, rx, ry, rz) {
  const a = prof[0], b = prof[prof.length - 1];
  if ((a[0] < 1e-3 && b[0] < 1e-3) || (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6)) {
    let vol = 0; for (let i = 1; i < prof.length; i++) { const [r0, h0] = prof[i - 1], [r1, h1] = prof[i]; vol += (h1 - h0) * (r0 * r0 + r0 * r1 + r1 * r1); }
    if (vol < 0) prof = prof.slice().reverse();
  }
  const g = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(Math.max(r, 1e-4), h)), seg);
  return addMesh(p, orient(g, axis), mat, x, y, z, rx, ry, rz);
}
// ring solid (closed annulus) of given inner/outer radius and length
export function ring(p, mat, rIn, rOut, len, axis, x, y, z, seg = 32) {
  const h = len / 2;
  return lathe(p, mat, [[rIn, -h], [rOut, -h], [rOut, h], [rIn, h], [rIn, -h]], axis, x, y, z, seg);
}
// tube along points (array of [x,y,z])
export function tube(p, mat, pts, r, seg = 48, rseg = 10, closed = false, tension = 0.5) {
  const c = new THREE.CatmullRomCurve3(pts.map((q) => V(q[0], q[1], q[2])), closed, 'catmullrom', tension);
  return addMesh(p, new THREE.TubeGeometry(c, seg, r, rseg, closed), mat);
}
export function shape(pts, holes = []) {
  const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([a, b]) => new THREE.Vector2(a, b))));
  return s;
}
export function circlePts(cx, cy, r, n = 24, a0 = 0, a1 = Math.PI * 2, rev = false) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * (i / n) * (rev ? -1 : 1); out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}
// extrude a 2D shape (drawn in the plane perpendicular to `axis`) by depth, centred
// plane mapping: axis 'z' -> shape (x,y); axis 'x' -> shape (z,y) seen from +x; axis 'y' -> shape (x,-z)
export function extrude(p, mat, shp, depth, axis, x, y, z, bevel = 0, rx, ry, rz, curveSegments = 12) {
  const g = new THREE.ExtrudeGeometry(shp, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments });
  g.translate(0, 0, -depth / 2);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  else if (axis === 'y') g.rotateX(-Math.PI / 2);
  return addMesh(p, g, mat, x, y, z, rx, ry, rz);
}
// helical coil spring along +y from 0 to len
export function coilGeo(R, r, len, turns, seg = 200, closedEnds = true) {
  const pts = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    let h = t * len;
    if (closedEnds) { const e = 0.8 / turns; if (t < e) h = t * len * 0.45; else if (t > 1 - e) h = len - (1 - t) * len * 0.45; else h = lerp(e * len * 0.45, len - e * len * 0.45, (t - e) / (1 - 2 * e)); }
    const a = t * turns * Math.PI * 2;
    pts.push(V(Math.cos(a) * R, h, Math.sin(a) * R));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 8, false);
}
// hex bolt head + washer, axis direction
export function bolt(p, mat, r, len, axis, x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const h = new THREE.CylinderGeometry(r * 1.6, r * 1.6, len, 6); const w = new THREE.CylinderGeometry(r * 2, r * 2, len * 0.25, 14);
  w.translate(0, -len * 0.6, 0);
  orient(h, axis); orient(w, axis);
  g.add(new THREE.Mesh(h, mat)); g.add(new THREE.Mesh(w, mat));
  p.add(g); return g;
}
// gear: spur gear disc with n teeth
export function gearGeo(r, width, n, toothH = null) {
  toothH = toothH || Math.max(0.0025, (2 * Math.PI * r / n) * 0.45);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, da = (Math.PI * 2) / n;
    for (const [f, rr] of [[0, r - toothH * 0.4], [0.18, r - toothH * 0.4], [0.32, r + toothH * 0.6], [0.58, r + toothH * 0.6], [0.72, r - toothH * 0.4]]) {
      const aa = a + f * da; pts.push(new THREE.Vector2(Math.cos(aa) * rr, Math.sin(aa) * rr));
    }
  }
  const s = new THREE.Shape(pts);
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false, curveSegments: 2 });
  g.translate(0, 0, -width / 2);
  return g;
}
// curve sampling helper: monotone cubic interpolation through [[x,y],...] sorted by x
export function mono(points) {
  const n = points.length, xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0] + m[0] * (x - xs[0]) * 0;
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

// ---------------------------------------------------------------- baking (merge static meshes per material)
export function bake(root, { shadows = true } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const victims = [];
  const walk = (o) => {
    for (const c of o.children) {
      if (c.userData.dyn || (c.userData.part && c !== root) || c.userData.keep) continue;
      if (c.isMesh && !c.isInstancedMesh) {
        let g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        const mtx = new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld);
        g.applyMatrix4(mtx);
        // a mirrored group turns its triangles inside out, so put them back
        if (mtx.determinant() < 0) for (const at of Object.values(g.attributes)) for (let i = 0; i < at.count; i += 3) for (let k = 0; k < at.itemSize; k++) { const u = (i + 1) * at.itemSize + k, w = u + at.itemSize, t = at.array[u]; at.array[u] = at.array[w]; at.array[w] = t; }
        g.morphAttributes = {};
        const key = c.material.uuid;
        if (!buckets.has(key)) buckets.set(key, { mat: c.material, geos: [] });
        buckets.get(key).geos.push(g);
        victims.push(c);
      }
      walk(c);
    }
  };
  walk(root);
  for (const v of victims) v.parent.remove(v);
  // drop now-empty plain groups
  const prune = (o) => { for (const c of [...o.children]) { if (c.userData.dyn || c.userData.part || c.userData.keep) continue; prune(c); if (!c.isMesh && c.children.length === 0 && c.type === 'Group') o.remove(c); } };
  prune(root);
  for (const { mat, geos } of buckets.values()) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = shadows && !mat.transparent; m.receiveShadow = false;
    root.add(m);
  }
}
// bake every registered part
export function bakeAll() { for (const p of PARTS.values()) bake(p); }

// Blue enamel and bright type on the iron-mark bar, used on grille and hub caps.
export function enamelBar(){
  if(!M.enamelBar)M.enamelBar=new THREE.MeshStandardMaterial({
    metalness:.16,roughness:.26,map:canvasTex(512,120,(g,w,h)=>{
      g.fillStyle='#123568';g.fillRect(0,0,w,h);g.strokeStyle='#c9d0d8';g.lineWidth=8;g.strokeRect(4,4,w-8,h-8);
      g.textAlign='center';g.textBaseline='middle';g.font='bold 87px Georgia,serif';g.fillStyle='white';
      [...'VOLVO'].forEach((c,i)=>g.fillText(c,78+89*i,65));
    })});
  return M.enamelBar;
}
