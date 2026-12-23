// The jobs. Order of work and torques follow Volvo's 2004 V50 manual for the B5244S4 engine; the parts are
// reconstructions, and bolts the car model leaves out are drawn here. Positions are in the car's own frame, in metres.
import { THREE, M } from './core.js';
import { coilAt, STARTER } from './engine.js';
import { PARK, parkAt } from './body.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI, D = PI / 180;
const up = [0, 1, 0], right = [0, 0, 1], left = [0, 0, -1];
const ids = (name, n) => Array.from({ length: n }, (_, i) => name + i);
const each = (list, tool, text, what, extra = {}) => ({ ids: list, tool, text, do: what, ...extra });
const press = (button, text, extra = {}) => ({ ids: [], tool: 'Hand', text, button, ...extra });

// ================================================================ wheels and brakes, shared by both ends
const WY = 0.3184;
const NUTS = ids('nut', 5);
const wheelNuts = (k, FX) => {
  const at = (o) => new THREE.Box3().setFromObject(o).getCenter(V());
  k.named('wheel', 'fx_wheelnut').map((o) => [o, at(o)]).sort(([, a], [, b]) => Math.atan2(a.y - WY, a.x - FX) - Math.atan2(b.y - WY, b.x - FX))
    .forEach(([o], i) => k.rig('nut' + i, 'Wheel nut', o, right, { out: .07, turns: 3, r: .011 }));
};
const wheelOff = [
  each(NUTS, 'Breaker bar', 'Car on the ground. Crack all five wheel nuts loose.', 'slack', { view: 'wheel' }),
  each(['wheel'], 'Jack', 'Get the corner in the air and on a stand.', null, { view: 'wheel' }),
  each(NUTS, 'Socket', 'Spin the wheel nuts off.', 'off', { view: 'wheel' }),
  each(['wheel'], 'Hand', 'Lift the wheel off.', 'take', { view: 'wheel' }),
];
const wheelOn = [
  each(['wheel'], 'Hand', 'Hang the wheel back on.', 'fit', { view: 'wheel' }),
  each(NUTS, 'Socket', 'Run the five nuts on until they seat.', 'on', { view: 'wheel' }),
  each(['wheel'], 'Jack', 'Lower the car to the ground.', null, { view: 'wheel' }),
  each(NUTS, 'Torque wrench', 'First stage: torque the nuts in a star pattern.', 'nip', { view: 'wheel', torque: 20, star: true }),
  each(NUTS, 'Torque wrench', 'Second stage: the final figure, same star pattern.', 'nip', { view: 'wheel', torque: 110, star: true }),
];
// a brake hose that follows the caliper, and a wire to hang it from
const flexible = (k, from, mids, hook, wireFrom) => {
  const rubber = k.own(new THREE.MeshStandardMaterial({ color: 0x101113, roughness: .55 })), line = k.own(new THREE.LineBasicMaterial({ color: 0xc9ced4 }));
  const wire = new THREE.Line(k.own(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, 0, 0)])), line); wire.frustumCulled = false; wire.visible = false; k.scene.add(wire);
  let hose = null;
  const run = () => {
    const c = k.obj.caliper.g.position, a = from.clone().add(c), g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, ...mids(a)]), 30, .0055, 8);
    if (hose) { hose.geometry.dispose(); hose.geometry = g; } else hose = k.mesh(g, rubber);
    const p = wire.geometry.attributes.position, w = wireFrom.clone().add(c); p.setXYZ(0, w.x, w.y, w.z); p.setXYZ(1, hook.x, hook.y, hook.z); p.needsUpdate = true; wire.visible = c.length() > .02;
  };
  k.own({ dispose: () => hose.geometry.dispose() }); k.hoseRun = run; run();
};
const follow = (k, name) => { if (name === 'caliper') k.hoseRun(); };

// ---------------------------------------------------------------- front
const FX = 1.32, CAL = 7 * D, U0 = 0.7625;
const front = (r, t, z) => V(FX + Math.cos(CAL) * r - Math.sin(CAL) * t, WY + Math.sin(CAL) * r + Math.cos(CAL) * t, z);
const RUST = 0x7a4526;
const frontBrakes = {
  id: 'front', name: 'Front brakes', level: 'Medium', result: 'Front pads and disc changed', real: 'On a real car, check the fluid level and bed the pads in gently. Do both sides.',
  focus: [FX, WY, .76], end: 'wheel', follow,
  views: { wheel: { at: [FX, WY, .84], dir: [.3, .18, 1], d: 1.08 }, out: { at: [FX + .03, WY + .01, .80], dir: [.45, .28, 1], d: .72 }, in: { at: [FX + .06, WY + .02, .72], dir: [.55, .3, -1], d: .6 } },
  setup(k) {
    k.solid('fs_knuckle_fr'); k.part('hub', 'fs_hub_fr', { label: 'Hub face' });
    k.part('disc', 'br_disc_fr', { label: 'Brake disc', off: [0, 0, .26] }); k.part('carrier', 'br_carrier_fr', { label: 'Caliper carrier', off: [.14, .03, -.04] });
    k.part('pads', 'br_pads_fr', { label: 'Brake pads', off: [Math.cos(CAL) * .13, Math.sin(CAL) * .13 + .02, .02] });
    k.part('caliper', 'br_caliper_fr', { label: 'Caliper', off: [-.02, .14, -.11], stay: true }); k.part('wheel', 'wh_fr', { label: 'Wheel', off: [0, 0, .34] });
    k.hide('br_hose_fr');
    wheelNuts(k, FX);
    k.rig('clip', 'Outer spring clip', k.named('caliper', 'fx_clip')[0], [Math.cos(CAL), Math.sin(CAL), .9], { out: .11, turns: 0, pt: front(.119, 0, U0 + .055) });
    k.named('caliper', 'fx_cap').forEach((o, i) => k.rig('cap' + i, 'Guide pin cap', o, left, { out: .07, turns: 0 }));
    [1, -1].forEach((s, i) => k.make('pin' + i, 'Guide pin', front(.109, s * .0665, U0 - .055).toArray(), left, { len: .06, hex: false, out: .08, r: .007 }));
    k.named('fs_knuckle_fr', 'fx_carrierbolt').forEach((o, i) => { const r = k.rig('cbolt' + i, 'Carrier bolt', o, left, { out: .075, turns: 5, r: .0105 }); const s = k.mesh(k.zCyl(.0062, .034, 12), k.zinc); s.position.copy(r.at).add(V(0, 0, .018)); o.attach(s); });
    k.make('screw', 'Disc retaining screw', [FX + Math.cos(-54 * D) * .054, WY + Math.sin(-54 * D) * .054, .8335], right, { head: .0075, len: .016, hex: false, out: .06, r: .006 });
    [1, -1].forEach((s, i) => { const p = front(.128, s * .03, U0 - .077), g = new THREE.Group(); g.position.copy(p); k.mesh(k.zCyl(.0075, .006), k.zinc, g); k.mesh(k.zCyl(.0038, .0012, 6), k.black, g, 0, 0, -.0036); k.obj.caliper.g.attach(g);
      k.trap('trap' + i, 'Caliper housing bolt', 'Leave those. Volvo says the caliper housing bolts must never be removed.', (q) => [p.clone().add(q.obj.caliper.g.position)]); });
    const banjo = front(.104, .012, U0 - .073);
    k.trap('hose', 'Brake hose union', 'Do not undo the hose. You would lose fluid and have to bleed the brakes.', (q) => [banjo.clone().add(q.obj.caliper.g.position)]);
    flexible(k, banjo, (a) => [a.clone().add(V(0, .06, -.04)), V(1.40, .50, .62), V(1.404, .655, .576)], V(1.31, .60, .66), front(.172, 0, U0 - .01));
    k.wear('disc', RUST, .55); k.wear('pads', 0x2a211b, .6); k.wear('hub', RUST, .7);
  },
  steps: [
    ...wheelOff,
    each(['clip'], 'Pick', 'Spring the outer clip off the caliper.', 'off', { view: 'out' }),
    each(['cap0', 'cap1'], 'Hand', 'Round the back: pull the two rubber caps off the guide pins.', 'off', { view: 'in' }),
    each(['pin0', 'pin1'], 'Hex key', 'Unscrew both guide pins.', 'off', { view: 'in' }),
    each(['caliper'], 'Hand', 'Lift the caliper off and hang it. Never let it dangle on the hose.', 'take', { view: 'in' }),
    each(['pads'], 'Hand', 'Take the old pads out of the carrier.', 'take', { view: 'out' }),
    each(['cbolt0', 'cbolt1'], 'Socket', 'The disc is worn too. Undo the two carrier bolts.', 'off', { view: 'in' }),
    each(['carrier'], 'Hand', 'Lift the carrier away.', 'take', { view: 'in' }),
    each(['screw'], 'Torx', 'Take out the small screw that holds the disc to the hub.', 'off', { view: 'out' }),
    each(['disc'], 'Hand', 'Pull the old disc off.', 'take', { view: 'out' }),
    each(['hub'], 'Wire brush', 'Clean the rust off the hub face, or the new disc will run out of true.', null, { view: 'out', rub: (k, f) => k.grime('hub', .7 * (1 - f)) }),
    each(['disc'], 'Hand', 'Fit the new disc.', 'fit', { view: 'out', before: (k) => k.grime('disc', 0) }),
    each(['screw'], 'Torque wrench', 'Refit the disc screw and torque it.', 'on', { view: 'out', torque: 10 }),
    each(['carrier'], 'Hand', 'Offer the carrier back up.', 'fit', { view: 'in' }),
    each(['cbolt0', 'cbolt1'], 'Torque wrench', 'Fit both carrier bolts and torque them. These are the really tight ones.', 'on', { view: 'in', torque: 120 }),
    each(['caliper'], 'Piston tool', 'The new pads are thicker. Push the piston back into the caliper.', null, { view: 'in', cw: true, time: 1.4, toolAt: [front(.12, 0, .69).add(V(-.02, .14, -.12)).toArray(), [0, 0, -1]] }),
    each(['carrier'], 'Grease', 'Silicone grease where the pads touch. Not on the guide pins.', null, { view: 'out' }),
    each(['pads'], 'Hand', 'Fit the new pads.', 'fit', { view: 'out', before: (k) => k.grime('pads', 0) }),
    each(['caliper'], 'Hand', 'Put the caliper back over the pads.', 'fit', { view: 'in' }),
    each(['pin0', 'pin1'], 'Torque wrench', 'Fit and torque the guide pins.', 'on', { view: 'in', torque: 28 }),
    each(['cap0', 'cap1'], 'Hand', 'Push the caps back on.', 'on', { view: 'in' }),
    each(['clip'], 'Hand', 'Snap the spring clip back.', 'on', { view: 'out' }),
    ...wheelOn,
    press('Pump the brake pedal', 'Last thing, before the car moves.', { view: 'wheel' }),
  ],
};

// ---------------------------------------------------------------- rear
const RX = -1.32, RA = 150 * D, R0 = 0.7745;
const rear = (r, t, z) => V(RX + Math.cos(RA) * r - Math.sin(RA) * t, WY + Math.sin(RA) * r + Math.cos(RA) * t, z);
const rearBrakes = {
  id: 'rear', name: 'Rear brakes', level: 'Medium', result: 'Rear pads and disc changed', real: 'On a real car, set the handbrake cable afterwards and do both sides.',
  focus: [RX, WY, .76], end: 'wheel', follow,
  views: { wheel: { at: [RX, WY, .84], dir: [-.3, .18, 1], d: 1.08 }, out: { at: [RX - .03, WY + .01, .80], dir: [-.45, .28, 1], d: .68 }, in: { at: [RX - .07, WY + .06, .72], dir: [-.75, .45, -1], d: .55 } },
  setup(k) {
    k.solid('rs_knuckle_rr'); k.part('hub', 'rs_hub_rr', { label: 'Hub face' });
    k.part('disc', 'br_disc_rr', { label: 'Brake disc', off: [0, 0, .26] }); k.part('carrier', 'br_carrier_rr', { label: 'Caliper carrier', off: [-.14, .05, -.03] });
    k.part('pads', 'br_pads_rr', { label: 'Brake pads', off: [-.13, .09, .02] });
    k.part('caliper', 'br_caliper_rr', { label: 'Caliper', off: [-.02, .15, -.06], stay: true }); k.part('wheel', 'wh_rr', { label: 'Wheel', off: [0, 0, .34] });
    k.hide('br_hose_rr');
    wheelNuts(k, RX);
    k.rig('clip', 'Outer spring clip', k.carve('caliper', (p) => p.z > .8085, [M.steel]), [Math.cos(RA), Math.sin(RA), .9], { out: .11, turns: 0, pt: rear(.114, 0, .811) });
    [1, -1].forEach((s, i) => {
      const c = rear(.101, s * .0565, .724);
      k.rig('cap' + i, 'Guide pin cap', k.carve('caliper', (p) => p.z < .7325 && Math.hypot(p.x - c.x, p.y - c.y) < .0105, [M.rubber]), left, { out: .07, turns: 0 });
      k.make('pin' + i, 'Guide pin', rear(.101, s * .0565, .7315).toArray(), left, { head: .0072, len: .05, hex: false, out: .08, r: .007 });
    });
    [[-1.3762, .3987], [-1.4176, .3269]].forEach(([x, y], i) => k.bolt('cbolt' + i, 'Carrier bolt', 'rs_knuckle_rr', [x, y, .7254], left, { reach: .0145, out: .075, turns: 5, r: .0095, shank: [.006, .034] }));
    const banjo = V(-1.4189, .3784, .7245);
    k.trap('hose', 'Brake hose union', 'Do not undo the hose. You would lose fluid and have to bleed the brakes.', (q) => [banjo.clone().add(q.obj.caliper.g.position)]);
    flexible(k, banjo, (a) => [a.clone().add(V(.022, .03, -.014)), V(-1.352, .47, .684), V(-1.255, .43, .664), V(-1.17, .388, .60), V(-1.02, .386, .592)], V(-1.33, .63, .62), rear(.16, 0, .77));
    k.wear('disc', RUST, .65); k.wear('pads', 0x2a211b, .6); k.wear('hub', RUST, .7);
  },
  steps: [
    press('Slacken it off', 'The handbrake works on these calipers. Lever down, then slacken its cable adjuster.', { view: 'wheel' }),
    ...wheelOff,
    each(['clip'], 'Pick', 'Spring the outer clip off the caliper.', 'off', { view: 'out' }),
    each(['cap0', 'cap1'], 'Hand', 'Round the back: pull the two rubber caps off the guide pins.', 'off', { view: 'in' }),
    each(['pin0', 'pin1'], 'Hex key', 'Unscrew both guide pins.', 'off', { view: 'in' }),
    each(['caliper'], 'Hand', 'Lift the caliper off and hang it up. The hose and handbrake cable stay on.', 'take', { view: 'in' }),
    each(['pads'], 'Hand', 'Take the old pads out. Nobody touches the brake pedal now.', 'take', { view: 'out' }),
    each(['cbolt0', 'cbolt1'], 'Socket', 'The disc is rusty and lipped. Undo the two carrier bolts.', 'off', { view: 'in' }),
    each(['carrier'], 'Hand', 'Lift the carrier away.', 'take', { view: 'in' }),
    each(['disc'], 'Hand', 'Pull the old disc off.', 'take', { view: 'out' }),
    each(['hub'], 'Wire brush', 'Clean the rust off the hub face, or the new disc will run out of true.', null, { view: 'out', rub: (k, f) => k.grime('hub', .7 * (1 - f)) }),
    each(['disc'], 'Hand', 'Fit the new disc.', 'fit', { view: 'out', before: (k) => k.grime('disc', 0) }),
    each(['carrier'], 'Hand', 'Offer the carrier back up.', 'fit', { view: 'in' }),
    each(['cbolt0', 'cbolt1'], 'Torque wrench', 'Fit both carrier bolts and torque them.', 'on', { view: 'in', torque: 70 }),
    each(['caliper'], 'Piston tool', 'Rear pistons do not push back. Wind it in with the tool: turn and press.', null, { view: 'in', cw: true, time: 2, toolAt: [rear(.114, 0, .70).add(V(-.02, .15, -.06)).toArray(), [0, 0, -1]] }),
    each(['carrier'], 'Grease', 'Clean and grease where the pads slide. Silicone grease on the pins too.', null, { view: 'out' }),
    each(['pads'], 'Hand', 'Fit the new pads. The one with the spring goes against the piston.', 'fit', { view: 'out', before: (k) => k.grime('pads', 0) }),
    each(['caliper'], 'Hand', 'Put the caliper back over the pads.', 'fit', { view: 'in' }),
    each(['pin0', 'pin1'], 'Torque wrench', 'Fit and torque the guide pins.', 'on', { view: 'in', torque: 35 }),
    each(['cap0', 'cap1'], 'Hand', 'Push the caps back on.', 'on', { view: 'in' }),
    each(['clip'], 'Hand', 'Snap the spring clip back.', 'on', { view: 'out' }),
    press('Pump the brake pedal', 'Pedal first, until it goes hard. The handbrake is set after that.', { view: 'out' }),
    ...wheelOn,
    press('Set the handbrake', 'Take up the handbrake cable again and check the wheel turns freely with the lever down.', { view: 'wheel' }),
  ],
};

// ================================================================ battery
const battery = {
  id: 'battery', name: 'Battery', level: 'Easy', result: 'Battery changed', real: 'On a real car, stand outside and reach in for the first turn of the key, as Volvo says. Then set the clock.',
  focus: [1.175, .74, -.385], fade: [.24, .55], end: 'top',
  views: { top: { at: [1.18, .80, -.385], dir: [.75, 1.1, .35], d: .60 }, high: { at: [1.18, .84, -.375], dir: [.6, 1, .7], d: .56 } },
  setup(k) {
    k.hide('b_bonnet');
    k.part('box', 'el_battray', { label: 'Battery box' }); k.part('battery', 'el_battery', { label: 'Battery', off: [.05, .32, 0] }); k.part('cables', 'el_batcables', { label: 'Battery cables' });
    k.part('cover', 'el_batcover', { label: 'Battery cover', off: [.04, .3, .02] });
    k.bolt('negnut', 'Negative clamp nut', 'cables', [1.0425, .814, -.3445], [-1, 0, 0], { reach: .012, out: .012, turns: 2, stay: true, shank: null, r: .006 });
    k.bolt('posnut', 'Positive clamp nut', 'cables', [1.312, .814, -.3130], [0, 0, 1], { reach: .012, out: .012, turns: 2, stay: true, shank: null, r: .006 });
    // each nut travels with its lead
    const lead = (name, label, test, off, nut) => { const g = k.add(name, k.carve('cables', test), label, { off, stay: true }); g.attach(k.rigs[nut].o); };
    lead('neg', 'Negative lead', (p) => p.x > 1.02 && p.x < 1.26 && p.y > .795 && p.y < .87, [-.03, .06, -.02], 'negnut');
    lead('pos', 'Positive lead', (p) => p.x > 1.264 && p.x < 1.3352 && p.y > .7545 && p.y < .85 && p.z > -.36 && p.z < -.29, [.04, .055, .03], 'posnut');
    k.add('strap', k.carve('box', (p) => p.y > .700 && p.x > 1.14 && p.x < 1.21, [M.steelDark]), 'Battery strap', { off: [.02, .24, 0] });
    [-.3015, -.4655].forEach((z, i) => k.make('sbolt' + i, 'Strap bolt', [1.1755, .817, z], up, { head: .0062, len: .045, out: .07, turns: 5, r: .006 }));
    k.wear('battery', 0x8b8f88, .35); k.wear('neg', 0x7fb59a, .55, [M.wire]); k.wear('pos', 0x7fb59a, .45, [M.red]);
  },
  steps: [
    press('Key out', 'Ignition off, key out, doors shut. Give the car a minute to go to sleep.', { view: 'top' }),
    each(['cover'], 'Hand', 'Lift the cover off the battery.', 'take', { view: 'top' }),
    each(['negnut'], 'Socket', 'One clamp has to come off first. Slacken it.', 'slack', { view: 'top', wrong: { posnut: 'Negative first. With it still on, a spanner from the positive to the body shorts the battery.' } }),
    each(['neg'], 'Hand', 'Lift the negative lead off and tuck it out of the way.', 'take', { view: 'top' }),
    each(['posnut'], 'Socket', 'Now slacken the positive clamp.', 'slack', { view: 'top' }),
    each(['pos'], 'Hand', 'Lift the positive lead clear.', 'take', { view: 'top' }),
    each(['sbolt0', 'sbolt1'], 'Socket', 'Undo the two strap bolts.', 'off', { view: 'top' }),
    each(['strap'], 'Hand', 'Take the strap off.', 'take', { view: 'top' }),
    each(['battery'], 'Hand', 'Lift the old battery out. It weighs about as much as a full suitcase, so bend your knees.', 'take', { view: 'high' }),
    each(['neg'], 'Wire brush', 'Scrub the green crust off the negative clamp.', null, { view: 'top', rub: (k, f) => k.grime('neg', .55 * (1 - f)) }),
    each(['pos'], 'Wire brush', 'And the positive one.', null, { view: 'top', rub: (k, f) => k.grime('pos', .45 * (1 - f)) }),
    each(['battery'], 'Hand', 'Drop the new battery in, posts to the engine side.', 'fit', { view: 'high', before: (k) => k.grime('battery', 0) }),
    each(['strap'], 'Hand', 'Strap back over the top.', 'fit', { view: 'top' }),
    each(['sbolt0', 'sbolt1'], 'Torque wrench', 'Tighten the strap. A loose battery shakes itself to bits.', 'on', { view: 'top', torque: 10 }),
    each(['pos'], 'Hand', 'Which lead goes on first this time?', 'fit', { view: 'top', wrong: { neg: 'The other way round now: positive on first, negative last.' } }),
    each(['posnut'], 'Torque wrench', 'Tighten the positive clamp. It is soft lead, so barely any.', 'nip', { view: 'top', torque: 6 }),
    each(['neg'], 'Hand', 'Negative lead back on.', 'fit', { view: 'top' }),
    each(['negnut'], 'Torque wrench', 'Tighten the negative clamp.', 'nip', { view: 'top', torque: 6 }),
    each(['cover'], 'Hand', 'Cover back on.', 'fit', { view: 'top' }),
    press('Turn the key', 'Stand outside the car, reach in and switch on.', { view: 'top', good: 'It cranks like new.' }),
  ],
};

// ================================================================ air filter
const TB = V(1.56, .745, -.255), TD = V(Math.cos(.2618), -Math.sin(.2618), 0); // throttle mouth and the line of the bellows
const downBellows = (p) => p.clone().sub(TB).dot(TD);
const bandClamp = (k, from) => { const g = k.carve(from, (p) => { const s = downBellows(p); return s > .0425 && s < .0585; }, [M.steelDark, M.steel]); k.rig('clamp', 'Bellows clamp', g, TD.clone().negate().toArray(), { out: .02, turns: 0, stay: true, pt: [1.6225, .7845, -.255], r: .006 }); };
const LID = [[1.7585, .128], [1.7585, -.006], [1.7585, -.137], [1.7585, -.3], [1.659, .09], [1.659, -.09]];
const airFilter = {
  id: 'air', name: 'Air filter', level: 'Easy', result: 'Air filter changed', real: 'Volvo lists it at about every 30,000 miles, sooner on dusty roads.',
  focus: [1.70, .70, -.10], fade: [.3, .7], end: 'top',
  views: { top: { at: [1.70, .71, -.10], dir: [.1, 1.2, .34], d: .74 }, hose: { at: [1.64, .76, -.21], dir: [.55, 1.1, .5], d: .42 } },
  setup(k) {
    k.hide('b_bonnet');
    k.part('box', 'int_airbox', { label: 'Filter box' }); k.solid('int_resonator', 'int_throttle', 'el_ecmcover');
    k.part('filter', 'int_filter', { label: 'Air filter', off: [.06, .24, 0] }); k.part('bellows', 'int_hose', { label: 'Intake bellows' });
    k.part('lid', ['int_airboxlid', 'int_maf'], { label: 'Filter box lid', off: [.12, .28, .03] });
    bandClamp(k, 'bellows');
    k.rig('plug', 'Air flow meter plug', k.carve('lid', (p) => p.x > 1.6755 && p.z > -.1645 && p.z < -.147 && p.y > .765 && p.y < .785, [M.plastic]), [.5, .2, 1], { out: .05, turns: 0 });
    LID.forEach(([x, z], i) => k.bolt('lid' + i, 'Lid screw', 'lid', [x, .7095, z], up, { reach: .0075, out: .06, turns: 6, r: .005, shank: [.0024, .022] }));
    k.wear('filter', 0x2c2620, .8);
    // open the filter side of the box and leave some dirt and leaves in the bottom
    k.carve('box', (p) => p.y > .7015 && p.z > -.1375).visible = false; k.hollow('box');
    const dirt = new THREE.Group(), soil = k.own(new THREE.MeshStandardMaterial({ color: 0x6b5a41, roughness: 1, transparent: true })), leaf = k.own(new THREE.MeshStandardMaterial({ color: 0x8a5a22, roughness: .9, side: THREE.DoubleSide, transparent: true }));
    k.mesh(new THREE.BoxGeometry(.088, .004, .262), soil, dirt, 1.722, .60, .004);
    for (let i = 0; i < 9; i++) { const l = k.mesh(new THREE.CircleGeometry(.009 + (i % 3) * .002, 5), leaf, dirt, 1.695 + (i * 37 % 50) / 1000, .605 + (i % 3) * .002, -.105 + i * .026); l.rotation.set(-PI / 2 + (i % 4 - 1.5) * .2, 0, i * 1.7); l.scale.y = .55; }
    k.scene.add(dirt); k.dirt = (f) => { soil.opacity = leaf.opacity = f; dirt.visible = f > .02; };
  },
  steps: [
    press('Engine off', 'Ignition off. This one takes no torque wrench and no jack.', { view: 'top' }),
    each(['plug'], 'Hand', 'Unplug the air flow meter, on the tower by the throttle.', 'off', { view: 'hose' }),
    each(['clamp'], 'Hand', 'Release the band clamp where the bellows meet the box.', 'off', { view: 'hose' }),
    each(ids('lid', 6), 'Torx', 'Undo the six lid screws.', 'off', { view: 'top' }),
    each(['lid'], 'Hand', 'Lift the lid away. Do not touch the wire inside the air flow meter.', 'take', { view: 'top' }),
    each(['filter'], 'Hand', 'Out with the old filter. Keep it level so the dirt stays on it.', 'take', { view: 'top' }),
    each(['box'], 'Cloth', 'Wipe the leaves and grit out of the box. Anything left goes into the engine.', null, { view: 'top', rub: (k, f) => k.dirt(1 - f) }),
    each(['filter'], 'Hand', 'Drop the new filter in and press the seal down all the way round.', 'fit', { view: 'top', before: (k) => k.grime('filter', 0) }),
    each(['lid'], 'Hand', 'Lid back on, spigot into the bellows first.', 'fit', { view: 'top' }),
    each(ids('lid', 6), 'Torx', 'Run the screws in. Snug, not tight: it is plastic.', 'on', { view: 'top' }),
    each(['clamp'], 'Hand', 'Slide the clamp back over the joint. A leak here lets in dirt and upsets the mixture.', 'on', { view: 'hose' }),
    each(['plug'], 'Hand', 'Plug the air flow meter back in.', 'on', { view: 'hose' }),
    press('Start it up', 'Have a look round, then start the engine and listen for a hiss.', { view: 'top', good: 'Sweet.' }),
  ],
};

// ================================================================ spark plugs
const CYL = [.302, .211, .12, .029, -.062], MB = [[1.6202, .7283, .342], [1.6406, .714, .2565], [1.6127, .7335, .1655], [1.6127, .7335, .0745], [1.6406, .714, -.0165], [1.6202, .7283, -.102]];
const IN = [.573, .819, 0];
const plugs = ids('spark', 5), coils = ids('coil', 5), csc = ids('cscrew', 5), leads = ids('lead', 5), mb = ids('mbolt', 8);
const sparkPlugs = {
  id: 'plugs', name: 'Spark plugs', level: 'Medium', result: 'Five plugs changed', real: 'Do it cold. A hot aluminium head grips the plugs and the threads can come out with them.',
  focus: [1.42, .75, .12], fade: [.35, .8], end: 'top',
  views: { top: { at: [1.44, .78, .08], dir: [.35, 1.15, .7], d: .86 }, front: { at: [1.61, .73, .12], dir: [1, .45, .6], d: .72 }, neck: { at: [1.51, .82, -.19], dir: [.45, 1.1, .6], d: .56 }, close: { at: [1.40, .74, .12], dir: [.12, 1.2, .5], d: .62 }, back: { at: [1.27, .78, .12], dir: [-.55, 1.1, .6], d: .56 }, end: { at: [1.40, .78, .30], dir: [.3, 1.1, .8], d: .55 } },
  setup(k) {
    k.hide('b_bonnet', 'eng_loom');
    k.solid('eng_camcover', 'eng_head', 'int_lower', 'int_rail', 'eng_oilcap', 'eng_cvvtsol', 'eng_cvvt', 'eng_campulex');
    k.part('man', ['int_manifold', 'int_throttle', 'int_hose'], { label: 'Inlet manifold', off: [.02, .34, 0] });
    k.part('topcover', 'eng_tcovertop', { label: 'Upper timing belt cover', off: [0, .2, .1] });
    k.part('allcoils', 'eng_coils'); k.part('allplugs', 'eng_plugs');
    bandClamp(k, 'man');
    k.rig('map', 'Pressure sensor plug', k.carve('man', (p) => p.x > 1.3995 && p.x < 1.4185 && p.y > .853 && p.y < .868 && Math.abs(p.z + .109) < .01, [M.plastic]), [1, .3, 0], { out: .05, turns: 0 });
    MB.forEach((p, i) => k.bolt('mbolt' + i, 'Manifold bolt', 'man', p, IN, { reach: .0125, mats: [M.steel], out: .08, turns: 6, r: .0062, shank: [.003, .03] }));
    [.235, .005].forEach((z, i) => k.bolt('mbolt' + (6 + i), 'Manifold foot bolt', 'man', [1.2465, .7805, z], up, { reach: .0125, mats: [M.steel], out: .08, turns: 6, r: .0062, shank: [.003, .026] }));
    [[1.3, .8185], [1.442, .8285]].forEach(([x, y], i) => k.bolt('tscrew' + i, 'Cover screw', 'topcover', [x, y, .339], up, { reach: .0085, out: .06, turns: 5, r: .005 }));
    const car = ([x, y, z]) => V(x + 1.4, y + .4, z + .12);
    CYL.forEach((z, i) => {
      const q = coilAt(i);
      k.rig('lead' + i, 'Coil plug', k.carve('allcoils', (p) => p.distanceTo(car(q.at(.0375))) < .0115, [M.plasticGrey]), [q.dir[0], .5, q.dir[2]], { out: .04, turns: 0 });
      k.bolt('cscrew' + i, 'Coil screw', 'allcoils', car(q.screw).toArray(), up, { reach: .0065, out: .06, turns: 6, r: .005 });
      k.add('coil' + i, k.carve('allcoils', (p) => Math.abs(p.z - z) < .0455), 'Ignition coil', { off: [0, .2, 0] });
      k.rig('spark' + i, 'Spark plug', k.carve('allplugs', (p) => Math.abs(p.z - z) < .03), up, { out: .16, turns: 5, pt: [1.4, .7625, z], r: .008 });
      k.wear('spark' + i, 0x4a3a2a, .75);
    });
    for (const n of ['allcoils', 'allplugs']) k.obj[n].g.visible = false;
    // tape over the open ports, so nothing drops into the engine
    const tape = new THREE.Group(), blue = k.own(new THREE.MeshStandardMaterial({ color: 0x2f6fd0, roughness: .7 }));
    for (const z of CYL) { const t = k.mesh(new THREE.BoxGeometry(.05, .0008, .076), blue, tape, 1.6162, .7162, z); t.rotation.z = -35 * D; }
    k.add('tape', tape, 'Tape', { off: [.08, .12, 0], hidden: true });
  },
  steps: [
    press('Engine cold, key out', 'The inlet manifold sits on top of everything, so that comes off first.', { view: 'top' }),
    each(['map'], 'Hand', 'Unplug the pressure sensor on top of the manifold.', 'off', { view: 'neck' }),
    each(['clamp'], 'Hand', 'Release the clamp where the bellows meet the air box.', 'off', { view: 'neck' }),
    each(mb.slice(0, 6), 'Socket', 'Undo the six bolts along the front of the manifold.', 'off', { view: 'front' }),
    each(mb.slice(6), 'Socket', 'And the two at the back, by the bulkhead.', 'off', { view: 'back' }),
    each(['man'], 'Hand', 'Lift the manifold off, throttle and all.', 'take', { view: 'top' }),
    each(['tape'], 'Hand', 'Tape over the five open ports. One dropped screw in there ruins an engine.', 'fit', { view: 'front' }),
    each(['tscrew0', 'tscrew1'], 'Torx', 'Two screws hold the upper timing belt cover.', 'off', { view: 'end' }),
    each(['topcover'], 'Hand', 'Lift that cover off.', 'take', { view: 'end' }),
    each(leads, 'Hand', 'Unplug all five coils.', 'off', { view: 'close' }),
    each(csc, 'Torx', 'Take out the five coil screws.', 'off', { view: 'close' }),
    each(coils, 'Hand', 'Pull the coils straight up off the plugs.', 'take', { view: 'close' }),
    each(plugs, 'Socket', 'Unscrew the plugs, down at the bottom of their tubes.', 'off', { view: 'close', time: 1.1 }),
    each(plugs, 'Torque wrench', 'New plugs. Start them by hand, then torque them.', 'on', { view: 'close', torque: 25, before: (k) => plugs.forEach((p) => k.grime(p, 0)) }),
    each(coils, 'Hand', 'Push each coil down until it seats on its plug.', 'fit', { view: 'close' }),
    each(csc, 'Torque wrench', 'Coil screws back in.', 'on', { view: 'close', torque: 10 }),
    each(leads, 'Hand', 'Plug all five coils in. Listen for the click.', 'on', { view: 'close' }),
    each(['topcover'], 'Hand', 'Upper belt cover back on.', 'fit', { view: 'end' }),
    each(['tscrew0', 'tscrew1'], 'Torque wrench', 'And its two screws.', 'on', { view: 'end', torque: 10 }),
    each(['tape'], 'Hand', 'Peel the tape off. Count the pieces.', 'take', { view: 'front' }),
    each(['man'], 'Hand', 'Lower the manifold back on.', 'fit', { view: 'top' }),
    each(mb.slice(0, 6), 'Torque wrench', 'Front bolts first.', 'on', { view: 'front', torque: 10 }),
    each(mb.slice(6), 'Torque wrench', 'Then the two feet at the back.', 'on', { view: 'back', torque: 10 }),
    each(['clamp'], 'Hand', 'Clamp back on the bellows.', 'on', { view: 'neck' }),
    each(['map'], 'Hand', 'Plug the pressure sensor in.', 'on', { view: 'neck' }),
    press('Start it up', 'Tools out of the engine bay, then turn the key.', { view: 'top', good: 'All five firing.' }),
  ],
};

// ================================================================ oil and filter
const TRAY = [[1.884, .1645, .4065], [1.884, .1645, .0545], [1.884, .1645, -.343], [1.678, .1645, .534], [1.678, .1645, -.534], [1.162, .1685, .2655], [1.162, .1685, -.2655]];
const BACK4 = ['tscrew3', 'tscrew4', 'tscrew5', 'tscrew6'];
const oilService = {
  id: 'oil', name: 'Oil and filter', level: 'Easy', result: 'Oil and filter changed', real: 'It takes about 5.8 litres with the filter. Take the old oil to the tip, never down a drain.',
  focus: [1.48, .45, .10], fade: [.35, .8], end: 'top', lively: (k) => k.run.visible,
  views: { top: { at: [1.62, .68, .19], dir: [.75, 1.15, .25], d: .72 }, cap: { at: [1.57, .60, .17], dir: [.75, 1.2, .1], d: .5 }, fill: { at: [1.50, .83, .30], dir: [.7, .9, .5], d: .55 }, tray: { at: [1.50, .16, 0], dir: [.04, -1, .5], d: 1.3 }, nose: { at: [1.76, .16, .03], dir: [.02, -1, .5], d: 1 }, tail: { at: [1.42, .16, 0], dir: [.02, -1, .5], d: 1.35 }, sump: { at: [1.32, .27, .08], dir: [-.75, -.65, .35], d: .6 } },
  setup(k) {
    k.hide('b_bonnet', 'eng_loom', 'cool_upperhose');
    k.solid('eng_oilcooler', 'eng_block', 'eng_bedplate', 'int_airbox', 'int_airboxlid', 'int_resonator', 'eng_camcover', 'eng_head', 'eng_accbracket', 'eng_alt');
    k.part('sump', 'eng_sump', { label: 'Oil sump' }); k.part('housing', 'eng_oilfilter', { label: 'Oil filter housing' }); k.part('neck', 'eng_oilcap', { label: 'Oil filler neck' }); k.part('stick', 'eng_dipstick', { label: 'Dipstick tube' });
    k.part('scoop', 'int_snorkel', { label: 'Air scoop', off: [.1, .2, .06] }); k.part('tray', 'ch_undershield', { label: 'Undertray', off: [0, -.34, 0] });
    [.121, .289].forEach((z, i) => k.bolt('sscrew' + i, 'Scoop screw', 'scoop', [1.877, .7515, z], up, { reach: .0085, out: .06, turns: 5, r: .0055 }));
    TRAY.forEach((p, i) => k.bolt('tscrew' + i, 'Undertray screw', 'tray', p, [0, -1, 0], { reach: .012, out: .07, turns: 5, r: .006 }));
    k.rig('fcap', 'Oil filter cap', k.carve('housing', (p) => p.y > .5855 && Math.hypot(p.x - 1.57, p.z - .17) < .046, [M.plastic]), up, { out: .15, turns: 4, pt: [1.57, .6365, .17], r: .0135 });
    k.bolt('drain', 'Drain plug', 'sump', [1.2885, .295, .064], [-1, 0, 0], { reach: .0165, mats: [M.brass], out: .09, turns: 5, r: .011, shank: [.006, .018] });
    k.rig('ocap', 'Oil filler cap', k.carve('neck', (p) => p.y > .8193 && Math.hypot(p.x - 1.494, p.z - .332) < .0276), up, { out: .09, turns: .5, pt: [1.494, .836, .332] });
    const dip = k.rig('dip', 'Dipstick', k.carve('stick', (p) => p.y > .74, [M.yellow]), [.22, .97, 0], { out: .22, turns: 0 });
    const blade = k.mesh(new THREE.CylinderGeometry(.0014, .0014, .26, 6), k.zinc); k.along(blade, [.22, .97, 0]); blade.position.copy(dip.at).addScaledVector(dip.dir, -.14); dip.o.attach(blade);
    // the paper element that lives under the cap
    const el = new THREE.Group(), paper = k.own(new THREE.MeshStandardMaterial({ color: 0xe8c98a, roughness: .9, flatShading: true, side: THREE.DoubleSide })), pts = [];
    for (let i = 0; i <= 80; i++) { const r = i % 2 ? .0265 : .0205; pts.push([Math.cos(i / 80 * PI * 2) * r, Math.sin(i / 80 * PI * 2) * r]); }
    const pos = []; for (let i = 0; i < 80; i++) { const [a, b] = pts[i], [c, d] = pts[i + 1]; pos.push(a, .05, b, c, .05, d, a, -.05, b, c, .05, d, c, -.05, d, a, -.05, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); k.mesh(g, paper, el);
    for (const y of [.05, -.05]) k.mesh(new THREE.CylinderGeometry(.0275, .0275, .004, 28), k.black, el, 0, y, 0);
    el.position.set(1.57, .548, .17); const shellEl = new THREE.Group(); shellEl.add(el); k.add('element', shellEl, 'Filter element', { off: [.03, .22, 0] });
    k.wear('element', 0x1c130b, .8);
    // old oil on its way into the pan
    const oil = k.own(new THREE.MeshStandardMaterial({ color: 0x1a0f06, roughness: .15 })), run = new THREE.Group();
    const c = new THREE.CatmullRomCurve3([V(1.277, .295, .064), V(1.255, .288, .064), V(1.236, .24, .064), V(1.226, .14, .064), V(1.222, .01, .064)]); k.mesh(new THREE.TubeGeometry(c, 24, .0055, 8), oil, run);
    const pan = new THREE.Group(); k.mesh(new THREE.CylinderGeometry(.19, .16, .07, 32, 1, true), k.own(new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: .6, side: THREE.DoubleSide })), pan); k.mesh(new THREE.CylinderGeometry(.175, .175, .004, 32), oil, pan, 0, -.012, 0); pan.position.set(1.222, -.02, .064); pan.scale.setScalar(.62);
    run.visible = pan.visible = false; k.scene.add(run, pan); k.run = run; k.pan = pan;
    k.ticks.push((t) => { if (run.visible) { const w = 1 + Math.sin(t * 31) * .04; run.scale.set(1, 1, 1); run.position.z = Math.sin(t * 23) * .0006 * w; } });
  },
  steps: [
    press('Engine warm, now off', 'Warm oil drains better. Not hot: it can burn you.', { view: 'top' }),
    each(['sscrew0', 'sscrew1'], 'Torx', 'The air scoop is over the filter. Take its two screws out.', 'off', { view: 'top' }),
    each(['scoop'], 'Hand', 'Unclip the scoop and lift it away.', 'take', { view: 'top' }),
    each(['ocap'], 'Hand', 'Take the oil filler cap off, so the oil can run out freely.', 'off', { view: 'fill' }),
    each(['fcap'], 'Socket', 'Unscrew the filter cap from above. Rag ready.', 'off', { view: 'cap', time: 1.2, wrong: { housing: 'Only the black cap comes off. The housing stays on the engine.' } }),
    each(['element'], 'Hand', 'Lift the old filter element out.', 'take', { view: 'cap' }),
    each(['element'], 'Hand', 'New element in.', 'fit', { view: 'cap', before: (k) => k.grime('element', 0) }),
    each(['fcap'], 'Torque wrench', 'New rubber ring on the cap, wipe of oil on it, then torque it.', 'on', { view: 'cap', torque: 25 }),
    press('Jack it up, on stands', 'Now the bottom end. Never get under a car that is only on a jack.', { view: 'tray' }),
    each(ids('tscrew', 3), 'Torx', 'Seven screws hold the undertray. Three along the front edge first.', 'off', { view: 'nose' }),
    each(BACK4, 'Torx', 'Then one each side and two at the back.', 'off', { view: 'tail' }),
    each(['tray'], 'Hand', 'Lower the undertray.', 'take', { view: 'tray' }),
    each(['drain'], 'Socket', 'Pan underneath, then undo the drain plug on the back of the sump.', 'off', { view: 'sump', time: 1.2, before: (k) => { k.pan.visible = true; }, after: (k) => { k.run.visible = true; }, good: 'There it goes. Let it drip.' }),
    press('It has stopped dripping', 'Give it ten minutes. Read the paper.', { view: 'sump', after: (k) => { k.run.visible = false; } }),
    each(['drain'], 'Torque wrench', 'New washer on the plug, then torque it.', 'on', { view: 'sump', torque: 38 }),
    each(['tray'], 'Hand', 'Undertray back up.', 'fit', { view: 'tray', before: (k) => { k.pan.visible = false; } }),
    each(BACK4, 'Torx', 'Sides and back first, so it hangs there by itself.', 'on', { view: 'tail' }),
    each(ids('tscrew', 3), 'Torx', 'Then the three at the front.', 'on', { view: 'nose' }),
    press('Back on the ground', 'Off the stands. The level only reads right with the car flat.', { view: 'fill' }),
    each(['neck'], 'Oil bottle', 'Pour in the new oil.', null, { view: 'fill', time: 3, unit: (f) => (f * 5.8).toFixed(1) + ' litres', toolAt: [[1.494, .845, .332], [0, 1, 0]] }),
    each(['ocap'], 'Hand', 'Filler cap back on.', 'on', { view: 'fill' }),
    each(['dip'], 'Hand', 'Pull the dipstick, wipe it, dip it again.', (k) => k.tween(1.6, (f) => k.pose(k.rigs.dip, Math.sin(f * PI))), { view: 'top', good: 'Between MIN and MAX. Perfect.' }),
    each(['scoop'], 'Hand', 'Air scoop back in.', 'fit', { view: 'top' }),
    each(['sscrew0', 'sscrew1'], 'Torque wrench', 'And its two screws.', 'on', { view: 'top', torque: 10 }),
    press('Start it, check for drips', 'Run it for a minute, stop it, look underneath, dip it again.', { view: 'top' }),
  ],
};

// ================================================================ timing belt and water pump
const PUMP = [[1.282, .5986], [1.3172, .6008], [1.3343, .5695], [1.3343, .518], [1.2925, .5], [1.2565, .5243], [1.2525, .5667]];
const DAMP = [[1.4335, .4], [1.4, .4335], [1.3665, .4], [1.4, .3665]], TENS = V(1.3744, .5357, .435);
const cover = ids('fscrew', 4), pumpB = ids('pbolt', 7), dampB = ids('dbolt', 4);
// turn the engine: crank, cams, pump and the four pulley bolts, by an angle seen from the belt end
const turnEngine = (k, a) => {
  for (const [name, r] of [['crank', 1], ['damper', 1], ['cin', .5], ['cex', .5], ['pump', 20 / 19]]) k.obj[name].g.traverse((o) => { if (o.userData.dyn && !o.isMesh) o.rotation.z = a * r; });
  const m = new THREE.Matrix4().makeTranslation(1.4, .4, 0).multiply(new THREE.Matrix4().makeRotationZ(a)).multiply(new THREE.Matrix4().makeTranslation(-1.4, -.4, 0));
  for (const id of [...dampB, 'cnut']) { const r = k.rigs[id]; if (r.k === 0) m.clone().multiply(r.m0).decompose(r.o.position, r.o.quaternion, r.o.scale); }
};
// the tensioner's pointer: 0 slack, 1 in the middle of the notch, which is right at 20 degrees
const pointer = (k, f) => { const p = k.pointer, a = (1 - f) * .55; p.position.copy(TENS).sub(TENS.clone().applyAxisAngle(V(0, 0, 1), a)); p.rotation.z = a; };
const timingBelt = {
  id: 'belt', name: 'Timing belt and water pump', level: 'Hard', result: 'Timing belt, rollers and water pump changed', real: 'This is the job that kills the engine if it goes wrong, so nobody would blame you for paying a garage.', still: true,
  focus: [1.42, .55, .44], fade: [.32, .75], end: 'side',
  views: { side: { at: [1.41, .58, .44], dir: [.28, .22, 1], d: .84 }, mount: { at: [1.49, .70, .50], dir: [.6, .95, .75], d: .56 }, tank: { at: [1.55, .74, .55], dir: [.7, .9, .55], d: .7 }, low: { at: [1.42, .43, .46], dir: [.2, .05, 1], d: .5 }, mid: { at: [1.366, .553, .43], dir: [.1, .1, 1], d: .47 }, top: { at: [1.40, .79, .37], dir: [.2, .9, .85], d: .56 }, engine: { at: [1.40, .56, .43], dir: [.12, .1, 1], d: .84 } },
  setup(k) {
    k.hide('b_bonnet', 'eng_loom', 'cool_exphoses', 'wh_fr', 'ch_liner_fr', 'cool_lowerhose', 'fs_strut_fr');
    k.solid('eng_block', 'eng_head', 'eng_camcover', 'eng_tbackplate', 'eng_mountbracket', 'eng_auxtens', 'eng_alttens', 'eng_altbelt', 'eng_ac', 'eng_alt', 'eng_accbracket', 'eng_oilcap', 'eng_sump', 'eng_bedplate');
    k.part('cin', 'eng_cvvt', { label: 'Inlet cam pulley' }); k.part('cex', 'eng_campulex', { label: 'Exhaust cam pulley' }); k.part('crank', 'eng_crank', { label: 'Crankshaft' });
    k.part('pump', 'eng_wpump', { label: 'Water pump', off: [-.1, .02, .22] }); k.part('idler', 'eng_idler', { label: 'Idler roller', off: [.12, 0, .2] }); k.part('tens', 'eng_tensioner', { label: 'Tensioner', off: [-.02, -.1, .22] });
    k.part('belt', 'eng_tbelt', { label: 'Timing belt', off: [0, 0, .25] }); k.part('damper', 'eng_damper', { label: 'Crank pulley', off: [0, 0, .25] }); k.part('acbelt', 'eng_auxbelt', { label: 'Drive belt', off: [0, 0, .25] });
    k.part('cover', 'eng_tcover', { label: 'Timing belt cover', off: [0, .03, .27] }); k.part('topcover', 'eng_tcovertop', { label: 'Upper cover', off: [0, .2, .12] });
    k.part('mount', 'eng_mountR', { label: 'Engine mount', off: [.06, .26, .12] }); k.part('tank', ['cool_exptank', 'cool_expcap'], { label: 'Coolant tank', off: [-.36, .1, .03], stay: true });
    // the crank model carries the same centre nut as the pulley, so only one is kept
    k.carve('crank', (p) => p.z > .4422 && Math.hypot(p.x - 1.4, p.y - .4) < .0245, [M.steelDark]).visible = false;
    k.rig('cnut', 'Crank centre nut', k.carve('damper', (p) => p.z > .4435 && p.z < .4575 && Math.hypot(p.x - 1.4, p.y - .4) < .0237, [M.steelDark]), right, { out: .09, turns: 4, r: .0165 });
    DAMP.forEach(([x, y], i) => k.bolt('dbolt' + i, 'Pulley bolt', 'damper', [x, y, .452], right, { reach: .0105, mats: [M.steel], out: .08, turns: 5, r: .0068 }));
    [[1.554, .6685, .57], [1.402, .6685, .57]].forEach((p, i) => k.bolt('mbody' + i, 'Mount bolt to body', 'mount', p, up, { reach: .0165, mats: [M.steel], out: .09, turns: 5, r: .009, shank: [.005, .035] }));
    [[1.401, .698, .454], [1.562, .713, .454]].forEach((p, i) => k.bolt('meng' + i, 'Mount bolt to engine', 'mount', p, up, { reach: .0165, mats: [M.steel], out: .09, turns: 5, r: .009, shank: [.005, .035] }));
    [[1.3, .8185], [1.442, .8285]].forEach(([x, y], i) => k.bolt('tscrew' + i, 'Upper cover screw', 'topcover', [x, y, .339], up, { reach: .0085, out: .06, turns: 5, r: .005 }));
    [[1.401, .6045], [1.252, .628], [1.26, .502], [1.506, .578]].forEach(([x, y], i) => k.bolt('fscrew' + i, 'Cover screw', 'cover', [x, y, .4485], right, { reach: .008, out: .06, turns: 5, r: .0048 }));
    PUMP.forEach(([x, y], i) => k.bolt('pbolt' + i, 'Water pump bolt', 'pump', [x, y, .407], right, { reach: .0085, mats: [M.steelDark], out: .09, turns: 6, r: .0052, shank: [.003, .025] }));
    [[1.4328, .6054], [1.4738, .5544]].forEach(([x, y], i) => k.bolt('ibolt' + i, 'Idler bolt', 'idler', [x, y, .4062], right, { reach: .0105, mats: [M.steelDark], out: .09, turns: 5, r: .0062 }));
    k.bolt('tbolt', 'Tensioner bolt', 'tens', [1.3756, .5361, .439], right, { reach: .0135, mats: [M.steel], out: .09, turns: 5, r: .0088, shank: [.004, .035] });
    k.pointer = k.carve('tens', (p) => p.y > .57 && p.y < .587, [M.yellow]); k.obj.tens.g.attach(k.pointer);
    // jack and a block of wood under the sump, and Volvo's holding bar for the pulley
    const jack = new THREE.Group(), wood = k.own(new THREE.MeshStandardMaterial({ color: 0xb58a55, roughness: .9 })), red = k.own(new THREE.MeshStandardMaterial({ color: 0xb3271e, roughness: .5 }));
    k.mesh(new THREE.BoxGeometry(.16, .035, .12), wood, jack, 1.40, .184, .27); k.mesh(new THREE.CylinderGeometry(.04, .04, .012, 20), k.black, jack, 1.40, .16, .27); k.mesh(new THREE.CylinderGeometry(.018, .024, .3, 16), k.zinc, jack, 1.40, .01, .27); k.mesh(new THREE.BoxGeometry(.12, .05, .32), red, jack, 1.40, -.14, .33);
    jack.visible = false; k.scene.add(jack); k.jack = jack;
    const bar = new THREE.Group(); k.mesh(new THREE.TorusGeometry(.0335, .008, 8, 32), red, bar, 1.4, .4, .462); const arm = k.mesh(new THREE.BoxGeometry(.27, .024, .006), red, bar, 1.4 - .14, .4 + .09, .468); arm.rotation.z = -.58; k.add('bar', bar, 'Holding bar', { off: [-.1, 0, .2], hidden: true });
    k.turn = turnEngine; turnEngine(k, PI / 2); pointer(k, 1);
    k.wear('belt', 0x55504a, .5); k.wear('pump', 0x8d6b52, .5); k.wear('idler', 0x6b5340, .45); k.wear('tens', 0x6b5340, .45);
  },
  steps: [
    press('Front wheel off, on a stand', 'You work through the right-hand wheel arch and from above. Get the wheel and liner out of the way.', { view: 'side' }),
    each(['acbelt'], 'Hand', 'Lever the sprung tensioner back and slip the drive belt off.', 'take', { view: 'low' }),
    each(['tank'], 'Hand', 'Lift the coolant tank out of its bracket and lay it aside, hoses still on.', 'take', { view: 'tank' }),
    press('Jack under the sump', 'The engine mount is about to come off. Hold the engine up first, with a block of wood on the jack.', { view: 'side', do: (k) => { k.jack.visible = true; } }),
    each(['mbody0', 'mbody1'], 'Socket', 'Undo the two bolts from the mount to the body.', 'off', { view: 'mount' }),
    each(['meng0', 'meng1'], 'Socket', 'And the two from the mount to the engine.', 'off', { view: 'mount' }),
    each(['mount'], 'Hand', 'Lift the engine mount out.', 'take', { view: 'mount' }),
    each(['tscrew0', 'tscrew1'], 'Torx', 'Two screws in the upper belt cover.', 'off', { view: 'top' }),
    each(['topcover'], 'Hand', 'Upper cover off.', 'take', { view: 'top' }),
    each(cover, 'Torx', 'Four screws in the front cover.', 'off', { view: 'side' }),
    each(['cover'], 'Hand', 'Front cover off. There is the belt.', 'take', { view: 'side' }),
    each(['cnut'], 'Socket', 'Turn the engine clockwise by the crank nut until the yellow marks on both cam pulleys point straight up.', null, { view: 'engine', cw: true, time: 2.2, during: (k, f) => k.turn(k, (1 - f) * PI / 2), good: 'Cylinder 1 at the top. Do not turn it again.' }),
    each(dampB, 'Socket', 'Undo the four bolts in the crank pulley.', 'off', { view: 'low' }),
    each(['bar'], 'Hand', 'Bolt the holding bar to the pulley, so the engine cannot turn.', 'fit', { view: 'low' }),
    each(['cnut'], 'Breaker bar', 'Now the big nut in the middle. It is on at 300 Nm, so lean on it.', 'off', { view: 'low', time: 2.2 }),
    each(['bar'], 'Hand', 'Holding bar off.', 'take', { view: 'low' }),
    each(['damper'], 'Hand', 'Pull the crank pulley off.', 'take', { view: 'low' }),
    each(['tbolt'], 'Socket', 'Slacken the tensioner bolt. Not right out yet.', 'slack', { view: 'mid' }),
    each(['tens'], 'Hex key', 'Turn the tensioner back with the 6 mm key until the belt goes slack.', null, { view: 'mid', time: 1.2, during: (k, f) => k.turnPointer(f, true), toolAt: [[1.3632, .5315, .4365], right, .8] }),
    each(['belt'], 'Hand', 'Slide the old belt off. From here the crank and cams must not move.', 'take', { view: 'engine', wrong: { cnut: 'Do not turn the crank now. The valves would hit the pistons.' } }),
    each(['tbolt', 'ibolt0', 'ibolt1'], 'Socket', 'New rollers go in with the belt. Undo the tensioner bolt and the two idler bolts.', 'off', { view: 'mid' }),
    each(['tens', 'idler'], 'Hand', 'Take the old tensioner and idler off.', 'take', { view: 'mid' }),
    press('Drain the coolant', 'The water pump is next, and it is holding back the coolant. Bucket under the radiator hose.', { view: 'mid' }),
    each(pumpB, 'Socket', 'Seven bolts round the water pump.', 'off', { view: 'mid' }),
    each(['pump'], 'Hand', 'Pull the pump out. Mind the last of the coolant.', 'take', { view: 'mid' }),
    each(['eng_block'], 'Cloth', 'Clean every scrap of old gasket off the block.', null, { view: 'mid' }),
    each(['pump'], 'Hand', 'New pump, new gasket.', 'fit', { view: 'mid', before: (k) => { k.grime('pump', 0); k.grime('idler', 0); k.grime('tens', 0); } }),
    each(pumpB, 'Torque wrench', 'Seven bolts, a bit at a time, going across.', 'on', { view: 'mid', torque: 10 }),
    each(['idler', 'tens'], 'Hand', 'New idler and tensioner in.', 'fit', { view: 'mid' }),
    each(['ibolt0', 'ibolt1'], 'Torque wrench', 'Torque the idler bolts.', 'on', { view: 'mid', torque: 24 }),
    each(['tbolt'], 'Socket', 'Tensioner bolt in, finger tight only. It has to turn yet.', 'on', { view: 'mid' }),
    each(['belt'], 'Hand', 'Check all the marks, then fit the new belt: crank, idler, inlet cam, exhaust cam, pump, tensioner.', 'fit', { view: 'engine', before: (k) => k.grime('belt', 0) }),
    each(['tens'], 'Hex key', 'Set the tension: turn the 6 mm key until the yellow pointer sits in the middle of the notch. That is right for 20 degrees.', null, { view: 'mid', cw: true, time: 1.8, during: (k, f) => k.turnPointer(f, false), toolAt: [[1.3632, .5315, .4365], right, .8] }),
    each(['tbolt'], 'Torque wrench', 'Hold it there and torque the bolt.', 'nip', { view: 'mid', torque: 24 }),
    each(['damper'], 'Hand', 'Crank pulley back on. It only fits one way.', 'fit', { view: 'low' }),
    each(['bar'], 'Hand', 'Holding bar on again.', 'fit', { view: 'low' }),
    each(['cnut'], 'Torque wrench', 'The big one.', 'on', { view: 'low', torque: 300, time: 2.2 }),
    each(['bar'], 'Hand', 'Holding bar off.', 'take', { view: 'low' }),
    each(dampB, 'Torque wrench', 'Four new pulley bolts, first stage.', 'on', { view: 'low', torque: 35 }),
    each(dampB, 'Breaker bar', 'Second stage: each one a further 50 degrees.', 'nip', { view: 'low', cw: true, unit: (f) => Math.round(f * 50) + '°' }),
    each(['cnut'], 'Socket', 'Turn the engine two full turns by hand, clockwise. If it stops dead, so do you.', null, { view: 'engine', cw: true, time: 4, during: (k, f) => k.turn(k, -f * PI * 4), unit: (f) => (f * 2).toFixed(1) + ' turns', good: 'Marks line up and the pointer is still centred.' }),
    each(['cover'], 'Hand', 'Front cover back on.', 'fit', { view: 'side' }),
    each(cover, 'Torque wrench', 'Its four screws.', 'on', { view: 'side', torque: 10 }),
    each(['topcover'], 'Hand', 'Upper cover on.', 'fit', { view: 'top' }),
    each(['tscrew0', 'tscrew1'], 'Torque wrench', 'Its two screws.', 'on', { view: 'top', torque: 10 }),
    each(['mount'], 'Hand', 'Engine mount back in.', 'fit', { view: 'mount' }),
    each(['meng0', 'meng1'], 'Torque wrench', 'Mount to engine. Tight ones.', 'on', { view: 'mount', torque: 133 }),
    each(['mbody0', 'mbody1'], 'Torque wrench', 'Mount to body.', 'on', { view: 'mount', torque: 90 }),
    press('Jack away', 'The mount is holding the engine again.', { view: 'side', do: (k) => { k.jack.visible = false; } }),
    each(['tank'], 'Hand', 'Coolant tank back in its bracket.', 'fit', { view: 'tank' }),
    each(['acbelt'], 'Hand', 'Drive belt back on, over the tensioner last.', 'fit', { view: 'low' }),
    press('Fill, bleed, start', 'Fresh coolant in, then start it and let it warm up with an ear out for anything that rubs.', { view: 'side', good: 'Purring.' }),
  ],
};
{ const set = timingBelt.setup; timingBelt.setup = (k) => { k.turnPointer = (f, slacken) => pointer(k, slacken ? 1 - f : f); set(k); }; }

// ================================================================ parking sensors
const SENS = PARK.map((_, i) => i), sensor = SENS.map((i) => 'sens' + i), splug = SENS.map((i) => 'splug' + i), RIGHT2 = [2, 3], LEFT2 = [1, 0];
const ARCH = [[-1.667, .312], [-1.675, .368], [-1.675, .425], [-1.660, .480], [-1.634, .530]];
const parkingSensors = {
  id: 'park', name: 'Parking sensors', level: 'Easy', result: 'Rear parking sensors changed', real: 'Volvo gives no torques for these screws: they go into plastic, so stop when they are snug.',
  focus: [-2.15, .45, 0], fade: [.55, 1.2], end: 'back',
  views: { back: { at: [-2.12, .46, .02], dir: [-.75, .42, .85], d: 1.7 }, boot: { at: [-2.16, .56, 0], dir: [-.30, .75, .95], d: 1.45 }, under: { at: [-2.08, .27, 0], dir: [-.45, -1, .1], d: 1.05 }, archR: { at: [-1.67, .42, .80], dir: [.75, .12, .75], d: .58 }, archL: { at: [-1.67, .42, -.80], dir: [.75, .12, -.75], d: .58 },
    corner: { at: [-2.03, .57, .70], dir: [.65, .75, -.5], d: .5 }, inR: { at: [-2.62, .40, .41], dir: [.95, .55, -.22], d: .74 }, inL: { at: [-2.62, .40, -.41], dir: [.95, .55, .22], d: .74 } },
  follow(k, name) {
    if (name !== 'bumper') return;
    const c = k.obj.bumper.g.position, d = c.clone().sub(k.last), m = new THREE.Matrix4().makeTranslation(d.x, d.y, d.z); k.last = c.clone();
    k.obj.harness.g.position.copy(c); k.obj.harness.g.visible = true;
    for (const id of [...sensor, ...splug]) { const r = k.rigs[id]; r.m0.premultiply(m); r.at.add(d); r.pt?.add(d); k.pose(r, r.k); if (r.k === 0) r.o.visible = true; }
  },
  setup(k) {
    k.last = V(0, 0, 0);
    k.hide('b_tailgate', 'b_tg_glass', 'b_spoiler', 'b_rear_wiper', 'b_strut_rl', 'b_strut_rr');
    k.part('bumper', 'b_bumper_r', { label: 'Rear bumper', off: [-.42, -.02, 0], stay: true }); k.hollow('bumper');
    k.part('harness', 'el_parksens', { label: 'Sensor harness' });
    PARK.forEach((z, i) => {
      const { p, out } = parkAt(z), inside = out.clone().negate(), plug = p.clone().addScaledVector(out, -.032).add(V(0, -.0345, 0));
      k.rig('splug' + i, 'Sensor plug', k.carve('harness', (q) => q.distanceTo(plug) < .021, [M.plasticGrey]), [0, -1, 0], { out: .045, turns: 0, r: .009 });
      const o = k.carve('harness', (q) => { const v = q.clone().sub(p), t = v.dot(out); return t > -.05 && t < .008 && v.addScaledVector(out, -t).length() < .034 && q.y > p.y - .031; });
      k.rig('sens' + i, 'Parking sensor', o, inside, { out: .09, turns: 0, r: .012, pt: p.clone().addScaledVector(out, -.036) });
      k.wear('sens' + i, 0x6a5f52, .6);
    });
    k.rig('main', 'Harness plug', k.carve('harness', (q) => q.y > .5705 && Math.hypot(q.x + 2.017, q.z - .729) < .022, [M.plastic]), up, { out: .045, turns: 0, stay: true, r: .01 });
    [1, -1].forEach((s, i) => {
      k.make('top' + i, 'Bumper screw', [-2.181, .5805, s * .505], up, { head: .0072, len: .022, hex: false, out: .07, turns: 5, r: .0065 });
      k.make('low' + i, 'Bumper screw', [-2.095, .2475, s * .21], [0, -1, 0], { head: .0072, len: .02, hex: false, out: .07, turns: 5, r: .0065 });
      ARCH.forEach(([x, y], j) => k.make((s > 0 ? 'ar' : 'al') + j, 'Wheel arch screw', [x, y, s * .802], [1, 0, s * .25], { head: .0068, len: .018, hex: false, out: .06, turns: 5, r: .006 }));
    });
  },
  steps: [
    press('Listen to them', 'Ignition on, reverse in, handbrake up. Put your ear to each sensor: a good one ticks. The silent one is dead, and the rest are the same age.', { view: 'back' }),
    each(['top0', 'top1'], 'Torx', 'Everything off again, tailgate open. One screw each side at the bottom of the opening.', 'off', { view: 'boot' }),
    each(['low0', 'low1'], 'Torx', 'Two more underneath.', 'off', { view: 'under' }),
    each(ids('ar', 5), 'Torx', 'Five along the edge of the right-hand wheel arch.', 'off', { view: 'archR' }),
    each(ids('al', 5), 'Torx', 'And five on the left.', 'off', { view: 'archL' }),
    each(['main'], 'Hand', 'The harness plugs in below the right-hand tail lamp. Unplug it before you pull anything.', 'off', { view: 'corner', wrong: { bumper: 'Not yet. The sensors are still wired to the car.' } }),
    each(['bumper'], 'Hand', 'Ease both ends out past the arches, then pull it straight back. Have someone hold the other end.', 'take', { view: 'back' }),
    each(RIGHT2.map((i) => 'splug' + i), 'Hand', 'Round the inside now. Unplug the two sensors on the right.', 'off', { view: 'inR' }),
    each(LEFT2.map((i) => 'splug' + i), 'Hand', 'And the two on the left.', 'off', { view: 'inL' }),
    each(LEFT2.map((i) => 'sens' + i), 'Hand', 'Spread the two catches on each sensor and draw it back out of its holder.', 'off', { view: 'inL' }),
    each(RIGHT2.map((i) => 'sens' + i), 'Hand', 'Same on the right.', 'off', { view: 'inR' }),
    press('Paint them', 'New sensors come unpainted. Thin coats, and only on the part that shows. Thick paint makes them deaf.', { view: 'inR', do: (k) => sensor.forEach((s) => k.grime(s, 0)) }),
    each(RIGHT2.map((i) => 'sens' + i), 'Hand', 'Push the new ones in until both catches click.', 'on', { view: 'inR' }),
    each(LEFT2.map((i) => 'sens' + i), 'Hand', 'Left pair in.', 'on', { view: 'inL' }),
    each(LEFT2.map((i) => 'splug' + i), 'Hand', 'Plug them in.', 'on', { view: 'inL' }),
    each(RIGHT2.map((i) => 'splug' + i), 'Hand', 'And the right pair.', 'on', { view: 'inR' }),
    each(['bumper'], 'Hand', 'Bumper back on. Straight in, then clip the ends over the arches.', 'fit', { view: 'back', before: (k) => { k.obj.harness.g.visible = false; for (const s of [...sensor, ...splug]) k.rigs[s].o.visible = false; } }),
    each(['main'], 'Hand', 'Plug the harness in before you forget it.', 'on', { view: 'corner' }),
    each(ids('ar', 5), 'Torx', 'Right-hand arch screws.', 'on', { view: 'archR' }),
    each(ids('al', 5), 'Torx', 'Left-hand arch screws.', 'on', { view: 'archL' }),
    each(['low0', 'low1'], 'Torx', 'The two underneath.', 'on', { view: 'under' }),
    each(['top0', 'top1'], 'Torx', 'And the two in the tailgate opening.', 'on', { view: 'boot' }),
    press('Try reverse', 'Ignition on, reverse in, and get someone to walk up behind the car.', { view: 'back', good: 'Beep. Beep. Beepbeepbeep.' }),
  ],
};

// ================================================================ starter motor
const sbolts = ids('stbolt', 2), snuts = ids('bnut', 2), ecmS = ids('ecms', 4);
const starterMotor = {
  id: 'starter', name: 'Starter motor', level: 'Medium', result: 'Starter motor changed', real: 'If it only clicks, test the battery and its clamps first. Plenty of good starters get changed for a flat battery.',
  focus: [1.60, .56, -.10], fade: [.35, .85], end: 'top',
  views: { bat: { at: [1.17, .80, -.385], dir: [.75, 1.1, .35], d: .60 }, top: { at: [1.70, .70, -.06], dir: [.35, 1.2, .3], d: .8 }, scoop: { at: [1.80, .73, .16], dir: [.55, 1.15, .25], d: .5 }, ecm: { at: [1.785, .63, -.27], dir: [1, .5, -.35], d: .44 }, hose: { at: [1.64, .76, -.21], dir: [.55, 1.1, .5], d: .42 },
    start: { at: [1.57, .47, -.08], dir: [1, .75, .1], d: .52 }, bolts: { at: [1.57, .475, -.17], dir: [.8, .5, -.75], d: .36 }, term: { at: [1.57, .43, -.02], dir: [.85, .25, .75], d: .38 } },
  setup(k) {
    k.hide('b_bonnet', 'eng_loom', 'cool_upperhose', 'cool_topcover');
    k.solid('eng_block', 'eng_bedplate', 'eng_thermo', 'int_throttle', 'int_hose', 'el_battray', 'el_battery', 'tr_case');
    // battery earth
    k.part('cables', 'el_batcables', { label: 'Battery cables' }); k.part('cover', 'el_batcover', { label: 'Battery cover', off: [.04, .3, .02] });
    k.bolt('negnut', 'Negative clamp nut', 'cables', [1.0425, .814, -.3445], [-1, 0, 0], { reach: .012, out: .012, turns: 2, stay: true, shank: null, r: .006 });
    { const g = k.add('neg', k.carve('cables', (p) => p.x > 1.02 && p.x < 1.26 && p.y > .795 && p.y < .87), 'Negative lead', { off: [-.03, .06, -.02], stay: true }); g.attach(k.rigs.negnut.o); }
    // scoop, computer and air box
    k.part('scoop', 'int_snorkel', { label: 'Air scoop', off: [.1, .2, .06] });
    [.121, .289].forEach((z, i) => k.bolt('sscrew' + i, 'Scoop screw', 'scoop', [1.877, .7515, z], up, { reach: .0085, out: .06, turns: 5, r: .0055 }));
    k.part('ecmcover', 'el_ecmcover', { label: 'Computer cover', off: [.06, .24, 0] }); k.part('ecm', 'el_ecm', { label: 'Engine computer', off: [.18, .06, -.04] });
    [[.6585, 0], [.599, 1]].forEach(([y, i]) => k.rig('eplug' + i, 'Computer plug', k.carve('ecm', (p) => p.z < -.3415 && Math.abs(p.y - y) < .0295), left, { out: .06, turns: 0, r: .014 }));
    [[1, -.31], [1, -.194], [-1, -.31], [-1, -.194]].forEach(([s, z], i) => k.bolt('ecms' + i, 'Computer screw', 'ecm', [1.773, .628 + s * .066, z], [1, 0, 0], { reach: .0088, out: .05, turns: 5, r: .0048, shank: [.0022, .014] }));
    k.part('air', ['int_airbox', 'int_airboxlid', 'int_maf', 'int_filter', 'int_resonator'], { label: 'Air box', off: [.12, .42, 0] });
    k.rig('plug', 'Air flow meter plug', k.carve('air', (p) => p.x > 1.6755 && p.z > -.1645 && p.z < -.147 && p.y > .765 && p.y < .785, [M.plastic]), [.5, .2, 1], { out: .05, turns: 0 });
    bandClamp(k, 'int_hose');
    // the starter and what holds it
    k.part('bell', 'tr_bell', { label: 'Bell housing' }); k.part('starter', 'eng_starter', { label: 'Starter motor', off: [.17, .07, .11] }); k.part('bracket', 'eng_starterbracket', { label: 'Cable bracket', off: [.13, .07, -.05] });
    STARTER.forEach(([x, y], i) => {
      const cx = 1.4 + x, cy = .4 + y, near = (r) => (p) => Math.hypot(p.x - cx, p.y - cy) < r;
      const o = k.carve('starter', (p) => p.z < -.1655 && near(.0095)(p)), s = k.mesh(k.zCyl(.0048, .034, 12), k.zinc); s.position.set(cx, cy, -.150); o.attach(s);
      k.rig('stbolt' + i, 'Starter bolt', o, left, { out: .085, turns: 5, r: .0085, pt: [cx, cy, -.172] });
      k.rig('bnut' + i, 'Bracket nut', k.carve('bracket', (p) => p.z < -.1776 && near(.0065)(p), [M.zinc]), left, { out: .05, turns: 5, r: .006 });
    });
    k.add('lead', k.carve('starter', () => true, [M.red]), 'Battery lead', { off: [.03, .045, .06], stay: true });
    k.make('snut', 'Main terminal nut', [1.573, .414, .0005], right, { head: .0068, len: .010, out: .045, turns: 5, r: .0068 });
    { const g = new THREE.Group(); k.mesh(new THREE.BoxGeometry(.012, .012, .018), k.black, g); const w = k.mesh(new THREE.CylinderGeometry(.0018, .0018, .05, 8), k.black, g, .006, .006, .031); w.rotation.set(1.2, 0, -.2); g.position.set(1.556, .429, -.003); k.scene.add(g); k.rig('sig', 'Trigger wire', g, right, { out: .05, turns: 0, pt: [1.556, .429, .007], r: .007 }); }
    k.wear('starter', 0x54463a, .55); k.wear('bell', 0x8a7f70, .45);
  },
  steps: [
    press('Key out', 'The thick cable on the starter is live even with the key out, so the battery comes first.', { view: 'bat' }),
    each(['cover'], 'Hand', 'Lift the battery cover off.', 'take', { view: 'bat' }),
    each(['negnut'], 'Socket', 'Slacken the negative clamp.', 'slack', { view: 'bat' }),
    each(['neg'], 'Hand', 'Lift the negative lead off and tuck it away.', 'take', { view: 'bat' }),
    each(['sscrew0', 'sscrew1'], 'Torx', 'The air box sits on top of the starter. Its scoop first: two screws.', 'off', { view: 'scoop' }),
    each(['scoop'], 'Hand', 'Unclip the scoop and lift it away.', 'take', { view: 'scoop' }),
    each(['ecmcover'], 'Hand', 'Slide the cover up off the engine computer.', 'take', { view: 'ecm' }),
    each(['eplug0', 'eplug1'], 'Hand', 'Touch bare metal to lose any static, then pull its two plugs.', 'off', { view: 'ecm' }),
    each(ecmS, 'Torx', 'Four screws hold the computer.', 'off', { view: 'ecm' }),
    each(['ecm'], 'Hand', 'Lift the computer out and put it somewhere dry.', 'take', { view: 'ecm' }),
    each(['plug'], 'Hand', 'Unplug the air flow meter.', 'off', { view: 'hose' }),
    each(['clamp'], 'Hand', 'Release the clamp on the intake bellows.', 'off', { view: 'hose' }),
    each(['air'], 'Hand', 'Pull the whole air box up off its rubber feet.', 'take', { view: 'top' }),
    each(snuts, 'Socket', 'There it is. Two small nuts hold the cable bracket.', 'off', { view: 'bolts', wrong: { stbolt0: 'The bracket sits on the end of that bolt. Bracket first.', stbolt1: 'The bracket sits on the end of that bolt. Bracket first.' } }),
    each(['bracket'], 'Hand', 'Take the bracket off.', 'take', { view: 'bolts' }),
    each(['sig'], 'Hand', 'Pull the thin trigger wire off.', 'off', { view: 'term' }),
    each(['snut'], 'Socket', 'Then the nut on the thick battery lead.', 'off', { view: 'term' }),
    each(['lead'], 'Hand', 'Move the lead aside.', 'take', { view: 'term' }),
    each(sbolts, 'Socket', 'Two bolts, in from the gearbox side.', 'off', { view: 'bolts', time: 1.3 }),
    each(['starter'], 'Hand', 'Draw it out towards the belt end, then up. It is heavier than it looks.', 'take', { view: 'start' }),
    each(['bell'], 'Wire brush', 'Clean the face it sits on. The starter gets its earth through that metal.', null, { view: 'bolts', rub: (k, f) => k.grime('bell', .45 * (1 - f)) }),
    each(['starter'], 'Hand', 'Same number of teeth on the new one? Good. In it goes.', 'fit', { view: 'start', before: (k) => k.grime('starter', 0) }),
    each(sbolts, 'Torque wrench', 'Both bolts in by hand, then torque them.', 'on', { view: 'bolts', torque: 50 }),
    each(['lead'], 'Hand', 'Battery lead back on its stud.', 'fit', { view: 'term' }),
    each(['snut'], 'Torque wrench', 'Its nut. Copper stud, so go easy.', 'on', { view: 'term', torque: 11 }),
    each(['sig'], 'Hand', 'Trigger wire on.', 'on', { view: 'term' }),
    each(['bracket'], 'Hand', 'Bracket back over the two studs.', 'fit', { view: 'bolts' }),
    each(snuts, 'Torque wrench', 'And its nuts.', 'on', { view: 'bolts', torque: 10 }),
    each(['air'], 'Hand', 'Air box back down onto its feet, spigot into the bellows.', 'fit', { view: 'top' }),
    each(['clamp'], 'Hand', 'Clamp on.', 'on', { view: 'hose' }),
    each(['plug'], 'Hand', 'Air flow meter plugged in.', 'on', { view: 'hose' }),
    each(['ecm'], 'Hand', 'Engine computer back.', 'fit', { view: 'ecm' }),
    each(ecmS, 'Torx', 'Its four screws.', 'on', { view: 'ecm' }),
    each(['eplug0', 'eplug1'], 'Hand', 'Both plugs, pushed right home.', 'on', { view: 'ecm' }),
    each(['ecmcover'], 'Hand', 'Cover back over it.', 'fit', { view: 'ecm' }),
    each(['scoop'], 'Hand', 'Scoop in.', 'fit', { view: 'scoop' }),
    each(['sscrew0', 'sscrew1'], 'Torque wrench', 'Two screws.', 'on', { view: 'scoop', torque: 10 }),
    each(['neg'], 'Hand', 'Battery last. Negative lead on.', 'fit', { view: 'bat' }),
    each(['negnut'], 'Torque wrench', 'Tighten the clamp.', 'nip', { view: 'bat', torque: 6 }),
    each(['cover'], 'Hand', 'Cover on.', 'fit', { view: 'bat' }),
    press('Turn the key', 'Set the clock, then see what you have done.', { view: 'top', good: 'Spins like it means it.' }),
  ],
};

export const JOBS = [battery, airFilter, oilService, parkingSensors, frontBrakes, rearBrakes, sparkPlugs, starterMotor, timingBelt];
