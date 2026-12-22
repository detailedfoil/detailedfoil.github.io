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
  t.shieldDS = ds(M.heatShield);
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
function frameGrp(parent, o, ydir, zhint = V(0, 0, 1)) {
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
function rod(p, mat, a, b, r, seg = 12, r2) {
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
function hullCircles(circles, seg = 14) {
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
function rbx(p, mat, w, h, d, r, x, y, z, rx, ry, rz) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  return addMesh(p, new RoundedBoxGeometry(w, h, d, 1, r), mat, x, y, z, rx, ry, rz);
}
// hex nut
function nut(p, mat, r, h, axis, x, y, z) { return cyl(p, mat, r, r, h, axis, x, y, z, 6); }
// rubber bush in a steel eye
function bush(p, rIn, rOut, len, axis, x, y, z, eye = M.steelDark) {
  ring(p, eye, rOut, rOut + 0.004, len, axis, x, y, z, 24);
  ring(p, M.rubber, rIn + 0.003, rOut, len * 0.92, axis, x, y, z, 24);
  ring(p, M.steel, rIn, rIn + 0.003, len * 1.08, axis, x, y, z, 14);
}


// ---- pressed panels, castings and mouldings
// closed outline from corners [[a, b, radius], ...], n points round each corner
function roundPoly(pts, n = 4) {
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
function inset(pts, d) {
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
function loftGeo(rings, closed = true, hard = false) {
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
const loft = (p, mat, rings, closed, hard) => addMesh(p, loftGeo(rings, closed, hard), mat);
// outlines below are [x, z] in plan; `lift` makes a ring of them at height y
const lift = (pts, y) => pts.map(([x, z]) => [x, y, z]);
// flat sheet at height y with holes, seen from both sides (use a double-sided material)
function sheetY(p, mat, out, holes, y) {
  const f = ([x, z]) => [x, -z];
  const g = new THREE.ShapeGeometry(shape(out.map(f), holes.map((h) => h.map(f))), 4);
  g.rotateX(-PI / 2);
  return addMesh(p, g, mat, 0, y, 0);
}
// pressed island on a panel: sloping wall from the outline at y0 to a flat face at y1
function padY(p, mat, out, y0, y1, d = 0.004, holes = []) {
  const top = inset(out, d);
  loft(p, mat, [lift(out, y0), lift(top, y1)], true);
  sheetY(p, mat, top, holes, y1);
}
const rectP = (x0, x1, z0, z1, r = 0.006, n = 3) => roundPoly([[x0, z0, r], [x1, z0, r], [x1, z1, r], [x0, z1, r]], n);
// flanged screw or push fixing seen from below
function fixing(p, x, y, z, r = 0.009, mat = M.steelDark) {
  cyl(p, mat, r, r, 0.003, 'y', x, y, z, 12); cyl(p, mat, r * 0.52, r * 0.58, 0.004, 'y', x, y - 0.0032, z, 6);
}

// ---------------------------------------------------------------- templates (built once, cloned per corner)
const RIM = [
  [0.2125, -0.0990], [0.2200, -0.0950], [0.2185, -0.0890], [0.2062, -0.0848], [0.2034, -0.0815], [0.2030, -0.0640],
  [0.2048, -0.0600], [0.1990, -0.0520], [0.1990, -0.0160], [0.1810, 0.0030], [0.1810, 0.0380], [0.2000, 0.0545],
  [0.2048, 0.0600], [0.2030, 0.0640], [0.2034, 0.0815], [0.2062, 0.0848], [0.2185, 0.0890], [0.2200, 0.0950], [0.2125, 0.0995],
  [0.1960, 0.0985], [0.1905, 0.0900], [0.1935, 0.0700], [0.1945, 0.0560], [0.1760, 0.0390], [0.1760, 0.0040],
  [0.1940, -0.0150], [0.1940, -0.0560], [0.1985, -0.0800], [0.2060, -0.0960], [0.2125, -0.0990],
];
// 17 x 7J alloy with a 205/50 R17 tyre. Local frame: origin on the wheel centre plane, +Z outboard.
function wheelTemplate() {
  const g = new THREE.Group();
  lathe(g, T.tread, [[0.3122, -0.0815], [0.3146, -0.069], [0.3157, -0.048], [0.316, -0.017], [0.316, 0.017], [0.3157, 0.048], [0.3146, 0.069], [0.3122, 0.0815]].map(([r,h])=>[r+.0024,h]), 'z', 0, 0, 0, 112);
  const so = [[.3146,.0815],[.311,.0875],[.303,.094],[.288,.1],[.271,.1025],[.25,.102],[.24,.101],[.235,.102],[.231,.102],[.228,.097],[.218,.09]];
  lathe(g, T.side, so, 'z', 0, 0, 0, 80);
  lathe(g, M.tyre, so.map(([r, h]) => [r, -h]).reverse(), 'z', 0, 0, 0, 40);
  // The bead seats move 12.7 mm radially and 6.35 mm outwards on each side.
  const profile=RIM.map(([r,z])=>[r+.0127,z*(7/6.5)]);
  lathe(g, M.alloy,profile,'z',0,0,0,96);
  for(const r of [.239,.246,.291]) torus(g,M.tyre,r,.00085,'z',0,0,r>.28?.099:.102,84,5);
  torus(g,M.satin,.222,.0016,'z',0,0,.106,96,6);
  // mounting pad with the centre bore and five recessed bolt holes on 108 mm PCD
  const holes = [circlePts(0, 0, 0.0318, 28)], boltA = [];
  for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2 + PI / 2; boltA.push(a); holes.push(circlePts(Math.cos(a) * 0.054, Math.sin(a) * 0.054, 0.011, 12)); }
  extrude(g, M.alloy, shape(circlePts(0, 0, 0.0745, 40), holes), 0.027, 'z', 0, 0, ET + 0.0135);
  for (const a of boltA) {
    const x = Math.cos(a) * 0.054, y = Math.sin(a) * 0.054;
    cyl(g, M.alloyDark, 0.0108, 0.0108, 0.002, 'z', x, y, ET + 0.009, 10);
    nut(g, M.steel, 0.0108, 0.011, 'z', x, y, ET + 0.0215);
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
  for(const a of boltA)torus(g,M.alloyDark,.012,.0022,'z',Math.cos(a)*.054,Math.sin(a)*.054,.079,18,5);
  // Hub cover
  lathe(g, M.alloy, [[0.0335, 0.0765], [0.0330, 0.0832], [0.0286, 0.0872], [0.018, 0.0897], [0.0005, 0.0904]], 'z', 0, 0, 0, 28);
  ring(g, M.alloyDark, 0.0322, 0.0352, 0.003, 'z', 0, 0, 0.0785, 28);
  cyl(g,M.alloyDark,.027,.027,.002,'z',0,0,.09,48);
  torus(g,M.satin,.018,.0028,'z',0,0,.092,36,6);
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
  lathe(g, T.tread, [[0.2985, -0.05], [0.3015, -0.04], [0.303, -0.015], [0.303, 0.015], [0.3015, 0.04], [0.2985, 0.05]], 'z', 0, 0, 0, 80);
  const so = [[0.2985, 0.05], [0.2935, 0.0565], [0.282, 0.0612], [0.262, 0.0632], [0.242, 0.0615], [0.226, 0.0575], [0.2125, 0.0525]];
  lathe(g, M.tyre, so, 'z', 0, 0, 0, 80);
  lathe(g, M.tyre, so.map(([r, h]) => [r, -h]).reverse(), 'z', 0, 0, 0, 56);
  lathe(g, T.steelWheel, [[0.2075, -0.06], [0.212, -0.058], [0.2125, -0.054], [0.205, -0.051], [0.2032, -0.049], [0.2032, -0.036], [0.186, -0.022], [0.186, 0.01], [0.2032, 0.03], [0.2032, 0.049], [0.205, 0.051], [0.2125, 0.054], [0.212, 0.058], [0.2075, 0.06], [0.203, 0.058], [0.199, 0.05], [0.199, 0.032], [0.182, 0.012], [0.182, -0.024], [0.199, -0.036], [0.199, -0.05], [0.203, -0.058], [0.2075, -0.06]], 'z', 0, 0, 0, 56);
  lathe(g, T.steelWheel, [[0.183, 0.012], [0.165, 0.022], [0.12, 0.033], [0.09, 0.04], [0.078, 0.047], [0.076, 0.05]], 'z', 0, 0, 0, 48);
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
  ring(g, M.discRust, hatR - 0.005, hatR, -0.006 - z1, 'z', 0, 0, (z1 - 0.006) / 2, 40);
  const holes = [circlePts(0, 0, 0.0325, 28)];
  for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2 + PI / 2; holes.push(circlePts(Math.cos(a) * 0.054, Math.sin(a) * 0.054, 0.0076, 10)); }
  holes.push(circlePts(Math.cos(PI / 2 + PI / 5) * 0.045, Math.sin(PI / 2 + PI / 5) * 0.045, 0.004, 8));
  extrude(g, M.discRust, shape(circlePts(0, 0, hatR, 40), holes), 0.006, 'z', 0, 0, -0.003);
  bake(g);
  return g;
}
// rotating half of the hub and wheel bearing, hub-face frame
function hubTemplate(rear) {
  const g = new THREE.Group();
  const holes = [];
  for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2 + PI / 2; holes.push(circlePts(Math.cos(a) * 0.054, Math.sin(a) * 0.054, 0.0068, 12)); }
  extrude(g, M.steelDark, shape(circlePts(0, 0, 0.066, 40), holes), 0.0065, 'z', 0, 0, -0.0093);
  ring(g, M.steel, 0.024, 0.0314, 0.0145, 'z', 0, 0, 0.0012, 32);
  lathe(g, M.steelDark, [[0.035, -0.0125], [0.045, -0.0128], [0.047, -0.018], [0.045, -0.024], [0.035, -0.0245]], 'z', 0, 0, 0, 32);
  cyl(g, M.steelDark, 0.034, 0.034, 0.072, 'z', 0, 0, -0.06, 24);
  ring(g, M.rubber, 0.03, 0.041, 0.004, 'z', 0, 0, -0.097, 32);
  if (rear) lathe(g, M.steel, [[0.024, -0.004], [0.024, 0.004], [0.02, 0.008], [0.008, 0.0095], [0.0005, 0.0098]], 'z', 0, 0, 0, 24);
  else { nut(g, M.steelDark, 0.0165, 0.012, 'z', 0, 0, -0.001); cyl(g, M.steel, 0.0105, 0.0105, 0.018, 'z', 0, 0, 0.0, 16); }
  bake(g);
  return g;
}

// ---------------------------------------------------------------- front corners
const F = {
  lbj: [1.333, 0.19, 0.72], top: [1.30, 0.845, 0.56], strut: [1.32, 0.48, 0.64],
  eye: [1.18, 0.345, 0.665], calA: 140 * D2R, earA: [112 * D2R, 168 * D2R],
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
      'The hub carries the brake disc and wheel and turns on a sealed double-row bearing pressed into the knuckle. The driveshaft splines through the middle and is held by the big hub nut. A rumbling that changes with speed and cornering is the classic sign of a worn bearing.', off,
      { explode: V(0, 0, s * 0.2) });
    const hsp = dyn(grp(hp, FX, WY, Z(FHZ)));
    const hm = tpl.hubF.clone(); if (s < 0) hm.rotation.y = PI; hsp.add(hm);
    A.spins.push(hsp);
    // ---- caliper, carrier and pads
    buildFrontCaliper(off, s, sid, Cap);
    // ---- knuckle
    buildFrontKnuckle(off, s, sid, Cap, C);
    // ---- strut, spring, top mount
    buildFrontStrut(root, off, s, sid, Cap, C);
    // ---- lower arm
    buildFrontArm(root, s, sid, Cap);
    // ---- wheel speed sensor
    const ws = part('br_wss_' + sid, Cap + ' wheel speed sensor', 'brakes',
      'Magnetic sensor that reads a coded ring on the wheel bearing seal. The ABS and stability control computer compares all four wheel speeds to spot a wheel locking or spinning. A faulty one turns on the ABS warning light.', off,
      { explode: V(0, 0.08, s * 0.08) });
    const wa = 100 * D2R, wx = FX + Math.cos(wa) * 0.040, wy = WY + Math.sin(wa) * 0.040;
    cyl(ws, M.plastic, 0.0085, 0.0085, 0.026, 'z', wx, wy, Z(0.709), 14);
    rbx(ws, M.plastic, 0.02, 0.014, 0.012, 0.003, wx, wy + 0.012, Z(0.703));
    bolt(ws, M.steelDark, 0.003, 0.004, 'z', wx - 0.012, wy + 0.01, Z(0.697));
    const sp = (d, dx, dz) => Ks.clone().addScaledVector(sAx, d).add(V(dx, 0, Z(dz)));
    tube(ws, M.wire, [[wx, wy + 0.014, Z(0.698)], [wx - 0.01, wy + 0.06, Z(0.69)], [1.296, 0.47, Z(0.665)], sp(0.08, -0.03, 0).toArray(), sp(0.16, -0.028, 0).toArray(), sp(0.25, -0.05, -0.015).toArray(), [1.24, 0.70, Z(0.595)]], 0.0028, 40, 6);
    // ---- flexible brake hose (moves with the steering)
    const hose = part('br_hose_' + sid, Cap + ' brake hose', 'brakes',
      'Reinforced rubber hose that lets the caliper move with the steering and suspension while carrying fluid from the steel pipe on the body. Look for cracks or bulges at every service.', off, { explode: V(0, 0.1, s * 0.12) });
    const bk = sp(0.11, -0.036, 0);
    const ca = F.calA, bx = FX + Math.cos(ca) * 0.142, by = WY + Math.sin(ca) * 0.142;
    tube(hose, M.hose, [[bx, by, Z(0.706)], [bx + 0.004, by + 0.05, Z(0.703)], [1.235, 0.50, Z(0.672)], [bk.x - 0.002, bk.y - 0.03, bk.z], bk.toArray()], 0.0052, 30, 8);
    box(hose, M.zinc, 0.004, 0.03, 0.018, bk.x, bk.y, bk.z);
    tube(hose, M.hose, [bk.toArray(), [bk.x - 0.03, bk.y + 0.04, Z(0.612)], [1.215, 0.665, Z(0.598)]], 0.0052, 16, 8);
    cyl(hose, M.steel, 0.007, 0.007, 0.016, 'z', bx, by, Z(0.712), 6);
  }
}

function buildFrontCaliper(off, s, sid, Cap) {
  const cal = part('br_caliper_' + sid, Cap + ' brake caliper', 'brakes',
    'Single-piston sliding caliper. Fluid pressure pushes the piston against the inner pad, and the whole caliper slides on two greased guide pins to pull the outer pad on as well. It is held to its carrier by the two guide bolts, so pads can be changed without disturbing the carrier.', off,
    { explode: V(-0.06, 0.12, s * 0.22), specs: SP({ Type: 'Single piston, sliding', Pistons: '1' }) });
  const zc = -0.045, u0 = zc - 0.0125, u1 = zc + 0.0125; // disc faces (outboard units)
  const g0 = sideGrp(cal, FX, WY, s * FHZ, s);
  const g = grp(g0); g.rotation.z = sa(F.calA, s);
  const up = s > 0 ? -1 : 1; // tangential sign that points up on this side
  const ci = M.caliper;
  // piston housing (inboard), bridge over the disc and outboard fingers
  cyl(g, ci, 0.031, 0.032, 0.042, 'z', 0.126, 0, u0 - 0.0335, 28);
  rbx(g, ci, 0.046, 0.086, 0.034, 0.008, 0.128, 0, u0 - 0.03);
  rbx(g, ci, 0.022, 0.082, u1 - u0 + 0.062, 0.006, 0.161, 0, zc - 0.018);
  for (const sg of [-1, 1]) rbx(g, ci, 0.05, 0.03, 0.012, 0.004, 0.135, sg * 0.024, u1 + 0.0115);
  // guide pin bosses with boots and bolts
  for (const sg of [-1, 1]) {
    cyl(g, ci, 0.011, 0.011, 0.028, 'z', 0.104, sg * 0.054, u0 - 0.032, 14);
    bolt(g, M.steelDark, 0.0055, 0.008, 'z', 0.104, sg * 0.054, u0 - 0.05);
    cyl(g, M.rubber, 0.0085, 0.0065, 0.012, 'z', 0.104, sg * 0.054, u0 - 0.012, 12);
  }
  // bleed nipple with cap
  rod(g, M.steel, [0.152, up * 0.02, u0 - 0.04], [0.168, up * 0.024, u0 - 0.046], 0.0035, 8);
  rod(g, M.rubber, [0.168, up * 0.024, u0 - 0.046], [0.175, up * 0.026, u0 - 0.049], 0.0045, 8);
  // hose union (banjo)
  cyl(g, M.steel, 0.008, 0.008, 0.012, 'z', 0.142, -up * 0.0, u0 - 0.052, 6);
  // carrier with two arms reaching over the disc
  const car = part('br_carrier_' + sid, Cap + ' caliper carrier', 'brakes',
    'Cast iron bracket bolted to the steering knuckle. The pads sit in it and it takes the braking torque, while the caliper body only clamps. Its two mounting bolts are much tighter than the guide bolts.', off,
    { explode: V(-0.05, 0.06, s * 0.16) });
  const h0 = sideGrp(car, FX, WY, s * FHZ, s);
  const h = grp(h0); h.rotation.z = sa(F.calA, s);
  for (const sg of [-1, 1]) {
    rbx(h, M.iron, 0.05, 0.016, 0.014, 0.004, 0.113, sg * 0.066, u0 - 0.009);
    rbx(h, M.iron, 0.016, 0.016, u1 - u0 + 0.03, 0.004, 0.156, sg * 0.064, zc);
    rbx(h, M.iron, 0.034, 0.014, 0.01, 0.003, 0.138, sg * 0.064, u1 + 0.007);
  }
  rbx(h, M.iron, 0.02, 0.14, 0.012, 0.004, 0.098, 0, u0 - 0.009);
  // pads
  const pads = part('br_pads_' + sid, Cap + ' brake pads', 'brakes',
    'Two pads, one each side of the disc. The friction material is bonded to a steel backing plate and wears down over time; most have a thin spring tab that squeals when they are nearly worn out.', off,
    { explode: V(-0.03, 0.2, s * 0.1), specs: SP({ 'Minimum lining': 'about 2 to 3 mm' }) });
  const q0 = sideGrp(pads, FX, WY, s * FHZ, s);
  const q = grp(q0); q.rotation.z = sa(F.calA, s);
  const sector = (r0, r1, a) => { const o = []; for (let i = 0; i <= 10; i++) { const t = -a + (2 * a * i) / 10; o.push([Math.cos(t) * r1, Math.sin(t) * r1]); } for (let i = 10; i >= 0; i--) { const t = -a + (2 * a * i) / 10; o.push([Math.cos(t) * r0, Math.sin(t) * r0]); } return shape(o); };
  for (const [fz, bz] of [[u0 - 0.005, u0 - 0.0125], [u1 + 0.005, u1 + 0.0125]]) {
    extrude(q, T.padF, sector(0.102, 0.147, 0.33), 0.0098, 'z', 0, 0, fz);
    extrude(q, M.steelDark, sector(0.098, 0.150, 0.40), 0.005, 'z', 0, 0, bz);
  }
}

function buildFrontKnuckle(off, s, sid, Cap, C) {
  const Z = (z) => s * z;
  const k = part('fs_knuckle_' + sid, Cap + ' steering knuckle', 'fsusp',
    'Cast iron upright that holds the wheel bearing. The strut clamps into its top, the lower arm ball joint into its bottom and the track rod end into the steering arm at the back, so the whole corner pivots on these points when you steer.', off,
    { explode: V(0, -0.02, s * 0.12) });
  const ir = M.iron;
  ring(k, ir, 0.0405, 0.06, 0.072, 'z', FX, WY, Z(0.759), 40);
  ring(k, M.steel, 0.034, 0.0405, 0.004, 'z', FX, WY, Z(0.721), 32);
  const ear = F.earA.map((a) => [FX + Math.cos(a) * 0.108, WY + Math.sin(a) * 0.108]);
  const hull = hullCircles([[FX, WY, 0.07], [1.326, 0.40, 0.026], [1.333, 0.238, 0.022], [1.258, 0.318, 0.02]]);
  extrude(k, ir, shape(hull, [circlePts(FX, WY, 0.045, 24)]), 0.022, 'z', 0, 0, Z(0.735));
  F.earA.forEach((a, i) => { const [x, y] = ear[i]; cyl(k, ir, 0.016, 0.016, 0.034, 'z', x, y, Z(0.737), 16); bolt(k, M.steelDark, 0.0065, 0.01, 'z', x, y, Z(0.717)); beam(k, ir, [FX + Math.cos(a) * 0.05, WY + Math.sin(a) * 0.05, Z(0.737)], [x, y, Z(0.737)], 0.022, 0.026, V(0, 0, 1), 0.005); });
  // upper arm to the strut clamp
  beam(k, ir, [FX + 0.004, 0.37, Z(0.735)], [1.322, 0.44, Z(0.66)], 0.045, 0.03, V(1, 0, 0), 0.008);
  const sf = frameGrp(k, C.Ks, C.sAx, V(0, 0, 1));
  ring(sf, ir, 0.0255, 0.034, 0.10, 'y', 0, -0.026, 0, 28);
  for (const dz of [-0.008, 0.008]) box(sf, ir, 0.03, 0.08, 0.007, -0.046, -0.026, dz);
  bolt(sf, M.steelDark, 0.0055, 0.01, 'z', -0.052, -0.045, 0.02);
  // lower boss with the ball joint pinch bolt
  beam(k, ir, [FX + 0.004, 0.27, Z(0.735)], [1.333, 0.235, Z(0.722)], 0.042, 0.03, V(1, 0, 0), 0.008);
  cyl(k, ir, 0.021, 0.021, 0.032, 'y', 1.333, 0.229, Z(0.72), 20);
  bolt(k, M.steelDark, 0.0055, 0.01, 'x', 1.362, 0.228, Z(0.72));
  // steering arm and track rod end eye
  beam(k, ir, [1.262, 0.312, Z(0.733)], [1.184, 0.343, Z(0.668)], 0.026, 0.024, V(0, 1, 0), 0.006);
  cyl(k, ir, 0.016, 0.016, 0.024, 'y', F.eye[0], F.eye[1], Z(F.eye[2]), 18);
  // sensor boss
  rbx(k, ir, 0.024, 0.02, 0.02, 0.004, FX - 0.007, WY + 0.055, Z(0.722));
  // splash shield (backing plate), open where the caliper sits
  const g0 = sideGrp(k, FX, WY, Z(0.7535), s);
  const phi = (a) => sa(a, s) + PI / 2;
  latheArc(g0, T.zincDS, [[0.064, -0.003], [0.068, 0.0], [0.142, 0.0], [0.147, 0.006]], phi(180 * D2R), 285 * D2R, 'z', 0, 0, 0, 40);
}

function buildFrontStrut(root, off, s, sid, Cap, C) {
  const L = C.SL; // knuckle reference point to the top of the strut tower
  const st = part('fs_strut_' + sid, Cap + ' strut (damper)', 'fsusp',
    'MacPherson strut: a twin-tube damper whose body is clamped into the knuckle and whose rod is held by the top mount. It turns with the steering on a bearing at the top. A leaking or bouncy strut lets the wheel hop over bumps and lengthens stopping distances.', off,
    { explode: V(0.0, 0.34, s * 0.06), specs: SP({ Type: 'Twin-tube gas damper' }) });
  const f = frameGrp(st, C.Ks, C.sAx, V(0, 0, 1));
  cyl(f, T.paint, 0.025, 0.025, 0.262, 'y', 0, 0.059, 0, 28);
  lathe(f, T.paint, [[0.0005, -0.078], [0.02, -0.077], [0.025, -0.072]], 'y', 0, 0, 0, 24);
  ring(f, T.paint, 0.0252, 0.031, 0.02, 'y', 0, 0.156, 0, 24);
  lathe(f, T.paintDS, [[0.0255, 0.164], [0.044, 0.167], [0.060, 0.170], [0.068, 0.176], [0.071, 0.186]], 'y', 0, 0, 0, 30);
  cyl(f, M.steelDark, 0.019, 0.0245, 0.012, 'y', 0, 0.195, 0, 24);
  cyl(f, M.steel, 0.011, 0.011, L - 0.195, 'y', 0, (L + 0.195) / 2, 0, 16);
  lathe(f, M.rubber, bellowsProf(0.022, 0.016, 0.022, 0.018, 0.029, 0.026, 0.088, 5), 'y', 0, 0.20, 0, 24);
  lathe(f, T.bump, [[0.012, L - 0.088], [0.021, L - 0.085], [0.026, L - 0.075], [0.023, L - 0.067], [0.026, L - 0.058], [0.023, L - 0.05], [0.014, L - 0.047]], 'y', 0, 0, 0, 24);
  lathe(f, T.paintDS, [[0.071, L - 0.047], [0.068, L - 0.038], [0.058, L - 0.031], [0.036, L - 0.027], [0.013, L - 0.025]], 'y', 0, 0, 0, 30);
  ring(f, M.plastic, 0.016, 0.062, 0.009, 'y', 0, L - 0.018, 0, 36);
  // brackets: brake hose (rear) and anti-roll bar link (rear, inboard)
  const sp = (d, dx, dz) => C.Ks.clone().addScaledVector(C.sAx, d).add(V(dx, 0, s * dz));
  const hb = sp(0.11, -0.027, 0);
  box(st, T.paint, 0.016, 0.03, 0.022, hb.x, hb.y, hb.z);
  const lb = sp(0.06, -0.026, -0.006);
  box(st, T.paint, 0.03, 0.04, 0.008, lb.x - 0.008, lb.y, lb.z - s * 0.012);
  box(st, T.paint, 0.03, 0.04, 0.008, lb.x - 0.008, lb.y, lb.z + s * 0.012);
  C.link0 = sp(0.06, -0.044, -0.004);
  // coil spring
  const spg = part('fs_spring_' + sid, Cap + ' coil spring', 'fsusp',
    'Coil spring that carries the weight of this corner of the car and sits around the strut between the two spring seats. Springs can snap at the bottom coil with age, which makes a clunk and drops that corner slightly.', off,
    { explode: V(0, 0.24, s * 0.2) });
  const f2 = frameGrp(spg, C.Ks, C.sAx, V(0, 0, 1));
  addMesh(f2, coilGeo(0.062, 0.0062, L - 0.047 - 0.181, 4.3, 130), M.spring, 0, 0.181, 0);
  // top mount (stays with the body); everything here stays below the bonnet line
  const tm = part('fs_topmount_' + sid, Cap + ' strut top mount', 'fsusp',
    'Rubber mount bolted under the strut tower with three nuts. It isolates the strut from the body, and the bearing under it lets the strut turn with the steering. A worn one knocks over bumps or creaks at full lock.', root,
    { explode: V(0, 0.3, 0) });
  const f3 = frameGrp(tm, C.Ks, C.sAx, V(0, 0, 1));
  lathe(f3, M.rubber, [[0.017, L - 0.0135], [0.055, L - 0.0128], [0.06, L - 0.008], [0.057, L - 0.0035], [0.017, L - 0.003]], 'y', 0, 0, 0, 32);
  ring(f3, M.steelDark, 0.03, 0.072, 0.0025, 'y', 0, L - 0.0018, 0, 36);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2 + PI / 2;
    cyl(f3, M.steel, 0.004, 0.004, 0.012, 'y', Math.cos(a) * 0.05, L + 0.002, Math.sin(a) * 0.05, 8);
    nut(f3, M.steelDark, 0.0072, 0.006, 'y', Math.cos(a) * 0.05, L + 0.0032, Math.sin(a) * 0.05);
  }
  nut(f3, M.steelDark, 0.0105, 0.007, 'y', 0, L + 0.004, 0);
  lathe(f3, M.plastic, [[0.027, L + 0.0005], [0.027, L + 0.0075], [0.023, L + 0.0125], [0.012, L + 0.0155], [0.0005, L + 0.0162]], 'y', 0, 0, 0, 24);
}

function buildFrontArm(root, s, sid, Cap) {
  const Z = (z) => s * z;
  const a = part('fs_arm_' + sid, Cap + ' lower control arm', 'fsusp',
    'Pressed steel L-shaped wishbone. The front bush takes cornering loads and the big rear bush soaks up braking and bump harshness. The ball joint at its outer end is riveted or bolted in and can be renewed; split boots and clonks over bumps are the usual warning signs.', root,
    { explode: V(0, -0.16, s * 0.1) });
  const out = [[1.372, 0.748], [1.398, 0.60], [1.406, 0.528], [1.410, 0.47], [1.352, 0.468], [1.345, 0.52], [1.33, 0.552], [1.20, 0.528], [1.13, 0.512], [1.118, 0.44], [1.03, 0.432], [1.018, 0.50], [1.05, 0.538], [1.17, 0.602], [1.26, 0.686], [1.292, 0.745], [1.33, 0.77]];
  const hole = [[1.305, 0.585], [1.21, 0.566], [1.285, 0.655]];
  extrude(a, T.subDS, shape(out.map(([x, z]) => [x, -Z(z)]), [hole.map(([x, z]) => [x, -Z(z)])]), 0.005, 'y', 0, 0.197, 0);
  const Y0 = 0.195;
  ribbon(a, T.subDS, [[1.372, Y0, Z(0.748)], [1.398, Y0, Z(0.60)], [1.406, Y0, Z(0.528)]], 0.024);
  ribbon(a, T.subDS, [[1.05, Y0, Z(0.538)], [1.17, Y0, Z(0.602)], [1.26, Y0, Z(0.686)], [1.292, Y0, Z(0.745)]], 0.024);
  ribbon(a, T.subDS, [[1.345, Y0, Z(0.52)], [1.33, Y0, Z(0.552)], [1.20, Y0, Z(0.528)], [1.13, Y0, Z(0.512)]], 0.018);
  // ball joint
  lathe(a, M.steelDark, [[0.0005, 0.163], [0.02, 0.164], [0.024, 0.17], [0.024, 0.192], [0.018, 0.196]], 'y', 1.333, 0, Z(0.72), 24);
  lathe(a, M.rubber, [[0.019, 0.195], [0.024, 0.2], [0.021, 0.207], [0.012, 0.212], [0.0085, 0.214]], 'y', 1.333, 0, Z(0.72), 20);
  for (let i = 0; i < 3; i++) { const t = (i / 3) * PI * 2; cyl(a, M.steel, 0.004, 0.004, 0.006, 'y', 1.333 + Math.cos(t) * 0.03, 0.199, Z(0.72) + Math.sin(t) * 0.03, 8); }
  // front bush (axis along X) and rear hydro bush (vertical)
  bush(a, 0.006, 0.026, 0.056, 'x', 1.38, 0.205, Z(0.50));
  bolt(a, M.steelDark, 0.006, 0.01, 'x', 1.418, 0.205, Z(0.50));
  bush(a, 0.007, 0.042, 0.048, 'y', 1.07, 0.212, Z(0.47));
  nut(a, M.steelDark, 0.011, 0.009, 'y', 1.07, 0.183, Z(0.47));
}

// ---------------------------------------------------------------- steering
const RK = { x: 1.12, y: 0.33, j: 0.385, pin: 0.28 };
function buildSteering(root, A) {
  const r = part('fs_rack', 'Steering rack', 'fsusp',
    'Power-assisted rack and pinion. The pinion on the right-hand end is turned by the steering column and moves the toothed rack sideways, pushing and pulling the track rods. Hydraulic pressure from the electrically driven pump helps it, through the valve on the pinion housing and the pipes along the rack.', root,
    { explode: V(-0.12, -0.12, 0), specs: SP({ Type: 'Rack and pinion, hydraulic assistance', 'Pump drive': 'Electric motor' }) });
  const { x, y } = RK;
  cyl(r, M.alu, 0.0235, 0.0235, 0.50, 'z', x, y, 0.03, 28);
  cyl(r, M.alu, 0.0275, 0.0275, 0.30, 'z', x, y, -0.13, 28);
  for (const z of [-0.28, 0.02]) lathe(r, M.alu, [[0.0236, -0.008], [0.031, -0.006], [0.031, 0.006], [0.0236, 0.008]], 'z', x, y, z, 28);
  rbx(r, M.alu, 0.07, 0.075, 0.12, 0.012, x, y + 0.004, RK.pin);
  const pd = V(-0.303, 0.947, 0.0758).normalize();
  const pg = frameGrp(r, V(x, y, RK.pin), pd);
  cyl(pg, M.alu, 0.031, 0.031, 0.075, 'y', 0, 0.06, 0, 28);
  cyl(pg, M.alu, 0.026, 0.026, 0.02, 'y', 0, 0.105, 0, 24);
  cyl(pg, M.steel, 0.011, 0.011, 0.03, 'y', 0, 0.123, 0, 16);
  for (const [dx, dz] of [[0.033, 0.012], [0.033, -0.012], [-0.012, 0.033], [0.012, 0.033]]) cyl(pg, M.steel, 0.006, 0.006, 0.012, 'x', dx, 0.075, dz, 6);
  // mounting clamps on the subframe
  for (const z of [-0.28, 0.16]) {
    torus(r, M.steelDark, 0.03, 0.005, 'z', x, y, z, 24, 6, PI, 0, 0, 0);
    box(r, M.steelDark, 0.11, 0.008, 0.035, x, y - 0.03, z);
    for (const dx of [-0.045, 0.045]) bolt(r, M.steelDark, 0.006, 0.01, 'y', x + dx, y - 0.022, z);
  }
  // hydraulic pipes along the rack and up to the pump
  const P0 = V(x, y, RK.pin).addScaledVector(pd, 0.075);
  tube(r, M.steel, [[P0.x + 0.033, P0.y, P0.z + 0.012], [x + 0.045, y + 0.02, 0.2], [x + 0.034, y + 0.015, 0.0], [x + 0.034, y + 0.015, -0.24], [x + 0.022, y + 0.008, -0.272]], 0.0035, 30, 5);
  tube(r, M.steel, [[P0.x + 0.033, P0.y - 0.008, P0.z - 0.012], [x + 0.045, y + 0.03, 0.15], [x + 0.03, y + 0.022, 0.05], [x + 0.022, y + 0.02, 0.025]], 0.0035, 20, 5);
  tube(r, M.steel, [[P0.x - 0.012, P0.y, P0.z + 0.033], [P0.x + 0.02, P0.y + 0.06, P0.z + 0.06], [1.2, 0.47, 0.37], [1.26, 0.5, 0.36]], 0.005, 24, 6);
  tube(r, M.hose, [[P0.x + 0.012, P0.y, P0.z + 0.033], [P0.x + 0.05, P0.y + 0.04, P0.z + 0.05], [1.21, 0.45, 0.33], [1.27, 0.48, 0.32]], 0.007, 24, 8);
  // gaiters (stretch and squash as the rack slides)
  for (const s of [1, -1]) {
    const z0 = s > 0 ? 0.32 : -0.28, len = RK.j + 0.022 - Math.abs(z0);
    const gm = lathe(r, M.rubber, bellowsProf(0.026, 0.011, 0.02, 0.012, 0.028, 0.016, len, 6), 'z', x, y, z0, 18);
    if (s < 0) gm.rotation.y = PI;
    dyn(gm);
    A.gaiters.push({ m: gm, s, len });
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
    lathe(rg, M.steelDark, [[0.0005, -0.016], [0.012, -0.014], [0.016, 0.0], [0.013, 0.012], [0.0095, 0.02], [0.0095, 0.03]], 'y', 0, 0, 0, 18);
    cyl(rg, M.steel, 0.0085, 0.0085, L0 - 0.09, 'y', 0, 0.025 + (L0 - 0.09) / 2, 0, 14);
    nut(rg, M.steelDark, 0.0125, 0.01, 'y', 0, L0 - 0.06, 0);
    cyl(rg, M.steelDark, 0.0115, 0.0115, 0.045, 'y', 0, L0 - 0.032, 0, 14);
    const te = dyn(grp(tp, H0.x, H0.y, H0.z));
    sph(te, M.steelDark, 0.019, 0, 0, 0, 16);
    cyl(te, M.steelDark, 0.012, 0.014, 0.02, 'x', 0.016, 0, 0, 14);
    lathe(te, M.rubber, [[0.016, 0.012], [0.017, 0.018], [0.01, 0.024], [0.008, 0.026]], 'y', 0, 0, 0, 16);
    cyl(te, M.steel, 0.0075, 0.0065, 0.036, 'y', 0, 0.03, 0, 12);
    nut(te, M.steelDark, 0.011, 0.008, 'y', 0, 0.05, 0);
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
    'Heavy pressed-steel cradle bolted to the body on rubber-free mounts. It carries both lower arms, the steering rack, the anti-roll bar and the lower torque rod that stops the engine rocking. Dropping it is part of a clutch or gearbox job on this car.', root,
    { explode: V(0, -0.3, 0) });
  const m = T.subDS;
  const prof = [[-0.55, 0.235], [-0.43, 0.235], [-0.40, 0.19], [-0.17, 0.186], [-0.12, 0.274], [0.24, 0.274], [0.29, 0.186], [0.40, 0.19], [0.43, 0.235], [0.55, 0.235], [0.55, 0.29], [0.40, 0.276], [0.30, 0.25], [0.25, 0.30], [-0.13, 0.30], [-0.18, 0.25], [-0.40, 0.276], [-0.55, 0.29]];
  extrude(sf, M.subframe, shape(prof.map(([z, yy]) => [-z, yy])), 0.15, 'x', 1.055, 0, 0, 0.005);
  for (const xx of [0.978, 1.132]) ribbon(sf, m, prof.slice(0, 10).map(([z, yy]) => [xx, yy, z]), 0.012);
  for (const s of [1, -1]) {
    const Z = (z) => s * z;
    sweep(sf, M.subframe, [[1.12, 0.214, Z(0.455)], [1.40, 0.218, Z(0.457)], [1.60, 0.226, Z(0.46)]], [0.055, 0.055]);
    beam(sf, M.subframe, [1.62, 0.21, Z(0.462)], [1.625, 0.395, Z(0.525)], 0.06, 0.05, V(1, 0, 0), 0.006);
    cyl(sf, M.steelDark, 0.022, 0.022, 0.014, 'y', 1.625, 0.392, Z(0.527), 16);
    bolt(sf, M.steelDark, 0.008, 0.012, 'y', 1.625, 0.204, Z(0.462));
    // front lower arm bush brackets
    for (const dx of [-0.034, 0.034]) box(sf, M.subframe, 0.005, 0.07, 0.07, 1.38 + dx, 0.205, Z(0.495));
    rod(sf, M.steelDark, [1.335, 0.205, Z(0.50)], [1.425, 0.205, Z(0.50)], 0.006, 10);
    // rear mounts to the chassis rail
    cyl(sf, M.steelDark, 0.02, 0.02, 0.09, 'y', 1.10, 0.33, Z(0.52), 16);
    cyl(sf, M.steelDark, 0.026, 0.026, 0.012, 'y', 1.10, 0.29, Z(0.52), 16);
    bolt(sf, M.steelDark, 0.008, 0.012, 'y', 1.07, 0.296, Z(0.47));
  }
  for (const z of [-0.28, 0.16]) box(sf, M.subframe, 0.05, 0.04, 0.04, RK.x, z < 0 ? 0.282 : 0.29, z);
  // torque rod bracket
  for (const z of [0.055, 0.105]) box(sf, M.subframe, 0.06, 0.055, 0.006, 1.165, 0.248, z);
  rod(sf, M.steelDark, [1.165, 0.25, 0.045], [1.165, 0.25, 0.118], 0.006, 10);
  bolt(sf, M.steelDark, 0.006, 0.01, 'z', 1.165, 0.25, 0.122);
  for (const [xx, z] of [[1.0, -0.32], [1.0, 0.32], [1.11, -0.33], [1.11, 0.33]]) box(sf, M.steelDark, 0.018, 0.002, 0.03, xx, 0.185, z);

  // anti-roll bar
  const ab = part('fs_arb', 'Front anti-roll bar', 'fsusp',
    'Torsion bar that links the two front struts through drop links. When the car leans in a corner it twists and pushes the outer side up, reducing body roll. It is clamped to the back of the subframe in two rubber bushes.', root,
    { explode: V(-0.2, -0.18, 0) });
  const half = [[0.955, 0.222, 0.0], [0.955, 0.222, 0.26], [0.955, 0.222, 0.40], [0.985, 0.222, 0.50], [1.06, 0.222, 0.565], [1.20, 0.222, 0.60]];
  const pts = [...half.slice(1).reverse().map(([a, b, c]) => [a, b, -c]), [0.955, 0.24, -0.20], [0.955, 0.288, -0.11], [0.955, 0.29, 0.06], [0.955, 0.288, 0.20], [0.955, 0.24, 0.27], ...half.slice(2)];
  tube(ab, M.spring, pts, 0.0105, 72, 8, false, 0.3);
  for (const s of [1, -1]) {
    const z = s * 0.33;
    ring(ab, M.rubber, 0.0105, 0.021, 0.032, 'z', 0.955, 0.222, z, 18);
    torus(ab, M.steelDark, 0.023, 0.004, 'z', 0.955, 0.222, z, 20, 6, PI, 0, 0, PI / 2);
    for (const dy of [-0.029, 0.029]) { box(ab, M.steelDark, 0.026, 0.008, 0.03, 0.966, 0.222 + dy, z); bolt(ab, M.steelDark, 0.005, 0.008, 'x', 0.958, 0.222 + dy, z); }
    // flattened end eye
    cyl(ab, M.spring, 0.016, 0.016, 0.012, 'y', 1.20, 0.222, s * 0.60, 18);
  }
  // drop links (re-aimed every frame)
  for (const C of A.front) {
    const s = C.s, sid = C.sid;
    const dl = part('fs_droplink_' + sid, (s > 0 ? 'Right' : 'Left') + ' front anti-roll bar link', 'fsusp',
      'Long drop link with a small ball joint at each end, connecting the anti-roll bar to the strut. A worn link is the usual cause of a light knocking from the front over small bumps.', root,
      { explode: V(-0.08, -0.05, s * 0.15) });
    const a0 = V(1.20, 0.232, s * 0.60), b0 = C.link0.clone();
    const L0 = a0.distanceTo(b0);
    const g = dyn(grp(dl, a0.x, a0.y, a0.z));
    sph(g, M.steelDark, 0.014, 0, 0.012, 0, 14);
    cyl(g, M.steel, 0.0065, 0.0065, L0 - 0.04, 'y', 0, L0 / 2, 0, 10);
    sph(g, M.steelDark, 0.014, 0, L0 - 0.012, 0, 14);
    for (const yy of [0.022, L0 - 0.022]) lathe(g, M.rubber, [[0.012, yy - 0.006], [0.0135, yy], [0.009, yy + 0.006]], 'y', 0, 0, 0, 14);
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
    'Single-piston sliding caliper with the handbrake built in. Pulling the handbrake lever turns a cam and screw inside the piston housing that pushes the pads on mechanically, so there are no separate handbrake shoes. When fitting new pads the piston has to be wound back in, not pushed.', root,
    { explode: V(-0.08, 0.12, s * 0.22), specs: SP({ Type: 'Single piston, sliding', Handbrake: 'Integrated in the caliper' }) });
  const zc = -0.038, u0 = zc - 0.0055, u1 = zc + 0.0055;
  const g0 = sideGrp(cal, RX, WY, s * RHZ, s), g = grp(g0); g.rotation.z = sa(RB.calA, s);
  const up = s > 0 ? -1 : 1, ci = M.caliper;
  cyl(g, ci, 0.0245, 0.0255, 0.036, 'z', 0.113, 0, u0 - 0.03, 24);
  rbx(g, ci, 0.04, 0.07, 0.03, 0.007, 0.115, 0, u0 - 0.026);
  rbx(g, ci, 0.018, 0.068, u1 - u0 + 0.052, 0.005, 0.149, 0, zc - 0.014);
  for (const sg of [-1, 1]) rbx(g, ci, 0.042, 0.024, 0.01, 0.003, 0.124, sg * 0.02, u1 + 0.0105);
  for (const sg of [-1, 1]) {
    cyl(g, ci, 0.0095, 0.0095, 0.024, 'z', 0.098, sg * 0.047, u0 - 0.03, 12);
    bolt(g, M.steelDark, 0.005, 0.007, 'z', 0.098, sg * 0.047, u0 - 0.046);
    cyl(g, M.rubber, 0.0075, 0.006, 0.01, 'z', 0.098, sg * 0.047, u0 - 0.013, 12);
  }
  // handbrake mechanism: cam housing, lever and cable bracket
  cyl(g, M.aluDark, 0.019, 0.019, 0.032, 'z', 0.113, 0, u0 - 0.063, 20);
  rbx(g, M.steelDark, 0.056, 0.014, 0.007, 0.003, 0.09, up * 0.004, u0 - 0.08);
  rbx(g, M.steelDark, 0.03, 0.012, 0.03, 0.003, 0.068, -up * 0.03, u0 - 0.056);
  rod(g, M.steel, [0.144, up * 0.016, u0 - 0.035], [0.158, up * 0.019, u0 - 0.04], 0.003, 8);
  rod(g, M.rubber, [0.158, up * 0.019, u0 - 0.04], [0.164, up * 0.021, u0 - 0.042], 0.004, 8);
  cyl(g, M.steel, 0.007, 0.007, 0.01, 'z', 0.128, -up * 0.012, u0 - 0.047, 6);
  // world positions the cables and hoses aim for
  const a = RB.calA;
  C.lever = V(RX + Math.cos(a) * 0.064, WY + Math.sin(a) * 0.064, s * (RHZ + u0 - 0.08));
  C.banjo = V(RX + Math.cos(a) * 0.128, WY + Math.sin(a) * 0.128, s * (RHZ + u0 - 0.05));
  const car = part('br_carrier_' + sid, Cap + ' caliper carrier', 'brakes',
    'Bracket bolted to the rear knuckle that holds the pads and takes the braking load. The caliper slides on pins that run in it.', root,
    { explode: V(-0.06, 0.06, s * 0.16) });
  const h0 = sideGrp(car, RX, WY, s * RHZ, s), h = grp(h0); h.rotation.z = sa(RB.calA, s);
  for (const sg of [-1, 1]) {
    rbx(h, M.iron, 0.044, 0.014, 0.012, 0.003, 0.102, sg * 0.058, u0 - 0.008);
    rbx(h, M.iron, 0.014, 0.014, u1 - u0 + 0.026, 0.003, 0.145, sg * 0.056, zc);
    rbx(h, M.iron, 0.03, 0.012, 0.008, 0.002, 0.127, sg * 0.056, u1 + 0.006);
  }
  rbx(h, M.iron, 0.018, 0.12, 0.011, 0.004, 0.088, 0, u0 - 0.008);
  const pads = part('br_pads_' + sid, Cap + ' brake pads', 'brakes',
    'Inner and outer rear pads. They are thinner than the fronts because the rear brakes do less work.', root,
    { explode: V(-0.04, 0.2, s * 0.1) });
  const q0 = sideGrp(pads, RX, WY, s * RHZ, s), q = grp(q0); q.rotation.z = sa(RB.calA, s);
  const sector = (r0, r1, aa) => { const o = []; for (let i = 0; i <= 10; i++) { const t = -aa + (2 * aa * i) / 10; o.push([Math.cos(t) * r1, Math.sin(t) * r1]); } for (let i = 10; i >= 0; i--) { const t = -aa + (2 * aa * i) / 10; o.push([Math.cos(t) * r0, Math.sin(t) * r0]); } return shape(o); };
  for (const [fz, bz] of [[u0 - 0.004, u0 - 0.0098], [u1 + 0.004, u1 + 0.0098]]) {
    extrude(q, T.padF, sector(0.096, 0.136, 0.31), 0.0078, 'z', 0, 0, fz);
    extrude(q, M.steelDark, sector(0.092, 0.139, 0.38), 0.0035, 'z', 0, 0, bz);
  }
}

function buildRearKnuckle(root, s, sid, Cap, C) {
  const Z = (z) => s * z;
  const k = part('rs_knuckle_' + sid, Cap + ' knuckle', 'rsusp',
    'Cast upright that carries the hub bearing and ties all the rear links together: the trailing blade at the front, the upper and lower arms, the toe link and the damper. Its position sets the rear camber and toe.', root,
    { explode: V(0, 0, s * 0.13) });
  const ir = M.iron;
  ring(k, ir, 0.04, 0.058, 0.066, 'z', RX, WY, Z(0.768), 40);
  const hull = hullCircles([[RX, WY, 0.066], [-1.275, 0.47, 0.022], [-1.37, 0.172, 0.022], [-1.205, 0.208, 0.02], [-1.25, 0.30, 0.03]]);
  extrude(k, ir, shape(hull, [circlePts(RX, WY, 0.044, 24)]), 0.024, 'z', 0, 0, Z(0.725));
  const ear = RB.earA.map((a) => [RX + Math.cos(a) * 0.10, WY + Math.sin(a) * 0.10]);
  RB.earA.forEach((a, i) => { const [x, y] = ear[i]; cyl(k, ir, 0.014, 0.014, 0.03, 'z', x, y, Z(0.728), 14); bolt(k, M.steelDark, 0.006, 0.009, 'z', x, y, Z(0.71)); beam(k, ir, [RX + Math.cos(a) * 0.05, WY + Math.sin(a) * 0.05, Z(0.728)], [x, y, Z(0.728)], 0.02, 0.024, V(0, 0, 1), 0.004); });
  // lobes for the links (forks with through bolts along X)
  for (const [x, y, z] of [[-1.275, 0.47, 0.70], [-1.37, 0.172, 0.70], [-1.205, 0.208, 0.692]]) {
    for (const dx of [-0.024, 0.024]) rbx(k, ir, 0.008, 0.04, 0.04, 0.003, x + dx, y, Z(z));
    rod(k, M.steelDark, [x - 0.034, y, Z(z)], [x + 0.034, y, Z(z)], 0.0055, 8);
    nut(k, M.steelDark, 0.009, 0.007, 'x', x + 0.034, y, Z(z));
  }
  // damper stud at the rear, pointing inboard
  beam(k, ir, [RX - 0.05, WY - 0.05, Z(0.725)], [-1.45, 0.215, Z(0.712)], 0.03, 0.024, V(0, 0, 1), 0.006);
  rbx(k, ir, 0.04, 0.036, 0.03, 0.006, -1.45, 0.215, Z(0.70));
  cyl(k, M.steel, 0.009, 0.009, 0.075, 'z', -1.45, 0.215, Z(0.65), 12);
  nut(k, M.steelDark, 0.014, 0.01, 'z', -1.45, 0.215, Z(0.612));
  // boss that the blade bolts to
  rbx(k, ir, 0.085, 0.1, 0.075, 0.01, -1.248, 0.312, Z(0.676));
  for (const [dx, dy] of [[-0.025, -0.03], [0.025, -0.03], [-0.025, 0.03], [0.025, 0.03]]) bolt(k, M.steelDark, 0.006, 0.009, 'z', -1.248 + dx, 0.312 + dy, Z(0.634));
  // wheel speed sensor boss
  const wsA = 40 * D2R;
  rbx(k, ir, 0.024, 0.024, 0.02, 0.004, RX + Math.cos(wsA) * 0.05, WY + Math.sin(wsA) * 0.05, Z(0.726));
  C.wss = V(RX + Math.cos(wsA) * 0.041, WY + Math.sin(wsA) * 0.041, Z(0.722));
  // splash shield
  const g0 = sideGrp(k, RX, WY, Z(0.7665), s);
  latheArc(g0, T.zincDS, [[0.062, -0.003], [0.066, 0.0], [0.132, 0.0], [0.137, 0.005]], sa(185 * D2R, s) + PI / 2, 290 * D2R, 'z', 0, 0, 0, 36);

  // trailing blade
  const bl = part('rs_blade_' + sid, Cap + ' trailing blade arm', 'rsusp',
    'The Control Blade itself: a flat pressed-steel arm bolted to the knuckle and to a bush on the body ahead of the wheel. It is stiff fore and aft but can flex sideways, so it locates the wheel lengthways while the transverse links control camber and toe. The front bush is a common wear item.', root,
    { explode: V(0.18, -0.06, s * 0.06) });
  const out = [[-1.292, 0.372], [-1.292, 0.262], [-1.20, 0.252], [-1.06, 0.266], [-0.93, 0.276], [-0.885, 0.27], [-0.845, 0.282], [-0.826, 0.305], [-0.84, 0.332], [-0.88, 0.343], [-0.93, 0.336], [-1.06, 0.343], [-1.20, 0.366], [-1.25, 0.382]];
  extrude(bl, M.subframe, shape(out, [circlePts(-0.86, 0.305, 0.036, 20)]), 0.006, 'z', 0, 0, Z(0.640));
  ribbon(bl, T.subDS, [[-1.25, 0.379, Z(0.637)], [-1.20, 0.364, Z(0.637)], [-1.06, 0.341, Z(0.637)], [-0.93, 0.334, Z(0.637)]], 0.02, V(0, 0, -s));
  ribbon(bl, T.subDS, [[-1.20, 0.254, Z(0.637)], [-1.06, 0.268, Z(0.637)], [-0.93, 0.278, Z(0.637)]], 0.02, V(0, 0, -s));
  bush(bl, 0.007, 0.032, 0.05, 'z', -0.86, 0.305, Z(0.64));
  // body bracket for the front bush
  for (const z of [0.603, 0.677]) box(bl, M.steelDark, 0.07, 0.11, 0.004, -0.86, 0.345, Z(z));
  box(bl, M.steelDark, 0.12, 0.004, 0.1, -0.86, 0.398, Z(0.64));
  rod(bl, M.steelDark, [-0.86, 0.305, Z(0.595)], [-0.86, 0.305, Z(0.685)], 0.0065, 10);
  nut(bl, M.steelDark, 0.011, 0.008, 'z', -0.86, 0.305, Z(0.689));
  for (const dx of [-0.045, 0.045]) bolt(bl, M.steelDark, 0.006, 0.009, 'y', -0.86 + dx, 0.393, Z(0.64));
  C.bladeBush = V(-0.86, 0.305, Z(0.64));
}

function buildRearLinks(root, s, sid, Cap, C) {
  const Z = (z) => s * z;
  // upper arm
  const ua = part('rs_upperarm_' + sid, Cap + ' upper arm', 'rsusp',
    'Short transverse link at the top of the knuckle. Together with the lower arm it sets the rear camber, and its length is chosen so the wheel leans into corners slightly as the suspension compresses.', root,
    { explode: V(0, 0.14, s * 0.06) });
  tube(ua, M.subframe, [[-1.24, 0.37, Z(0.38)], [-1.25, 0.405, Z(0.49)], [-1.262, 0.44, Z(0.60)], [-1.275, 0.47, Z(0.676)]], 0.0125, 24, 10);
  bush(ua, 0.006, 0.02, 0.04, 'x', -1.24, 0.37, Z(0.36));
  bush(ua, 0.006, 0.017, 0.036, 'x', -1.275, 0.47, Z(0.70));
  // lower arm (spring link)
  const la = part('rs_lowerarm_' + sid, Cap + ' lower arm (spring link)', 'rsusp',
    'Large pressed-steel transverse arm. The coil spring sits in the pan in its middle, so it takes most of the car\'s weight at this corner, and the anti-roll bar link also connects to it. Check the pan for rust and the bushes for splits.', root,
    { explode: V(0, -0.18, s * 0.06) });
  const Pi = V(-1.40, 0.235, Z(0.31)), Po = V(-1.37, 0.172, Z(0.70));
  const Lla = Pi.distanceTo(Po);
  const f = frameGrp(la, Pi, Po.clone().sub(Pi), V(0, 1, 0));
  const ol = [[-0.03, -0.015], [0.03, -0.015], [0.048, 0.06], [0.076, 0.12], [0.086, 0.175], [0.076, 0.245], [0.046, 0.30], [0.026, Lla + 0.012], [-0.026, Lla + 0.012], [-0.046, 0.30], [-0.076, 0.245], [-0.086, 0.175], [-0.076, 0.12], [-0.048, 0.06]];
  extrude(f, T.subDS, shape(ol), 0.004, 'z', 0, 0, -0.022);
  for (const sg of [-1, 1]) ribbon(f, T.subDS, ol.filter(([x]) => x * sg > 0).map(([x, y]) => [x, y, -0.024]).sort((a, b) => a[1] - b[1]), 0.04, V(0, 0, 1));
  bush(la, 0.006, 0.024, 0.05, 'x', Pi.x, Pi.y, Pi.z);
  bush(la, 0.006, 0.019, 0.04, 'x', Po.x, Po.y, Po.z);
  // spring pan (vertical axis, car frame)
  lathe(la, T.subDS, [[0.016, 0.192], [0.05, 0.193], [0.066, 0.2], [0.072, 0.212]], 'y', -1.40, 0, Z(0.48), 32);
  ring(la, M.rubber, 0.05, 0.066, 0.008, 'y', -1.40, 0.204, Z(0.48), 32);
  C.armLink = V(-1.318, 0.208, Z(0.545));
  // coil spring
  const sp = part('rs_spring_' + sid, Cap + ' coil spring', 'rsusp',
    'The rear spring sits on its own between the lower arm and the body, away from the damper, which leaves more room in the boot. It is held in place only by its seats, so it can come out once the lower arm is lowered.', root,
    { explode: V(0, 0.2, s * 0.12) });
  addMesh(sp, coilGeo(0.0605, 0.0058, 0.224, 6.0, 160), M.spring, -1.40, 0.21, Z(0.48));
  ring(sp, M.rubber, 0.05, 0.068, 0.007, 'y', -1.40, 0.4365, Z(0.48), 32);
  lathe(sp, T.subDS, [[0.072, 0.432], [0.07, 0.44], [0.05, 0.444], [0.02, 0.445]], 'y', -1.40, 0, Z(0.48), 32);
  // toe link
  const tl = part('rs_toelink_' + sid, Cap + ' toe link', 'rsusp',
    'Thin link in front of the lower arm that stops the wheel steering itself as the suspension moves. The rear tracking is set with an eccentric bolt at its inner end.', root,
    { explode: V(0.1, -0.12, s * 0.08) });
  rod(tl, M.steelDark, [-1.15, 0.255, Z(0.38)], [-1.205, 0.208, Z(0.672)], 0.0095, 12);
  bush(tl, 0.005, 0.016, 0.032, 'x', -1.15, 0.255, Z(0.36));
  bush(tl, 0.005, 0.015, 0.03, 'x', -1.205, 0.208, Z(0.692));
  cyl(tl, M.zinc, 0.016, 0.016, 0.004, 'x', -1.124, 0.255, Z(0.36), 16);
  box(tl, M.yellow, 0.002, 0.012, 0.003, -1.1215, 0.262, Z(0.36));
  // damper
  const dp = part('rs_damper_' + sid, Cap + ' damper', 'rsusp',
    'Gas-filled telescopic damper bolted to the back of the knuckle at the bottom and to the body inside the wheel arch at the top. It only controls how fast the suspension moves; the separate coil spring carries the weight.', root,
    { explode: V(-0.08, 0.26, s * 0.06) });
  const Pl = V(-1.45, 0.215, Z(0.632)), Pu = V(-1.43, 0.665, Z(0.61));
  const dL = Pl.distanceTo(Pu);
  const df = frameGrp(dp, Pl, Pu.clone().sub(Pl), V(0, 0, 1));
  ring(df, T.paint, 0.009, 0.019, 0.034, 'z', 0, 0, 0, 20);
  ring(df, M.rubber, 0.0095, 0.016, 0.03, 'z', 0, 0, 0, 16);
  cyl(df, T.paint, 0.0225, 0.0225, 0.275, 'y', 0, 0.155, 0, 24);
  cyl(df, M.steel, 0.0088, 0.0088, dL - 0.29, 'y', 0, 0.29 + (dL - 0.29) / 2, 0, 12);
  cyl(df, M.plastic, 0.0275, 0.0275, 0.15, 'y', 0, 0.335, 0, 24, true);
  lathe(df, M.plastic, [[0.0275, 0.41], [0.02, 0.415], [0.01, 0.416]], 'y', 0, 0, 0, 24);
  for (const yy of [dL - 0.03, dL - 0.004]) cyl(df, M.rubber, 0.02, 0.02, 0.014, 'y', 0, yy, 0, 18);
  nut(df, M.steelDark, 0.009, 0.008, 'y', 0, dL + 0.008, 0);
  // top bracket on the wheel arch
  rbx(dp, T.paint, 0.09, 0.012, 0.07, 0.004, Pu.x, Pu.y - 0.017, Pu.z);
  for (const dx of [-0.032, 0.032]) bolt(dp, M.steelDark, 0.006, 0.009, 'y', Pu.x + dx, Pu.y - 0.026, Pu.z);
  // wheel speed sensor and wire
  const ws = part('br_wss_' + sid, Cap + ' wheel speed sensor', 'brakes',
    'Reads the magnetic ring in the hub bearing so the ABS and stability control know how fast this wheel is turning.', root,
    { explode: V(0.05, 0.08, s * 0.08) });
  cyl(ws, M.plastic, 0.0085, 0.0085, 0.024, 'z', C.wss.x, C.wss.y, C.wss.z - s * 0.012, 14);
  rbx(ws, M.plastic, 0.016, 0.02, 0.012, 0.003, C.wss.x + 0.004, C.wss.y + 0.014, C.wss.z - s * 0.02);
  tube(ws, M.wire, [[C.wss.x + 0.004, C.wss.y + 0.024, C.wss.z - s * 0.022], [-1.24, 0.40, Z(0.655)], [-1.12, 0.385, Z(0.632)], [-0.98, 0.355, Z(0.628)], [-0.90, 0.36, Z(0.625)], [-0.87, 0.398, Z(0.60)]], 0.0028, 40, 6);
  // rear flexible brake hose
  const ho = part('br_hose_' + sid, Cap + ' brake hose', 'brakes',
    'Flexible hose from the steel pipe on the body to the rear caliper, clipped to the blade so it can follow the suspension.', root,
    { explode: V(0.04, 0.1, s * 0.12) });
  tube(ho, M.hose, [C.banjo.toArray(), [C.banjo.x + 0.01, C.banjo.y + 0.05, C.banjo.z - s * 0.01], [-1.33, 0.44, Z(0.665)], [-1.22, 0.405, Z(0.635)], [-1.12, 0.39, Z(0.628)], [-1.04, 0.40, Z(0.62)]], 0.0052, 40, 8);
  box(ho, M.zinc, 0.02, 0.004, 0.018, -1.12, 0.384, Z(0.628));
  cyl(ho, M.steel, 0.007, 0.007, 0.012, 'z', C.banjo.x, C.banjo.y, C.banjo.z, 6);
}

function buildRearSubframe(root, A) {
  const sf = part('rs_subframe', 'Rear subframe', 'rsusp',
    'Steel frame bolted to the body on four rubber mounts. The upper arms, lower arms and toe links all pivot on it, so the whole rear suspension can be dropped out as one assembly, and the mounts keep road noise out of the cabin.', root,
    { explode: V(0, -0.32, 0) });
  const m = M.subframe;
  sweep(sf, m, [[-1.14, 0.42, -0.52], [-1.14, 0.34, -0.47], [-1.14, 0.33, -0.36], [-1.14, 0.33, 0.36], [-1.14, 0.34, 0.47], [-1.14, 0.42, 0.52]], [0.06, 0.06], V(1, 0, 0));
  sweep(sf, m, [[-1.40, 0.325, -0.36], [-1.40, 0.325, 0.36]], [0.05, 0.05], V(1, 0, 0));
  for (const s of [1, -1]) {
    const Z = (z) => s * z;
    sweep(sf, m, [[-1.14, 0.33, Z(0.33)], [-1.27, 0.326, Z(0.33)], [-1.425, 0.325, Z(0.33)]], [0.05, 0.05]);
    // body mounts
    for (const [x, y0, y1, z] of [[-1.14, 0.43, 0.442, 0.52], [-1.41, 0.35, 0.50, 0.33]]) {
      cyl(sf, M.rubber, 0.03, 0.03, 0.03, 'y', x, y0 + 0.006, Z(z), 18);
      cyl(sf, M.steelDark, 0.034, 0.034, 0.006, 'y', x, y0 - 0.012, Z(z), 18);
      cyl(sf, M.steelDark, 0.008, 0.008, y1 - y0 + 0.03, 'y', x, (y0 + y1) / 2, Z(z), 8);
      nut(sf, M.steelDark, 0.013, 0.009, 'y', x, y0 - 0.02, Z(z));
    }
    // link brackets (pairs of plates with through bolts along X)
    for (const [x, y, z, h] of [[-1.40, 0.262, 0.31, 0.085], [-1.24, 0.37, 0.36, 0.06], [-1.15, 0.27, 0.36, 0.075]]) {
      for (const dx of [-0.032, 0.032]) box(sf, m, 0.005, h, 0.05, x + dx, y + (y < 0.3 ? 0.015 : -0.01), Z(z));
      rod(sf, M.steelDark, [x - 0.04, y, Z(z)], [x + 0.04, y, Z(z)], 0.0055, 8);
      nut(sf, M.steelDark, 0.009, 0.007, 'x', x + 0.04, y, Z(z));
    }
  }
  // rear anti-roll bar with clamps and short links to the lower arms
  const ab = part('rs_arb', 'Rear anti-roll bar', 'rsusp',
    'Thinner bar that links the two lower arms across the car through short drop links, reducing body roll and fine-tuning the balance between understeer and oversteer.', root,
    { explode: V(0.12, -0.22, 0) });
  tube(ab, M.spring, [[-1.315, 0.285, -0.545], [-1.25, 0.285, -0.50], [-1.19, 0.285, -0.40], [-1.19, 0.285, 0], [-1.19, 0.285, 0.40], [-1.25, 0.285, 0.50], [-1.315, 0.285, 0.545]], 0.0085, 48, 8, false, 0.3);
  for (const s of [1, -1]) {
    ring(ab, M.rubber, 0.0085, 0.018, 0.028, 'z', -1.19, 0.285, s * 0.3, 16);
    torus(ab, M.steelDark, 0.0195, 0.0035, 'z', -1.19, 0.285, s * 0.3, 18, 6, PI, 0, 0, -PI / 2);
    for (const dy of [-0.024, 0.024]) box(ab, M.steelDark, 0.02, 0.007, 0.026, -1.178, 0.285 + dy, s * 0.3);
    cyl(ab, M.spring, 0.013, 0.013, 0.01, 'y', -1.315, 0.285, s * 0.545, 16);
    rod(ab, M.steelDark, [-1.316, 0.28, s * 0.545], [-1.318, 0.212, s * 0.545], 0.005, 8);
    for (const yy of [0.272, 0.218]) sph(ab, M.steelDark, 0.009, -1.317, yy, s * 0.545, 10);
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
  const a0 = front ? -0.325 : 0.02, a1 = front ? PI + 0.345 : PI + 0.36;
  const edge = (a) => { const w = zo(a); return lip.map(([r, d]) => P(a, r, w - d)); };
  if (!front) {
    const n = 34;
    loft(g, m, Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n), e = edge(a); return [...e, P(a, 0.3885, 0.650), P(a, 0.380, 0.618)]; }), false);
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
  const list = front ? [-0.26, -0.02, 0.36, 0.86, 2.28, 2.80, 3.16, 3.42] : [0.35, 0.85, 1.35, 1.80, 2.30, 2.80, 3.20, 3.42];
  for (const a of list) {
    const q = P(a, 0.3835, zo(a) - 0.052), h = frameGrp(g, q, V(-Math.cos(a), -Math.sin(a), 0));
    cyl(h, M.plastic, 0.0085, 0.0085, 0.003, 'y', 0, 0.001, 0, 12); cyl(h, M.plasticGrey, 0.0045, 0.005, 0.003, 'y', 0, 0.003, 0, 6);
  }
}

// Body-in-white and underfloor. A separate rail on each side leaves the
// exhaust tunnel open. Arch liners are annular segments, not solid wheels.
function buildStructure(root,A,tpl) {
  const p=(id,n,d,x,y,z)=>part('ch_'+id,n,'chassis',d,root,{explode:V(x,y,z)});
  const floor=p('floor','Passenger compartment floor','Ribbed sheet steel joins the sills to the centre tunnel and carries the seat rails.',0,-.24,0);
  for(let s of [-1,1]){
    const side=s>0?'right':'left',key=s>0?'r':'l';
    rbx(floor,M.underseal,1.65,.043,.662,.014,.096,.221,.44*s);
    for(let i=0;i<5;i++)rbx(floor,M.underseal,1.54,.022,.037,.009,.094,.199,s*(.18+.109*i));
    for(let x of [-.4,.33])rbx(floor,M.underseal,.075,.034,.619,.011,x,.189,.428*s);
    const rail=p('rail_'+key,'Side member, '+side,'A box section carries loads between the front subframe, sill and rear suspension mountings.',0,-.11,.26*s);
    rbx(rail,M.underseal,1.832,.086,.095,.012,0,.239,.792*s);
    for(let x of [-.875,.78]){
      box(rail,M.steelDark,.135,.019,.073,x,.193,.799*s);
      box(rail,M.underseal,.123,.023,.004,x,.188,.802*s);
    }
    for(const [a,b] of [[[.81,.248,.786],[1.06,.427,.518]],[[1.04,.427,.516],[1.91,.427,.516]],[[-.81,.248,.786],[-1.055,.399,.515]],[[-1.055,.399,.515],[-2.153,.399,.515]]]){
      beam(rail,M.underseal,[a[0],a[1],a[2]*s],[b[0],b[1],b[2]*s],.074,.084);
    }
    for(const x of [FX,RX]){
      const front=x>0;
      buildLiner(root, front, s);
      const tower=p('tower_'+(front?'f':'r')+key,(front?'Front strut tower':'Rear wheel housing')+', '+side,'Pressed panels tie the suspension mount to the load-bearing shell.',0,.18,.29*s);
      if(front){
        lathe(tower,M.paintInner,[[.074,.701],[.126,.677],[.138,.694],[.112,.813],[.084,.836],[.029,.837],[.03,.828],[.079,.825],[.102,.807],[.125,.694],[.074,.701]],'y',1.30,0,s*.56,32);
        // Upper apron and rail stop short of the lowered bonnet corners above the headlamps.
        rbx(tower,M.paintInner,.694,.027,.173,.013,1.373,.728,.700*s);
        rbx(tower,M.paintInner,.88,.284,.015,.005,1.426,.572,.558*s);
        rbx(tower,M.paintInner,.881,.037,.068,.012,1.42,.785,.718*s,0,0,-.2177);
        rbx(tower,M.paintInner,.35,.036,.171,.011,1.78,.435,.588*s);   // ends 25 mm inside the rounded bumper corner
      }else{
        rbx(tower,M.underseal,.671,.2,.05,.012,-1.32,.523,.573*s);
        rbx(tower,M.underseal,.312,.041,.156,.012,-1.37,.689,.619*s);
      }
    }
  }
  box(floor,M.underseal,1.76,.023,.28,.059,.299,0);
  for(const s of [-1,1])box(floor,M.underseal,1.665,.1,.022,.088,.249,.123*s);
  const bulk=p('firewall','Bulkhead','The insulated bulkhead separates the engine bay from the occupants. Wiring, heater pipes and the steering column pass through it.',.18,.11,0);
  rbx(bulk,M.underseal,.046,.668,1.399,.02,.925,.598,0);
  rbx(bulk,M.texturedBlack,.029,.559,1.254,.012,.953,.597,0);
  box(bulk,M.underseal,.129,.053,1.474,.977,.91,0);
  const front=p('slam','Front panel and bumper beam','Upper tie bar with the bonnet catch, radiator supports and lower impact bar.',.36,.04,0);
  rbx(front,M.paintInner,.056,.046,1.226,.014,1.956,.706,0);   // 6 mm lower, clear of the dropped bonnet corners
  // Impact bar: straight across the middle, ends swept back inside the rounded bumper corners.
  beam(front,M.aluDark,[2.058,.48,-.47],[2.058,.48,.47],.073,.114,V(0,1,0),.011);
  for(let s of [-1,1]){
    beam(front,M.aluDark,[2.058,.48,s*.45],[1.94,.48,s*.655],.073,.114,V(0,1,0),.011);
    box(front,M.aluDark,.096,.081,.071,1.947,.452,s*.516);
    box(front,M.paintInner,.049,.437,.05,1.962,.494,s*.449);
    for(let j=0;j<4;j++)bolt(front,M.zinc,.005,.005,'y',1.953,.732,s*(.065+.149*j));
  }
  buildUndertray(root, front);
  const rear=p('rear','Rear floor and spare wheel well','A recessed tray below the boot carpet contains the compact spare. The rear bumper reinforcement sits behind the tailgate sill.',-.14,-.18,0);
  rbx(rear,M.underseal,.904,.055,1.132,.019,-1.69,.381,0);
  rbx(rear,M.underseal,.57,.06,1.221,.024,-1.04,.423,0);
  rbx(rear,M.aluDark,.08,.118,1.367,.019,-2.186,.455,0);
  for(let s of [-1,1]){
    rbx(rear,M.underseal,.864,.162,.177,.022,-1.679,.471,s*.464);
    rbx(rear,M.underseal,.406,.093,.466,.02,-1.965,.514,s*.526);
    rbx(rear,M.underseal,.25,.14,.082,.01,-.708,.314,s*.564);
  }
  ring(rear,M.underseal,.329,.355,.112,'y',-1.713,.461,0,48);
  keepInside(rear,.012);   // the beam ends and side extensions follow the tapered rear corners
  const spare=part('wh_spare','Space-saver spare wheel','wheels','A narrow spare stored under the boot board. The hold-down fits through the middle of its steel rim.',root,{explode:V(-.47,.56,0)});
  const spareWheel=tpl.spare;spareWheel.rotation.x=-PI/2;spareWheel.position.set(-1.713,.475,0);spare.add(spareWheel);
  cyl(spare,M.plastic,.034,.034,.071,'y',-1.713,.504,0,16);
  box(spare,M.trim,.076,.012,.015,-1.713,.543,0);
  const tools=p('tools','Jack and wheel brace','A folded scissor jack and wheel brace stow next to the spare wheel.',-.34,.5,.18);
  for(let sign of [-1,1])box(tools,M.iron,.279,.03,.044,-1.695,.527,.44,0,0,.12*sign);
  rod(tools,M.zinc,[-1.88,.529,.402],[-1.49,.529,.402],.009,8);
}
function buildFuel(root) {
  const tank=part('ch_tank','Fuel tank and retaining straps','chassis','A moulded fuel tank sits below the back seat. The centre recess gives the exhaust pipe room to pass underneath.',root,{explode:V(0,-.36,0)});
  for(const s of [-1,1]){
    rbx(tank,M.plastic,.487,.205,.473,.059,-.787,.274,s*.34);
    for(let j=0;j<2;j++)rbx(tank,M.iron,.481,.014,.044,.006,-.787,.168,s*(.198+.231*j));
  }
  rbx(tank,M.plastic,.43,.083,.299,.029,-.785,.333,0);
  const pump=part('int_pump','In-tank fuel pump','intake','The electric pump delivers petrol to the fuel rail. A float on the sender provides a level signal for the dashboard.',root,{explode:V(0,.39,.02)});
  cyl(pump,M.plasticLight,.064,.068,.137,'y',-.831,.323,.268,20);
  ring(pump,M.plastic,.046,.077,.022,'y',-.831,.389,.268,24);
  box(pump,M.plastic,.063,.026,.033,-.831,.407,.268);
  const neck=part('ch_neck','Fuel filler neck and vent','chassis','A large pipe carries fuel into the tank. A smaller line alongside it vents the displaced vapour.',root,{explode:V(-.13,.12,.32)});
  // The neck starts behind the filler pocket (cap at X -1.655, 0.845 m on the body side).
  const zc=skinW(-1.655,.845);
  const path=[[-1.655,.845,zc-.05],[-1.665,.828,zc-.16],[-1.68,.79,.555],[-1.477,.747,.501],[-1.155,.718,.5],[-1.016,.586,.494],[-.961,.351,.446]];
  tube(neck,M.iron,path,.024,34,9);
  tube(neck,M.hose,path.map(([x,y,z])=>[x+.031,y+.009,z]),.008,32,6);
  const line=part('int_feed','Fuel supply line','intake','Runs forward beside the floor and up to the injectors.',root,{explode:V(0,-.19,.27)});
  tube(line,M.plastic,[[-.831,.399,.268],[-.561,.355,.25],[-.475,.2,.242],[.792,.2,.241],[.984,.276,.247],[1.015,.752,.305],[1.292,.78,.362],[1.538,.748,.362]],.005,52,7);
}
function buildBrakeSystem(root) {
  const servo=part('br_servo','Brake servo and master cylinder','brakes','The brake pedal operates a vacuum-assisted master cylinder on the driver side of the bulkhead. The reservoir above feeds both hydraulic circuits.',root,{explode:V(.02,.46,.16)});
  cyl(servo,M.iron,.101,.101,.077,'x',.99,.715,.365,32);
  torus(servo,M.steelDark,.098,.006,'x',.99,.715,.365,32,6);
  cyl(servo,M.alu,.03,.036,.119,'x',1.077,.715,.365,18);
  rbx(servo,M.plasticWhite,.109,.07,.077,.014,1.075,.788,.365);
  cyl(servo,M.yellow,.025,.025,.015,'y',1.069,.831,.365,18);
  const abs=part('br_abs','ABS hydraulic modulator','brakes','A pump and valve block regulate brake pressure for each wheel using signals from the four speed sensors.',root,{explode:V(0,.41,.29)});
  rbx(abs,M.alu,.081,.10,.117,.008,1.057,.622,.522);
  cyl(abs,M.iron,.034,.034,.08,'x',1.129,.621,.522,16);
  const lines=part('br_lines','Brake pipes','brakes','Rigid lines link the master cylinder to the modulator and run out to the flexible brake hoses.',root,{explode:V(0,-.22,.28)});
  for (let i=0;i<6;i++){
    const a=1.045+.03*(i%2),z=.49+.03*(i>>1);
    cyl(abs,M.zinc,.007,.007,.018,'y',a,.675,z,6);
    const s=i%2?1:-1;
    let points=i<2?[[1.128,.734,.46],[1.109,.708,.374]]:i<4?[[1.023,.715,.522*s],[1.215,.666,.598*s]]:[[.97,.258,.391*s],[.778,.19,.39*s],[-.51,.187,.393*s],[-.661,.331,.5*s],[-1.23,.413,.582*s],[-1.459,.397,.659*s]];
    tube(lines,M.zinc,[[a,.676,z],[a,.704,z],[1.019,.74,z],...points],.003,32,6,false,.23);
  }
}
