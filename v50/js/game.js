// The mechanic game: front right brake pads and disc on a workbench copy of the corner.
// Procedure and torques follow Volvo's 2004 V50 manual (brakes 51 and wheels 77); the parts are reconstructions.
import { THREE, PARTS, M, clamp, smooth } from './core.js';

const FX = 1.32, WY = 0.3184, HUB = 0.82, U0 = HUB - 0.0575, CAL = 7 * Math.PI / 180;
const calAt = (r, t, z) => new THREE.Vector3(FX + Math.cos(CAL) * r - Math.sin(CAL) * t, WY + Math.sin(CAL) * r + Math.cos(CAL) * t, z);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TOOLS = ['Hand', 'Pick', 'Hex key', 'Socket', 'Torx', 'Breaker bar', 'Jack', 'Piston tool', 'Wire brush', 'Grease', 'Torque wrench'];
const TORQUES = [10, 20, 28, 110, 120];

export function startBrakeGame(APP, onExit) {
  const { camera, controls, renderer } = APP;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x222b35);
  scene.environment = APP.scene.environment;
  scene.add(new THREE.HemisphereLight(0xe8f0fa, 0x40382f, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 3, 2); scene.add(key);
  const back = new THREE.DirectionalLight(0xbdd3ff, 1.1); back.position.set(0, 1, -3); scene.add(back);

  // ---- copies of the car's own parts
  APP.root.updateMatrixWorld(true);
  const lift = APP.root.matrixWorld.clone().invert();
  const obj = {};
  const copy = (name, id) => {
    const p = PARTS.get(id), c = p.clone(true);
    const m = new THREE.Matrix4().multiplyMatrices(lift, p.parent.matrixWorld)
      .multiply(new THREE.Matrix4().compose(p.userData.basePos, p.quaternion, p.scale));
    const g = new THREE.Group(); m.decompose(c.position, c.quaternion, c.scale); g.add(c);
    c.traverse((o) => { o.visible = true; });
    scene.add(g); obj[name] = g; return g;
  };
  for (const [n, id] of [['knuckle', 'fs_knuckle_fr'], ['hub', 'fs_hub_fr'], ['disc', 'br_disc_fr'], ['carrier', 'br_carrier_fr'], ['pads', 'br_pads_fr'], ['caliper', 'br_caliper_fr'], ['wheel', 'wh_fr']]) copy(n, id);
  scene.updateMatrixWorld(true);

  // ---- fasteners and tap targets
  const targets = new Map(); // id -> { pts(): world points, label }
  const owned = [];
  const geo = (g) => { owned.push(g); return g; };
  const mesh = (g, m, parent = scene) => { const o = new THREE.Mesh(geo(g), m); parent.add(o); return o; };
  const zCyl = (r, h, seg = 16) => new THREE.CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2);
  const socket = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: .6 });
  const zinc = new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: .8, roughness: .35 });
  owned.push(socket, zinc);
  const named = (g, name) => { const a = []; g.traverse((o) => { if (o.name === name) a.push(o); }); return a; };
  // move a mesh or group along a world direction and turn it about that axis, keeping its rest pose
  const rig = (o, dir, dist, turns) => {
    o.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(o.parent.matrixWorld).invert();
    const at = new THREE.Box3().setFromObject(o).getCenter(V(0, 0, 0));
    return { o, inv, at, dir: dir.clone().normalize(), dist, turns, p0: o.position.clone(), q0: o.quaternion.clone(), m0: o.matrix.compose(o.position, o.quaternion, o.scale).clone(), k: 0 };
  };
  const pose = (r, k) => {
    r.k = k;
    const q = new THREE.Quaternion().setFromAxisAngle(r.dir, r.turns * Math.PI * 2 * k);
    const c = r.at, mv = new THREE.Matrix4().makeTranslation(c.x + r.dir.x * r.dist * k, c.y + r.dir.y * r.dist * k, c.z + r.dir.z * r.dist * k)
      .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    new THREE.Matrix4().multiplyMatrices(r.inv, mv).multiply(r.inv.clone().invert()).multiply(r.m0).decompose(r.o.position, r.o.quaternion, r.o.scale);
  };
  const rigs = {};
  const add = (id, r, label) => { rigs[id] = r; targets.set(id, { label, pts: () => [r.at.clone().addScaledVector(r.dir, r.dist * r.k)] }); };

  const nuts = named(obj.wheel, 'fx_wheelnut');
  nuts.sort((a, b) => { const A = new THREE.Box3().setFromObject(a).getCenter(V()), B = new THREE.Box3().setFromObject(b).getCenter(V()); return Math.atan2(A.y - WY, A.x - FX) - Math.atan2(B.y - WY, B.x - FX); });
  nuts.forEach((n, i) => add('nut' + i, rig(n, V(0, 0, 1), .07, 3), 'Wheel nut'));
  const NUTS = nuts.map((_, i) => 'nut' + i);
  add('clip', rig(named(obj.caliper, 'fx_clip')[0], V(Math.cos(CAL), Math.sin(CAL), .9), .11, 0), 'Outer spring clip');
  targets.get('clip').pts = () => [[.158, .06], [.119, 0], [.158, -.06]].map(([r, t]) => calAt(r, t, U0 + .055).addScaledVector(rigs.clip.dir, rigs.clip.dist * rigs.clip.k));
  named(obj.caliper, 'fx_cap').forEach((o, i) => add('cap' + i, rig(o, V(0, 0, -1), .07, 0), 'Guide pin cap'));
  [1, -1].forEach((sg) => {
    const i = sg > 0 ? 0 : 1, at = calAt(.109, sg * .0665, U0 - .028), g = new THREE.Group(); g.position.copy(at); scene.add(g);
    mesh(zCyl(.0062, .062), zinc, g); mesh(zCyl(.0085, .008), zinc, g).position.z = -.033;
    mesh(zCyl(.0042, .004, 6), socket, g).position.z = -.036;
    add('pin' + i, rig(g, V(0, 0, -1), .08, 4), 'Guide pin');
    targets.get('pin' + i).pts = () => [V(at.x, at.y, at.z - .037 - .08 * rigs['pin' + i].k)];
  });
  named(obj.knuckle, 'fx_carrierbolt').forEach((o, i) => {
    mesh(new THREE.CylinderGeometry(.0062, .0062, .034, 12), zinc, o).position.y = -.015;
    add('cbolt' + i, rig(o, V(0, 0, -1), .075, 5), 'Carrier bolt');
  });
  // surface points found by looking at the copies, so added screws sit on the metal
  const ray = new THREE.Raycaster();
  const surface = (g, x, y, dz, fallback) => {
    ray.set(V(x, y, dz > 0 ? 0 : 2), V(0, 0, dz)); const h = ray.intersectObject(g, true)[0];
    return h ? h.point.z : fallback;
  };
  {
    const a = -54 * Math.PI / 180, x = FX + Math.cos(a) * .054, y = WY + Math.sin(a) * .054;
    const g = new THREE.Group(); g.position.set(x, y, surface(obj.disc, x, y, -1, HUB) + .0022); scene.add(g);
    mesh(zCyl(.0075, .0045), zinc, g); mesh(zCyl(.0036, .001, 6), socket, g).position.z = .0025;
    add('screw', rig(g, V(0, 0, 1), .06, 4), 'Disc retaining screw');
  }
  // two Torx bolts that hold the caliper housing together: the manual says leave them alone
  [1, -1].forEach((sg) => {
    const p = calAt(.128, sg * .03, 0); p.z = surface(obj.caliper, p.x, p.y, 1, U0 - .06) - .002;
    const i = sg > 0 ? 0 : 1, g = new THREE.Group(); g.position.copy(p); obj.caliper.attach(g);
    mesh(zCyl(.0075, .006), zinc, g); mesh(zCyl(.0038, .0012, 6), socket, g).position.z = -.0036;
    targets.set('trap' + i, { label: 'Caliper housing bolt', trap: 'Leave those. Volvo says the caliper housing bolts must never be removed.', pts: () => [g.getWorldPosition(V())] });
  });
  const banjo = calAt(.104, .012, U0 - .073);
  targets.set('hose', { label: 'Brake hose union', trap: 'Do not undo the hose. You would lose fluid and have to bleed the brakes.', pts: () => [banjo.clone().add(obj.caliper.position)] });
  // whole parts
  const whole = (id, label, pts) => targets.set(id, { label, pts: () => pts.map((p) => (obj[id].visible ? p.clone().add(obj[id].position) : p.clone())), whole: true });
  whole('wheel', 'Wheel', [V(FX, WY + .26, .83), V(FX, WY - .26, .83), V(FX + .26, WY, .83), V(FX - .26, WY, .83), V(FX, WY, .87)]);
  whole('caliper', 'Caliper', [calAt(.17, 0, U0 - .01), calAt(.125, 0, U0 - .075), calAt(.15, .05, U0 + .04)]);
  whole('pads', 'Brake pads', [calAt(.13, .03, U0 - .012), calAt(.13, -.03, U0 + .037), calAt(.13, 0, U0 + .037)]);
  whole('carrier', 'Caliper carrier', [calAt(.165, .075, U0 + .01), calAt(.165, -.075, U0 + .01), calAt(.1, 0, U0 - .012)]);
  whole('disc', 'Brake disc', [V(FX - .12, WY, .79), V(FX, WY - .12, .79), V(FX - .09, WY + .09, .79)]);
  whole('hub', 'Hub face', [V(FX, WY + .045, HUB), V(FX - .045, WY, HUB), V(FX, WY, HUB)]);

  // ---- the flexible hose follows the caliper, and a wire holds it up
  const hoseMat = new THREE.MeshStandardMaterial({ color: 0x101113, roughness: .55 }), wireMat = new THREE.LineBasicMaterial({ color: 0xc9ced4 });
  owned.push(hoseMat, wireMat);
  let hose = null;
  const wire = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, 0, 0)])), wireMat); wire.visible = false; wire.frustumCulled = false; scene.add(wire);
  const hoseTo = () => {
    const a = banjo.clone().add(obj.caliper.position);
    const c = new THREE.CatmullRomCurve3([a, a.clone().add(V(0, .06, -.04)), V(1.40, .50, .62), V(1.404, .655, .576)]);
    if (hose) { hose.geometry.dispose(); hose.geometry = new THREE.TubeGeometry(c, 30, .0055, 8); } else hose = mesh(new THREE.TubeGeometry(c, 30, .0055, 8), hoseMat);
    const p = wire.geometry.attributes.position; p.setXYZ(0, ...calAt(.172, 0, U0 - .01).add(obj.caliper.position).toArray()); p.setXYZ(1, 1.31, .60, .66); p.needsUpdate = true;
  };
  hoseTo();

  // ---- animation
  const tweens = [];
  const tween = (dur, fn, done) => tweens.push({ t: 0, dur, fn, done });
  const spin = (id, to) => { const r = rigs[id], from = r.k; tween(.55, (k) => pose(r, from + (to - from) * k), () => { if (to === 1) r.o.visible = false; }); r.o.visible = true; };
  const slide = (name, to, hide) => {
    const g = obj[name], from = g.position.clone(); g.visible = true;
    tween(.7, (k) => { g.position.lerpVectors(from, to, k); if (name === 'caliper') hoseTo(); }, () => { if (hide) g.visible = false; if (name === 'caliper') wire.visible = to.lengthSq() > 0; });
  };
  const nudge = (id, turns) => { const r = rigs[id], q = r.o.quaternion.clone(); tween(.4, (k) => r.o.quaternion.copy(q).premultiply(new THREE.Quaternion().setFromAxisAngle(r.dir, turns * Math.sin(k * Math.PI / 2))), null); };
  const off = {
    wheel: V(0, 0, .34), caliper: V(-.02, .14, -.11), pads: V(Math.cos(CAL) * .13, Math.sin(CAL) * .13 + .02, .02), carrier: V(.14, .03, -.04), disc: V(0, 0, .26),
  };
  const home = V(0, 0, 0);

  // ---- the job
  const each = (ids, tool, text, act, extra = {}) => ({ ids, tool, text, act, ...extra });
  const spinOff = (id) => spin(id, 1), spinOn = (id) => spin(id, 0);
  const remove = (n) => () => slide(n, off[n], n !== 'caliper'), refit = (n) => () => slide(n, home);
  const STEPS = [
    each(NUTS, 'Breaker bar', 'Car on the ground, handbrake on. Crack all five wheel nuts loose.', (id) => nudge(id, -.25), { view: 'wheel' }),
    each(['wheel'], 'Jack', 'Get the corner in the air and on a stand.', () => {}, { view: 'wheel' }),
    each(NUTS, 'Socket', 'Spin the wheel nuts off.', spinOff, { view: 'wheel' }),
    each(['wheel'], 'Hand', 'Lift the wheel off.', remove('wheel'), { view: 'wheel' }),
    each(['clip'], 'Pick', 'Spring the outer clip off the caliper.', spinOff, { view: 'out' }),
    each(['cap0', 'cap1'], 'Hand', 'Round the back: pull the two rubber caps off the guide pins.', spinOff, { view: 'in' }),
    each(['pin0', 'pin1'], 'Hex key', 'Unscrew both guide pins.', spinOff, { view: 'in' }),
    each(['caliper'], 'Hand', 'Lift the caliper off and hang it. Never let it dangle on the hose.', remove('caliper'), { view: 'in' }),
    each(['pads'], 'Hand', 'Take the old pads out of the carrier.', remove('pads'), { view: 'out' }),
    each(['cbolt0', 'cbolt1'], 'Socket', 'The disc is worn too. Undo the two carrier bolts.', spinOff, { view: 'in' }),
    each(['carrier'], 'Hand', 'Lift the carrier away.', remove('carrier'), { view: 'in' }),
    each(['screw'], 'Torx', 'Take out the small screw that holds the disc to the hub.', spinOff, { view: 'out' }),
    each(['disc'], 'Hand', 'Pull the old disc off.', remove('disc'), { view: 'out' }),
    each(['hub'], 'Wire brush', 'Clean the rust off the hub face, or the new disc will run out of true.', () => {}, { view: 'out' }),
    each(['disc'], 'Hand', 'Fit the new disc.', refit('disc'), { view: 'out' }),
    each(['screw'], 'Torque wrench', 'Refit the disc screw and torque it.', spinOn, { view: 'out', torque: 10 }),
    each(['carrier'], 'Hand', 'Offer the carrier back up.', refit('carrier'), { view: 'in' }),
    each(['cbolt0', 'cbolt1'], 'Torque wrench', 'Fit both carrier bolts and torque them. These are the really tight ones.', spinOn, { view: 'in', torque: 120 }),
    each(['caliper'], 'Piston tool', 'The new pads are thicker. Push the piston back into the caliper.', () => {}, { view: 'in' }),
    each(['carrier'], 'Grease', 'Silicone grease where the pads touch. Not on the guide pins.', () => {}, { view: 'out' }),
    each(['pads'], 'Hand', 'Fit the new pads.', refit('pads'), { view: 'out' }),
    each(['caliper'], 'Hand', 'Put the caliper back over the pads.', refit('caliper'), { view: 'in' }),
    each(['pin0', 'pin1'], 'Torque wrench', 'Fit and torque the guide pins.', spinOn, { view: 'in', torque: 28 }),
    each(['cap0', 'cap1'], 'Hand', 'Push the caps back on.', spinOn, { view: 'in' }),
    each(['clip'], 'Hand', 'Snap the spring clip back.', spinOn, { view: 'out' }),
    each(['wheel'], 'Hand', 'Hang the wheel back on.', refit('wheel'), { view: 'wheel' }),
    each(NUTS, 'Socket', 'Run the five nuts on until they seat.', spinOn, { view: 'wheel' }),
    each(['wheel'], 'Jack', 'Lower the car to the ground.', () => {}, { view: 'wheel' }),
    each(NUTS, 'Torque wrench', 'First stage: torque the nuts in a star pattern.', (id) => nudge(id, .12), { view: 'wheel', torque: 20, star: true }),
    each(NUTS, 'Torque wrench', 'Second stage: the final figure, same star pattern.', (id) => nudge(id, .2), { view: 'wheel', torque: 110, star: true }),
    each(['pedal'], 'Hand', 'Last thing, before the car moves.', () => {}, { view: 'out', button: 'Pump the brake pedal' }),
  ];
  let n = 0, left, last, tool = 'Hand', torque = 28, mistakes = 0, hinting = false, done = false;
  const started = performance.now();

  // ---- camera
  const saved = { pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov, min: controls.minDistance, max: controls.maxDistance, pmin: controls.minPolarAngle, pmax: controls.maxPolarAngle, auto: controls.autoRotate };
  controls.autoRotate = false; controls.minDistance = .25; controls.maxDistance = 3; controls.minPolarAngle = .15; controls.maxPolarAngle = Math.PI - .25;
  camera.fov = 36;
  let cam = null, side = '';
  const aim = (s) => {
    if (s === side) return; side = s;
    const narrow = clamp(1 / camera.aspect, 1, 2);
    const target = s === 'wheel' ? V(FX, WY, .84) : s === 'out' ? V(FX + .03, WY + .01, .80) : V(FX + .06, WY + .02, .72);
    const dir = s === 'wheel' ? V(.3, .18, 1) : s === 'out' ? V(.45, .28, 1) : V(.55, .3, -1);
    cam = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), t1: target, p1: target.clone().addScaledVector(dir.normalize(), (s === 'wheel' ? 1.08 : s === 'out' ? .72 : .6) * narrow) };
    if (first) { camera.position.copy(cam.p1); controls.target.copy(target); cam = null; }
  };
  let first = true;
  const frameShift = () => { const w = window.innerWidth, h = window.innerHeight; camera.setViewOffset(w, h, 0, h * .05, w, h); };
  frameShift();

  // ---- panel
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const hud = h('div'); hud.id = 'game';
  const top = h('div', 'card'), head = h('div', 'gh'), count = h('span'), score = h('span'), text = h('div', 'gt'), msg = h('div', 'gm');
  head.append(count, score); top.append(head, text, msg);
  const bottom = h('div', 'card'), tools = h('div', 'tools'), tq = h('div', 'torque'), foot = h('div', 'foot');
  for (const t of TOOLS) { const b = h('button', 'btn', t); b.onclick = () => { tool = t; ui(); }; tools.append(b); }
  for (const v of TORQUES) { const b = h('button', 'btn', v + ' Nm'); b.dataset.v = v; b.onclick = () => { torque = v; ui(); }; tq.append(b); }
  const hintB = h('button', 'btn', 'Hint'), pedalB = h('button', 'btn pri', 'Pump the brake pedal'), quitB = h('button', 'btn', 'Quit');
  foot.append(hintB, pedalB, quitB);
  bottom.append(tools, tq, foot); hud.append(top, bottom);
  document.body.append(hud); document.body.classList.add('gaming');
  const say = (s, bad) => { msg.textContent = s; msg.classList.toggle('bad', !!bad); };
  function ui() {
    for (const b of tools.children) b.classList.toggle('on', b.textContent === tool);
    tq.hidden = done || tool !== 'Torque wrench';
    tq.style.display = tq.hidden ? 'none' : '';
    for (const b of tq.children) b.classList.toggle('on', +b.dataset.v === torque);
    score.textContent = 'Mistakes ' + mistakes;
    pedalB.style.display = !done && STEPS[n].button ? '' : 'none';
    hintB.style.display = done ? 'none' : '';
    quitB.textContent = done ? 'Back to the car' : 'Quit';
  }
  function open() {
    const s = STEPS[n]; left = [...s.ids]; last = null; hinting = false;
    count.textContent = 'Front right brake · step ' + (n + 1) + ' of ' + STEPS.length;
    text.textContent = s.text; aim(s.view); ui();
  }
  function finish() {
    done = true; tools.style.display = 'none'; tq.style.display = 'none';
    const t = Math.round((performance.now() - started) / 1000);
    count.textContent = 'Job done'; say('');
    text.textContent = 'Pads and disc changed in ' + Math.floor(t / 60) + ' min ' + (t % 60) + ' s with ' + mistakes + (mistakes === 1 ? ' mistake. ' : ' mistakes. ') + (mistakes === 0 ? 'Spotless.' : mistakes < 4 ? 'Good work.' : 'Have another go.') + ' On a real car, check the fluid level and bed the pads in gently.';
    aim('wheel'); ui();
  }
  const wrong = (s) => { mistakes++; say(s, true); ui(); };
  function use(id) {
    const s = STEPS[n], t = targets.get(id);
    if (t?.trap) return wrong(t.trap);
    if (!s.ids.includes(id)) return say('That is the ' + t.label.toLowerCase() + '. Not what this step needs.');
    if (!left.includes(id)) return say('You have done that one.');
    if (tool !== s.tool) return wrong(tool + ' is the wrong tool for this.');
    if (s.torque && torque !== s.torque) return wrong(torque > s.torque ? torque + ' Nm is too tight here. You would stretch or strip it.' : torque + ' Nm is too loose here. It could work free.');
    if (s.star && last !== null) {
      const d = Math.abs(NUTS.indexOf(id) - NUTS.indexOf(last));
      // five nuts: skip one each time while there is a non-neighbour left
      if ((d === 1 || d === 4) && left.some((x) => { const e = Math.abs(NUTS.indexOf(x) - NUTS.indexOf(last)); return e === 2 || e === 3; })) return wrong('Star pattern: skip to a nut across from the last one.');
    }
    last = id; left.splice(left.indexOf(id), 1); hinting = false;
    s.act(id);
    say(s.torque ? 'Click. ' + s.torque + ' Nm.' : left.length ? left.length + ' to go.' : 'Done.');
    if (!left.length) { n++; if (n === STEPS.length) finish(); else open(); }
  }
  pedalB.onclick = () => { const s = STEPS[n]; if (!s.button) return; left = []; n++; if (n === STEPS.length) finish(); else open(); };
  hintB.onclick = () => {
    const s = STEPS[n]; hinting = true;
    say(s.button ? 'Press the button below.' : 'Use: ' + s.tool + (s.torque ? ' at ' + s.torque + ' Nm' : '') + '. Look for the yellow ring.');
  };

  // ---- hint rings
  const ringTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.strokeStyle = '#ffd34d'; g.lineWidth = 7; g.beginPath(); g.arc(32, 32, 26, 0, 7); g.stroke(); return new THREE.CanvasTexture(c); })();
  const ringMat = new THREE.SpriteMaterial({ map: ringTex, depthTest: false, sizeAttenuation: false, transparent: true });
  owned.push(ringTex, ringMat);
  const rings = Array.from({ length: 5 }, () => { const s = new THREE.Sprite(ringMat); s.visible = false; s.renderOrder = 9; scene.add(s); return s; });

  // ---- tapping: the nearest thing on screen to the finger, preferring what this step needs
  const canvas = renderer.domElement;
  const shown = (o) => { while (o) { if (!o.visible) return false; o = o.parent; } return true; };
  const screen = (p) => { const q = p.clone().project(camera), r = canvas.getBoundingClientRect(); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height, z: q.z }; };
  // a point counts when no metal sits well in front of it
  const exposed = (p, id) => {
    const d = p.clone().sub(camera.position), len = d.length();
    ray.set(camera.position, d.normalize());
    const parts = Object.entries(obj).filter(([name, g]) => g.visible && name !== id).map((x) => x[1]);
    return !ray.intersectObjects(parts, true).some((x) => shown(x.object) && x.distance < len - .035);
  };
  function at(x, y) {
    const s = STEPS[n];
    let best = null;
    for (const [id, t] of targets) {
      if (t.whole && !s.ids.includes(id)) continue;
      const r = rigs[id];
      if (r && !r.o.visible && !s.ids.includes(id)) continue;
      if (id === 'clip' && !obj.caliper.visible) continue;
      for (const p of t.pts()) {
        const q = screen(p), d = Math.hypot(q.x - x, q.y - y);
        const want = left.includes(id);
        if (d > (t.whole ? 60 : 30) || !exposed(p, t.whole ? id : null)) continue;
        const rank = d - (want ? 14 : 0) + (t.whole ? 12 : 0);
        if (!best || rank < best.rank) best = { id, rank };
      }
    }
    if (best) return best.id;
    // large parts can be tapped anywhere on their surface
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(Object.values(obj), true).find((q) => shown(q.object));
    if (!hit) return null;
    const name = Object.keys(obj).find((k) => { let o = hit.object; while (o) { if (o === obj[k]) return true; o = o.parent; } return false; });
    return targets.has(name) ? name : null;
  }
  let down = null;
  const onDown = (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; };
  const onUp = (e) => {
    const d = down; down = null;
    if (done || !d || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 600) return;
    if (tweens.length) return;
    const id = at(e.clientX, e.clientY);
    if (id) use(id);
  };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointerup', onUp);
  const onResize = () => frameShift();
  window.addEventListener('resize', onResize);

  quitB.onclick = () => {
    canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointerup', onUp); window.removeEventListener('resize', onResize);
    hud.remove(); document.body.classList.remove('gaming');
    for (const x of owned) x.dispose();
    camera.clearViewOffset(); camera.fov = saved.fov; camera.position.copy(saved.pos); controls.target.copy(saved.target);
    Object.assign(controls, { minDistance: saved.min, maxDistance: saved.max, minPolarAngle: saved.pmin, maxPolarAngle: saved.pmax, autoRotate: saved.auto });
    camera.updateProjectionMatrix();
    APP.game = null; APP.markShadows(); onExit();
  };

  APP.game = {
    use, at, screen, targets,
    get step() { return { n, total: STEPS.length, done, mistakes, left, ...STEPS[Math.min(n, STEPS.length - 1)] }; },
    setTool(t, v) { tool = t; if (v) torque = v; ui(); },
    pedal: () => pedalB.onclick(),
    frame(dt) {
      for (let i = tweens.length - 1; i >= 0; i--) {
        const w = tweens[i]; w.t = Math.min(1, w.t + dt / w.dur); w.fn(smooth(w.t));
        if (w.t === 1) { tweens.splice(i, 1); w.done?.(); }
      }
      if (cam) {
        cam.t = Math.min(1, cam.t + dt / .8); const k = smooth(cam.t);
        controls.target.lerpVectors(cam.t0, cam.t1, k);
        const a = cam.p0.clone().sub(cam.t0), b = cam.p1.clone().sub(cam.t1), sa = new THREE.Spherical().setFromVector3(a), sb = new THREE.Spherical().setFromVector3(b);
        const turn = Math.atan2(Math.sin(sb.theta - sa.theta), Math.cos(sb.theta - sa.theta));
        camera.position.setFromSphericalCoords(sa.radius + (sb.radius - sa.radius) * k, sa.phi + (sb.phi - sa.phi) * k, sa.theta + turn * k).add(controls.target);
        if (cam.t === 1) cam = null;
      }
      controls.update();
      const pts = hinting && !done ? (STEPS[n].ids || []).filter((id) => left.includes(id) && targets.has(id)).map((id) => targets.get(id).pts()[0]) : [];
      const pulse = .075 + Math.sin(performance.now() / 180) * .008;
      rings.forEach((r, i) => { r.visible = i < pts.length; if (r.visible) { r.position.copy(pts[i]); r.scale.setScalar(pulse); } });
      renderer.render(scene, camera);
    },
  };
  open(); first = false;
}
