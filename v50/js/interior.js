// Interior of the 2004 V50 2.4i (UK right-hand drive, manual): dashboard with the floating centre stack,
// instruments, steering, pedals, centre console, seats and belts, carpets, headliner, pillar trims and the
// load area. Car frame: +X forward, +Y up, +Z right (driver side). Floor top about Y 0.25.
import { PARTS,
  THREE, V, D2R, lerp, clamp, part, dyn, grp, bake, M, TEX, box, rbox, cyl, sph, torus, lathe, ring, tube,
  shape, circlePts, extrude, mono, addMesh, canvasTex, enamelBar,
} from './core.js';
import { SHAPE, frontPillarEdges } from './body.js';

// ================================================================= geometry helpers
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// smooth vertex normals by welding coincident positions (keeps per-face uvs)
function smoothNormals(g) {
  const pos = g.attributes.position, n = pos.count, idx = g.index ? g.index.array : null;
  const key = new Int32Array(n), map = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos.getX(i) * 2e4) + '_' + Math.round(pos.getY(i) * 2e4) + '_' + Math.round(pos.getZ(i) * 2e4);
    let id = map.get(k); if (id === undefined) { id = map.size; map.set(k, id); } key[i] = id;
  }
  const acc = new Float32Array(map.size * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const tri = idx ? idx.length / 3 : n / 3;
  for (let t = 0; t < tri; t++) {
    const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    b.sub(a); c.sub(a); b.cross(c);
    for (const i of [i0, i1, i2]) { const k = key[i] * 3; acc[k] += b.x; acc[k + 1] += b.y; acc[k + 2] += b.z; }
  }
  const nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = key[i] * 3, l = Math.hypot(acc[k], acc[k + 1], acc[k + 2]) || 1;
    nor[i * 3] = acc[k] / l; nor[i * 3 + 1] = acc[k + 1] / l; nor[i * 3 + 2] = acc[k + 2] / l;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

// rounded box with real rounding bands, optional deformation and seat-style uvs
// (u runs across the width (z), v along the length/height). deform(v, nx, ny, nz) gets normalised -1..1 coords.
function softGeo(w, h, d, r, seg = [8, 6, 8], deform = null, uRep = 1, band = 2) {
  const [sx, sy, sz] = seg;
  const g = new THREE.BoxGeometry(1, 1, 1, sx + 2 * band, sy + 2 * band, sz + 2 * band);
  const P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv;
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const remap = (t, half, n) => {
    const tot = n + 2 * band, k = Math.round((t + 0.5) * tot), a = half - r;
    if (k <= band) return -half + r * (k / band);
    if (k >= tot - band) return a + r * ((k - (tot - band)) / band);
    return -a + 2 * a * ((k - band) / n);
  };
  const v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    const ox = P.getX(i), oy = P.getY(i), oz = P.getZ(i);
    v.set(remap(ox, w / 2, sx), remap(oy, h / 2, sy), remap(oz, d / 2, sz));
    const lx = v.x, ly = v.y, lz = v.z;
    c.set(clamp(v.x, -(w / 2 - r), w / 2 - r), clamp(v.y, -(h / 2 - r), h / 2 - r), clamp(v.z, -(d / 2 - r), d / 2 - r));
    v.sub(c); if (v.lengthSq() > 1e-14) v.setLength(r); v.add(c);
    const nx = N.getX(i), ny = N.getY(i);
    let u, vv;
    if (Math.abs(ny) > 0.5) { u = ny > 0 ? lz / d + 0.5 : 0.05; vv = lx / w + 0.5; }
    else if (Math.abs(nx) > 0.5) { u = nx > 0 ? lz / d + 0.5 : 0.05; vv = ly / h + 0.5; }
    else { u = 0.02 + 0.06 * (lx / w + 0.5); vv = ly / h + 0.5; }
    UV.setXY(i, u * uRep, vv);
    if (deform) deform(v, lx / (w / 2), ly / (h / 2), lz / (d / 2));
    P.setXYZ(i, v.x, v.y, v.z);
  }
  smoothNormals(g);
  return g;
}
function soft(p, mat, w, h, d, r, x, y, z, seg, deform, rx = 0, ry = 0, rz = 0, uRep = 1) {
  return addMesh(p, softGeo(w, h, d, r, seg, deform, uRep), mat, x, y, z, rx, ry, rz);
}

// surface through rows of points. rows[i][j] = [x,y,z]. wrap closes each row; caps closes both ends (solid).
// uvs are arc lengths in metres (u along a row, v across rows).
function surfGeo(rows, { wrap = false, caps = false, inside = null, flip = false } = {}) {
  const m = rows.length, n = rows[0].length, pos = [], uv = [], idx = [];
  for (let i = 0; i < m; i++) { let s = 0; for (let j = 0; j < n; j++) { const p = rows[i][j]; if (j) s += dist3(p, rows[i][j - 1]); pos.push(p[0], p[1], p[2]); uv.push(s, 0); } }
  for (let j = 0; j < n; j++) { let s = 0; for (let i = 1; i < m; i++) { s += dist3(rows[i][j], rows[i - 1][j]); uv[(i * n + j) * 2 + 1] = s; } }
  const nj = wrap ? n : n - 1;
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < nj; j++) {
    const a = i * n + j, b = i * n + (j + 1) % n, c = (i + 1) * n + (j + 1) % n, d = (i + 1) * n + j;
    idx.push(a, d, b, b, d, c);
  }
  if (caps) {
    for (const [ri, sgn] of [[0, 1], [m - 1, -1]]) {
      const row = rows[ri];
      const Np = new THREE.Vector3();
      for (let j = 0; j < n; j++) { const p = row[j], q = row[(j + 1) % n]; Np.x += (p[1] - q[1]) * (p[2] + q[2]); Np.y += (p[2] - q[2]) * (p[0] + q[0]); Np.z += (p[0] - q[0]) * (p[1] + q[1]); }
      const ax = Math.abs(Np.x), ay = Math.abs(Np.y), az = Math.abs(Np.z);
      const pr = ax >= ay && ax >= az ? (p) => new THREE.Vector2(p[1], p[2]) : ay >= az ? (p) => new THREE.Vector2(p[2], p[0]) : (p) => new THREE.Vector2(p[0], p[1]);
      const base = pos.length / 3;
      for (const p of row) { pos.push(p[0], p[1], p[2]); uv.push(0, 0); }
      const tris = THREE.ShapeUtils.triangulateShape(row.map(pr), []);
      for (const t of tris) {
        const A = v3(row[t[0]]), B = v3(row[t[1]]), C = v3(row[t[2]]);
        const tn = B.sub(A).cross(C.sub(A));
        if (tn.dot(Np) * sgn >= 0) idx.push(base + t[0], base + t[1], base + t[2]); else idx.push(base + t[0], base + t[2], base + t[1]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // orientation: closed solids get a positive volume, open sheets face away from `inside`
  let s = 0;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    A.fromArray(pos, idx[t] * 3); B.fromArray(pos, idx[t + 1] * 3); C.fromArray(pos, idx[t + 2] * 3);
    if (caps) s += A.dot(B.clone().cross(C));
    else if (inside) { const cen = A.clone().add(B).add(C).multiplyScalar(1 / 3).sub(v3(inside)); s += B.clone().sub(A).cross(C.clone().sub(A)).dot(cen); }
  }
  if ((caps || inside) && s < 0 !== flip) for (let t = 0; t < idx.length; t += 3) { const k = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = k; }
  else if (!caps && !inside && flip) for (let t = 0; t < idx.length; t += 3) { const k = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = k; }
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function surf(p, mat, rows, opts) { return addMesh(p, surfGeo(rows, opts), mat); }

// sweep a 2D profile [[a,b],...] along a path. side(i,P,T) gives the direction of the profile's a axis.
function sweepGeo(path, prof, side, { closed = true, caps = false, inside = null } = {}) {
  const rows = [];
  for (let i = 0; i < path.length; i++) {
    const P = v3(path[i]);
    const T = v3(path[Math.min(i + 1, path.length - 1)]).sub(v3(path[Math.max(i - 1, 0)])).normalize();
    const S = side(i, P, T).clone(); S.addScaledVector(T, -S.dot(T)).normalize();
    const B = new THREE.Vector3().crossVectors(T, S).normalize();
    const pr = typeof prof === 'function' ? prof(i, path.length) : prof;
    rows.push(pr.map(([a, b]) => [P.x + S.x * a + B.x * b, P.y + S.y * a + B.y * b, P.z + S.z * a + B.z * b]));
  }
  return surfGeo(rows, { wrap: closed, caps, inside });
}
// smooth path through control points (CatmullRom), n samples
function spath(pts, n, tension = 0.5) {
  const c = new THREE.CatmullRomCurve3(pts.map(v3), false, 'catmullrom', tension);
  return c.getSpacedPoints(n - 1).map((p) => [p.x, p.y, p.z]);
}
// 2D spline (x,y) sampled evenly by arc length
function spline2(pts, n) {
  const c = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  return c.getSpacedPoints(n - 1).map((p) => [p.x, p.y]);
}
// frame helper: group whose local +Z points along `dir` (towards the viewer) with local +Y as close to `up` as possible
function facing(parent, x, y, z, dir, up = [0, 1, 0]) {
  const g = grp(parent, x, y, z);
  const Z = v3(dir).normalize(), X = new THREE.Vector3().crossVectors(v3(up), Z).normalize(), Y = new THREE.Vector3().crossVectors(Z, X);
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  return g;
}
const rr2 = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const FONT = 'Arial, Helvetica, "Liberation Sans", sans-serif';

// ================================================================= textures
// round instrument dials. kind: 'speed' (mph with km/h inner scale, temperature sub-gauge) or 'rev' (rpm, fuel sub-gauge)
export const DIAL = { A0: -128 * D2R, A1: 128 * D2R, SUB: 38 * D2R, SUBY: -0.56, SUBR: 0.27 };
function dialTex(kind) {
  return canvasTex(512, 512, (g, w, h) => {
    const cx = 256, cy = 256, R = 252;
    g.fillStyle = '#030304'; g.fillRect(0, 0, w, h);
    const gr = g.createRadialGradient(cx, cy, 20, cx, cy, R); gr.addColorStop(0, '#16171a'); gr.addColorStop(0.8, '#0b0b0d'); gr.addColorStop(1, '#050506');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    const pt = (a, r, ox = cx, oy = cy) => [ox + Math.sin(a) * r, oy - Math.cos(a) * r];
    const tick = (a, r0, r1, lw, col, ox, oy) => { const [x0, y0] = pt(a, r0, ox, oy), [x1, y1] = pt(a, r1, ox, oy); g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'butt'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    const text = (t, x, y, size, col, wt = '600') => { g.fillStyle = col; g.font = wt + ' ' + size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y); };
    const lab = (t, a, r, size, col) => { const [x, y] = pt(a, r); text(t, x, y, size, col); };
    const { A0, A1 } = DIAL;
    const W = '#f3f3f1', G = '#a7abb0';
    // outer thin ring
    g.strokeStyle = '#3a3c40'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, R - 4, 0, Math.PI * 2); g.stroke();
    if (kind === 'speed') {
      const MAX = 160, ang = (v) => A0 + (A1 - A0) * v / MAX;
      for (let v = 0; v <= MAX; v += 5) { const maj = v % 20 === 0, mid = v % 10 === 0; tick(ang(v), R - 10, R - (maj ? 46 : mid ? 32 : 22), maj ? 7 : mid ? 4.5 : 3, W); }
      for (let v = 0; v <= MAX; v += 20) lab(String(v), ang(v), R - 80, v >= 100 ? 40 : 44, W);
      for (let k = 0; k <= 250; k += 10) { const a = ang(k / 1.609344); tick(a, R - 112, R - (k % 20 === 0 ? 128 : 120), k % 20 === 0 ? 3.5 : 2, G); }
      for (let k = 40; k <= 240; k += 40) lab(String(k), ang(k / 1.609344), R - 148, 21, G);
      text('MPH', cx, cy - 70, 30, W); text('km/h', cx, cy - 40, 20, G, '500');
    } else {
      const MAX = 8, ang = (v) => A0 + (A1 - A0) * v / MAX;
      g.strokeStyle = '#d0241c'; g.lineWidth = 26; g.beginPath(); g.arc(cx, cy, R - 23, ang(6.5) - Math.PI / 2, ang(8) - Math.PI / 2); g.stroke();
      for (let v = 0; v <= MAX * 4; v++) { const maj = v % 4 === 0, mid = v % 2 === 0; tick(ang(v / 4), R - 10, R - (maj ? 46 : mid ? 32 : 22), maj ? 7 : mid ? 4.5 : 3, v / 4 >= 6.5 ? '#ffd5cf' : W); }
      for (let v = 0; v <= MAX; v++) lab(String(v), ang(v), R - 82, 48, v >= 7 ? '#ff5a4a' : W);
      text('x1000', cx, cy - 72, 26, W); text('r/min', cx, cy - 44, 22, G, '500');
    }
    // sub-gauge in the lower gap: temperature (speedo) or fuel (rev counter)
    const sx = cx, sy = cy - DIAL.SUBY * R, sr = DIAL.SUBR * R, S = DIAL.SUB;
    g.strokeStyle = W; g.lineWidth = 3; g.beginPath(); g.arc(sx, sy, sr, -Math.PI / 2 - S, -Math.PI / 2 + S); g.stroke();
    for (let i = 0; i <= 4; i++) tick(-S + (2 * S * i) / 4, sr, sr + (i % 2 ? 9 : 15), i % 2 ? 2.5 : 4, W, sx, sy);
    if (kind === 'speed') {
      g.strokeStyle = '#d0241c'; g.lineWidth = 7; g.beginPath(); g.arc(sx, sy, sr + 6, -Math.PI / 2 + S * 0.62, -Math.PI / 2 + S); g.stroke();
      const [lx, ly] = pt(-S - 0.12, sr + 20, sx, sy), [hx, hy] = pt(S + 0.12, sr + 20, sx, sy);
      text('C', lx - 8, ly + 6, 22, W); text('H', hx + 8, hy + 6, 22, W);
      // thermometer symbol
      g.fillStyle = W; g.fillRect(sx - 3, sy - 34, 6, 22); g.beginPath(); g.arc(sx, sy - 9, 8, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 3; i++) g.fillRect(sx + 5, sy - 32 + i * 7, 7, 2);
    } else {
      g.strokeStyle = '#d0241c'; g.lineWidth = 7; g.beginPath(); g.arc(sx, sy, sr + 6, -Math.PI / 2 - S, -Math.PI / 2 - S * 0.62); g.stroke();
      const [lx, ly] = pt(-S - 0.12, sr + 20, sx, sy), [hx, hy] = pt(S + 0.12, sr + 20, sx, sy);
      text('0', lx - 8, ly + 6, 22, W); text('1', hx + 8, hy + 6, 22, W); text('1/2', sx, sy - sr - 30, 18, G, '500');
      // fuel pump symbol
      g.fillStyle = W; g.fillRect(sx - 9, sy - 38, 14, 24); g.fillStyle = '#0b0b0d'; g.fillRect(sx - 6, sy - 35, 8, 7);
      g.fillStyle = W; g.fillRect(sx + 5, sy - 32, 6, 3); g.fillRect(sx + 9, sy - 32, 3, 14); g.fillRect(sx - 12, sy - 15, 20, 3);
    }
  });
}
// central information display (odometer, trip and clock)
function infoTex() {
  return canvasTex(256, 192, (g, w, h) => {
    g.fillStyle = '#040506'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c4d994'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 46px ' + FONT; g.fillText('21:47', w / 2, 40);
    g.font = '500 24px ' + FONT; g.fillText('+6\u00b0C', w / 2, 86);
    g.fillStyle = '#9fb0bc'; g.fillRect(28, 108, w - 56, 2);
    g.fillStyle = '#c4d994'; g.font = '500 25px ' + FONT; g.fillText('TRIP A  214.6', w / 2, 134);
    g.fillText('87412 mi', w / 2, 168);
  });
}
// The face follows the arc of the aluminium panel. Coordinates below are
// pixels on that unrolled surface. The same anchors locate the 3D controls.
export const STACK = { W:480, H:1024, knobs:{
  volume:[90,325,42], tune:[390,325,42], tempL:[98,659,39], tempR:[382,659,39]
}};
function stackTex() {
  const {W,H}=STACK;
  return canvasTex(W*2,H*2,g=>{
    g.scale(2,2);
    const grad=g.createLinearGradient(0,0,W,0);
    for (const [x,c] of [[0,'#9f9e9b'],[.06,'#cac9c6'],[.46,'#abaead'],[.9,'#c4c5c4'],[1,'#969996']])
      grad.addColorStop(x,c);
    g.fillStyle=grad; g.fillRect(0,0,W,H);
    for(let i=0;i<H;i++){
      g.fillStyle='rgba(40,38,36,'+(.034+.029*Math.sin(i*43.13))+')';
      g.fillRect(0,i,W,.6);
    }
    const fill=(x,y,w,h,r,c)=>{rr2(g,x,y,w,h,r);g.fillStyle=c;g.fill();};
    const text=(s,x,y,size=14,c='#eceee8')=>{
      g.fillStyle=c;g.textAlign='center';g.textBaseline='middle';
      g.font='600 '+size+'px '+FONT;g.fillText(s,x,y);
    };
    // A dark, tapered switch strip below the radio recess.
    g.beginPath();g.moveTo(156,204);g.lineTo(324,204);g.lineTo(299,800);
    g.quadraticCurveTo(299,820,282,820);g.lineTo(198,820);
    g.quadraticCurveTo(181,820,181,800);g.closePath();g.fillStyle='#131619';g.fill();
    function row(y,h,labels,size=14){
      const w=(158-(y-215)*.08)/labels.length;
      labels.forEach((label,i)=>{
        const x=240+(i-(labels.length-1)/2)*w;
        fill(x-w/2+1,y-h/2+1,w-2,h-2,2,'#34373a');
        fill(x-w/2+3,y-h/2+1,w-6,1.6,.7,'#6c7072');
        text(label,x,y+1,size);
      });
    }
    row(240,28,['AM/FM','▲','CD'],12);
    for (const [i,a] of [['1','2','3'],['4','5','6'],['7','8','9'],['✱','0','#']].entries())
      row(271+34*i,34,a,18);
    row(411,40,['PHONE','MENU'],11);
    row(452,40,['','']);row(493,40,['ENTER','EXIT'],11);
    row(530,31,['◀◀','▶▶']);
    row(565,35,['AUTO','↻'],12);row(600,35,['−','FAN','+'],14);
    for (let i=0;i<3;i++)row(638+i*36,36,['','']);
    // Silhouette on the three air distribution keys.
    g.strokeStyle='#d7dad9';g.lineWidth=3;g.lineCap='round';
    g.beginPath();g.arc(261,636,10,0,2*Math.PI);g.stroke();
    g.beginPath();g.moveTo(260,653);g.lineTo(250,681);g.lineTo(229,681);
    g.lineTo(216,704);g.moveTo(271,654);g.quadraticCurveTo(262,701,235,691);
    g.lineTo(226,708);g.stroke();
    for(let i=0;i<3;i++)text('›',202,637+i*36,25);
    row(746,33,['AC','OFF']);row(781,34,['L','R']);row(806,14,['','']);
  });
}
function dialCap(name) {
  return new THREE.MeshStandardMaterial({roughness:.55,map:canvasTex(160,160,g=>{
    g.fillStyle='#323437';g.fillRect(0,0,160,160);g.textAlign='center';
    const temp=name.startsWith('temp');
    const arc=(c,a,b,r,w)=>{g.beginPath();g.arc(80,80,r,a,b);g.strokeStyle=c;g.lineWidth=w;g.stroke();};
    arc('#afb2b4',0,Math.PI*2,74,3);
    g.fillStyle='#eee';
    if(temp){
      arc('#63b2db',3.56,4.7,58,7);arc('#ec7057',4.73,5.87,58,7);
      g.fillRect(76,37,8,39);g.font='bold 28px '+FONT;g.fillText('°C',80,111);
    }else{
      g.font='bold 25px '+FONT;g.fillText(name==='volume'?'POWER':'TUNING',80,74);
      g.font='20px '+FONT;g.fillText(name==='volume'?'VOLUME':'SOUND',80,102);
    }
  })});
}
// The front squabs and backrests share a panel width, with different
// cross seams. See research/Interior.md for the trim assumptions.
const SEAMS={cushion:[.24,.74],back:[.35,.75],head:[]};
function seatTex(kind) {
  return canvasTex(512,512,(g,w,h)=>{
    const head=kind==='head', edge=head?40:102;
    g.fillStyle='#303032';g.fillRect(0,0,w,h);
    const panels=[0,...SEAMS[kind].map(t=>(1-t)*h).reverse(),h];
    for(let i=1;i<panels.length;i++){
      const y=panels[i-1],end=panels[i];
      const gr=g.createLinearGradient(0,y,0,end);
      gr.addColorStop(0,'#282729');gr.addColorStop(.13,'#3a393a');
      gr.addColorStop(.58,'#39383a');gr.addColorStop(.94,'#333234');gr.addColorStop(1,'#242326');
      g.fillStyle=gr;g.fillRect(edge,y,w-2*edge,end-y);
    }
    const line=(x0,y0,x1,y1,colour,width,dash=[])=>{
      g.beginPath();g.moveTo(x0,y0);g.lineTo(x1,y1);g.lineWidth=width;
      g.setLineDash(dash);g.strokeStyle=colour;g.stroke();
    };
    for(const x of [edge,w-edge]){
      const k=x===edge?-1:1;
      line(x,0,x,h,'#131214',4);
      line(x+3*k,0,x+3*k,h,'#464447',2);
      for(const offset of [5,9])line(x+offset*k,0,x+offset*k,h,'#777578',1,[4,2]);
    }
    for(const y of panels.slice(1,-1)){
      line(edge,y,w-edge,y,'#141416',3);
      line(edge,y+3,w-edge,y+3,'#545254',1.5);
    }
    // Low-contrast leather grain with its own deterministic sequence.
    const pixels=g.getImageData(0,0,w,h),d=pixels.data;
    let seed=219;
    for(let i=0;i<d.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const n=(seed/4294967296-.5)*11;
      d[i]+=n; d[i+1]+=n; d[i+2]+=n;
    }
    g.putImageData(pixels,0,0);
  });
}
function upholstery(kind) {
  const map=seatTex(kind);
  return new THREE.MeshStandardMaterial({map,roughness:.54,bumpMap:map,bumpScale:.0016});
}
function crease(kind,lateral,t) {
  const groove=x=>Math.exp(-((x/.024)**2));
  const inset=1-sstep(.29,.315,lateral);
  return .006*groove(lateral-.30)+.005*inset*SEAMS[kind].reduce((a,v)=>a+groove(t-v),0);
}
// gear knob top: 5-speed pattern with reverse beyond fifth
function knobTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e6e6e2'; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(34, 50); g.lineTo(34, 78); g.moveTo(64, 50); g.lineTo(64, 78); g.moveTo(94, 50); g.lineTo(94, 78); g.moveTo(34, 64); g.lineTo(94, 64); g.stroke();
    g.fillStyle = '#e6e6e2'; g.font = '700 22px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('1', 34, 36); g.fillText('3', 64, 36); g.fillText('5', 94, 36); g.fillText('2', 34, 93); g.fillText('4', 64, 93); g.fillText('R', 94, 93);
  });
}

// ================================================================= materials local to the interior
function makeMats() {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const T = {};
  T.speedTex = dialTex('speed'); T.revTex = dialTex('rev'); T.infoTex = infoTex();
  const mm = {
    dialS: S({ color: 0xffffff, map: T.speedTex, emissive: 0xffffff, emissiveMap: T.speedTex, emissiveIntensity: 0, roughness: 0.55 }),
    dialR: S({ color: 0xffffff, map: T.revTex, emissive: 0xffffff, emissiveMap: T.revTex, emissiveIntensity: 0, roughness: 0.55 }),
    info: S({ color: 0xffffff, map: T.infoTex, emissive: 0xffffff, emissiveMap: T.infoTex, emissiveIntensity: 0, roughness: 0.3 }),
    needle: S({ color: 0xdc3226, emissive: 0xff2c14, emissiveIntensity: 0.15, roughness: 0.4 }),
    stack: S({ color: 0xffffff, map: stackTex(), metalness: 0.35, roughness: 0.42 }),
    cushion: upholstery('cushion'), back: upholstery('back'), head: upholstery('head'),
    knobTop: S({ color: 0xffffff, map: knobTex(), roughness: 0.5 }),
    ink: S({ color: 0x050506, roughness: 0.9, side: THREE.DoubleSide }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide }),
    pillar: S({ color: 0x77767a, roughness: 0.82, side: THREE.DoubleSide }),
    trimDark: S({ color: 0x232427, roughness: 0.78, side: THREE.DoubleSide }),
    belt: S({ color: 0x2b2c30, roughness: 0.85, side: THREE.DoubleSide }),
    mirror: S({ color: 0xd7dce0, metalness: 1, roughness: 0.03 }),
    green: S({ color: 0x0b2a12, emissive: 0x2cff4a, emissiveIntensity: 0, roughness: 0.4 }),
    blue: S({ color: 0x0a1630, emissive: 0x3a7dff, emissiveIntensity: 0, roughness: 0.4 }),
    hazard: S({ color: 0x8a1410, emissive: 0xff2a10, emissiveIntensity: 0, roughness: 0.4 }),
    amberLed: S({ color: 0x3a2408, emissive: 0xffa020, emissiveIntensity: 0, roughness: 0.4 }),
    lamp: S({ color: 0xe8e6de, emissive: 0xfff1d0, emissiveIntensity: 0, roughness: 0.3, transparent: true, opacity: 0.92 }),
    white: S({ color: 0xeeeeee, roughness: 0.5 }),
    rubberPad: S({ color: 0x1a1a1b, roughness: 0.9 }),
    cluster: S({ color: 0x0a0a0b, roughness: 0.45 }),
  };
  return mm;
}

// rounded rectangle outline (counter-clockwise), centred
function rrect(hw, hh, r, n = 5) {
  r = Math.min(r, hw - 1e-4, hh - 1e-4);
  const pts = [];
  for (const [cx, cy, a0] of [[hw - r, hh - r, 0], [-hw + r, hh - r, Math.PI / 2], [-hw + r, -hh + r, Math.PI], [hw - r, -hh + r, Math.PI * 1.5]])
    for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return pts;
}
// flat 2D polygon mesh in a local XY plane
function flat(p, mat, pts, x = 0, y = 0, z = 0) {
  return addMesh(p, new THREE.ShapeGeometry(shape(pts)), mat, x, y, z);
}

// ================================================================= build entry point
export function buildInterior(ctx) {
  const root = ctx.root;
  const mm = makeMats();
  const K = { root, mm, A: {} };
  dashboard(K);
  instruments(K);
  centreStack(K);
  steering(K);
  pedals(K);
  centreConsole(K);
  frontSeats(K);
  rearSeats(K);
  seatBelts(K);
  floorTrim(K);
  roofTrim(K);
  pillarTrims(K);
  loadArea(K);
  keepInside(['in_headliner','in_grabhandles','in_visors','in_courtesy','in_pillar_a','in_pillar_b','in_pillar_c','in_pillar_d','in_boot_trims','in_boot_sill','in_loadfloor','in_loadcover','in_belts_rear','in_belt_drv','in_belt_pas','in_mirror']);
  // merge the static meshes inside each moving group
  const A = K.A;
  for (const g of [A.wheel, A.stalks.ind, A.stalks.wipe, A.clutch, A.brake, A.accel, A.gear.lever, A.handbrake, A.key, A.lightKnob]) bake(g);
  const st = { gx: 0, gz: 0, temp: 0, fuel: 0, lit: 0 };
  return { update: (state, dt) => updateInterior(K, st, state, dt || 0.016) };
}

// ================================================================= dashboard
// cross-section of the dash in the X-Y plane, from the windscreen base over the top, down the face,
// under the dash and up the bulkhead side
const DASH_G = [[0.935, 0.955], [0.90, 0.968], [0.80, 0.988], [0.70, 1.0], [0.625, 1.0], [0.592, 0.99], [0.575, 0.968], [0.567, 0.93],
  [0.566, 0.88], [0.570, 0.82], [0.580, 0.74], [0.595, 0.66], [0.612, 0.60], [0.64, 0.57], [0.70, 0.556], [0.82, 0.56], [0.90, 0.60], [0.915, 0.76]];
function dashProfile(kind, z = 0) {
  const P = DASH_G.map((p) => p.slice());
  // tuck the leading edge under the windscreen base, which sweeps back towards the A-pillars
  const q = (z / 0.78) ** 2, xb = 0.955 - 0.075 * q, yb = 0.978 + 0.008 * q;
  P[0] = [xb - 0.012, yb - 0.026]; P[1] = [xb - 0.048, yb - 0.013];
  if (kind === 'c') { // centre: open storage space behind the floating stack
    P[8] = [0.568, 0.895]; P[9] = [0.60, 0.886]; P[10] = [0.70, 0.884]; P[11] = [0.712, 0.80]; P[12] = [0.716, 0.66];
    P[13] = [0.72, 0.54]; P[14] = [0.74, 0.50]; P[15] = [0.84, 0.50]; P[16] = [0.90, 0.56];
  } else if (kind === 'k') { // instrument recess under the binnacle hood
    P[3] = [0.70, 0.995]; P[4] = [0.69, 0.95]; P[5] = [0.64, 0.938]; P[6] = [0.594, 0.928]; P[7] = [0.573, 0.905]; P[8] = [0.567, 0.872];
  }
  return P;
}
// x of the dash face at height y (generic sections), and the dash top height at x
const faceX = mono([[0.57, 0.64], [0.60, 0.612], [0.66, 0.595], [0.74, 0.58], [0.82, 0.570], [0.88, 0.566], [0.93, 0.567], [0.968, 0.575], [0.99, 0.592]]);
const dashTopY = mono([[0.575, 0.968], [0.592, 0.99], [0.625, 1.0], [0.70, 1.0], [0.80, 0.988], [0.90, 0.968], [0.935, 0.955]]);

function dashboard(K) {
  const { root, mm } = K;
  const P = part('in_dash', 'Dashboard', 'interior',
    'The moulded dashboard runs the width of the car under the windscreen. Its soft-touch upper skin covers the passenger airbag, the heater ducts and a steel cross-car beam that also carries the steering column.',
    root, { explode: V(0.35, 0.12, 0) });
  const secs = [[-0.738, 'g', 0.9], [-0.734, 'g', 0.965], [-0.724, 'g', 0.99], [-0.70, 'g'], [-0.64, 'g'], [-0.54, 'g'], [-0.44, 'g'], [-0.34, 'g'], [-0.24, 'g'],
    [-0.155, 'g'], [-0.155, 'g'], [-0.137, 'c'], [-0.137, 'c'], [-0.07, 'c'], [0, 'c'], [0.07, 'c'], [0.137, 'c'], [0.137, 'c'], [0.155, 'g'], [0.155, 'g'],
    [0.19, 'g'], [0.215, 'k'], [0.29, 'k'], [0.37, 'k'], [0.45, 'k'], [0.525, 'k'], [0.55, 'g'], [0.62, 'g'], [0.70, 'g'],
    [0.724, 'g', 0.99], [0.734, 'g', 0.965], [0.738, 'g', 0.9]];
  const rows = secs.map(([z, kind, f = 1]) => {
    let pr = dashProfile(kind, z);
    if (f < 1) { const cx = 0.75, cy = 0.80; pr = pr.map(([x, y]) => [cx + (x - cx) * f, cy + (y - cy) * f]); }
    return pr.map(([x, y]) => [x, y, z]);
  });
  surf(P, M.dash, rows, { wrap: true, caps: true });

  // binnacle hood over the instruments
  const hb = z => Math.sqrt(Math.max(0,1-((z-.37)/.22)**2));
  const hood = (z) => {
    const b = hb(z), q = (x, h) => [x, dashTopY(x) - 0.003 + h * b, z];
    return [q(0.80, 0.0), q(0.75, 0.075), q(0.70, 0.112), q(0.65, 0.124), q(0.62, 0.122), q(0.603, 0.115), q(0.594, 0.105),
      q(0.60, 0.097), q(0.625, 0.107), q(0.665, 0.111), q(0.72, 0.1), q(0.77, 0.045)];
  };
  const hz = []; for (let i = 0; i <= 44; i++) hz.push(.37-.22*Math.cos(Math.PI*i/44));
  surf(P, M.dash, hz.map(hood), { wrap: true, caps: true });

  // demister slots along the windscreen base, speaker grilles, sun sensor
  for (let i = 0; i < 18; i++) {
    const z = -0.46 + i * 0.054;
    box(P, mm.ink, 0.03, 0.003, 0.042, 0.905, dashTopY(0.905) + 0.0005, z, 0, 0, Math.atan(0.13));
  }
  for (const s of [-1, 1]) {
    const g = grp(P, 0.85, dashTopY(0.85) + 0.0012, s * 0.62); g.rotation.z = Math.atan(0.2);
    const e = new THREE.Mesh(new THREE.CircleGeometry(0.05, 28), M.grilleMesh); e.scale.set(0.75, 1, 1); e.rotation.x = -Math.PI / 2; g.add(e);
  }
  sph(P, mm.ink, 0.009, 0.89, dashTopY(0.89) - 0.002, 0.0, 12);

  // glovebox outline (the lid itself is its own part)
  const gb = part('in_glovebox', 'Glovebox', 'interior',
    'Lockable storage on the passenger side. It is lit inside and, on many cars, cooled by an air conditioning vent; the owner\'s manual and service book usually live here.',
    root, { explode: V(-0.12, -0.04, -0.06) });
  const lidRows = (inset, off) => {
    const out = [];
    for (let i = 0; i <= 14; i++) {
      const z = -0.60 + inset + ((0.40 - 2 * inset) * i) / 14, row = [];
      const ez = Math.min(i, 14 - i) / 14;
      for (let j = 0; j <= 8; j++) {
        const y = 0.805 - inset - ((0.20 - 2 * inset) * j) / 8;
        const ey = Math.min(j, 8 - j) / 8, e = Math.min(1, Math.min(ez, ey) * 6);
        row.push([faceX(y) - off * Math.sqrt(e), y, z]);
      }
      out.push(row);
    }
    return out;
  };
  surf(P, mm.ink, lidRows(-0.004, 0.0012), {});
  surf(gb, M.dash, lidRows(0, 0.0045), { inside: [0.8, 0.7, -0.4] });
  const latch = facing(gb, faceX(.742)-.007, .742, -.402, [-1,.15,0]);
  rbox(latch, mm.ink, .123,.068,.006,.008, 0,0,0);
  rbox(latch, mm.trimDark,.119,.041,.009,.005, 0,.011,.003);
  rbox(latch, M.dash,.117,.010,.012,.003, 0,-.012,.004);
  cyl(latch, M.aluTrim,.008,.008,.003,'z',0,.012,.008,24);
  box(latch, mm.ink,.002,.009,.001,0,.012,.01);

  // The rectangular outer outlets mirror the centre pair. Each has a
  // recessed black throat, seven horizontal vanes and a knurled shutoff.
  const vp=part('in_vents','Air vents','interior',
    'Each vent has an aiming tab on the horizontal vanes and a thumb wheel for closing the air supply.',
    root,{explode:V(-.08,.06,0)});
  const vents=facing(vp,faceX(.93)-.005,.93,0,[-1,.052,0]);
  rbox(vents,mm.ink,.274,.088,.009,.009,0,0,0);
  rbox(vents,mm.trimDark,.270,.084,.009,.008,0,0,.002);
  for (const s of [-1,1]) for(const outer of [false,true]) {
    const y=outer?.926:.93, w=outer?.088:.098, h=.065;
    const g=outer?facing(vp,faceX(y)-.004,y,s*.651,[-1,.063,-s*.08]):grp(vents,s*.065,0,0);
    if(outer){
      rbox(g,mm.ink,.126,.089,.009,.009,-s*.011,0,0);
      rbox(g,mm.trimDark,.123,.086,.01,.007,-s*.011,0,.002);
    }
    const frame=shape(rrect(w/2+.003,h/2+.003,.007),[rrect(w/2,h/2,.004)]);
    extrude(g,M.aluTrim,frame,.004,'z',0,0,.008);
    rbox(g,mm.ink,w,h,.005,.002,0,0,.008);
    for(let j=-2;j<=2;j++) box(g,M.plastic,.0016,h-.004,.002, j*w/6,0,.011);
    for(let j=-3;j<=3;j++) {
      rbox(g,M.plasticGrey,w-.002,.0022,.009,.001,0,j*.009,.014,-.23);
      box(g,mm.trimDark,w-.004,.001,.001,0,j*.009+.001,.0185);
    }
    rbox(g,M.aluTrim,.024,.007,.011,.003,0,0,.021);
    const x=outer?-s*.058:s*.059;
    rbox(g,mm.ink,.013,.042,.005,.0025,x,0,.008);
    rbox(g,M.plasticGrey,.009,.036,.008,.004,x,0,.010);
    for(let j=-3;j<=3;j++)box(g,j?mm.trimDark:M.aluTrim,.008,.0018,.002,x,j*.004,.014);
  }
  // hazard switch between the centre vents
  const hz2 = part('in_hazard', 'Hazard warning switch', 'interior', 'Press to flash all the indicators together. It works with the ignition off.', root, { explode: V(-0.1, 0.05, 0) });
  const hg = facing(hz2, faceX(0.93) - 0.013, 0.948, 0, [-1, 0.05, 0]);
  rbox(hg, M.plastic, 0.02, 0.03, 0.012, 0.003, 0, 0, 0.005);
  const tri = flat(hg, K.mm.hazard, [[0, 0.008], [-0.007, -0.005], [0.007, -0.005]], 0, 0, 0.0115);
  K.A.hazard = tri.material;

  // light switch panel to the right of the steering wheel
  const ls = part('in_lightswitch', 'Light switch panel', 'interior',
    'Rotary switch for the side lights and dipped headlights, with buttons for the front and rear fog lights. The thumb wheel sets the headlight beam height for load.',
    root, { explode: V(-0.1, 0, 0.05) });
  const lg = facing(ls, faceX(0.80) - 0.002, 0.80, 0.655, [-1, 0.12, 0]);
  rbox(lg, M.plastic, 0.085, 0.075, 0.006, 0.008, 0, 0, 0.002);
  ring(lg, M.aluTrim, 0.019, 0.024, 0.004, 'z', -0.012, 0.006, 0.006, 28);
  const knob = dyn(grp(lg, -0.012, 0.006, 0.006));
  cyl(knob, M.plasticGrey, 0.018, 0.017, 0.014, 'z', 0, 0, 0.007, 28);
  box(knob, M.aluTrim, 0.004, 0.022, 0.006, 0, 0, 0.015);
  box(knob, mm.white, 0.0015, 0.006, 0.001, 0, 0.012, 0.0145);
  K.A.lightKnob = knob;
  for (let i = 0; i < 2; i++) rbox(lg, M.plasticGrey, 0.016, 0.012, 0.006, 0.002, 0.024, 0.016 - i * 0.02, 0.006);
  cyl(lg, M.plasticGrey, 0.01, 0.01, 0.006, 'x', -0.012, -0.028, 0.006, 16);

  // ignition switch with key, beside the steering column
  const ig = part('in_ignition', 'Ignition switch and key', 'interior',
    'Key-operated ignition lock beside the steering column. Turning the key to position II switches on the electrics and turning it further operates the starter; the key contains an immobiliser transponder.',
    root, { explode: V(-0.1, 0, 0.08) });
  const kg = facing(ig, faceX(.842) - .008, .842, .154, [-1, .14, .15]);
  ring(kg, M.aluTrim, 0.014, 0.023, 0.009, 'z', 0, 0, 0.0045, 24);
  cyl(kg, M.plastic, .014, .014, .009, 'z', 0, 0, .005, 24);
  const key = dyn(grp(kg, 0, 0, 0.006));
  box(key, M.steel, 0.002, 0.007, 0.012, 0, 0, 0.002);
  rbox(key, M.plastic, .029, .041, .031, .007, 0, 0, .022);
  for(let i=-1;i<=1;i++)rbox(key,mm.trimDark,.013,.008,.002,.001,0,i*.010,.038);
  sph(key,mm.hazard,.0016,.009,.012,.038,8);
  K.A.key = key;
}

// ================================================================= instrument cluster
const CL = { pos: [0.666, 1.014, 0.37], tilt: 14 * D2R, R: 0.052, dx: 0.085 };
function instruments(K) {
  const { root, mm } = K;
  const P = part('in_cluster', 'Instrument cluster', 'interior',
    'Speedometer reading in mph with a km/h inner scale, rev counter, coolant temperature and fuel gauges, plus a central display for the trip computer, clock and odometer. The needles are driven by stepper motors.',
    root, { explode: V(-0.2, 0.06, 0), specs: [['Speedometer', '0-160 mph'], ['Rev counter', '0-8000 rpm'], ['Red line', '6500 rpm']] });
  const g = facing(P, CL.pos[0], CL.pos[1], CL.pos[2], [-Math.cos(CL.tilt), Math.sin(CL.tilt), 0]);
  extrude(g, mm.cluster, shape(rrect(0.158, 0.064, 0.03)), 0.01, 'z', 0, 0, -0.004);
  K.A.needles = {};
  for (const [kind, sx] of [['speed', -1], ['rev', 1]]) {
    const x = sx * CL.dx;
    addMesh(g, new THREE.CircleGeometry(CL.R, 56), kind === 'speed' ? mm.dialS : mm.dialR, x, 0, 0.0012);
    torus(g, M.chrome, CL.R + 0.0012, 0.0018, 'z', x, 0, 0.0015, 56, 6);
    const n = dyn(grp(g, x, 0, 0.0045));
    flat(n, mm.needle, [[-0.0016, -0.011], [0.0016, -0.011], [0.0007, 0.047], [-0.0007, 0.047]]);
    cyl(g, mm.cluster, 0.0062, 0.0062, 0.004, 'z', x, 0, 0.006, 20);
    const sy = DIAL.SUBY * (252 / 256) * CL.R;
    const sn = dyn(grp(g, x, sy, 0.004));
    flat(sn, mm.needle, [[-0.0011, -0.002], [0.0011, -0.002], [0.0005, 0.0145], [-0.0005, 0.0145]]);
    cyl(g, mm.cluster, 0.0028, 0.0028, 0.003, 'z', x, sy, 0.005, 14);
    K.A.needles[kind] = n; K.A.needles[kind + 'Sub'] = sn;
  }
  // central display and warning lights
  addMesh(g, new THREE.PlaneGeometry(0.05, 0.0375), mm.info, 0, -0.004, 0.0012);
  const gl = mm.green.clone(), gr = mm.green.clone();
  flat(g, gl, [[-0.026, 0.035], [-0.018, 0.041], [-0.018, 0.029]], 0, 0, 0.0012);
  flat(g, gr, [[0.026, 0.035], [0.018, 0.041], [0.018, 0.029]], 0, 0, 0.0012);
  addMesh(g, new THREE.CircleGeometry(0.0045, 16), mm.blue, 0, 0.037, 0.0012);
  K.A.tellL = gl; K.A.tellR = gr; K.A.tellBeam = mm.blue;
  addMesh(g, new THREE.ShapeGeometry(shape(rrect(0.155, 0.062, 0.028))), mm.lens, 0, 0, 0.02);
}

// ================================================================= floating centre stack
const STK = { prof: [[0.586, 0.893], [0.582, 0.84], [0.576, 0.78], [0.568, 0.72], [0.556, 0.66], [.538,.603], [.516,.563], [.487,.54], [.448,.530], [.390,.528]], hw: 0.105, t: 0.022 };
function stackFrame() {
  const pts = spline2(STK.prof, 40);
  const at = (v) => { // point and normal (towards the cabin) at arc fraction v
    const f = clamp(v, 0, 1) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), t = f - i;
    const a = pts[i], b = pts[i + 1], x = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t);
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    return { x, y, nx: dy / l, ny: -dx / l };
  };
  return at;
}
function centreStack(K) {
  const { root, mm } = K;
  const at = stackFrame();
  const P = part('in_stack', 'Floating centre stack', 'interior',
    'A slim panel that stands clear of the dashboard with an open storage space behind it, a signature of this generation of Volvo. It carries the audio unit, phone keypad and climate controls.',
    root, { explode: V(-0.3, 0.02, 0) });
  // slab (solid) behind the printed face
  const NV = 30, rows = [];
  for (let i = 0; i <= NV; i++) {
    const f = at(i / NV), t = STK.t, hw = STK.hw, b = 0.004;
    const pr = [[0, -hw + b], [0, hw - b], [-b, hw], [-t + b, hw], [-t, hw - b], [-t, -hw + b], [-t + b, -hw], [-b, -hw]];
    rows.push(pr.map(([o, z]) => [f.x + f.nx * o, f.y + f.ny * o, z]));
  }
  surf(P, M.aluTrim, rows, { wrap: true, caps: true });
  // printed face, split between the audio unit (top) and the climate panel (bottom)
  const AU = part('in_audio', 'Audio unit and keypad', 'interior',
    'Radio and CD player built into the top of the centre stack, with volume and tuning knobs flanking the preset keys below the display. The phone-style keypad selects presets and, on cars with a phone, dials numbers.',
    root, { explode: V(-0.42, 0.1, 0) });
  const CC = part('in_climate', 'Climate control panel', 'interior',
    'Temperature knobs for each side, fan speed keys and buttons that choose where the air goes, plus air conditioning, recirculation and demist controls.',
    root, { explode: V(-0.42, -0.06, 0) });
  const face = (parent, v0, v1) => {
    const nv = Math.max(2, Math.round((v1 - v0) * 40)), nu = 6, rws = [], uvs = [];
    for (let i = 0; i <= nv; i++) {
      const v = lerp(v0, v1, i / nv), f = at(v), row = [];
      for (let j = 0; j <= nu; j++) { const z = -STK.hw + (2 * STK.hw * j) / nu; row.push([f.x + f.nx * 0.0008, f.y + f.ny * 0.0008, z]); uvs.push(j / nu, 1 - v); }
      rws.push(row);
    }
    const geo = surfGeo(rws, { inside: [0.8, 0.7, 0] });
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return addMesh(parent, geo, mm.stack);
  };
  face(AU, 0, 0.506); face(CC, 0.506, 1);
  const mount=(parent,px,py)=>{
    const f=at(py/STACK.H);
    return facing(parent,f.x+f.nx*.001,f.y+f.ny*.001,
      STK.hw*(2*px/STACK.W-1),[f.nx,f.ny,0]);
  };
  // Recess the LCD below the disc slot. The readout is illustrative.
  const radio=mount(AU,240,116);
  rbox(radio,mm.ink,.193,.095,.008,.005,0,0,.001);
  extrude(radio,mm.trimDark,shape(rrect(.095,.046,.005),[rrect(.083,.037,.003)]),
    .011,'z',0,0,.008,.001);
  rbox(radio,M.plasticGrey,.164,.014,.013,.002,0,.012,.009);
  rbox(radio,mm.ink,.15,.005,.003,.001,0,.025,.006);
  const lcd=new THREE.MeshStandardMaterial({roughness:.28,map:canvasTex(768,180,g=>{
    g.fillStyle='#111812';g.fillRect(0,0,768,180);
    g.textBaseline='middle';g.fillStyle='#aec6af';g.font='40px monospace';
    g.fillText('FM1',26,48);g.fillText('P3',675,48);
    g.font='58px monospace';g.fillText('88.40 MHz',227,63);
    g.font='36px monospace';g.fillText('21°    AUTO           AC    21°',28,145);
  })});
  addMesh(radio,new THREE.PlaneGeometry(.154,.036),lcd,0,-.016,.006);
  const nav=mount(AU,240,446);
  cyl(nav,mm.ink,.018,.018,.005,'z',0,0,.003,32);
  ring(nav,M.satin,.013,.014,.004,'z',0,0,.005,32);
  cyl(nav,M.plasticGrey,.012,.013,.008,'z',0,0,.004,32);
  for(let i=0;i<4;i++){
    const g=grp(nav);g.rotation.z=i*Math.PI/2;
    flat(g,mm.white,[[-.002,.0145],[.002,.0145],[0,.017]],0,0,.0075);
  }
  for(const [name,[x,y,rp]] of Object.entries(STACK.knobs)){
    const g=mount(name.startsWith('temp')?CC:AU,x,y), r=rp*2*STK.hw/STACK.W;
    cyl(g,mm.ink,r*1.13,r*1.14,.005,'z',0,0,.002,36);
    cyl(g,M.plasticGrey,r,r*1.03,.015,'z',0,0,.009,36);
    torus(g,M.satin,r*.91,.0009,'z',0,0,.016,36,6);
    addMesh(g,new THREE.CircleGeometry(r*.88,36),dialCap(name),0,0,.0166);
  }
}

// ================================================================= steering wheel, column and stalks
const SW = { c: [0.40, 0.909, 0.37], tilt: 23 * D2R, R: 0.173 };
// frame at the wheel centre: wheel in the local XY plane, +Z back along the column towards the driver, +X = driver's right
const colFrame = (parent) => facing(parent, 0, 0, 0, [-Math.cos(SW.tilt), Math.sin(SW.tilt), 0]);
function steering(K) {
  const { root, mm } = K;
  const P = part('in_wheel', 'Steering wheel', 'interior',
    'Leather-rimmed three-spoke wheel with the driver\'s airbag in the centre pad. It turns about fifteen times as far as the front wheels, a little under three turns lock to lock.',
    root, { pos: V(...SW.c), explode: V(-0.35, 0.05, 0), specs: [['Diameter', 'about 380 mm'], ['Steering ratio', 'about 15:1']] });
  const f = colFrame(P);
  const spin = dyn(grp(f));
  K.A.wheel = spin;
  // The early three-spoke wheel has palm swells, a wide solid lower
  // spoke and a tapered centre pad. Dimensions are photo proportions.
  const rimRows = [], seam = [];
  for (let i=0;i<=112;i++) {
    const t=i*Math.PI/56, c=Math.cos(t), s=Math.sin(t);
    const grip=.005*Math.exp(-(((Math.abs(s)-.27)/.16)**2));
    const row=[];
    for (let j=0;j<18;j++) {
      const a=j*Math.PI/9, r=SW.R-grip/2+(.017+grip/2)*Math.cos(a);
      row.push([c*r,s*r,(.017+grip*.5)*Math.sin(a)]);
    }
    rimRows.push(row);
    seam.push(row[8]);
  }
  surf(spin, M.leather, rimRows, {wrap:true,flip:true});
  tube(spin,mm.trimDark,seam,.00095,112,5,true);
  for (const side of [-1,1]) {
    for (const a of [-.93,.77]) {
      const t=side>0?a:Math.PI-a;
      const join=torus(spin,mm.ink,.0171,.00085,'y',SW.R*Math.cos(t),SW.R*Math.sin(t),0,24,6);
      join.rotation.z=t;
    }
    // Thumb rest runs into the rim above each switch pack.
    const arm = [[.051,.037,-.044,.029],[.09,.033,-.032,.026],
      [.125,.029,-.021,.022],[.144,.03,-.02,.019],[.156,.048,-.032,.014],[.168,.055,-.04,.008]];
    surf(spin,M.leather,arm.map(([x,y0,y1,z])=>rrect((y0-y1)/2,.017,.011)
      .map(([y,h])=>[x*side,(y0+y1)/2+y,z-.017+h])),{wrap:true,caps:true});
    const pad=grp(spin,side*.11,.002,.024);
    pad.rotation.y=side*.12;
    pad.rotation.z=-side*.065;
    rbox(pad,mm.ink,.052,.055,.011,.005,0,0,.002);
    const button=(x,y,w,h,label)=>{
      rbox(pad,mm.trimDark,w,h,.008,.0025,x,y,.007);
      if (!label) return;
      const map=canvasTex(144,64,(g,W,H)=>{
        g.fillStyle='#303235';g.fillRect(0,0,W,H);
        g.fillStyle='#e3e7e8';g.textAlign='center';g.textBaseline='middle';
        g.font='bold '+(label.length>2?28:43)+'px '+FONT;
        g.fillText(label,W/2,H/2);
      });
      addMesh(pad,new THREE.PlaneGeometry(w-.003,h-.003),
        new THREE.MeshStandardMaterial({map,roughness:.54}),x,y,.0112);
    };
    button(0,.0165,.046,.015,side<0?'CRUISE':'');
    const legends=side<0?['+','0','−','↻']:['◀◀','+','▶▶','−'];
    legends.forEach((l,j)=>button(j%2?.012:-.012,j<2?-.0005:-.017,.0228,.0153,l));
  }
  // Tapered loft instead of a separate bar suspended below the hub.
  const shield=[[-.172,.029,.009],[-.161,.038,.021],[-.146,.043,.027],
    [-.121,.046,.031],[-.081,.056,.037],[-.048,.071,.046],
    [-.026,.083,.051],[.002,.084,.054],[.033,.084,.053],[.043,.08,.048],
    [.048,.067,.042],[.05,.032,.036]];
  surf(spin,M.dash,shield.map(([y,w,z])=>rrect(w,(z+.012)/2,.012,7)
    .map(([x,d])=>[x,y,d+(z-.012)/2+.004*(1-(x/w)**2)])),{wrap:true,caps:true});
  cyl(spin, M.plastic, .062, .05, .05, 'z', 0, 0, -.018, 32);
  // The iron mark and enamel bar are part of the spinning airbag cover.
  const badge=grp(spin,0,.009,.058);
  cyl(badge,mm.ink,.0178,.0178,.0016,'z',0,0,0,40);
  torus(badge,M.chrome,.016,.00165,'z',0,0,.0013,40,8);
  flat(badge,M.aluTrim,[[.008,.012],[.014,.018],[.011,.021],[.021,.021],[.021,.011],[.018,.014],[.012,.008]],0,0,.0015);
  addMesh(badge,new THREE.PlaneGeometry(.035,.0083),enamelBar(),0,0,.0032);
  const stamp=canvasTex(256,40,(g,w,h)=>{
    g.fillStyle='#303236';g.textAlign='center';g.textBaseline='middle';
    g.font='bold 29px '+FONT;g.fillText('SRS AIRBAG',w/2,h/2);
  });
  const label=addMesh(spin,new THREE.PlaneGeometry(.039,.006),
    new THREE.MeshStandardMaterial({map:stamp,alphaTest:.5}),0,-.116,.0368);
  label.rotation.x=.15;

  // column, shroud and lower shaft
  const C = part('in_column', 'Steering column', 'interior',
    'Collapsible column that carries the wheel, with height and reach adjustment under the plastic shroud. A universal joint at the bottom links it to the intermediate shaft going through the bulkhead to the rack.',
    root, { pos: V(...SW.c), explode: V(-0.2, -0.05, 0) });
  const cf = colFrame(C);
  soft(cf, M.plastic, 0.108, 0.096, 0.21, 0.03, 0, -0.012, -0.175, [4, 4, 6], (v, nx, ny, nz) => { const t = clamp(-v.z / 0.2, 0, 1); v.x *= 1 + 0.1 * t; v.y += ny < 0 ? -0.01 * t : 0; }, 0, 0, 0);
  cyl(cf, M.steelDark, 0.022, 0.022, 0.2, 'z', 0, 0, -0.36, 16);
  cyl(cf, M.plastic, 0.03, 0.026, 0.03, 'z', 0, 0, -0.075, 20);
  const end = new THREE.Vector3(0, 0, -0.46).applyQuaternion(cf.quaternion);
  const a = [end.x, end.y, end.z], b = [0.915 - SW.c[0], 0.625 - SW.c[1], 0];
  tube(C, M.steelDark, [a, [lerp(a[0], b[0], 0.5), lerp(a[1], b[1], 0.5), 0], b], 0.012, 8, 8);
  sph(C, M.steel, 0.02, a[0], a[1], a[2], 12);
  // adjuster lever under the column
  const lev = grp(cf, 0, -0.055, -0.2); lev.rotation.x = 0.35;
  rbox(lev, M.plasticGrey, 0.018, 0.01, 0.09, 0.004, 0, 0, 0.03);

  // stalks: indicators and main beam on the left, wipers on the right (Volvo keeps them this way round in RHD cars)
  const ST = part('in_stalks', 'Indicator and wiper stalks', 'interior',
    'The left stalk works the indicators and flashes or switches the main beam, and carries the trip computer controls. The right stalk runs the wipers and washers.',
    root, { pos: V(...SW.c), explode: V(-0.25, 0.08, 0) });
  const sf = colFrame(ST);
  K.A.stalks = {};
  for (const s of [-1, 1]) {
    const piv = dyn(grp(sf, s * 0.05, 0.004, -0.088));
    const arm = grp(piv); arm.rotation.z = s * 0.12; arm.rotation.y = -s * 0.2;
    cyl(arm, M.plastic, s < 0 ? 0.0075 : 0.0058, s < 0 ? 0.0058 : 0.0075, 0.1, 'x', s * 0.05, 0, 0, 14);
    cyl(arm, M.plastic, 0.0078, 0.0078, 0.04, 'x', s * 0.118, 0, 0, 16);
    cyl(arm, M.plasticGrey, 0.0081, 0.0081, 0.008, 'x', s * 0.112, 0, 0, 16);
    sph(arm, M.plastic, 0.0078, s * 0.138, 0, 0, 12);
    K.A.stalks[s < 0 ? 'ind' : 'wipe'] = piv;
  }
}

// ================================================================= pedals
const PED = { pivot: [0.80, 0.78], clutchZ: 0.20, brakeZ: 0.345, accZ: 0.485 };
function pedals(K) {
  const { root, mm } = K;
  const [px, py] = PED.pivot;
  const box_ = part('in_pedalbox', 'Pedal box and footrest', 'interior',
    'Steel bracket bolted to the bulkhead that carries the clutch and brake pedal pivots. The brake pedal pushrod goes through to the servo, and the raised footrest on the left gives the clutch foot somewhere to rest.',
    root, { explode: V(0.05, -0.06, 0.1) });
  box(box_, M.steelDark, 0.06, 0.12, 0.3, px + 0.02, py + 0.02, 0.27);
  box(box_, M.steelDark, 0.12, 0.012, 0.3, px + 0.06, py + 0.08, 0.27);
  cyl(box_, M.steel, 0.006, 0.006, 0.3, 'z', px, py, 0.27, 10);
  for (const z of [PED.clutchZ, PED.brakeZ]) tube(box_, M.steel, [[px - 0.01, py - 0.07, z], [0.86, py - 0.05, z], [0.912, py - 0.04, z]], 0.005, 6, 6);
  const fr = grp(box_, 0.735, 0.338, 0.085); fr.rotation.z = 0.62;
  rbox(fr, mm.rubberPad, 0.17, 0.014, 0.075, 0.006, 0, 0, 0);
  for (let i = 0; i < 5; i++) box(fr, M.rubber, 0.012, 0.004, 0.065, -0.06 + i * 0.03, 0.008, 0);

  const hanging = (id, name, desc, z, padW, ex) => {
    const P = part(id, name, 'interior', desc, root, { pos: V(px, py, z), explode: ex });
    const piv = dyn(grp(P));
    const pad = [-0.145, -0.385];
    tube(piv, M.steelDark, [[0, 0, 0], [-0.02, -0.12, 0], [-0.075, -0.26, 0], [pad[0] + 0.012, pad[1] + 0.028, 0]], 0.008, 14, 8);
    cyl(piv, M.steelDark, 0.014, 0.014, 0.03, 'z', 0, 0, 0, 14);
    const pg = grp(piv, pad[0], pad[1], 0); pg.rotation.z = -0.5;
    rbox(pg, M.steelDark, 0.008, 0.06, padW - 0.01, 0.003, 0.004, 0, 0);
    rbox(pg, mm.rubberPad, 0.01, 0.068, padW, 0.004, -0.004, 0, 0);
    for (let i = 0; i < 4; i++) box(pg, M.rubber, 0.003, 0.004, padW - 0.012, -0.0095, -0.024 + i * 0.016, 0);
    return piv;
  };
  K.A.clutch = hanging('in_pedal_clutch', 'Clutch pedal', 'Pushes a hydraulic master cylinder that works the clutch release bearing in the bell housing. Fully down, the engine is disconnected from the gearbox so you can change gear.', PED.clutchZ, 0.07, V(-0.05, -0.05, -0.05));
  K.A.brake = hanging('in_pedal_brake', 'Brake pedal', 'Works the brake master cylinder through the vacuum servo, which multiplies your foot effort. A switch on the pedal bracket lights the brake lights.', PED.brakeZ, 0.08, V(-0.05, -0.08, 0));
  // pendant accelerator
  const A = part('in_pedal_accel', 'Accelerator pedal', 'interior', 'Drive-by-wire pedal: a sensor at its pivot tells the engine computer how far it is pressed, and the computer opens the electronic throttle to suit.', root, { pos: V(0.805, 0.665, PED.accZ), explode: V(-0.05, -0.05, 0.08) });
  const ap = dyn(grp(A));
  rbox(A, M.plastic, 0.05, 0.06, 0.05, 0.008, 0.02, 0.0, 0);
  tube(ap, M.steelDark, [[0, 0, 0], [-0.03, -0.1, 0], [-0.07, -0.19, 0]], 0.006, 10, 8);
  const ag = grp(ap, -0.1, -0.265, 0); ag.rotation.z = -0.62;
  rbox(ag, mm.rubberPad, 0.012, 0.16, 0.05, 0.006, 0, 0, 0);
  for (let i = 0; i < 6; i++) box(ag, M.rubber, 0.003, 0.004, 0.042, -0.007, -0.06 + i * 0.024, 0);
  K.A.accel = ap;
}

// ================================================================= centre console, gear lever, handbrake
const CON = [[0.735, 0.118, 0.50], [0.50, 0.112, 0.50], [0.40, 0.108, 0.502], [0.28, 0.104, 0.505], [0.13, 0.097, 0.506], [0.0, 0.095, 0.51], [-0.13, 0.095, 0.53], [-0.155, 0.098, 0.572], [-0.47, 0.098, 0.572], [-0.48, 0.09, 0.565]];
function centreConsole(K) {
  const { root, mm } = K;
  const P = part('in_console', 'Centre console', 'interior',
    'Plastic moulding over the transmission tunnel between the front seats. It holds the gear lever, handbrake and cupholders, and joins the bottom of the centre stack.',
    root, { explode: V(0, 0.12, 0) });
  const rows = CON.map(([x, w, h]) => [[-w, 0.27], [-w * 1.03, h - 0.08], [-w, h - 0.016], [-w + 0.014, h], [w - 0.014, h], [w, h - 0.016], [w * 1.03, h - 0.08], [w, 0.27]].map(([z, y]) => [x, y, z]));
  surf(P, M.dash, rows, { wrap: true, caps: true });
  // Continue the tangent of the floating stack across the tunnel. Keep a
  // separate aperture for the movable gaiter, with a narrow reveal.
  const gx=.248, gy=.528;
  const surround=shape([[.142,.105],...rrect(.142,.105,.016).filter(([x])=>x<0),[.142,-.105]],[rrect(.084,.064,.016)]);
  // Use the plain aluminium at the foot of the stack for the continuation.
  const bezel=extrude(P,mm.stack,surround,.018,'y',gx,gy-.009,0,.0007);
  const {position,uv}=bezel.geometry.attributes;
  for(let i=0;i<position.count;i++)
    uv.setXY(i,.5+position.getZ(i)/(2*STK.hw),.075-.5*position.getX(i));
  extrude(P,mm.ink,shape(rrect(.085,.065,.017)),.017,'y',gx,gy-.01,0);
  extrude(P,M.satin,shape(rrect(.083,.063,.015),[rrect(.079,.059,.012)]),
    .005,'y',gx,gy-.001,0,.0005);
  // Tray and socket just behind the lever.
  rbox(P,M.plastic,.085,.01,.17,.005,.062,.509,0);
  rbox(P,mm.ink,.07,.006,.154,.003,.062,.513,0);
  cyl(P,M.plasticGrey,.016,.016,.014,'y',.062,.519,-.047,22);
  ring(P,M.satin,.012,.013,.001,'y',.062,.526,-.047,22);
  // console rear with storage tray and 12 V socket under the armrest
  rbox(P, mm.ink, 0.004, 0.06, 0.12, 0.003, -0.482, 0.43, 0);
  cyl(P, M.plasticGrey, 0.012, 0.012, 0.006, 'x', -0.483, 0.36, 0, 18);

  // gear lever (5-speed H pattern, reverse beyond fifth); the leather gaiter bends with it
  const G = part('in_gearlever', 'Gear lever', 'interior',
    'Five-speed manual shift with reverse to the right of and behind fifth. Cables run from the base of the lever to the M56 gearbox at the front of the car.',
    root, { pos: V(gx, gy - 0.036, 0), explode: V(0, 0.25, 0), specs: [['Pattern', '1 3 5 / 2 4 R'], ['Gearbox', 'M56 five-speed']] });
  const lever = dyn(grp(G));
  cyl(lever, M.steelDark, 0.006, 0.006, 0.2, 'y', 0, 0.12, 0, 10);
  const kn = grp(lever, 0, 0.235, 0);
  lathe(kn, M.leather, [[0.0, -0.036], [0.014, -0.034], [0.016, -0.024], [0.021, -0.008], [0.0225, 0.006], [0.0215, 0.016], [0.0185, 0.022], [0.0, 0.0225]], 'y', 0, 0, 0, 28);
  ring(kn, M.aluTrim, 0.0172, 0.0193, 0.004, 'y', 0, 0.0205, 0, 28);
  const top = addMesh(kn, new THREE.CircleGeometry(0.0172, 28), mm.knobTop, 0, 0.0226, 0);
  top.rotation.set(-Math.PI / 2, -Math.PI / 2, 0, 'YXZ');
  const gai = dyn(grp(G, 0, 0.036, 0));
  // Rounded rectangular foot, reducing to a round collar. Save this rest
  // mesh before applying the same shift motion as the shaft.
  const h=.174, prof=[];
  for(let i=0;i<=26;i++){
    const t=i/26;
    prof.push([.014+.045*(1-t)**1.85,t*h]);
  }
  const gm=lathe(gai,M.leather,prof,'y',0,0,0,48);
  const p=gm.geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),t=p.getY(i)/h,a=Math.atan2(z,x);
    const q=Math.abs(Math.cos(a))**8+Math.abs(Math.sin(a))**8;
    const base=(1-t)**3;
    const fold=Math.sin(6*Math.PI*t+2*Math.sin(3*a)+Math.cos(5*a));
    const k=lerp(1,q**(-1/8),base)*(1+.15*fold*Math.sin(t*Math.PI));
    p.setX(i,x*k*lerp(1,1.33,base)); p.setZ(i,z*k);
  }
  smoothNormals(gm.geometry);
  K.A.gear={lever,gaiter:gm,orig:p.array.slice(),pivotY:-.036,h,ax:0,az:0};

  // RHD manual reference: handle points forward along the passenger edge.
  const H=part('in_handbrake','Handbrake lever','interior',
    'The lever on the passenger side of the tunnel tensions the parking brake cables. Press the button on the end to release.',
    root,{pos:V(-.137,.533,-.065),explode:V(0,.2,-.06)});
  const hl=dyn(grp(H)); hl.rotation.z=.19;
  K.A.handbrake=hl;
  soft(hl,M.plastic,.13,.032,.034,.012,.045,.008,0,[4,2,2]);
  soft(hl,M.leather,.122,.037,.036,.016,.148,.008,0,[5,3,3]);
  cyl(hl,M.aluTrim,.008,.008,.012,'x',.212,.008,0,20);

  const CU=part('in_cupholders','Cupholders','interior',
    'The two cupholders sit beside the handbrake between the front seats.',
    root,{explode:V(0,.15,.08)});
  const tray=grp(CU,-.061,.522,.026);
  tray.rotation.z=-.13;
  extrude(tray,mm.trimDark,shape(rrect(.084,.050,.014)),.011,'y',0,0,0);
  extrude(tray,M.aluTrim,shape(rrect(.084,.05,.014),[rrect(.079,.045,.012)]),.005,'y',0,.006,0);
  for(const x of [-.039,.039]){
    ring(tray,M.plastic,.034,.038,.006,'y',x,.006,0,36);
    cyl(tray,mm.ink,.034,.034,.002,'y',x,.006,0,36);
    for(const s of [-1,1])rbox(tray,M.plasticGrey,.017,.005,.009,.002,x,.008,s*.031);
  }
  // armrest and storage box
  const AR = part('in_armrest', 'Armrest and storage box', 'interior',
    'Padded lid over a storage box between the front seats. It hinges up at the back and doubles as an elbow rest.',
    root, { explode: V(0, 0.18, 0) });
  soft(AR, M.leather, 0.32, 0.088, 0.19, 0.03, -0.315, 0.618, 0, [6, 3, 4], (v, nx, ny) => { v.y += 0.008 * clamp(ny, 0, 1) * (1 - (v.z / 0.095) ** 2); });
  box(AR, mm.ink, 0.003, 0.004, 0.17, -0.158, 0.61, 0);
}

// ================================================================= seats
const rot2 = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const FS = { x: -0.05, z: 0.37, cush: { x: 0.12, y: 0.385, L: 0.50, H: 0.12, W: 0.51, tilt: 7 * D2R }, back: { x: -0.105, y: 0.36, T: 0.12, H: 0.62, W: 0.51, rec: 22 * D2R } };
const RS = { cush: { x: -0.735, y: 0.43, L: 0.50, H: 0.13, W: 1.24, tilt: 6 * D2R }, back: { x: -0.98, y: 0.44, T: 0.12, H: 0.58, rec: 25 * D2R } };
function cushionDeform(halfW, bol = 0.036) {
  return (v, nx, ny) => {
    const top = clamp((ny + 1) / 2, 0, 1) ** 1.6, az = Math.abs(v.z);
    v.y += top * (bol * sstep(halfW - 0.11, halfW - 0.03, az) - 0.01 * (1 - sstep(0.05, halfW - 0.08, az)));
    v.y += top * 0.014 * sstep(0.08, 0.24, v.x);
    v.y -= top * crease('cushion',az/(2*halfW),(nx+1)/2);
    if (az > halfW - 0.06) v.z -= Math.sign(v.z) * 0.012 * top;
  };
}
function backDeform(halfW, H, bol = 0.05) {
  return (v, nx) => {
    const fr = clamp((nx + 1) / 2, 0, 1) ** 1.6, az = Math.abs(v.z), hy = clamp(v.y / H + 0.5, 0, 1);
    v.x += fr * (bol * sstep(halfW - 0.12, halfW - 0.03, az) * (1 - 0.7 * sstep(0.55, 0.95, hy)) + 0.016 * Math.exp(-(((hy - 0.28) / 0.14) ** 2)) * (1 - sstep(halfW - 0.15, halfW - 0.08, az)));
    v.x -= fr * crease('back',az/(2*halfW),hy);
    v.z *= 1 - 0.11 * sstep(0.5, 1.0, hy);
    if (hy > 0.8) v.z *= 1 - 0.3 * ((hy - 0.8) / 0.2) ** 2 * sstep(halfW - 0.16, halfW - 0.02, az);
  };
}
const headDeform = (hw) => (v, nx, ny) => { if (nx > 0) v.x -= 0.012 * (1 - (v.z / hw) ** 2) * clamp(nx, 0, 1); v.z *= 1 - 0.12 * clamp(ny, 0, 1) ** 2; };
function frontSeats(K) { frontSeat(K, 1); frontSeat(K, -1); }
function frontSeat(K, side) {
  const { root, mm } = K;
  const id = side > 0 ? 'drv' : 'pas', who = side > 0 ? "Driver's" : "Front passenger's";
  const O = V(FS.x, 0, side * FS.z), c = FS.cush, b = FS.back, out = side;
  const P = part('in_seat_' + id, who + ' seat', 'interior',
    side > 0 ? 'Front seat with a reclining backrest and side bolsters. The model uses the leather upholstery listed for SE trim. A side airbag is built into the outer edge of the backrest.'
      : 'Front passenger seat with the same frame as the driver\'s, a side airbag in the outer bolster and a sensor that tells the airbag system whether the seat is occupied.',
    root, { pos: O, explode: V(0, 0.12, side * 0.5) });
  const cg = grp(P, c.x, c.y, 0); cg.rotation.z = c.tilt;
  soft(cg, mm.cushion, c.L, c.H, c.W, 0.045, 0, 0, 0, [30, 4, 28], cushionDeform(c.W / 2));
  const bg = grp(P, b.x, b.y, 0); bg.rotation.z = b.rec;
  soft(bg, mm.back, b.T, b.H, b.W, 0.05, -b.T / 2, b.H / 2, 0, [4, 32, 28], backDeform(b.W / 2, b.H));
  soft(bg, M.plastic, 0.012, b.H * 0.6, b.W * 0.76, 0.005, -b.T - 0.002, b.H * 0.37, 0, [1, 3, 3]);
  box(bg, mm.ink, 0.004, 0.006, b.W * 0.7, -b.T - 0.008, b.H * 0.62, 0);
  for (const s of [-1, 1]) cyl(bg, M.plastic, 0.0095, 0.0095, 0.014, 'y', -0.048, b.H - 0.002, s * 0.08, 12);
  // frame side shields, recline wheel, height lever, fore-aft bar
  const sh = [[-0.21, 0.275], [0.30, 0.275], [0.33, 0.30], [0.33, 0.35], [0.2, 0.372], [-0.08, 0.36], [-0.17, 0.405], [-0.22, 0.36]];
  extrude(P, M.plastic, shape(sh), 0.012, 'z', 0, 0, out * 0.262);
  extrude(P, M.plastic, shape(sh), 0.01, 'z', 0, 0, -out * 0.257);
  cyl(P, M.plasticGrey, 0.034, 0.034, 0.016, 'z', b.x - 0.01, b.y + 0.015, out * 0.274, 24);
  box(P, M.plasticGrey, 0.05, 0.012, 0.008, b.x - 0.01, b.y + 0.015, out * 0.284);
  const lev = grp(P, 0.10, 0.325, out * 0.272); lev.rotation.z = 0.25;
  rbox(lev, M.plasticGrey, 0.12, 0.022, 0.014, 0.008, 0, 0, 0);
  tube(P, M.steel, [[0.25, 0.305, -0.15], [0.335, 0.295, -0.12], [0.345, 0.292, 0], [0.335, 0.295, 0.12], [0.25, 0.305, 0.15]], 0.0065, 24, 8);

  const R = part('in_seatrails_' + id, who + ' seat runners', 'interior',
    'Pair of steel rails bolted to the floor. The seat slides on them for reach and locks into a row of notches when the bar under the front is lifted.',
    root, { pos: O, explode: V(0, -0.05, side * 0.3) });
  for (const s of [-1, 1]) {
    box(R, M.steelDark, 0.72, 0.022, 0.038, 0.04, 0.261, s * 0.18);
    box(R, M.steel, 0.56, 0.016, 0.026, 0.06, 0.28, s * 0.18);
    for (const x of [-0.3, 0.37]) box(R, M.steelDark, 0.045, 0.012, 0.06, x, 0.256, s * 0.18);
    for (const x of [-0.12, 0.26]) box(R, M.steelDark, 0.03, 0.05, 0.02, x, 0.305, s * 0.18);
  }

  const hp = rot2(-0.046, b.H + 0.1, b.rec);
  const HR = part('in_headrest_' + id, who + ' head restraint', 'interior',
    'Height-adjustable head restraint on two steel posts. Set it so its middle is about level with the top of your ears; it limits whiplash in a rear impact.',
    root, { pos: V(O.x + b.x + hp[0], b.y + hp[1], O.z), explode: V(-0.05, 0.25, 0) });
  HR.rotation.z = b.rec;
  soft(HR, mm.head, 0.085, 0.165, 0.27, 0.035, 0, 0, 0, [3, 4, 6], headDeform(0.135));
  for (const s of [-1, 1]) cyl(HR, M.chrome, 0.0055, 0.0055, 0.08, 'y', -0.002, -0.115, s * 0.08, 10);
}
function rearSeats(K) {
  const { root, mm } = K, c = RS.cush, b = RS.back;
  const P = part('in_rear_cushion', 'Rear seat cushion', 'interior',
    'One-piece rear cushion for three. It lifts up at the front so the backrests can fold flat into the load floor.',
    root, { explode: V(0.2, 0.12, 0) });
  const cg = grp(P, c.x, c.y, 0); cg.rotation.z = c.tilt;
  soft(cg, mm.cushion, c.L, c.H, c.W, 0.045, 0, 0, 0, [10, 4, 24], (v, nx, ny) => {
    const top = clamp((ny + 1) / 2, 0, 1) ** 1.6, az = Math.abs(v.z);
    v.y += top * (-0.012 * Math.exp(-(((az - 0.40) / 0.13) ** 2)) + 0.02 * sstep(0.54, 0.6, az) + 0.012 * sstep(0.08, 0.24, v.x));
  }, 0, 0, 0, 3);
  const backs = [['in_rear_back60', 'Rear backrest, wide section', -0.62, 0.117, 2], ['in_rear_back40', 'Rear backrest, narrow section', 0.123, 0.62, 1]];
  for (const [id, name, z0, z1, rep] of backs) {
    const W = z1 - z0, zc = (z0 + z1) / 2;
    const BP = part(id, name, 'interior',
      'The rear backrest is split 60/40 and each part folds forward on its own to extend the load area. Pull the release at the top corner and push the backrest forward once the cushion is lifted.',
      root, { explode: V(-0.15, 0.12, zc * 0.4) });
    const bg = grp(BP, b.x, b.y, zc); bg.rotation.z = b.rec;
    soft(bg, mm.back, b.T, b.H, W, 0.045, -b.T / 2, b.H / 2, 0, [4, 10, rep * 9], (v, nx) => {
      const fr = clamp((nx + 1) / 2, 0, 1) ** 1.6, zz = Math.abs(v.z + zc), hy = clamp(v.y / b.H + 0.5, 0, 1);
      v.x += fr * (0.03 * sstep(0.50, 0.6, zz) * (1 - 0.6 * sstep(0.6, 0.95, hy)) + 0.012 * Math.exp(-(((hy - 0.3) / 0.15) ** 2)));
    }, 0, 0, 0, rep);
    box(bg, M.carpet, 0.006, b.H - 0.04, W - 0.03, -b.T - 0.003, b.H / 2, 0);
    const oz = z1 > 0.3 ? 1 : -1;
    rbox(bg, M.plasticGrey, 0.03, 0.012, 0.05, 0.004, -0.07, b.H + 0.003, oz * (W / 2 - 0.07));
    rbox(bg, M.red, 0.012, 0.006, 0.02, 0.002, -0.07, b.H + 0.01, oz * (W / 2 - 0.07));
  }
  for (const z of [-0.40, 0.0, 0.40]) {
    const gz = z;
    const bp = rot2(-0.046, b.H - 0.002, b.rec);
    for (const s of [-1, 1]) cyl(P, M.plastic, 0.009, 0.009, 0.012, 'y', b.x + bp[0], b.y + bp[1], gz + s * (z === 0 ? 0.06 : 0.08), 12);
  }
  const hrs = [['in_rhr_l', 'Rear head restraint, left', -0.40, 0.25, 0.14], ['in_rhr_c', 'Rear head restraint, centre', 0.0, 0.17, 0.115], ['in_rhr_r', 'Rear head restraint, right', 0.40, 0.25, 0.14]];
  for (const [id, name, z, w, h] of hrs) {
    const hp = rot2(-0.046, b.H + 0.025 + h / 2, b.rec);
    const HR = part(id, name, 'interior', 'Rear head restraint on two posts. The outer ones can be folded down to improve the view through the rear window when nobody is sitting there.',
      root, { pos: V(b.x + hp[0], b.y + hp[1], z), explode: V(-0.1, 0.22, 0) });
    HR.rotation.z = b.rec;
    soft(HR, mm.head, 0.08, h, w, 0.03, 0, 0, 0, [3, 3, 5], headDeform(w / 2));
    for (const s of [-1, 1]) cyl(HR, M.chrome, 0.005, 0.005, 0.07, 'y', -0.002, -h / 2 - 0.02, s * (z === 0 ? 0.06 : 0.08), 10);
  }
}

// ================================================================= seat belts
const B_X = -.214;
function seatBelts(K) {
  const { root, mm } = K;
  const web = (p, pts, side, w = 0.047, t = 0.0012, n = 26) => addMesh(p, sweepGeo(spath(pts, n), [[-w / 2, -t], [w / 2, -t], [w / 2, t], [-w / 2, t]], () => v3(side)), mm.belt);
  const tongue = (p, x, y, z, rz = 0) => { const g = grp(p, x, y, z); g.rotation.z = rz; rbox(g, M.steel, 0.032, 0.03, 0.006, 0.003, 0, -0.012, 0); rbox(g, M.plastic, 0.036, 0.03, 0.01, 0.004, 0, 0.012, 0); };
  const buckle = (p, x, y, z, rz = 0.35) => { const g = grp(p, x, y, z); g.rotation.z = rz; rbox(g, M.plastic, 0.03, 0.075, 0.022, 0.008, 0, 0.0, 0); rbox(g, M.red, 0.018, 0.012, 0.024, 0.003, 0, 0.02, 0); cyl(g, M.belt, 0.006, 0.006, 0.08, 'y', 0, -0.07, 0, 8); };
  for (const side of [1, -1]) {
    const id = side > 0 ? 'drv' : 'pas';
    const P = part('in_belt_' + id, side > 0 ? "Driver's seat belt" : "Front passenger's seat belt", 'interior',
      'Three-point inertia reel belt. A pyrotechnic pretensioner snatches it tight in a crash and a load limiter lets it pay out a little to ease the force on the chest. The upper anchor slides up and down the B-pillar to suit your height.',
      root, { explode: V(-0.05, 0.05, side * 0.25) });
    const z = (v) => side * v;
    rbox(P, M.plastic, 0.03, 0.15, 0.01, 0.005, B_X, 1.17, z(0.735));
    rbox(P, M.plasticGrey, 0.055, 0.034, 0.016, 0.006, B_X, 1.215, z(0.727));
    web(P, [[B_X - 0.004, 1.2, z(0.722)], [B_X - 0.012, 0.95, z(0.734)], [-.219,.68,z(.732)],[-.222,.45,z(.712)],[-.235,.335,z(.698)]], [1, 0, 0]);
    tongue(P, -.219, .67, z(.730), 0.25);
    box(P, M.steelDark, 0.05, 0.03, 0.006, -0.205, 0.322, z(0.695));
    buckle(P, -0.135, 0.455, z(0.118));
  }
  const R = part('in_belts_rear', 'Rear seat belts', 'interior',
    'Three-point belts for all three rear seats. The centre belt reels out of the top of the wide backrest section, so it folds down with the seat.',
    root, { explode: V(-0.1, 0.08, 0) });
  for (const s of [-1, 1]) {
    rbox(R, M.plasticGrey, 0.05, 0.03, 0.016, 0.006, -1.04, 1.06, s * 0.674);
    // Follow the raked backrest clear of the cushion and the wheel tub.
    web(R, [[-1.04,1.055,s*.666],[-1.07,.95,s*.586],[-1.015,.755,s*.535],
      [-.955,.565,s*.532],[-.968,.471,s*.574]], [0,0,1]);
    tongue(R,-.998,.71,s*.535,-.4);
  }
  rbox(R,M.plasticGrey,.05,.022,.064,.007,-1.212,.966,.067);
  web(R,[[-1.19,.968,.067],[-1.15,.858,.067],[-1.05,.65,.065],
    [-.984,.50,.062],[-.981,.472,.062]],[0,0,1]);
  for (const zb of [-0.22, -0.1, 0.12, 0.24]) buckle(R, -0.985, 0.5, zb, 0.6);
}

// ================================================================= body shell outline
// These tables mirror the outer-skin definition in body.js so the trims can sit just inside the glass and panels.
// Body shape from body.js: shape curves, and the outer half width at (x, y) solved on the body field.
const BS = SHAPE.S;
function bodyW(x, y) {
  const F = SHAPE.F;
  if (F(x, y, 0) >= 0) return 0;
  let a = 0, b = 1.2;
  for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (F(x, y, m) < 0) a = m; else b = m; }
  return a;
}
// Height of the outer skin above (x, z), solved on the same field, for the roof and the windscreen alike.
function skinTop(x, az) {
  const F = SHAPE.F; let a = 0.9, b = 1.6;
  if (F(x, a, az) >= 0) return a;
  for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (F(x, m, az) < 0) a = m; else b = m; }
  return a;
}
const roofY = skinTop, wsY = skinTop;
// Last pass over trims that sit against the shell: any vertex closer to the skin than `gap` is moved inwards.
function keepInside(ids, gap = 0.012) {
  const F = SHAPE.F, v = new THREE.Vector3(), h = 1e-3, inv = new THREE.Matrix4();
  for (const id of ids) {
    const p = PARTS.get(id); if (!p) continue;
    p.updateWorldMatrix(true, true);
    p.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      const pos = o.geometry.getAttribute('position'); let moved = false; inv.copy(o.matrixWorld).invert();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (F(v.x, v.y, v.z) <= -gap) continue;
        for (let k = 0; k < 6; k++) {
          const f = F(v.x, v.y, v.z); if (f <= -gap + 1e-4) break;
          const gx = F(v.x + h, v.y, v.z) - F(v.x - h, v.y, v.z), gy = F(v.x, v.y + h, v.z) - F(v.x, v.y - h, v.z), gz = F(v.x, v.y, v.z + h) - F(v.x, v.y, v.z - h);
          const L = Math.hypot(gx, gy, gz) || 1, step = (f + gap) / Math.max(0.5, L / (2 * h)) / L;
          v.x -= gx * step; v.y -= gy * step; v.z -= gz * step;
        }
        v.applyMatrix4(inv); pos.setXYZ(i, v.x, v.y, v.z); moved = true;
      }
      if (moved) { pos.needsUpdate = true; o.geometry.computeVertexNormals(); }
    });
  }
}
function bisect(f, a, b, n = 30) { let fa = f(a); for (let i = 0; i < n; i++) { const m = (a + b) / 2, fm = f(m); if ((fm > 0) === (fa > 0)) { a = m; fa = fm; } else b = m; } return (a + b) / 2; }

// ================================================================= carpets, mats and sill plates
const FLOOR_PATH = [[-0.665, 0.385], [-0.61, 0.376], [-0.578, 0.345], [-0.562, 0.29], [-0.54, 0.255], [-0.5, 0.25], [0.56, 0.25], [0.66, 0.281], [0.76, 0.35], [0.84, 0.44], [0.888, 0.53], [0.906, 0.64]];
const floorBase = mono(FLOOR_PATH);
const tunH = mono([[-0.7, 0.07], [-0.45, 0.09], [-0.2, 0.15], [0.3, 0.15], [0.6, 0.16], [0.8, 0.12], [0.92, 0.08]]);
const tunW = mono([[-0.7, 0.07], [-0.3, 0.08], [0.3, 0.09], [0.9, 0.11]]);
function floorY(x, z, yb = floorBase(x)) {
  const az = Math.abs(z), ht = tunH(x), wt = tunW(x), wb = wt + 0.085;
  let y = yb;
  if (az < wb) y += ht * (az <= wt ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (az - wt)) / (wb - wt)));
  return y + 0.042 * sstep(0.645, 0.725, az);
}
function floorTrim(K) {
  const { root, mm } = K;
  const P = part('in_carpet', 'Floor carpet', 'interior',
    'Moulded carpet with a heavy sound-deadening backing, shaped over the transmission tunnel and up the footwells to the bulkhead. Damp carpet in the front footwells is a classic sign of a blocked drain or leaking seal.',
    root, { explode: V(0, -0.15, 0) });
  const zs = [];
  for (const z of [0, 0.04, 0.07, 0.09, 0.11, 0.13, 0.15, 0.17, 0.19, 0.22, 0.3, 0.4, 0.5, 0.58, 0.63, 0.66, 0.69, 0.71, 0.73]) { zs.push(z); if (z) zs.unshift(-z); }
  const path = spline2(FLOOR_PATH, 70);
  surf(P, M.carpet, path.map(([x, yb]) => zs.map((z) => [x, floorY(x, z, yb), z])), { inside: [0, -1, 0] });
  // floor mats
  const MP = part('in_mats', 'Floor mats', 'interior', 'Loose rubber-backed carpet mats over the fitted carpet. The driver\'s mat is clipped down so it cannot slide under the pedals.', root, { explode: V(0, -0.1, 0) });
  const matMat = M.carpet.clone(); matMat.color.setHex(0x8c8c8c);
  const mat = (x0, x1, z0, z1) => {
    const rows = [];
    for (let i = 0; i <= 12; i++) { const x = lerp(x0, x1, i / 12), r = []; for (let j = 0; j <= 8; j++) { const z = lerp(z0, z1, j / 8); r.push([x, floorY(x, z) + 0.007, z]); } rows.push(r); }
    surf(MP, matMat, rows, { inside: [0, -1, 0] });
  };
  mat(0.06, 0.7, 0.19, 0.62); mat(0.06, 0.66, -0.62, -0.19); mat(-0.53, -0.3, 0.17, 0.6); mat(-0.53, -0.3, -0.6, -0.17);
  // sill scuff plates in the door openings
  const SP = part('in_sills', 'Door sill trims', 'interior', 'Scuff plates over the sills in each door opening. They protect the paint from shoes and hide the edge of the carpet.', root, { explode: V(0, -0.05, 0) });
  for (const s of [-1, 1]) for (const [x0, x1] of [[0.04, 0.86], [-0.86, -0.06]]) {
    const pr = [[0.722, 0.27], [0.722, 0.292], [0.732, 0.301], [0.75, 0.304], [0.85, 0.304], [0.862, 0.297], [0.862, 0.27]];
    const rows = [x0, x1].map((x) => pr.map(([z, y]) => [x, y, s * z]));
    surf(SP, M.plastic, rows, { wrap: true, caps: true });
    box(SP, M.aluTrim, x1 - x0 - 0.06, 0.002, 0.05, (x0 + x1) / 2, 0.3045, s * 0.8);
  }
}

// ================================================================= headliner, visors, mirror, lights, grab handles
const hlEdge = (x) => bodyW(x, 1.35) - 0.012;
function roofTrim(K) {
  const { root, mm } = K;
  const P = part('in_headliner', 'Headliner', 'interior',
    'Fabric-covered moulded roof lining. It insulates the cabin, carries the lights, grab handles and sun visors, and hides the side curtain airbags along the roof edges.',
    root, { explode: V(0, 0.25, 0) });
  const rows = [];
  for (let i = 0; i <= 40; i++) {
    const x = lerp(0.335, -2.0, i / 40), e = hlEdge(x), r = [];
    for (let j = 0; j <= 24; j++) {
      const z = lerp(-e, e, j / 24), az = Math.abs(z);
      let y = roofY(x, az) - 0.046 - 0.02 * sstep(e - 0.08, e, az);
      if (x > 0.2) y = Math.min(y, wsY(x, az) - 0.012);
      r.push([x, y, z]);
    }
    rows.push(r);
  }
  surf(P, M.headliner, rows, { inside: [0, 2.5, 0] });
  const yAt = (x, z) => Math.min(roofY(x, Math.abs(z)) - 0.046, x > 0.2 ? wsY(x, Math.abs(z)) - 0.012 : 9);

  // sun visors, folded up against the lining
  const VS = part('in_visors', 'Sun visors', 'interior', 'Padded visors that swing down or across to the side window. Each has a covered vanity mirror; the passenger side one carries the airbag warning label.', root, { explode: V(0, -0.1, 0) });
  for (const s of [-1, 1]) {
    const g = grp(VS, 0.19, yAt(0.19, s * 0.38) - 0.016, s * 0.385); g.rotation.z = -0.06;
    soft(g, M.headliner, 0.17, 0.022, 0.37, 0.01, 0, 0, 0, [4, 1, 6]);
    rbox(g, M.plasticGrey, 0.07, 0.004, 0.13, 0.002, 0.0, -0.011, -s * 0.02);
    cyl(VS, M.plasticGrey, 0.005, 0.005, 0.05, 'z', 0.265, yAt(0.265, 0.6) - 0.01, s * 0.585, 8);
    rbox(VS, M.plasticGrey, 0.03, 0.014, 0.03, 0.004, 0.265, yAt(0.265, 0.6) - 0.006, s * 0.615);
    rbox(VS, M.plasticGrey, 0.025, 0.014, 0.02, 0.004, 0.255, yAt(0.255, 0.18) - 0.006, s * 0.18);
  }
  // interior mirror on the windscreen
  const MI = part('in_mirror', 'Interior mirror', 'interior', 'Day/night rear-view mirror glued to the windscreen on a metal button. Flick the tab underneath to dip it against headlight glare.', root, { explode: V(-0.1, -0.08, 0) });
  const mx = 0.405, my = wsY(mx, 0) - 0.008;
  rbox(MI, M.plastic, 0.03, 0.012, 0.05, 0.004, mx, my, 0, 0, 0, Math.atan(0.65));
  tube(MI, M.plastic, [[mx - 0.005, my - 0.006, 0], [mx - 0.035, my - 0.03, 0], [mx - 0.06, my - 0.052, 0]], 0.0055, 8, 8);
  const mg = grp(MI, mx - 0.075, my - 0.062, 0); mg.rotation.y = 20 * D2R;
  soft(mg, M.plastic, 0.032, 0.062, 0.245, 0.016, 0, 0, 0, [2, 3, 6], (v) => { v.y *= 1 - 0.18 * (v.z / 0.122) ** 2; });
  const mface = addMesh(mg, new THREE.PlaneGeometry(0.23, 0.05), mm.mirror, -0.0165, 0, 0, 0, -Math.PI / 2, 0);
  mface.scale.y = 1;
  box(mg, M.plasticGrey, 0.012, 0.006, 0.02, 0.0, -0.033, 0);
  // courtesy and reading lights
  const CL2 = part('in_courtesy', 'Courtesy and reading lights', 'interior', 'Roof console with a courtesy light that comes on when a door is opened, and two spot lamps for reading. A second lamp lights the rear seats.', root, { explode: V(0, -0.08, 0) });
  const cy = yAt(0.255, 0);
  soft(CL2, M.plasticGrey, 0.11, 0.022, 0.2, 0.01, 0.255, cy - 0.006, 0, [3, 1, 4]);
  for (const z of [-0.055, 0.055]) rbox(CL2, mm.lamp, 0.04, 0.006, 0.05, 0.003, 0.255, cy - 0.017, z);
  rbox(CL2, mm.lamp, 0.03, 0.006, 0.03, 0.003, 0.25, cy - 0.017, 0);
  for (const z of [-0.088, 0.088]) rbox(CL2, M.plastic, 0.016, 0.006, 0.01, 0.002, 0.226, cy - 0.017, z);
  rbox(CL2, M.plasticGrey, 0.09, 0.014, 0.16, 0.006, -0.75, yAt(-0.75, 0) - 0.004, 0);
  rbox(CL2, mm.lamp, 0.05, 0.006, 0.09, 0.003, -0.75, yAt(-0.75, 0) - 0.011, 0);
  K.A.courtesy = mm.lamp;
  // grab handles over the passenger door and both rear doors
  const GH = part('in_grabhandles', 'Grab handles', 'interior', 'Spring-loaded folding handles above the doors, for getting in and out or holding on. The rear ones have a coat hook.', root, { explode: V(0, -0.08, 0) });
  for (const [xc, s] of [[0.15, -1], [-0.46, -1], [-0.46, 1]]) {
    const e = hlEdge(xc), yb = yAt(xc, e - 0.02);
    const pts = [[xc - 0.12, yb + 0.005, s * (e - 0.006)], [xc - 0.105, yb - 0.035, s * (e - 0.03)], [xc - 0.05, yb - 0.05, s * (e - 0.036)], [xc + 0.05, yb - 0.05, s * (e - 0.036)], [xc + 0.105, yb - 0.035, s * (e - 0.03)], [xc + 0.12, yb + 0.005, s * (e - 0.006)]];
    addMesh(GH, sweepGeo(spath(pts, 22), rrect(0.012, 0.008, 0.005, 2), () => V(0, 1, 0), { caps: true }), M.plasticGrey);
    for (const d of [-1, 1]) rbox(GH, M.plasticGrey, 0.03, 0.012, 0.028, 0.004, xc + d * 0.115, yb - 0.002, s * (e - 0.012));
  }
}

// ================================================================= pillar trims
function pillarTrims(K) {
  const { root, mm } = K;
  // D-shaped trim strip along a path, bulging towards `inn`
  const strip = (p, path, w, d, inn, mat = mm.pillar) => {
    const prof = (i, n) => { const ww = typeof w === 'function' ? w(i / (n - 1)) : w, out = []; for (let k = 0; k <= 10; k++) { const a = -ww / 2 + (ww * k) / 10; out.push([a, d * Math.sqrt(Math.max(0, 1 - ((2 * a) / ww) ** 2)) + 0.002]); } out.push([ww / 2, -0.004], [-ww / 2, -0.004]); return out; };
    return addMesh(p, sweepGeo(path, prof, (i, P, T) => new THREE.Vector3().crossVectors(typeof inn === 'function' ? inn(P) : inn, T), { caps: true }), mat);
  };
  // A-pillars follow the junction of the windscreen and the side glass
  const A = part('in_pillar_a', 'A-pillar trims', 'interior', 'Plastic covers over the windscreen pillars. They hide wiring for the tweeter speakers and the front end of the side curtain airbags, so they are held by special clips.', root, { explode: V(0.05, 0.08, 0) });
  for (const s of [-1, 1]) {
    // The field width vanishes above the screen. Its zero is not the
    // pillar. Run the lining just inside the glass edge from cowl to header.
    const {w} = frontPillarEdges(s);
    const path = w.map(p => [p.x-.026, p.y-.026, p.z-s*.025]);
    strip(A, path, (t) => lerp(0.085, 0.065, t), 0.02, (P) => V(-0.45, -0.25, -s * 0.86).normalize());
  }
  // B-pillars: upper trim with the belt height adjuster, lower trim between the door openings
  const B = part('in_pillar_b', 'B-pillar trims', 'interior', 'Upper and lower trims on the centre pillars. The upper one covers the seat belt height adjuster rail and the lower one the belt reel.', root, { explode: V(0, 0.05, 0) });
  for (const s of [-1, 1]) {
    const path = [];
    for (let i = 0; i <= 10; i++) { const y = lerp(0.99, 1.355, i / 10); path.push([B_X, y, s * (bodyW(B_X, y) - 0.032)]); }
    strip(B, path, (t) => lerp(0.1, 0.075, t), 0.016, V(0, 0, -s));
    const lw = bodyW(B_X, 0.6) - 0.104;
    soft(B, mm.trimDark, 0.11, 0.66, 0.04, 0.012, B_X, 0.66, s * (lw + 0.02), [2, 6, 1], (v) => { v.x *= 1 - 0.15 * clamp((v.y + 0.33) / 0.66, 0, 1); });
  }
  // C-pillars behind the rear doors
  const C = part('in_pillar_c', 'C-pillar trims', 'interior', 'Trims on the pillars behind the rear doors, carrying the upper anchors of the rear outer seat belts.', root, { explode: V(-0.05, 0.05, 0) });
  for (const s of [-1, 1]) {
    const path = [];
    for (let i = 0; i <= 10; i++) { const y = lerp(1.0, 1.36, i / 10); path.push([-1.06 - 0.035 * (1 - i / 10), y, s * (bodyW(-1.08, y) - 0.034)]); }
    strip(C, path, (t) => lerp(0.15, 0.08, t), 0.018, V(0, 0, -s));
  }
  // D-pillars: wide trims that wrap round the rear corners to the tailgate opening
  const D = part('in_pillar_d', 'D-pillar trims', 'interior', 'Large trims round the rear corners of the load area, running up from the side trims to the roof beside the tailgate opening.', root, { explode: V(-0.12, 0.05, 0) });
  for (const s of [-1, 1]) {
    const rows = [];
    for (let i = 0; i <= 10; i++) {
      const y = lerp(BS.belt(-1.8) + 0.005, 1.29, i / 10), r = [];
      let xe = -1.76; while (xe > -2.2 && bodyW(xe - 0.01, y) > 0.56) xe -= 0.01;
      for (let j = 0; j <= 12; j++) { const x = lerp(-1.76, xe + 0.02, j / 12); r.push([x, y, s * (bodyW(x, y) - 0.03 - 0.012 * Math.sin((Math.PI * j) / 12))]); }
      rows.push(r);
    }
    surf(D, mm.pillar, rows, { inside: [-1.9, 1.2, s * 3] });
  }
}

// ================================================================= load area
const LF = { y: 0.576, x0: -1.168, x1: -2.17 };
const archH = (x) => { const d = Math.abs(x + 1.32); return d < 0.44 ? 0.33 + Math.sqrt(0.44 * 0.44 - d * d) : 0; };
const bootZ = (x, y) => Math.min(bodyW(x, y) - 0.045, 0.8);
function bootProfile(x) {
  const yb = BS.belt(x) - 0.004, ya = Math.max(0.62, archH(x) + 0.03), ar = sstep(0, 0.1, archH(x) - 0.6) * sstep(1.07,1.24,-x);
  const z0 = lerp(bootZ(x, 0.6), 0.535, ar);
  return { z0, pts: [[z0, LF.y - 0.012], [z0, lerp(0.6, ya - 0.03, ar)], [z0 + 0.012 * ar, ya], [lerp(z0 + 0.012, bootZ(x, ya + 0.02) - 0.02, ar), ya + 0.012 * ar],
    [bootZ(x, ya + 0.03), ya + 0.03], [bootZ(x, lerp(ya, yb, 0.5)), lerp(ya, yb, 0.5)], [bootZ(x, yb), yb]] };
}
function loadArea(K) {
  const { root, mm } = K;
  const T = part('in_boot_trims', 'Load area side trims', 'interior',
    'Hard-wearing trims lining the sides of the load area over the rear wheel arches. Removable panels give access to the tail lamp bulbs, and there is a 12 volt socket and a load area lamp.',
    root, { explode: V(0, 0.05, 0) });
  for (const s of [-1, 1]) {
    const rows = [];
    for (let i = 0; i <= 34; i++) { const x = lerp(-0.95, -2.13, i / 34); rows.push(bootProfile(x).pts.map(([z, y]) => [x, y, s * z])); }
    surf(T, mm.trimDark, rows, { inside: [-1.5, 0.8, s * 3] });
    // Close the forward end of each wheel tub beside the bench. The
    // chassis liner is a 377 mm radius arc centred at (-1.32,.33).
    const side=[];
    for(let i=0;i<=24;i++){
      const x=lerp(-.686,-1.16,i/24);
      const h=Math.max(.441,.33+Math.sqrt(Math.max(0,.406**2-(x+1.32)**2)));
      side.push([[.568,h-.105],[.58,h-.031],[.615,h-.003],[.645,h+.008],[.728,h+.009],
        [.768,h+.019],[.78,Math.max(.627,h+.036)]].map(([z,y])=>[x,y,s*z]));
    }
    surf(T,M.carpet,side,{inside:[-1.1,0,s*.84]});
  }
  const bl = mm.lamp.clone(); K.A.bootLamp = bl;
  { const x = -1.9, y = 0.86, z = -(bootZ(x, y) - 0.004); const g = facing(T, x, y, z, [0, 0, 1]); rbox(g, M.plastic, 0.07, 0.03, 0.01, 0.004, 0, 0, 0); rbox(g, bl, 0.06, 0.022, 0.006, 0.003, 0, 0, 0.004); }
  { const x = -1.75, y = 0.8, z = bootZ(x, y) - 0.004; const g = facing(T, x, y, z, [0, 0, -1]); cyl(g, M.plastic, 0.016, 0.016, 0.008, 'z', 0, 0, 0.003, 18); cyl(g, mm.ink, 0.01, 0.01, 0.002, 'z', 0, 0, 0.0075, 14); }

  // load floor with a lifting handle
  const F = part('in_loadfloor', 'Load floor', 'interior',
    'Carpeted board forming the floor of the load area. Lift it by the handle at the back to reach the spare wheel well and tool kit underneath.',
    root, { explode: V(0, 0.18, 0) });
  const fr = [];
  for (let i = 0; i <= 26; i++) {
    const x = lerp(LF.x0, LF.x1, i / 26), zb = bootProfile(x).z0 - 0.004, r = [];
    for (let j = 0; j <= 10; j++) r.push([x, LF.y, lerp(-zb, zb, j / 10)]);
    fr.push(r);
  }
  surf(F, M.carpet, fr, { inside: [-1.6, 0, 0] });
  box(F, M.plastic, 0.012, 0.02, 1.0, LF.x0 + 0.006, LF.y - 0.01, 0);
  rbox(F, M.plastic, 0.034, 0.008, 0.15, 0.004, LF.x1 + 0.04, LF.y + 0.003, 0);
  box(F, mm.ink, 0.018, 0.002, 0.11, LF.x1 + 0.04, LF.y + 0.0075, 0);
  // sill trim at the tailgate opening
  const SL = part('in_boot_sill', 'Load sill trim', 'interior', 'Plastic scuff plate across the rear opening that takes the knocks when loading.', root, { explode: V(-0.12, 0, 0) });
  extrude(SL, M.plastic, shape([[-2.15, 0.552], [-2.15, 0.585], [-2.175, 0.598], [-2.225, 0.6], [-2.24, 0.588], [-2.24, 0.552]]), 1.0, 'z', 0, 0, 0, 0.003);
  for (let i = 0; i < 9; i++) box(SL, M.rubber, 0.05, 0.002, 0.03, -2.2, 0.601, -0.4 + i * 0.1);

  // retractable load cover: cassette behind the rear backrest, blind hooked into the D-pillar trims
  const LC = part('in_loadcover', 'Load cover', 'interior',
    'Roller blind that pulls out of a cassette behind the rear seat and hooks into the trims at the back, keeping luggage out of sight. The cassette lifts out when you need the full height.',
    root, { explode: V(0, 0.22, 0) });
  const cx = -1.425, cyy = 0.945, half = Math.min(bootZ(cx, cyy), 0.78) - 0.005;
  extrude(LC, M.plasticGrey, shape(rrect(0.036, 0.026, 0.02)), 2 * half, 'z', cx, cyy, 0);
  for (const s of [-1, 1]) rbox(LC, M.plastic, 0.075, 0.056, 0.02, 0.008, cx, cyy, s * (half - 0.008));
  // The blind and its bar span the load area between the D-pillar trims.
  const bz = bootZ(-1.935, 0.975);
  const blind = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, x = lerp(cx - 0.03, -1.93, t), y = lerp(cyy + 0.012, 0.975, t) - 0.012 * Math.sin(Math.PI * t), r = [];
    for (let j = 0; j <= 8; j++) r.push([x, y, lerp(-(bz - 0.05), bz - 0.05, j / 8)]);
    blind.push(r);
  }
  const blindMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.72, side: THREE.DoubleSide });
  surf(LC, blindMat, blind, { inside: [-1.6, 0, 0] });
  rbox(LC, M.aluTrim, 0.03, 0.012, 2 * (bz - 0.03), 0.005, -1.935, 0.975, 0);
  for (const s of [-1, 1]) rbox(LC, M.plastic, 0.03, 0.016, 0.04, 0.005, -1.935, 0.975, s * (bz - 0.02));

  // lashing eyes in the corners of the floor
  const LE = part('in_lashing', 'Lashing eyes', 'interior', 'Steel loops in the corners of the load floor for strapping luggage or a cargo net down.', root, { explode: V(0, 0.1, 0) });
  for (const x of [-1.24, -2.06]) for (const s of [-1, 1]) {
    const z = s * (Math.min(bootProfile(x).z0, 0.62) - 0.07);
    rbox(LE, M.steelDark, 0.05, 0.006, 0.032, 0.003, x, LF.y + 0.003, z);
    torus(LE, M.steel, 0.014, 0.003, 'z', x, LF.y + 0.016, z, 20, 6);
  }
}

// ================================================================= animation
const SNAP = typeof location !== 'undefined' && /[?&]test/.test(location.search);
const GATE = { 1: [1, -1], 2: [-1, -1], 3: [1, 0], 4: [-1, 0], 5: [1, 1], R: [-1, 1], N: [0, 0] };
const approach = (a, b, d) => (Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d);
const _e = new THREE.Euler(), _m = new THREE.Matrix4(), _v = new THREE.Vector3();
function updateInterior(K, st, s, dt) {
  const A = K.A, mm = K.mm, L = s.lights || {};
  const ign = !!(s.running || s.starting > 0 || s.rpm > 50);
  const ang = (f) => DIAL.A0 + (DIAL.A1 - DIAL.A0) * clamp(f, 0, 1);
  A.needles.speed.rotation.z = -ang(((s.speedKmh || 0) * 0.621371) / 160);
  A.needles.rev.rotation.z = -ang((s.rpm || 0) / 8000);
  const k = SNAP ? 1 : 1 - Math.exp(-dt * 2.5);
  st.temp = lerp(st.temp, ign ? 0.5 : 0, k); st.fuel = lerp(st.fuel, ign ? 0.72 : 0, k);
  A.needles.speedSub.rotation.z = DIAL.SUB - 2 * DIAL.SUB * st.temp;
  A.needles.revSub.rotation.z = DIAL.SUB - 2 * DIAL.SUB * st.fuel;
  st.lit = lerp(st.lit, ign || L.head > 0 ? 1 : 0, SNAP ? 1 : 1 - Math.exp(-dt * 6));
  mm.dialS.emissiveIntensity = mm.dialR.emissiveIntensity = 0.85 * st.lit;
  mm.info.emissiveIntensity = ign ? 0.9 : 0;
  mm.needle.emissiveIntensity = 0.12 + 0.9 * st.lit;
  const bl = !!s.blink;
  A.tellL.emissiveIntensity = (L.indLeft || L.hazard) && bl ? 2.2 : 0;
  A.tellR.emissiveIntensity = (L.indRight || L.hazard) && bl ? 2.2 : 0;
  A.tellBeam.emissiveIntensity = L.head === 2 ? 2 : 0;
  A.hazard.emissiveIntensity = L.hazard && bl ? 1.6 : 0;
  // steering wheel turns 15 times the road-wheel angle; positive steer (left) is anticlockwise for the driver
  A.wheel.rotation.z = (s.steer || 0) * 15;
  A.clutch.rotation.z = 0.30 * (s.clutch || 0);
  A.brake.rotation.z = 0.20 * (s.brake || 0);
  A.accel.rotation.z = 0.24 * (s.throttle || 0);
  A.stalks.ind.rotation.set(0, L.head === 2 ? -0.1 : 0, L.indLeft ? 0.14 : L.indRight ? -0.14 : 0);
  A.stalks.wipe.rotation.z = s.wipers ? 0.13 : 0;
  A.key.rotation.z = ign ? -1.0 : 0;
  A.lightKnob.rotation.z = L.head > 0 ? -0.85 : 0;
  const d = s.doors || {};
  mm.lamp.emissiveIntensity = Math.max(d.fl || 0, d.fr || 0, d.rl || 0, d.rr || 0) > 0.03 ? 1.4 : 0;
  A.bootLamp.emissiveIntensity = (d.tailgate || 0) > 0.03 ? 1.4 : 0;
  // gear lever follows the gate: back to the neutral row before changing plane
  const T = GATE[s.gear] || GATE.N;
  if (SNAP) { st.gx = T[0]; st.gz = T[1]; } else {
    const sp = dt * 6;
    if (Math.abs(st.gz - T[1]) > 1e-3) { if (Math.abs(st.gx) > 1e-3) st.gx = approach(st.gx, 0, sp); else st.gz = approach(st.gz, T[1], sp); } else st.gx = approach(st.gx, T[0], sp);
  }
  const G = A.gear, az = -st.gx * 0.24, ax = st.gz * 0.16;
  if (az !== G.az || ax !== G.ax) {
    G.az = az; G.ax = ax;
    G.lever.rotation.set(ax, 0, az);
    const pos = G.gaiter.geometry.attributes.position, o = G.orig;
    for (let i = 0; i < pos.count; i++) {
      const y = o[i * 3 + 1], w = clamp(y / G.h, 0, 1) ** 1.3;
      _e.set(ax * w, 0, az * w); _m.makeRotationFromEuler(_e);
      _v.set(o[i * 3], y - G.pivotY, o[i * 3 + 2]).applyMatrix4(_m);
      pos.setXYZ(i, _v.x, _v.y + G.pivotY, _v.z);
    }
    pos.needsUpdate = true; G.gaiter.geometry.computeVertexNormals(); G.gaiter.geometry.computeBoundingSphere();
  }
}
