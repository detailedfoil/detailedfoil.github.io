// Engine bay wiring. Two looms are described as trees of nodes and branches, and every wire is routed through them.
// Pins, colours and splices follow Volvo wiring diagram TP 3990202 (S40/V50 2006, five cylinder without turbo), and the
// branch layout follows its loom drawings. Exact bends, clips and wire lengths are reconstructed to clear the modelled parts.
// Wires with no colour code (ok: 0) belong to a real circuit whose colour has not been read from a diagram.
import { THREE, V, M, part, canvasTex, box, rbox, cyl, ring, bolt } from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { E, INLET_FIX, coilAt } from './engine.js';

const v3 = (p) => (p.isVector3 ? p.clone() : V(...p));
const PTP = V(...E.PT_POS), pt = (x, y, z) => V(x, y, z).add(PTP);
const CZ = E.CYLZ;

export const COLOURS = {
  BK: ['Black', '#17181a'], BN: ['Brown', '#6b3f22'], BU: ['Blue', '#1f5fc4'], GN: ['Green', '#1d8a47'], GY: ['Grey', '#8b9096'],
  OG: ['Orange', '#ea7a1c'], RD: ['Red', '#c9222b'], VT: ['Violet', '#7a45b0'], WH: ['White', '#eceeec'], YE: ['Yellow', '#f0cc22'],
};
export const colourName = (c) => { if (!c) return 'Not confirmed'; const [a, b] = c.split('-'); return COLOURS[a][0] + (b ? ' with ' + COLOURS[b][0].toLowerCase() + ' stripe' : ''); };
export const GROUPS = ['Ignition', 'Fuel', 'Air and throttle', 'Sensors', 'Computer', 'Power and earths', 'Lights, fan and horns'];

// ---------------------------------------------------------------- devices: name, plug position (back of the plug), direction the wires leave, ways
const D = {};
const dev = (id, name, p, d, ways = 2, o = {}) => { D[id] = { id, name, p: v3(p), d: v3(d).normalize(), ways, ...o }; };
const rotZ = (x, y, z, a) => V(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z);
{
  dev('ecmA', 'Engine computer, plug A', [1.779, 0.658, -0.388], [0, 0, -1], 96, { fixed: 1 });
  dev('ecmB', 'Engine computer, plug B', [1.779, 0.599, -0.388], [0, 0, -1], 54, { fixed: 1 });
  CZ.forEach((z, i) => {
    dev('coil' + (i + 1), `Ignition coil, cylinder ${i + 1}`, pt(...coilAt(i).at(0.050)), coilAt(i).dir, 4, { w: 0.015, h: 0.012 });
    const b = -Math.atan2(INLET_FIX.RAIL[0] - 0.143, INLET_FIX.RAIL[1] - 0.305), q = rotZ(0, 0.0145, 0, 0.85).add(V(-0.010, -0.024, 0)), w = rotZ(q.x, q.y, 0, b), d = rotZ(0, 1, 0, 0.85 + b);
    dev('inj' + (i + 1), `Fuel injector, cylinder ${i + 1}`, pt(INLET_FIX.RAIL[0] + w.x, INLET_FIX.RAIL[1] + w.y, z), d, 2, { w: 0.013, h: 0.014 });
  });
  dev('rail', 'Fuel pressure and temperature sensor', pt(INLET_FIX.RAIL[0], INLET_FIX.RAIL[1], 0.2475), [0, 0, 1], 4, { w: 0.016, h: 0.013 });
  dev('cvvt', 'Valve timing solenoid', pt(-0.0155, 0.405, 0.2435), [-1, 0, 0], 2, { w: 0.013, h: 0.011 });
  dev('camin', 'Inlet cam position sensor', pt(0.074, 0.392, -0.279), [0, 0, -1], 3, { w: 0.015, h: 0.010 });
  dev('camex', 'Exhaust cam position sensor', pt(-0.074, 0.392, -0.279), [0, -0.45, -1], 3, { w: 0.015, h: 0.010 });
  const c = rotZ(0.004, 0.205, 0, 0.42); dev('crank', 'Engine speed sensor', pt(c.x, c.y, -0.287), rotZ(0, 1, 0, 0.42), 2, { w: 0.018, h: 0.014 });
  dev('ect', 'Coolant temperature sensor', pt(0.1285, 0.240, -0.140), [1, 0, 0], 2, { w: 0.014, h: 0.013 });
  dev('knock', 'Knock sensor', pt(0.094, 0.172, 0.052), [0.5, 0.85, 0.15], 2, { w: 0.016, h: 0.013 });
  dev('oilp', 'Oil pressure switch', [1.538, 0.380, 0.05], [1, 0.1, 0], 1, { w: 0.014, h: 0.014 });
  const t = rotZ(0.011, -0.050, 0, -INLET_FIX.TILT); dev('eta', 'Electronic throttle', pt(INLET_FIX.MOUTH[0] + t.x, INLET_FIX.MOUTH[1] + t.y, INLET_FIX.MOUTH[2] - 0.067), rotZ(1, 0, 0, -INLET_FIX.TILT), 6, { w: 0.018, h: 0.014 });
  dev('maf', 'Air flow meter', [1.696, 0.775, -0.156], [1, 0, 0], 5, { w: 0.019, h: 0.014 });
  dev('map', 'Inlet pressure sensor', [1.392, 0.800, -0.340], [0, 0.1, -1], 3, { w: 0.017, h: 0.013 });
  dev('pcv', 'Oil trap heater', [1.590, 0.615, 0.09], [1, 0, 0], 2, { w: 0.014, h: 0.013 });
  dev('evap', 'Petrol vapour valve', [1.192, 0.735, -0.262], [0, 0, -1], 2, { w: 0.014, h: 0.012 });
  dev('o2f', 'Front oxygen sensor', [1.232, 0.750, -0.205], [0, 0, -1], 4, { w: 0.019, h: 0.017, len: 0.046 });
  dev('o2r', 'Rear oxygen sensor', [0.978, 0.300, 0.245], [0, 0, 1], 4, { w: 0.019, h: 0.017, len: 0.046 });
  dev('alt', 'Alternator control', pt(E.ALT ? E.ALT.x + 0.010 : 0.210, E.ALT ? E.ALT.y + 0.040 : 0.259, 0.134), [0, 0, -1], 2, { w: 0.016, h: 0.014 });
  dev('altB', 'Alternator output terminal', pt(E.ALT ? E.ALT.x - 0.026 : 0.174, E.ALT ? E.ALT.y + 0.028 : 0.247, 0.128), [0, 0.2, -1], 1, { lug: 1 });
  dev('startB', 'Starter motor main terminal', pt(0.155, 0.014, -0.119), [0.2, 0.2, 1], 1, { lug: 1 });
  dev('startS', 'Starter motor trigger', pt(0.150, 0.034, -0.134), [0.3, 0.5, 1], 1, { w: 0.010, h: 0.010 });
  dev('x90e', '41-way engine loom connector', [1.366, 0.690, -0.415], [1, 0, 0], 41, { fixed: 1 });
  dev('x90b', '41-way engine loom connector', [1.302, 0.690, -0.415], [-1, 0, 0], 41, { fixed: 1 });
  dev('g52', 'Body earth on the strut tower', [1.345, 0.8255, -0.492], [0.5, 0.35, 0.8], 1, { lug: 1, up: 1 });
  dev('g88', 'Engine earth, cylinder head', pt(-0.004, 0.3845, 0.137), [1, 0.2, 0], 1, { lug: 1, up: 1 });
  dev('g89', 'Engine earth, cylinder head', pt(-0.004, 0.3845, -0.137), [1, 0.2, 0], 1, { lug: 1, up: 1 });
  // body side
  dev('fuse', 'Engine bay fuse box', [1.692, 0.7605, -0.638], [1, 0, 0], 30, { fixed: 1 });
  dev('cabin', 'Cabin, through the bulkhead', [0.965, 0.745, -0.48], [1, -0.1, 0], 30, { fixed: 1 });
  dev('lampL', 'Left headlamp', [1.918, 0.672, -0.545], [-0.8, 0.5, 0.3], 10, { w: 0.026, h: 0.018 });
  dev('lampR', 'Right headlamp', [1.918, 0.672, 0.545], [-0.8, 0.5, -0.3], 10, { w: 0.026, h: 0.018 });
  dev('fan', 'Cooling fan control box', [1.876, 0.642, -0.304], [0, 0.14, -1], 3, { fixed: 1 });
  dev('hornL', 'Left horn', [2.006, 0.652, -0.234], [-0.6, 0, 1], 2, { w: 0.013, h: 0.012, len: 0.012 });
  dev('hornR', 'Right horn', [2.006, 0.652, 0.234], [-0.6, 0, -1], 2, { w: 0.013, h: 0.012, len: 0.012 });
}
// splices sit inside the loom at a node
const S = (id, name, node) => { D[id] = { id, name, node, splice: 1 }; };
S('s98', 'Injector feed splice (63/98)', 'I3'); S('s103', 'Coil feed splice (63/103)', 'C4'); S('s97', 'Coil signal splice (63/97)', 'C5');
S('s54', 'Sensor feed splice (63/54)', 'J2b'); S('s61', 'Oxygen sensor heater splice (63/61)', 'R0'); S('s53', 'Computer earth splice (63/53)', 'J3'); S('s65', 'Computer feed splice (63/65)', 'J2');

// ---------------------------------------------------------------- the two looms: [from, to, control points between]. First child of a node carries on smoothly.
const en = (x, y, z) => [x + PTP.x, y + PTP.y, z + PTP.z];
const N = { // engine loom
  J0: [1.772, 0.546, -0.417], J1: [1.672, 0.553, -0.411], J2: [1.46, 0.548, -0.390], J2b: [1.424, 0.556, -0.391], J3: [1.4045, 0.70, -0.392], T0: [1.4255, 0.722, -0.203], J4: [1.409, 0.8225, -0.387],
  C5: en(0.036, 0.3868, -0.216), C4: en(0.041, 0.3868, -0.150), C3: en(0.041, 0.3868, -0.078), C2: en(-0.022, 0.3935, 0.030), C1: en(0.041, 0.3868, 0.112),
  I5: [1.5375, 0.774, -0.047], I4: [1.5385, 0.774, 0.044], I3: [1.5370, 0.774, 0.135], I2: [1.5385, 0.774, 0.226], I1: [1.5375, 0.772, 0.317],
  M0: [1.632, 0.652, -0.315], F1: [1.632, 0.655, -0.12], F2: [1.632, 0.655, 0.03], F3: [1.632, 0.657, 0.13], G1: [1.612, 0.52, 0.045],
  R0: [1.335, 0.752, -0.212], R1: [1.262, 0.754, -0.256],
};
const ENGINE = [
  ['ecmA', 'J0', [[1.7785, 0.650, -0.408], [1.778, 0.612, -0.420], [1.7765, 0.575, -0.421]]], ['ecmB', 'J0', [[1.7785, 0.590, -0.401], [1.777, 0.568, -0.409]]],
  ['J0', 'J1', [[1.745, 0.541, -0.426], [1.705, 0.551, -0.422]]],
  ['J1', 'J2', [[1.64, 0.5515, -0.396], [1.52, 0.549, -0.389]]], ['J2', 'J2b', []],
  ['J2b', 'J3', [[1.407, 0.60, -0.392]]],
  ['J3', 'J4', [[1.4045, 0.79, -0.391]]], ['J4', 'T0', [[1.419, 0.814, -0.379], [1.419, 0.745, -0.330], [1.420, 0.712, -0.270], [1.424, 0.7135, -0.235]]],
  // along the front of the coils, over the top between 4 and 3, behind 3, and forward again between 3 and 2
  ['T0', 'C5', [[1.4300, 0.752, -0.168], [1.4290, 0.780, -0.148]]], ['C5', 'C4', [en(0.041, 0.3868, -0.182)]], ['C4', 'C3', [en(0.041, 0.3868, -0.115)]],
  ['C3', 'C2', [en(0.024, 0.3910, -0.062), en(0.000, 0.3935, -0.046), en(-0.020, 0.3945, -0.015)]], ['C2', 'C1', [en(-0.002, 0.3940, 0.046), en(0.024, 0.3910, 0.062), en(0.039, 0.3870, 0.086)]],
  ['C1', 'cvvt', [en(0.043, 0.3905, 0.150), en(0.036, 0.3890, 0.188), [1.424, 0.790, 0.333], [1.406, 0.803, 0.342], [1.382, 0.807, 0.346], [1.371, 0.806, 0.356]]],
  ['T0', 'I5', [[1.45, 0.722, -0.192], [1.50, 0.735, -0.181], [1.537, 0.754, -0.158], [1.5385, 0.771, -0.105]]], ['I5', 'I4', []], ['I4', 'I3', []], ['I3', 'I2', []], ['I2', 'I1', []],
  ['I1', 'rail', [[1.541, 0.772, 0.355], [1.552, 0.768, 0.385], [1.566, 0.7645, 0.385]]],
  ['C1', 'coil1', []], ['C2', 'coil2', [en(-0.032, 0.3915, 0.058), en(-0.036, 0.3900, 0.092), en(-0.042, 0.3880, 0.120)]], ['C3', 'coil3', []],
  ['C4', 'coil4', [en(0.015, 0.3930, -0.139), en(-0.018, 0.3930, -0.129), en(-0.033, 0.3910, -0.102), en(-0.041, 0.3880, -0.066)]],
  ['C5', 'coil5', [en(0.012, 0.3930, -0.219), en(-0.018, 0.3930, -0.212), en(-0.033, 0.3910, -0.190), en(-0.041, 0.3880, -0.158)]],
  ...CZ.map((z, i) => ['I' + (i + 1), 'inj' + (i + 1), [[1.5445, 0.777, z + 0.12 + 0.010]]]),
  ['C1', 'g88', [[1.415, 0.7865, 0.225], [1.402, 0.7865, 0.245]]], ['C4', 'g89', [[1.415, 0.7865, -0.05], [1.402, 0.7865, -0.03]]],
  ['T0', 'R0', [[1.392, 0.738, -0.213]]], ['T0', 'camin', [[1.448, 0.745, -0.205], [1.470, 0.778, -0.195]]],
  ['R0', 'R1', [[1.302, 0.753, -0.238]]], ['R0', 'camex', [[1.329, 0.764, -0.208]]], ['J2b', 'crank', [[1.402, 0.592, -0.345], [1.362, 0.604, -0.262], [1.326, 0.613, -0.188]]],
  ['J4', 'map', [[1.401, 0.818, -0.379]]],
  ['R1', 'o2f', [[1.242, 0.754, -0.244]]], ['C1', 'o2r', [[1.345, 0.775, 0.330], [1.280, 0.735, 0.385], [1.100, 0.620, 0.400], [0.995, 0.500, 0.400], [0.990, 0.385, 0.385], [0.985, 0.312, 0.312]]], ['R1', 'evap', [[1.226, 0.752, -0.284], [1.202, 0.741, -0.288]]],
  ['J1', 'M0', [[1.655, 0.5365, -0.378], [1.638, 0.538, -0.340], [1.632, 0.585, -0.324]]], ['M0', 'F1', [[1.632, 0.662, -0.26]]], ['M0', 'eta', [[1.612, 0.672, -0.325], [1.590, 0.684, -0.323]]],
  ['F1', 'maf', [[1.638, 0.715, -0.119], [1.652, 0.786, -0.117], [1.690, 0.804, -0.118], [1.720, 0.795, -0.132]]],
  ['F1', 'F2', []], ['F2', 'F3', []], ['F3', 'alt', [[1.630, 0.659, 0.17], [1.617, 0.659, 0.212]]], ['F3', 'altB', [[1.615, 0.662, 0.165], [1.585, 0.654, 0.205]]],
  ['F1', 'ect', [[1.610, 0.647, -0.065], [1.572, 0.640, -0.028]]],
  ['F2', 'G1', [[1.632, 0.605, 0.042]]], ['F2', 'pcv', [[1.633, 0.632, 0.07], [1.618, 0.617, 0.088]]],
  ['G1', 'knock', [[1.575, 0.555, 0.048], [1.530, 0.592, 0.056]]], ['G1', 'startB', [[1.602, 0.465, 0.042], [1.575, 0.422, 0.028]]], ['G1', 'startS', [[1.590, 0.478, 0.030], [1.566, 0.446, 0.012]]], ['G1', 'oilp', [[1.604, 0.44, 0.052], [1.575, 0.389, 0.052]]],
  ['J3', 'x90e', [[1.4035, 0.7055, -0.398], [1.391, 0.695, -0.413]]], ['J3', 'g52', [[1.399, 0.755, -0.405], [1.388, 0.812, -0.432], [1.366, 0.838, -0.468]]],
];
const B = { // engine bay loom
  LJ: [1.716, 0.60, -0.455], K1: [1.425, 0.556, -0.4125], K2: [1.20, 0.655, -0.408], H1: [1.844, 0.694, -0.45], H2: [1.866, 0.709, -0.352], H3: [1.866, 0.709, 0.10], H4: [1.846, 0.692, 0.455], Q: [1.985, 0.6745, 0.11],
};
const BODY = [
  ['fuse', 'LJ', [[1.703, 0.7605, -0.630], [1.7155, 0.755, -0.605], [1.7205, 0.743, -0.56], [1.7205, 0.71, -0.519], [1.718, 0.65, -0.48]]],
  ['LJ', 'K1', [[1.695, 0.558, -0.456], [1.63, 0.546, -0.430], [1.52, 0.547, -0.4135]]], ['K1', 'K2', [[1.355, 0.628, -0.409]]], ['K2', 'cabin', [[1.10, 0.69, -0.43], [1.02, 0.73, -0.47]]],
  ['K2', 'x90b', [[1.235, 0.654, -0.393], [1.268, 0.678, -0.404]]],
  ['LJ', 'H1', [[1.75, 0.625, -0.468], [1.80, 0.664, -0.468]]], ['H1', 'H2', [[1.861, 0.701, -0.405]]], ['H2', 'H3', [[1.866, 0.709, -0.2], [1.866, 0.709, 0]]], ['H3', 'H4', [[1.866, 0.709, 0.3], [1.861, 0.701, 0.405]]],
  ['H1', 'lampL', [[1.87, 0.700, -0.495], [1.90, 0.690, -0.530]]], ['H4', 'lampR', [[1.87, 0.700, 0.495], [1.90, 0.690, 0.530]]],
  ['H2', 'fan', [[1.8835, 0.698, -0.342], [1.8855, 0.675, -0.336], [1.882, 0.652, -0.322]]],
  ['H3', 'Q', [[1.89, 0.6985, 0.1], [1.914, 0.679, 0.1], [1.935, 0.6765, 0.1]]], ['Q', 'hornR', [[1.997, 0.660, 0.15], [1.997, 0.652, 0.205]]], ['Q', 'hornL', [[1.996, 0.650, 0.07], [1.996, 0.645, 0], [1.996, 0.645, -0.14], [1.998, 0.650, -0.205]]],
];

// ---------------------------------------------------------------- the wires: group, colour, from, pin, to, pin, what it carries, [bore]
const W = [];
const w = (g, c, a, ap, b, bp, what, o = {}) => W.push({ g, c, a, ap, b, bp, what, r: 0.00080, ok: c ? 1 : 0, ...o });
const PWR = { r: 0.0011 }, BIG = { r: 0.0032 };
['WH:58', 'WH-RD:59', 'WH-BK:60', 'WH-BU:34', 'WH-GN:35'].forEach((q, i) => {
  const [c, p] = q.split(':'), n = i + 1;
  w(0, c, 'coil' + n, 1, 'ecmA', 'A' + p, `Tells coil ${n} exactly when to fire.`);
  w(0, 'YE-RD', 'coil' + n, 2, 's97', '', 'Shared wire between the coils and the engine computer.');
  w(0, 'BK', 'coil' + n, 3, i < 2 ? 'g88' : 'g89', '', 'Coil earth, bolted straight to the engine.');
  w(0, 'GN-BU', 'coil' + n, 4, 's103', '', 'Battery feed to the coil.');
});
w(0, 'YE-RD', 's97', '', 'ecmA', 'A12', 'Shared wire between the coils and the engine computer.');
w(0, 'GN-BU', 's103', '', 'x90e', 12, 'Battery feed for all five coils, from fuse F34.', PWR);
['BK-WH:84', 'BU:83', 'BK-GN:82', 'BK-BU:81', 'BK:80'].forEach((q, i) => {
  const [c, p] = q.split(':'), n = i + 1;
  w(1, 'GN-YE', 'inj' + n, 1, 's98', '', 'Battery feed to the injector.');
  w(1, c, 'inj' + n, 2, 'ecmA', 'A' + p, `The computer earths this wire to open injector ${n}.`);
});
w(1, 'GN-YE', 's98', '', 'x90e', 39, 'Battery feed for all five injectors, from fuse F32.', PWR);
[['BN-BU', 5], ['WH-GN', 71], ['YE-BU', 13], ['WH-BU', 94]].forEach(([c, p], i) => w(1, c, 'rail', i + 1, 'ecmA', 'A' + p, 'Reports how much pressure is in the fuel rail and how warm the petrol is.'));
w(1, 'GN-BU', 'evap', 1, 's54', '', 'Battery feed to the valve.'); w(1, 'BK-OG', 'evap', 2, 'ecmA', 'A53', 'Opens the valve so the engine can burn vapour from the charcoal canister.');
[['GN-RD', 75], ['BK-OG', 74], ['YE', 24], ['BN-BU', 72], ['WH-BU', 15], ['YE-BU', 96]].forEach(([c, p], i) => w(2, c, 'eta', i + 1, 'ecmA', 'A' + p, 'One of six wires that drive the throttle motor and report the angle of the flap.'));
w(2, 'GN-BU', 'maf', 1, 's54', '', 'Battery feed to the air flow meter.');
[['GY', 23], ['BN-BU', 70], ['WH-RD', 93], ['BN-BU', 3]].forEach(([c, p], i) => w(2, c, 'maf', i + 2, 'ecmA', 'A' + p, 'Signals and reference for the air flow and intake air temperature readings.'));
[['BN', 69], ['BK', 4], ['GY', 16]].forEach(([c, p], i) => w(2, c, 'map', i + 1, 'ecmA', 'A' + p, 'Reports the pressure inside the inlet manifold.'));
w(3, 'YE-VT', 'ect', 1, 'ecmA', 'A67', 'Coolant temperature signal.'); w(3, 'BN-WH', 'ect', 2, 'ecmA', 'A22', 'Coolant temperature sensor return.');
w(3, 'WH-BK', 'knock', 1, 'ecmA', 'A46', 'Listens for pinking. Twisted with its partner to keep out interference.'); w(3, 'BN-YE', 'knock', 2, 'ecmA', 'A20', 'Partner of the knock signal wire.');
w(3, 'WH-RD', 'crank', 1, 'ecmA', 'A62', 'Engine speed and position. Without this signal the engine will not run.'); w(3, 'BN-RD', 'crank', 2, 'ecmA', 'A21', 'Partner of the engine speed signal wire.');
w(3, 'BK-GN', 'oilp', 1, 'ecmA', 'A91', 'Warns of low oil pressure. The switch earths through the engine block, so it needs one wire.');
[['YE-BK', 17], ['BN-RD', 19], ['WH-VT', 63]].forEach(([c, p], i) => w(3, c, 'camin', i + 1, 'ecmA', 'A' + p, 'Tells the computer where the inlet cam is.'));
[['YE-RD', 39], ['BN', 43], ['WH-BK', 64]].forEach(([c, p], i) => w(3, c, 'camex', i + 1, 'ecmA', 'A' + p, 'Tells the computer where the exhaust cam is.'));
w(3, 'GN-BU', 'cvvt', 1, 's54', '', 'Battery feed to the valve timing solenoid.'); w(3, 'BK-OG', 'cvvt', 2, 'ecmA', 'A78', 'Moves the inlet cam timing by controlling oil flow.');
w(3, 'GN-YE', 'o2f', 1, 's61', '', 'Battery feed to the sensor heater.'); w(3, 'BU', 'o2f', 2, 'ecmA', 'A76', 'Switches the sensor heater.'); w(3, 'WH', 'o2f', 3, 'ecmA', 'A48', 'Oxygen reading before the catalyst.'); w(3, 'BK-YE', 'o2f', 4, 'ecmA', 'A47', 'Oxygen reading before the catalyst.');
w(3, 'GN-YE', 'o2r', 1, 's61', '', 'Battery feed to the sensor heater.'); w(3, 'BN-RD', 'o2r', 2, 'ecmA', 'A49', 'Switches the sensor heater.'); w(3, 'BN-BU', 'o2r', 3, 'ecmA', 'A11', 'Oxygen reading after the catalyst.'); w(3, 'WH-RD', 'o2r', 4, 'ecmA', 'A68', 'Oxygen reading after the catalyst.');
w(3, 'GN-WH', 'pcv', 1, 's54', '', 'Feed to the small heater that stops the crankcase breather icing up.'); w(3, 'BK-WH', 'pcv', 2, 'g88', '', 'Earth for the breather heater.');
[['BU-RD', 45, 1, 'Links the engine computer to a joint in the engine bay loom.'], ['GN-WH', 41, 8, 'Between the engine computer and the central electronic module.'], ['GN-YE', 30, 37, 'Ignition-on signal from the central electronic module.'], ['GY', 26, 28, 'Signal from the accelerator pedal.'],
  ['GN-BU', 17, 31, 'Joins the engine computer to the body loom.'], ['WH-BK', 20, 24, 'Between the engine computer and the fuel system at the back of the car.'], ['BN-WH', 33, 25, 'Between the engine computer and the fuel system at the back of the car.'], ['WH-VT', 23, 26, 'Between the engine computer and the fuel system at the back of the car.'], ['YE-VT', 46, 27, 'Between the engine computer and the fuel system at the back of the car.'],
].forEach(([c, p, q, t]) => w(4, c, 'ecmB', 'B' + p, 'x90e', q, t));
w(4, 'WH-RD', 'alt', '', 'ecmA', 'A88', 'Data wire between the computer and the alternator.', { note: 'The diagram shows this wire on the same data line. The alternator end is worked out from the loom drawing.' });
[['BK-BU', 'B16', 21, 'Switches on the main relay when you turn the key.'], ['RD', 'B54', 23, 'Permanent battery feed, so the computer keeps its memory with the ignition off. From fuse F23.']].forEach(([c, p, q, t]) => w(5, c, 'ecmB', p, 'x90e', q, t));
for (const p of [1, 2, 3]) w(5, 'BK-YE', 'ecmB', 'B' + p, 's53', '', 'Earth for the engine computer.');
w(5, 'BK', 's53', '', 'g52', '', 'Main earth for the engine computer, bolted to the body.', PWR);
for (const p of [4, 6]) w(5, 'GN-BU', 'ecmB', 'B' + p, 's65', '', 'Main feed to the engine computer.');
w(5, 'GN-BU', 's65', '', 'x90e', 41, 'Main feed to the engine computer, from fuse F36.', PWR);
w(5, 'GN-YE', 's61', '', 'x90e', 40, 'Feed for the oxygen sensor heaters, from fuse F33.', PWR); w(5, 'GN-BU', 's54', '', 'x90e', 14, 'Feed for the sensors and valves, from fuse F35.', PWR);
w(5, 'RD', 'altB', '', 'startB', '', 'Thick charging cable. Carries everything the alternator makes.', { ...BIG, note: 'Drawn from the two ring terminals on the loom drawing. Its exact route is a judgement.' });
w(5, null, 'startS', '', 'x90e', 11, 'Thin wire that tells the starter to turn.', PWR);
// body side of the 41-way connector and the rest of the engine bay loom
[['GN-BU', 12, 'F34', 'Feed for the ignition coils.'], ['GN-BU', 14, 'F35', 'Feed for the sensors and valves.'], ['GN-YE', 39, 'F32', 'Feed for the injectors.'], ['GN-YE', 40, 'F33', 'Feed for the oxygen sensor heaters.'], ['GN-BU', 41, 'F36', 'Main feed to the engine computer.'], ['RD', 23, 'F23', 'Permanent feed to the engine computer.'], ['BK-BU', 21, 'main relay', 'Switches on the main relay.']].forEach(([c, p, f, t]) => w(5, c, 'x90b', p, 'fuse', f, t, PWR));
w(5, null, 'x90b', 11, 'fuse', 'starter relay', 'Starter signal from its relay.', PWR);
[['BU-RD', 1, 'Runs to a joint in the engine bay loom.'], ['GN-WH', 8, 'To the central electronic module, pin E40.'], ['GN-YE', 37, 'To the central electronic module, pin E10.'], ['GY', 28, 'To the accelerator pedal, pin 5.'], ['GN-BU', 31, 'Joins the engine computer to the body loom.'], ['WH-BK', 24, 'Towards the fuel system at the back.'], ['BK-WH', 25, 'Towards the fuel system at the back.'], ['WH-VT', 26, 'Towards the fuel system at the back.'], ['YE-VT', 27, 'Towards the fuel system at the back.']].forEach(([c, p, t]) => w(4, c, 'x90b', p, 'cabin', '', t));
w(6, null, 'fan', '', 'fuse', 'F1', 'Thick feed for the cooling fan, through its own 50 amp fuse.', { r: 0.0019 }); w(6, 'BK', 'fan', 2, 'fuse', 'earth', 'Fan earth.', { r: 0.0019 });
for (const s of ['L', 'R']) {
  const side = s === 'L' ? 'left' : 'right';
  for (const n of ['Dipped beam', 'Main beam', 'Side light', 'Indicator', 'Beam height']) w(6, null, 'lamp' + s, '', n === 'Main beam' ? 'fuse' : 'cabin', '', `${n}, ${side} headlamp.`);
  w(6, 'BK', 'lamp' + s, 4, 'fuse', 'earth', `Earth for the ${side} headlamp.`); w(6, 'BK', 'lamp' + s, 9, 'fuse', 'earth', `Earth for the ${side} headlamp.`);
  w(6, null, 'horn' + s, 1, 'fuse', 'F20', `Feed to the ${side} horn, through a 15 amp fuse.`); w(6, 'BK', 'horn' + s, 2, 'fuse', 'earth', `Earth for the ${side} horn.`);
}
export const WIRES = W;

// ---------------------------------------------------------------- geometry helpers
// tube around a list of points, radius constant, with a rotation-minimising frame that can start from a given normal
function frames(P) {
  const n = P.length, T = P.map((p, i) => P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize()), Nn = [];
  let a = Math.abs(T[0].y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0); a = a.addScaledVector(T[0], -a.dot(T[0])).normalize(); Nn.push(a);
  for (let i = 1; i < n; i++) { const q = Nn[i - 1].clone(); q.addScaledVector(T[i], -q.dot(T[i])); Nn.push(q.lengthSq() > 1e-8 ? q.normalize() : Nn[i - 1].clone()); }
  return { T, N: Nn, B: T.map((t, i) => t.clone().cross(Nn[i])) };
}
function tubeGeo(P, r, seg, uvf) {
  const { N: A, B: C } = frames(P), pos = [], nor = [], uv = [], idx = []; let L = 0;
  for (let i = 0; i < P.length; i++) {
    if (i) L += P[i].distanceTo(P[i - 1]);
    const rr = typeof r === 'function' ? r(i, L) : r;
    for (let j = 0; j <= seg; j++) {
      const t = (j / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), nx = A[i].x * c + C[i].x * s, ny = A[i].y * c + C[i].y * s, nz = A[i].z * c + C[i].z * s;
      pos.push(P[i].x + nx * rr, P[i].y + ny * rr, P[i].z + nz * rr); nor.push(nx, ny, nz); uv.push(...uvf(j / seg, L));
      if (i && j) { const k = seg + 1, q = i * k + j; idx.push(q - k - 1, q - k, q - 1, q - 1, q - k, q); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
const seat = (parent, p, d, off) => { const g = new THREE.Group(); g.position.copy(p).sub(off); g.quaternion.setFromUnitVectors(V(0, 1, 0), d); parent.add(g); return g; };

let MAT = null, CODES = null;
function materials() {
  if (MAT) return MAT;
  CODES = [...new Set(W.map((x) => x.c || '?'))];
  const n = CODES.length, tex = canvasTex(64, n * 8, (g) => CODES.forEach((c, i) => {
    const [a, b] = c === '?' ? ['BK', null] : c.split('-'), y = i * 8;
    g.fillStyle = COLOURS[a][1]; g.fillRect(0, y, 64, 8); if (b) { g.fillStyle = COLOURS[b][1]; g.fillRect(0, y, 20, 8); }
  }));
  tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  const conduit = canvasTex(8, 32, (g) => { const q = g.createLinearGradient(0, 0, 0, 32); for (const [t, c] of [[0, '#050506'], [0.28, '#151517'], [0.5, '#2a2b2e'], [0.72, '#151517'], [1, '#050506']]) q.addColorStop(t, c); g.fillStyle = q; g.fillRect(0, 0, 8, 32); });
  conduit.wrapS = conduit.wrapT = THREE.RepeatWrapping; conduit.anisotropy = 4;
  MAT = {
    wire: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0 }),
    corr: new THREE.MeshStandardMaterial({ map: conduit, roughness: 0.62, metalness: 0 }),
    tape: new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.86, metalness: 0 }),
    glow: new THREE.MeshBasicMaterial({ color: 0x6fe3ff, transparent: true, opacity: 0.42, depthTest: false, depthWrite: false }),
  };
  return MAT;
}
const wireV = (c) => 1 - (CODES.indexOf(c || '?') + 0.5) / CODES.length;

// ---------------------------------------------------------------- a loom: smooth branch curves, bundle thickness, wire routes
class Loom {
  constructor(nodes, edges, group, off) {
    this.group = group; this.off = off; this.nodes = nodes; this.adj = new Map(); this.edges = [];
    const pos = (n) => (nodes[n] ? v3(nodes[n]) : D[n].p.clone());
    const parent = new Map(), first = new Map();
    for (const [a, b, c] of edges) {
      const e = { a, b, i: this.edges.length, ctrl: c.map(v3), A: pos(a), B: pos(b), wires: [] };
      if (D[b] && !D[b].splice) e.ctrl.push(e.B.clone().addScaledVector(D[b].d, 0.016)); if (D[a] && !D[a].splice) e.ctrl.unshift(e.A.clone().addScaledVector(D[a].d, 0.016));
      this.edges.push(e); for (const [x, y] of [[a, b], [b, a]]) { if (!this.adj.has(x)) this.adj.set(x, []); this.adj.get(x).push([y, e]); }
      if (!parent.has(b)) parent.set(b, e); if (!first.has(a)) first.set(a, e);
    }
    for (const e of this.edges) {
      const inn = parent.get(e.a), out = first.get(e.b), pts = [];
      const p0 = inn ? inn.ctrl.at(-1) || inn.A : D[e.a] ? e.A.clone().addScaledVector(D[e.a].d, -0.01) : e.A.clone().multiplyScalar(2).sub(e.ctrl[0] || e.B);
      const p1 = out && parent.get(e.b) === e ? out.ctrl[0] || out.B : D[e.b] ? e.B.clone().addScaledVector(D[e.b].d, -0.01) : e.B.clone().multiplyScalar(2).sub(e.ctrl.at(-1) || e.A);
      pts.push(p0, e.A, ...e.ctrl, e.B, p1);
      const cv = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), m = pts.length - 1, raw = [];
      for (let k = 0; k <= (m - 2) * 24; k++) raw.push(cv.getPoint((1 + k / 24) / m));
      let L = 0; const s = [0]; for (let k = 1; k < raw.length; k++) s.push((L += raw[k].distanceTo(raw[k - 1])));
      e.len = L; e.at = (d) => { let k = 1; while (k < s.length - 1 && s[k] < d) k++; return raw[k - 1].clone().lerp(raw[k], Math.min(1, Math.max(0, (d - s[k - 1]) / (s[k] - s[k - 1] || 1)))); };
      const n = Math.max(4, Math.round(L / 0.009)); e.P = Array.from({ length: n + 1 }, (_, k) => e.at((L * k) / n)); e.F = frames(e.P);
    }
  }
  has(x) { const n = D[x]?.splice ? D[x].node : x; return this.adj.has(n); }
  route(a, b) {
    const s = D[a].splice ? D[a].node : a, t = D[b].splice ? D[b].node : b, prev = new Map([[s, null]]), q = [s];
    while (q.length) { const n = q.shift(); if (n === t) break; for (const [m, e] of this.adj.get(n) || []) if (!prev.has(m)) { prev.set(m, [n, e]); q.push(m); } }
    if (!prev.has(t)) throw Error(`no route ${a} to ${b}`);
    const out = []; for (let n = t; prev.get(n); n = prev.get(n)[0]) out.unshift({ e: prev.get(n)[1], fwd: prev.get(n)[1].a === prev.get(n)[0] });
    return out;
  }
  add(wire) { wire.loom = this; wire.path = this.route(wire.a, wire.b); for (const s of wire.path) { s.slot = s.e.wires.length; s.e.wires.push(wire); } }
  finish() {
    for (const e of this.edges) {
      let area = 0; e.wires.sort((x, y) => y.r - x.r); e.wires.forEach((x) => { area += x.r * x.r; });
      e.rb = Math.max(0.0011, Math.sqrt(area / 0.72)); // bundle radius at 72% packing
      e.off = e.wires.map((x, k) => { const R = e.wires.length < 2 ? 0 : (e.rb - x.r) * Math.sqrt((k + 0.4) / e.wires.length), a = k * 2.39996; return [R, a]; });
      e.idx = new Map(e.wires.map((x, k) => [x, k]));
      e.rs = e.rb + (e.rb > 0.0036 ? 0.0011 : 0.0005);
    }
  }
  // points of one wire in loom space, ends fanned out to its pin
  points(x) {
    const out = [], n = x.path.length;
    x.path.forEach(({ e, fwd }, j) => {
      const [R, a0] = e.off[e.idx.get(x)], m = e.P.length - 1, one = [];
      for (let k = 0; k <= m; k++) {
        const d = (e.len * k) / m, a = a0 + d * 9; // gentle twist
        const near = Math.min(d, e.len - d);
        const first = (fwd ? k : m - k) === 0 && j === 0, last = (fwd ? k : m - k) === m && j === n - 1;
        if (near < 0.0065 && !first && !last && e.len > 0.02) continue;
        one.push(e.P[k].clone().addScaledVector(e.F.N[k], Math.cos(a) * R).addScaledVector(e.F.B[k], Math.sin(a) * R));
      }
      if (!fwd) one.reverse(); out.push(...one);
    });
    for (const [end, id, pin] of [[0, x.a, x.ap], [out.length - 1, x.b, x.bp]]) { const d = D[id]; if (!d.splice && !d.lug) out[end] = pinAt(d, pin, x); else if (d.lug) out[end] = d.p.clone(); }
    return out;
  }
}
// where a wire enters the back of its plug
function pinAt(d, pin, x) {
  if (!d.pins) d.pins = [];
  let k = d.pins.indexOf(x); if (k < 0) { k = d.pins.length; d.pins.push(x); }
  const big = d.ways > 8, cols = big ? (d.ways > 50 ? 10 : 7) : Math.ceil(d.ways / (d.ways > 3 ? 2 : 1)), row = Math.floor(k / cols), rows = big ? (d.ways > 50 ? 6 : 6) : d.ways > 3 ? 2 : 1;
  const sx = 0.0026 * ((k % cols) - (cols - 1) / 2), sz = 0.0028 * (row - (rows - 1) / 2);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.d); return d.p.clone().add(V(sx, 0, sz).applyQuaternion(q));
}
const smoothPts = (P, step) => { const c = new THREE.CatmullRomCurve3(P, false, 'centripetal'); c.arcLengthDivisions = P.length * 6; return c.getSpacedPoints(Math.max(3, Math.round(c.getLength() / step))); };

// plug body, latch, locking tab and wire seal; or a ring terminal
function connector(g, d, off) {
  if (d.fixed) return;
  if (d.lug) {
    const q = seat(g, d.p, d.up ? V(0, 1, 0) : d.d, off);
    if (d.up) { cyl(q, M.zinc, 0.0075, 0.0075, 0.0016, 'y', 0, -0.0016, 0, 16); bolt(q, M.steel, 0.0036, 0.005, 'y', 0, 0.0015, 0); }
    else { cyl(q, M.zinc, 0.0072, 0.0072, 0.002, 'y', 0, -0.004, 0, 16); cyl(q, M.steel, 0.0048, 0.0048, 0.004, 'y', 0, -0.001, 0, 6); cyl(q, M.rubber, 0.0052, 0.0062, 0.010, 'y', 0, 0.004, 0, 12); }
    return;
  }
  const L = d.len || 0.018, q = seat(g, d.p, d.d, off), a = d.w || 0.016, h = d.h || 0.013;
  rbox(q, M.plastic, a, L * 0.72, h, 0.0016, 0, -L * 0.36, 0); rbox(q, M.plasticGrey, a * 1.12, L * 0.16, h * 1.1, 0.001, 0, -L * 0.66, 0);
  box(q, M.plastic, a * 0.42, L * 0.62, 0.0018, 0, -L * 0.42, h / 2 + 0.0014); box(q, d.ways > 3 ? M.red : M.plasticGrey, a * 0.36, 0.0026, 0.0026, 0, -L * 0.12, h / 2 + 0.0024);
  rbox(q, M.rubber, a * 0.84, 0.003, h * 0.8, 0.0008, 0, 0.0004, 0);
  if (L > 0.03) for (let i = 0; i < 4; i++) box(q, M.plastic, a * 1.02, 0.0016, h * 1.02, 0, -L * (0.28 + i * 0.1), 0);
}

let looms = null;
export function buildWiring(ctx, PT) {
  const mat = materials(), { root } = ctx;
  const eng = part('eng_loom', 'Engine wiring loom', 'electrical',
    'Every wire between the engine and its computer, in black sleeving. One branch runs between the camshafts to the coils, one follows the fuel rail to the injectors, one crosses the front of the block, and one ends in the sensors at the back. A 41-way plug by the battery joins it to the rest of the car. Open Wiring in the Flow tab to take the sleeving off.', PT,
    { explode: V(0, 0.46, 0), specs: { Wires: String(W.length), Computer: 'Two plugs on the engine computer', Source: 'Volvo wiring diagram, 2006 edition' } });
  const har = part('el_harness', 'Engine bay wiring harness', 'electrical',
    'The body side of the wiring. It leaves the fuse box in black corrugated sleeving and splits for the headlamps, horns and fan at the front, the engine loom plug by the battery, and the cabin through a rubber seal in the bulkhead.', root,
    { explode: V(0.1, 0.3, -0.3) });
  looms = [new Loom(N, ENGINE, eng, PTP), new Loom(B, BODY, har, V(0, 0, 0))];
  for (const x of W) (looms[0].has(x.a) && looms[0].has(x.b) ? looms[0] : looms[1]).add(x);
  eng.userData.specs.Wires = String(looms[0].edges.length && W.filter((x) => x.loom === looms[0]).length);
  har.userData.specs = { Wires: String(W.filter((x) => x.loom === looms[1]).length) };

  for (const lm of looms) {
    lm.finish(); const { group: g, off } = lm, sh = (P) => P.map((p) => p.clone().sub(off)), geos = { corr: [], tape: [], wire: [] };
    const degree = new Map(); for (const e of lm.edges) for (const n of [e.a, e.b]) degree.set(n, Math.max(degree.get(n) || 0, e.wires.length ? e.rs : 0));
    for (const e of lm.edges) {
      if (!e.wires.length) continue;
      const end = D[e.b] && !D[e.b].splice ? e.b : null, start = D[e.a] && !D[e.a].splice ? e.a : null;
      const cutB = end ? Math.min(D[end].fixed ? 0.006 : D[end].lug ? 0.012 : 0.013, e.len * 0.45) : 0, cutA = start ? 0.006 : 0;
      const n = Math.max(3, Math.round((e.len - cutA - cutB) / (e.rs > 0.005 ? 0.012 : 0.009))), P = Array.from({ length: n + 1 }, (_, k) => e.at(cutA + ((e.len - cutA - cutB) * k) / n));
      const corr = e.rs > 0.0042; geos[corr ? 'corr' : 'tape'].push(tubeGeo(sh(P), e.rs, e.rs > 0.0055 ? 10 : 7, (u, l) => [u, l / 0.0052]));
      // tape wrapped round the end of the sleeve
      if (end || start) { const Q = end ? [e.at(e.len - cutB - 0.010), e.at(e.len - cutB - 0.005), e.at(e.len - cutB + 0.0006)] : [e.at(cutA), e.at(cutA + 0.005), e.at(cutA + 0.010)]; geos.tape.push(tubeGeo(sh(Q), e.rs + 0.0005, 8, () => [0, 0])); }
      // clips along the longer sleeved runs
      if (corr) for (let s = 0.07; s < e.len - 0.05; s += 0.16) { const p = e.at(s), t = e.at(s + 0.004).sub(e.at(s - 0.004)).normalize(), c = seat(g, p, t, off); ring(c, M.plastic, e.rs, e.rs + 0.0016, 0.0045, 'y', 0, 0, 0, 12); box(c, M.plastic, 0.006, 0.0055, 0.0045, 0, 0, e.rs + 0.002); }
    }
    for (const [n, r] of degree) if (lm.nodes[n] && r) { // taped joint where branches leave
      const s = new THREE.SphereGeometry(r + 0.0009, 12, 9); s.applyMatrix4(new THREE.Matrix4().setPosition(v3(lm.nodes[n]).sub(off))); geos.tape.push(s);
    }
    // bare wire ends between the sleeve and each plug, in their real colours
    for (const e of lm.edges) for (const [id, atB] of [[e.a, false], [e.b, true]]) {
      const d = D[id]; if (!d || d.splice || d.fixed || !e.wires.length) continue;
      for (const x of e.wires) {
        const pin = d.lug ? d.p.clone() : pinAt(d, 0, x), [R, a0] = e.off[e.idx.get(x)], s = atB ? e.len - 0.0165 : 0.0165, p = e.at(s), k = Math.round((s / e.len) * (e.P.length - 1));
        p.addScaledVector(e.F.N[k], Math.cos(a0) * R).addScaledVector(e.F.B[k], Math.sin(a0) * R);
        const mid = pin.clone().addScaledVector(d.d, 0.008).lerp(p, 0.22);
        geos.wire.push(tubeGeo(sh(smoothPts([p, mid, pin], 0.004)), x.r, 5, (u) => [u, wireV(x.c)]));
      }
    }
    lm.sleeve = [];
    for (const k of ['corr', 'tape', 'wire']) {
      if (!geos[k].length) continue;
      const m = new THREE.Mesh(mergeGeometries(geos[k].map((q) => { const z = q.index ? q.toNonIndexed() : q; return z; }), false), mat[k]); m.userData.keep = true; g.add(m); lm.sleeve.push(m);
    }
    const done = new Set(); for (const e of lm.edges) for (const id of [e.a, e.b]) if (D[id] && !D[id].splice && !done.has(id) && e.wires.length) { done.add(id); connector(g, D[id], off); }
  }
  extras(eng, har);
}

// parts that only exist because of the wiring: the 41-way connector, the vapour valve, pressure sensors and sensor leads
function extras(eng, har) {
  const o = PTP, e = (p) => v3(p).sub(o);
  // 41-way connector on its bracket: engine half, lever, body half
  const g = seat(eng, V(1.366, 0.690, -0.415), V(1, 0, 0), o);
  rbox(g, M.plastic, 0.034, 0.030, 0.040, 0.003, 0, -0.015, 0); box(g, M.plasticGrey, 0.037, 0.006, 0.030, 0, -0.026, 0);
  for (const s of [1, -1]) box(g, M.plasticGrey, 0.028, 0.005, 0.0022, 0, -0.012, s * 0.0213);
  const h = seat(har, V(1.302, 0.690, -0.415), V(-1, 0, 0), V(0, 0, 0));
  rbox(h, M.plastic, 0.031, 0.034, 0.037, 0.003, 0, -0.017, 0); for (let i = 0; i < 3; i++) box(h, M.plastic, 0.0325, 0.0018, 0.0385, 0, -0.008 - i * 0.007, 0);
  // rubber seal in the bulkhead
  const b = seat(har, V(0.97, 0.745, -0.48), V(1, 0.1, 0).normalize(), V(0, 0, 0)), r = looms[1].edges.find((q) => q.b === 'cabin').rs;
  cyl(b, M.rubber, r + 0.0008, r + 0.0045, 0.024, 'y', 0, 0.016, 0, 20); cyl(b, M.rubber, r + 0.008, r + 0.008, 0.008, 'y', 0, 0, 0, 20);
  // fuel pressure sensor on the end of the rail
  { const q = seat(eng, D.rail.p, D.rail.d, o); cyl(q, M.steel, 0.0072, 0.0072, 0.010, 'y', 0, -0.025, 0, 6); cyl(q, M.plastic, 0.0085, 0.0085, 0.008, 'y', 0, -0.0165, 0, 16); }
  // inlet pressure sensor on the manifold neck
  { const q = seat(eng, D.map.p, D.map.d, o); rbox(q, M.plastic, 0.024, 0.020, 0.018, 0.002, 0, -0.026, 0); box(q, M.plastic, 0.040, 0.004, 0.012, 0, -0.034, 0); for (const k of [1, -1]) bolt(q, M.steel, 0.0026, 0.004, 'y', k * 0.016, -0.031, 0); cyl(q, M.plastic, 0.0070, 0.0070, 0.022, 'y', 0, -0.044, 0, 14); }
  // oil pressure switch on the front of the block
  { const q = seat(eng, D.oilp.p, D.oilp.d, o); cyl(q, M.brass, 0.0095, 0.0095, 0.009, 'y', 0, -0.025, 0, 6); cyl(q, M.steel, 0.0065, 0.0065, 0.010, 'y', 0, -0.031, 0, 14); }
  { const q = seat(eng, D.pcv.p, D.pcv.d, o); rbox(q, M.plastic, 0.012, 0.014, 0.012, 0.002, 0, -0.022, 0); }
  // petrol vapour valve with its two hoses
  { const q = seat(eng, D.evap.p, D.evap.d, o); cyl(q, M.plastic, 0.0145, 0.0145, 0.034, 'y', 0, -0.034, 0, 20); cyl(q, M.plasticGrey, 0.0155, 0.0155, 0.006, 'y', 0, -0.030, 0, 20); }
  const tube = (P, rad, m, seg = 9) => { const x = new THREE.Mesh(tubeGeo(smoothPts(P.map(e), 0.012), rad, seg, (u, l) => [u, l * 40]), m); eng.add(x); };
  tube([[1.192, 0.735, -0.212], [1.196, 0.748, -0.198], [1.222, 0.778, -0.194], [1.254, 0.796, -0.190], [1.272, 0.806, -0.186]], 0.0058, M.hose);
  tube([[1.180, 0.726, -0.228], [1.145, 0.715, -0.232], [1.085, 0.690, -0.236], [1.030, 0.600, -0.238], [1.020, 0.480, -0.238], [1.020, 0.330, -0.238]], 0.0058, M.hose);
  // oxygen sensor leads from the exhaust up to their plugs
  tube([[1.175, 0.500, 0.206], [1.170, 0.498, 0.236], [1.140, 0.488, 0.262], [1.096, 0.520, 0.240], [1.086, 0.620, 0.120], [1.094, 0.700, -0.060], [1.150, 0.735, -0.138], [1.205, 0.748, -0.150], [1.232, 0.750, -0.159]], 0.0030, M.wire, 6);
  tube([[1.175, 0.310, 0.222], [1.168, 0.312, 0.250], [1.130, 0.340, 0.262], [1.090, 0.420, 0.200], [1.080, 0.580, 0.040], [1.090, 0.672, -0.080], [1.150, 0.700, -0.146], [1.205, 0.725, -0.148], [1.232, 0.727, -0.159]], 0.0030, M.wire, 6);
}

// ---------------------------------------------------------------- wiring mode: sleeving off, every wire on its own and tappable
export function makeWiringView({ onChange }) {
  let built = false; const meshes = [], coarse = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 720;
  function build() {
    built = true; const step = coarse ? 0.012 : 0.006, seg = coarse ? 5 : 8, mat = materials();
    for (const lm of looms) for (let gi = 0; gi < GROUPS.length; gi++) {
      const list = W.filter((x) => x.loom === lm && x.g === gi); if (!list.length) continue;
      const geos = [], faces = []; let n = 0;
      for (const x of list) { const q = tubeGeo(smoothPts(lm.points(x), step).map((p) => p.sub(lm.off)), x.r, seg, (u) => [u, wireV(x.c)]); geos.push(q); n += q.index.count / 3; faces.push([n, x]); }
      const m = new THREE.Mesh(mergeGeometries(geos, false), mat.wire); m.userData = { keep: true, wires: faces, gi }; m.visible = false; lm.group.add(m); meshes.push(m);
    }
    // splices as small crimps
    for (const d of Object.values(D)) if (d.splice) for (const lm of looms) if (lm.nodes[d.node]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0026, 0.012, 10), M.brass); m.position.copy(v3(lm.nodes[d.node])).sub(lm.off).add(V(0, lm.adj.get(d.node)[0][1].rb + 0.0006, 0)); m.rotation.x = Math.PI / 2; m.userData = { keep: true, gi: -1 }; m.visible = false; lm.group.add(m); meshes.push(m); }
  }
  let current = null, glow = null;
  function show(mode) { // null puts the sleeving back
    const on = mode !== null && mode !== undefined; if (on && !built) build();
    current = on ? mode : null; clear();
    for (const lm of looms) for (const m of lm.sleeve) m.visible = !on;
    for (const m of meshes) m.visible = on && (mode === 0 || m.userData.gi === mode - 1 || (m.userData.gi === -1 && mode === 0));
    onChange?.();
  }
  const dim = (on) => { const m = materials().wire; if (m.transparent !== on) { m.transparent = on; m.needsUpdate = true; } m.opacity = on ? 0.16 : 1; m.depthWrite = !on; };
  function clear() { dim(false); if (glow) { glow.parent?.remove(glow); glow.traverse((o) => o.geometry?.dispose()); glow = null; } }
  const at = (mesh, face) => mesh.userData.wires?.find(([n]) => face < n)?.[1] || null;
  // a stand-in "part" for the info card, with the wire drawn thicker on top of everything
  function wirePart(x) {
    clear(); dim(true); const lm = x.loom, P = smoothPts(lm.points(x), 0.008).map((p) => p.sub(lm.off)), mat = materials();
    glow = new THREE.Group(); const a = new THREE.Mesh(tubeGeo(P, x.r + 0.0056, 8, () => [0, 0]), mat.glow), b = new THREE.Mesh(tubeGeo(P, x.r + 0.0022, 8, (u) => [u, wireV(x.c)]), wireTop());
    a.renderOrder = 24; b.renderOrder = 25; for (const m of [a, b]) { m.raycast = () => {}; m.userData.keep = true; } glow.add(a, b); lm.group.add(glow);
    const end = (id, pin) => D[id].name + (pin !== '' && pin !== undefined ? (typeof pin === 'number' ? ', pin ' + pin : /^[AB]\d/.test(pin) ? ', pin ' + pin.slice(1) : ', ' + pin) : '');
    const specs = { Colour: colourName(x.c), From: end(x.a, x.ap), To: end(x.b, x.bp) }; if (!x.ok) specs.Note = 'I have not found this wire’s colour on a diagram, so it is drawn black.'; if (x.note) specs.Note = x.note;
    glow.userData = { part: true, id: 'wire', wire: x, name: D[x.a].name.replace(/^41-way engine loom connector$/, 'Loom connector') + ' wire', sys: 'electrical', desc: x.what, specs };
    return glow;
  }
  let top = null; const wireTop = () => (top ||= Object.assign(materials().wire.clone(), { depthTest: false, transparent: true, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.35, emissiveMap: materials().wire.map }));
  const label = (x) => { const [p, q] = D[x.a].splice ? [x.a, x.b] : [x.a, x.b], n = (i) => (i.startsWith('x90') ? 'Loom connector' : i.startsWith('ecm') ? 'Engine computer' : D[i].name); return n(p) + ' to ' + n(q).replace(/^[A-Z](?![A-Z0-9])/, (c) => c.toLowerCase()); };
  const css = (c) => { if (!c) return COLOURS.BK[1]; const [a, b] = c.split('-'); return b ? `linear-gradient(135deg,${COLOURS[a][1]} 0 38%,${COLOURS[b][1]} 38% 62%,${COLOURS[a][1]} 62%)` : COLOURS[a][1]; };
  const list = (mode) => W.filter((x) => !mode || x.g === mode - 1).map((x) => ({ wire: x, label: label(x), colour: colourName(x.c), css: css(x.c) }));
  return { show, at, wirePart, label, list, clear, get mode() { return current; }, meshes, looms: () => looms };
}
// every branch as sampled points, for the clearance check in the test tools
export const loomEdges = () => looms.map((lm) => ({ id: lm.group.userData.id, edges: lm.edges.filter((e) => e.wires.length).map((e) => ({ a: e.a, b: e.b, r: e.rs, n: e.wires.length, P: e.P.map((p) => p.toArray()) })) }));
