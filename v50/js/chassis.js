// Chassis: wheels and tyres, brakes, front and rear suspension, steering, the body-in-white structure that
// sits under the exterior skin, underbody parts and the fuel system.
// Car frame: +X forward, +Y up, +Z = car's right (RHD driver side), origin mid-wheelbase on the ground.
import {
  THREE, V, D2R, lerp, clamp, part, dyn, grp, bake, M, TEX, enamelBar, box, rbox, cyl, sph, lathe, ring, tube, extrude,
  torus, shape, circlePts, coilGeo, bolt, addMesh,
} from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SHAPE } from './body.js';

const PI = Math.PI;
const FX = 1.32, RX = -1.32, WY = 0.3184, WB = 2.64;
const FTZ = 0.7675, RTZ = 0.7655, ET = 0.0525; // wheel centre planes and the rim offset (ET 52.5)
const FHZ = FTZ + ET, RHZ = RTZ + ET; // wheel mounting faces (hub faces)
const SP = (o) => Object.entries(o);
const vv = (a) => (a.isVector3 ? a.clone() : V(a[0], a[1], a[2]));
const YAX = V(0, 1, 0);
const sstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
let T = null; // local materials, made in buildChassis once core materials exist
// Half width of the body skin at (x, y), solved on the body field; 0 beyond the body.
function skinW(x, y) {
  const F = SHAPE.F;
  if (F(x, y, 0) >= 0) return 0;
  let a = 0, b = 1.2;
  for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (F(x, y, m) < 0) a = m; else b = m; }
  return a;
}
// Front of the skin at (y, z): the x where the body field changes sign; null where there is no body.
function skinFront(y, z) {
  const F = SHAPE.F;
  if (F(1.5, y, z) >= 0) return null;
  let a = 1.5, b = 2.5;
  for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (F(m, y, z) < 0) a = m; else b = m; }
  return a;
}
// Pull any vertex of a hidden part that lies ahead of the front skin back to `gap` behind it. Below the
// bumper the skin line at ylo is used (the bumper's lower edge), so undertray edges stay tucked in behind it.
function keepBehind(obj, gap, ylo = 0.25) {
  obj.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  obj.traverse((m) => {
    if (!m.isMesh) return;
    let g = m.geometry, P = g.attributes.position, inv = null;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      if (v.x < 1.6) continue;
      const f = skinFront(Math.max(v.y, ylo), v.z);
      if (f === null || v.x <= f - gap) continue;
      if (!inv) { g = m.geometry = g.clone(); P = g.attributes.position; inv = m.matrixWorld.clone().invert(); }
      v.x = f - gap; v.applyMatrix4(inv); P.setXYZ(i, v.x, v.y, v.z);
    }
    if (inv) { g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere(); }
  });
}
// Pull any vertex of a hidden structural part that lies outside the skin back to `gap` inside it, across the car.
function keepInside(obj, gap) {
  obj.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  obj.traverse((m) => {
    if (!m.isMesh) return;
    let g = m.geometry, P = g.attributes.position, inv = null;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      const w = skinW(v.x, v.y) - gap;
      if (w <= 0 || Math.abs(v.z) <= w) continue;
      if (!inv) { g = m.geometry = g.clone(); P = g.attributes.position; inv = m.matrixWorld.clone().invert(); }
      v.z = Math.sign(v.z) * w; v.applyMatrix4(inv); P.setXYZ(i, v.x, v.y, v.z);
    }
    if (inv) { g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere(); }
  });
}

// ---------------------------------------------------------------- materials
function makeMats() {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const ds = (m) => { const c = m.clone(); c.side = THREE.DoubleSide; return c; };
  const t = {};
  t.tread = M.tyre.clone(); t.tread.bumpMap = TEX.tread; t.tread.bumpScale = 2.4;
  const sw = TEX.sidewall.clone(); sw.flipY = false; sw.repeat.set(-1, 1); sw.needsUpdate = true;
  t.side = M.tyre.clone(); t.side.bumpMap = sw; t.side.bumpScale = 0.55;
  t.paint = S({ color: 0x141517, metalness: 0.45, roughness: 0.42 }); // black painted steel
  t.paintDS = ds(t.paint);
  t.subDS = ds(M.subframe);
  t.ironDS = ds(M.iron);
  t.shieldDS = S({ color: 0x8d9092, metalness: 0.85, roughness: 0.52, side: THREE.DoubleSide }); // dulled aluminium heat shield
  t.zincDS = S({ color: 0x74777a, metalness: 0.65, roughness: 0.55, side: THREE.DoubleSide }); // brake splash shields
  t.hat = S({ color: 0x5f5b57, metalness: 0.55, roughness: 0.62 }); // weathered cast iron of the disc hat
  t.padF = S({ color: 0x2f2a26, metalness: 0.15, roughness: 0.92 });
  t.bump = S({ color: 0xcbb98d, metalness: 0, roughness: 0.85 });
  t.tank = S({ color: 0x1c1d1f, metalness: 0, roughness: 0.6 });
  t.steelWheel = S({ color: 0x1b1c1e, metalness: 0.55, roughness: 0.42 });
  t.pipe = S({ color: 0x8d9686, metalness: 0.8, roughness: 0.38 });
  t.line = S({ color: 0x1d1f21, metalness: 0, roughness: 0.5 });
  t.board = S({ color: 0x5e554b, metalness: 0, roughness: 0.95 });
  t.alu = ds(M.alu);
  t.plasticDS = ds(M.plastic);
  t.liner = S({ color: 0x1b1c1e, metalness: 0, roughness: 0.78, side: THREE.DoubleSide });
  t.tray = S({ color: 0x232527, metalness: 0, roughness: 0.62, side: THREE.DoubleSide }); // black moulded plastic seen from below
  t.green = S({ color: 0x2f6b3c, metalness: 0.1, roughness: 0.5 });
  t.white = S({ color: 0xd8d6cf, metalness: 0, roughness: 0.6 });
  return t;
}

// ---------------------------------------------------------------- geometry helpers
// group whose +Y points along ydir (z roughly along zhint)
export function frameGrp(parent, o, ydir, zhint = V(0, 0, 1)) {
  const y = ydir.clone().normalize();
  let x = new THREE.Vector3().crossVectors(y, zhint);
  if (x.lengthSq() < 1e-8) x = new THREE.Vector3().crossVectors(y, V(1, 0, 0));
  x.normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  const g = new THREE.Group();
  g.position.copy(vv(o));
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  parent.add(g);
  return g;
}
// cylinder from a to b (optional different end radius r2 at b)
export function rod(p, mat, a, b, r, seg = 12, r2) {
  a = vv(a); b = vv(b);
  const d = b.clone().sub(a), L = d.length();
  const g = new THREE.CylinderGeometry(r2 === undefined ? r : r2, r, L, seg);
  g.translate(0, L / 2, 0);
  const m = new THREE.Mesh(g, mat);
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(YAX, d.normalize());
  p.add(m);
  return m;
}
// box beam from a to b, w across, h along the 'up' hint
function beam(p, mat, a, b, w, h, up = V(0, 1, 0), rr = 0) {
  a = vv(a); b = vv(b);
  const d = b.clone().sub(a), L = d.length();
  const f = frameGrp(p, a.clone().add(b).multiplyScalar(0.5), d, up);
  if (rr > 0) rbx(f, mat, w, L, h, rr, 0, 0, 0); else box(f, mat, w, L, h, 0, 0, 0);
  return f;
}
// continuous rectangular tube along a polyline. dims = [w, h] or per point [[w, h], ...]
function sweepGeo(path, dims, up = V(0, 1, 0), caps = true) {
  const P = path.map(vv), n = P.length, pos = [], rings = [];
  for (let i = 0; i < n; i++) {
    const t = (i === 0 ? P[1].clone().sub(P[0]) : i === n - 1 ? P[n - 1].clone().sub(P[n - 2]) : P[i + 1].clone().sub(P[i - 1])).normalize();
    let side = new THREE.Vector3().crossVectors(t, up);
    if (side.lengthSq() < 1e-8) side = new THREE.Vector3().crossVectors(t, V(1, 0, 0));
    side.normalize();
    const u = new THREE.Vector3().crossVectors(side, t).normalize();
    const [w, h] = Array.isArray(dims[0]) ? dims[i] : dims;
    const c = P[i];
    rings.push([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([a, b]) => c.clone().addScaledVector(side, a).addScaledVector(u, b)));
  }
  const quad = (a, b, c, d) => { pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z); };
  for (let i = 0; i < n - 1; i++) {
    const A = rings[i], B = rings[i + 1];
    for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; quad(A[k], B[k], B[k2], A[k2]); }
  }
  if (caps) { const A = rings[0], B = rings[n - 1]; quad(A[0], A[1], A[2], A[3]); quad(B[3], B[2], B[1], B[0]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}
function sweep(p, mat, path, dims, up, caps) { return addMesh(p, sweepGeo(path, dims, up, caps), mat); }
// parametric grid surface; fn(i, j) -> [x, y, z]; skip(i, j) drops a cell
function gridGeo(nu, nv, fn, skip) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = fn(i, j); pos.push(q[0], q[1], q[2]); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (skip && skip(i, j)) continue;
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// vertical strip hanging from a polyline of [x, y, z] points (pressed-steel flange)
function ribbon(p, mat, pts, h, dir = V(0, -1, 0)) {
  const P = pts.map(vv), pos = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], c = b.clone().addScaledVector(dir, h), d = a.clone().addScaledVector(dir, h);
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return addMesh(p, g, mat);
}
// open polyline [[a,b],...] -> closed outline of thickness t (to the left of travel)
function thickPoly(pts, t) {
  const L = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    L.push([pts[i][0] - dy * t, pts[i][1] + dx * t]);
  }
  return [...pts, ...L.reverse()];
}
// convex hull of circles [[x, y, r], ...]
export function hullCircles(circles, seg = 14) {
  const pts = [];
  for (const [x, y, r] of circles) for (let i = 0; i < seg; i++) { const a = (i / seg) * PI * 2; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = pts.length - 1; i >= 0; i--) { const q = pts[i]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  hi.pop(); lo.pop();
  return lo.concat(hi);
}
// corrugated boot profile along h (0..len): collar radius r0 at h=0, r1 at h=len, n folds
function bellowsProf(r0, r1, a0, a1, b0, b1, len, n) {
  const pts = [[r0 * 0.82, 0], [r0, 0.001], [r0, len * 0.09]];
  const h0 = len * 0.12, h1 = len * 0.86;
  for (let i = 0; i <= n * 2; i++) { const t = i / (n * 2), h = lerp(h0, h1, t); pts.push([i % 2 ? lerp(b0, b1, t) : lerp(a0, a1, t), h]); }
  pts.push([r1, len * 0.9], [r1, len - 0.001], [r1 * 0.82, len]);
  return pts;
}
// partial lathe (phi in the lathe convention) around an axis
function latheArc(p, mat, prof, phi0, phiLen, axis, x, y, z, seg = 32) {
  const g = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(Math.max(r, 1e-4), h)), seg, phi0, phiLen);
  if (axis === 'x') g.rotateZ(-PI / 2); else if (axis === 'z') g.rotateX(PI / 2);
  return addMesh(p, g, mat, x, y, z);
}
// a group for one wheel corner whose +Z points outboard (rotated, not mirrored, on the left)
function sideGrp(parent, x, y, z, s) { const g = grp(parent, x, y, z); if (s < 0) g.rotation.y = PI; return g; }
// car-frame angle (from +X in the XY plane) expressed in a sideGrp frame
const sa = (a, s) => (s > 0 ? a : PI - a);
// chamfered box (one-segment rounded box): far cheaper than rbox for small brackets
export function rbx(p, mat, w, h, d, r, x, y, z, rx, ry, rz) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  return addMesh(p, new RoundedBoxGeometry(w, h, d, 1, r), mat, x, y, z, rx, ry, rz);
}
// fasteners the mechanic game works with stay as separate meshes
const fx = (o, name) => { o.userData.keep = true; o.name = name; return o; };
// hex nut
export function nut(p, mat, r, h, axis, x, y, z) { return cyl(p, mat, r, r, h, axis, x, y, z, 6); }
// rubber bush in a steel eye
function bush(p, rIn, rOut, len, axis, x, y, z, eye = M.steelDark) {
  ring(p, eye, rOut, rOut + 0.004, len, axis, x, y, z, 24);
  ring(p, M.rubber, rIn + 0.003, rOut, len * 0.92, axis, x, y, z, 24);
  ring(p, M.steel, rIn, rIn + 0.003, len * 1.08, axis, x, y, z, 14);
}


// ---- pressed panels, castings and mouldings
// closed outline from corners [[a, b, radius], ...], n points round each corner
export function roundPoly(pts, n = 4) {
  const out = [], N = pts.length;
  for (let i = 0; i < N; i++) {
    const [px, py, r = 0] = pts[i], a = pts[(i + N - 1) % N], b = pts[(i + 1) % N];
    let ax = a[0] - px, ay = a[1] - py, bx = b[0] - px, by = b[1] - py;
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by); ax /= la; ay /= la; bx /= lb; by /= lb;
    const half = Math.acos(clamp(ax * bx + ay * by, -1, 1)) / 2;
    const t = Math.min(r / Math.tan(half), la * 0.49, lb * 0.49);
    for (let k = 0; k < n; k++) { // quadratic corner: close to an arc and never overshoots
      const u = n === 1 ? 0.5 : k / (n - 1), w0 = (1 - u) ** 2, w2 = u * u;
      out.push([px + ax * t * w0 + bx * t * w2, py + ay * t * w0 + by * t * w2]);
    }
  }
  return out;
}
// closed outline moved inwards by d (outwards if negative)
export function inset(pts, d) {
  const N = pts.length; let area = 0;
  for (let i = 0; i < N; i++) { const a = pts[i], b = pts[(i + 1) % N]; area += a[0] * b[1] - b[0] * a[1]; }
  const sg = area > 0 ? 1 : -1, out = [];
  for (let i = 0; i < N; i++) {
    let j = i, k = i;
    do j = (j + N - 1) % N; while (j !== i && Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]) < 1e-6);
    do k = (k + 1) % N; while (k !== i && Math.hypot(pts[k][0] - pts[i][0], pts[k][1] - pts[i][1]) < 1e-6);
    let ax = pts[i][0] - pts[j][0], ay = pts[i][1] - pts[j][1], bx = pts[k][0] - pts[i][0], by = pts[k][1] - pts[i][1];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by); ax /= la; ay /= la; bx /= lb; by /= lb;
    let nx = -(ay + by), ny = ax + bx; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const c = Math.max(0.5, -ay * nx + ax * ny);
    out.push([pts[i][0] + sg * nx * d / c, pts[i][1] + sg * ny * d / c]);
  }
  return out;
}
// skin joining rings of equal point count. `hard` splits the shading between bands (pressed edges)
export function loftGeo(rings, closed = true, hard = false) {
  const n = rings[0].length, m = closed ? n : n - 1, pos = [], idx = [];
  const put = (q) => { pos.push(q[0], q[1], q[2]); };
  const band = (a0, b0) => { for (let i = 0; i < m; i++) { const j = (i + 1) % n; idx.push(a0 + i, a0 + j, b0 + j, a0 + i, b0 + j, b0 + i); } };
  if (hard) for (let k = 0; k < rings.length - 1; k++) { const o = pos.length / 3; rings[k].forEach(put); rings[k + 1].forEach(put); band(o, o + n); }
  else { rings.forEach((r) => r.forEach(put)); for (let k = 0; k < rings.length - 1; k++) band(k * n, (k + 1) * n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
export const loft = (p, mat, rings, closed = true, hard = false) => { const g = loftGeo(rings, closed, hard); return addMesh(p, closed && mat.side !== THREE.DoubleSide ? outward(g) : g, mat); };
// make a closed skin face outwards whichever way its rings were wound
export function outward(g) {
  const P = g.attributes.position.array, I = g.index.array; let v = 0;
  const ox = P[0], oy = P[1], oz = P[2];
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ax = P[a] - ox, ay = P[a + 1] - oy, az = P[a + 2] - oz, bx = P[b] - ox, by = P[b + 1] - oy, bz = P[b + 2] - oz, cx = P[c] - ox, cy = P[c + 1] - oy, cz = P[c + 2] - oz;
    v += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  if (v < 0) { for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } g.computeVertexNormals(); }
  return g;
}
// lathe profile along z for either side of the car, keeping it the right way out
export const zprof = (prof, s) => (s > 0 ? prof : prof.map(([r, z]) => [r, -z]).reverse());
// outlines below are [x, z] in plan; `lift` makes a ring of them at height y
export const lift = (pts, y) => pts.map(([x, z]) => [x, y, z]);
// extra points along long edges so a sheet can follow a curve
const densify = (pts, step) => pts.flatMap((a, i) => { const b = pts[(i + 1) % pts.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n }, (_, k) => [lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]); });
// flat sheet at height y with holes, seen from both sides (use a double-sided material)
function sheetY(p, mat, out, holes, y) {
  const f = ([x, z]) => [x, -z];
  const g = new THREE.ShapeGeometry(shape(out.map(f), holes.map((h) => h.map(f))), 4);
  g.rotateX(-PI / 2);
  return addMesh(p, g, mat, 0, y, 0);
}
// the same with the height given per point, for gently sloping pressings
function sheetF(p, mat, out, holes, yf) {
  const m = sheetY(p, mat, out, holes, 0), P = m.geometry.attributes.position;
  for (let i = 0; i < P.count; i++) P.setY(i, yf(P.getX(i), P.getZ(i)));
  m.geometry.computeVertexNormals(); return m;
}
// box pressing with rounded edges between two heights (numbers or functions of x and z)
export function pressing(p, mat, out, y0, y1, r = 0.005, holes = []) {
  const f = (y) => (typeof y === 'function' ? y : () => y), a = f(y0), b = f(y1), at = (pts, y, d) => pts.map(([x, z]) => [x, y(x, z) + d, z]), i1 = inset(out, r * 0.3), i2 = inset(out, r);
  loft(p, mat, [at(i2, a, 0), at(i1, a, r * 0.3), at(out, a, r), at(out, b, -r), at(i1, b, -r * 0.3), at(i2, b, 0)], true);
  sheetF(p, mat, i2, holes, a); sheetF(p, mat, i2, holes, b);
  for (const h of holes) loft(p, mat, [at(h, a, 0), at(h, b, 0)], true);
}
// pressed island on a panel: sloping wall from the outline at y0 to a flat face at y1
function padY(p, mat, out, y0, y1, d = 0.004, holes = []) {
  const top = inset(out, d);
  loft(p, mat, [lift(out, y0), lift(top, y1)], true);
  sheetY(p, mat, top, holes, y1);
}
// cast or forged limb: a rounded section swept along a smooth curve. st = [[x, y, z, half height along `up`, half width], ...]
export function limbGeo(st, up = V(0, 1, 0), seg = 10, rs = 10, sq = 0.8, cap = true) {
  const c = new THREE.CatmullRomCurve3(st.map((q) => V(q[0], q[1], q[2])), false, 'centripetal'), n = st.length - 1, rings = [];
  const ringAt = (P, T, ra, rb) => {
    const side = new THREE.Vector3().crossVectors(T, up); if (side.lengthSq() < 1e-6) side.crossVectors(T, V(1, 0, 0)); side.normalize();
    const u = new THREE.Vector3().crossVectors(side, T).normalize(), out = [];
    for (let k = 0; k < rs; k++) {
      const a = (k / rs) * PI * 2, cs = Math.cos(a), sn = Math.sin(a), x = Math.sign(cs) * Math.abs(cs) ** sq * rb, y = Math.sign(sn) * Math.abs(sn) ** sq * ra;
      out.push([P.x + side.x * x + u.x * y, P.y + side.y * x + u.y * y, P.z + side.z * x + u.z * y]);
    }
    return out;
  };
  const dome = (P, T, ra, rb, dir) => { const d = Math.min(ra, rb); return [[0.02, 0.5], [0.62, 0.36]].map(([k, o]) => ringAt(P.clone().addScaledVector(T, dir * d * o), T, ra * k, rb * k)); };
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * n, k = Math.min(n - 1, Math.floor(t)), f = t - k, P = c.getPoint(i / seg), T = c.getTangent(i / seg);
    const ra = lerp(st[k][3], st[k + 1][3], f), rb = lerp(st[k][4], st[k + 1][4], f);
    if (cap && i === 0) rings.push(...dome(P, T, ra, rb, -1));
    rings.push(ringAt(P, T, ra, rb));
    if (cap && i === seg) rings.push(...dome(P, T, ra, rb, 1).reverse());
  }
  return outward(loftGeo(rings, true));
}
export const limb = (p, mat, st, up, seg, rs, sq, cap) => addMesh(p, limbGeo(st, up, seg, rs, sq, cap), mat);
// closed section [[radius, z], ...] swept about the local z axis from a0 to a1, with flat ends (caliper and carrier parts)
function arcSolid(p, mat, prof, a0, a1, seg = 7) {
  const row = ([r, z]) => Array.from({ length: seg + 1 }, (_, i) => { const a = lerp(a0, a1, i / seg); return [r * Math.cos(a), r * Math.sin(a), z]; });
  const g = loftGeo([...prof, prof[0]].map(row), false, true), pos = Array.from(g.attributes.position.array), idx = Array.from(g.index.array);
  const tri = THREE.ShapeUtils.triangulateShape(prof.map(([r, z]) => new THREE.Vector2(r, z)), []);
  let area = 0; prof.forEach(([r, z], i) => { const [r1, z1] = prof[(i + 1) % prof.length]; area += r * z1 - r1 * z; });
  for (const end of [0, 1]) {
    const o = pos.length / 3, a = end ? a1 : a0;
    for (const [r, z] of prof) pos.push(r * Math.cos(a), r * Math.sin(a), z);
    for (const t of tri) { const cross = (prof[t[1]][0] - prof[t[0]][0]) * (prof[t[2]][1] - prof[t[0]][1]) - (prof[t[1]][1] - prof[t[0]][1]) * (prof[t[2]][0] - prof[t[0]][0]); const f = (cross > 0) === (area > 0) ? t : [t[0], t[2], t[1]]; idx.push(o + f[0], o + f[end ? 2 : 1], o + f[end ? 1 : 2]); }
  }
  const h = new THREE.BufferGeometry();
  h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); h.setIndex(idx);
  h.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); h.computeVertexNormals();
  return addMesh(p, outward(h), mat);
}
// pipe or cable through corner points, bent with radius R; cheap on long straight runs. rs = sides
export function pipeGeo(pts, r, R = 0.025, rs = 6) {
  const P = pts.map(vv), c = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1].clone().sub(P[i]), b = P[i + 1].clone().sub(P[i]), la = a.length(), lb = b.length(); a.divideScalar(la); b.divideScalar(lb);
    const ang = Math.acos(clamp(-a.dot(b), -1, 1)); if (ang < 0.06) { c.push(P[i]); continue; }
    const t = Math.min(R * Math.tan(ang / 2) * 1.15, la * 0.48, lb * 0.48), n = Math.max(2, Math.ceil(ang / 0.42));
    for (let k = 0; k <= n; k++) { const u = k / n; c.push(P[i].clone().addScaledVector(a, t * (1 - u) ** 2).addScaledVector(b, t * u * u)); }
  }
  c.push(P[P.length - 1]);
  const pos = [], idx = [], N = new THREE.Vector3(), B = new THREE.Vector3(), T0 = new THREE.Vector3(), q = new THREE.Quaternion();
  c.forEach((pt, i) => {
    const T = (i === 0 ? c[1].clone().sub(c[0]) : i === c.length - 1 ? c[i].clone().sub(c[i - 1]) : c[i + 1].clone().sub(pt).normalize().add(pt.clone().sub(c[i - 1]).normalize())).normalize();
    if (!i) { N.set(0, 1, 0); if (Math.abs(T.y) > 0.9) N.set(1, 0, 0); N.addScaledVector(T, -T.dot(N)).normalize(); } else { N.applyQuaternion(q.setFromUnitVectors(T0, T)); N.addScaledVector(T, -T.dot(N)).normalize(); }
    T0.copy(T); B.crossVectors(T, N);
    for (let k = 0; k < rs; k++) { const a = (k / rs) * PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r; pos.push(pt.x + N.x * x + B.x * y, pt.y + N.y * x + B.y * y, pt.z + N.z * x + B.z * y); }
    if (i) for (let k = 0; k < rs; k++) { const j = (k + 1) % rs, o = i * rs; idx.push(o - rs + k, o - rs + j, o + j, o - rs + k, o + j, o + k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
export const pipe = (p, mat, pts, r, R, rs) => addMesh(p, pipeGeo(pts, r, R, rs), mat);
// flanged hex nut or bolt head on a surface; `dir` points away from the surface
const HEX = [];
function hexGeo() { // unit flange bolt head: sloping flange under a hexagon, no hidden faces (32 triangles)
  const pos = [], R = (n, r, y) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * PI * 2) * r, y, Math.sin(i / n * PI * 2) * r]);
  const side = (a, b) => a.forEach((_, i) => { const j = (i + 1) % a.length; pos.push(...a[i], ...b[i], ...b[j], ...a[i], ...b[j], ...a[j]); });
  const a = R(8, 1.5, 0), b = R(8, 1.05, 0.30), c = R(6, 1.02, 0.12), d = R(6, 0.98, 1); side(a, b); side(c, d);
  for (let i = 1; i < 5; i++) pos.push(...d[0], ...d[i + 1], ...d[i]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals(); return g;
}
export function hexAt(p, mat, at, dir, r = 0.009, h = 0.009, stud = 0) {
  const g = frameGrp(p, at, vv(dir)); HEX[0] ||= hexGeo();
  const m = addMesh(g, HEX[0], mat); m.scale.set(r, h * 1.1, r);
  if (stud) cyl(g, M.steel, r * 0.55, r * 0.55, stud, 'y', 0, h * 1.1 + stud / 2, 0, 7);
  return g;
}
const rectP = (x0, x1, z0, z1, r = 0.006, n = 3) => roundPoly([[x0, z0, r], [x1, z0, r], [x1, z1, r], [x0, z1, r]], n);
// flanged screw or push fixing seen from below
function fixing(p, x, y, z, r = 0.009, mat = M.steelDark) {
  cyl(p, mat, r, r, 0.003, 'y', x, y, z, 12); cyl(p, mat, r * 0.52, r * 0.58, 0.004, 'y', x, y - 0.0032, z, 6);
}

// ---------------------------------------------------------------- templates (built once, cloned per corner)
const RIM = [
  [0.2125, -0.0990], [0.2200, -0.0950], [0.2185, -0.0890], [0.2045, -0.0830], [0.1990, -0.0520], [0.1990, -0.0160], [0.1810, 0.0030], [0.1810, 0.0380],
  [0.2045, 0.0830], [0.2185, 0.0890], [0.2200, 0.0950], [0.2125, 0.0995],
  [0.1960, 0.0985], [0.1905, 0.0900], [0.1935, 0.0700], [0.1945, 0.0560], [0.1760, 0.0390], [0.1760, 0.0040],
  [0.1940, -0.0150], [0.1940, -0.0560], [0.1985, -0.0800], [0.2060, -0.0960], [0.2125, -0.0990],
];
// 17 x 7J alloy with a 205/50 R17 tyre. Local frame: origin on the wheel centre plane, +Z outboard.
function wheelTemplate() {
  const g = new THREE.Group();
  lathe(g, T.tread, [[0.3122, -0.0815], [0.3148, -0.067], [0.316, -0.030], [0.316, 0.030], [0.3148, 0.067], [0.3122, 0.0815]].map(([r,h])=>[r+.0024,h]), 'z', 0, 0, 0, 112);
  // outer sidewall with its fine moulded rings, plainer inner sidewall
  lathe(g, T.side, [[.3146,.0815],[.311,.0875],[.303,.094],[.2925,.0990],[.2910,.1002],[.2895,.0998],[.271,.1025],[.2475,.1019],[.2460,.1030],[.2445,.1018],[.2405,.1012],[.2390,.1024],[.2375,.1014],[.231,.102],[.228,.097],[.218,.09]], 'z', 0, 0, 0, 84);
  lathe(g, M.tyre, [[.218,-.09],[.231,-.102],[.271,-.1025],[.288,-.1],[.303,-.094],[.3146,-.0815]], 'z', 0, 0, 0, 48);
  // The bead seats move 12.7 mm radially and 6.35 mm outwards on each side.
  const profile=RIM.map(([r,z])=>[r+.0127,z*(7/6.5)]);
  lathe(g, M.alloy,profile,'z',0,0,0,64);
  torus(g,M.satin,.222,.0016,'z',0,0,.106,64,4);
  // mounting pad with the centre bore and five recessed bolt holes on 108 mm PCD
  const holes = [circlePts(0, 0, 0.0318, 28)], boltA = [];
  for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2 + PI / 2; boltA.push(a); holes.push(circlePts(Math.cos(a) * 0.054, Math.sin(a) * 0.054, 0.011, 12)); }
  extrude(g, M.alloy, shape(circlePts(0, 0, 0.0745, 40), holes), 0.027, 'z', 0, 0, ET + 0.0135);
  for (const a of boltA) {
    const x = Math.cos(a) * 0.054, y = Math.sin(a) * 0.054;
    fx(nut(g, M.steel, 0.0108, 0.011, 'z', x, y, ET + 0.0215), 'fx_wheelnut');
    cyl(g, M.steel, 0.0095, 0.0105, 0.004, 'z', x, y, ET + 0.0145, 10);
  }
  // Cast spokes. The centre is dished and each broad spoke sweeps
  // up to a flared fillet where it joins the rolled lip.
  const sp=[];
  for (const a of boltA) {
    const stations=[[.046,.018,.078],[.056,.024,.079],[.065,.031,.08],[.074,.034,.084],
      [.088,.035,.090],[.109,.034,.096],[.139,.033,.101],[.165,.034,.103],
      [.18,.036,.104],[.19,.038,.104],[.198,.043,.103],[.205,.048,.102],[.209,.049,.100]];
    const positions=[],indices=[];
    // Each ring runs across the crowned face and returns along the back.
    const profile=[[-1,-.008],[-.989,-.005],[-.94,-.002],[-.87,-.001],[-.7,-.0004],[0,.001],
      [.7,-.0004],[.87,-.001],[.94,-.002],[.989,-.005],[1,-.008],[.99,-.022],[.90,-.027],
      [.63,-.028],[-.63,-.028],[-.9,-.027],[-.99,-.022]];
    const N=profile.length;
    stations.forEach(([r,w,h],i)=>{
      profile.forEach(([u,v],j)=>{
        positions.push(r,w*u,h+v);
        const a=i*N+j,b=i*N+(j+1)%N;
        if(i)indices.push(a-N,a,b,b,b-N,a-N);
      });
    });
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setIndex(indices);geo.rotateZ(a+Math.PI/5);geo.computeVertexNormals();sp.push(geo);
  }
  addMesh(g,mergeGeometries(sp),M.alloy);
  for(const a of boltA)torus(g,M.alloyDark,.012,.0022,'z',Math.cos(a)*.054,Math.sin(a)*.054,.079,14,4);
  // Hub cover
  lathe(g, M.alloy, [[0.0335, 0.0765], [0.0330, 0.0832], [0.0286, 0.0872], [0.018, 0.0897], [0.0005, 0.0904]], 'z', 0, 0, 0, 28);
  ring(g, M.alloyDark, 0.0322, 0.0352, 0.003, 'z', 0, 0, 0.0785, 28);
  cyl(g,M.alloyDark,.027,.027,.002,'z',0,0,.09,32);
  torus(g,M.satin,.018,.0028,'z',0,0,.092,28,5);
  addMesh(g,new THREE.PlaneGeometry(.045,.011),enamelBar(),0,0,.095);
  // valve and balance weights
  const va = 90 * D2R;
  rod(g, M.rubber, [Math.cos(va) * 0.208, Math.sin(va) * 0.208, 0.06], [Math.cos(va) * 0.1815, Math.sin(va) * 0.1815, 0.083], 0.0048, 10);
  rod(g, M.plastic, [Math.cos(va) * 0.1815, Math.sin(va) * 0.1815, 0.083], [Math.cos(va) * 0.1795, Math.sin(va) * 0.1795, 0.092], 0.0043, 10);
  for (let i = 0; i < 4; i++) { const a = (200 + i * 4.2) * D2R; box(g, M.zinc, 0.004, 0.0125, 0.018, Math.cos(a) * 0.1915, Math.sin(a) * 0.1915, -0.034, 0, 0, a); }
  bake(g);
  return g;
}
// space-saver spare: narrow 125/80 R16 tyre on a black steel rim
function spareTemplate() {
  const g = new THREE.Group();
  lathe(g, M.tyre, [[0.2985, -0.05], [0.303, -0.025], [0.303, 0.025], [0.2985, 0.05]], 'z', 0, 0, 0, 48);
  const so = [[0.2985, 0.05], [0.2935, 0.0565], [0.282, 0.0612], [0.262, 0.0632], [0.242, 0.0615], [0.226, 0.0575], [0.2125, 0.0525]];
  lathe(g, M.tyre, so, 'z', 0, 0, 0, 48);
  lathe(g, M.tyre, [[0.2125, -0.0525], [0.262, -0.0632], [0.2985, -0.05]], 'z', 0, 0, 0, 40);
  lathe(g, T.steelWheel, [[0.2075, -0.06], [0.212, -0.058], [0.2125, -0.054], [0.205, -0.051], [0.2032, -0.049], [0.2032, -0.036], [0.186, -0.022], [0.186, 0.01], [0.2032, 0.03], [0.2032, 0.049], [0.205, 0.051], [0.2125, 0.054], [0.212, 0.058], [0.2075, 0.06], [0.203, 0.058], [0.199, 0.05], [0.199, 0.032], [0.182, 0.012], [0.182, -0.024], [0.199, -0.036], [0.199, -0.05], [0.203, -0.058], [0.2075, -0.06]], 'z', 0, 0, 0, 40);
  lathe(g, T.steelWheel, [[0.183, 0.012], [0.165, 0.022], [0.12, 0.033], [0.09, 0.04], [0.078, 0.047], [0.076, 0.05]], 'z', 0, 0, 0, 40);
  const bh = [circlePts(0, 0, 0.0318, 24)];
  for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2 + PI / 2; bh.push(circlePts(Math.cos(a) * 0.054, Math.sin(a) * 0.054, 0.0085, 12)); }
  extrude(g, T.steelWheel, shape(circlePts(0, 0, 0.078, 40), bh), 0.004, 'z', 0, 0, 0.049);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * PI * 2; cyl(g, M.plastic, 0.02, 0.02, 0.002, 'z', Math.cos(a) * 0.128, Math.sin(a) * 0.128, 0.0315, 18, false, 0.25 * Math.sin(a), -0.25 * Math.cos(a), 0); }
  bake(g);
  return g;
}
// brake disc in the hub-face frame (z = 0 at the wheel mounting face, +z outboard)
function discTemplate(R, rIn, zc, th, vented, hatR, nVanes) {
  const g = new THREE.Group();
  const z0 = zc - th / 2, z1 = zc + th / 2;
  if (vented) {
    const pt = 0.0075;
    lathe(g, M.disc, [[hatR, z1 - pt], [R - 0.001, z1 - pt], [R, z1 - pt + 0.001], [R, z1 - 0.001], [R - 0.001, z1], [hatR, z1], [hatR, z1 - pt]], 'z', 0, 0, 0, 48);
    lathe(g, M.disc, [[rIn, z0], [R - 0.001, z0], [R, z0 + 0.001], [R, z0 + pt - 0.001], [R - 0.001, z0 + pt], [rIn, z0 + pt], [rIn, z0]], 'z', 0, 0, 0, 48);
    const vg = [], gap = th - 2 * pt, len = R - rIn - 0.004;
    for (let i = 0; i < nVanes; i++) {
      const a = (i / nVanes) * PI * 2, b = new THREE.BoxGeometry(len, 0.0042, gap + 0.001);
      b.translate(rIn + 0.002 + len / 2, 0, zc); b.rotateZ(a); vg.push(b);
    }
    addMesh(g, mergeGeometries(vg), M.discRust);
  } else {
    lathe(g, M.disc, [[rIn, z0], [R - 0.001, z0], [R, z0 + 0.001], [R, z1 - 0.001], [R - 0.001, z1], [hatR, z1], [hatR, z1 - 0.004], [rIn, z1 - 0.004], [rIn, z0]], 'z', 0, 0, 0, 48);
  }
  ring(g, T.hat, hatR - 0.005, hatR, -0.006 - z1, 'z', 0, 0, (z1 - 0.006) / 2, 40);
  const holes = [circlePts(0, 0, 0.0325, 28)];
  for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2 + PI / 2; holes.push(circlePts(Math.cos(a) * 0.054, Math.sin(a) * 0.054, 0.0076, 10)); }
  holes.push(circlePts(Math.cos(PI / 2 + PI / 5) * 0.045, Math.sin(PI / 2 + PI / 5) * 0.045, 0.004, 8));
  extrude(g, T.hat, shape(circlePts(0, 0, hatR, 40), holes), 0.006, 'z', 0, 0, -0.003);
  bake(g);
  return g;
}
// rotating half of the hub and wheel bearing, hub-face frame
function hubTemplate(rear) {
  const g = new THREE.Group();
  const holes = [];
  for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2 + PI / 2; holes.push(circlePts(Math.cos(a) * 0.054, Math.sin(a) * 0.054, 0.0068, 12)); }
  extrude(g, M.steelDark, shape(circlePts(0, 0, 0.066, 40), holes), 0.0065, 'z', 0, 0, -0.0093);
  ring(g, M.steel, 0.024, 0.0314, 0.0145, 'z', 0, 0, 0.0012, 26);
  for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2 + PI / 2; cyl(g, M.steel, 0.0052, 0.0060, 0.0265, 'z', Math.cos(a) * 0.054, Math.sin(a) * 0.054, 0.0110, 7); } // wheel studs, inside the nuts when the wheel is on
  lathe(g, M.steelDark, [[0.035, -0.0125], [0.045, -0.0128], [0.047, -0.018], [0.045, -0.024], [0.035, -0.0245]], 'z', 0, 0, 0, 32);
  cyl(g, M.steelDark, 0.034, 0.034, 0.072, 'z', 0, 0, -0.06, 24);
  ring(g, M.rubber, 0.03, 0.041, 0.004, 'z', 0, 0, -0.097, 32);
  if (rear) lathe(g, M.steel, [[0.024, -0.004], [0.024, 0.004], [0.02, 0.008], [0.008, 0.0095], [0.0005, 0.0098]], 'z', 0, 0, 0, 24);
  else { nut(g, M.steelDark, 0.0165, 0.012, 'z', 0, 0, -0.001); cyl(g, M.steel, 0.0105, 0.0105, 0.018, 'z', 0, 0, 0.0, 16); }
  bake(g);
  return g;
}

// ---------------------------------------------------------------- front corners
// Layout follows the factory pictures: caliper ahead of the axle, steering arm behind it, L-shaped lower arm with its
// front bush level with the ball joint and the big rear bush well behind it. Positions are scaled to the known track.
const F = {
  lbj: [1.333, 0.19, 0.72], top: [1.30, 0.845, 0.56], strut: [1.32, 0.48, 0.64],
  eye: [1.18, 0.345, 0.665], calA: 7 * D2R, earA: [-17 * D2R, 31 * D2R],
  bushF: [1.312, 0.207, 0.402], bushR: [1.050, 0.214, 0.372],
};
function buildFront(root, A, tpl) {
  for (const s of [1, -1]) {
    const sid = s > 0 ? 'fr' : 'fl', SN = s > 0 ? 'right' : 'left', Cap = s > 0 ? 'Front right' : 'Front left';
    const Z = (z) => s * z;
    const Pb = V(F.lbj[0], F.lbj[1], Z(F.lbj[2])), Pt = V(F.top[0], F.top[1], Z(F.top[2])), Ks = V(F.strut[0], F.strut[1], Z(F.strut[2]));
    const kAx = Pt.clone().sub(Pb).normalize();
    const sAx = Pt.clone().sub(Ks), SL = sAx.length(); sAx.normalize();
    const steerG = dyn(grp(root, Pb.x, Pb.y, Pb.z)); steerG.name = 'steer_' + sid;
    const off = grp(steerG, -Pb.x, -Pb.y, -Pb.z);
    const C = { s, sid, Pb, kAx, steerG, eye0: V(F.eye[0], F.eye[1], Z(F.eye[2])), Ks, sAx, SL };
    A.front.push(C);

    // ---- wheel
    const wh = part('wh_' + sid, Cap + ' wheel and tyre', 'wheels',
      'The UK SE specification pairs a five-spoke Sculptor alloy with a 205/50 R17 tyre. The nominal unloaded diameter is 636.8 mm. Optional 16-inch wheels were also available.', off,
      { explode: V(0, 0, s * 0.45), specs: SP({ Tyre: '205/50 R17 89W', Rim: '17 x 7J, offset ET52.5', 'Bolt pattern': '5 x 108 mm', 'Centre bore': '63.4 mm' }) });
    const wsp = dyn(grp(wh, FX, WY, Z(FTZ)));
    const wm = tpl.wheel.clone(); if (s < 0) wm.rotation.y = PI; wsp.add(wm);
    A.spins.push(wsp);
    // ---- brake disc
    const dp = part('br_disc_' + sid, Cap + ' brake disc', 'brakes',
      'Ventilated cast iron disc, about 300 mm across. Air is pumped out through the vanes between its two faces as it spins, which keeps it cool under hard braking. Replace it when it is worn below the minimum thickness cast on the hat or if it is scored or warped.', off,
      { explode: V(0, 0.02, s * 0.3), specs: SP({ Type: 'Ventilated', Diameter: 'about 300 mm' }) });
    const dsp = dyn(grp(dp, FX, WY, Z(FHZ)));
    const dm = tpl.discF.clone(); if (s < 0) dm.rotation.y = PI; dsp.add(dm);
    A.spins.push(dsp);
    // ---- hub and bearing
    const hp = part('fs_hub_' + sid, Cap + ' hub and wheel bearing', 'fsusp',
      'The hub carries the brake disc and wheel and turns on a sealed double-row bearing pressed into the knuckle. The driveshaft splines through the middle and is held by the big hub bolt. A rumbling that changes with speed and cornering is the classic sign of a worn bearing.', off,
      { explode: V(0, 0, s * 0.2) });
    const hsp = dyn(grp(hp, FX, WY, Z(FHZ)));
    const hm = tpl.hubF.clone(); if (s < 0) hm.rotation.y = PI; hsp.add(hm);
    A.spins.push(hsp);
    buildFrontCaliper(off, s, sid, Cap, C);
    buildFrontKnuckle(off, s, sid, Cap, C);
    buildFrontStrut(root, off, s, sid, Cap, C);
    buildFrontArm(root, s, sid, Cap);
    // ---- wheel speed sensor, clipped into the top of the bearing housing
    const sp = (d, dx, dz) => Ks.clone().addScaledVector(sAx, d).add(V(dx, 0, Z(dz)));
    const ws = part('br_wss_' + sid, Cap + ' wheel speed sensor', 'brakes',
      'Magnetic sensor that reads a coded ring on the wheel bearing seal. The ABS and stability control computer compares all four wheel speeds to spot a wheel locking or spinning. A faulty one turns on the ABS warning light.', off,
      { explode: V(0, 0.08, s * 0.08) });
    const wx = FX - 0.030, wy = WY + 0.050;
    rbx(ws, M.plastic, 0.013, 0.020, 0.024, 0.003, wx, wy, Z(0.712), 0, 0, 0.5);
    rbx(ws, M.plastic, 0.016, 0.012, 0.012, 0.003, wx - 0.006, wy + 0.012, Z(0.703), 0, 0, 0.5);
    bolt(ws, M.steelDark, 0.003, 0.004, 'z', wx + 0.012, wy + 0.012, Z(0.701));
    tube(ws, M.wire, [[wx - 0.008, wy + 0.018, Z(0.700)], [wx - 0.012, wy + 0.055, Z(0.690)], [1.286, 0.475, Z(0.668)], sp(0.06, -0.036, 0.012).toArray(), sp(0.105, -0.040, -0.016).toArray(), sp(0.17, -0.060, -0.045).toArray(), [1.212, 0.672, Z(0.560)]], 0.0028, 32, 5);
    for (const q of [sp(0.06, -0.034, 0.010)]) box(ws, M.plastic, 0.012, 0.010, 0.010, q.x, q.y, q.z);
    // ---- flexible brake hose: caliper, strut bracket, then the body bracket (moves with the steering)
    const hose = part('br_hose_' + sid, Cap + ' brake hose', 'brakes',
      'Reinforced rubber hose that lets the caliper move with the steering and suspension while carrying fluid from the steel pipe on the body. Look for cracks or bulges at every service.', off, { explode: V(0, 0.1, s * 0.12) });
    const bk = C.hoseBk, bj = C.banjo;
    tube(hose, M.hose, [bj.toArray(), [bj.x - 0.002, bj.y + 0.030, bj.z - s * 0.012], [1.419, 0.425, Z(0.668)], [1.398, 0.488, Z(0.646)], [bk.x + 0.002, bk.y - 0.022, bk.z + s * 0.002], bk.toArray()], 0.0054, 28, 7);
    cyl(hose, M.steel, 0.0075, 0.0085, 0.020, 'y', bj.x, bj.y + 0.004, bj.z - s * 0.001, 10);
    lathe(hose, M.rubber, [[0.006, -0.013], [0.0105, -0.009], [0.0105, -0.003], [0.0085, 0], [0.0105, 0.003], [0.0105, 0.009], [0.006, 0.013]], 'y', bk.x, bk.y, bk.z, 12);
    tube(hose, M.hose, [bk.toArray(), [bk.x + 0.010, bk.y + 0.035, bk.z - s * 0.012], [1.402, 0.622, Z(0.594)], [1.404, 0.655, Z(0.576)]], 0.0054, 14, 7);
    cyl(hose, M.steelDark, 0.007, 0.007, 0.018, 'y', 1.404, 0.660, Z(0.574), 6);
    box(hose, M.subframe, 0.034, 0.003, 0.026, 1.404, 0.652, Z(0.568));
  }
}

function buildFrontCaliper(off, s, sid, Cap, C) {
  const cal = part('br_caliper_' + sid, Cap + ' brake caliper', 'brakes',
    'Single-piston sliding caliper. Fluid pressure pushes the piston against the inner pad, and the whole caliper slides on two greased guide pins to pull the outer pad on as well. It is held to its carrier by the two guide pins, so pads can be changed without disturbing the carrier.', off,
    { explode: V(0.08, 0.06, s * 0.22), specs: SP({ Type: 'Single piston, sliding', Pistons: '1' }) });
  const zc = -0.045, u0 = zc - 0.0125, u1 = zc + 0.0125, ci = M.caliper; // disc faces (outboard units)
  const g0 = sideGrp(cal, FX, WY, s * FHZ, s), g = grp(g0); g.rotation.z = sa(F.calA, s);
  const up = s > 0 ? 1 : -1; // tangential sign that points up on this side
  // bridge over the disc edge in two halves, leaving the inspection window in the middle
  for (const sg of [-1, 1]) {
    const lo = Math.min(sg * 6.5, sg * 23.5) * D2R, hi = Math.max(sg * 6.5, sg * 23.5) * D2R;
    arcSolid(g, ci, [[0.155, u0 - 0.022], [0.155, u1 + 0.016], [0.169, u1 + 0.016], [0.1745, u1 + 0.009], [0.1755, u0 - 0.010], [0.171, u0 - 0.022]], lo, hi, 5);
    const f0 = Math.min(sg * 3, sg * 20.5) * D2R, f1 = Math.max(sg * 3, sg * 20.5) * D2R; // two outer fingers
    arcSolid(g, ci, [[0.105, u1 + 0.0145], [0.105, u1 + 0.021], [0.112, u1 + 0.0265], [0.152, u1 + 0.0275], [0.152, u1 + 0.0145]], f0, f1, 4);
    // ears out to the guide pins, with their rubber caps
    limb(g, ci, [[0.124, sg * 0.018, u0 - 0.034, 0.013, 0.014], [0.119, sg * 0.043, u0 - 0.033, 0.010, 0.011], [0.110, sg * 0.0645, u0 - 0.032, 0.012, 0.012]], V(0, 0, 1), 6, 8);
    cyl(g, ci, 0.0118, 0.0118, 0.034, 'z', 0.109, sg * 0.0665, u0 - 0.033, 14);
    fx(lathe(g, M.rubber, [[0.0005, -0.0165], [0.0085, -0.0155], [0.0105, -0.012], [0.0105, -0.004], [0.0088, 0]], 'z', 0.109, sg * 0.0665, u0 - 0.050, 12), 'fx_cap');
    ring(g, M.rubber, 0.005, 0.0095, 0.010, 'z', 0.109, sg * 0.0665, u0 - 0.0115, 12);
  }
  arcSolid(g, ci, [[0.134, u1 + 0.0145], [0.134, u1 + 0.0255], [0.140, u1 + 0.0285], [0.162, u1 + 0.0280], [0.1720, u1 + 0.020], [0.1720, u1 + 0.0145]], -23.5 * D2R, 23.5 * D2R, 9);
  arcSolid(g, ci, [[0.099, u0 - 0.019], [0.172, u0 - 0.019], [0.172, u0 - 0.026], [0.158, u0 - 0.037], [0.110, u0 - 0.039], [0.099, u0 - 0.032]], -19 * D2R, 19 * D2R, 7);
  // piston housing with its domed end, the piston and the dust boot
  lathe(g, ci, [[0.0005, -0.0685], [0.016, -0.068], [0.026, -0.065], [0.0325, -0.058], [0.0345, -0.048], [0.0350, -0.034]], 'z', 0.124, 0, u0 + 0.001, 28);
  for (const a of [-0.9, 0, 0.9]) { const r = grp(g, 0.124, 0, u0 - 0.052); r.rotation.z = a; box(r, ci, 0.008, 0.062, 0.030, 0, 0, 0); }
  cyl(g, M.steel, 0.0275, 0.0275, 0.010, 'z', 0.124, 0, u0 - 0.0165, 24);
  lathe(g, M.rubber, [[0.0275, 0], [0.0315, 0.001], [0.031, 0.003], [0.0335, 0.005]], 'z', 0.124, 0, u0 - 0.0195, 20);
  // outer spring clip
  fx(tube(g, M.steel, [[-24, 0.158], [-17, 0.149], [-10, 0.127], [-4, 0.119], [4, 0.119], [10, 0.127], [17, 0.149], [24, 0.158]].map(([a, r]) => [Math.cos(a * D2R) * r, Math.sin(a * D2R) * r, u1 + 0.0295]), 0.0015, 26, 5), 'fx_clip');
  // bleed nipple with its cap at the highest point, and the boss for the hose
  rod(g, M.steel, [0.142, up * 0.028, u0 - 0.046], [0.156, up * 0.036, u0 - 0.056], 0.0036, 8);
  nut(g, M.steel, 0.0052, 0.005, 'z', 0.145, up * 0.0295, u0 - 0.049);
  rod(g, M.rubber, [0.155, up * 0.0355, u0 - 0.0555], [0.163, up * 0.040, u0 - 0.061], 0.0048, 8);
  cyl(g, ci, 0.010, 0.011, 0.020, 'z', 0.104, up * 0.012, u0 - 0.058, 14);
  const bj = V(Math.cos(F.calA) * 0.104 - Math.sin(F.calA) * 0.012, Math.sin(F.calA) * 0.104 + Math.cos(F.calA) * 0.012, 0);
  C.banjo = V(FX + bj.x, WY + bj.y + 0.004, s * (FHZ + u0 - 0.073));
  cyl(cal, M.steel, 0.0078, 0.0078, 0.008, 'z', C.banjo.x, C.banjo.y, C.banjo.z, 6);

  // carrier: inner tie with the two mounting lugs, and an arm reaching over the disc at each end
  const car = part('br_carrier_' + sid, Cap + ' caliper carrier', 'brakes',
    'Cast iron bracket bolted to the steering knuckle. The pads sit in it and it takes the braking torque, while the caliper body only clamps. Its two mounting bolts are much tighter than the guide pins.', off,
    { explode: V(0.05, 0.02, s * 0.16) });
  const h0 = sideGrp(car, FX, WY, s * FHZ, s), h = grp(h0); h.rotation.z = sa(F.calA, s);
  arcSolid(h, M.iron, [[0.0925, u0 - 0.0165], [0.0925, u0 - 0.007], [0.0995, u0 - 0.0045], [0.108, u0 - 0.0045], [0.108, u0 - 0.0165]], -31 * D2R, 31 * D2R, 10);
  for (const sg of [-1, 1]) {
    const lo = Math.min(sg * 24.5, sg * 32) * D2R, hi = Math.max(sg * 24.5, sg * 32) * D2R;
    arcSolid(h, M.iron, [[0.100, u0 - 0.0165], [0.100, u0 - 0.0045], [0.1525, u0 - 0.0045], [0.1525, u1 + 0.0045], [0.115, u1 + 0.0045], [0.115, u1 + 0.0150], [0.120, u1 + 0.0170], [0.163, u1 + 0.0170], [0.168, u1 + 0.011], [0.168, u0 - 0.012], [0.163, u0 - 0.0165]], lo, hi, 3);
    const a = sg * 24 * D2R; cyl(h, M.iron, 0.0145, 0.0145, 0.018, 'z', Math.cos(a) * 0.106, Math.sin(a) * 0.106, u0 - 0.0115, 14);
  }
  // pads: backing plates with hooked ends and bonded lining with a wear groove
  const pads = part('br_pads_' + sid, Cap + ' brake pads', 'brakes',
    'Two pads, one each side of the disc. The friction material is bonded to a steel backing plate and wears down over time; most have a thin spring tab that squeals when they are nearly worn out.', off,
    { explode: V(0.03, 0.2, s * 0.1), specs: SP({ 'Minimum lining': 'about 2 to 3 mm' }) });
  const q0 = sideGrp(pads, FX, WY, s * FHZ, s), q = grp(q0); q.rotation.z = sa(F.calA, s);
  for (const [z0, z1, p0, p1] of [[u0 - 0.0098, u0 - 0.0002, u0 - 0.0153, u0 - 0.0098], [u1 + 0.0002, u1 + 0.0098, u1 + 0.0098, u1 + 0.0143]]) {
    for (const sg of [-1, 1]) arcSolid(q, T.padF, [[0.102, z0], [0.147, z0], [0.147, z1], [0.102, z1]], Math.min(sg * 0.8, sg * 19) * D2R, Math.max(sg * 0.8, sg * 19) * D2R, 4);
    arcSolid(q, M.steelDark, [[0.0985, p0], [0.150, p0], [0.150, p1], [0.0985, p1]], -20.5 * D2R, 20.5 * D2R, 8);
    for (const sg of [-1, 1]) arcSolid(q, M.steelDark, [[0.118, p0], [0.131, p0], [0.131, p1], [0.118, p1]], Math.min(sg * 20.5, sg * 24.2) * D2R, Math.max(sg * 20.5, sg * 24.2) * D2R, 1);
  }
}

function buildFrontKnuckle(off, s, sid, Cap, C) {
  const Z = (z) => s * z, ir = M.iron;
  const k = part('fs_knuckle_' + sid, Cap + ' steering knuckle', 'fsusp',
    'Cast iron upright that holds the wheel bearing. The strut clamps into its top, the lower arm ball joint into its bottom and the track rod end into the steering arm at the back, so the whole corner pivots on these points when you steer.', off,
    { explode: V(0, -0.02, s * 0.12) });
  // bearing housing
  lathe(k, ir, zprof([[0.0405, -0.024], [0.053, -0.024], [0.058, -0.019], [0.0595, -0.002], [0.066, 0.004], [0.066, 0.013], [0.060, 0.016], [0.0405, 0.016]], s), 'z', FX, WY, Z(0.734), 36);
  ring(k, M.steel, 0.034, 0.0405, 0.004, 'z', FX, WY, Z(0.714), 28);
  // caliper lugs on a common web ahead of the axle
  const ear = F.earA.map((a) => [FX + Math.cos(a) * 0.106, WY + Math.sin(a) * 0.106]);
  extrude(k, ir, shape(hullCircles([[FX + 0.012, WY + 0.004, 0.052], [...ear[0], 0.013], [...ear[1], 0.013]], 12), [circlePts(FX, WY, 0.044, 20)]), 0.010, 'z', 0, 0, Z(0.7335), 0.002);
  for (const [x, y] of ear) { cyl(k, ir, 0.0155, 0.0155, 0.0215, 'z', x, y, Z(0.7345), 16); fx(hexAt(k, M.steelDark, [x, y, Z(0.7237)], V(0, 0, -s), 0.0088, 0.0085), 'fx_carrierbolt'); }
  // swan neck up to the strut clamp, inside the wheel rim
  limb(k, ir, [[1.322, 0.352, Z(0.7345), 0.013, 0.036], [1.324, 0.398, Z(0.7330), 0.014, 0.030], [1.323, 0.437, Z(0.7170), 0.015, 0.026], [1.321, 0.462, Z(0.6780), 0.017, 0.027]], V(0, 0, 1), 9, 10);
  for (const dx of [-0.022, 0.022]) limb(k, ir, [[1.323 + dx, 0.365, Z(0.724), 0.010, 0.004], [1.324 + dx, 0.410, Z(0.719), 0.011, 0.004], [1.322 + dx * 0.9, 0.442, Z(0.693), 0.011, 0.004]], V(0, 0, 1), 5, 6);
  // split clamp round the strut with its pinch bolt at the back
  const sf = frameGrp(k, C.Ks, C.sAx, V(0, 0, 1));
  lathe(sf, ir, [[0.0265, -0.066], [0.034, -0.066], [0.0365, -0.062], [0.0365, 0.014], [0.034, 0.018], [0.0265, 0.018]], 'y', 0, 0, 0, 24);
  for (const dz of [-0.0085, 0.0085]) rbx(sf, ir, 0.030, 0.062, 0.010, 0.003, -0.044, -0.024, dz);
  cyl(sf, ir, 0.011, 0.011, 0.034, 'z', -0.050, -0.024, 0, 12);
  hexAt(sf, M.steelDark, [-0.050, -0.024, -0.017], V(0, 0, -1), 0.0085, 0.008); hexAt(sf, M.steelDark, [-0.050, -0.024, 0.017], V(0, 0, 1), 0.0085, 0.007, 0.006);
  // lower boss; the ball joint pin comes up through it and is held by a nut
  limb(k, ir, [[1.323, 0.278, Z(0.7345), 0.013, 0.036], [1.328, 0.246, Z(0.7320), 0.014, 0.026], [1.333, 0.226, Z(0.7240), 0.014, 0.020]], V(0, 0, 1), 6, 10);
  cyl(k, ir, 0.0185, 0.0205, 0.028, 'y', F.lbj[0], 0.2275, Z(F.lbj[2]), 18);
  hexAt(k, M.steelDark, [F.lbj[0], 0.2415, Z(F.lbj[2])], V(0, 1, 0), 0.0098, 0.0105, 0.006);
  // steering arm to the track rod end
  limb(k, ir, [[1.283, 0.325, Z(0.7345), 0.020, 0.011], [1.243, 0.336, Z(0.7250), 0.014, 0.011], [1.208, 0.343, Z(0.6980), 0.011, 0.012], [F.eye[0], F.eye[1], Z(F.eye[2]), 0.011, 0.015]], V(0, 1, 0), 9, 10);
  cyl(k, ir, 0.0165, 0.0165, 0.025, 'y', F.eye[0], F.eye[1], Z(F.eye[2]), 18);
  // splash shield: a dished plate behind the disc, cut away round the caliper and the hub, with stiffening swages
  const g0 = sideGrp(k, FX, WY, Z(0.7525), s), at = (a, r, z) => [r * Math.cos(sa(a, s)), r * Math.sin(sa(a, s)), z];
  const a0 = 52 * D2R, a1 = 328 * D2R, n = 34, rows = [];
  for (const [r, z] of [[0.071, -0.004], [0.079, 0.0005], [0.108, 0.0005], [0.111, -0.0025], [0.120, -0.0025], [0.123, 0.0005], [0.1515, 0.0005], [0.1555, 0.006]])
    rows.push(Array.from({ length: n + 1 }, (_, i) => { const u = i / n, e = Math.min(u, 1 - u) * n; const a = lerp(a0, a1, u); return at(a, e < 1 && r > 0.15 ? r - 0.016 : r, z); }));
  loft(g0, T.zincDS, rows, false);
  for (const a of [180, 78, 300]) { const q = at(a * D2R, 0.090, -0.001); cyl(g0, M.steelDark, 0.006, 0.006, 0.006, 'z', ...q, 6); }
}

function buildFrontStrut(root, off, s, sid, Cap, C) {
  const L = C.SL; // knuckle reference point to the top of the strut tower
  const st = part('fs_strut_' + sid, Cap + ' strut (damper)', 'fsusp',
    'MacPherson strut: a twin-tube damper whose body is clamped into the knuckle and whose rod is held by the top mount. It turns with the steering on a bearing at the top. A leaking or bouncy strut lets the wheel hop over bumps and lengthens stopping distances.', off,
    { explode: V(0.0, 0.34, s * 0.06), specs: SP({ Type: 'Twin-tube gas damper' }) });
  const f = frameGrp(st, C.Ks, C.sAx, V(0, 0, 1));
  lathe(f, T.paint, [[0.0005, -0.0775], [0.018, -0.077], [0.0262, -0.071], [0.0262, 0.150], [0.0270, 0.152], [0.0270, 0.164], [0.0235, 0.168], [0.012, 0.169]], 'y', 0, 0, 0, 26);
  cyl(f, M.steel, 0.011, 0.011, L - 0.165, 'y', 0, (L + 0.165) / 2, 0, 12);
  // the lower seat is offset towards the wheel, to line the spring up with the load
  const oz = s * 0.009, seatRing = (r, y, tab = 0) => Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * PI * 2, k = r + (tab ? tab * Math.exp(-(((a - 0.55 * PI * (s > 0 ? 1 : 3.09)) / 0.16) ** 2)) : 0), w = clamp((r - 0.027) / 0.03, 0, 1); return [Math.cos(a) * k, y, Math.sin(a) * k + oz * w]; });
  loft(f, T.paintDS, [seatRing(0.0265, 0.128), seatRing(0.034, 0.137), seatRing(0.058, 0.151), seatRing(0.074, 0.157), seatRing(0.081, 0.163, 0.008), seatRing(0.0835, 0.176, 0.010)], true);
  loft(f, M.rubber, [seatRing(0.079, 0.1685), seatRing(0.074, 0.1645), seatRing(0.060, 0.1615), seatRing(0.052, 0.1555)], true);
  // dust boot and bump stop round the rod
  const bt = [[0.0285, 0.172]], y0 = 0.178, y1 = L - 0.066; for (let i = 0; i <= 18; i++) bt.push([i % 2 ? 0.0278 : 0.0312, lerp(y0, y1, i / 18)]); bt.push([0.0285, L - 0.058], [0.021, L - 0.054]);
  lathe(f, M.rubber, bt, 'y', 0, 0, 0, 18);
  // brackets welded to the tube: anti-roll bar link behind, brake hose ahead
  const sp = (d, dx, dz) => C.Ks.clone().addScaledVector(C.sAx, d).add(V(dx, 0, s * dz));
  const lb = sp(0.103, -0.036, -0.012), hb = sp(0.052, 0.036, 0.004);
  const lbF = frameGrp(st, lb, C.sAx, V(0, 0, 1)); rbx(lbF, T.paint, 0.034, 0.044, 0.005, 0.0015, 0, 0, 0); rbx(lbF, T.paint, 0.005, 0.044, 0.018, 0.0015, 0.0135, 0, s * 0.008);
  C.link0 = sp(0.107, -0.044, -0.030); C.linkFace = sp(0.107, -0.044, -0.012);
  hexAt(st, M.steelDark, sp(0.107, -0.044, -0.009), V(0, 0, s), 0.0082, 0.008);
  const hbF = frameGrp(st, hb, C.sAx, V(0, 0, 1)); rbx(hbF, T.paint, 0.030, 0.005, 0.022, 0.0015, 0.004, 0, 0); rbx(hbF, T.paint, 0.026, 0.026, 0.004, 0.0012, -0.002, -0.010, -s * 0.010);
  C.hoseBk = sp(0.054, 0.046, 0.004);
  // coil spring: the coils lean from the offset lower seat to the top mount
  const spg = part('fs_spring_' + sid, Cap + ' coil spring', 'fsusp',
    'Coil spring that carries the weight of this corner of the car and sits around the strut between the two spring seats. Springs can snap at the bottom coil with age, which makes a clunk and drops that corner slightly.', off,
    { explode: V(0, 0.24, s * 0.2) });
  const f2 = frameGrp(spg, C.Ks, C.sAx, V(0, 0, 1)), path = [], N = 112, turns = 4.55, h0 = 0.1735, h1 = L - 0.050;
  for (let i = 0; i <= N; i++) {
    const t = i / N, e = 0.17, k = t < e ? t * 0.30 : t > 1 - e ? 1 - (1 - t) * 0.30 : lerp(e * 0.30, 1 - e * 0.30, (t - e) / (1 - 2 * e)), a = t * turns * PI * 2;
    const R = lerp(0.0700, 0.0655, k) + 0.0025 * Math.sin(k * PI); path.push(V(Math.cos(a) * R, lerp(h0, h1, k), Math.sin(a) * R + oz * (1 - k)));
  }
  addMesh(f2, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 112, 0.0064, 7, false), M.spring);
  // top mount: rubber block, bearing and upper seat under the tower, three flange nuts on top
  const tm = part('fs_topmount_' + sid, Cap + ' strut top mount', 'fsusp',
    'Rubber mount held under the strut tower by three nuts. It isolates the strut from the body, and the bearing under it lets the strut turn with the steering. A worn one knocks over bumps or creaks at full lock.', root,
    { explode: V(0, 0.3, 0) });
  const f3 = frameGrp(tm, C.Ks, C.sAx, V(0, 0, 1));
  lathe(f3, T.paintDS, [[0.031, L - 0.054], [0.052, L - 0.050], [0.066, L - 0.0435], [0.0735, L - 0.0415], [0.0745, L - 0.046]], 'y', 0, 0, 0, 28);
  lathe(f3, M.plastic, [[0.030, L - 0.0420], [0.064, L - 0.0405], [0.066, L - 0.0345], [0.060, L - 0.0310], [0.030, L - 0.0305]], 'y', 0, 0, 0, 28);
  lathe(f3, M.rubber, [[0.014, L - 0.0310], [0.054, L - 0.0300], [0.058, L - 0.0240], [0.052, L - 0.0180], [0.030, L - 0.0165], [0.027, L - 0.0100], [0.014, L - 0.0095]], 'y', 0, 0, 0, 28);
  const lobe = []; for (let i = 0; i < 36; i++) { const a = (i / 36) * PI * 2; lobe.push([Math.cos(a) * (0.0600 + 0.0105 * Math.max(0, Math.cos(3 * (a - PI / 2)))), Math.sin(a) * (0.0600 + 0.0105 * Math.max(0, Math.cos(3 * (a - PI / 2))))]); }
  extrude(f3, M.steelDark, shape(lobe, [circlePts(0, 0, 0.026, 18)]), 0.0035, 'y', 0, L - 0.0142, 0);
  // plate ring lying flat on the tower top (its sheet ends at L - 0.0078), one nut outboard and two inboard, all seated on it
  lathe(f3, M.steelDark, [[0.0430, L - 0.0082], [0.0725, L - 0.0082], [0.0725, L - 0.0062], [0.0715, L - 0.0054], [0.0440, L - 0.0054], [0.0430, L - 0.0062], [0.0430, L - 0.0082]], 'y', 0, 0, 0, 44);
  for (let i = 0; i < 3; i++) { const a = s * PI / 2 + (i / 3) * PI * 2; hexAt(f3, M.zinc, [Math.cos(a) * 0.0580, L - 0.0054, Math.sin(a) * 0.0580], V(0, 1, 0), 0.0078, 0.0078, 0.0030); }
  hexAt(f3, M.zinc, [0, L - 0.0090, 0], V(0, 1, 0), 0.0112, 0.0095, 0.003);
  ring(f3, M.steelDark, 0.011, 0.0225, 0.0022, 'y', 0, L - 0.0098, 0, 20);
}

function buildFrontArm(root, s, sid, Cap) {
  const a = part('fs_arm_' + sid, Cap + ' lower control arm', 'fsusp',
    'Pressed-steel L-shaped arm. The front bush, level with the wheel, takes cornering loads and the big rear bush soaks up braking and bump harshness. The ball joint at its outer end is riveted or bolted in; split boots and clonks over bumps are the usual warning signs.', root,
    { explode: V(0, -0.16, s * 0.1) });
  const Zs = (o) => o.map(([x, z]) => [x, s * z]);
  // plan outline from the factory underside view: a straight leg to the front bush and a long curved leg to the rear bush
  const out = Zs(roundPoly([[1.366, 0.742, 0.02], [1.371, 0.640, 0.08], [1.350, 0.475, 0.06], [1.338, 0.428, 0.008], [1.286, 0.428, 0.008], [1.268, 0.430, 0.03], [1.228, 0.420, 0.05], [1.150, 0.390, 0.05], [1.082, 0.362, 0.006],
    [1.074, 0.398, 0.006], [1.140, 0.428, 0.06], [1.216, 0.476, 0.09], [1.268, 0.556, 0.07], [1.294, 0.650, 0.06], [1.300, 0.742, 0.02]], 4));
  const hole = Zs(circlePts(1.2830, 0.492, 0.0185, 18)), yb = 0.1755, yt = 0.2105;
  const skin = (d) => inset(out, d);
  loft(a, T.subDS, [lift(skin(0.0045), yb), lift(skin(0.0010), yb + 0.0025), lift(skin(0), yb + 0.007), lift(skin(0.001), yt - 0.004), lift(skin(0.0045), yt)], true);
  sheetY(a, T.subDS, skin(0.0045), [hole], yb); sheetY(a, T.subDS, skin(0.0045), [hole], yt);
  loft(a, T.subDS, [lift(hole, yb), lift(inset(hole, 0.002), yb + 0.004), lift(inset(hole, 0.002), yt - 0.004), lift(hole, yt)], true);
  // pressed swage along the arm
  padY(a, T.subDS, Zs(roundPoly([[1.352, 0.690, 0.02], [1.350, 0.560, 0.03], [1.318, 0.560, 0.03], [1.314, 0.690, 0.02]], 4)), yb, yb + 0.004, 0.005);
  // outer end: ball joint housing, three rivets and the boot up to the knuckle
  const [bx, , bz] = F.lbj;
  lathe(a, M.steelDark, [[0.0005, 0.166], [0.017, 0.1665], [0.0245, 0.171], [0.0255, 0.176], [0.0255, 0.190], [0.021, 0.194]], 'y', bx, 0, s * bz, 22);
  extrude(a, M.steelDark, shape(hullCircles([[bx, -s * bz, 0.0285], [1.352, -s * 0.672, 0.012], [1.312, -s * 0.672, 0.012]], 10)), 0.005, 'y', 0, yt + 0.001, 0);
  for (const [x, z] of [[1.351, 0.672], [1.313, 0.672], [1.365, 0.722]]) { cyl(a, M.steel, 0.0075, 0.0085, 0.004, 'y', x, yt + 0.005, s * z, 12); cyl(a, M.steel, 0.0085, 0.0075, 0.003, 'y', x, yb - 0.0008, s * z, 12); }
  lathe(a, M.rubber, [[0.0195, 0.1935], [0.0255, 0.1965], [0.0265, 0.2005], [0.0215, 0.2035], [0.0235, 0.2065], [0.0205, 0.2100], [0.0135, 0.2130]], 'y', bx, 0, s * bz, 20);
  // front bush (bolt runs fore and aft) and the big rear bush on its pin
  const [fx, fy, fz] = F.bushF; bush(a, 0.0065, 0.0215, 0.050, 'x', fx, fy, s * fz);
  const [rx, ry, rz] = F.bushR, dir = V(-0.985, 0, -0.10 * s).normalize(), rg = frameGrp(a, V(rx, ry, s * rz), dir, V(0, 1, 0));
  limb(a, M.steelDark, [[1.092, 0.197, s * 0.379, 0.012, 0.014], [1.076, 0.206, s * 0.376, 0.011, 0.012], [1.058, ry, s * 0.373, 0.0098, 0.0098]], V(0, 1, 0), 4, 10);
  cyl(rg, M.steelDark, 0.0098, 0.0098, 0.076, 'y', 0, 0.004, 0, 12);
  lathe(rg, M.rubber, [[0.010, -0.027], [0.020, -0.0285], [0.024, -0.0225], [0.030, -0.0225], [0.0335, -0.027], [0.0335, 0.027], [0.030, 0.0225], [0.024, 0.0225], [0.020, 0.0285], [0.010, 0.027]], 'y', 0, 0, 0, 26);
  ring(rg, M.steelDark, 0.0335, 0.0378, 0.050, 'y', 0, 0, 0, 28);
  // cast housing that carries the bush; its two bolts go up into the subframe inboard of it
  const zi = rz - 0.050; rbx(a, M.iron, 0.052, 0.022, 0.052, 0.005, rx, 0.247, s * zi); rbx(a, M.iron, 0.046, 0.030, 0.026, 0.005, rx, 0.232, s * (rz - 0.030));
  rbx(a, M.iron, 0.034, 0.014, 0.060, 0.004, rx - 0.004, 0.249, s * (rz + 0.030));
  for (const dx of [-0.014, 0.014]) hexAt(a, M.steelDark, [rx + dx, 0.1815, s * (zi - 0.004)], V(0, -1, 0), 0.0078, 0.0085);
}

// ---------------------------------------------------------------- steering
const RK = { x: 1.088, y: 0.315, j: 0.385, pin: 0.28 };
function buildSteering(root, A) {
  const r = part('fs_rack', 'Steering rack', 'fsusp',
    'Power-assisted rack and pinion. The pinion on the right-hand end is turned by the steering column and moves the toothed rack sideways, pushing and pulling the track rods. Hydraulic pressure from the electrically driven pump helps it, through the valve on the pinion housing and the pipes along the rack.', root,
    { explode: V(-0.12, -0.12, 0), specs: SP({ Type: 'Rack and pinion, hydraulic assistance', 'Pump drive': 'Electric motor' }) });
  const { x, y } = RK;
  // cast housing at the pinion end, drawn steel cylinder at the other
  lathe(r, M.alu, [[0.0005, -0.292], [0.0255, -0.292], [0.0255, -0.270], [0.0285, -0.266], [0.0285, -0.244], [0.0230, -0.238], [0.0230, 0.040], [0.0265, 0.046], [0.0265, 0.066], [0.0245, 0.072], [0.0245, 0.205], [0.0290, 0.222], [0.0300, 0.300], [0.0255, 0.306], [0.0255, 0.328], [0.0005, 0.328]], 'z', x, y, 0, 26);
  rbx(r, M.alu, 0.066, 0.058, 0.082, 0.014, x - 0.004, y + 0.008, RK.pin);
  cyl(r, M.alu, 0.019, 0.021, 0.034, 'x', x + 0.038, y - 0.002, RK.pin, 18); nut(r, M.steelDark, 0.013, 0.007, 'x', x + 0.057, y - 0.002, RK.pin); // thrust pad and its adjuster
  const pd = V(-0.36, 0.92, 0.16).normalize();
  const pg = frameGrp(r, V(x, y, RK.pin), pd);
  lathe(pg, M.alu, [[0.0005, -0.040], [0.021, -0.040], [0.0235, -0.034], [0.0265, 0.010], [0.0265, 0.036], [0.0305, 0.040], [0.0305, 0.050], [0.0275, 0.054], [0.0275, 0.092], [0.0300, 0.096], [0.0300, 0.103], [0.0170, 0.110], [0.0115, 0.112], [0.0115, 0.140]], 'y', 0, 0, 0, 24);
  for (const a of [0.7, 2.3, 3.9, 5.5]) bolt(pg, M.steelDark, 0.0036, 0.006, 'y', Math.cos(a) * 0.0285, 0.106, Math.sin(a) * 0.0285);
  for (const [dy, dz] of [[0.064, 0.010], [0.064, -0.012], [0.083, 0.010], [0.083, -0.012]]) cyl(pg, M.steel, 0.0062, 0.0062, 0.012, 'x', 0.031, dy, dz, 6);
  // two mounting eyes with rubber bushes, bolted down on to the subframe
  for (const z of [-0.255, 0.205]) {
    rbx(r, M.alu, 0.046, 0.026, 0.032, 0.007, x - 0.026, y - 0.012, z);
    ring(r, M.alu, 0.0135, 0.0205, 0.038, 'y', x - 0.052, y - 0.022, z, 22); ring(r, M.rubber, 0.0065, 0.0135, 0.040, 'y', x - 0.052, y - 0.022, z, 16);
    cyl(r, M.steelDark, 0.0205, 0.0205, 0.0028, 'y', x - 0.052, y - 0.0010, z, 18); hexAt(r, M.steelDark, [x - 0.052, y + 0.0004, z], V(0, 1, 0), 0.0092, 0.0095, 0.004);
  }
  // hydraulic pipes along the rack and up to the pump lines
  const at = (dx, dy, dz) => pg.localToWorld(V(dx, dy, dz)); r.updateMatrixWorld(true);
  const p1 = at(0.037, 0.064, 0.010), p2 = at(0.037, 0.064, -0.012), p3 = at(0.037, 0.083, 0.010), p4 = at(0.037, 0.083, -0.012);
  tube(r, M.steel, [p1.toArray(), [p1.x + 0.012, p1.y - 0.006, p1.z - 0.010], [x + 0.046, y + 0.030, 0.205], [x + 0.036, y + 0.022, 0.10], [x + 0.036, y + 0.022, -0.20], [x + 0.026, y + 0.018, -0.246], [x + 0.014, y + 0.020, -0.255]], 0.0033, 34, 6);
  tube(r, M.steel, [p2.toArray(), [p2.x + 0.008, p2.y + 0.002, p2.z - 0.014], [x + 0.036, y + 0.036, 0.17], [x + 0.026, y + 0.026, 0.085], [x + 0.014, y + 0.022, 0.056]], 0.0033, 20, 6);
  for (const z of [0.05, -0.12]) box(r, M.zinc, 0.010, 0.004, 0.012, x + 0.031, y + 0.021, z);
  tube(r, M.steel, [p3.toArray(), [p3.x + 0.022, p3.y + 0.004, p3.z + 0.014], [1.17, 0.45, 0.352], [1.235, 0.488, 0.362], [1.26, 0.5, 0.36]], 0.005, 20, 7);
  tube(r, M.hose, [p4.toArray(), [p4.x + 0.020, p4.y - 0.002, p4.z + 0.006], [1.18, 0.436, 0.318], [1.24, 0.466, 0.322], [1.27, 0.48, 0.32]], 0.007, 20, 7);
  // gaiters (stretch and squash as the rack slides)
  for (const s of [1, -1]) {
    const z0 = s > 0 ? 0.322 : -0.286, len = RK.j + 0.030 - Math.abs(z0), pr = [[0.0255, 0], [0.0275, 0.001], [0.0275, 0.010]], N = 9;
    for (let i = 0; i <= N; i++) { const t = i / N, h = lerp(0.014, len - 0.014, t), e = lerp(0.0305, 0.0195, Math.max(0, (t - 0.45) / 0.55) ** 1.6); pr.push([e, h - 0.0016], [e, h + 0.0004], [e - 0.0045, h + (len - 0.03) / N / 2]); }
    pr.push([0.0125, len - 0.007], [0.0125, len], [0.0098, len]);
    const gg = dyn(grp(r, x, y, z0)); if (s < 0) gg.rotation.y = PI;
    lathe(gg, M.rubber, pr, 'z', 0, 0, 0, 15); ring(gg, M.zinc, 0.0275, 0.0285, 0.006, 'z', 0, 0, 0.0055, 18); ring(gg, M.zinc, 0.0125, 0.0135, 0.005, 'z', 0, 0, len - 0.0035, 14);
    A.gaiters.push({ m: gg, s, len });
  }
  // track rods and track rod ends (re-aimed every frame)
  for (const s of [1, -1]) {
    const sid = s > 0 ? 'fr' : 'fl', Cap = s > 0 ? 'Right' : 'Left';
    const tp = part('fs_trackrod_' + sid, Cap + ' track rod and track rod end', 'fsusp',
      'Links the end of the rack to the steering arm on the knuckle. The inner ball joint hides inside the gaiter; the outer track rod end screws onto the rod, and turning it on the thread is how the tracking (toe) is set. Wear shows up as a knock or vague steering.', root,
      { explode: V(0, -0.05, s * 0.22) });
    const J0 = V(x, y, s * RK.j);
    const C = A.front.find((c) => c.s === s);
    const H0 = C.eye0.clone().add(V(0, -0.023, 0));
    const L0 = H0.distanceTo(J0);
    const rg = dyn(grp(tp, J0.x, J0.y, J0.z));
    lathe(rg, M.steelDark, [[0.0005, -0.016], [0.012, -0.014], [0.016, 0.0], [0.013, 0.012], [0.0095, 0.02], [0.0092, 0.03], [0.0078, 0.034], [0.0078, L0 - 0.105]], 'y', 0, 0, 0, 14);
    cyl(rg, M.steel, 0.0078, 0.0078, 0.030, 'y', 0, L0 - 0.094, 0, 12);
    nut(rg, M.steelDark, 0.0125, 0.009, 'y', 0, L0 - 0.082, 0);
    cyl(rg, M.steelDark, 0.0112, 0.0108, 0.030, 'y', 0, L0 - 0.062, 0, 12);
    const te = dyn(grp(tp, H0.x, H0.y, H0.z));
    limb(te, M.steelDark, [[0.054, 0, 0, 0.0108, 0.0108], [0.038, -0.002, 0, 0.0105, 0.012], [0.022, -0.006, 0, 0.011, 0.014], [0.008, -0.007, 0, 0.011, 0.016]], V(0, 1, 0), 6, 10);
    lathe(te, M.steelDark, [[0.0005, -0.0215], [0.0150, -0.0210], [0.0175, -0.0185], [0.0180, 0.0010], [0.0155, 0.0040]], 'y', 0, 0, 0, 20);
    lathe(te, M.rubber, [[0.0155, 0.0035], [0.0205, 0.0055], [0.0205, 0.0075], [0.0165, 0.0095], [0.0130, 0.0115]], 'y', 0, 0, 0, 18);
    cyl(te, M.steel, 0.0072, 0.0085, 0.030, 'y', 0, 0.026, 0, 10);
    hexAt(te, M.steelDark, [0, 0.0355, 0], V(0, 1, 0), 0.0088, 0.0090, 0.008);
    A.trods.push({ s, C, rg, te, J0, H0, L0 });
  }
  // intermediate shaft with two universal joints, from the pinion to the bulkhead
  const ish = part('fs_ishaft', 'Steering intermediate shaft', 'fsusp',
    'Short shaft with a universal joint at each end that takes the steering from the column, through a sealed grommet in the bulkhead, down to the rack pinion. The pinch bolts on the joints must be refitted tight; play here feels like vague steering.', root,
    { explode: V(-0.12, 0.08, 0.05) });
  const P1 = V(x, y, RK.pin).addScaledVector(pd, 0.135), P2 = V(0.945, 0.61, 0.368), P3 = V(0.915, 0.626, 0.372);
  const ax = P2.clone().sub(P1), aL = ax.length();
  const sf = frameGrp(ish, P1, ax);
  const spin = dyn(grp(sf));
  const yoke = (yy, flip) => {
    cyl(spin, M.steelDark, 0.0145, 0.0145, 0.02, 'y', 0, yy + (flip ? -0.014 : 0.014), 0, 16);
    for (const sg of [-1, 1]) box(spin, M.steelDark, 0.008, 0.026, 0.016, sg * 0.014, yy + (flip ? -0.002 : 0.002), 0);
  };
  for (const yy of [0, aL]) {
    yoke(yy, yy > 0); yoke(yy, yy === 0);
    const cr = grp(spin, 0, yy, 0); cr.rotation.y = PI / 2;
    cyl(cr, M.steel, 0.0055, 0.0055, 0.034, 'x', 0, 0, 0, 10); cyl(cr, M.steel, 0.0055, 0.0055, 0.034, 'z', 0, 0, 0, 10);
    bolt(spin, M.steel, 0.004, 0.008, 'x', 0.022, yy + (yy > 0 ? 0.022 : -0.022), 0.006);
  }
  cyl(spin, M.steel, 0.0105, 0.0105, aL - 0.06, 'y', 0, aL / 2, 0, 14);
  cyl(spin, M.steelDark, 0.0135, 0.0135, aL * 0.45, 'y', 0, aL * 0.33, 0, 14);
  const ext = P3.clone().sub(P2);
  const s3 = frameGrp(ish, P2, ext);
  const spin2 = dyn(grp(s3));
  cyl(spin2, M.steel, 0.0105, 0.0105, ext.length() + 0.02, 'y', 0, ext.length() / 2 + 0.01, 0, 14);
  lathe(s3, M.rubber, [[0.016, 0.0], [0.03, 0.012], [0.042, 0.022], [0.048, 0.03]], 'y', 0, 0, 0, 24);
  A.ishaft = [spin, spin2];
  bake(spin); bake(spin2);
}

// ---------------------------------------------------------------- front subframe and anti-roll bar
function buildFrontSubframe(root, A) {
  const sf = part('fs_subframe', 'Front subframe', 'fsusp',
    'Hollow pressed-steel cradle bolted to the body at four points. It carries both lower arms, the steering rack, the anti-roll bar and the lower torque rod that stops the engine rocking. Dropping it is part of a clutch or gearbox job on this car.', root,
    { explode: V(0, -0.3, 0) });
  const m = M.subframe, d = T.subDS;
  // centre section, lofted front to back; the exhaust passes over it
  const zs = [-1, -0.94, -0.80, -0.55, -0.28, -0.11, -0.03, 0.03, 0.085, 0.14, 0.19, 0.34, 0.58, 0.82, 0.94, 1];
  const sect = (x, w, th) => {
    const c = 0.211, lo = [], hi = [];
    for (const u of zs) {
      const z = Math.abs(u) > 0.25 ? u * w : u * 0.45 * (1 - 0) , e = Math.min(1, (1 - Math.abs(u)) / 0.12), t = th * (0.35 + 0.65 * Math.sqrt(e));
      lo.push([x, c - t, z]); hi.push([x, c + t, z]);
    }
    return [...lo, ...hi.reverse()];
  };
  const st = [[0.926, 0.300, 0.007], [0.932, 0.345, 0.018], [0.944, 0.420, 0.026], [0.966, 0.448, 0.0285], [0.990, 0.440, 0.029], [1.010, 0.352, 0.029], [1.045, 0.338, 0.029], [1.110, 0.345, 0.029], [1.150, 0.356, 0.0275], [1.164, 0.350, 0.022], [1.171, 0.340, 0.008]];
  addMesh(sf, outward(loftGeo(st.map((q) => sect(...q)), true)), m);
  // welded seam flange round the front edge, pressed swages and drain holes underneath
  for (const s of [1, -1]) {
    const Z = (z) => s * z, zz = (o) => o.map(([x, z]) => [x, s * z]);
    padY(sf, d, zz(rectP(1.030, 1.130, 0.205, 0.292, 0.030, 5)), 0.1835, 0.1790, 0.006);
    padY(sf, d, zz(rectP(0.950, 0.984, 0.215, 0.360, 0.016, 4)), 0.1835, 0.1790, 0.005);
    for (const [x, z, r] of [[1.150, 0.232, 0.007], [1.008, 0.300, 0.009], [0.958, 0.180, 0.007]]) cyl(sf, M.rubber, r, r, 0.0012, 'y', x, 0.1822, Z(z), 14);
    // horn reaching forward beside the engine to the arm's front bush and the front body mount
    const horn = zz(roundPoly([[1.095, 0.205, 0.01], [1.160, 0.258, 0.05], [1.215, 0.300, 0.05], [1.300, 0.331, 0.06], [1.365, 0.343, 0.03], [1.430, 0.400, 0.035], [1.430, 0.552, 0.018], [1.370, 0.552, 0.018], [1.370, 0.455, 0.02],
      [1.352, 0.437, 0.008], [1.352, 0.384, 0.008], [1.272, 0.380, 0.008], [1.272, 0.430, 0.008], [1.247, 0.430, 0.012], [1.205, 0.386, 0.05], [1.150, 0.352, 0.05], [1.095, 0.338, 0.01]], 3));
    pressing(sf, d, horn, 0.1815, (x) => lerp(0.2385, 0.2200, sstep((x - 1.19) / 0.11)), 0.006, [zz(circlePts(1.232, 0.352, 0.012, 14)), zz(circlePts(1.402, 0.430, 0.009, 12))]);
    padY(sf, d, zz(rectP(1.300, 1.352, 0.345, 0.372, 0.010, 4)), 0.1815, 0.1775, 0.004);
    // clevis plates each side of the front bush, and the through bolt
    for (const x of [1.281, 1.343]) extrude(sf, m, shape(roundPoly([[-0.040, -0.026, 0.006], [0.028, -0.026, 0.014], [0.028, 0.026, 0.014], [-0.040, 0.030, 0.006]].map(([z, y, r]) => [-z * s, y, r]), 4)), 0.005, 'x', x, F.bushF[1], Z(F.bushF[2]));
    hexAt(sf, M.steelDark, [1.3462, F.bushF[1], Z(F.bushF[2])], V(1, 0, 0), 0.0105, 0.010); hexAt(sf, M.steelDark, [1.2782, F.bushF[1], Z(F.bushF[2])], V(-1, 0, 0), 0.0100, 0.009, 0.006);
    // front post up to the side member
    limb(sf, m, [[1.400, 0.212, Z(0.518), 0.028, 0.026], [1.400, 0.260, Z(0.520), 0.024, 0.0235], [1.400, 0.330, Z(0.520), 0.022, 0.0225], [1.400, 0.368, Z(0.520), 0.026, 0.0235]], V(1, 0, 0), 5, 12, 0.42);
    cyl(sf, M.steelDark, 0.027, 0.027, 0.006, 'y', 1.400, 0.3725, Z(0.520), 18); hexAt(sf, M.steelDark, [1.400, 0.1795, Z(0.522)], V(0, -1, 0), 0.0118, 0.011);
    // rear body mount with its large washer
    lathe(sf, m, [[0.034, 0.232], [0.031, 0.240], [0.027, 0.270], [0.028, 0.292]], 'y', 0.966, 0, Z(0.415), 22); cyl(sf, M.rubber, 0.029, 0.029, 0.008, 'y', 0.966, 0.296, Z(0.415), 20);
    cyl(sf, M.steelDark, 0.026, 0.026, 0.003, 'y', 0.966, 0.1815, Z(0.415), 20); hexAt(sf, M.steelDark, [0.966, 0.180, Z(0.415)], V(0, -1, 0), 0.0118, 0.011);
    // stay plate between the rear mount and the floor
    extrude(sf, m, shape(zz(roundPoly([[1.000, 0.395, 0.01], [0.992, 0.452, 0.014], [0.905, 0.462, 0.014], [0.905, 0.412, 0.014], [0.945, 0.385, 0.01]], 3)).map(([x, z]) => [x, -z])), 0.004, 'y', 0, 0.1795, 0);
    for (const [x, z] of [[0.918, 0.426], [0.918, 0.448]]) hexAt(sf, M.steelDark, [x, 0.1775, Z(z)], V(0, -1, 0), 0.0065, 0.006);
    // rack mounting bosses
    cyl(sf, m, 0.021, 0.024, 0.036, 'y', RK.x - 0.052, 0.254, s > 0 ? 0.205 : -0.255, 18);
  }
  // mouth of the pocket that takes the lower torque rod (its bolt comes up through the floor of the subframe)
  ring(sf, M.steelDark, 0.0125, 0.0225, 0.0025, 'y', 1.072, 0.1808, -0.198, 20);

  // anti-roll bar: behind the rack, clamped to the top of the subframe, ends swept forward beside the wheels
  const ab = part('fs_arb', 'Front anti-roll bar', 'fsusp',
    'Torsion bar that links the two front struts through drop links. When the car leans in a corner it twists and pushes the outer side up, reducing body roll. It is clamped to the back of the subframe in two rubber bushes.', root,
    { explode: V(-0.2, -0.18, 0) });
  const half = [[0.992, 0.268, 0.24], [0.994, 0.268, 0.325], [1.012, 0.272, 0.372], [1.062, 0.283, 0.425], [1.130, 0.290, 0.492], [1.176, 0.294, 0.540], [1.196, 0.296, 0.560]];
  tube(ab, M.spring, [...half.slice().reverse().map(([a, b, c]) => [a, b, -c]), [0.992, 0.268, 0], ...half], 0.0112, 76, 9, false, 0.35);
  for (const s of [1, -1]) {
    const z = s * 0.285;
    ring(ab, M.rubber, 0.0112, 0.0215, 0.034, 'z', 0.992, 0.268, z, 18);
    torus(ab, M.steelDark, 0.0235, 0.0032, 'z', 0.992, 0.268, z, 16, 6, PI, 0, 0, 0);
    for (const dx of [-0.030, 0.030]) { rbx(ab, M.steelDark, 0.022, 0.005, 0.030, 0.0015, 0.992 + dx, 0.2475, z); hexAt(ab, M.steelDark, [0.992 + dx, 0.250, z], V(0, 1, 0), 0.0068, 0.007); }
    // flattened end with the eye for the drop link pin
    limb(ab, M.spring, [[1.186, 0.295, s * 0.5500, 0.0112, 0.0112], [1.200, 0.297, s * 0.5570, 0.014, 0.0075], [1.214, 0.298, s * 0.5610, 0.0155, 0.0060]], V(0, 1, 0), 4, 10);
  }
  // drop links (re-aimed every frame), a ball joint at each end with its pin across the car
  for (const C of A.front) {
    const s = C.s, sid = C.sid;
    const dl = part('fs_droplink_' + sid, (s > 0 ? 'Right' : 'Left') + ' front anti-roll bar link', 'fsusp',
      'Long drop link with a small ball joint at each end, connecting the anti-roll bar to the strut. A worn link is the usual cause of a light knocking from the front over small bumps.', root,
      { explode: V(-0.08, -0.05, s * 0.15) });
    const a0 = V(1.214, 0.298, s * 0.5810), b0 = C.link0.clone(), L0 = a0.distanceTo(b0);
    const g = dyn(grp(dl, a0.x, a0.y, a0.z));
    cyl(g, M.steelDark, 0.0056, 0.0056, L0 - 0.03, 'y', 0, L0 / 2, 0, 9);
    for (const [y, dir] of [[0, -s], [L0, s]]) {
      cyl(g, M.steelDark, 0.0135, 0.0135, 0.016, 'z', 0, y, -dir * 0.002, 16);
      lathe(g, M.rubber, zprof([[0.0125, 0.0055], [0.0140, 0.0080], [0.0115, 0.0110], [0.0075, 0.0125]], dir), 'z', 0, y, 0, 14);
      cyl(g, M.steel, 0.0050, 0.0050, 0.024, 'z', 0, y, dir * 0.021, 8);
    }
    hexAt(g, M.steelDark, [0, 0, -s * 0.0262], V(0, 0, -s), 0.0082, 0.008);
    A.dlinks.push({ C, g, a0, b0, L0 });
  }
}

// ---------------------------------------------------------------- animation
const _q = new THREE.Quaternion(), _v = V(), _w = V(), _d = V();
function updateChassis(A, state) {
  const wa = state.wheelAngle || 0;
  for (const g of A.spins) g.rotation.z = -wa;
  const st = clamp(state.steer || 0, -0.6, 0.6);
  // Ackermann: the inside wheel turns a little more than the outside one
  const tr = 1.535;
  for (const C of A.front) {
    let a = st;
    if (Math.abs(st) > 1e-4) {
      const R = WB / Math.tan(Math.abs(st));
      const inner = (st > 0) === (C.s < 0);
      const ack = Math.atan(WB / (R + (inner ? -tr / 2 : tr / 2)));
      a = Math.sign(st) * lerp(Math.abs(st), ack, 0.5);
    }
    C.angle = a;
    C.steerG.quaternion.setFromAxisAngle(C.kAx, a);
  }
  // rack slide follows the steering arms
  let slide = 0;
  for (const t of A.trods) {
    t.E = t.C.eye0.clone().sub(t.C.Pb).applyQuaternion(t.C.steerG.quaternion).add(t.C.Pb);
    slide += (t.E.z - t.C.eye0.z) / A.trods.length;
  }
  for (const t of A.trods) {
    const J = _v.copy(t.J0); J.z += slide;
    const H = t.E.clone().add(V(0, -0.023, 0));
    _d.copy(H).sub(J);
    const L = _d.length();
    t.rg.position.copy(J);
    t.rg.quaternion.setFromUnitVectors(YAX, _d.normalize());
    t.rg.scale.set(1, L / t.L0, 1);
    t.te.position.copy(H);
    t.te.rotation.y = Math.atan2(-(J.z - H.z), J.x - H.x);
  }
  for (const g of A.gaiters) g.m.scale.z = Math.max(0.3, (g.len + g.s * slide) / g.len);
  for (const l of A.dlinks) {
    const B = l.b0.clone().sub(l.C.Pb).applyQuaternion(l.C.steerG.quaternion).add(l.C.Pb);
    _d.copy(B).sub(l.a0);
    const L = _d.length();
    l.g.quaternion.setFromUnitVectors(YAX, _d.normalize());
    l.g.scale.set(1, L / l.L0, 1);
  }
  if (A.ishaft) for (const g of A.ishaft) g.rotation.y = st * 15;
}

// ---------------------------------------------------------------- entry point
export function buildChassis(ctx) {
  const root = ctx.root;
  T = makeMats();
  const A = { spins: [], rearSpins: [], front: [], trods: [], dlinks: [], gaiters: [], ishaft: null };
  const tpl = {
    wheel: wheelTemplate(),
    discF: discTemplate(0.150, 0.094, -0.045, 0.025, true, 0.079, 36),
    discR: discTemplate(0.140, 0.090, -0.038, 0.011, false, 0.074, 0),
    hubF: hubTemplate(false), hubR: hubTemplate(true),
  };
  tpl.spare = spareTemplate();
  buildFront(root, A, tpl);
  buildSteering(root, A);
  buildFrontSubframe(root, A);
  if (typeof buildRear === 'function') buildRear(root, A, tpl);
  if (typeof buildBrakeSystem === 'function') buildBrakeSystem(root, A);
  if (typeof buildStructure === 'function') buildStructure(root, A, tpl);
  if (typeof buildFuel === 'function') buildFuel(root, A);
  updateChassis(A, { wheelAngle: 0, steer: 0 });
  return { front: A.front, spins: A.spins, rearSpins: A.rearSpins, update(state, dt) { updateChassis(A, state); } };
}

// ---------------------------------------------------------------- rear suspension (Control Blade multi-link) and rear brakes
const RB = { calA: 150 * D2R, earA: [122 * D2R, 178 * D2R] };
const WHEEL_DESC = 'The UK SE specification pairs a five-spoke Sculptor alloy with a 205/50 R17 tyre. The nominal unloaded diameter is 636.8 mm. Optional 16-inch wheels were also available.';
const WHEEL_SPECS = SP({ Tyre: '205/50 R17 89W', Rim: '17 x 7J, offset ET52.5', 'Bolt pattern': '5 x 108 mm', 'Centre bore': '63.4 mm' });
function buildRear(root, A, tpl) {
  A.rear = [];
  for (const s of [1, -1]) {
    const sid = s > 0 ? 'rr' : 'rl', Cap = s > 0 ? 'Rear right' : 'Rear left';
    const Z = (z) => s * z;
    const C = { s, sid };
    A.rear.push(C);
    const wh = part('wh_' + sid, Cap + ' wheel and tyre', 'wheels', WHEEL_DESC, root, { explode: V(0, 0, s * 0.45), specs: WHEEL_SPECS });
    const wsp = dyn(grp(wh, RX, WY, Z(RTZ)));
    const wm = tpl.wheel.clone(); if (s < 0) wm.rotation.y = PI; wsp.add(wm);
    A.rearSpins.push(wsp);
    const dp = part('br_disc_' + sid, Cap + ' brake disc', 'brakes',
      'Solid cast iron disc, about 280 mm across. The rear brakes do much less of the work than the fronts, so the discs last longer, but on gently driven cars they often rust and lip around the edge instead of wearing.', root,
      { explode: V(0, 0.02, s * 0.3), specs: SP({ Type: 'Solid', Diameter: 'about 280 mm' }) });
    const dsp = dyn(grp(dp, RX, WY, Z(RHZ)));
    const dm = tpl.discR.clone(); if (s < 0) dm.rotation.y = PI; dsp.add(dm);
    A.rearSpins.push(dsp);
    const hp = part('rs_hub_' + sid, Cap + ' hub and wheel bearing', 'rsusp',
      'Sealed hub bearing unit bolted to the rear knuckle. The rear wheels are not driven, so there is no driveshaft, just a pressed-in dust cap. The bearing is replaced as a complete unit if it rumbles.', root,
      { explode: V(0, 0, s * 0.2) });
    const hsp = dyn(grp(hp, RX, WY, Z(RHZ)));
    const hm = tpl.hubR.clone(); if (s < 0) hm.rotation.y = PI; hsp.add(hm);
    A.rearSpins.push(hsp);
    buildRearCaliper(root, s, sid, Cap, C);
    buildRearKnuckle(root, s, sid, Cap, C);
    buildRearLinks(root, s, sid, Cap, C);
  }
  buildRearSubframe(root, A);
}

function buildRearCaliper(root, s, sid, Cap, C) {
  const cal = part('br_caliper_' + sid, Cap + ' brake caliper', 'brakes',
    'Single-piston sliding caliper with the handbrake built in. Pulling the handbrake lever turns the sprung arm on the back, and a cam and screw inside push the pads on mechanically, so there are no separate handbrake shoes. When fitting new pads the piston has to be wound back in, not pushed.', root,
    { explode: V(-0.08, 0.12, s * 0.22), specs: SP({ Type: 'Single piston, sliding', Handbrake: 'Integrated in the caliper' }) });
  const zc = -0.038, u0 = zc - 0.0055, u1 = zc + 0.0055, ci = M.caliper;
  const g0 = sideGrp(cal, RX, WY, s * RHZ, s), g = grp(g0); g.rotation.z = sa(RB.calA, s);
  const up = s > 0 ? -1 : 1;
  for (const sg of [-1, 1]) {
    const lo = Math.min(sg * 5.5, sg * 19.5) * D2R, hi = Math.max(sg * 5.5, sg * 19.5) * D2R;
    arcSolid(g, ci, [[0.1445, u0 - 0.018], [0.1445, u1 + 0.0135], [0.158, u1 + 0.0135], [0.1625, u1 + 0.007], [0.1630, u0 - 0.008], [0.158, u0 - 0.018]], lo, hi, 4);
    arcSolid(g, ci, [[0.099, u1 + 0.0125], [0.099, u1 + 0.018], [0.105, u1 + 0.022], [0.142, u1 + 0.0225], [0.142, u1 + 0.0125]], Math.min(sg * 3, sg * 17) * D2R, Math.max(sg * 3, sg * 17) * D2R, 3);
    limb(g, ci, [[0.112, sg * 0.016, u0 - 0.028, 0.011, 0.012], [0.108, sg * 0.036, u0 - 0.027, 0.009, 0.010], [0.102, sg * 0.0545, u0 - 0.027, 0.010, 0.0105]], V(0, 0, 1), 5, 8);
    cyl(g, ci, 0.0105, 0.0105, 0.030, 'z', 0.101, sg * 0.0565, u0 - 0.028, 12);
    lathe(g, M.rubber, [[0.0005, -0.015], [0.0075, -0.014], [0.0092, -0.011], [0.0092, -0.004], [0.0078, 0]], 'z', 0.101, sg * 0.0565, u0 - 0.043, 10);
    ring(g, M.rubber, 0.0045, 0.0085, 0.009, 'z', 0.101, sg * 0.0565, u0 - 0.0085, 10);
  }
  arcSolid(g, ci, [[0.126, u1 + 0.0125], [0.126, u1 + 0.0215], [0.131, u1 + 0.0240], [0.151, u1 + 0.0235], [0.1600, u1 + 0.016], [0.1600, u1 + 0.0125]], -19.5 * D2R, 19.5 * D2R, 7);
  arcSolid(g, ci, [[0.092, u0 - 0.015], [0.160, u0 - 0.015], [0.160, u0 - 0.021], [0.148, u0 - 0.031], [0.102, u0 - 0.033], [0.092, u0 - 0.026]], -17 * D2R, 17 * D2R, 6);
  lathe(g, ci, [[0.0005, -0.052], [0.018, -0.0515], [0.0245, -0.047], [0.0262, -0.038], [0.0265, -0.028]], 'z', 0.114, 0, u0, 24);
  cyl(g, M.steel, 0.0195, 0.0195, 0.008, 'z', 0.114, 0, u0 - 0.013, 20);
  tube(g, M.steel, [[-21, 0.146], [-14, 0.138], [-8, 0.119], [-3, 0.112], [3, 0.112], [8, 0.119], [14, 0.138], [21, 0.146]].map(([a, r]) => [Math.cos(a * D2R) * r, Math.sin(a * D2R) * r, u1 + 0.0250]), 0.0014, 22, 5);
  rod(g, M.steel, [0.131, up * 0.024, u0 - 0.036], [0.143, up * 0.031, u0 - 0.045], 0.0033, 8);
  rod(g, M.rubber, [0.142, up * 0.0305, u0 - 0.0445], [0.150, up * 0.035, u0 - 0.050], 0.0044, 8);
  // handbrake mechanism in car axes: tapered housing standing on the back of the caliper, lever and return spring on top
  const ca = RB.calA, hx = RX + Math.cos(ca) * 0.110, hy = WY + Math.sin(ca) * 0.110, hz = RHZ + u0 - 0.063, h = grp(cal, hx, hy, s * hz);
  lathe(h, ci, [[0.0005, -0.043], [0.0215, -0.042], [0.0225, -0.036], [0.0185, 0.010], [0.0195, 0.013], [0.0195, 0.019], [0.0005, 0.019]], 'y', 0, 0, 0, 20);
  rbx(h, ci, 0.030, 0.040, 0.030, 0.006, 0, -0.014, s * 0.020);
  extrude(h, M.zinc, shape(hullCircles([[0, 0, 0.0165], [0.036, -s * 0.004, 0.0068]], 12)), 0.0035, 'y', 0, 0.0218, 0);
  rbx(h, M.zinc, 0.010, 0.012, 0.014, 0.002, 0.037, 0.0285, s * 0.004);
  const sprg = []; for (let i = 0; i <= 44; i++) { const a = (i / 44) * PI * 2 * 3.6; sprg.push([Math.cos(a) * 0.0125, 0.0265 + i / 44 * 0.0150, Math.sin(a) * 0.0125]); }
  tube(h, M.steelDark, [[0.034, 0.0265, s * 0.012], ...sprg, [-0.014, 0.0410, s * 0.018]], 0.0016, 58, 5);
  cyl(h, M.steelDark, 0.0052, 0.0052, 0.010, 'y', 0, 0.0265, 0, 6);
  // cable abutment arm; cable and hose ends for the parts that attach here
  rbx(h, ci, 0.012, 0.030, 0.006, 0.002, 0.062, 0.018, s * 0.006); limb(h, ci, [[0.012, -0.006, s * 0.006, 0.010, 0.005], [0.040, -0.002, s * 0.007, 0.008, 0.005], [0.062, 0.006, s * 0.006, 0.008, 0.005]], V(0, 1, 0), 5, 8);
  C.lever = V(hx + 0.037, hy + 0.0285, s * (hz + 0.004)); C.abut = V(hx + 0.062, hy + 0.0285, s * (hz + 0.006));
  C.banjo = V(RX + Math.cos(ca) * 0.128 + 0.012, WY + Math.sin(ca) * 0.128 - 0.004, s * (RHZ + u0 - 0.050));
  cyl(cal, M.steel, 0.0072, 0.0072, 0.010, 'z', C.banjo.x, C.banjo.y, C.banjo.z, 6);

  const car = part('br_carrier_' + sid, Cap + ' caliper carrier', 'brakes',
    'Bracket bolted to the rear knuckle that holds the pads and takes the braking load. The caliper slides on pins that run in it.', root,
    { explode: V(-0.06, 0.06, s * 0.16) });
  const h0 = sideGrp(car, RX, WY, s * RHZ, s), hh = grp(h0); hh.rotation.z = sa(RB.calA, s);
  arcSolid(hh, M.iron, [[0.0845, u0 - 0.0145], [0.0845, u0 - 0.006], [0.0905, u0 - 0.004], [0.100, u0 - 0.004], [0.100, u0 - 0.0145]], -29 * D2R, 29 * D2R, 9);
  for (const sg of [-1, 1]) {
    const lo = Math.min(sg * 21, sg * 29) * D2R, hi = Math.max(sg * 21, sg * 29) * D2R;
    arcSolid(hh, M.iron, [[0.092, u0 - 0.0145], [0.092, u0 - 0.004], [0.1425, u0 - 0.004], [0.1425, u1 + 0.004], [0.108, u1 + 0.004], [0.108, u1 + 0.013], [0.113, u1 + 0.0148], [0.153, u1 + 0.0148], [0.157, u1 + 0.009], [0.157, u0 - 0.010], [0.153, u0 - 0.0145]], lo, hi, 3);
    const a = sg * 25 * D2R; cyl(hh, M.iron, 0.013, 0.013, 0.014, 'z', Math.cos(a) * 0.098, Math.sin(a) * 0.098, u0 - 0.0115, 12);
  }
  const pads = part('br_pads_' + sid, Cap + ' brake pads', 'brakes',
    'Inner and outer rear pads. They are thinner than the fronts because the rear brakes do less work.', root,
    { explode: V(-0.04, 0.2, s * 0.1) });
  const q0 = sideGrp(pads, RX, WY, s * RHZ, s), q = grp(q0); q.rotation.z = sa(RB.calA, s);
  for (const [z0, z1, p0, p1] of [[u0 - 0.0080, u0 - 0.0002, u0 - 0.0122, u0 - 0.0080], [u1 + 0.0002, u1 + 0.0080, u1 + 0.0080, u1 + 0.0122]]) {
    arcSolid(q, T.padF, [[0.096, z0], [0.136, z0], [0.136, z1], [0.096, z1]], -16.5 * D2R, 16.5 * D2R, 5);
    arcSolid(q, M.steelDark, [[0.0925, p0], [0.1385, p0], [0.1385, p1], [0.0925, p1]], -18 * D2R, 18 * D2R, 6);
    for (const sg of [-1, 1]) arcSolid(q, M.steelDark, [[0.110, p0], [0.122, p0], [0.122, p1], [0.110, p1]], Math.min(sg * 18, sg * 20.7) * D2R, Math.max(sg * 18, sg * 20.7) * D2R, 1);
  }
}

// Rear suspension points for the right-hand side: [x, y, z]
const RS = {
  up: [-1.262, 0.472, 0.688], upIn: [-1.238, 0.372, 0.358], toe: [-1.212, 0.204, 0.684], toeIn: [-1.172, 0.252, 0.352],
  low: [-1.385, 0.172, 0.694], lowIn: [-1.420, 0.226, 0.215], spring: [-1.400, 0.505], sy0: 0.1705, sy1: 0.4180,
  dmpL: [-1.450, 0.216, 0.634], dmpU: [-1.430, 0.660, 0.608], bush: [-0.860, 0.305, 0.640],
};
// a group in which [x, z] outlines are drawn as [x, -y] and heights run across the car
const wallGrp = (p) => { const g = grp(p); g.rotation.x = PI / 2; return g; };
const flipY = (o) => o.map(([x, y, r]) => [x, -y, r]);

function buildRearKnuckle(root, s, sid, Cap, C) {
  const Z = (z) => s * z, ir = M.iron, d = T.subDS;
  const k = part('rs_knuckle_' + sid, Cap + ' knuckle', 'rsusp',
    'Pressed and welded upright that carries the hub bearing and ties all the rear links together: the trailing blade at the front, the upper and lower arms, the track rod and the damper. Its position sets the rear camber and toe.', root,
    { explode: V(0, 0, s * 0.13) });
  // bearing seat with its four bolts
  lathe(k, ir, zprof([[0.0400, -0.028], [0.0540, -0.028], [0.0585, -0.023], [0.0585, 0.010], [0.0660, 0.014], [0.0660, 0.024], [0.0400, 0.024]], s), 'z', RX, WY, Z(0.730), 32);
  for (let i = 0; i < 4; i++) { const a = PI / 4 + i * PI / 2; hexAt(k, M.steelDark, [RX + Math.cos(a) * 0.058, WY + Math.sin(a) * 0.058, Z(0.7135)], V(0, 0, -s), 0.0078, 0.0075); }
  // upright pressing, dished towards the car, with the hole for the bearing
  const w = wallGrp(k), hole = circlePts(RX, -WY, 0.045, 22);
  const out = roundPoly(flipY([[-1.232, 0.505, 0.018], [-1.296, 0.505, 0.018], [-1.318, 0.440, 0.04], [-1.392, 0.392, 0.05], [-1.404, 0.300, 0.05], [-1.470, 0.232, 0.018], [-1.462, 0.192, 0.018], [-1.418, 0.148, 0.02], [-1.352, 0.148, 0.02], [-1.330, 0.205, 0.05], [-1.262, 0.228, 0.03], [-1.243, 0.178, 0.018], [-1.184, 0.178, 0.018], [-1.176, 0.262, 0.03], [-1.196, 0.380, 0.04]]), 4);
  pressing(w, d, out, Z(0.7145), Z(0.7255), 0.004, [hole]);
  loft(w, d, [lift(inset(out, 0.0004), Z(0.722)), lift(inset(out, 0.001), Z(0.704)), lift(inset(out, 0.004), Z(0.7035)), lift(inset(out, 0.0045), Z(0.716))], true); // edge flange
  // forks for the links, with through bolts along the car
  for (const [q, hh] of [[RS.up, 0.026], [RS.toe, 0.024], [RS.low, 0.026]]) {
    const [x, y, z] = q;
    for (const dx of [-0.026, 0.026]) { const o = roundPoly([[-(0.722 - z), -hh, 0.004], [0.026, -hh, 0.018], [0.026, hh, 0.018], [-(0.722 - z), hh, 0.004]].map(([zz, yy, r]) => [zz * s, yy, r]), 4); extrude(k, d, shape(o), 0.005, 'x', x + dx, y, Z(z)); }
    rod(k, M.steelDark, [x - 0.030, y, Z(z)], [x + 0.030, y, Z(z)], 0.006, 8);
    hexAt(k, M.steelDark, [x + 0.0285, y, Z(z)], V(1, 0, 0), 0.0094, 0.009); hexAt(k, M.steelDark, [x - 0.0285, y, Z(z)], V(-1, 0, 0), 0.0090, 0.008, 0.005);
  }
  // damper mounting: a boss on the rear corner with the bolt pointing inboard
  const [px, py, pz] = RS.dmpL;
  limb(k, ir, [[-1.440, 0.222, Z(0.712), 0.018, 0.018], [px, py, Z(0.690), 0.016, 0.016], [px, py, Z(0.660), 0.0145, 0.0145]], V(0, 1, 0), 5, 10);
  cyl(k, M.steelDark, 0.0075, 0.0075, 0.060, 'z', px, py, Z(0.640), 10); hexAt(k, M.steelDark, [px, py, Z(pz - 0.0205)], V(0, 0, -s), 0.0105, 0.010);
  // caliper lugs
  for (const da of [-25, 25]) { const a = RB.calA + da * D2R, x = RX + Math.cos(a) * 0.098, y = WY + Math.sin(a) * 0.098; cyl(k, ir, 0.0135, 0.0135, 0.020, 'z', x, y, Z(0.7385), 14); limb(k, ir, [[RX + Math.cos(a) * 0.056, WY + Math.sin(a) * 0.056, Z(0.7365), 0.010, 0.012], [x, y, Z(0.7365), 0.0085, 0.012]], V(0, 0, 1), 2, 8); hexAt(k, M.steelDark, [x, y, Z(0.7285)], V(0, 0, -s), 0.0080, 0.0080); }
  C.wss = V(RX + 0.034, WY + 0.040, Z(0.718));
  // splash shield, open at the caliper
  const g0 = sideGrp(k, RX, WY, Z(0.7600), s), at = (a, r, z) => [r * Math.cos(sa(a, s)), r * Math.sin(sa(a, s)), z], n = 32, rows = [];
  for (const [r, z] of [[0.068, -0.010], [0.076, -0.003], [0.098, -0.003], [0.101, -0.0055], [0.109, -0.0055], [0.112, -0.003], [0.1405, -0.003], [0.1450, 0.003]]) rows.push(Array.from({ length: n + 1 }, (_, i) => at(lerp(192, 468, i / n) * D2R, r, z)));
  loft(g0, T.zincDS, rows, false);

  // trailing blade: tall at the knuckle, tapering to the front bush, with a long swage, a slot and drain holes
  const bl = part('rs_blade_' + sid, Cap + ' trailing arm', 'rsusp',
    'Flat pressed-steel arm welded to the knuckle at the back and carried in a rubber bush on the body ahead of the wheel. It is stiff fore and aft but can flex sideways, so it locates the wheel lengthways while the transverse links control camber and toe. The front bush is a common wear item.', root,
    { explode: V(0.18, -0.06, s * 0.06) });
  const bw = wallGrp(bl), [bx, by, bz] = RS.bush;
  // the blade runs outwards from the bush to the knuckle, so its height across the car follows x
  const zb = (x) => Z(lerp(bz, 0.7145, sstep((-1.02 - x) / 0.17)));
  const bo = densify(roundPoly(flipY([[-1.236, 0.402, 0.01], [-1.236, 0.246, 0.01], [-1.130, 0.250, 0.06], [-0.985, 0.258, 0.06], [-0.905, 0.250, 0.03], [-0.812, 0.262, 0.045], [-0.804, 0.342, 0.045], [-0.905, 0.360, 0.03], [-1.000, 0.350, 0.06], [-1.130, 0.366, 0.06]]), 5), 0.022);
  const bh = [circlePts(bx, -by, 0.0345, 20), roundPoly(flipY([[-1.128, 0.296, 0.007], [-1.092, 0.296, 0.007], [-1.092, 0.282, 0.007], [-1.128, 0.282, 0.007]]), 3), circlePts(-1.066, -0.290, 0.0065, 10), circlePts(-0.972, -0.332, 0.0060, 10)];
  sheetF(bw, d, inset(bo, 0.003), bh, (x) => zb(x));
  const at3 = (o, dz) => o.map(([x, z]) => [x, zb(x) + dz * s, z]);
  loft(bw, d, [at3(inset(bo, 0.003), 0), at3(inset(bo, 0.0008), -0.002), at3(bo, -0.006), at3(bo, -0.020), at3(inset(bo, 0.002), -0.020)], true);
  const sw = roundPoly(flipY([[-1.120, 0.334, 0.008], [-0.940, 0.314, 0.008], [-0.940, 0.298, 0.008], [-1.120, 0.312, 0.008]]), 3);
  loft(bw, d, [at3(sw, 0.0002), at3(inset(sw, 0.004), 0.006), at3(inset(sw, 0.0075), 0.0065)], true);
  bush(bl, 0.0075, 0.0305, 0.046, 'z', bx, by, Z(bz), M.subframe);
  // body bracket and bolt for the front bush
  for (const dz of [-0.034, 0.034]) { const o = roundPoly([[-0.036, -0.030, 0.016], [0.036, -0.030, 0.016], [0.052, 0.092, 0.006], [-0.052, 0.092, 0.006]], 4); extrude(bl, d, shape(o), 0.0045, 'z', bx, by, Z(bz + dz)); }
  rbx(bl, M.subframe, 0.122, 0.005, 0.096, 0.002, bx, 0.398, Z(bz));
  rod(bl, M.steelDark, [bx, by, Z(bz - 0.040)], [bx, by, Z(bz + 0.040)], 0.0072, 10);
  hexAt(bl, M.steelDark, [bx, by, Z(bz - 0.0365)], V(0, 0, -s), 0.0110, 0.010); hexAt(bl, M.steelDark, [bx, by, Z(bz + 0.0365)], V(0, 0, s), 0.0110, 0.010, 0.006);
  for (const dx of [-0.047, 0.047]) hexAt(bl, M.steelDark, [bx + dx, 0.3955, Z(bz)], V(0, -1, 0), 0.0085, 0.008);
  C.zb = (x) => Math.abs(zb(x));
}

function buildRearLinks(root, s, sid, Cap, C) {
  const Z = (z) => s * z, d = T.subDS, m = M.subframe;
  // upper arm: a curved channel that dips under the body side member
  const ua = part('rs_upperarm_' + sid, Cap + ' upper arm', 'rsusp',
    'Curved transverse link at the top of the knuckle; it dips in the middle to clear the body. Together with the lower arm it sets the rear camber, and its length is chosen so the wheel leans into corners slightly as the suspension compresses.', root,
    { explode: V(0, 0.14, s * 0.06) });
  const [ux, uy, uz] = RS.up, [vx, vy, vz] = RS.upIn;
  limb(ua, m, [[vx, vy, Z(vz + 0.012), 0.017, 0.015], [vx - 0.003, vy - 0.026, Z(vz + 0.052), 0.0215, 0.016], [-1.249, 0.338, Z(0.470), 0.0250, 0.0165], [-1.253, 0.350, Z(0.545), 0.0250, 0.0165], [-1.258, 0.398, Z(0.625), 0.0215, 0.016], [ux, uy - 0.012, Z(uz - 0.016), 0.0165, 0.015]], V(0, 1, 0), 22, 12, 0.55);
  bush(ua, 0.006, 0.0195, 0.040, 'x', vx, vy, Z(vz), m); bush(ua, 0.006, 0.0165, 0.040, 'x', ux, uy, Z(uz), m);
  // lower arm (spring link)
  const la = part('rs_lowerarm_' + sid, Cap + ' lower arm (spring link)', 'rsusp',
    'Large pressed-steel transverse arm. The coil spring sits in the round cup, so it takes most of the car\'s weight at this corner, and the anti-roll bar also connects to it. Check the cup for rust and the bushes for splits.', root,
    { explode: V(0, -0.18, s * 0.06) });
  const [ox, oy, oz] = RS.low, [ix, iy, iz] = RS.lowIn, [sx, sz] = RS.spring;
  const yc = (z) => lerp(iy, oy, clamp((Math.abs(z) - iz) / (oz - iz), 0, 1)), zz = (o) => o.map(([x, z]) => [x, s * z]);
  const ao = zz(roundPoly([[-1.396, 0.232, 0.010], [-1.444, 0.232, 0.010], [-1.458, 0.330, 0.06], [-1.482, 0.425, 0.05], [-1.489, 0.505, 0.06], [-1.480, 0.590, 0.05], [-1.440, 0.655, 0.05], [-1.408, 0.677, 0.008], [-1.362, 0.677, 0.008], [-1.330, 0.650, 0.05], [-1.314, 0.590, 0.05], [-1.309, 0.505, 0.06], [-1.317, 0.425, 0.05], [-1.352, 0.330, 0.06]], 4));
  const cupR = 0.0745, cup = zz(circlePts(sx, sz, cupR, 26)), eye = zz(circlePts(sx, sz, 0.034, 26)), at = (o, y) => o.map(([x, z]) => [x, y(x, z), z]);
  const lo = (x, z) => yc(z) - 0.013, hi = (x, z) => yc(z) + 0.015, yb = 0.1635, scale = (o, k) => o.map(([x, z]) => [sx + (x - sx) * k, s * sz + (z - s * sz) * k]);
  // open channel: bottom sheet, turned-up edge with a small lip, and the spring cup sunk through it
  sheetF(la, d, inset(ao, 0.005), [cup, zz(circlePts(-1.372, 0.300, 0.008, 12)), zz(circlePts(-1.392, 0.640, 0.007, 12))], lo);
  loft(la, d, [at(inset(ao, 0.005), lo), at(inset(ao, 0.0012), (x, z) => lo(x, z) + 0.002), at(ao, (x, z) => lo(x, z) + 0.007), at(ao, hi), at(inset(ao, -0.004), (x, z) => hi(x, z) + 0.001)], true);
  loft(la, d, [at(cup, lo), at(scale(cup, 0.965), (x, z) => yb + 0.008), at(scale(cup, 0.90), () => yb), at(scale(cup, 0.60), () => yb), at(scale(eye, 1.12), () => yb + 0.001), at(eye, () => yb + 0.006)], true);
  // stiffening swage towards the inner end
  const sg = zz(roundPoly([[-1.398, 0.275, 0.012], [-1.430, 0.275, 0.012], [-1.436, 0.395, 0.016], [-1.382, 0.395, 0.016]], 4));
  loft(la, d, [at(sg, (x, z) => lo(x, z) - 0.0004), at(inset(sg, 0.006), (x, z) => lo(x, z) + 0.007)], true); sheetF(la, d, inset(sg, 0.006), [], (x, z) => lo(x, z) + 0.007);
  bush(la, 0.0065, 0.0235, 0.046, 'x', ix, iy, Z(iz), m); bush(la, 0.0065, 0.0185, 0.040, 'x', ox, oy, Z(oz), m);
  limb(la, m, [[ix, iy, Z(iz + 0.020), 0.013, 0.021], [ix, yc(0.262), Z(0.262), 0.012, 0.022]], V(0, 1, 0), 2, 10, 0.6); limb(la, m, [[ox, oy, Z(oz - 0.016), 0.013, 0.020], [ox, yc(0.655), Z(0.655), 0.012, 0.022]], V(0, 1, 0), 2, 10, 0.6);
  // bump stop on the arm and the bracket for the anti-roll bar link
  lathe(la, M.rubber, [[0.016, 0.182], [0.0165, 0.196], [0.014, 0.214], [0.009, 0.228], [0.0005, 0.232]], 'y', -1.335, 0, Z(0.612), 16);
  rbx(la, m, 0.034, 0.005, 0.040, 0.002, -1.372, yc(0.408) - 0.0155, Z(0.408)); rbx(la, m, 0.034, 0.024, 0.004, 0.0015, -1.372, yc(0.408) - 0.027, Z(0.426));
  C.armLink = V(-1.372, yc(0.408) - 0.030, Z(0.426));
  // coil spring between the cup and the seat under the subframe arm
  const sp = part('rs_spring_' + sid, Cap + ' coil spring', 'rsusp',
    'The rear spring sits on its own between the lower arm and the body, away from the damper, which leaves more room in the boot. It is held in place only by its seats, so it can come out once the lower arm is lowered.', root,
    { explode: V(0, 0.2, s * 0.12) });
  const cg = coilGeo(0.0585, 0.0064, RS.sy1 - RS.sy0 - 0.014, 5.6, 100); addMesh(sp, cg, M.spring, sx, RS.sy0 + 0.0072, Z(sz));
  ring(sp, M.rubber, 0.046, 0.067, 0.004, 'y', sx, RS.sy0 - 0.0045, Z(sz), 26); lathe(sp, M.rubber, [[0.046, 0], [0.067, 0], [0.069, 0.004], [0.046, 0.007]], 'y', sx, RS.sy1 - 0.006, Z(sz), 26);
  // track rod: a forged bar with an eye at each end
  const tl = part('rs_toelink_' + sid, Cap + ' track rod', 'rsusp',
    'Bar in front of the lower arm that stops the wheel steering itself as the suspension moves. The rear tracking is set with an eccentric bolt at its inner end.', root,
    { explode: V(0.1, -0.12, s * 0.08) });
  const [tx, ty, tz] = RS.toe, [wx, wy, wz] = RS.toeIn;
  limb(tl, m, [[wx, wy, Z(wz + 0.012), 0.0185, 0.015], [wx - 0.006, wy - 0.007, Z(wz + 0.055), 0.0145, 0.013], [(wx + tx) / 2, (wy + ty) / 2, Z((wz + tz) / 2), 0.0120, 0.012], [tx + 0.006, ty + 0.007, Z(tz - 0.055), 0.0135, 0.013], [tx, ty, Z(tz - 0.012), 0.0170, 0.015]], V(0, 1, 0), 14, 10, 0.6);
  bush(tl, 0.006, 0.0185, 0.036, 'x', wx, wy, Z(wz), m); bush(tl, 0.006, 0.0165, 0.038, 'x', tx, ty, Z(tz), m);
  cyl(tl, M.zinc, 0.0165, 0.0165, 0.003, 'x', wx + 0.0345, wy, Z(wz), 18); cyl(tl, M.zinc, 0.0165, 0.0165, 0.003, 'x', wx - 0.0345, wy, Z(wz), 18);
  // damper
  const dp = part('rs_damper_' + sid, Cap + ' damper', 'rsusp',
    'Gas-filled telescopic damper bolted to the back of the knuckle at the bottom and to the body inside the wheel arch at the top. It only controls how fast the suspension moves; the separate coil spring carries the weight.', root,
    { explode: V(-0.08, 0.26, s * 0.06) });
  const Pl = V(RS.dmpL[0], RS.dmpL[1], Z(RS.dmpL[2])), Pu = V(RS.dmpU[0], RS.dmpU[1], Z(RS.dmpU[2])), dL = Pl.distanceTo(Pu);
  const df = frameGrp(dp, Pl, Pu.clone().sub(Pl), V(0, 0, 1));
  ring(df, T.paint, 0.0165, 0.0195, 0.034, 'z', 0, 0, 0, 20); ring(df, M.rubber, 0.0080, 0.0165, 0.032, 'z', 0, 0, 0, 16);
  lathe(df, T.paint, [[0.0005, 0.017], [0.015, 0.019], [0.0215, 0.028], [0.0225, 0.034], [0.0225, 0.236], [0.0205, 0.240], [0.0005, 0.241]], 'y', 0, 0, 0, 22);
  cyl(df, M.steel, 0.0070, 0.0070, dL - 0.26, 'y', 0, 0.24 + (dL - 0.26) / 2, 0, 10);
  lathe(df, M.plastic, [[0.0245, 0.200], [0.0265, 0.202], [0.0265, 0.300], [0.0250, 0.306], [0.0250, dL - 0.052], [0.021, dL - 0.046], [0.012, dL - 0.045]], 'y', 0, 0, 0, 22);
  // cast top bracket with its two bolts into the wheel housing
  lathe(df, M.subframe, [[0.012, dL - 0.046], [0.0215, dL - 0.045], [0.0240, dL - 0.030], [0.0240, dL - 0.004], [0.0005, dL - 0.002]], 'y', 0, 0, 0, 20);
  extrude(dp, M.subframe, shape(hullCircles([[0, 0, 0.024], [-0.046, 0, 0.0115], [0.046, 0, 0.0115]], 12)), 0.010, 'y', Pu.x, Pu.y - 0.0055, Pu.z);
  for (const dx of [-0.046, 0.046]) { limb(dp, M.subframe, [[Pu.x + dx * 0.95, Pu.y - 0.012, Pu.z, 0.004, 0.003], [Pu.x + dx * 0.55, Pu.y - 0.034, Pu.z, 0.007, 0.003]], V(0, 1, 0), 2, 6); hexAt(dp, M.steelDark, [Pu.x + dx, Pu.y - 0.0110, Pu.z], V(0, -1, 0), 0.0082, 0.009); }
  // wheel speed sensor and wire, clipped along the trailing arm
  const zi = (x, dd) => Z(C.zb(x) - dd);
  const ws = part('br_wss_' + sid, Cap + ' wheel speed sensor', 'brakes',
    'Reads the magnetic ring in the hub bearing so the ABS and stability control know how fast this wheel is turning.', root,
    { explode: V(0.05, 0.08, s * 0.08) });
  rbx(ws, M.plastic, 0.022, 0.014, 0.028, 0.003, C.wss.x, C.wss.y, C.wss.z - s * 0.012, 0, 0, 0.85);
  tube(ws, M.wire, [[C.wss.x + 0.004, C.wss.y + 0.010, C.wss.z - s * 0.020], [-1.255, 0.378, Z(0.688)], [-1.200, 0.366, zi(-1.2, 0.030)], [-1.10, 0.340, zi(-1.1, 0.030)], [-0.98, 0.336, zi(-0.98, 0.030)], [-0.91, 0.362, Z(0.604)], [-0.885, 0.396, Z(0.596)]], 0.0028, 36, 5);
  // rear flexible brake hose from the pipe union ahead of the arch
  const ho = part('br_hose_' + sid, Cap + ' brake hose', 'brakes',
    'Flexible hose from the steel pipe on the body to the rear caliper, clipped to the trailing arm so it can follow the suspension.', root,
    { explode: V(0.04, 0.1, s * 0.12) });
  C.hoseEnd = V(-1.020, 0.386, Z(0.592));
  tube(ho, M.hose, [C.banjo.toArray(), [C.banjo.x + 0.022, C.banjo.y + 0.030, C.banjo.z - s * 0.014], [-1.352, 0.440, Z(0.684)], [-1.255, 0.424, Z(0.664)], [-1.170, 0.388, zi(-1.17, 0.036)], [-1.095, 0.372, zi(-1.095, 0.038)], C.hoseEnd.toArray()], 0.0052, 36, 7);
  cyl(ho, M.steel, 0.0078, 0.0078, 0.016, 'x', C.hoseEnd.x + 0.004, C.hoseEnd.y, C.hoseEnd.z, 6); rbx(ho, M.zinc, 0.004, 0.030, 0.026, 0.001, C.hoseEnd.x, C.hoseEnd.y + 0.006, C.hoseEnd.z);
  for (const x of [-1.165]) { rbx(ho, M.zinc, 0.020, 0.012, 0.018, 0.002, x, 0.384, zi(x, 0.030)); }
}

function buildRearSubframe(root, A) {
  const sf = part('rs_subframe', 'Rear subframe', 'rsusp',
    'Steel frame bolted to the body. The upper arms, lower arms and track rods all pivot on it and its rear arms reach out over the coil springs to hold their upper seats, so the whole rear suspension can be dropped out as one assembly.', root,
    { explode: V(0, -0.32, 0) });
  const m = M.subframe, d = T.subDS, yb = V(0, 1, 0);
  // both crossmembers arch over the exhaust pipe, which runs just right of centre
  limb(sf, m, [[-1.128, 0.404, -0.505, 0.022, 0.030], [-1.134, 0.362, -0.430, 0.026, 0.029], [-1.140, 0.336, -0.350, 0.027, 0.028], [-1.140, 0.338, -0.190, 0.026, 0.028], [-1.140, 0.362, -0.080, 0.021, 0.028], [-1.140, 0.367, 0.042, 0.020, 0.028], [-1.140, 0.358, 0.150, 0.022, 0.028], [-1.140, 0.336, 0.240, 0.026, 0.028], [-1.140, 0.336, 0.350, 0.027, 0.028], [-1.134, 0.362, 0.430, 0.026, 0.029], [-1.128, 0.404, 0.505, 0.022, 0.030]], yb, 28, 10, 0.36);
  limb(sf, m, [[-1.418, 0.346, -0.300, 0.026, 0.024], [-1.418, 0.350, -0.170, 0.024, 0.024], [-1.418, 0.366, -0.050, 0.019, 0.024], [-1.418, 0.368, 0.050, 0.019, 0.024], [-1.418, 0.360, 0.150, 0.022, 0.024], [-1.418, 0.346, 0.300, 0.026, 0.024]], yb, 16, 10, 0.36);
  for (const s of [1, -1]) {
    const Z = (z) => s * z;
    limb(sf, m, [[-1.120, 0.336, Z(0.318), 0.025, 0.024], [-1.270, 0.342, Z(0.312), 0.024, 0.023], [-1.440, 0.346, Z(0.306), 0.025, 0.024]], yb, 5, 12, 0.36);
    // rear arm out to the spring seat, bolted to the side member through the middle of the spring
    limb(sf, m, [[-1.420, 0.348, Z(0.292), 0.024, 0.026], [-1.416, 0.366, Z(0.360), 0.020, 0.036], [-1.406, 0.398, Z(0.432), 0.015, 0.058], [-1.400, 0.4215, Z(0.505), 0.0075, 0.070], [-1.400, 0.4215, Z(0.560), 0.0065, 0.056]], yb, 14, 12, 0.42);
    lathe(sf, d, [[0.030, 0.400], [0.040, 0.4015], [0.043, 0.412], [0.070, 0.4145], [0.074, 0.408]], 'y', RS.spring[0], 0, Z(RS.spring[1]), 26); hexAt(sf, M.steelDark, [RS.spring[0], 0.4035, Z(RS.spring[1])], V(0, -1, 0), 0.0120, 0.012);
    cyl(sf, m, 0.031, 0.031, 0.004, 'y', RS.spring[0], 0.4025, Z(RS.spring[1]), 20);
    // front body mounts
    cyl(sf, M.rubber, 0.027, 0.029, 0.018, 'y', -1.128, 0.424, Z(0.498), 20); cyl(sf, M.steelDark, 0.030, 0.030, 0.003, 'y', -1.128, 0.3805, Z(0.498), 20); hexAt(sf, M.steelDark, [-1.128, 0.3790, Z(0.498)], V(0, -1, 0), 0.0115, 0.011);
    // hangers for the three links, with through bolts along the car
    for (const [q, y1, w] of [[RS.upIn, 0.352, 0.024], [RS.toeIn, 0.332, 0.022], [RS.lowIn, 0.340, 0.030]]) {
      const [x, y, z] = q, h = y1 - y;
      for (const dx of [-0.0265, 0.0265]) extrude(sf, d, shape(roundPoly([[-w, -0.024 * Math.sign(h || 1), 0.018], [w, -0.024 * Math.sign(h || 1), 0.018], [w * 1.25, h, 0.004], [-w * 1.25, h, 0.004]], 4)), 0.0045, 'x', x + dx, y, Z(z));
      rod(sf, M.steelDark, [x - 0.030, y, Z(z)], [x + 0.030, y, Z(z)], 0.006, 8);
      hexAt(sf, M.steelDark, [x + 0.0288, y, Z(z)], V(1, 0, 0), 0.0094, 0.009); hexAt(sf, M.steelDark, [x - 0.0288, y, Z(z)], V(-1, 0, 0), 0.0090, 0.008, 0.005);
    }
    // anti-roll bar saddles
    rbx(sf, m, 0.050, 0.060, 0.030, 0.004, -1.176, 0.289, Z(0.225));
  }
  // rear anti-roll bar: in front of the lower arms and below the exhaust, ends swept back under the arms
  const ab = part('rs_arb', 'Rear anti-roll bar', 'rsusp',
    'Thinner bar that links the two lower arms across the car through short drop links, reducing body roll and fine-tuning the balance between understeer and oversteer.', root,
    { explode: V(0.12, -0.22, 0) });
  const half = [[-1.190, 0.242, 0.18], [-1.190, 0.242, 0.300], [-1.202, 0.240, 0.352], [-1.236, 0.228, 0.386], [-1.296, 0.190, 0.399], [-1.340, 0.168, 0.402], [-1.372, 0.163, 0.402]];
  tube(ab, M.spring, [...half.slice().reverse().map(([a, b, c]) => [a, b, -c]), [-1.190, 0.242, 0], ...half], 0.0092, 66, 8, false, 0.35);
  for (const s of [1, -1]) {
    const z = s * 0.225;
    ring(ab, M.rubber, 0.0092, 0.0185, 0.030, 'z', -1.190, 0.242, z, 16); torus(ab, M.steelDark, 0.0200, 0.0028, 'z', -1.190, 0.242, z, 16, 6, PI, 0, 0, PI);
    for (const dx of [-0.026, 0.026]) { rbx(ab, M.steelDark, 0.020, 0.0045, 0.027, 0.0015, -1.190 + dx, 0.2575, z); hexAt(ab, M.steelDark, [-1.190 + dx, 0.2555, z], V(0, -1, 0), 0.0062, 0.006); }
    limb(ab, M.spring, [[-1.360, 0.163, s * 0.402, 0.0092, 0.0092], [-1.374, 0.163, s * 0.402, 0.0125, 0.0055], [-1.388, 0.163, s * 0.402, 0.0135, 0.0050]], yb, 3, 10);
    cyl(ab, M.steel, 0.0048, 0.0048, 0.030, 'z', -1.380, 0.163, s * 0.416, 8); cyl(ab, M.steelDark, 0.0125, 0.0125, 0.012, 'z', -1.380, 0.163, s * 0.414, 14); hexAt(ab, M.steelDark, [-1.380, 0.163, s * 0.3965], V(0, 0, -s), 0.0078, 0.007);
  }
}

// Undertray, lower crossmember and the baffle behind the bumper lip. The outline, fixing points, grille, louvres and
// drain flap follow the factory underside view of the petrol five-cylinder car; its widths are scaled from the two
// dimensions given for the sister tray. Bumper lip shapes belong to the body module.
function buildUndertray(root, front) {
  const t = part('ch_undershield', 'Engine undertray', 'chassis',
    'Ribbed plastic tray that shields the bottom of the engine from water and stones and smooths the air under the car. Seven screws hold it. The small flap opens to drain the engine oil without taking the whole tray off.', root,
    { explode: V(0.02, -0.45, 0), specs: SP({ Fixings: '3 at the front, 1 each side, 2 at the rear' }) });
  const m = T.tray, yF = 0.171, yP = 0.150;
  const outer = roundPoly([[1.880, 0.455, 0.05], [1.835, 0.528, 0.07], [1.728, 0.556, 0.03], [1.655, 0.553, 0.02], [1.630, 0.500, 0.03], [1.598, 0.482, 0.03],
    [1.422, 0.480, 0.012], [1.420, 0.418, 0.02], [1.366, 0.322, 0.04], [1.290, 0.284, 0.05], [1.134, 0.275, 0.014],
    [1.134, -0.281, 0.014], [1.196, -0.291, 0.04], [1.246, -0.356, 0.04], [1.300, -0.408, 0.03], [1.334, -0.430, 0.02], [1.341, -0.482, 0.014],
    [1.598, -0.490, 0.03], [1.630, -0.508, 0.03], [1.655, -0.559, 0.02], [1.728, -0.562, 0.03], [1.835, -0.535, 0.07], [1.880, -0.462, 0.05]], 4);
  const pan = roundPoly([[1.820, 0.468, 0.055], [1.470, 0.463, 0.06], [1.432, 0.424, 0.04], [1.384, 0.334, 0.05], [1.300, 0.272, 0.06], [1.214, 0.238, 0.05],
    [1.214, -0.222, 0.05], [1.247, -0.296, 0.04], [1.374, -0.350, 0.04], [1.392, -0.418, 0.04], [1.450, -0.470, 0.05], [1.820, -0.476, 0.055]], 5);
  // turned-up edge all round, flange, rounded step and sunken floor
  loft(t, m, [lift(outer, yF + 0.014), lift(inset(outer, 0.0015), yF + 0.002), lift(inset(outer, 0.004), yF)], true);
  sheetY(t, m, inset(outer, 0.004), [pan], yF);
  const p1 = inset(pan, 0.004), p2 = inset(pan, 0.011), floorO = inset(pan, 0.016);
  loft(t, m, [lift(pan, yF), lift(p1, yF - 0.004), lift(p2, yP + 0.003), lift(floorO, yP)], true);
  const holes = [];
  // cooling grille on the gearbox side: three rows of three
  for (const [x0, x1] of [[1.776, 1.803], [1.734, 1.765], [1.692, 1.723]]) for (const [z0, z1] of [[-0.169, -0.057], [-0.286, -0.173], [-0.400, -0.290]]) {
    const h = rectP(x0, x1, z0, z1, 0.005, 2); holes.push(h);
    loft(t, m, [lift(h, yP), lift(inset(h, 0.001), yP + 0.012)], true);
  }
  // four louvres by the exhaust side
  [[1.330, 0.262], [1.301, 0.257], [1.272, 0.251], [1.243, 0.245]].forEach(([x, z1]) => {
    holes.push(rectP(x - 0.007, x + 0.007, 0.147, z1, 0.003, 2));
    box(t, m, 0.021, 0.0018, z1 - 0.147, x + 0.001, yP - 0.0005, (z1 + 0.147) / 2, 0, 0, 0.42);
  });
  // drain holes
  for (const [x, z, r] of [[1.785, 0.324, 0.011], [1.752, 0.175, 0.011], [1.784, 0.024, 0.009]]) { holes.push(circlePts(x, z, r, 14)); lathe(t, m, [[r, yP], [r - 0.0015, yP + 0.007]], 'y', x, 0, z, 14); }
  sheetY(t, m, floorO, holes, yP);
  // pressed ribs, front scallops, rear stiffeners
  padY(t, m, rectP(1.352, 1.681, 0.117, 0.145, 0.013, 4), yP, yP - 0.008, 0.005);
  padY(t, m, rectP(1.424, 1.681, -0.254, -0.226, 0.013, 4), yP, yP - 0.008, 0.005);
  for (const z of [0.371, 0.275, 0.181, 0.0865, -0.0085]) padY(t, m, rectP(1.822, 1.841, z - 0.025, z + 0.025, 0.006, 2), yF, yP + 0.002, 0.005);
  for (const z of [0.235, 0.157, 0.078, 0.001, -0.077, -0.157, -0.232]) padY(t, m, rectP(1.139, 1.206, z - 0.031, z + 0.031, 0.007, 3), yF, yF - 0.008, 0.004);
  padY(t, m, rectP(1.846, 1.851, -0.47, 0.02, 0.002, 2), yF, yF - 0.004, 0.0015);
  // drain flap, proud of the floor with a dark shadow gap round it
  const flap = rectP(1.2495, 1.4175, -0.323, -0.207, 0.016, 4);
  loft(t, m, [lift(inset(flap, -0.004), yP), lift(inset(flap, -0.002), yP - 0.006), lift(inset(flap, 0.0005), yP - 0.0065), lift(inset(flap, 0.001), yP - 0.003)], true);
  padY(t, m, inset(flap, 0.0035), yP - 0.0025, yP - 0.0085, 0.002);
  cyl(t, M.plasticGrey, 0.0085, 0.0085, 0.002, 'y', 1.380, yP - 0.009, -0.2495, 16);
  for (const z of [-0.226, -0.304]) fixing(t, 1.265, yP - 0.009, z, 0.007, M.plasticGrey);
  // small water slots in the flange next to the flap
  for (const [x0, x1, z0, z1] of [[1.339, 1.362, -0.366, -0.334], [1.345, 1.366, -0.433, -0.400]]) sheetY(t, M.rubber, rectP(x0, x1, z0, z1, 0.004, 2), [], yF - 0.0006);
  // front tabs reach up to the lower crossmember; side and rear tabs are part of the flange
  for (const z of [0.4065, 0.0545, -0.343]) {
    const o = roundPoly([[1.858, z - 0.030, 0.008], [1.858, z + 0.030, 0.008], [1.900, z + 0.019, 0.010], [1.900, z - 0.019, 0.010]], 3);
    loft(t, m, [lift(inset(o, -0.003), yF + 0.006), lift(o, yF - 0.004)], true); sheetY(t, m, o, [], yF - 0.004);
    fixing(t, 1.884, yF - 0.0055, z);
  }
  for (const s of [1, -1]) {
    padY(t, m, rectP(1.657, 1.704, Math.min(s * 0.516, s * 0.550), Math.max(s * 0.516, s * 0.550), 0.008, 3), yF, yF - 0.004, 0.003);
    fixing(t, 1.678, yF - 0.0055, s * 0.534);
    fixing(t, 1.162, yF - 0.0015, s * 0.2655);
    ring(t, m, 0.011, 0.019, 0.004, 'y', 1.162, yF - 0.002, s * 0.2655, 18);
  }

  // ---- lower crossmember under the radiator, with its row of lightening slots
  const slots = [], cx0 = 1.893, cx1 = 1.948;
  for (let i = 0; i < 9; i++) slots.push(rectP(1.925, 1.940, -0.405 + i * 0.09 - 0.03, -0.405 + i * 0.09 + 0.03, 0.005, 3));
  for (let i = 0; i < 6; i++) slots.push(rectP(1.902, 1.912, -0.36 + i * 0.145 - 0.05, -0.36 + i * 0.145 + 0.05, 0.004, 3));
  const cm = rectP(cx0, cx1, -0.478, 0.478, 0.008, 3);
  sheetY(front, T.paintDS, cm, slots, 0.186);
  loft(front, T.paintDS, [lift(cm, 0.186), lift(inset(cm, 0.002), 0.205), lift(inset(cm, 0.012), 0.209), lift(inset(cm, 0.013), 0.248)], true);
  sheetY(front, T.paintDS, inset(cm, 0.013), [], 0.248);

  // ---- baffle between the bumper lip and the crossmember, running round to the wheel arch liners
  const bf = part('ch_airbaffle', 'Front air baffle', 'chassis',
    'Flat plastic panel that closes the gap between the bottom edge of the bumper and the undertray, so air is pushed through the radiator instead of being lost underneath.', root,
    { explode: V(0.2, -0.3, 0) });
  const back = [[1.944, 0], [1.944, 0.16], [1.944, 0.32], [1.944, 0.45], [1.934, 0.492], [1.886, 0.514], [1.830, 0.553], [1.768, 0.573], [1.716, 0.585], [1.702, 0.625], [1.702, 0.69], [1.702, 0.75], [1.702, 0.795]];
  const fz = [0, 0.15, 0.29, 0.40, 0.47, 0.53, 0.585, 0.635, 0.68, 0.72, 0.755, 0.785, 0.81];
  const rows = [];
  for (const s of [1, -1]) {
    const F2 = fz.map((z, i) => {
      const f = skinFront(0.25, z / 0.95) ?? 1.8;
      return [Math.max(back[i][0] + 0.008, Math.min(2.040, f - 0.104)), lerp(0.158, 0.214, sstep((z - 0.50) / 0.17)), z];
    });
    const B2 = back.map(([x, z]) => [x, lerp(0.186, 0.212, sstep((z - 0.45) / 0.14)), z]);
    const n = fz.length - 1;
    const g = gridGeo(n, 3, (i, j) => { const u = j / 3, a = F2[i], b = B2[i], v = u * u * (3 - 2 * u); return [lerp(a[0], b[0], u), lerp(a[1], b[1], v), s * lerp(a[2], b[2], u)]; });
    addMesh(bf, g, T.tray);
    // shallow pressed recess at each corner
    const o = rectP(1.905, 1.962, Math.min(s * 0.565, s * 0.625), Math.max(s * 0.565, s * 0.625), 0.012, 4);
    padY(bf, T.tray, o, 0.212, 0.203, 0.005);
    for (const [x, z, y] of [[1.985, 0.30, 0.168], [1.72, 0.70, 0.2115]]) fixing(bf, x, y, s * z, 0.008, M.plastic);
  }
  fixing(bf, 2.0, 0.166, 0, 0.008, M.plastic);
}

// Moulded wheel arch liners. The front pair wrap the arch and turn in behind the wheel, with a gap for the strut and
// driveshaft; the rear pair cover the arch outside the steel wheel housing.
function buildLiner(root, front, s) {
  const key = (front ? 'f' : 'r') + (s > 0 ? 'r' : 'l'), cx = front ? FX : RX, cy = 0.33;
  const g = part('ch_liner_' + key, (front ? 'Front' : 'Rear') + ' wheel arch liner, ' + (s > 0 ? 'right' : 'left'), 'chassis',
    front ? 'Smooth moulded plastic liner that keeps water, stones and road dirt out of the engine bay and off the inner wing. Screws hold it round the edge of the arch, and the gap in the middle clears the strut and the driveshaft.'
      : 'Moulded plastic liner that stops stones and spray hitting the inside of the rear wing. Push-in fixings hold it round the edge of the arch.', root, { explode: V(0, 0.1, s * 0.48) });
  const m = T.liner, zo = (a) => skinW(cx + 0.38 * Math.cos(a), cy + 0.38 * Math.sin(a)) || 0.85;
  const P = (a, r, z) => [cx + r * Math.cos(a), cy + r * Math.sin(a), s * z];
  // section from the lip inwards: [radius, depth behind the skin]; the first two points sit behind the wing flange
  const lip = [[0.3775, 0.016], [0.379, 0.034], [0.3855, 0.055], [0.389, 0.10], [0.3895, 0.15]];
  const a0 = front ? -0.325 : -0.235, a1 = front ? PI + 0.345 : PI + 0.185;
  const edge = (a) => { const w = zo(a); return lip.map(([r, d]) => P(a, r, w - d)); };
  if (!front) {
    const n = 36, zin = (a) => lerp(0.735, 0.618, sstep((a - 0.02) / 0.26)); // cut back at the front to clear the trailing arm
    loft(g, m, Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n), e = edge(a); return [...e, P(a, 0.3885, zin(a) + 0.020), P(a, 0.384, zin(a))]; }), false);
  } else {
    // wall depth: tucked under the side member low down, clear of the battery box and side member higher up
    const zw = (y) => lerp(0.505, 0.566, sstep((y - 0.335) / 0.105));
    // inner edge of the wall: down each side of the strut gap, then out along a slope above the lower arm
    const cutF = [[0.098, 0.39], [0.104, 0.25], [0.126, 0.10], [0.168, 0.0], [0.212, -0.075], [0.31, -0.095]], cutR = [[-0.098, 0.39], [-0.108, 0.13], [-0.158, -0.010], [-0.272, -0.082], [-0.34, -0.12]];
    const rCut = (a, c) => { // distance along angle a to the cut line
      const ux = Math.cos(a), uy = Math.sin(a);
      for (let i = 0; i < c.length - 1; i++) {
        const [x0, y0] = c[i], [x1, y1] = c[i + 1], ex = x1 - x0, ey = y1 - y0, den = ux * ey - uy * ex; if (Math.abs(den) < 1e-9) continue;
        const r = (x0 * ey - y0 * ex) / den, k = (x0 * uy - y0 * ux) / den; if (r > 0 && k >= -1e-6 && k <= 1 + 1e-6) return r;
      }
      return 0.33;
    };
    const half = (from, to, c, n) => {
      const rings = [];
      for (let i = 0; i <= n; i++) {
        const a = lerp(from, to, i / n), rc = Math.min(0.345, rCut(a, c)), e = edge(a), sy = Math.sin(a);
        const zi = (r) => zw(cy + r * sy);
        const row = [...e, P(a, 0.3885, zi(0.3885) + 0.045), P(a, 0.382, zi(0.382) + 0.018), P(a, 0.366, zi(0.366) + 0.003)];
        for (const u of [0, 0.34, 0.67, 1]) { const r = lerp(0.350, rc, u); row.push(P(a, r, zi(r))); }
        const rl = rc, q = P(a, rl - 0.002, zi(rl) - 0.012); row.push(q); // turned-back edge
        rings.push(row);
      }
      loft(g, m, rings, false);
    };
    const gap = Math.acos(0.098 / 0.3895);
    half(a0, gap, cutF, 14); half(a1, PI - gap, cutR, 14);
    // narrow bridge over the top of the strut gap
    loft(g, m, Array.from({ length: 7 }, (_, i) => { const a = lerp(gap, PI - gap, i / 6), e = edge(a); return [...e, P(a, 0.389, 0.665), P(a, 0.386, 0.655)]; }), false);
    // moulded relief on the walls
    for (const [x, y, w, h, r] of [[0.205, 0.165, 0.075, 0.115, 0.014], [-0.255, 0.115, 0.030, 0.20, 0.014], [-0.165, 0.255, 0.085, 0.032, 0.014]]) {
      const o = roundPoly([[x - w / 2, y - h / 2, r], [x + w / 2, y - h / 2, r], [x + w / 2, y + h / 2, r], [x - w / 2, y + h / 2, r]], 4), i2 = inset(o, 0.006);
      const at = (q, d) => [cx + q[0], cy + q[1], s * (zw(cy + q[1]) + d)];
      loft(g, m, [o.map((q) => at(q, -0.001)), i2.map((q) => at(q, 0.006)), inset(i2, Math.min(w, h) * 0.3).map((q) => at(q, 0.0065))], true);
    }
    // two inner fixings by the strut gap
    for (const [x, y] of [[0.122, 0.135], [-0.122, 0.105]]) { const z = zw(cy + y); cyl(g, M.plastic, 0.009, 0.009, 0.004, 'z', cx + x + Math.sign(x) * 0.012, cy + y, s * (z + 0.002), 12); }
    // short return to the sill
    box(g, m, 0.030, 0.003, 0.055, cx + 0.379 * Math.cos(a1) - 0.012, cy + 0.379 * Math.sin(a1), s * (zo(a1) - 0.055));
  }
  // fixings round the lip
  const list = front ? [-0.26, -0.02, 0.36, 0.86, 2.28, 2.80, 3.16, 3.42] : [-0.16, 0.10, 0.50, 0.95, 1.40, 1.85, 2.30, 2.75, 3.10, 3.27];
  for (const a of list) {
    const q = P(a, 0.3835, zo(a) - 0.052), h = frameGrp(g, q, V(-Math.cos(a), -Math.sin(a), 0));
    cyl(h, M.plastic, 0.0085, 0.0085, 0.003, 'y', 0, 0.001, 0, 12); cyl(h, M.plasticGrey, 0.0045, 0.005, 0.003, 'y', 0, 0.003, 0, 6);
  }
}

// Front strut tower: the pressed cap the strut bolts to, and the half barrel below it that blends into the inner wing.
function buildTower(tower, s) {
  const Pt = V(F.top[0], F.top[1], s * F.top[2]), ax = Pt.clone().sub(V(F.strut[0], F.strut[1], s * F.strut[2])).normalize(), m = M.paintInner;
  const f = frameGrp(tower, Pt, ax, V(0, 0, 1));
  lathe(f, m, [[0.036, -0.0120], [0.070, -0.0120], [0.079, -0.0165], [0.0835, -0.026], [0.089, -0.062], [0.101, -0.108], [0.1045, -0.108], [0.0925, -0.060], [0.087, -0.023], [0.0815, -0.0125], [0.072, -0.0078], [0.042, -0.0078], [0.039, -0.0045], [0.0345, -0.0045], [0.036, -0.0120]], 'y', 0, 0, 0, 30);
  f.updateWorldMatrix(true, false); const inv = tower.matrixWorld.clone().invert(), n = 14, rings = [];
  const psi = Array.from({ length: n + 1 }, (_, i) => lerp(-0.12, PI + 0.12, i / n)), pw = (v) => Math.sign(v) * Math.abs(v) ** 0.72;
  rings.push(psi.map((a) => { const q = f.localToWorld(V(0.1028 * Math.cos(a), -0.104, -s * 0.1028 * Math.sin(a))).applyMatrix4(inv); return [q.x, q.y, q.z]; }));
  for (const [y, hx, zo, zi] of [[0.655, 0.106, 0.590, 0.484], [0.590, 0.116, 0.580, 0.497], [0.525, 0.128, 0.572, 0.520], [0.480, 0.138, 0.566, 0.543], [0.452, 0.142, 0.563, 0.555]])
    rings.push(psi.map((a) => [1.306 + hx * pw(Math.cos(a)), y, s * (zo - (zo - zi) * pw(Math.sin(a)))]));
  loft(tower, m, rings, false);
  // inner wing either side of the barrel, with a pressed swage and body plugs
  for (const [x0, x1] of [[0.986, 1.172], [1.440, 1.866]]) {
    rbx(tower, m, x1 - x0, 0.284, 0.010, 0.004, (x0 + x1) / 2, 0.572, 0.5605 * s);
    rbx(tower, m, (x1 - x0) * 0.62, 0.012, 0.007, 0.003, (x0 + x1) / 2, 0.640, 0.567 * s);
    cyl(tower, M.rubber, 0.012, 0.012, 0.003, 'z', (x0 + x1) / 2, 0.545, 0.5665 * s, 14);
  }
  rbx(tower, m, 0.290, 0.030, 0.010, 0.004, 1.306, 0.442, 0.5605 * s);
}

// Body-in-white and underfloor: pressed floor with its tunnel, side members, strut towers, wheel housings, bulkhead,
// front panel, spare wheel well. The cabin carpet lies 20 to 25 mm above the floor pan everywhere.
function buildStructure(root, A, tpl) {
  const p = (id, n, d, x, y, z) => part('ch_' + id, n, 'chassis', d, root, { explode: V(x, y, z) });
  const u = M.underseal, floor = p('floor', 'Floor pan', 'Pressed sheet steel joining the sills to the centre tunnel. The ribs and swages stiffen it and stop it drumming, and the rubber plugs close the holes used when the shell is painted.', 0, -.24, 0);
  // ---- one skin from the toe board, along the footwells, up the heel board and over the rear axle
  const half = [[0, 1], [.082, 1], [.108, .90], [.124, .62], [.131, .16], [.143, 0], [.300, 0], [.408, 0], [.420, -.013], [.431, -.0245], [.501, -.0245], [.512, -.013], [.524, 0], [.700, 0], [.738, 0], [.748, .008]];
  //  x, floor height, tunnel top, depth of the underfloor rail (1 = full), half width
  const st = [[.952, .520, .545, 0, .735], [.900, .455, .490, 0, .735], [.820, .372, .420, 0, .735], [.735, .290, .350, .3, .748], [.655, .234, .318, 1, .748], [.615, .2245, .3105, 1, .748], [-.455, .2245, .3105, 1, .748], [-.500, .232, .3105, .8, .748], [-.560, .286, .3105, .2, .748], [-.620, .345, .345, 0, .748], [-.680, .388, .388, 0, .740], [-.900, .395, .395, 0, .600], [-1.095, .395, .395, 0, .485], [-1.135, .418, .418, 0, .480], [-1.180, .490, .490, 0, .480], [-1.225, .500, .500, 0, .480], [-1.350, .500, .500, 0, .480]];
  const ring = ([x, y, t, r, w]) => { const f = ([z, k]) => [x, z < .142 ? y + Math.max(0, t - y) * k : y + (k < 0 ? k * r : k), Math.min(z, w)]; const R = half.map(f); return [...R.slice(1).reverse().map(([a, b, c]) => [a, b, -c]), ...R]; };
  loft(floor, u, st.map(ring), false);
  // pressed panels, ribs, seat crossmember swage and body plugs under each footwell
  const yf = .2245;
  for (const s of [-1, 1]) {
    const q = (x0, x1, z0, z1, r, dy = .007) => padY(floor, u, rectP(x0, x1, Math.min(s * z0, s * z1), Math.max(s * z0, s * z1), r, 4), yf, yf - dy, .006);
    q(.165, .560, .172, .392, .045, .006); q(.165, .560, .546, .700, .040, .006);
    for (const z of [.200, .254, .308, .362]) q(-.405, -.020, z - .013, z + .013, .0125);
    for (const z of [.570, .622, .674]) q(-.405, -.020, z - .013, z + .013, .0125);
    q(.055, .100, .165, .395, .020); q(.055, .100, .545, .700, .020);
    for (const z of [.236, .328]) padY(floor, u, rectP(.215, .510, Math.min(s * (z - .012), s * (z + .012)), Math.max(s * (z - .012), s * (z + .012)), .0115, 4), yf - .006, yf - .012, .005);
    for (const [x, z, r] of [[.590, .205, .017], [.130, .205, .014], [.130, .350, .014], [-.440, .230, .017], [-.440, .365, .012], [.130, .620, .017], [-.440, .620, .017], [.590, .640, .012], [-.800, .350, .015]]) {
      const y = x < -.6 ? .395 : yf; cyl(floor, M.rubber, r, r * .92, .0035, 'y', x, y - .0015, s * z, 12); cyl(floor, u, r * .55, r * .55, .003, 'y', x, y - .004, s * z, 7);
    }
    // swages over the tank
    for (const x of [-.74, -.86, -.98]) padY(floor, u, rectP(x - .018, x + .018, Math.min(s * .10, s * .42), Math.max(s * .10, s * .42), .017, 4), .395, .387, .006);
  }
  // aluminium heat shield lining the tunnel above the front of the exhaust, pressed with cross ribs
  const hs = p('tunnelshield', 'Tunnel heat shield', 'Thin pressed aluminium lining between the exhaust and the floor. It keeps the heat of the front pipe out of the cabin and is held by push-on nuts along both edges.', 0, -.2, 0);
  const sh = (x, k) => [[-.176, .2205], [-.146, .2195], [-.1265, .226], [-.1215, .262], [-.107, .288], [-.080, .2985], [0, .3015], [.080, .2985], [.107, .288], [.1215, .262], [.1265, .226], [.146, .2195], [.176, .2205]].map(([z, y]) => { const e = Math.abs(z) < .125 ? 1 : 0; return [x, y - e * k * .005, z * (1 - e * k * .03)]; });
  const rows = []; for (let i = 0; i <= 28; i++) rows.push(sh(lerp(.640, .245, i / 28), i % 4 === 2 ? 1 : 0));
  loft(hs, T.shieldDS, rows, false);
  for (const z of [-.161, .161]) for (const x of [.60, .44, .28]) { cyl(hs, M.steelDark, .0125, .0125, .0015, 'y', x, .2190, z, 14); cyl(hs, M.steelDark, .005, .0055, .006, 'y', x, .2160, z, 8); }

  for (const s of [-1, 1]) {
    const side = s > 0 ? 'right' : 'left', key = s > 0 ? 'r' : 'l';
    const rail = p('rail_' + key, 'Side member and sill, ' + side, 'Box sections that carry the loads: the side member runs from the bumper beam past the engine, under the floor and up over the rear axle, and the sill joins it to the body side. The two reinforced pads under the sill are the jacking points.', 0, -.11, .26 * s);
    // sill with its weld flange and the jacking points
    rbx(rail, u, 1.832, .086, .095, .012, 0, .239, .792 * s);
    box(rail, u, 1.790, .018, .003, 0, .1955, .7745 * s);
    for (const x of [-.875, .78]) { rbx(rail, u, .128, .014, .058, .004, x, .1950, .776 * s); for (const dx of [-.045, -.015, .015, .045]) box(rail, u, .006, .004, .050, x + dx, .1865, .776 * s); }
    for (const x of [-.60, -.30, 0, .30, .55]) cyl(rail, M.rubber, .010, .010, .002, 'y', x, .1955, .803 * s, 10);
    // front: one box section from the crash box back under the toe board
    limb(rail, u, [[1.905, .436, .517 * s, .047, .027], [1.560, .428, .517 * s, .047, .026], [1.150, .424, .516 * s, .047, .026], [1.040, .398, .508 * s, .046, .030], [.955, .325, .490 * s, .040, .036], [.880, .262, .474 * s, .031, .042], [.780, .231, .466 * s, .022, .042], [.650, .2215, .466 * s, .021, .036]], V(0, 1, 0), 26, 12, .42);
    for (const x of [1.20, 1.30, 1.50, 1.62]) cyl(rail, M.plastic, .008, .008, .002, 'z', x, .432, .5442 * s, 10);
    // rear: from the end of the sill, over the trailing arm bush and the coil spring, back to the bumper beam
    limb(rail, u, [[-.640, .246, .778 * s, .030, .030], [-.735, .312, .740 * s, .033, .034], [-.820, .372, .682 * s, .032, .037], [-.900, .386, .632 * s, .032, .038], [-1.020, .403, .562 * s, .033, .037], [-1.120, .440, .523 * s, .036, .036], [-1.240, .460, .515 * s, .0375, .036], [-1.700, .460, .515 * s, .0375, .036], [-2.150, .456, .512 * s, .0375, .036]], V(0, 1, 0), 32, 12, .42);
    for (const x of [FX, RX]) {
      const front = x > 0;
      buildLiner(root, front, s);
      const tower = p('tower_' + (front ? 'f' : 'r') + key, (front ? 'Front strut tower' : 'Rear wheel housing') + ', ' + side, front ? 'Pressed panels that tie the top of the strut to the side member and the inner wing.' : 'Welded steel housing over the rear wheel. The damper bolts to it inside the arch, and its lower edge joins the side member.', 0, .18, .29 * s);
      if (front) {
        buildTower(tower, s);
        // Upper apron and rail stop short of the lowered bonnet corners above the headlamps.
        rbx(tower, M.paintInner, .694, .027, .173, .013, 1.373, .728, .700 * s);
        rbx(tower, M.paintInner, .881, .037, .068, .012, 1.42, .785, .718 * s, 0, 0, -.2177);
        rbx(tower, M.paintInner, .35, .036, .171, .011, 1.78, .435, .588 * s); // ends 25 mm inside the rounded bumper corner
      } else {
        const a0 = Math.asin(.092 / .392), rr = [];
        for (let i = 0; i <= 26; i++) {
          const a = lerp(a0, PI - a0, i / 26), P = (r, z) => { const x = RX + r * Math.cos(a), k = sstep((x + 1.375) / .060); return [x, .33 + r * Math.sin(a), s * lerp(z, .626 + (z - .556) * .30, k)]; }, cut = Math.min(.345, .092 / Math.sin(a)); // steps out ahead of the damper to clear the rear seat
          rr.push([P(.393, .668), P(.392, .640), P(.385, .602), P(.369, .577), P(.347, .566), P(lerp(.347, cut, .5), .563), P(cut, .556)]);
        }
        loft(tower, u, rr, false);
        for (const a of [.62, 1.02, 2.12, 2.52]) { const c = Math.cos(a), n = Math.sin(a), g = frameGrp(tower, [RX + .362 * c, .33 + .362 * n, (c > 0 ? .631 : .574) * s], V(c, n, 0), V(0, 0, 1)); rbx(g, u, .020, .050, .012, .005, 0, -.022, -.004 * s); }
        { const g = frameGrp(tower, [RS.dmpU[0], .6605, .610 * s], V(-.18, 1, 0), V(0, 0, 1)); rbx(g, u, .142, .034, .082, .010, 0, .020, 0); } // turret for the damper bracket
      }
    }
  }
  // ---- bulkhead
  const bulk = p('firewall', 'Bulkhead', 'The insulated bulkhead separates the engine bay from the occupants. Wiring, heater pipes and the steering column pass through it.', .18, .11, 0);
  // Its lower edge meets the top of the toe board, so the mouth of the tunnel below stays open for the exhaust.
  rbx(bulk, u, .046, .420, 1.399, .006, .925, .722, 0);
  rbx(bulk, M.texturedBlack, .029, .352, 1.254, .010, .953, .7005, 0);
  box(bulk, u, .129, .053, 1.474, .977, .91, 0);
  // ---- front panel, crash boxes and bumper beam
  const front = p('slam', 'Front panel and bumper beam', 'Upper tie bar with the bonnet catch, radiator supports and lower impact bar.', .36, .04, 0);
  rbx(front, M.paintInner, .056, .046, 1.226, .014, 1.956, .706, 0); // 6 mm lower, clear of the dropped bonnet corners
  // Impact bar: straight across the middle, ends swept back inside the rounded bumper corners.
  beam(front, M.aluDark, [2.058, .48, -.47], [2.058, .48, .47], .073, .114, V(0, 1, 0), .011);
  for (const s of [-1, 1]) {
    beam(front, M.aluDark, [2.058, .48, s * .45], [1.94, .48, s * .655], .073, .114, V(0, 1, 0), .011);
    rbx(front, M.aluDark, .100, .088, .066, .010, 1.952, .450, s * .516);
    for (const x of [1.925, 1.955, 1.985]) box(front, M.aluDark, .006, .092, .070, x, .450, s * .516);
    box(front, M.paintInner, .049, .437, .05, 1.962, .494, s * .449);
    for (let j = 0; j < 4; j++) bolt(front, M.zinc, .005, .005, 'y', 1.953, .732, s * (.065 + .149 * j));
  }
  buildUndertray(root, front);
  // ---- rear floor and spare wheel well
  const rear = p('rear', 'Rear floor and spare wheel well', 'The round steel tub below the boot carpet holds the compact spare. The rear bumper reinforcement sits behind the tailgate sill.', -.14, -.18, 0);
  const wx = -1.713, wr = .3405, hole = circlePts(wx, 0, wr, 32);
  sheetY(rear, u, [[-1.345, -.480], [-2.135, -.480], [-2.135, .480], [-1.345, .480]], [hole], .500);
  lathe(rear, u, [[.0005, .3985], [.030, .3985], [.036, .3935], [.255, .3935], [.288, .3985], [.309, .4120], [.320, .4350], [.328, .4820], [.333, .4950], [wr, .5000]], 'y', wx, 0, 0, 32);
  for (let i = 0; i < 8; i++) { const a = (i + .5) * PI / 4, g = grp(rear, wx + Math.cos(a) * .150, .3925, -Math.sin(a) * .150); g.rotation.y = a; rbx(g, u, .150, .008, .024, .0035, 0, 0, 0); }
  cyl(rear, M.rubber, .019, .017, .004, 'y', wx + .165, .3915, .165, 14); cyl(rear, M.rubber, .019, .017, .004, 'y', wx - .165, .3915, -.165, 14);
  for (const s of [-1, 1]) {
    // boot corners outside the side members, and the bracing under them
    const co = [[-1.700, .480], [-1.745, .560], [-1.790, .650], [-1.840, .770], [-2.060, .760], [-2.135, .700], [-2.135, .480]].map(([x, z]) => [x, Math.min(z, skinW(x, .50) - .030) * s]);
    sheetY(rear, u, co, [], .500); loft(rear, u, [lift(co, .500), lift(co, .470)], true);
    for (const x of [-1.86, -2.00]) rbx(rear, u, .030, .016, .180, .006, x, .4935, s * .620);
  }
  rbx(rear, u, .050, .075, 1.020, .012, -2.115, .462, 0); // rear crossmember
  rbx(rear, M.aluDark, .08, .118, 1.060, .019, -2.186, .455, 0);
  keepInside(rear, .012); // the beam ends and boot corners follow the tapered rear corners
  const spare = part('wh_spare', 'Space-saver spare wheel', 'wheels', 'A narrow spare stored under the boot board. The hold-down fits through the middle of its steel rim.', root, { explode: V(-.47, .56, 0) });
  const spareWheel = tpl.spare; spareWheel.rotation.x = -PI / 2; spareWheel.position.set(wx, .475, 0); spare.add(spareWheel);
  cyl(spare, M.plastic, .034, .034, .071, 'y', wx, .504, 0, 16);
  box(spare, M.trim, .076, .012, .015, wx, .543, 0);
  const tools = p('tools', 'Jack and wheel brace', 'A folded scissor jack and wheel brace stow next to the spare wheel.', -.34, .5, .18);
  for (const sign of [-1, 1]) box(tools, M.iron, .279, .03, .044, -1.695, .533, .418, 0, 0, .12 * sign);
  rod(tools, M.zinc, [-1.88, .535, .382], [-1.49, .535, .382], .009, 8);
}
// ---------------------------------------------------------------- fuel system
// Lines run in a row of clips under the floor, just left of the tunnel: two rear brake pipes, fuel feed and vapour line.
const LINE_Z = { bl: 0.219, br: 0.205, feed: 0.187, vent: 0.171 }, FLOORY = 0.2085;
// from the bulkhead down the toe board to the front of the tank at sideways position z
const underRun = (z) => [[0.948, 0.488, z], [0.900, 0.437, z], [0.820, 0.354, z], [0.735, 0.272, z], [0.655, 0.2165, z], [0.600, FLOORY, z], [-0.470, FLOORY, z]];
function buildFuel(root) {
  const tank = part('ch_tank', 'Fuel tank and retaining straps', 'chassis', 'Moulded plastic tank holding 62 litres, slung under the back seat by steel straps. It is shaped like a saddle, with a channel through the middle for the exhaust pipe.', root, { explode: V(0, -.36, 0), specs: SP({ Capacity: '62 litres', Material: 'Moulded plastic' }) });
  for (const s of [-1, 1]) {
    const zz = (o) => o.map(([x, z]) => [x, s * z]), o = zz(roundPoly([[-.602, .104, .055], [-.602, .470, .075], [-.660, .560, .075], [-.985, .560, .080], [-1.046, .490, .070], [-1.046, .104, .055]], 5));
    loft(tank, T.tank, [[.0445, .1750], [.028, .1765], [.013, .1845], [.003, .1980], [0, .2420], [0, .2500], [-.005, .2510], [-.005, .2560], [0, .2570], [.002, .3100], [.011, .3290], [.027, .3400], [.045, .3440]].map(([d, y]) => lift(inset(o, d), y)), true);
    sheetY(tank, T.liner, inset(o, .0445), [], .1750); sheetY(tank, T.liner, inset(o, .045), [], .3440);
    for (const x of [-.700, -.824, -.948]) padY(tank, T.liner, zz(rectP(x - .016, x + .016, .190, .470, .015, 4)), .1750, .1712, .006);
    // straps, front to back, with their bolts
    for (const z of [.215, .425]) {
      const run = [[-.560, .300], [-.594, .318], [-.5985, .300], [-.5985, .206], [-.628, .1690], [-1.018, .1690], [-1.0505, .206], [-1.0505, .345], [-1.062, .3895], [-1.086, .3895]].map(([x, y]) => [x, y, s * z]);
      sweep(tank, M.steelDark, run, [.0022, .030], V(0, 0, 1)); hexAt(tank, M.steelDark, [-1.076, .3880, s * z], V(0, -1, 0), .0072, .008); hexAt(tank, M.steelDark, [-.566, .2990, s * z], V(-.4, -1, 0), .0072, .008);
    }
  }
  rbx(tank, T.tank, .330, .070, .236, .024, -.824, .303, 0);
  const pump = part('int_pump', 'In-tank fuel pump', 'intake', 'The electric pump delivers petrol to the fuel rail. The fuel filter is part of this unit and is the only one on this car, so it is changed with the pump, and the tank has to come out to reach it. A float on the sender provides a level signal for the dashboard.', root, { explode: V(0, .39, .02) });
  cyl(pump, M.plasticLight, .056, .060, .150, 'y', -.831, .270, .268, 20);
  ring(pump, M.plastic, .046, .077, .014, 'y', -.831, .350, .268, 28);
  for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2, g = grp(pump, -.831 + Math.cos(a) * .0775, .350, .268 + Math.sin(a) * .0775); g.rotation.y = -a; box(g, M.plastic, .006, .013, .012, 0, 0, 0); }
  cyl(pump, M.plasticGrey, .046, .046, .008, 'y', -.831, .3555, .268, 24); rbx(pump, M.plastic, .034, .018, .024, .004, -.846, .3660, .283); cyl(pump, M.plastic, .006, .006, .026, 'x', -.802, .3660, .262, 10);
  const neck = part('ch_neck', 'Fuel filler neck and vent', 'chassis', 'A large pipe carries fuel into the tank. A smaller line alongside it vents the displaced vapour.', root, { explode: V(-.13, .12, .32) });
  // The neck starts behind the filler pocket (cap at X -1.655, 0.845 m on the body side).
  const zc = skinW(-1.655, .845);
  const path = [[-1.655, .845, zc - .05], [-1.665, .828, zc - .16], [-1.68, .79, .555], [-1.477, .747, .501], [-1.155, .718, .5], [-1.030, .600, .494], [-.985, .400, .462], [-.965, .322, .440]];
  tube(neck, M.iron, path, .024, 34, 9);
  tube(neck, M.hose, path.map(([x, y, z]) => [x + .031, y + .009, z]), .008, 32, 6);
  for (const [x, y, z] of [[-1.155, .718, .5], [-.983, .395, .4615]]) { const g = frameGrp(neck, [x, y, z], x < -1.1 ? V(1, -.2, 0) : V(.12, -1, -.18)); ring(g, M.zinc, .0245, .0262, .012, 'y', 0, 0, 0, 18); }
  // supply line: over the tank, down the heel board, along the floor, up the bulkhead and round the throttle to the rail
  const line = part('int_feed', 'Fuel supply line', 'intake', 'Plastic pipe that carries petrol at pressure from the pump in the tank, along the floor beside the tunnel and up to the injectors.', root, { explode: V(0, -.19, .16) });
  const run = (z) => underRun(z).reverse();
  pipe(line, T.line, [[-.795, .366, .262], [-.720, .372, .228], [-.660, .372, .192], [-.612, .326, LINE_Z.feed], [-.540, .252, LINE_Z.feed], ...run(LINE_Z.feed).slice(0, -1), [.972, .480, .180], [.996, .500, .140], [1.000, .520, .080], [1.004, .536, .020], [1.004, .600, -.020], [1.004, .632, -.075], [1.004, .640, -.200], [1.012, .643, -.262], [1.060, .652, -.276], [1.130, .656, -.2775], [1.400, .656, -.2785], [1.520, .676, -.235], [1.566, .712, -.185], [1.568, .762, -.160], [1.568, .764, -.126]], .0048, .030, 8);
  cyl(line, M.plasticGrey, .0085, .0085, .026, 'z', 1.568, .764, -.139, 12); cyl(line, M.plasticGrey, .0080, .0080, .024, 'x', -.785, .366, .262, 10);
  // charcoal canister above the rear axle, with its vent and purge lines
  const can = part('int_canister', 'Charcoal canister', 'intake', 'Plastic drum of activated charcoal that soaks up petrol vapour from the tank while the car is parked. When the engine is warm it draws the vapour out through a valve and burns it, so it never reaches the open air.', root, { explode: V(-.05, -.22, -.1) });
  const kx = -1.282, ky = .408, kz = -.165;
  lathe(can, M.plastic, [[.0005, -.112], [.040, -.112], [.0485, -.106], [.0485, -.094], [.0525, -.092], [.0525, -.082], [.0490, -.080], [.0490, .080], [.0525, .082], [.0525, .092], [.0485, .094], [.0485, .106], [.040, .112], [.0005, .112]], 'z', kx, ky, kz, 26);
  for (const z of [-.045, 0, .045]) ring(can, M.plastic, .049, .0508, .006, 'z', kx, ky, kz + z, 26);
  for (const dz of [-.055, .055]) { rbx(can, M.plastic, .030, .040, .016, .003, kx, ky + .060, kz + dz); hexAt(can, M.steelDark, [kx - .022, ky + .070, kz + dz], V(0, -1, 0), .0062, .006); rbx(can, M.plastic, .066, .006, .018, .002, kx, ky + .078, kz + dz); }
  for (const [dx, dy] of [[-.020, .016], [.020, .016], [0, -.022]]) cyl(can, M.plastic, .0075, .0085, .026, 'z', kx + dx, ky + dy, kz + .123, 10);
  pipe(can, T.line, [[kx + .020, ky + .016, kz + .134], [kx + .030, ky + .010, -.012], [-1.150, .415, -.006], [-1.100, .380, .020], [-.980, .374, .080], [-.660, .372, .160], [-.612, .326, LINE_Z.vent], [-.540, .252, LINE_Z.vent], ...run(LINE_Z.vent).slice(0, -1), [.972, .492, .160], [.996, .522, .120], [1.000, .550, .090], [1.000, .620, .074], [1.000, .660, .045], [1.000, .666, -.020], [1.000, .666, -.190], [1.004, .680, -.235], [1.030, .705, -.258], [1.090, .720, -.262]], .0040, .030, 7);
  pipe(can, M.hose, [[kx - .020, ky + .016, kz + .134], [kx - .024, ky + .012, -.006], [kx - .010, ky - .020, .110], [-1.180, .388, .170], [-1.060, .378, .190], [-.905, .362, .238]], .0065, .035, 7);
}

// ---------------------------------------------------------------- brake hydraulics and handbrake cables
function buildBrakeSystem(root, A) {
  // ---- servo, master cylinder and reservoir in front of the driver
  const servo = part('br_servo', 'Brake servo and master cylinder', 'brakes', 'The big drum uses engine vacuum to multiply the push of the pedal, and the master cylinder on its front turns it into fluid pressure. The reservoir above feeds both hydraulic circuits.', root, { explode: V(.02, .46, .16) });
  const [sx, sy, sz] = [1.014, .738, .345];
  lathe(servo, T.paint, [[.0005, -.045], [.052, -.045], [.060, -.041], [.104, -.034], [.1175, -.014], [.1225, -.006], [.1225, .004], [.1185, .009], [.1110, .030], [.092, .040], [.060, .045], [.046, .053], [.0005, .054]], 'x', sx, sy, sz, 40);
  for (let i = 0; i < 8; i++) { const a = i * PI / 4 + .2; box(servo, T.paint, .012, .010, .018, sx - .001, sy + Math.cos(a) * .1225, sz + Math.sin(a) * .1225, a, 0, 0); }
  for (const dz of [-.036, .036]) { hexAt(servo, M.zinc, [sx + .0535, sy, sz + dz], V(1, 0, 0), .0085, .009, .006); }
  extrude(servo, M.alu, shape(hullCircles([[0, 0, .027], [-.036, 0, .012], [.036, 0, .012]], 12)), .010, 'x', sx + .056, sy, sz);
  lathe(servo, M.alu, [[.0005, .054], [.0235, .054], [.0235, .066], [.0190, .070], [.0190, .150], [.0215, .154], [.0215, .172], [.0165, .178], [.0005, .179]], 'x', sx, sy, sz, 22);
  for (const x of [.092, .140]) { cyl(servo, M.alu, .0115, .0125, .020, 'y', sx + x, sy + .024, sz, 14); cyl(servo, M.rubber, .0125, .0125, .006, 'y', sx + x, sy + .036, sz, 14); cyl(servo, M.alu, .0085, .0085, .012, 'z', sx + x + .004, sy - .002, sz + .022, 12); nut(servo, M.zinc, .0062, .010, 'z', sx + x + .004, sy - .002, sz + .031); }
  // reservoir: tapered translucent bottle with a big black cap
  const ro = roundPoly([[sx + .050, sz - .046, .016], [sx + .172, sz - .040, .018], [sx + .172, sz + .040, .018], [sx + .050, sz + .046, .016]], 4);
  loft(servo, M.plasticWhite, [lift(inset(ro, .014), sy + .040), lift(inset(ro, .006), sy + .043), lift(inset(ro, .002), sy + .060), lift(ro, sy + .084), lift(inset(ro, .005), sy + .092), lift(inset(ro, .020), sy + .0955)], true);
  { const c = new THREE.ShapeGeometry(shape(inset(ro, .020).map(([x, z]) => [x, -z]))); c.rotateX(-PI / 2); addMesh(servo, c, M.plasticWhite, 0, sy + .0955, 0); }
  const cap = [sx + .128, sz]; cyl(servo, M.plasticWhite, .027, .027, .012, 'y', cap[0], sy + .100, cap[1], 22);
  lathe(servo, M.plastic, [[.0295, .102], [.0325, .103], [.0325, .118], [.0305, .121], [.012, .1225], [.0005, .1225]], 'y', cap[0], sy, cap[1], 28);
  for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2; box(servo, M.plastic, .003, .014, .005, cap[0] + Math.cos(a) * .0325, sy + .1105, cap[1] + Math.sin(a) * .0325, 0, -a, 0); }
  rbx(servo, M.plastic, .016, .014, .026, .003, sx + .070, sy + .058, sz - .052);
  // vacuum hose with its check valve
  cyl(servo, M.plastic, .011, .013, .018, 'x', sx + .046, sy + .072, sz - .046, 14); lathe(servo, M.plastic, [[.008, -.015], [.013, -.010], [.013, .010], [.008, .015]], 'y', sx + .060, sy + .086, sz - .046, 14);
  tube(servo, M.hose, [[sx + .060, sy + .100, sz - .046], [sx + .072, sy + .118, sz - .054], [sx + .110, sy + .120, sz - .074], [sx + .180, sy + .098, sz - .084], [1.232, .805, .262]], .0085, 22, 8);

  // ---- ABS hydraulic unit beside it
  const abs = part('br_abs', 'ABS hydraulic modulator', 'brakes', 'A pump and valve block regulate brake pressure for each wheel using signals from the four speed sensors. The computer that controls it is bolted to the back of the block.', root, { explode: V(0, .41, .29) });
  const [ax, ay, az] = [1.038, .548, .447];
  rbx(abs, M.alu, .046, .096, .088, .003, ax + .006, ay, az); rbx(abs, M.plastic, .030, .100, .092, .005, ax - .031, ay - .001, az); rbx(abs, M.plastic, .018, .038, .040, .004, ax - .036, ay - .056, az - .012);
  lathe(abs, T.paint, [[.0360, .028], [.0360, .030], [.0325, .031], [.0325, .084], [.0305, .090], [.026, .0955], [.0005, .096]], 'x', ax, ay - .010, az, 26); cyl(abs, M.steelDark, .010, .010, .006, 'x', ax + .097, ay - .010, az, 14);
  rbx(abs, M.steelDark, .100, .003, .110, .001, ax + .010, ay - .0535, az + .004); for (const dz of [-.040, .040]) { cyl(abs, M.rubber, .010, .010, .010, 'y', ax + .040, ay - .060, az + dz, 12); hexAt(abs, M.zinc, [ax + .040, ay - .0520, az + dz], V(0, 1, 0), .0065, .006); }
  const port = (i) => [ax - .006 + (i % 2) * .024, ay + .048, az - .030 + (i >> 1) * .030];
  for (let i = 0; i < 6; i++) { const q = port(i); nut(abs, M.zinc, .0062, .013, 'y', q[0], q[1] + .0065, q[2]); }

  // ---- steel pipes
  const lines = part('br_lines', 'Brake pipes', 'brakes', 'Coated steel pipes link the master cylinder to the ABS unit and run out to the four flexible hoses. The two for the rear wheels travel under the floor beside the tunnel, clipped in a row with the fuel lines.', root, { explode: V(0, -.22, 0) });
  const m = T.pipe, r = .0027, out = (i, dy = .030) => { const q = port(i); return [q, [q[0], q[1] + dy, q[2]]]; };
  // master cylinder to ABS unit
  for (const [i, x] of [[0, .092], [1, .140]]) pipe(lines, m, [[sx + x + .004, sy - .002, sz + .034], [sx + x + .004, sy - .002, sz + .056], [sx + x - .006, sy - .050, sz + .074], [port(i)[0], port(i)[1] + .040, port(i)[2] - .004], port(i)], r, .016, 5);
  // front wheels
  pipe(lines, m, [...out(5, .036), [1.110, .634, .500], [1.170, .640, .476], [1.425, .650, .470], [1.440, .672, .500], [1.418, .686, .574], [1.404, .684, .574], [1.404, .668, .574]], r, .018, 5);
  pipe(lines, m, [...out(4, .022), [.998, .608, .460], [1.010, .578, .362], [.996, .535, .300], [.984, .512, .262], [.984, .512, -.380], [1.000, .530, -.430], [1.080, .592, -.476], [1.180, .598, -.4785], [1.380, .602, -.4785], [1.432, .640, -.480], [1.440, .672, -.505], [1.418, .686, -.574], [1.404, .684, -.574], [1.404, .668, -.574]], r, .022, 5);
  // rear wheels: across the bulkhead, down beside the tunnel, then apart in front of the tank
  const end = (s) => [[-.640, .322, s * .588], [-.760, .334, s * .604], [-.930, .342, s * .608], [-.985, .372, s * .6075], [-1.014, .386, s * .592]];
  pipe(lines, m, [...out(2, .016), [1.008, .592, .440], [1.018, .570, .362], [1.000, .528, .300], [.979, .500, .262], [.972, .496, LINE_Z.bl], ...underRun(LINE_Z.bl).slice(1), [-.495, .2075, .196], [-.520, .231, .138], [-.526, .262, .106], [-.528, .290, .040], [-.528, .290, -.040], [-.522, .262, -.112], [-.530, .246, -.280], [-.560, .270, -.520], ...end(-1)], r, .024, 5);
  pipe(lines, m, [...out(3, .010), [1.034, .605, .412], [1.026, .562, .362], [1.004, .518, .300], [.974, .488, .256], [.968, .484, LINE_Z.br], ...underRun(LINE_Z.br).slice(1), [-.508, .226, .205], [-.530, .246, .300], [-.560, .270, .520], ...end(1)], r, .024, 5);
  for (const s of [1, -1]) nut(lines, M.zinc, .0066, .014, 'x', -1.008, .386, s * .592);
  // clips: plastic combs that hold the brake pipes, the fuel line and the vapour line together
  for (const x of [.520, .240, -.040, -.300, -.440]) { rbx(lines, M.plastic, .020, .010, .066, .002, x, FLOORY + .0035, .1955); for (const z of [.1635, .1790, .1970, .2120, .2255]) box(lines, M.plastic, .018, .009, .0032, x, FLOORY - .0045, z); cyl(lines, M.zinc, .0055, .0055, .003, 'y', x, FLOORY - .0035, .2345, 8); rbx(lines, M.plastic, .014, .004, .014, .001, x, FLOORY - .0005, .2345); }
  for (const z of [.20, 0, -.28]) rbx(lines, M.plastic, .010, .042, .012, .002, .976, .500, z);

  // ---- handbrake cables
  const hb = part('br_lines_handbrake', 'Handbrake cables', 'brakes', 'A short cable from the lever pulls a balance bar under the floor, and two sheathed cables run from it to the rear calipers. The balance bar shares the pull so both wheels hold equally. Stretched or sticking cables are the usual reason for a weak handbrake.', root, { explode: V(0, -.26, 0) });
  const cm = T.line, ex = -.352, ey = .268;
  cyl(hb, M.steel, .0016, .0016, .150, 'x', ex + .100, ey, 0, 6); limb(hb, M.zinc, [[ex + .172, ey, 0, .006, .006], [ex + .196, ey + .010, 0, .004, .008], [ex + .230, ey + .030, 0, .003, .007]], V(0, 1, 0), 4, 8);
  extrude(hb, M.zinc, shape(hullCircles([[0, 0, .013], [-.004, .021, .007], [-.004, -.021, .007]], 10)), .004, 'y', ex + .020, ey, 0); cyl(hb, M.steelDark, .006, .006, .009, 'y', ex + .026, ey, 0, 10);
  rbx(hb, M.subframe, .004, .050, .096, .001, ex - .052, ey + .010, 0);
  for (const s of [1, -1]) {
    const C = A.rear.find((c) => c.s === s), Z = (z) => s * z, zi = (x, d) => Z(C.zb(x) - d);
    rod(hb, M.steel, [ex + .014, ey, Z(.021)], [ex - .052, ey, Z(.021)], .0016, 6); cyl(hb, M.steelDark, .0045, .0045, .010, 'x', ex + .006, ey, Z(.021), 8);
    cyl(hb, M.plastic, .0088, .0088, .040, 'x', ex - .072, ey, Z(.021), 12);
    const L = C.lever, B = C.abut;
    pipe(hb, cm, [[ex - .090, ey, Z(.021)], [-.480, .262, Z(.050)], [-.540, .240, Z(.120)], [-.560, .230, Z(.300)], [-.585, .230, Z(.540)], [-.640, .232, Z(.606)], [-.760, .262, Z(.606)], [-.900, .312, Z(.606)], [-1.000, .324, zi(-1.0, .020)], [-1.130, .322, zi(-1.13, .021)], [-1.200, .352, zi(-1.2, .040)], [-1.262, .420, Z(.672)], [-1.300, B.y + .004, B.z - s * .010], [B.x + .034, B.y, B.z], [B.x + .006, B.y, B.z]], .0062, .055, 7);
    cyl(hb, M.plastic, .0088, .0088, .036, 'x', B.x + .022, B.y, B.z, 12);
    rod(hb, M.steel, [B.x, B.y, B.z], [L.x - .010, L.y, L.z], .0016, 6); cyl(hb, M.steelDark, .0046, .0046, .012, 'x', L.x - .012, L.y, L.z, 8);
    // clips on the trailing arm and the heel board
    for (const x of [-1.000, -1.120]) ring(hb, M.plastic, .0062, .0085, .010, 'x', x, x > -1.05 ? .324 : .322, zi(x, .020), 12);
    ring(hb, M.plastic, .0062, .0088, .012, 'z', -.562, .2355, Z(.310), 12);
  }
}
