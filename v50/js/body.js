// Exterior body of the V50: one smooth implicit body shape, with every panel cut out of it as its own
// grid patch (so reflections flow across the panel gaps), plus glass, lamps, bumpers, mirrors, wipers and door cards.
import {
  THREE, V, D2R, lerp, clamp, smooth, part, dyn, grp, box, rbox, cyl, sph, lathe, ring, tube, extrude, torus, shape,
  circlePts, mono, bolt, M, TEX, canvasTex, enamelBar, plateTex, bake, addMesh,
} from './core.js';

// ============================================================== SHAPE (pure math, car frame, metres)
// SHAPE-BEGIN
const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const S = {};
// beltline (bottom of the side windows) and the shoulder crease height
S.belt = mono([[-2.5, 0.981], [-1.9, 0.981], [-1.5, 0.9803], [-1.1, 0.9793], [-0.7, 0.9768], [-0.3, 0.9691], [0.1, 0.9563], [0.5, 0.9385], [0.9, 0.9155], [1.3, 0.8874]]);
S.yc = mono([[-2.5, 0.9495], [-2.1, 0.9495], [-1.7, 0.9476], [-1.3, 0.9446], [-0.9, 0.9402], [-0.55, 0.9338], [-0.2, 0.9240], [0.1, 0.9125], [0.35, 0.9010], [0.6, 0.8880], [0.85, 0.8750], [1.0, 0.8675], [1.2, 0.8570], [1.3, 0.8475], [1.4, 0.8318], [1.5, 0.8088], [1.58, 0.7824], [1.66, 0.7424]]);
// The front tapers in plan ahead of the front wheels (January 2004 plan drawing).
S.wmax = mono([[-2.5,.853],[-2.1,.865],[-1.73,.871],[-1.55,.8765],[-1.28,.8766],[-.9,.873],[0,.872],[.5,.8705],[.86,.867],[1.2,.8766],[1.5,.8766],[1.62,.8745],[1.75,.859],[1.88,.841],[2.4,.805]]);
S.dLow = mono([[0.10, 0.16], [0.17, 0.085], [0.195, 0.055], [0.215, 0.036], [0.24, 0.022], [0.28, 0.012], [0.34, 0.006], [0.45, 0.002], [0.58, 0], [2, 0]]);
S.dUp = (d) => { const t = Math.max(0, d + 0.24), h = (a) => Math.log1p(Math.exp((d - a) / 0.0091)); return 0.467 * t * t + 0.0129 * (h(-0.0094) - 0.99 * h(0.0156)); };
// Behind the rear wheels the lower body tapers at about 0.2 m per metre (plan drawing). wLow fades this out between the shoulder (0.95 m) and 1.25 m, so the roof and glasshouse keep their width.
// The bumper steps in under the lamp feet by about 45 mm from X -2.06 m back, fading to zero at the wheel arch.
// Source: owner supplied photos (not in the repository).
S.bst = mono([[-2.5, 0.045], [-2.06, 0.045], [-1.97, 0.034], [-1.9, 0.015], [-1.83, 0], [2.4, 0]]);
S.wtr = mono([[-2.5, 0.233], [-2.2, 0.147], [-2.05, 0.111], [-1.95, 0.089], [-1.85, 0.072], [-1.75, 0.057], [-1.65, 0.043], [-1.55, 0.0265], [-1.42, 0], [2.4, 0]]);
S.kUp = mono([[-2.5, 0.75], [-2.0, 0.6], [-1.6, 1.44], [-0.9, 1.44], [-0.7, 1.27], [-0.45, 1.10], [-0.25, 1.0], [0, 1.0], [0.2, 1.08], [0.4, 1.15], [0.6, 1.2], [0.85, 1.22], [1.3, 1.25], [2.4, 1.25]]);
S.wtop = mono([[-2.5, 0.60], [-1.5, 0.612], [-0.9, 0.613], [-0.25, 0.613], [0, 0.604], [0.1, 0.6], [0.2, 0.604], [0.3, 0.614], [0.45, 0.631], [0.6, 0.64], [1.0, 0.64]]);
// front and rear ends: plan-view superellipse corners. tip x at the centreline, corner depth, exponent (all vs height)
// Bumper face up to the rub strip: corner fitted to the January 2004 plan drawing (largest error 9 mm).
S.xtf = mono([[0.10, 2.0], [0.17, 2.09], [0.22, 2.137], [0.26, 2.160], [0.32, 2.176], [0.40, 2.187], [0.46, 2.190], [0.51, 2.190], [0.56, 2.1875], [0.62, 2.1825], [0.67, 2.1745], [0.72, 2.160], [0.80, 2.13], [1.2, 2.10]]);
S.af = mono([[0.1, 0.62], [0.25, 0.71], [0.42, 0.7396], [1.2, 0.7396]]);
S.nf = () => 2.575;
// Rear profile from the January 2004 side drawing (outer edge of its lines): the bumper stands about 80 mm proud of the tailgate, its load ledge sloping back from 0.633 to 0.565 m, the rub strip at 0.49 to 0.54 m is its fullest point, and its lower part sweeps forward.
S.xtr = mono([[0.10, -2.06], [0.18, -2.13], [0.24, -2.175], [0.28, -2.235], [0.32, -2.268], [0.36, -2.290], [0.40, -2.299], [0.435, -2.304], [0.465, -2.305], [0.49, -2.306], [0.535, -2.306], [0.552, -2.304], [0.565, -2.298], [0.577, -2.286], [0.596, -2.262], [0.614, -2.241], [0.633, -2.231], [0.66, -2.226], [0.80, -2.224], [0.90, -2.222], [0.95, -2.216], [0.99, -2.205], [1.03, -2.188], [1.10, -2.148], [1.19, -2.082], [1.27, -2.018], [1.31, -1.99], [1.35, -1.957], [1.39, -1.92], [1.45, -1.85], [1.6, -1.70]]);
// Rear, up to the shoulder: a flat face +/- zr0 wide, then a rounded corner, fitted to the plan drawing: bumper height (to 0.59 m) and lamp height (0.64 to 0.95 m) separately, within 12 mm. Above 1.25 m the earlier corner is kept.
S.ar = mono([[0.1, 0.47], [0.3, 0.52], [0.59, 0.52], [0.64, 0.54], [0.95, 0.54], [1.25, 0.39], [1.45, 0.40], [1.6, 0.4]]);
S.nr = mono([[0.1, 1.9], [0.3, 1.7], [0.59, 1.7], [0.64, 2.55], [0.95, 2.55], [1.25, 2.75], [1.4, 2.7], [1.6, 2.7]]);
S.zr0 = mono([[0.1, 0.42], [0.3, 0.48], [0.59, 0.48], [0.64, 0.54], [0.95, 0.54], [1.25, 0], [1.6, 0]]);
// top: roof centreline, underside
// The roof rolls off behind X -1.6 m into the raked tailgate (outer edge of the January 2004 side drawing).
S.hr0 = mono([[-2.3, 1.15], [-2.1, 1.28], [-2.0, 1.335], [-1.95, 1.36], [-1.9, 1.377], [-1.85, 1.39], [-1.8, 1.402], [-1.7, 1.418], [-1.6, 1.436], [-1.2, 1.446], [-0.8, 1.451], [-0.4, 1.452], [0, 1.448], [0.27, 1.44], [0.5, 1.43], [1.0, 1.42]]);
// Hinge line of the tailgate, where the roof panel ends.
const XH = -1.85;
S.ybot = mono([[-2.5, 0.30], [-2.32, 0.25], [-2.2, 0.235], [-1.8, 0.215], [-1.0, 0.195], [1.0, 0.195], [1.8, 0.205], [2.1, 0.215], [2.3, 0.24]]);
S.ktop = (x) => lerp(0.0125, 0.0145, sstep((x - 1.6) / 0.4)); // rounding where the sides meet the top

// ---- Front half. The bonnet and the grille form one raised V: S.zA is its edge (half-width), beside the bonnet and down the inner end of the
// headlamp; S.zB is the bonnet shut line just inside it and S.zC the raised crease on the bonnet. Traced on the January 2004 plan and side
// drawings and checked with a camera solved from a front photo of a 2005 SE, which agree within about 10 mm. Cubics and smooth steps only, so
// reflections run without kinks.
const splus = (a, w) => w * Math.log1p(Math.exp(a / w)); // smooth max(a, 0)
const lgs = (a) => 1 / (1 + Math.exp(-a)); // smooth step 0 to 1
const emax = (a, b, k) => (a > b ? a + k * Math.log1p(Math.exp((b - a) / k)) : b + k * Math.log1p(Math.exp((a - b) / k))); // smooth max, about 2.4 k radius, no edges in the reflection
const emin = (a, b, k) => -emax(-a, -b, k);
const ramp = (y, a, b, w) => (splus(y - a, w) - splus(y - b, w)) / (b - a); // 0 below a, 1 above b, corners rounded by w
S.zA = (x) => { const t = x - 1.5; return 0.6657 - t * (0.2431 + t * (0.217 + 0.1276 * t)); };
S.zB = (x) => { const t = x - 1.5; return 0.6276 - t * (0.2517 + t * (0.1873 + 0.1343 * t)); };
S.zC = (x) => { const t = x - 1.5; return 0.5805 - t * (0.2747 + t * (0.2506 + 0.0036 * t)); };
S.hb0 = (x) => { const t = x - 1.6; return 0.8967 - t * (0.1951 + t * (0.1158 + t * (0.2031 + 0.4027 * t))); }; // bonnet centreline

function flare(x, y) {
  const ax = x > 0 ? 1.32 : -1.32;
  const r = Math.hypot(x - ax, y - (x > 0 ? 0.285 : 0.33));
  return 0.0045 * Math.exp(-(((r - (x > 0 ? 0.408 : 0.399)) / (x > 0 ? 0.045 : 0.034)) ** 2)) * clamp((y - 0.15) / 0.1, 0, 1);
}
// half width of the lower body side at (x, y). Ahead of the door the shoulder falls away towards the headlamp's rear tip and the wing narrows.
const wingY = (x) => 0.9175 - 0.05 * x - 0.40 * splus(x - 1.45, 0.09) + 0.45 * splus(x - 1.72, 0.03);
function wLow(x, y) {
  const f = sstep((x - 0.8) / 0.25), yc = f <= 0 ? S.yc(x) : lerp(S.yc(x), wingY(x), f), w = f <= 0 ? S.wmax(x) : lerp(S.wmax(x), 0.8766 - 0.13 * splus(x - 1.66, 0.04), f);
  return Math.max(0.3, w - S.wtr(x) * (1 - sstep((y - 0.95) / 0.3)) - S.bst(x) * (1 - sstep((y - 0.575) / 0.065)) - S.dLow(y) - S.kUp(x) * S.dUp(y - yc) + flare(x, y));
}
// half width of the side (lower body, or the glasshouse above the belt)
function wSide(x, y) {
  const b = S.belt(x);
  if (y > b && x < 1.03) {
    const wb = wLow(x, b), wt = S.wtop(x), t = (y - b) / (1.38 - b), g = wb + (wt - wb) * t + 0.048 * t * (1 - t);
    return x < 0.93 ? g : lerp(g, wLow(x, y), sstep((x - 0.93) / 0.1)); // the foot of the A-pillar runs into the wing
  }
  return wLow(x, y);
}
// Windscreen: a parabola down the middle (2 mm from the side drawing), carried back towards the pillars by the bow of its base line in plan.
const wsBow = (az) => az * az * (0.2457 + 0.2132 * az * az);
function hWs(x, az) { const u = x + wsBow(az); return 1.4591 - u * (0.321 + 0.1315 * u); }
function hBonnet(x, az) {
  const za = S.zA(x), zc = S.zC(x), q = splus(az - za, 0.006), zr = az - q, r = zr / za; // q runs outwards from the edge of the V, over the wing
  const drop = 0.047 * lgs((2 - x) / 0.09) - 0.015 * sstep((1.15 - x) / 0.3);
  const b = lgs((1.33 - x) / 0.10), step = (0.005 + 0.019 * b) * sstep((x - 0.90) / 0.17) * lgs((az - za - 0.012) / (0.0044 - 0.0008 * b)); // the V stands proud of the wing, most at the scuttle
  return S.hb0(x) - drop * (0.82 * r * r + 0.18 * splus(zr - zc, 0.012) / (za - zc)) - step - q * (0.15 + q * (1.1 + 2.3 * lgs((x - 1.61) / 0.05)));
}
function hRoof(x, az) { const q2 = (az / 0.62) ** 2; return S.hr0(x) - 0.030 * q2 - 0.012 * q2 * q2 * q2; }
function hTop(x, z) {
  const az = Math.abs(z);
  return emin(Math.max(hBonnet(x, az), hWs(x, az)), hRoof(x, az), 0.036);
}
// distance to a plan section with a superellipse corner: tip xt, corner depth A, exponent n
function corner(x, az, W, xt, A, n) {
  const u = (x - xt + A) / A;
  if (u <= 0) return az - W;
  const un = Math.pow(u, n), vn = Math.pow(az / W, n);
  return (Math.pow(un + vn, 1 / n) - 1) * (un * A + vn * W) / (un + vn + 1e-12);
}
// Plan section of the front at height y. Above the rub strip the headlamp sits back in a recess: r1 crosses the shelf under the lamp, r2 leans the
// lamp back up to the wing. The V keeps the bumper outline and meets the lamp in a small fillet.
function noseSection(x, y, az, W) {
  const xt = S.xtf(y), nose = corner(x, az, W, xt, S.af(y), S.nf(y));
  if (y < 0.48) return nose;
  const r1 = ramp(y, 0.522, 0.572, 0.0045), r2 = ramp(y, 0.574, 0.7275, 0.012);
  const lamp = corner(x, az, W, 2.190 - 0.0708 * r1 - 0.0527 * r2, 0.7396 - 0.0089 * r1 + 0.2193 * r2, 2.575 + 0.154 * r1 + 0.411 * r2);
  const k = 0.0075 * r1, v = emax(nose, (az - S.zA(x) - 0.014) * 0.86, 0.0115);
  return k < 1e-4 ? Math.min(v, lamp) : emin(v, lamp, k);
}
// signed field: negative inside the body, roughly metres
function Ffront(x, y, z) {
  const az = Math.abs(z);
  const W = wSide(x, y);
  let fp = az - W;
  if (x > 1) fp = noseSection(x, y, az, W);
  else {
    const ar = S.ar(y), u = (S.xtr(y) + ar - x) / ar;
    if (u > 0) {
      const n = S.nr(y), z0 = S.zr0(y), Wc = W - z0, v = Math.max(0, az - z0) / Wc, un = Math.pow(u, n), vn = Math.pow(v, n);
      fp = (Math.pow(un + vn, 1 / n) - 1) * (un * ar + vn * Wc) / (un + vn + 1e-12);
    }
  }
  const ft = y - hTop(x, z);
  const fb = S.ybot(x) - y;
  return smax(emax(fp, ft, S.ktop(x)), fb, 0.03);
}
// ---- rear half (X < 0): natural cubic splines, so the paint reflections have no kinks.
// Stations come from one camera solve of a 2005 SE rear photograph, the MY05 brochure side view and the CAD rear view.
function spl(pts) {
  const n = pts.length, X = pts.map((p) => p[0]), Y = pts.map((p) => p[1]), M = new Array(n).fill(0), c = [], d = [];
  for (let i = 1; i < n - 1; i++) {
    const a = X[i] - X[i - 1], b = X[i + 1] - X[i], r = 6 * ((Y[i + 1] - Y[i]) / b - (Y[i] - Y[i - 1]) / a);
    const m = 2 * (a + b) - (i > 1 ? a * c[i - 1] : 0);
    c[i] = b / m; d[i] = (r - (i > 1 ? a * d[i - 1] : 0)) / m;
  }
  for (let i = n - 2; i > 0; i--) M[i] = d[i] - (i < n - 2 ? c[i] * M[i + 1] : 0);
  return (x) => { // straight beyond the ends
    let i = 0; while (i < n - 2 && x > X[i + 1]) i++;
    const h = X[i + 1] - X[i], q = x < X[0] ? X[0] : x > X[n - 1] ? X[n - 1] : x, b = (q - X[i]) / h, a = 1 - b;
    const v = a * Y[i] + b * Y[i + 1] + ((a * a * a - a) * M[i] + (b * b * b - b) * M[i + 1]) * h * h / 6;
    return q === x ? v : v + (x - q) * ((Y[i + 1] - Y[i]) / h + (h / 6) * ((3 * b * b - 1) * M[i + 1] - (3 * a * a - 1) * M[i]));
  };
}
const smax3 = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * h * k / 6; };
const smin3 = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * h * k / 6; };
const step5 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10));
// rounded meeting of two faces, radius about r, with the curvature easing in at both ends
function rmax(a, b, r) {
  const p = a / r + 1, q = b / r + 1;
  if (p <= 0 || q <= 0) return Math.max(a, b);
  return r * (Math.pow(Math.pow(p, 2.4) + Math.pow(q, 2.4), 1 / 2.4) - 1);
}
// Tables: gb/sl glass base half-width and lean, w0/lean/L/m lower side and shoulder shelf, hr0 roof centreline, xc/xb tail and
// bumper profiles, zc/bz/bb/rc how the tail turns the corner into the side.
const RS = {
  gb: spl([[-2.15, 0.6361], [-2.044, 0.6593], [-1.92, 0.6839], [-1.76, 0.7127], [-1.56, 0.7422], [-1.16, 0.7623], [-0.7, 0.7817], [-0.264, 0.7924], [0, 0.799]]),
  sl: spl([[-2.1, 0.4079], [-1.5, 0.3499], [-0.968, 0.375], [-0.264, 0.4308], [0, 0.4582]]),
  w0: spl([[-2.2, 0.7168], [-2.08, 0.7509], [-2.02, 0.7686], [-1.96, 0.7851], [-1.85, 0.8091], [-1.717, 0.8287], [-1.518, 0.845], [-1.19, 0.8668], [-0.7, 0.8745], [-0.25, 0.875], [0, 0.875]]),
  lean: spl([[-2.1, 0.0206], [-1.62, 0.0313], [-1.19, 0.0302], [-0.7, 0.0221], [-0.25, 0.0189], [0, 0.0172]]),
  m: spl([[-2.1, 0.8481], [-1.6, 0.8266], [-1.17, 0.8438], [-0.7, 1.0395], [-0.25, 1.2493], [0, 1.391]]),
  L: spl([[0.62, 0], [0.66, 0.01], [0.7, 0.055], [0.75, 0.21], [0.8, 0.43], [0.85, 0.68], [0.9, 1], [0.95, 1.4], [1, 1.85]]),
  hr0: spl([[-2, 1.3066], [-1.88, 1.3429], [-1.795, 1.3631], [-1.709, 1.3819], [-1.465, 1.4102], [-1.25, 1.4276], [-0.82, 1.4495], [-0.5, 1.452], [0, 1.448]]),
  xc: spl([[0.6, -2.2343], [0.72, -2.2246], [0.8, -2.2228], [0.86, -2.2178], [0.92, -2.2101], [0.98, -2.1956], [1.02, -2.1838], [1.06, -2.1664], [1.1, -2.1452], [1.18, -2.0863], [1.26, -2.0195], [1.3, -1.987], [1.36, -1.9198], [1.45, -1.8136]]),
  xb: spl([[0.2, -2.016], [0.24, -2.111], [0.279, -2.197], [0.31, -2.2335], [0.352, -2.2625], [0.393, -2.277], [0.435, -2.2895], [0.47, -2.299], [0.505, -2.3035], [0.535, -2.3048], [0.557, -2.3025], [0.6, -2.287]]),
  bb: spl([[0.24, 0.0813], [0.35, 0.07], [0.45, 0.0689], [0.55, 0.0709], [0.62, 0.0677]]),
  zc: spl([[0.6, 0.7662], [0.78, 0.7464], [0.86, 0.7311], [0.916, 0.7129], [0.943, 0.6885], [0.967, 0.6678], [1.012, 0.6387], [1.065, 0.6044], [1.123, 0.5813], [1.185, 0.5672], [1.247, 0.5612], [1.4, 0.5406]]),
  bz: spl([[0.6, 0.0424], [0.78, 0.0401], [0.86, 0.0375], [0.93, 0.0363], [1, 0.0396], [1.4, 0.0503]]),
  rc: spl([[0.24, 0.2114], [0.35, 0.1749], [0.45, 0.1737], [0.55, 0.1591], [0.62, 0.0968], [0.7, 0.0469], [0.8, 0.0462], [0.9, 0.0219], [0.95, 0.0296], [1, 0.0394], [1.05, 0.0576], [1.15, 0.0767], [1.4, 0.06]]),
};
const BL = .556;   // level of the bumper's outer top edge
// how far the bumper stands proud of the tail: 1 on the bumper, 0 above it. Next to the tailgate it rises up to the lamp foot.
function bumpU(y, az) { return y <= BL ? 1 : 1 - step5((y - BL) / (.0135 + .1215 * step5((az - .47) / .15))); }
function rearX(y, az) {
  const u = bumpU(y, az), z2 = .16 * az * az;
  const tail = u < 1 ? RS.xc(y) + z2 + RS.bz(y) * Math.pow(az / RS.zc(y), 7.7) : 0;
  return u <= 0 ? tail : (1 - u) * tail + u * (RS.xb(y) + z2 + RS.bb(y) * Math.pow(az / .70, 9));
}
// half width of the lower body: widest below the rub strip, leaning in towards the shoulder, blistered over the wheel
function rearW(x, y) {
  const r = Math.hypot(x + 1.32, y - .315);
  let w = RS.w0(x) - RS.lean(x) * Math.max(0, RS.L(y)) - S.dLow(y) + .0143 * (1 - step5((r - .30) / .27)) / .953 * clamp((y - .15) / .1, 0, 1);
  if (y < .56 && x < -1.55) w -= .175 * (-1.55 - x) * Math.pow((.56 - y) / .208, 1.6);
  return w;
}
function rearRoof(x, az) { const q = (az / .62) ** 2; return RS.hr0(x) - .036 * q - .015 * q * q * q; }
function Frear(x, y, z) {
  const az = Math.abs(z), yb = S.belt(x), g0 = RS.gb(x), h = y - yb, t = h / .38, m = RS.m(x);
  let f = az - rearW(x, y);
  if (y > .80) {
    const sh = (y - yb + m * (az - g0)) / Math.sqrt(1 + m * m);
    f = smax3(f, sh, .02);
    const gl = (az - g0 + RS.sl(x) * h - .05 * t * (1 - t)) * .93;
    f = smin3(f, gl, .02);
    f = smax3(f, y - rearRoof(x, az), .07);
  }
  if (x < -1.4) f = rmax(f, (rearX(y, az) - x) * (y > .95 ? .8 : 1), RS.rc(y));
  const fb = S.ybot(x) - y;
  return smax(f, fb, .03);
}
// The rear half has its own surface. It takes over from the front one across the B-post (X 0 to -0.35).
function F(x, y, z) {
  if (x >= 0) return Ffront(x, y, z);
  const w = step5(-x / 0.35);
  return w >= 1 ? Frear(x, y, z) : lerp(Ffront(x, y, z), Frear(x, y, z), w);
}
S.hr0 = ((front) => (x) => (x < 0 ? RS.hr0(x) : front(x)))(S.hr0);
// SHAPE-END
// The body field and its shape curves, so the interior trims follow the current skin instead of a copy.
export const SHAPE = { F, S };

// ============================================================== surface tools
const _g = V();
function grad(x, y, z, out = V(), h = 4e-4) {
  out.set(F(x + h, y, z) - F(x - h, y, z), F(x, y + h, z) - F(x, y - h, z), F(x, y, z + h) - F(x, y, z - h));
  return out.multiplyScalar(1 / (2 * h));
}
function nrm(p, out = V()) { grad(p.x, p.y, p.z, out); return out.normalize(); }
// Newton projection of p onto the surface along the field gradient
function proj(p) {
  for (let i = 0; i < 14; i++) {
    const f = F(p.x, p.y, p.z);
    if (Math.abs(f) < 1e-6) break;
    grad(p.x, p.y, p.z, _g, 2e-4);
    const g2 = _g.lengthSq();
    if (g2 < 1e-12) break;
    let s = -f / g2;
    if (Math.abs(s) * Math.sqrt(g2) > 0.05) s *= 0.05 / (Math.abs(s) * Math.sqrt(g2));
    p.addScaledVector(_g, s);
  }
  return p;
}
// first surface crossing along a ray from an outside point (sphere tracing, then bisection)
function hit(o, d, maxT = 3) {
  let t = 0, f = F(o.x, o.y, o.z);
  if (f <= 0) return null;
  let tp = 0;
  while (t < maxT) {
    tp = t;
    t += clamp(f * 0.5, 0.0015, 0.04);
    f = F(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
    if (f <= 0) {
      let a = tp, b = t;
      for (let i = 0; i < 28; i++) { const m = (a + b) / 2; if (F(o.x + d.x * m, o.y + d.y * m, o.z + d.z * m) > 0) a = m; else b = m; }
      return V(o.x + d.x * b, o.y + d.y * b, o.z + d.z * b);
    }
  }
  return null;
}
// exit point along a ray from an inside point
function exitHit(o, d, maxT = 2) {
  let t = 0, f = F(o.x, o.y, o.z);
  if (f > 0) return hit(o, d, maxT);
  let tp = 0;
  while (t < maxT) {
    tp = t;
    t += clamp(-f * 0.5, 0.0015, 0.04);
    f = F(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
    if (f > 0) {
      let a = tp, b = t;
      for (let i = 0; i < 28; i++) { const m = (a + b) / 2; if (F(o.x + d.x * m, o.y + d.y * m, o.z + d.z * m) <= 0) a = m; else b = m; }
      return V(o.x + d.x * a, o.y + d.y * a, o.z + d.z * a);
    }
  }
  return null;
}
const sideHit = (x, y, s = 1) => hit(V(x, y, s * 1.3), V(0, 0, -s), 1.3) || V(x, y, s * 0.6);
const topHit = (x, z) => hit(V(x, 2.0, z), V(0, -1, 0), 1.9) || V(x, 0.5, z);
const frontHit = (y, z) => hit(V(2.6, y, z), V(-1, 0, 0), 1.2) || V(1.8, y, z);
const rearHit = (y, z) => hit(V(-2.7, y, z), V(1, 0, 0), 1.2) || V(-2.0, y, z);
// radial hit from an interior centre in direction (az, el) (degrees, az from +x towards +z)
function radHit(c, az, el) {
  const a = az * D2R, e = el * D2R;
  return exitHit(c, V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)));
}

// ============================================================== curves and patches
function polyLen(c) { let L = 0; for (let i = 1; i < c.length; i++) L += c[i].distanceTo(c[i - 1]); return L; }
function resample(c, n) {
  const cum = [0];
  for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + c[i].distanceTo(c[i - 1]));
  const L = cum[cum.length - 1], out = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = (L * i) / (n - 1);
    while (k < c.length - 2 && cum[k + 1] < s) k++;
    const seg = cum[k + 1] - cum[k] || 1;
    out.push(c[k].clone().lerp(c[k + 1], clamp((s - cum[k]) / seg, 0, 1)));
  }
  return out;
}
const rev = (c) => [...c].reverse();
function cat(...cs) { const out = []; for (const c of cs) for (const p of c) if (!out.length || out[out.length - 1].distanceToSquared(p) > 1e-10) out.push(p); return out; }
// sample a curve from a function of t in [0,1]
function crv(fn, n = 24) { const out = []; for (let i = 0; i <= n; i++) out.push(fn(i / n)); return out; }
// straight line between two surface points, projected onto the surface
function sline(a, b, n = 12) { return crv((t) => proj(a.clone().lerp(b, t)), n); }

// Coons patch on the body surface from four boundary curves:
// B c00->c10, R c10->c11, T c01->c11, L c00->c01
// o: res (grid spacing), proj (project interior, default true), off (offset along normal),
//    gap [b,r,t,l], fl [b,r,t,l] flange depths, flDir (fixed flange direction), flMat
function patch(parent, mat, B, R, T, L, o = {}) {
  const res = o.res || 0.022;
  const lenS = (polyLen(B) + polyLen(T)) / 2, lenT = (polyLen(L) + polyLen(R)) / 2;
  let nu = o.nu || clamp(Math.ceil(lenS / res), 2, 220), nv = o.nv || clamp(Math.ceil(lenT / res), 2, 220);
  if (o.exactLR) nv = L.length - 1;
  if (o.exactBT) nu = B.length - 1;
  const b = o.exactBT ? B : resample(B, nu + 1), t = o.exactBT ? T : resample(T, nu + 1);
  const l = o.exactLR ? L : resample(L, nv + 1), r = o.exactLR ? R : resample(R, nv + 1);
  const c00 = b[0], c10 = b[nu], c01 = t[0], c11 = t[nu];
  const doProj = o.proj !== false;
  const P = [], N = [];
  for (let j = 0; j <= nv; j++) {
    const tt = j / nv;
    for (let i = 0; i <= nu; i++) {
      const s = i / nu;
      let p;
      if (j === 0) p = b[i].clone(); else if (j === nv) p = t[i].clone(); else if (i === 0) p = l[j].clone(); else if (i === nu) p = r[j].clone();
      else {
        p = V(0, 0, 0)
          .addScaledVector(b[i], 1 - tt).addScaledVector(t[i], tt).addScaledVector(l[j], 1 - s).addScaledVector(r[j], s)
          .addScaledVector(c00, -(1 - s) * (1 - tt)).addScaledVector(c10, -s * (1 - tt)).addScaledVector(c01, -(1 - s) * tt).addScaledVector(c11, -s * tt);
        if (o.horizontal) {
          // At the bumper step, projecting along the normal can send adjacent
          // rows past each other. Keep the interpolated height on each ray.
          const centre=V(-1.95,p.y,0);
          p=exitHit(centre,p.sub(centre).normalize());
        } else if (doProj) proj(p);
      }
      P.push(p);
    }
  }
  const idx = (i, j) => j * (nu + 1) + i;
  // gaps: move edge vertices inwards along the surface
  const gap = o.gap || [0, 0, 0, 0];
  if (doProj && (gap[0] || gap[1] || gap[2] || gap[3])) {
    const moved = P.map((p) => p.clone());
    const tang = (p, q, n) => { const d = q.clone().sub(p); d.addScaledVector(n, -d.dot(n)); return d.normalize(); };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const onB = j === 0 && gap[0], onT = j === nv && gap[2], onL = i === 0 && gap[3], onR = i === nu && gap[1];
      if (!onB && !onT && !onL && !onR) continue;
      const p = P[idx(i, j)], n = nrm(p), q = moved[idx(i, j)];
      if (onB) q.addScaledVector(tang(p, P[idx(i, 1)], n), gap[0]);
      if (onT) q.addScaledVector(tang(p, P[idx(i, nv - 1)], n), gap[2]);
      if (onL) q.addScaledVector(tang(p, P[idx(1, j)], n), gap[3]);
      if (onR) q.addScaledVector(tang(p, P[idx(nu - 1, j)], n), gap[1]);
      proj(q);
    }
    for (let k = 0; k < P.length; k++) P[k].copy(moved[k]);
  }
  for (const p of P) N.push(doProj ? nrm(p) : V());
  if (!doProj) { // normals from the grid itself
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = P[idx(Math.min(i + 1, nu), j)].clone().sub(P[idx(Math.max(i - 1, 0), j)]);
      const c = P[idx(i, Math.min(j + 1, nv))].clone().sub(P[idx(i, Math.max(j - 1, 0))]);
      N[idx(i, j)].crossVectors(a, c).normalize();
    }
    if (o.outward) { const ci = idx(nu >> 1, nv >> 1); if (N[ci].dot(o.outward) < 0) for (const n of N) n.negate(); }
  }
  const Po = o.off ? P.map((p, k) => p.clone().addScaledVector(N[k], typeof o.off === 'function' ? o.off(p) : o.off)) : P;
  // geometry
  const pos = new Float32Array(P.length * 3), nor = new Float32Array(P.length * 3), uv = new Float32Array(P.length * 2);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const k = idx(i, j);
    pos.set([Po[k].x, Po[k].y, Po[k].z], k * 3); nor.set([N[k].x, N[k].y, N[k].z], k * 3); uv.set([(i / nu) * (o.uv ? o.uv[0] : 1), (j / nv) * (o.uv ? o.uv[1] : 1)], k * 2);
  }
  const ci = idx(nu >> 1, nv >> 1);
  const du = P[idx(Math.min((nu >> 1) + 1, nu), nv >> 1)].clone().sub(P[idx(Math.max((nu >> 1) - 1, 0), nv >> 1)]);
  const dv = P[idx(nu >> 1, Math.min((nv >> 1) + 1, nv))].clone().sub(P[idx(nu >> 1, Math.max((nv >> 1) - 1, 0))]);
  const flip = du.cross(dv).dot(N[ci]) < 0;
  const ind = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = idx(i, j), bq = idx(i + 1, j), c = idx(i + 1, j + 1), d = idx(i, j + 1);
    if (flip) ind.push(a, c, bq, a, d, c); else ind.push(a, bq, c, a, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(ind);
  const mesh = parent ? addMesh(parent, geo, mat) : null;
  if (o.inner && parent) { // second skin offset along -normal (bonnet / tailgate inner panels)
    const p2 = new Float32Array(pos.length), n2 = new Float32Array(nor.length);
    for (let k = 0; k < P.length; k++) {
      const d = typeof o.inner.off === 'function' ? o.inner.off(P[k]) : o.inner.off;
      p2.set([P[k].x - N[k].x * d, P[k].y - N[k].y * d, P[k].z - N[k].z * d], k * 3); n2.set([-N[k].x, -N[k].y, -N[k].z], k * 3);
    }
    const ind2 = []; for (let q = 0; q < ind.length; q += 3) ind2.push(ind[q], ind[q + 2], ind[q + 1]);
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.BufferAttribute(p2, 3)); g2.setAttribute('normal', new THREE.BufferAttribute(n2, 3)); g2.setAttribute('uv', new THREE.BufferAttribute(uv.slice(), 2));
    g2.setIndex(ind2); addMesh(parent, g2, o.inner.mat);
  }
  const edges = {
    B: Array.from({ length: nu + 1 }, (_, i) => P[idx(i, 0)]),
    T: Array.from({ length: nu + 1 }, (_, i) => P[idx(i, nv)]),
    L: Array.from({ length: nv + 1 }, (_, j) => P[idx(0, j)]),
    R: Array.from({ length: nv + 1 }, (_, j) => P[idx(nu, j)]),
  };
  const eo = (k) => Po[k];
  const ed = { B: [Array.from({ length: nu + 1 }, (_, i) => eo(idx(i, 0))), Array.from({ length: nu + 1 }, (_, i) => N[idx(i, 0)])], T: [Array.from({ length: nu + 1 }, (_, i) => eo(idx(i, nv))), Array.from({ length: nu + 1 }, (_, i) => N[idx(i, nv)])], L: [Array.from({ length: nv + 1 }, (_, j) => eo(idx(0, j))), Array.from({ length: nv + 1 }, (_, j) => N[idx(0, j)])], R: [Array.from({ length: nv + 1 }, (_, j) => eo(idx(nu, j))), Array.from({ length: nv + 1 }, (_, j) => N[idx(nu, j)])] };
  // flanges
  const fl = o.fl || [0, 0, 0, 0];
  ['B', 'R', 'T', 'L'].forEach((k, e) => { if (fl[e] && parent) flange(parent, o.flMat || mat, ed[k][0], ed[k][1], fl[e], o.flDir); });
  const row = (j, i0 = 0, i1 = nu) => Array.from({ length: i1 - i0 + 1 }, (_, i) => P[idx(i0 + i, j)]);
  const col = (i, j0 = 0, j1 = nv) => Array.from({ length: j1 - j0 + 1 }, (_, j) => P[idx(i, j0 + j)]);
  return { mesh, geo, P, Po, N, nu, nv, edges, idx, row, col };
}
// strip from an edge polyline inward (along -normal or a fixed direction)
function flange(parent, mat, pts, nors, depth, dir) {
  const n = pts.length, pos = [], ind = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], d = dir ? dir : nors ? nors[i].clone().negate() : nrm(p).negate();
    const q = p.clone().addScaledVector(d, typeof depth === 'function' ? depth(p) : depth);
    pos.push(p.x, p.y, p.z, q.x, q.y, q.z);
  }
  for (let i = 0; i < n - 1; i++) { const a = i * 2; ind.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(ind); g.computeVertexNormals();
  return addMesh(parent, g, mat);
}


// ============================================================== curve helpers
function sp2(pts, step = 0.01, lin = false) {
  if (lin || pts.length === 2) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a0, b0] = pts[i], [a1, b1] = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(a1 - a0, b1 - b0) / step));
      for (let k = 0; k < n; k++) out.push([lerp(a0, a1, k / n), lerp(b0, b1, k / n)]);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  const c = new THREE.SplineCurve(pts.map(([a, b]) => new THREE.Vector2(a, b)));
  const n = Math.max(2, Math.ceil(c.getLength() / step));
  return c.getSpacedPoints(n).map((v) => [v.x, v.y]);
}
function sp3(pts, step = 0.01, lin = false) {
  if (lin || pts.length === 2) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) { const n = Math.max(1, Math.ceil(pts[i].distanceTo(pts[i + 1]) / step)); for (let k = 0; k < n; k++) out.push(pts[i].clone().lerp(pts[i + 1], k / n)); }
    out.push(pts[pts.length - 1].clone());
    return out;
  }
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const n = Math.max(2, Math.ceil(c.getLength() / step));
  return c.getSpacedPoints(n);
}
// curves drawn in a view and dropped onto the body: side (x,y), top (x,z), front (z,y), rear (z,y)
const SV = (pts, s = 1, lin = false) => sp2(pts, 0.01, lin).map(([x, y]) => sideHit(x, y, s));
const TV = (pts, s = 1, lin = false) => sp2(pts, 0.01, lin).map(([x, z]) => topHit(x, z * s));
const FV = (pts, s = 1, lin = false) => sp2(pts, 0.01, lin).map(([z, y]) => frontHit(y, z * s));
const RV = (pts, s = 1, lin = false) => sp2(pts, 0.01, lin).map(([z, y]) => rearHit(y, z * s));
// approximate 3D points pushed radially out from an interior centre (z of centre and points mirrored by s)
function RP(c, pts, s = 1, lin = false) {
  const cc = V(c[0], c[1], c[2] * s);
  return sp3(pts.map((p) => V(p[0], p[1], p[2] * s)), 0.01, lin).map((p) => exitHit(cc, p.clone().sub(cc).normalize()) || p);
}
// horizontal radial sweep at height y from (cx, y, 0), azimuth th0..th1 degrees (0 = +x, 90 = towards side s)
function RH(cx, y, th0, th1, s = 1) {
  const out = [], n = Math.ceil(Math.abs(th1 - th0) / 0.5), c = V(cx, y, 0);
  for (let i = 0; i <= n; i++) { const t = lerp(th0, th1, i / n) * D2R; out.push(exitHit(c, V(Math.cos(t), 0, Math.sin(t) * s))); }
  return out;
}
const ARCH = 0.375, AY = 0.33;
const archXY = (cx, a) => [cx + ARCH * Math.cos(a * D2R), AY + ARCH * Math.sin(a * D2R)];
const angF = (y) => Math.asin(clamp((y - AY) / ARCH, -1, 1)) / D2R; // arch angle on the +x side of an arch
const angR = (y) => 180 - angF(y); // arch angle on the -x side of an arch
function arc(cx, a0, a1, s) { const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 1.2)); const pts = []; for (let i = 0; i <= n; i++) pts.push(archXY(cx, lerp(a0, a1, i / n))); return SV(pts, s, true); }
const archF = (p) => { const ax = p.x > 0 ? 1.32 : -1.32; return (p.x - ax) ** 2 + (p.y - AY) ** 2 - ARCH * ARCH; };
// keep a curve up to where g changes sign
function cutAt(c, g) {
  for (let i = 0; i < c.length - 1; i++) {
    const a = g(c[i]), b = g(c[i + 1]);
    if ((a < 0) !== (b < 0)) { const t = a / (a - b); return [...c.slice(0, i + 1), proj(c[i].clone().lerp(c[i + 1], t))]; }
  }
  return c;
}
function splitAt(c, g) {
  for (let i = 0; i < c.length - 1; i++) {
    const a = g(c[i]), b = g(c[i + 1]);
    if ((a < 0) !== (b < 0)) { const t = a / (a - b); const p = proj(c[i].clone().lerp(c[i + 1], t)); return [[...c.slice(0, i + 1), p], [p, ...c.slice(i + 1)]]; }
  }
  console.warn('splitAt: no crossing'); return [c, [c[c.length - 1].clone()]];
}
const ends = (c, a, b) => { c = [...c]; if (a) c[0] = a.clone(); if (b) c[c.length - 1] = b.clone(); return c; };
const last = (c) => c[c.length - 1];
const beltPts = (x0, x1, dy = 0) => { const n = Math.max(2, Math.ceil(Math.abs(x1 - x0) / 0.05)); const o = []; for (let i = 0; i <= n; i++) { const x = lerp(x0, x1, i / n); o.push([x, S.belt(x) + dy]); } return o; };

// four-sided patch; corners are snapped together
let DEBUG = false;
function quad(parent, mat, B, R, T, L, o = {}) {
  B = [...B]; R = [...R]; T = [...T]; L = [...L];
  const m = (a, b, tag) => { if (DEBUG && a.distanceTo(b) > 0.012) console.warn('corner gap ' + tag + ' ' + a.distanceTo(b).toFixed(3) + ' ' + (o.tag || '')); return a.clone().lerp(b, 0.5); };
  const c00 = m(B[0], L[0], '00'), c10 = m(last(B), R[0], '10'), c01 = m(T[0], last(L), '01'), c11 = m(last(T), last(R), '11');
  B[0] = c00; L[0] = c00; B[B.length - 1] = c10; R[0] = c10; T[0] = c01; L[L.length - 1] = c01; T[T.length - 1] = c11; R[R.length - 1] = c11;
  return patch(parent, mat, B, R, T, L, o);
}
// four-sided region with a four-sided hole: four frame patches.  o applies to the outer edges, ho to the hole edge
function framed(parent, mat, B, R, T, L, hB, hR, hT, hL, o = {}, ho = {}) {
  const c00 = B[0], c10 = last(B), c01 = T[0], c11 = last(T);
  const h00 = hB[0], h10 = last(hB), h01 = hT[0], h11 = last(hT);
  const d00 = sline(c00, h00), d10 = sline(c10, h10), d01 = sline(c01, h01), d11 = sline(c11, h11);
  const og = o.gap || [0, 0, 0, 0], of = o.fl || [0, 0, 0, 0], hg = ho.gap || 0, hf = ho.fl || 0;
  const base = { res: o.res, flMat: o.flMat, flDir: o.flDir, tag: o.tag, inner: o.inner, off: o.off };
  const hfo = { ...base, flMat: ho.flMat || o.flMat, flDir: ho.flDir };
  // the hole edge is the top edge (index 2) of each frame patch
  const mk = (b, r, t, l, e) => {
    const gp = [og[e], 0, hg, 0], fl = [of[e], 0, 0, 0];
    const res = quad(parent, mat, b, r, t, l, { ...base, gap: gp, fl });
    if (hf) flange(parent, ho.flMat || o.flMat || mat, res.edges.T, Array.from({ length: res.nu + 1 }, (_, i) => res.N[res.idx(i, res.nv)]), hf, ho.flDir);
    return res;
  };
  mk(B, d10, hB, d00, 0);
  mk(R, d11, hR, d10, 1);
  mk(T, d11, hT, d01, 2);
  mk(L, d01, hL, d00, 3);
}
// rounded rectangle hole in a view, as four arcs (B,R,T,L) for framed(). view: 'side' (x,y), 'rear'/'front' (z,y)
function roundRect(view, cx, cy, w, h, r, s = 1) {
  const pts = (a0, a1, ox, oy) => { const o = []; for (let i = 0; i <= 6; i++) { const a = lerp(a0, a1, i / 6) * D2R; o.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]); } return o; };
  const x0 = cx - w / 2 + r, x1 = cx + w / 2 - r, y0 = cy - h / 2 + r, y1 = cy + h / 2 - r;
  // along +a: corners c00 (a0,y0) c10 (a1,y0) c01 (a0,y1) c11 (a1,y1)
  const Bq = [...pts(225, 270, x0, y0), ...pts(270, 315, x1, y0)];
  const Rq = [...pts(315, 360, x1, y0), ...pts(0, 45, x1, y1)];
  const Tq = [...pts(135, 90, x0, y1), ...pts(90, 45, x1, y1)];
  const Lq = [...pts(225, 180, x0, y0), ...pts(180, 135, x0, y1)];
  const f = view === 'side' ? (q) => SV(q, s, true) : view === 'rear' ? (q) => RV(q, s, true) : (q) => FV(q, s, true);
  return [f(Bq), f(Rq), f(Tq), f(Lq)];
}
// find a line along a rounded edge between two faces (normals n1, n2) where dot(N,n2)-dot(N,n1) = target
function edgeLine(pa, pb, n1, n2, target, s, n = 36) {
  const A = V(pa[0], pa[1], pa[2] * s), Bv = V(pb[0], pb[1], pb[2] * s), a = Bv.clone().sub(A).normalize();
  const N1 = V(n1[0], n1[1], n1[2] * s).normalize(), N2 = V(n2[0], n2[1], n2[2] * s).normalize();
  const e1 = N1.clone().addScaledVector(a, -N1.dot(a)).normalize(), e2 = N2.clone().addScaledVector(a, -N2.dot(a)).normalize();
  const out = [];
  for (let i = 0; i <= n; i++) {
    const c = A.clone().lerp(Bv, i / n);
    const at = (ph) => exitHit(c, e1.clone().multiplyScalar(Math.cos(ph)).addScaledVector(e2, Math.sin(ph)).normalize());
    const g = (p) => { const q = nrm(p); return q.dot(N2) - q.dot(N1); };
    let lo = -0.4, hi = Math.PI / 2 + 0.4;
    for (let k = 0; k < 26; k++) { const m = (lo + hi) / 2; if (g(at(m)) < target) lo = m; else hi = m; }
    out.push(at((lo + hi) / 2));
  }
  return out;
}
// sweep a 2D profile [[u,v],...] along a path of Vector3; u along the binormal, v along `up` projected
function sweep(parent, mat, path, prof, up = V(0, 1, 0), closed = true, caps = false) {
  const n = path.length, m = prof.length, pos = [], ind = [];
  const T = V(), Nn = V(), Bn = V();
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(i - 1, 0)], b = path[Math.min(i + 1, n - 1)];
    T.copy(b).sub(a).normalize();
    const u = typeof up === 'function' ? up(path[i], i) : up;
    Nn.copy(u).addScaledVector(T, -u.dot(T)).normalize();
    Bn.crossVectors(T, Nn);
    for (let j = 0; j < m; j++) { const [pu, pv] = prof[j]; pos.push(path[i].x + Bn.x * pu + Nn.x * pv, path[i].y + Bn.y * pu + Nn.y * pv, path[i].z + Bn.z * pu + Nn.z * pv); }
  }
  const mm = closed ? m : m - 1;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < mm; j++) { const j2 = (j + 1) % m, a = i * m + j, b = i * m + j2, c = (i + 1) * m + j2, d = (i + 1) * m + j; ind.push(a, b, c, a, c, d); }
  if (caps && closed) for (const i of [0, n - 1]) { const base = i * m; for (let j = 1; j < m - 1; j++) i === 0 ? ind.push(base, base + j + 1, base + j) : ind.push(base, base + j, base + j + 1); }
  if (caps && closed) { // a solid bar: make sure it is the right way out, whichever way the profile and path run
    let vol = 0; const P = (i, k) => pos[ind[i] * 3 + k] - pos[k];
    for (let i = 0; i < ind.length; i += 3) vol += P(i, 0) * (P(i + 1, 1) * P(i + 2, 2) - P(i + 1, 2) * P(i + 2, 1)) + P(i, 1) * (P(i + 1, 2) * P(i + 2, 0) - P(i + 1, 0) * P(i + 2, 2)) + P(i, 2) * (P(i + 1, 0) * P(i + 2, 1) - P(i + 1, 1) * P(i + 2, 0));
    if (vol < 0) for (let i = 0; i < ind.length; i += 3) { const t = ind[i + 1]; ind[i + 1] = ind[i + 2]; ind[i + 2] = t; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ind); g.computeVertexNormals();
  return addMesh(parent, g, mat);
}
const rectProf = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
const ellProf = (w, h, n = 12) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * w / 2, Math.sin(a) * h / 2]; });
// pivot for an opening panel: returns { pv (dyn, rotate this), g (add car-frame geometry here) }
function pivot(parent, x, y, z) { const pv = dyn(grp(parent, x, y, z)); const g = grp(pv, -x, -y, -z); return { pv, g }; }

function trimStart(c, g) { if (g(c[0]) >= 0) return c; const r = splitAt(c, g); return r[1]; }
function trimEnd(c, g) { return cutAt(c, (p) => -g(p) - 1e-9); }
const shift = (c, d) => c.map((p) => p.clone().add(d));
const DLO = mono([[-1.80, 1.290], [-1.68, 1.312], [-1.5, 1.335], [-1.3, 1.3535], [-1.1, 1.366], [-0.9, 1.3755], [-0.6, 1.382], [-0.35, 1.379], [-0.1, 1.3655], [0.1, 1.336], [0.2, 1.3115], [0.3, 1.2785], [0.35, 1.262], [0.93, 1.10]]);
const dloPts = (x0, x1, dy = 0) => { const n = Math.max(2, Math.ceil(Math.abs(x1 - x0) / 0.05)); const o = []; for (let i = 0; i <= n; i++) { const x = lerp(x0, x1, i / n); o.push([x, DLO(x) + dy]); } return o; };
const xbW = (az) => 1.0867 - wsBow(az); // windscreen base line, level at Y 0.955
const xhW = (az) => 0.287 - 0.11 * az * az; // header line
// Approximate stations from the launch side elevation, relative to the axle midpoint.
const B_POST=-.214, C_POST=-1.037, Q_START=-1.123, REAR_FOOT=-.857;
const G = 0.0032, FLD = 0.018;

// ============================================================== rear half: outlines and panel builders
// Outlines are X or half-width as functions of height, from the same camera solve as the surface.
const DOOR_C = spl([[.285, -.862], [.31, -.881], [.37, -.893], [.45, -.911], [.527, -.939], [.601, -.985], [.654, -1.038], [.696, -1.091], [.74, -1.137], [.79, -1.169], [.843, -1.185], [.896, -1.190], [.945, -1.182], [.98, -1.161]]); // rear door, back edge
const DOOR_B = spl([[.28, -.214], [.55, -.2125], [.70, -.2155], [.80, -.2247], [.85, -.231], [.896, -.237], [.929, -.246], [.949, -.255], [.968, -.264]]); // front/rear door shut line
const B_UP = (y) => -.264 - (y - .968) * .2095, C_UP = (y) => -1.161 + (y - .979) * .5019; // both posts lean above the belt
const B_BELT = -.264, B_TOP = -.350, C_BELT = -1.161, C_TOP = -.963;
const LAMP_IN = spl([[.687, .5575], [.76, .557], [.84, .557], [.88, .556], [.92, .555], [.95, .553], [.98, .55], [1.02, .546], [1.06, .542], [1.10, .536], [1.14, .530], [1.18, .524], [1.22, .518], [1.26, .512], [1.29, .5065], [1.34, .503]]);   // half-width of the tailgate beside the lamp
const LAMP_OUT = spl([[.693, -1.979], [.74, -1.989], [.78, -1.998], [.82, -2.006], [.85, -2.012], [.88, -2.018], [.90, -2.023], [.92, -2.029], [.935, -2.0345], [.95, -2.041], [.965, -2.0445], [.98, -2.0435], [1.0, -2.0375], [1.02, -2.028], [1.06, -2.003], [1.10, -1.976], [1.14, -1.949], [1.18, -1.921], [1.22, -1.895], [1.25, -1.876], [1.28, -1.856], [1.31, -1.836], [1.328, -1.819]]);  // X of the lamp's outer edge
const RIDGE_X = spl([[.69, -2.072], [.783, -2.073], [.863, -2.077], [.911, -2.086], [.935, -2.092], [.961, -2.097], [.99, -2.087], [1.024, -2.071], [1.077, -2.041], [1.136, -2.0], [1.195, -1.955], [1.245, -1.916], [1.29, -1.880], [1.328, -1.846]]);   // the crease down the lamp
const RIDGE_Z = spl([[.69, .751], [.783, .740], [.863, .732], [.911, .720], [.935, .691], [.961, .653], [.99, .637], [1.024, .625], [1.077, .604], [1.136, .588], [1.195, .575], [1.245, .565], [1.29, .548], [1.328, .522]]);
const TG_LOW = .5715, SEAM_Y = (z) => .9505 + .0035 * Math.min(1, (z / .55) ** 2), JOINT = -1.785;   // tailgate edge, foot of the glass, roof joint
const tgHalf = (y) => (y < .691 ? .468 + .0895 * Math.sqrt(Math.max(0, 1 - ((.691 - y) / .1195) ** 2)) : LAMP_IN(y));
// top edge of the rear glass, raised in the middle over the high-level stop lamp
const glassTop = (z) => { const a = Math.abs(z); return 1.314 - .024 * (a / .5) ** 2 + .0185 * (1 - step5((a - .125) / .085)); };
const RARCH = { x: -1.3215, y: .309, r: .3688 };
// rear wheel opening: slightly squarer than a circle. phi 0 at the front, 90 at the top, 180 at the back
const rarch = (phi) => { const c = Math.cos(phi * D2R), q = Math.sin(phi * D2R), e = 2 / 2.25; return [RARCH.x + RARCH.r * Math.sign(c) * Math.pow(Math.abs(c), e), RARCH.y + RARCH.r * Math.pow(Math.max(0, q), e)]; };
// seam between the body side and the bumper, lamp foot to wheel arch
const SEAM = [[-1.9795, .693], [-1.9755, .673], [-1.968, .648], [-1.956, .625], [-1.936, .6055], [-1.908, .5935], [-1.868, .5875], [-1.80, .5845], [-1.72, .581], [-1.602, .577]];
const QCORNER = (x) => (x > -1.85 ? 0 : 1.045 - .064 * Math.sqrt(1 - (Math.max(-.7071, (x + 1.85) / .07)) ** 2) - S.belt(-1.85));

// where f passes from negative (a) to positive (b)
function solve0(f, a, b) {
  let fa = f(a), fb = f(b), m = b, side = 0;
  if (fa > 0 || fb < 0) return fa > 0 ? a : b;
  for (let i = 0; i < 40 && Math.abs(b - a) > 1e-7; i++) {
    m = (a * fb - b * fa) / (fb - fa);
    const fm = f(m);
    if (Math.abs(fm) < 1e-8) break;
    if (fm > 0) { b = m; fb = fm; if (side > 0) fa /= 2; side = 1; } else { a = m; fa = fm; if (side < 0) fb /= 2; side = -1; }
  }
  return m;
}
const sideP = (x, y, s) => V(x, y, s * solve0((z) => F(x, y, z), .2, 1.05));
const tailP = (y, z) => V(-solve0((q) => F(-q, y, z), 1.45, 2.45), y, z);
const roofP = (x, z) => V(x, solve0((y) => F(x, y, z), 1.05, 1.6), z);
// point on the skin straight out from (cx, y, cz) in the horizontal plane, th degrees round from straight back towards side s
const swing = (y, th, s, cx = -1.8, cz = .44) => { const c = -Math.cos(th * D2R), q = Math.sin(th * D2R); const r = solve0((t) => F(cx + c * t, y, cz + q * t), .01, .9); return V(cx + c * r, y, s * (cz + q * r)); };
const bearing = (p, cx = -1.8, cz = .44) => Math.atan2(Math.abs(p.z) - cz, cx - p.x) / D2R;

// Skin from a grid of points P[row][column], shaded with the true surface normals.
// o: N normals, off lift along them, fl {B,R,T,L} depth of the edge returns, dir their direction, flMat, skip(i, j) leaves a cell open, uv(i, j)
function sheet(parent, mat, P, o = {}) {
  const nv = P.length - 1, nu = P[0].length - 1, pos = [], nor = [], uv = [], ind = [];
  const N = o.N || P.map((r) => r.map((p) => nrm(p)));
  const Q = o.off ? P.map((r, j) => r.map((p, i) => p.clone().addScaledVector(N[j][i], typeof o.off === 'function' ? o.off(p, i, j) : o.off))) : P;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = Q[j][i], n = N[j][i]; pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); const t = o.uv ? o.uv(i, j) : [i / nu, j / nv]; uv.push(t[0], t[1]); }
  let best = 0, flip = false; const a = V(), b = V();
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { a.copy(Q[j][i + 1]).sub(Q[j][i]); b.copy(Q[j + 1][i]).sub(Q[j][i]); const d = a.cross(b).dot(N[j][i]); if (Math.abs(d) > best) { best = Math.abs(d); flip = d < 0; } }
  const same = (p, q) => p.distanceToSquared(q) < 1e-12;
  const tri = (p, q, r) => { const A = Q[(p / (nu + 1)) | 0][p % (nu + 1)], B = Q[(q / (nu + 1)) | 0][q % (nu + 1)], C = Q[(r / (nu + 1)) | 0][r % (nu + 1)]; if (same(A, B) || same(B, C) || same(A, C)) return; if (flip) ind.push(p, r, q); else ind.push(p, q, r); };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (o.skip && o.skip(i, j)) continue;
    const k = j * (nu + 1) + i, w = nu + 1;
    // split each cell along its shorter diagonal
    if (Q[j][i].distanceToSquared(Q[j + 1][i + 1]) <= Q[j][i + 1].distanceToSquared(Q[j + 1][i])) { tri(k, k + 1, k + w + 1); tri(k, k + w + 1, k + w); } else { tri(k, k + 1, k + w); tri(k + 1, k + w + 1, k + w); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ind);
  const mesh = addMesh(parent, g, mat), col = (M2, i) => M2.map((r) => r[i]);
  const E = { B: [Q[0], N[0]], T: [Q[nv], N[nv]], L: [col(Q, 0), col(N, 0)], R: [col(Q, nu), col(N, nu)] };
  for (const k in o.fl || {}) if (o.fl[k]) flange(parent, o.flMat || mat, E[k][0], E[k][1], o.fl[k], o.dir);
  return { mesh, P: Q, N, E };
}
// normals of a free grid, turned to face `out`
function gridN(P, out) {
  const nv = P.length - 1, nu = P[0].length - 1, a = V(), b = V();
  const N = P.map((r, j) => r.map((_, i) => { a.copy(P[j][Math.min(i + 1, nu)]).sub(P[j][Math.max(i - 1, 0)]); b.copy(P[Math.min(j + 1, nv)][i]).sub(P[Math.max(j - 1, 0)][i]); return a.clone().cross(b).normalize(); }));
  const m = N[nv >> 1][nu >> 1]; if (m.dot(out) < 0) for (const r of N) for (const n of r) n.negate();
  return N;
}
const along = (c, t) => { // point at fraction t of the length of a flat polyline
  const L = [0]; for (let i = 1; i < c.length; i++) L.push(L[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]));
  const d = t * L[c.length - 1]; let i = 0; while (i < c.length - 2 && L[i + 1] < d) i++;
  const k = clamp((d - L[i]) / (L[i + 1] - L[i] || 1), 0, 1); return [lerp(c[i][0], c[i + 1][0], k), lerp(c[i][1], c[i + 1][1], k)];
};
// quarter window outline as four edges in the side view, `d` metres inside the opening
function quarterOutline(d = 0) {
  const q = (x, y, nx, ny) => [x + nx * d, y + ny * d], arcq = (a) => q(-1.85 + .07 * Math.cos(a * D2R), 1.045 + .064 * Math.sin(a * D2R), -Math.cos(a * D2R), -Math.sin(a * D2R));
  const B = [], bx = C_BELT - .006;
  for (let i = 0; i <= 14; i++) { const x = lerp(bx - d * .62, -1.85, i / 14); B.push([x, S.belt(x) + d]); }
  for (let i = 1; i <= 4; i++) B.push(arcq(270 - 11.25 * i));
  const Rr = []; for (let i = 4; i <= 8; i++) Rr.push(arcq(270 - 11.25 * i));
  const slope = [[-1.918, 1.0575], [-1.904, 1.081], [-1.870, 1.139], [-1.8365, 1.196], [-1.803, 1.250], [-1.782, 1.276], [-1.763, 1.2905]];
  slope.forEach(([x, y], i) => { const a = slope[Math.max(0, i - 1)], b = slope[Math.min(slope.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); Rr.push(q(x, y, (b[1] - a[1]) / l, -(b[0] - a[0]) / l)); });
  const T = [], tx = C_UP(DLO(-.966)) - .006;
  for (let i = 0; i <= 18; i++) { const x = lerp(tx - d * .8, -1.744, i / 18); T.push([x, DLO(x) - d * 1.0]); }
  T.push(last(Rr));
  const Fr = [B[0], T[0]];
  return { B, R: Rr, T, F: Fr };
}

const ditchZ = spl([[-1.85, .503], [-1.82, .508], [-1.785, .514], [-1.70, .527], [-1.5, .545], [-1.2, .553], [-.8, .556], [-.35, .557]]); // roof channel, outer edge

// Share the actual windscreen and door edges with the cabin trim.
export function frontPillarEdges(s) {
  // w: side of the windscreen, from the plan drawing. a: front edge of the door frame, from the brochure side view.
  const w = sp2([[0.930, 0.7145], [0.89, 0.7085], [0.80, 0.694], [0.707, 0.678], [0.616, 0.6615], [0.524, 0.6445], [0.433, 0.6285], [0.341, 0.6135], [0.249, 0.600]], 0.02).map(([x, z]) => onTop(x, z * s));
  const a = SV([[0.8235, 0.9212], [0.8225, 0.9415], [0.80, 0.9775], [0.75, 1.0205], [0.70, 1.0585], [0.60, 1.1275], [0.50, 1.1865], [0.40, 1.236], [0.30, DLO(0.30)]], s);
  return { w, a };
}

// FRONT-BEGIN
// ============================================================== front half (X forward of the B-post)
// Everything here is laid out as explicit grids of points on the body field, so the rows run along the creases and neighbouring panels
// share their edge points. Positions were read off a front photo of a 2005 SE through a solved camera, and off the January 2004 drawings.
const GF = 0.0021;                                   // half of a shut-line gap
const FARCH = { x: 1.32, y: 0.285, r: 0.397 };       // front wheel opening
const archX = (y, d = 1) => FARCH.x + d * Math.sqrt(Math.max(0, FARCH.r ** 2 - (y - FARCH.y) ** 2));
const onSkin = (x, y, z) => proj(V(x, y, z));
const onTop = (x, z) => proj(V(x, hTop(x, z), z));
const pline = (pts) => { const X = pts.map((p) => p[0]), n = X.length; return (x) => { let i = 0; while (i < n - 2 && x > X[i + 1]) i++; const t = clamp((x - X[i]) / (X[i + 1] - X[i]), 0, 1); return lerp(pts[i][1], pts[i + 1][1], t); }; };
// spread points along a curve at the given fractions of its length
function spread(c, F01) {
  const cum = [0]; for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + c[i].distanceTo(c[i - 1]));
  const L = last(cum); let k = 0;
  return F01.map((f) => { const s = clamp(f, 0, 1) * L; while (k < c.length - 2 && cum[k + 1] < s) k++; return c[k].clone().lerp(c[k + 1], clamp((s - cum[k]) / ((cum[k + 1] - cum[k]) || 1), 0, 1)); });
}
// Mesh a grid P[row][col]. o.roll: edges ('0','1' first and last row, 'l','r' first and last column) that turn over like a folded panel edge,
// o.fl: depth of the dark return behind an edge, o.dir: direction of the returns, o.inner: second skin { off(p), mat }, o.skip(row, col).
function panelGrid(parent, mat, P, o = {}) {
  P = P.map((r) => r.map((p) => p.clone()));
  const roll = o.roll || '', near = (a, b) => { const L = a.distanceTo(b); return L < 0.008 ? a.clone().lerp(b, 0.4) : proj(a.clone().lerp(b, 0.0032 / L)); };
  if (roll.includes('0')) P.splice(1, 0, P[0].map((p, i) => near(p, P[1][i])));
  if (roll.includes('1')) { const n = P.length; P.splice(n - 1, 0, P[n - 1].map((p, i) => near(p, P[n - 2][i]))); }
  if (roll.includes('l')) P = P.map((r) => [r[0], near(r[0], r[1]), ...r.slice(1)]);
  if (roll.includes('r')) P = P.map((r) => [...r.slice(0, -1), near(last(r), r[r.length - 2]), last(r)]);
  const nr = P.length, nc = P[0].length, N = o.N ? o.N(P) : P.map((r) => r.map((p) => nrm(p)));
  const base = P.map((r) => r.map((p) => p.clone())), N0 = N.map((r) => r.map((n) => n.clone())), t = V();
  const turn = (j, i, j2, i2) => { t.subVectors(base[j][i], base[j2][i2]); if (t.lengthSq() < 1e-12) return; N[j][i].addScaledVector(t.normalize(), 0.95).normalize(); P[j][i].addScaledVector(N0[j][i], -0.0011); };
  for (let i = 0; i < nc; i++) { if (roll.includes('0')) turn(0, i, 1, i); if (roll.includes('1')) turn(nr - 1, i, nr - 2, i); }
  for (let j = 0; j < nr; j++) { if (roll.includes('l')) turn(j, 0, j, 1); if (roll.includes('r')) turn(j, nc - 1, j, nc - 2); }
  if (o.off) for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) P[j][i].addScaledVector(N0[j][i], typeof o.off === 'function' ? o.off(P[j][i], j, i) : o.off);
  const pos = [], nor = [], uv = [], ind = [], id = (j, i) => j * nc + i;
  for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) { const p = P[j][i], n = N[j][i]; pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(i / (nc - 1), j / (nr - 1)); }
  let sgn = 0; const a = V(), b = V();
  for (let j = 0; j < nr - 1; j++) for (let i = 0; i < nc - 1; i++) { a.subVectors(P[j][i + 1], P[j][i]); b.subVectors(P[j + 1][i], P[j][i]); sgn += a.cross(b).dot(N0[j][i]); }
  const tri = (p, q, r) => { if (p.distanceToSquared(q) < 1e-13 || q.distanceToSquared(r) < 1e-13 || r.distanceToSquared(p) < 1e-13) return false; return true; };
  for (let j = 0; j < nr - 1; j++) for (let i = 0; i < nc - 1; i++) {
    if (o.skip && o.skip(j, i)) continue;
    const A = id(j, i), B = id(j, i + 1), C = id(j + 1, i + 1), Dd = id(j + 1, i), q = [P[j][i], P[j][i + 1], P[j + 1][i + 1], P[j + 1][i]];
    const d1 = q[0].distanceToSquared(q[2]) <= q[1].distanceToSquared(q[3]); // split across the shorter diagonal
    for (const [u, v, w, x, y, z] of d1 ? [[A, B, C, q[0], q[1], q[2]], [A, C, Dd, q[0], q[2], q[3]]] : [[A, B, Dd, q[0], q[1], q[3]], [B, C, Dd, q[1], q[2], q[3]]]) if (tri(x, y, z)) sgn > 0 ? ind.push(u, v, w) : ind.push(u, w, v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ind);
  addMesh(parent, g, mat);
  if (o.inner) {
    const p2 = [], n2 = [], i2 = [];
    for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) { const q = base[j][i], n = N0[j][i], d = o.inner.off(q); p2.push(q.x - n.x * d, q.y - n.y * d, q.z - n.z * d); n2.push(-n.x, -n.y, -n.z); }
    for (let q = 0; q < ind.length; q += 3) i2.push(ind[q], ind[q + 2], ind[q + 1]);
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); g2.setAttribute('normal', new THREE.Float32BufferAttribute(n2, 3)); g2.setIndex(i2); addMesh(parent, g2, o.inner.mat);
  }
  const E = { 0: [P[0], N0[0]], 1: [P[nr - 1], N0[nr - 1]], l: [P.map((r) => r[0]), N0.map((r) => r[0])], r: [P.map((r) => r[nc - 1]), N0.map((r) => r[nc - 1])] };
  for (const [k, d] of Object.entries(o.fl || {})) flange(parent, o.flMat || mat, E[k][0], E[k][1], d, o.dir);
  return { P, N: N0, E };
}
// Outline of the bonnet and the lamps. Half-widths and heights in metres.
const bonFrontX = mono([[0, 2.060], [0.1, 2.059], [0.2, 2.0558], [0.3, 2.0506], [0.35, 2.0472], [0.38, 2.0428], [0.405, 2.0325], [0.425, 2.016], [0.4461, 1.985]]);
const bonRearX = mono([[0, 1.182], [0.15, 1.180], [0.25, 1.172], [0.33, 1.158], [0.4, 1.140], [0.5, 1.104], [0.6, 1.055], [0.65, 1.024], [0.70, 0.985], [0.7275, 0.960]]);
const LAMP_TOP = 0.7275;
// painted edge round the lamp: inner end (z, y), foot (z, y) and rear edge (x, y)
const lampInner = [[0.447, 0.574], [0.449, 0.618], [0.4535, 0.652], [0.461, 0.676], [0.472, 0.694], [0.483, 0.706], [0.495, 0.717], [0.509, LAMP_TOP]];
const lampFoot = [[0.447, 0.574], [0.52, 0.5735], [0.60, 0.5745], [0.67, 0.5755], [0.72, 0.5768], [0.755, 0.5798], [0.779, 0.587]];
const lampRear = [[1.795, 0.5865], [1.773, 0.5925], [1.752, 0.603], [1.736, 0.6145], [1.712, 0.640], [1.692, 0.666], [1.672, 0.691], [1.6605, 0.707], [1.6575, 0.7165], [1.6635, 0.7245], [1.678, LAMP_TOP]];
// point on the front at height y, seen from X 1.72 on the centreline; th in degrees from straight ahead
const bumpPt = (th, y, s) => exitHit(V(1.72, y, 0), V(Math.cos(th * D2R), 0, Math.sin(th * D2R) * s));
const bearingF = (p) => Math.atan2(Math.abs(p.z), p.x - 1.72) / D2R;
const doorX = pline([[0.29, 0.857], [0.55, 0.853], [0.70, 0.847], [0.80, 0.839], [0.843, 0.834], [0.866, 0.830], [0.886, 0.8265], [0.908, 0.8245], [0.925, 0.8235], [0.95, 0.8225]]); // front edge of the front door, by height
// Grille opening, right half, from the middle of the lower edge round to the middle of the top edge (z, y). d grows it evenly.
function grilleHalf(d = 0) {
  const top = (z) => 0.6785 - 0.055 * z * z + d, bot = (z) => 0.5365 - 0.075 * z * z - d, side = (y) => lerp(0.3045, 0.337, (y - 0.53) / 0.143) + d;
  const pts = [], arcs = (cz, cy, r, a0, a1) => { for (let i = 0; i <= 8; i++) { const a = lerp(a0, a1, i / 8) * D2R; pts.push([cz + r * Math.cos(a), cy + r * Math.sin(a)]); } };
  for (let i = 0; i <= 12; i++) { const z = (i / 12) * 0.277; pts.push([z, bot(z)]); }
  const rb = 0.029 + d, rt = 0.027 + d; arcs(side(bot(0.28) + rb) - rb, bot(0.28) + rb, rb, -84, 6);
  arcs(side(top(0.315) - rt) - rt, top(0.315) - rt, rt, 12, 92);
  for (let i = 12; i >= 0; i--) { const z = (i / 12) * 0.298; pts.push([z, top(z)]); }
  return { pts, cb: 13 + 4, ct: 13 + 9 + 4 }; // indices of the two corner middles
}
const SLOT = { z: 0.627, y: 0.322, r: 0.0505 };      // round outer end of the lower openings
const slotTop = (z) => (z <= SLOT.z ? lerp(0.3775, SLOT.y + SLOT.r, z / SLOT.z) : SLOT.y + Math.sqrt(Math.max(0, SLOT.r ** 2 - (z - SLOT.z) ** 2)));
const slotLow = (z) => (z <= SLOT.z ? lerp(0.262, SLOT.y - SLOT.r, (z / SLOT.z) ** 2) : SLOT.y - Math.sqrt(Math.max(0, SLOT.r ** 2 - (z - SLOT.z) ** 2)));
// Rear parking sensors: height, distance from the middle of the car, and where the control box sits. Shared with the game.
export const PARK_Y = 0.418, PARK = [-0.610, -0.225, 0.225, 0.610], PAM = [-1.900, 0.735, 0.7690];
export const parkAt = (z) => { const p = tailP(PARK_Y, z); return { p, out: nrm(p) }; };
const SPLIT_Y = 0.3045;                              // paint above, bare black plastic below, from the opening to the wheel

function frontPanels({ W, bon, pBumpF, HL, P, GM }) {
  const FL = 0.018, out = {};
  // ---- bonnet: rows run from the front edge to the scuttle, columns fan out with the two creases
  const half = [0, 0.13, 0.26, 0.39, 0.52, 0.64, 0.75, 0.84, 0.905, 0.945, 0.975, 1], vc = 1, edgeV = [1 / 3, 2 / 3, 1];
  const cols = [...half.map((v) => [v, 0]), ...edgeV.map((v) => [vc, v])], full = [...cols.slice(1).reverse().map((c) => [-1, ...c]), ...cols.map((c) => [1, ...c])];
  const zAt = (x, c) => lerp(S.zC(x) * c[1], S.zB(x) - GF, c[2]);
  const U = [0, 0.025, 0.06, 0.10, 0.145, 0.19, 0.24, 0.29, 0.345, 0.40, 0.455, 0.51, 0.565, 0.62, 0.675, 0.73, 0.785, 0.84, 0.89, 0.935, 0.97, 1];
  const grid = U.map((u) => full.map((c) => {
    let xf = 2.04, xr = 1.1; for (let k = 0; k < 24; k++) { xf = lerp(xf, bonFrontX(zAt(xf, c)) - GF, 0.6); xr = lerp(xr, bonRearX(zAt(xr, c)) , 0.6); }
    const x = lerp(xf, xr, u); return onTop(x, zAt(x, c) * c[0]);
  }));
  // inner panel depth: 3 cm, but never below the bay clearance heights (strut towers 0.875, inlet manifold 0.872)
  const lows = [[1.25, 1.35, 0.50, 0.62, 0.875], [1.25, 1.35, -0.62, -0.50, 0.875], [1.15, 1.72, -0.26, 0.50, 0.872]];
  const depth = (p) => lows.reduce((d, [x0, x1, z0, z1, c]) => { // eases back to full depth over 12 cm round each raised area
    const far = Math.hypot(Math.max(x0 - p.x, p.x - x1, 0), Math.max(z0 - p.z, p.z - z1, 0)), need = clamp((p.y - c - 0.004) / Math.max(0.5, nrm(p).y), 0.006, 0.026);
    return Math.min(d, lerp(need, 0.026, sstep((far - 0.03) / 0.12)));
  }, 0.026);
  const steel = (p) => depth(p) - 0.0045 * sstep((p.x - 1.25) / 0.05) * sstep((1.825 - p.x) / 0.05) * sstep((S.zC(p.x) - 0.06 - Math.abs(p.z)) / 0.05);   // a little shallower above the liner
  out.depth = depth;
  out.bonnet = panelGrid(bon.g, P, grid, { roll: '01lr', fl: { 0: 0.026, 1: 0.022, l: 0.022, r: 0.022 }, flMat: GM, dir: V(0, -1, 0), inner: { off: steel, mat: GM } });

  for (const s of [1, -1]) {
    const mir = (r) => r;
    // ---- wing. Upper sheet: strip beside the bonnet, the edge of the V, the top of the wing and the turn over the shoulder.
    const X1 = [0, 0.018, 0.04, 0.062, 0.084, 0.107, 0.135, 0.17, 0.21, 0.255, 0.30, 0.345, 0.39, 0.435, 0.48, 0.525, 0.565, 0.605, 0.64, 0.675, 0.705, 0.735, 0.76, 0.785, 0.808].map((d) => 0.8245 + d);
    const X2 = [1.6455, 1.6575, 1.678, 1.70, 1.725, 1.75, 1.775, 1.80, 1.825, 1.85, 1.875, 1.90, 1.92, 1.94, 1.958, 1.978 - GF], XS = [...X1, ...X2], tip = X1.length + 1;
    const lowY = (x) => S.yc(x) - lerp(0.045, 0.0271, sstep((x - 1.45) / 0.2075));
    const fr = [0.12, 0.24, 0.36, 0.47, 0.57, 0.66, 0.75, 0.84, 0.92, 1], ab = [0, 0.004, 0.008, 0.0115, 0.015, 0.019, 0.025, 0.034];
    const main = XS.map((x, i) => {
      const a = x < 0.905 ? sideHit(x, 0.9415, s) : onTop(x, (S.zA(x) - 0.004) * s), b = i < tip ? sideHit(x, lowY(x), s) : i === tip ? sideHit(1.6575, 0.7165, s) : sideHit(x, LAMP_TOP, s);
      const c = V(x, Math.min(a.y, b.y) - 0.012, (Math.abs(a.z) - 0.06) * s), c0 = [];
      for (let k = 0; k <= 30; k++) { const q = a.clone().lerp(b, k / 30).sub(c); q.x = 0; c0.push(k === 0 ? a : k === 30 ? b : exitHit(c, q.normalize())); }
      const L = polyLen(c0), sc = Math.min(1, L / 0.075), f = ab.map((d) => d * sc / L), f0 = last(f);
      const row = spread(c0, [...f, ...fr.map((t) => lerp(f0, 1, t))]).map((p) => proj(p)); row[0] = a.clone(); row[row.length - 1] = b.clone();
      return row;
    });
    // the first station lies along the door gap
    main[0] = main[0].map((p) => sideHit(doorX(p.y) + GF, p.y, s));
    panelGrid(W[s], P, main, { roll: '01', fl: { 0: FL, 1: FL }, flMat: GM });
    const strip = XS.map((x, i) => [x, main[i][0]]).filter(([x]) => x >= 0.904).map(([x, a]) => {
      const k = clamp((x - 0.905) / 0.075, 0, 1), xi = lerp(0.934, x, k * (2 - k) > 0.999 ? 1 : k), zi = (xi < 0.958 ? lerp(0.7175, S.zB(0.958) + GF, (xi - 0.934) / 0.024) : S.zB(xi) + GF) * s;   // the rear end follows the foot of the A-pillar
      const p0 = onTop(xi, zi); p0.y = Math.min(p0.y, hBonnet(xi, Math.abs(zi))); return [p0, proj(p0.clone().lerp(a, 0.35)), proj(p0.clone().lerp(a, 0.7)), a];
    });
    panelGrid(W[s], P, strip, { roll: 'l01', fl: { l: 0.028, 1: FL }, flMat: GM, dir: V(0, -1, 0) });
    // Lower sheet: from the wheel opening up to the shoulder, closed at the front by the joint with the bumper.
    const rear = lampRear.slice(2, 9).reverse().map(([x, y]) => sideHit(x, y, s)).slice(1);       // lamp tip down to the joint, along the lamp
    const T = [...main.slice(0, tip + 1).map((r) => last(r)), ...rear.slice(0, -1)], cumT = [0]; for (let i = 1; i < T.length; i++) cumT.push(cumT[i - 1] + T[i].distanceTo(T[i - 1]));
    const xFoot = archX(0.2925, -1), iF = T.findIndex((p) => p.x > xFoot + 0.012), yJ = 0.6075;
    const a0 = Math.PI + Math.asin((0.285 - 0.2925) / FARCH.r), a1 = Math.asin((yJ - FARCH.y) / FARCH.r);
    const Bt = T.map((p, i) => { if (i < iF) return [lerp(doorX(0.2925) + GF, xFoot, i / iF), 0.2925]; const t = (cumT[i] - cumT[iF]) / (last(cumT) - cumT[iF]), a = lerp(a0, a1, t); return [FARCH.x + FARCH.r * Math.cos(a), FARCH.y + FARCH.r * Math.sin(a)]; });
    const K = [0, 0.03, 0.075, 0.14, 0.22, 0.32, 0.44, 0.57, 0.70, 0.82, 0.92, 1];
    const lower = K.map((k) => T.map((p, i) => { if (k === 1) return p.clone(); const y = lerp(Bt[i][1], p.y, k); return sideHit(i === 0 ? doorX(y) + GF : lerp(Bt[i][0], p.x, k), y, s); }));
    panelGrid(W[s], P, lower, { roll: '0lr', fl: { l: FL, r: FL }, flMat: GM });
    flange(W[s], GM, lower[0], null, 0.032, V(0, 0, -s));
    out['wing' + s] = { main, lower };

    // ---- bumper cover, right and left halves
    const seg = [[0.37, 0.385], [0.37, 0.405], [0.37, 0.43], [0.37, 0.455], [0.37, 0.48], [0.37, 0.50], [0.37, 0.511], [0.37, 0.52], [0.37, 0.5285], [0.384, 0.5368], [0.400, 0.5462], [0.416, 0.5557], [0.432, 0.5651], [0.447, 0.574]];
    const inn = lampInner.slice(1).flatMap((q, i) => { const o = lampInner[i]; return [[lerp(o[0], q[0], 0.5), lerp(o[1], q[1], 0.5)], q]; }), joint = [0.16, 0.33, 0.5, 0.67, 0.84, 1].map((t) => { const z = lerp(0.509, S.zB(1.98) + 0.001, t); return onTop(1.978 + GF, z * s); });
    const Oz = [...seg, ...inn].map(([z, y]) => frontHit(y, z * s)), O = [...Oz, ...joint], g = grilleHalf(0.0005), H2 = g.pts.map(([z, y]) => V(0, y, z));
    const T14 = [0, 0.03, 0.08, 0.14, 0.20, 0.26, 0.32, 0.38, 0.44, 0.50, 0.56, 0.62, 0.68, 0.74, 0.80, 0.86, 0.91, 0.96, 1];
    const lenO = [0]; for (let i = 1; i < O.length; i++) lenO.push(lenO[i - 1] + O[i].distanceTo(O[i - 1])); const fO = lenO.map((l) => l / last(lenO));
    const ruled = (A, B) => T14.map((t) => A.map((a, i) => (t === 1 ? B[i].clone() : frontHit(lerp(a.y, B[i].y, t), lerp(a.z, Math.abs(B[i].z), t) * s))));
    const sideH = spread(H2.slice(g.cb, g.ct + 1), fO), right = ruled(sideH, O);
    const lowO = [0, 0.05, 0.10, 0.15, 0.20, 0.25, 0.295, 0.335, 0.37].map((z) => frontHit(0.385, z * s)), lowH = spread(H2.slice(0, g.cb + 1), lowO.map((p) => Math.abs(p.z) / 0.37)), low = ruled(lowH, lowO);
    const topZ = [0, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30, 0.34, 0.37, 0.395, 0.415, 0.432, 0.4461], topO = [...topZ.map((z) => onTop(bonFrontX(z) + GF, z * s)), last(O)];
    const lt = [0]; for (let i = 1; i < topO.length; i++) lt.push(lt[i - 1] + topO[i].distanceTo(topO[i - 1]));
    const topH = spread(H2.slice(g.ct).reverse(), lt.map((l) => l / last(lt))), top = ruled(topH, topO);
    const fl = { 0: 0.02 };
    panelGrid(pBumpF, P, right, { roll: '0', fl, flMat: GM }); panelGrid(pBumpF, P, low, { roll: '0', fl, flMat: GM }); panelGrid(pBumpF, P, top, { roll: '01', fl: { 0: 0.02, 1: 0.02 }, flMat: GM });
    // side of the cover: rows level with the rub strip and the edge of the shelf under the lamp
    const foot = [...lampFoot.map(([z, y]) => frontHit(y, z * s)), ...lampRear.slice(0, 4).map(([x, y]) => sideHit(x, y, s)), ...[0.25, 0.5, 0.75, 1].map((t) => { const y = lerp(0.6145, yJ, t) - 2 * GF * Math.min(1, t * 4); return sideHit(lerp(1.736, archX(yJ), t), y, s); })];
    const topY = pline(foot.map((p) => [bearingF(p), p.y])), thTop = bearingF(last(foot)), thEnd = (y) => bearingF(sideHit(archX(y) + 0.001, y, s));
    const at385 = [0.40, 0.43, 0.46, 0.49, 0.52, 0.55, 0.58, 0.605, 0.627, 0.642, 0.655, 0.6655, 0.673, 0.6772, 0.690, 0.712].map((z) => bearingF(frontHit(0.385, z * s))), t0 = bearingF(Oz[0]), tE = thEnd(0.385);
    const Wv = [0, ...at385.map((t) => (t - t0) / (tE - t0))]; for (let i = 1, a = last(Wv); i <= 11; i++) Wv.push(lerp(a, 1, i / 11));
    const side = seg.map(([, y0], k) => Wv.map((w) => {
      if (w === 0) return Oz[k].clone();
      const b0 = bearingF(Oz[k]); let y = y0, th = lerp(b0, thEnd(y0), w);
      if (y0 > 0.5285) { const e = lerp(0.5285, yJ - 2 * GF, (y0 - 0.5285) / 0.0455); th = lerp(b0, k === seg.length - 1 ? thTop : thEnd(e), w); y = lerp(0.5285, topY(th), (y0 - 0.5285) / 0.0455); }
      return bumpPt(th, y, s);
    }));
    panelGrid(pBumpF, P, side, { roll: 'r', fl: { r: 0.03 }, flMat: GM, dir: V(0, 0, -s) });
    // band above the lower openings, running round their outer ends to the wheel
    const upper = [...lowO.slice(0, -1), ...side[0]], zu = upper.map((p, i) => (i < lowO.length ? Math.abs(p.z) : Math.abs(p.z)));
    const down = upper.map((p, i) => { const z = zu[i], y = z < 0.6776 ? slotTop(z) : SPLIT_Y; return i < lowO.length ? frontHit(y, z * s) : z < 0.6776 ? frontHit(y, z * s) : bumpPt(i === upper.length - 1 ? thEnd(SPLIT_Y) : bearingF(p) + (thEnd(SPLIT_Y) - tE) * sstep((i - 26) / 9), y, s); });
    const band = [0, 0.35, 0.7, 1].map((t) => upper.map((p, i) => (t === 0 ? p.clone() : t === 1 ? down[i] : proj(p.clone().lerp(down[i], t)))));
    panelGrid(pBumpF, P, band, { roll: '1r', fl: { 1: 0.02, r: 0.03 }, flMat: GM });
    out['bump' + s] = { O, Oz, side, band, foot };
  }
  return out;
}
// ---- small-part builders for the front
// frames along a run of surface points: p on the skin, n outward, b sideways in the skin (towards the left of travel seen from outside, times side)
function onSkinPath(pts, side = 1, closed = false) {
  const n = pts.length;
  return pts.map((p, i) => { const N = nrm(p), a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], c = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], t = c.clone().sub(a).normalize(); return { p, n: N, b: N.clone().cross(t).normalize().multiplyScalar(side) }; });
}
// normals of a free grid, facing the way `ref` points at each vertex
function gridNor(P, ref, closed) {
  const nr = P.length, nc = P[0].length, a = V(), b = V();
  return P.map((r, j) => r.map((p, i) => {
    a.subVectors(r[closed ? (i + 1) % (nc - 1) : Math.min(i + 1, nc - 1)], r[closed ? (i - 1 + nc - 1) % (nc - 1) : Math.max(i - 1, 0)]); b.subVectors(P[Math.min(j + 1, nr - 1)][i], P[Math.max(j - 1, 0)][i]);
    const n = a.clone().cross(b); if (n.lengthSq() < 1e-16) n.copy(ref(j, i)); n.normalize(); return n;
  }));
}
// profile [[across, height], ...] carried along frames from onSkinPath
function ribbon(parent, mat, path, prof, closed = false) {
  const f = closed ? [...path, path[0]] : path, P = prof.map(([a, d]) => f.map((q) => q.p.clone().addScaledVector(q.b, a).addScaledVector(q.n, d)));
  const N = gridNor(P, (j, i) => f[i].n, closed); let s = 0; for (const [j, r] of N.entries()) for (const [i, n] of r.entries()) s += n.dot(f[i].n) * (j > 0 && j < prof.length - 1 ? 1 : 0);
  if (s < 0) for (const r of N) for (const n of r) n.negate();
  return panelGrid(parent, mat, P, { N: () => N });
}
// flat-sided bar from a to b: w across, from d0 to d1 along the outward direction n
function slab(parent, mat, a, b, w, d0, d1, n) {
  const t = b.clone().sub(a).normalize(), s = n.clone().cross(t).normalize().multiplyScalar(w / 2), pos = [], ind = [];
  const c = [a, b].flatMap((q) => [[-1, d0], [1, d0], [1, d1], [-1, d1]].map(([k, d]) => q.clone().addScaledVector(s, k).addScaledVector(n, d)));
  for (const q of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [3, 2, 1, 0], [4, 5, 6, 7]]) { const k = pos.length / 3; for (const i of q) pos.push(c[i].x, c[i].y, c[i].z); ind.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ind); g.computeVertexNormals();
  return addMesh(parent, g, mat);
}

function frontDetails({ grille, pBumpF, HL, P, GM, bright, dark, lamps, beams }) {
  const satin = bright, black = dark, rough = M.texturedBlack;
  // ---- grille: satin frame, black vanes edged in satin, diagonal bar and the iron mark
  const half = grilleHalf(-0.0006).pts, loop = [...half, ...half.slice(1, -1).reverse().map(([z, y]) => [-z, y])], lp = loop.map(([z, y]) => frontHit(y, z)), path = onSkinPath(lp, 1, true);
  if (path[0].b.y < 0) for (const q of path) q.b.negate();     // across the frame, into the opening
  ribbon(grille, satin, path, [[-0.0006, -0.006], [0, 0.0012], [0.0018, 0.0042], [0.005, 0.0056], [0.0092, 0.0048], [0.0118, 0.0016], [0.0128, -0.004], [0.0134, -0.026]], true);
  const inset = grilleHalf(-0.013), topAt = (z) => 0.6785 - 0.055 * z * z - 0.013, botAt = (z) => 0.5365 - 0.075 * z * z + 0.013, sideAt = (y) => lerp(0.3045, 0.337, (y - 0.53) / 0.143) - 0.013;
  const backP = [0, 0.25, 0.5, 0.75, 1].map((t) => [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((u) => { const y = lerp(0.532, 0.676, t), z = u * lerp(0.306, 0.337, t); return frontHit(y, z).add(V(-0.040, 0, 0)); }));
  panelGrid(grille, black, backP, { N: (Q) => Q.map((r) => r.map(() => V(1, 0, 0))) });
  for (let k = -12; k < 12; k++) {
    const z = (k + 0.5) * 0.0275, az = Math.abs(z), clip = az > 0.27 ? (az - 0.27) * 0.55 : 0, yb = botAt(z) + 0.004 + clip * 0.8, yt = topAt(z) - 0.004 - Math.max(0, az - 0.29) * 0.2;
    const q = [0, 0.5, 1].map((t) => { const y = lerp(yb, yt, t), p = frontHit(y, z), n = nrm(p); return { p, n }; });
    const zs = Math.min(0.0082, sideAt(yb) - az);                // half width of a vane, trimmed at the ends of the opening
    if (zs < 0.004) continue;
    const N = q[1].n.clone(); N.y *= 0.4; N.normalize();
    for (let j = 0; j < 2; j++) slab(grille, black, q[j].p, q[j + 1].p, zs * 2, -0.034, -0.0155, N);
    const S1 = N.clone().cross(V(0, 1, 0)).normalize(), rim = (a, b) => slab(grille, satin, a, b, 0.0021, -0.0155, -0.0138, N);
    const at = (j, u) => q[j].p.clone().addScaledVector(S1, u * (zs - 0.001));
    for (const u of [-1, 1]) { rim(at(0, u), at(1, u)); rim(at(1, u), at(2, u)); }
    rim(at(0, -1), at(0, 1)); rim(at(2, -1), at(2, 1));
  }
  const bar = [[0.158, 0.5455], [0.08, 0.5798], [0, 0.6165], [-0.06, 0.6442], [-0.112, 0.6682]].map(([z, y]) => frontHit(y, z));
  ribbon(grille, satin, onSkinPath(bar), [[-0.0068, -0.014], [-0.0068, -0.003], [-0.0050, 0.0002], [0, 0.0020], [0.0050, 0.0002], [0.0068, -0.003], [0.0068, -0.014]]);
  const at0 = frontHit(0.6165, 0), medal = grp(grille, at0.x + 0.002, 0.6165, 0); medal.rotation.z = 0.075;
  rbox(medal, satin, 0.014, 0.0585, 0.0605, 0.009, 0, 0, 0); rbox(medal, black, 0.004, 0.0515, 0.0535, 0.0075, 0.0063, 0, 0);
  torus(medal, satin, 0.0188, 0.0033, 'x', 0.0088, -0.0012, 0, 36, 8);
  slab(medal, satin, V(0.0088, 0.0125, -0.0125), V(0.0088, 0.0225, -0.0225), 0.0046, -0.001, 0.0024, V(1, 0, 0));
  slab(medal, satin, V(0.0088, 0.0238, -0.0135), V(0.0088, 0.0238, -0.0250), 0.0036, -0.001, 0.0026, V(1, 0, 0)); slab(medal, satin, V(0.0088, 0.0125, -0.0238), V(0.0088, 0.0250, -0.0238), 0.0036, -0.001, 0.0026, V(1, 0, 0));
  addMesh(medal, new THREE.PlaneGeometry(0.0525, 0.0135), enamelBar(), 0.0126, -0.0012, 0, 0, Math.PI / 2, 0);

  // ---- lower openings: one wide slot. Black insert, slats in the middle, fog lamps at the ends, body-colour posts set back between them.
  const slotZ = [0, 0.07, 0.14, 0.21, 0.28, 0.34, 0.41, 0.48, 0.55, 0.60, 0.627, 0.645, 0.658, 0.667, 0.6735, 0.677];
  const lineF = (f, zs, dx = 0) => zs.map((z) => frontHit(f(Math.abs(z)), z).add(V(dx, 0, 0)));
  const zsFull = [...slotZ.slice(1).reverse().map((z) => -z), ...slotZ];
  const backTop = lineF(slotTop, zsFull, -0.046), backLow = lineF(slotLow, zsFull, -0.046);
  panelGrid(pBumpF, black, [backLow, backLow.map((p, i) => p.clone().lerp(backTop[i], 0.5)), backTop], { N: (Q) => Q.map((r) => r.map(() => V(1, 0, 0))) });
  flange(pBumpF, black, [...lineF(slotLow, [...zsFull].reverse()), ...lineF(slotTop, zsFull)].concat(lineF(slotLow, [zsFull[zsFull.length - 1]])), null, 0.047, V(-1, 0, 0));
  const slatZ = [-0.33, -0.275, -0.22, -0.165, -0.11, -0.055, 0, 0.055, 0.11, 0.165, 0.22, 0.275, 0.33];
  for (const y of [0.286, 0.309, 0.332, 0.355]) { const p = slatZ.map((z) => frontHit(y, z)); ribbon(pBumpF, rough, onSkinPath(p), [[-0.0028, -0.030], [-0.0032, -0.013], [0, -0.0105], [0.0032, -0.013], [0.0028, -0.030]]); }
  for (const z of [-0.2475, -0.1485, -0.0495, 0.0495, 0.1485, 0.2475]) { const a = frontHit(0.262, z), b = frontHit(0.378, z); slab(pBumpF, rough, a, b, 0.004, -0.032, -0.015, V(1, 0, 0)); }

  for (const s of [1, -1]) {
    // post between the middle and the side opening
    const post = [0, 0.3, 0.65, 1].map((t) => [0, 0.12, 0.5, 0.88, 1].map((u, i) => { const y = lerp(0.256, 0.380, t), z = lerp(lerp(0.306, 0.352, u), lerp(0.325, 0.390, u), t), e = i === 0 || i === 4 ? 0.034 : i === 2 ? 0.020 : 0.0212; return frontHit(y, z * s).add(V(-e, 0, 0)); }));
    panelGrid(pBumpF, P, post, { N: (Q) => { const n = gridNor(Q, () => V(1, 0, 0)); for (const r of n) for (const q of r) if (q.x < 0) q.negate(); return n; } });
    // side insert with the fog lamp
    const cz = [0.40, 0.44, 0.48, 0.52, 0.5575, 0.565, 0.602, 0.639, 0.6465, 0.658, 0.667, 0.6735, 0.677], ry = (z) => { const a = slotLow(z), b = slotTop(z); return [a, Math.max(a, Math.min(b, 0.301)), Math.max(a, Math.min(b, 0.3385)), Math.max(a, Math.min(b, 0.366)), b]; };
    const ins = [0, 1, 2, 3, 4].map((j) => cz.map((z) => frontHit(ry(z)[j], z * s).add(V(-0.011, 0, 0))));
    panelGrid(pBumpF, rough, ins, { skip: (j, i) => (j === 1 || j === 2) && i >= 5 && i < 7 });
    for (const y of [0.287, 0.303, 0.319, 0.335, 0.351, 0.366]) { const p = [0.392, 0.42, 0.45, 0.48, 0.51, 0.538].map((z) => frontHit(y, z * s)); ribbon(pBumpF, rough, onSkinPath(p), [[-0.0030, -0.012], [-0.0022, -0.0065], [0.0010, -0.0055], [0.0030, -0.012]]); }
    const fc = frontHit(0.3335, 0.602 * s), fx = V(1, 0, 0).lerp(nrm(fc), 0.55).normalize(), fog = grp(pBumpF, fc.x, fc.y, fc.z); fog.quaternion.setFromUnitVectors(V(1, 0, 0), fx);
    rbox(fog, black, 0.030, 0.074, 0.086, 0.010, -0.033, 0, 0); rbox(fog, M.satin, 0.005, 0.061, 0.0735, 0.0025, -0.0165, 0, 0);
    lathe(fog, beams.reflector, [[0.030, 0], [0.0285, -0.006], [0.022, -0.017], [0.011, -0.024], [0.0065, -0.024]], 'x', -0.012, 0, 0.008 * s, 28); sph(fog, beams.fog, 0.0085, -0.028, 0, 0.008 * s, 12);
    rbox(fog, beams.lens, 0.006, 0.062, 0.073, 0.0095, -0.0115, 0, 0);
    // painted lip round the lower edge of the opening, and the unpainted section under it
    const lz = [0, 0.08, 0.16, 0.24, 0.32, 0.40, 0.48, 0.55, 0.60, 0.627, 0.645, 0.6585, 0.668, 0.674, 0.677], lipP = [...lz.map((z) => [z, slotLow(z)]), [0.6776, 0.313], [0.6765, 0.329]];
    const lipL = lipP.map(([z, y]) => frontHit(y, z * s)), lf = onSkinPath(lipL, 1); if (lf[0].b.y > 0) for (const q of lf) q.b.negate();
    ribbon(pBumpF, P, lf, [[-0.0015, -0.020], [-0.0012, -0.004], [0.0010, 0.0006], [0.0050, 0.0026], [0.0110, 0.0028], [0.0165, 0.0008], [0.0195, -0.0035], [0.0200, -0.013]]);
    const vz = [0, 0.08, 0.16, 0.24, 0.32, 0.40, 0.48, 0.55, 0.60, 0.627, 0.645, 0.66, 0.672, 0.682, 0.69], yv = (z) => (z < 0.627 ? lerp(0.2505, 0.261, (z / 0.627) ** 2) : z < 0.686 ? 0.322 - Math.sqrt(Math.max(0, 0.061 ** 2 - (z - 0.627) ** 2)) : SPLIT_Y + 0.003);
    const vTop = [...vz.map((z) => frontHit(yv(z), z * s))], b0 = bearingF(last(vTop)), b1 = (y) => bearingF(sideHit(archX(y) + 0.001, y, s));
    for (let i = 1; i <= 9; i++) vTop.push(bumpPt(lerp(b0, b1(SPLIT_Y + 0.003), i / 9), SPLIT_Y + 0.003, s));
    const low = (p, t) => { const c = Math.abs(p.z), yb = lerp(0.204, 0.212, clamp(c / 0.8, 0, 1)), y = lerp(p.y, yb, t), q = V(p.x, y, p.z); q.x -= 0.0035 + 0.030 * t * t; q.z -= s * 0.004 * t; return q; };
    const val = [0, 0.18, 0.4, 0.65, 0.88, 1].map((t) => vTop.map((p) => low(p, t))); val.push(val[5].map((p) => p.clone().add(V(-0.014, -0.006, -s * 0.004))), val[5].map((p) => V(Math.min(2.045, p.x - 0.075), 0.150 + 0.050 * sstep((Math.abs(p.z) - 0.519) / 0.16), p.z * 0.96)));
    panelGrid(pBumpF, rough, val, { fl: { r: 0.06 }, dir: V(0, 0, -s), N: (Q) => { const n = gridNor(Q, () => V(1, 0, 0)); let k = 0; for (const [j, r] of n.entries()) for (const [i, q] of r.entries()) k += q.dot(V(Q[j][i].x - 1.4, 0, Q[j][i].z)); if (k < 0) for (const r of n) for (const q of r) q.negate(); return n; } });

    // ---- body-colour rub strip with bevelled edges; on the right a short piece lifts out over the towing eye
    const strip = (u, v) => { const y = lerp(0.4495, 0.5010, v), zO = lerp(0.770, 0.7985, v), a = bearingF(frontHit(y, 0.3565 * s)), b = bearingF(frontHit(y, zO * s)); return bumpPt(lerp(a, b, u), y, s); };
    const U = [0, 0.006, 0.03, 0.1, 0.17, 0.24, 0.31, 0.38, 0.45, 0.52, 0.59, 0.66, 0.73, 0.80, 0.87, 0.93, 0.972, 0.993, 1], prof = [[0, 0], [0.02, 0.0042], [0.07, 0.0066], [0.17, 0.0074], [0.5, 0.0076], [0.80, 0.0070], [0.915, 0.0058], [0.975, 0.0032], [1, 0]];
    const Ps = prof.map(([v, d]) => U.map((u, i) => { const p = strip(u, v), e = i === 0 || i === U.length - 1 ? 0 : i === 1 || i === U.length - 2 ? 0.62 : 1; return p.addScaledVector(nrm(p), d * e - 0.0004); }));
    panelGrid(pBumpF, P, Ps, { N: (Q) => { const n = gridNor(Q, () => V(1, 0, 0)); for (const [j, r] of n.entries()) for (const [i, q] of r.entries()) if (q.dot(nrm(Q[j][i])) < 0) q.negate(); return n; } });
    const edge = [...U.map((u) => strip(u, 0)), ...[0.33, 0.66].map((v) => strip(1, v)), ...[...U].reverse().map((u) => strip(u, 1)), ...[0.66, 0.33].map((v) => strip(0, v))];
    ribbon(pBumpF, GM, onSkinPath(edge, 1, true), [[-0.0016, 0.0004], [0.0016, 0.0004]], true);
    if (s > 0) for (const z of [0.4795, 0.5275]) { const a = frontHit(0.4505, z), b = frontHit(0.500, z), n = nrm(a.clone().lerp(b, 0.5)); slab(pBumpF, GM, a, b, 0.0016, 0, 0.0080, n); }
  }
}
// ---- headlamp: clear cover on the body surface, dark satin housing behind it, and from the outer end inwards the amber side reflector,
// the direction indicator, the dipped-beam projector and the main-beam reflector with the parking light (factory layout for 2004 to 2007).
function headlamp(A, s, { dark, beams, amber, turn }) {
  const foot = [...lampFoot.map(([z, y]) => frontHit(y, z * s)), ...lampRear.slice(0, 4).map(([x, y]) => sideHit(x, y, s))], rear = lampRear.slice(3).map(([x, y]) => sideHit(x, y, s));
  const inn = lampInner.map(([z, y]) => frontHit(y, z * s)), top = crv((t) => sideHit(lerp(1.978, 1.678, t), LAMP_TOP, s), 16);
  const loop = cat(foot, rear, rev(top), rev(inn)); loop.pop();
  const mid = V(); for (const p of loop) mid.addScaledVector(p, 1 / loop.length);
  const rim = resample([...loop, loop[0]], 84).slice(0, -1), path = onSkinPath(rim, 1, true); { let k = 0; for (const q of path) k += q.b.dot(mid.clone().sub(q.p)); if (k < 0) for (const q of path) q.b.negate(); }
  ribbon(A, dark, path, [[-0.0012, -0.006], [-0.0006, 0.0002], [0.0018, 0.0011], [0.0046, 0.0007], [0.0062, -0.0010], [0.0066, -0.022]], true);
  const g = quad(null, null, foot, rear, top, inn, { gap: [0.0050, 0.0050, 0.0050, 0.0050], res: 0.0095 }), row = (d) => Array.from({ length: g.nv + 1 }, (_, j) => Array.from({ length: g.nu + 1 }, (_, i) => g.P[g.idx(i, j)].clone().addScaledVector(g.N[g.idx(i, j)], d)));
  const few = (n, k) => [...Array(Math.floor(n / k)).keys()].map((i) => i * k).concat(n), J = few(g.nv, 2), I = few(g.nu, 2), full = row(0.0003);
  panelGrid(A, beams.lens, J.map((j) => I.map((i) => full[j][i])), {});
  // optical units: centre just behind the cover, axis between straight ahead and square to the cover
  const unit = (z, y, back, lean) => { const p = frontHit(y, z * s), n = nrm(p), ax = V(1, 0.02, 0).lerp(n, lean).normalize(), c = p.addScaledVector(n, -back), u = grp(A, c.x, c.y, c.z); u.quaternion.setFromUnitVectors(V(1, 0, 0), ax); return { c, ax, u }; };
  const ind = unit(0.7285, 0.655, 0.021, 0.62), low = unit(0.6485, 0.6535, 0.0165, 0.42), high = unit(0.5345, 0.6535, 0.019, 0.30);
  // Housing: a satin skin just behind the cover. A collar follows it round each unit and runs back to the rim, so the openings are clean.
  const local = (q, o) => q.clone().sub(o.c).applyQuaternion(o.u.quaternion.clone().invert());
  const round = (r) => (a) => [r * Math.sin(a), r * Math.cos(a)], square = (k) => (a) => { const g = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.42); return [g(Math.sin(a)) * 0.0450 * k, g(Math.cos(a)) * 0.0425 * k * s]; };
  const units = [[ind, round(0.0470), 0.0470, 0.0016], [low, round(0.0530), 0.0530, 0.0030], [high, square(1.03), 0, 0.0008]], deep = row(-0.0195);
  panelGrid(A, beams.housing, deep, { skip: (j, i) => { const m = full[j][i].clone().lerp(full[j + 1][i + 1], 0.5); return units.some(([o, , r]) => { const q = local(m, o); return r ? Math.hypot(q.y, q.z) < r + 0.0085 : Math.pow(Math.abs(q.y / 0.0464), 4.76) + Math.pow(Math.abs(q.z / 0.0438), 4.76) < 2.29; }); } });
  for (const [n, [o, rimAt, , x0]] of units.entries()) {
    const tier = [0.0004, 0.0008, 0][n];                      // neighbouring collars overlap, so they sit at slightly different depths
    const C = [1.42, 1.2, 1.02].map((k) => Array.from({ length: 41 }, (_, i) => { const [y, z] = rimAt((i / 40) * Math.PI * 2), q = V(-0.004, y * k, z * k).applyQuaternion(o.u.quaternion).add(o.c), p = F(q.x, q.y, q.z) < 0 ? exitHit(q, o.ax, 0.2) || q : q; for (const [w, f] of units) if (w !== o) { const m = local(p, w), [ey, ez] = f(Math.atan2(m.y, m.z)), r = Math.hypot(ey, ez), h = Math.hypot(m.y, m.z); if (h < r * 1.03) { p.addScaledVector(V(0, m.y, m.z).applyQuaternion(w.u.quaternion), (r * 1.03) / h - 1); } } return p.addScaledVector(nrm(p), -0.0159 - tier); }));
    C.push(C[2].map((_, i) => { const [y, z] = rimAt((i / 40) * Math.PI * 2); return V(x0 - 0.002, y, z).applyQuaternion(o.u.quaternion).add(o.c); }));
    panelGrid(A, beams.housing, C.slice(0, 3)); panelGrid(A, beams.housing, C.slice(2), { N: (Q) => { const n = gridNor(Q, () => o.ax, true); for (const [j, r] of n.entries()) for (const [i, q] of r.entries()) if (q.dot(Q[j][i].clone().sub(o.c)) > 0) q.negate(); return n; } });
  }
  // indicator: faceted clear bowl with an amber bulb
  const facet = (p, m, prof, seg) => { const q = lathe(p, m, prof, 'x', 0, 0, 0, seg); q.geometry = q.geometry.toNonIndexed(); q.geometry.computeVertexNormals(); return q; };
  facet(ind.u, beams.reflector, [[0.0475, -0.004], [0.0462, 0.0016], [0.0440, 0.0010], [0.0400, -0.0085], [0.0335, -0.0165], [0.0240, -0.0235], [0.0120, -0.0275], [0.001, -0.0285]], 18);
  const dome = sph(ind.u, turn, 0.0145, -0.017, 0, 0, 16); dome.scale.x = 1.15;
  // projector: black shroud, bright ring, thick glass lens
  lathe(low.u, dark, [[0.0535, -0.030], [0.0535, 0.0030], [0.0515, 0.0046], [0.0495, 0.0030], [0.0490, -0.010]], 'x', 0, 0, 0, 36);
  lathe(low.u, M.chrome, [[0.0492, 0.0030], [0.0478, 0.0040], [0.0452, 0.0022], [0.0400, -0.0070], [0.0372, -0.0100]], 'x', 0, 0, 0, 36);
  lathe(low.u, beams.inner, [[0.0374, -0.0098], [0.0366, -0.0062], [0.0342, -0.0070], [0.0338, -0.014]], 'x', 0, 0, 0, 36);
  const eye = sph(low.u, beams.dipped, 0.0342, -0.0145, 0, 0, 26); eye.scale.x = 0.52;
  // main beam: rounded square bowl, bulb shield and parking bulb
  const ring = (k, x) => Array.from({ length: 29 }, (_, i) => { const a = (i / 28) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), e = lerp(1, 0.42, k), sg = (v) => Math.sign(v) * Math.pow(Math.abs(v), e); return V(x, sg(q) * 0.0450 * k, sg(c) * 0.0425 * k * s); });
  const bowl = [[1.045, -0.006], [1.02, 0.0012], [0.985, 0.0004], [0.93, -0.0105], [0.80, -0.0215], [0.58, -0.0310], [0.30, -0.0365], [0.02, -0.038]].map(([k, x]) => ring(k, x));
  panelGrid(high.u, beams.reflector, bowl, { N: (Q) => { const n = gridNor(Q, () => V(1, 0, 0), true); for (const r of n) for (const q of r) if (q.x < -0.15) q.negate(); return n; } });
  rbox(high.u, M.chrome, 0.004, 0.026, 0.046, 0.0018, -0.0125, -0.013, -0.004 * s, 0.62 * s, 0.30 * s, 0);
  cyl(high.u, beams.bright, 0.0070, 0.0090, 0.018, 'x', -0.026, 0.004, 0, 14); sph(high.u, beams.bright, 0.0070, -0.017, 0.004, 0, 12);
  // amber reflector wrapped round the outer end
  const inX = pline([[0.594, 1.797], [0.606, 1.782], [0.628, 1.762], [0.655, 1.7475], [0.68, 1.741], [0.705, 1.7415], [0.7215, 1.746]]), outX = pline([[0.594, 1.780], [0.603, 1.7615], [0.6145, 1.7455], [0.640, 1.7215], [0.666, 1.7015], [0.691, 1.6815], [0.707, 1.671], [0.7165, 1.6675], [0.7215, 1.670]]);
  const am = [0.596, 0.604, 0.614, 0.628, 0.645, 0.662, 0.680, 0.697, 0.710, 0.7195].map((y) => [0, 0.2, 0.45, 0.72, 0.93, 1].map((t, i) => { const p = sideHit(lerp(outX(y), inX(y), t), y, s); return p.addScaledVector(nrm(p), i === 5 ? -0.0145 : -0.0085); }));
  panelGrid(A, amber, am, {});
}
// ---- windscreen, scuttle, mirrors, front door skin
// point on the outside of the windscreen: u across (-1 to 1), v from the scuttle (0) to the header (1)
function screenPt(u, v) {
  let z = u * 0.7, x = 1; for (let k = 0; k < 4; k++) { const a = Math.abs(z); x = lerp(xbW(a) + 0.004, xhW(a) + 0.004, v); z = u * (screenHalf(x) - 0.004); }
  return x < 0.99 ? onTop(x, z) : V(x, hWs(x, Math.abs(z)), z);
}
const screenHalf = mono([[0.10, 0.592], [0.249, 0.600], [0.341, 0.6135], [0.433, 0.6285], [0.524, 0.6445], [0.616, 0.6615], [0.707, 0.678], [0.80, 0.694], [0.89, 0.7085], [0.930, 0.7145], [1.10, 0.735]]);
function screenNor(p) { if (p.x < 0.99) return nrm(p); const a = Math.abs(p.z), h = 1e-3, gx = (hWs(p.x + h, a) - hWs(p.x - h, a)) / (2 * h), gz = (hWs(p.x, a + h) - hWs(p.x, Math.abs(a - h))) / (2 * h); return V(-gx, 1, -gz * Math.sign(p.z)).normalize(); }
function frontScreen(pWs, cowl, { P, dark }) {
  const Us = crv((t) => lerp(-1, 1, t), 26), Vs = [0, 0.05, 0.12, 0.2, 0.29, 0.38, 0.47, 0.56, 0.65, 0.74, 0.83, 0.92, 1], nor = (Q) => Q.map((r) => r.map(screenNor));
  panelGrid(pWs, M.glass, Vs.map((v) => Us.map((u) => screenPt(u, v))), { N: nor });
  // black print round the edge, wider along the bottom and round the lower corners
  const ringUV = [], n = 25, side = (a, b, f) => { for (let i = 0; i < n - 1; i++) ringUV.push(f(lerp(a, b, i / (n - 1)))); };
  side(-1, 1, (t) => [t, 0]); side(0, 1, (t) => [1, t]); side(1, -1, (t) => [t, 1]); side(1, 0, (t) => [-1, t]); ringUV.push(ringUV[0]);
  const inner = ringUV.map(([u, v]) => { const cu = u * 0.945, cv = lerp(0.112, 0.948, v), ru = 0.115, rv = v < 0.5 ? 0.13 : 0.075, eu = Math.max(Math.abs(cu) - (0.945 - ru), 0) / ru, ev = v < 0.5 ? Math.max(0.112 + rv - cv, 0) / rv : Math.max(cv - (0.948 - rv), 0) / rv, L = Math.hypot(eu, ev), k = L > 1 ? 1 / L : 1; return [Math.sign(cu) * (eu > 0 ? 0.945 - ru + eu * k * ru : Math.abs(cu)), ev > 0 ? (v < 0.5 ? 0.112 + rv - ev * k * rv : 0.948 - rv + ev * k * rv) : cv]; });
  const at = (k) => ringUV.map(([u, v], i) => screenPt(lerp(u, inner[i][0], k), lerp(v, inner[i][1], k)));
  panelGrid(pWs, dark, [at(0), at(0.5), at(1)], { N: nor, off: -0.0035 });
  const mir = [[-0.105, 0.948], [0.105, 0.948], [0.085, 0.865], [-0.085, 0.865]];   // print behind the interior mirror and the rain sensor
  panelGrid(pWs, dark, [[screenPt(mir[3][0], mir[3][1]), screenPt(0, mir[3][1] - 0.004), screenPt(mir[2][0], mir[2][1])], [screenPt(mir[0][0], mir[0][1]), screenPt(0, mir[0][1]), screenPt(mir[1][0], mir[1][1])]], { N: nor, off: -0.0035 });
  // rubber seal along the pillars and the header
  const seal = [...Vs.map((v) => screenPt(-1, v)), ...Us.slice(1).map((u) => screenPt(u, 1)), ...[...Vs].reverse().slice(1).map((v) => screenPt(1, v))];
  ribbon(pWs, dark, onSkinPath(seal), [[-0.0040, -0.002], [-0.0032, 0.0012], [0, 0.0020], [0.0032, 0.0012], [0.0040, -0.002]]);
  // scuttle: moulded black panel from the glass down to a gutter under the back edge of the bonnet
  const zc = [-0.735, -0.712, -0.69, -0.64, -0.58, -0.51, -0.43, -0.34, -0.23, -0.115, 0, 0.115, 0.23, 0.34, 0.43, 0.51, 0.58, 0.64, 0.69, 0.712, 0.735];
  const rows = zc.map((z) => { const a = Math.abs(z), xg = xbW(a) + 0.002, xr = bonRearX(a), yg = hWs(xg, a), yr = hBonnet(xr, a), w = xr - xg; return [[xg - 0.004, yg - 0.004], [xg + 0.008, yg - 0.0045], [xg + 0.014, yg - 0.010], [lerp(xg, xr, 0.45), lerp(yg, yr, 0.45) - 0.019 - 0.05 * w], [xr - 0.012, yr - 0.025], [xr + 0.012, yr - 0.028], [xr + 0.040, yr - 0.052]].map(([x, y]) => V(x, a > 0.7 ? Math.min(y, onTop(x, z).y - 0.009) : y, z)); });
  const Pc = rows[0].map((_, j) => rows.map((r) => r[j])), up = (Q) => { const q = gridNor(Q, () => V(0, 1, 0)); for (const r of q) for (const m of r) if (m.y < 0) m.negate(); return q; };
  panelGrid(cowl, M.trim, Pc, { N: up });
  for (const [a, b] of [[0.27, 0.62], [-0.62, -0.27]]) for (let i = 0; i <= 20; i++) { // air intake slots
    const z = lerp(a, b, i / 20), q = Math.abs(z), xg = xbW(q) + 0.002, xr = bonRearX(q), yg = hWs(xg, q), yr = hBonnet(xr, q), w = xr - xg, p = (t) => V(lerp(xg + 0.014, xr - 0.012, t), lerp(lerp(yg - 0.010, yr - 0.025, t), lerp(yg, yr, 0.45) - 0.019 - 0.05 * w, 1 - Math.abs(2 * t - 0.9)), z);
    slab(cowl, dark, p(0.18), p(0.86), 0.0065, -0.002, 0.0012, V(0.1, 1, 0).normalize());
  }
}
// Door mirror: painted shell over a black lower half and foot. The early car has its side indicator in the outer end of the shell.
function doorMirror(p, s, { P, dark, signal }) {
  const A = V(0.612, 1.0135, 0.790 * s), B = V(0.548, 1.0135, 0.956 * s), L = B.clone().sub(A), ax = L.clone().normalize(), out = V(ax.z * s, 0, -ax.x * s).normalize();  // out: towards the front of the car
  const W01 = [0, 0.012, 0.045, 0.11, 0.21, 0.35, 0.5, 0.65, 0.78, 0.88, 0.95, 0.988, 1], nA = 32;
  const scale = (w) => Math.pow(1 - Math.pow(Math.abs(2 * w - 1), 7), 1 / 3.4);
  const skin = (w, a, k = 1) => { // a: 0 front, 90 up, 180 back
    const c = Math.cos(a * D2R), q = Math.sin(a * D2R), sc = scale(w) * 0.985 + 0.015, H = lerp(0.0635, 0.0600, w) * sc, back = lerp(0.034, 0.026, w), D = c > 0 ? lerp(0.054, 0.037, w) * sc + 0.004 * Math.sin(Math.PI * w) : back * (0.35 + 0.65 * sc), e = c > 0 ? 0.62 : 0.36;
    return A.clone().addScaledVector(L, w).addScaledVector(out, Math.sign(c) * Math.pow(Math.abs(c), e) * D * k).add(V(0, Math.sign(q) * Math.pow(Math.abs(q), e) * H * k + (q < 0 ? 0.004 * w : 0), 0));
  };
  const seg = (a0, a1, n) => crv((t) => lerp(a0, a1, t), n).map((a) => W01.map((w) => skin(w, a))), nor = (Q) => { const q = gridNor(Q, (j, i) => (i < 3 ? ax.clone().negate() : ax)); for (const [j, r] of q.entries()) for (const [i, m] of r.entries()) { const o = Q[j][i].clone().sub(A.clone().addScaledVector(L, clamp(W01[i], 0.08, 0.92))); if (m.dot(o) < 0) m.negate(); } return q; };
  panelGrid(p, P, seg(-27, 128, 17), { N: nor });                                                         // painted cap
  panelGrid(p, dark, seg(128, 333, 20), { N: nor });                                                      // black frame round the glass and the lower half
  const eye = (k) => crv((t) => { const a = t * Math.PI * 2, g = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.5), w = 0.475 + 0.405 * k * g(Math.cos(a)); return A.clone().addScaledVector(L, w).addScaledVector(out, -lerp(0.034, 0.026, w) - 0.0012).add(V(0, 0.0475 * k * g(Math.sin(a)) + 0.002, 0)); }, 32);
  panelGrid(p, M.chrome, [eye(0.0005), eye(1)], { N: (Q) => Q.map((r) => r.map(() => out.clone().negate())) });
  const rep = [-38, -24, -8, 8, 22].map((a) => [0.90, 0.95, 0.985, 1].map((w, i) => skin(w, a, 1.05).addScaledVector(ax, i === 3 ? 0.0035 : i === 2 ? 0.003 : 0.0008).addScaledVector(out, 0.0012)));
  panelGrid(p, signal, rep, { N: nor });                                                                  // side indicator
  // foot: from under the shell back to the triangular base in the corner of the window
  const foot = [V(0.585, 0.963, 0.885 * s), V(0.612, 0.9585, 0.845 * s), V(0.645, 0.9570, 0.808 * s), V(0.672, 0.9585, 0.775 * s), V(0.690, 0.9600, 0.735 * s)];
  const wf = [0.030, 0.036, 0.041, 0.050, 0.058], hf = [0.0135, 0.0165, 0.0185, 0.0205, 0.0215], P2 = Array.from({ length: 15 }, (_, k) => foot.map((c, i) => { const a = (k / 14) * Math.PI * 2, t = foot[Math.min(i + 1, 4)].clone().sub(foot[Math.max(i - 1, 0)]).normalize(), sd = V(-t.z, 0, t.x).normalize(), q = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.55); return c.clone().addScaledVector(sd, q(Math.cos(a)) * wf[i] / 1.6).add(V(0, q(Math.sin(a)) * hf[i], 0)); }));
  panelGrid(p, dark, P2, { N: (Q) => { const m = gridNor(Q, () => V(0, 1, 0)); for (const [j, r] of m.entries()) for (const [i, v] of r.entries()) if (v.dot(Q[j][i].clone().sub(foot[i])) < 0) v.negate(); return m; } });
  const cap = P2.map((r) => r[0]), c0 = foot[0].clone().add(V(-0.004, 0, 0.003 * s)); panelGrid(p, dark, [cap, cap.map((q) => q.clone().lerp(c0, 0.6).add(V(-0.002, 0, 0.002 * s))), cap.map(() => c0.clone())], { N: (Q) => Q.map((r) => r.map(() => V(-0.55, 0, 0.8 * s).normalize())) });
  const sail = pline([[0.944, 0.795], [0.952, 0.789], [0.978, 0.763], [1.018, 0.712], [1.053, 0.661], [1.089, 0.609], [1.112, 0.572]]);     // front edge of the base, along the pillar
  const sg = [0.9425, 0.948, 0.965, 0.99, 1.02, 1.055, 1.085, 1.105, 1.112].map((y) => [0, 0.03, 0.3, 0.65, 0.97, 1].map((t, i) => { const q = sideHit(lerp(0.566, Math.max(0.572, sail(y)), t), y, s); return q.addScaledVector(nrm(q), i === 0 || i === 5 ? -0.004 : 0.0022); }));
  panelGrid(p, dark, sg, { N: (Q) => { const m = gridNor(Q, () => V(0, 0, s)); for (const [j, r] of m.entries()) for (const [i, v] of r.entries()) if (v.dot(nrm(Q[j][i])) < 0) v.negate(); return m; } });
}
// Body-colour pull handle over a dished recess. x0 and x1 are its rear and front ends, y its height; dish = [centre x, centre y, half-length,
// half-height]. The dish is a flat patch whose normals are turned, so the door needs no hole. The same sections serve front and rear doors.
function doorHandle(parent, mat, s, { x0, x1, y, dish, lock }) {
  const at = (x, yy) => sideHit(x, yy, s), len = x1 - x0, [cx, cy, rx, ry] = dish, rings = [0, 0.3, 0.55, 0.70, 0.80, 0.88, 0.94, 1], Nd = [];
  const Pd = rings.map((k) => { const nr = [], r = crv((t) => { const a = t * Math.PI * 2, p = at(cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)), n = nrm(p), q = k * k * k * (1 - Math.max(0, (k - 0.88) / 0.12) ** 2) * 1.15; nr.push(n.clone().add(V(-Math.cos(a) * q, -Math.sin(a) * q, 0)).normalize()); return p.addScaledVector(n, 0.0009); }, 52); Nd.push(nr); return r; });
  panelGrid(parent, mat, Pd, { N: () => Nd });
  const f = [0, 0.0094, 0.0609, 0.2178, 0.2272, 0.2365, 0.3888, 0.5995, 0.8103, 0.9274, 0.9836, 1], lift = [0.006, 0.012, 0.021, 0.027, 0.0245, 0.027, 0.0305, 0.0325, 0.0315, 0.027, 0.020, 0.010], hh = [0.0135, 0.0172, 0.0188, 0.0186, 0.0180, 0.0186, 0.0180, 0.0165, 0.0150, 0.0138, 0.0122, 0.0080], tk = [0.006, 0.010, 0.0125, 0.013, 0.0115, 0.013, 0.0125, 0.012, 0.012, 0.012, 0.011, 0.007];
  const n = 14, pw = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.72), mid = f.map((t, i) => { const x = x0 + t * len; return V(x, y + t * len * 0.004, at(x, y).z + s * lift[i]); });
  const bar = f.map((_, i) => crv((t) => { const a = t * Math.PI * 2; return mid[i].clone().add(V(0, hh[i] * pw(Math.sin(a)), s * tk[i] * pw(Math.cos(a)))); }, n)), ctr = [mid[0], ...mid, last(mid)];
  bar.unshift(bar[0].map(() => mid[0].clone())); bar.push(last(bar).map(() => last(mid).clone()));
  panelGrid(parent, mat, bar, { N: (Q) => { const m = gridNor(Q, (j) => V(j === 0 ? -1 : j === Q.length - 1 ? 1 : 0, 0, s * 0.3), true); for (const [j, r] of m.entries()) for (const [i, v] of r.entries()) { const o = Q[j][i].clone().sub(ctr[j]); if (o.lengthSq() < 1e-12) v.set(j === 0 ? -1 : 1, 0, s * 0.3).normalize(); else if (v.dot(o) < 0) v.negate(); } return m; } });
  for (const [t, w] of [[0.131, 0.036], [0.923, 0.022]]) { const x = x0 + t * len, p = at(x, y); rbox(parent, mat, w, 0.024, 0.034, 0.006, x, y, p.z + s * 0.010); }  // feet into the door
  if (lock) { const x = x0 + 0.115 * len, z = mid[2].z + s * 0.0128; cyl(parent, M.satin, 0.0072, 0.0072, 0.002, 'z', x, y, z, 18); box(parent, M.trim, 0.0016, 0.0075, 0.0022, x, y, z + s * 0.0002); }
}
// Painted skin of a front door. Rows follow the shoulder crease, so its highlight runs in one clean line.
function frontDoorSkin(parent, P, GM, s, rearX) {
  const D0 = [0.36, 0.30, 0.24, 0.185, 0.14, 0.105, 0.078, 0.060, 0.046, 0.036, 0.027, 0.019, 0.011, 0.003, -0.006, -0.016, -0.027, -0.038], U = [0, 0.03, 0.07, 0.13, 0.20, 0.28, 0.36, 0.44, 0.52, 0.60, 0.68, 0.76, 0.84, 0.91, 0.97, 1];
  const yAt = (x, j) => { const yc = S.yc(x), n = D0.length; if (j < 4) return lerp(0.2925, yc - D0[0], j / 4); if (j === 4 + n) return S.belt(x) - 0.0004; return yc - D0[j - 4]; };
  const rows = Array.from({ length: 5 + D0.length }, (_, j) => U.map((u) => { let x = lerp(-0.24, 0.84, u), y = 0; for (let k = 0; k < 4; k++) { y = yAt(x, j); x = lerp(rearX(y) + GF, doorX(y) - GF, u); } return sideHit(x, y, s); }));
  const deep = (p) => Math.max(0.01, Math.abs(p.z) - 0.745);
  return panelGrid(parent, P, rows, { roll: '0lr', fl: { 0: deep, l: deep, r: deep, 1: deep }, dir: V(0, 0, -s), flMat: GM });
}
// FRONT-END
// ============================================================== build
// Door furniture is mounted in the local frame of each moving door.
// The manual RHD reference shows a silver pull, two lock buttons and a
// narrow inlay along the armrest. The rear fittings are reconstructed.
function speakerMaterial(){
  const map=canvasTex(512,512,(g,w,h)=>{
    g.fillStyle='#303032';g.fillRect(0,0,w,h);
    for(let j=0;j<56;j++)for(let i=0;i<48;i++){
      const x=(i+(j%2)*.5)*w/48,y=j*h/56;
      g.fillStyle='#47484a';g.beginPath();g.arc(x,y+.8,4,0,Math.PI*2);g.fill();
      g.fillStyle='#090a0b';g.beginPath();g.arc(x,y,3.8,0,Math.PI*2);g.fill();
    }
  });
  return new THREE.MeshStandardMaterial({map,roughness:.72});
}
function doorFurniture(card,anchor,front,s,dark,grille){
  const w=front?1.04:.596, driver=front&&s>0;
  const panel=grp(card,anchor,0,0);
  rbox(panel,M.dash,w,.652,front?.034:.06,front?.015:.025,0,.631,(front?.757:.77)*s);
  rbox(panel,M.leather,w-.045,.252,.04,.019,0,.786,.732*s);
  rbox(panel,M.dash,front?.955:w-.038,.075,front?.045:.069,front?.021:.023,front?-.024:0,.931,(front?.732:.744)*s);
  rbox(panel,dark,w-.072,.004,.008,.002,0,.903,.711*s);

  // Soft top rail, curved armrest, contrasting strip and recessed grab.
  const span=w*.39, end=front?.171:.164;
  const path=sp3([[-span,.653,.745],[-span*.88,.653,.712],[-span*.55,.657,.702],
    [0,.655,.702],[end,.655,.702],[end+.022,.651,.710],[end+.045,.646,.737]]
    .map(([x,y,z])=>V(x,y,z*s)),.012);
  sweep(panel,M.leather,path,ellProf(.113,.068,20),V(0,1,0),true,true);
  rbox(panel,M.aluTrim,end+span*.58,.022,.077,.01,(end-span*.58)/2,.68,.688*s);
  rbox(panel,dark,front?.164:.102,.012,.044,.006,front?-.100:-.057,.689,.687*s);
  rbox(panel,M.trim,front?.153:.094,.008,.035,.004,front?-.100:-.057,.694,.687*s);

  const sx=front?.081:.103;
  rbox(panel,dark,front?.175:.081,.012,.061,.006,sx,.691,.687*s);
  for(const z of driver?[.674,.7]:[.687]){
    for(const x of driver?[.038,.085]:[sx]){
      rbox(panel,M.plasticGrey,.04,.01,.021,.003,x,.699,z*s,0,0,-.08);
      rbox(panel,M.trim,.032,.008,.020,.002,x,.702,z*s,0,0,.13);
      box(panel,M.satin,.003,.001,.012,x+.009,.7075,z*s);
    }
  }
  if(driver){
    cyl(panel,M.plasticGrey,.018,.018,.006,'y',.14,.699,.687,26);
    cyl(panel,M.trim,.015,.015,.007,'y',.14,.703,.687,26);
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2;
      box(panel,M.satin,.003,.001,.003,.14+.011*Math.cos(a),.707,.687+.011*Math.sin(a));
    }
  }

  // Trapezoidal release lever, let into a dark surround.
  const latch=grp(panel,front?.101:.104,.827,0);
  const recess=[[-.111,-.04],[.084,-.04],[.084,.043],[-.062,.043],[-.085,.028]];
  extrude(latch,M.trim,shape(recess),.018,'z',0,0,.707*s,.005);
  extrude(latch,dark,shape(recess.map(([x,y])=>[x*.94,y*.87])),.01,'z',0,0,.698*s,.003);
  const handle=[[-.093,-.028],[.023,-.028],[.023,-.006],[-.05,-.006],[-.068,.013]];
  extrude(latch,M.satin,shape(handle),.02,'z',0,0,.684*s,.003);
  if(front)for(const y of [-.016,.016]){
    rbox(latch,M.plasticGrey,.032,.028,.012,.004,.056,y,.688*s);
    box(latch,M.satin,.011,.008,.001,.056,y-.003,.681*s);
    tube(latch,M.satin,[[.052,y,.681*s],[.052,y+.006,.681*s],
      [.056,y+.009,.681*s],[.06,y+(y>0?0:.006),.681*s]],.001,8,5);
  }
  const pocket=front?.437:.292,x=front?-.104:-.092;
  rbox(panel,M.dash,pocket,.126,.083,.024,x,.413,.713*s);
  rbox(panel,dark,pocket-.043,.009,.045,.004,x,.476,.705*s);
  const speakerX=front?.267:.167, radius=front?.087:.074;
  cyl(panel,M.trim,radius+.007,radius+.007,.028,'z',speakerX,.475,.732*s,48);
  cyl(panel,grille,radius,radius,.006,'z',speakerX,.475,.717*s,48);
  torus(panel,M.plasticGrey,radius+.001,.0022,'z',speakerX,.475,.714*s,48,6);
}

export function buildBody(ctx) {
  const speakerGrille=speakerMaterial();
  const root = ctx.root;
  const T0 = performance.now();
  const P = M.paint, GM = M.paintInner;
  const black = M.trimGloss.clone(); black.side = THREE.DoubleSide;
  const glassRear = M.glass.clone(); glassRear.color = new THREE.Color(0x0a1012); glassRear.opacity = 0.595;
  const pf = { gap: [G, G, G, G], fl: [FLD, FLD, FLD, FLD], flMat: GM };
  const sideName = (s) => (s > 0 ? 'right' : 'left');
  const sk = (s) => (s > 0 ? 'r' : 'l');

  // ---------------------------------------------------------------- parts and pivots
  const pBon = part('b_bonnet', 'Bonnet', 'body', 'Steel bonnet with an inner stiffening panel, hinged at the back next to the scuttle. The two raised creases on top line up with the sides of the grille.', root, { explode: V(0.3, 0.7, 0) });
  const bon = pivot(pBon, 0.958, 0.905, 0);
  const pBumpF = part('b_bumper_f', 'Front bumper', 'body', 'Painted plastic bumper cover over an impact beam and foam absorber. It carries the lower air intake, the fog lamps and the front number plate.', root, { explode: V(0.6, -0.05, 0) });
  const pBumpR = part('b_bumper_r', 'Rear bumper', 'body', 'Painted plastic cover over the rear impact beam, with an unpainted black lower section that shrugs off stone chips and parking knocks. A grey rub strip protects the loading edge. Four parking sensors look out through it below the strip.', root, { explode: V(-0.6, -0.05, 0) });
  const pRoof = part('b_roof', 'Roof panel', 'body', 'Steel roof panel welded to the body sides. The black channels along each edge hide the joints and carry the roof rail mountings.', root, { explode: V(0, 0.7, 0) });
  const pWs = part('b_windscreen', 'Windscreen', 'body', 'Laminated glass bonded into the body, so it also adds a lot of stiffness to the shell. The black band round the edge protects the adhesive from sunlight and hides it.', root, { explode: V(0.45, 0.5, 0), specs: [['Glass', 'Laminated']] });
  const pTg = part('b_tailgate', 'Tailgate', 'body', 'Steel tailgate hinged at the roof and lifted by two gas struts. It carries the rear window, the wiper, the number plate and the roof spoiler.', root, { explode: V(-0.7, 0.3, 0) });
  const tg = pivot(pTg, JOINT + .010, 1.350, 0);
  const W = {}, D = {}, SD = {}, QG = {}, HL = {}, TL = {};
  for (const s of [1, -1]) {
    const nm = sideName(s), k = sk(s);
    W[s] = part('b_wing_' + k, 'Front wing, ' + nm, 'body', 'Bolt-on steel front wing. It can be replaced without cutting, which keeps minor front-end repairs simple.', root, { explode: V(0.15, 0.1, s * 0.5) });
    SD[s] = part('b_side_' + k, 'Body side, ' + nm, 'body', 'The body side frame: A-pillar, roof rail, sill and rear quarter in one structure welded to the floor and roof. It carries the door hinges and locks and forms the door openings.', root, { explode: V(0, 0, s * 0.35) });
    QG[s] = part('b_qglass_' + k, 'Rear quarter window, ' + nm, 'body', 'Fixed side window behind the rear door, bonded into the body side. Its lower edge kicks up at the back in line with the rising waistline.', root, { explode: V(-0.1, 0.15, s * 0.55) });
    HL[s] = part('b_headlamp_' + k, 'Headlamp, ' + nm, 'body', 'Swept-back headlamp unit with a clear polycarbonate lens. A projector lens gives the dipped beam, a reflector gives main beam, and the indicator sits in the outer corner.', root, { explode: V(0.45, 0.1, s * 0.25) });
    TL[s] = part('b_taillamp_' + k, 'Tail lamp, ' + nm, 'body', 'Tall rear lamp unit on the body corner beside the tailgate. It holds the tail and brake light, indicator and reversing light' + (s > 0 ? ', plus the rear fog lamp on this side.' : ', plus a reflector.'), root, { explode: V(-0.45, 0.05, s * 0.3) });
    for (const fr of ['f', 'r']) {
      const id = 'b_door_' + fr + k;
      const front = fr === 'f';
      const pp = part(id, (front ? 'Front' : 'Rear') + ' door, ' + nm, 'body', front
        ? 'Steel front door with a side impact beam inside. It holds the window regulator, lock, speaker and door mirror' + (s > 0 ? ', and on this car it is the driver\'s door.' : '.')
        : 'Steel rear door with a side impact beam inside, window regulator and child lock.', root, { explode: V(front ? 0.05 : -0.1, 0, s * 0.65) });
      D[fr + s] = { part: pp, ...pivot(pp, front ? 0.852 : B_POST - .012, 0.6, s * 0.842) };
    }
  }

  // ---------------------------------------------------------------- front panels
  const FC = {};
  for (const s of [1, -1]) {
    const C = (FC[s] = {});
    C.doorF = crv((t) => { const y = lerp(0.29, 0.9212, t); return sideHit(doorX(y), y, s); }, 48);
    C.DF0 = C.doorF[0]; C.DF1 = last(C.doorF);
  }
  const front = frontPanels({ W, bon, pBumpF, HL, P, GM });

  // ---------------------------------------------------------------- glasshouse curves
  const GC = {};
  for (const s of [1, -1]) {
    const g = (GC[s] = {});
    const {w,a} = frontPillarEdges(s);
    g.WSE = w; g.WB = w[0]; g.WT = last(w);
    g.AFE = a; g.AB = a[0]; g.AT = last(a);
    const zt = Math.abs(g.WT.z);
    g.chOut = ends(TV([[g.WT.x - 0.004, zt], [-0.08, 0.569], ...[-.35, -.6, -.8, -1.0, -1.2, -1.4, -1.6, JOINT + .003].map((x) => [x, ditchZ(x)])], s), g.WT, null);
    const zi = zt - 0.027;
    g.chIn = TV([[xhW(zi), zi], [-0.08, 0.546], ...[-.35, -.6, -.8, -1.0, -1.2, -1.4, -1.6, JOINT + .003].map((x) => [x, ditchZ(x) - .023])], s);
    g.CF = g.chIn[0];
    g.frontEdge = ends(g.AFE, FC[s].DF1, null); // door frame front edge, belt to roof line
  }

  // ================================================================ REAR HALF (X < -0.2)
  const satinBlack = M.trim.clone(); satinBlack.color.setHex(0x101113); satinBlack.roughness = .46;   // window surrounds, rails
  const inward = (s) => V(0, 0, -s), zReturn = (p) => Math.max(.01, Math.abs(p.z) - .745);
  // rows by depth below the belt, closest together where the shoulder rolls over
  const DEPTHS = [.2755, .258, .241, .205, .17, .14, .11, .09, .075, .067, .061, .055, .049, .043, .037, .031, .024, .016, .008, 0];
  const flapHole = {};
  function rearDoorPanel(s) {
    const g = D['r' + s].g, U = [0, .03, .07, .12, .18, .26, .36, .47, .58, .69, .8, .9, .97, 1];
    const rows = [.692, .66, .60, .52, .43, .345, .29, ...DEPTHS];
    const P2 = rows.map((d) => U.map((u) => {
      let x = lerp(-1.1, B_BELT, u), y = 0;
      for (let k = 0; k < 3; k++) { const b = S.belt(x); y = d > .2755 ? lerp(b - .2755, .2925, (d - .2755) / .4165) : b - d; x = lerp(DOOR_C(y) + G, DOOR_B(y) - G, u); }
      return sideP(x, y, s);
    }));
    return sheet(g, P, P2, { fl: { B: zReturn, L: zReturn, R: zReturn, T: .02 }, dir: inward(s), flMat: GM });
  }
  // painted body side behind the rear door: haunch, wheel arch, D-pillar and the band over the windows
  function rearSidePanel(s) {
    const top = [-1.161, -1.20, -1.25, -1.31, -1.37, -1.43, -1.487, -1.535, -1.585, -1.635, -1.686, -1.748, -1.80, -1.85, -1.867, -1.8835, -1.8995, -1.93, -1.96, -1.985, -2.005, -2.022, -2.0375];
    const a0 = top.indexOf(-1.487), a1 = top.indexOf(-1.748), b0 = DEPTHS.indexOf(.241), b1 = DEPTHS.indexOf(.037);
    const grid2 = DEPTHS.map((d) => top.map((x0) => {
      let x = x0, y = 0;
      for (let k = 0; k < 3; k++) {
        y = S.belt(x) + QCORNER(x) * Math.max(0, 1 - d / .05) ** 2 - d;
        x = x0 >= -1.487 ? x0 + (x0 + 1.487) / .326 * (DOOR_C(y) - G + 1.161) : x0 <= -1.748 ? x0 + (-1.748 - x0) / .2895 * (LAMP_OUT(y) + G + 2.0375) : x0;
      }
      return [x, y];
    }));
    const Pu = grid2.map((r) => r.map(([x, y]) => sideP(x, y, s)));
    sheet(SD[s], P, Pu, { skip: s > 0 ? (i, j) => i >= a0 && i < a1 && j >= b0 && j < b1 : null, fl: { L: zReturn, R: FLD, T: .02 }, dir: inward(s), flMat: GM });
    if (s > 0) { // ring of skin round the fuel flap
      const box = [];
      for (let i = a0; i < a1; i++) box.push([i, b0]); for (let j = b0; j < b1; j++) box.push([a1, j]);
      for (let i = a1; i > a0; i--) box.push([i, b1]); for (let j = b1; j > b0; j--) box.push([a0, j]); box.push([a0, b0]);
      const cx = -1.6175, cy = .842, w = .0995, h = .069, r = .034;
      const hole = box.map(([i, j]) => { // where the ray from the centre crosses the rounded square
        const [bx, by] = grid2[j][i], dx = bx - cx, dy = by - cy, L = Math.hypot(dx, dy);
        const t = solve0((q) => { const px = Math.abs(dx / L * q), py = Math.abs(dy / L * q), ex = Math.max(px - w + r, 0), ey = Math.max(py - h + r, 0); return Math.hypot(ex, ey) + Math.min(Math.max(px - w, py - h) + r, 0) - r; }, .01, L + .01);
        return [cx + dx / L * t, cy + dy / L * t];
      });
      const ringP = [0, .4, .75, .93, 1].map((k) => box.map(([i, j], n) => (k === 0 ? Pu[j][i].clone() : sideP(lerp(grid2[j][i][0], hole[n][0], k), lerp(grid2[j][i][1], hole[n][1], k), s))));
      sheet(SD[s], P, ringP, { fl: { T: .03 }, dir: inward(s), flMat: GM });
      flapHole.edge = hole; flapHole.c = [cx, cy];
    }
    // round the wheel: arch lip out to the door edge, the row above, and the bumper seam
    const doorY = [.2925, .32, .35, .385, .42, .46, .50, .54, .575, .61, .645, .675];
    const outer = [...doorY.map((y) => [DOOR_C(y) - G, y]), ...grid2[0]], nA = doorY.length, nT = outer.length - 1;
    const seam = [...SEAM].reverse().concat([[LAMP_OUT(.7055) + G, .7055]]).map(([x, y], i, a) => (i < a.length - 1 ? [x + (y > .6 ? G : 0), y + (y > .6 ? 0 : G)] : [x, y]));
    const ang = ([x, y]) => Math.atan2(y - RARCH.y, x - RARCH.x) / D2R, aMid = ang(outer[nA]), aEnd = ang(outer[nT]);
    const inner = outer.map((q, i) => { const a = ang(q), phi = a < aMid ? a : lerp(aMid, 135.7, (a - aMid) / (aEnd - aMid)); return i === nT ? seam[0] : phi < 0 ? [RARCH.x + RARCH.r, q[1]] : rarch(phi); });
    const K = [0, .035, .08, .14, .21, .29, .38, .48, .59, .7, .8, .9, 1];
    const Pa = K.map((k) => outer.map((q, i) => {
      if (k === 1 && i >= nA) return Pu[0][i - nA].clone();
      const w = sstep((i - nT + 9) / 9), sp = along(seam, k), st = [lerp(inner[nT][0], outer[nT][0], k), lerp(inner[nT][1], outer[nT][1], k)];
      return sideP(lerp(inner[i][0], q[0], k) + w * (sp[0] - st[0]), lerp(inner[i][1], q[1], k) + w * (sp[1] - st[1]), s);
    }));
    const arch = sheet(SD[s], P, Pa, { fl: { B: .045, L: .03, R: FLD }, dir: inward(s), flMat: GM });
    flange(SD[s], GM, arch.E.T[0].slice(0, nA + 1), null, zReturn, inward(s));
    // rubber seal behind the rear door's back edge
    const lip = crv((t) => { const y = lerp(.30, .972, t), p = sideP(DOOR_C(y) - .004, y, s); return p.addScaledVector(nrm(p), -.022); }, 26);
    sweep(SD[s], satinBlack, lip, ellProf(.012, .024, 6), V(1, 0, 0), true, true);
    // D-pillar and roof edge
    const q0 = quarterOutline(0), W2 = [...q0.R, ...[...q0.T].reverse().slice(1)];
    for (let i = 1; i <= 14; i++) { const x = lerp(C_TOP, B_TOP, i / 14); W2.push([x, DLO(x) + G]); }
    const nR = q0.R.length, L = [0]; for (let i = 1; i < nR; i++) L.push(L[i - 1] + Math.hypot(q0.R[i][0] - q0.R[i - 1][0], q0.R[i][1] - q0.R[i - 1][1]));
    const Wp = W2.map(([x, y]) => sideP(x, y, s)), Op = W2.map(([x], i) => {
      if (i < nR) { const y = lerp(grid2[DEPTHS.length - 1][top.length - 1][1], 1.328, L[i] / L[nR - 1]); return sideP(LAMP_OUT(y) + G, y, s); }
      const x1 = x - .056 * sstep((-x - 1.2) / .54); return roofP(x1, s * ditchZ(x1));
    });
    const Pd = [0, 1, 2, 3, 4, 5, 6].map((k) => Wp.map((w, i) => (k === 0 ? w : k === 6 ? Op[i] : proj(w.clone().lerp(Op[i], k / 6)))));
    sheet(SD[s], P, Pd, { fl: { B: FLD }, dir: inward(s), flMat: GM });
    flange(SD[s], GM, Op.slice(0, nR + 1), null, FLD, V(.6, -.4, -s * .7).normalize());
  }
  const rearGlassEdges = {};
  function rearWindows(s) {
    const rd = D['r' + s].g, up = (a, b, fx) => crv((t) => { const y = lerp(a, b, t); return sideP(fx(y), y, s); }, 20);
    const yb = S.belt(B_BELT), yc = S.belt(C_BELT);
    const rhb = SV(beltPts(-.372, -1.004, .008), s, true), rhl = SV([[-.372, S.belt(-.372) + .008], [-.417, DLO(-.417) - .024]], s, true);
    const rhr = SV([[-1.004, S.belt(-1.004) + .008], [-1.012, 1.09], [-1.022, 1.175], [-1.005, 1.235], [-.952, DLO(-.952) - .024]], s), rht = SV(dloPts(-.417, -.952, -.024), s, true);
    framed(rd, black, SV(beltPts(B_BELT, C_BELT), s, true), up(yc, DLO(C_TOP), C_UP), SV(dloPts(B_TOP, C_TOP), s, true), up(yb, DLO(B_TOP), B_UP), rhb, rhr, rht, rhl,
      { gap: [0, G, G, G], fl: [0, .03, .03, .03], flMat: black, tag: 'rframe', res: .03 }, { fl: .012, flMat: black });
    rearGlassEdges[s] = [rhb, rhr, rht, rhl];
    // quarter window: one pane inside a moulded surround of even width
    const q = quarterOutline(.008), side = (c) => c.map(([x, y]) => sideP(x, y, s));
    quad(QG[s], glassRear, side(q.B), side(q.R), side(q.T), side(q.F), { off: -.004, res: .04, tag: 'qglass' });
    const c = quarterOutline(.0095), ringPath = resample(side([...c.B, ...c.R.slice(1), ...[...c.T].reverse().slice(1), c.B[0]]), 118);
    sweep(QG[s], satinBlack, ringPath, [[-.0095, -.007], [-.0095, .0012], [-.0072, .003], [.0072, .003], [.0095, .0012], [.0095, -.007]], (p) => nrm(p));
  }
  // ---- tailgate: painted lower panel with the pressed-in plate recess, full-width glass, painted top edge
  const recess = (y, z) => { // depth of the plate recess: deepest under the handle moulding, sides and foot run out softly
    if (y > .888) return 0;   // the handle moulding covers the top edge
    const a = Math.abs(z), side = 1 - step5((a - .285) / .062);
    return side * (y > .72 ? lerp(.034, .050, clamp((y - .72) / .14, 0, 1)) : .034 * step5((y - .676) / .044));
  };
  const tgPoint = (y, z) => { const p = tailP(y, z); const d = recess(y, z); return d ? p.addScaledVector(nrm(p), -d) : p; };
  const tgNormal = (y, z) => { const h = .0015, a = tgPoint(y, z + h).sub(tgPoint(y, z - h)), b = tgPoint(y + h, z).sub(tgPoint(y - h, z)), n = a.cross(b).normalize(); return n.x > 0 ? n.negate() : n; };
  function tailgatePanels() {
    const Ys = [.5715, .5722, .5745, .579, .586, .596, .609, .624, .64, .66, .672, .678, .685, .693, .702, .711, .72, .745, .775, .805, .835, .865, .8875, .8885, .915, 0];
    const U = [-1, -.975, -.94, -.88, -.80, -.72, -.66, -.635, -.61, -.58, -.55, -.52, -.45, -.33, -.17, 0]; for (let i = U.length - 2; i >= 0; i--) U.push(-U[i]);
    const yz = Ys.map((y) => U.map((u) => { const z = u * (tgHalf(y || .951) - G); return [y || SEAM_Y(z) - .002, z]; }));
    const low = sheet(tg.g, P, yz.map((r) => r.map(([y, z]) => tgPoint(y, z))), { N: yz.map((r) => r.map(([y, z]) => (recess(y, z) || recess(y + .003, z) ? tgNormal(y, z) : nrm(tailP(y, z))))), fl: { B: .02, L: .02, R: .02, T: .012 }, flMat: GM });
    // trim panel inside the lower half
    const inner = [[.60, .035], [.64, .06], [.72, .085], [.86, .085], [.93, .055]].map(([y, d]) => [-1, -.9, -.5, 0, .5, .9, 1].map((u) => { const z = u * (tgHalf(Math.max(y, .66)) - .03), p = tailP(y, z); return p.addScaledVector(nrm(p), -d); }));
    sheet(tg.g, M.dash, inner, { N: gridN(inner, V(1, 0, 0)) });
    // painted edge above the glass, up to the roof joint; its lower lip stands proud of the glass
    const uz = crv((t) => lerp(-1, 1, t), 40), yTop = 1.334;
    const lipB = uz.map((u) => { const z = u * .4985; return proj(V(-1.92, glassTop(z) + .0025, z)); }), lipT = uz.map((u) => roofP(JOINT - G, u * .505));
    const strip = [0, .12, .3, .5, .75, 1].map((k) => lipB.map((p, i) => (k === 0 ? p : k === 1 ? lipT[i] : proj(p.clone().lerp(lipT[i], k)))));
    sheet(spoiler, P, strip, { off: (p, i, j) => [.007, .0065, .004, .0015, 0, 0][j], fl: { B: .016, T: .02 }, flMat: GM });
    // closing panel under the painted edge, lapping behind the top of the glass
    const back = [-.016, .010, .035, .060].map((d, j) => uz.map((u, i) => { const q = j === 0 ? V(-1.94, glassTop(u * .49) - .014, u * .49) : lipB[i].clone().lerp(lipT[i], [0, .1, .5, .97][j]); const p = proj(q); return p.addScaledVector(nrm(p), -.013); }));
    sheet(spoiler, satinBlack, back, { N: gridN(back, V(.5, -1, 0)) });
    // weather seal round the opening, on the body
    const seal = []; for (const y of [.62, .66, .70, .78, .86, .92, .96, 1.0, 1.05, 1.10, 1.15, 1.20, 1.25, 1.29, 1.31]) seal.push(tailP(y, tgHalf(y) + .003));
    seal.forEach((p) => p.addScaledVector(nrm(p), -.019)); const over = crv((t) => roofP(JOINT - .012, lerp(.50, -.50, t)), 16).map((p) => p.add(V(0, -.020, 0)));
    const loopS = cat(seal, over, [...seal].reverse().map((p) => V(p.x, p.y, -p.z))); sweep(SD[1], satinBlack, resample(loopS, 80), ellProf(.017, .019, 7), V(1, .3, 0));
    return low;
  }
  function tailgateGlass(parent) {
    const V1 = crv((t) => t, 18), U = crv((t) => lerp(-1, 1, t), 36);
    const yz = V1.map((v) => U.map((u) => { let z = u * .55, y = 0; for (let k = 0; k < 3; k++) { y = lerp(SEAM_Y(z) + .002, glassTop(z) - .001, v); z = u * (LAMP_IN(y) - .0035); } return [y, z]; }));
    // print and heater lines are one picture over the whole pane: opaque black round the edge, clear in the middle
    const y0 = .945, y1 = 1.34, px = 1536, py = 768, X = (z) => (.5 + z / 1.14) * px, Yp = (y) => (1 - (y - y0) / (y1 - y0)) * py;
    const map = canvasTex(px, py, (g) => {
      g.clearRect(0, 0, px, py); g.fillStyle = 'rgba(14,20,23,.60)'; g.fillRect(0, 0, px, py);
      g.strokeStyle = 'rgba(96,62,44,.75)'; g.lineWidth = 1.6;
      for (let i = 0; i < 13; i++) { const y = 1.03 + i * .0195; g.beginPath(); g.moveTo(X(-.47), Yp(y)); g.quadraticCurveTo(X(0), Yp(y + .004), X(.47), Yp(y)); g.stroke(); }
      const clear = new Path2D();   // inner edge of the print, with the hump over the wiper spindle
      const c = [[-.418, .987], [-.30, .985], [-.195, .989], [-.12, 1.010], [-.05, 1.023], [.03, 1.026], [.10, 1.019], [.17, 1.0], [.24, .987], [.32, .985], [.44, .988], [.466, 1.0], [.474, 1.03], [.474, 1.10], [.462, 1.18], [.438, 1.254], [.42, 1.266], [.32, 1.2745], [.23, 1.2775], [.19, 1.279], [-.19, 1.279], [-.23, 1.2795], [-.30, 1.278], [-.392, 1.2715], [-.41, 1.262], [-.432, 1.20], [-.452, 1.12], [-.458, 1.03], [-.450, .996]];
      const sp = new THREE.SplineCurve(c.concat([c[0]]).map(([z, y]) => new THREE.Vector2(X(z), Yp(y)))).getSpacedPoints(260);
      sp.forEach((q, i) => (i ? clear.lineTo(q.x, q.y) : clear.moveTo(q.x, q.y))); clear.closePath();
      const lampWin = new Path2D(); lampWin.roundRect(X(-.146), Yp(1.3065), X(.146) - X(-.146), Yp(1.285) - Yp(1.3065), 14);
      const edge = new Path2D(); edge.rect(0, 0, px, py); edge.addPath(clear); edge.addPath(lampWin);
      g.globalCompositeOperation = 'source-over'; g.fillStyle = '#07080a'; g.fill(edge, 'evenodd');
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.55)'; g.fill(lampWin); g.globalCompositeOperation = 'source-over';
    });
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    const pane = M.glass.clone(); pane.color.setHex(0xffffff); pane.map = map; pane.opacity = 1; pane.roughness = .03;
    const Pg = yz.map((r) => r.map(([y, z]) => tailP(y, z)));
    sheet(parent, pane, Pg, { off: -.002, uv: (i, j) => [.5 + yz[j][i][1] / 1.14, (yz[j][i][0] - y0) / (y1 - y0)] });
    flange(parent, satinBlack, cat(Pg.map((r) => r[0]), Pg[Pg.length - 1], [...Pg].reverse().map((r) => r[r.length - 1])), null, .012);
    const seam = crv((t) => { const z = lerp(-1, 1, t) * (LAMP_IN(.952) - .004); return tailP(SEAM_Y(z), z); }, 36);
    sweep(parent, satinBlack, seam, [[-.0032, -.005], [-.0030, .0006], [.0030, .0006], [.0032, -.005]], (p) => nrm(p), false);
    // pressed frame behind the print, seen when the tailgate is open
    const ringOut = [], ringIn = [];
    const run = [...U.map((u) => [0, u]), ...V1.slice(1).map((v) => [v, 1]), ...[...U].reverse().slice(1).map((u) => [1, u]), ...[...V1].reverse().slice(1).map((v) => [v, -1])];
    for (const [v, u] of run) {
      const at = (vv, uu, d) => { let z = uu * .55, y = 0; for (let k = 0; k < 3; k++) { y = lerp(SEAM_Y(z), glassTop(z), vv); z = uu * (LAMP_IN(y) - .012); } const p = tailP(y, z); return p.addScaledVector(nrm(p), -d); };
      ringOut.push(at(lerp(.02, .98, v), u, .016)); ringIn.push(at(lerp(.105, .905, v), u * .845, .030));
    }
    const mid = ringOut.map((p, i) => p.clone().lerp(ringIn[i], .55).add(V(.012, -.004, 0)));
    const Pr = [ringOut, mid, ringIn];
    sheet(parent, M.dash, Pr, { N: gridN(Pr, V(1, -.4, 0)) });
  }
  // ---- tail lamps. One grid from the tailgate round the ridge to the body side; every cell colour shares it.
  const LY = [.691, .715, .74, .7675, .785, .80, .815, .8325, .85, .87, .89, .905, .918, .93, .942, .954, .966, .98, 1.0, 1.02, 1.045, 1.077, 1.10, 1.13, 1.16, 1.19, 1.21, 1.24, 1.265, 1.287, 1.303, 1.315, 1.3235, 1.328];
  const NI = 7, NO = 5;   // cells from the tailgate to the ridge, and from the ridge to the outer edge
  function lampGrid(s) {
    return LY.map((y) => {
      const a = tailP(y, (LAMP_IN(y) + .0035)), c = sideP(LAMP_OUT(y) - .002, y, 1), r = V(RIDGE_X(y), y, RIDGE_Z(y));
      const ta = bearing(a), tc = bearing(c), tr = clamp(bearing(r), ta + .1 * (tc - ta), tc - .1 * (tc - ta)), row = [];
      for (let i = 0; i <= NI; i++) row.push(swing(y, lerp(ta, tr, i / NI), s));
      for (let i = 1; i <= NO; i++) row.push(swing(y, lerp(tr, tc, i / NO), s));
      return row;
    });
  }
  // the picture behind the lens: u runs from the tailgate (0) over the ridge (NI/(NI+NO)) to the body side, v from the foot up
  const LU = NI / (NI + NO), lampV = (y) => (y - .691) / .637;
  function lampPicture() {
    return canvasTex(512, 1024, (g, w, h) => {
      const X = (u) => u * w, Yv = (y) => (1 - lampV(y) * .9) * h;
      const rnd = (n) => { const q = Math.sin(n * 127.1) * 43758.5453; return q - Math.floor(q); };
      g.fillStyle = '#8f0a10'; g.fillRect(0, 0, w, h);
      // stepped reflector: rows of small bright prisms on dark red
      for (let y = .70; y < 1.325; y += .0075) for (let u = .02; u < LU - .02; u += .026) {
        const k = rnd(Math.round(y * 1000) * 3 + Math.round(u * 1000)), b = .35 + .65 * Math.abs(Math.sin(y * 17 + u * 3));
        g.fillStyle = `rgba(${200 + 55 * k | 0},${40 + 70 * k | 0},${36 + 60 * k | 0},${(.20 + .75 * k) * b})`; g.fillRect(X(u), Yv(y), 9, 3.2);
        g.fillStyle = 'rgba(48,0,3,.55)'; g.fillRect(X(u), Yv(y) + 3.4, 11, 3.4);
      }
      g.fillStyle = 'rgba(40,0,4,.5)'; g.fillRect(0, 0, X(.05), h);
      // spine: a bright band with fine ribs outside the ridge, turning dark towards the body
      const gr = g.createLinearGradient(X(LU - .045), 0, w, 0);
      for (const [t, c] of [[0, '#d5161c'], [.12, '#ff3a3c'], [.38, '#ea2329'], [.55, '#a80f18'], [.72, '#72101a'], [.86, '#8c1622'], [1, '#4c060d']]) gr.addColorStop(t, c);
      g.fillStyle = gr; g.fillRect(X(LU - .045), 0, w, h);
      g.strokeStyle = 'rgba(80,0,6,.42)'; g.lineWidth = 2.4; for (let i = 0; i < 9; i++) { const u = LU - .02 + i * .03; g.beginPath(); g.moveTo(X(u), 0); g.lineTo(X(u), h); g.stroke(); }
      // lower body: deeper red either side of the clear band
      const lo = g.createLinearGradient(0, Yv(.99), 0, Yv(.90)); lo.addColorStop(0, 'rgba(110,0,6,0)'); lo.addColorStop(1, 'rgba(96,0,5,.62)');
      g.fillStyle = lo; g.fillRect(0, Yv(.99), X(LU), Yv(.691) - Yv(.99));
      // clear band: grey reflector with square studs, fluted outside the ridge
      const by = Yv(.8335), bh = Yv(.7675) - by; g.fillStyle = '#8b9094'; g.fillRect(0, by, w, bh);
      for (let j = 0; j < 9; j++) for (let i = 0; i < 24; i++) { const u = .02 + i * .025; g.fillStyle = (i + j) % 2 ? '#a9aeb1' : '#767c80'; if (u < LU - .02) g.fillRect(X(u), by + 5 + j * (bh - 8) / 9, 8, 5); }
      for (let i = 0; i < 22; i++) { const u = LU + .012 + i * .019; g.fillStyle = i % 2 ? '#d9d6dc' : (u > .84 ? '#3f4247' : '#93898f'); g.fillRect(X(u), by, 6.5, bh); }
      g.fillStyle = '#2c2f33'; g.fillRect(X(.0), by, X(.05), bh);
      // slim clear window high up beside the glass: tall flutes over a bright reflector
      const wy = Yv(1.21), wh = Yv(1.077) - wy; g.save(); g.beginPath(); g.roundRect(X(.10), wy, X(LU - .055) - X(.10), wh, 16); g.clip();
      g.fillStyle = '#b4babd'; g.fillRect(0, wy, w, wh);
      for (let i = 0; i < 22; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.85)' : 'rgba(84,92,98,.8)'; g.beginPath(); g.moveTo(X(.10 + i * .022), wy + wh); g.lineTo(X(.10 + i * .022) + 5, wy + wh); g.lineTo(X(.12 + i * .021) + 10, wy); g.lineTo(X(.12 + i * .021) + 4, wy); g.fill(); }
      const shade = g.createLinearGradient(0, wy, 0, wy + wh); shade.addColorStop(0, 'rgba(60,66,70,.55)'); shade.addColorStop(.5, 'rgba(255,255,255,0)'); shade.addColorStop(1, 'rgba(255,255,255,.35)'); g.fillStyle = shade; g.fillRect(0, wy, w, wh); g.restore();
      // bowl of the reversing lamp, kept in the strip above the picture
      const cx = w * .105, cy = h * .05, rr = h * .046; g.fillStyle = '#5a5f63'; g.fillRect(0, 0, w, h * .098);
      const bw = g.createRadialGradient(cx + rr * .3, cy - rr * .1, 2, cx, cy, rr); bw.addColorStop(0, '#d8dbdd'); bw.addColorStop(.4, '#8a8f92'); bw.addColorStop(.8, '#6d7276'); bw.addColorStop(1, '#a9adb0'); g.fillStyle = bw; g.beginPath(); g.arc(cx, cy, rr, 0, 7); g.fill();
      // stepped facets round the bulb
      for (let k = 0; k < 4; k++) for (let i = 0; i < 20; i++) { const a = (i + k * .5) * Math.PI / 10, q = rr * (.30 + k * .17), l = .5 + .5 * Math.cos(a - .7); g.fillStyle = `rgba(${l > .5 ? '255,255,255' : '30,34,38'},${.12 + .5 * Math.abs(l - .5)})`; g.beginPath(); g.arc(cx, cy, q + rr * .15, a, a + .24); g.arc(cx, cy, q, a + .24, a, true); g.fill(); }
      g.fillStyle = '#eef0f1'; g.beginPath(); g.arc(cx, cy, rr * .17, 0, 7); g.fill();
      g.strokeStyle = '#efe9ea'; g.lineWidth = 5; g.beginPath(); g.roundRect(X(.10), wy, X(LU - .055) - X(.10), wh, 16); g.stroke();
    });
  }
  // ---- rear bumper: painted cover, corner towers up to the lamps, unpainted lower section, ledge strip
  const bumpTh = (y) => { const c = RARCH.y, q = clamp((y - c) / RARCH.r, 0, .999), x = RARCH.x - RARCH.r * Math.pow(1 - Math.pow(q, 2.25), 1 / 2.25) - G, p = sideP(x, y, 1); return Math.atan2(p.z, -1.75 - p.x) / D2R; };
  const bumpP = (y, th, s) => { const c = -Math.cos(th * D2R), q = Math.sin(th * D2R), r = solve0((t) => F(-1.75 + c * t, y, q * t), .05, 1.3); return V(-1.75 + c * r, y, s * q * r); };
  const BU = [0, .06, .12, .18, .24, .30, .355, .405, .45, .49, .525, .56, .595, .63, .67, .715, .765, .82, .88, .94, 1];
  const bumpTheta = (u) => u;   // columns sit closer together round the corner
  function bumperPanels(s) {
    const band = (ys, lift) => ys.map((y, j) => { const e = bumpTh(y); return BU.map((u) => { const p = bumpP(y, e * bumpTheta(u), s); if (lift) p.y += lift(p, j); return p; }); });
    // lower painted band, up to the top of the moulding
    sheet(pBumpR, P, band([.354, .366, .385, .41, .44, .47, .495, .515, .535, .546]), { fl: { B: .012, R: .03 }, flMat: GM });
    // unpainted section below it, tucked under; notched over the tail pipe on the left
    const notch = (p) => (s < 0 && p.x < -2.02 ? .062 * sstep((-p.z - .44) / .05) * (1 - sstep((-p.z - .635) / .05)) : 0);
    const dark = band([.246, .252, .262, .28, .305, .33, .352], (p, j) => notch(p) * [1, .92, .75, .4, .1, 0, 0][j]);
    for (const r of dark) for (const p of r) { if (p.x < -2.0) p.x = tailP(p.y, p.z).x; }
    sheet(pBumpR, M.texturedBlack, dark, { fl: { B: .05, R: .03 }, dir: V(.75, .1, 0) });
    // towers and flanks: from the moulding up to the tailgate edge, lamp foot and body seam
    const foot = sideP(LAMP_OUT(.693), .693, 1), thFoot = Math.atan2(foot.z, -1.75 - foot.x) / D2R, end = bumpTh(.577);
    const cols = [], nF = 9;
    const inA = tailP(.6885, .5575 + G), thIn = Math.atan2(inA.z, -1.75 - inA.x) / D2R;
    for (let i = 0; i <= nF; i++) { const t = i / nF; cols.push([lerp(thIn, thFoot, t), lerp(.6885, .6915, t) - G]); }
    for (let i = 1; i <= 16; i++) { const q = along(SEAM, Math.pow(i / 16, .92)), p = sideP(q[0], q[1] - G, 1); cols.push([i === 16 ? end : Math.atan2(p.z, -1.75 - p.x) / D2R, q[1] - G]); }
    const Kv = [0, .06, .13, .21, .30, .40, .50, .60, .70, .80, .90, 1];
    const lowIn = (y) => { // where the tower starts beside the ledge strip and the tailgate corner
      const z = y < .5715 ? .479 : tgHalf(y) + G, p = tailP(y, z); return Math.atan2(z, -1.75 - p.x) / D2R; };
    const up = Kv.map((k) => cols.map(([th, yT], i) => { const y = lerp(.546, yT, k), f = Math.max(0, 1 - i / nF); return bumpP(y, th + (lowIn(y) - thIn) * f * f + (bumpTh(Math.min(y, .577)) - end) * sstep((i - 13) / (cols.length - 14)), s); }));
    sheet(pBumpR, P, up, { fl: { T: FLD, L: .03, R: .03 }, flMat: GM });
    // slim body-colour moulding right round the back, fading out on the flank
    const mou = [], e0 = bumpTh(.52) * .845; for (let i = 0; i <= 34; i++) mou.push(bumpP(.5215 + .012 * (i / 34) ** 2, e0 * (i / 34), s));
    const prof = [[-.0215, -.007], [-.0208, .001], [-.0185, .0062], [-.012, .0080], [.010, .0090], [.0168, .0080], [.0203, .0035], [.0212, -.007]];
    const Pm = prof.map(([v, d]) => mou.map((p, i) => { const t = i / 34, f = 1 - sstep((t - .93) / .07), y = p.y + v * lerp(.25, 1, f), th = Math.atan2(Math.abs(p.z), -1.75 - p.x) / D2R - (v < 0 ? .9 * sstep((t - .8) / .2) * -v / .02 * 4 : 0), q = bumpP(y, th, s); return q.addScaledVector(nrm(q), d > 0 ? d * f - .0025 * (1 - f) : d); }));
    sheet(pBumpR, P, Pm, { N: gridN(Pm, nrm(mou[4])) });
  }
  function ledgeStrip() {
    const zs = crv((t) => lerp(-1, 1, t), 28), line = (y, z, x) => V(x, y, z);
    // section from under the tailgate, across the ledge and over the outer lip
    const ribs = []; for (let i = 12; i >= 0; i--) ribs.push([.024 + i * .0056, .5592 + i * .00050 + (i % 2 ? .0011 : 0), .985]);   // fine grip ribs
    const sect = [[.115, .5635, 1], [.112, .5665, 1], [.10, .5665, .985], ...ribs, [.012, .5585, .99], [.004, .5570, .995], [0, .5535, 1], [.0005, .5475, 1], [.006, .5455, 1]];
    const Pst = sect.map(([dx, y, k]) => zs.map((u) => { const z = u * .476 * (dx > .05 ? lerp(1, .985, (dx - .05) / .06) : 1); return line(y, z, RS.xb(.545) + .16 * z * z - .0005 + dx); }));
    sheet(pBumpR, loadGrey, Pst, { N: gridN(Pst, V(-.5, 1, 0)) });
    for (const u of [-1, 1]) { const c = Pst.map((r) => r[u < 0 ? 0 : zs.length - 1]); flange(pBumpR, loadGrey, c, null, .012, V(0, -1, 0)); }
  }
  // ---- side trims shared by both doors
  // slim body-colour strip with bevelled edges; `ends` are the X of its [top, bottom] corners, front then rear
  const RUB_T = spl([[-.888, .5695], [-.215, .5575], [.35, .5405], [.84, .5245]]);
  function rubStrip(parent, s, front, rear) {
    const prof = [[0, -.001], [.03, .0035], [.09, .0068], [.20, .0084], [.45, .0095], [.68, .0100], [.78, .0088], [.90, .0048], [1, -.001]], n = 22;
    const Pr = prof.map(([v, d]) => crv((t) => {
      const x = lerp(lerp(front[1], front[0], v), lerp(rear[1], rear[0], v), t), y = RUB_T(x) - .049 * (1 - v), e = Math.min(t * n, (1 - t) * n), p = sideP(x, y, s);
      return p.addScaledVector(nrm(p), e < .5 ? -.001 : d * Math.min(1, .72 + e * .1));
    }, n));
    for (const r of Pr) { const a = r[1], b = r[n - 1]; a.lerp(r[0], .72); b.lerp(r[n], .72); }
    sheet(parent, P, Pr, { N: gridN(Pr, V(0, .1, s)) });
  }
  // body-colour pull handle over a dished recess. The dish is a flat patch whose normals are turned, so no hole is needed in the door
  function rearDoorHandle(parent, s) {
    const cx = -.962, cy = .8635, rx = .070, ry = .055, rings = [0, .3, .55, .74, .88, .96, 1], N = [], Pd = rings.map((k) => {
      const nr = []; const r = crv((t) => { const a = t * Math.PI * 2, p = sideP(cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a), s), n = nrm(p); const q = k * k * k * (1 - Math.max(0, (k - .88) / .12) ** 2) * 1.15; nr.push(n.clone().add(V(-Math.cos(a) * q, -Math.sin(a) * q, 0)).normalize()); return p.addScaledVector(n, .0009); }, 30);
      N.push(nr); return r;
    });
    sheet(parent, P, Pd, { N });
    const xs = [-1.083, -1.081, -1.070, -1.0365, -1.0345, -1.0325, -1.00, -.955, -.91, -.885, -.873, -.8695], lift = [.006, .012, .021, .027, .0245, .027, .0305, .0325, .0315, .027, .020, .010], hh = [.0135, .0172, .0188, .0186, .0180, .0186, .0180, .0165, .0150, .0138, .0122, .0080], tk = [.006, .010, .0125, .013, .0115, .013, .0125, .012, .012, .012, .011, .007];
    const loop = 14, bar = xs.map((x, i) => crv((t) => { const a = t * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), y = .8665 + (x + 1.083) * .004 + hh[i] * Math.sign(q) * Math.pow(Math.abs(q), .72), p = sideP(x, .8665, s); return V(x, y, p.z + s * (lift[i] + tk[i] * Math.sign(c) * Math.pow(Math.abs(c), .72))); }, loop));
    for (const i of [0, xs.length - 1]) { const c = bar[i].slice(0, loop).reduce((a, b) => a.add(b), V()).multiplyScalar(1 / loop); bar[i === 0 ? 'unshift' : 'push'](bar[i].map(() => c.clone())); }
    const NB = bar.map((r, j) => r.map((_, i) => { const a = r[(i + 1) % loop].clone().sub(r[(i - 1 + loop) % loop]), b = bar[Math.min(j + 1, bar.length - 1)][i].clone().sub(bar[Math.max(j - 1, 0)][i]), n = a.cross(b); const c = r.slice(0, loop).reduce((u, v) => u.add(v), V()).multiplyScalar(1 / loop), o = r[i].clone().sub(c); if (n.lengthSq() < 1e-12) n.set(j === 0 ? -1 : j === bar.length - 1 ? 1 : 0, 0, s * .3); if (n.dot(o) < 0) n.negate(); return n.normalize(); }));
    sheet(parent, P, bar, { N: NB });
    // feet into the door at both ends
    for (const [x, w] of [[-1.055, .036], [-.886, .022]]) { const p = sideP(x, .8665, s); rbox(parent, P, w, .024, .034, .006, x, .8665, p.z + s * .010); }
  }
  // black waist seal, sill and the unpainted foot of the doors
  function waistSeal(parent, s, x0, x1) {
    const path = resample(SV(beltPts(x0, x1, .0085), s, true), Math.max(6, Math.round(Math.abs(x1 - x0) / .07)));
    sweep(parent, satinBlack, path, [[-.0105, -.004], [-.0100, .0022], [-.0060, .0042], [.0055, .0036], [.0095, .0016], [.0100, -.004]], (p) => nrm(p), false);
  }
  function sillPanel(s) {
    const xf = (y) => archXY(1.32, angR(clamp(y, .205, .33)))[0], xr = RARCH.x + RARCH.r;
    const prof = [[.2885, 0], [.283, .0035], [.268, .0045], [.240, .003], [.222, .000], [.207, -.006], [.190, -.018], [.180, -.034], [.178, -.075]];
    const Pr = prof.map(([y, d]) => crv((t) => { const x = lerp(xf(y), xr, t), p = sideP(x, Math.max(y, .2215), s); p.y = y; p.z += s * d; return p; }, 14));
    sheet(SD[s], M.texturedBlack, Pr, { N: gridN(Pr, V(0, -.1, s)), fl: { L: .03, R: .03, B: .02 }, dir: inward(s), flMat: GM });
  }
  function doorFoot(parent, s, xa, xb) { // xa, xb: X of the ends as functions of height
    const Pr = [[.2935, .0005], [.297, .0032], [.315, .0036], [.331, .0032], [.336, .0004]].map(([y, d]) => crv((t) => { const p = sideP(lerp(xa(y), xb(y), t), y, s); return p.addScaledVector(nrm(p), d); }, 10));
    sheet(parent, M.texturedBlack, Pr, { N: gridN(Pr, V(0, 0, s)) });
  }
  // roof rail: a smooth dark arch whose ends broaden into moulded feet on the roof
  const RAIL_T = spl([[-1.658, 1.3555], [-1.612, 1.392], [-1.571, 1.4185], [-1.510, 1.4365], [-1.442, 1.4475], [-1.306, 1.4635], [-1.170, 1.4738], [-1.034, 1.4808], [-.8986, 1.4848], [-.7627, 1.4863], [-.6269, 1.486], [-.491, 1.4835], [-.3552, 1.4783], [-.2193, 1.4688], [-.1174, 1.4568], [-.0156, 1.4368], [.0524, 1.4175], [.1203, 1.3925], [.1746, 1.3695], [.214, 1.3500]]);
  const RAIL_B = spl([[-1.476, 1.4127], [-1.428, 1.4205], [-1.306, 1.4372], [-1.17, 1.4474], [-1.034, 1.4542], [-.8986, 1.4582], [-.7627, 1.4598], [-.6269, 1.4592], [-.491, 1.4567], [-.3552, 1.4519], [-.2193, 1.442], [-.1174, 1.4297], [-.0495, 1.4171], [-.002, 1.404]]);
  function roofRail(parent, s) {
    const X = [-1.658, -1.645, -1.625, -1.60, -1.57, -1.545, -1.525, -1.508, -1.494, -1.478, -1.455, -1.41, -1.34, -1.24, -1.12, -.98, -.84, -.70, -.56, -.42, -.30, -.20, -.12, -.06, -.02, .006, .022, .038, .058, .085, .115, .15, .185, .207, .214];
    const zc = spl([[-1.66, .514], [-1.5, .531], [-1.2, .544], [-.7, .550], [-.2, .550], [.05, .550], [.22, .552]]), rows = [], n = 14;
    for (const x of X) {
      const z = zc(x), roof = roofP(x, z).y, top = RAIL_T(x);
      const kr = 1 - sstep((x + 1.545) / .072), kf = sstep((x + .006) / .062), k = Math.max(kr, kf), bot = lerp(RAIL_B(clamp(x, -1.476, -.002)), roof - .004, k);
      const w = lerp(.0145, .021, k) * Math.min(1, .45 + Math.min(x + 1.658, .214 - x) * 14), mid = (top + bot) / 2, h = Math.max(.002, (top - bot) / 2), r = [];
      for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), e = .62; r.push(V(x, mid + h * Math.sign(q) * Math.pow(Math.abs(q), e), s * (z + w * (q > 0 ? 1 - .22 * q * k : 1) * Math.sign(c) * Math.pow(Math.abs(c), e)))); }
      rows.push(r);
    }
    const N = rows.map((r, j) => r.map((p, i) => { const a = r[(i + 1) % n].clone().sub(r[(i - 1 + n) % n]), b = rows[Math.min(j + 1, rows.length - 1)][i].clone().sub(rows[Math.max(j - 1, 0)][i]), m = a.cross(b).normalize(); const o = V(0, p.y - (r[0].y + r[n / 2].y) / 2, p.z - s * zc(p.x)); return m.dot(o) < 0 ? m.negate() : m; }));
    sheet(parent, satinBlack, rows, { N });
  }
  function aerialFin(parent) {
    const X = [-1.660, -1.652, -1.640, -1.622, -1.604, -1.585, -1.560, -1.530, -1.505, -1.485, -1.472], H = [.003, .012, .031, .049, .054, .051, .0415, .0275, .016, .007, .002], W = [.012, .022, .029, .033, .0345, .035, .034, .030, .024, .016, .008], n = 12;
    const rows = X.map((x, i) => crv((t) => { const u = 2 * t - 1, y0 = roofP(x, W[i] * u).y - .002; return V(x, y0 + H[i] * Math.pow(1 - Math.abs(u), 1.7) + .004 * (1 - u * u), W[i] * u); }, n));
    sheet(parent, satinBlack, rows, { N: gridN(rows, V(0, 1, 0)) });
  }
  // ---- lamps in the car
  let lampTex = null;
  const LVK = .9;   // the picture fills the lower nine tenths; the reversing lamp bowl sits in the strip above it
  function tailLamp(T, s, m) {
    const LG = lampGrid(s), LN = LG.map((r) => r.map((p) => nrm(p))), nC = NI + NO, uv = (i, j) => [i / nC, lampV(LY[j]) * LVK];
    const part2 = (mat, j0, j1, i0, i1, off = .0004) => sheet(T, mat, LG.slice(j0, j1 + 1).map((r) => r.slice(i0, i1 + 1)), { N: LN.slice(j0, j1 + 1).map((r) => r.slice(i0, i1 + 1)), off, uv: (i, j) => uv(i + i0, j + j0) });
    const row = (y) => LY.indexOf(y), jb0 = row(.7675), jb1 = row(.8325), js = row(.98), jw0 = row(1.077), jw1 = row(1.21), top = LY.length - 1;
    // dark reflector body behind the lens, with a wall down to it all round
    sheet(T, m.inner, LG, { N: LN, off: (p, i, j) => -.020 * Math.min(1, .25 + (top - j) * .25), uv });
    sheet(T, dark, LG, { N: LN.map((r) => r.map((n) => n.clone().negate())), off: (p, i, j) => .024 * Math.min(1, .3 + (top - j) * .25) });   // closed back
    const rim = cat(LG[0], LG.map((r) => r[nC]), [...LG[top]].reverse(), [...LG].reverse().map((r) => r[0]));
    flange(T, dark, rim, null, .024);
    part2(s === 1 ? m.fog : m.red, 0, jb0, 0, nC);
    part2(m.clear, jb0, jb1, 0, NI - 2); part2(m.signal, jb0, jb1, NI - 2, nC);
    part2(m.stop, jb1, js, 0, nC);
    part2(m.red, js, jw0, 0, nC); part2(m.red, jw0, jw1, 0, 1); part2(m.red, jw0, jw1, NI - 1, nC); part2(m.red, jw1, top, 0, nC);
    part2(m.window, jw0, jw1, 1, NI - 1);
    // fine dark joint round the lens
    trim(T, dark, rim, .0016, .0002);
    // round reversing lamp: bright ring, dished picture, clear dome
    const c = proj(V(-2.146, .8045, s * .634)), n = nrm(c), g = grp(T, ...c.toArray());
    const zx = V(0, 1, 0).cross(n).normalize(), yx = n.clone().cross(zx); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(zx, yx, n));
    const disc = new THREE.CircleGeometry(.0445, 30), q = disc.getAttribute('uv'); for (let i = 0; i < q.count; i++) q.setXY(i, (.02 + q.getX(i) * .17), .905 + q.getY(i) * .09);
    addMesh(g, disc, m.inner, 0, 0, .0016);
    lathe(g, m.reverse, [[.0002, .0078], [.016, .0074], [.030, .0060], [.040, .0040], [.0435, .0022]], 'z', 0, 0, 0, 30);
    lathe(g, bright, [[.0432, .0012], [.0440, .0042], [.0456, .0050], [.0474, .0040], [.0484, .0004]], 'z', 0, 0, 0, 36);
  }

  // ---------------------------------------------------------------- doors, sills, body sides
  const DR = {};
  for (const s of [1, -1]) {
    const C = FC[s], g = GC[s];
    const zIn = (p) => Math.max(0.01, Math.abs(p.z) - 0.745);
    const dopt = { gap: [G, G, G, G], fl: [zIn, zIn, zIn, zIn], flDir: V(0, 0, -s), flMat: GM };
    const fd = D['f' + s], rd = D['r' + s];
    const fdB = SV([[doorX(.29),.29],[B_POST,.29]],s,true);
    const xB = crv((t) => { const y = lerp(.29, S.belt(B_BELT), t); return sideP(DOOR_B(y), y, s); }, 40);
    const fdT = SV(beltPts(.8235,B_BELT),s,true);
    const fdRes = frontDoorSkin(fd.g, P, GM, s, DOOR_B);
    const rdRes = rearDoorPanel(s);
    DR[s] = { fdRes, rdRes };
    // window frames and glass
    const fTop = ends(SV(dloPts(0.30, B_TOP), s, true), g.AT, null);
    const xBup = crv((t) => { const y = lerp(S.belt(B_BELT), DLO(B_TOP), t); return sideP(B_UP(y), y, s); }, 24);
    const gb = -.195, gt = -.277;   // back edge of the front glass, at the belt and at the roof
    const hb = SV(beltPts(0.66, gb, 0.008), s, true), hr = SV([[gb,S.belt(gb)+.008],[gt,DLO(gt)-.024]], s, true);
    let ain = g.AFE.map((p) => sideHit(p.x - 0.024, p.y, s));
    ain = trimEnd(ain, (p) => p.y - (DLO(p.x) - 0.024));
    const [, ainUp] = splitAt(ain, (p) => p.y - 1.075);
    const hl = cat(sline(hb[0], ainUp[0], 8), ainUp);
    const ht = ends(SV(dloPts(last(hl).x, gt, -0.024), s, true), last(hl), last(hr));
    framed(fd.g, black, fdT, xBup, fTop, g.frontEdge, hb, hr, ht, hl, { gap: [0, G, G, G], fl: [0, 0.03, 0.03, 0.03], flMat: black, tag: 'fframe' }, { fl: 0.012, flMat: black });
    DR[s].fGlass = [hb, hr, ht, hl];
    rearWindows(s);
    DR[s].rGlass = rearGlassEdges[s];
    sillPanel(s);
    rearSidePanel(s);
    const chA = cutAt(g.chOut, (p) => p.x - B_TOP);
    // A-pillar + cant rail strip, matched along its length
    const kA = Math.max(8, Math.ceil(polyLen(g.frontEdge) / 0.02)), kR = Math.max(20, Math.ceil(polyLen(chA) / 0.03));
    const dloRun = ends(SV(dloPts(0.30, B_TOP), s, true).map((p) => sideP(p.x, p.y + (p.x > B_TOP + .02 ? 0 : G * (1 - (p.x - B_TOP) / .02)), s)), g.AT, null);
    const inner = cat(resample(g.WSE, kA + 1), resample(chA, kR + 1).slice(1));
    const outer = cat(resample(g.frontEdge.filter((p) => p.y > 0.9414), kA + 1), resample(dloRun, kR + 1).slice(1));
    const ar = quad(SD[s], P, crv((t) => (t < 0.5 ? onTop(lerp(0.930, 0.905, t * 2), lerp(0.7145, 0.7585, t * 2) * s) : sideHit(lerp(0.905, 0.8225, t * 2 - 1), 0.9415, s)), 12), outer, sline(last(chA), last(dloRun), 6), inner, { exactLR: true, nu: 6, gap: [0, G, 0, 0], fl: [FLD, FLD, 0, 0], flMat: GM, tag: 'apil' });
    { // tuck panel under the joint between the pillar foot and the wing, so nothing shows through it
      const line = crv((t) => [lerp(0.930, 0.895, t), lerp(0.7145, 0.776, t)], 6), lay = (dx, dz, d) => line.map(([x, z]) => { const q = onTop(x + dx, (z + dz) * s); return q.addScaledVector(nrm(q), -d); });
      panelGrid(SD[s], P, [lay(-0.010, -0.004, 0.0045), lay(0.004, 0.002, 0.0035), lay(0.022, 0.010, 0.0050)]);
    }
    // roof channel
    quad(pRoof, M.trim, sline(g.chIn[0], g.WT, 3), g.chOut, sline(last(g.chIn), last(g.chOut), 3), g.chIn, { off: 0.0016, res: 0.03, tag: 'chan' });
  }

  // ---------------------------------------------------------------- roof and windscreen
  const hdr = (z0, z1) => ends(sp2([[z0, 0], [z1, 0]], 0.01, true).map(([z]) => topHit(xhW(Math.abs(z)), z)), null, null);
  const roofB = ends(hdr(GC[-1].CF.z, GC[1].CF.z), GC[-1].CF, GC[1].CF);
  const roofT = ends(TV([[JOINT + .003, last(GC[-1].chIn).z], [JOINT + .003, last(GC[1].chIn).z]], 1, true), last(GC[-1].chIn), last(GC[1].chIn));
  quad(pRoof, P, roofB, GC[1].chIn, roofT, GC[-1].chIn, { gap: [G, 0, G, 0], fl: [0.012, 0, FLD, 0], flMat: GM, res: 0.03, tag: 'roof' });

  // ---------------------------------------------------------------- tailgate and rear bumper
  const spoiler=part('b_spoiler','Roof spoiler and stop lamp','body','The painted top edge of the tailgate forms a small spoiler. The high-level brake lamp sits just below it, behind a clear window in the printed glass.',tg.g,{explode:V(-.22,.21,0)});
  tailgatePanels();
  const pTgGlass = part('b_tg_glass', 'Tailgate window', 'body', 'Heated rear window bonded into the tailgate, running the full width between the lamps. The black print round its edge hides and protects the adhesive, and the fine lines are the demister element.', tg.g, { explode: V(-0.25, 0.1, 0) });
  tailgateGlass(pTgGlass);
  for (const s of [1, -1]) bumperPanels(s);
  // Closures, trim, lighting and moving parts. All positions are car coordinates
  // until the finished subassemblies are baked in their local hinge frames.
  const tau=Math.PI*2;
  const lit=(base,col,gain=0)=>{const m=base.clone();m.emissive.setHex(col);m.emissiveIntensity=gain;m.side=THREE.DoubleSide;return m};
  const trim=(p,m,points,r=.004,off=.002)=>{
    const path=resample(points,Math.max(3,Math.ceil(polyLen(points)/.025)+1)).map(q=>q.clone().addScaledVector(nrm(q),off));
    return sweep(p,m,path,ellProf(r*2,r*2,6),q=>nrm(q),true,true);
  };
  const outline=([b,r,t,l])=>cat(b,r,rev(t),rev(l));
  const bright=M.satin.clone();bright.side=THREE.DoubleSide;bright.roughness=.18;
  const dark=M.trim.clone();dark.color.setHex(0x080a0c);
  const glassM=M.glass.clone();glassM.opacity=.37;
  const lamps={},signals={},doors={},mirrors=[];
  const grille=part('b_grille','Upper radiator grille','body','The early V50 has a satin surround, slim upright vanes and the diagonal Volvo badge bar. The intake duct draws its air just behind it.',root,{explode:V(.44,.07,0)});
  // Rear parking aid: four sensors in the bumper on one harness, and the control box behind the right-hand boot trim.
  // Count, shape, plug and places follow the factory pictures; no sensor coordinates are given, so those are estimates.
  function parkingSensors(){
    const ps=part('el_parksens','Rear parking sensors','electrical','Four ultrasonic sensors in the rear bumper. Each one clicks faintly, listens for its own echo and tells the control box how far away the nearest thing is. The faces are painted to match the bumper. They share one harness that unplugs below the right-hand tail lamp.',root,{explode:V(-.5,-.05,0),specs:{Sensors:'Four, held by two catches each',Speaker:'Beeps through the car audio'}});
    const run=[];
    for(const z of PARK){
      const socket=tailP(PARK_Y,z),axis=nrm(socket),g=grp(ps,...socket.toArray());
      g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(axis,V(0,1,0).addScaledVector(axis,-axis.y).normalize(),axis.clone().cross(V(0,1,0).addScaledVector(axis,-axis.y).normalize())));
      torus(g,M.trim,.0122,.0014,'x',.0012,0,0,32,8);cyl(g,P,.0112,.0112,.0026,'x',.0010,0,0,32);
      cyl(g,M.plastic,.0135,.0135,.010,'x',-.0085,0,0,28);cyl(g,M.plastic,.0112,.0112,.026,'x',-.0215,0,0,28);
      for(const e of [1,-1])rbox(g,M.plastic,.016,.006,.004,.001,-.016,0,e*.0142);
      cyl(g,M.plastic,.0100,.0118,.007,'x',-.0375,0,0,24);
      rbox(g,M.plastic,.013,.020,.013,.002,-.032,-.0175,0);
      rbox(g,M.plasticGrey,.0165,.019,.0165,.002,-.032,-.0345,0);rbox(g,M.plasticGrey,.005,.010,.008,.001,-.0215,-.033,0);
      g.updateMatrixWorld(true);const at=(x,y)=>ps.worldToLocal(g.localToWorld(V(x,y,0)));
      run.push([at(-.032,-.044),at(-.034,-.054)]);
    }
    const wire=(a,r)=>sweep(ps,M.wire,sp3(a,.012),ellProf(r*2,r*2,7),q=>V(0,1,.001),true,true);
    const inside=(z)=>{const q=tailP(PARK_Y-.066,z);return q.addScaledVector(nrm(q),-.036)};
    const spine=[-.58,-.40,-.21,0,.21,.40,.58].map(inside),end=[V(-2.085,.400,.670),V(-2.050,.470,.712),V(-2.022,.545,.729)];
    wire([...spine,...end],.0036);
    for(const [i,z] of PARK.entries())wire([...run[i],inside(z+(z<0?.03:-.03)).lerp(inside(z),.4)],.0021);
    rbox(ps,M.plasticGrey,.022,.030,.018,.003,-2.018,.560,.729);rbox(ps,M.plastic,.019,.022,.015,.002,-2.017,.584,.729);
    const box=part('el_pam','Parking assistance module','electrical','Control box for the parking sensors, behind the trim on the right-hand side of the load area. It wakes up when you pick reverse and turns the echo times into beeps that get faster as you get closer.',root,{explode:V(0,.06,.30),specs:{Place:'Behind the right-hand load area trim'}});
    const [bx,by,bz]=PAM;
    rbox(box,M.plastic,.082,.112,.018,.003,bx,by,bz);rbox(box,M.plastic,.074,.104,.003,.001,bx,by,bz-.0100);
    for(const [y,k] of [[by+.063,1],[by-.063,-1]]){rbox(box,M.plastic,.022,.018,.003,.001,bx+.012*k,y,bz+.005);cyl(box,M.steelDark,.0045,.0045,.004,'z',bx+.012*k,y+.001*k,bz+.0015,6);}
    for(const y of [by+.020,by-.026]){rbox(box,M.plasticGrey,.020,.026,.015,.002,bx+.049,y,bz);sweep(box,M.wire,sp3([V(bx+.058,y,bz),V(bx+.069,y-.006,bz+.008),V(bx+.071,y-.05,bz+.010)],.01),ellProf(.006,.006,7),q=>V(0,0,1),true,true);}
    sweep(box,M.wire,sp3([V(bx+.071,by-.076,bz+.010),V(bx+.055,by-.098,bz-.002),V(bx,by-.110,.748),V(-1.985,.622,.735),V(-2.017,.594,.729)],.012),ellProf(.0072,.0072,8),q=>V(0,0,1),true,true);
  }
  // Raised body-colour rub strips terminate at the wheel arches.
  function moulding(parent,path,depth=.010){
    const points=resample(path,Math.max(10,Math.ceil(polyLen(path)/.014)));
    const path3=points.map((q,i)=>q.clone().addScaledVector(nrm(q),depth*(sstep(Math.min(i,points.length-1-i)/3)-1)-.001));
    const prof=[[-.027,-.004],[-.026,.002],[-.021,depth*.76],[-.014,depth],[.015,depth],[.022,depth*.73],[.026,.002],[.027,-.004]];
    sweep(parent,P,path3,prof,p=>nrm(p),true,true);
    trim(parent,GM,path,.0016,depth);
  }
  // Keep the display plates anonymous on both ends.
  for(const front of [true,false]){
    const p=front?pBumpF:tg.g,dir=front?1:-1;
    const loc=grp(p,front?2.186:tgPoint(.7845,0).x-.013,front?.4575:.7845,0);
    if(front)loc.rotation.y=dir*Math.PI/2;
    else{const n=V(-1,.16,0).normalize(),xa=V(0,0,1);loc.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xa,n.clone().cross(xa),n));}
    rbox(loc,M.trim,.542,.128,.022,.009,0,0,0);
    const plate=new THREE.MeshStandardMaterial({map:plateTex('V50 24I',!front),roughness:.34,metalness:.17});
    addMesh(loc,new THREE.PlaneGeometry(.52,.112),plate,0,0,.012);
    for(let x of [-.227,.227])cyl(loc,M.steelDark,.003,.003,.002,'z',x,0,.013,8);
  }
  const lens=M.lens.clone();lens.opacity=.17;lens.roughness=.09;
  const red=lit(M.redLens,0xff1306);red.color.setHex(0xa3040c);red.opacity=.5;red.roughness=.05;
  const loadGrey=M.texturedBlack.clone();loadGrey.color.setHex(0x26282b);loadGrey.roughness=.95;
  const stop=red.clone(),reverse=lit(M.clearLens,0xfff7da),rearFog=red.clone(), upperClear=lit(M.clearLens,0xffe5de);
  upperClear.opacity=.26;upperClear.color.setHex(0xaeb6ba);upperClear.roughness=.04;reverse.color.setHex(0xa9aeb1);reverse.opacity=.36;reverse.roughness=.04;
  lampTex=lampPicture();
  const lampInner=new THREE.MeshStandardMaterial({map:lampTex,roughness:.34,metalness:.12});
  for(const m of [red,stop,rearFog]){m.emissiveMap=lampTex;m.emissive.setHex(0xff3a28);m.envMapIntensity=1.5;}
  const rearSignals={};
  const lightInner=lit(M.reflector,0xe4efff);lightInner.color.setHex(0x626973);lightInner.roughness=.23;
  const brightBeam=lit(M.lampOff,0xffefcf),dipped=lit(M.lampOff,0xe2edff),fog=lit(M.lampOff,0xffefbf);fog.color.setHex(0x404348);fog.metalness=.7;
  dipped.color.setHex(0x0b1014);dipped.metalness=.39;dipped.roughness=.09;brightBeam.color.setHex(0x818a94);brightBeam.metalness=.64;const reflector=M.reflector.clone();reflector.side=THREE.DoubleSide;
  // Clear covers only add what they reflect to the picture behind them, so they look like glass instead of a grey film.
  const clearCover=new THREE.MeshPhysicalMaterial({color:0x000000,roughness:.03,metalness:0,envMapIntensity:.62,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false});
  const sideAmber=new THREE.MeshPhysicalMaterial({color:0x7d1f08,roughness:.36,metalness:.12,clearcoat:.6,emissive:0xff5208,emissiveIntensity:0,side:THREE.DoubleSide});
  const housing=new THREE.MeshStandardMaterial({color:0x26292c,roughness:.44,metalness:.12,side:THREE.DoubleSide});
  const beams={reflector,housing,fog,lens:clearCover,bright:brightBeam,dipped,inner:lightInner};
  parkingSensors();
  frontDetails({grille,pBumpF,HL,P,GM,bright,dark,lamps,beams});
  for(const s of [-1,1]){
    const C=FC[s],A=HL[s],T=TL[s],k=sk(s);
    const indicator=lamps[s]=lit(M.amberLens,0xff7600);indicator.color.setHex(0x8d3609);indicator.opacity=.82;
    // Clear side and rear repeaters use an amber bulb under a clear fluted lens.
    const signal=lit(M.clearLens,0xff6a04);signal.opacity=.8;signal.color.setHex(0x565c60);
    signals[s]=signal;
    headlamp(A,s,{dark,beams,amber:sideAmber,turn:indicator});
    const rs=rearSignals[s]=signal.clone();rs.opacity=.30;rs.roughness=.04;
    tailLamp(T,s,{inner:lampInner,red,stop,fog:rearFog,clear:upperClear,signal:rs,window:upperClear,reverse});
    if(s>0){
      const e=[[.4455,.4090],[.4940,.4090],[.4980,.4130],[.4980,.4520],[.4940,.4560],[.4490,.4560],[.4450,.4520],[.4450,.4130],[.4455,.4090]].map(([z,y])=>{const q=tailP(y,z);return q.addScaledVector(nrm(q),-.0002)});
      sweep(pBumpR,dark,sp3(e,.006,true),ellProf(.0030,.0014,5),q=>nrm(q));
      ledgeStrip();
    }
    // Side glass and weather strips.
    for (let f of ['f','r']){
      const front=f==='f',d=D[f+s],id=f+k,anchor=front?.347:-.546;
      doors[id]=d.pv;
      const edges=DR[s][front?'fGlass':'rGlass'];
      const pane=part('b_window_'+id,(front?'Front':'Rear')+' side glass, '+sideName(s),'body','The glass rides in channels inside the door frame. The rubber seals keep rain outside the cabin.',d.g,{explode:V(0,.37,s*.09)});
      quad(pane,front?glassM:glassRear,...edges,{off:-.006,gap:[-.004,-.004,-.004,-.004],res:.033});
      trim(d.g,M.trim,outline(edges),.006,.001);
      waistSeal(d.g,s,front?.822:B_BELT-.004,front?B_BELT+.004:C_BELT+.004);
      const handle=part('b_handle_'+id,(front?'Front':'Rear')+' door handle, '+sideName(s),'body','A pull handle and return spring operate the door latch through a short mechanical linkage.',d.g,{explode:V(0,.08,.21*s)});
      if(front)doorHandle(handle,P,s,{x0:-.132,x1:.095,y:.845,dish:[-.012,.842,.072,.056],lock:s>0});
      else rearDoorHandle(handle,s);
      rubStrip(d.g,s,front?[.8394,.802]:[-.2185,-.2185],front?[-.2105,-.2105]:[-.888,-.853]);
      if(front)doorFoot(d.g,s,()=>.8915,()=>B_POST+.004);else doorFoot(d.g,s,()=>B_POST-.004,(y)=>DOOR_C(y)+.004);
      const card=part('b_card_'+id,(front?'Front':'Rear')+' door trim, '+sideName(s),'interior','The moulded door card carries a padded armrest, a storage pocket, a speaker grille and the window controls.',d.g,{explode:V(0,0,-s*.25)});
      const w=front?1.04:.596;
      doorFurniture(card,anchor,front,s,dark,speakerGrille);
      rbox(card,red,.06,.025,.012,.005,anchor-w*.39,.373,.734*s);
      for(let hy of [.412,.814])rbox(d.g,M.iron,.03,.054,.047,.006,front?.838:B_POST-.016,hy,.81*s);
      bake(d.g);
    }
    // Painted rounded housing around the recessed mirror and indicator.
    const mirror=part('b_mirror_'+k,'Door mirror, '+sideName(s),'body','The painted cap, lens and side indicator sit on the door. The indicator flashes with the corresponding front and rear units.',D['f'+s].g,{explode:V(.08,.13,.24*s)});
    mirrors.push(mirror);
    doorMirror(mirror,s,{P,dark,signal});

    // Roof rails follow the roof crown and leave room for the opening tailgate.
    const rail=part('b_rail_'+k,'Roof rail, '+sideName(s),'body','Fixed rail along the roof for load carriers. Each end broadens into a moulded foot that hides the fixings.',root,{explode:V(0,.92,s*.1)});
    roofRail(rail,s);
  }
  const fuel=part('b_fuel_flap','Fuel filler flap','body','Hinged cover over the petrol filler neck, on the right rear quarter.',root,{explode:V(0,0,.52)});
  const flap=pivot(fuel,-1.522,.842,sideP(-1.522,.842,1).z-.005);
  { const h=flapHole.edge,c=flapHole.c,Pf=[0,.35,.7,.9,.968].map(k=>h.map(([x,y])=>sideP(lerp(c[0],x,k),lerp(c[1],y,k),1)));
    sheet(flap.g,P,Pf,{fl:{T:.012},dir:V(0,0,-1),flMat:GM});sheet(flap.g,GM,Pf,{N:Pf.map(r=>r.map(p=>nrm(p).negate())),off:.010}); }
  // Pocket and cap sit square to the tapering rear quarter.
  const fh=sideP(-1.6175,.842,1),fn=nrm(fh);fn.y=0;fn.normalize();
  const onQuarter=(g)=>{const o=grp(g,...fh.toArray());o.quaternion.setFromUnitVectors(V(0,0,1),fn);return o;};
  rbox(onQuarter(SD[1]),M.trim,.210,.150,.029,.014,0,0,-.036);
  const cap=part('b_filler','Petrol filler cap','chassis','The screw cap seals the filler neck and prevents fuel vapour escaping.',root,{explode:V(0,0,.26)});
  const capG=onQuarter(cap);cyl(capG,M.plastic,.043,.043,.016,'z',0,0,-.019,24);rbox(capG,M.trim,.056,.012,.017,.005,0,0,-.010);
  const aerial=part('b_aerial','Roof aerial','body','A small fin at the back of the roof that houses an aerial.',root,{explode:V(0,.5,0)});
  aerialFin(aerial);
  // Windscreen base, screen seals and working wiper blades.
  const cowl=part('b_cowl','Scuttle panel','body','Vented moulding below the windscreen over the wiper linkage and fresh air intake.',root,{explode:V(.02,.41,0)});
  frontScreen(pWs,cowl,{P,dark});
  const wipers=[];
  for(const s of [-1,1]){
    const w=part('b_wiper_'+sk(s),'Windscreen wiper, '+sideName(s),'body','The pivot moves a sprung arm. Its rubber blade sweeps across the curved screen.',root,{explode:V(0,.22,.12*s)});
    // Right-hand drive: both arms park pointing to the left, the longer one in front of the driver.
    const z=s>0?.500:-.215,a0=Math.abs(z),x=xbW(a0)+.030,pos=V(x,hWs(xbW(a0),a0)-.012,z);
    const axis=V(.47,.88,-.12*Math.sign(z)).normalize(),g=dyn(grp(w,...pos.toArray()));
    cyl(w,dark,.0165,.019,.028,'y',pos.x,pos.y-.010,pos.z,16);
    const reach=s>0?.345:.262,b=V(xbW(Math.abs(z-reach))-.044,0,z-reach);b.y=hWs(b.x,Math.abs(b.z))+.016;
    const mid=pos.clone().lerp(b,.5).add(V(.004,.012,0)),arm=[pos.clone().add(V(0,.012,.016)),pos.clone().add(V(0,.014,-.03)),mid,b].map(p=>p.sub(pos));
    ribbon(g,dark,arm.map((p,i)=>{const n=axis.clone(),t=arm[Math.min(i+1,3)].clone().sub(arm[Math.max(i-1,0)]).normalize();n.addScaledVector(t,-n.dot(t)).normalize();return{p,n,b:n.clone().cross(t).normalize()}}),[[-.0125,-.006],[-.0115,.004],[0,.0075],[.0115,.004],[.0125,-.006]]);
    cyl(g,dark,.0125,.0145,.010,'y',0,.016,0,16);
    // Conform the blade to the screen throughout the stroke.
    const blade=dyn(grp(w)),pieces=[];
    for(let j=0;j<11;j++)pieces.push(box(blade,dark,j===5?.020:.0115,j===5?.020:.012,1,0,0,0));
    wipers.push({g,axis,pos,pieces,z,s,from:s>0?.055:.025,len:s>0?.62:.475});
  }
  const rw=part('b_rear_wiper','Rear wiper','body','The rear wiper and its motor travel with the tailgate.',tg.g,{explode:V(-.18,0,0)});
  // Parked just above the foot of the glass, pointing to the right: teardrop cap, tapering arm and a slim blade.
  const rp=tailP(1.003,-.010),rg=dyn(grp(rw,...rp.toArray()));
  { const on=(y,z,h)=>{const q=tailP(y,z);return q.addScaledVector(nrm(q),h).sub(rp)},n0=nrm(rp);
    const cap=grp(rg);cap.quaternion.setFromUnitVectors(V(0,0,1),n0);
    lathe(cap,satinBlack,[[.0002,.034],[.010,.0335],[.017,.031],[.0215,.025],[.0235,.016],[.0235,0]],'z',0,0,0,24);
    const A=[[1.003,-.004,.022,.021,.016],[1.001,.020,.024,.018,.015],[.995,.055,.022,.0125,.012],[.990,.10,.020,.0095,.010],[.9865,.16,.019,.008,.009],[.9835,.225,.018,.0062,.007],[.982,.262,.017,.004,.005]];
    const path=A.map(([y,z,h])=>on(y,z,h)),n=10;
    const Pa=A.map(([, , ,w,t],i)=>crv(u=>{const a=u*Math.PI*2;return path[i].clone().add(V(0,w*Math.cos(a),0)).addScaledVector(n0,t*Math.sin(a)*.7)},n));
    sheet(rg,satinBlack,Pa,{N:Pa.map((r,i)=>r.map(q=>q.clone().sub(path[i]).normalize()))});
    const bl=crv(u=>on(lerp(.9905,.9735,u),lerp(.045,.408,u),.0095),12);
    sweep(rg,dark,bl,[[-.0045,-.003],[-.003,.004],[.003,.004],[.0045,-.003]],V(-1,.2,0),true,true);
    sweep(rg,dark,bl.map(q=>q.clone().addScaledVector(n0,-.0055)),[[-.0012,-.0036],[.0012,-.0036],[.0022,.003],[-.0022,.003]],V(-1,.2,0),true,true); }
  // High-level stop lamp behind its window in the print, with a dark housing.
  { const q=tailP(1.2955,0).x;rbox(spoiler,stop,.010,.018,.288,.004,q+.017,1.2965,0,0,0,-.80);rbox(spoiler,dark,.022,.026,.304,.006,q+.035,1.300,0,0,0,-.80); }
  // Small washer jet in the painted edge above the glass.
  { const q=proj(V(-1.90,1.33,.207));rbox(spoiler,satinBlack,.020,.011,.018,.004,q.x-.004,q.y+.005,q.z,0,0,-.5); }
  // Handle moulding over the plate recess, 740 mm across its lower lip and about 10 mm proud of the skin.
  { const prof=[[.9130,-.001],[.9118,.0035],[.9075,.0068],[.900,.0088],[.886,.0108],[.8755,.0116],[.8705,.0104],[.8685,.0070],[.8680,-.004],[.8690,-.030]],U=[-1,-.996,-.985,-.965,-.93,-.8,-.6,-.35,-.12,0];for(let i=U.length-2;i>=0;i--)U.push(-U[i]);
    const Pm=prof.map(([y,d])=>U.map(u=>{const w=lerp(.370,.3515,clamp((y-.8685)/.043,0,1)),z=u*w,e=Math.min(1,Math.sqrt((1-Math.abs(u))*w/.012)),p=tailP(y-.0025*(1-e)*(y>.90?1:0),z);return p.addScaledVector(nrm(p),d>0?d*e-.0006:d)}));
    sheet(tg.g,P,Pm,{N:gridN(Pm,V(-1,.2,0))}); }
  function lettering(label,y,z,width,height){
    const map=canvasTex(512,96,(g,w,h)=>{
      g.font=label==='VOLVO'?'700 80px Georgia,"Times New Roman",serif':'900 80px Arial,sans-serif';g.textBaseline='middle';g.textAlign='center';
      const tone=g.createLinearGradient(0,13,0,83);
      for(const [t,col] of [[0,'#fff'],[.46,'#c1c8cd'],[.52,'#889196'],[1,'#eee']])tone.addColorStop(t,col);
      g.fillStyle=tone;g.setTransform(w/(g.measureText(label).width+9),0,0,1,0,0);g.fillText(label,0.5*(g.measureText(label).width+9),h*.52)
    });
    const metal=new THREE.MeshStandardMaterial({map,metalness:.42,roughness:.27,alphaTest:.38});
    const N=nrm(tailP(y,z)),at=tailP(y,z).addScaledVector(N,label==='VOLVO'?.0108:.0028);
    const badge=addMesh(tg.g,new THREE.PlaneGeometry(width,height),metal,...at.toArray());
    badge.lookAt(at.clone().add(N));
  }
  // Factory fitting dimensions: VOLVO 159 mm wide with its foot 25 mm above the moulding's lower lip; V50 and 2.4i stand
  // 163 mm above the tailgate's lower edge, 27 mm and 29.5 mm in from its sides.
  lettering('VOLVO',.9022,0,.159,.0215);lettering('V50',.7495,-.4795,.101,.0285);lettering('2.4i',.7465,.5035,.049,.0205);

  const plateLight=lit(M.clearLens,0xfff7da);
  for (const s of [-1,1])rbox(tg.g,plateLight,.014,.006,.06,.002,tailP(.862,0).x+.022,.8640,.124*s);   // plate lamps under the bar
  for(const s of [1,-1]){
    const jet=onTop(1.275,.280*s);
    rbox(bon.g,M.trim,.021,.011,.018,.005,jet.x,jet.y+.002,jet.z,0,0,-.1);
  }
  // moulded sound-deadening liner with pressed channels, a few millimetres under the inner panel
  const linerX=[1.225,1.235,1.27,1.33,1.40,1.47,1.54,1.61,1.68,1.75,1.80,1.835,1.845],linerU=[-1,-.98,-.92,-.80,-.66,-.55,-.50,-.45,-.30,-.15,0,.15,.30,.45,.50,.55,.66,.80,.92,.98,1];
  const liner=linerX.map((x,j)=>linerU.map((u,i)=>{
    const q=onTop(x,u*(S.zC(x)-.045)),edge=j===0||j===linerX.length-1||i===0||i===linerU.length-1,channel=Math.abs(Math.abs(u)-.5)<.01&&j>1&&j<11;
    return q.addScaledVector(nrm(q),-front.depth(q)-(edge?-.001:channel?.0015:.0045));
  }));
  panelGrid(bon.g,M.plasticGrey,liner,{N:Q=>{const n=gridNor(Q,()=>V(0,-1,0));for(const r of n)for(const q of r)if(q.y>0)q.negate();return n}});
  for(const s of [-1,1]){
    const hinge=grp(bon.g,1.005,.905,.645*s);
    box(hinge,M.iron,.11,.012,.030,0,0,0,0,0,.05);
    cyl(hinge,M.zinc,.008,.008,.036,'z',-.045,-.004,0,12);
  }
  // Articulated supports attach to a moving ball joint, never to the part root.
  const props=[];
  for(const s of [-1,1]){
    for(const front of [true,false]){
      const moving=front?bon:tg, z=s*(front?.585:.516);
      const p=part('b_strut_'+(front?'f':'r')+sk(s),(front?'Bonnet':'Tailgate')+' support, '+sideName(s),'body','A sliding rod follows the panel between the two end pivots.',root,{explode:V(0,.16,.35*s)});
      const fixed=front?V(1.10,.795,z):V(-2.045,.93,s*.505),end=front?V(1.50,.838,z):V(-1.945,1.20,s*.468);
      const support=dyn(grp(p,...fixed.toArray()));
      cyl(support,M.trim,.011,.011,.56,'y',0,.28,0,10);
      cyl(support,M.satin,.005,.005,.44,'y',0,.78,0,10);
      props.push({moving,fixed,end,support});
    }
  }
  for(const h of [bon,tg,flap])bake(h.g);
  const yAxis=V(0,1,0),zAxis=V(0,0,1),v=V(),u=V();
  let phase=0,lastSweep=-1;
  function update(state,dt){
    const d=state.doors||{},l=state.lights||{};
    bon.pv.rotation.z=sstep(d.bonnet||0)*1.158;tg.pv.rotation.z=-sstep(d.tailgate||0)*1.64;
    flap.pv.rotation.y=sstep(d.fuel||0)*1.38;
    for(const [k,g] of Object.entries(doors))g.rotation.y=(k[1]==='r'?1:-1)*sstep(d[k]||0)*(k[0]==='f'?1.06:1.01);
    for(const {moving,fixed,end,support} of props){
      v.copy(end).sub(moving.pv.position).applyQuaternion(moving.pv.quaternion).add(moving.pv.position).sub(fixed);
      support.scale.y=v.length();support.quaternion.setFromUnitVectors(yAxis,v.normalize());
    }
    for(const s of [-1,1])rearSignals[s].emissiveIntensity=signals[s].emissiveIntensity=lamps[s].emissiveIntensity=state.blink&&(l.hazard||(s>0?l.indRight:l.indLeft))?3.6:0;
    brightBeam.emissiveIntensity=l.head===2?6:0;dipped.emissiveIntensity=l.head?3.5:0;
    lightInner.emissiveIntensity=l.head===2?1.55:l.head?.7:0;sideAmber.emissiveIntensity=l.head?.5:0;fog.emissiveIntensity=l.fog?4:0;
    upperClear.emissiveIntensity=l.brake?.64:0;red.emissiveIntensity=l.head?.67:0;stop.emissiveIntensity=l.brake?3.6:l.head?.58:0;
    plateLight.emissiveIntensity=l.head?1:0;
    reverse.emissiveIntensity=l.reverse?2.8:0;rearFog.emissiveIntensity=l.fog?2.8:red.emissiveIntensity;
    if(state.wipers||phase>0){phase+=dt*4.5;if(phase>=tau)phase=state.wipers?phase%tau:0}
    const sweepK=.5-.5*Math.cos(phase);
    if(sweepK===lastSweep)return;lastSweep=sweepK;
    for(const {g,axis,pieces,z,from,len:reach} of wipers){
      const angle=1.40*sweepK;
      g.quaternion.setFromAxisAngle(axis,angle);
      const point=(i)=>{
        const len=from+reach*i/pieces.length;
        const zz=z-len*Math.cos(angle)+.03*Math.sin(angle);
        const x=xbW(Math.abs(zz))-.040-.03*Math.cos(angle)*i/pieces.length-.80*len*Math.sin(angle);
        const q=V(x,hTop(x,zz),zz),e=2e-3;
        u.set(-(hTop(x+e,zz)-hTop(x-e,zz))/(2*e),1,-(hTop(x,zz+e)-hTop(x,zz-e))/(2*e)).normalize();
        return q.addScaledVector(u,.009);
      };
      let p=point(0);
      for(let j=0;j<pieces.length;j++){
        const q=point(j+1),el=pieces[j];el.position.copy(p).lerp(q,.5);el.scale.z=p.distanceTo(q)+.002;
        el.quaternion.setFromUnitVectors(zAxis,u.subVectors(q,p).normalize());p=q;
      }
    }
    rg.quaternion.setFromAxisAngle(nrm(rp),2.62*sweepK);
  }
  return {update,doors,wipers,bon:bon.pv,tg:tg.pv,flap:flap.pv,lamps,dipped,stop,reverse};
}
