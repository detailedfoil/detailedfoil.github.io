// Engine bay ancillaries and the exhaust after the catalyst (car frame unless noted).
// Cooling: radiator, A/C condenser, electric fan and shroud, expansion tank, coolant hoses, heater hoses, A/C pipes.
// Electrical: battery, tray, cables, fuse and relay box, engine computer, harness, horns, washer reservoir.
// Intake: air filter housing, element, MAF sensor, intake hose, cold-air snorkel, resonator.
// Exhaust: front pipe and flex joint, centre pipe and silencer, rear pipe, rear silencer and tailpipe, hangers, shields.
// Also the electro-hydraulic power steering pump and hoses, and the bonnet latch and release cable.
import { THREE, V, lerp, clamp, part, dyn, grp, box, rbox, cyl, sph, torus, lathe, ring, shape, circlePts, extrude, bolt, coilGeo, M, bake, addMesh, canvasTex } from './core.js';

// ================================================================= helpers
const v3 = (a) => (a.isVector3 ? a.clone() : V(a[0], a[1], a[2]));
const YUP = V(0, 1, 0);
const specs = (o) => Object.entries(o);

// group at p whose local +Y points along dir (optionally rolled about that axis)
function og(parent, p, dir, roll = 0) {
  const g = new THREE.Group();
  g.position.copy(v3(p));
  g.quaternion.setFromUnitVectors(YUP, v3(dir).normalize());
  if (roll) g.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(YUP, roll));
  parent.add(g);
  return g;
}
// swap and scale box UVs (used to run radiator tubes horizontally)
function swapUV(geo, su, sv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), w = uv.getY(i); uv.setXY(i, w * su, u * sv); }
  uv.needsUpdate = true;
  return geo;
}
// tube swept through an exact polyline with parallel-transport (or fixed "up") frames.
// o: r | rx,ry (elliptic), sq (squircle power 0..1), rFn(t,s) radius scale, rseg, up, uScale
function sweepGeo(path, o = {}) {
  const pts = path.map(v3), n = pts.length, rseg = o.rseg || 12;
  const T = [], N = [], B = [];
  for (let i = 0; i < n; i++) T.push(pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize());
  if (o.up) {
    const up = v3(o.up).normalize();
    for (let i = 0; i < n; i++) {
      const nn = up.clone().addScaledVector(T[i], -T[i].dot(up));
      if (nn.lengthSq() < 1e-10) nn.copy(i ? N[i - 1] : V(1, 0, 0));
      nn.normalize(); N.push(nn); B.push(T[i].clone().cross(nn).normalize());
    }
  } else {
    const n0 = Math.abs(T[0].y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
    n0.addScaledVector(T[0], -T[0].dot(n0)).normalize();
    N.push(n0); B.push(T[0].clone().cross(n0).normalize());
    const q = new THREE.Quaternion();
    for (let i = 1; i < n; i++) {
      q.setFromUnitVectors(T[i - 1], T[i]);
      const ni = N[i - 1].clone().applyQuaternion(q);
      ni.addScaledVector(T[i], -T[i].dot(ni)).normalize();
      N.push(ni); B.push(T[i].clone().cross(ni).normalize());
    }
  }
  const s = [0];
  for (let i = 1; i < n; i++) s.push(s[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const Ltot = s[n - 1] || 1;
  const prof = [];
  for (let j = 0; j <= rseg; j++) {
    const a = (j / rseg) * Math.PI * 2;
    let u = Math.sin(a), w = -Math.cos(a);
    if (o.sq) { u = Math.sign(u) * Math.abs(u) ** o.sq; w = Math.sign(w) * Math.abs(w) ** o.sq; }
    prof.push([u, w]);
  }
  const r0 = o.r ?? 0.02, RX = [], RY = [];
  for (let i = 0; i < n; i++) { const k = o.rFn ? o.rFn(s[i] / Ltot, s[i]) : 1; RX.push((o.rx ?? r0) * k); RY.push((o.ry ?? r0) * k); }
  const cnt = n * (rseg + 1), pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), uv = new Float32Array(cnt * 2);
  const nv = V(), us = o.uScale || 1;
  for (let i = 0; i < n; i++) {
    const im = Math.max(0, i - 1), ip = Math.min(n - 1, i + 1), ds = Math.max(1e-6, s[ip] - s[im]);
    for (let j = 0; j <= rseg; j++) {
      const [u, w] = prof[j], x = u * RX[i], y = w * RY[i], k = i * (rseg + 1) + j;
      pos[k * 3] = pts[i].x + B[i].x * x + N[i].x * y; pos[k * 3 + 1] = pts[i].y + B[i].y * x + N[i].y * y; pos[k * 3 + 2] = pts[i].z + B[i].z * x + N[i].z * y;
      const jn = j === rseg ? 1 : j + 1, jp = j === 0 ? rseg - 1 : j - 1;
      const tx = (prof[jn][0] - prof[jp][0]) * RX[i], ty = (prof[jn][1] - prof[jp][1]) * RY[i];
      let nx = ty, ny = -tx; if (nx * x + ny * y < 0) { nx = -nx; ny = -ny; }
      const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      const slope = (Math.hypot(u * RX[ip], w * RY[ip]) - Math.hypot(u * RX[im], w * RY[im])) / ds;
      nv.copy(B[i]).multiplyScalar(nx).addScaledVector(N[i], ny).addScaledVector(T[i], -slope).normalize();
      nor[k * 3] = nv.x; nor[k * 3 + 1] = nv.y; nor[k * 3 + 2] = nv.z;
      uv[k * 2] = s[i] * us; uv[k * 2 + 1] = j / rseg;
    }
  }
  const idx = [];
  for (let i = 1; i < n; i++) for (let j = 1; j <= rseg; j++) {
    const a = (rseg + 1) * (i - 1) + (j - 1), b = (rseg + 1) * i + (j - 1), c = (rseg + 1) * i + j, d = (rseg + 1) * (i - 1) + j;
    idx.push(a, b, d, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
const sweep = (p, mat, path, o) => addMesh(p, sweepGeo(path, o), mat);
// evenly spaced points on a smooth curve through control points
function curvePts(ctrl, n, type = 'centripetal') { return new THREE.CatmullRomCurve3(ctrl.map(v3), false, type).getSpacedPoints(n); }
function ctrlLen(ctrl) { let l = 0; for (let i = 1; i < ctrl.length; i++) l += v3(ctrl[i]).distanceTo(v3(ctrl[i - 1])); return l; }
// polyline with rounded corners of bend radius R (number or array per corner), like a mandrel-bent pipe
function fillet(ctrl, R, step = 0.01) {
  const P = ctrl.map(v3), out = [P[0].clone()];
  let prevCut = 0;
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1], b = P[i], c = P[i + 1];
    const d1 = b.clone().sub(a), l1 = d1.length(), d2 = c.clone().sub(b), l2 = d2.length();
    d1.normalize(); d2.normalize();
    const th = Math.acos(clamp(d1.dot(d2), -1, 1));
    if (th < 1e-3) { out.push(b.clone()); prevCut = 0; continue; }
    const r = Array.isArray(R) ? R[i - 1] : R;
    let tl = r * Math.tan(th / 2);
    tl = Math.min(tl, (l1 - prevCut) * 0.98, l2 * 0.49);
    const rr = tl / Math.tan(th / 2);
    const p1 = b.clone().addScaledVector(d1, -tl), p2 = b.clone().addScaledVector(d2, tl);
    const bis = d2.clone().sub(d1).normalize();
    const ctr = b.clone().addScaledVector(bis, rr / Math.cos(th / 2));
    const v1 = p1.clone().sub(ctr), v2 = p2.clone().sub(ctr), axis = v1.clone().cross(v2).normalize();
    const m = Math.max(3, Math.ceil((th * rr) / step));
    for (let k = 0; k <= m; k++) out.push(ctr.clone().add(v1.clone().applyAxisAngle(axis, (th * k) / m)));
    prevCut = tl;
  }
  out.push(P[P.length - 1].clone());
  return out;
}
// rubber hose (or cable) along a smooth curve through control points
function hose(p, mat, ctrl, r, o = {}) {
  const n = o.n || Math.max(8, Math.round(ctrlLen(ctrl) / (o.step || 0.008)));
  return sweep(p, mat, curvePts(ctrl, n, o.type), { r, rseg: o.rseg || 12, rFn: o.rFn, uScale: o.uScale });
}
// metal pipe along a filleted polyline
function pipe(p, mat, ctrl, r, R = 0.04, o = {}) { return sweep(p, mat, fillet(ctrl, R, o.step || 0.008), { r, rseg: o.rseg || 12, uScale: o.uScale }); }
// 2D rounded polygon (corners replaced by arcs)
function roundPoly(pts, r, n = 5) {
  const out = [], m = pts.length;
  for (let i = 0; i < m; i++) {
    const p0 = pts[(i - 1 + m) % m], p1 = pts[i], p2 = pts[(i + 1) % m];
    const l1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), l2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const u1 = [(p1[0] - p0[0]) / l1, (p1[1] - p0[1]) / l1], u2 = [(p2[0] - p1[0]) / l2, (p2[1] - p1[1]) / l2];
    const th = Math.acos(clamp(u1[0] * u2[0] + u1[1] * u2[1], -1, 1)), rr = Array.isArray(r) ? r[i] : r;
    if (th < 1e-3 || rr <= 0) { out.push(p1); continue; }
    const tl = Math.min(rr * Math.tan(th / 2), l1 * 0.5, l2 * 0.5), re = tl / Math.tan(th / 2);
    const a = [p1[0] - u1[0] * tl, p1[1] - u1[1] * tl], b = [p1[0] + u2[0] * tl, p1[1] + u2[1] * tl];
    const cr = u1[0] * u2[1] - u1[1] * u2[0], nx = cr > 0 ? -u1[1] : u1[1], ny = cr > 0 ? u1[0] : -u1[0];
    const cx = a[0] + nx * re, cy = a[1] + ny * re;
    const a0 = Math.atan2(a[1] - cy, a[0] - cx); let a1 = Math.atan2(b[1] - cy, b[0] - cx);
    if (cr > 0) { while (a1 < a0) a1 += Math.PI * 2; } else { while (a1 > a0) a1 -= Math.PI * 2; }
    for (let k = 0; k <= n; k++) { const aa = a0 + ((a1 - a0) * k) / n; out.push([cx + Math.cos(aa) * re, cy + Math.sin(aa) * re]); }
  }
  return out;
}
const rrect = (w, h, r, cx = 0, cy = 0, n = 5) => roundPoly([[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]], r, n);
const ellipse = (a, b, n = 32, cx = 0, cy = 0) => { const o = []; for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; o.push([cx + Math.cos(t) * a, cy + Math.sin(t) * b]); } return o; };
// worm-drive hose clip around a hose of outer radius r, at p, around axis dir
function wormClamp(p0, p, dir, r, roll = 0, w = 0.009) {
  const g = og(p0, p, dir, roll);
  ring(g, M.zinc, r, r + 0.0015, w, 'y', 0, 0, 0, 24);
  rbox(g, M.zinc, 0.013, w + 0.002, 0.007, 0.0015, 0, 0, r + 0.003);
  cyl(g, M.steel, 0.0026, 0.0026, 0.017, 'x', 0.001, 0, r + 0.0072, 6);
  return g;
}
// spring band clip (the type used on most coolant hoses)
function springClamp(p0, p, dir, r, roll = 0) {
  const g = og(p0, p, dir, roll);
  ring(g, M.steelDark, r, r + 0.0018, 0.008, 'y', 0, 0, 0, 24);
  for (const s of [1, -1]) box(g, M.steelDark, 0.0035, 0.008, 0.016, s * 0.0045, 0, r + 0.007);
  return g;
}
// rigid spigot (pipe stub) with a retaining bead, starting at p and running along dir for len
function spigot(p0, mat, p, dir, r, len, bead = 0.72) {
  const g = og(p0, p, dir);
  cyl(g, mat, r, r, len, 'y', 0, len / 2, 0, 18);
  if (bead) torus(g, mat, r, r * 0.13, 'y', 0, len * bead, 0, 18, 6);
  return g;
}
// cable tie or loom clip around a bundle
function tie(p0, p, dir, r, clip = false) {
  const g = og(p0, p, dir);
  ring(g, M.plastic, r, r + 0.0018, 0.0045, 'y', 0, 0, 0, 12);
  box(g, M.plastic, 0.007, 0.006, 0.005, 0, 0, r + 0.002);
  if (clip) { box(g, M.plasticGrey, 0.016, 0.01, 0.006, 0, 0, r + 0.006); cyl(g, M.plasticGrey, 0.0035, 0.0025, 0.012, 'z', 0, 0, r + 0.014, 8); }
  return g;
}
// electrical connector body on the end of a cable
function plug(p0, p, dir, w = 0.022, h = 0.016, d = 0.02, mat = M.plastic) {
  const g = og(p0, p, dir);
  rbox(g, mat, w, d, h, 0.003, 0, d / 2, 0);
  box(g, M.plasticGrey, w * 0.7, 0.004, 0.004, 0, d * 0.7, h / 2 + 0.002);
  return g;
}

// ---------------------------------------------------------------- moulded shapes
// Flat faces stay flat and rounded edges stay soft: normals are averaged by face area within a crease angle.
function shadeGeo(pos, deg = 46) {
  const n = pos.length / 3, nor = new Float32Array(n * 3), fn = new Float32Array(n), un = new Float32Array(n), cos = Math.cos(deg * Math.PI / 180);
  const map = new Map(), keys = new Array(n);
  const k3 = (i) => Math.round(pos[i * 3] * 2e4) + ',' + Math.round(pos[i * 3 + 1] * 2e4) + ',' + Math.round(pos[i * 3 + 2] * 2e4);
  for (let t = 0; t < n; t += 3) {
    const o = t * 3, ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2], bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
    fn[t] = x; fn[t + 1] = y; fn[t + 2] = z; un[t] = x / l; un[t + 1] = y / l; un[t + 2] = z / l;
    for (let i = t; i < t + 3; i++) { const k = keys[i] = k3(i); const a = map.get(k); if (a) a.push(t); else map.set(k, [t]); }
  }
  for (let i = 0; i < n; i++) {
    const t = i - (i % 3); let x = 0, y = 0, z = 0;
    for (const f of map.get(keys[i])) if (un[f] * un[t] + un[f + 1] * un[t + 1] + un[f + 2] * un[t + 2] >= cos) { x += fn[f]; y += fn[f + 1]; z += fn[f + 2]; }
    const l = Math.hypot(x, y, z) || 1; nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}
// skin through closed loops of equal length ([x,y,z] points), closed at both ends unless cap0 / cap1 is false
function skin(p, mat, rings, o = {}) {
  const pos = [], n = rings[0].length;
  const tri = (a, b, c) => { pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
  const mid = (R) => { const m = [0, 0, 0]; for (const q of R) for (let k = 0; k < 3; k++) m[k] += q[k] / R.length; return m; };
  const cross = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };
  // side walls, wound so that they face away from the axis
  let sgn = 0; const m0 = mid(rings[0]), m1 = mid(rings[1]), mm = [0, 1, 2].map((k) => (m0[k] + m1[k]) / 2);
  for (let j = 0; j < n; j++) { const a = rings[0][j], c = cross(a, rings[0][(j + 1) % n], rings[1][j]); sgn += c[0] * (a[0] - mm[0]) + c[1] * (a[1] - mm[1]) + c[2] * (a[2] - mm[2]); }
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < n; j++) {
    const a = rings[i - 1][j], b = rings[i - 1][(j + 1) % n], c = rings[i][(j + 1) % n], d = rings[i][j];
    if (sgn > 0) { tri(a, b, c); tri(a, c, d); } else { tri(a, c, b); tri(a, d, c); }
  }
  const cap = (R, inner) => {
    const a = mid(R), b = mid(inner), dir = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const nn = [0, 0, 0]; for (let j = 0; j < n; j++) { const c = cross(a, R[j], R[(j + 1) % n]); for (let k = 0; k < 3; k++) nn[k] += c[k]; }
    const ab = nn.map(Math.abs), ax = ab[0] > ab[1] && ab[0] > ab[2] ? 0 : ab[1] > ab[2] ? 1 : 2, u = (ax + 1) % 3, w = (ax + 2) % 3;
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(R.map((q) => new THREE.Vector2(q[u], q[w])), [])) {
      const c = cross(R[i], R[j], R[k]);
      if (c[0] * dir[0] + c[1] * dir[1] + c[2] * dir[2] >= 0) tri(R[i], R[j], R[k]); else tri(R[i], R[k], R[j]);
    }
  };
  if (o.cap0 !== false) cap(rings[0], rings[1]);
  if (o.cap1 !== false) cap(rings[rings.length - 1], rings[rings.length - 2]);
  return addMesh(p, shadeGeo(pos, o.crease), mat);
}
// move a closed 2D loop inwards by d, keeping its corners
function inset(L, d) {
  const n = L.length, out = []; let a2 = 0;
  for (let i = 0; i < n; i++) { const q = L[(i + 1) % n]; a2 += L[i][0] * q[1] - q[0] * L[i][1]; }
  const s = a2 > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = L[(i - 1 + n) % n], b = L[i], c = L[(i + 1) % n], x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = c[0] - b[0], y2 = c[1] - b[1], l1 = Math.hypot(x1, y1) || 1, l2 = Math.hypot(x2, y2) || 1;
    const n1 = [-y1 / l1 * s, x1 / l1 * s], n2 = [-y2 / l2 * s, x2 / l2 * s]; let bx = n1[0] + n2[0], by = n1[1] + n2[1]; const bl = Math.hypot(bx, by) || 1; bx /= bl; by /= bl;
    const k = d / Math.max(0.4, bx * n1[0] + by * n1[1]); out.push([b[0] + bx * k, b[1] + by * k]);
  }
  return out;
}
// lift a 2D loop into space. axis x: loop is (z, y); axis y: (x, z); axis z: (x, y)
const lift = (L, axis, a) => L.map(([u, w]) => (axis === 'x' ? [a, w, u] : axis === 'y' ? [u, a, w] : [u, w, a]));
// plate of any outline with softened edges, from a0 to a1 along the axis
function slab(p, mat, L, axis, a0, a1, bev = 0.002, o = {}) {
  const i = bev > 0 ? inset(L, bev) : L, s = Math.sign(a1 - a0);
  return skin(p, mat, bev > 0 ? [lift(i, axis, a0), lift(L, axis, a0 + s * bev), lift(L, axis, a1 - s * bev), lift(i, axis, a1)] : [lift(L, axis, a0), lift(L, axis, a1)], o);
}
// moulded tray or cover from stacked levels [y, x0, x1, z0, z1, cornerRadius], bottom to top
const levels = (p, mat, lv, o = {}) => skin(p, mat, lv.map(([y, x0, x1, z0, z1, r]) => lift(rrect(x1 - x0, z1 - z0, r, (x0 + x1) / 2, (z0 + z1) / 2, o.n ?? 3), 'y', y)), o);
// row of identical thin ribs
function ribs(p, mat, n, w, h, d, a, b) { for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0; box(p, mat, w, h, d, lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)); } }

// small coil spring along +y from 0 to len
const coilSpring = (R, r, len, turns) => coilGeo(R, r, len, turns, Math.round(turns * 20), true);

// ================================================================= materials local to this module
function makeMats() {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const P = (o) => new THREE.MeshPhysicalMaterial(o);
  const braid = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#55595d'; g.fillRect(0, 0, w, h);
    g.lineWidth = 3;
    for (let i = -w; i < w * 2; i += 8) {
      g.strokeStyle = '#c3c7cb'; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.strokeStyle = '#8d9195'; g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke();
    }
  });
  braid.repeat.set(1, 10);
  const corr = canvasTex(32, 8, (g, w, h) => {
    g.fillStyle = '#0c0c0d'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a2b2d'; g.fillRect(0, 0, 10, h);
    g.fillStyle = '#1b1c1d'; g.fillRect(10, 0, 4, h);
  });
  const fins = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#7e8287'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5b5f64'; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 3, h);
  });
  // one small sheet of printed labels, shared by every sticker in the bay
  const labels = canvasTex(512, 512, (g, w, h) => {
    const T = (s, x, y, px, col = '#1a1a1a', al = 'left', wt = 'bold') => { g.fillStyle = col; g.font = `${wt} ${px}px Arial, sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(s, x, y); };
    const lines = (x, y, wd, n, st = 9, col = '#8a8d90') => { g.fillStyle = col; for (let i = 0; i < n; i++) g.fillRect(x, y + i * st, wd * (0.72 + 0.28 * ((i * 7) % 5) / 4), 3); };
    const tri = (x, y, r, col = '#f3c20a') => { g.fillStyle = col; g.strokeStyle = '#111'; g.lineWidth = r * 0.14; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y + r * 0.75); g.lineTo(x - r, y + r * 0.75); g.closePath(); g.fill(); g.stroke(); T('!', x, y + r * 0.22, r * 1.05, '#111', 'center'); };
    g.fillStyle = '#17181a'; g.fillRect(0, 0, 128, 128);                                       // cap: warning on black
    tri(64, 52, 30); g.strokeStyle = '#d8d8d8'; g.lineWidth = 4; for (const x of [40, 64, 88]) { g.beginPath(); g.moveTo(x, 118); g.quadraticCurveTo(x - 8, 108, x, 100); g.quadraticCurveTo(x + 8, 94, x, 88); g.stroke(); }
    g.fillStyle = '#f1f1ec'; g.fillRect(128, 0, 256, 128);                                     // refrigerant
    g.fillStyle = '#2b6a3c'; g.fillRect(128, 0, 256, 30); T('AIR CONDITIONING', 140, 16, 20, '#fff'); T('R134a', 140, 56, 30); tri(350, 62, 22); lines(140, 82, 190, 4);
    g.fillStyle = '#f3c20a'; g.fillRect(0, 128, 256, 128); g.fillStyle = '#111'; g.fillRect(6, 134, 244, 116); tri(44, 190, 28); T('FAN CAN START', 82, 168, 21, '#f3c20a'); T('AT ANY TIME', 82, 194, 21, '#f3c20a'); lines(82, 214, 150, 3, 9, '#b9b9b9');
    g.fillStyle = '#e9e9e4'; g.fillRect(256, 128, 256, 128); T('12 V', 272, 160, 34); T('-', 410, 156, 46, '#1b1b1b', 'center'); T('+', 474, 158, 46, '#a01818', 'center'); lines(272, 192, 220, 6);   // battery
    g.fillStyle = '#ecece7'; g.fillRect(0, 256, 256, 256); g.strokeStyle = '#444'; g.lineWidth = 2;                                                                      // fuse chart
    for (let r = 0; r < 9; r++) for (let c = 0; c < 6; c++) { const x = 12 + c * 40, y = 270 + r * 26; g.strokeRect(x, y, 34, 19); T(String(r * 6 + c + 1), x + 17, y + 10, 12, '#333', 'center', 'normal'); }
    g.fillStyle = '#f4f4f0'; g.fillRect(256, 256, 256, 128); g.fillStyle = '#111'; { let x = 270; let k = 7; while (x < 480) { k = (k * 13 + 5) % 17; const bw = 2 + (k % 4); g.fillRect(x, 266, bw, 60); x += bw + 2 + (k % 3); } } T('ECM', 270, 350, 26); lines(340, 340, 150, 4);   // part label
    g.fillStyle = '#f4f4f0'; g.fillRect(256, 384, 256, 128); T('COOLANT', 270, 404, 20, '#1f5fc0'); T('50 / 50', 270, 432, 24); lines(270, 456, 220, 5); tri(470, 420, 20);          // coolant
  });
  return {
    labels: S({ color: 0xffffff, map: labels, metalness: 0, roughness: 0.45 }),
    tank: P({ color: 0xe9e6dc, metalness: 0, roughness: 0.42, transparent: true, opacity: 0.86 }),
    coolant: P({ color: 0x2f7fe0, metalness: 0, roughness: 0.12, transparent: true, opacity: 0.72 }),
    washer: P({ color: 0x3a8fe8, metalness: 0, roughness: 0.12, transparent: true, opacity: 0.7 }),
    blade: S({ color: 0x1c1d1f, metalness: 0.05, roughness: 0.55, side: THREE.DoubleSide }),
    filter: S({ color: 0xe6dcb4, metalness: 0, roughness: 0.95, side: THREE.DoubleSide }),
    lead: S({ color: 0x8e9195, metalness: 0.55, roughness: 0.5 }),
    braid: S({ color: 0xffffff, map: braid, metalness: 0.85, roughness: 0.35 }),
    corr: S({ color: 0xffffff, map: corr, metalness: 0, roughness: 0.7 }),
    finsTex: S({ color: 0xffffff, map: fins, metalness: 0.7, roughness: 0.45 }),
    psRes: S({ color: 0x9a9890, metalness: 0, roughness: 0.5 }),
    blueCap: S({ color: 0x1f5fc0, metalness: 0.05, roughness: 0.4 }),
    felt: S({ color: 0x2b2c2e, metalness: 0, roughness: 1 }),
    foam: S({ color: 0x1a1a1a, metalness: 0, roughness: 1 }),
    mesh: S({ color: 0x0e0e0e, metalness: 0.2, roughness: 0.7, side: THREE.DoubleSide }),
  };
}

// ================================================================= build
export function buildBay(ctx) {
  const root = ctx.root;
  const L = makeMats();
  // sticker: key names a cell of the label sheet, n is the way it faces, up is the top of the printing
  const CELLS = { cap: [0, 0, 128, 128], ac: [128, 0, 256, 128], fan: [0, 128, 256, 128], bat: [256, 128, 256, 128], fuse: [0, 256, 256, 256], ecm: [256, 256, 256, 128], coolant: [256, 384, 256, 128] };
  const label = (p, key, w, h, pos, n, up) => {
    const [cx, cy, cw, ch] = CELLS[key], g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, (cx + uv.getX(i) * cw) / 512, 1 - (cy + (1 - uv.getY(i)) * ch) / 512);
    const m = addMesh(p, g, L.labels), Z = v3(n).normalize(), Y = v3(up); Y.addScaledVector(Z, -Y.dot(Z)).normalize();
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(Y.clone().cross(Z), Y, Z)); m.position.copy(v3(pos)); return m;
  };
  const keepFluid = (m) => { m.userData.keep = true; m.renderOrder = -1; m.castShadow = false; return m; };

  // =============================================================== COOLING
  // Radiator, condenser and fan stand between the front panel's tie bar (chassis.js, rear edge x 1.928, underside y 0.683) and the
  // lower crossmember. The fan sits towards the car's left, as in the factory picture for this engine.
  // ---------------------------------------------------------------- radiator
  const RX = 1.925, RY0 = 0.302, RY1 = 0.664, RZ = 0.335, TZ = 0.3625; // TZ: end tank centre line
  const rad = part('cool_radiator', 'Radiator', 'cooling',
    'Cross-flow radiator with an aluminium core and black plastic end tanks. Hot coolant enters the left tank near the top, cools as it crosses the core and leaves low down on the right on its way back to the water pump.', root,
    { explode: V(0.55, 0.04, 0), specs: specs({ Type: 'Cross-flow, aluminium core', Tanks: 'Plastic, crimped on', Coolant: 'Volvo coolant mixed 50/50 with water' }) });
  swapUV(box(rad, M.radiator, 0.026, RY1 - RY0, RZ * 2, RX, (RY0 + RY1) / 2, 0).geometry, 2.4, 7);
  for (const y of [RY1 + 0.003, RY0 - 0.003]) box(rad, M.alu, 0.03, 0.006, RZ * 2 + 0.01, RX, y, 0);
  for (const s of [-1, 1]) {
    const z = s * TZ;
    // tank: narrow at the ends, fuller in the middle, with moulded hoops
    levels(rad, M.plastic, [[0.290, 1.908, 1.942, z - 0.02, z + 0.02, 0.007], [0.30, 1.904, 1.946, z - 0.0235, z + 0.0235, 0.008], [0.42, 1.901, 1.948, z - 0.0235, z + (s > 0 ? 0.027 : 0.0235), 0.01], [0.55, 1.901, 1.948, z - (s < 0 ? 0.027 : 0.0235), z + 0.0235, 0.01], [0.666, 1.904, 1.946, z - 0.0235, z + 0.0235, 0.008], [0.674, 1.908, 1.942, z - 0.02, z + 0.02, 0.007]]);
    box(rad, M.alu, 0.05, 0.372, 0.005, RX, 0.483, s * (RZ + 0.002));                                                    // crimped header plate
    for (let i = 0; i < 22; i++) box(rad, M.alu, 0.003, 0.008, 0.005, RX + (i % 2 ? 0.0245 : -0.0245), 0.31 + Math.floor(i / 2) * 0.0345, s * (RZ + 0.006));   // crimp tabs
    for (let i = 0; i < 9; i++) box(rad, M.plastic, 0.05, 0.0035, 0.05, RX, 0.322 + i * 0.0395, z + s * 0.002);
    // pegs: top ones push into the tie bar, bottom ones stand on the lower crossmember
    cyl(rad, M.plastic, 0.0075, 0.0085, 0.03, 'y', 1.936, 0.684, z, 12); cyl(rad, M.rubber, 0.0135, 0.0135, 0.012, 'y', 1.936, 0.6765, z, 14);
    cyl(rad, M.plastic, 0.0085, 0.0075, 0.044, 'y', RX, 0.271, z, 12); cyl(rad, M.rubber, 0.0155, 0.0135, 0.016, 'y', RX, 0.256, z, 14);
  }
  // hose stubs, both on the engine side: hot side high on the left tank, cold side low on the right tank
  const RIN = { p: V(1.898, 0.556, -0.372), d: V(-1, -0.12, -0.12).normalize() }, ROUT = { p: V(1.898, 0.398, 0.376), d: V(-0.86, -0.12, 0.5).normalize() };
  for (const q of [RIN, ROUT]) {
    spigot(rad, M.plastic, q.p.clone().addScaledVector(q.d, -0.008), q.d, 0.0178, 0.05);
    const g = og(rad, q.p, q.d); cyl(g, M.plastic, 0.0225, 0.0255, 0.014, 'y', 0, 0, 0, 18);
  }
  spigot(rad, M.plastic, [1.915, 0.656, -0.383], [-0.5, 0.25, -0.8], 0.0045, 0.024, 0.6);      // bleed nipple, top of the left tank
  // drain screw under the right-hand stub
  { const dp = og(rad, [1.899, 0.335, 0.374], [-1, 0, 0]); cyl(dp, M.plasticGrey, 0.0125, 0.0125, 0.014, 'y', 0, 0.006, 0, 18); box(dp, M.plasticGrey, 0.005, 0.01, 0.02, 0, 0.016, 0); cyl(rad, M.plastic, 0.006, 0.006, 0.022, 'y', 1.892, 0.317, 0.374, 10); }

  // ---------------------------------------------------------------- A/C condenser
  const CX = 1.966;
  const cond = part('cool_condenser', 'Air conditioning condenser', 'cooling',
    'Sits in front of the radiator and works like a radiator for the air conditioning. Hot refrigerant gas from the compressor gives up its heat here and turns back into a liquid. The two pipes join at the block at its top right corner.', root,
    { explode: V(0.85, 0.06, 0), specs: specs({ Refrigerant: 'R134a' }) });
  swapUV(box(cond, M.condenser, 0.016, 0.336, 0.65, CX, 0.488, 0).geometry, 3.0, 8);
  for (const s of [-1, 1]) {
    cyl(cond, M.alu, 0.0095, 0.0095, 0.344, 'y', CX, 0.488, s * 0.334, 14);
    for (const y of [0.316, 0.66]) sph(cond, M.alu, 0.0095, CX, y, s * 0.334, 10);
    // two clips each side that hook onto the radiator tanks
    for (const y of [0.37, 0.592]) { box(cond, M.alu, 0.022, 0.026, 0.003, CX - 0.012, y, s * 0.3435); box(cond, M.alu, 0.003, 0.026, 0.018, CX - 0.017, y, s * 0.351); }
  }
  for (const y of [0.318, 0.658]) box(cond, M.alu, 0.017, 0.005, 0.65, CX, y, 0);
  // connection block above the right-hand header; one pipe feeds the top, the other comes up from the bottom
  const CB = V(1.972, 0.612, 0.386);
  slab(cond, M.alu, roundPoly([[CB.x - 0.017, 0.362], [CB.x + 0.011, 0.362], [CB.x + 0.011, 0.41], [CB.x - 0.017, 0.41]], 0.007, 3), 'y', CB.y - 0.008, CB.y + 0.008, 0.0015);
  pipe(cond, M.alu, [[CX, 0.645, 0.337], [CX, 0.645, 0.352], [1.976, 0.585, 0.373], [1.976, 0.604, 0.373]], 0.0045, 0.012, { rseg: 8, step: 0.006 });
  pipe(cond, M.alu, [[1.962, 0.606, 0.398], [1.962, 0.575, 0.398], [1.975, 0.55, 0.36], [1.978, 0.35, 0.352], [CX, 0.327, 0.337]], 0.0045, 0.014, { rseg: 8, step: 0.006 });
  box(cond, M.alu, 0.003, 0.014, 0.05, CX + 0.001, 0.612, 0.352);
  // foam air seals down both sides and along the top
  for (const s of [-1, 1]) box(cond, L.foam, 0.016, 0.33, 0.01, 1.947, 0.488, s * 0.322);
  box(cond, L.foam, 0.014, 0.01, 0.63, 1.947, 0.655, 0);

  // ---------------------------------------------------------------- cooling fan, shroud and motor
  const FX = 1.8955, FY = 0.4605, FZ = -0.132, FR = 0.1985;      // shroud plate, fan centre and the inside of the ring
  const fan = part('cool_fan', 'Electric cooling fan and shroud', 'cooling',
    'One large electric fan in a plastic shroud pulls air through the condenser and radiator when the car is slow or stationary. The engine computer sets its speed through the control box on the shroud, and it can keep running for a few minutes after you switch off.', root,
    { explode: V(0.3, 0.05, 0), specs: specs({ Drive: 'Electric, variable speed', Control: 'Control box on the shroud' }) });
  {
    // flat plate with the big opening, its rim forward to the radiator, and the deep fan ring that dips below the plate
    const L0 = roundPoly([[-0.332, 0.300], [0.332, 0.300], [0.332, 0.666], [-0.332, 0.666]], 0.012, 3), hole = circlePts(FZ, FY, FR + 0.002, 56);
    const top = 0.666, bot = 0.300, out = [];
    // plate outline cut by the ring where the ring runs past the top, bottom and left edges
    extrude(fan, M.plastic, shape(L0, [circlePts(FZ, FY, FR - 0.0005, 56).map(([z, y]) => [clamp(z, -0.3305, 1), clamp(y, bot + 0.0015, top - 0.0015)])]), 0.004, 'x', FX, 0, 0);
    for (const [y0, y1, z0, z1] of [[top - 0.003, top, -0.332, 0.332], [bot, bot + 0.003, -0.332, 0.332], [bot, top, -0.332, -0.329], [bot, top, 0.329, 0.332]]) box(fan, M.plastic, 0.0155, y1 - y0, z1 - z0, FX + 0.0085, (y0 + y1) / 2, (z0 + z1) / 2);
    ring(fan, M.plastic, FR, FR + 0.0045, 0.036, 'x', FX - 0.0195, FY, FZ, 56);
    torus(fan, M.plastic, FR + 0.0045, 0.003, 'x', FX - 0.0372, FY, FZ, 56, 6);
    // struts from the ring to the motor carrier
    for (let i = 0; i < 11; i++) { const st = grp(fan, FX - 0.032, FY, FZ); st.rotation.x = 0.2 + (i / 11) * Math.PI * 2; box(st, M.plastic, 0.013, FR - 0.064, 0.0045, 0, 0.066 + (FR - 0.066) / 2, 0); box(st, M.plastic, 0.0035, FR - 0.064, 0.012, -0.0055, 0.066 + (FR - 0.066) / 2, 0); }
    lathe(fan, M.plastic, [[0.03, -0.008], [0.066, -0.008], [0.0705, -0.004], [0.0705, 0.007], [0.066, 0.008], [0.062, -0.003], [0.03, -0.003]], 'x', FX - 0.0335, FY, FZ, 40);
    cyl(fan, M.steelDark, 0.0465, 0.0465, 0.026, 'x', FX - 0.045, FY, FZ, 28); cyl(fan, M.steelDark, 0.043, 0.0465, 0.004, 'x', FX - 0.06, FY, FZ, 28);
    cyl(fan, M.steelDark, 0.012, 0.012, 0.006, 'x', FX - 0.064, FY, FZ, 14);
    for (let i = 0; i < 3; i++) { const a = 0.35 + (i / 3) * Math.PI * 2, y = FY + Math.cos(a) * 0.056, z = FZ + Math.sin(a) * 0.056; cyl(fan, M.plastic, 0.0085, 0.0085, 0.016, 'x', FX - 0.043, y, z, 12); bolt(fan, M.steel, 0.0032, 0.005, 'x', FX - 0.053, y, z); }
    // blank right-hand half of the shroud: ribbed lattice above and below a plain raised panel
    slab(fan, M.plastic, [[0.114, 0.409], [0.327, 0.385], [0.327, 0.58], [0.114, 0.556]], 'x', FX - 0.002, FX - 0.0065, 0.003);
    for (const [y0, y1, s] of [[0.585, 0.66, 1], [0.306, 0.381, -1]]) {
      box(fan, M.plastic, 0.007, 0.003, 0.25, FX - 0.005, s > 0 ? y1 : y0, 0.205); box(fan, M.plastic, 0.007, 0.003, 0.225, FX - 0.005, s > 0 ? y0 : y1, 0.218, 0, 0, 0);
      for (let i = 0; i < 7; i++) for (const k of [-1, 1]) { const b = box(fan, M.plastic, 0.006, 0.0885, 0.0022, FX - 0.0045, (y0 + y1) / 2, 0.118 + i * 0.0345, 0, 0, 0); b.rotation.x = k * 0.56; }
    }
    // moulded feet that clip onto the radiator tanks
    for (const s of [-1, 1]) {
      slab(fan, M.plastic, [[s * 0.33, 0.302], [s * 0.33, 0.39], [s * 0.392, 0.322], [s * 0.392, 0.302]], 'x', FX - 0.007, FX - 0.002, 0.001);
      for (let i = 0; i < 4; i++) box(fan, M.plastic, 0.018, 0.0025, 0.05, FX - 0.006, 0.303 + i * 0.006, s * 0.366);
      box(fan, M.plastic, 0.012, 0.03, 0.016, FX - 0.004, 0.62, s * 0.341);
    }
    // control box, set at an angle across the lower left of the ring, and its plug at the top left
    const fcm = grp(fan, FX - 0.041, 0.392, -0.276); fcm.rotation.x = -0.36;
    rbox(fcm, M.plastic, 0.02, 0.058, 0.118, 0.004, 0, 0, 0); slab(fcm, M.plastic, rrect(0.1, 0.042, 0.006, 0, 0, 2), 'x', -0.01, -0.0135, 0.0012);
    for (let i = 0; i < 5; i++) box(fcm, M.plastic, 0.016, 0.004, 0.008, 0, 0.031, -0.046 + i * 0.023);
    for (const z of [-0.053, 0.053]) bolt(fcm, M.steel, 0.0025, 0.004, 'x', -0.0125, 0.021, z);
    const cn = og(fan, [FX - 0.02, 0.632, -0.352], [0, 0.14, 1]);
    cyl(cn, M.plasticGrey, 0.0145, 0.0145, 0.034, 'y', 0, 0.016, 0, 18); cyl(cn, M.plastic, 0.0165, 0.0165, 0.022, 'y', 0, 0.04, 0, 18); box(cn, M.plastic, 0.012, 0.03, 0.006, 0, 0.03, 0.017);
    hose(fan, M.wire, [[FX - 0.02, 0.6385, -0.3], [FX - 0.022, 0.6385, -0.285], [FX - 0.036, 0.618, -0.283], [FX - 0.043, 0.56, -0.325], [FX - 0.044, 0.46, -0.3275], [FX - 0.044, 0.418, -0.32]], 0.0045, { rseg: 6, step: 0.012 });
    hose(fan, M.wire, [[FX - 0.045, 0.408, -0.226], [FX - 0.05, 0.42, -0.206], [FX - 0.056, 0.436, -0.176]], 0.0042, { rseg: 6, step: 0.01 });
  }
  // spinning blades
  const fanRot = dyn(grp(fan, FX - 0.014, FY, FZ));
  cyl(fanRot, M.plastic, 0.064, 0.06, 0.02, 'x', 0, 0, 0, 36);
  const bladeGeo = fanBladeGeo(0.06, FR - 0.005, 0.082, 0.56, 0.3, 0.5);
  for (let k = 0; k < 7; k++) { const b = addMesh(fanRot, bladeGeo, L.blade); b.rotation.x = (k / 7) * Math.PI * 2; }
  bake(fanRot);

  // ---------------------------------------------------------------- expansion tank and cap, in front of the right-hand strut
  const et = part('cool_exptank', 'Coolant expansion tank', 'cooling',
    'Translucent header tank that gives the coolant room to expand as it heats up and lets air bubbles escape from the system. Check the level with the engine cold; it should sit between the MIN and MAX marks on the side.', root,
    { explode: V(0.02, 0.4, 0.16) });
  const ET = { x0: 1.466, x1: 1.664, z0: 0.466, z1: 0.664, top: 0.806 };
  {
    // section across the tank (z, y): deep on the engine side, shallow where it lies over the inner wing
    const sec = (leg, d = 0, t = 0) => {
      const yb = leg ? 0.655 : 0.7435, ym = leg ? 0.7185 : 0.7435;
      return [[0.51 + d, yb + d], [0.5425 - d, yb + d], [0.5465 - d, ym + d], [0.606, ym + d], [0.614, 0.746 + d], [0.654 - d, 0.746 + d], [ET.z1 - d, 0.757 + d], [ET.z1 - d, 0.785 - d - t], [0.65 - d, 0.801 - d - t],
        [0.605, 0.8045 - d - t], [0.6, 0.7995 - d - t], [0.595, 0.8045 - d - t], [0.538, ET.top - d - t], [0.533, 0.801 - d - t], [0.528, ET.top - d - t], [0.482 + d, 0.804 - d - t], [ET.z0 + d, 0.789 - d - t], [ET.z0 + d, (leg ? 0.7265 : 0.7515) + d], [0.476 + d, ym + d], [0.505 + d, (leg ? 0.7165 : 0.7435) + d]];
    };
    const R = (x, leg, d, t) => lift(sec(leg, d, t), 'x', x);
    skin(et, L.tank, [R(ET.x0, false, 0.012, 0.004), R(ET.x0 + 0.0045, false, 0.0035, 0.001), R(ET.x0 + 0.012, false, 0), R(1.558, false, 0), R(1.563, false, 0.003, 0.0015), R(1.568, false, 0), R(1.588, false, 0), R(1.592, true, 0), R(1.652, true, 0), R(1.6595, true, 0.0035, 0.001), R(ET.x1, true, 0.011, 0.004)], { crease: 52 });
    // coolant to just under the MAX mark
    const fl = (leg) => { const m = leg ? 0.7215 : 0.7465; return [[0.513, leg ? 0.658 : m], [0.54, leg ? 0.658 : m], [0.5435, m], [0.604, m], [0.6115, 0.7495], [0.66, 0.7505], [0.66, 0.7685], [0.4695, 0.7685], [0.4695, leg ? 0.7275 : 0.7525], [0.507, m]]; };
    keepFluid(skin(et, L.coolant, [[ET.x0 + 0.006, false], [1.5895, false], [1.5918, true], [ET.x1 - 0.006, true]].map(([x, g]) => lift(fl(g), 'x', x)), { crease: 20 }));
    // MAX and MIN marks on the inner side, where you see them from in front of the car
    for (const [y, w] of [[0.778, 0.05], [0.755, 0.05]]) box(et, M.plasticGrey, w, 0.0022, 0.0012, 1.622, y, ET.z0 - 0.0004);
    // filler neck
    cyl(et, L.tank, 0.0235, 0.0245, 0.012, 'y', 1.5045, ET.top + 0.002, 0.587, 24);
    // arm to the strut tower, front lug on the inner wing
    slab(et, L.tank, roundPoly([[1.468, 0.61], [1.468, 0.632], [1.43, 0.648], [1.418, 0.636], [1.426, 0.622]], 0.006, 2), 'y', 0.7555, 0.7605, 0.0008);
    bolt(et, M.steelDark, 0.004, 0.006, 'y', 1.4315, 0.7635, 0.635); cyl(et, M.steelDark, 0.0055, 0.0055, 0.016, 'y', 1.4315, 0.7485, 0.635, 8);
    slab(et, L.tank, roundPoly([[1.64, 0.628], [1.682, 0.628], [1.682, 0.65], [1.64, 0.65]], 0.006, 2), 'y', 0.7415, 0.7475, 0.0008); bolt(et, M.steelDark, 0.004, 0.006, 'y', 1.6725, 0.7505, 0.639);
    // spigots: bleed return and feed on the front face, both towards the engine
    spigot(et, L.tank, [ET.x1 - 0.008, 0.745, 0.486], [1, -0.1, 0], 0.0055, 0.026, 0.7); spigot(et, L.tank, [1.63, 0.659, 0.5265], [0.1, -1, 0], 0.0085, 0.026, 0.7);
    // level sensor in the bottom of the deep part
    cyl(et, M.plastic, 0.0105, 0.0105, 0.008, 'x', 1.5875, 0.6785, 0.526, 14); plug(et, [1.584, 0.6785, 0.526], [-1, 0, 0], 0.015, 0.015, 0.015);
  }
  const ecap = part('cool_expcap', 'Expansion tank pressure cap', 'cooling',
    'Screw cap with a pressure valve that lets the cooling system run at about 1.5 bar, which raises the boiling point. Never open it when the engine is hot.', root,
    { explode: V(0.02, 0.58, 0.16) });
  {
    const lobes = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, r = 0.0292 + 0.0018 * Math.cos(a * 8); lobes.push([1.5045 + Math.cos(a) * r, 0.587 + Math.sin(a) * r]); }
    slab(ecap, M.plastic, lobes, 'y', 0.810, 0.8255, 0.0022, { crease: 30 });
    slab(ecap, M.plastic, circlePts(1.5045, 0.587, 0.0205, 28), 'y', 0.8245, 0.8285, 0.0015);
    label(ecap, 'cap', 0.034, 0.034, [1.5045, 0.8288, 0.587], [0, 1, 0], [-1, 0, 0]);
  }

  // ---------------------------------------------------------------- upper radiator hose
  // engine-side ends, set by engine.js
  const THS = { p: V(1.58, 0.60, -0.07), d: V(0.68, -0.18, -0.71).normalize() }, WPS = { p: V(1.5015, 0.46, 0.36), d: V(1, 0, 0) };
  const onStub = (q, a) => q.p.clone().addScaledVector(q.d, a);
  const uh = part('cool_upperhose', 'Upper radiator hose', 'cooling',
    'Carries hot coolant from the thermostat housing on the front of the engine, under the air box, to the top of the radiator. With the engine warm it should feel hot and firm; a soft, swollen or cracked hose should be renewed.', root,
    { explode: V(0.25, -0.1, -0.12) });
  hose(uh, M.hose, [onStub(THS, 0.002), onStub(THS, 0.03), [1.668, 0.561, -0.165], [1.728, 0.53, -0.245], [1.79, 0.514, -0.318], [1.828, 0.526, -0.36], onStub(RIN, 0.056), onStub(RIN, 0.014)], 0.0225, { rseg: 16, step: 0.009 });
  springClamp(uh, onStub(THS, 0.016), THS.d, 0.0225, 0.4);
  springClamp(uh, onStub(RIN, 0.03), RIN.d, 0.0225, 1.2);

  // ---------------------------------------------------------------- lower radiator hose
  const lh = part('cool_lowerhose', 'Lower radiator hose', 'cooling',
    'Returns cooled coolant from the bottom of the radiator to the water pump. The thin hose from the expansion tank joins it at a T-piece, so the pump always has coolant to draw on.', root,
    { explode: V(0.25, -0.12, 0.18) });
  const lhCtrl = [onStub(WPS, 0.0005), onStub(WPS, 0.03), [1.575, 0.472, 0.361], [1.64, 0.47, 0.364], [1.70, 0.4745, 0.376], [1.755, 0.45, 0.399], [1.81, 0.408, 0.415], onStub(ROUT, 0.06), onStub(ROUT, 0.014)];
  hose(lh, M.hose, lhCtrl, 0.0225, { rseg: 16, step: 0.009 });
  springClamp(lh, onStub(WPS, 0.012), WPS.d, 0.0225, 0.5);
  springClamp(lh, onStub(ROUT, 0.03), ROUT.d, 0.0225, 0.9);
  const TPC = V(1.7, 0.4745, 0.376);                                   // T-piece on the lower hose
  { const g = og(lh, TPC, [0.96, -0.12, 0.2]); cyl(g, M.plastic, 0.0245, 0.0245, 0.034, 'y', 0, 0, 0, 20); }
  spigot(lh, M.plastic, TPC.clone().add(V(0, 0.018, 0)), [0.1, 1, 0.05], 0.0085, 0.036, 0.75);

  // ---------------------------------------------------------------- expansion tank hoses
  const eh = part('cool_exphoses', 'Expansion tank hoses', 'cooling',
    'The thin bleed hose runs behind the front panel from the top of the radiator and lets air and steam escape into the expansion tank. The wider one feeds coolant back into the lower hose on the water pump side.', root,
    { explode: V(0.3, 0.2, 0.25) });
  {
    const a = V(ET.x1 + 0.004, 0.7438, 0.486), n = V(1.915, 0.656, -0.383), nd = V(-0.5, 0.25, -0.8).normalize();
    hose(eh, M.hose, [a, a.clone().add(V(0.022, -0.002, 0)), [1.72, 0.722, 0.478], [1.755, 0.7, 0.455], [1.80, 0.692, 0.418], [1.848, 0.687, 0.34], [1.868, 0.685, 0.24], [1.872, 0.684, 0.06], [1.872, 0.684, -0.2], [1.872, 0.684, -0.33], [1.876, 0.683, -0.385], n.clone().addScaledVector(nd, 0.034), n.clone().addScaledVector(nd, 0.008)], 0.0068, { rseg: 8, step: 0.014 });
    springClamp(eh, a.clone().add(V(0.008, -0.0008, 0)), [1, -0.1, 0], 0.0068); springClamp(eh, n.clone().addScaledVector(nd, 0.014), nd, 0.0068);
    for (const z of [0.02, -0.25]) { const g = og(eh, [1.872, 0.684, z], [0, 0, 1]); ring(g, M.plastic, 0.0068, 0.009, 0.008, 'y', 0, 0, 0, 12); box(eh, M.plastic, 0.012, 0.014, 0.008, 1.880, 0.674, z); }     // clips on the shroud
    const b = V(1.63, 0.659, 0.5265), t = TPC.clone().add(V(0, 0.018, 0)), td = V(0.1, 1, 0.05).normalize();
    hose(eh, M.hose, [b.clone().add(V(0.001, -0.006, 0)), b.clone().add(V(0.004, -0.036, 0)), [1.652, 0.585, 0.518], [1.69, 0.566, 0.478], [1.7065, 0.556, 0.42], t.clone().addScaledVector(td, 0.045), t.clone().addScaledVector(td, 0.012)], 0.0112, { rseg: 10, step: 0.01 });
    springClamp(eh, b.clone().add(V(0.0015, -0.016, 0)), [0.1, -1, 0], 0.0112); springClamp(eh, t.clone().addScaledVector(td, 0.022), td, 0.0112);
  }

  // ---------------------------------------------------------------- heater hoses
  const hh = part('cool_heaterhoses', 'Heater hoses', 'cooling',
    'Two hoses carry hot coolant from the gearbox end of the cylinder head back to the heater matrix behind the bulkhead and return it to the engine. Quick-release couplings join them to the pipes at the middle of the bulkhead. The cabin heater only gets hot once the engine has warmed up.', root,
    { explode: V(-0.12, 0.34, -0.1) });
  rbox(hh, M.alu, 0.1, 0.075, 0.018, 0.008, 1.38, 0.68, -0.164);
  for (const [x, y] of [[1.345, 0.655], [1.378, 0.705]]) bolt(hh, M.steelDark, 0.004, 0.006, 'z', x, y, -0.176);
  const ya = 0.692, yb = 0.647, xb = 1.044, zc = -0.088;
  // ends of the engine's own steel pipe behind the block (engine.js): big one to the pump, small branch for the heater return
  const PB = V(1.276, 0.656, -0.198), PBd = V(-0.28, 0.72, -0.64).normalize(), PS2 = V(1.236, 0.636, -0.21), PS2d = V(-0.65, 0.2, -0.73).normalize();
  spigot(hh, M.alu, [1.35, 0.702, -0.172], [0, 0, -1], 0.0095, 0.034); spigot(hh, M.alu, [1.402, 0.668, -0.172], [0, 0, -1], 0.0145, 0.036);
  hose(hh, M.hose, [[1.35, 0.702, -0.177], [1.35, 0.702, -0.208], [1.334, 0.706, -0.232], [1.29, 0.71, -0.246], [1.20, 0.708, -0.262], [1.12, 0.699, -0.256], [1.066, ya, -0.225], [xb, ya, -0.165], [xb, ya, zc + 0.003]], 0.0125, { rseg: 12, step: 0.011 });
  hose(hh, M.hose, [PS2.clone().addScaledVector(PS2d, -0.012), PS2.clone().addScaledVector(PS2d, 0.016), [1.205, 0.646, -0.2365], [1.15, 0.652, -0.24], [1.09, yb, -0.222], [xb + 0.004, yb, -0.165], [xb, yb, zc + 0.003]], 0.0118, { rseg: 12, step: 0.01 });
  hose(hh, M.hose, [PB.clone().addScaledVector(PBd, -0.014), PB.clone().addScaledVector(PBd, 0.014), [1.278, 0.682, -0.229], [1.31, 0.684, -0.2465], [1.36, 0.677, -0.247], [1.396, 0.67, -0.232], [1.402, 0.668, -0.205], [1.402, 0.668, -0.177]], 0.0182, { rseg: 14, step: 0.01 });
  springClamp(hh, [1.35, 0.702, -0.196], [0, 0, -1], 0.0125); springClamp(hh, [1.402, 0.668, -0.197], [0, 0, -1], 0.0182); springClamp(hh, PB.clone().addScaledVector(PBd, -0.002), PBd, 0.0182); springClamp(hh, PS2.clone().addScaledVector(PS2d, 0.002), PS2d, 0.0118);
  for (const y of [ya, yb]) {
    const c = og(hh, [xb, y, zc], [0, 0, 1]);
    lathe(c, M.plastic, [[0.0125, 0], [0.0155, 0.001], [0.0155, 0.014], [0.0195, 0.016], [0.0195, 0.024], [0.0175, 0.025], [0.0175, 0.034], [0.0195, 0.035], [0.0195, 0.042], [0.011, 0.043]], 'y', 0, 0, 0, 22);
    box(c, M.plasticGrey, 0.012, 0.02, 0.006, 0, 0.03, 0.0195);
    pipe(hh, M.alu, [[xb, y, -0.05], [xb, y, -0.008], [0.966, y, -0.008]], 0.0095, 0.018, { rseg: 12, step: 0.006 });
  }
  slab(hh, L.foam, rrect(0.05, 0.1, 0.02, -0.008, 0.6695, 4), 'x', 0.9665, 0.976, 0.002);

  // ---------------------------------------------------------------- air conditioning pipes
  const ac = part('cool_acpipes', 'Air conditioning pipes', 'cooling',
    'Aluminium refrigerant lines with short rubber sections to soak up engine movement. The thin high-pressure line takes hot gas from the compressor to the condenser, the liquid line runs from there along the right-hand wing to the bulkhead, and the fat lines bring cold gas back through the accumulator to the compressor.', root,
    { explode: V(0.15, 0.25, 0.32) });
  // compressor ports, set by engine.js
  const ACD = V(1.63, 0.415, 0.372), ACS = V(1.57, 0.415, 0.372), AU = V(0, 1, 0), AT = V(1.886, 0.664, 0.602);
  const acp = (q, a) => q.clone().addScaledVector(AU, a);
  for (const q of [ACD, ACS]) { const c = acp(q, 0.009); rbox(ac, M.alu, 0.03, 0.017, 0.03, 0.004, c.x, c.y, c.z); bolt(ac, M.steelDark, 0.004, 0.006, 'y', c.x + (q === ACS ? -0.009 : 0.009), c.y + 0.011, c.z + 0.011); }
  const dPath = fillet([acp(ACD, 0.012), acp(ACD, 0.021), [1.657, 0.4365, 0.374], [1.69, 0.442, 0.40], [1.735, 0.48, 0.434], [1.80, 0.58, 0.432], [1.885, 0.648, 0.4075], [1.944, 0.655, 0.4065], [1.962, 0.652, 0.399], [1.962, 0.618, 0.398]], [0.01, 0.015, 0.03, 0.04, 0.05, 0.04, 0.02, 0.012], 0.007);
  const lPath = fillet([[1.976, 0.616, 0.373], [1.976, 0.644, 0.374], [1.966, 0.6705, 0.392], [1.935, 0.6715, 0.4065], [1.885, 0.6645, 0.418], [1.80, 0.60, 0.50], [1.745, 0.5305, 0.534], [1.46, 0.5305, 0.534], [1.37, 0.5305, 0.502], [1.22, 0.5305, 0.502], [1.12, 0.535, 0.532], [0.99, 0.54, 0.532], [0.989, 0.704, 0.51], [0.945, 0.704, 0.505]], [0.008, 0.012, 0.012, 0.03, 0.04, 0.04, 0.05, 0.05, 0.05, 0.05, 0.02, 0.018], 0.01);
  const ePath = fillet([[0.945, 0.726, 0.525], [0.989, 0.726, 0.526], [0.989, 0.585, 0.533], [1.04, 0.56, 0.534], [1.12, 0.5585, 0.532], [1.22, 0.5585, 0.494], [1.37, 0.5585, 0.494], [1.46, 0.5585, 0.531], [1.75, 0.5585, 0.531], [1.85, 0.60, 0.531], [1.892, 0.66, 0.536], [1.892, 0.704, 0.566], [1.89, 0.704, 0.593], [1.89, AT.y, 0.593]], [0.02, 0.03, 0.03, 0.05, 0.05, 0.05, 0.05, 0.06, 0.05, 0.03, 0.014, 0.012], 0.01);
  const sPath = fillet([[1.868, AT.y, 0.611], [1.868, 0.7, 0.608], [1.872, 0.705, 0.548], [1.852, 0.665, 0.51], [1.78, 0.53, 0.468], [1.71, 0.45, 0.455], [1.65, 0.4365, 0.424], [1.602, 0.4355, 0.392], acp(ACS, 0.0195), acp(ACS, 0.012)], [0.014, 0.018, 0.03, 0.05, 0.05, 0.03, 0.02, 0.008], 0.009);
  // split a polyline at arc lengths into pieces
  const cut = (path, a, b) => {
    const P = path.map(v3), out = []; let s = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const l = P[i].distanceTo(P[i + 1]), s1 = s + l;
      if (s1 >= a && s <= b) {
        if (!out.length) out.push(P[i].clone().lerp(P[i + 1], clamp((a - s) / l, 0, 1)));
        if (s1 <= b) out.push(P[i + 1].clone()); else { out.push(P[i].clone().lerp(P[i + 1], (b - s) / l)); break; }
      }
      s = s1;
    }
    return out;
  };
  const plen = (path) => { let l = 0; for (let i = 1; i < path.length; i++) l += path[i].distanceTo(path[i - 1]); return l; };
  const pointAt = (path, a) => { const q = cut(path, a, a + 0.004); return [q[0], q[q.length - 1].clone().sub(q[0]).normalize()]; };
  const acLine = (path, r, rubber0, rubber1) => {
    const Ltot = plen(path);
    if (rubber0 == null) { sweep(ac, M.alu, path, { r, rseg: 8 }); return; }
    sweep(ac, M.alu, cut(path, 0, rubber0), { r, rseg: 8 });
    sweep(ac, M.rubber, cut(path, rubber0, rubber1), { r: r + 0.0045, rseg: 10 });
    sweep(ac, M.alu, cut(path, rubber1, Ltot), { r, rseg: 8 });
    for (const a of [rubber0, rubber1]) { const [p, d] = pointAt(path, a - 0.008); const f = og(ac, p, d); cyl(f, M.steel, r + 0.0062, r + 0.0062, 0.018, 'y', 0, 0.008, 0, 14); }
  };
  acLine(dPath, 0.0062, 0.13, 0.25);
  acLine(lPath, 0.0048);
  acLine(ePath, 0.0085);
  acLine(sPath, 0.0085, 0.16, 0.30);
  // service valves with caps: low side on the return line, high side on the liquid line, both on the wing by the expansion tank
  for (const [path, x, cap] of [[ePath, 1.59, M.blue], [lPath, 1.55, M.red]]) {
    const p = path.map(v3).find((q, i) => i && Math.abs(q.x - x) < 0.006 && q.z > 0.5) || V(x, path === ePath ? 0.5585 : 0.5305, path === ePath ? 0.531 : 0.534), g = og(ac, p, [0.1, 0.55, -0.83]);
    cyl(g, M.alu, 0.0065, 0.0065, 0.024, 'y', 0, 0.012, 0, 10); cyl(g, cap, 0.0085, 0.0085, 0.013, 'y', 0, 0.029, 0, 12);
  }
  // clips holding the long lines to the inner wing
  for (const x of [1.64, 1.50]) { rbox(ac, M.plastic, 0.014, 0.052, 0.018, 0.003, x, 0.5465, 0.541); bolt(ac, M.steelDark, 0.0035, 0.005, 'z', x, 0.543, 0.5305); }
  // coupling block on the bulkhead
  slab(ac, M.alu, rrect(0.045, 0.05, 0.008, 0.515, 0.715, 3), 'x', 0.966, 0.985, 0.0015); slab(ac, L.foam, rrect(0.075, 0.08, 0.02, 0.515, 0.715, 4), 'x', 0.9665, 0.973, 0.001);
  bolt(ac, M.steelDark, 0.004, 0.006, 'x', 0.988, 0.716, 0.514);

  // ---------------------------------------------------------------- accumulator
  const acc = part('cool_accumulator', 'Air conditioning accumulator', 'cooling',
    'Metal can in the front right corner that catches any liquid refrigerant before it can reach the compressor. A drying agent inside soaks up moisture, so it is renewed whenever the system has been left open.', root,
    { explode: V(0.3, 0.06, 0.3) });
  lathe(acc, M.alu, [[0, -0.092], [0.022, -0.092], [0.031, -0.086], [0.034, -0.076], [0.034, 0.072], [0.0315, 0.083], [0.024, 0.09], [0, 0.091]], 'y', AT.x, AT.y - 0.1, AT.z, 26);
  torus(acc, M.alu, 0.0338, 0.0012, 'y', AT.x, AT.y - 0.1 + 0.034, AT.z, 26, 6);
  rbox(acc, M.alu, 0.05, 0.014, 0.036, 0.004, 1.879, AT.y - 0.006, 0.602, 0, 0.7, 0); bolt(acc, M.steelDark, 0.0035, 0.006, 'y', 1.879, AT.y + 0.0045, 0.602);
  label(acc, 'ac', 0.032, 0.022, [AT.x - 0.0345, AT.y - 0.1, AT.z], [-1, 0, 0], [0, 1, 0]);
  for (const y of [0.512, 0.606]) ring(acc, M.steelDark, 0.034, 0.0362, 0.013, 'y', AT.x, y, AT.z, 24);
  slab(acc, M.steelDark, roundPoly([[0.634, 0.46], [0.634, 0.63], [0.648, 0.63], [0.648, 0.46]], 0.003, 1), 'x', 1.878, 1.8815, 0); box(acc, M.steelDark, 0.03, 0.003, 0.05, 1.88, 0.4555, 0.632);

  // =============================================================== ELECTRICAL
  // Battery box ahead of the left-hand strut tower, positive terminal at the front beside the throttle, fuse box outboard on the wing.
  // ---------------------------------------------------------------- battery
  const BP = [[1.651, -0.352], [1.651, -0.548], [1.4515, -0.548], [1.4515, -0.455], [1.432, -0.43], [1.432, -0.352]];   // box outline (x, z), corner cut to clear the tower and brake pipe
  const bpr = (d, r = 0.012) => roundPoly(inset(BP, d), [r, r, r, 0.01, 0.01, r], 4);
  const BAT = { x0: 1.4565, x1: 1.6445, z0: -0.5385, z1: -0.3635, y0: 0.584, y1: 0.774 };
  const TPOS = [1.622, -0.388], TNEG = [1.479, -0.388];
  const bat = part('el_battery', 'Battery', 'electrical',
    '12 volt lead-acid starter battery on the left of the bay, just ahead of the strut tower. It powers the starter and everything electrical with the engine off, and the alternator recharges it while you drive. Disconnect the negative terminal first and reconnect it last.', root,
    { explode: V(0.02, 0.44, -0.2), specs: specs({ Voltage: '12 V', 'Resting voltage': 'about 12.6 V when fully charged', Location: 'Left of the engine bay, in a box under a cover' }) });
  {
    const { x0, x1, z0, z1, y0, y1 } = BAT, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2;
    levels(bat, M.battery, [[y0, x0 + 0.002, x1 - 0.002, z0 + 0.002, z1 - 0.002, 0.004], [y0 + 0.165, x0, x1, z0, z1, 0.005]], { n: 2 });
    levels(bat, M.plastic, [[y0 + 0.158, x0 - 0.0015, x1 + 0.0015, z0 - 0.0015, z1 + 0.0015, 0.005], [y1 - 0.0125, x0 - 0.0015, x1 + 0.0015, z0 - 0.0015, z1 + 0.0015, 0.005], [y1 - 0.011, x0, x1, z0, z1, 0.005]], { n: 2 });
    slab(bat, M.plastic, [[x0 + 0.004, z0 + 0.004], [x1 - 0.004, z0 + 0.004], [x1 - 0.004, z1 - 0.045], [x0 + 0.004, z1 - 0.045]], 'y', y1 - 0.012, y1, 0.002);
    for (const x of [xm]) slab(bat, M.plastic, [[x - 0.045, z1 - 0.046], [x + 0.045, z1 - 0.046], [x + 0.035, z1 - 0.004], [x - 0.035, z1 - 0.004]], 'y', y1 - 0.012, y1 - 0.001, 0.0015);
    for (let i = 0; i < 6; i++) cyl(bat, M.plasticGrey, 0.0075, 0.0075, 0.002, 'y', x0 + 0.026 + i * 0.027, y1 + 0.0005, zm - 0.012, 12);
    for (const s of [0, 1]) { box(bat, M.plastic, 0.004, 0.006, 0.09, s ? x1 - 0.012 : x0 + 0.012, y1 + 0.002, zm - 0.012); }                      // folding carry handles
    for (const [x, z] of [TPOS, TNEG]) lathe(bat, L.lead, [[0, 0], [0.0098, 0], [0.0086, 0.02], [0, 0.02]], 'y', x, y1 - 0.0125, z, 16);
    label(bat, 'bat', 0.09, 0.045, [xm, y1 + 0.0006, zm + 0.02], [0, 1, 0], [-1, 0, 0]);
  }
  // ---------------------------------------------------------------- battery box with its strap
  const tray = part('el_battray', 'Battery box and strap', 'electrical',
    'Deep plastic box that the battery sits in, screwed to brackets over the gearbox. A strap over the top of the battery stops it moving; a loose battery can crack or short out.', root,
    { explode: V(0.03, 0.14, -0.3) });
  {
    skin(tray, M.plastic, [lift(bpr(0.004), 'y', 0.5725), lift(bpr(0.001), 'y', 0.5755), lift(bpr(0), 'y', 0.754), lift(bpr(0.0025, 0.010), 'y', 0.754), lift(bpr(0.0035, 0.009), 'y', 0.5785)], { crease: 40 });
    // ribs outside, latch slots on the front wall
    for (const z of [-0.40, -0.45, -0.50]) box(tray, M.plastic, 0.006, 0.15, 0.003, 1.652, 0.66, z);
    for (const x of [1.46, 1.51, 1.56, 1.61]) box(tray, M.plastic, 0.003, 0.15, 0.006, x, 0.66, -0.351);
    box(tray, M.plastic, 0.006, 0.005, 0.17, 1.6525, 0.735, -0.46);
    for (const z of [-0.425, -0.475]) { rbox(tray, M.plasticGrey, 0.008, 0.03, 0.014, 0.0015, 1.654, 0.68, z); box(tray, M.plasticGrey, 0.004, 0.006, 0.02, 1.658, 0.692, z); }
    // strap: over the battery, legs bolted to the floor lugs each side
    const sx = 1.545;
    for (const [z0, z1] of [[-0.3565, -0.364], [-0.538, -0.5455]]) box(tray, M.steelDark, 0.03, 0.1, 0.0025, sx, 0.722, (z0 + z1) / 2);
    slab(tray, M.steelDark, [[sx - 0.032, -0.357], [sx + 0.032, -0.357], [sx + 0.016, -0.40], [sx + 0.016, -0.50], [sx + 0.032, -0.5455], [sx - 0.032, -0.5455], [sx - 0.016, -0.50], [sx - 0.016, -0.40]], 'y', 0.7745, 0.777, 0.0006);
    // brackets down to the gearbox mounting
    for (const x of [1.475, 1.6]) { box(tray, M.steelDark, 0.034, 0.004, 0.15, x, 0.5695, -0.455); bolt(tray, M.steel, 0.0045, 0.006, 'y', x, 0.5665, -0.40); }
    box(tray, M.steelDark, 0.17, 0.024, 0.004, 1.545, 0.5585, -0.531); for (const x of [1.505, 1.605]) box(tray, M.steelDark, 0.03, 0.022, 0.022, x, 0.5585, -0.5425);
  }
  // ---------------------------------------------------------------- cover
  const bcv = part('el_batcover', 'Battery cover', 'electrical',
    'Moulded cover that keeps heat and water off the battery. The window at the front lets you reach the positive terminal without taking the cover off.', root,
    { explode: V(0.02, 0.62, -0.08) });
  {
    const O = (d, r = 0.016) => roundPoly(inset([[1.6545, -0.348], [1.6545, -0.5555], [1.4475, -0.5555], [1.4475, -0.456], [1.4285, -0.432], [1.4285, -0.348]], d), [r, r, r, 0.014, 0.014, r], 4);
    // skirt cut away towards the back, as on the real cover
    const low = O(0).map(([x, z]) => [x, lerp(0.7, 0.748, clamp((1.64 - x) / 0.1, 0, 1)), z]);
    skin(bcv, M.plastic, [low, lift(O(0), 'y', 0.794), lift(O(0.0035), 'y', 0.804), lift(O(0.011, 0.012), 'y', 0.8105)], { cap0: false, cap1: false, crease: 40 });
    // inside face of the skirt, so the open edge has thickness
    skin(bcv, M.plastic, [low, low.map(([x, y, z], i) => { const q = O(0.0025)[i]; return [q[0], y, q[1]]; })], { cap0: false, cap1: false });
    const win = rrect(0.05, 0.064, 0.009, 1.613, -0.392, 3), plateY = (L0, holes, y0, y1) => extrude(bcv, M.plastic, shape(L0.map(([x, z]) => [x, -z]), holes.map((h) => h.map(([x, z]) => [x, -z]))), y1 - y0, 'y', 0, (y0 + y1) / 2, 0);
    plateY(O(0.0112, 0.012), [win], 0.8078, 0.8106);
    skin(bcv, M.plastic, [lift(inset(win, -0.004), 'y', 0.8096), lift(inset(win, -0.0035), 'y', 0.8122), lift(inset(win, -0.0005), 'y', 0.8122), lift(win, 'y', 0.802), lift(inset(win, 0.0015), 'y', 0.802)], { cap0: false, cap1: false });
    // raised rear section behind a step, with its two finger ribs
    const rr = [[1.522, -0.357], [1.522, -0.547], [1.4565, -0.547], [1.4565, -0.4595], [1.4375, -0.4345], [1.4375, -0.357]], R2 = (d) => roundPoly(inset(rr, d), [0.005, 0.005, 0.01, 0.01, 0.01, 0.01], 4);
    skin(bcv, M.plastic, [lift(R2(-0.001), 'y', 0.808), lift(R2(0.0005), 'y', 0.8165), lift(R2(0.004), 'y', 0.819)], { cap0: false, crease: 40 });
    for (const z of [-0.395, -0.50]) rbox(bcv, M.plastic, 0.03, 0.005, 0.01, 0.002, 1.49, 0.8205, z);
    for (const z of [-0.47, -0.52]) box(bcv, M.plastic, 0.1, 0.0022, 0.003, 1.582, 0.8112, z);
    // grommets where the two heavy leads come out
    cyl(bcv, M.rubber, 0.0125, 0.0125, 0.012, 'x', 1.4285, 0.7795, -0.406, 14);
  }

  // ---------------------------------------------------------------- battery cables
  const cab = part('el_batcables', 'Battery cables', 'electrical',
    'Heavy cables from the battery. The positive lead bolts to a link on the front of the battery box and feeds the starter motor, the alternator and the fuse box. The negative lead earths the battery to the body at the strut tower. Corroded or loose terminals are a common cause of slow cranking.', root,
    { explode: V(0.1, 0.34, -0.12) });
  // end of the starter's own lead, set by engine.js
  const STT = V(1.35, 0.56, -0.38);
  {
    const yT = BAT.y1 - 0.0025, [px, pz] = TPOS, [nx, nz] = TNEG;
    // positive: clamp, copper link over the front edge, stud with its nut, moulded red hood hinged back
    ring(cab, L.lead, 0.0092, 0.0145, 0.013, 'y', px, yT + 0.0035, pz, 16); box(cab, L.lead, 0.02, 0.011, 0.014, px + 0.018, yT + 0.0035, pz); bolt(cab, M.steel, 0.0034, 0.01, 'z', px + 0.02, yT + 0.0035, pz + 0.0125);
    slab(cab, M.zinc, [[1.632, yT - 0.0005], [1.6605, yT - 0.0005], [1.663, yT - 0.003], [1.663, 0.716], [1.6605, 0.716], [1.6605, yT - 0.0035], [1.632, yT - 0.0035]], 'z', pz - 0.009, pz + 0.009, 0);
    rbox(cab, M.plastic, 0.011, 0.05, 0.03, 0.002, 1.6585, 0.71, pz); bolt(cab, M.steel, 0.0048, 0.007, 'x', 1.6675, 0.726, pz);
    rbox(cab, M.red, 0.036, 0.008, 0.032, 0.003, px - 0.004, yT + 0.0165, pz); box(cab, M.red, 0.004, 0.018, 0.028, px - 0.021, yT + 0.008, pz);
    // starter lead in its conduit, clipped below the air box, and the lead to the fuse box
    hose(cab, L.corr, [[1.6695, 0.716, pz], [1.674, 0.70, pz], [1.674, 0.655, pz + 0.002], [1.667, 0.585, -0.374], [1.645, 0.555, -0.3655], [1.55, 0.549, -0.364], [1.45, 0.55, -0.368], [1.39, 0.556, -0.375], [STT.x + 0.008, STT.y - 0.0005, STT.z + 0.0005]], 0.0085, { rseg: 10, step: 0.01, uScale: 1 / 0.007 });
    box(cab, L.lead, 0.006, 0.02, 0.016, 1.669, 0.722, pz); { const g = og(cab, STT.clone().add(V(0.004, 0, 0)), [1, -0.05, 0.02]); cyl(g, M.rubber, 0.0098, 0.0078, 0.026, 'y', 0, 0, 0, 14); }
    for (const [q, d] of [[[1.674, 0.66, pz + 0.002], [0, 1, 0]], [[1.60, 0.551, -0.3645], [1, 0, 0]], [[1.45, 0.55, -0.368], [1, 0, 0]]]) tie(cab, q, d, 0.0085);
    hose(cab, M.red, [[1.6685, 0.708, pz - 0.006], [1.68, 0.695, pz - 0.014], [1.689, 0.69, -0.45], [1.692, 0.71, -0.525], [1.694, 0.742, -0.568], [1.688, 0.757, -0.592], [1.6735, 0.76, -0.60]], 0.0062, { rseg: 8, step: 0.012 });
    // negative: clamp and black lead out of the back of the box to the strut tower
    ring(cab, L.lead, 0.0092, 0.0145, 0.013, 'y', nx, yT + 0.0035, nz, 16); box(cab, L.lead, 0.022, 0.011, 0.015, nx - 0.019, yT + 0.0035, nz + 0.002); bolt(cab, M.steel, 0.0034, 0.01, 'z', nx - 0.02, yT + 0.0035, nz + 0.0145);
    hose(cab, M.wire, [[nx - 0.024, yT + 0.0035, nz + 0.002], [1.445, 0.7775, -0.394], [1.428, 0.7795, -0.406], [1.4115, 0.786, -0.42], [1.402, 0.804, -0.442], [1.396, 0.832, -0.475], [1.391, 0.8425, -0.512], [1.383, 0.8385, -0.535]], 0.0068, { rseg: 10, step: 0.01 });
    const eg = og(cab, [1.378, 0.8335, -0.549], [0.15, 1, 0.1]); cyl(eg, L.lead, 0.0105, 0.0105, 0.003, 'y', 0, 0, 0, 16); bolt(eg, M.steel, 0.0045, 0.006, 'y', 0, 0.006, 0);
  }

  // ---------------------------------------------------------------- fuse and relay box with removable lid
  const FB = { x0: 1.4585, x1: 1.6715, z0: -0.6775, z1: -0.565, y0: 0.7425, y1: 0.7755 };
  const fbx = (FB.x0 + FB.x1) / 2, fbz = (FB.z0 + FB.z1) / 2;
  const fb = part('el_fusebox', 'Engine bay fuse and relay box', 'electrical',
    'Sits on the wing beside the battery and holds the main fuses and the relays for things like the cooling fan, starter, fuel pump and engine management. The battery positive cable feeds it, so the big main fuses protect the wiring from the battery.', root,
    { explode: V(0.02, 0.3, -0.42) });
  {
    levels(fb, M.plastic, [[FB.y0, FB.x0 + 0.005, FB.x1 - 0.005, FB.z0 + 0.005, FB.z1 - 0.005, 0.007], [FB.y1, FB.x0 + 0.001, FB.x1 - 0.001, FB.z0 + 0.001, FB.z1 - 0.001, 0.008]]);
    const fcol = [M.red, M.blue, M.yellow, M.green, M.orange, M.plasticLight];
    for (let i = 0; i < 6; i++) rbox(fb, i % 3 === 1 ? M.plasticGrey : M.plastic, 0.026, 0.018, 0.026, 0.002, FB.x0 + 0.026 + Math.floor(i / 2) * 0.03, FB.y1 + 0.0065, FB.z0 + 0.024 + (i % 2) * 0.03);
    for (let i = 0; i < 4; i++) box(fb, fcol[(i * 2 + 1) % 6], 0.019, 0.013, 0.008, FB.x1 - 0.026, FB.y1 + 0.005, FB.z0 + 0.02 + i * 0.0135);
    for (let i = 0; i < 24; i++) box(fb, fcol[(i * 7 + (i >> 3)) % 6], 0.0038, 0.011, 0.011, FB.x0 + 0.022 + (i % 12) * 0.0085, FB.y1 + 0.0035, FB.z1 - 0.032 + Math.floor(i / 12) * 0.0145);
    for (let i = 0; i < 5; i++) box(fb, fcol[(i * 5) % 6], 0.0042, 0.011, 0.018, FB.x1 - 0.06 + i * 0.0095, FB.y1 + 0.0035, FB.z1 - 0.025);
    // mounting feet on the shelf, side latches, cable gland for the main trunk on the front face
    for (const x of [FB.x0 + 0.03, FB.x1 - 0.03]) { box(fb, M.plastic, 0.026, 0.004, 0.022, x, 0.744, FB.z0 + 0.004); }
    for (const [x, z] of [[FB.x0 + 0.05, FB.z1], [FB.x1 - 0.05, FB.z1]]) box(fb, M.plasticGrey, 0.02, 0.022, 0.0045, x, FB.y1 - 0.002, z + 0.001);
    cyl(fb, M.rubber, 0.0165, 0.0135, 0.016, 'x', FB.x1 + 0.006, 0.7605, -0.638, 16); cyl(fb, M.rubber, 0.0185, 0.0185, 0.004, 'x', FB.x1, 0.7605, -0.638, 16);
  }
  const fl = part('el_fuselid', 'Fuse box lid', 'electrical',
    'Clip-on cover that keeps water and dirt off the fuses and relays. The inside of the lid usually shows which fuse is which.', root,
    { explode: V(0.02, 0.54, -0.42) });
  {
    const o = [[FB.x0 - 0.0015, FB.z1 + 0.0015], [FB.x0 - 0.0015, FB.z0 - 0.001], [FB.x1 + 0.0015, FB.z0 - 0.001], [FB.x1 + 0.0015, FB.z1 + 0.0015]], Q = (d) => roundPoly(inset(o, d), 0.009, 4);
    skin(fl, M.plastic, [lift(Q(0), 'y', 0.7735), lift(Q(0.0005), 'y', 0.7915), lift(Q(0.004), 'y', 0.798), lift(Q(0.0125), 'y', 0.8005)], { crease: 40 });
    slab(fl, M.plastic, roundPoly(inset(o, 0.024), 0.006, 3), 'y', 0.7995, 0.802, 0.0012);
    for (const [x, z] of [[FB.x0 + 0.05, FB.z1 + 0.0035], [FB.x1 - 0.05, FB.z1 + 0.0035]]) rbox(fl, M.plasticGrey, 0.015, 0.02, 0.0045, 0.0012, x, 0.782, z);
    label(fl, 'fuse', 0.06, 0.06, [fbx, 0.7729, fbz], [0, -1, 0], [1, 0, 0]);
  }

  // ---------------------------------------------------------------- engine control module on the front of the air box, under its own cover
  const EC = { x: 1.779, y: 0.628, z0: -0.340, z1: -0.172 };
  const ecm = part('el_ecm', 'Engine control module (ECM)', 'electrical',
    'The engine computer. It reads the air flow meter, oxygen sensors, crank and cam sensors, knock sensors and temperatures, then works out injection, ignition timing, throttle opening, valve timing and fan speed. It is screwed to the left half of the air box, where the passing air helps to cool it.', root,
    { explode: V(0.42, 0.12, -0.05) });
  {
    const zc = (EC.z0 + EC.z1) / 2, L0 = rrect(EC.z1 - EC.z0, 0.122, 0.005, zc, EC.y, 2);
    slab(ecm, M.alu, L0, 'x', 1.764, 1.7915, 0.002);
    ribs(ecm, M.aluDark, 7, 0.0035, 0.1, 0.005, [1.7925, EC.y, EC.z0 + 0.022], [1.7925, EC.y, EC.z1 - 0.022]);
    for (const z of [EC.z0 + 0.03, EC.z1 - 0.022]) for (const s of [-1, 1]) {
      slab(ecm, M.alu, roundPoly([[z - 0.01, EC.y + s * 0.058], [z - 0.01, EC.y + s * 0.071], [z + 0.01, EC.y + s * 0.071], [z + 0.01, EC.y + s * 0.058]], [0, 0.006, 0.006, 0], 3), 'x', 1.764, 1.769, 0);
      bolt(ecm, M.steelDark, 0.0032, 0.006, 'x', 1.773, EC.y + s * 0.066, z);
    }
    // two locking connectors on the left-hand end, with the engine loom leaving downwards
    for (const [y, h] of [[EC.y + 0.03, 0.05], [EC.y - 0.029, 0.056]]) {
      rbox(ecm, M.plastic, 0.03, h, 0.034, 0.003, 1.779, y, EC.z0 - 0.015); rbox(ecm, M.plasticGrey, 0.01, h * 0.72, 0.03, 0.003, 1.793, y, EC.z0 - 0.017);
      box(ecm, M.plasticGrey, 0.036, 0.006, 0.012, 1.779, y + h / 2 - 0.004, EC.z0 - 0.036);
    }
  }
  const ecv = part('el_ecmcover', 'Engine computer cover', 'electrical',
    'Clip-on plastic cover that shields the engine computer and its plugs from splashes and from the heat of the fan. It slides up and off the front of the air box.', root,
    { explode: V(0.72, 0.24, -0.08) });
  {
    // thin shell: outside line then inside line, run along the box from right to left
    const out = [[1.767, 0.7135], [1.7925, 0.7095], [1.8015, 0.700], [1.8115, 0.604], [1.8085, 0.592], [1.794, 0.553], [1.78, 0.548]], th = 0.0028;
    const inn = [[1.78, 0.548 + th], [1.7925, 0.5555], [1.8055, 0.592], [1.8085, 0.604], [1.7987, 0.6985], [1.791, 0.7065], [1.767, 0.7135 - th]];
    const prof = [...out, ...inn];
    skin(ecv, M.plastic, [lift(prof, 'z', -0.1405), lift(prof, 'z', -0.396)], { crease: 28 });
    for (const [z, w] of [[-0.1425, 0.003], [-0.395, 0.003]]) slab(ecv, M.plastic, z < -0.3 ? [[1.767, 0.712], [1.791, 0.708], [1.8, 0.699], [1.8105, 0.604], [1.80, 0.60], [1.785, 0.64], [1.767, 0.64]] : [[1.767, 0.712], [1.791, 0.708], [1.8, 0.699], [1.8105, 0.604], [1.793, 0.554], [1.767, 0.554]], 'z', z - w / 2, z + w / 2, 0);
    // stiffening ribs down the front face, clip tongues on top
    for (const z of [-0.2, -0.265, -0.33]) { const b = box(ecv, M.plastic, 0.0035, 0.078, 0.005, 1.8075, 0.652, z); b.rotation.z = 0.104; }
    for (const z of [-0.175, -0.36]) { rbox(ecv, M.plasticGrey, 0.018, 0.0035, 0.022, 0.0012, 1.7765, 0.7135, z); }
  }

  // ---------------------------------------------------------------- main harness runs
  const har = part('el_harness', 'Engine bay wiring harness', 'electrical',
    'The main loom runs in black corrugated conduit, clipped to the body. Branches leave the fuse box for the engine computer, the engine sensors, the cooling fan, the lights and horns at the front and the steering pump, and one goes through the bulkhead into the cabin.', root,
    { explode: V(0.1, 0.3, -0.3) });
  const run = (ctrl, r, step = 0.012) => { hose(har, L.corr, ctrl, r, { rseg: 8, uScale: 1 / 0.007, step }); };
  const LJ = [1.716, 0.60, -0.455];                                      // where the trunk splits
  const LOOM = V(1.42, 0.815, -0.38);                                     // end of the engine loom (engine.js)
  run([[1.686, 0.7605, -0.638], [1.70, 0.7605, -0.632], [1.7155, 0.755, -0.605], [1.7205, 0.743, -0.56], [1.7205, 0.71, -0.519], [1.718, 0.65, -0.48], LJ], 0.0118);
  // engine computer, engine loom and starter side
  run([LJ, [1.722, 0.565, -0.448], [1.745, 0.542, -0.432], [1.768, 0.547, -0.413], [1.779, 0.572, -0.395], [1.779, 0.592, -0.385]], 0.0098);
  run([LJ, [1.70, 0.568, -0.43], [1.64, 0.551, -0.394], [1.52, 0.549, -0.389], [1.46, 0.548, -0.390], [1.424, 0.556, -0.391], [1.407, 0.60, -0.392], [1.4045, 0.70, -0.392], [1.4045, 0.79, -0.391], [1.409, 0.8225, -0.387], LOOM], 0.0085);
  // along the back of the front panel from left to right
  run([LJ, [1.75, 0.625, -0.468], [1.80, 0.67, -0.468], [1.84, 0.702, -0.45], [1.862, 0.709, -0.405], [1.866, 0.709, -0.3], [1.866, 0.709, 0], [1.866, 0.709, 0.3], [1.862, 0.709, 0.405], [1.846, 0.70, 0.455], [1.838, 0.69, 0.50]], 0.0078);
  for (const z of [-0.36, -0.2, -0.04, 0.12, 0.32]) tie(har, [1.866, 0.709, z], [0, 0, 1], 0.0078);
  // headlamps, fan, horns
  for (const s of [-1, 1]) { run([[1.844, 0.7, s * 0.45], [1.87, 0.70, s * 0.495], [1.90, 0.69, s * 0.53], [1.918, 0.672, s * 0.545]], 0.0055); plug(har, [1.916, 0.674, s * 0.544], [0.8, -0.5, s * 0.3], 0.026, 0.018, 0.022); }
  run([[1.868, 0.706, -0.35], [1.8835, 0.698, -0.342], [1.8855, 0.675, -0.332], [1.882, 0.652, -0.318], [1.876, 0.642, -0.306]], 0.0045, 0.008);
  hose(har, M.wire, [[1.868, 0.704, 0.1], [1.89, 0.6985, 0.1], [1.914, 0.679, 0.1], [1.935, 0.6765, 0.1], [1.985, 0.6745, 0.11], [1.998, 0.66, 0.16], [2.004, 0.652, 0.236]], 0.003, { rseg: 5, step: 0.016 });
  hose(har, M.wire, [[1.985, 0.6745, 0.11], [1.996, 0.65, 0.07], [1.996, 0.645, 0], [1.996, 0.645, -0.14], [2.004, 0.652, -0.236]], 0.003, { rseg: 5, step: 0.016 });
  // cabin branch: under the battery box, inboard of the strut tower, through the bulkhead
  const CABIN = [LJ, [1.695, 0.566, -0.462], [1.63, 0.548, -0.434], [1.52, 0.547, -0.414], [1.42, 0.552, -0.412], [1.34, 0.582, -0.408], [1.22, 0.635, -0.405], [1.10, 0.69, -0.43], [1.02, 0.73, -0.47], [0.965, 0.745, -0.48]];
  run(CABIN, 0.0105, 0.014);
  const gr = og(har, [0.97, 0.745, -0.48], [1, 0.1, 0]); lathe(gr, M.rubber, [[0.0105, 0.03], [0.013, 0.026], [0.018, 0.006], [0.024, 0.004], [0.024, -0.004], [0, -0.004]], 'y', 0, 0, 0, 20);
  

  // ---------------------------------------------------------------- horns, either side behind the grille
  const hn = part('el_horns', 'Horns', 'electrical',
    'A pair of trumpet horns, one high and one low note, either side behind the grille and in front of the condenser. They are worked through a relay in the engine bay fuse box.', root,
    { explode: V(0.42, 0.02, 0) });
  for (const [s, r] of [[-1, 0.038], [1, 0.0355]]) {
    const g = grp(hn, 2.018, 0.617, s * 0.292); g.scale.z = s;
    lathe(g, M.steelDark, [[0, -0.013], [r * 0.7, -0.013], [r * 0.95, -0.009], [r * 1.06, -0.004], [r * 1.06, 0.001], [r * 0.95, 0.003]], 'x', 0, 0, 0, 28);
    // coiled trumpet moulded round the front of the disc, mouth facing down and outwards
    lathe(g, M.plastic, [[r * 0.98, 0.001], [r * 0.98, 0.013], [r * 0.86, 0.0205], [r * 0.55, 0.024], [r * 0.46, 0.0185], [r * 0.3, 0.0185], [r * 0.24, 0.026], [0, 0.026]], 'x', 0, 0, 0, 30);
    const loops = []; for (let i = 0; i <= 8; i++) { const t = i / 8, a = lerp(1.2, -0.05, Math.min(1, t * 1.6)), R0 = r * 0.72, w = lerp(0.008, 0.017, t), y = t < 0.625 ? Math.sin(a) * R0 : -0.0015 - (t - 0.625) * 0.115, z = t < 0.625 ? Math.cos(a) * R0 : R0 + (t - 0.625) * 0.012, nx = t < 0.625 ? [Math.sin(a), Math.cos(a)] : [0, 1]; loops.push(rrect(0.022 + t * 0.006, w * 2, 0.005, 0.013, 0, 2).map(([x, q]) => [x, y + nx[0] * q, z + nx[1] * q])); }
    skin(g, M.plastic, loops, { crease: 44 });
    // bracket down to the bumper beam, plug on the inner side
    box(g, M.steelDark, 0.0035, 0.07, 0.017, -0.0155, -0.032, 0); box(g, M.steelDark, 0.036, 0.0035, 0.017, 0.0005, -0.0675, 0); box(g, M.steelDark, 0.0035, 0.0135, 0.017, 0.017, -0.074, 0); bolt(g, M.steel, 0.0038, 0.006, 'y', 0.004, -0.063, 0);
    cyl(g, M.steel, 0.006, 0.006, 0.008, 'x', -0.018, 0, 0, 8); rbox(g, M.plastic, 0.014, 0.014, 0.022, 0.002, -0.01, 0.036, -0.045); box(g, M.steelDark, 0.004, 0.006, 0.02, -0.01, 0.026, -0.03);
  }

  // =============================================================== AIR INTAKE
  // Low, wide air box across the front of the engine: panel filter on the right, engine computer on the left, and a tower at the
  // left end that turns back to the throttle body. Proportions taken from the factory pictures of this engine's air box.
  const TBM = V(1.56, 0.745, -0.255), TBD = V(Math.cos(0.2618), -Math.sin(0.2618), 0);   // throttle mouth and its axis (engine.js)
  const tbAt = (s) => TBM.clone().addScaledVector(TBD, s);
  const AB = { z0: -0.356, z1: 0.146, zm: -0.137, xr: 1.662, xf: 1.757, y: 0.703 };
  const abox = part('int_airbox', 'Air filter housing', 'intake',
    'Low black box across the front of the engine. Cold air from the intake scoop comes in at its right end, passes up through the filter element and leaves through the tower at the left end towards the throttle.', root,
    { explode: V(0.16, 0.1, 0) });
  // filter half: front face leans forward, then tucks under
  levels(abox, M.plastic, [[0.546, 1.684, 1.768, AB.zm + 0.006, AB.z1 - 0.008, 0.012], [0.586, 1.667, 1.786, AB.zm + 0.003, AB.z1 - 0.004, 0.013], [AB.y, AB.xr, AB.xf, AB.zm, AB.z1, 0.012]]);
  // computer half: shallow tray with a cooling comb hanging under it
  levels(abox, M.plastic, [[0.638, 1.668, 1.742, AB.z0 + 0.008, AB.zm - 0.002, 0.01], [AB.y, AB.xr, 1.75, AB.z0, AB.zm + 0.001, 0.012]]);
  for (let i = 0; i < 10; i++) box(abox, M.plastic, 0.058, 0.044, 0.003, 1.703, 0.617, AB.z0 + 0.02 + i * 0.0205);
  box(abox, M.plastic, 0.005, 0.006, 0.196, 1.73, 0.598, -0.243); box(abox, M.plastic, 0.005, 0.006, 0.196, 1.676, 0.598, -0.243);
  // moulded flow arrow on the sloping front, ribs on the tucked-under edge
  {
    const f = grp(abox, 1.7725, 0.6445, 0.004); f.rotation.z = 0.241;
    slab(f, M.plastic, [[0.012, 0.022], [-0.014, 0.03], [-0.014, 0.014]], 'x', -0.002, 0.0022, 0);
    slab(f, M.plastic, [[0.03, -0.024], [0.03, -0.016], [-0.02, -0.002], [-0.02, 0.006], [-0.088, 0.028], [-0.088, 0.022], [-0.026, -0.004], [-0.026, -0.012]], 'x', -0.002, 0.002, 0);
    box(f, M.plastic, 0.0036, 0.004, 0.25, 0, -0.047, 0); box(f, M.plastic, 0.0036, 0.092, 0.004, 0, 0, 0.122); box(f, M.plastic, 0.0036, 0.092, 0.004, 0, 0, -0.124);
    for (let i = 0; i < 13; i++) box(abox, M.plastic, 0.016, 0.036, 0.003, 1.7735, 0.566, AB.zm + 0.03 + i * 0.0185, 0, 0, -0.42);
  }
  // rubber feet on the engine-side brackets and the water drain
  for (const [x, z] of [[1.70, 0.10], [1.70, -0.10]]) { cyl(abox, M.plastic, 0.007, 0.007, 0.016, 'y', x, 0.54, z, 10); cyl(abox, M.rubber, 0.013, 0.013, 0.012, 'y', x, 0.532, z, 14); }
  lathe(abox, M.rubber, [[0.009, 0], [0.009, -0.006], [0.005, -0.018], [0.0015, -0.02]], 'y', 1.735, 0.546, 0.02, 10);
  slab(abox, M.plastic, roundPoly([[1.692, AB.z0 + 0.004], [1.692, -0.386], [1.728, -0.386], [1.728, AB.z0 + 0.004]], [0, 0.014, 0.014, 0]), 'y', 0.694, 0.7, 0.001);   // left-hand mounting lug
  cyl(abox, M.rubber, 0.0105, 0.0105, 0.013, 'y', 1.71, 0.697, -0.374, 14); bolt(abox, M.steelDark, 0.0035, 0.005, 'y', 1.71, 0.708, -0.374);

  const lid = part('int_airboxlid', 'Air filter housing lid', 'intake',
    'Top half of the filter housing. Undo its screws, unclip the hose at the throttle end and lift it to change the filter element, which Volvo lists at about every 30,000 miles, sooner in dusty conditions.', root,
    { explode: V(0.12, 0.42, 0) });
  slab(lid, M.plastic, rrect(1.764 - 1.655, 0.152 + 0.364, 0.012, (1.764 + 1.655) / 2, (0.152 - 0.364) / 2, 3), 'y', AB.y - 0.002, AB.y + 0.0045, 0.0012);     // joint flange
  levels(lid, M.plastic, [[AB.y + 0.003, 1.66, 1.755, AB.z0, AB.z1, 0.012], [0.741, 1.664, 1.745, AB.z0 + 0.003, AB.z1 - 0.003, 0.012], [0.7495, 1.67, 1.736, AB.z0 + 0.009, AB.z1 - 0.009, 0.01]]);
  levels(lid, M.plastic, [[0.745, 1.668, 1.708, -0.17, AB.z1 - 0.014, 0.006], [0.757, 1.67, 1.703, -0.17, AB.z1 - 0.017, 0.006], [0.7595, 1.673, 1.7, -0.17, AB.z1 - 0.02, 0.005]]);   // raised strip along the back
  for (let i = 0; i < 4; i++) box(lid, M.plastic, 0.03, 0.003, 0.003, 1.72, 0.7505, -0.12 + i * 0.07);
  // tower at the throttle end
  levels(lid, M.plastic, [[0.688, 1.624, 1.735, -0.344, -0.172, 0.014], [0.746, 1.619, 1.744, -0.348, -0.168, 0.016], [0.788, 1.622, 1.718, -0.345, -0.171, 0.018], [0.7965, 1.63, 1.707, -0.337, -0.179, 0.013]]);
  box(lid, M.plastic, 0.06, 0.0025, 0.0035, 1.668, 0.7975, -0.215); box(lid, M.plastic, 0.06, 0.0025, 0.0035, 1.668, 0.7975, -0.3);
  cyl(lid, M.plastic, 0.013, 0.015, 0.02, 'y', 1.69, 0.757, -0.15, 14); cyl(lid, M.plasticGrey, 0.008, 0.008, 0.004, 'y', 1.69, 0.768, -0.15, 6);   // clip boss beside the tower
  for (const [x, z] of [[1.7585, 0.128], [1.7585, -0.006], [1.7585, -0.137], [1.7585, -0.3], [1.659, 0.09], [1.659, -0.09]]) {
    cyl(lid, M.plastic, 0.0065, 0.0065, 0.013, 'y', x, AB.y - 0.003, z, 10); cyl(lid, M.steelDark, 0.0048, 0.0048, 0.004, 'y', x, AB.y + 0.0065, z, 6);
  }

  const filt = part('int_filter', 'Air filter element', 'intake',
    'Pleated paper panel filter that stops dust and grit getting into the engine. A clogged filter costs power and economy, so hold it up to the light at each service and renew it when it looks dark.', root,
    { explode: V(0.14, 0.27, 0) });
  {
    const x0 = 1.672, x1 = 1.748, z0 = AB.zm + 0.012, z1 = AB.z1 - 0.012, n = 34, yT = AB.y - 0.004, yB = AB.y - 0.036, pos = [];
    for (let i = 0; i < n * 2; i++) {
      const za = lerp(z0, z1, i / (n * 2)), zb = lerp(z0, z1, (i + 1) / (n * 2)), ya = i % 2 ? yB : yT, yb = i % 2 ? yT : yB;
      pos.push(x0, ya, za, x1, yb, zb, x0, yb, zb, x0, ya, za, x1, ya, za, x1, yb, zb);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    addMesh(filt, g, L.filter);
    for (const s of [0, 1]) { box(filt, M.orange, x1 - x0 + 0.012, 0.007, 0.006, (x0 + x1) / 2, AB.y - 0.0055, s ? z1 + 0.003 : z0 - 0.003); box(filt, M.orange, 0.006, 0.007, z1 - z0, s ? x1 + 0.003 : x0 - 0.003, AB.y - 0.0055, (z0 + z1) / 2); }
  }

  // ---------------------------------------------------------------- outlet with the mass air flow sensor
  const maf = part('int_maf', 'Mass air flow sensor', 'intake',
    'Hot-film air flow meter in the outlet of the filter housing. It tells the engine computer exactly how much air is going in, and it also carries the intake air temperature sensor. Never touch or spray the sensing element inside.', root,
    { explode: V(0.02, 0.3, 0) });
  {
    const g = og(maf, tbAt(0.0405), TBD);
    ring(g, M.plastic, 0.0375, 0.0418, 0.036, 'y', 0, 0.009, 0, 32);          // spigot the bellows push onto
    torus(g, M.plastic, 0.0418, 0.0014, 'y', 0, -0.0065, 0, 32, 6);
    for (let i = 0; i < 3; i++) box(g, M.plasticGrey, 0.074, 0.001, 0.0012, 0, 0.02, -0.018 + i * 0.018);                     // flow grid
    for (let i = 0; i < 3; i++) box(g, M.plasticGrey, 0.0012, 0.001, 0.074, -0.018 + i * 0.018, 0.02, 0);
    // plug-in sensor on the engine side of the tower
    rbox(maf, M.plasticGrey, 0.046, 0.03, 0.005, 0.002, 1.665, 0.773, -0.168);
    rbox(maf, M.plastic, 0.026, 0.022, 0.018, 0.003, 1.668, 0.774, -0.158);
    rbox(maf, M.plastic, 0.02, 0.016, 0.016, 0.003, 1.686, 0.775, -0.156);
    for (const x of [1.646, 1.684]) bolt(maf, M.steel, 0.0025, 0.004, 'z', x, 0.764, -0.1635);
  }
  // ---------------------------------------------------------------- bellows from the outlet to the throttle body
  const ih = part('int_hose', 'Intake bellows', 'intake',
    'Short rubber bellows between the air box and the electronic throttle body, held by two band clamps. It lets the engine rock on its mounts. A split here lets in unmetered air, which makes the engine run lean and can light up the check engine lamp.', root,
    { explode: V(0.03, 0.2, 0) });
  {
    const s0 = -0.0162, s1 = 0.058, Lh = s1 - s0, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const rFn = (t, s) => {
      const inB = sm(0.0145, 0.018, s) * (1 - sm(Lh - 0.02, Lh - 0.0165, s));
      return 1 + inB * (0.05 + 0.17 * Math.pow(0.5 - 0.5 * Math.cos(((s - 0.0175) / 0.0098) * Math.PI * 2), 1.3));
    };
    const pts = []; for (let i = 0; i <= 46; i++) pts.push(tbAt(s0 + (Lh * i) / 46));
    sweep(ih, M.rubber, pts, { r: 0.0452, rFn, rseg: 28 });
    for (const s of [s0, s1]) { const g = og(ih, tbAt(s), TBD); ring(g, M.rubber, 0.0415, 0.0452, 0.001, 'y', 0, 0, 0, 28); }
    for (const [s, roll] of [[-0.0092, 0], [0.0505, 0]]) {
      const g = og(ih, tbAt(s), TBD, roll);
      ring(g, M.steelDark, 0.0452, 0.0468, 0.009, 'y', 0, 0, 0, 28);
      // latch on top of the band (local -x points up)
      rbox(g, M.steelDark, 0.007, 0.0105, 0.026, 0.0015, -0.0495, 0, 0); cyl(g, M.steel, 0.0022, 0.0022, 0.03, 'z', -0.053, 0, 0, 6);
    }
  }
  // ---------------------------------------------------------------- intake scoop over the front panel, and its elbow into the box
  const sn = part('int_snorkel', 'Cold-air intake scoop', 'intake',
    'Rounded plastic scoop that takes cool air from behind the leading edge of the bonnet, above the grille, and leads it over the front panel towards the air box. Cooler, denser air helps power, and taking it from high up keeps water out.', root,
    { explode: V(0.24, 0.36, 0.1) });
  // arched section: flat floor, rounded roof. st = [centre, forward direction, half width, floor below centre, roof above centre]
  const archRing = ([c, d, w, h0, h1], sc = 1) => {
    const f = v3(d).normalize(), rt = V(0, 1, 0).cross(f).normalize(), up = f.clone().cross(rt).normalize(), C = v3(c), out = [];
    const P = [[-w + 0.006, -h0], [w - 0.006, -h0], [w, -h0 + 0.006]];
    for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI, e = 0.72; P.push([Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** e * w, -h0 * 0.25 + (h1 + h0 * 0.25) * Math.sin(a) ** e]); }
    P.push([-w, -h0 + 0.006]);
    for (const [u, v] of P) { const q = C.clone().addScaledVector(rt, u * sc).addScaledVector(up, v * sc); out.push([q.x, q.y, q.z]); }
    return out;
  };
  const SZ = 0.205;
  {
    const st = [[[1.986, 0.7535, SZ], [-1, 0.03, 0], 0.076, 0.0165, 0.0225], [[1.955, 0.755, SZ], [-1, 0.05, 0], 0.077, 0.018, 0.028], [[1.915, 0.7575, SZ], [-1, 0.04, 0], 0.075, 0.0185, 0.0345], [[1.872, 0.7575, SZ], [-1, -0.03, 0], 0.069, 0.02, 0.041],
      [[1.832, 0.754, SZ - 0.001], [-1, -0.14, 0], 0.061, 0.024, 0.044], [[1.795, 0.7455, SZ - 0.003], [-1, -0.3, 0], 0.055, 0.028, 0.044], [[1.768, 0.7355, SZ - 0.005], [-1, -0.42, 0], 0.052, 0.03, 0.042]];
    skin(sn, M.plastic, [archRing([[1.95, 0.7545, SZ], st[0][1], 0.0735, 0.0145, 0.02]), archRing([[1.9865, 0.7535, SZ], st[0][1], 0.0735, 0.0145, 0.0205]), ...st.map((q) => archRing(q))], { crease: 40 });
    const lip = [archRing([[1.9835, 0.7536, SZ], st[0][1], 0.0795, 0.0195, 0.0255]), archRing([[1.976, 0.754, SZ], st[0][1], 0.0795, 0.0195, 0.0265])];
    skin(sn, M.plastic, [archRing([[1.9835, 0.7536, SZ], st[0][1], 0.075, 0.016, 0.0225]), ...lip, archRing([[1.976, 0.754, SZ], st[0][1], 0.075, 0.016, 0.0225])], { cap0: false, cap1: false });
    // two clips along the front edge and a screwed tab each side
    for (const z of [-0.042, 0.042]) rbox(sn, M.plasticGrey, 0.006, 0.012, 0.02, 0.0015, 1.987, 0.741, SZ + z);
    for (const s of [-1, 1]) {
      slab(sn, M.plastic, roundPoly([[1.862, SZ + s * 0.066], [1.862, SZ + s * 0.095], [1.892, SZ + s * 0.095], [1.892, SZ + s * 0.066]], [0, 0.006, 0.006, 0]), 'y', 0.7455, 0.7495, 0.0008);
      slab(sn, M.plastic, [[1.866, 0.749], [1.888, 0.749], [1.884, 0.772], [1.87, 0.772]], 'z', SZ + s * 0.065, SZ + s * 0.069, 0);
      cyl(sn, M.steelDark, 0.0072, 0.0072, 0.0015, 'y', 1.877, 0.7503, SZ + s * 0.084, 14); cyl(sn, M.steelDark, 0.0045, 0.0045, 0.005, 'y', 1.877, 0.7525, SZ + s * 0.084, 6);
    }
  }
  const res = part('int_resonator', 'Air box inlet elbow', 'intake',
    'Moulded elbow behind the scoop. It turns the incoming air down and across into the right-hand end of the air box, and the soft joint in front of it stops the engine shaking the front panel.', root,
    { explode: V(0.1, 0.3, 0.22) });
  {
    // round-cornered duct: straight back from the scoop, then down and left into the end wall of the box
    const ctr = curvePts([[1.782, 0.7415, SZ - 0.004], [1.758, 0.7315, SZ - 0.006], [1.73, 0.711, SZ - 0.012], [1.715, 0.683, SZ - 0.024], [1.7125, 0.665, SZ - 0.041], [1.7125, 0.66, 0.146]], 13);
    const rgs = ctr.map((q, i) => {
      const t = i / 13, d = ctr[Math.min(13, i + 1)].clone().sub(ctr[Math.max(0, i - 1)]).normalize(), side = V(0, 0, 1).multiplyScalar(1 - t).add(V(1, 0, 0).multiplyScalar(t));
      side.addScaledVector(d, -side.dot(d)).normalize(); const up = d.clone().cross(side).normalize(); if (up.y < 0 && t < 0.6) up.negate(); if (t >= 0.6 && up.y < 0) up.negate();
      const w = lerp(0.049, 0.037, t), h = lerp(0.0345, 0.036, t), P = [];
      for (let k = 0; k < 20; k++) { const a = (k / 20) * Math.PI * 2, e = 0.62; P.push([Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** e * w, Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** e * h]); }
      return P.map(([u, v]) => { const m = q.clone().addScaledVector(side, u).addScaledVector(up, v); return [m.x, m.y, m.z]; });
    });
    skin(res, M.plastic, rgs, { crease: 40 });
    // soft joint ring between scoop and elbow, flange on the box
    skin(res, M.rubber, [archRing([[1.788, 0.7435, SZ - 0.0035], [-1, -0.34, 0], 0.058, 0.031, 0.047]), archRing([[1.7735, 0.738, SZ - 0.0045], [-1, -0.4, 0], 0.0575, 0.0325, 0.047])]);
    slab(res, M.plastic, rrect(0.088, 0.086, 0.02, 1.7125, 0.6585, 4), 'z', 0.1405, 0.1475, 0.0015);
  }

  // =============================================================== EXHAUST (after the close-coupled catalyst)
  const EX0 = V(1.175, 0.282, 0.12);       // catalyst outlet (engine.js), pipe heads down
  const ER = 0.025;                        // pipe radius
  // ---------------------------------------------------------------- front pipe from the catalyst, under the subframe
  const fp = part('exh_frontpipe', 'Exhaust front pipe', 'exhaust',
    'Short pipe clamped to the outlet of the catalytic converter. It drops between the engine and the front subframe, flattens slightly to pass underneath, and turns back towards the tunnel.', root,
    { explode: V(0, -0.22, 0) });
  {
    // band clamp on the outlet, with its bolt on the outer side
    ring(fp, M.exhaustHot, 0.0255, 0.0325, 0.009, 'y', EX0.x, 0.274, EX0.z, 28); ring(fp, M.steelDark, 0.0325, 0.0345, 0.012, 'y', EX0.x, 0.2755, EX0.z, 28);
    for (const s of [-1, 1]) box(fp, M.steelDark, 0.003, 0.012, 0.016, EX0.x + s * 0.0065, 0.2755, EX0.z + 0.041); bolt(fp, M.steel, 0.0032, 0.022, 'x', EX0.x, 0.2755, EX0.z + 0.0435);
    const top = curvePts([[EX0.x, 0.274, EX0.z], [1.181, 0.267, 0.1235], [1.2005, 0.247, 0.134], [1.204, 0.228, 0.137], [1.188, 0.2085, 0.133], [1.168, 0.2045, 0.127]], 22);
    sweep(fp, M.exhaustHot, top, { r: ER, rseg: 16 });
    sweep(fp, M.exhaustHot, curvePts([[1.172, 0.2045, 0.128], [1.12, 0.2035, 0.108], [1.04, 0.2025, 0.076], [0.985, 0.1985, 0.058]], 14), { rx: 0.0275, ry: 0.02, up: [0, 1, 0], rseg: 18 });
    ring(fp, M.exhaustHot, 0.0215, 0.0295, 0.012, 'x', 0.982, 0.1985, 0.057, 20);
  }
  // ---------------------------------------------------------------- flexible joint
  const fx = part('exh_flex', 'Exhaust flexible joint', 'exhaust',
    'Braided stainless bellows that lets the engine rock on its mounts without cracking the rest of the exhaust. A blowing flex joint sounds like a ticking or rasping blow under the front of the car.', root,
    { explode: V(0, -0.3, 0.02) });
  const FXa = V(0.982, 0.1985, 0.057), FXb = V(0.815, 0.193, 0.036);
  {
    const d = FXb.clone().sub(FXa), len = d.length(), g = og(fx, FXa, d);
    lathe(g, L.braid, [[0.0275, 0.018], [0.0312, 0.028], [0.0322, len / 2], [0.0312, len - 0.028], [0.0275, len - 0.018]], 'y', 0, 0, 0, 26);
    for (const y of [0.013, len - 0.013]) { cyl(g, M.exhaust, 0.0285, 0.0285, 0.026, 'y', 0, y, 0, 24); const s = y < len / 2 ? 1 : -1; ring(g, M.exhaust, 0.0285, 0.0318, 0.008, 'y', 0, y + s * 0.011, 0, 24); }
  }
  // ---------------------------------------------------------------- pipe with its bolted flange, then the front silencer
  const mp = part('exh_midpipe', 'Exhaust intermediate pipe', 'exhaust',
    'Runs back into the transmission tunnel from the flex joint. The two-bolt flange lets the front of the system come off separately, and the rods at its front end hang in a pair of rubber mounts.', root,
    { explode: V(0, -0.3, 0) });
  const CS = { x0: 0.02, x1: -0.30, y: 0.2, a: 0.076, b: 0.047 }, FS = { x0: 0.535, x1: 0.175, y: 0.198, a: 0.066, b: 0.05 };
  sweep(mp, M.exhaust, curvePts([FXb.clone().add(V(0.012, 0.001, 0.0015)), [0.74, 0.191, 0.028], [0.62, 0.194, 0.012], [FS.x0 - 0.01, FS.y, 0]], 16), { r: ER, rseg: 16 });
  sweep(mp, M.exhaust, [V(FS.x1 + 0.01, FS.y, 0), V(CS.x0 - 0.01, CS.y, 0)], { r: ER, rseg: 16 });
  {
    const fl = []; for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, c = Math.abs(Math.cos(a)); fl.push([Math.cos(a) * (0.0345 + 0.0215 * c ** 5), Math.sin(a) * (0.0345 - 0.008 * c ** 3)]); }
    const c = V(0.742, 0.191, 0.0283);
    for (const dx of [0.0065, -0.0065]) slab(mp, M.exhaust, fl.map(([z, y]) => [z + c.z, y + c.y]), 'x', c.x + dx - 0.0045, c.x + dx + 0.0045, 0.001);
    box(mp, M.steelDark, 0.003, 0.05, 0.06, c.x, c.y, c.z);
    for (const s of [-1, 1]) { bolt(mp, M.steel, 0.0045, 0.01, 'x', c.x + 0.0165, c.y, c.z + s * 0.0455); cyl(mp, M.steelDark, 0.0045, 0.0045, 0.036, 'x', c.x, c.y, c.z + s * 0.0455, 8); cyl(mp, M.steelDark, 0.008, 0.008, 0.007, 'x', c.x - 0.0155, c.y, c.z + s * 0.0455, 6); }
  }
  // pressed oval silencer box with rolled seams, coned ends and shallow ribs
  const canister = (p, C, nr) => {
    const E = (x, k) => lift(ellipse(C.a * k, C.b * k, 36).map(([z, y]) => [z, y + C.y]), 'x', x), L0 = C.x0 - C.x1;
    skin(p, M.exhaust, [E(C.x0 + 0.008, 0.46), E(C.x0 - 0.004, 0.86), E(C.x0 - 0.012, 1), E(C.x1 + 0.012, 1), E(C.x1 + 0.004, 0.86), E(C.x1 - 0.008, 0.46)], { crease: 24 });
    for (const x of [C.x0 - 0.013, C.x1 + 0.013]) skin(p, M.exhaust, [E(x + 0.004, 1.005), E(x + 0.003, 1.045), E(x - 0.003, 1.045), E(x - 0.004, 1.005)], { cap0: false, cap1: false });
    for (let i = 1; i <= nr; i++) { const x = C.x0 - (L0 * i) / (nr + 1); skin(p, M.exhaust, [E(x + 0.006, 0.998), E(x + 0.002, 1.025), E(x - 0.002, 1.025), E(x - 0.006, 0.998)], { cap0: false, cap1: false }); }
    box(p, M.exhaust, L0 - 0.034, 0.004, 0.009, (C.x0 + C.x1) / 2, C.y - C.b * 0.975, C.a * 0.2);
  };
  const fsil = part('exh_frontsil', 'Front silencer', 'exhaust',
    'Long silencer in the tunnel, just behind the cross brace. It takes the first sharp edge off the noise of the five cylinders.', root,
    { explode: V(0, -0.36, 0) });
  canister(fsil, FS, 2);
  // ---------------------------------------------------------------- centre silencer
  const cs = part('exh_centresil', 'Centre silencer', 'exhaust',
    'Oval silencer box tucked into the tunnel under the front seats. Its perforated tubes and packing smooth the exhaust note before the rear box finishes the job.', root,
    { explode: V(0, -0.38, 0) });
  canister(cs, CS, 1);
  // ---------------------------------------------------------------- brace across the tunnel
  const xbr = part('exh_brace', 'Tunnel cross brace', 'chassis',
    'Pressed steel strap bolted across the mouth of the tunnel, underneath the exhaust. It ties the two sides of the floor together, and it has to come off before the front of the exhaust can be removed.', root,
    { explode: V(0, -0.5, 0) });
  {
    const X = 0.655, zs = [-0.312, -0.29, -0.255, -0.205, -0.15, -0.09, 0, 0.09, 0.15, 0.205, 0.255, 0.29, 0.312], yy = (z) => lerp(0.1535, 0.216, clamp((Math.abs(z) - 0.1) / 0.155, 0, 1) ** 1.0), w = (z) => (Math.abs(z) > 0.3 ? 0.017 : 0.028 + 0.004 * Math.min(1, Math.abs(z) / 0.25));
    skin(xbr, M.subframe, zs.map((z) => { const y = yy(z), h = w(z); return [[X - h, y + 0.006], [X - h, y + 0.0035], [X - h + 0.006, y - 0.0035], [X + h - 0.006, y - 0.0035], [X + h, y + 0.0035], [X + h, y + 0.006], [X + h - 0.003, y + 0.006], [X + h - 0.008, y - 0.0005], [X - h + 0.008, y - 0.0005], [X - h + 0.003, y + 0.006]].map(([a, b]) => [a, b, z]); }), { crease: 30 });
    for (const s of [-1, 1]) { cyl(xbr, M.steel, 0.0125, 0.0125, 0.002, 'y', X, 0.2115, s * 0.282, 18); cyl(xbr, M.steel, 0.008, 0.008, 0.008, 'y', X, 0.2065, s * 0.282, 6); cyl(xbr, M.steelDark, 0.006, 0.006, 0.018, 'y', X, 0.2235, s * 0.282, 8); }
  }

  // ---------------------------------------------------------------- rear pipe up over the rear subframe
  const rp = part('exh_rearpipe', 'Exhaust rear pipe', 'exhaust',
    'Runs back from the centre silencer under the fuel tank, then kicks up over the rear subframe and axle before dropping into the rear silencer. A clamped sleeve joint lets it be renewed separately.', root,
    { explode: V(0, -0.34, 0) });
  const RS = { x0: -1.625, x1: -1.875, y: 0.275, z0: -0.45, z1: 0.15, w: 0.25, h: 0.13 };
  const rpPath = fillet([[CS.x1 + 0.01, CS.y, 0.0], [-0.60, 0.198, 0.012], [-1.04, 0.20, 0.022], [-1.14, 0.30, 0.035], [-1.47, 0.302, 0.05], [-1.56, 0.272, 0.06], [RS.x0 + 0.01, 0.272, 0.06]], [0.2, 0.09, 0.09, 0.08, 0.08], 0.008);
  sweep(rp, M.exhaust, rpPath, { r: ER, rseg: 16 });
  {
    // clamped sleeve joint just behind the centre silencer
    const jx = -0.48;
    cyl(rp, M.exhaust, ER + 0.004, ER + 0.004, 0.06, 'x', jx, 0.1975, 0.0075, 20);
    const cl = og(rp, [jx + 0.012, 0.1975, 0.0075], [1, 0, 0]);
    ring(cl, M.steel, ER + 0.004, ER + 0.009, 0.024, 'y', 0, 0, 0, 20);
    box(cl, M.steel, 0.022, 0.024, 0.014, 0, 0, ER + 0.014);
    bolt(cl, M.steelDark, 0.004, 0.03, 'x', 0, 0, ER + 0.014);
  }
  // ---------------------------------------------------------------- rear silencer and tailpipe
  const rs = part('exh_rearsil', 'Rear silencer and tailpipe', 'exhaust',
    'Large transverse silencer under the boot floor, behind the rear axle. It does most of the quietening and gives the five-cylinder its warble; the tailpipe leaves on the left behind the bumper.', root,
    { explode: V(-0.12, -0.38, -0.1) });
  {
    const cx = (RS.x0 + RS.x1) / 2, cz = (RS.z0 + RS.z1) / 2, d = RS.z1 - RS.z0;
    const prof = rrect(RS.w, RS.h, 0.05, 0, 0, 8);
    extrude(rs, M.exhaust, shape(prof), d - 0.02, 'z', cx, RS.y, cz, 0, 0, 0, 0, 16);
    for (const z of [RS.z0 + 0.008, RS.z1 - 0.008]) {
      extrude(rs, M.exhaust, shape(rrect(RS.w + 0.01, RS.h + 0.01, 0.055, 0, 0, 8)), 0.016, 'z', cx, RS.y, z, 0, 0, 0, 0, 16);
      extrude(rs, M.exhaust, shape(rrect(RS.w - 0.03, RS.h - 0.03, 0.04, 0, 0, 8)), 0.018, 'z', cx, RS.y, z + (z > cz ? 0.002 : -0.002), 0, 0, 0, 0, 16);
    }
    for (const z of [cz - 0.15, cz + 0.15]) extrude(rs, M.exhaust, shape(rrect(RS.w + 0.004, RS.h + 0.004, 0.052, 0, 0, 8)), 0.008, 'z', cx, RS.y, z, 0, 0, 0, 0, 16);
    box(rs, M.exhaust, 0.012, 0.006, d - 0.04, RS.x0 + 0.03, RS.y - RS.h / 2 - 0.001, cz);   // lock seam
    // inlet stub on the front face, tailpipe from the rear face at the left end
    cyl(rs, M.exhaust, ER + 0.003, ER + 0.003, 0.03, 'x', RS.x0 + 0.005, 0.272, 0.06, 18);
    const tpPath = fillet([[RS.x1 + 0.01, 0.262, -0.392], [-1.98, 0.258, -0.392], [-2.12, 0.252, -0.55], [-2.212, 0.25, -0.55]], [0.09, 0.12], 0.008);
    sweep(rs, M.exhaust, tpPath, { r: 0.024, rseg: 16 });
    cyl(rs, M.exhaust, 0.027, 0.027, 0.03, 'x', RS.x1 - 0.005, 0.262, -0.392, 18);
    // tailpipe tip with a rolled edge, slightly angled down
    const tip = og(rs, [-2.205, 0.25, -0.55], [-1, -0.06, 0]);
    lathe(tip, M.exhaust, [[0.0235, -0.012], [0.0285, 0.0], [0.0285, 0.085], [0.026, 0.088], [0.0245, 0.084], [0.0245, 0.002]], 'y', 0, 0, 0, 24);
  }
  // ---------------------------------------------------------------- rubber hangers with their rods and body brackets
  const hg = part('exh_hangers', 'Exhaust hangers', 'exhaust',
    'Rubber hangers carry the exhaust from brackets on the floor so its vibration does not reach the body. When they perish the exhaust starts knocking on the floor or the rear subframe.', root,
    { explode: V(0, -0.14, 0) });
  const hanger = (x, yPipe, zPipe, rPipe, zH, yTop, alongX = false) => {
    const y0 = yTop - 0.066, y1 = yTop - 0.012;
    if (!alongX) hose(hg, M.steelDark, [[x, yPipe, zPipe + Math.sign(zH - zPipe) * (rPipe - 0.004)], [x, yPipe + 0.006, zPipe + Math.sign(zH - zPipe) * (rPipe + 0.01)], [x, y0 + 0.008, zH], [x, y0 + 0.014, zH]], 0.005, { rseg: 8 });
    rbox(hg, M.rubber, 0.012, y1 - y0 + 0.012, 0.032, 0.004, x, (y0 + y1) / 2, zH);
    for (const y of [y0 + 0.008, y1 - 0.004]) cyl(hg, M.steelDark, 0.0055, 0.0055, 0.022, 'x', x, y, zH, 8);
    cyl(hg, M.steelDark, 0.005, 0.005, yTop - y1 + 0.004, 'y', x - 0.012, (yTop + y1) / 2, zH, 8);
    box(hg, M.steelDark, 0.05, 0.004, 0.04, x - 0.012, yTop, zH);
    bolt(hg, M.steelDark, 0.004, 0.006, 'y', x - 0.02, yTop + 0.005, zH);
  };
  hanger(0.10, 0.199, 0, ER, 0.12, 0.277);
  hanger(-0.38, 0.1995, 0.002, ER, -0.12, 0.277);
  hanger(-1.22, 0.3005, 0.039, ER, 0.10, 0.395);
  // front pair: a rod frame welded to the pipe, two rubber mounts and their brackets on the back of the subframe
  for (const s of [-1, 1]) {
    const zc = 0.032, zr = zc + s * 0.092;
    hose(hg, M.steelDark, [[0.79, 0.196, zc + s * 0.02], [0.80, 0.2, zc + s * 0.034], [0.835, 0.206, zc + s * 0.05], [0.852, 0.208, zc + s * 0.07], [0.852, 0.208, zr + s * 0.022]], 0.005, { rseg: 7, step: 0.012 });
    slab(hg, M.rubber, roundPoly([[0.836, 0.194], [0.9, 0.194], [0.9, 0.224], [0.836, 0.224]], 0.013, 4), 'z', zr - 0.011, zr + 0.011, 0.002);
    hose(hg, M.steelDark, [[0.884, 0.21, zr - s * 0.018], [0.884, 0.21, zr + s * 0.02], [0.892, 0.2105, zr + s * 0.032], [0.94, 0.213, zr + s * 0.034], [0.985, 0.215, zr + s * 0.034]], 0.005, { rseg: 7, step: 0.012 });
  }
  // rear silencer hangers: rods welded to the front face
  for (const z of [-0.36, 0.08]) {
    hose(hg, M.steelDark, [[RS.x0 + 0.004, 0.30, z], [RS.x0 + 0.03, 0.305, z], [RS.x0 + 0.045, 0.33, z], [RS.x0 + 0.05, 0.345, z]], 0.005, { rseg: 8 });
    rbox(hg, M.rubber, 0.012, 0.055, 0.032, 0.004, RS.x0 + 0.05, 0.37, z);
    cyl(hg, M.steelDark, 0.005, 0.005, 0.03, 'y', RS.x0 + 0.04, 0.405, z, 8);
    box(hg, M.steelDark, 0.05, 0.004, 0.04, RS.x0 + 0.04, 0.42, z);
  }
  hanger(-2.10, 0.252, -0.55, 0.024, -0.49, 0.40);
  // ---------------------------------------------------------------- heat shields
  const hs = part('exh_shields', 'Exhaust heat shields', 'exhaust',
    'Pressed aluminium shields between the hot exhaust and the floor, so the cabin carpet, the fuel tank and the spare wheel well do not get cooked.', root,
    { explode: V(0, -0.06, 0) });
  {
    const arc = [];
    for (let i = 0; i <= 20; i++) { const a = 0.25 + (i / 20) * (Math.PI - 0.5); arc.push([Math.cos(a) * (CS.a + 0.028), Math.sin(a) * (CS.b + 0.013)]); }
    for (let i = 20; i >= 0; i--) { const a = 0.25 + (i / 20) * (Math.PI - 0.5); arc.push([Math.cos(a) * (CS.a + 0.026), Math.sin(a) * (CS.b + 0.0115)]); }
    const len = CS.x0 - CS.x1 + 0.08;
    extrude(hs, M.heatShield, shape(arc), len, 'x', (CS.x0 + CS.x1) / 2, CS.y, 0, 0, 0, 0, 0, 4);
    for (let i = 0; i < 6; i++) box(hs, M.heatShield, 0.006, 0.004, 0.15, CS.x1 - 0.02 + i * 0.09, CS.y + CS.b + 0.0125, 0);
    for (const s of [-1, 1]) for (const x of [CS.x1, CS.x0]) { box(hs, M.heatShield, 0.03, 0.0015, 0.03, x, CS.y + 0.0165, s * (CS.a + 0.038)); bolt(hs, M.steelDark, 0.004, 0.006, 'y', x, CS.y + 0.0125, s * (CS.a + 0.042)); }
    // rear silencer shield
    const cx = (RS.x0 + RS.x1) / 2, cz = (RS.z0 + RS.z1) / 2;
    box(hs, M.heatShield, RS.w + 0.08, 0.003, RS.z1 - RS.z0 + 0.08, cx, RS.y + RS.h / 2 + 0.03, cz);
    for (const s of [-1, 1]) { box(hs, M.heatShield, 0.003, 0.03, RS.z1 - RS.z0 + 0.08, cx + s * (RS.w / 2 + 0.04), RS.y + RS.h / 2 + 0.017, cz); }
    for (let i = 0; i < 5; i++) box(hs, M.heatShield, RS.w + 0.04, 0.004, 0.008, cx, RS.y + RS.h / 2 + 0.028, RS.z0 + 0.02 + i * 0.14);
    for (const [x, z] of [[RS.x0 + 0.02, RS.z0 - 0.02], [RS.x1 - 0.02, RS.z0 - 0.02], [RS.x0 + 0.02, RS.z1 + 0.02], [RS.x1 - 0.02, RS.z1 + 0.02]]) bolt(hs, M.steelDark, 0.004, 0.006, 'y', x, RS.y + RS.h / 2 + 0.034, z);
  }

  // =============================================================== POWER STEERING
  // Upright pump behind the right-hand headlamp, motor at the bottom and reservoir on top, as in the factory pictures.
  const PS = { x: 1.772, y: 0.458, z: 0.618 };
  const psp = part('fs_pspump', 'Electro-hydraulic power steering pump', 'fsusp',
    'The V50 steering is still hydraulic, but the pump is driven by its own electric motor instead of a belt. It stands behind the right-hand headlamp with the fluid reservoir on top, and only the filler cap shows from above. It speeds up when you are parking and slows down on the move.', root,
    { explode: V(0.16, 0.1, 0.34), specs: specs({ Drive: 'Electric motor', Fluid: 'Power steering fluid to Volvo spec' }) });
  {
    const g = grp(psp, PS.x, PS.y, PS.z);
    lathe(g, M.steelDark, [[0, 0], [0.034, 0], [0.041, 0.005], [0.044, 0.016], [0.0445, 0.05], [0.0455, 0.052], [0.0455, 0.088], [0, 0.088]], 'y', 0, 0, 0, 30);
    // pump plate with three ears on rubber mounts
    const ears = []; for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2, r = 0.0475 + 0.0135 * Math.max(0, Math.cos((a - Math.PI / 2) * 3)) ** 6; ears.push([Math.cos(a) * r, Math.sin(a) * r]); }
    slab(g, M.alu, ears, 'y', 0.084, 0.106, 0.002, { crease: 36 });
    for (let k = 0; k < 3; k++) { const a = Math.PI / 2 + (k * Math.PI * 2) / 3, x = Math.cos(a) * 0.055, z = Math.sin(a) * 0.055; cyl(g, M.rubber, 0.0095, 0.012, 0.012, 'y', x, 0.078, z, 14); cyl(g, M.rubber, 0.0095, 0.0075, 0.008, 'y', x, 0.11, z, 14); bolt(g, M.steel, 0.0032, 0.005, 'y', x, 0.117, z); box(g, M.steelDark, 0.016, 0.003, 0.016, x, 0.0705, z); box(g, M.steelDark, 0.016, 0.072, 0.003, x, 0.035, z + (z > 0 ? 0.008 : -0.008)); box(g, M.steelDark, 0.022, 0.003, 0.022, x, -0.002, z * 1.08); }
    // reservoir: round at the foot, shoulder and offset neck above
    const C = (r, ox = 0, oz = 0, sq = 1, n = 30) => circlePts(ox, oz, r, n).map(([x, z]) => [x, z]);
    const flat = (r) => circlePts(0, 0, r, 30).map(([x, z]) => [x, Math.max(z, -r * 0.62)]);
    skin(g, L.psRes, [lift(C(0.0455), 'y', 0.106), lift(C(0.0485), 'y', 0.11), lift(C(0.0485), 'y', 0.166), lift(C(0.047), 'y', 0.175), lift(flat(0.047), 'y', 0.186), lift(flat(0.0455), 'y', 0.22), lift(flat(0.041), 'y', 0.2275)], { crease: 40 });
    lathe(g, L.psRes, [[0.0205, 0], [0.0205, 0.044], [0, 0.044]], 'y', 0.018, 0.21, 0.018, 22);
    box(g, M.plasticGrey, 0.03, 0.0018, 0.001, 0, 0.212, -0.0288); box(g, M.plasticGrey, 0.03, 0.0018, 0.001, 0, 0.197, -0.0296);
    // cap
    const lb = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, r = 0.0238 + 0.0012 * Math.cos(a * 8); lb.push([0.018 + Math.cos(a) * r, 0.018 + Math.sin(a) * r]); }
    slab(g, M.plastic, lb, 'y', 0.25, 0.272, 0.002, { crease: 30 }); slab(g, M.plastic, circlePts(0.018, 0.018, 0.016, 22), 'y', 0.271, 0.2745, 0.0012);
    // electrical plugs on the plate, facing the wing
    for (const [x, z, h] of [[-0.047, 0.022, 0.03], [-0.052, -0.008, 0.024]]) { rbox(g, M.plastic, 0.018, h, 0.024, 0.0025, x, 0.106 + h / 2, z); box(g, M.plasticGrey, 0.006, 0.014, 0.014, x - 0.01, 0.112 + h / 2, z); }
    hose(psp, M.wire, [[1.722, 0.594, 0.638], [1.712, 0.615, 0.632], [1.706, 0.645, 0.595], [1.706, 0.652, 0.558], [1.72, 0.654, 0.528], [1.77, 0.666, 0.512], [1.838, 0.69, 0.50]], 0.0042, { rseg: 6, step: 0.014 }); cyl(psp, M.rubber, 0.008, 0.008, 0.02, 'z', 1.706, 0.652, 0.558, 12);
    // outlet union and return stub, both towards the front of the car
    cyl(g, M.steel, 0.0085, 0.0085, 0.02, 'x', 0.054, 0.094, -0.022, 6); spigot(g, L.psRes, [0.04, 0.128, -0.018], [0.9, 0.2, -0.38], 0.0065, 0.028, 0.7);
  }
  // ---------------------------------------------------------------- pressure and return lines from the rack valve (fs_rack in chassis.js
  // ends its steel feed pipe at 1.26,0.50,0.36 and its return hose at 1.27,0.48,0.32), along the right inner wing to the pump
  const psh = part('fs_pshoses', 'Power steering hoses', 'fsusp',
    'High-pressure line and return line between the pump and the pipes from the valve on the steering rack. They run back along the inside of the right-hand wing, with crimped rubber sections where they have to flex; any wet patch at a crimp means a leak.', root,
    { explode: V(0.05, -0.18, 0.26) });
  {
    const prCtrl = [[1.252, 0.496, 0.3613], [1.2555, 0.504, 0.364], [1.244, 0.512, 0.377], [1.227, 0.511, 0.402], [1.221, 0.509, 0.45], [1.243, 0.507, 0.494], [1.32, 0.5065, 0.506], [1.38, 0.5065, 0.512], [1.46, 0.5065, 0.534], [1.60, 0.5065, 0.536], [1.79, 0.5065, 0.535], [1.822, 0.5075, 0.54], [1.8315, 0.51, 0.558], [1.834, 0.525, 0.575], [1.839, 0.546, 0.587], [1.835, 0.552, 0.596], [1.826, 0.552, 0.596]];
    const rtCtrl = [[1.262, 0.476, 0.3213], [1.2585, 0.483, 0.327], [1.24, 0.489, 0.343], [1.214, 0.489, 0.38], [1.206, 0.488, 0.44], [1.224, 0.488, 0.487], [1.29, 0.488, 0.504], [1.38, 0.488, 0.512], [1.46, 0.488, 0.534], [1.60, 0.488, 0.536], [1.80, 0.488, 0.535], [1.835, 0.489, 0.54], [1.849, 0.491, 0.558], [1.851, 0.515, 0.5715], [1.849, 0.56, 0.573], [1.84, 0.585, 0.582], [1.822, 0.5885, 0.5945]];
    const prP = curvePts(prCtrl, 130), rtP = curvePts(rtCtrl, 130), lp = plen(prP), lr = plen(rtP);
    sweep(psh, M.rubber, cut(prP, 0, 0.17), { r: 0.0085, rseg: 10 }); sweep(psh, M.steel, cut(prP, 0.16, lp - 0.2), { r: 0.0052, rseg: 7 }); sweep(psh, M.steel, cut(prP, lp - 0.21, lp), { r: 0.0058, rseg: 8 });
    for (const a0 of [0.012, 0.158, lp - 0.21]) { const [pp, d] = pointAt(prP, a0); const f = og(psh, pp, d); cyl(f, M.steel, 0.0102, 0.0102, 0.022, 'y', 0, 0, 0, 12); }
    sweep(psh, M.hose, cut(rtP, 0, 0.17), { r: 0.0078, rseg: 9 }); sweep(psh, M.steel, cut(rtP, 0.16, lr - 0.2), { r: 0.0048, rseg: 7 }); sweep(psh, M.hose, cut(rtP, lr - 0.21, lr), { r: 0.0078, rseg: 9 });
    for (const a0 of [0.162, lr - 0.2]) { const [pp, d] = pointAt(rtP, a0); const f = og(psh, pp, d); cyl(f, M.steel, 0.0094, 0.0094, 0.018, 'y', 0, 0, 0, 12); }
    for (const [pp, d] of [pointAt(rtP, 0.008), pointAt(rtP, lr - 0.012)]) springClamp(psh, pp, d, 0.0082);
    for (const x of [1.50, 1.64, 1.77]) { rbox(psh, M.plastic, 0.014, 0.036, 0.018, 0.003, x, 0.496, 0.542); bolt(psh, M.steelDark, 0.0035, 0.005, 'z', x, 0.496, 0.5315); }
    for (const [x, y] of [[1.8315, 0.51], [1.849, 0.491]]) cyl(psh, M.rubber, 0.0125, 0.0125, 0.02, 'z', x, y, 0.558, 14);
  }

  // =============================================================== WASHER RESERVOIR, front left corner behind the headlamp
  const wb = part('el_washer', 'Washer fluid reservoir', 'electrical',
    'Holds the screen wash for the windscreen and headlamp washers. The bottle sits in the front left corner behind the headlamp and is filled through the neck with the blue cap; two electric pumps at the bottom send fluid up to the jets.', root,
    { explode: V(0.26, 0.08, -0.36) });
  {
    // tall bottle, wider at the top, waisted on the inner side for the pumps
    const Rg = (y, x0, x1, z0, z1, r) => [y, x0, x1, z0, z1, r];
    levels(wb, L.tank, [Rg(0.457, 1.745, 1.876, -0.668, -0.592, 0.018), Rg(0.468, 1.735, 1.888, -0.680, -0.585, 0.022), Rg(0.535, 1.728, 1.884, -0.686, -0.583, 0.022), Rg(0.56, 1.722, 1.878, -0.686, -0.571, 0.022), Rg(0.628, 1.722, 1.848, -0.682, -0.571, 0.022), Rg(0.65, 1.733, 1.838, -0.672, -0.58, 0.02), Rg(0.655, 1.745, 1.826, -0.662, -0.592, 0.016)], { n: 4, crease: 50 });
    keepFluid(levels(wb, L.washer, [Rg(0.4585, 1.748, 1.873, -0.665, -0.595, 0.016), Rg(0.469, 1.738, 1.885, -0.677, -0.588, 0.02), Rg(0.535, 1.731, 1.881, -0.683, -0.586, 0.02), Rg(0.561, 1.725, 1.875, -0.683, -0.574, 0.02), Rg(0.602, 1.725, 1.857, -0.68, -0.574, 0.02)], { crease: 50 }));
    // S-shaped filler neck pushed into the bottle, with its tab and flip-up blue cap
    const nk = curvePts([[1.79, 0.645, -0.634], [1.79, 0.675, -0.633], [1.782, 0.70, -0.622], [1.768, 0.72, -0.607], [1.764, 0.742, -0.602]], 14);
    sweep(wb, M.plastic, nk, { r: 0.0215, rseg: 18, rFn: (t) => lerp(0.95, 1.12, t) }); ring(wb, M.rubber, 0.0205, 0.0265, 0.008, 'y', 1.79, 0.657, -0.634, 20); ring(wb, M.plastic, 0.021, 0.0262, 0.005, 'y', 1.764, 0.7425, -0.602, 22);
    slab(wb, L.blueCap, circlePts(1.764, -0.602, 0.0272, 28), 'y', 0.744, 0.7535, 0.0022, { crease: 36 }); slab(wb, L.blueCap, [[1.734, -0.61], [1.742, -0.61], [1.742, -0.594], [1.734, -0.594]], 'y', 0.7455, 0.751, 0.001);
    slab(wb, M.plastic, roundPoly([[1.755, -0.582], [1.755, -0.548], [1.773, -0.548], [1.773, -0.582]], 0.005, 2), 'y', 0.733, 0.737, 0.0006); bolt(wb, M.steelDark, 0.0035, 0.005, 'y', 1.764, 0.7395, -0.5565); cyl(wb, M.steelDark, 0.0045, 0.0045, 0.02, 'y', 1.764, 0.724, -0.5565, 8);
    // two pumps with plugs and hoses
    for (const x of [1.775, 1.835]) { cyl(wb, M.plastic, 0.0115, 0.0115, 0.052, 'y', x, 0.503, -0.5725, 16); cyl(wb, M.plastic, 0.0095, 0.0095, 0.008, 'y', x, 0.473, -0.5725, 14); rbox(wb, M.plasticGrey, 0.016, 0.018, 0.016, 0.002, x, 0.538, -0.5725); cyl(wb, M.plastic, 0.0032, 0.0032, 0.016, 'x', x + 0.016, 0.473, -0.5725, 8); }
    hose(wb, M.plastic, [[1.796, 0.473, -0.5725], [1.806, 0.4735, -0.572], [1.812, 0.52, -0.5698], [1.812, 0.69, -0.5698], [1.811, 0.7205, -0.562], [1.805, 0.70, -0.542], [1.78, 0.60, -0.525], [1.74, 0.548, -0.486], ...CABIN.slice(2, 9).map(([x, y, z]) => [x - 0.004, y - 0.0165, z - 0.003]), [0.965, 0.712, -0.488]], 0.0033, { rseg: 6, step: 0.022 });
    cyl(wb, M.rubber, 0.0075, 0.006, 0.012, 'x', 0.9715, 0.712, -0.487, 12);
    hose(wb, M.plastic, [[1.856, 0.473, -0.5725], [1.87, 0.474, -0.572], [1.888, 0.485, -0.573], [1.899, 0.515, -0.576], [1.901, 0.538, -0.588]], 0.0033, { rseg: 6, step: 0.014 });
    cyl(wb, M.plastic, 0.011, 0.011, 0.026, 'x', 1.904, 0.545, -0.602, 14); box(wb, M.steelDark, 0.004, 0.084, 0.016, 1.909, 0.496, -0.602);                               // headlamp jet valve
    hose(wb, M.wire, [[1.775, 0.547, -0.5725], [1.79, 0.565, -0.566], [1.858, 0.62, -0.567], [1.872, 0.67, -0.55], [1.862, 0.698, -0.495], [1.85, 0.70, -0.462]], 0.0032, { rseg: 5, step: 0.014 });
    // lugs: two on the shelf and one on the headlamp carrier
    for (const [x, z] of [[1.728, -0.625], [1.885, -0.64]]) { rbox(wb, L.tank, 0.022, 0.006, 0.02, 0.002, x, 0.4595, z); bolt(wb, M.steelDark, 0.0035, 0.005, 'y', x, 0.465, z); }
  }

  // =============================================================== FRONT PANEL COVER
  const fcv = part('cool_topcover', 'Front panel cover', 'body',
    'Black plastic trim over the top of the radiator, between the headlamps. It guides air into the radiator and the intake scoop, and has openings for the bonnet catch and a row of vents. Push-in clips and a screw at each end hold it down.', root,
    { explode: V(0.16, 0.5, 0) });
  {
    const Yc = 0.7345, fr = [[2.018, 0], [2.018, 0.052], [1.999, 0.078], [1.998, 0.18], [1.99, 0.34], [1.972, 0.455], [1.94, 0.535], [1.905, 0.58]], outline = [];
    const rearR = [[1.862, 0.535], [1.83, 0.548], [1.752, 0.548], [1.738, 0.53], [1.746, 0.472], [1.80, 0.446], [1.848, 0.412], [1.856, 0.35], [1.856, 0]];
    const half = [...fr, ...rearR];
    for (const q of half) outline.push(q); for (let i = half.length - 2; i > 0; i--) outline.push([half[i][0], -half[i][1]]);
    const sm = roundPoly(outline, outline.map((q) => (Math.abs(q[1]) < 1e-6 ? 0 : q[0] > 1.86 ? 0.04 : 0.014)), 3);
    const H = [rrect(0.112, 0.098, 0.012, 1.953, 0, 3)];
    const toS = (L0) => L0.map(([x, z]) => [x, -z]);
    extrude(fcv, M.plastic, shape(toS(sm), H.map(toS)), 0.0035, 'y', 0, Yc - 0.00175, 0);
    // turned-down lip along the back and round the ends
    const lipPath = []; for (let i = 0; i < half.length - 1; i++) if (half[i][0] < 1.9 || i > 7) lipPath.push(half[i]);
    for (const s of [-1, 1]) { const P = fillet([[1.905, Yc, s * 0.58], ...rearR.map(([x, z]) => [x, Yc, s * z])], rearR.slice(0, -1).map(([x]) => (x > 1.86 ? 0.03 : 0.013)), 0.012); for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], l = a.distanceTo(b); if (l < 1e-5) continue; const m = box(fcv, M.plastic, l + 0.0012, 0.0145, 0.0026, (a.x + b.x) / 2, Yc - 0.0085, (a.z + b.z) / 2); m.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x); } }
    // raised surround for the bonnet catch, open in the middle
    const o = roundPoly([[1.876, -0.07], [2.012, -0.07], [2.024, -0.045], [2.024, 0.045], [2.012, 0.07], [1.876, 0.07]], 0.012, 3);
    skin(fcv, M.plastic, [lift(inset(o, -0.004), 'y', Yc - 0.0032), lift(inset(o, -0.002), 'y', Yc + 0.0065), lift(o, 'y', Yc + 0.0085), lift(inset(o, 0.012), 'y', Yc + 0.0085), lift(inset(o, 0.0135), 'y', Yc - 0.012)], { cap0: false, cap1: false, crease: 40 });
    // vents on the car's left, on their own raised frame
    slab(fcv, M.plastic, rrect(0.064, 0.138, 0.007, 1.9, -0.232, 3), 'y', Yc - 0.001, Yc + 0.002, 0.0012); box(fcv, L.mesh, 0.052, 0.001, 0.124, 1.9, Yc + 0.0019, -0.232);
    for (let i = 0; i < 9; i++) box(fcv, M.plastic, 0.052, 0.0022, 0.0055, 1.9, Yc + 0.0028, -0.232 - 0.056 + i * 0.014);
    // panel joints and stiffening swages
    for (const z of [-0.145, -0.318, 0.108, 0.302]) box(fcv, M.plastic, 0.088, 0.002, 0.003, 1.905, Yc + 0.0006, z);
    for (const s of [-1, 1]) {
      // rubber bonnet stops in their raised bosses
      lathe(fcv, M.plastic, [[0.026, -0.001], [0.0235, 0.006], [0.018, 0.0085], [0.012, 0.0085]], 'y', 1.855, Yc, s * 0.492, 24); lathe(fcv, M.rubber, [[0.0125, 0.006], [0.0125, 0.018], [0.0145, 0.021], [0.0145, 0.028], [0.012, 0.031], [0, 0.031]], 'y', 1.855, Yc, s * 0.492, 18);
      // end screw and push-in clips over the tie bar bolts
      cyl(fcv, M.steelDark, 0.008, 0.008, 0.0015, 'y', 1.765, Yc + 0.0008, s * 0.512, 16); cyl(fcv, M.steelDark, 0.005, 0.005, 0.005, 'y', 1.765, Yc + 0.003, s * 0.512, 6);
      for (const [x, z] of [[1.953, 0.363], [1.953, 0.512], ...(s < 0 ? [[1.953, 0.214]] : [])]) lathe(fcv, M.plastic, [[0.0105, -0.0005], [0.0105, 0.0012], [0.008, 0.0028], [0.0045, 0.0028], [0.0045, 0.0015], [0, 0.0015]], 'y', x, Yc, s * z, 16);
    }
    label(fcv, 'ac', 0.07, 0.035, [1.905, Yc + 0.0005, -0.375], [0, 1, 0], [-1, 0, 0]); label(fcv, 'fan', 0.066, 0.033, [1.905, Yc + 0.0005, 0.36], [0, 1, 0], [-1, 0, 0]); label(fcv, 'coolant', 0.05, 0.025, [1.80, Yc + 0.0005, 0.494], [0, 1, 0], [-1, 0, 0.3]);
  }

  // =============================================================== BULKHEAD INSULATION AND SCUTTLE TRIM
  const ins = part('cool_bulkpad', 'Bulkhead insulation', 'chassis',
    'Thick felt pad with a pressed pattern that covers the bulkhead behind the engine. It keeps engine noise and heat out of the cabin.', root,
    { explode: V(0.12, 0.3, 0) });
  {
    const F = 0.9685;
    for (const o of [[[-0.6, 0.55], [0.2, 0.55], [0.2, 0.80], [0.235, 0.874], [-0.6, 0.874]], [[0.487, 0.60], [0.6, 0.60], [0.6, 0.874], [0.448, 0.874], [0.487, 0.80]]]) slab(ins, L.felt, roundPoly(o, 0.02, 3), 'x', F - 0.004, F + 0.0035, 0.002);
    for (let i = 0; i < 6; i++) for (const [y0, y1] of [[0.565, 0.70], [0.718, 0.858]]) { const a = -0.585 + i * 0.1295; if (i === 4 && y0 < 0.6) continue; slab(ins, L.felt, rrect(0.112, y1 - y0, 0.016, a + 0.056, (y0 + y1) / 2, 2), 'x', F + 0.002, F + 0.0068, 0.0028); }
    for (const [y, z] of [[0.86, -0.592], [0.709, -0.3315], [0.709, -0.0725], [0.709, 0.185], [0.865, 0.21], [0.62, 0.587], [0.86, 0.587], [0.558, -0.592]]) lathe(ins, M.plastic, [[0.012, 0.003], [0.0105, 0.0065], [0.004, 0.0085], [0, 0.0085]], 'x', F, y, z, 14);
  }
  const sct = part('cool_scuttle', 'Scuttle trim and bonnet seal', 'body',
    'Plastic trim along the back of the engine bay with the rubber strip that seals against the bonnet. It stops hot air and fumes from the engine reaching the cabin air intake.', root,
    { explode: V(-0.05, 0.4, 0) });
  {
    const N = 28, off = (z) => 0.03 * (1 - clamp((Math.abs(z) - 0.2) / 0.24, 0, 1) ** 2 * (3 - 2 * clamp((Math.abs(z) - 0.2) / 0.24, 0, 1))), rg = [], sl = [];
    for (let i = 0; i <= N; i++) {
      const z = lerp(-0.69, 0.69, i / N), d = off(z), k = 0.012 * (z / 0.69) ** 2;
      rg.push([[1.0395, 0.906 - k], [1.052 + d * 0.8, 0.902 - k], [1.066 + d, 0.892 - k], [1.069 + d, 0.879 - k * 0.5], [1.067 + d, 0.869], [1.0635 + d, 0.869], [1.0645 + d, 0.878 - k * 0.5], [1.0615 + d, 0.889 - k], [1.05 + d * 0.8, 0.8975 - k], [1.0395, 0.901 - k]].map(([x, y]) => [x, y, z]));
      sl.push([1.054 + d * 0.86, 0.905 - k, z]);
    }
    skin(sct, M.texturedBlack, rg, { crease: 34 }); sweep(sct, M.rubber, sl, { rx: 0.0062, ry: 0.0072, rseg: 8, up: [0, 1, 0] });
    for (const z of [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6]) lathe(sct, M.plastic, [[0.0095, 0], [0.0085, 0.0025], [0.004, 0.0035], [0, 0.0035]], 'x', 1.0675 + off(z), 0.8815, z, 14);
  }

  // =============================================================== BONNET LATCH AND RELEASE CABLE
  const BL = { x: 1.990, y: 0.710, z: 0.0 };
  const bl = part('el_latch', 'Bonnet latch', 'body',
    'Spring-loaded latch on the front crossmember that grips the striker on the bonnet. Pulling the release handle inside the car frees the main catch, and a separate safety catch stops the bonnet flying up until you release it by hand.', root,
    { explode: V(0.3, 0.25, 0) });
  {
    // pressed plate with two splayed feet, bolted to the front of the tie bar
    const pl = roundPoly([[-0.012, 0.018], [-0.03, 0.004], [-0.046, -0.03], [-0.046, -0.052], [-0.028, -0.052], [-0.014, -0.022], [0.014, -0.022], [0.028, -0.052], [0.046, -0.052], [0.046, -0.03], [0.03, 0.004], [0.026, 0.046], [0.010, 0.046], [0.006, 0.02], [-0.004, 0.02]], 0.004, 2);
    slab(bl, M.steelDark, pl.map(([z, y]) => [z, BL.y + y]), 'x', 1.9855, 1.989, 0); slab(bl, M.steelDark, pl.slice().map(([z, y]) => [z * 0.62, BL.y + y * 0.9 + 0.002]), 'x', 2.007, 2.010, 0);
    for (const s of [-1, 1]) { bolt(bl, M.steel, 0.0042, 0.007, 'x', 1.9925, BL.y - 0.041, s * 0.037); cyl(bl, M.steel, 0.0042, 0.0042, 0.022, 'x', 1.998, BL.y - 0.012 * s, s * 0.013, 10); }
    // claw that turns round the striker
    slab(bl, M.steel, roundPoly([[-0.016, 0.006], [-0.02, 0.026], [-0.009, 0.034], [-0.006, 0.018], [0.004, 0.016], [0.007, 0.03], [0.016, 0.024], [0.014, 0.002], [0, -0.006]], 0.003, 2).map(([z, y]) => [z, BL.y + y - 0.002]), 'x', 1.994, 1.9995, 0.0008);
    const sp = addMesh(bl, coilGeo(0.0056, 0.0011, 0.046, 8, 88, true), M.steel, 2.0005, BL.y - 0.022, -0.024); sp.rotation.x = Math.PI / 2;
    // safety catch: hooked blade beside the claw with its flat finger lever
    slab(bl, M.steel, roundPoly([[0.014, 0.006], [0.02, 0.006], [0.021, 0.046], [0.013, 0.056], [0.003, 0.056], [0.003, 0.051], [0.011, 0.049], [0.0145, 0.042]], 0.0018, 1).map(([z, y]) => [z, BL.y + y]), 'x', 2.0025, 2.0055, 0.0004);
    rbox(bl, M.plasticGrey, 0.018, 0.005, 0.044, 0.002, 2.008, BL.y + 0.036, -0.034); box(bl, M.steelDark, 0.003, 0.018, 0.01, 2.0035, BL.y + 0.026, -0.014);
    rbox(bl, M.plastic, 0.012, 0.012, 0.02, 0.002, 1.995, BL.y - 0.002, -0.032);                                     // bonnet-open switch
  }
  const rc = part('el_releasecable', 'Bonnet release cable', 'body',
    'Bowden cable from the release handle in the driver\'s footwell to the bonnet latch. If the bonnet will not open, the cable may have stretched or come off its hook at the latch end.', root,
    { explode: V(0.1, 0.35, 0.22) });
  hose(rc, M.wire, [[2.003, BL.y - 0.006, 0.02], [2.003, BL.y - 0.003, 0.05], [2.0, 0.70, 0.085], [1.992, 0.6775, 0.12], [1.988, 0.6765, 0.25], [1.986, 0.6765, 0.36], [1.972, 0.678, 0.41], [1.93, 0.6785, 0.414], [1.89, 0.675, 0.43], [1.84, 0.655, 0.48], [1.77, 0.636, 0.525], [1.68, 0.627, 0.546], [1.50, 0.622, 0.546], [1.43, 0.612, 0.52], [1.36, 0.603, 0.487], [1.22, 0.602, 0.492], [1.12, 0.62, 0.525], [1.04, 0.64, 0.56], [0.965, 0.65, 0.575]], 0.0028, { rseg: 6, step: 0.02 });
  for (const x of [1.62, 1.50]) tie(rc, [x, 0.625, 0.546], [1, 0, 0], 0.0028);
  cyl(rc, M.rubber, 0.01, 0.008, 0.016, 'x', 0.972, 0.6495, 0.575, 12);

  // =============================================================== BRAKE SERVO VACUUM HOSE
  const vh = part('br_vachose', 'Brake servo vacuum hose', 'brakes',
    'Carries vacuum from the inlet manifold across the back of the engine bay to the brake servo on the driver\'s side. The one-way valve at the servo end holds enough vacuum for a few assisted stops after the engine is switched off.', root,
    { explode: V(-0.1, 0.42, 0.05) });
  {
    // neck stub on the manifold (engine.js) to the open end of the servo's hose (chassis.js), tucked in behind the ribbed chamber
    const m = V(1.313, 0.8145, -0.283), e = V(1.232, 0.805, 0.262);
    hose(vh, M.hose, [m, m.clone().add(V(0, 0, -0.03)), [1.303, 0.8135, -0.33], [1.27, 0.811, -0.341], [1.23, 0.807, -0.328], [1.211, 0.803, -0.28], [1.2105, 0.80, -0.16], [1.2105, 0.80, 0.05], [1.215, 0.801, 0.18], e.clone().add(V(-0.007, -0.0015, -0.03)), e.clone().add(V(0.002, 0, 0.004))], 0.0088, { rseg: 10, step: 0.013 });
    springClamp(vh, m.clone().add(V(0, 0, -0.022)), [0, 0, -1], 0.0088);
    const g = og(vh, e.clone().add(V(0, 0, -0.004)), [0.15, 0, 1]); cyl(g, M.plastic, 0.0112, 0.0112, 0.032, 'y', 0, 0, 0, 16); for (const y of [-0.013, 0.013]) torus(g, M.plastic, 0.0112, 0.0016, 'y', 0, y, 0, 16, 5);
    for (const z of [-0.05, 0.07]) { const c = og(vh, [1.2105, 0.80, z], [0, 0, 1]); ring(c, M.plastic, 0.0088, 0.0112, 0.01, 'y', 0, 0, 0, 14); box(vh, M.plastic, 0.03, 0.005, 0.009, 1.235, 0.80, z); }
  }

  // =============================================================== animation
  let fanW = 0;
  function update(state, dt) {
    const ts = state.timeScale ?? 0.12;
    const target = state.fanOn ? clamp((5 + (state.rpm || 0) * 0.0035) * clamp(ts / 0.12, 0.3, 3), 0, 24) : 0;
    fanW += (target - fanW) * (1 - Math.exp(-dt * (state.fanOn ? 1.6 : 0.6)));
    if (!state.fanOn && fanW < 0.02) fanW = 0;
    fanRot.rotation.x -= fanW * dt;
  }
  return { update };
}

// sickle-shaped, twisted fan blade (fan axis = local x)
function fanBladeGeo(r0, r1, chord, pitch0, pitch1, sweepAng, nu = 12, nv = 6) {
  const pos = [], idx = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu, r = lerp(r0, r1, u), p = lerp(pitch0, pitch1, u);
    const c = chord * (0.8 + 0.45 * u) * (u > 0.85 ? Math.sqrt(Math.max(0.05, 1 - ((u - 0.85) / 0.15) ** 2)) * 0.6 + 0.4 : 1);
    const th0 = sweepAng * u * u;
    for (let j = 0; j <= nv; j++) {
      const w = j / nv - 0.5, ang = th0 + (w * c * Math.cos(p)) / r;
      pos.push(w * c * Math.sin(p) + 0.004 * Math.sin(Math.PI * (w + 0.5)), r * Math.cos(ang), r * Math.sin(ang));
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
