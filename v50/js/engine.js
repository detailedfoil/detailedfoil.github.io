// B5244S 2.4 litre in-line five, 20 valves, DOHC, belt-driven cams with variable inlet timing.
// Engine-local frame: origin on the crank axis at cylinder 3; +x forward (inlet side), +y up,
// +z towards the timing belt (car's right). Cylinder 1 is at the timing belt end.
import {
  THREE, V, D2R, lerp, clamp, CLIP, CUT_ON, part, dyn, grp, box, rbox, cyl, sph, torus, lathe, ring, tube, shape, circlePts,
  extrude, coilGeo, bolt, gearGeo, M, TEX, bake, addMesh,
} from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
// toothed pulley with optional lightening holes
function pulley(p, mat, r, width, teeth, x, y, z, { holes = 0, hub = 0.016, flange = true, matHub = null } = {}) {
  const g = grp(p, x, y, z);
  const pts = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2, da = (Math.PI * 2) / teeth, th = 0.0022;
    for (const [f, rr] of [[0, r - th], [0.25, r - th], [0.35, r], [0.75, r], [0.85, r - th]]) pts.push([Math.cos(a + f * da) * rr, Math.sin(a + f * da) * rr]);
  }
  const hl = [];
  for (let i = 0; i < holes; i++) { const a = (i / holes) * Math.PI * 2; hl.push(circlePts(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.2, 16)); }
  if (holes) {
    extrude(g, mat, shape(pts, [circlePts(0, 0, r * 0.8, 40)]), width, 'z', 0, 0, 0);
    extrude(g, mat, shape(circlePts(0, 0, r * 0.82, 40), hl), width * 0.35, 'z', 0, 0, 0);
  } else extrude(g, mat, shape(pts), width, 'z', 0, 0, 0);
  if (flange) { cyl(g, mat, r + 0.003, r + 0.003, 0.0015, 'z', 0, 0, width / 2 + 0.0007, 40); cyl(g, mat, r + 0.003, r + 0.003, 0.0015, 'z', 0, 0, -width / 2 - 0.0007, 40); }
  cyl(g, matHub || mat, hub, hub, width * 1.4, 'z', 0, 0, 0, 20);
  bolt(g, M.steelDark, hub * 0.45, 0.008, 'z', 0, 0, width * 0.7 + 0.004);
  return g;
}
const rotZ = (pts, a) => pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);

// ---------------------------------------------------------------- build
export function buildEngine(PT) {
  const { DECK, HY0, CYLZ, MAINZ, BZ0, BZ1, CR, ROD, CAMX, CAMY, TZ, AZ } = E;
  const D8 = DECK - 0.008;
  const anim = { pistons: [], rods: [], pulleys: [], belts: [] };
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
  // external ribs, bosses and coolant gallery
  for (const s of [1, -1]) {
    for (const z of MAINZ) box(blk, alu, 0.006, 0.11, 0.008, s * 0.075, 0.155, z);
    box(blk, alu, 0.008, 0.012, BZ1 - BZ0, s * 0.074, DECK - 0.012, 0);
    box(blk, alu, 0.006, 0.01, BZ1 - BZ0 - 0.02, s * 0.083, 0.072, 0, 0, 0, s * 0.5);
    for (let i = 0; i < 10; i++) bolt(blk, M.steelDark, 0.004, 0.008, 'y', s * 0.096, 0.004, lerp(BZ0 + 0.02, BZ1 - 0.02, i / 9));
  }
  cyl(blk, alu, 0.026, 0.026, 0.02, 'x', 0.104, 0.03, -0.12, 20); // oil filter boss
  cyl(blk, alu, 0.02, 0.02, 0.03, 'z', 0.05, 0.12, BZ0 - 0.008, 16); // coolant boss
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
    for (const s of [1, -1]) bolt(bed, M.steelDark, 0.005, 0.01, 'y', s * 0.05, -0.066, z);
  }
  // ===== oil sump
  const sump = part('eng_sump', 'Oil sump', 'engine',
    'Cast aluminium pan that closes the bottom of the engine and holds about 5.5 litres of oil. The oil pump draws from the lowest point through a strainer.', PT,
    { explode: V(0, -0.26, 0), specs: specs({ 'Oil capacity': 'about 5.5 to 5.8 litres with filter', Grade: '5W-30' }) });
  const su = [[0.096, -0.065], [0.094, -0.17], [0.080, -0.19], [-0.080, -0.19], [-0.094, -0.17], [-0.096, -0.065], [-0.090, -0.065], [-0.088, -0.166], [-0.077, -0.184], [0.077, -0.184], [0.088, -0.166], [0.090, -0.065]];
  extrude(sump, alu, shape(su), BZ1 - BZ0, 'z', 0, 0, 0);
  const suEnd = [[0.096, -0.065], [0.094, -0.17], [0.080, -0.19], [-0.080, -0.19], [-0.094, -0.17], [-0.096, -0.065]];
  for (const z of [BZ1 - 0.004, BZ0 + 0.004]) extrude(sump, alu, shape(suEnd), 0.008, 'z', 0, 0, z);
  for (const x of [-0.05, -0.017, 0.017, 0.05]) box(sump, alu, 0.006, 0.012, BZ1 - BZ0 - 0.03, x, -0.195, 0);
  box(sump, alu, 0.205, 0.006, BZ1 - BZ0 + 0.01, 0, -0.068, 0);
  bolt(sump, M.steelDark, 0.007, 0.012, 'y', -0.035, -0.2, -0.2);
  addMesh(sump, new THREE.BoxGeometry(0.17, 0.05, 0.53), M.oil, 0, -0.157, 0);
  // oil pickup
  tube(sump, M.steelDark, [[0, -0.03, 0.2], [0.0, -0.1, 0.16], [0.0, -0.16, 0.08], [0.0, -0.17, 0.02]], 0.009, 30, 8);
  cyl(sump, M.steelDark, 0.035, 0.035, 0.008, 'y', 0, -0.172, 0.02, 20);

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
  cyl(crank, M.steel, 0.021, 0.021, 0.12, 'z', 0, 0, 0.29, 24);
  cyl(crank, M.steel, flangeR, flangeR, 0.04, 'z', 0, 0, -0.258, 28);
  // crank timing gear
  const ctg = addMesh(crank, gearGeo(0.031, 0.024, 21, 0.003), M.steel, 0, 0, TZ);
  // ===== flywheel
  const fwP = part('eng_flywheel', 'Dual-mass flywheel', 'trans',
    'Bolted to the back of the crank. Two masses joined by springs soak up the five-cylinder\'s pulses before they reach the gearbox, and the ring gear around the edge is what the starter turns.', PT,
    { explode: V(0, 0, -0.12) });
  const fw = dyn(grp(fwP));
  lathe(fw, M.steel, [[0.03, -0.278], [0.142, -0.278], [0.142, -0.300], [0.118, -0.300], [0.118, -0.318], [0.06, -0.318], [0.06, -0.300], [0.03, -0.300]], 'z', 0, 0, 0, 48).rotation.x = 0;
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
  const pistonGeo = new THREE.LatheGeometry(pProf.map(([a, b]) => new THREE.Vector2(a, b)), 40);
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
    ring(head, alu, 0.0115, 0.0155, 0.372 - (HY0 + 0.014), 'y', 0, (0.372 + HY0 + 0.014) / 2, zc, 20);
    for (const s of [1, -1]) {
      tube(head, alu, [[VIN, HY0 + 0.016, zc + s * VOFF], [0.068, HY0 + 0.042, zc + s * 0.012], [0.124, HY0 + 0.062, zc + s * 0.007]], 0.0105, 16, 10);
      tube(head, alu, [[VEX, HY0 + 0.016, zc + s * VOFF], [-0.068, HY0 + 0.040, zc + s * 0.011], [-0.124, HY0 + 0.058, zc + s * 0.006]], 0.0095, 16, 10);
    }
  }
  for (const z of [-0.2, -0.05, 0.1, 0.24]) box(head, alu, 0.005, 0.06, 0.006, 0.125, HY0 + 0.05, z);
  // The old unperforated gasket ran across the combustion chambers.
  extrude(head, M.steelDarkCut, shape([[-.123,-BZ1],[.123,-BZ1],[.123,-BZ0],[-.123,-BZ0]],
    deckHoles), .0015, 'y', 0, DECK+.00075, 0);
  // ===== camshaft cover / bearing ladder
  const cc = part('eng_camcover', 'Camshaft cover', 'engine',
    'On this engine the cam cover is a large aluminium casting that also forms the top halves of all the camshaft bearings, so it has to come off to remove the cams. Bolts run all around it and between the spark plug holes.', PT,
    { explode: V(0, 0.52, 0) });
  extrude(cc, alu, shape([[-0.12, -BZ1], [0.12, -BZ1], [0.12, -BZ0], [-0.12, -BZ0]], CYLZ.map((zc) => circlePts(0, -zc, 0.0155, 20))), 0.008, 'y', 0, 0.376, 0);
  const cw = [[0.110, CAMY], [0.121, CAMY], [0.118, 0.372], [0.108, 0.372]];
  extrude(cc, alu, shape(cw), BZ1 - BZ0, 'z', 0, 0, 0);
  extrude(cc, alu, shape(cw.map(([x, y]) => [-x, y]).reverse()), BZ1 - BZ0, 'z', 0, 0, 0);
  const cend = [[-0.12, CAMY], [-CAMX - 0.0145, CAMY], ...notch(-CAMX, true), [-CAMX + 0.0145, CAMY], [CAMX - 0.0145, CAMY], ...notch(CAMX, true), [CAMX + 0.0145, CAMY], [0.12, CAMY], [0.12, 0.372], [-0.12, 0.372]];
  for (const z of [BZ1 - 0.005, BZ0 + 0.005]) extrude(cc, alu, shape(cend), 0.010, 'z', 0, 0, z);
  for (const cx of [CAMX, -CAMX]) for (const z of MAINZ) extrude(cc, alu, shape([[cx - 0.024, 0.372], [cx - 0.024, CAMY], [cx - 0.0145, CAMY], ...notch(cx, true), [cx + 0.0145, CAMY], [cx + 0.024, CAMY], [cx + 0.024, 0.372]]), 0.014, 'z', 0, 0, z);
  for (const s of [1, -1]) {
    for (let i = 0; i < 12; i++) bolt(cc, M.steelDark, 0.0042, 0.008, 'y', s * 0.104, 0.384, lerp(BZ0 + 0.02, BZ1 - 0.02, i / 11));
    for (const z of MAINZ) bolt(cc, M.steelDark, 0.0042, 0.008, 'y', s * 0.032, 0.384, z);
    box(cc, alu, 0.004, 0.006, BZ1 - BZ0 - 0.02, s * 0.06, 0.383, 0);
  }
  cyl(cc, alu, 0.026, 0.028, 0.018, 'y', 0.078, 0.388, -0.135, 24);
  // oil filler cap
  const ocap = part('eng_oilcap', 'Oil filler cap', 'engine', 'Twist-off cap for topping up engine oil. Volvo marks the things you are meant to check in yellow.', PT, { explode: V(0, 0.58, 0) });
  cyl(ocap, M.plastic, 0.026, 0.026, 0.014, 'y', 0.078, 0.404, -0.135, 28);
  torus(ocap, M.yellow, 0.02, 0.003, 'y', 0.078, 0.412, -0.135, 28, 8);
  box(ocap, M.plastic, 0.034, 0.008, 0.008, 0.078, 0.414, -0.135);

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
  const coils = part('eng_coils', 'Ignition coils', 'electrical', 'Five individual coils, one pushed straight onto each spark plug. The engine computer fires each one in turn to make the spark.', PT, { explode: V(0, 0.55, 0) });
  for (const zc of CYLZ) {
    lathe(plugs, M.steel, [[0, HY0 + 0.001], [0.004, HY0 + 0.001], [0.006, HY0 + 0.004], [0.007, HY0 + 0.022], [0.0105, HY0 + 0.023], [0.0105, HY0 + 0.034], [0.006, HY0 + 0.036], [0, HY0 + 0.036]], 'y', 0, 0, zc, 6);
    cyl(plugs, M.plasticWhite, 0.0055, 0.0045, 0.05, 'y', 0, HY0 + 0.06, zc, 14);
    cyl(coils, M.plastic, 0.0105, 0.0105, 0.085, 'y', 0, 0.335, zc, 14);
    rbox(coils, M.plastic, 0.062, 0.026, 0.03, 0.006, -0.004, 0.393, zc);
    rbox(coils, M.plasticGrey, 0.018, 0.014, 0.02, 0.003, 0.034, 0.395, zc);
    bolt(coils, M.steelDark, 0.004, 0.006, 'y', -0.028, 0.408, zc);
  }
  // ===== engine cover
  const cover = part('eng_cover', 'Engine cover', 'engine', 'Plastic cover over the ignition coils. It is mostly there for looks and to damp a bit of noise; it just pulls off.', PT, { explode: V(0, 0.76, 0) });
  rbox(cover, M.plasticGrey, 0.15, 0.022, 0.48, 0.01, 0, 0.418, 0);
  for (let i = 0; i < 7; i++) rbox(cover, M.plastic, 0.1, 0.006, 0.02, 0.003, 0, 0.431, -0.18 + i * 0.06);
  rbox(cover, M.plastic, 0.03, 0.01, 0.46, 0.004, 0.058, 0.43, 0);
  rbox(cover, M.plastic, 0.03, 0.01, 0.46, 0.004, -0.058, 0.43, 0);

  // ===== timing belt system
  const TP = {
    crank: { x: 0, y: 0, r: 0.031, s: 1 }, tens: { x: 0.098, y: 0.065, r: 0.026, s: -1 }, wp: { x: 0.082, y: 0.175, r: 0.032, s: 1 },
    cin: { x: CAMX, y: CAMY, r: 0.058, s: 1 }, cex: { x: -CAMX, y: CAMY, r: 0.058, s: 1 }, idl: { x: -0.090, y: 0.165, r: 0.028, s: 1 },
  };
  const tbP = part('eng_tbelt', 'Timing belt', 'engine',
    'Toothed rubber belt that keeps the camshafts exactly in step with the crankshaft and also drives the water pump. Each cam makes one turn for every two turns of the crank.', PT,
    { explode: V(0, 0, 0.18), specs: specs({ Teeth: 'Round profile', Drives: 'Both cams and the water pump' }) });
  const tbPath = beltPath([TP.crank, TP.tens, TP.wp, TP.cin, TP.cex, TP.idl], 0.004);
  const tbMat = M.belt.clone(); tbMat.map = TEX.belt.clone(); tbMat.map.needsUpdate = true;
  const tbMesh = addMesh(tbP, beltGeo(tbPath, 0.024, 0.004, TZ, 0.0095), tbMat); dyn(tbMesh);
  anim.belts.push({ mat: tbMat, r: TP.crank.r, pitch: 0.0095 });
  const cinP = part('eng_cvvt', 'Inlet cam pulley and VVT unit', 'engine', 'The inlet camshaft pulley houses the continuously variable valve timing (CVVT) unit. A solenoid on the head sends oil pressure into it to turn the cam slightly relative to the pulley.', PT, { explode: V(0.04, 0.42, 0.22) });
  const cin = dyn(grp(cinP, CAMX, CAMY, 0));
  pulley(cin, M.steelDark, 0.058, 0.026, 42, 0, 0, TZ, { holes: 0, hub: 0.02 });
  cyl(cin, M.alu, 0.044, 0.044, 0.018, 'z', 0, 0, TZ + 0.022, 36);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; bolt(cin, M.steelDark, 0.004, 0.006, 'z', Math.cos(a) * 0.032, Math.sin(a) * 0.032, TZ + 0.033); }
  const cexP = part('eng_campulex', 'Exhaust cam pulley', 'engine', 'Toothed pulley on the end of the exhaust camshaft, driven by the timing belt.', PT, { explode: V(-0.04, 0.42, 0.22) });
  const cex = dyn(grp(cexP, -CAMX, CAMY, 0));
  pulley(cex, M.steelDark, 0.058, 0.026, 42, 0, 0, TZ, { holes: 5, hub: 0.02 });
  const tnP = part('eng_tensioner', 'Timing belt tensioner', 'engine', 'Spring-loaded pulley pressing on the back of the belt to keep it at the right tension as it warms up and stretches.', PT, { explode: V(0.06, -0.02, 0.2) });
  const tn = dyn(grp(tnP, TP.tens.x, TP.tens.y, 0));
  cyl(tn, M.steel, TP.tens.r, TP.tens.r, 0.026, 'z', 0, 0, TZ, 32); cyl(tn, M.steelDark, 0.01, 0.01, 0.03, 'z', 0, 0, TZ, 12);
  box(tnP, M.aluDarkCut, 0.05, 0.016, 0.012, TP.tens.x + 0.01, TP.tens.y - 0.02, TZ - 0.022, 0, 0, 0.6);
  const idP = part('eng_idler', 'Timing belt idler pulley', 'engine', 'Guides the belt around the exhaust side of the engine. Idlers and the tensioner are normally replaced with the belt.', PT, { explode: V(-0.06, -0.02, 0.2) });
  const idl = dyn(grp(idP, TP.idl.x, TP.idl.y, 0));
  cyl(idl, M.steel, TP.idl.r, TP.idl.r, 0.026, 'z', 0, 0, TZ, 32); cyl(idl, M.steelDark, 0.01, 0.01, 0.03, 'z', 0, 0, TZ, 12);
  const wpP = part('eng_wpump', 'Water pump', 'cooling', 'Driven by the toothed side of the timing belt, it pushes coolant around the block, head and radiator. It is usually renewed at the same time as the belt.', PT, { explode: V(0.05, 0, 0.18) });
  const wp = dyn(grp(wpP, TP.wp.x, TP.wp.y, 0));
  pulley(wp, M.steelDark, TP.wp.r, 0.024, 24, 0, 0, TZ, { hub: 0.012 });
  cyl(wpP, M.aluCut, 0.04, 0.04, 0.014, 'z', TP.wp.x, TP.wp.y, BZ1 + 0.006, 28);
  anim.pulleys.push({ m: cin, r: 0.058, s: 1, cam: true }, { m: cex, r: 0.058, s: 1, cam: true }, { m: tn, r: TP.tens.r, s: -1 }, { m: idl, r: TP.idl.r, s: 1 }, { m: wp, r: TP.wp.r, s: 1 });
  // timing belt cover
  const tcP = part('eng_tcover', 'Timing belt cover', 'engine', 'Plastic cover that keeps dirt and water off the timing belt. It has to come off, along with the engine mount, to change the belt.', PT, { explode: V(0, 0, 0.3) });
  const hullPts = hullOfCircles([[0, 0, 0.045], [TP.tens.x, TP.tens.y, 0.04], [TP.wp.x, TP.wp.y, 0.046], [CAMX, CAMY, 0.071], [-CAMX, CAMY, 0.071], [TP.idl.x, TP.idl.y, 0.042]]);
  const hullIn = hullOfCircles([[0, 0, 0.041], [TP.tens.x, TP.tens.y, 0.036], [TP.wp.x, TP.wp.y, 0.042], [CAMX, CAMY, 0.067], [-CAMX, CAMY, 0.067], [TP.idl.x, TP.idl.y, 0.038]]);
  extrude(tcP, M.plasticCut, shape(hullPts, [circlePts(0, 0, 0.024, 20)]), 0.004, 'z', 0, 0, 0.333);
  extrude(tcP, M.plasticCut, shape(hullPts, [hullIn]), 0.056, 'z', 0, 0, 0.305);
  for (let i = 0; i < 5; i++) box(tcP, M.plasticCut, 0.15, 0.004, 0.003, 0, 0.23 + i * 0.03, 0.3365);
  for (const [x, y] of [[0.1, 0.3], [-0.1, 0.3], [0.09, 0.1], [-0.07, 0.05]]) bolt(tcP, M.steelDark, 0.0035, 0.005, 'z', x, y, 0.338);

  // ===== auxiliary belt, damper, alternator, AC
  const AP = { crank: { x: 0, y: 0, r: 0.072, s: 1 }, ac: { x: 0.20, y: -0.075, r: 0.055, s: 1 }, alt: { x: 0.21, y: 0.20, r: 0.028, s: 1 }, tens: { x: 0.085, y: 0.168, r: 0.032, s: -1 } };
  const dmP = part('eng_damper', 'Crankshaft pulley and vibration damper', 'engine', 'Drives the auxiliary belt. A rubber layer between the hub and the outer ring damps the crankshaft\'s twisting vibrations.', PT, { explode: V(0, 0, 0.36) });
  const dm = dyn(grp(dmP));
  lathe(dm, M.steelDark, [[0.022, AZ - 0.016], [0.072, AZ - 0.016], [0.072, AZ + 0.012], [0.062, AZ + 0.012], [0.062, AZ - 0.004], [0.03, AZ + 0.004], [0.03, AZ + 0.016], [0.022, AZ + 0.016]], 'z', 0, 0, 0, 48);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; cyl(dm, M.rubber, 0.004, 0.004, 0.004, 'z', Math.cos(a) * 0.072, Math.sin(a) * 0.072, AZ, 6); }
  bolt(dm, M.steel, 0.009, 0.012, 'z', 0, 0, AZ + 0.02);
  const abP = part('eng_auxbelt', 'Auxiliary drive belt', 'engine', 'Ribbed belt from the crank pulley to the alternator and air conditioning compressor. The power steering pump on this car is electric, so it is not on the belt.', PT, { explode: V(0.05, 0, 0.4) });
  const abPath = beltPath([AP.crank, AP.ac, AP.alt, AP.tens], 0.005);
  const abMat = M.ribbed.clone(); abMat.map = TEX.ribbed.clone(); abMat.map.needsUpdate = true;
  dyn(addMesh(abP, beltGeo(abPath, 0.02, 0.005, AZ, 0.02), abMat));
  anim.belts.push({ mat: abMat, r: AP.crank.r, pitch: 0.02 });
  const altP = part('eng_alt', 'Alternator', 'electrical', 'Belt-driven generator that charges the battery and powers everything electrical while the engine runs, at about 14 volts.', PT, { explode: V(0.3, 0.05, 0.08) });
  cyl(altP, M.alu, 0.06, 0.06, 0.1, 'z', AP.alt.x, AP.alt.y, AZ - 0.07, 32);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; box(altP, M.aluDark, 0.004, 0.008, 0.09, AP.alt.x + Math.cos(a) * 0.06, AP.alt.y + Math.sin(a) * 0.06, AZ - 0.07, 0, 0, a); }
  cyl(altP, M.plastic, 0.05, 0.05, 0.03, 'z', AP.alt.x, AP.alt.y, AZ - 0.134, 28);
  rbox(altP, M.plastic, 0.03, 0.02, 0.02, 0.004, AP.alt.x - 0.06, AP.alt.y + 0.03, AZ - 0.13);
  box(altP, M.aluCut, 0.03, 0.08, 0.02, AP.alt.x - 0.07, AP.alt.y - 0.03, AZ - 0.1, 0, 0, 0.5);
  const altPul = dyn(grp(altP, AP.alt.x, AP.alt.y, 0));
  pulley(altPul, M.steelDark, AP.alt.r, 0.02, 14, 0, 0, AZ, { hub: 0.01 });
  cyl(altPul, M.aluDark, 0.045, 0.045, 0.012, 'z', 0, 0, AZ - 0.016, 7);
  const acP = part('eng_ac', 'Air conditioning compressor', 'cooling', 'Pumps refrigerant round the air conditioning system. An electromagnetic clutch in the pulley engages it only when the A/C is switched on.', PT, { explode: V(0.3, -0.08, 0.08) });
  cyl(acP, M.alu, 0.058, 0.058, 0.13, 'z', AP.ac.x, AP.ac.y, AZ - 0.08, 32);
  cyl(acP, M.aluDark, 0.05, 0.05, 0.02, 'z', AP.ac.x, AP.ac.y, AZ - 0.155, 28);
  for (const s of [1, -1]) cyl(acP, M.alu, 0.012, 0.012, 0.04, 'y', AP.ac.x + s * 0.03, AP.ac.y + 0.07, AZ - 0.1, 12);
  const acPul = dyn(grp(acP, AP.ac.x, AP.ac.y, 0));
  pulley(acPul, M.steelDark, AP.ac.r, 0.02, 30, 0, 0, AZ, { hub: 0.02, holes: 3 });
  const atP = part('eng_auxtens', 'Auxiliary belt tensioner', 'engine', 'Automatic spring tensioner for the auxiliary belt.', PT, { explode: V(0.1, 0.1, 0.3) });
  const atn = dyn(grp(atP, AP.tens.x, AP.tens.y, 0));
  cyl(atn, M.steel, AP.tens.r, AP.tens.r, 0.022, 'z', 0, 0, AZ, 28); cyl(atn, M.steelDark, 0.009, 0.009, 0.026, 'z', 0, 0, AZ, 10);
  box(atP, M.aluDark, 0.05, 0.018, 0.016, AP.tens.x - 0.02, AP.tens.y - 0.012, AZ - 0.02, 0, 0, -0.5);
  anim.pulleys.push({ m: dm, r: 1, s: 0, crank: true }, { m: altPul, r: AP.alt.r, s: 1, aux: true }, { m: acPul, r: AP.ac.r, s: 1, aux: true }, { m: atn, r: AP.tens.r, s: -1, aux: true });

  // ===== engine mounts and torque rod
  const mt = part('eng_mountR', 'Right engine mount', 'engine', 'Hydraulic rubber mount that carries the timing-belt end of the engine from the inner wing. It soaks up vibration and has to be supported out of the way for a belt change.', PT, { explode: V(0, 0.2, 0.15) });
  rbox(mt, M.aluCut, 0.07, 0.025, 0.2, 0.006, 0, 0.43, 0.34);
  rbox(mt, M.aluCut, 0.03, 0.06, 0.03, 0.006, 0.035, 0.405, 0.25);
  rbox(mt, M.aluCut, 0.03, 0.06, 0.03, 0.006, -0.035, 0.405, 0.25);
  rbox(mt, M.rubber, 0.09, 0.05, 0.08, 0.012, 0, 0.41, 0.47);
  rbox(mt, M.steelDark, 0.1, 0.01, 0.1, 0.004, 0, 0.437, 0.47);
  for (const [x, z] of [[0.035, 0.44], [-0.035, 0.44], [0.035, 0.5], [-0.035, 0.5]]) bolt(mt, M.steel, 0.005, 0.006, 'y', x, 0.445, z);
  const tr = part('eng_torquerod', 'Lower torque rod', 'engine', 'Stops the engine rocking backwards and forwards under acceleration and braking. It links the bottom of the engine to the front subframe.', PT, { explode: V(-0.15, -0.05, 0) });
  tube(tr, M.steelDark, [[-0.09, -0.04, 0.0], [-0.14, -0.08, -0.02], [-0.22, -0.14, -0.04]], 0.012, 12, 8);
  ring(tr, M.rubber, 0.006, 0.022, 0.03, 'z', -0.235, -0.15, -0.04, 18);
  ring(tr, M.rubber, 0.006, 0.018, 0.03, 'z', -0.085, -0.035, 0.0, 18);
  box(tr, M.aluCut, 0.03, 0.04, 0.05, -0.085, -0.03, 0, 0, 0, 0);

  // ===== smaller engine parts
  const of = part('eng_oilfilter', 'Oil filter', 'engine', 'Spin-on canister that cleans the oil before it goes to the bearings. Changed at every oil service.', PT, { explode: V(0.15, -0.08, 0) });
  const ofm = grp(of, 0.128, 0.015, -0.12); ofm.rotation.z = -0.35;
  cyl(ofm, M.blue, 0.038, 0.038, 0.09, 'x', 0.045, 0, 0, 32); cyl(ofm, M.steelDark, 0.036, 0.038, 0.006, 'x', 0.0, 0, 0, 32);
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; box(ofm, M.blue, 0.012, 0.003, 0.003, 0.088, Math.cos(a) * 0.036, Math.sin(a) * 0.036, a, 0, 0); }
  const ds = part('eng_dipstick', 'Dipstick and tube', 'engine', 'Pull it out, wipe it, push it back and pull it again to read the oil level between the min and max marks. The yellow handle makes it easy to find.', PT, { explode: V(0.1, 0.2, 0) });
  tube(ds, M.steelDark, [[0.098, 0.03, -0.045], [0.125, 0.15, -0.045], [0.165, 0.28, -0.045], [0.182, 0.365, -0.045]], 0.005, 24, 8);
  torus(ds, M.yellow, 0.014, 0.004, 'z', 0.186, 0.392, -0.045, 24, 8);
  cyl(ds, M.yellow, 0.007, 0.007, 0.02, 'y', 0.183, 0.372, -0.045, 12);
  const th = part('eng_thermo', 'Thermostat housing', 'cooling', 'The thermostat stays closed while the engine warms up, then opens at about 90 degrees C to let coolant flow out to the radiator.', PT, { explode: V(0.1, 0.05, -0.15) });
  rbox(th, M.aluCut, 0.06, 0.05, 0.03, 0.008, 0.095, 0.29, BZ0 - 0.015);
  cyl(th, M.aluCut, 0.017, 0.017, 0.05, 'z', 0.11, 0.30, BZ0 - 0.05, 18);
  torus(th, M.aluCut, 0.018, 0.003, 'z', 0.11, 0.30, BZ0 - 0.06, 18, 6);
  for (const x of [0.075, 0.115]) bolt(th, M.steelDark, 0.004, 0.006, 'z', x, 0.27, BZ0 - 0.032);
  const pcv = part('eng_pcv', 'Crankcase ventilation oil trap', 'engine', 'Separates oil mist from the gases that leak past the piston rings, returns the oil to the sump and feeds the gases back into the intake. If it clogs, crankcase pressure can push oil past the seals, so it is a well-known service item on these engines.', PT, { explode: V(0.15, 0, 0) });
  rbox(pcv, M.plastic, 0.03, 0.065, 0.2, 0.008, 0.118, 0.06, 0.06);
  tube(pcv, M.hose, [[0.12, 0.095, 0.12], [0.15, 0.14, 0.12], [0.2, 0.16, 0.1]], 0.007, 16, 8);
  tube(pcv, M.hose, [[0.12, 0.095, 0.0], [0.14, 0.15, -0.02], [0.2, 0.17, -0.06]], 0.006, 16, 8);
  const ks = part('eng_knock', 'Knock sensors', 'electrical', 'Two small microphones bolted to the block. They listen for pinking and let the engine computer retard the ignition before it does any damage.', PT, { explode: V(0.12, 0, 0) });
  for (const z of [0.045, -0.135]) { cyl(ks, M.plastic, 0.013, 0.013, 0.012, 'x', 0.079, 0.15, z, 16); bolt(ks, M.steel, 0.004, 0.006, 'x', 0.087, 0.15, z); tube(ks, M.wire, [[0.08, 0.162, z], [0.095, 0.2, z + 0.02], [0.11, 0.24, z + 0.03]], 0.003, 12, 6); }
  const sens = part('eng_sensors', 'Crank and cam position sensors', 'electrical', 'The crank sensor reads teeth on the flywheel to measure engine speed and position; the cam sensor tells the computer which cylinder is on its firing stroke.', PT, { explode: V(-0.1, 0.05, 0) });
  cyl(sens, M.plastic, 0.01, 0.01, 0.04, 'x', -0.12, -0.11, -0.29, 12);
  rbox(sens, M.plastic, 0.02, 0.025, 0.02, 0.004, -0.15, -0.11, -0.29);
  cyl(sens, M.plastic, 0.01, 0.01, 0.03, 'z', -CAMX, CAMY + 0.03, BZ1 - 0.01, 12);
  const vvs = part('eng_cvvtsol', 'Variable valve timing solenoid', 'engine', 'Oil control valve that the engine computer opens and closes to set how far the inlet cam is advanced.', PT, { explode: V(0.1, 0.1, 0.1) });
  cyl(vvs, M.alu, 0.012, 0.012, 0.05, 'x', 0.14, 0.355, 0.24, 14);
  rbox(vvs, M.plastic, 0.025, 0.022, 0.022, 0.004, 0.17, 0.355, 0.24);
  const loom = part('eng_loom', 'Engine wiring loom', 'electrical', 'Bundle of wires connecting the injectors, coils and sensors to the engine control module.', PT, { explode: V(0, 0.25, 0) });
  tube(loom, M.wire, [[0.08, 0.4, -0.33], [0.085, 0.4, -0.2], [0.085, 0.4, 0], [0.085, 0.4, 0.18], [0.09, 0.39, 0.28]], 0.008, 40, 8);
  for (const zc of CYLZ) tube(loom, M.wire, [[0.085, 0.4, zc + 0.02], [0.055, 0.398, zc + 0.01], [0.042, 0.396, zc]], 0.003, 8, 6);
  tube(loom, M.wire, [[0.08, 0.4, -0.33], [0.06, 0.41, -0.42], [0.02, 0.415, -0.5]], 0.009, 16, 8);
  // starter motor
  const st = part('eng_starter', 'Starter motor', 'electrical', 'Electric motor bolted to the bell housing. When you turn the key a solenoid pushes its small pinion into the flywheel ring gear and it spins the engine at about 200 rpm until it fires.', PT, { explode: V(-0.12, -0.05, -0.1) });
  cyl(st, M.steelDark, 0.04, 0.04, 0.13, 'z', -0.125, -0.03, -0.40, 28);
  cyl(st, M.alu, 0.042, 0.042, 0.035, 'z', -0.125, -0.03, -0.32, 28);
  cyl(st, M.steelDark, 0.023, 0.023, 0.08, 'z', -0.125, 0.035, -0.38, 20);
  cyl(st, M.steel, 0.018, 0.018, 0.012, 'z', -0.125, 0.035, -0.425, 16);
  tube(st, M.red, [[-0.125, 0.055, -0.42], [-0.1, 0.1, -0.45], [-0.05, 0.16, -0.5]], 0.005, 16, 8);

  // ===== inlet manifold, throttle and fuel rail
  const im = part('int_manifold', 'Inlet manifold', 'intake', 'Plastic manifold with five long runners. Long runners help the 2.4 make good torque low down. Air comes in through the throttle at the gearbox end and is shared out between the cylinders by the plenum.', PT,
    { explode: V(0.42, 0.06, 0) });
  const plas = M.plasticCut;
  box(im, plas, 0.012, 0.05, 0.47, 0.128, 0.288, 0);
  CYLZ.forEach((zc) => {
    tube(im, plas, [[0.128, 0.288, zc], [0.19, 0.31, zc], [0.255, 0.275, zc], [0.29, 0.19, zc], [0.27, 0.12, zc]], 0.019, 30, 14);
    box(im, plas, 0.006, 0.05, 0.004, 0.2, 0.3, zc + 0.022, 0, 0, -0.4);
  });
  cyl(im, plas, 0.05, 0.05, 0.43, 'z', 0.255, 0.1, -0.005, 30);
  sph(im, plas, 0.05, 0.255, 0.1, 0.21, 20);
  cyl(im, plas, 0.05, 0.04, 0.04, 'z', 0.255, 0.1, -0.24, 30);
  for (let i = 0; i < 6; i++) box(im, plas, 0.004, 0.05, 0.004, 0.305, 0.1, -0.2 + i * 0.08);
  const tb = part('int_throttle', 'Electronic throttle body', 'intake', 'Drive-by-wire throttle. The accelerator pedal only sends a signal, and a small motor in this housing opens the butterfly valve.', PT, { explode: V(0.42, 0.06, -0.14) });
  cyl(tb, M.alu, 0.037, 0.037, 0.05, 'z', 0.255, 0.1, -0.285, 32);
  ring(tb, M.alu, 0.031, 0.04, 0.008, 'z', 0.255, 0.1, -0.31, 32);
  rbox(tb, M.plastic, 0.05, 0.045, 0.04, 0.008, 0.305, 0.1, -0.285);
  rbox(tb, M.plasticGrey, 0.02, 0.014, 0.02, 0.003, 0.335, 0.11, -0.285);
  const tbFlap = cyl(tb, M.steel, 0.03, 0.03, 0.002, 'z', 0.255, 0.1, -0.3, 24); tbFlap.rotation.x = 1.2;
  const fr = part('int_rail', 'Fuel rail and injectors', 'intake', 'The rail holds petrol at about 3.5 bar and feeds five injectors, which spray fuel at the back of the inlet valves in pulses timed by the engine computer.', PT, { explode: V(0.3, 0.2, 0) });
  cyl(fr, M.alu, 0.009, 0.009, 0.48, 'z', 0.152, 0.335, 0.01, 14);
  cyl(fr, M.alu, 0.006, 0.006, 0.02, 'y', 0.152, 0.35, 0.245, 10);
  for (const zc of CYLZ) {
    const ig = grp(fr, 0.145, 0.315, zc); ig.rotation.z = -0.55;
    cyl(ig, M.plasticGrey, 0.0075, 0.0075, 0.035, 'y', 0, 0, 0, 12);
    cyl(ig, M.green, 0.0062, 0.0062, 0.008, 'y', 0, -0.022, 0, 12);
    rbox(ig, M.plastic, 0.012, 0.012, 0.016, 0.002, 0.012, 0.01, 0);
  }
  for (const z of [-0.15, 0.12]) bolt(fr, M.steelDark, 0.004, 0.006, 'y', 0.152, 0.35, z);

  // ===== exhaust manifold, heat shield, catalyst
  const em = part('exh_manifold', 'Exhaust manifold', 'exhaust', 'Five steel pipes collect exhaust gas from the head and merge it into the catalytic converter right behind the engine, so the catalyst warms up quickly after a cold start.', PT, { explode: V(-0.3, 0, 0) });
  const exm = M.exhaustHotCut;
  box(em, M.ironCut, 0.012, 0.045, 0.47, -0.128, 0.285, 0);
  CYLZ.forEach((zc) => tube(em, exm, [[-0.128, 0.285, zc], [-0.17, 0.28, zc * 0.95], [-0.205, 0.22, zc * 0.62], [-0.222, 0.15, zc * 0.28], [-0.225, 0.11, 0]], 0.0165, 30, 12));
  cyl(em, exm, 0.042, 0.042, 0.05, 'y', -0.225, 0.095, 0, 24);
  const hs = part('exh_heatshield', 'Exhaust manifold heat shield', 'exhaust', 'Pressed aluminium shield that keeps the manifold\'s heat away from the bulkhead, hoses and wiring.', PT, { explode: V(-0.42, 0.1, 0) });
  const hsOuter = circlePts(-0.17, 0.205, 0.114, 30, 68 * D2R, 215 * D2R), hsInner = circlePts(-0.17, 0.205, 0.111, 30, 215 * D2R, 68 * D2R);
  extrude(hs, M.heatShieldCut, shape([...hsOuter, ...hsInner]), 0.46, 'z', 0, 0, 0);
  for (let i = 0; i < 9; i++) { const a = (74 + i * 16) * D2R; box(hs, M.heatShieldCut, 0.004, 0.004, 0.44, -0.17 + Math.cos(a) * 0.1155, 0.205 + Math.sin(a) * 0.1155, 0, 0, 0, a); }
  for (const z of [-0.16, 0.0, 0.16]) bolt(hs, M.steelDark, 0.004, 0.006, 'x', -0.286, 0.2, z);
  const cat = part('exh_cat', 'Catalytic converter', 'exhaust', 'Ceramic honeycomb coated with precious metals that turns carbon monoxide, unburnt fuel and nitrogen oxides into carbon dioxide, water and nitrogen. It is mounted close to the engine so it lights off quickly.', PT, { explode: V(-0.3, -0.2, 0) });
  lathe(cat, exm, [[0.03, 0.08], [0.045, 0.07], [0.06, 0.045], [0.06, -0.08], [0.045, -0.105], [0.03, -0.115]], 'y', -0.225, 0, 0, 32);
  ring(cat, exm, 0.024, 0.032, 0.012, 'y', -0.225, -0.118, 0, 24);
  const o2 = part('exh_o2', 'Oxygen sensors', 'exhaust', 'The front sensor measures oxygen in the exhaust so the engine computer can keep the mixture right; the one after the catalyst checks the catalyst is working.', PT, { explode: V(-0.12, 0.05, 0.1) });
  for (const [y, z] of [[0.1, 0.045], [-0.09, 0.06]]) { cyl(o2, M.steel, 0.009, 0.009, 0.05, 'z', -0.225, y, z + 0.02, 6); tube(o2, M.wire, [[-0.225, y, z + 0.045], [-0.22, y + 0.06, z + 0.09], [-0.2, y + 0.12, z + 0.1]], 0.0035, 12, 6); }

  // ===== oil pump (crank-driven, behind the timing belt)
  const op = part('eng_oilpump', 'Oil pump', 'engine',
    'Gear-type pump driven directly by the nose of the crankshaft, in a housing on the timing end of the block. It draws oil from the sump through the pickup and pushes it through the filter to the bearings and the cam cover.', PT,
    { explode: V(0.02, -0.04, 0.24) });
  const opShape = hullOfCircles([[0, 0, 0.05], [0.055, -0.03, 0.03], [-0.05, -0.035, 0.028]], 28);
  extrude(op, M.aluDarkCut, shape(opShape, [circlePts(0, 0, 0.022, 20)]), 0.018, 'z', 0, 0, BZ1 + 0.009);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + 0.3; bolt(op, M.steelDark, 0.0035, 0.005, 'z', Math.cos(a) * 0.042 + 0.002, Math.sin(a) * 0.036 - 0.012, BZ1 + 0.02); }
  cyl(op, M.aluDarkCut, 0.012, 0.012, 0.02, 'z', 0.055, -0.03, BZ1 + 0.02, 14);
  rbox(op, M.plastic, 0.014, 0.014, 0.012, 0.003, 0.066, -0.052, BZ1 + 0.02);
  // oil pressure switch wire
  tube(op, M.wire, [[0.066, -0.052, BZ1 + 0.028], [0.09, -0.03, BZ1 + 0.03], [0.12, 0.0, BZ1 + 0.01]], 0.0025, 10, 6);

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
  for (const g of [crank, fw, cin, cex, tn, idl, wp, dm, altPul, acPul, atn, ...cams.map(c=>c.shaft), ...anim.pistons.map((p) => p.m), ...anim.rods.map((p) => p.m)]) bake(g);

  // ---------------------------------------------------------------- animation
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = V(), tmpP = V(), zAxis = V(0, 0, 1), yv = V();
  function update(theta, vvtDeg = 0) {
    crank.rotation.z = -theta; fw.rotation.z = -theta; dm.rotation.z = -theta;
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
    for (const p of anim.pulleys) {
      if (p.crank) continue;
      if (p.cam) p.m.rotation.z = -theta / 2;
      else p.m.rotation.z = (p.s > 0 ? -1 : 1) * theta * ((p.aux ? 0.072 : 0.031) / p.r);
    }
    for (const b of anim.belts) b.mat.map.offset.x = (theta * b.r) / b.pitch;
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
    tbFlap.rotation.x = 1.25;
    updateGas(theta);
  }
  update(0);
  // which cylinder is on which stroke (for the info readout)
  function strokes(theta) {
    const deg = (((theta / D2R) % 720) + 720) % 720;
    return E.FIRE.map((f) => { const c = (((deg - f) % 720) + 720) % 720; return ['Power', 'Exhaust', 'Intake', 'Compression'][Math.floor(c / 180)]; });
  }
  return { update, strokes, anim, setThrottle: (t) => { tbFlap.rotation.x = lerp(1.25, 0.1, t); } };
}
