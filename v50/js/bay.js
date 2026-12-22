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
  return {
    tank: P({ color: 0xe9e4d6, metalness: 0, roughness: 0.35, transparent: true, opacity: 0.5, transmission: 0 }),
    coolant: P({ color: 0x2f7fe0, metalness: 0, roughness: 0.12, transparent: true, opacity: 0.72 }),
    washer: P({ color: 0x3a8fe8, metalness: 0, roughness: 0.12, transparent: true, opacity: 0.7 }),
    blade: S({ color: 0x1c1d1f, metalness: 0.05, roughness: 0.55, side: THREE.DoubleSide }),
    filter: S({ color: 0xe6dcb4, metalness: 0, roughness: 0.95, side: THREE.DoubleSide }),
    lead: S({ color: 0x8e9195, metalness: 0.55, roughness: 0.5 }),
    braid: S({ color: 0xffffff, map: braid, metalness: 0.85, roughness: 0.35 }),
    corr: S({ color: 0xffffff, map: corr, metalness: 0, roughness: 0.7 }),
    finsTex: S({ color: 0xffffff, map: fins, metalness: 0.7, roughness: 0.45 }),
    blueCap: S({ color: 0x1f5fc0, metalness: 0.05, roughness: 0.4 }),
    foam: S({ color: 0x1a1a1a, metalness: 0, roughness: 1 }),
    mesh: S({ color: 0x0e0e0e, metalness: 0.2, roughness: 0.7, side: THREE.DoubleSide }),
  };
}

// ================================================================= build
export function buildBay(ctx) {
  const root = ctx.root;
  const L = makeMats();
  const keepFluid = (m) => { m.userData.keep = true; m.renderOrder = -1; m.castShadow = false; return m; };

  // =============================================================== COOLING
  // ---------------------------------------------------------------- radiator
  const RX = 1.90, RY0 = 0.32, RY1 = 0.72, RZ = 0.36, TZ = 0.3875; // TZ: end tank centre line
  const rad = part('cool_radiator', 'Radiator', 'cooling',
    'Cross-flow radiator with an aluminium core and black plastic end tanks. Hot coolant from the thermostat enters the left tank at the top, cools as it crosses the core and leaves from the bottom of the right tank back to the water pump.', root,
    { explode: V(0.55, 0.04, 0), specs: specs({ Type: 'Cross-flow, aluminium core', Tanks: 'Plastic, crimped on', Coolant: 'Volvo coolant mixed 50/50 with water' }) });
  swapUV(box(rad, M.radiator, 0.026, RY1 - RY0, RZ * 2, RX, (RY0 + RY1) / 2, 0).geometry, 2.6, 7.5);
  for (const y of [RY1 + 0.004, RY0 - 0.004]) box(rad, M.steelDark, 0.03, 0.008, RZ * 2 + 0.01, RX, y, 0);
  for (const s of [-1, 1]) {
    const z = s * TZ;
    rbox(rad, M.plastic, 0.046, 0.445, 0.044, 0.01, RX, 0.5225, z);
    box(rad, M.alu, 0.036, 0.448, 0.006, RX, 0.5225, s * (RZ + 0.002));            // crimped header plate
    for (let i = 0; i < 26; i++) box(rad, M.alu, 0.004, 0.008, 0.004, RX + (i % 2 ? 0.019 : -0.019), 0.31 + Math.floor(i / 2) * 0.034, s * (RZ + 0.006)); // crimp tabs
    for (let i = 0; i < 6; i++) box(rad, M.plastic, 0.034, 0.005, 0.006, RX, 0.36 + i * 0.065, z + s * 0.024);   // moulded ribs
    box(rad, M.plastic, 0.006, 0.40, 0.006, RX - 0.024, 0.5225, z + s * 0.008);
    // mounting pegs with rubber grommets, top and bottom
    cyl(rad, M.plastic, 0.007, 0.007, 0.03, 'y', RX, RY0 - 0.035, z, 12);
    cyl(rad, M.rubber, 0.014, 0.012, 0.018, 'y', RX, RY0 - 0.042, z, 14);
    cyl(rad, M.plastic, 0.007, 0.007, 0.025, 'y', RX, 0.757, z, 12);
    cyl(rad, M.rubber, 0.013, 0.013, 0.014, 'y', RX, 0.762, z, 14);
  }
  // upper inlet (left tank, top) and lower outlet (right tank, bottom), both pointing back to the engine
  spigot(rad, M.plastic, [RX - 0.02, 0.67, -TZ], [-1, 0, 0], 0.017, 0.046);
  spigot(rad, M.plastic, [RX - 0.02, 0.36, TZ], [-1, 0, 0], 0.017, 0.046);
  rbox(rad, M.plastic, 0.03, 0.05, 0.04, 0.008, RX - 0.02, 0.67, -TZ);
  rbox(rad, M.plastic, 0.03, 0.05, 0.04, 0.008, RX - 0.02, 0.36, TZ);
  // bleed spigot on top of the right tank and expansion tank feed spigot on its outer face
  spigot(rad, M.plastic, [RX, 0.742, TZ + 0.004], [0, 1, 0], 0.005, 0.024, 0.6);
  spigot(rad, M.plastic, [RX - 0.006, 0.43, TZ + 0.02], [-0.3, 0, 1], 0.0065, 0.03, 0.6);
  // drain plug with wing grip on the left tank, low on its back face
  const dp = og(rad, [RX - 0.022, 0.33, -TZ], [-1, 0, 0]);
  cyl(dp, M.plasticGrey, 0.011, 0.011, 0.012, 'y', 0, 0.006, 0, 16);
  box(dp, M.plasticGrey, 0.006, 0.016, 0.03, 0, 0.018, 0);

  // ---------------------------------------------------------------- A/C condenser with receiver drier
  const CX = 1.946;
  const cond = part('cool_condenser', 'Air conditioning condenser', 'cooling',
    'Sits in front of the radiator and works like a radiator for the air conditioning. Hot refrigerant gas from the compressor gives up its heat here and turns back into a liquid, then passes through the receiver drier on the right-hand side.', root,
    { explode: V(0.85, 0.06, 0), specs: specs({ Refrigerant: 'R134a', 'Drier': 'Integrated receiver drier, renew when the system is opened' }) });
  swapUV(box(cond, M.condenser, 0.016, 0.37, 0.70, CX, 0.52, 0).geometry, 3.2, 8.5);
  for (const s of [-1, 1]) {
    cyl(cond, M.alu, 0.012, 0.012, 0.392, 'y', CX, 0.52, s * 0.362, 16);
    for (const y of [0.318, 0.722]) sph(cond, M.alu, 0.012, CX, y, s * 0.362, 12);
    for (const y of [0.36, 0.68]) { box(cond, M.alu, 0.01, 0.02, 0.026, CX - 0.012, y, s * 0.37); }        // brackets to the radiator
  }
  for (const y of [0.333, 0.707]) box(cond, M.alu, 0.018, 0.005, 0.70, CX, y, 0);
  // receiver drier
  const dz = 0.394;
  cyl(cond, M.alu, 0.021, 0.021, 0.24, 'y', CX + 0.004, 0.53, dz, 20);
  sph(cond, M.alu, 0.021, CX + 0.004, 0.65, dz, 16);
  cyl(cond, M.aluDark, 0.016, 0.016, 0.02, 'y', CX + 0.004, 0.40, dz, 16);
  for (const y of [0.45, 0.6]) { ring(cond, M.steelDark, 0.021, 0.0235, 0.012, 'y', CX + 0.004, y, dz, 20); box(cond, M.steelDark, 0.006, 0.012, 0.03, CX + 0.004, y, dz - 0.02); }
  // inlet block, top right, and outlet block below the drier
  rbox(cond, M.alu, 0.024, 0.026, 0.03, 0.004, CX, 0.665, 0.384);
  rbox(cond, M.alu, 0.024, 0.024, 0.03, 0.004, CX + 0.004, 0.385, dz + 0.012);
  // foam air seals at the sides
  for (const s of [-1, 1]) box(cond, L.foam, 0.03, 0.36, 0.012, CX - 0.022, 0.52, s * 0.345);

  // ---------------------------------------------------------------- cooling fan, shroud and motor
  const FX = 1.84, FY = 0.52, FR = 0.193;
  const fan = part('cool_fan', 'Electric cooling fan and shroud', 'cooling',
    'A large electric fan in a plastic shroud pulls air through the condenser and radiator when the car is slow or stationary. The engine computer sets its speed through a control module on the shroud, and it can keep running for a few minutes after you switch off.', root,
    { explode: V(0.3, 0.05, 0), specs: specs({ Drive: 'Electric, variable speed', Control: 'Fan control module on the shroud' }) });
  const shH = [circlePts(0, 0, FR, 48)];
  for (const sz of [-1, 1]) for (const yy of [0.385, 0.655]) shH.push(rrect(0.08, 0.06, 0.008, sz * 0.29, yy - FY).reverse());
  extrude(fan, M.plastic, shape(rrect(0.704, 0.39, 0.03, 0, 0), shH), 0.005, 'x', FX, FY, 0);
  ring(fan, M.plastic, FR, FR + 0.004, 0.04, 'x', FX - 0.018, FY, 0, 48);
  torus(fan, M.plastic, FR + 0.006, 0.004, 'x', FX - 0.038, FY, 0, 48, 6);
  box(fan, M.plastic, 0.034, 0.004, 0.704, FX + 0.019, 0.715, 0); box(fan, M.plastic, 0.034, 0.004, 0.704, FX + 0.019, 0.325, 0);
  for (const s of [-1, 1]) box(fan, M.plastic, 0.034, 0.39, 0.004, FX + 0.019, FY, s * 0.352);
  for (const sz of [-1, 1]) for (const yy of [0.385, 0.655]) { const f = box(fan, M.rubber, 0.002, 0.064, 0.084, FX - 0.004, yy - 0.002, sz * 0.29); f.rotation.z = -0.12; }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; box(fan, M.plastic, 0.03, 0.006, 0.006, FX - 0.012, FY + Math.cos(a) * (FR + 0.004), Math.sin(a) * (FR + 0.004), a, 0, 0); }
  // motor struts and motor
  for (let i = 0; i < 4; i++) { const st = grp(fan, FX - 0.036, FY, 0); st.rotation.x = Math.PI / 4 + (i * Math.PI) / 2; box(st, M.plastic, 0.008, 0.146, 0.014, 0, 0.12, 0); box(st, M.plastic, 0.02, 0.146, 0.003, 0.006, 0.12, 0); }
  cyl(fan, M.plastic, 0.054, 0.054, 0.012, 'x', FX - 0.036, FY, 0, 28);
  cyl(fan, M.steelDark, 0.046, 0.046, 0.05, 'x', FX - 0.064, FY, 0, 28);
  cyl(fan, M.plastic, 0.043, 0.038, 0.012, 'x', FX - 0.095, FY, 0, 28);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; box(fan, M.steel, 0.032, 0.008, 0.002, FX - 0.064, FY + Math.cos(a) * 0.046, Math.sin(a) * 0.046, a, 0, 0); }
  rbox(fan, M.plastic, 0.02, 0.022, 0.02, 0.004, FX - 0.08, FY - 0.05, 0.02);
  // fan control module, finned heat sink on the lower left of the shroud
  const fcm = grp(fan, FX - 0.016, 0.372, -0.255);
  rbox(fcm, M.plastic, 0.022, 0.06, 0.1, 0.004, 0, 0, 0);
  for (let i = 0; i < 7; i++) box(fcm, M.alu, 0.012, 0.05, 0.003, -0.016, 0, -0.042 + i * 0.014);
  rbox(fcm, M.plastic, 0.02, 0.02, 0.024, 0.004, -0.004, 0.0, -0.062);
  hose(fan, M.wire, [[FX - 0.08, FY - 0.06, 0.02], [FX - 0.07, 0.44, -0.08], [FX - 0.04, 0.40, -0.19], [FX - 0.02, 0.385, -0.21]], 0.0045, { rseg: 6 });
  // spinning blades
  const fanRot = dyn(grp(fan, FX - 0.018, FY, 0));
  cyl(fanRot, M.plastic, 0.058, 0.058, 0.026, 'x', 0, 0, 0, 32);
  cyl(fanRot, M.plasticGrey, 0.03, 0.03, 0.004, 'x', 0.014, 0, 0, 24);
  const bladeGeo = fanBladeGeo(0.056, FR - 0.006, 0.075, 0.62, 0.36, 0.42);
  for (let k = 0; k < 7; k++) { const b = addMesh(fanRot, bladeGeo, L.blade); b.rotation.x = (k / 7) * Math.PI * 2; }
  ring(fanRot, M.plastic, FR - 0.008, FR - 0.004, 0.02, 'x', 0, 0, 0, 48);
  bake(fanRot);

  // ---------------------------------------------------------------- expansion tank and cap
  const ET = { x: 1.762, y: 0.682, z: 0.4925 };
  const et = part('cool_exptank', 'Coolant expansion tank', 'cooling',
    'Translucent header tank that gives the coolant room to expand as it heats up and lets air bubbles escape from the system. Check the level with the engine cold; it should sit between the MIN and MAX marks.', root,
    { explode: V(0.2, 0.35, 0.3) });
  const etProf = roundPoly([[-0.052, 0.082], [0.052, 0.082], [0.052, -0.022], [0.034, -0.072], [-0.034, -0.072], [-0.052, -0.022]], 0.016);
  extrude(et, L.tank, shape(etProf), 0.106, 'z', ET.x, ET.y, ET.z, 0.008, 0, 0, 0, 6);
  const lvl = 0.035; // coolant level above tank centre
  const flProf = roundPoly([[-0.049, lvl], [0.049, lvl], [0.049, -0.022], [0.032, -0.069], [-0.032, -0.069], [-0.049, -0.022]], 0.012);
  keepFluid(extrude(et, L.coolant, shape(flProf), 0.11, 'z', ET.x, ET.y, ET.z, 0.0, 0, 0, 0, 4));
  for (const y of [0.012, 0.05]) box(et, M.plasticGrey, 0.003, 0.003, 0.034, ET.x + 0.061, ET.y + y, ET.z - 0.02);   // MIN and MAX marks
  cyl(et, L.tank, 0.021, 0.021, 0.02, 'y', ET.x + 0.012, ET.y + 0.098, ET.z, 22);
  torus(et, L.tank, 0.021, 0.0025, 'y', ET.x + 0.012, ET.y + 0.103, ET.z, 22, 6);
  rbox(et, L.tank, 0.034, 0.018, 0.016, 0.004, ET.x - 0.03, ET.y + 0.07, ET.z + 0.066);       // mounting lug
  bolt(et, M.steelDark, 0.004, 0.006, 'z', ET.x - 0.03, ET.y + 0.07, ET.z + 0.076);
  cyl(et, M.plastic, 0.006, 0.006, 0.022, 'y', ET.x - 0.01, ET.y - 0.086, ET.z - 0.025, 10);    // peg into rubber grommet
  cyl(et, M.rubber, 0.011, 0.011, 0.01, 'y', ET.x - 0.01, ET.y - 0.095, ET.z - 0.025, 12);
  spigot(et, L.tank, [ET.x + 0.004, ET.y - 0.078, ET.z + 0.01], [0, -1, 0], 0.0075, 0.026);    // outlet to the pump suction side
  spigot(et, L.tank, [ET.x + 0.056, ET.y + 0.062, ET.z - 0.03], [1, 0, 0], 0.005, 0.02, 0.6); // bleed inlet from the radiator
  // level sensor at the bottom
  cyl(et, M.plastic, 0.011, 0.011, 0.02, 'x', ET.x - 0.055, ET.y - 0.04, ET.z + 0.02, 14);
  plug(et, [ET.x - 0.066, ET.y - 0.04, ET.z + 0.02], [-1, 0, 0], 0.016, 0.016, 0.016);
  const ecap = part('cool_expcap', 'Expansion tank pressure cap', 'cooling',
    'Screw cap with a pressure valve that lets the cooling system run at about 1.5 bar, which raises the boiling point. Never open it when the engine is hot.', root,
    { explode: V(0.2, 0.55, 0.3) });
  const cx0 = ET.x + 0.012, cy0 = ET.y + 0.108;
  cyl(ecap, M.plastic, 0.027, 0.027, 0.02, 'y', cx0, cy0 + 0.01, ET.z, 28);
  cyl(ecap, M.plastic, 0.024, 0.027, 0.006, 'y', cx0, cy0 + 0.023, ET.z, 28);
  for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; box(ecap, M.plastic, 0.004, 0.018, 0.004, cx0 + Math.cos(a) * 0.027, cy0 + 0.01, ET.z + Math.sin(a) * 0.027, 0, -a, 0); }
  box(ecap, M.plasticGrey, 0.03, 0.004, 0.008, cx0, cy0 + 0.027, ET.z);

  // ---------------------------------------------------------------- upper radiator hose
  const uh = part('cool_upperhose', 'Upper radiator hose', 'cooling',
    'Carries hot coolant from the thermostat housing to the top of the radiator. With the engine warm it should feel hot and firm; a soft, swollen or cracked hose should be renewed.', root,
    { explode: V(0.25, 0.25, -0.12) });
  const uhCtrl = [[1.51, 0.70, -0.198], [1.51, 0.70, -0.228], [1.518, 0.702, -0.252], [1.55, 0.707, -0.272], [1.62, 0.712, -0.288], [1.70, 0.71, -0.30], [1.758, 0.70, -0.322], [1.792, 0.683, -0.364], [1.818, 0.67, -0.3865], [1.854, 0.67, -TZ]];
  hose(uh, M.hose, uhCtrl, 0.0215, { rseg: 14 });
  springClamp(uh, [1.51, 0.70, -0.214], [0, 0, -1], 0.0215, 0.4);
  springClamp(uh, [1.843, 0.67, -TZ], [1, 0, 0], 0.0215, 1.2);

  // ---------------------------------------------------------------- lower radiator hose with water pump inlet pipe
  const lh = part('cool_lowerhose', 'Lower radiator hose', 'cooling',
    'Returns cooled coolant from the bottom of the radiator to the water pump inlet on the front of the block. It runs over the air conditioning compressor, so check it for chafing there.', root,
    { explode: V(0.25, -0.1, 0.18) });
  spigot(lh, M.alu, [1.486, 0.46, 0.36], [1, 0, 0], 0.0165, 0.05);
  rbox(lh, M.alu, 0.012, 0.05, 0.05, 0.004, 1.49, 0.46, 0.36);
  for (const [y, z] of [[0.485, 0.335], [0.435, 0.385]]) bolt(lh, M.steelDark, 0.004, 0.006, 'x', 1.497, y, z);
  const lhCtrl = [[1.502, 0.46, 0.36], [1.53, 0.462, 0.36], [1.585, 0.466, 0.361], [1.64, 0.458, 0.364], [1.69, 0.437, 0.37], [1.74, 0.40, 0.377], [1.785, 0.37, 0.384], [1.818, 0.36, TZ], [1.854, 0.36, TZ]];
  hose(lh, M.hose, lhCtrl, 0.0215, { rseg: 14 });
  springClamp(lh, [1.512, 0.46, 0.36], [1, 0, 0], 0.0215, 0.5);
  springClamp(lh, [1.843, 0.36, TZ], [1, 0, 0], 0.0215, 0.9);

  // ---------------------------------------------------------------- expansion tank hoses
  const eh = part('cool_exphoses', 'Expansion tank hoses', 'cooling',
    'The thin bleed hose lets air and steam escape from the top of the radiator into the expansion tank, and the lower hose feeds coolant back into the circuit on the water pump side.', root,
    { explode: V(0.3, 0.2, 0.25) });
  const tOut = [ET.x + 0.004, ET.y - 0.1, ET.z + 0.01];
  const rFeed = [RX - 0.006 - 0.3 * 0.029, 0.43, TZ + 0.02 + 0.029];
  hose(eh, M.hose, [[tOut[0], tOut[1] + 0.014, tOut[2]], tOut, [1.77, 0.55, 0.50], [1.80, 0.50, 0.48], [1.845, 0.45, 0.452], rFeed], 0.0095, { rseg: 10 });
  springClamp(eh, [tOut[0], tOut[1] + 0.004, tOut[2]], [0, 1, 0], 0.0095);
  hose(eh, M.hose, [[RX, 0.762, TZ + 0.004], [RX, 0.776, TZ + 0.006], [1.875, 0.79, 0.43], [1.845, 0.77, 0.455], [ET.x + 0.07, ET.y + 0.062, ET.z - 0.03], [ET.x + 0.064, ET.y + 0.062, ET.z - 0.03]], 0.0065, { rseg: 8 });
  for (const [p, d] of [[[RX, 0.76, TZ + 0.004], [0, 1, 0]], [[ET.x + 0.07, ET.y + 0.062, ET.z - 0.03], [1, 0, 0]]]) wormClamp(eh, p, d, 0.0065, 0.3, 0.006);

  // ---------------------------------------------------------------- heater hoses (thermostat end of the head to the heater matrix pipes at the bulkhead)
  const hh = part('cool_heaterhoses', 'Heater hoses', 'cooling',
    'Two hoses carry hot coolant from the gearbox end of the cylinder head back to the heater matrix behind the bulkhead and return it to the engine. The cabin heater only gets hot once the engine has warmed up.', root,
    { explode: V(-0.25, 0.3, -0.1) });
  rbox(hh, M.alu, 0.1, 0.075, 0.018, 0.008, 1.38, 0.68, -0.164);
  for (const [x, y] of [[1.34, 0.655], [1.42, 0.705], [1.42, 0.655]]) bolt(hh, M.steelDark, 0.004, 0.006, 'z', x, y, -0.176);
  const hp = [[1.35, 0.702], [1.41, 0.66]];
  for (const [x, y] of hp) spigot(hh, M.alu, [x, y, -0.172], [0, 0, -1], 0.0095, 0.034);
  hose(hh, M.hose, [[1.35, 0.702, -0.19], [1.35, 0.702, -0.205], [1.33, 0.70, -0.214], [1.25, 0.698, -0.214], [1.10, 0.694, -0.212], [1.00, 0.69, -0.208], [0.962, 0.688, -0.205]], 0.0125, { rseg: 12 });
  hose(hh, M.hose, [[1.41, 0.66, -0.19], [1.41, 0.66, -0.21], [1.385, 0.653, -0.232], [1.30, 0.648, -0.236], [1.12, 0.646, -0.236], [1.00, 0.645, -0.233], [0.962, 0.645, -0.23]], 0.0125, { rseg: 12 });
  for (const [x, y] of hp) springClamp(hh, [x, y, -0.198], [0, 0, -1], 0.0125);
  for (const [y, z] of [[0.688, -0.205], [0.645, -0.23]]) {
    spigot(hh, M.alu, [0.925, y, z], [1, 0, 0], 0.0095, 0.05);
    springClamp(hh, [0.968, y, z], [1, 0, 0], 0.0125);
  }
  rbox(hh, L.foam, 0.012, 0.09, 0.07, 0.01, 0.928, 0.667, -0.218);
  tie(hh, [1.18, 0.671, -0.225], [-1, 0, 0], 0.026);

  // ---------------------------------------------------------------- air conditioning pipes
  const ac = part('cool_acpipes', 'Air conditioning pipes', 'cooling',
    'Aluminium refrigerant lines with short rubber sections to soak up engine movement. The thin high-pressure line takes hot gas from the compressor to the condenser, the liquid line runs from the drier to the expansion valve on the bulkhead, and the fat suction line brings cold gas back to the compressor.', root,
    { explode: V(0.15, 0.25, 0.32) });
  // pipe plates on the compressor ports (ports from engine.js at x 1.57 / 1.63, top y 0.415, z 0.372)
  for (const x of [1.57, 1.63]) { rbox(ac, M.alu, 0.03, 0.016, 0.03, 0.004, x, 0.423, 0.372); bolt(ac, M.steelDark, 0.004, 0.006, 'y', x + (x < 1.6 ? -0.009 : 0.009), 0.434, 0.384); }
  const dPath = fillet([[1.63, 0.428, 0.372], [1.63, 0.436, 0.372], [1.665, 0.436, 0.392], [1.70, 0.44, 0.435], [1.727, 0.452, 0.447], [1.729, 0.578, 0.447], [1.81, 0.588, 0.447], [1.88, 0.628, 0.446], [1.932, 0.69, 0.445], [CX, 0.69, 0.445], [CX, 0.69, 0.40]], [0.008, 0.02, 0.025, 0.02, 0.025, 0.03, 0.03, 0.03, 0.02], 0.006);
  const sPath = fillet([[1.57, 0.428, 0.372], [1.57, 0.434, 0.372], [1.60, 0.426, 0.40], [1.655, 0.424, 0.425], [1.69, 0.424, 0.47], [1.692, 0.43, 0.528], [1.60, 0.446, 0.528], [1.30, 0.48, 0.528], [1.10, 0.53, 0.528], [1.01, 0.66, 0.528], [0.995, 0.72, 0.528], [0.952, 0.72, 0.528]], [0.008, 0.03, 0.03, 0.03, 0.04, 0.05, 0.08, 0.06, 0.04, 0.03], 0.008);
  const lPath = fillet([[CX + 0.004, 0.385, 0.42], [CX + 0.004, 0.385, 0.462], [1.86, 0.39, 0.466], [1.76, 0.392, 0.492], [1.69, 0.395, 0.505], [1.40, 0.425, 0.505], [1.10, 0.47, 0.505], [1.012, 0.64, 0.505], [1.0, 0.70, 0.505], [0.952, 0.70, 0.505]], [0.02, 0.04, 0.05, 0.06, 0.08, 0.06, 0.04, 0.03], 0.008);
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
    if (rubber0 == null) { sweep(ac, M.alu, path, { r, rseg: 10 }); return; }
    sweep(ac, M.alu, cut(path, 0, rubber0), { r, rseg: 10 });
    sweep(ac, M.rubber, cut(path, rubber0, rubber1), { r: r + 0.0045, rseg: 12 });
    sweep(ac, M.alu, cut(path, rubber1, Ltot), { r, rseg: 10 });
    for (const a of [rubber0, rubber1]) { const [p, d] = pointAt(path, a - 0.008); const f = og(ac, p, d); cyl(f, M.steel, r + 0.0062, r + 0.0062, 0.018, 'y', 0, 0.008, 0, 14); }
  };
  acLine(dPath, 0.0062, 0.05, 0.17);
  acLine(sPath, 0.0085, 0.05, 0.2);
  acLine(lPath, 0.0048);
  // service valves with caps: low side on the suction line, high side on the liquid line
  for (const [path, a, cap] of [[sPath, 0.36, M.blue], [lPath, 0.5, M.red]]) {
    const [p] = pointAt(path, a);
    cyl(ac, M.alu, 0.0065, 0.0065, 0.022, 'y', p.x, p.y + 0.012, p.z, 10);
    cyl(ac, cap, 0.0085, 0.0085, 0.014, 'y', p.x, p.y + 0.028, p.z, 12);
  }
  // pressure switch on the high pressure line
  { const [p] = pointAt(dPath, 0.36); cyl(ac, M.alu, 0.007, 0.007, 0.02, 'z', p.x, p.y, p.z - 0.014, 10); rbox(ac, M.plastic, 0.016, 0.016, 0.018, 0.003, p.x, p.y, p.z - 0.03); }
  // P-clips holding the two long lines to the inner wing
  for (const x of [1.55, 1.25]) {
    const ys = sPath.find((q) => q.x < x + 0.004 && q.x > x - 0.03) || V(x, 0.46, 0.528), yl = lPath.find((q) => q.x < x + 0.004 && q.x > x - 0.03) || V(x, 0.43, 0.505);
    box(ac, M.plastic, 0.016, Math.abs(ys.y - yl.y) + 0.02, 0.05, x, (ys.y + yl.y) / 2, 0.53);
    bolt(ac, M.steelDark, 0.004, 0.006, 'z', x, (ys.y + yl.y) / 2, 0.556);
  }
  // expansion valve block on the bulkhead
  rbox(ac, M.alu, 0.03, 0.05, 0.05, 0.004, 0.938, 0.71, 0.516);
  rbox(ac, L.foam, 0.01, 0.08, 0.08, 0.006, 0.922, 0.71, 0.516);
  for (const [y, z] of [[0.735, 0.499], [0.685, 0.533]]) bolt(ac, M.steelDark, 0.004, 0.006, 'x', 0.955, y, z);

  // =============================================================== ELECTRICAL
  // ---------------------------------------------------------------- battery
  const BAT = { x0: 1.525, x1: 1.755, y0: 0.555, y1: 0.725, z0: -0.545, z1: -0.37 };
  const bx = (BAT.x0 + BAT.x1) / 2, bz = (BAT.z0 + BAT.z1) / 2, bw = BAT.x1 - BAT.x0, bd = BAT.z1 - BAT.z0;
  const TP = { pos: [1.556, -0.392], neg: [1.724, -0.392] };
  const bat = part('el_battery', 'Battery', 'electrical',
    '12 volt lead-acid starter battery in the front left corner of the bay. It powers the starter and everything electrical with the engine off, and the alternator recharges it while you drive. Disconnect the negative terminal first and reconnect it last.', root,
    { explode: V(0.05, 0.5, -0.25), specs: specs({ Voltage: '12 V', 'Resting voltage': 'about 12.6 V when fully charged', Location: 'Front left of the engine bay' }) });
  rbox(bat, M.battery, bw, 0.152, bd, 0.006, bx, BAT.y0 + 0.076, bz);
  box(bat, M.battery, bw + 0.008, 0.012, bd + 0.008, bx, BAT.y0 + 0.008, bz);
  rbox(bat, M.plastic, bw + 0.004, 0.02, bd + 0.004, 0.005, bx, BAT.y1 - 0.01, bz);
  rbox(bat, M.plastic, bw - 0.07, 0.006, bd - 0.06, 0.003, bx, BAT.y1 + 0.002, bz - 0.016);
  for (let i = 0; i < 6; i++) cyl(bat, M.plasticGrey, 0.008, 0.008, 0.003, 'y', bx - 0.075 + i * 0.03, BAT.y1 + 0.006, bz - 0.016, 12);
  box(bat, M.plasticGrey, 0.16, 0.004, 0.012, bx, BAT.y1 + 0.006, bz - 0.058);       // vent strip
  box(bat, M.plastic, 0.12, 0.008, 0.016, bx, BAT.y1 + 0.004, BAT.z0 + 0.014);       // folding handle
  for (const s of [-1, 1]) box(bat, M.plastic, 0.008, 0.012, 0.016, bx + s * 0.06, BAT.y1 - 0.002, BAT.z0 + 0.014);
  for (const [k, [x, z]] of Object.entries(TP)) {
    lathe(bat, L.lead, [[0, 0], [0.0098, 0], [0.0086, 0.02], [0, 0.02]], 'y', x, BAT.y1, z, 16);
    // moulded + and - marks
    box(bat, M.plasticGrey, 0.014, 0.0015, 0.003, x + (k === 'pos' ? 0.026 : -0.026), BAT.y1 + 0.001, z + 0.02);
    if (k === 'pos') box(bat, M.plasticGrey, 0.003, 0.0015, 0.014, x + 0.026, BAT.y1 + 0.001, z + 0.02);
  }
  // ---------------------------------------------------------------- tray, clamp and brackets
  const tray = part('el_battray', 'Battery tray and clamp', 'electrical',
    'Plastic tray that the battery sits in, bolted to brackets on the inner wing. A clamp bar presses on the ledge at the foot of the battery case so it cannot move; a loose battery can crack or short out.', root,
    { explode: V(0.05, 0.25, -0.32) });
  rbox(tray, M.plastic, bw + 0.02, 0.018, bd + 0.02, 0.004, bx, BAT.y0 - 0.009, bz);
  for (const s of [-1, 1]) { box(tray, M.plastic, bw + 0.02, 0.022, 0.004, bx, BAT.y0 + 0.002, bz + s * (bd / 2 + 0.008)); box(tray, M.plastic, 0.004, 0.022, bd + 0.02, bx + s * (bw / 2 + 0.008), BAT.y0 + 0.002, bz); }
  box(tray, M.steelDark, 0.016, 0.01, 0.13, BAT.x1 + 0.006, BAT.y0 + 0.019, bz);
  bolt(tray, M.steel, 0.005, 0.01, 'y', BAT.x1 + 0.006, BAT.y0 + 0.028, bz);
  for (const x of [BAT.x0 + 0.02, BAT.x1 - 0.02]) {
    box(tray, M.steelDark, 0.03, 0.12, 0.004, x, BAT.y0 - 0.075, BAT.z0 - 0.013);
    box(tray, M.steelDark, 0.03, 0.004, 0.03, x, BAT.y0 - 0.017, BAT.z0 - 0.0);
    for (const y of [0.47, 0.5]) bolt(tray, M.steel, 0.004, 0.006, 'z', x, y, BAT.z0 - 0.017);
  }
  // earth point plate hanging under the front of the tray
  box(tray, M.zinc, 0.004, 0.06, 0.04, BAT.x1 + 0.012, BAT.y0 - 0.045, BAT.z0 + 0.02);
  bolt(tray, M.steel, 0.004, 0.008, 'x', BAT.x1 + 0.016, BAT.y0 - 0.055, BAT.z0 + 0.02);

  // ---------------------------------------------------------------- battery cables
  const cab = part('el_batcables', 'Battery cables', 'electrical',
    'Heavy cables from the battery. The positive lead goes to the main fuse block, which feeds the starter motor and the car\'s circuits, and the negative lead earths the battery to the body. Corroded or loose terminals are a common cause of slow cranking.', root,
    { explode: V(0.02, 0.36, -0.3) });
  // positive clamp, red flip cover and lead to the fuse box main stud
  const [px, pz] = TP.pos, [nx, nz] = TP.neg;
  ring(cab, L.lead, 0.0098, 0.0145, 0.014, 'y', px, BAT.y1 + 0.012, pz, 16);
  rbox(cab, M.red, 0.05, 0.03, 0.04, 0.008, px - 0.004, BAT.y1 + 0.02, pz - 0.002);
  hose(cab, M.red, [[px - 0.012, BAT.y1 + 0.02, pz - 0.004], [px - 0.032, BAT.y1 + 0.022, pz - 0.012], [1.519, 0.738, -0.43], [1.515, 0.712, -0.444], [1.516, 0.70, -0.445]], 0.0075, { rseg: 10 });
  // negative clamp with bolt and lead down to the earth point
  ring(cab, L.lead, 0.0098, 0.0145, 0.014, 'y', nx, BAT.y1 + 0.012, nz, 16);
  box(cab, L.lead, 0.03, 0.01, 0.016, nx + 0.02, BAT.y1 + 0.012, nz);
  bolt(cab, M.steel, 0.004, 0.012, 'z', nx, BAT.y1 + 0.012, nz + 0.016);
  hose(cab, M.wire, [[nx + 0.03, BAT.y1 + 0.012, nz], [BAT.x1 + 0.012, BAT.y1 + 0.006, nz - 0.004], [BAT.x1 + 0.02, BAT.y1 - 0.05, nz - 0.02], [BAT.x1 + 0.024, 0.58, -0.47], [BAT.x1 + 0.02, BAT.y0 - 0.052, BAT.z0 + 0.02]], 0.0068, { rseg: 10 });
  box(cab, L.lead, 0.006, 0.02, 0.018, BAT.x1 + 0.016, BAT.y0 - 0.05, BAT.z0 + 0.02);
  // battery positive to starter, continuing the red lead that leaves the starter (engine.js ends it at 1.35,0.56,-0.38)
  hose(cab, M.red, [[1.33, 0.536, -0.36], [1.35, 0.56, -0.38], [1.372, 0.582, -0.402], [1.41, 0.588, -0.43], [1.446, 0.59, -0.448], [1.466, 0.598, -0.452], [1.47, 0.612, -0.452]], 0.0055, { rseg: 8 });
  // electro-hydraulic steering pump feed
  hose(cab, M.red, [[1.50, 0.605, -0.49], [1.505, 0.58, -0.495], [1.56, 0.53, -0.47], [1.62, 0.51, -0.455], [1.65, 0.506, -0.45]], 0.005, { rseg: 8 });

  // ---------------------------------------------------------------- fuse and relay box with removable lid
  const FB = { x: 1.474, y0: 0.60, y1: 0.745, z: -0.45, w: 0.088, d: 0.11 };
  const fb = part('el_fusebox', 'Engine bay fuse and relay box', 'electrical',
    'Holds the main fuses and the relays for things like the cooling fan, starter, fuel pump and engine management. The battery positive cable lands here first, so the big main fuses protect the wiring from the battery.', root,
    { explode: V(-0.05, 0.35, -0.42) });
  rbox(fb, M.plastic, FB.w, FB.y1 - FB.y0, FB.d, 0.008, FB.x, (FB.y0 + FB.y1) / 2, FB.z);
  rbox(fb, M.plastic, FB.w + 0.004, 0.01, FB.d + 0.004, 0.003, FB.x, FB.y1 - 0.006, FB.z);
  // relays, maxi fuses and blade fuses under the lid
  const fcol = [M.red, M.blue, M.yellow, M.green, M.orange, M.plasticLight];
  for (let i = 0; i < 4; i++) rbox(fb, i % 2 ? M.plasticGrey : M.plastic, 0.024, 0.024, 0.024, 0.002, FB.x - 0.026 + (i % 2) * 0.028, FB.y1 + 0.012, FB.z - 0.036 + Math.floor(i / 2) * 0.028);
  for (let i = 0; i < 3; i++) box(fb, fcol[i * 2 % 6], 0.018, 0.012, 0.007, FB.x + 0.026, FB.y1 + 0.006, FB.z - 0.04 + i * 0.012);
  for (let i = 0; i < 12; i++) box(fb, fcol[(i * 7) % 6], 0.009, 0.01, 0.003, FB.x - 0.03 + (i % 6) * 0.012, FB.y1 + 0.005, FB.z + 0.026 + Math.floor(i / 6) * 0.016);
  // main stud with red cap on the front face, cable glands, side latches, mounting strap
  cyl(fb, M.red, 0.011, 0.011, 0.012, 'x', FB.x + FB.w / 2 + 0.004, 0.70, -0.445, 14);
  for (const [p, d] of [[[FB.x - FB.w / 2, 0.70, -0.452], [-1, 0, 0]], [[FB.x, FB.y0, -0.452], [0, -1, 0]], [[FB.x - 0.02, 0.655, FB.z - FB.d / 2], [0, 0, -1]], [[FB.x + FB.w / 2, 0.63, -0.485], [1, 0, 0]]]) { const g = og(fb, p, d); cyl(g, M.rubber, 0.014, 0.011, 0.014, 'y', 0, 0.004, 0, 14); }
  for (const s of [-1, 1]) box(fb, M.plasticGrey, 0.022, 0.02, 0.005, FB.x, FB.y1 - 0.004, FB.z + s * (FB.d / 2 + 0.003));
  box(fb, M.steelDark, 0.03, 0.02, 0.05, FB.x - 0.01, 0.625, FB.z - FB.d / 2 - 0.025);
  bolt(fb, M.steel, 0.004, 0.006, 'z', FB.x - 0.01, 0.625, -0.552);
  const fl = part('el_fuselid', 'Fuse box lid', 'electrical',
    'Clip-on cover that keeps water and dirt off the fuses and relays. The inside of the lid usually shows which fuse is which.', root,
    { explode: V(-0.05, 0.62, -0.42) });
  rbox(fl, M.plastic, FB.w + 0.006, 0.032, FB.d + 0.006, 0.009, FB.x, FB.y1 + 0.016, FB.z);
  for (let i = 0; i < 3; i++) box(fl, M.plastic, FB.w - 0.02, 0.004, 0.006, FB.x, FB.y1 + 0.033, FB.z - 0.03 + i * 0.03);
  for (const s of [-1, 1]) box(fl, M.plasticGrey, 0.016, 0.028, 0.006, FB.x, FB.y1 + 0.006, FB.z + s * (FB.d / 2 + 0.006));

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
      rbox(ecm, M.plastic, 0.03, h, 0.034, 0.003, 1.779, y, EC.z0 - 0.015); rbox(ecm, M.plasticGrey, 0.012, h * 0.72, 0.03, 0.003, 1.7965, y, EC.z0 - 0.017);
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
    'The main loom runs in black corrugated conduit, clipped to the body. Branches feed the engine computer, the fuse box, the alternator, the cooling fan, the lights and horns at the front, and go through the bulkhead into the cabin.', root,
    { explode: V(0, 0.3, -0.42) });
  const run = (ctrl, r, ties = []) => { hose(har, L.corr, ctrl, r, { rseg: 8, uScale: 1 / 0.007, step: 0.01 }); };
  // engine loom (engine.js ends it at 1.42,0.85,-0.38) down into the back of the fuse box
  run([[1.44, 0.835, -0.34], [1.42, 0.85, -0.38], [1.408, 0.845, -0.41], [1.413, 0.805, -0.43], [1.414, 0.74, -0.448], [1.418, 0.708, -0.452], [1.43, 0.70, -0.452]], 0.0085);
  // branch to the engine computer's two connectors
  run([[1.477, 0.804, -0.226], [1.45, 0.81, -0.238], [1.38, 0.822, -0.252], [1.31, 0.822, -0.262], [1.285, 0.812, -0.27], [1.276, 0.8, -0.27]], 0.007);
  run([[1.32, 0.822, -0.262], [1.25, 0.826, -0.27], [1.19, 0.818, -0.272], [1.172, 0.805, -0.27], [1.17, 0.80, -0.27]], 0.0065);
  // alternator lead from the right end of the engine loom
  run([[1.488, 0.79, 0.39], [1.49, 0.79, 0.402], [1.502, 0.765, 0.404], [1.528, 0.705, 0.375], [1.545, 0.655, 0.348], [1.55, 0.638, 0.342]], 0.005);
  // front branch: fuse box front, under the battery tray, to the fan module, horns and headlamp
  const frontRun = [[1.518, 0.63, -0.485], [1.53, 0.60, -0.512], [1.56, 0.528, -0.532], [1.66, 0.52, -0.535], [1.76, 0.522, -0.533], [1.80, 0.53, -0.52]];
  run(frontRun, 0.0085);
  run([[1.80, 0.53, -0.52], [1.81, 0.48, -0.44], [1.818, 0.42, -0.36], [1.822, 0.385, -0.33], [FX - 0.014, 0.372, -0.317]], 0.0055);
  run([[1.80, 0.53, -0.52], [1.86, 0.57, -0.545], [1.92, 0.62, -0.57], [1.945, 0.64, -0.58]], 0.006);
  plug(har, [1.945, 0.64, -0.58], [1, 0.2, -0.2], 0.03, 0.02, 0.02);
  run([[1.80, 0.53, -0.52], [1.84, 0.44, -0.45], [1.9, 0.33, -0.38], [1.955, 0.29, -0.33], [1.975, 0.285, -0.30]], 0.0045);
  // cabin branch along the inner wing to the bulkhead grommet
  run([[FB.x - 0.02, 0.655, FB.z - FB.d / 2 - 0.004], [FB.x - 0.03, 0.655, -0.525], [1.36, 0.635, -0.53], [1.10, 0.64, -0.53], [0.99, 0.7, -0.525], [0.955, 0.775, -0.505], [0.93, 0.785, -0.5]], 0.009);
  cyl(har, M.rubber, 0.02, 0.016, 0.02, 'x', 0.926, 0.785, -0.5, 16);
  for (const p of [[1.62, 0.522, -0.535], [1.74, 0.524, -0.534], [1.25, 0.638, -0.53], [1.05, 0.66, -0.528]]) tie(har, p, [p[0] < 1.4 ? -1 : 1, 0, 0], 0.0095, true);

  // ---------------------------------------------------------------- horns
  const hn = part('el_horns', 'Horns', 'electrical',
    'A pair of disc horns, one high and one low note, behind the front bumper. They are worked through a relay in the engine bay fuse box.', root,
    { explode: V(0.35, -0.12, 0) });
  for (const [z, r] of [[-0.24, 0.038], [-0.33, 0.034]]) {
    const g = og(hn, [1.985, 0.285, z], [0.6, -0.8, 0]);
    cyl(g, M.steelDark, r, r, 0.024, 'y', 0, 0, 0, 24);
    cyl(g, M.plastic, r * 0.92, r * 0.85, 0.01, 'y', 0, 0.016, 0, 24);
    torus(g, M.plastic, r * 0.55, 0.005, 'y', 0, 0.022, 0, 20, 6);
    cyl(g, M.steel, 0.008, 0.008, 0.012, 'y', 0, -0.016, 0, 8);
    box(g, M.steelDark, 0.016, 0.004, 0.07, 0, -0.024, -0.03);
    rbox(g, M.plastic, 0.012, 0.01, 0.014, 0.002, r, -0.004, 0);
  }
  box(hn, M.steelDark, 0.05, 0.004, 0.14, 1.98, 0.275, -0.285);
  hose(hn, M.wire, [[1.975, 0.285, -0.30], [1.99, 0.30, -0.265], [2.0, 0.287, -0.24]], 0.003, { rseg: 6 });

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
    const s0 = -0.021, s1 = 0.058, Lh = s1 - s0, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const rFn = (t, s) => {
      const inB = sm(0.018, 0.0215, s) * (1 - sm(Lh - 0.0215, Lh - 0.018, s));
      return 1 + inB * (0.05 + 0.17 * Math.pow(0.5 - 0.5 * Math.cos(((s - 0.0195) / 0.0098) * Math.PI * 2), 1.3));
    };
    const pts = []; for (let i = 0; i <= 46; i++) pts.push(tbAt(s0 + (Lh * i) / 46));
    sweep(ih, M.rubber, pts, { r: 0.0452, rFn, rseg: 28 });
    for (const s of [s0, s1]) { const g = og(ih, tbAt(s), TBD); ring(g, M.rubber, 0.0415, 0.0452, 0.001, 'y', 0, 0, 0, 28); }
    for (const [s, roll] of [[-0.0125, 0], [0.0495, 0]]) {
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
  const EX0 = V(1.175, 0.282, 0.12);       // catalyst outlet flange, pipe heads down
  const ER = 0.025;                        // pipe radius
  // ---------------------------------------------------------------- front pipe with the flange to the catalyst
  const fp = part('exh_frontpipe', 'Exhaust front pipe', 'exhaust',
    'Short down pipe bolted to the outlet of the catalytic converter. It drops under the engine and turns back towards the tunnel, and its flange uses a gasket and two studs.', root,
    { explode: V(0, -0.22, 0) });
  {
    // two-bolt flange pair: catalyst side ring is in engine.js, this adds its ears plus the pipe flange and gasket
    const ears = (y, t, mat) => {
      const hull = [];
      for (let i = 0; i <= 16; i++) { const a = -Math.PI / 2 + (i / 16) * Math.PI; hull.push([0.044 + Math.cos(a) * 0.013, Math.sin(a) * 0.013]); }
      for (let i = 0; i <= 12; i++) { const a = 0.55 + (i / 12) * (Math.PI - 1.1); hull.push([Math.cos(a) * 0.036, Math.sin(a) * 0.036]); }
      for (let i = 0; i <= 16; i++) { const a = Math.PI / 2 + (i / 16) * Math.PI; hull.push([-0.044 + Math.cos(a) * 0.013, Math.sin(a) * 0.013]); }
      for (let i = 0; i <= 12; i++) { const a = Math.PI + 0.55 + (i / 12) * (Math.PI - 1.1); hull.push([Math.cos(a) * 0.036, Math.sin(a) * 0.036]); }
      const m = extrude(fp, mat, shape(hull, [circlePts(0, 0, 0.0255, 24)]), t, 'y', EX0.x, y, EX0.z);
      m.rotation.y = Math.PI / 2;   // ears along z
      return m;
    };
    ears(0.2805, 0.009, M.exhaustHot);
    ring(fp, M.steelDark, 0.026, 0.036, 0.003, 'y', EX0.x, 0.2745, EX0.z, 24);
    ears(0.2675, 0.01, M.exhaustHot);
    for (const s of [-1, 1]) {
      const z = EX0.z + s * 0.044;
      cyl(fp, M.steel, 0.004, 0.004, 0.072, 'y', EX0.x, 0.265, z, 8);
      cyl(fp, M.steelDark, 0.0085, 0.0085, 0.0015, 'y', EX0.x, 0.2615, z, 12);
      addMesh(fp, coilSpring(0.0072, 0.0012, 0.022, 4), M.steel, EX0.x, 0.2385, z);
      cyl(fp, M.steelDark, 0.0085, 0.0085, 0.0015, 'y', EX0.x, 0.2378, z, 12);
      cyl(fp, M.steelDark, 0.0075, 0.0075, 0.006, 'y', EX0.x, 0.2335, z, 6);
    }
  }
  const fpPath = fillet([[EX0.x, 0.268, EX0.z], [EX0.x, 0.206, EX0.z + 0.004], [1.06, 0.193, 0.092], [0.975, 0.19, 0.056]], [0.055, 0.2], 0.006);
  sweep(fp, M.exhaustHot, fpPath, { r: ER, rseg: 16 });
  ring(fp, M.exhaustHot, ER - 0.002, ER + 0.004, 0.01, 'x', 0.975, 0.19, 0.056, 20);
  // ---------------------------------------------------------------- flexible joint
  const fx = part('exh_flex', 'Exhaust flexible joint', 'exhaust',
    'Braided stainless bellows that lets the engine rock on its mounts without cracking the rest of the exhaust. A blowing flex joint sounds like a ticking or rasping blow under the front of the car.', root,
    { explode: V(0, -0.3, 0.02) });
  const FXa = V(0.972, 0.19, 0.056), FXb = V(0.80, 0.19, 0.036);
  {
    const d = FXb.clone().sub(FXa), len = d.length();
    const g = og(fx, FXa, d);
    cyl(g, L.braid, 0.031, 0.031, len - 0.05, 'y', 0, len / 2, 0, 24);
    for (const y of [0.012, len - 0.012]) { cyl(g, M.exhaust, 0.0295, 0.0295, 0.026, 'y', 0, y, 0, 24); ring(g, M.exhaust, 0.0295, 0.0325, 0.006, 'y', 0, y + (y < len / 2 ? 0.012 : -0.012), 0, 24); }
  }
  // ---------------------------------------------------------------- intermediate pipe along the tunnel
  const mp = part('exh_midpipe', 'Exhaust intermediate pipe', 'exhaust',
    'Straight section that runs back along the transmission tunnel from the flex joint to the centre silencer.', root,
    { explode: V(0, -0.3, 0) });
  const MPa = V(0.80, 0.19, 0.036), CS = { x0: 0.215, x1: -0.235, y: 0.205, a: 0.085, b: 0.052 };
  sweep(mp, M.exhaust, [MPa.clone().add(V(0.012, 0, 0.001)), V(0.60, 0.192, 0.026), V(CS.x0 + 0.03, 0.196, 0.004), V(CS.x0 - 0.01, 0.196, 0.0)], { r: ER, rseg: 16 });
  // ---------------------------------------------------------------- centre silencer
  const cs = part('exh_centresil', 'Centre silencer', 'exhaust',
    'Oval silencer box tucked into the tunnel under the front seats. Its perforated tubes and packing take the edge off the exhaust noise before the rear box finishes the job.', root,
    { explode: V(0, -0.38, 0) });
  {
    const len = CS.x0 - CS.x1, cx = (CS.x0 + CS.x1) / 2;
    extrude(cs, M.exhaust, shape(ellipse(CS.a, CS.b, 40)), len - 0.016, 'x', cx, CS.y, 0, 0, 0, 0, 0, 20);
    for (const x of [CS.x0 - 0.006, CS.x1 + 0.006]) {
      extrude(cs, M.exhaust, shape(ellipse(CS.a + 0.004, CS.b + 0.004, 40)), 0.012, 'x', x, CS.y, 0, 0, 0, 0, 0, 20);
      extrude(cs, M.exhaust, shape(ellipse(CS.a - 0.01, CS.b - 0.01, 32)), 0.014, 'x', x + (x > cx ? 0.002 : -0.002), CS.y, 0, 0, 0, 0, 0, 20);
    }
    for (const x of [cx - 0.1, cx + 0.1]) extrude(cs, M.exhaust, shape(ellipse(CS.a + 0.002, CS.b + 0.002, 40)), 0.006, 'x', x, CS.y, 0, 0, 0, 0, 0, 20);
    box(cs, M.exhaust, len - 0.03, 0.005, 0.01, cx, CS.y - CS.b - 0.001, 0.02);   // lock seam
  }
  // ---------------------------------------------------------------- rear pipe up over the rear subframe
  const rp = part('exh_rearpipe', 'Exhaust rear pipe', 'exhaust',
    'Runs back from the centre silencer under the fuel tank, then kicks up over the rear subframe and axle before dropping into the rear silencer. A clamped sleeve joint lets it be renewed separately.', root,
    { explode: V(0, -0.34, 0) });
  const RS = { x0: -1.625, x1: -1.875, y: 0.275, z0: -0.45, z1: 0.15, w: 0.25, h: 0.13 };
  const rpPath = fillet([[CS.x1 + 0.01, 0.196, 0.0], [-0.60, 0.198, 0.012], [-1.04, 0.20, 0.022], [-1.14, 0.30, 0.035], [-1.47, 0.302, 0.05], [-1.56, 0.272, 0.06], [RS.x0 + 0.01, 0.272, 0.06]], [0.2, 0.09, 0.09, 0.08, 0.08], 0.008);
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
  hanger(0.50, 0.193, 0.022, ER, 0.075, 0.272);
  hanger(-0.33, 0.197, 0.004, ER, -0.06, 0.272);
  hanger(-1.0, 0.20, 0.022, ER, 0.085, 0.272);
  hanger(-1.30, 0.302, 0.044, ER, -0.03, 0.39);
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
    for (let i = 0; i <= 20; i++) { const a = 0.25 + (i / 20) * (Math.PI - 0.5); arc.push([Math.cos(a) * (CS.a + 0.028), Math.sin(a) * (CS.b + 0.026)]); }
    for (let i = 20; i >= 0; i--) { const a = 0.25 + (i / 20) * (Math.PI - 0.5); arc.push([Math.cos(a) * (CS.a + 0.026), Math.sin(a) * (CS.b + 0.024)]); }
    const len = CS.x0 - CS.x1 + 0.08;
    extrude(hs, M.heatShield, shape(arc), len, 'x', (CS.x0 + CS.x1) / 2, CS.y, 0, 0, 0, 0, 0, 4);
    for (let i = 0; i < 6; i++) box(hs, M.heatShield, 0.006, 0.004, 0.15, CS.x1 - 0.02 + i * 0.09, CS.y + CS.b + 0.028, 0);
    for (const s of [-1, 1]) for (const x of [CS.x1, CS.x0]) bolt(hs, M.steelDark, 0.004, 0.006, 'y', x, CS.y + CS.b * 0.42 + 0.03, s * (CS.a + 0.03));
    // rear silencer shield
    const cx = (RS.x0 + RS.x1) / 2, cz = (RS.z0 + RS.z1) / 2;
    box(hs, M.heatShield, RS.w + 0.08, 0.003, RS.z1 - RS.z0 + 0.08, cx, RS.y + RS.h / 2 + 0.03, cz);
    for (const s of [-1, 1]) { box(hs, M.heatShield, 0.003, 0.03, RS.z1 - RS.z0 + 0.08, cx + s * (RS.w / 2 + 0.04), RS.y + RS.h / 2 + 0.017, cz); }
    for (let i = 0; i < 5; i++) box(hs, M.heatShield, RS.w + 0.04, 0.004, 0.008, cx, RS.y + RS.h / 2 + 0.028, RS.z0 + 0.02 + i * 0.14);
    for (const [x, z] of [[RS.x0 + 0.02, RS.z0 - 0.02], [RS.x1 - 0.02, RS.z0 - 0.02], [RS.x0 + 0.02, RS.z1 + 0.02], [RS.x1 - 0.02, RS.z1 + 0.02]]) bolt(hs, M.steelDark, 0.004, 0.006, 'y', x, RS.y + RS.h / 2 + 0.034, z);
    // small shield over the flex joint
    const fArc = [];
    for (let i = 0; i <= 12; i++) { const a = 0.4 + (i / 12) * (Math.PI - 0.8); fArc.push([Math.cos(a) * 0.05, Math.sin(a) * 0.045]); }
    for (let i = 12; i >= 0; i--) { const a = 0.4 + (i / 12) * (Math.PI - 0.8); fArc.push([Math.cos(a) * 0.048, Math.sin(a) * 0.043]); }
    extrude(hs, M.heatShield, shape(fArc), 0.2, 'x', 0.886, 0.19, 0.046, 0, 0, 0, 0, 4);
  }

  // =============================================================== POWER STEERING (electro-hydraulic pump under the battery)
  const PS = { x: 1.65, y: 0.442, z: -0.455 };
  const psp = part('fs_pspump', 'Electro-hydraulic power steering pump', 'fsusp',
    'The V50 steering is still hydraulic, but the pump is driven by its own electric motor instead of a belt. Its built-in controller speeds the pump up when you are parking and slows it at speed, and the reservoir sits on the pump body.', root,
    { explode: V(0.25, -0.15, -0.28), specs: specs({ Drive: 'Electric motor', Fluid: 'Power steering fluid to Volvo spec' }) });
  cyl(psp, M.steelDark, 0.044, 0.044, 0.1, 'x', PS.x, PS.y, PS.z, 28);
  cyl(psp, M.plastic, 0.041, 0.036, 0.014, 'x', PS.x - 0.057, PS.y, PS.z, 24);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; box(psp, M.steel, 0.06, 0.006, 0.002, PS.x, PS.y + Math.cos(a) * 0.044, PS.z + Math.sin(a) * 0.044, a, 0, 0); }
  rbox(psp, M.alu, 0.044, 0.084, 0.084, 0.008, PS.x + 0.072, PS.y, PS.z);
  for (const [y, z] of [[0.03, 0.03], [-0.03, 0.03], [0.03, -0.03], [-0.03, -0.03]]) bolt(psp, M.steelDark, 0.004, 0.006, 'x', PS.x + 0.096, PS.y + y, PS.z + z);
  // reservoir with cap on the pump body
  cyl(psp, M.plastic, 0.03, 0.03, 0.07, 'y', PS.x + 0.118, PS.y + 0.005, PS.z + 0.02, 24);
  cyl(psp, M.plasticGrey, 0.022, 0.022, 0.014, 'y', PS.x + 0.118, PS.y + 0.047, PS.z + 0.02, 20);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; box(psp, M.plasticGrey, 0.003, 0.012, 0.003, PS.x + 0.118 + Math.cos(a) * 0.022, PS.y + 0.047, PS.z + 0.02 + Math.sin(a) * 0.022); }
  // controller with heat sink fins on top of the motor
  rbox(psp, M.alu, 0.09, 0.026, 0.066, 0.004, PS.x - 0.005, PS.y + 0.056, PS.z);
  for (let i = 0; i < 7; i++) box(psp, M.aluDark, 0.08, 0.008, 0.003, PS.x - 0.005, PS.y + 0.071, PS.z - 0.027 + i * 0.009);
  rbox(psp, M.plastic, 0.024, 0.018, 0.02, 0.003, PS.x - 0.005, PS.y + 0.064, PS.z + 0.04);
  // mounting bracket with rubber isolators to the inner wing
  box(psp, M.steelDark, 0.15, 0.1, 0.004, PS.x + 0.03, PS.y + 0.005, -0.546);
  for (const [x, y] of [[PS.x - 0.03, PS.y + 0.032], [PS.x + 0.08, PS.y + 0.032]]) {
    cyl(psp, M.rubber, 0.011, 0.011, 0.012, 'z', x, y, -0.538, 14);
    cyl(psp, M.steelDark, 0.006, 0.006, 0.04, 'z', x, y, -0.52, 8);
    bolt(psp, M.steel, 0.004, 0.006, 'z', x, y, -0.551);
  }
  // ---------------------------------------------------------------- pressure and return lines from the rack valve pipes (fs_rack in chassis.js
  // ends its steel feed pipe at 1.26,0.50,0.36 and its return hose at 1.27,0.48,0.32) round behind the rack to the pump
  const psh = part('fs_pshoses', 'Power steering hoses', 'fsusp',
    'High-pressure line and return line between the pump and the pipes from the valve on the steering rack. They run behind the rack and along the left side of the bay, with crimped rubber sections where they have to flex; any wet patch at a crimp means a leak.', root,
    { explode: V(0.05, -0.22, -0.08) });
  {
    const prCtrl = [[1.252, 0.496, 0.3613], [1.268, 0.505, 0.358], [1.282, 0.494, 0.355], [1.282, 0.455, 0.35], [1.245, 0.416, 0.342], [1.15, 0.40, 0.322], [1.088, 0.40, 0.262], [1.072, 0.40, 0.15], [1.072, 0.40, -0.30], [1.09, 0.405, -0.455], [1.20, 0.415, -0.52], [1.45, 0.415, -0.52], [1.70, 0.415, -0.52], [1.716, 0.415, -0.512], [1.722, 0.415, -0.5]];
    const rtCtrl = [[1.262, 0.476, 0.3213], [1.278, 0.485, 0.318], [1.293, 0.472, 0.315], [1.292, 0.44, 0.31], [1.255, 0.43, 0.30], [1.15, 0.425, 0.29], [1.098, 0.425, 0.25], [1.086, 0.425, 0.15], [1.086, 0.425, -0.30], [1.105, 0.43, -0.45], [1.20, 0.44, -0.52], [1.45, 0.44, -0.52], [1.745, 0.44, -0.52], [1.764, 0.44, -0.506], [1.768, 0.44, -0.482]];
    const prP = curvePts(prCtrl, 330), rtP = curvePts(rtCtrl, 330);
    const lp = plen(prP), lr = plen(rtP);
    // pressure: rubber from the rack pipe, steel along the back of the rack and the left side, rubber to the pump
    sweep(psh, M.rubber, cut(prP, 0, 0.24), { r: 0.0095, rseg: 12 });
    sweep(psh, M.steel, cut(prP, 0.23, lp - 0.27), { r: 0.0055, rseg: 8 });
    sweep(psh, M.rubber, cut(prP, lp - 0.28, lp), { r: 0.0095, rseg: 12 });
    for (const a0 of [0.012, 0.228, lp - 0.27]) { const [pp, d] = pointAt(prP, a0); const f = og(psh, pp, d); cyl(f, M.steel, 0.011, 0.011, 0.024, 'y', 0, 0, 0, 12); }
    { const [pp, d] = pointAt(prP, lp - 0.006); const f = og(psh, pp, d); cyl(f, M.steel, 0.0105, 0.0105, 0.012, 'y', 0, 0, 0, 6); }
    // return: low-pressure hose with a steel section, into the side of the reservoir
    sweep(psh, M.hose, cut(rtP, 0, 0.22), { r: 0.0075, rseg: 10 });
    sweep(psh, M.steel, cut(rtP, 0.21, lr - 0.25), { r: 0.005, rseg: 8 });
    sweep(psh, M.hose, cut(rtP, lr - 0.26, lr), { r: 0.0075, rseg: 10 });
    for (const a0 of [0.212, lr - 0.25]) { const [pp, d] = pointAt(rtP, a0); const f = og(psh, pp, d); cyl(f, M.steel, 0.0095, 0.0095, 0.02, 'y', 0, 0, 0, 12); }
    for (const [pp, d] of [pointAt(rtP, 0.006), pointAt(rtP, lr - 0.014)]) springClamp(psh, pp, d, 0.0075);
    // clips: pairs of lines held to the subframe and the inner wing
    for (const z of [0.05, -0.2]) { box(psh, M.plastic, 0.03, 0.04, 0.014, 1.079, 0.412, z); }
    for (const x of [1.30, 1.52]) { box(psh, M.plastic, 0.014, 0.045, 0.018, x, 0.428, -0.52); box(psh, M.steelDark, 0.012, 0.012, 0.03, x, 0.428, -0.537); }
  }

  // =============================================================== WASHER RESERVOIR
  const WB = { x: 1.91, y: 0.41, z: -0.565 };
  const wb = part('el_washer', 'Washer fluid reservoir', 'electrical',
    'Holds the screen wash for the windscreen and headlamp washers. The bottle sits low in the front corner behind the bumper and is filled through the neck with the blue cap; an electric pump at the bottom sends fluid up to the jets.', root,
    { explode: V(0.32, 0.05, -0.4) });
  {
    const prof = roundPoly([[-0.072, -0.105], [0.072, -0.105], [0.072, 0.068], [0.03, 0.105], [-0.072, 0.105]], 0.022);
    extrude(wb, L.tank, shape(prof), 0.19, 'z', WB.x, WB.y, WB.z, 0.01, 0, 0, 0, 6);
    const fl = roundPoly([[-0.069, -0.102], [0.069, -0.102], [0.069, 0.03], [-0.069, 0.03]], 0.018);
    keepFluid(extrude(wb, L.washer, shape(fl), 0.196, 'z', WB.x, WB.y, WB.z, 0, 0, 0, 0, 4));
    // filler neck and blue cap
    const nx0 = 1.865, nz0 = -0.485;
    sweep(wb, L.tank, [V(nx0, WB.y + 0.1, nz0), V(nx0, 0.6, nz0), V(nx0, 0.745, nz0)], { r: 0.016, rseg: 16 });
    torus(wb, L.tank, 0.016, 0.0025, 'y', nx0, 0.74, nz0, 16, 6);
    cyl(wb, L.blueCap, 0.021, 0.021, 0.02, 'y', nx0, 0.756, nz0, 20);
    cyl(wb, L.blueCap, 0.018, 0.021, 0.005, 'y', nx0, 0.768, nz0, 20);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; box(wb, L.blueCap, 0.003, 0.016, 0.003, nx0 + Math.cos(a) * 0.021, 0.755, nz0 + Math.sin(a) * 0.021); }
    hose(wb, M.plastic, [[nx0 + 0.02, 0.752, nz0], [nx0 + 0.03, 0.73, nz0 - 0.005], [nx0 + 0.02, 0.71, nz0]], 0.0015, { rseg: 4 });
    box(wb, M.steelDark, 0.03, 0.004, 0.04, nx0, 0.70, nz0 - 0.03);
    // pump at the back of the bottle with its connector and outlet hose
    cyl(wb, M.plastic, 0.013, 0.013, 0.06, 'y', 1.818, 0.33, -0.52, 16);
    rbox(wb, M.plastic, 0.02, 0.014, 0.02, 0.003, 1.818, 0.368, -0.52);
    cyl(wb, M.plastic, 0.003, 0.003, 0.014, 'y', 1.818, 0.295, -0.52, 6);
    hose(wb, M.plastic, [[1.818, 0.30, -0.52], [1.81, 0.29, -0.53], [1.80, 0.32, -0.548], [1.79, 0.45, -0.55], [1.76, 0.505, -0.549], [1.56, 0.505, -0.549], [1.53, 0.56, -0.545], [1.50, 0.62, -0.535], [1.44, 0.643, -0.539], [1.10, 0.652, -0.54], [0.99, 0.712, -0.536], [0.955, 0.792, -0.514], [0.93, 0.80, -0.508]], 0.003, { rseg: 6, step: 0.02 });
    hose(wb, M.wire, [[1.818, 0.375, -0.52], [1.81, 0.43, -0.53], [1.80, 0.52, -0.525]], 0.003, { rseg: 6 });
    // mounting lugs
    for (const [y, z] of [[0.47, -0.66], [0.33, -0.66]]) { rbox(wb, L.tank, 0.02, 0.02, 0.016, 0.004, WB.x + 0.08, y, z); bolt(wb, M.steelDark, 0.004, 0.006, 'x', WB.x + 0.09, y, z); }
  // The rounder bumper corners leave less room: the whole reservoir sits 90 mm further back, out of sight of the lower intake.
    for (const c of wb.children) c.position.x -= 0.09;
  }

  // =============================================================== BONNET LATCH AND RELEASE CABLE
  const BL = { x: 1.990, y: 0.710, z: 0.0 };
  const bl = part('el_latch', 'Bonnet latch', 'body',
    'Spring-loaded latch on the front crossmember that grips the striker on the bonnet. Pulling the release handle inside the car frees the main catch, and a separate safety catch stops the bonnet flying up until you release it by hand.', root,
    { explode: V(0.3, 0.25, 0) });
  {
    box(bl, M.steelDark, 0.006, 0.09, 0.08, BL.x, BL.y, BL.z);
    for (const s of [-1, 1]) { box(bl, M.steelDark, 0.03, 0.08, 0.004, BL.x + 0.014, BL.y + 0.004, BL.z + s * 0.014); box(bl, M.steelDark, 0.022, 0.01, 0.022, BL.x + 0.011, BL.y - 0.05, BL.z + s * 0.035); }
    const claw = og(bl, [BL.x + 0.016, BL.y + 0.012, BL.z], [0, 0, 1]);
    cyl(claw, M.steel, 0.018, 0.018, 0.008, 'y', 0, 0, 0, 20);
    box(claw, M.steel, 0.012, 0.008, 0.02, 0.012, 0, 0.012);
    cyl(bl, M.steel, 0.004, 0.004, 0.04, 'z', BL.x + 0.016, BL.y + 0.012, BL.z, 8);
    addMesh(bl, coilSpring(0.006, 0.0011, 0.03, 7), M.steel, BL.x + 0.012, BL.y - 0.035, BL.z + 0.022);
    // safety catch lever
    const lv = og(bl, [BL.x + 0.028, BL.y + 0.03, BL.z - 0.018], [0.4, 1, 0]);
    box(lv, M.steelDark, 0.006, 0.031, 0.012, 0, 0.015, 0);
    box(lv, M.yellow, 0.014, 0.02, 0.016, 0, 0.030, 0);
    for (const [y, z] of [[BL.y - 0.03, BL.z - 0.03], [BL.y - 0.03, BL.z + 0.03], [BL.y + 0.035, BL.z]]) bolt(bl, M.steel, 0.004, 0.008, 'x', BL.x - 0.004, y, z);
  }
  const rc = part('el_releasecable', 'Bonnet release cable', 'body',
    'Bowden cable from the release handle in the driver\'s footwell to the bonnet latch. If the bonnet will not open, the cable may have stretched or come off its hook at the latch end.', root,
    { explode: V(0.1, 0.35, 0.22) });
  hose(rc, M.wire, [[BL.x + 0.012, BL.y - 0.02, BL.z + 0.035], [BL.x + 0.006, BL.y - 0.024, 0.08], [1.994, 0.74, 0.22], [1.985, 0.745, 0.40], [1.95, 0.75, 0.50], [1.86, 0.775, 0.60], [1.60, 0.83, 0.655], [1.30, 0.86, 0.672], [1.05, 0.875, 0.664], [0.96, 0.87, 0.64], [0.935, 0.865, 0.625]], 0.003, { rseg: 6, step: 0.02 });
  for (const [x, y, z] of [[1.99, 0.742, 0.30], [1.75, 0.80, 0.64], [1.45, 0.848, 0.666], [1.15, 0.87, 0.67]]) tie(rc, [x, y, z], [1, 0, 0], 0.003, true);
  cyl(rc, M.rubber, 0.01, 0.008, 0.016, 'x', 0.93, 0.865, 0.625, 12);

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
