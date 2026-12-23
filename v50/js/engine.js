// B5244S 2.4 litre in-line five, 20 valves, DOHC, belt-driven cams with variable inlet timing.
// Engine-local frame: origin on the crank axis at cylinder 3; +x forward (inlet side), +y up,
// +z towards the timing belt (car's right). Cylinder 1 is at the timing belt end.
import {
  THREE, V, D2R, lerp, clamp, CLIP, CUT_ON, part, dyn, grp, box, rbox, cyl, sph, torus, lathe, ring, tube, shape, circlePts,
  extrude, coilGeo, bolt, gearGeo, M, bake, addMesh, canvasTex,
} from './core.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export const E = {
  BORE: 0.083, STROKE: 0.090, CR: 0.045, ROD: 0.147, PITCH: 0.091, COMPH: 0.031,
  CYLZ: [0.182, 0.091, 0, -0.091, -0.182],
  MAINZ: [0.2275, 0.1365, 0.0455, -0.0455, -0.1365, -0.2275],
  FIRE: [0, 144, 576, 288, 432], // firing TDC of cylinders 1-5 in the 720 degree cycle (order 1-2-4-5-3)
  BZ0: -0.275, BZ1: 0.275,
  CAMX: 0.066, CAMY: 0.346, TZ: 0.300, AZ: 0.352,
  PT_POS: [1.40, 0.40, 0.12],
  // W193 engx11, engx13 and engx14, transcribed in research/Dimensions.csv.
  LIFT_IN: 0.00868, LIFT_EX: 0.00905, TAPPET_R: 0.016,
  STEM_R: 0.00297, FACE_DEG: 45.5,
  INLET: {length: 0.102, radius: 0.0155}, EXHAUST: {length: 0.10105, radius: 0.0135},
  // W193 (engx18, engx09): 65 mm main journals, 21 x 57 mm piston pins. MAIN_HSG (shell seat) is reconstructed.
  MAIN_R: 0.0325, MAIN_HSG: 0.034, PIN_R: 0.0105, PIN_L: 0.057,
  // W193 engx08 ring widths (centre above pin axis, width). Ring OD sits 0.005 mm inside the 83.000 mm class C bore;
  // skirt is class C 82.955 mm (engx06). Centres, 3 mm radial ring wall, groove depth, axial gaps and 82.8 mm lands are reconstructed.
  RINGS: [[0.0255, 0.0012], [0.0205, 0.0015], [0.0155, 0.0020]],
  RING_OR: 0.041495, RING_IR: 0.0385, GROOVE_R: 0.0382, RING_AX: 0.00002, LAND_R: 0.0414, SKIRT_R: 0.0414775,
};
E.DECK = E.CR + E.ROD + E.COMPH + 0.002;
E.HY0 = E.DECK + 0.0015;

// ---------------------------------------------------------------- belt path between pulleys
// pulleys in travel order: {x, y, r, s} with s=+1 when the toothed side wraps it (inside the loop)
export function beltPath(pulleys, thick, step = 0.003) {
  const n = pulleys.length, tang = [];
  const R = (p) => (p.s > 0 ? p.r : -(p.r + thick));
  for (let i = 0; i < n; i++) {
    const A = pulleys[i], B = pulleys[(i + 1) % n];
    const R1 = R(A), R2 = R(B);
    const dx = B.x - A.x, dy = B.y - A.y, D = Math.hypot(dx, dy);
    const ux = dx / D, uy = dy / D, px = -uy, py = ux;
    const a = (R1 - R2) / D, b = -Math.sqrt(Math.max(0, 1 - a * a));
    const nx = a * ux + b * px, ny = a * uy + b * py;
    tang.push({ p1: [A.x + R1 * nx, A.y + R1 * ny], p2: [B.x + R2 * nx, B.y + R2 * ny] });
  }
  const pts = [];
  for (let i = 0; i < n; i++) {
    const P = pulleys[i], rr = Math.abs(R(P)), tin = tang[(i - 1 + n) % n].p2, tout = tang[i].p1;
    let a0 = Math.atan2(tin[1] - P.y, tin[0] - P.x), a1 = Math.atan2(tout[1] - P.y, tout[0] - P.x);
    if (P.s > 0) { while (a1 < a0) a1 += Math.PI * 2; } else { while (a1 > a0) a1 -= Math.PI * 2; }
    const m = Math.max(2, Math.ceil((Math.abs(a1 - a0) * rr) / step));
    for (let k = 0; k < m; k++) { const a = a0 + ((a1 - a0) * k) / m; pts.push([P.x + Math.cos(a) * rr, P.y + Math.sin(a) * rr]); }
    const q = tang[i].p2, L = Math.hypot(q[0] - tout[0], q[1] - tout[1]), ms = Math.max(1, Math.ceil(L / (step * 4)));
    for (let k = 0; k < ms; k++) pts.push([lerp(tout[0], q[0], k / ms), lerp(tout[1], q[1], k / ms)]);
  }
  return pts;
}
// closed ribbon (belt) geometry from a 2D path, in the plane z = zc
export function beltGeo(pts, width, thick, zc, pitch) {
  const n = pts.length, pos = [], nor = [], uv = [];
  const s = [0];
  for (let i = 1; i <= n; i++) { const a = pts[i - 1], b = pts[i % n]; s.push(s[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const out = []; // outward normals
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    out.push([ty, -tx]);
  }
  const quad = (p0, p1, p2, p3, nn, u0, u1, v0, v1) => {
    for (const [p, u, v] of [[p0, u0, v0], [p1, u1, v0], [p2, u1, v1], [p0, u0, v0], [p2, u1, v1], [p3, u0, v1]]) { pos.push(...p); nor.push(...nn); uv.push(u, v); }
  };
  const z0 = zc - width / 2, z1 = zc + width / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, A = pts[i], B = pts[j], oa = out[i], ob = out[j];
    const Ai = [A[0], A[1]], Bi = [B[0], B[1]], Ao = [A[0] + oa[0] * thick, A[1] + oa[1] * thick], Bo = [B[0] + ob[0] * thick, B[1] + ob[1] * thick];
    const u0 = s[i] / pitch, u1 = s[i + 1] / pitch;
    const nin = [-(oa[0] + ob[0]) / 2, -(oa[1] + ob[1]) / 2, 0], nout = [-nin[0], -nin[1], 0];
    quad([Ai[0], Ai[1], z1], [Bi[0], Bi[1], z1], [Bi[0], Bi[1], z0], [Ai[0], Ai[1], z0], nin, u0, u1, 0, 1);
    quad([Ao[0], Ao[1], z0], [Bo[0], Bo[1], z0], [Bo[0], Bo[1], z1], [Ao[0], Ao[1], z1], nout, u0, u1, 0, 1);
    quad([Ai[0], Ai[1], z0], [Bi[0], Bi[1], z0], [Bo[0], Bo[1], z0], [Ao[0], Ao[1], z0], [0, 0, -1], u0, u1, 0, 0.2);
    quad([Ao[0], Ao[1], z1], [Bo[0], Bo[1], z1], [Bi[0], Bi[1], z1], [Ai[0], Ai[1], z1], [0, 0, 1], u0, u1, 0, 0.2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
// convex hull of circles -> polygon points
export function hullOfCircles(circles, seg = 48) {
  const pts = [];
  for (const [x, y, r] of circles) for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
  hi.pop(); lo.pop();
  return lo.concat(hi);
}

// ---------------------------------------------------------------- casting and moulding helpers
const v3sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const v3crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const v3dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const v3len = (a) => Math.hypot(a[0], a[1], a[2]);
const v3nrm = (a) => { const l = v3len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// Smooth skin through a row of rings (arrays of [x,y,z], equal counts). Ring points listed in
// `crease` keep a hard edge. caps: 1 start, 2 end, 3 both. inside: true faces the skin inwards.
function skin(p, mat, rings, { crease = [], caps = 3, closed = true, inside = false } = {}) {
  const m = rings.length, n = rings[0].length, hard = new Set(crease), pos = [], nor = [], uv = [];
  const at = (i, k) => rings[i][((k % n) + n) % n];
  const along = (i, k) => v3sub(at(Math.min(m - 1, i + 1), k), at(Math.max(0, i - 1), k));
  const mid = rings.map((r) => r.reduce((a, q) => [a[0] + q[0] / n, a[1] + q[1] / n, a[2] + q[2] / n], [0, 0, 0]));
  const normal = (i, k, side) => {
    const kk = closed ? k : clamp(k, 0, n - 1), lo = !closed && kk === 0, hi = !closed && kk === n - 1;
    const h = hard.has(((kk % n) + n) % n);
    let u = v3sub(at(i, (h && side < 0) || hi ? kk : kk + 1), at(i, (h && side > 0) || lo ? kk : kk - 1));
    if (v3len(u) < 1e-7) u = v3sub(at(i, kk + 1), at(i, kk - 1));
    return v3nrm(v3crs(u, along(i, kk)));
  };
  let turn = 0;
  for (let i = 0; i < m; i++) for (let k = 0; k < n; k++) turn += v3dot(normal(i, k, 1), v3sub(at(i, k), mid[i]));
  const s = (turn < 0 ? -1 : 1) * (inside ? -1 : 1);
  const tri = (P, N) => { for (const j of s > 0 ? [0, 1, 2] : [0, 2, 1]) { pos.push(...P[j]); nor.push(N[j][0] * s, N[j][1] * s, N[j][2] * s); uv.push(0, 0); } };
  const last = closed ? n : n - 1;
  for (let i = 0; i < m - 1; i++) for (let k = 0; k < last; k++) {
    const A = at(i, k), B = at(i, k + 1), C = at(i + 1, k + 1), D = at(i + 1, k);
    const nA = normal(i, k, 1), nB = normal(i, k + 1, -1), nC = normal(i + 1, k + 1, -1), nD = normal(i + 1, k, 1);
    tri([A, B, C], [nA, nB, nC]); tri([A, C, D], [nA, nC, nD]);
  }
  const cap = (i, dir) => {
    let q = [0, 0, 0]; for (let k = 0; k < n; k++) { const c = v3crs(v3sub(at(i, k), mid[i]), v3sub(at(i, k + 1), mid[i])); q = [q[0] + c[0], q[1] + c[1], q[2] + c[2]]; }
    const t = v3sub(mid[Math.min(m - 1, i + 1)], mid[Math.max(0, i - 1)]), f = v3dot(q, t) * dir < 0 ? -1 : 1, N = v3nrm([q[0] * f, q[1] * f, q[2] * f]);
    for (let k = 0; k < n; k++) for (const P of f > 0 ? [mid[i], at(i, k), at(i, k + 1)] : [mid[i], at(i, k + 1), at(i, k)]) { pos.push(...P); nor.push(...N); uv.push(0, 0); }
  };
  if (caps & 1) cap(0, -1);
  if (caps & 2) cap(m - 1, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return addMesh(p, g, mat);
}
// superellipse ring in 2D: n = 2 is an ellipse, larger n squares it off
const sup = (a, b, e, n = 20, a0 = 0) => Array.from({ length: n }, (_, i) => {
  const t = a0 + (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
  return [Math.sign(c) * a * Math.abs(c) ** (2 / e), Math.sign(s) * b * Math.abs(s) ** (2 / e)];
});
// carry a 2D ring into space: origin + u*U + v*W
const ringAt = (o, U, W, pts) => pts.map(([u, v]) => [o[0] + u * U[0] + v * W[0], o[1] + u * U[1] + v * W[1], o[2] + u * U[2] + v * W[2]]);
// a group whose local x, y and z axes point along X, Y and X x Y
function plane(p, o, X, Y) {
  const g = grp(p, ...o), x = v3nrm(X), z = v3nrm(v3crs(X, Y)), y = v3crs(z, x);
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(...x), V(...y), V(...z)));
  return g;
}
const mix2 = (A, B, t) => A.map((a, i) => [lerp(a[0], B[i][0], t), lerp(a[1], B[i][1], t)]);
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// polygon with rounded corners: [[x, y, radius], ...]
function roundPoly(pts, seg = 4, r0 = 0) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const [x, y, rr = r0] = pts[i], A = pts[(i + n - 1) % n], B = pts[(i + 1) % n];
    const a = [A[0] - x, A[1] - y], b = [B[0] - x, B[1] - y], la = Math.hypot(...a), lb = Math.hypot(...b);
    const co = clamp((a[0] * b[0] + a[1] * b[1]) / (la * lb), -1, 1), half = Math.acos(co) / 2;
    const d = Math.min(rr / Math.tan(half), la * 0.49, lb * 0.49);
    if (rr <= 0 || half > 1.55) { out.push([x, y]); continue; }
    const p1 = [x + (a[0] / la) * d, y + (a[1] / la) * d], p2 = [x + (b[0] / lb) * d, y + (b[1] / lb) * d];
    for (let k = 0; k <= seg; k++) { const t = k / seg, u = 1 - t; out.push([u * u * p1[0] + 2 * u * t * x + t * t * p2[0], u * u * p1[1] + 2 * u * t * y + t * t * p2[1]]); }
  }
  return out;
}
// raised VOLVO lettering: local x to the right, y up, z out of the face; width of the word w
function volvo(p, mat, w, depth, x = 0, y = 0, z = 0) {
  const g = grp(p, x, y, z), k = w / 5.02;
  const Vee = [[0, 1], [0.44, 1], [0.44, 0.86], [0.37, 0.86], [0.55, 0.36], [0.72, 0.86], [0.63, 0.86], [0.63, 1], [1.0, 1], [1.0, 0.86], [0.94, 0.86], [0.62, 0], [0.4, 0], [0.07, 0.86], [0, 0.86]];
  const Ell = [[0, 1], [0.46, 1], [0.46, 0.86], [0.36, 0.86], [0.36, 0.15], [0.62, 0.15], [0.68, 0.42], [0.84, 0.42], [0.82, 0], [0, 0], [0, 0.14], [0.1, 0.14], [0.1, 0.86], [0, 0.86]];
  const put = (pts, ox, holes = []) => extrude(g, mat, shape(pts.map(([a, b]) => [(ox + a - 2.51) * k, (b - 0.5) * k]), holes.map((h) => h.map(([a, b]) => [(ox + a - 2.51) * k, (b - 0.5) * k]))), depth, 'z', 0, 0, depth / 2);
  const Oh = (ox) => put(circlePts(0.52, 0.5, 0.52, 20).map(([a, b]) => [a, b]), ox, [circlePts(0, 0, 1, 14).map(([a, b]) => [0.52 + a * 0.21, 0.5 + b * 0.33])]);
  put(Vee, 0); Oh(1.0); put(Ell, 2.12); put(Vee, 2.95); Oh(3.98);
  return g;
}

// extrusion with its gentle corners smoothed, for castings and mouldings with curved outlines
const cast = (...a) => { const m = extrude(...a); m.geometry = toCreasedNormals(m.geometry, 42 * D2R); return m; };
// flanged hex bolt head standing on a surface at (x, y, z), 46 triangles
const HEX = new Map();
function hexGeo(r, len) {
  const key = r + ',' + len; if (HEX.has(key)) return HEX.get(key);
  const pos = [], nor = [], put = (a, b, c, n) => { for (const q of [a, b, c]) { pos.push(...q); nor.push(...n); } };
  const drum = (n, rr, y0, y1) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, m = (a + b) / 2, N = [Math.sin(m), 0, Math.cos(m)];
      const A = [Math.sin(a) * rr, y0, Math.cos(a) * rr], B = [Math.sin(b) * rr, y0, Math.cos(b) * rr], C = [B[0], y1, B[2]], D = [A[0], y1, A[2]];
      put(A, B, C, N); put(A, C, D, N); put([0, y1, 0], D, C, [0, 1, 0]);
    }
  };
  drum(10, r * 1.75, 0, 0.0014); drum(6, r * 1.3, 0.0014, len);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  HEX.set(key, g); return g;
}
const HEXROT = { y: [0, 0, 0], '-y': [Math.PI, 0, 0], x: [0, 0, -Math.PI / 2], '-x': [0, 0, Math.PI / 2], z: [Math.PI / 2, 0, 0], '-z': [-Math.PI / 2, 0, 0] };
const hex = (p, mat, r, len, dir, x, y, z) => addMesh(p, hexGeo(r, len), mat, x, y, z, ...HEXROT[dir]);
// both sides of the engine: the same outline at +x and mirrored at -x
const mirrored = (pts) => pts.map(([x, y]) => [-x, y]).reverse();

// How the five coils sit, from Volvo's pictures of this engine: numbers 1 and 3 point their plug at the front and the
// gearbox, 2, 4 and 5 the opposite way. Positions are in the engine frame.
const COIL = { turn: 0.82, ear: [0.0179, -0.0276] };
export const coilAt = (i) => {
  const turn = COIL.turn + (i === 0 || i === 2 ? 0 : Math.PI), c = Math.cos(turn), s = Math.sin(turn), z = E.CYLZ[i], [ex, ez] = COIL.ear;
  return { turn, dir: [c, 0, -s], at: (r, y = 0.378) => [c * r, y, z - s * r], screw: [ex * c + ez * s, 0.3738, z - ex * s + ez * c] };
};

// ---------------------------------------------------------------- cam cover, coils, oil filler, loom
// Outer shape from the factory pictures, drawn in to the model's cam centres.
function buildTopEnd(PT, notch) {
  const { CYLZ, MAINZ, BZ0, BZ1, CAMX, CAMY } = E, alu = M.aluCut, SB = M.steelDarkCut, L = BZ1 - BZ0;
  const cc = part('eng_camcover', 'Camshaft cover', 'engine',
    'Large aluminium casting over both camshafts. It also forms the top half of every camshaft bearing, so taking it off means undoing dozens of small bolts in the right order. The two round domes catch oil mist from the breather system.', PT,
    { explode: V(0, 0.40, 0), specs: { Material: 'Cast aluminium', 'Bolts in the factory book': '46' } });
  // one cam housing as a closed wall: outer arch, valley edge, inner arch
  const arch = roundPoly([[0.1215, 0.3565], [0.1045, 0.3565], [0.1003, 0.3640, 0.004], [0.0885, 0.3770, 0.006], [0.0765, 0.3815, 0.006], [0.0515, 0.3815, 0.006], [0.0415, 0.3765, 0.006], [0.0362, 0.3660, 0.004], [0.0350, 0.3580]], 2);
  const inner = [[0.0350, 0.3520], [0.0395, 0.3520], [0.0405, 0.3648], [0.0450, 0.3735], [0.0526, 0.3770], [0.0756, 0.3770], [0.0858, 0.3731], [0.0960, 0.3620], [0.0960, CAMY]];
  const wallP = [[0.1215, CAMY], ...arch, ...inner];
  for (const w of [wallP, mirrored(wallP)]) cast(cc, alu, shape(w), L, 'z', 0, 0, 0);
  extrude(cc, alu, shape([[-0.0352, -BZ1], [0.0352, -BZ1], [0.0352, -BZ0], [-0.0352, -BZ0]], CYLZ.map((z) => circlePts(0, -z, 0.0158, 18))), 0.006, 'y', 0, 0.355, 0);
  for (const z of CYLZ) ring(cc, alu, 0.0158, 0.0205, 0.006, 'y', 0, 0.3602, z, 22);
  // end walls with the round cam seats, and the bearing caps inside
  const endW = [[-0.1215, CAMY], [-CAMX - 0.0145, CAMY], ...notch(-CAMX, true), [-CAMX + 0.0145, CAMY], [CAMX - 0.0145, CAMY], ...notch(CAMX, true), [CAMX + 0.0145, CAMY], [0.1215, CAMY], ...arch, ...mirrored(arch)];
  for (const z of [BZ1 - 0.0045, BZ0 + 0.0045]) extrude(cc, alu, shape(endW), 0.0088, 'z', 0, 0, z);
  for (const cx of [CAMX, -CAMX]) {
    for (const z of MAINZ) extrude(cc, alu, shape([[cx - 0.0235, 0.3725], [cx - 0.024, CAMY], [cx - 0.0145, CAMY], ...notch(cx, true), [cx + 0.0145, CAMY], [cx + 0.024, CAMY], [cx + 0.0235, 0.3725], [cx + 0.012, 0.3785], [cx - 0.012, 0.3785]]), 0.014, 'z', 0, 0, z);
    const half = (r0, r1, w, z) => extrude(cc, alu, shape([...circlePts(cx, CAMY, r1, 14, 0, Math.PI), [cx - r1, CAMY], [cx - r0, CAMY], ...circlePts(cx, CAMY, r0, 10, Math.PI, 0).slice(1), [cx + r0, CAMY]]), w, 'z', 0, 0, z);
    half(0.0146, 0.0335, 0.005, BZ1 + 0.0025); half(0.024, 0.0335, 0.006, BZ0 - 0.003);
    cyl(cc, M.steelDarkCut, 0.0236, 0.0236, 0.003, 'z', cx, CAMY, BZ0 - 0.0035, 22);
  }
  // breather domes over the middle cylinder
  const DZ = 0.006, DX = 0.080, DR = 0.0395;
  for (const s of [1, -1]) {
    lathe(cc, alu, [[0, 0.3785], [DR, 0.3785], [DR, 0.3865], [DR - 0.0015, 0.3885], [DR - 0.005, 0.3893], [DR - 0.0065, 0.3915], [DR - 0.012, 0.3932], [0.004, 0.3950], [0.001, 0.3938], [0, 0.3938]], 'y', s * DX, 0, DZ, 30);
    const arc = circlePts(DX, 0, DR, 13, -76 * D2R, 76 * D2R).concat([[DX + DR * Math.cos(76 * D2R), DR * Math.sin(76 * D2R)]]);
    extrude(cc, alu, shape(s > 0 ? arc : mirrored(arc)), 0.0225, 'y', 0, 0.3675, DZ);
    for (const dz of [-0.026, -0.009, 0.009, 0.026]) box(cc, alu, 0.007, 0.018, 0.003, s * (DX + Math.sqrt(DR * DR - dz * dz) + 0.001), 0.3645, DZ + dz);
  }
  // ribs over the housings, fins beside the plug wells
  const outer = arch.slice(2), lift = (h) => outer.map(([x, y], i) => { const a = outer[Math.max(0, i - 1)], b = outer[Math.min(outer.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [x + ((b[1] - a[1]) / l) * h, y - ((b[0] - a[0]) / l) * h]; });
  const strap = [...lift(0.0022), ...lift(-0.0015).reverse()];
  for (let i = 0; i < 17; i++) {
    const z = 0.243 - i * 0.0304; if (Math.abs(z - DZ) < DR + 0.003) continue;
    for (const w of [strap, mirrored(strap)]) extrude(cc, alu, shape(w), 0.0032, 'z', 0, 0, z);
  }
  const fin = [[0.0355, 0.358], [0.0366, 0.373], [0.0255, 0.358]];
  for (const z of CYLZ) for (const d of [-0.031, -0.023, 0.023, 0.031]) for (const w of [fin, mirrored(fin)]) extrude(cc, alu, shape(w), 0.0026, 'z', 0, 0, z + d);
  // bolt bosses: all round the rim, up the slope at the bearings, and down the valley
  for (const s of [1, -1]) {
    for (const z of [0.2640, 0.2310, -0.2310, -0.2640]) { cyl(cc, alu, 0.0082, 0.0092, 0.0175, 'y', s * 0.1135, 0.3550, z, 12); hex(cc, SB, 0.0040, 0.0075, 'y', s * 0.1135, 0.36375, z); }
    for (const z of [0.184, 0.1365, 0.0910, 0.062, -0.052, -0.0910, -0.1365, -0.184]) { const hi = Math.abs(z) === 0.1365 || z === 0.062 || z === -0.052; cyl(cc, alu, 0.0078, 0.0090, hi ? 0.022 : 0.013, 'y', s * 0.1115, hi ? 0.357 : 0.3525, z, 12); hex(cc, SB, 0.0040, 0.0075, 'y', s * 0.1115, hi ? 0.368 : 0.359, z); }
    for (const z of MAINZ) { cyl(cc, alu, 0.0066, 0.0078, 0.008, 'y', s * 0.0265, 0.3615, z * 0.985, 10); hex(cc, SB, 0.0038, 0.0068, 'y', s * 0.0265, 0.3655, z * 0.985); }
    // ears for the manifold feet
    if (s < 0) for (const z of [0.115, -0.115]) { rbox(cc, alu, 0.034, 0.010, 0.020, 0.003, -0.1385, 0.3525, z); cyl(cc, alu, 0.0078, 0.0095, 0.022, 'y', -0.1535, 0.3605, z, 12); }
  }
  // seat for the oil filler at the timing end, seats for the cam sensors at the gearbox end
  const OF = [0.094, 0.212];
  cyl(cc, alu, 0.0245, 0.0275, 0.030, 'y', OF[0], 0.3630, OF[1], 24);
  for (const s of [1, -1]) cyl(cc, alu, 0.0125, 0.0145, 0.012, 'y', s * 0.074, 0.3835, -0.2535, 16);
  cyl(cc, alu, 0.0145, 0.016, 0.014, 'y', 0.012, 0.364, 0.2435, 16);

  // ===== oil filler neck and cap
  const ocap = part('eng_oilcap', 'Oil filler neck and cap', 'engine',
    'Twist off this cap to top up the engine oil. The black funnel under it bolts to the camshaft cover at the timing belt end and pokes up beside the inlet manifold so you can reach it.', PT, { explode: V(0.06, 0.62, 0.05) });
  cast(ocap, M.plastic, shape(hullOfCircles([[OF[0], -OF[1], 0.0265], [OF[0] + 0.020, -OF[1] - 0.031, 0.0075], [OF[0] - 0.020, -OF[1] + 0.031, 0.0075]], 20)), 0.005, 'y', 0, 0.3805, 0);
  for (const s of [1, -1]) hex(ocap, M.steelDark, 0.0040, 0.0075, 'y', OF[0] + s * 0.020, 0.383, OF[1] + s * 0.031);
  lathe(ocap, M.plastic, [[0.0225, 0.382], [0.0225, 0.405], [0.0245, 0.413], [0.0300, 0.4205], [0.0340, 0.4245], [0.0340, 0.4265], [0.0305, 0.4265], [0.0275, 0.423], [0.0270, 0.419], [0, 0.419]], 'y', OF[0], 0, OF[1], 28);
  lathe(ocap, M.plastic, [[0.0268, 0.4195], [0.0268, 0.4275], [0.0255, 0.4290], [0.0180, 0.4290], [0.0165, 0.4262], [0, 0.4262]], 'y', OF[0], 0, OF[1], 28);
  const hb = grp(ocap, OF[0], 0.4305, OF[1]); hb.rotation.y = 0.35; rbox(hb, M.plastic, 0.048, 0.0115, 0.0085, 0.003, 0, 0, 0);
  torus(ocap, M.yellow, 0.0220, 0.0011, 'y', OF[0], 0.4290, OF[1], 28, 6);

  // ===== variable valve timing solenoid, standing up at the timing end
  const vvs = part('eng_cvvtsol', 'Variable valve timing solenoid', 'engine',
    'Oil control valve standing at the timing belt end of the camshaft cover. The engine computer uses it to feed oil into the inlet cam pulley, which turns the cam slightly ahead or back.', PT, { explode: V(0, 0.60, 0.04) });
  cyl(vvs, M.alu, 0.0130, 0.0130, 0.030, 'y', 0.012, 0.386, 0.2435, 20); cyl(vvs, M.steelDark, 0.0136, 0.0136, 0.003, 'y', 0.012, 0.3725, 0.2435, 20);
  cyl(vvs, M.plastic, 0.0120, 0.0128, 0.006, 'y', 0.012, 0.404, 0.2435, 18); rbox(vvs, M.plastic, 0.021, 0.012, 0.014, 0.003, -0.004, 0.405, 0.2435);
  box(vvs, M.steelDark, 0.026, 0.0025, 0.012, 0.028, 0.3725, 0.2435); hex(vvs, M.steelDark, 0.0034, 0.006, 'y', 0.036, 0.3737, 0.2435);

  // ===== ignition coils
  const coils = part('eng_coils', 'Ignition coils', 'electrical',
    'Five individual coils, one pushed straight onto each spark plug and held by a single screw. They sit in the open valley under the inlet manifold, and numbers 1 and 3 face the other way from the rest. The engine computer fires each one in turn to make the spark.', PT, { explode: V(0, 0.54, 0) });
  CYLZ.forEach((z, i) => {
    const q = coilAt(i), c = grp(coils, 0, 0, z); c.rotation.y = q.turn;
    cyl(c, M.plastic, 0.0105, 0.0105, 0.085, 'y', 0, 0.3275, 0, 14); cyl(c, M.rubber, 0.0185, 0.0195, 0.003, 'y', 0, 0.3647, 0, 24); cyl(c, M.plastic, 0.0200, 0.0205, 0.006, 'y', 0, 0.3690, 0, 28);
    rbox(c, M.plastic, 0.046, 0.018, 0.033, 0.003, -0.002, 0.3790, 0); box(c, M.plasticGrey, 0.030, 0.002, 0.022, -0.003, 0.3885, 0);
    rbox(c, M.plastic, 0.016, 0.012, 0.017, 0.0025, 0.0265, 0.3780, 0); rbox(c, M.plasticGrey, 0.010, 0.010, 0.013, 0.002, 0.0375, 0.3780, 0);
    // fixing ear on the round base, beside the plug
    extrude(c, M.plastic, shape(hullOfCircles([[0, 0, 0.0120], [COIL.ear[0], -COIL.ear[1], 0.0072]], 16)), 0.005, 'y', 0, 0.3690, 0);
    hex(c, M.steelDark, 0.0036, 0.0055, 'y', COIL.ear[0], 0.3738, COIL.ear[1]);
    cyl(cc, alu, 0.0052, 0.0060, 0.011, 'y', q.screw[0], 0.3608, q.screw[2], 14);
  });
  return { OF };
}

// ---------------------------------------------------------------- belt drives
// Exact arcs and straights round a row of pulleys, taken anticlockwise. Same pulley convention as beltPath.
// at(s) gives [x, y, nx, ny]: a point on the inner face of the belt and the normal towards its back.
function beltTrack(pulleys, thick) {
  const n = pulleys.length, R = (p) => (p.s > 0 ? p.r : -(p.r + thick)), tang = [], segs = [], arcs = [];
  for (let i = 0; i < n; i++) {
    const A = pulleys[i], B = pulleys[(i + 1) % n], R1 = R(A), R2 = R(B), dx = B.x - A.x, dy = B.y - A.y, D = Math.hypot(dx, dy);
    const ux = dx / D, uy = dy / D, a = (R1 - R2) / D, b = -Math.sqrt(Math.max(0, 1 - a * a)), nx = a * ux - b * uy, ny = a * uy + b * ux;
    tang.push([A.x + R1 * nx, A.y + R1 * ny, B.x + R2 * nx, B.y + R2 * ny]);
  }
  let L = 0;
  for (let i = 0; i < n; i++) {
    const P = pulleys[i], rr = Math.abs(R(P)), tin = tang[(i + n - 1) % n], t = tang[i];
    const a0 = Math.atan2(tin[3] - P.y, tin[2] - P.x); let a1 = Math.atan2(t[1] - P.y, t[0] - P.x);
    if (P.s > 0) while (a1 < a0) a1 += Math.PI * 2; else while (a1 > a0) a1 -= Math.PI * 2;
    segs.push({ s: L, len: Math.abs(a1 - a0) * rr, P, rr, a0, a1 }); arcs.push({ s: L, a0, rr }); L += Math.abs(a1 - a0) * rr;
    const dx = t[2] - t[0], dy = t[3] - t[1], len = Math.hypot(dx, dy);
    segs.push({ s: L, len, x: t[0], y: t[1], dx: dx / len, dy: dy / len }); L += len;
  }
  const at = (s) => {
    s = ((s % L) + L) % L; let i = segs.length - 1; while (i > 0 && segs[i].s > s) i--;
    const g = segs[i], d = s - g.s;
    if (!g.P) return [g.x + g.dx * d, g.y + g.dy * d, g.dy, -g.dx];
    const k = g.P.s, a = g.a0 + (k * d) / g.rr, c = Math.cos(a), q = Math.sin(a);
    return [g.P.x + c * g.rr, g.P.y + q * g.rr, k * c, k * q];
  };
  // sample points: fine round the pulleys, ends only on the straights
  const pts = [];
  for (const g of segs) { const m = g.P ? Math.max(3, Math.ceil(Math.abs(g.a1 - g.a0) / 0.17)) : 1; for (let j = 0; j < m; j++) { const q = at(g.s + (g.len * j) / m); pts.push([q[0], q[1]]); } }
  return { L, at, arcs, pts };
}
// sprocket: toothed ring whose first tooth gap is centred on `phase`
function sprocket(p, mat, N, r, width, phase, z, bore) {
  const pts = [], w = (Math.PI * 2) / N, prof = [[-0.30, -0.00015], [-0.20, -0.0021], [0, -0.0037], [0.20, -0.0021], [0.30, -0.00015]];
  for (let i = 0; i < N; i++) for (const [f, d] of prof) { const a = phase + (i + f) * w; pts.push([Math.cos(a) * (r + d), Math.sin(a) * (r + d)]); }
  return extrude(p, mat, shape(pts, [circlePts(0, 0, bore, Math.min(36, N * 2))]), width, 'z', 0, 0, z);
}
// belt back: plain rubber with a printed line, so you can see it move
function beltMat(kind) {
  const map = canvasTex(1024, 64, (g, w, h) => {
    g.fillStyle = '#141414'; g.fillRect(0, 0, w, h);
    if (kind === 'rib') { g.fillStyle = '#232323'; for (let y = 3; y < h; y += 11) g.fillRect(0, y, w, 4); }
    else { g.fillStyle = '#1b1b1b'; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 3, h); }
    g.fillStyle = '#85857f'; g.font = 'bold 24px Arial'; g.textBaseline = 'middle'; g.fillText('VOLVO', 60, h / 2 + 1); g.fillRect(190, h / 2 - 3, 70, 6); g.fillRect(560, h / 2 - 3, 70, 6);
  });
  return new THREE.MeshStandardMaterial({ color: 0xffffff, map, metalness: 0, roughness: 0.82 });
}

const TZ = E.TZ, BELT_T = 0.004;
// Pulley centres scaled from the factory belt diagram (crank to cam height matched to the model). The cams keep the model's own centres.
export const TP = {
  crank: { x: 0, y: 0, n: 20, s: 1 }, idl: { x: 0.0798, y: 0.1924, r: 0.0235, s: -1 },
  cin: { x: E.CAMX, y: E.CAMY, n: 40, s: 1 }, cex: { x: -E.CAMX, y: E.CAMY, n: 40, s: 1 },
  wp: { x: -0.1015, y: 0.1480, n: 19, s: 1 }, tens: { x: -0.0256, y: 0.1357, r: 0.0245, s: -1 },
};
function buildTiming(PT, crank, anim) {
  const { CAMX, CAMY, BZ1 } = E, S = M.steelDark, order = [TP.crank, TP.idl, TP.cin, TP.cex, TP.wp, TP.tens];
  // tooth pitch: a whole number of teeth has to fit the loop
  let pitch = 0.0090, count = 0, tr;
  for (let i = 0; i < 14; i++) { for (const p of order) if (p.n) p.r = (p.n * pitch) / (Math.PI * 2); tr = beltTrack(order, BELT_T); if (!count) count = Math.round(tr.L / pitch); pitch = tr.L / count; }
  const phase = (i) => { const a = tr.arcs[i]; return a.a0 + (Math.ceil(a.s / pitch) * pitch - a.s) / a.rr; };
  const rc = TP.crank.r, rCam = TP.cin.r;
  // ===== back plate behind the belt
  const pumpOut = (g) => hullOfCircles([[0, 0, 0.0415 + g], ...[[-0.0165, 0.0506], [0.0187, 0.0528], [0.0358, 0.0215], [0.0358, -0.030], [-0.006, -0.048], [-0.042, -0.0237], [-0.046, 0.0187]].map(([x, y]) => [x, y, 0.0072 + g])], 16).map(([x, y]) => [x + TP.wp.x, y + TP.wp.y]);
  const bp = part('eng_tbackplate', 'Timing belt back plate', 'engine',
    'Fixed plate behind the timing belt. Its raised edge keeps the belt area closed off from road dirt, and the plastic front covers fit against it.', PT, { explode: V(0, 0, 0.09) });
  const bpOut = roundPoly([[-0.1545, 0.112], [-0.124, 0.0815], [-0.050, 0.0815], [-0.040, 0.092], [0.034, 0.098], [0.034, 0.178], [0.026, 0.198], [-0.040, 0.203], [-0.051, 0.236], [-0.040, 0.296], [-0.029, 0.316], [-0.026, 0.3725], [-0.1445, 0.3725], [-0.1445, 0.300], [-0.1545, 0.250]], 3, 0.010);
  cast(bp, M.aluDarkCut, shape(bpOut, [pumpOut(0.0012), circlePts(-CAMX, CAMY, 0.0345, 24)]), 0.003, 'z', 0, 0, BZ1 + 0.0021);
  const rim = [[-0.1445, 0.3725], [-0.1445, 0.300], [-0.1545, 0.250], [-0.1545, 0.118], [-0.1475, 0.1052], [-0.1295, 0.0868], [-0.1175, 0.0815], [-0.050, 0.0815]];
  cast(bp, M.aluDarkCut, shape([...rim, ...rim.map(([x, y], i) => [x + (i < 4 ? 0.003 : i < 6 ? 0.0021 : 0), y + (i < 4 ? 0 : i < 6 ? 0.0021 : 0.003)]).reverse()]), 0.041, 'z', 0, 0, BZ1 + 0.024);
  for (const [x, y] of [[-0.135, 0.280], [-0.143, 0.200], [-0.134, 0.104], [-0.066, 0.092], [0.020, 0.186]]) hex(bp, S, 0.0032, 0.0055, 'z', x, y, BZ1 + 0.0036);
  // ===== belt: smooth back, separate round teeth that run along the path
  const tbP = part('eng_tbelt', 'Timing belt', 'engine',
    'Toothed rubber belt that keeps both camshafts exactly in step with the crankshaft. It runs up past the idler, over the two cam pulleys, down round the water pump and back past the tensioner. If it breaks, the valves can hit the pistons, so it is changed on schedule.', PT,
    { explode: V(0, 0, 0.18), specs: { Drives: 'Both camshafts and the water pump', 'Cam speed': 'Half crankshaft speed' } });
  const tMat = beltMat('tooth'), rep = Math.round(tr.L / 0.26);
  dyn(addMesh(tbP, beltGeo(tr.pts, 0.023, BELT_T, TZ, tr.L / rep), tMat)); anim.belts.push({ mat: tMat, r: rc, pitch: tr.L / rep });
  const half = [[-0.0026, 0.0002], [-0.0021, -0.0021], [0, -0.0032], [0.0021, -0.0021], [0.0026, 0.0002]];
  const tooth = new THREE.ExtrudeGeometry(shape(half), { depth: 0.0229, bevelEnabled: false }); tooth.translate(0, 0, -0.01145);
  const teeth = new THREE.InstancedMesh(tooth, M.rubber, count); teeth.frustumCulled = false; tbP.add(teeth);
  anim.tracks.push({ at: tr.at, mesh: teeth, n: count, pitch, v: rc, z: TZ });
  // ===== crankshaft sprocket with its bolted flange (turns with the crank)
  sprocket(crank, M.steel, 20, rc, 0.0265, phase(0), TZ, 0.0205);
  const nose = [];
  for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, k = Math.pow(Math.abs(Math.cos(2 * a)), 3); nose.push([Math.cos(a) * (0.0365 + 0.0055 * k), Math.sin(a) * (0.0365 + 0.0055 * k)]); }
  extrude(crank, S, shape(nose, [circlePts(0, 0, 0.0205, 20)]), 0.0085, 'z', 0, 0, TZ + 0.0178);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; cyl(crank, M.iron, 0.0040, 0.0040, 0.0006, 'z', Math.cos(a) * 0.0335, Math.sin(a) * 0.0335, TZ + 0.0221, 10); }
  // ===== inlet cam sprocket with the variable timing unit
  const cinP = part('eng_cvvt', 'Inlet cam pulley and VVT unit', 'engine', 'Toothed pulley on the inlet camshaft with the variable valve timing unit built into it. Oil pressure inside the unit turns the camshaft slightly ahead of the pulley or back again.', PT, { explode: V(0.05, 0.30, 0.22), specs: { Teeth: '40 (model)', Speed: 'Half crankshaft speed' } });
  const cin = dyn(grp(cinP, CAMX, CAMY, 0)), web = circlePts(0, 0, rCam - 0.0088, 40);
  sprocket(cin, S, 40, rCam, 0.0265, phase(2), TZ, rCam - 0.0092);
  const slots = Array.from({ length: 5 }, (_, i) => { const a = 0.35 + (i / 5) * Math.PI * 2; return [...circlePts(0, 0, rCam - 0.0125, 7, a, a + 0.72), ...circlePts(0, 0, rCam - 0.0165, 7, a + 0.62, a - 0.10)]; });
  extrude(cin, S, shape(web, slots), 0.0050, 'z', 0, 0, TZ + 0.0098);
  cyl(cin, M.aluDark, 0.0430, 0.0430, 0.0260, 'z', 0, 0, TZ - 0.0060, 28);
  lathe(cin, M.steel, [[0, 0.0128], [0.0045, 0.0128], [0.0045, 0.0165], [0.0140, 0.0165], [0.0150, 0.0150], [0.0150, 0.0118], [0, 0.0118]], 'z', 0, 0, TZ, 22);
  for (let i = 0; i < 6; i++) { const a = 0.2 + (i / 6) * Math.PI * 2; cyl(cin, M.steel, 0.0022, 0.0022, 0.0010, 'z', Math.cos(a) * 0.0290, Math.sin(a) * 0.0290, TZ + 0.0126, 8); }
  // ===== exhaust cam sprocket
  const cexP = part('eng_campulex', 'Exhaust cam pulley', 'engine', 'Toothed pulley on the end of the exhaust camshaft, held by three bolts. It has twice as many teeth as the crankshaft pulley, so the camshaft turns at half speed.', PT, { explode: V(-0.05, 0.30, 0.22), specs: { Teeth: '40 (model)', Speed: 'Half crankshaft speed' } });
  const cex = dyn(grp(cexP, -CAMX, CAMY, 0));
  sprocket(cex, S, 40, rCam, 0.0265, phase(3), TZ, rCam - 0.0092);
  extrude(cex, S, shape(web, [...Array.from({ length: 7 }, (_, i) => circlePts(Math.cos(0.25 + (i / 7) * Math.PI * 2) * 0.0355, Math.sin(0.25 + (i / 7) * Math.PI * 2) * 0.0355, 0.0080, 12)), circlePts(0, 0, 0.0062, 12)]), 0.0050, 'z', 0, 0, TZ + 0.0088);
  ring(cex, S, 0.0062, 0.0200, 0.0185, 'z', 0, 0, TZ - 0.0030, 24);
  for (let i = 0; i < 3; i++) { const a = 1.1 + (i / 3) * Math.PI * 2; hex(cex, M.steel, 0.0040, 0.0062, 'z', Math.cos(a) * 0.0128, Math.sin(a) * 0.0128, TZ + 0.0113); }
  // paint marks that line up with the marks on the cover when cylinder 1 is at the top
  for (const c of [cin, cex]) box(c, M.yellow, 0.0016, 0.0075, 0.0006, 0, rCam - 0.0068, TZ + 0.0136);
  box(crank, M.yellow, 0.0016, 0.0070, 0.0006, 0.0052, 0.0385, TZ + 0.0222);
  // ===== tensioner: roller on an eccentric, pointer and fork
  const tn = TP.tens, tnP = part('eng_tensioner', 'Timing belt tensioner', 'engine', 'Spring-loaded roller pressing on the smooth back of the belt. When a new belt is fitted, the mechanic turns the eccentric with an Allen key until the pointer sits between the two prongs.', PT, { explode: V(-0.03, -0.02, 0.24), specs: { 'Setting tool': '6 mm Allen key' } });
  const tnR = dyn(grp(tnP, tn.x, tn.y, 0));
  lathe(tnR, M.steel, [[0.0170, TZ - 0.0130], [tn.r, TZ - 0.0130], [tn.r, TZ + 0.0125], [tn.r - 0.0010, TZ + 0.0135], [0.0215, TZ + 0.0135], [0.0208, TZ + 0.0120], [0.0165, TZ + 0.0120], [0.0165, TZ + 0.0095], [0.0100, TZ + 0.0095]].map(([a, b]) => [a, b]), 'z', 0, 0, 0, 32);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; cyl(tnR, S, 0.0016, 0.0016, 0.0010, 'z', Math.cos(a) * 0.0188, Math.sin(a) * 0.0188, TZ + 0.0121, 8); }
  cast(tnP, M.alu, shape(hullOfCircles([[0, 0, 0.0128], [-0.0115, -0.0045, 0.0052]], 18), [circlePts(-0.0112, -0.0042, 0.0026, 6)]), 0.0045, 'z', tn.x, tn.y, TZ + 0.0120);
  hex(tnP, M.steel, 0.0060, 0.0085, 'z', tn.x + 0.0012, tn.y + 0.0004, TZ + 0.0142);
  cyl(tnP, S, 0.0105, 0.0105, 0.0290, 'z', tn.x, tn.y, TZ - 0.0065, 16);
  cast(tnP, M.alu, shape(hullOfCircles([[0, 0, 0.0195], [0.0265, 0.0245, 0.0062], [-0.012, 0.040, 0.004], [0.013, 0.040, 0.004]], 14)), 0.0035, 'z', tn.x, tn.y, BZ1 + 0.0058);
  for (const [x, h] of [[-0.0105, 0.0135], [0.0035, 0.0135], [0.0125, 0.0070]]) box(tnP, M.steel, 0.0036, h, 0.0040, tn.x + x, tn.y + 0.0405 + h / 2, BZ1 + 0.0075);
  box(tnP, M.steel, 0.0270, 0.0060, 0.0040, tn.x + 0.0005, tn.y + 0.0400, BZ1 + 0.0075);
  box(tnP, M.yellow, 0.0046, 0.0150, 0.0024, tn.x - 0.0035, tn.y + 0.0430, BZ1 + 0.0105, 0, 0, 0.05);
  hex(tnP, S, 0.0034, 0.0060, 'z', tn.x + 0.0265, tn.y + 0.0245, BZ1 + 0.0075);
  // ===== idler on its three-bolt bracket
  const id = TP.idl, idP = part('eng_idler', 'Timing belt idler pulley', 'engine', 'Smooth roller that turns the belt in towards the crankshaft on the front side. It carries no load of its own but its bearing wears, so it is renewed with the belt.', PT, { explode: V(0.05, -0.02, 0.24) });
  cast(idP, M.aluCut, shape(hullOfCircles([[id.x, id.y, 0.0150], [id.x - 0.0470, id.y + 0.0130, 0.0085], [id.x - 0.0060, id.y - 0.0380, 0.0085], [id.x + 0.0140, id.y + 0.0060, 0.0120]], 16)), 0.0060, 'z', 0, 0, BZ1 + 0.0045);
  for (const [x, y] of [[-0.0470, 0.0130], [-0.0060, -0.0380]]) hex(idP, S, 0.0042, 0.0070, 'z', id.x + x, id.y + y, BZ1 + 0.0075);
  const idR = dyn(grp(idP, id.x, id.y, 0));
  lathe(idR, M.steel, [[0.0060, TZ - 0.0130], [id.r, TZ - 0.0130], [id.r, TZ + 0.0125], [id.r - 0.0010, TZ + 0.0135], [0.0175, TZ + 0.0135], [0.0160, TZ + 0.0090], [0.0095, TZ + 0.0090], [0.0095, TZ + 0.0060]], 'z', 0, 0, 0, 32);
  hex(idP, M.steel, 0.0058, 0.0080, 'z', id.x, id.y, TZ + 0.0060); cyl(idP, S, 0.0088, 0.0088, 0.0240, 'z', id.x, id.y, TZ - 0.0060, 14);
  // ===== water pump: ribbed housing, seven bolts, toothed drive
  const wp = TP.wp, wpP = part('eng_wpump', 'Water pump', 'cooling', 'Driven by the teeth of the timing belt, it pushes coolant round the block, cylinder head, heater and radiator. It is usually renewed at the same time as the belt because you have to take the belt off to reach it.', PT, { explode: V(-0.08, 0, 0.16), specs: { Fixings: 'Seven bolts', Drive: 'Timing belt' } });
  cast(wpP, M.aluCut, shape(pumpOut(0)), 0.0060, 'z', 0, 0, BZ1 + 0.0031);
  ring(wpP, M.aluCut, 0.0385, 0.0415, 0.0030, 'z', wp.x, wp.y, BZ1 + 0.0075, 30); cyl(wpP, M.aluCut, 0.0175, 0.0215, 0.0060, 'z', wp.x, wp.y, BZ1 + 0.0085, 24);
  for (const [x, y] of [[-0.0165, 0.0506], [0.0187, 0.0528], [0.0358, 0.0215], [0.0358, -0.030], [-0.006, -0.048], [-0.042, -0.0237], [-0.046, 0.0187]]) {
    const a = Math.atan2(y, x), R = Math.hypot(x, y); cyl(wpP, M.aluCut, 0.0070, 0.0072, 0.0030, 'z', wp.x + x, wp.y + y, BZ1 + 0.0075, 12); hex(wpP, S, 0.0034, 0.0060, 'z', wp.x + x, wp.y + y, BZ1 + 0.0090);
    box(wpP, M.aluCut, R - 0.022, 0.0030, 0.0034, wp.x + Math.cos(a) * (R + 0.016) / 2, wp.y + Math.sin(a) * (R + 0.016) / 2, BZ1 + 0.0074, 0, 0, a);
  }
  const wpR = dyn(grp(wpP, wp.x, wp.y, 0));
  sprocket(wpR, S, 19, wp.r, 0.0255, phase(4), TZ, wp.r - 0.0065); cyl(wpR, S, wp.r - 0.0060, wp.r - 0.0060, 0.0030, 'z', 0, 0, TZ + 0.0112, 24);
  cyl(wpR, M.steel, 0.0082, 0.0082, 0.0290, 'z', 0, 0, TZ - 0.0008, 16); cyl(wpR, S, wp.r + 0.0022, wp.r + 0.0022, 0.0012, 'z', 0, 0, TZ - 0.0134, 26);
  // turns per crank turn; rollers on the back of the belt go the other way
  anim.pulleys.push({ m: cin, k: -0.5 }, { m: cex, k: -0.5 }, { m: wpR, k: -20 / 19 }, { m: tnR, k: rc / (tn.r + BELT_T) }, { m: idR, k: rc / (id.r + BELT_T) });
  for (const g of [cin, cex, wpR, tnR, idR]) bake(g);
  return { rCam, rc };
}

// front and upper covers over the timing belt
function buildTimingCovers(PT) {
  const { CAMX, CAMY } = E, P = M.plasticCut, S = M.steelDark, ZF = 0.3230, R = 0.0735;
  const deg = (cx, cy, r, a, b, n) => Array.from({ length: n + 1 }, (_, i) => { const t = (a + ((b - a) * i) / n) * D2R; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r]; });
  const tcP = part('eng_tcover', 'Timing belt cover', 'engine',
    'Plastic front cover that keeps dirt, oil and water off the timing belt. The hole in the middle lets the engine mount bracket through. It comes off after the mount and the upper cover.', PT,
    { explode: V(0, 0, 0.34), specs: { Material: 'Moulded plastic' } });
  const right = [[0.0640, 0.0590], [0.0640, 0.1470], ...deg(TP.idl.x, TP.idl.y, 0.0345, -100, 48, 8), [0.1010, 0.2420], [0.1380, 0.2960], [0.1435, 0.3140]];
  const lobes = [...deg(CAMX, CAMY, R, 0, 90, 8), ...deg(-CAMX, CAMY, R, 90, 180, 8)];
  const left = [[-0.1435, 0.3000], [-0.1550, 0.2500], [-0.1550, 0.1140], [-0.1240, 0.0790], [-0.0600, 0.0790]];
  const outline = [...deg(0, 0, 0.0765, 128, 50, 10), ...right, ...lobes, ...left];
  const hole = (g) => hullOfCircles([[0, 0.3000, 0.0140 + g], [-0.0310, 0.2210, 0.0140 + g], [0.0330, 0.2210, 0.0150 + g], [0.0440, 0.2520, 0.0110 + g]], 20);
  cast(tcP, P, shape(outline, [hole(0)]), 0.0028, 'z', 0, 0, ZF);
  // raised rim round the mount opening, raised panel over the two cam pulleys
  cast(tcP, P, shape(hole(0.0030), [hole(0.0004)]), 0.0130, 'z', 0, 0, ZF - 0.0030);
  const r2 = R - 0.0085, panel = [...deg(CAMX, CAMY, r2, -128, 90, 14), ...deg(-CAMX, CAMY, r2, 90, 308, 14), [-0.0200, 0.3080], [-0.0120, 0.3200], [0.0120, 0.3200], [0.0200, 0.3080]];
  cast(tcP, P, shape(panel), 0.0030, 'z', 0, 0, ZF + 0.0024, 0.0008);
  // bulges for the pump, tensioner and idler
  lathe(tcP, P, [[0, 0.0040], [0.0215, 0.0040], [0.0235, 0.0052], [0.0275, 0.0052], [0.0300, 0.0036], [0.0315, 0.0010]], 'z', TP.wp.x, TP.wp.y, ZF, 28);
  lathe(tcP, P, [[0, 0.0050], [0.0120, 0.0046], [0.0140, 0.0030], [0.0155, 0.0010]], 'z', TP.tens.x, TP.tens.y, ZF, 22);
  cast(tcP, P, shape(circlePts(TP.idl.x, TP.idl.y, 0.0280, 26)), 0.0024, 'z', 0, 0, ZF + 0.0024);
  // stepped edge that follows the belt down the left side
  const step = [[-0.1290, 0.2960], [-0.1390, 0.2400], [-0.1385, 0.1300], [-0.1160, 0.0985], [-0.0720, 0.0985], [-0.0580, 0.0860]];
  cast(tcP, P, shape([...step, ...step.map(([x, y]) => [x + 0.0042, y + 0.0030]).reverse()]), 0.0020, 'z', 0, 0, ZF + 0.0022);
  // side wall back to the engine on the front side
  const wall = [...right, ...deg(CAMX, CAMY, R, 0, 24, 2)], inw = wall.map(([x, y], i) => { const a = wall[Math.max(0, i - 1)], b = wall[Math.min(wall.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [x - ((b[1] - a[1]) / l) * 0.0026, y + ((b[0] - a[0]) / l) * 0.0026]; });
  cast(tcP, P, shape([...wall, ...inw.reverse()]), 0.0400, 'z', 0, 0, ZF - 0.0210);
  for (const [x, y] of [[0.0010, 0.2045], [-0.1480, 0.2280], [-0.1400, 0.1020], [0.1060, 0.1780]]) { cyl(tcP, P, 0.0062, 0.0062, 0.0040, 'z', x, y, ZF + 0.0010, 12); hex(tcP, S, 0.0030, 0.0052, 'z', x, y, ZF + 0.0030); }

  // ===== upper cover
  const up = part('eng_tcovertop', 'Upper timing belt cover', 'engine',
    'Black plastic cap over the top of the timing belt, with a collar round the oil filler. Two screws hold it, and lifting it off shows the cam pulleys and their timing marks.', PT, { explode: V(0, 0.40, 0.22) });
  const RU = R + 0.0030, arch = (g) => [[-CAMX - RU - 0.0030 + g, 0.3340], ...deg(-CAMX, CAMY, RU - g, 178, 90, 9), [-0.0370, CAMY + RU - g], [-0.0345, CAMY + RU + 0.0040 - g], [0.0345, CAMY + RU + 0.0040 - g], [0.0370, CAMY + RU - g], ...deg(CAMX, CAMY, RU - g, 90, 2, 9), [CAMX + RU + 0.0030 - g, 0.3340]];
  cast(up, P, shape([...arch(0), ...arch(0.0026).reverse()]), 0.0700, 'z', 0, 0, 0.2855);
  // the part that reaches back over the cam cover, up to the filler collar
  const cut = (pts) => { const o = pts.filter(([x]) => x < 0.0500), y = pts.filter(([x]) => x < 0.0660).pop()[1]; return [...o, [0.0530, y]]; };
  cast(up, P, shape([...cut(arch(0)), ...cut(arch(0.0026)).reverse()]), 0.0430, 'z', 0, 0, 0.2300);
  // front lip that overlaps the front cover
  const lip = arch(-0.0014), lin = arch(0.0004); cast(up, P, shape([...lip, ...lin.reverse()]), 0.0070, 'z', 0, 0, 0.3190);
  // collar round the oil filler
  const FX = 0.094, FZ = 0.212, seg = 26, a0 = 0.35, span = 4.35, col = [];
  for (const [r, y] of [[0.0350, 0.3920], [0.0350, 0.4235], [0.0362, 0.4245], [0.0385, 0.4245], [0.0400, 0.4230], [0.0405, 0.3920]]) col.push([r, y]);
  const rings = Array.from({ length: seg + 1 }, (_, i) => { const a = a0 + (span * i) / seg; return col.map(([r, y]) => [FX + Math.sin(a - 1.10) * r, y, FZ + Math.cos(a - 1.10) * r]); });
  skin(up, P, rings, { crease: [0, 1, 2, 3, 4, 5] });
  const fillet = (sx) => { const pts = []; for (let i = 0; i <= 8; i++) { const a = (sx > 0 ? lerp(0, 90, i / 8) : lerp(180, 90, i / 8)) * D2R; pts.push([FX + Math.cos(a) * 0.0390, -(FZ + Math.sin(a) * 0.0390)]); } pts.push([FX + sx * 0.0390, -(FZ + 0.0410)]); return pts; };
  cast(up, P, shape(fillet(-1)), 0.0026, 'y', 0, 0.4205, 0);
  cast(up, P, shape(fillet(1)), 0.0026, 'y', 0, 0.4015, 0);
  for (const [x, z] of [[-0.1000, 0.2190], [0.0420, 0.2190]]) { cyl(up, P, 0.0075, 0.0085, 0.0060, 'y', x, x < 0 ? 0.4135 : 0.4235, z, 14); hex(up, S, 0.0032, 0.0050, 'y', x, x < 0 ? 0.4163 : 0.4263, z); }
}

// ---------------------------------------------------------------- accessory drive
// Two belts: crankshaft to compressor, then compressor to alternator, each with its own tensioner, as in the
// factory belt pictures and the two part numbers in research/Part-numbers.csv. Centres are fitted to the bay.
export const AP = {
  AZ1: E.AZ, AZ2: 0.3260, crank: { x: 0, y: 0, r: 0.0705, s: 1 }, ac: { x: 0.1680, y: -0.0700, r: 0.0550, s: 1 }, t1: { x: 0.1062, y: 0.0060, r: 0.0280, s: -1 },
  alt: { x: 0.2000, y: 0.2200, r: 0.0280, s: 1 }, t2: { x: 0.1120, y: 0.0980, r: 0.0280, s: -1 }, p1: [0.1600, 0.0210], p2: [0.1240, 0.0600],
};
function buildAccessories(PT, anim) {
  const { AZ1, AZ2, crank: CR0, ac, t1, alt, t2, p1, p2 } = AP, S = M.steelDark, T = 0.0045;
  const vees = (r, z, n = 5) => Array.from({ length: 2 * n + 1 }, (_, i) => [i % 2 ? r - 0.0022 : r, z - 0.0089 + (i * 0.0178) / (2 * n)]);
  // ===== vibration damper
  const dmP = part('eng_damper', 'Crankshaft pulley and vibration damper', 'engine',
    'Drives the front accessory belt. A layer of rubber between the hub and the heavy outer ring soaks up twisting vibration from the crankshaft. Four bolts hold it to the crankshaft pulley hub.', PT, { explode: V(0, 0, 0.42), specs: { Fixings: 'Four bolts and a centre nut behind' } });
  const dm = dyn(grp(dmP));
  lathe(dm, M.iron, [[0.0585, AZ1 - 0.0125], [0.0690, AZ1 - 0.0125], [0.0705, AZ1 - 0.0110], ...vees(CR0.r, AZ1), [0.0705, AZ1 + 0.0110], [0.0692, AZ1 + 0.0125], [0.0640, AZ1 + 0.0130], [0.0625, AZ1 + 0.0118], [0.0605, AZ1 + 0.0118], [0.0590, AZ1 + 0.0130], [0.0525, AZ1 + 0.0130], [0.0508, AZ1 + 0.0115], [0.0508, AZ1 - 0.0230]], 'z', 0, 0, 0, 40);
  lathe(dm, S, [[0.0190, AZ1 - 0.0292], [0.0515, AZ1 - 0.0292], [0.0515, AZ1 - 0.0225], [0.0480, AZ1 - 0.0232], [0.0240, AZ1 - 0.0232], [0.0215, AZ1 - 0.0212], [0.0190, AZ1 - 0.0212], [0.0190, AZ1 - 0.0292]], 'z', 0, 0, 0, 36);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; hex(dm, M.steel, 0.0046, 0.0075, 'z', Math.cos(a) * 0.0335, Math.sin(a) * 0.0335, AZ1 - 0.0232); }
  cyl(dm, M.iron, 0.0195, 0.0195, 0.0010, 'z', 0, 0, AZ1 - 0.0278, 24); hex(dm, S, 0.0134, 0.0120, 'z', 0, 0, AZ1 - 0.0282); cyl(dm, M.steel, 0.0108, 0.0108, 0.0210, 'z', 0, 0, AZ1 - 0.0180, 16);
  cyl(dm, M.rubber, 0.0032, 0.0032, 0.0006, 'z', 0.0265, 0.0235, AZ1 - 0.0230, 10);
  // ===== belts
  const bMat = beltMat('rib');
  const run = (id, nm, desc, order, z, ex) => {
    const p = part(id, nm, 'engine', desc, PT, { explode: ex }), tr = beltTrack(order, T), rep = Math.max(2, Math.round(tr.L / 0.24)), mat = bMat.clone(); mat.map = bMat.map.clone(); mat.map.needsUpdate = true;
    dyn(addMesh(p, beltGeo(tr.pts, 0.0205, T, z, tr.L / rep), mat)); anim.belts.push({ mat, r: CR0.r, pitch: tr.L / rep });
    return tr;
  };
  run('eng_auxbelt', 'Air conditioning drive belt', 'Ribbed belt from the crankshaft pulley to the front half of the double pulley on the air conditioning compressor. The power steering pump on this car is electric, so no belt goes to it.', [CR0, ac, t1], AZ1, V(0.06, -0.02, 0.52));
  run('eng_altbelt', 'Alternator drive belt', 'Second ribbed belt. It takes its drive from the back half of the compressor pulley and spins the alternator, so if the front belt breaks the battery stops charging too.', [ac, alt, t2], AZ2, V(0.12, 0.06, 0.34));
  // ===== tensioners: roller on a sprung arm
  const arm = (p, a, b, ra, rb, w, z, mat) => cast(p, mat, shape(hullOfCircles([[...a, ra], [...b, rb]], 20)), w, 'z', 0, 0, z, 0.0008);
  const at1 = part('eng_auxtens', 'Air conditioning belt tensioner', 'engine', 'Sprung arm with a smooth roller that presses on the back of the front belt and keeps it tight by itself.', PT, { explode: V(0.14, 0.05, 0.40) });
  const r1 = dyn(grp(at1, t1.x, t1.y, 0));
  lathe(r1, M.plastic, [[0.0080, AZ1 - 0.0112], [0.0265, AZ1 - 0.0112], [t1.r, AZ1 - 0.0100], [t1.r, AZ1 + 0.0100], [0.0268, AZ1 + 0.0112], [0.0240, AZ1 + 0.0112], [0.0228, AZ1 + 0.0085], [0.0100, AZ1 + 0.0085]], 'z', 0, 0, 0, 32);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; cyl(r1, M.plasticGrey, 0.0026, 0.0026, 0.0008, 'z', Math.cos(a) * 0.0165, Math.sin(a) * 0.0165, AZ1 + 0.0088, 8); }
  arm(at1, [t1.x, t1.y], p1, 0.0110, 0.0195, 0.0070, AZ1 + 0.0160, M.alu);
  cyl(at1, M.alu, 0.0205, 0.0215, 0.0420, 'z', p1[0], p1[1], AZ1 - 0.0080, 26); ring(at1, M.alu, 0.0130, 0.0195, 0.0050, 'z', p1[0], p1[1], AZ1 + 0.0215, 24);
  hex(at1, M.steel, 0.0062, 0.0100, 'z', p1[0], p1[1], AZ1 + 0.0195); hex(at1, M.steel, 0.0044, 0.0060, 'z', t1.x, t1.y, AZ1 + 0.0200); cyl(at1, S, 0.0080, 0.0080, 0.0180, 'z', t1.x, t1.y, AZ1 + 0.0040, 12);
  cyl(at1, M.alu, 0.0065, 0.0065, 0.0070, 'z', p1[0] - 0.0060, p1[1] + 0.0230, AZ1 + 0.0160, 10); hex(at1, S, 0.0030, 0.0040, 'z', p1[0] - 0.0060, p1[1] + 0.0230, AZ1 + 0.0195);
  const at2 = part('eng_alttens', 'Alternator belt tensioner', 'engine', 'Second sprung tensioner, tucked behind the first one. Its ribbed roller presses on the back of the alternator belt.', PT, { explode: V(0.02, 0.10, 0.26) });
  const r2 = dyn(grp(at2, t2.x, t2.y, 0));
  lathe(r2, M.plastic, [[0.0060, AZ2 - 0.0112], [0.0265, AZ2 - 0.0112], [t2.r, AZ2 - 0.0100], [t2.r, AZ2 + 0.0100], [0.0268, AZ2 + 0.0112], [0.0252, AZ2 + 0.0112], [0.0245, AZ2 + 0.0092], [0.0180, AZ2 + 0.0092], [0.0165, AZ2 + 0.0112], [0.0040, AZ2 + 0.0122], [0, AZ2 + 0.0122]], 'z', 0, 0, 0, 32);
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; box(r2, M.plastic, 0.0075, 0.0014, 0.0022, Math.cos(a) * 0.0212, Math.sin(a) * 0.0212, AZ2 + 0.0103, 0, 0, a); }
  arm(at2, [t2.x, t2.y], p2, 0.0100, 0.0180, 0.0065, AZ2 - 0.0165, M.alu);
  cyl(at2, M.alu, 0.0190, 0.0205, 0.0320, 'z', p2[0], p2[1], AZ2 - 0.0290, 24); ring(at2, M.alu, 0.0110, 0.0180, 0.0030, 'z', p2[0], p2[1], AZ2 - 0.0122, 22);
  hex(at2, M.steel, 0.0058, 0.0080, 'z', p2[0], p2[1], AZ2 - 0.0140); cyl(at2, M.alu, 0.0065, 0.0065, 0.0060, 'z', p2[0] - 0.0215, p2[1] + 0.0080, AZ2 - 0.0165, 10); hex(at2, S, 0.0030, 0.0040, 'z', p2[0] - 0.0215, p2[1] + 0.0080, AZ2 - 0.0135);
  // ===== alternator
  const altP = part('eng_alt', 'Alternator', 'electrical', 'Belt-driven generator that charges the battery and powers everything electrical while the engine runs, at about 14 volts. The slots let its built-in fans blow cooling air through.', PT, { explode: V(0.30, 0.05, 0.08) });
  const ax = alt.x, ay = alt.y, z0 = 0.150, z1 = 0.303;
  lathe(altP, M.alu, [[0, z0 + 0.012], [0.040, z0 + 0.012], [0.052, z0 + 0.015], [0.0605, z0 + 0.024], [0.0625, z0 + 0.030], [0.0625, z0 + 0.062]], 'z', ax, ay, 0, 36);
  ring(altP, S, 0.050, 0.0605, 0.020, 'z', ax, ay, z0 + 0.0715, 36);
  lathe(altP, M.alu, [[0.0625, z0 + 0.081], [0.0625, z1 - 0.026], [0.0605, z1 - 0.019], [0.0560, z1 - 0.014], [0.0480, z1 - 0.012], [0.0300, z1 - 0.010], [0.0270, z1 - 0.004], [0.0180, z1 - 0.003], [0.0180, z1 + 0.003], [0, z1 + 0.003]], 'z', ax, ay, 0, 36);
  for (let i = 0; i < 18; i++) { // cooling slots round both housings and in the front face
    const a = ((i + 0.5) / 18) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    box(altP, M.plastic, 0.0012, 0.0060, 0.0230, ax + c * 0.0622, ay + s * 0.0622, z0 + 0.0440, 0, 0, a); box(altP, M.plastic, 0.0012, 0.0060, 0.0280, ax + c * 0.0622, ay + s * 0.0622, z1 - 0.0460, 0, 0, a);
    box(altP, M.plastic, 0.0170, 0.0060, 0.0012, ax + c * 0.0415, ay + s * 0.0415, z1 - 0.0112, 0, 0, a);
  }
  lathe(altP, M.plastic, [[0, z0 - 0.010], [0.042, z0 - 0.010], [0.048, z0 - 0.004], [0.049, z0 + 0.014]], 'z', ax, ay, 0, 30);
  rbox(altP, M.plastic, 0.026, 0.024, 0.020, 0.004, ax + 0.010, ay + 0.040, z0 - 0.006); cyl(altP, M.steel, 0.0035, 0.0035, 0.016, 'z', ax - 0.026, ay + 0.028, z0 - 0.016, 10); hex(altP, M.steel, 0.0046, 0.006, '-z', ax - 0.026, ay + 0.028, z0 - 0.012);
  for (const [dx, dy] of [[-0.052, 0.047], [-0.044, -0.055]]) for (const z of [z0 + 0.040, z1 - 0.030]) { extrude(altP, M.alu, shape(hullOfCircles([[ax + dx, ay + dy, 0.0105], [ax + dx * 0.62, ay + dy * 0.62, 0.0170]], 14)), 0.016, 'z', 0, 0, z); }
  for (const [dx, dy] of [[-0.052, 0.047], [-0.044, -0.055]]) { cyl(altP, S, 0.0050, 0.0050, 0.110, 'z', ax + dx, ay + dy, (z0 + z1) / 2 + 0.004, 10); hex(altP, S, 0.0055, 0.0080, 'z', ax + dx, ay + dy, z1 - 0.022); }
  const altPul = dyn(grp(altP, ax, ay, 0));
  lathe(altPul, S, [[0, AZ2 - 0.0110], [0.0295, AZ2 - 0.0110], [0.0295, AZ2 - 0.0095], ...vees(alt.r, AZ2), [0.0295, AZ2 + 0.0095], [0.0295, AZ2 + 0.0110], [0.0230, AZ2 + 0.0110], [0.0215, AZ2 + 0.0070], [0.0100, AZ2 + 0.0070], [0, AZ2 + 0.0070]], 'z', 0, 0, 0, 28);
  hex(altPul, M.steel, 0.0075, 0.0100, 'z', 0, 0, AZ2 + 0.0070);
  // ===== air conditioning compressor
  const acP = part('eng_ac', 'Air conditioning compressor', 'cooling', 'Pumps refrigerant round the air conditioning system. Its double pulley always turns with the crankshaft; a magnetic clutch on the front only locks the pump to it when the A/C is switched on.', PT, { explode: V(0.30, -0.08, 0.08) });
  const cx = ac.x, cy = ac.y;
  lathe(acP, M.alu, [[0, 0.128], [0.036, 0.128], [0.048, 0.132], [0.0520, 0.137], [0.0520, 0.163], [0.0545, 0.164], [0.0545, 0.172], [0.0520, 0.173], [0.0520, 0.214], [0.0545, 0.215], [0.0545, 0.223], [0.0520, 0.224], [0.0520, 0.268], [0.0545, 0.269], [0.0545, 0.277], [0.0500, 0.281], [0.0420, 0.300], [0.0420, 0.311], [0, 0.311]], 'z', cx, cy, 0, 34);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; hex(acP, S, 0.0034, 0.0055, '-z', cx + Math.cos(a) * 0.0400, cy + Math.sin(a) * 0.0400, 0.1290); }
  for (const [dy, z] of [[0.0480, 0.2460], [0.0480, 0.1850], [-0.0500, 0.2400]]) { cyl(acP, M.alu, 0.0100, 0.0100, 0.062, 'x', cx - 0.026, cy + dy, z, 14); hex(acP, S, 0.0056, 0.0085, 'x', cx + 0.005, cy + dy, z); }
  rbox(acP, M.alu, 0.090, 0.022, 0.034, 0.004, cx + 0.032, cy + 0.0570, 0.2520); for (const x of [0.170, 0.230]) cyl(acP, M.alu, 0.0120, 0.0130, 0.0200, 'y', x, 0.0050, 0.2520, 16);
  rbox(acP, M.plastic, 0.020, 0.016, 0.022, 0.003, cx + 0.040, cy - 0.040, 0.268);
  const acPul = dyn(grp(acP, cx, cy, 0));
  lathe(acPul, M.iron, [[0.0430, AZ2 - 0.0110], [0.0550, AZ2 - 0.0110], ...vees(ac.r, AZ2), [0.0565, AZ2 + 0.0100], [0.0565, AZ1 - 0.0100], ...vees(ac.r, AZ1), [0.0550, AZ1 + 0.0105], [0.0500, AZ1 + 0.0115], [0.0485, AZ1 + 0.0090], [0.0430, AZ1 + 0.0090]], 'z', 0, 0, 0, 36);
  lathe(acPul, S, [[0.0470, AZ1 + 0.0095], [0.0470, AZ1 + 0.0135], [0.0450, AZ1 + 0.0145], [0.0200, AZ1 + 0.0145], [0.0190, AZ1 + 0.0165], [0.0090, AZ1 + 0.0165], [0.0090, AZ1 + 0.0130], [0, AZ1 + 0.0130]], 'z', 0, 0, 0, 32);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; extrude(acPul, M.iron, shape([...circlePts(0, 0, 0.0400, 8, a, a + 1.25), ...circlePts(0, 0, 0.0250, 8, a + 1.25, a)]), 0.0014, 'z', 0, 0, AZ1 + 0.0148); cyl(acPul, M.steel, 0.0036, 0.0036, 0.0022, 'z', Math.cos(a + 0.15) * 0.0325, Math.sin(a + 0.15) * 0.0325, AZ1 + 0.0160, 8); cyl(acPul, M.steel, 0.0036, 0.0036, 0.0022, 'z', Math.cos(a + 1.0) * 0.0325, Math.sin(a + 1.0) * 0.0325, AZ1 + 0.0160, 8); }
  hex(acPul, M.steel, 0.0050, 0.0050, 'z', 0, 0, AZ1 + 0.0130);
  // ===== bracket on the front of the block that carries all of this
  const br = part('eng_accbracket', 'Accessory bracket', 'engine', 'Ribbed aluminium bracket bolted to the front of the block. It carries the alternator at the top, the air conditioning compressor at the bottom and both belt tensioners.', PT, { explode: V(0.18, 0, 0.05), specs: { Fixings: 'Nine bolts in the factory picture' } });
  const plate = (pts, w, x, h = []) => extrude(br, M.aluCut, shape(pts.map(([z, y]) => [-z, y]), h), w, 'x', x, 0, 0); // seen from the front: z to the left
  plate(roundPoly([[0.262, 0.262], [0.130, 0.262], [0.150, 0.150], [0.175, 0.118], [0.216, 0.118], [0.240, 0.150]], 3, 0.014), 0.010, 0.0900);
  plate([[0.216, 0.135], [0.175, 0.135], [0.175, 0.050], [0.216, 0.050]], 0.012, 0.0960);
  plate(roundPoly([[0.280, 0.026], [0.214, 0.026], [0.202, 0.060], [0.112, 0.060], [0.088, -0.045], [0.088, -0.100], [0.280, -0.128]], 3, 0.010), 0.009, 0.1080);
  for (const z of [0.270, 0.196, 0.110]) box(br, M.aluCut, 0.022, 0.110, 0.006, 0.121, -0.036, z); box(br, M.aluCut, 0.018, 0.006, 0.090, 0.119, 0.050, 0.152); for (const y of [-0.022, -0.088]) box(br, M.aluCut, 0.018, 0.006, 0.176, 0.119, y, 0.186);
  box(br, M.aluCut, 0.022, 0.006, 0.200, 0.119, -0.042, 0.186, 0.46, 0, 0); box(br, M.aluCut, 0.022, 0.006, 0.200, 0.119, -0.042, 0.186, -0.46, 0, 0);
  for (const [y, z] of [[0.267, 0.196], [0.165, 0.196]]) for (const dz of [0.040, -0.040]) { rbox(br, M.aluCut, 0.062, 0.022, 0.014, 0.003, 0.122, y, z + 0.028 + dz * 0.62); }
  for (const [z, y] of [[0.248, 0.246], [0.146, 0.246], [0.196, 0.134]]) { cyl(br, M.aluCut, 0.0105, 0.0120, 0.010, 'x', 0.0970, y, z, 14); hex(br, S, 0.0052, 0.0080, 'x', 0.1018, y, z); }
  for (const [z, y] of [[0.266, 0.008], [0.124, 0.044], [0.266, -0.106], [0.104, -0.080]]) { cyl(br, M.aluCut, 0.0100, 0.0110, 0.012, 'x', 0.1170, y, z, 14); hex(br, S, 0.0052, 0.0080, 'x', 0.1228, y, z); }
  // stubs from the bracket to the two tensioner pivots
  cyl(br, M.aluCut, 0.0130, 0.0170, 0.060, 'z', p1[0], p1[1], 0.2930, 16); rbox(br, M.aluCut, 0.060, 0.026, 0.022, 0.004, 0.1360, p1[1], 0.2660);
  cyl(br, M.aluCut, 0.0130, 0.0160, 0.020, 'z', p2[0], p2[1], 0.2730, 16); rbox(br, M.aluCut, 0.036, 0.030, 0.020, 0.004, 0.1100, p2[1], 0.2580);
  const g1 = CR0.r / ac.r;
  anim.pulleys.push({ m: dm, k: -1 }, { m: acPul, k: -g1 }, { m: altPul, k: -CR0.r / alt.r }, { m: r1, k: CR0.r / (t1.r + T) }, { m: r2, k: CR0.r / (t2.r + T) });
  for (const g of [dm, acPul, altPul, r1, r2]) bake(g);
}

// ---------------------------------------------------------------- outside of the castings
// Rib and boss layout follows the factory pictures; sizes are reconstructed around the model's internals.
const STATIONS = Array.from({ length: 11 }, (_, i) => 0.2275 - i * 0.0455); // at and midway between the main bearings
function dressBlock(blk) {
  const { CYLZ, BZ0, BZ1, DECK } = E, alu = M.aluCut, SB = M.steelDarkCut, L = BZ1 - BZ0;
  // inner wall of the water jacket round the joined cylinders, and the jacket floor
  const chain = (r) => { const h = Math.acos(0.0455 / r), out = []; for (const s of [1, -1]) for (let k = 0; k < 5; k++) { const c = s > 0 ? CYLZ[4 - k] : CYLZ[k], a0 = k === 0 ? -Math.PI / 2 : -Math.PI / 2 + h, a1 = k === 4 ? Math.PI / 2 : Math.PI / 2 - h; for (let i = 0; i <= 7; i++) { const a = lerp(a0, a1, i / 7); out.push([s * Math.cos(a) * r, -(c + s * Math.sin(a) * r)]); } } return out; };
  extrude(blk, alu, shape(chain(0.0522), [chain(0.0477)]), 0.110, 'y', 0, 0.162, 0);
  extrude(blk, alu, shape([[-0.066, -0.265], [0.066, -0.265], [0.066, 0.265], [-0.066, 0.265]], [chain(0.0478)]), 0.006, 'y', 0, 0.107, 0);
  const web = [[0.068, 0.2145], [0.0800, 0.2145], [0.0800, 0.108], [0.1035, 0.036], [0.1035, 0.004], [0.094, 0.004], [0.094, 0.030], [0.068, 0.100]];
  for (const s of [1, -1]) {
    STATIONS.forEach((z, i) => extrude(blk, alu, shape(s > 0 ? web : mirrored(web)), i % 2 ? 0.0040 : 0.0075, 'z', 0, 0, z));
    for (const [x, y, h, w] of [[0.0755, 0.2185, 0.0125, 0.012], [0.0750, 0.166, 0.0045, 0.009], [0.0750, 0.128, 0.0045, 0.009]]) box(blk, alu, w, h, L - 0.004, s * x, y, 0);
    box(blk, alu, 0.0140, 0.0100, L - 0.004, s * 0.0985, 0.0060, 0); box(blk, alu, 0.006, 0.012, L - 0.004, s * 0.0865, 0.068, 0, 0, 0, s * 0.35);
    // head bolt columns and bosses
    for (const z of [0.1365, 0.0455, -0.0455, -0.1365]) cyl(blk, alu, 0.0085, 0.0085, 0.108, 'y', s * 0.0735, 0.160, z, 8);
    for (const [y, z] of [[0.146, 0.0230], [0.146, -0.0680], [0.186, -0.1600], [0.050, -0.0230], [0.050, 0.0680], [0.090, -0.2080]]) { const x = y > 0.1 ? 0.079 : y > 0.06 ? 0.080 : 0.097; ring(blk, alu, 0.0038, 0.0088, 0.016, 'x', s * x, y, z, 10); }
    // core plugs pressed into the water jacket
    for (const z of s > 0 ? [-0.1130] : [0.1130, 0.0230, -0.1130]) { ring(blk, alu, 0.0145, 0.0185, 0.008, 'x', s * 0.0750, 0.188 - (s > 0 ? 0.040 : 0), z, 18); cyl(blk, SB, 0.0146, 0.0146, 0.004, 'x', s * 0.0745, 0.188 - (s > 0 ? 0.040 : 0), z, 18); }
  }
  // timing face: rib grid on the open front half
  for (const x of [0.042, 0.066]) box(blk, alu, 0.0045, 0.140, 0.0050, x, 0.145, BZ1 + 0.0027);
  for (const y of [0.080, 0.112, 0.146, 0.212]) box(blk, alu, 0.0340, 0.0045, 0.0050, 0.055, y, BZ1 + 0.0027);
  // coolant inlet for the lower radiator hose (stub end shared with bay.js)
  lathe(blk, alu, [[0.0150, 0.120], [0.0182, 0.120], [0.0190, 0.1175], [0.0190, 0.1150], [0.0178, 0.1130], [0.0178, 0.0980], [0.0270, 0.0970], [0.0270, 0.0800], [0.0150, 0.0800], [0.0150, 0.1200]], 'x', 0, 0.060, 0.240, 22);
  // water pump volute cast on the rear corner
  const VX = TP.wp.x, VY = TP.wp.y;
  cast(blk, alu, shape(hullOfCircles([[VX, VY, 0.0465], [VX + 0.034, VY + 0.034, 0.012], [VX + 0.034, VY - 0.040, 0.012]], 26)), 0.046, 'z', 0, 0, BZ1 - 0.0235);
  cyl(blk, alu, 0.028, 0.040, 0.018, 'z', VX, VY, BZ1 - 0.0550, 22, false, Math.PI, 0, 0);
  // flared flange for the gearbox, with its bolt lugs and webs
  const fl = [...circlePts(0, 0, 0.1640, 25, 0, Math.PI), [-0.1640, 0], [-0.0960, 0], ...circlePts(0, 0, 0.0960, 13, Math.PI, 0).slice(1), [0.0960, 0]];
  cast(blk, alu, shape(fl), 0.0110, 'z', 0, 0, BZ0 + 0.0075);
  for (const a of [12, 40, 66, 114, 140, 168]) { const c = Math.cos(a * D2R), q = Math.sin(a * D2R); cyl(blk, alu, 0.0110, 0.0100, 0.022, 'z', c * 0.1650, q * 0.1650, BZ0 + 0.0125, 12); hex(blk, SB, 0.0055, 0.0085, 'z', c * 0.1650, q * 0.1650, BZ0 + 0.0235); }
  for (const s of [1, -1]) for (const [y, x0, x1, len] of [[0.020, 0.098, 0.155, 0.075], [0.075, 0.080, 0.140, 0.085], [0.120, 0.074, 0.105, 0.060]]) {
    const g = extrude(blk, alu, shape([[s * x0, 0], [s * x1, 0], [s * x0, len]].map(([a, b]) => [a, -b])), 0.005, 'y', 0, y, BZ0 + 0.012); g.updateMatrix();
  }
}
function dressBedplate(bed) {
  const { BZ0, BZ1 } = E, alu = M.aluCut, L = BZ1 - BZ0, web = [[0.093, -0.004], [0.1045, -0.004], [0.1035, -0.060], [0.090, -0.060]];
  for (const s of [1, -1]) {
    STATIONS.forEach((z, i) => extrude(bed, alu, shape(s > 0 ? web : mirrored(web)), i % 2 ? 0.0040 : 0.0070, 'z', 0, 0, z));
    box(bed, alu, 0.0140, 0.0085, L - 0.004, s * 0.0985, -0.0046, 0); box(bed, alu, 0.0150, 0.0080, L - 0.004, s * 0.0985, -0.0608, 0); box(bed, alu, 0.0080, 0.0040, L - 0.004, s * 0.0985, -0.0320, 0);
    for (let i = 0; i < 6; i++) { const z = 0.2050 - i * 0.0820; cyl(bed, alu, 0.0075, 0.0085, 0.046, 'y', s * 0.1005, -0.0310, z, 8); }
    for (const [y, z] of [[-0.032, 0.1600], [-0.032, -0.0880]]) { rbox(bed, alu, 0.0120, 0.0300, 0.0420, 0.004, s * 0.1015, y, z); for (const d of [-0.011, 0.011]) cyl(bed, M.steelDarkCut, 0.0036, 0.0036, 0.0010, 'x', s * 0.1078, y, z + d, 8); }
    // lower part of the gearbox flange
    const fl = [[0.0960, 0], [0.1640, 0], [0.1610, -0.0300], [0.1510, -0.0640], [0.0960, -0.0640]];
    extrude(bed, alu, shape(s > 0 ? fl.reverse() : mirrored(fl)), 0.0110, 'z', 0, 0, BZ0 + 0.0075);
  }
}
function buildSump(PT) {
  const { BZ0, BZ1 } = E, alu = M.aluCut, SB = M.steelDarkCut, L = BZ1 - BZ0;
  const sump = part('eng_sump', 'Oil sump', 'engine',
    'Ribbed aluminium pan that closes the bottom of the engine and holds the oil. The deep middle section keeps the pickup covered when you corner, and the drain plug is on the back face.', PT,
    { explode: V(0, -0.26, 0), specs: { 'Oil capacity': 'about 5.5 to 5.8 litres with filter', Grade: '5W-30', 'Bolts in the factory picture': '29' } });
  const out = [[0.0975, -0.0650], [0.0970, -0.1120], [0.0940, -0.1230], [0.0850, -0.1290], [0.0820, -0.1760], [0.0720, -0.1900]], inn = [[0.0665, -0.1840], [0.0768, -0.1740], [0.0798, -0.1245], [0.0895, -0.1180], [0.0915, -0.1100], [0.0915, -0.0650]];
  extrude(sump, alu, shape([...out, ...mirrored(out), ...mirrored(inn), ...inn]), L - 0.010, 'z', 0, 0, 0);
  for (const z of [BZ1 - 0.0040, BZ0 + 0.0040]) extrude(sump, alu, shape([...out, ...mirrored(out)]), 0.0078, 'z', 0, 0, z);
  extrude(sump, alu, shape([[-0.107, -BZ1], [0.107, -BZ1], [0.107, -BZ0], [-0.107, -BZ0]], [[[-0.0915, -0.268], [0.0915, -0.268], [0.0915, 0.268], [-0.0915, 0.268]]]), 0.0085, 'y', 0, -0.0698, 0);
  for (const s of [1, -1]) {
    for (let i = 0; i < 11; i++) { const z = 0.255 - i * 0.051; cyl(sump, alu, 0.0082, 0.0082, 0.0140, 'y', s * 0.1030, -0.0715, z, 10); hex(sump, SB, 0.0036, 0.0065, '-y', s * 0.1030, -0.0785, z); }
    // flutes down the sides and cooling ribs below the step
    for (let i = 0; i < 9; i++) { const z = 0.224 - i * 0.056; if (s < 0 && z > 0.05 && z < 0.21) continue; cyl(sump, alu, 0.0105, 0.0125, 0.0500, 'y', s * 0.0925, -0.0990, z, 10); }
    for (let i = 0; i < 12; i++) box(sump, alu, 0.0100, 0.0500, 0.0040, s * 0.0845, -0.1520, 0.242 - i * 0.044);
  }
  for (let i = 0; i < 7; i++) box(sump, alu, 0.0040, 0.0070, L - 0.040, -0.0600 + i * 0.0200, -0.1930, 0);
  for (const z of [0.180, 0.060, -0.060, -0.180]) box(sump, alu, 0.1360, 0.0060, 0.0040, 0, -0.1925, z);
  // drain plug on the rear face
  cyl(sump, alu, 0.0160, 0.0180, 0.012, 'x', -0.1000, -0.1050, -0.0560, 18, false, 0, 0, Math.PI); hex(sump, M.brass, 0.0088, 0.0110, '-x', -0.1060, -0.1050, -0.0560);
  addMesh(sump, new THREE.BoxGeometry(0.150, 0.046, 0.53), M.oil, 0, -0.157, 0);
  // pickup: along the back, then across to the strainer over the deepest point
  tube(sump, SB, [[-0.050, -0.0745, 0.262], [-0.0640, -0.0765, 0.215], [-0.0660, -0.0790, 0.110], [-0.0520, -0.0950, 0.060], [-0.0180, -0.1350, 0.020], [0, -0.1480, 0.0100]], 0.0085, 26, 9);
  lathe(sump, SB, [[0.0085, -0.1420], [0.0110, -0.1520], [0.0300, -0.1620], [0.0320, -0.1690], [0.0300, -0.1690], [0.0280, -0.1640], [0, -0.1640]], 'y', 0, 0, 0.0100, 22);
  box(sump, SB, 0.0040, 0.0140, 0.0220, -0.0760, -0.0760, 0.150);

  const oc = part('eng_oilcooler', 'Engine oil cooler', 'engine', 'Stack of thin aluminium plates bolted to the back of the sump. Engine oil flows through one set of passages and coolant through the other, which steadies the oil temperature.', PT, { explode: V(-0.22, -0.18, 0.05), specs: { Fixings: 'Four bolts' } });
  const face = (g) => roundPoly([[-0.190 - g, -0.123 - g], [-0.072 + g, -0.123 - g], [-0.072 + g, -0.052 + g], [-0.190 - g, -0.052 + g]], 3, 0.013); // z, y seen from the front
  cast(oc, M.alu, shape(face(0)), 0.0230, 'x', -0.1155, 0, 0);
  for (let i = 0; i < 4; i++) cast(oc, M.alu, shape(face(0.0025)), 0.0026, 'x', -0.1065 - i * 0.0056, 0, 0);
  for (const [y, z] of [[-0.123, 0.192], [-0.123, 0.070], [-0.082, 0.197], [-0.082, 0.065]]) { cyl(oc, M.alu, 0.0085, 0.0085, 0.0100, 'x', -0.1030, y, z, 12); hex(oc, M.steelDark, 0.0040, 0.0065, '-x', -0.1080, y, z); }
  for (const z of [0.172, 0.090]) { cyl(oc, M.alu, 0.0110, 0.0130, 0.0040, 'x', -0.1290, -0.0680, z, 16); cyl(oc, M.alu, 0.0085, 0.0085, 0.0100, 'x', -0.1340, -0.0680, z, 14); }
  return sump;
}
function dressHead(head) {
  const { CYLZ, BZ0, BZ1, HY0, CAMY } = E, alu = M.aluCut, SB = M.steelDarkCut, L = BZ1 - BZ0;
  for (const s of [1, -1]) {
    box(head, alu, 0.0080, 0.0100, L - 0.002, s * 0.1230, 0.3408, 0); box(head, alu, 0.0060, 0.0090, L - 0.002, s * 0.1215, HY0 + 0.0046, 0);
    for (let i = 0; i < 11; i++) box(head, alu, 0.0060, 0.0300, 0.0045, s * 0.1215, 0.3240, STATIONS[i]);
    for (const z of [0.2560, 0.1365, 0.0455, -0.0455, -0.1365, -0.2560]) cyl(head, alu, 0.0078, 0.0060, 0.0380, 'y', s * 0.1195, 0.3270, z, 8);
    if (s < 0) for (const z of CYLZ) { const q = circlePts(-z, 0, 1, 16).map(([a, b]) => [-z + (a + z) * 0.0270, 0.2850 + b * 0.0190]); extrude(head, alu, shape(q, [q.map(([a, b]) => [-z + (a + z) * 0.80, 0.2850 + (b - 0.2850) * 0.76])]), 0.0040, 'x', -0.1235, 0, 0); }
  }
  for (const [x, y] of [[-0.040, 0.300], [0.042, 0.280]]) { ring(head, alu, 0.0160, 0.0195, 0.0040, 'z', x, y, BZ0 - 0.0018, 20); cyl(head, SB, 0.0160, 0.0160, 0.0020, 'z', x, y, BZ0 - 0.0010, 20); }
}

// ---------------------------------------------------------------- engine mount, filter, thermostat, starter, pipes, exhaust
function buildOutside(PT) {
  const { BZ0, BZ1 } = E, S = M.steelDark, al = M.aluCut;
  // ===== bracket on the timing end that the mount bolts to
  const mb = part('eng_mountbracket', 'Engine mount bracket', 'engine', 'Strong aluminium casting bolted to the timing belt end of the engine. The belt runs past it, and it pokes out through the belt cover so the engine mount can bolt on.', PT, { explode: V(0, 0.02, 0.30), specs: { Fixings: 'Three bolts to the engine' } });
  cast(mb, al, shape(hullOfCircles([[0, 0.3020, 0.0110], [-0.0300, 0.2220, 0.0110], [0.0310, 0.2220, 0.0110]], 16)), 0.0100, 'z', 0, 0, BZ1 + 0.0055);
  cast(mb, al, shape(roundPoly([[0.0050, 0.2900], [0.0300, 0.2300], [0.0600, 0.2560], [0.0900, 0.2860], [0.1500, 0.2870], [0.1500, 0.3080], [0.0950, 0.3130], [0.0420, 0.2820]], 3, 0.008)), 0.0085, 'z', 0, 0, BZ1 + 0.0048);
  cast(mb, al, shape(roundPoly([[-0.0200, 0.2360], [0.0220, 0.2360], [0.0170, 0.2850], [-0.0150, 0.2850]], 3, 0.005)), 0.0690, 'z', 0, 0, BZ1 + 0.0390);
  rbox(mb, al, 0.0370, 0.0145, 0.0740, 0.004, 0.1620, 0.2930, BZ1 + 0.0380);
  for (const [x, y] of [[0, 0.3020], [-0.0300, 0.2220], [0.0310, 0.2220]]) { cyl(mb, al, 0.0095, 0.0110, 0.0040, 'z', x, y, BZ1 + 0.0120, 14); hex(mb, S, 0.0060, 0.0090, 'z', x, y, BZ1 + 0.0140); }
  // lifting eye at the front corner
  cast(mb, S, shape(hullOfCircles([[0.1780, 0.3560, 0.0130], [0.1730, 0.2990, 0.0090]], 18), [circlePts(0.1780, 0.3560, 0.0065, 14)]), 0.0050, 'z', 0, 0, BZ1 + 0.0010);
  // ===== the mount itself: fluid-filled rubber in an aluminium body with a pressed strap over it
  const mt = part('eng_mountR', 'Right engine mount', 'engine', 'Fluid-filled rubber mount that carries the timing belt end of the engine from the inner wing. It soaks up vibration, and the engine has to be held up another way before you undo it for a belt change.', PT, { explode: V(0, 0.12, 0.52), specs: { Fixings: 'Two bolts to the engine, two to the body' } });
  const MX = 0.0780, MZ = 0.4200;
  lathe(mt, al, [[0, 0.2420], [0.0400, 0.2420], [0.0460, 0.2480], [0.0470, 0.2960], [0.0440, 0.3020], [0.0380, 0.3030]], 'y', MX, 0, MZ, 32);
  lathe(mt, M.rubber, [[0.0385, 0.3020], [0.0360, 0.3055], [0.0250, 0.3060], [0.0210, 0.3150], [0.0130, 0.3220], [0, 0.3245]], 'y', MX, 0, MZ, 28);
  for (const [x, y] of [[0.0010, 0.2895], [0.1620, 0.3045]]) { // arms to the engine bracket
    cast(mt, al, shape(hullOfCircles([[x, -0.3340, 0.0125], [MX + Math.sign(x - MX) * 0.0300, -(MZ - 0.0220), 0.0200]], 18)), 0.0080, 'y', 0, y + 0.0004, 0); hex(mt, M.steel, 0.0068, 0.0110, 'y', x, y + 0.0044, 0.3340);
  }
  for (const s of [1, -1]) { // ears to the body
    const x = MX + s * 0.0760; cast(mt, al, shape(hullOfCircles([[x, -(MZ + 0.0300), 0.0140], [MX + s * 0.0320, -(MZ + 0.0080), 0.0230]], 18)), 0.0100, 'y', 0, 0.2560, 0); hex(mt, M.steel, 0.0068, 0.0110, 'y', x, 0.2640, MZ + 0.0300);
  }
  const strap = [[-0.0880, 0.2612], [-0.0640, 0.2612], [-0.0600, 0.2660], [-0.0540, 0.3220], [-0.0460, 0.3300], [0.0460, 0.3300], [0.0540, 0.3220], [0.0600, 0.2660], [0.0640, 0.2612], [0.0880, 0.2612]];
  cast(mt, S, shape([...strap, ...strap.map(([x, y]) => [x * 0.955, y + (Math.abs(x) > 0.062 ? 0.0032 : 0.0038)]).reverse()]), 0.0300, 'z', MX, 0, MZ + 0.0290);
  // ===== lower torque rod
  const tr = part('eng_torquerod', 'Lower torque rod', 'engine', 'Stops the engine rocking backwards and forwards under acceleration and braking. It links the bottom of the engine to the front subframe.', PT, { explode: V(-0.15, -0.05, 0) });
  tube(tr, S, [[-0.09, -0.04, 0.0], [-0.14, -0.08, -0.02], [-0.22, -0.14, -0.04]], 0.012, 10, 8);
  ring(tr, M.rubber, 0.006, 0.022, 0.03, 'z', -0.235, -0.15, -0.04, 18); ring(tr, M.rubber, 0.006, 0.018, 0.03, 'z', -0.112, -0.050, 0.0, 16); box(tr, al, 0.024, 0.040, 0.050, -0.110, -0.036, 0);

  // ===== oil filter housing and oil trap
  const of = part('eng_oilfilter', 'Oil filter housing', 'engine', 'Upright aluminium housing on the front of the engine. Unscrew the black cap from above to change the paper filter element inside, so there is no throwaway can. It is renewed at every oil service.', PT, { explode: V(0.24, 0.02, 0), specs: { Element: 'Replaceable paper cartridge' } });
  const FX = 0.170, FZ = 0.050;
  lathe(of, M.alu, [[0, 0.058], [0.0240, 0.060], [0.0290, 0.072], [0.0300, 0.112], [0.0340, 0.120], [0.0350, 0.158], [0.0385, 0.162], [0.0385, 0.186], [0.0300, 0.186]], 'y', FX, 0, FZ, 30);
  lathe(of, M.plastic, [[0.0395, 0.1865], [0.0410, 0.1880], [0.0410, 0.1930], [0.0390, 0.1960], [0.0375, 0.2080], [0.0310, 0.2170], [0.0190, 0.2210], [0, 0.2210]], 'y', FX, 0, FZ, 30);
  addMesh(of, hexGeo(0.0125, 0.0175), M.plastic, FX, 0.2195, FZ);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; box(of, M.plastic, 0.0030, 0.0100, 0.0030, FX + Math.cos(a) * 0.0385, 0.2020, FZ + Math.sin(a) * 0.0385, 0, -a, 0); }
  extrude(of, M.alu, shape(roundPoly([[-0.092, 0.150], [-0.016, 0.150], [-0.004, 0.066], [0.004, 0.004], [-0.092, 0.004]], 3, 0.010)), 0.010, 'x', 0.1140, 0, 0);
  for (const [y, z, h] of [[0.140, 0.050, 0.030], [0.085, 0.050, 0.050], [0.030, 0.050, 0.036]]) rbox(of, M.alu, 0.042, h, 0.022, 0.004, 0.1330, y, z);
  cyl(of, M.alu, 0.0110, 0.0130, 0.075, 'y', 0.1380, 0.040, 0.012, 14); cyl(of, M.alu, 0.0080, 0.0080, 0.026, 'x', 0.2080, 0.142, 0.050, 12);
  for (const [y, z] of [[0.013, 0.082], [0.013, 0.006], [0.138, 0.084], [0.138, 0.026]]) hex(of, S, 0.0045, 0.0075, 'x', 0.1190, y, z);
  const ot = part('eng_oiltrap', 'Crankcase breather oil trap', 'engine', 'Plastic box beside the oil filter that separates oil mist from the gases leaking past the piston rings. The oil drains back to the sump and the gases go into the inlet manifold. If it clogs, pressure builds up and pushes oil past the seals.', PT, { explode: V(0.20, 0.02, -0.12) });
  const tb = [[0.052, 0.60, 0.0165, 0.0130], [0.058, 0.85, 0.0200, 0.0160], [0.120, 1, 0.0225, 0.0190], [0.176, 1, 0.0260, 0.0215], [0.182, 1, 0.0285, 0.0240], [0.189, 1, 0.0285, 0.0240], [0.193, 0.94, 0.0260, 0.0215]];
  skin(ot, M.plastic, tb.map(([y, k, a, b]) => sup(a * k, b * k, 5, 20).map(([u, v]) => [0.1420 + (y - 0.05) * 0.06 + u, y, -0.0260 + v])), { caps: 3 });
  for (let i = 0; i < 3; i++) box(ot, M.plastic, 0.0020, 0.060, 0.0030, 0.1700, 0.140, -0.036 + i * 0.010);
  cyl(ot, M.plastic, 0.0130, 0.0140, 0.020, 'y', 0.1480, 0.202, -0.0290, 16);
  tube(ot, M.hose, [[0.1480, 0.206, -0.0290], [0.1480, 0.228, -0.0320], [0.1500, 0.252, -0.0430], [0.1520, 0.286, -0.0460]], 0.0125, 14, 10); torus(ot, S, 0.0134, 0.0018, 'y', 0.1480, 0.2100, -0.0290, 16, 5);
  tube(ot, M.hose, [[0.1440, 0.056, -0.0260], [0.1430, 0.030, -0.0280], [0.1240, 0.012, -0.0300], [0.1040, 0.008, -0.0300]], 0.0080, 10, 8);

  // ===== dipstick: from the crankcase, round the front of the filter, up beside the first runner
  const ds = part('eng_dipstick', 'Dipstick and tube', 'engine', 'Pull it out, wipe it, push it back and pull it again to read the oil level between the min and max marks. The yellow handle sits in front of the inlet manifold.', PT, { explode: V(0.22, 0.20, 0.02) });
  tube(ds, S, [[0.104, -0.050, -0.062], [0.118, -0.012, -0.060], [0.178, 0.030, -0.034], [0.219, 0.078, 0.018], [0.222, 0.128, 0.070], [0.226, 0.190, 0.106], [0.243, 0.270, 0.119], [0.2620, 0.345, 0.122]], 0.0048, 44, 7);
  cyl(ds, M.yellow, 0.0068, 0.0060, 0.020, 'y', 0.2640, 0.354, 0.122, 12, false, 0, 0, -0.22); torus(ds, M.yellow, 0.0125, 0.0034, 'x', 0.2690, 0.3765, 0.122, 20, 7); cyl(ds, S, 0.0085, 0.0085, 0.010, 'y', 0.1050, -0.048, -0.062, 10);

  // ===== thermostat housing: local y runs out along the hose stub
  const th = part('eng_thermo', 'Thermostat housing', 'cooling', 'The thermostat inside stays shut while the engine warms up, then opens at about 90 degrees C to let coolant out to the radiator. The big stub takes the top radiator hose.', PT, { explode: V(0.20, 0.03, -0.12) });
  const d = v3nrm([0.68, -0.18, -0.71]), tg = plane(th, [0.180, 0.200, -0.190], [d[2], 0, -d[0]], d), P = M.plastic;
  lathe(tg, P, [[0.0150, 0], [0.0180, 0], [0.0190, -0.0020], [0.0190, -0.0050], [0.0175, -0.0070], [0.0175, -0.0240], [0.0230, -0.0300], [0.0300, -0.0360], [0.0300, -0.0480], [0.0275, -0.0500], [0.0250, -0.0700], [0.0150, -0.0820], [0, -0.0830]].reverse(), 'y', 0, 0, 0, 26);
  lathe(tg, M.iron, [[0.0150, 0], [0.0150, -0.0200], [0, -0.0200]], 'y', 0, 0, 0, 18);
  cast(tg, P, shape(hullOfCircles([[0, 0, 0.0305], ...[90, 210, 330].map((a) => [Math.cos(a * D2R) * 0.0345, Math.sin(a * D2R) * 0.0345, 0.0070])], 20)), 0.0110, 'y', 0, -0.0415, 0);
  for (const a of [90, 210, 330]) hex(tg, M.steel, 0.0036, 0.0060, 'y', Math.cos(a * D2R) * 0.0345, -0.0360, -Math.sin(a * D2R) * 0.0345);
  rbox(th, P, 0.050, 0.040, 0.044, 0.006, 0.1000, 0.200, -0.148); for (const [y, z] of [[0.222, -0.176], [0.178, -0.176], [0.222, -0.120]]) { cyl(th, P, 0.0070, 0.0080, 0.018, 'x', 0.0880, y, z, 12); hex(th, S, 0.0036, 0.0060, 'x', 0.0970, y, z); }
  cyl(th, P, 0.0095, 0.0095, 0.050, 'z', 0.1120, 0.206, -0.196, 14); cyl(th, M.brass, 0.0062, 0.0062, 0.016, 'y', 0.1080, 0.226, -0.140, 10); rbox(th, P, 0.012, 0.014, 0.014, 0.002, 0.1080, 0.240, -0.140);

  // ===== starter motor on the front, by the gearbox
  const st = part('eng_starter', 'Starter motor', 'electrical', 'Electric motor on the front of the engine, bolted to the gearbox flange. When you turn the key its solenoid pushes a small gear into the ring on the flywheel and spins the engine until it fires.', PT, { explode: V(0.24, -0.03, 0) });
  const X = 0.160, Y = 0.070;
  lathe(st, S, [[0, -0.128], [0.0300, -0.128], [0.0360, -0.131], [0.0375, -0.136], [0.0375, -0.2140], [0.0360, -0.2150]].reverse(), 'z', X, Y, 0, 26);
  lathe(st, M.alu, [[0.0395, -0.2150], [0.0395, -0.2380], [0.0320, -0.2520], [0.0260, -0.2620], [0, -0.2620]].reverse(), 'z', X, Y, 0, 26);
  cast(st, M.alu, shape(hullOfCircles([[X, Y, 0.0360], ...STARTER.map(([x, y]) => [x, y, 0.0110])], 18)), 0.0100, 'z', 0, 0, -0.2580);
  // two bolts go in from the gearbox side; each has a stud on its head that carries the cable bracket
  for (const [x, y] of STARTER) { cyl(st, M.alu, 0.0100, 0.0100, 0.0125, 'z', x, y, -0.2688, 14); cyl(st, S, 0.0082, 0.0082, 0.0072, 'z', x, y, -0.2900, 6); cyl(st, S, 0.0030, 0.0030, 0.0190, 'z', x, y, -0.3025, 10); }
  lathe(st, M.alu, [[0.0265, -0.2620], [0.0265, -0.2660], [0.0240, -0.2690], [0, -0.2690]].reverse(), 'z', X - 0.002, Y, 0, 24); cyl(st, S, 0.0195, 0.0195, 0.0080, 'z', X - 0.002, Y, -0.2730, 11);
  for (const s of [1, -1]) { cyl(st, S, 0.0024, 0.0024, 0.084, 'z', X + s * 0.030, Y - s * 0.024, -0.1740, 6); }
  lathe(st, S, [[0, -0.140], [0.0190, -0.140], [0.0215, -0.144], [0.0215, -0.2100], [0.0190, -0.2120]].reverse(), 'z', X + 0.004, Y - 0.056, 0, 20); rbox(st, M.alu, 0.034, 0.036, 0.034, 0.005, X + 0.003, Y - 0.044, -0.2280);
  cyl(st, M.plastic, 0.0165, 0.0165, 0.008, 'z', X + 0.004, Y - 0.056, -0.1370, 16); for (const s of [1, -1]) cyl(st, M.copper, 0.0032, 0.0032, 0.014, 'z', X + 0.004 + s * 0.009, Y - 0.056, -0.1280, 8);
  tube(st, M.red, [[X + 0.013, Y - 0.056, -0.1230], [0.2020, 0.0400, -0.1180], [0.2080, 0.1000, -0.1500], [0.1700, 0.1620, -0.2250], [0.1150, 0.2030, -0.3100], [0.0300, 0.2100, -0.4000], [-0.0500, 0.1600, -0.5000]], 0.0050, 36, 7);

  // bracket that hooks round the front of the starter's pocket and holds the cables and a hose clear of it
  const sb = part('eng_starterbracket', 'Starter cable bracket', 'electrical', 'Pressed bracket on the studs of the two starter bolts. It keeps the heavy cables and a coolant hose clear of the starter, and it has to come off to reach the bolts.', PT, { explode: V(0.30, 0.04, -0.06), specs: { Fixings: 'Two M6 nuts, 10 Nm' } });
  {
    const cx = 0.158, cy = 0.070, a0 = Math.atan2(STARTER[0][1] - cy, STARTER[0][0] - cx), a1 = Math.atan2(STARTER[1][1] - cy, STARTER[1][0] - cx), out = [], inn = [], N = 26;
    for (let i = 0; i <= N; i++) { const t = i / N, a = lerp(a0, a1, t), r = 0.0520 + 0.0100 * Math.sin(Math.PI * t); out.push([cx + Math.cos(a) * (r + 0.0090), cy + Math.sin(a) * (r + 0.0090)]); inn.push([cx + Math.cos(a) * (r - 0.0070), cy + Math.sin(a) * (r - 0.0070)]); }
    extrude(sb, S, shape([...out, ...inn.slice().reverse()]), 0.0024, 'z', 0, 0, -0.2952);
    const wall = (dz) => out.map(([x, y]) => [x, y, -0.2952 + dz]); skin(sb, S, [wall(-0.0012), wall(0.0130)], { closed: false, caps: 0 });
    for (const [x, y] of STARTER) { cyl(sb, S, 0.0105, 0.0105, 0.0024, 'z', x, y, -0.2952, 20); cyl(sb, M.zinc, 0.0078, 0.0078, 0.0012, 'z', x, y, -0.2970, 18); cyl(sb, M.zinc, 0.0056, 0.0056, 0.0056, 'z', x, y, -0.3004, 6); }
    // open hooks for the cable and the hose
    for (const [t, r] of [[0.30, 0.0110], [0.74, 0.0140]]) { const a = lerp(a0, a1, t), R = 0.0520 + 0.0100 * Math.sin(Math.PI * t) + 0.0090 + r; torus(sb, M.plastic, r, 0.0022, 'z', cx + Math.cos(a) * R, cy + Math.sin(a) * R, -0.2900, 22, 7, Math.PI * 1.6); }
  }

  // ===== coolant pipes along the back of the engine
  const cp = part('cool_enginepipes', 'Engine coolant pipes', 'cooling', 'Steel pipe along the back of the block that brings coolant to the water pump, with two hoses looping down to the oil cooler on the sump.', PT, { explode: V(-0.20, 0.02, 0) });
  tube(cp, M.steelDark, [[-0.1240, 0.2560, -0.3180], [-0.1100, 0.2200, -0.2860], [-0.1010, 0.2020, -0.2400], [-0.1010, 0.2000, -0.0800], [-0.1010, 0.2000, 0.1200], [-0.1020, 0.1960, 0.1900], [-0.1040, 0.1760, 0.2280]], 0.0150, 44, 12);
  tube(cp, M.steelDark, [[-0.1130, 0.2280, -0.2930], [-0.1460, 0.2300, -0.3100], [-0.1640, 0.2360, -0.3300]], 0.0085, 10, 9);
  for (const z of [-0.1450, 0.0700]) { box(cp, M.steelDark, 0.0040, 0.0400, 0.0160, -0.0840, 0.2020, z); hex(cp, M.steel, 0.0040, 0.0060, '-x', -0.0860, 0.1860, z); }
  tube(cp, M.hose, [[-0.1330, -0.0680, 0.1720], [-0.1460, -0.0480, 0.1720], [-0.1420, 0.0100, 0.1540], [-0.1260, 0.0900, 0.1300], [-0.1100, 0.1550, 0.1220], [-0.1040, 0.1900, 0.1200]], 0.0095, 24, 9);
  tube(cp, M.hose, [[-0.1330, -0.0680, 0.0900], [-0.1480, -0.0440, 0.0960], [-0.1400, 0.0040, 0.1500], [-0.1300, 0.0700, 0.1900], [-0.1220, 0.1150, 0.2120]], 0.0095, 24, 9);
  for (const [x, y, z] of [[-0.1355, -0.0680, 0.1720], [-0.1355, -0.0680, 0.0900]]) torus(cp, M.steel, 0.0100, 0.0016, 'x', x, y, z, 14, 5);

  // ===== exhaust manifold and its shield: five pipes swept towards the gearbox end into a collector with a four-bolt flange
  const em = part('exh_manifold', 'Exhaust manifold', 'exhaust', 'Five pipes carry hot gas from the head and sweep down towards the gearbox end, where they join in one collector. Its four-bolt flange is where the catalytic converter and its pipe come off.', PT, { explode: V(-0.30, 0, 0), specs: { 'To the head': 'Twelve nuts, 24 Nm', 'To the catalyst pipe': 'Four nuts, 27 Nm' } });
  const xs = []; for (let z = -0.2300; z < 0.2301; z += 0.0115) xs.push(z);
  const nearest = (z) => Math.min(...E.CYLZ.map((c) => Math.abs(c - z)));
  const topE = xs.map((z) => [-z, 0.2850 + 0.0180 + 0.0070 * ease(0.040, 0.022, nearest(z))]), botE = xs.map((z) => [-z, 0.2850 - 0.0140 - 0.0120 * ease(0.040, 0.022, nearest(z))]);
  extrude(em, M.ironCut, shape([...topE, ...botE.reverse()].reverse()), 0.0100, 'x', -0.1310, 0, 0);
  const fP = V(...EXH.p), fD = V(...EXH.d).normalize(), col = grp(em, fP.x, fP.y, fP.z); col.quaternion.setFromUnitVectors(V(0, -1, 0), fD);
  col.updateMatrix(); const cAt = (x, y, z) => V(x, y, z).applyMatrix4(col.matrix);
  // collector: pressed skirt round the five pipes, cone, flange
  lathe(col, M.exhaustHotCut, [[0.0440, 0.1010], [0.0560, 0.1010], [0.0575, 0.0985], [0.0540, 0.0950], [0.0500, 0.0920], [0.0290, 0.0100], [0.0290, 0.0000]], 'y', 0, 0, 0, 32);
  cyl(col, M.exhaustHotCut, 0.0480, 0.0480, 0.0030, 'y', 0, 0.0975, 0, 28);
  const sq = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; sq.push([Math.cos(a) * (0.0380 + 0.0170 * Math.abs(Math.sin(2 * a)) ** 3), Math.sin(a) * (0.0380 + 0.0170 * Math.abs(Math.sin(2 * a)) ** 3)]); }
  extrude(col, M.exhaustHotCut, shape(sq), 0.0100, 'y', 0, 0.0055, 0);
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2; cyl(col, S, 0.0040, 0.0040, 0.0400, 'y', Math.cos(a) * 0.0440, -0.0060, Math.sin(a) * 0.0440, 10); }
  // runners, front cylinder (belt end) first
  const slot = [[0.0005, 0.0300], [-0.0290, 0.0100], [0.0290, 0.0100], [-0.0180, -0.0250], [0.0180, -0.0250]];
  const via = [[[-0.1660, 0.2740, 0.172], [-0.1940, 0.2430, 0.118], [-0.2100, 0.2160, 0.030]], [[-0.1700, 0.2760, 0.086], [-0.2280, 0.2540, 0.060], [-0.2440, 0.2140, -0.010]], [[-0.1650, 0.2740, -0.003], [-0.1840, 0.2420, -0.022], [-0.1880, 0.2060, -0.052]], [[-0.1700, 0.2780, -0.091], [-0.2180, 0.2620, -0.092], [-0.2360, 0.2200, -0.096]], [[-0.1660, 0.2760, -0.180], [-0.1900, 0.2440, -0.172], [-0.1960, 0.2060, -0.146]]];
  E.CYLZ.forEach((zc, i) => { const [u, w] = slot[i], a = cAt(-u * 1.0, 0.135, w), b = cAt(-u, 0.090, w); tube(em, M.exhaustHotCut, [[-0.1340, 0.2850, zc], [-0.1500, 0.2835, zc], ...via[i], a.toArray(), b.toArray()], 0.0162, 34, 12); });
  for (const [i, z] of [0.2235, 0.1365, 0.0455, -0.0455, -0.1365, -0.2235].entries()) for (const dy of i % 5 ? [0.0130, -0.0090] : [0.0110, -0.0110]) hex(em, S, 0.0042, 0.0080, '-x', -0.1360, 0.2850 + dy, z);
  const hs = part('exh_heatshield', 'Exhaust manifold heat shield', 'exhaust', 'Pressed metal shield that wraps the exhaust manifold and funnels down towards the gearbox end, where the outlet flange sticks out. It keeps the heat away from the bulkhead, hoses and wiring.', PT, { explode: V(-0.46, 0.06, 0), specs: { Fixings: 'Five bolts, 24 Nm' } });
  // height, left edge, right edge, distance from the engine at the edges, extra depth in the middle
  const row = [[0.3200, -0.228, 0.228, 0.1340, 0.0000], [0.3165, -0.2275, 0.2275, 0.1345, 0.0140], [0.3080, -0.226, 0.2265, 0.1380, 0.0520], [0.2900, -0.223, 0.223, 0.1420, 0.0900], [0.2650, -0.219, 0.212, 0.1470, 0.1160], [0.2350, -0.214, 0.186, 0.1530, 0.1260], [0.2020, -0.209, 0.142, 0.1590, 0.1240], [0.1680, -0.204, 0.082, 0.1620, 0.1220], [0.1360, -0.200, 0.026, 0.1630, 0.1200], [0.1080, -0.199, -0.020, 0.1650, 0.1180], [0.0900, -0.199, -0.040, 0.1680, 0.1140], [0.0800, -0.203, -0.036, 0.1660, 0.1200]];
  const N = 34, onSh = ([y, l, r, b, dp], u, i = 0) => { const press = i > 1 && i < 10 ? 0.0038 * Math.cos(u * Math.PI * 2) * Math.sin(((i - 1) / 9) * Math.PI) * (1 - u * u) : 0; return [-(b + dp * (1 - Math.abs(u) ** 4) + press), y, (l + r) / 2 + ((r - l) / 2) * u]; };
  const sheet = row.map((q, i) => Array.from({ length: N + 1 }, (_, k) => onSh(q, (k / N) * 2 - 1, i)));
  skin(hs, M.heatShieldCut, sheet, { closed: false, caps: 0 });
  for (const z of [0.1820, 0, -0.1820]) hex(hs, S, 0.0040, 0.0060, 'y', -0.1405, 0.3170, z);
  for (const [i, u] of [[7, -0.62], [8, 0.10]]) { const q = onSh(row[i], u, i); hex(hs, S, 0.0040, 0.0060, '-x', q[0], q[1], q[2]); cyl(hs, S, 0.0085, 0.0085, 0.0020, 'x', q[0] + 0.0005, q[1], q[2], 14); }
}

// Centre of the manifold's outlet flange and the way it points, shared with the exhaust in bay.js (engine frame).
const o2w = (o, end, ...c) => { const L = Math.hypot(...o.d), at = (k) => o.p.map((v, i) => v + (o.d[i] / L) * k); return { ...o, wire: [at(0.062), at(0.085), ...c, end] }; };
const O2F = o2w({ p: [-0.2346, 0.0225, -0.1625], d: [0.05, 0.30, -1] }, [-0.1680, 0.3500, -0.2900], [-0.2350, 0.1100, -0.2620], [-0.2250, 0.2200, -0.2850], [-0.1950, 0.3150, -0.2950]);
const O2R = o2w({ p: [-0.6510, -0.1452, -0.0765], d: [0, -0.10, 1] }, [-0.4220, -0.1000, 0.0900], [-0.6000, -0.1690, 0.0020], [-0.5300, -0.1660, 0.0140], [-0.4650, -0.1500, 0.0120], [-0.4320, -0.1180, 0.0450]);
// Starter bolts, shared with the bellhousing (engine frame, x and y): upper, lower.
export const STARTER = [[0.144, 0.120], [0.192, 0.032]];
export const EXH = { p: [-0.222, 0.055, -0.130], d: [-0.35, -0.90, -0.25] };
// ---------------------------------------------------------------- inlet side
// The joint between the two manifold halves, the runner centres, the throttle mouth and the height limit
// are fixed points shared with bay.js. Shapes follow the factory illustrations; sections are reconstructed.
export const INLET_FIX = { F: [0.212, 0.310], ANG: 55 * D2R, MOUTH: [0.16, 0.345, -0.375], TILT: 15 * D2R, RAIL: [0.168, 0.364] };
function buildInlet(PT) {
  const { CYLZ } = E, { F, ANG, MOUTH, TILT, RAIL } = INLET_FIX, P = M.plasticCut;
  const nx = Math.cos(ANG), ny = Math.sin(ANG);
  const jBolts = [[-0.222, 0.004], [-0.1365, -0.021], [-0.0455, 0.013], [0.0455, 0.013], [0.1365, -0.021], [0.222, 0.004]];
  // joint outline: x to the car's left, y up the slope towards the engine
  const outline = (g) => {
    const xs = [], top = [], bot = [];
    for (let x = -0.2315; x < 0.232; x += 0.00712) xs.push(x);
    for (const x of xs) {
      const ax = Math.abs(x), ear = Math.sqrt(Math.max(0, 0.0105 ** 2 - (ax - 0.222) ** 2));
      top.push([x, ax < 0.207 ? 0.0275 + g : lerp(0.0275, 0.004 + ear, ease(0.205, 0.224, ax)) + g]);
      let b = -0.0125;
      for (const c of CYLZ) { const q = 1 - ((x + c) / 0.0405) ** 2; if (q > 0) b = Math.min(b, -0.0305 * Math.sqrt(q)); }
      for (const [bx, by] of jBolts) if (by < 0) { const q = 0.0105 ** 2 - (x - bx) ** 2; if (q > 0) b = Math.min(b, by - Math.sqrt(q)); }
      if (ax > 0.215) b = 0.004 - ear;
      bot.push([x, b - g]);
    }
    return bot.concat(top.reverse());
  };

  // ===== lower manifold: aluminium casting on the front of the head
  const low = part('int_lower', 'Lower inlet manifold', 'intake',
    'Short aluminium casting bolted to the front of the cylinder head. Its five oval ports turn the air from the plastic manifold above into the head, and the fuel injectors spray into it just before the inlet valves.', PT,
    { explode: V(0.30, 0.02, 0), specs: { Material: 'Cast aluminium', Ports: 'Five, one per cylinder' } });
  const slope = [-ny, nx, 0], left = [0, 0, -1];
  const lf = plane(low, [F[0], F[1], 0], left, slope);
  const ports = CYLZ.map((z) => circlePts(-z, 0, 1, 20).map(([a, b]) => [-z + (a + z) * 0.029, b * 0.0195]));
  cast(lf, M.aluCut, shape(outline(0), [...ports, ...jBolts.map(([x, y]) => circlePts(x, y, 0.0033, 6))]), 0.009, 'z', 0, 0, -0.0045);
  const A0 = [0.124, 0.288], A2 = [F[0] - 0.007 * nx, F[1] - 0.007 * ny], A1 = [0.1853, 0.2722];
  const duct = (z, a0, b0, a1, b1, n, t0, t1, st) => Array.from({ length: st + 1 }, (_, i) => {
    const t = lerp(t0, t1, i / st), u = 1 - t;
    const x = u * u * A0[0] + 2 * u * t * A1[0] + t * t * A2[0], y = u * u * A0[1] + 2 * u * t * A1[1] + t * t * A2[1];
    const h = Math.atan2(u * (A1[1] - A0[1]) + t * (A2[1] - A1[1]), u * (A1[0] - A0[0]) + t * (A2[0] - A1[0]));
    return ringAt([x, y, z], [0, 0, 1], [-Math.sin(h), Math.cos(h), 0], sup(lerp(a0, a1, t), lerp(b0, b1, t), 2.3, n));
  });
  const bossAng = Math.atan2(RAIL[0] - 0.143, RAIL[1] - 0.305);
  CYLZ.forEach((z, k) => {
    skin(low, M.aluCut, duct(z, 0.031, 0.0195, 0.0335, 0.0235, 18, 0, 1, 8), { caps: 0 });
    skin(low, M.steelDark, duct(z, 0.026, 0.0155, 0.029, 0.0195, 14, 0.25, 1.06, 5), { caps: 1, inside: true });
    const b = grp(low, 0.1475, 0.3155, z); b.rotation.z = -bossAng;
    cyl(b, M.aluCut, 0.0098, 0.0125, 0.024, 'y', 0, -0.006, 0, 12);
    for (const s of [-1, 1]) box(low, M.aluCut, 0.05, 0.004, 0.0045, 0.172, 0.262, z + s * 0.016, 0, 0, 0.32); // ribs under each duct
  });
  // flange against the head, webs between the ducts, bolts
  extrude(low, M.aluCut, shape(roundPoly([[-0.229, 0.264], [0.226, 0.264], [0.229, 0.312], [-0.232, 0.312]], 3, 0.009)), 0.010, 'x', 0.1295, 0, 0);
  for (const z of [0.1365, -0.0455]) { box(low, M.aluCut, 0.058, 0.004, 0.034, 0.164, 0.2875, z, 0, 0, 0.12); rbox(low, M.aluCut, 0.020, 0.026, 0.014, 0.003, 0.176, 0.314, z); }
  for (const [y, z] of [[0.3055, 0.137], [0.3055, -0.0455], [0.3055, -0.2215], [0.270, 0.0455], [0.270, -0.1365], [0.270, 0.2215]]) bolt(low, M.steelDark, 0.0042, 0.008, 'x', 0.1385, y, z);
  // lug on the gearbox end
  const lug = plane(low, [F[0] - 0.004, F[1] - 0.006, -0.252], left, slope);
  ring(lug, M.aluCut, 0.0085, 0.0155, 0.024, 'z', 0, -0.004, -0.004, 16); box(lug, M.aluCut, 0.022, 0.018, 0.008, -0.018, 0, -0.005);

  // ===== upper manifold: one black moulding that is also the engine cover
  const im = part('int_manifold', 'Inlet manifold', 'intake',
    'One large black plastic moulding that doubles as the engine cover. Air enters at the gearbox end, fills the ribbed chamber along the back and splits into five long runners that sweep over the engine to the ports at the front. Long runners help the 2.4 pull well at low revs.', PT,
    { explode: V(0.14, 0.62, 0), specs: { Material: 'Moulded plastic', Runners: 'Five', Fixings: 'Six bolts at the front, two feet at the back' } });
  const jf = plane(im, [F[0], F[1], 0], left, slope);
  cast(jf, P, shape(outline(-0.0006)), 0.0065, 'z', 0, 0, 0.0034);
  for (const z of CYLZ) cast(jf, M.rubber, shape(circlePts(0, 0, 1, 18).map(([a, b]) => [a * 0.031, b * 0.0215]), [circlePts(0, 0, 1, 18).map(([a, b]) => [a * 0.029, b * 0.0195])]), 0.001, 'z', -z, 0, 0.0002);
  for (const [x, y] of jBolts) { cyl(jf, P, 0.0072, 0.0082, 0.014, 'z', x, y, 0.011, 12); bolt(jf, M.steel, 0.0036, 0.006, 'z', x, y, 0.021); }
  // runners
  const RR = 0.0824, sx = F[0] + 0.006 * nx, sy = F[1] + 0.006 * ny, arc = RR * (Math.PI - ANG), xe = sx - RR * Math.sin(ANG), LEN = arc + xe + 0.036;
  const along = (d) => {
    if (d < arc) { const h = ANG + d / RR; return [sx + RR * (Math.sin(h) - Math.sin(ANG)), sy + RR * (Math.cos(ANG) - Math.cos(h)), h]; }
    return [xe - (d - arc), sy + RR * (1 + Math.cos(ANG)) - 0.0015 * ease(arc, LEN, d), Math.PI];
  };
  const st = [0, 0.045, 0.1, 0.155, 0.21, 0.265, 0.32, 0.375, 0.43, 0.485, 0.54, 0.62, 0.7, 0.78, 0.88, 1];
  const pitch = (t) => lerp(1, 0.742, ease(0.1, 0.64, t));
  CYLZ.forEach((z, k) => {
    const rings = st.map((t) => {
      const [x, y, h] = along(t * LEN), q = ease(0, 0.6, t), w = lerp(0.0335, 0.0278, q), hh = lerp(0.0212, 0.0200, q), gap = E.PITCH * pitch(t) / 2 - w;
      const slot = lerp(0.0045, gap, ease(0.30, 0.42, t));
      const lip = (s) => { const nb = k - s; return nb < 0 || nb > 4 ? 0.0075 : (Math.min(k, nb) === 1 || Math.min(k, nb) === 2 ? slot : gap); };
      const base = -hh, y0 = base + 0.0045, up = 2 * hh - 0.0045, pts = [[-w - lip(-1), base], [w + lip(1), base], [w + lip(1), y0], [w, y0]];
      for (let i = 1; i < 10; i++) { const a = (i / 10) * Math.PI, c = Math.cos(a), s = Math.sin(a); pts.push([Math.sign(c) * w * Math.abs(c) ** 0.8, y0 + up * s ** 0.8]); }
      pts.push([-w, y0], [-w - lip(-1), y0]);
      return ringAt([x, y, z * pitch(t)], [0, 0, 1], [Math.sin(h), -Math.cos(h), 0], pts);
    });
    skin(im, P, rings, { crease: [0, 1, 2, 3, 13, 14], caps: 1 });
  });
  // ribbed chamber: section in (x, y) about its centre, then the neck that turns forward to the throttle
  const cy = 0.4335, axX = Math.cos(TILT), axY = -Math.sin(TILT), RE = 0.113, z1 = MOUTH[2] + RE;
  const chamber = (front, blend = 0, rx = 0.041) => {
    const a = (front + 0.142) / 2, sq = sup(a, 0.0315, 3.8, 28).map(([u, v]) => {
      const back = clamp((-0.018 - u) / (a - 0.018), 0, 1);
      return v > 0 ? [u, v - 0.015 * back * back] : [u + 0.020 * back * (v / -0.0315), v];
    });
    return blend ? mix2(sq, sup(rx, rx, 2.2, 28), blend) : sq;
  };
  const midX = (front) => (front - 0.142) / 2, frontAt = (z) => -0.030 - 0.015 * ease(-0.165, z1, z);
  const rings = [];
  for (const [z, s] of [[0.1835, 0.90], [0.182, 0.955], [0.1785, 0.988], [0.173, 1], [-0.165, 1], [-0.20, 1], [-0.235, 1]]) rings.push(ringAt([midX(frontAt(z)), cy, z], [1, 0, 0], [0, 1, 0], chamber(frontAt(z)).map(([u, v]) => [u * s, v * s])));
  const x0 = midX(-0.045), yEnd = MOUTH[1] + (MOUTH[0] - x0 - RE) * Math.tan(TILT), neck = [];
  for (let i = 0; i <= 10; i++) { const f = (i / 10) * Math.PI / 2; neck.push([x0 + RE * (1 - Math.cos(f)), lerp(cy, yEnd, ease(-0.05, 1.12, i / 10)), z1 - RE * Math.sin(f)]); }
  const LF = 0.088, end = [MOUTH[0] - LF * axX, MOUTH[1] - LF * axY, MOUTH[2]];
  neck.push([lerp(neck[10][0], end[0], 0.5), lerp(neck[10][1], end[1], 0.5), MOUTH[2]], end);
  neck.forEach((c, i) => {
    const T = i === 0 ? [0, 0, -1] : i > 10 ? [axX, axY, 0] : v3nrm(v3sub(neck[i + 1], neck[i - 1]));
    const U = v3nrm([-T[2], 0, T[0]]), W = v3crs(U, T);
    rings.push(ringAt(c, U, W, chamber(-0.045, ease(0, 10, i))));
  });
  skin(im, P, rings, { caps: 1 });
  // transverse ribs over the chamber
  const rib = (z) => {
    const fr = frontAt(z), c = chamber(fr), idx = []; for (let i = 27; i < 28; i++) idx.push(i); for (let i = 0; i <= 14; i++) idx.push(i);
    const cx = midX(fr), inn = [], out = [];
    for (const i of idx) { const [u, v] = c[i], q = c[(i + 27) % 28], r = c[(i + 1) % 28], tx = r[0] - q[0], ty = r[1] - q[1], l = Math.hypot(tx, ty); inn.push([cx + u - (ty / l) * 0.001, cy + v + (tx / l) * 0.001]); out.push([cx + u + (ty / l) * 0.0058, cy + v - (tx / l) * 0.0058]); }
    const pts = out.map(([x, y]) => [x, Math.min(y, 0.4708)]).concat(inn.reverse());
    extrude(im, P, shape(pts), 0.0027, 'z', 0, 0, z);
  };
  for (let i = 0; i < 26; i++) rib(0.1565 - i * 0.0166);
  // seam between the two shells, along the back and round the end
  extrude(im, P, shape([[-0.138, 0.4285], [-0.1462, 0.4235], [-0.1462, 0.4200], [-0.136, 0.4185]]), 0.436, 'z', 0, 0, -0.044);
  extrude(im, P, shape([[-0.180, 0.4285], [-0.1868, 0.4235], [-0.1868, 0.4200], [-0.180, 0.4185]]), 0.100, 'x', -0.088, 0, 0, 0, 0, Math.PI, 0);
  // name plate, flush with the ribs
  const pl = plane(im, [-0.0925, 0.4686, -0.0005], left, [-1, 0, 0]);
  const plate = [[-0.0955, 0.0155], [0.082, 0.0155], ...circlePts(0.082, 0, 0.0155, 8, Math.PI / 2, -Math.PI / 2).slice(1), [0.072, -0.0135], [0.0565, -0.0125], [0.0525, -0.0055], [0.047, -0.0145], [-0.045, -0.0145], [-0.0515, -0.0055], [-0.058, -0.0145], [-0.0785, -0.0145], [-0.0875, 0.0095], [-0.0955, 0.0095]];
  extrude(pl, P, shape(plate), 0.0045, 'z', 0, 0, -0.0002);
  volvo(pl, M.plasticLight, 0.163, 0.0009, 0.0035, 0.0006, 0.0019);
  // map sensor on its flange, and the box moulded in below it
  rbox(im, P, 0.094, 0.036, 0.106, 0.008, 0.012, 0.4205, -0.2295);
  cyl(im, P, 0.021, 0.023, 0.014, 'y', -0.012, 0.443, -0.229, 18);
  extrude(im, M.plasticGrey, shape(hullOfCircles([[0, 0, 0.0105], [0, 0.0185, 0.0055], [0, -0.0185, 0.0055]], 14)), 0.005, 'y', -0.012, 0.4525, -0.229);
  rbox(im, M.plastic, 0.021, 0.016, 0.019, 0.003, -0.008, 0.461, -0.229); rbox(im, M.plastic, 0.016, 0.011, 0.014, 0.002, 0.009, 0.4605, -0.229);
  for (const s of [-1, 1]) bolt(im, M.steel, 0.0022, 0.004, 'y', -0.012, 0.4572, -0.229 + s * 0.0185);
  // rear feet and the swelling between them
  for (const z of [0.115, -0.115]) {
    for (const s of [-1, 1]) extrude(im, P, shape([[-0.123, 0.4215], [-0.1440, 0.4215], [-0.1625, 0.3790], [-0.1625, 0.3725], [-0.136, 0.3725]]), 0.003, 'z', 0, 0, z + s * 0.0115);
    rbox(im, P, 0.030, 0.0055, 0.026, 0.002, -0.1485, 0.3745, z); box(im, P, 0.0035, 0.046, 0.023, -0.1335, 0.3975, z, 0, 0, 0.12);
    hex(im, M.steel, 0.0042, 0.0075, 'y', -0.1535, 0.3772, z);
  }
  cyl(im, P, 0.004, 0.021, 0.034, 'y', -0.129, 0.404, 0, 16);
  // vacuum take-off for the brake servo on the outside of the neck
  { const g = grp(im, -0.087, 0.4145, -0.3565); g.quaternion.setFromUnitVectors(V(0, 1, 0), V(-0.75, 0, -0.66).normalize()); cyl(g, P, 0.0085, 0.0085, 0.050, 'y', 0, 0.006, 0, 14); cyl(g, M.plasticGrey, 0.0115, 0.0115, 0.020, 'y', 0, 0.034, 0, 14); }
  // square flange that carries the throttle body
  const tf = plane(im, end, [0, 0, -1], [axY * -1, axX, 0]);
  cast(tf, P, shape(roundPoly([[-0.049, -0.047], [0.049, -0.047], [0.049, 0.047], [-0.049, 0.047]], 3, 0.012)), 0.011, 'z', 0, 0, 0.0015, 0.001);

  // ===== throttle body: local x runs down the bore, out of the mouth
  const tb = part('int_throttle', 'Electronic throttle body', 'intake',
    'Drive-by-wire throttle at the gearbox end of the manifold. The accelerator pedal only sends a signal; a small electric motor in the side housing opens the round flap to let more air in.', PT,
    { explode: V(0.30, 0.52, -0.12), specs: { Bore: '70 mm (model)', Control: 'Electric motor, no cable' } });
  const tg = grp(tb, ...MOUTH); tg.rotation.z = -TILT;
  lathe(tg, M.alu, [[0.035, 0], [0.0385, 0], [0.042, -0.002], [0.042, -0.0065], [0.0402, -0.009], [0.0402, -0.026], [0.043, -0.031], [0.043, -0.0735], [0.035, -0.0735], [0.035, 0]], 'x', 0, 0, 0, 36);
  cast(tg, M.alu, shape(roundPoly([[-0.045, -0.043], [0.045, -0.043], [0.045, 0.043], [-0.045, 0.043]], 3, 0.011), [circlePts(0, 0, 0.0352, 28)]), 0.009, 'x', -0.0765, 0, 0);
  for (const y of [-0.034, 0.034]) for (const z of [-0.036, 0.036]) { cyl(tg, M.alu, 0.0078, 0.0088, 0.045, 'x', -0.052, y, z, 12); bolt(tg, M.steel, 0.0036, 0.006, 'x', -0.026, y, z); }
  // motor and gear housing on the car's left, spindle end on the right
  rbox(tg, M.alu, 0.058, 0.092, 0.026, 0.006, -0.046, -0.004, -0.053);
  cast(tg, M.plastic, shape(roundPoly([[-0.079, -0.054], [-0.012, -0.054], [-0.010, 0.012], [-0.028, 0.046], [-0.079, 0.046]], 3, 0.012)), 0.013, 'z', 0, 0, -0.0725, 0.0015);
  cyl(tg, M.plastic, 0.021, 0.021, 0.006, 'z', -0.046, 0.012, -0.0825, 22);
  for (const [x, y] of [[-0.073, -0.047], [-0.018, -0.047], [-0.016, 0.008], [-0.073, 0.039], [-0.033, 0.037]]) bolt(tg, M.steel, 0.002, 0.003, 'z', x, y, -0.0815);
  rbox(tg, M.plastic, 0.030, 0.018, 0.022, 0.003, -0.012, -0.050, -0.067); rbox(tg, M.plasticGrey, 0.010, 0.013, 0.017, 0.002, 0.006, -0.050, -0.067);
  cyl(tg, M.alu, 0.0105, 0.013, 0.012, 'z', -0.046, 0, 0.0475, 14);
  const flap = dyn(grp(tg, -0.046, 0, 0));
  cyl(flap, M.brass, 0.0345, 0.0345, 0.002, 'x', 0, 0, 0, 28); cyl(flap, M.steel, 0.004, 0.004, 0.07, 'z', 0, 0, 0, 8);

  // ===== fuel rail and injectors
  const fr = part('int_rail', 'Fuel rail and injectors', 'intake',
    'The aluminium rail holds petrol at about 3.8 bar and feeds five injectors, which spray it at the back of the inlet valves in pulses timed by the engine computer.', PT, { explode: V(0.22, 0.24, 0) });
  const [rx, ry] = RAIL, R = 0.0118;
  cyl(fr, M.alu, R, R, 0.440, 'z', rx, ry, -0.005, 22);
  extrude(fr, M.alu, shape([[-0.0118, -0.002], [0.002, -0.0118], [0.0115, -0.0165], [0.0105, -0.0195], [-0.004, -0.0155], [-0.0135, -0.006]]), 0.43, 'z', rx, ry, -0.005);
  for (const z of [0.2165, -0.2265]) cyl(fr, M.alu, 0.0128, 0.0128, 0.006, 'z', rx, ry, z, 20);
  cyl(fr, M.steel, 0.0048, 0.0062, 0.022, 'z', rx, ry, -0.240, 12); torus(fr, M.steel, 0.0052, 0.0014, 'z', rx, ry, -0.246, 12, 6);
  for (const z of CYLZ) {
    const ig = grp(fr, rx, ry, z); ig.rotation.z = -bossAng;
    cyl(ig, M.alu, 0.0088, 0.0088, 0.012, 'y', 0, -0.014, 0, 12);
    cyl(ig, M.green, 0.0072, 0.0072, 0.0028, 'y', 0, -0.0212, 0, 12);
    cyl(ig, M.plastic, 0.0074, 0.0068, 0.018, 'y', 0, -0.0312, 0, 12);
    cyl(ig, M.steel, 0.0055, 0.0055, 0.010, 'y', 0, -0.0445, 0, 10);
    const c = grp(ig, -0.010, -0.024, 0); c.rotation.z = 0.85;
    rbox(c, M.plastic, 0.013, 0.021, 0.014, 0.0025, 0, 0.004, 0);
  }
  for (const z of [0.143, -0.06]) { box(fr, M.alu, 0.016, 0.016, 0.016, rx + 0.0085, ry - 0.024, z); bolt(fr, M.steelDark, 0.0036, 0.006, 'y', rx + 0.0125, ry - 0.0105, z); }
  bake(flap);
  return flap;
}

// ---------------------------------------------------------------- build
export function buildEngine(PT) {
  const { DECK, HY0, CYLZ, MAINZ, BZ0, BZ1, CR, ROD, CAMX, CAMY } = E;
  const D8 = DECK - 0.008;
  const anim = { pistons: [], rods: [], pulleys: [], belts: [], tracks: [] };
  const alu = M.aluCut, aluD = M.aluDarkCut;
  const specs = (o) => Object.entries(o);

  // ===== cylinder block
  const blk = part('eng_block', 'Cylinder block', 'engine',
    'The aluminium block holds the five cylinders in a row. Each bore has a cast-in iron liner the pistons run in, and water jackets around them carry coolant. Volvo called this family the modular or "whiteblock" engine.', PT,
    { explode: V(0, 0, 0), specs: specs({ Layout: 'In-line 5, transverse', Capacity: '2435 cc', Bore: '83 mm', Stroke: '90 mm', Material: 'Aluminium alloy' }) });
  const wall = [[0.092, 0], [0.100, 0], [0.098, 0.03], [0.072, 0.10], [0.072, D8], [0.064, D8], [0.064, 0.10], [0.090, 0.03]];
  extrude(blk, alu, shape(wall), BZ1 - BZ0, 'z', 0, 0, 0);
  extrude(blk, alu, shape(wall.map(([x, y]) => [-x, y]).reverse()), BZ1 - BZ0, 'z', 0, 0, 0);
  // The 84 mm model flange passes through the rear casting. Allow 0.05 mm
  // radial display clearance at the polygon flats, not just at the vertices.
  // No seal or factory housing dimension is implied by this construction.
  const flangeR = 0.042, halfSegments = 16;
  const rearR = (flangeR + 0.00005) / Math.cos(Math.PI / (2 * halfSegments));
  const ends = [[BZ1 - 0.006, 0.036], [BZ0 + 0.006, rearR]];
  const endPlate = r => [[-0.100, 0], [-r, 0], ...circlePts(0, 0, r, halfSegments, Math.PI, 0).slice(1), [r, 0], [0.100, 0], [0.098, 0.03], [0.072, 0.10], [0.072, DECK], [-0.072, DECK], [-0.072, 0.10], [-0.098, 0.03]];
  for (const [z, r] of ends) extrude(blk, alu, shape(endPlate(r)), 0.012, 'z', 0, 0, z);
  const bulk = [[-0.090, 0], [-E.MAIN_HSG, 0], ...circlePts(0, 0, E.MAIN_HSG, 14, Math.PI, 0).slice(1), [E.MAIN_HSG, 0], [0.090, 0], [0.088, 0.03], [0.064, 0.09], [-0.064, 0.09], [-0.088, 0.03]];
  for (const z of MAINZ) extrude(blk, alu, shape(bulk), 0.018, 'z', 0, 0, z);
  const deckHoles = CYLZ.map((zc) => circlePts(0, -zc, 0.0415, 40));
  extrude(blk, alu, shape([[-0.072, -BZ1], [0.072, -BZ1], [0.072, -BZ0], [-0.072, -BZ0]], deckHoles), 0.008, 'y', 0, DECK - 0.004, 0);
  for (const zc of CYLZ) ring(blk, M.ironCut, 0.0415, 0.0475, 0.14, 'y', 0, DECK - 0.07, zc, 40);
  dressBlock(blk);
  // ===== bedplate (lower block) with main bearing caps
  const bed = part('eng_bedplate', 'Bedplate and main bearing caps', 'engine',
    'The lower half of the crankcase. It ties all six main bearing caps into one stiff casting, so the crankshaft is held in six bearings between and either side of the cylinders.', PT, { explode: V(0, -0.16, 0) });
  const bw = [[0.088, -0.065], [0.096, -0.065], [0.100, 0], [0.092, 0]];
  extrude(bed, alu, shape(bw), BZ1 - BZ0, 'z', 0, 0, 0);
  extrude(bed, alu, shape(bw.map(([x, y]) => [-x, y]).reverse()), BZ1 - BZ0, 'z', 0, 0, 0);
  const lowerPlate = r => [[-0.096, -0.065], [0.096, -0.065], [0.100, 0], [r, 0], ...circlePts(0, 0, r, halfSegments, 0, -Math.PI).slice(1), [-r, 0], [-0.100, 0]];
  for (const [z, r] of ends) extrude(bed, alu, shape(lowerPlate(r)), 0.012, 'z', 0, 0, z);
  const cap = [[-0.088, -0.060], [0.088, -0.060], [0.090, 0], [E.MAIN_HSG, 0], ...circlePts(0, 0, E.MAIN_HSG, 14, 0, -Math.PI).slice(1), [-E.MAIN_HSG, 0], [-0.090, 0]];
  for (const z of MAINZ) {
    extrude(bed, alu, shape(cap), 0.018, 'z', 0, 0, z);
    ring(bed, M.brass, E.MAIN_R + 0.00005, E.MAIN_HSG, 0.018, 'z', 0, 0, z, 32);
    for (const s of [1, -1]) bolt(bed, M.steelDarkCut, 0.005, 0.01, 'y', s * 0.05, -0.066, z);
  }
  dressBedplate(bed);
  // ===== oil sump
  buildSump(PT);

  // ===== crankshaft (rotates)
  const crankP = part('eng_crank', 'Crankshaft', 'engine',
    'Forged steel crank with five throws spaced 72 degrees apart and counterweights on the webs. It turns the up-and-down movement of the pistons into rotation and drives the timing belt from its front end.', PT,
    { explode: V(0, -0.08, 0), specs: specs({ 'Throw spacing': '72 degrees', 'Main bearings': '6', 'Firing order': '1-2-4-5-3' }) });
  const crank = dyn(grp(crankP));
  for (const z of MAINZ) cyl(crank, M.steel, E.MAIN_R, E.MAIN_R, 0.02, 'z', 0, 0, z, 28);
  const web = [...circlePts(0, CR, 0.032, 18, 20 * D2R, 160 * D2R), [-0.038, 0.0], ...circlePts(0, 0, 0.072, 22, 192 * D2R, 348 * D2R), [0.038, 0.0]];
  E.CYLZ.forEach((zc, k) => {
    const a = (E.FIRE[k] % 360) * D2R;
    const px = -CR * Math.sin(a), py = CR * Math.cos(a);
    cyl(crank, M.steel, 0.025, 0.025, 0.026, 'z', px, py, zc, 24);
    for (const s of [1, -1]) {
      const m = extrude(crank, M.iron, shape(web), 0.0235, 'z', 0, 0, zc + s * 0.02375, 0.0015);
      m.rotation.z = a;
    }
  });
  cyl(crank, M.steel, 0.021, 0.021, 0.092, 'z', 0, 0, 0.276, 24);
  cyl(crank, M.steel, 0.0105, 0.0105, 0.022, 'z', 0, 0, 0.333, 16); hex(crank, M.steelDark, 0.0130, 0.0125, 'z', 0, 0, 0.3222); // threaded end and centre nut
  cyl(crank, M.steel, flangeR, flangeR, 0.04, 'z', 0, 0, -0.258, 28);
  // ===== flywheel
  const fwP = part('eng_flywheel', 'Dual-mass flywheel', 'trans',
    'Bolted to the back of the crank. Two masses joined by springs soak up the five-cylinder\'s pulses before they reach the gearbox, and the ring gear around the edge is what the starter turns.', PT,
    { explode: V(0, 0, -0.12) });
  const fw = dyn(grp(fwP));
  lathe(fw, M.steel, [[0.03, -0.278], [0.142, -0.278], [0.142, -0.300], [0.118, -0.300], [0.118, -0.318], [0.06, -0.318], [0.06, -0.300], [0.03, -0.300]].reverse(), 'z', 0, 0, 0, 48).rotation.x = 0;
  addMesh(fw, gearGeo(0.150, 0.012, 110, 0.004), M.steelDark, 0, 0, -0.287);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; bolt(fw, M.steelDark, 0.004, 0.006, 'z', Math.cos(a) * 0.036, Math.sin(a) * 0.036, -0.320); }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; cyl(fw, M.steelDark, 0.008, 0.008, 0.004, 'z', Math.cos(a) * 0.09, Math.sin(a) * 0.09, -0.276, 12); }

  // ===== pistons and rods
  // ring grooves cut into the lands; the skirt steps out to class C below the oil ring groove
  const pProf = [[0, 0.031], [0.040, 0.031], [E.LAND_R, 0.0292]];
  for (const [c, w] of E.RINGS) {
    const g = w / 2 + E.RING_AX;
    pProf.push([E.LAND_R, c + g], [E.GROOVE_R, c + g], [E.GROOVE_R, c - g], [E.LAND_R, c - g]);
  }
  pProf.push([E.LAND_R, 0.0125], [E.SKIRT_R, 0.0115], [E.SKIRT_R, -0.034], [0.035, -0.034], [0.035, 0.019], [0, 0.019]);
  const pistonGeo = new THREE.LatheGeometry(pProf.reverse().map(([a, b]) => new THREE.Vector2(a, b)), 40);
  const rodBeam = shape([[-0.013, 0.03], [0.013, 0.03], [0.008, ROD - 0.016], [-0.008, ROD - 0.016]]);
  E.CYLZ.forEach((zc, k) => {
    const pp = part('eng_piston' + (k + 1), 'Piston ' + (k + 1), 'engine',
      'Cast aluminium piston with two compression rings and an oil control ring. Combustion pressure pushes it down on the power stroke. Cylinder ' + (k + 1) + ' fires ' + ['first', 'second', 'fifth', 'third', 'fourth'][k] + ' in the 1-2-4-5-3 order.', PT,
      { explode: V(0.2, 0.06, 0), specs: specs({ 'Ring widths': '1.2, 1.5 and 2.0 mm', 'Gudgeon pin': '21 × 57 mm', 'Skirt (class C)': '82.950 to 82.960 mm' }) });
    const pm = dyn(grp(pp, 0, 0, zc));
    addMesh(pm, pistonGeo, M.alu);
    for (const [c, w] of E.RINGS) ring(pm, M.steelDark, E.RING_IR, E.RING_OR, w, 'y', 0, c, 0, 40);
    cyl(pm, M.steel, E.PIN_R, E.PIN_R, E.PIN_L, 'z', 0, 0, 0, 16);
    // pin bosses: bore matches the pin, outer shape reconstructed; inner faces clear the 22 mm small end
    for (const s of [1, -1]) {
      ring(pm, M.alu, E.PIN_R + 0.00005, 0.0165, E.PIN_L / 2 - 0.0125, 'z', 0, 0, s * (0.0125 + E.PIN_L / 2) / 2, 20);
      box(pm, M.alu, 0.02, 0.0075, E.PIN_L / 2 - 0.0125, 0, 0.01525, s * (0.0125 + E.PIN_L / 2) / 2);
    }
    cyl(pm, M.aluDark, 0.03, 0.03, 0.001, 'y', 0, 0.0313, 0, 30); // carbon on crown
    anim.pistons.push({ m: pm, zc, k });
    const rp = part('eng_rod' + (k + 1), 'Connecting rod ' + (k + 1), 'engine',
      'Forged steel rod linking piston ' + (k + 1) + ' to the crankshaft. The big end runs on a split shell bearing around the crank pin; the small end carries the gudgeon pin.', PT,
      { explode: V(0.2, -0.06, 0) });
    const rm = dyn(grp(rp, 0, 0, zc));
    ring(rm, M.steel, 0.0252, 0.034, 0.022, 'z', 0, 0, 0, 28);
    ring(rm, M.steel, E.PIN_R + 0.00005, 0.0165, 0.022, 'z', 0, ROD, 0, 20);
    extrude(rm, M.steel, rodBeam, 0.012, 'z', 0, 0, 0);
    for (const s of [1, -1]) {
      extrude(rm, M.steel, shape([[s * 0.013, 0.03], [s * 0.017, 0.03], [s * 0.011, ROD - 0.016], [s * 0.008, ROD - 0.016]]), 0.022, 'z', 0, 0, 0);
      bolt(rm, M.steelDark, 0.0035, 0.008, 'y', s * 0.026, -0.03, 0);
    }
    box(rm, M.steelDark, 0.068, 0.0012, 0.0225, 0, -0.001, 0);
    anim.rods.push({ m: rm, zc, k });
  });

  // ===== cylinder head
  const head = part('eng_head', 'Cylinder head', 'engine',
    'Aluminium head with four valves per cylinder: two inlet at the front and two exhaust at the back. It forms the top of each combustion chamber and carries both camshafts, the spark plugs and the coolant passages.', PT,
    { explode: V(0, 0.24, 0), specs: specs({ Valves: '20 (4 per cylinder)', Camshafts: 'Twin overhead (DOHC)', 'Compression ratio': '10.3 : 1' }) });
  // Reconstructed centres. Bring the four heads inside the 83 mm bore, and
  // leave room for the full stems and the bucket caps below the camshafts.
  const VIN = 0.020, VEX = -VIN, VOFF = 0.018, seatY = HY0 + 0.011;
  const alphaI = Math.atan2(CAMX - VIN, CAMY - seatY);
  const LC = Math.hypot(CAMX - VIN, CAMY - seatY);
  const faceWidth = 0.0015, faceRise = faceWidth * Math.tan(E.FACE_DEG * D2R);
  const springSeat = .040;
  const floorHoles = [];
  for (const zc of CYLZ) {
    for (const side of [1,-1]) for (const bank of [1,-1]) {
      const z = zc + side * VOFF, x = bank * VIN;
      const {radius:r} = bank>0 ? E.INLET : E.EXHAUST;
      // Relief includes sideways travel as the tilted valve opens.
      floorHoles.push(circlePts(bank*.018, -z, r+.0015, 40));
      const seat = grp(head,x,seatY,z);
      seat.rotation.z = -bank * alphaI;
      lathe(seat, M.ironCut, [[r,0],[r+.001,0],[r+.001,.004],
        [r-faceWidth,.004],[r-faceWidth,faceRise],[r,0]], 'y',0,0,0,32);
      // The fixed guide and spring platform share the moving valve's axis.
      // This support profile and the guide clearance are reconstructed.
      const guide = E.STEM_R+.00005;
      lathe(seat, M.aluCut, [[guide,.016],[.008,.016],[.007,.030],
        [.0115,springSeat-.003],[.0115,springSeat],[.0055,springSeat],
        [.0055,.050],[guide,.050],[guide,.016]], 'y',0,0,0,32);
    }
    floorHoles.push(circlePts(0, -zc, 0.0075, 14));
  }
  extrude(head, alu, shape([[-0.12, -BZ1], [0.12, -BZ1], [0.12, -BZ0], [-0.12, -BZ0]], floorHoles), 0.014, 'y', 0, HY0 + 0.007, 0);
  const hw = [[0.112, HY0 + 0.014], [0.123, HY0 + 0.014], [0.120, CAMY], [0.112, CAMY]];
  extrude(head, alu, shape(hw), BZ1 - BZ0, 'z', 0, 0, 0);
  extrude(head, alu, shape(hw.map(([x, y]) => [-x, y]).reverse()), BZ1 - BZ0, 'z', 0, 0, 0);
  const notch = (cx, up) => circlePts(cx, CAMY, 0.0145, 12, up ? Math.PI : 0, up ? 0 : -Math.PI).slice(1);
  const hend = [[-0.12, HY0], [0.12, HY0], [0.12, CAMY], [CAMX + 0.0145, CAMY], ...notch(CAMX, false), [CAMX - 0.0145, CAMY], [-CAMX + 0.0145, CAMY], ...notch(-CAMX, false), [-CAMX - 0.0145, CAMY], [-0.12, CAMY]];
  for (const z of [BZ1 - 0.005, BZ0 + 0.005]) extrude(head, alu, shape(hend), 0.010, 'z', 0, 0, z);
  for (const cx of [CAMX, -CAMX]) for (const z of MAINZ) {
    extrude(head, alu, shape([[cx - 0.024, HY0 + 0.014], [cx + 0.024, HY0 + 0.014], [cx + 0.024, CAMY], [cx + 0.0145, CAMY], ...notch(cx, false), [cx - 0.0145, CAMY], [cx - 0.024, CAMY]]), 0.014, 'z', 0, 0, z);
  }
  for (const zc of CYLZ) {
    ring(head, alu, 0.0115, 0.0155, 0.3625 - (HY0 + 0.014), 'y', 0, (0.3625 + HY0 + 0.014) / 2, zc, 20);
    for (const s of [1, -1]) {
      tube(head, alu, [[VIN, HY0 + 0.016, zc + s * VOFF], [0.068, HY0 + 0.042, zc + s * 0.012], [0.124, HY0 + 0.062, zc + s * 0.007]], 0.0105, 16, 10);
      tube(head, alu, [[VEX, HY0 + 0.016, zc + s * VOFF], [-0.068, HY0 + 0.040, zc + s * 0.011], [-0.124, HY0 + 0.058, zc + s * 0.006]], 0.0095, 16, 10);
    }
  }
  dressHead(head);
  // The old unperforated gasket ran across the combustion chambers.
  extrude(head, M.steelDarkCut, shape([[-.123,-BZ1],[.123,-BZ1],[.123,-BZ0],[-.123,-BZ0]],
    deckHoles), .0015, 'y', 0, DECK+.00075, 0);
  // ===== camshaft cover, coils, filler
  buildTopEnd(PT, notch);

  // ===== camshafts (rotate) with lobes, journals and pulleys
  E.ALPHA = alphaI; E.LC = LC;
  const baseRadius = .016;
  // The lobe flanks and timing are illustrative. The face of a flat bucket
  // follows the furthest projected point of the rotating lobe, not its radius
  // on the stem axis. Use the very same points for the mesh and animation.
  const lobePoints = lift => Array.from({length:360}, (_,i) => {
    const f=(i-180)*D2R;
    const r=baseRadius+(Math.abs(f)<Math.PI/3 ? lift*(.5+.5*Math.cos(3*f)) : 0);
    return [r*Math.sin(f), -r*Math.cos(f)];
  });
  function bucketLift(points, angle) {
    const sx=-Math.sin(angle), sy=-Math.cos(angle);
    let reach=baseRadius;
    for (const p of points) reach=Math.max(reach, p[0]*sx + p[1]*sy);
    return reach-baseRadius;
  }
  const cams = [];
  for (const [id, nm, cx, peak, tilt, Lmax] of [['eng_camin', 'Inlet camshaft', CAMX, 450, -alphaI, E.LIFT_IN], ['eng_camex', 'Exhaust camshaft', -CAMX, 270, alphaI, E.LIFT_EX]]) {
    const cp = part(id, nm, 'engine',
      (cx > 0 ? 'Opens the ten inlet valves. Its belt pulley contains the variable valve timing unit, which uses oil pressure to twist the cam a few degrees ahead at higher revs for better power and economy.'
        : 'Opens the ten exhaust valves. Each lobe pushes a bucket tappet down, and the valve spring closes the valve again as the lobe turns away.') + ' Camshafts turn at half crankshaft speed.', PT,
      { explode: V(cx > 0 ? 0.1 : -0.1, 0.42, 0) });
    const cm = dyn(grp(cp, cx, CAMY, 0));
    cyl(cm, M.steel, 0.0125, 0.0125, BZ1 - BZ0 + 0.03, 'z', 0, 0, 0.012, 16);
    for (const z of MAINZ) cyl(cm, M.steel, 0.0144, 0.0144, 0.016, 'z', 0, 0, z, 20);
    const points = lobePoints(Lmax), ls = shape(points), phases = [];
    CYLZ.forEach((zc, k) => {
      const ph = ((E.FIRE[k] + peak) / 2) * D2R + tilt;
      phases.push(ph);
      for (const s of [1, -1]) { const lm = extrude(cm, M.iron, ls, 0.013, 'z', 0, 0, zc + s * VOFF); lm.rotation.z = ph; }
    });
    cams.push({shaft:cm, points, phases});
  }
  // ===== valves, tappets and springs (instanced)
  const bucketTop = LC - baseRadius;
  const retainerY = .088, springLength = retainerY - springSeat;
  function valveSet({radius:r, length}) {
    const stem=E.STEM_R, tip=length-.0015, bucket=E.TAPPET_R;
    const turn = profile => new THREE.LatheGeometry(
      profile.map(([x,y])=>new THREE.Vector2(x,y)),32).toNonIndexed();
    const valve=turn([[0,-.0015],[r,-.0015],[r,0],[r-faceWidth,faceRise],
      [.008,.004],[.004,.009],[stem,.014],[stem,tip],[0,tip]]);
    const retainer=turn([[stem,retainerY],[.010,retainerY],[.0105,retainerY+.003],
      [stem,retainerY+.003],[stem,retainerY]]);
    // Inverted bucket with a hollow skirt around the retainer and spring.
    const cup=turn([[0,tip],[bucket-.0015,tip],[bucket-.0015,bucketTop-.019],
      [bucket,bucketTop-.019],[bucket,bucketTop],[0,bucketTop]]);
    return mergeGeometries([valve,retainer,cup]);
  }
  const springGeo = coilGeo(.0085, .0013, springLength, 6.5, 120);
  // Scale the wire envelope, including the end coils, to the support faces.
  springGeo.computeBoundingBox();
  const bounds = springGeo.boundingBox;
  const springScale = springLength / (bounds.max.y - bounds.min.y);
  springGeo.translate(0,-bounds.min.y,0);
  springGeo.scale(1,springScale,1);
  const valves = [];
  for (const [id, nm, x, tilt, dims, cam, lift] of [
    ['eng_valvesin', 'Inlet valves, springs and tappets', VIN, -alphaI, E.INLET, cams[0], E.LIFT_IN],
    ['eng_valvesex', 'Exhaust valves, springs and tappets', VEX, alphaI, E.EXHAUST, cams[1], E.LIFT_EX]]) {
    const vp = part(id, nm, 'engine',
      x > 0 ? 'Ten inlet valves let the air and fuel mixture into the cylinders. Each sits under a bucket tappet and is closed by its own coil spring. They are larger than the exhaust valves because it is harder to get air in than to push exhaust out.'
        : 'Ten exhaust valves let burnt gas out into the exhaust manifold. They run much hotter than the inlet valves, so they are smaller and made from heat-resistant steel.', PT,
      { explode: V(x > 0 ? 0.06 : -0.06, 0.33, 0), specs: specs({
        'Valve length': (dims.length*1000).toFixed(2)+' mm', 'Head diameter': dims.radius*2000+' mm',
        'Stem diameter': (E.STEM_R*2000).toFixed(2)+' mm', 'Face angle': E.FACE_DEG+'°',
        'Bucket diameter': E.TAPPET_R*2000+' mm', 'Peak lift': (lift*1000).toFixed(2)+' mm'
      }) });
    const vm = new THREE.InstancedMesh(valveSet(dims), M.steel, 10);
    const sm = new THREE.InstancedMesh(springGeo, M.spring, 10);
    vm.frustumCulled = sm.frustumCulled = false;
    vp.add(vm); vp.add(sm);
    const list = [];
    CYLZ.forEach((zc, k) => { for (const s of [1, -1]) list.push({ k, pos: V(x, seatY, zc + s * VOFF) }); });
    valves.push({ vm, sm, list, tilt, cam });
  }
  // ===== spark plugs and coils
  const plugs = part('eng_plugs', 'Spark plugs', 'electrical', 'One plug sits in the middle of each combustion chamber between the four valves, deep in a tube through the head.', PT, { explode: V(0, 0.5, 0) });
  for (const zc of CYLZ) {
    lathe(plugs, M.steel, [[0, HY0 + 0.001], [0.004, HY0 + 0.001], [0.006, HY0 + 0.004], [0.007, HY0 + 0.022], [0.0105, HY0 + 0.023], [0.0105, HY0 + 0.034], [0.006, HY0 + 0.036], [0, HY0 + 0.036]], 'y', 0, 0, zc, 6);
    cyl(plugs, M.plasticWhite, 0.0055, 0.0045, 0.05, 'y', 0, HY0 + 0.06, zc, 14);
  }

  // ===== belt drives
  buildTiming(PT, crank, anim);
  buildTimingCovers(PT);
  buildAccessories(PT, anim);

  // ===== mounts, filter, thermostat, starter, pipes, exhaust manifold
  buildOutside(PT);
  // one sensor on the non-turbo engine (component location list and wiring diagram, item 7/24)
  const ks = part('eng_knock', 'Knock sensor', 'electrical', 'A small microphone bolted to the block under the air box. It listens for pinking and lets the engine computer retard the ignition before it does any damage.', PT, { explode: V(0.12, 0, 0) });
  { const z = 0.045; cyl(ks, M.plastic, 0.013, 0.013, 0.012, 'x', 0.079, 0.15, z, 16); bolt(ks, M.steel, 0.004, 0.006, 'x', 0.087, 0.15, z); rbox(ks, M.plastic, 0.013, 0.016, 0.014, 0.003, 0.083, 0.163, z + 0.004); }
  const sens = part('eng_sensors', 'Crank and cam position sensors', 'electrical', 'The crank sensor sits over the flywheel and reads its teeth to measure engine speed and position. The cam sensors at the gearbox end tell the computer which cylinder is on its firing stroke.', PT, { explode: V(-0.1, 0.05, 0) });
  const cs = grp(sens, 0, 0, -0.287); cs.rotation.z = 0.42; // reads the flywheel teeth from above
  cyl(cs, M.plastic, 0.0090, 0.0090, 0.034, 'y', 0, 0.1740, 0, 12); rbox(cs, M.plastic, 0.022, 0.018, 0.022, 0.004, 0.004, 0.1960, 0); box(cs, M.steelDark, 0.030, 0.004, 0.020, 0, 0.1860, 0.014);
  for (const s of [1, -1]) { cyl(sens, M.plastic, 0.0098, 0.0098, 0.0060, 'y', s * 0.074, 0.3920, -0.2535, 14); box(sens, M.plastic, 0.012, 0.0070, 0.022, s * 0.074, 0.3920, -0.2680); }
  // the engine loom, its plugs and the smaller sensors are built in wiring.js
  // ===== inlet manifold, throttle and fuel rail
  const tbFlap = buildInlet(PT);

  // ===== oxygen sensors: one in the pipe just under the manifold flange, one in the middle of the catalyst.
  // The pipe and the catalyst themselves hang under the car and are built in bay.js.
  const o2 = part('exh_o2', 'Oxygen sensors', 'exhaust', 'The front sensor screws into the pipe just below the manifold flange and measures oxygen so the engine computer can keep the mixture right. The rear one sits in the middle of the catalyst and checks it is working.', PT, { explode: V(-0.12, -0.05, 0), specs: { Tightening: '45 Nm' } });
  const sensor = (p, d) => {
    const g = grp(o2, p[0], p[1], p[2]); g.quaternion.setFromUnitVectors(V(0, 1, 0), V(...d).normalize());
    cyl(g, M.steel, 0.0105, 0.0105, 0.0080, 'y', 0, 0.0040, 0, 18); cyl(g, M.steel, 0.0125, 0.0125, 0.0090, 'y', 0, 0.0130, 0, 6);
    lathe(g, M.steel, [[0.0095, 0.0170], [0.0095, 0.0300], [0.0082, 0.0330], [0.0082, 0.0520], [0.0070, 0.0540]], 'y', 0, 0, 0, 18); cyl(g, M.rubber, 0.0062, 0.0050, 0.0160, 'y', 0, 0.0610, 0, 12);
  };
  sensor(O2F.p, O2F.d); sensor(O2R.p, O2R.d);
  tube(o2, M.rubber, O2F.wire, 0.0036, 60, 7); tube(o2, M.rubber, O2R.wire, 0.0036, 60, 7);

  // ===== oil pump (crank-driven, behind the timing belt)
  const op = part('eng_oilpump', 'Oil pump', 'engine',
    'Gear-type pump driven directly by the nose of the crankshaft, in a housing on the timing end of the block. It draws oil from the sump through the pickup and pushes it through the filter to the bearings and the cam cover.', PT,
    { explode: V(0.02, -0.04, 0.24) });
  const opShape = hullOfCircles([[0, 0, 0.0560], [0.0520, -0.0260, 0.0110], [-0.0470, 0.0360, 0.0100], [0.0360, 0.0470, 0.0100], [-0.0400, -0.0420, 0.0100]], 28);
  extrude(op, M.aluDarkCut, shape(opShape, [circlePts(0, 0, 0.022, 20)]), 0.018, 'z', 0, 0, BZ1 + 0.009);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + 0.3; bolt(op, M.steelDark, 0.0035, 0.005, 'z', Math.cos(a) * 0.042 + 0.002, Math.sin(a) * 0.036 - 0.012, BZ1 + 0.02); }
  cyl(op, M.aluDarkCut, 0.012, 0.012, 0.02, 'z', 0.055, -0.03, BZ1 + 0.02, 14);

  // ===== gas in the cylinders (shown in the cutaway): fresh charge, compression, combustion, exhaust
  const gasG = dyn(grp(PT));
  gasG.visible = false;
  const gasGeo = new THREE.CylinderGeometry(0.0412, 0.0412, 1, 32, 1, false); gasGeo.translate(0, 0.5, 0);
  const sparkGeo = new THREE.SphereGeometry(0.006, 12, 8);
  const gas = CYLZ.map((zc) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0x5aa0ff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: [CLIP] });
    const m = addMesh(gasG, gasGeo, mat, 0, 0, zc); m.renderOrder = 2;
    const sp = addMesh(gasG, sparkGeo, new THREE.MeshBasicMaterial({ color: 0xfff6d0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), 0, HY0 + 0.003, zc);
    sp.renderOrder = 3;
    return { m, mat, sp };
  });
  const cIn = new THREE.Color(0.35, 0.62, 1.0), cComp = new THREE.Color(0.55, 0.75, 1.0), cHot = new THREE.Color(1.0, 0.78, 0.3), cBurn = new THREE.Color(0.75, 0.22, 0.06), cExh = new THREE.Color(0.42, 0.40, 0.38);
  function updateGas(theta) {
    gasG.visible = CUT_ON.value > 0.5 && blk.visible;
    if (!gasG.visible) return;
    const deg = (((theta / D2R) % 720) + 720) % 720;
    CYLZ.forEach((zc, k) => {
      const a = theta - (E.FIRE[k] % 360) * D2R;
      const crown = CR * Math.cos(a) + Math.sqrt(ROD * ROD - CR * CR * Math.sin(a) ** 2) + 0.0312;
      const top = HY0 + 0.006, g = gas[k];
      g.m.position.y = crown; g.m.scale.y = Math.max(0.0005, top - crown);
      const c = (((deg - E.FIRE[k]) % 720) + 720) % 720;
      let col, op;
      if (c < 180) { const t = c / 180; col = cHot.clone().lerp(cBurn, Math.min(1, t * 1.6)); op = lerp(0.9, 0.45, t); }
      else if (c < 360) { const t = (c - 180) / 180; col = cBurn.clone().lerp(cExh, Math.min(1, t * 2)); op = lerp(0.45, 0.18, t); }
      else if (c < 540) { const t = (c - 360) / 180; col = cExh.clone().lerp(cIn, Math.min(1, t * 3)); op = lerp(0.18, 0.38, t); }
      else { const t = (c - 540) / 180; col = cIn.clone().lerp(cComp, t); op = lerp(0.38, 0.62, t); }
      g.mat.color.copy(col); g.mat.opacity = op;
      const sparkOn = c > 705 || c < 12;
      g.sp.material.opacity = sparkOn ? 1 : 0;
      g.sp.scale.setScalar(sparkOn ? 1 + 0.5 * Math.sin(c * 0.7) : 1);
    });
  }

  // bake static parts later (app calls bakeAll); bake the moving assemblies now
  for (const g of [crank, fw, ...cams.map(c=>c.shaft), ...anim.pistons.map((p) => p.m), ...anim.rods.map((p) => p.m)]) bake(g);

  // ---------------------------------------------------------------- animation
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = V(), tmpP = V(), zAxis = V(0, 0, 1), yv = V();
  function update(theta, vvtDeg = 0) {
    crank.rotation.z = -theta; fw.rotation.z = -theta;
    for (const { m, zc, k } of anim.pistons) {
      const a = theta - (E.FIRE[k] % 360) * D2R;
      m.position.set(0, CR * Math.cos(a) + Math.sqrt(ROD * ROD - CR * CR * Math.sin(a) ** 2), zc);
    }
    for (const { m, zc, k } of anim.rods) {
      const a = theta - (E.FIRE[k] % 360) * D2R;
      m.position.set(CR * Math.sin(a), CR * Math.cos(a), zc);
      m.rotation.z = Math.asin((CR * Math.sin(a)) / ROD);
    }
    cams[0].shaft.rotation.z = -(theta + vvtDeg * D2R) / 2;
    cams[1].shaft.rotation.z = -theta / 2;
    for (const p of anim.pulleys) p.m.rotation.z = p.k * theta;
    for (const b of anim.belts) b.mat.map.offset.x = ((theta * b.r) / b.pitch) % 1;
    for (const t of anim.tracks) { // belt teeth, each at its own place along the path
      for (let i = 0; i < t.n; i++) {
        const [x, y, nx, ny] = t.at(i * t.pitch - theta * t.v);
        tmpM.set(-ny, nx, 0, x, nx, ny, 0, y, 0, 0, 1, t.z, 0, 0, 0, 1); t.mesh.setMatrixAt(i, tmpM);
      }
      t.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const set of valves) {
      const {cam} = set;
      tmpQ.setFromAxisAngle(zAxis, set.tilt);
      let L=0;
      set.list.forEach((v, i) => {
        // The two lobes of a cylinder share the same phase, including VVT.
        if (i%2===0) L=bucketLift(cam.points, cam.phases[v.k]+cam.shaft.rotation.z-set.tilt);
        yv.set(0, -L, 0).applyQuaternion(tmpQ);
        tmpP.copy(v.pos).add(yv); tmpS.set(1, 1, 1);
        tmpM.compose(tmpP, tmpQ, tmpS); set.vm.setMatrixAt(i, tmpM);
        yv.set(0, springSeat, 0).applyQuaternion(tmpQ);
        tmpP.copy(v.pos).add(yv); tmpS.set(1, (springLength - L) / springLength, 1);
        tmpM.compose(tmpP, tmpQ, tmpS); set.sm.setMatrixAt(i, tmpM);
      });
      set.vm.instanceMatrix.needsUpdate = true; set.sm.instanceMatrix.needsUpdate = true;
    }
    updateGas(theta);
  }
  update(0);
  // which cylinder is on which stroke (for the info readout)
  function strokes(theta) {
    const deg = (((theta / D2R) % 720) + 720) % 720;
    return E.FIRE.map((f) => { const c = (((deg - f) % 720) + 720) % 720; return ['Power', 'Exhaust', 'Intake', 'Compression'][Math.floor(c / 180)]; });
  }
  return { update, strokes, anim, setThrottle: (t) => { tbFlap.rotation.z = lerp(0.12, 1.45, clamp(t, 0, 1)); } };
}
