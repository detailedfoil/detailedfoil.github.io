// The mechanic game. This file is the engine: it copies the parts a job needs into their own scene, shows the
// rest of the car as an x-ray, and runs a list of steps. The jobs themselves are data, in gamejobs.js.
import { THREE, PARTS, M, clamp, smooth } from './core.js';
import { JOBS } from './gamejobs.js';

const V = (x = 0, y = 0, z = 0) => (x.isVector3 ? x.clone() : Array.isArray(x) ? new THREE.Vector3(...x) : new THREE.Vector3(x, y, z));
const HOLD = ['Hex key', 'Socket', 'Torx', 'Breaker bar', 'Piston tool', 'Screwdriver', 'Oil bottle'], RUB = ['Wire brush', 'Grease', 'Cloth'];
// what the finger does with each tool: hold on a bolt, rub a surface, or just tap
const gesture = (s) => (s.torque || HOLD.includes(s.tool) ? 'hold' : RUB.includes(s.tool) ? 'rub' : 'tap');

// ---------------------------------------------------------------- results and half-finished jobs, kept in this browser
const KEY = 'v50.game.v1';
let store = { best: {}, at: {}, quiet: false };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s === 'object') store = { best: { ...s.best }, at: { ...s.at }, quiet: !!s.quiet }; } catch { /* storage blocked or damaged */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* the game still works without it */ } };
export const gameJobs = () => JOBS.map((j) => ({ id: j.id, name: j.name, level: j.level, steps: j.steps.length, best: store.best[j.id], at: store.at[j.id]?.n < j.steps.length ? store.at[j.id].n : 0 }));
export const forgetJob = (id) => { delete store.at[id]; save(); };
export const starsFor = (mistakes) => (mistakes === 0 ? 3 : mistakes < 4 ? 2 : 1);
export const clockText = (ms) => { const t = Math.round(ms / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

// ---------------------------------------------------------------- sounds, made on the spot
let ac = null;
const wake = () => { if (store.quiet) return; try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { ac = null; } };
const note = (type, f0, f1, len, vol, delay = 0) => {
  if (!ac || store.quiet) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
};
const sound = {
  tick: () => note('square', 2100, 900, .018, .035), rub: () => note('triangle', 900, 500, .03, .03),
  click: () => { note('square', 1500, 700, .03, .09); note('square', 1100, 500, .04, .07, .05); },
  off: () => note('sine', 190, 70, .14, .22), on: () => note('sine', 120, 60, .12, .26),
  bad: () => note('sawtooth', 150, 90, .2, .08),
  done: () => [523, 659, 784].forEach((f, i) => note('triangle', f, f, .3, .1, i * .13)),
};

// ---------------------------------------------------------------- quick picking
// Triangles from one moulding sit next to each other in the merged meshes, so boxes round every 128 of them let a
// ray skip nearly all of an engine. Kept per geometry, so a second game starts with them ready.
const boxes = new WeakMap(), CH = 128, inv = new THREE.Matrix4(), lray = new THREE.Ray(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), H = new THREE.Vector3();
const corner = (a, ix, i, out) => out.fromBufferAttribute(a, ix ? ix.getX(i) : i);
function quickRay(caster, hits) {
  const g = this.geometry, a = g.attributes.position, ix = g.index, N = Math.floor((ix ? ix.count : a.count) / 3);
  let list = boxes.get(g);
  if (!list) {
    list = [];
    for (let t = 0; t < N; t += CH) { const b = new THREE.Box3(); for (let i = t * 3; i < Math.min(N, t + CH) * 3; i++) b.expandByPoint(corner(a, ix, i, A)); list.push(b.expandByScalar(1e-5)); }
    boxes.set(g, list);
  }
  lray.copy(caster.ray).applyMatrix4(inv.copy(this.matrixWorld).invert());
  const cull = this.material.side === THREE.FrontSide;
  let best = Infinity;
  for (let c = 0; c < list.length; c++) {
    if (!lray.intersectsBox(list[c])) continue;
    for (let t = c * CH; t < Math.min(N, (c + 1) * CH); t++) {
      corner(a, ix, t * 3, A); corner(a, ix, t * 3 + 1, B); corner(a, ix, t * 3 + 2, C);
      if (!lray.intersectTriangle(A, B, C, cull, H)) continue;
      const d = H.applyMatrix4(this.matrixWorld).distanceTo(caster.ray.origin); if (d < best) best = d;
    }
  }
  if (best < Infinity) hits.push({ distance: best, object: this });
}

export function startGame(APP, jobId, onExit) {
  const JOB = JOBS.find((j) => j.id === jobId), STEPS = JOB.steps;
  const { camera, controls, renderer } = APP;
  const scene = new THREE.Scene(); scene.environment = APP.scene.environment;
  scene.add(new THREE.HemisphereLight(0xe8f0fa, 0x40382f, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 3, 2); scene.add(key);
  const back = new THREE.DirectionalLight(0xbdd3ff, 1.1); back.position.set(0, 1, -3); scene.add(back);
  const torch = new THREE.DirectionalLight(0xfff4e0, .2); scene.add(torch, torch.target); // held where you are looking from
  const owned = []; // everything made here, thrown away on the way out
  const own = (x) => { owned.push(x); return x; };

  // ---------------------------------------------------------------- copies of the car's own parts, in the car's own frame
  APP.root.updateMatrixWorld(true);
  const lift = APP.root.matrixWorld.clone().invert(), taken = new Set();
  const obj = {};     // name -> { g, label, off, stay, solid, ghost }: whole parts
  const rigs = {};    // id -> a bolt, clip or plug that moves along its own axis
  const traps = {};   // id -> { label, text, pts }: things to leave alone
  const copy = (id) => {
    const p = PARTS.get(id), c = p.clone(true), g = new THREE.Group(); taken.add(id);
    new THREE.Matrix4().multiplyMatrices(lift, p.parent.matrixWorld)
      .multiply(new THREE.Matrix4().compose(p.userData.basePos || p.position, p.quaternion, p.scale)).decompose(c.position, c.quaternion, c.scale);
    c.traverse((o) => { o.visible = true; if (JOB.still && o.userData.dyn) o.rotation.set(0, 0, 0); });
    g.add(c); return g;
  };
  const enter = (name, g, label, opt = {}) => { scene.add(g); g.updateMatrixWorld(true); obj[name] = { g, label, off: V(opt.off || [0, 0, 0]), stay: !!opt.stay, solid: !!opt.solid }; g.visible = !opt.hidden; return g; };
  const METAL = [M.steel, M.steelDark, M.steelCut, M.steelDarkCut, M.zinc].filter(Boolean);
  // cut the triangles that sit wholly inside a region out of a copied part, so a moulded-in bolt can move by itself
  const carve = (name, inside, mats = null) => {
    const out = new THREE.Group(), src = obj[name].g; src.updateMatrixWorld(true);
    const list = []; src.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && (!mats || mats.includes(o.material))) list.push(o); });
    const p = new THREE.Vector3();
    for (const o of list) {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, a = g.attributes.position, N = a.count, hit = new Uint8Array(N / 3); let n = 0;
      for (let i = 0; i < N; i += 3) {
        let all = 1; for (let j = 0; j < 3 && all; j++) { p.fromBufferAttribute(a, i + j).applyMatrix4(o.matrixWorld); if (!inside(p)) all = 0; }
        hit[i / 3] = all; n += all;
      }
      if (n) {
        const pick = (want, count) => {
          const r = own(new THREE.BufferGeometry());
          for (const [k, at] of Object.entries(g.attributes)) {
            const s = at.itemSize, arr = new Float32Array(count * 3 * s); let w = 0;
            for (let t = 0; t < hit.length; t++) if (hit[t] === want) for (let v = t * 3; v < t * 3 + 3; v++) for (let c = 0; c < s; c++) arr[w++] = at.array[v * s + c];
            r.setAttribute(k, new THREE.BufferAttribute(arr, s));
          }
          return r;
        };
        const m = new THREE.Mesh(pick(1, n), o.material); o.matrixWorld.decompose(m.position, m.quaternion, m.scale); out.add(m);
        o.geometry = pick(0, hit.length - n);
      }
    }
    if (!out.children.length) console.warn('game: nothing to carve from ' + name);
    scene.add(out); out.updateMatrixWorld(true); return out;
  };
  const mesh = (g, m, parent = scene, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(own(g), m); o.position.set(x, y, z); parent.add(o); return o; };
  // something that moves along dir by `out` metres while it turns; k = 0 is home, 1 is out
  const rig = (id, label, o, dir, { out = .06, turns = 4, stay = false, pt = null, r = .008 } = {}) => {
    o.updateMatrixWorld(true);
    if (o.parent !== scene) scene.attach(o);
    const at = new THREE.Box3().setFromObject(o).getCenter(V());
    o.updateMatrix();
    rigs[id] = { id, label, o, at, dir: V(dir).normalize(), dist: out, turns, stay, pt: pt && V(pt), r, m0: o.matrix.clone(), k: 0, twist: 0 };
    return rigs[id];
  };
  const pose = (r, k) => {
    r.k = k;
    const c = r.at, d = r.dist * k, q = new THREE.Quaternion().setFromAxisAngle(r.dir, r.turns * Math.PI * 2 * k + r.twist);
    new THREE.Matrix4().makeTranslation(c.x + r.dir.x * d, c.y + r.dir.y * d, c.z + r.dir.z * d).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
      .multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)).multiply(r.m0).decompose(r.o.position, r.o.quaternion, r.o.scale);
  };
  const zinc = own(new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: .8, roughness: .35 })), black = own(new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: .6 }));
  const Y = V(0, 1, 0), Zz = V(0, 0, 1);
  const along = (o, dir, from = Y) => { o.quaternion.setFromUnitVectors(from, V(dir).normalize()); return o; };
  const zCyl = (r, h, seg = 16) => new THREE.CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2);
  // cloned materials, so a worn part can look worn and its replacement clean
  const worn = {};
  const wear = (name, colour, amount, skip = []) => {
    const list = worn[name] ||= []; const c = new THREE.Color(colour);
    if (!list.length) (obj[name]?.g || rigs[name].o).traverse((o) => { if (o.isMesh && !skip.includes(o.material)) { const m = own(o.material.clone()); list.push({ m, base: m.color.clone(), rough: m.roughness, metal: m.metalness }); o.material = m; } });
    for (const w of list) { w.colour = c; w.m.color.copy(w.base).lerp(c, amount); w.m.roughness = w.rough + (1 - w.rough) * amount * .7; w.m.metalness = w.metal * (1 - amount * .8); }
  };
  const grime = (name, amount) => { if (worn[name]?.length) wear(name, worn[name][0].colour, amount); };
  const ticks = []; // extra things that move every frame
  const kit = {
    THREE, V, M, METAL, scene, obj, rigs, mesh, own, zCyl, along, zinc, black, carve, wear, grime, ticks, traps,
    part: (name, ids, opt = {}) => { const g = new THREE.Group(); for (const id of [ids].flat()) g.add(copy(id)); return enter(name, g, opt.label || PARTS.get([ids].flat()[0]).userData.name, opt); },
    solid: (...ids) => { for (const id of ids) enter(id, copy(id), PARTS.get(id).userData.name, { solid: true }); },
    hide: (...ids) => ids.forEach((id) => taken.add(id)),
    add: (name, g, label, opt) => enter(name, g, label, opt),
    rig,
    // see the inside of a thin moulding once its lid is off
    hollow: (name) => obj[name].g.traverse((o) => { if (o.isMesh) { o.material = own(o.material.clone()); o.material.side = THREE.DoubleSide; } }),
    named: (name, fx) => { const a = []; obj[name].g.traverse((o) => { if (o.name === fx) a.push(o); }); return a; },
    // a bolt that is already modelled: found by where it is, given a thread so it has something to pull out
    bolt: (id, label, from, at, dir, { reach = .011, mats = METAL, shank = [.003, .03], ...opt } = {}) => {
      const c = V(at), o = carve(from, (p) => p.distanceTo(c) < reach, mats), d = V(dir).normalize();
      const r = rig(id, label, o, d, opt);
      if (shank) { const s = mesh(new THREE.CylinderGeometry(shank[0], shank[0], shank[1], 10), zinc); along(s, d); s.position.copy(r.at).addScaledVector(d, -shank[1] / 2 - .001); o.attach(s); }
      return r;
    },
    // a bolt the car model leaves out
    make: (id, label, at, dir, { head = .0085, len = .03, hex = true, ...opt } = {}) => {
      const g = new THREE.Group(); along(g, dir); g.position.copy(V(at)); scene.add(g);
      mesh(new THREE.CylinderGeometry(head * .6, head * .6, len, 12), zinc, g, 0, -len / 2, 0); mesh(new THREE.CylinderGeometry(head, head, head * .9, hex ? 6 : 16), zinc, g, 0, head * .45, 0);
      if (!hex) mesh(new THREE.CylinderGeometry(head * .48, head * .48, head * .3, 6), black, g, 0, head * .85, 0);
      return rig(id, label, g, dir, { ...opt, pt: opt.pt || V(at).addScaledVector(V(dir).normalize(), head * .9) });
    },
    trap: (id, label, text, pts) => { traps[id] = { label, text, pts }; },
    tween: (dur, fn, done) => tween(dur, fn, done),
    pose, spin: (id, to) => spin(id, to),
  };
  JOB.setup(kit);
  for (const p of Object.values(obj)) p.g.traverse((o) => { if (o.isInstancedMesh) o.raycast = () => {}; else if (o.isMesh) o.raycast = quickRay; });
  scene.updateMatrixWorld(true);

  // ---------------------------------------------------------------- the rest of the car as an x-ray
  // The car itself is drawn with one see-through material. It only changes when the camera does, so it is drawn to
  // a picture and reused. Layer 1 is the bodywork, 2 the rest, 3 is left out.
  const [ex, ey, ez] = JOB.focus, [near, far] = JOB.fade || [.3, .75];
  const xray = (base, edge) => own(new THREE.ShaderMaterial({
    uniforms: { base: { value: base }, edge: { value: edge }, job: { value: V(ex, ey, ez) }, fade: { value: new THREE.Vector2(near, far) } }, transparent: true, depthWrite: false,
    vertexShader: `uniform vec3 job; varying vec3 n; varying vec3 v; varying float away;
      void main() { vec4 p = vec4(position, 1.0); vec3 m = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; m = mat3(instanceMatrix) * m;
        #endif
        vec4 q = modelViewMatrix * p; n = normalMatrix * m; v = -q.xyz; away = distance((modelMatrix * p).xyz, job); gl_Position = projectionMatrix * q; }`,
    fragmentShader: `uniform float base; uniform float edge; uniform vec2 fade; varying vec3 n; varying vec3 v; varying float away;
      void main() { float r = 1.0 - abs(dot(normalize(n), normalize(v)));
        gl_FragColor = vec4(0.45, 0.72, 1.0, (base + edge * r * r * r) * (0.25 + 0.75 * smoothstep(fade.x, fade.y, away))); }`,
  }));
  const shell = xray(.04, .4), inner = xray(.016, .14);
  const ghost = new THREE.Scene(), eye = camera.clone(), home = { parent: APP.root.parent, pos: APP.root.position.clone(), quat: APP.root.quaternion.clone() };
  for (const [id, p] of PARTS) p.traverse((o) => { if (o.isMesh) o.layers.set(taken.has(id) || !p.userData.basePos ? 3 : p.userData.sys === 'body' ? 1 : 2); });
  ghost.add(APP.root); APP.root.position.set(0, 0, 0); APP.root.quaternion.identity();
  ghost.updateMatrixWorld(true);
  const layer = own(new THREE.WebGLRenderTarget(1, 1)), paper = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const sheet = new THREE.Mesh(own(new THREE.PlaneGeometry(2, 2)), own(new THREE.ShaderMaterial({
    uniforms: { map: { value: layer.texture } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 u; void main() { gl_FragColor = texture2D(map, u); }',
  })));
  sheet.frustumCulled = false; paper.add(sheet);
  const night = new THREE.Color().setRGB(0x22 / 255, 0x2b / 255, 0x35 / 255, THREE.LinearSRGBColorSpace), size = new THREE.Vector2(), was = new THREE.Color();
  let drawn = '';
  const draw = () => {
    camera.updateMatrixWorld();
    renderer.getDrawingBufferSize(size).multiplyScalar(.75).floor();
    const now = camera.matrixWorld.elements.join() + camera.projectionMatrix.elements.join() + size.x + 'x' + size.y;
    const auto = renderer.autoClear; renderer.autoClear = false;
    if (now !== drawn) {
      drawn = now; layer.setSize(size.x, size.y);
      eye.copy(camera, false);
      const alpha = renderer.getClearAlpha(); renderer.getClearColor(was);
      renderer.setRenderTarget(layer); renderer.setClearColor(night, 1); renderer.clear();
      for (const [mat, l] of [[inner, 2], [shell, 1]]) { ghost.overrideMaterial = mat; eye.layers.set(l); renderer.render(ghost, eye); }
      renderer.setRenderTarget(null); renderer.setClearColor(was, alpha);
    }
    renderer.clear(); renderer.render(paper, flat); renderer.clearDepth(); renderer.render(scene, camera);
    renderer.autoClear = auto;
  };

  // ---------------------------------------------------------------- where a refitted part goes: a pulsing blue outline
  const blue = own(new THREE.ShaderMaterial({
    uniforms: { t: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec3 n; varying vec3 v; void main() { vec4 p = vec4(position, 1.0); vec3 m = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; m = mat3(instanceMatrix) * m;
        #endif
        vec4 q = modelViewMatrix * p; n = normalMatrix * m; v = -q.xyz; gl_Position = projectionMatrix * q; }`,
    fragmentShader: 'uniform float t; varying vec3 n; varying vec3 v; void main() { float r = 1.0 - abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(0.35, 0.78, 1.0, (0.10 + 0.55 * r * r) * t); }',
  }));
  const setGhost = (x, on) => {
    if (!!x.ghost === on) return; x.ghost = on;
    (x.g || x.o).traverse((o) => { if (o.isMesh) { if (on) { o.userData.real = o.material; o.material = blue; } else { o.material = o.userData.real; delete o.userData.real; } } });
  };

  // ---------------------------------------------------------------- moving things
  const tweens = [];
  const tween = (dur, fn, done) => tweens.push({ t: 0, dur, fn, done });
  const flush = () => { while (tweens.length) { const w = tweens.shift(); w.fn(1); w.done?.(); } };
  const spin = (id, to) => { const r = rigs[id], from = r.k; r.o.visible = true; tween(from === to ? .12 : .5, (k) => pose(r, from + (to - from) * k), () => { if (to === 1 && !r.stay) r.o.visible = false; }); };
  const slide = (name, to, hide) => {
    const p = obj[name], from = p.g.position.clone(); p.g.visible = true;
    tween(.7, (k) => { p.g.position.lerpVectors(from, to, k); JOB.follow?.(kit, name); }, () => { if (hide) p.g.visible = false; });
  };
  const nudge = (id, turn) => { const r = rigs[id], from = r.twist; tween(.3, (k) => { r.twist = from + turn * k; pose(r, r.k); }); };
  const zero = V();
  const act = {
    off: (id) => spin(id, 1), on: (id) => { setGhost(rigs[id], false); rigs[id].wait = false; spin(id, 0); },
    slack: (id) => nudge(id, .25), nip: (id) => nudge(id, -.15),
    take: (id) => slide(id, obj[id].off, !obj[id].stay),
    fit: (id) => { const p = obj[id]; setGhost(p, false); p.g.position.copy(p.off); slide(id, zero, false); },
  };
  const perform = (s, id) => { if (typeof s.do === 'function') s.do(kit, id); else if (s.do) act[s.do](id); };

  // ---------------------------------------------------------------- the job
  let n = 0, left = [], last = null, mistakes = 0, hinting = false, done = false, spent = 0, clock = performance.now(), quietSince = clock;

  // ---------------------------------------------------------------- camera
  const saved = { pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov, min: controls.minDistance, max: controls.maxDistance, pmin: controls.minPolarAngle, pmax: controls.maxPolarAngle, auto: controls.autoRotate };
  controls.autoRotate = false; controls.minDistance = .2; controls.maxDistance = 4; controls.minPolarAngle = .05; controls.maxPolarAngle = Math.PI - .05;
  camera.fov = 36;
  let cam = null, side = '', first = true;
  const aim = (name) => {
    if (!name || name === side) return; side = name;
    const v = JOB.views[name], target = V(v.at), narrow = clamp(1 / camera.aspect, 1, 2);
    cam = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), t1: target, p1: target.clone().addScaledVector(V(v.dir).normalize(), v.d * narrow) };
    if (first) { camera.position.copy(cam.p1); controls.target.copy(target); cam = null; }
  };
  const frameShift = () => { const w = window.innerWidth, h = window.innerHeight; camera.setViewOffset(w, h, 0, h * .05, w, h); };
  frameShift();

  // ---------------------------------------------------------------- panel
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const hud = h('div'); hud.id = 'game';
  const top = h('div', 'card'), head = h('div', 'gh'), count = h('span'), score = h('span'), track = h('div', 'track'), gone = h('b'), text = h('div', 'gt'), msg = h('div', 'gm');
  track.append(gone); head.append(count, score); top.append(head, track, text, msg);
  const bottom = h('div', 'card'), hand = h('div', 'hand'), how = h('div', 'how'), meter = h('div', 'meter'), fill = h('b'), read = h('span', 'read'), foot = h('div', 'foot');
  meter.append(fill);
  const hintB = h('button', 'btn', 'Hint'), pedalB = h('button', 'btn pri'), noiseB = h('button', 'btn'), quitB = h('button', 'btn', 'Quit');
  foot.append(pedalB, hintB, noiseB, quitB);
  bottom.append(hand, how, meter, read, foot); hud.append(top, bottom);
  document.body.append(hud); document.body.classList.add('gaming');
  const say = (s, bad) => { msg.textContent = s; msg.classList.toggle('bad', !!bad); };
  const gauge = (frac, label) => { fill.style.width = clamp(frac, 0, 1) * 100 + '%'; read.textContent = label || ''; };
  const noise = () => { noiseB.textContent = store.quiet ? 'Sound off' : 'Sound on'; };
  noiseB.onclick = () => { store.quiet = !store.quiet; save(); noise(); wake(); sound.click(); }; noise();
  const step = () => STEPS[Math.min(n, STEPS.length - 1)];
  function ui() {
    const s = step(), g = gesture(s), off = done || !!s.button;
    hand.textContent = off ? '' : s.tool === 'Hand' ? 'Bare hands' : 'In your hand: ' + s.tool.toLowerCase() + (s.torque ? ', set to ' + s.torque + ' Nm' : '');
    how.textContent = off ? '' : { hold: s.torque ? 'Press and hold until it clicks.' : 'Press and hold on it.', rub: 'Rub your finger back and forth on it.', tap: ['fit', 'on'].includes(s.do) ? 'Tap the blue outline.' : s.ids.length > 1 ? 'Tap each one.' : 'Tap it.' }[g] + (g === 'hold' && s.ids.length > 1 ? ' Then slide to the next.' : '');
    hand.style.display = how.style.display = off ? 'none' : '';
    meter.style.display = read.style.display = !off && g !== 'tap' ? '' : 'none';
    score.textContent = mistakes === 1 ? '1 mistake' : mistakes + ' mistakes';
    pedalB.style.display = !done && s.button ? '' : 'none'; pedalB.textContent = s.button || '';
    hintB.style.display = off ? 'none' : '';
    gone.style.width = (done ? 100 : n / STEPS.length * 100) + '%';
    quitB.textContent = done ? 'Back to the car' : 'Quit';
  }
  const timeSpent = () => spent + performance.now() - clock;
  // show where things go back: whole parts at home, bolts just out of their holes
  const outline = (s) => { for (const id of s.ids) { if (s.do === 'fit') { obj[id].g.visible = true; obj[id].g.position.copy(zero); setGhost(obj[id], true); } else if (s.do === 'on' && rigs[id].k === 1) { rigs[id].o.visible = true; pose(rigs[id], Math.min(1, .022 / rigs[id].dist)); rigs[id].k = 1; rigs[id].wait = true; setGhost(rigs[id], true); } } };
  // outlines wait until whatever is still moving has arrived
  let pending = false, stir = 0, still = '';
  const settle = () => { pending = false; if (!done) outline(STEPS[n]); };
  function open() {
    const s = STEPS[n]; left = [...s.ids]; last = null; hinting = false; quietSince = stir = performance.now();
    count.textContent = JOB.name + ' · step ' + (n + 1) + ' of ' + STEPS.length;
    gauge(0); text.textContent = s.text; aim(s.view);
    s.before?.(kit);
    pending = true; if (!tweens.length) settle();
    store.at[JOB.id] = { n, ms: Math.round(timeSpent()), mistakes }; save(); ui();
  }
  function finish() {
    done = true; stir = performance.now();
    const ms = timeSpent(), stars = starsFor(mistakes), old = store.best[JOB.id], better = !old || mistakes < old.mistakes || (mistakes === old.mistakes && ms < old.ms);
    if (better) store.best[JOB.id] = { mistakes, ms: Math.round(ms) };
    delete store.at[JOB.id]; save(); sound.done();
    count.textContent = 'Job done  ' + '★'.repeat(stars) + '☆'.repeat(3 - stars);
    say(better && old ? 'New best.' : old ? 'Best: ' + clockText(old.ms) + ', ' + old.mistakes + (old.mistakes === 1 ? ' mistake.' : ' mistakes.') : '');
    text.textContent = JOB.result + ' in ' + clockText(ms) + '. ' + (mistakes === 0 ? 'Not one mistake.' : mistakes + (mistakes === 1 ? ' mistake.' : ' mistakes.')) + ' ' + JOB.real;
    aim(JOB.end); ui();
  }
  const wrong = (t) => { mistakes++; sound.bad(); navigator.vibrate?.([40, 40, 40]); say(t, true); ui(); };
  const STAR = 'Star pattern: skip to a nut across from the last one.';
  // in a ring of bolts, skip at least one each time while there is a non-neighbour left
  const outOfOrder = (id) => {
    const s = STEPS[n], N = s.ids.length, apart = (a, b) => { const d = Math.abs(s.ids.indexOf(a) - s.ids.indexOf(b)); return Math.min(d, N - d); };
    return s.star && last !== null && apart(id, last) === 1 && left.some((x) => apart(x, last) > 1);
  };
  const advance = (s) => { s.after?.(kit); n++; if (n === STEPS.length) finish(); else open(); };
  function use(id) {
    if (done) return;
    const s = STEPS[n];
    if (traps[id]) return wrong(traps[id].text);
    if (!s.ids.includes(id)) { if (s.wrong?.[id]) return wrong(s.wrong[id]); return say('That is the ' + (obj[id] || rigs[id]).label.toLowerCase() + '. Not what this step needs.'); }
    if (!left.includes(id)) return say('You have done that one.');
    if (outOfOrder(id)) return wrong(STAR);
    last = id; left.splice(left.indexOf(id), 1); hinting = false; quietSince = performance.now();
    if (s.torque) sound.click(); else if (['on', 'fit'].includes(s.do)) sound.on(); else sound.off();
    perform(s, id);
    say(s.torque ? 'Click. ' + s.torque + ' Nm.' : left.length ? left.length + ' to go.' : s.good || 'Done.');
    if (!left.length) advance(s);
  }
  pedalB.onclick = () => { const s = STEPS[n]; if (done || !s?.button) return; wake(); sound.click(); say(s.good || 'Done.'); s.do?.(kit); advance(s); };
  hintB.onclick = () => { hinting = true; say('Look for the yellow ring.'); };

  // ---------------------------------------------------------------- finding things on screen
  const canvas = renderer.domElement, ray = new THREE.Raycaster();
  const screen = (p) => { const q = p.clone().project(camera), r = canvas.getBoundingClientRect(); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height, z: q.z }; };
  const point = (id) => { const r = rigs[id]; return r ? (r.pt || r.at).clone().addScaledVector(r.dir, r.dist * (r.wait ? 0 : r.k)) : null; };
  const seen = (skip) => Object.entries(obj).filter(([k, p]) => p.g.visible && !p.ghost && k !== skip).map(([, p]) => p.g);
  // a point counts when no metal sits well in front of it
  const exposed = (p) => {
    const d = p.clone().sub(camera.position), len = d.length(); ray.set(camera.position, d.normalize());
    return !ray.intersectObjects(seen(), true).some((x) => x.distance < len - .035);
  };
  const nameOf = (o) => { while (o.parent && o.parent !== scene) o = o.parent; return Object.keys(obj).find((k) => obj[k].g === o); };
  const cast = (x, y, wanted) => {
    const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
    const ghosts = left.filter((id) => obj[id]?.ghost).map((id) => obj[id].g);
    if (wanted && ghosts.length) { const g = ray.intersectObjects(ghosts, true)[0]; return g ? nameOf(g.object) : null; }
    const hit = ray.intersectObjects(seen(), true)[0]; return hit ? nameOf(hit.object) : null;
  };
  function at(x, y) {
    const s = step(), whole = left.some((id) => obj[id]);
    if (whole) { const k = cast(x, y, true); if (left.includes(k)) return k; }
    let best = null;
    const look = (id, p, want, lim) => { const q = screen(p), d = Math.hypot(q.x - x, q.y - y); if (d > lim) return; const rank = d - (want ? 14 : 0); if ((!best || rank < best.rank) && q.z < 1 && exposed(p)) best = { id, rank }; };
    for (const id of Object.keys(rigs)) { const r = rigs[id], want = left.includes(id); if (r.o.visible && (want || (r.k === 0 || r.stay))) look(id, point(id), want, want ? 34 : 24); }
    for (const id of Object.keys(traps)) for (const p of traps[id].pts(kit)) look(id, p, false, 24);
    if (best) return best.id;
    if (whole) for (let i = 0; i < 8; i++) { const k = cast(x + Math.cos(i * Math.PI / 4) * 16, y + Math.sin(i * Math.PI / 4) * 16, true); if (left.includes(k)) return k; }
    return cast(x, y);
  }
  // somewhere on a part that a finger can reach, for hints and for the tests
  const spots = (name) => {
    const p = obj[name]; if (p.spots) return p.spots;
    const list = []; p.g.updateMatrixWorld(true);
    p.g.traverse((o) => { if (!o.isMesh || o.isInstancedMesh) return; const a = o.geometry.attributes.position, ix = o.geometry.index, N = (ix ? ix.count : a.count) / 3, stepBy = Math.max(1, Math.floor(N / 14)); for (let t = 0; t < N; t += stepBy) { const c = V(), q = V(); for (let j = 0; j < 3; j++) c.add(q.fromBufferAttribute(a, ix ? ix.getX(t * 3 + j) : t * 3 + j).applyMatrix4(o.matrixWorld)); list.push(c.divideScalar(3).sub(p.g.position)); } });
    const mid = list.reduce((s, q) => s.add(q), V()).divideScalar(list.length || 1); list.sort((a, b) => a.distanceToSquared(mid) - b.distanceToSquared(mid));
    return (p.spots = list);
  };
  const reach = (id, most = 60) => {
    if (rigs[id]) { const p = point(id), q = screen(p); return { p, x: q.x, y: q.y, ok: q.x > 8 && q.x < window.innerWidth - 8 && q.y > 100 && q.y < window.innerHeight - 165 && at(q.x, q.y) === id }; }
    const list = spots(id), stepBy = Math.max(1, Math.floor(list.length / most)); let any = null;
    for (let i = 0; i < list.length; i += stepBy) { const p = list[i].clone().add(obj[id].g.position), q = screen(p); if (q.x < 20 || q.x > window.innerWidth - 20 || q.y < 130 || q.y > window.innerHeight - 170) continue; any ||= { p, x: q.x, y: q.y, ok: false }; if (cast(q.x, q.y, true) === id) return { p, x: q.x, y: q.y, ok: true }; }
    return any || { p: spots(id)[0], x: 0, y: 0, ok: false };
  };

  // ---------------------------------------------------------------- hint rings
  const ringTex = own((() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.strokeStyle = '#ffd34d'; g.lineWidth = 7; g.beginPath(); g.arc(32, 32, 26, 0, 7); g.stroke(); return new THREE.CanvasTexture(c); })());
  const ringMat = own(new THREE.SpriteMaterial({ map: ringTex, depthTest: false, sizeAttenuation: false, transparent: true }));
  const rings = Array.from({ length: 8 }, () => { const s = new THREE.Sprite(ringMat); s.visible = false; s.renderOrder = 9; s.raycast = () => {}; scene.add(s); return s; });
  let ringAt = null; // { step, pts }

  // ---------------------------------------------------------------- the tool itself, on the bolt while you hold
  const steel = own(new THREE.MeshStandardMaterial({ color: 0xaeb6bf, metalness: .9, roughness: .3 })), grip = own(new THREE.MeshStandardMaterial({ color: 0xd23b2f, roughness: .55 }));
  const tools = {};
  const makeTool = (kind) => {
    const g = new THREE.Group(), c = (r, len, y, mat = steel, seg = 14, r2 = r) => mesh(new THREE.CylinderGeometry(r2, r, len, seg), mat, g, 0, y, 0);
    const bar = (len, y, r = .006) => { const b = mesh(new THREE.CylinderGeometry(r, r, len, 12).rotateZ(-Math.PI / 2), steel, g, len / 2, y, 0); mesh(new THREE.CylinderGeometry(r * 1.6, r * 1.6, len * .35, 14).rotateZ(-Math.PI / 2), grip, g, len * .86, y, 0); return b; };
    if (kind === 'Hex key') { c(.003, .06, .03, black, 6); mesh(new THREE.CylinderGeometry(.003, .003, .1, 6).rotateZ(Math.PI / 2), black, g, .05, .06, 0); }
    else if (kind === 'Torx' || kind === 'Screwdriver') { c(.003, .09, .045); c(.012, .085, .13, grip, 10, .010); }
    else if (kind === 'Piston tool') { c(.016, .02, .01); c(.007, .07, .05); bar(.12, .085); }
    else if (kind === 'Oil bottle') { const b = new THREE.Group(); g.add(b); b.rotation.z = 2.25; b.position.set(0, .07, 0); const m = (geo, mat, y) => { const o = new THREE.Mesh(own(geo), mat); o.position.y = y; b.add(o); }; m(new THREE.CylinderGeometry(.012, .012, .03, 14), grip, .0); m(new THREE.CylinderGeometry(.014, .05, .05, 20), black, -.035); m(new THREE.CylinderGeometry(.05, .05, .15, 20), black, -.135); c(.0035, .075, .035, own(new THREE.MeshStandardMaterial({ color: 0xb98524, roughness: .2 }))); }
    else { c(.0125, .028, .014); c(.007, .05, .05); const long = kind === 'Breaker bar' ? .3 : kind === 'Torque wrench' ? .26 : .17; c(.016, .016, .08); bar(long, .08, kind === 'Socket' ? .006 : .0075); }
    g.visible = false; scene.add(g); return g;
  };
  let tool = null, sway = 0;
  const showTool = (s, id) => {
    const spec = s.toolAt, r = rigs[id]; if (!r && !spec) return;
    tool = tools[s.tool] ||= makeTool(s.tool); tool.visible = true;
    const dir = spec ? V(spec[1]).normalize() : r.dir, size = spec?.[2] || (r ? clamp(r.r / .008, .6, 1.35) : 1);
    tool.scale.setScalar(size); tool.userData.dir = dir; tool.userData.pos = spec ? V(spec[0]) : null;
    // the handle points towards the bottom right of the screen, out of the way of the finger
    const want = V(.8, -.6, 0).applyQuaternion(camera.quaternion); want.addScaledVector(dir, -want.dot(dir)).normalize();
    const base = new THREE.Quaternion().setFromUnitVectors(Y, dir), x0 = V(1, 0, 0).applyQuaternion(base);
    tool.userData.base = base; tool.userData.a0 = Math.atan2(x0.clone().cross(want).dot(dir), x0.dot(want));
  };
  const swing = (s, id, k) => {
    if (!tool) return; const u = tool.userData, r = rigs[id];
    const tighten = s.torque || s.do === 'on' || s.cw, way = tighten ? -1 : 1, slow = s.torque || s.tool === 'Breaker bar' || s.tool === 'Hex key';
    const a = s.tool === 'Oil bottle' ? 0 : s.tool === 'Torx' || s.tool === 'Screwdriver' ? way * k * 12 : slow ? way * (k - .5) * .9 : way * (((sway % 1) < .5 ? (sway % 1) : 1 - (sway % 1)) * 1.4 - .35);
    tool.quaternion.setFromAxisAngle(u.dir, u.a0 + a).multiply(u.base);
    tool.position.copy(u.pos || point(id));
  };
  const dropTool = () => { if (tool) tool.visible = false; tool = null; };

  // ---------------------------------------------------------------- the finger
  let down = null, job = null, held = null, finger = null, chain = -1;
  const complete = () => { const id = job.id; job = down = null; dropTool(); chain = n; navigator.vibrate?.(30); use(id); if (chain !== n) chain = -1; };
  const begin = (x, y, pid, sliding) => {
    const s = STEPS[n], g = gesture(s), id = at(x, y);
    if (!id || !left.includes(id)) return false;
    if (outOfOrder(id)) { if (sliding) return false; down = null; wrong(STAR); return true; }
    const r = rigs[id], to = r && s.do === 'off' ? 1 : r && s.do === 'on' ? 0 : null;
    if (r?.ghost) { setGhost(r, false); r.wait = false; pose(r, 1); }
    job = { id, g, to, from: r?.k, clock: performance.now(), pid, lx: x, ly: y, sum: 0, k: 0, tick: 0 };
    if (g === 'hold') showTool(s, id);
    return true;
  };
  const onDown = (e) => {
    wake(); quietSince = performance.now();
    if (job || done || held !== null) return;
    down = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId }; chain = -1;
    const s = STEPS[n], g = gesture(s);
    if (s.button || g === 'tap' || pending || (g === 'rub' && tweens.length)) return;
    if (begin(e.clientX, e.clientY, e.pointerId)) { held = e.pointerId; finger = { x: e.clientX, y: e.clientY }; controls.enabled = false; canvas.setPointerCapture?.(e.pointerId); }
  };
  const onMove = (e) => {
    if (e.pointerId !== held) return;
    finger = { x: e.clientX, y: e.clientY };
    if (!job) { if (chain === n && !done && gesture(STEPS[n]) === 'hold') begin(e.clientX, e.clientY, e.pointerId, true); return; }
    if (job.g !== 'rub') return;
    const s = STEPS[n];
    job.sum += Math.hypot(e.clientX - job.lx, e.clientY - job.ly); job.lx = e.clientX; job.ly = e.clientY;
    const k = clamp(job.sum / 320, 0, 1); gauge(k, Math.round(k * 100) + '%'); s.rub?.(kit, k);
    if (k * 12 > job.tick) { job.tick++; sound.rub(); }
    if (k >= 1) complete();
  };
  // holding does the whole job: about a second, and a torque wrench clicks at the figure by itself
  const hold = () => {
    const s = STEPS[n], now = performance.now(), dt = Math.min((now - job.clock) / 1000, .1);
    job.clock = now; job.k = Math.min(1, job.k + dt / (s.time || .9)); sway += dt * 3.2;
    if (job.to !== null) { const r = rigs[job.id]; pose(r, job.from + (job.to - job.from) * job.k); r.o.visible = true; }
    s.during?.(kit, job.k, job.id); swing(s, job.id, job.k);
    if (job.k * (s.time || .9) * 11 > job.tick) { job.tick++; if (s.tool !== 'Oil bottle') sound.tick(); }
    gauge(job.k, s.unit ? s.unit(job.k) : s.torque ? Math.round(job.k * s.torque) + ' Nm' : Math.round(job.k * 100) + '%');
    if (job.k >= 1) complete();
  };
  // let go early and the bolt goes back where it was
  const release = () => {
    const s = STEPS[n]; dropTool();
    if (job.to !== null) { const r = rigs[job.id]; pose(r, job.from); r.o.visible = job.from < 1; if (s.do === 'on' && job.from === 1) { r.o.visible = true; pose(r, Math.min(1, .022 / r.dist)); r.k = 1; r.wait = true; setGhost(r, true); } }
    s.during?.(kit, 0, job.id); if (job.k > 0) say('Keep holding.');
    job = null; gauge(0);
  };
  const onUp = (e) => {
    const d = down; down = null; chain = -1;
    if (e.pointerId === held) { held = finger = null; controls.enabled = true; }
    if (job && e.pointerId === job.pid) { if (job.g === 'hold') release(); else job = null; return; }
    if (done || e.type === 'pointercancel' || !d || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || e.timeStamp - d.t > 600) return;
    if (tweens.length || STEPS[n].button) return;
    const id = at(e.clientX, e.clientY); if (!id) return;
    if (gesture(STEPS[n]) !== 'tap' && left.includes(id)) return say(how.textContent);
    use(id);
  };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  window.addEventListener('resize', frameShift);

  quitB.onclick = () => {
    if (!done) { store.at[JOB.id] = { n, ms: Math.round(timeSpent()), mistakes }; save(); }
    canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp); window.removeEventListener('resize', frameShift);
    hud.remove(); document.body.classList.remove('gaming'); controls.enabled = true;
    // the car goes back exactly as it was
    for (const p of PARTS.values()) p.traverse((o) => { if (o.isMesh) o.layers.set(0); });
    home.parent.add(APP.root); APP.root.position.copy(home.pos); APP.root.quaternion.copy(home.quat); APP.root.updateMatrixWorld(true);
    for (const x of owned) x.dispose();
    camera.clearViewOffset(); camera.fov = saved.fov; camera.position.copy(saved.pos); controls.target.copy(saved.target);
    Object.assign(controls, { minDistance: saved.min, maxDistance: saved.max, minPolarAngle: saved.pmin, maxPolarAngle: saved.pmax, autoRotate: saved.auto });
    camera.updateProjectionMatrix();
    APP.game = null; APP.markShadows(); onExit();
  };

  APP.game = {
    use, at, screen, reach, rigs, obj,
    get step() { return { n, total: STEPS.length, done, mistakes, left, ...step(), gesture: gesture(step()) }; },
    pedal: () => pedalB.onclick(),
    get busy() { return tweens.length > 0 || pending || !!cam; },
    frame(dt, force) {
      if (job?.g === 'hold') hold();
      for (const w of [...tweens]) { w.t = Math.min(1, w.t + dt / w.dur); w.fn(smooth(w.t)); if (w.t === 1) { tweens.splice(tweens.indexOf(w), 1); w.done?.(); } }
      if (pending && !tweens.length) settle();
      if (cam) {
        cam.t = Math.min(1, cam.t + dt / .8); const k = smooth(cam.t);
        controls.target.lerpVectors(cam.t0, cam.t1, k);
        const sa = new THREE.Spherical().setFromVector3(cam.p0.clone().sub(cam.t0)), sb = new THREE.Spherical().setFromVector3(cam.p1.clone().sub(cam.t1));
        const turn = Math.atan2(Math.sin(sb.theta - sa.theta), Math.cos(sb.theta - sa.theta));
        camera.position.setFromSphericalCoords(sa.radius + (sb.radius - sa.radius) * k, sa.phi + (sb.phi - sa.phi) * k, sa.theta + turn * k).add(controls.target);
        if (cam.t === 1) cam = null;
      }
      controls.update();
      torch.position.copy(camera.position); torch.target.position.copy(controls.target); torch.intensity = .2 + 3.4 * clamp((controls.target.y - camera.position.y) * 3, 0, 1);
      const now = performance.now();
      if (!hinting && !done && !job && !STEPS[n].button && now - quietSince > 12000) hinting = true; // stuck: show where
      blue.uniforms.t.value = .75 + Math.sin(now / 260) * .25;
      for (const f of ticks) f(now / 1000);
      let pts = [];
      if (hinting && !done && !job) {
        const wait = cam || pending || tweens.length, mark = n + ':' + left.length + (wait ? 'c' : '');
        if (!ringAt || ringAt.mark !== mark) ringAt = { mark, pts: wait ? [] : left.map((id) => reach(id, 14).p) };
        pts = ringAt.pts;
      }
      const pulse = .055 + Math.sin(now / 180) * .006;
      rings.forEach((r, i) => { r.visible = i < pts.length; if (r.visible) { r.position.copy(pts[i]); r.scale.setScalar(pulse); } });
      // nothing moving means nothing to draw: easier on the battery
      camera.updateMatrixWorld();
      const seenFrom = camera.matrixWorld.elements.join() + camera.projectionMatrix.elements.join() + window.innerWidth;
      if (seenFrom !== still || job || tweens.length || pts.length || down) stir = now;
      still = seenFrom;
      if (force || now - stir < 600 || left.some((id) => (obj[id] || rigs[id]).ghost) || JOB.lively?.(kit)) draw();
    },
  };
  // pick up a half-finished job: run the earlier steps at once, without the show
  const old = store.at[JOB.id];
  if (old && old.n > 0 && old.n < STEPS.length) {
    for (; n < old.n; n++) { const s = STEPS[n]; s.before?.(kit); if (s.button) s.do?.(kit); else for (const id of s.ids) { if (s.do === 'on' && rigs[id].k === 1) rigs[id].o.visible = true; perform(s, id); flush(); s.during?.(kit, 1, id); s.rub?.(kit, 1); } flush(); s.after?.(kit); flush(); }
    mistakes = old.mistakes || 0; spent = old.ms || 0;
  }
  open(); first = false;
}
