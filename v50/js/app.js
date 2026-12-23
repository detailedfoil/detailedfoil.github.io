// Scene, garage, simulation state, module loading, picking, explode, cutaway and the test API.
import { THREE, V, D2R, lerp, clamp, smooth, CLIP, CUT_ON, PARTS, SYS, SYSTEM_LIST, initTextures, initMaterials, M, TEX, bakeAll, box, rbox, cyl, grp, canvasTex, cutMaterials } from './core.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { lighting, background } from './studio.js';
import { E } from './engine.js';
import { buildGarage } from './garage.js';
import { makeFlow, makeNightLights, FLOWS } from './flow.js';
import { buildWiring, makeWiringView } from './wiring.js';

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const $ = (id) => document.getElementById(id);
const setLoad = (f, msg) => { const b = $('loadbar'); if (b) b.style.width = Math.round(f * 100) + '%'; if (msg && $('loadmsg')) $('loadmsg').textContent = msg; };

initTextures();
initMaterials();

// ---------------------------------------------------------------- renderer and scene
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
const DPR = Math.min(window.devicePixelRatio || 1, TEST ? 1 : (window.innerWidth<720 ? 1.5 : 2));
renderer.setPixelRatio(DPR);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
let shadowDirty = 3, frameNo = 0;
const COARSE = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
export const markShadows = () => { shadowDirty = Math.max(shadowDirty, 2); };

const scene = new THREE.Scene();
const bgTex=background(),nightTex=background(true);
scene.background=bgTex;
scene.fog = new THREE.Fog(0xc4cfd9, 17, 36);
scene.environment=lighting(renderer);

const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 80);
camera.position.set(4.6, 1.7, 3.9);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0.2, 0.62, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.09;
controls.minDistance = 0.25;
controls.maxDistance = 16;
controls.maxPolarAngle = Math.PI * 0.97;
controls.screenSpacePanning = true;

const hemi = new THREE.HemisphereLight(0xf6f9ff, 0xd7d4d0, 2.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfffaf5, 2.1);
sun.position.set(3.5, 7.5, 4.5);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(COARSE ? 1024 : 2048);
sun.shadow.camera.left = -3.4; sun.shadow.camera.right = 3.4; sun.shadow.camera.top = 3.4; sun.shadow.camera.bottom = -3.4;
sun.shadow.camera.near = 2; sun.shadow.camera.far = 16;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun); scene.add(sun.target);
const fill = new THREE.DirectionalLight(0xc2d6fe, 1.15);
fill.position.set(-5, 3, -4); scene.add(fill);
const under = new THREE.PointLight(0xfff1dd, 0, 6, 1.6); under.position.set(0, 0.25, 0); scene.add(under);

// ---------------------------------------------------------------- garage: floor, lift, lamps
const garage = new THREE.Group(); scene.add(garage);
const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), M.floor);
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; garage.add(floor);
TEX.floor.repeat.set(16, 16);
const lineMat = new THREE.MeshStandardMaterial({ color: 0xd9b21c, roughness: 0.6 });
for (const z of [-1.55, 1.55]) box(garage, lineMat, 6.4, 0.002, 0.06, 0, 0.001, z);
for (const x of [-3.2, 3.2]) box(garage, lineMat, 0.06, 0.002, 3.16, x, 0.001, 0);
// two-post lift (posts fade out when they sit between the camera and the car)
const LX = 0.40;
const lift = { h: 0, target: 0, carriage: new THREE.Group(), posts: [] };
garage.add(lift.carriage);
for (const s of [1, -1]) {
  const post = grp(garage, LX, 0, s * 1.33);
  box(post, M.liftPaint, 0.26, 2.9, 0.22, 0, 1.45, 0);
  box(post, M.liftPaint, 0.4, 0.02, 0.5, 0, 0.01, 0);
  box(post, M.steelDark, 0.05, 2.8, 0.04, 0, 1.45, -s * 0.12);
  rbox(post, M.plastic, 0.12, 0.16, 0.06, 0.01, 0.0, 1.25, s * 0.13);
  const car = grp(lift.carriage, LX, 0, s * 1.33);
  box(car, M.liftPaint, 0.3, 0.3, 0.3, 0, 0.15, -s * 0.06);
  for (const tx of [0.78, -0.88]) {
    const dx = tx - LX, dz = s * 0.80 - s * 1.27, len = Math.hypot(dx, dz);
    const arm = grp(car, 0, 0.09, -s * 0.06);
    arm.rotation.y = Math.atan2(-dx / len, -dz / len);
    box(arm, M.liftPaint, 0.09, 0.07, len, 0, 0, -len / 2);
    box(arm, M.steelDark, 0.06, 0.05, len * 0.5, 0, 0.0, -len * 0.78);
    cyl(arm, M.liftPad, 0.065, 0.065, 0.06, 'y', 0, 0.065, -len, 20);
    cyl(arm, M.steelDark, 0.03, 0.03, 0.04, 'y', 0, 0.03, -len, 12);
  }
  const mats = new Map();
  const swap = (o) => { if (o.isMesh) { if (!mats.has(o.material)) { const c = o.material.clone(); c.transparent = true; mats.set(o.material, c); } o.material = mats.get(o.material); o.castShadow = true; } };
  post.traverse(swap); car.children[0] && swap(car.children[0]);
  lift.posts.push({ x: LX, z: s * 1.33, mats: [...mats.values()], o: 1 });
}
box(garage, M.liftPaint, 0.3, 0.12, 2.9, LX, 2.96, 0);
const _ld = new THREE.Vector3();
function fadePosts(dt) {
  const C = camera.position, T = controls.target;
  _ld.subVectors(T, C);
  const dxz = _ld.x * _ld.x + _ld.z * _ld.z;
  for (const P of lift.posts) {
    let block = false;
    if (dxz > 1e-6) {
      const t = clamp(((P.x - C.x) * _ld.x + (P.z - C.z) * _ld.z) / dxz, 0, 1);
      const qx = C.x + t * _ld.x, qy = C.y + t * _ld.y, qz = C.z + t * _ld.z;
      const d = Math.hypot(qx - P.x, qz - P.z);
      block = t > 0.02 && t < 0.98 && d < 1.12 && qy < 3.0;
    }
    P.o = lerp(P.o, block ? 0 : 1, 1 - Math.exp(-dt * 7));
    for (const m of P.mats) { m.opacity = P.o; m.depthWrite = P.o > 0.97; }
  }
}
// workshop around the car
const shop = buildGarage(garage);

// soft contact shadow under the car (fades as the lift goes up)
const csTex = canvasTex(256, 256, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, { srgb: false });
const contact = new THREE.Mesh(new THREE.PlaneGeometry(6.3, 2.93), new THREE.MeshBasicMaterial({ map: csTex, transparent: true, depthWrite: false, opacity: 0.75 }));
contact.rotation.x = -Math.PI / 2; contact.position.set(-0.05, 0.003, 0); contact.renderOrder = -1;
scene.add(contact);
const shadowFloor=new THREE.Mesh(new THREE.PlaneGeometry(12,12),new THREE.ShadowMaterial({color:0x2c3947,opacity:.125,depthWrite:false}));
shadowFloor.rotation.x=-Math.PI/2;shadowFloor.receiveShadow=true;scene.add(shadowFloor);
const tyreShadows=new THREE.Group();scene.add(tyreShadows);
for(const x of [-1.32,1.32])for(const z of [-.765,.765]){
  const pad=new THREE.Mesh(new THREE.PlaneGeometry(.7,.46),contact.material);
  pad.rotation.x=-Math.PI/2;pad.position.set(x,.004,z);tyreShadows.add(pad);
}
garage.visible=false;

// ---------------------------------------------------------------- the car
const root = new THREE.Group(); root.name = 'car'; scene.add(root);
const PT = new THREE.Group(); PT.name = 'powertrain'; PT.position.set(...E.PT_POS); root.add(PT);
const ctx = { root, PT, E };

// ---------------------------------------------------------------- dimension overlay (official figures)
const dims = new THREE.Group(); dims.visible = false; root.add(dims);
(function buildDims() {
  const col = 0x6fd3ff, colCss = '#6fd3ff';
  const mat = new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.95 });
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 6, 1); unitCyl.translate(0, 0.5, 0);
  const up = V(0, 1, 0);
  const seg = (pts) => {
    for (let i = 0; i < pts.length; i += 2) {
      const a = V(...pts[i]), b = V(...pts[i + 1]), d = b.clone().sub(a), L = d.length();
      const m = new THREE.Mesh(unitCyl, mat); m.position.copy(a); m.quaternion.setFromUnitVectors(up, d.normalize()); m.scale.set(0.006, L, 0.006);
      m.renderOrder = 20; m.raycast = () => {}; dims.add(m);
    }
  };
  const label = (text, x, y, z, scale = 1) => {
    const t = canvasTex(512, 128, (g, w, h) => {
      g.fillStyle = 'rgba(18,20,24,0.9)'; const r = 26; g.beginPath(); g.moveTo(r, 8); g.arcTo(w - 8, 8, w - 8, h - 8, r); g.arcTo(w - 8, h - 8, 8, h - 8, r); g.arcTo(8, h - 8, 8, 8, r); g.arcTo(8, 8, w - 8, 8, r); g.fill();
      g.fillStyle = colCss; g.font = '500 54px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2);
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
    sp.scale.set(0.62 * scale, 0.155 * scale, 1); sp.position.set(x, y, z); sp.renderOrder = 21; sp.raycast = () => {}; dims.add(sp);
  };
  const y0 = 0.012, tk = 0.07;
  // overall length along the right side
  const zl = 1.12; seg([[-2.314, y0, zl], [2.2, y0, zl], [-2.314, y0, zl - tk], [-2.314, y0, zl + tk], [2.2, y0, zl - tk], [2.2, y0, zl + tk], [-2.314, y0, zl - tk], [-2.314, 0.45, zl - tk], [2.2, y0, zl - tk], [2.2, 0.45, zl - tk]]);
  label('Length 4,514 mm', 0.2, 0.1, zl);
  // wheelbase along the left side
  const zw = -1.08; seg([[-1.32, y0, zw], [1.32, y0, zw], [-1.32, y0, zw - tk], [-1.32, y0, zw + tk], [1.32, y0, zw - tk], [1.32, y0, zw + tk], [-1.32, y0, zw + tk], [-1.32, 0.3184, -0.8], [1.32, y0, zw + tk], [1.32, 0.3184, -0.8]]);
  label('Wheelbase 2,640 mm', 0, 0.1, zw, 0.95);
  // width across the front
  const xw = 2.55; seg([[xw, y0, -0.885], [xw, y0, 0.885], [xw - tk, y0, -0.885], [xw + tk, y0, -0.885], [xw - tk, y0, 0.885], [xw + tk, y0, 0.885], [xw, y0, -0.885], [2.05, y0, -0.885], [xw, y0, 0.885], [2.05, y0, 0.885]]);
  label('Width 1,770 mm', xw + 0.05, 0.1, 0);
  // height at the back
  const xh = -2.62, zh = 0.75; seg([[xh, 0, zh], [xh, 1.452, zh], [xh - tk, 1.452, zh], [xh + tk, 1.452, zh], [xh - tk, 0.004, zh], [xh + tk, 0.004, zh], [xh, 1.452, zh], [-1.95, 1.452, 0.35]]);
  label('Height 1,452 mm', xh, 0.8, zh, 0.95);
  // front track between the tyre centres
  seg([[1.32, 0.3184, -0.7675], [1.32, 0.3184, 0.7675]]);
  label('Front track 1,535 mm', 1.32, 0.44, 0, 0.8);
})();
export function setDims(on) { view.dims=dims.visible=on; markShadows(); }

// ---------------------------------------------------------------- simulation state
import {GEARS, FINAL} from './ratios.js';
export const state = {
  theta: 0, rpm: 0, running: false, starting: 0, wheelAngle: 0, wheelSpeed: 0, steer: 0, gear: 'N', clutch: 0, throttle: 0, brake: 0,
  doors: { fl: 0, fr: 0, rl: 0, rr: 0, bonnet: 0, tailgate: 0, fuel: 0 },
  doorTarget: { fl: 0, fr: 0, rl: 0, rr: 0, bonnet: 0, tailgate: 0, fuel: 0 },
  lights: { head: 0, brake: 0, reverse: 0, hazard: 0, indLeft: 0, indRight: 0, fog: 0 }, blink: false,
  wipers: 0, time: 0, speedKmh: 0, fanOn: false, inGear: false, timeScale: 0.12, vvt: 0, idle: 720, steerTarget: 0,
};
export const view = { current:'front34', mode:'car', workshop:false, dark:false, dims:false, explode: 0, explodeTarget: 0, cutaway: false, ghostBody: false, selected: null, lift: 0 };

// ---------------------------------------------------------------- module loading
const modules = {};
const buildErrors = [];
const buildTimes = {};
const MODS = [
  ['engine', './engine.js', 'buildEngine'],
  ['trans', './trans.js', 'buildTrans'],
  ['chassis', './chassis.js', 'buildChassis'],
  ['bay', './bay.js', 'buildBay'],
  ['body', './body.js', 'buildBody'],
  ['interior', './interior.js', 'buildInterior'],
];
async function loadModules() {
  const only = params.get('only') ? params.get('only').split(',') : null;
  let i = 0;
  for (const [name, path, fn] of MODS) {
    i++;
    if (only && !only.includes(name)) continue;
    setLoad(i / (MODS.length + 1), 'Building the ' + ({ engine: 'engine', trans: 'gearbox', chassis: 'chassis', bay: 'engine bay', body: 'body', interior: 'interior' })[name]);
    await new Promise((r) => setTimeout(r, 0));
    try {
      const mod = await import(path);
      const t0 = performance.now();
      modules[name] = name === 'engine' ? mod[fn](PT) : mod[fn](ctx);
      buildTimes[name] = Math.round(performance.now() - t0);
    } catch (e) {
      const msg = 'MODULE ' + name + ' failed: ' + (e && e.message) + '\n' + (e && e.stack);
      console.error(msg); buildErrors.push(msg);
    }
  }
  setLoad(0.95, 'Finishing');
  await new Promise((r) => setTimeout(r, 0));
  if (modules.engine && modules.bay) {
    try { const t0 = performance.now(); buildWiring(ctx, PT); buildTimes.wiring = Math.round(performance.now() - t0); }
    catch (e) { const msg = 'MODULE wiring failed: ' + e.message + '\n' + e.stack; console.error(msg); buildErrors.push(msg); }
  }
  if (modules.body && modules.interior && modules.chassis) (await import('./fit.js')).fitToBody();
  const tb = performance.now();
  bakeAll();
  buildTimes.bake = Math.round(performance.now() - tb);
  for (const p of PARTS.values()) {
    p.userData.basePos = p.position.clone();
    p.userData.rem = 0; p.userData.removed = false; p.userData.hidden = false;
    if (!p.userData.explode) p.userData.explode = V(0, 0, 0);
    p.traverse((o) => { if (o.isMesh) { o.castShadow = !o.material.transparent; if (o.isInstancedMesh) o.castShadow = true; } });
  }
}

// ---------------------------------------------------------------- flow view and night lights
const flow=makeFlow({root,state,view,modules,onChange:()=>{markShadows();wake();}});
const wiring=makeWiringView({onChange:()=>{markShadows();wake();}});
const nightLights=makeNightLights(root);
export function setFlow(id,mode=0){
  if((id||null)===(view.flow||null)&&!id)return;
  if(id){setHighlight(view.selected,false);setGhost(false);}
  flow.set(id,mode);
  wiring.show(id==='wiring'?mode:null);
  scene.background=id||view.dark?nightTex:bgTex;
}
for(const [id,f] of Object.entries(FLOWS))setTimeout(()=>{VIEWS['flow_'+id]={...f.view,flow:id};},0);

// ---------------------------------------------------------------- picking and highlight
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function partOf(o) { while (o) { if (o.userData && o.userData.part) return o; o = o.parent; } return null; }
function visibleChain(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }
export function pick(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  if (view.flow === 'wiring') { // wires are thin, so look a finger's width around the tap; see-through parts never block one
    const wires = wiring.meshes.filter((m) => m.visible && m.userData.wires && visibleChain(m));
    for (const q of [0, 4, 8, 13]) for (let k = 0, n = q ? 8 : 1, best = null; k < n; k++) {
      ndc.set(((clientX + Math.cos(k * Math.PI / 4) * q - r.left) / r.width) * 2 - 1, -((clientY + Math.sin(k * Math.PI / 4) * q - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const h = ray.intersectObjects(wires, false)[0];
      if (h && (!best || h.distance < best.distance)) best = h;
      if (k === n - 1 && best) return { wire: wiring.at(best.object, best.faceIndex), point: best.point };
    }
  }
  ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObject(root, true);
  let glass = null;
  for (const h of hits) {
    if (!visibleChain(h.object)) continue;
    const m = h.object.material;
    if (view.cutaway && m && m.userData && m.userData.cut && h.point.x > CLIP.constant) continue;
    const p = partOf(h.object);
    if (!p || (view.ghostBody && p.userData.sys === 'body')) continue;
    // clear glass is only picked when nothing sits close behind it, so taps reach the cabin through the windows
    if (m && m.transparent && m.opacity < 0.5 && !view.ghostBody) { if (!glass) glass = { part: p, point: h.point, d: h.distance }; continue; }
    if (glass && h.distance - glass.d > 1.6) return { part: glass.part, point: glass.point };
    return { part: p, point: h.point };
  }
  return glass ? { part: glass.part, point: glass.point } : null;
}
const hlCache = new Map();
function hlMat(m) {
  if (hlCache.has(m)) return hlCache.get(m);
  const c = m.clone();
  if (c.emissive) { c.emissive = new THREE.Color(0x2c74ff); c.emissiveIntensity = 0.55; }
  if (m.clippingPlanes) c.clippingPlanes = m.clippingPlanes;
  if (m.onBeforeCompile) { c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; }
  c.userData = { ...m.userData, hl: true };
  hlCache.set(m, c); return c;
}
export function setHighlight(p, on) {
  if (!p) return;
  p.traverse((o) => {
    if (!o.isMesh) return;
    if (on) { if (!o.userData.origMat) { o.userData.origMat = o.material; o.material = hlMat(o.material); } }
    else if (o.userData.origMat) { o.material = o.userData.origMat; delete o.userData.origMat; }
  });
}

// ghost (x-ray) body

export function setGhost(on) {
  if (on===view.ghostBody) return;
  setHighlight(view.selected,false);
  view.ghostBody=on;
  for (const p of SYS.body.parts) p.traverse((o) => {
    if (!o.isMesh) return;
    if (on && !o.userData.preGhost) { o.userData.preGhost = o.material; o.material = M.ghost; o.castShadow = false; }
    else if (!on && o.userData.preGhost) { o.material = o.userData.preGhost; delete o.userData.preGhost; o.castShadow = !o.material.transparent; }
  });
  setHighlight(view.selected,true);markShadows();
}

// ---------------------------------------------------------------- cutaway
// The five cylinder section and open gearbox are separate display modes.
// Keep the user's hidden systems and removed pieces independent of each mode.
const cutParts=/^eng_(block|bedplate|sump|head|crank|piston\d|rod\d|camin|camex|valvesin|valvesex|plugs|coils|camcover|tbelt|cvvt|campulex|wpump|tensioner|idler|oilpump|flywheel|tbackplate|oilcooler)$/;
const transParts=/^tr_(disc|clutch|release|input|upper|output|diff|gear_.+|selector)$/;
const timingHide=/^eng_(mountR|torquerod|tcover|tcovertop|auxbelt|auxtens|altbelt|alttens|accbracket|mountbracket|damper|loom|ac|alt|cover)$/;
const driveParts=/^(eng_|tr_|int_(rail|throttle|manifold|lower)|cool_enginepipes|exh_(manifold|cat|heatshield|o2|frontpipe|flex))/;
function setMode(mode) {
  if(view.ancestors){
    for(const mesh of view.ancestors)mesh.visible=true;
    view.ancestors=null;
  }
  view.mode=mode; view.cutaway=mode==='section';CUT_ON.value=view.cutaway?1:0;
  for(const p of PARTS.values()){
    const id=p.userData.id;
    const keep = mode==='section'?cutParts.test(id):
      mode==='gearbox'?transParts.test(id)||id==='eng_flywheel':
      mode==='timing'?id.startsWith('eng_')&&!timingHide.test(id):
      mode==='drive'?driveParts.test(id):true;
    p.userData.cutHidden=!keep;applyVis(p);
  }
}
export function setCutaway(on) {setView(on?'section':'bay');}
export const VIEWS = {
  front34: {pos:[3.67,1.56,4.05],target:[.23,.695,0],fit:1.33},
  rear34: {pos:[-3.84,1.69,-4.13],target:[-.33,.74,0],fit:1.35},
  side: {pos:[-.055,.96,5.99],target:[-.055,.715,0],fit:1.46},
  front: {pos:[5.76,1.07,0],target:[.2,.715,0],fit:.95},
  rear: {pos:[-5.92,1.14,0],target:[-.3,.72,0],fit:.95},
  top: {pos:[.007,9.5,0],target:[0,.4,0],fit:.47},
  bay: {pos:[3.11,2.46,1.15],target:[1.51,.675,.01],fit:1.42},
  engine: {pos:[2.64,1.96,.935],target:[1.41,.63,.11],fit:1.08},
  section: {pos:[2.61,.63,.258],target:[1.39,.51,.112],mode:'section',fit:1.1},
  gearbox: {pos:[1.94,.72,-.738],target:[1.36,.382,-.333],mode:'gearbox',fit:1.03},
  timing: {pos:[1.58,.562,1.53],target:[1.39,.524,.365],mode:'timing',fit:.86},
  drive: {pos:[3.57,1.32,-1.21],target:[1.36,.445,.006],mode:'drive',fit:1.13},
  under: {pos:[4.38,-1.37,1.34],target:[.35,.302,0],lift:1.55,fit:1.13},
  // In-cabin viewpoints stay between the seats and glass. Moving the
  // camera back to fit portrait screens would put it inside a headrest.
  interior: {cabin:true,pos:[-.373,1.066,.154],target:[.53,.813,.064],fov:61,phoneFov:101,phoneTarget:[.53,.823,.215]},
  driver: {cabin:true,pos:[-.21,1.077,.37],target:[.53,.829,.368],fov:56,phoneFov:84},
  console: {cabin:true,pos:[-.212,1.178,.22],target:[.455,.656,-.016],fov:51,phoneFov:68},
  seats: {cabin:true,pos:[.368,1.201,-.247],target:[-.114,.689,.368],fov:65,phoneFov:86,phoneTarget:[-.054,.689,.40]},
  bench: {cabin:true,pos:[-.464,1.146,0],target:[-1.02,.81,0],fov:71,phoneFov:107},
  boot: {pos:[-4.83,1.36,.74],target:[-1.66,.831,0],fit:1.12},
  wheel: {pos:[1.91,.52,2.13],target:[1.32,.358,.72],fit:.85},
};
let camTween=null;
function goTo(to,instant=false){
  controls.minDistance=.07;controls.maxDistance=28;
  if(instant||TEST){
    camera.position.copy(to.pos);controls.target.copy(to.target);
    camera.fov=to.fov;camera.updateProjectionMatrix();camTween=null;controls.update();
  }else camTween={from:{pos:camera.position.clone(),target:controls.target.clone(),fov:camera.fov},to,t:0,dur:.76};
  markShadows();
}
function setView(name,instant=false) {
  const v=VIEWS[name];if(!v)return;
  view.current=name;setMode(v.mode||'car');
  lift.target=v.lift||0;
  if(name==='bay'||name==='engine')state.doorTarget.bonnet=1;
  if(name==='boot')state.doorTarget.tailgate=1;
  if(instant||TEST)lift.h=lift.target;
  const offset=V(0,instant||TEST?lift.h+.3*smooth(view.explode):root.position.y,0);
  const pos=V(...v.pos).add(offset),target=V(...v.target).add(offset);
  const aspect=camera.aspect||1;
  const fov=(v.fov?(aspect<1?v.phoneFov:v.fov):name==='under'&&aspect<1?82:aspect<1?50:38);
  if(aspect<1 && v.phoneTarget) target.fromArray(v.phoneTarget).add(offset);
  const k=v.cabin?1:name==='top'?Math.max(1,.45/aspect)*Math.tan(19*D2R)/Math.tan(fov*.5*D2R):Math.max(1,((aspect<1&&v.phoneFit)||v.fit||1)/aspect)*Math.tan(19*D2R)/Math.tan(fov*.5*D2R);
  pos.sub(target).multiplyScalar(Math.min(4,k)).add(target);
  goTo({pos,target,fov},instant);
}
export {setView};
export function focusPart(p,dir=null) {
  root.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(p);
  if (b.isEmpty()) return;
  const c = b.getCenter(V()), s = b.getSize(V()).length();
  if(p.userData.rem>0) {
    const u=p.userData;
    c.sub(p.position.clone().sub(u.basePos).applyQuaternion(p.parent.getWorldQuaternion(new THREE.Quaternion())));
  }
  const angle=dir?V(...dir):camera.position.clone().sub(controls.target);
  let dist=clamp(s*1.45,.32,7)*Math.max(1,.8/camera.aspect);
  view.current='detail';
  goTo({pos:c.clone().add(angle.normalize().multiplyScalar(dist)),target:c,fov:camera.aspect<1?50:40});
}
controls.addEventListener('start',()=>{camTween=null;});

// ---------------------------------------------------------------- part visibility / removal
export function setPartHidden(p, h) { p.userData.hidden = h; applyVis(p); markShadows(); }
export function applyVis(p) { shadowDirty = Math.max(shadowDirty, 2); p.visible = !p.userData.hidden && !p.userData.cutHidden && SYS[p.userData.sys].visible && !(p.userData.removed && p.userData.rem >= 1); }
export function setSystemVisible(sys, v) { SYS[sys].visible = v; for (const p of SYS[sys].parts) applyVis(p); }
export function removePart(p, rem) { p.userData.removed=rem; applyVis(p); }
export function isolatePart(p) {
  showAll();view.mode="isolated";view.ancestors=[];
  // A moving door's transform also carries its handle and glass. Keep the
  // hierarchy for animation, but don't draw the rest of the door on isolate.
  root.traverse(o=>{
    if(!o.isMesh||!o.visible)return;
    const owner=partOf(o);
    if(owner&&isAncestor(owner,p)){view.ancestors.push(o);o.visible=false;}
  });
  for (const q of PARTS.values()) { q.userData.hidden = q !== p && !isAncestor(q, p) && !isAncestor(p, q); applyVis(q); }
}
function isAncestor(a, b) { let o = b.parent; while (o) { if (o === a) return true; o = o.parent; } return false; }
export function showAll() { setMode('car'); for (const q of PARTS.values()) { q.userData.hidden = false; q.userData.removed = false; q.userData.rem = 0; } for (const s of Object.values(SYS)) s.visible = true; for (const q of PARTS.values()) applyVis(q); }

// ---------------------------------------------------------------- simulation step
let blinkT = 0;
function simulate(dt) {
  const s = state;
  s.time += dt;
  if(s.shift){
    const change=s.shift;
    change.t+=dt;
    if(change.t>=.16) s.gear=change.gear;
    if(change.t>=.42){ s.clutch=0;s.shift=null; }
    else s.clutch=change.t<.24?1:1-(change.t-.24)/.18;
  }
  // engine speed
  if (s.starting > 0) {
    s.starting -= dt;
    s.rpm = lerp(s.rpm, 260, 1 - Math.exp(-dt * 8));
    if (s.starting <= 0) { s.running = true; s.starting = 0; }
  } else if (s.running) {
    const target = s.idle + s.throttle * (6400 - s.idle);
    const load = s.inGear && s.clutch < 0.5 ? 0.35 : 1;
    s.rpm = lerp(s.rpm, target, 1 - Math.exp(-dt * (s.throttle > 0.02 ? 3.2 * load : 2.2)));
    if (s.rpm < 600) s.rpm = 600;
  } else {
    s.rpm = Math.max(0, s.rpm - dt * 900);
  }
  // gearbox and wheels
  const ratio = GEARS[s.gear] || 0;
  s.inGear = ratio !== 0 && s.clutch < 0.5 && s.brake<=.1 && (s.running || s.starting > 0 || s.rpm > 0);
  const engW = (s.rpm / 60) * Math.PI * 2;
  if (s.inGear) s.wheelSpeed = engW / (ratio * FINAL);
  else s.wheelSpeed *= Math.exp(-dt * (s.brake > 0.1 ? 3 : 0.35));
  if (s.brake > 0.1 && !s.inGear) s.wheelSpeed *= Math.exp(-dt * 3);
  if(Math.abs(s.wheelSpeed)<.003)s.wheelSpeed=0;
  s.speedKmh = Math.abs(s.wheelSpeed) * 0.3184 * 3.6;
  const ts = s.timeScale;
  s.theta += engW * dt * ts;
  s.wheelAngle += s.wheelSpeed * dt * ts;
  s.vvt = s.running ? clamp((s.rpm - 1500) / 3000, 0, 1) * 20 : 0;
  s.fanOn = s.running;
  // steering eases to target
  s.steer = lerp(s.steer, s.steerTarget, 1 - Math.exp(-dt * 6));
  // panels ease
  for (const k of Object.keys(s.doors)) {
    const t = s.doorTarget[k], c = s.doors[k];
    s.doors[k] = Math.abs(t - c) < 0.002 ? t : c + Math.sign(t - c) * Math.min(Math.abs(t - c), dt * (k === 'fuel' ? 2.5 : 1.15));
  }
  blinkT += dt; s.blink = (blinkT % 0.75) < 0.4;
  s.lights.reverse = s.gear === 'R' ? 1 : 0;
  s.lights.brake = s.brake > 0.05 ? 1 : 0;
}

// ---------------------------------------------------------------- frame
const clock = new THREE.Clock();
const sunOffset = V(3.5, 7.5, 4.5);
let ready = false;
const removeDir=V();
let active=true,idleUntil=0;
const wake=()=>{idleUntil=performance.now()+780;};
for(const e of ['pointerdown','pointermove','wheel','click','resize','input','keydown','keyup','visibilitychange'])window.addEventListener(e,wake,{passive:true,capture:true});
controls.addEventListener('change',wake);
// Keep the orbit target centred in the unobstructed part of the screen.
let shiftX=0,shiftY=0,zoom=1;
function compose(dt){
  if(TEST)return;
  const w=innerWidth,h=innerHeight;
  const panel=document.querySelector('#tour.open,#sheet.open,#info.open');
  let x=0,y=Math.min(h*.052,50),z=1;
  const compact=h<610&&w>h;
  if(w>=h)z=compact?.79:.94;
  if(view.current==='top'){z*=.79;y=h*.067;}
  if(VIEWS[view.current]?.cabin||view.current==='bay'||view.current==='engine'){z=1;y=0;}
  if(view.flow){z=1;y=0;}
  if(panel){
    const r=panel.getBoundingClientRect();
    if(r.width<w*.55&&r.left>w*.4){ x=(w-r.left)/2;z=Math.min(compact?.88:1,(r.left-20)/(Math.min(w,h*1.5))); }
    else{y=Math.max(0,(h-r.top-45)/2);z=Math.min(1,(r.top-64)/(.82*h));}
    if(w<h&&view.current!=='top'&&!VIEWS[view.current]?.cabin)z=Math.min(1,(r.top-48)/(w*.99));
    if(VIEWS[view.current]?.cabin||view.flow)z=1;
  }
  z=clamp(z,.48,1);
  const k=1-Math.exp(-dt*14);
  shiftX=lerp(shiftX,x,k);shiftY=lerp(shiftY,y,k);zoom=lerp(zoom,z,k);
  camera.zoom=zoom;
  camera.setViewOffset(w,h,shiftX,shiftY,w,h);
}
function zoomOut(factor){
  const pos=camTween?camTween.to.pos:camera.position,target=camTween?camTween.to.target:controls.target;
  pos.sub(target).multiplyScalar(factor).add(target);
  markShadows();
}
const hiddenForExterior=[];
const closedParts=/^(eng_|tr_|int_|el_|cool_|exh_(manifold|heatshield|cat|o2|frontpipe|flex)|fs_ps|br_(servo|abs|lines))/;
const underFloor=/^(rs_|fs_(rack|trackrod|ishaft|subframe|arb|droplink|arm|topmount)|br_(hose|wss)|ch_(tank|neck|rear|tools|rail|tower|firewall)|wh_spare|in_(pedal|mats|seatrails|lashing)|exh_(midpipe|centresil|hangers|shields))/;
const sealed=/^(eng_(piston|rod|valves|camin|camex|crank|oilpump|plugs|flywheel)|tr_(disc|clutch|release|input|upper|output|diff|gear_|selector))/;
const inCabin=/^(eng_|tr_|int_|el_|cool_|exh_|fs_|rs_|br_|ch_|wh_)/;
function renderFrame(){
  const pos=camera.position,above=pos.y-root.position.y;
  const intact=view.mode==='car' && !view.selected && !view.explode && !view.ghostBody && !view.flow &&
    Object.values(SYS).every(sys=>sys.visible) && !Array.from(PARTS.values()).some(p=>p.userData.hidden||p.userData.removed||p.userData.rem);
  if(intact){
    const outside=above>.41&&(Math.abs(pos.x)>2.8||Math.abs(pos.z)>1.28||above>2.2);
    const cabin=above>.9&&above<1.33&&Math.abs(pos.z)<.65&&pos.x>-.55&&pos.x<.3;
    const under=outside&&above>1.05&&!state.doors.bonnet&&!state.doors.tailgate;
    const candidates=cabin&&!state.doors.bonnet?inCabin:outside&&!state.doors.bonnet?closedParts:sealed;
    for(const [id,p] of PARTS)if(p.visible&&(candidates.test(id)||(under&&underFloor.test(id)))){
      hiddenForExterior.push(p);p.visible=false;
    }
  }
  renderer.render(scene,camera);
  for(const p of hiddenForExterior)p.visible=true;
  hiddenForExterior.length=0;
}
function frame(dt) {
  if (APP.game) { APP.game.frame(dt); active = true; return; }
  if (!TEST) simulate(dt);
  // lift
  lift.h = lerp(lift.h, lift.target, 1 - Math.exp(-dt * 2.2));
  if (Math.abs(lift.h - lift.target) < 0.0005) lift.h = lift.target;
  const prevY = root.position.y;
  root.position.y = lift.h + smooth(clamp(view.explode, 0, 1)) * 0.3;
  lift.carriage.position.y = lift.h;
  const dy=root.position.y-prevY;
  if(!TEST && Math.abs(dy)>1e-6){
    if(camTween){
      camTween.to.pos.y+=dy;camTween.to.target.y+=dy;
    } else {camera.position.y+=dy;controls.target.y+=dy;}
  }
  contact.material.opacity = .84*clamp(1-root.position.y/.8,0,1);
  const stage=view.mode==='car'&&SYS.body.visible&&!view.ghostBody&&!view.flow&&view.explode<.4;
  contact.visible=stage&&contact.material.opacity>.01;
  tyreShadows.visible=contact.visible&&SYS.wheels.visible&&view.explode<.01;
  garage.visible=view.mode==='car'&&(view.workshop||lift.h>.01||lift.target>0)&&camera.position.y>.02&&camera.position.y<3.45&&Math.hypot(camera.position.x,camera.position.z)<5.8;
  shadowFloor.visible=stage&&!garage.visible;
  under.intensity = lift.h>.4?10*clamp((lift.h-.4)/.6,0,1):0;
  // engine shake
  const sh = state.running ? 0.0012 * clamp(1.4 - state.rpm / 3000, 0.25, 1) : (state.starting > 0 ? 0.0018 : 0);
  const ff = state.theta * 2.5;
  PT.position.set(E.PT_POS[0] + Math.sin(ff * 0.5) * sh * 0.4, E.PT_POS[1] + Math.sin(ff) * sh, E.PT_POS[2]);
  PT.rotation.z = Math.sin(ff * 0.5 + 1) * sh * 1.2;
  // modules
  if (modules.engine) modules.engine.update(state.theta, state.vvt);
  if (modules.engine && modules.engine.setThrottle) modules.engine.setThrottle(state.running ? state.throttle : 0);
  for (const k of ['chassis', 'trans', 'bay', 'body', 'interior']) if (modules[k] && modules[k].update) { try { modules[k].update(state, dt); } catch (e) { if (!modules[k]._err) { console.error(k + ' update: ' + e.message + '\n' + e.stack); modules[k]._err = 1; } } }
  flow.update(dt,camera,innerHeight,innerWidth<720?25:32);
  nightLights(state,view.dark,lift.h);
  // explode and removals
  view.explode = lerp(view.explode, view.explodeTarget, 1 - Math.exp(-dt * 4));
  if (Math.abs(view.explode - view.explodeTarget) < 0.001) view.explode = view.explodeTarget;
  const ex = smooth(clamp(view.explode, 0, 1));
  let removing = false;
  for (const p of PARTS.values()) {
    const u = p.userData;
    if (!u.basePos) continue;
    if ((u.removed && u.rem < 1) || (!u.removed && u.rem > 0)) removing = true;
    if (u.removed && u.rem < 1) { u.rem = Math.min(1, u.rem + dt * 1.8); if (u.rem >= 1) applyVis(p); }
    else if (!u.removed && u.rem > 0) { u.rem = Math.max(0, u.rem - dt * 2.2); }
    const rk = smooth(u.rem);
    removeDir.copy(u.explode); if (removeDir.lengthSq() < 1e-6) removeDir.set(0, 0.3, 0);
    const ek = view.explodeSys ? (view.explodeSys[u.sys] ? ex : 0) : ex;
    p.position.copy(u.basePos).addScaledVector(u.explode, ek).addScaledVector(removeDir.normalize(), rk * 0.55);
  }
  // cutaway plane follows the crank axis
  CLIP.constant = view.cutaway ? root.position.x + PT.position.x + 0.0005 : 1e6;
  CUT_ON.value = view.cutaway ? 1 : 0;
  // camera tween
  if (camTween) {
    camTween.t = Math.min(1, camTween.t + dt / (camTween.dur || 0.9));
    const k = smooth(camTween.t);
    const {from,to}=camTween;
    controls.target.lerpVectors(from.target,to.target,k);
    const a=from.pos.clone().sub(from.target),b=to.pos.clone().sub(to.target);
    if(a.length()>2.5&&b.length()>2.5&&a.dot(b)<0){
      const sa=new THREE.Spherical().setFromVector3(a),sb=new THREE.Spherical().setFromVector3(b);
      const diff=Math.atan2(Math.sin(sb.theta-sa.theta),Math.cos(sb.theta-sa.theta));
      camera.position.setFromSphericalCoords(lerp(sa.radius,sb.radius,k),lerp(sa.phi,sb.phi,k),sa.theta+diff*k).add(controls.target);
    }else camera.position.lerpVectors(from.pos,to.pos,k);
    camera.fov=lerp(camTween.from.fov,camTween.to.fov,k);camera.updateProjectionMatrix();
    if (camTween.t >= 1) camTween = null;
  }
  compose(dt);
  controls.update();
  fadePosts(TEST ? 1 : dt);
  // shadows are only re-rendered when something big moves (spinning parts and the running engine barely change them)
  const moving = Math.abs(state.steer - state.steerTarget) > 1e-4 ||
    Object.keys(state.doors).some((k) => state.doors[k] !== state.doorTarget[k]) || view.explode !== view.explodeTarget || lift.h !== lift.target || removing;
  frameNo++;
  if ((moving && (!COARSE || frameNo % 2 === 0)) || shadowDirty > 0) { renderer.shadowMap.needsUpdate = true; if (shadowDirty > 0) shadowDirty--; }
  sun.target.position.set(0.3, root.position.y * 0.3, 0);
  sun.position.copy(sun.target.position).add(sunOffset);
  renderFrame();
  const s=state;
  active=!!(camTween||view.flow||moving||s.running||s.starting||s.rpm||s.shift||s.wheelSpeed||s.wipers||s.lights.hazard||s.lights.indLeft||s.lights.indRight||controls.autoRotate);
  if(moving||s.wipers)wake();
}
function resize() {
  const w=window.innerWidth,h=window.innerHeight,old=camera.aspect;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  if(ready&&VIEWS[view.current]&&Math.abs(old-camera.aspect)>.13){
    const saved={...state.doorTarget},ly=lift.target,current=lift.h;
    setView(view.current,true);Object.assign(state.doorTarget,saved);
    lift.target=ly;camera.position.y+=current-lift.h;controls.target.y+=current-lift.h;lift.h=current;
  }
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// dark garage mode so the lights show up
function setDark(on) {
  view.dark=on;
  hemi.intensity = on ? .15 : 2.0;
  sun.intensity = on ? .22 : 2.1;
  fill.intensity = on ? .12 : 1.15;
  scene.background=on||view.flow?nightTex:bgTex;
  scene.fog.color.setHex(on?0x07080a:0xc4cfd9);
  scene.traverse(o=>{
    const m=o.material;if(!m?.isMeshStandardMaterial)return;
    m.userData.baseEnv??=m.envMapIntensity;
    m.envMapIntensity=on?.2*m.userData.baseEnv:m.userData.baseEnv;
  });
  shop.setDark(on);
  markShadows();
}

// ---------------------------------------------------------------- app object, test API
export const APP = {
  THREE, scene, camera, controls, renderer, root, PT, state, view, lift, modules, PARTS, SYS, SYSTEM_LIST, VIEWS, buildErrors,
  setFlow, FLOWS, wiring, setView, zoomOut, focusPart, pick, markShadows, setDark, setCutaway, setDims, setHighlight, setGhost, setPartHidden, setSystemVisible, removePart, isolatePart, showAll, applyVis, frame, simulate,
  ready: false, onResize: () => resize(),
};
window.APP = APP;
APP.resetTest = () => {
  setFlow(null); showAll(); setGhost(false); setDark(false); setCutaway(false); setDims(false); view.explode = view.explodeTarget = 0; lift.h = lift.target = 0;
  for (const k of Object.keys(state.doors)) state.doors[k] = state.doorTarget[k] = 0;
  Object.assign(state.lights, { head: 0, brake: 0, reverse: 0, hazard: 0, indLeft: 0, indRight: 0, fog: 0 });
  Object.assign(state, { shift:null,starting:0,theta:0,wheelSpeed:0,wheelAngle:0,speedKmh:0,blink:false,steer: 0, steerTarget: 0, gear: 'N', wipers: 0, running: false, rpm: 0, throttle: 0, brake: 0, clutch: 0 });
  for (const p of PARTS.values()) setHighlight(p, false);
};
APP.test = async (o = {}) => {
  if (o.reset) APP.resetTest();
  if (o.size) { renderer.setSize(o.size[0], o.size[1], false); camera.aspect = o.size[0] / o.size[1]; camera.updateProjectionMatrix(); }
  if (o.state) for (const [k, v] of Object.entries(o.state)) { if (typeof v === 'object' && !Array.isArray(v)) Object.assign(state[k], v); else state[k] = v; }
  if (o.state && o.state.doors) Object.assign(state.doorTarget, o.state.doors);
  if (o.hide) for (const s of o.hide) if (SYS[s]) setSystemVisible(s, false);
  if (o.hideParts) for (const id of o.hideParts) { const p = PARTS.get(id); if (p) setPartHidden(p, true); }
  if (o.ghost) setGhost(true);
  if (o.dark) setDark(true);
  if (o.dims !== undefined) setDims(!!o.dims);

  if (o.explode !== undefined) { view.explode = view.explodeTarget = o.explode; }
  if (o.lift !== undefined) { lift.h = lift.target = o.lift; }
  if (o.view) setView(o.view, true);
  if (o.flow) { setView('flow_' + o.flow, true); setFlow(o.flow, o.flowMode || 0); }
  if(o.cutaway)setView("section",true);
  if (o.cam) { camera.position.set(...o.cam.pos); controls.target.set(...o.cam.target); if (o.cam.fov) { camera.fov = o.cam.fov; camera.updateProjectionMatrix(); } }
  if (o.select) { const p = PARTS.get(o.select); if (p) setHighlight(p, true); }
  frame(0.016); frame(0.016);
  const info = renderer.info.render;
  let tris=0,meshes=0;
  const perSys={};
  root.traverse(x=>{if(x.isMesh){const n=(x.geometry.index?.count??x.geometry.attributes.position.count)/3*(x.isInstancedMesh?x.count:1);
    tris+=n;meshes++;
    const sys=partOf(x)?.userData.sys||'other';perSys[sys]=(perSys[sys]||0)+n;}});
  return { calls: info.calls, triangles: info.triangles, meshes, tris: Math.round(tris), parts: PARTS.size, perSys, errors: buildErrors, buildTimes };
};

// ---------------------------------------------------------------- boot
export const boot=(async () => {
  resize();
  await loadModules();
  setView('front34', true);
  APP.ready = ready = true;
  if(buildErrors.length&&!TEST)throw Error('The model could not finish loading.');
  if (!TEST && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    // short fly-in from further out once the car is built
    const end = { pos: camera.position.clone(), target: controls.target.clone(),fov:camera.fov };
    const start = { pos: end.pos.clone().sub(end.target).multiplyScalar(1.14).add(end.target).add(V(0,.26,0)), target:end.target.clone(),fov:camera.fov };
    camera.position.copy(start.pos);
    camTween = { from: start, to: end, t: 0, dur: 1.32 };
  }
  if (TEST) { $('load').style.display = 'none'; frame(0.016); return; }
  const ui=await import('./ui.js');ui.initUI(APP);
  $('load').classList.add('done');
  renderer.setAnimationLoop(() => { const dt=Math.min(clock.getDelta(),.07);if(document.hidden||(!active&&!shadowDirty&&performance.now()>idleUntil))return;frame(dt); if (APP.onFrame) APP.onFrame(dt); });
})();
