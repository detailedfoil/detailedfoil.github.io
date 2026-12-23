// Flow view: the car turns to glass and one system at a time is drawn moving through it.
// Paths are in car coordinates (metres) and follow the modelled hoses, pipes and shafts.
// They show direction and order. They are not a measured pipe routing.
import { THREE, V, PARTS, clamp, canvasTex } from './core.js';
import { E } from './engine.js';

const CZ = E.CYLZ.map((z) => z + E.PT_POS[2]); // cylinder centres 1 to 5, across the car
const both = (f) => [1, -1].map(f);

// colour pairs run from the start of a pipe to its end
const AIR = 0x59c8ff, HOT = 0xff5a36, WARM = 0xffa24a, COLD = 0x3f9bff, GREY = 0xaab4be, OIL = 0xffb42e, FUEL = 0x8fe04a, FLUID = 0xff4d5e, AMP = 0xffe14d, FORCE = 0xb78bff;

export const FLOWS = {
  air: {
    name: 'Air and exhaust', color: '#59c8ff',
    text: 'The engine is an air pump. Blue is fresh air on its way in, orange is burnt gas on its way out. Each cylinder only draws or pushes during its own stroke, so watch them take turns.',
    parts: /^(int_|exh_|eng_(head|block|camcover)$)/,
    view: { pos: [4.0, 2.0, 3.1], target: [.35, .5, 0], fit: 1.5, phoneFit: 1.28 },
    run: { gear: 'N', timeScale: .06, rpm: 1500 },
    pipes: [
      { pts: [[1.96, .755, .21], [1.88, .755, .20], [1.80, .73, .17], [1.74, .65, .09]], r: .034, c: [AIR, AIR] },
      { pts: [[1.74, .65, .09], [1.735, .62, -.08], [1.73, .64, -.22], [1.66, .71, -.26], [1.56, .745, -.255]], r: .034, c: [AIR, AIR] },
      { pts: [[1.56, .745, -.255], [1.44, .78, -.25], [1.33, .82, -.17], [1.29, .83, 0], [1.29, .83, .34]], r: .032, c: [AIR, AIR] },
      ...CZ.map((z, i) => ({ pts: [[1.29, .835, z], [1.40, .86, z], [1.52, .82, z], [1.61, .72, z], [1.54, .67, z], [1.42, .635, z]], r: .015, c: [AIR, AIR], cyl: i, stroke: 'Intake' })),
      ...CZ.map((z, i) => ({ pts: [[1.38, .635, z], [1.27, .665, z], [1.19, .625, z * .8 - .010], [1.20, .57, z * .2 + .030], [1.193, .49, .001]], r: .015, c: [HOT, HOT], cyl: i, stroke: 'Exhaust' })),
      { pts: [[1.193, .49, .001], [1.167, .428, -.018], [1.122, .3915, -.0215], [1.052, .369, -.013], [.952, .314, -.006], [.905, .29, -.004], [.572, .215, 0], [.49, .204, 0], [.02, .20, 0], [-.30, .20, 0]], r: .024, c: [HOT, WARM] },
      { pts: [[-.30, .20, 0], [-1.04, .20, .022], [-1.14, .30, .035], [-1.47, .302, .05], [-1.62, .272, .06], [-1.75, .275, -.1], [-1.80, .275, -.38], [-2.05, .27, -.5], [-2.27, .23, -.54]], r: .024, c: [WARM, GREY] },
    ],
    steps: [
      [[1.93, .82, .21], 'Scoop', 'Cool air comes in behind the grille.'],
      [[1.75, .75, -.25], 'Air box', 'A paper filter takes out the dust.'],
      [[1.54, .80, -.27], 'Throttle', 'Your right foot opens this flap. More air means more power.'],
      [[1.32, .91, .12], 'Inlet manifold', 'Shares the air between five long pipes, one per cylinder.'],
      [[1.14, .62, .28], 'Exhaust manifold', 'Collects the burnt gas from all five.'],
      [[1.10, .38, .12], 'Catalytic converter', 'Turns most of the harmful gas into carbon dioxide, water and nitrogen.'],
      [[-1.75, .40, -.15], 'Rear silencer', 'Quietens it before the tailpipe.'],
    ],
  },
  coolant: {
    name: 'Coolant', color: '#4f9be0',
    text: 'Coolant carries heat away from the cylinders. Red is hot, blue has been through the radiator.',
    parts: /^(cool_(radiator|fan|upperhose|lowerhose|heaterhoses|enginepipes|exptank|exphoses)|eng_(block|head|wpump|thermo)$)/,
    view: { pos: [3.85, 1.95, 2.3], target: [1.42, .58, .02], fit: 1.45, phoneFit: .62 },
    run: { gear: 'N', timeScale: .06, rpm: 1100 },
    modes: ['Warmed up', 'Cold start'],
    modeText: ['The thermostat is open, so the coolant goes the long way round through the radiator.', 'The thermostat is shut. Coolant stays inside the engine and the cabin heater, so it warms up quickly.'],
    pipes: [
      { pts: [[1.52, .46, .36], [1.42, .47, .40], [1.30, .54, .42], [1.32, .54, .34], [1.40, .54, .14], [1.40, .54, -.12]], r: .021, c: [COLD, WARM] },
      { pts: [[1.40, .54, .28], [1.40, .65, .30], [1.41, .69, .12], [1.42, .67, -.10], [1.49, .62, -.07], [1.58, .60, -.07]], r: .021, c: [WARM, HOT] },
      { pts: [[1.58, .60, -.07], [1.668, .561, -.165], [1.728, .53, -.245], [1.79, .514, -.318], [1.85, .56, -.365], [1.90, .60, -.37]], r: .0205, c: [HOT, HOT], mode: 0 },
      ...[.62, .52, .42, .33].map((y) => ({ pts: [[1.90, y, -.37], [1.90, y, -.1], [1.90, y, .14], [1.90, y - .01, .37]], r: .011, c: [HOT, COLD], mode: 0 })),
      { pts: [[1.90, .437, .39], [1.81, .440, .414], [1.755, .462, .399], [1.70, .4745, .376], [1.64, .47, .364], [1.52, .46, .36]], r: .0205, c: [COLD, COLD], mode: 0 },
      { pts: [[1.58, .60, -.07], [1.56, .50, .05], [1.55, .46, .22], [1.52, .46, .36]], r: .012, c: [HOT, WARM], mode: 1 },
      { pts: [[1.41, .69, -.10], [1.35, .702, -.18], [1.334, .706, -.232], [1.20, .708, -.262], [1.066, .692, -.225], [1.03, .692, -.12], [.90, .70, -.04]], r: .012, c: [HOT, HOT] },
      { pts: [[.90, .62, .02], [1.02, .647, -.06], [1.09, .645, -.19], [1.24, .636, -.21], [1.25, .60, 0], [1.25, .56, .30], [1.30, .54, .42]], r: .012, c: [WARM, WARM] },
    ],
    steps: [
      [[1.27, .56, .48], 'Water pump', 'Driven by the timing belt. It pushes coolant round the block.'],
      [[1.42, .76, .16], 'Cylinder head', 'The hottest part, right next to the burning fuel.'],
      [[1.62, .66, -.05], 'Thermostat', 'A wax valve that opens once the engine is hot.'],
      [[1.94, .74, 0], 'Radiator', 'Thin tubes and fins let the passing air take the heat.'],
      [[.88, .77, 0], 'Cabin heater', 'A small radiator behind the dashboard. This is why the heater blows cold until the engine warms up.'],
    ],
  },
  oil: {
    name: 'Engine oil', color: '#ffb42e', soft: .42,
    text: 'Oil is pumped up under pressure, then falls back to the sump on its own.',
    parts: /^eng_(block|bedplate|sump|head|oilpump|oilfilter|oiltrap|oilcooler|crank|cam(in|ex)|camcover)$/,
    view: { pos: [3.25, 1.28, 1.55], target: [1.42, .50, .12], fit: 1.15, phoneFit: .46 },
    run: { gear: 'N', timeScale: .05, rpm: 900 },
    pipes: [
      { pts: [[1.40, .235, .02], [1.38, .27, .10], [1.38, .30, .30], [1.39, .36, .41]], r: .013, c: [OIL, OIL] },
      { pts: [[1.40, .40, .43], [1.48, .42, .40], [1.53, .44, .27], [1.565, .50, .17], [1.565, .61, .165]], r: .012, c: [OIL, OIL] },
      { pts: [[1.57, .52, .14], [1.49, .46, .14], [1.47, .43, .34], [1.47, .43, 0], [1.47, .43, -.13]], r: .011, c: [OIL, OIL] },
      ...E.MAINZ.map((z) => ({ pts: [[1.47, .43, z + .12], [1.43, .42, z + .12], [1.40, .40, z + .12]], r: .007, c: [OIL, OIL] })),
      { pts: [[1.47, .43, .34], [1.47, .56, .37], [1.45, .70, .36]], r: .009, c: [OIL, OIL] },
      ...both((s) => ({ pts: [[1.40 + s * .03, .72, .36], [1.40 + s * .066, .745, .34], [1.40 + s * .066, .745, .1], [1.40 + s * .066, .745, -.12]], r: .009, c: [OIL, OIL] })),
      ...[.25, .03, -.10].map((z) => ({ pts: [[1.33, .70, z], [1.315, .55, z], [1.32, .38, z], [1.36, .27, z]], r: .006, c: [OIL, 0xb87410], drip: true })),
    ],
    steps: [
      [[1.42, .15, .0], 'Sump', 'Holds about 5.8 litres. The pickup sits near the bottom.'],
      [[1.40, .35, .49], 'Oil pump', 'Sits on the end of the crankshaft and turns with it.'],
      [[1.63, .70, .18], 'Filter', 'A paper element in its own housing on the front of the block.'],
      [[1.50, .47, -.17], 'Crank bearings', 'The crank floats on a thin film of oil and barely touches metal.'],
      [[1.45, .80, .02], 'Camshafts', 'The last stop. From here the oil drains back down.'],
    ],
  },
  fuel: {
    name: 'Petrol', color: '#8fe04a',
    text: 'A pump inside the tank sends petrol forward under pressure. Five injectors spray it just above the inlet valves.',
    parts: /^(ch_(tank|neck|fuellines?)|b_(filler|fuel_flap)|int_(rail|feed|canister)|eng_head$)/,
    view: { pos: [2.9, 1.9, 4.3], target: [.1, .45, 0], fit: 1.7, phoneFit: 1.3 },
    run: { gear: 'N', timeScale: .06, rpm: 1000 },
    pipes: [
      { pts: [[-1.62, .84, .80], [-1.55, .74, .72], [-1.35, .55, .62], [-1.05, .42, .45], [-.85, .36, .2]], r: .018, c: [FUEL, FUEL] },
      { pts: [[-.795, .366, .262], [-.72, .372, .228], [-.66, .372, .192], [-.612, .326, .187], [-.54, .252, .187], [.6, .2085, .187], [.735, .272, .187], [.90, .437, .187], [1.0, .52, .08], [1.004, .60, -.02], [1.004, .64, -.20], [1.012, .643, -.265], [1.13, .668, -.318], [1.40, .664, -.318], [1.52, .676, -.235], [1.568, .764, -.143]], r: .009, c: [FUEL, FUEL] },
      { pts: [[1.568, .764, -.143], [1.568, .764, 0], [1.568, .764, .12], [1.568, .764, .31]], r: .010, c: [FUEL, FUEL] },
      ...CZ.map((z, i) => ({ pts: [[1.568, .76, z], [1.55, .72, z], [1.50, .67, z]], r: .007, c: [FUEL, FUEL], cyl: i, stroke: 'Intake' })),
    ],
    steps: [
      [[-1.62, .92, .82], 'Filler', 'Right-hand rear wing on this car.'],
      [[-.85, .46, .05], 'Tank and pump', 'Holds 62 litres, tucked under the back seat.'],
      [[.3, .22, .187], 'Fuel line', 'Runs forward under the floor, clear of the exhaust.'],
      [[1.60, .84, .12], 'Fuel rail', 'Keeps all five injectors fed at the same pressure.'],
      [[1.52, .62, .33], 'Injectors', 'Each one opens for a few thousandths of a second at a time.'],
    ],
  },
  brakes: {
    name: 'Brakes', color: '#ff4d5e',
    text: 'Fluid cannot be squashed, so pressing the pedal pushes the pads straight onto the discs.',
    parts: /^(br_|in_pedal)/,
    view: { pos: [3.7, 2.7, 3.6], target: [0, .3, 0], fit: 1.75, phoneFit: 1.36 },
    modes: ['Footbrake', 'Handbrake'],
    modeText: ['The pedal works all four wheels. The front ones do most of the stopping because the weight shifts forward.', 'The lever pulls two steel cables, and only the back wheels are held.'],
    pipes: [
      { pts: [[.70, .42, .37], [.80, .62, .36], [.95, .74, .345], [1.12, .75, .345]], r: .014, c: [FLUID, FLUID], mode: 0 },
      { pts: [[1.12, .75, .345], [1.16, .68, .36], [1.10, .64, .42], [1.06, .60, .455]], r: .009, c: [FLUID, FLUID], mode: 0 },
      { pts: [[1.08, .60, .47], [1.17, .64, .476], [1.425, .65, .47], [1.42, .686, .574], [1.43, .55, .62], [1.46, .36, .70]], r: .008, c: [FLUID, FLUID], mode: 0 },
      { pts: [[1.06, .60, .44], [.984, .56, .39], [.984, .512, .33], [.984, .512, -.38], [1.08, .60, -.47], [1.18, .64, -.474], [1.42, .686, -.574], [1.43, .55, -.62], [1.46, .36, -.70]], r: .008, c: [FLUID, FLUID], mode: 0 },
      ...both((s) => ({ pts: [[1.04, .60, .43], [.979, .50, .30], [.90, .437, s > 0 ? .205 : .219], [.735, .272, s > 0 ? .205 : .219], [.6, .2085, s > 0 ? .205 : .219], [-.47, .2085, s > 0 ? .205 : .219], [-.60, .30, s * .3], [-.64, .322, s * .588], [-.93, .342, s * .608], [-1.02, .386, s * .592], [-1.36, .38, s * .69]], r: .008, c: [FLUID, FLUID], mode: 0 })),
      ...both((s) => ({ pts: [[-.12, .53, -.06], [-.25, .30, 0], [-.44, .268, s * .021], [-.54, .256, s * .11], [-.585, .23, s * .54], [-.76, .262, s * .606], [-1.0, .324, s * .60], [-1.36, .35, s * .66]], r: .009, c: [AMP, AMP], mode: 1 })),
    ],
    steps: [
      [[.68, .40, .42], 'Pedal', 'The middle one.', 0],
      [[1.10, .93, .345], 'Servo', 'Uses engine vacuum to multiply your push. With the engine off the pedal goes hard.', 0],
      [[1.07, .66, .52], 'ABS unit', 'Pulses the pressure to any wheel that is about to lock.', 0],
      [[1.46, .50, .78], 'Front calipers', '300 mm vented discs.', 0],
      [[-1.42, .53, .76], 'Rear calipers', '280 mm discs.'],
      [[.02, .68, -.06], 'Lever', 'Between the front seats.', 1],
    ],
  },
  power: {
    name: 'Power to the wheels', color: '#b78bff',
    text: 'Follow the turning force from the pistons to the front tyres. The back wheels are only along for the ride.',
    parts: /^(eng_(block|head)$|tr_(case|bell|mount|link))/,
    solid: /^(eng_(crank|flywheel|piston\d|rod\d)|tr_(?!case|bell|mount|link|cable)|wh_f)/,
    view: { pos: [3.7, 1.75, -2.5], target: [1.33, .42, -.02], fit: 1.7, phoneFit: .98 },
    run: { gear: 2, timeScale: .06, rpm: 1100 },
    pipes: [
      { pts: [[1.40, .40, .36], [1.40, .40, .1], [1.40, .40, -.17]], r: .026, c: [FORCE, FORCE] },
      { pts: [[1.40, .40, -.17], [1.40, .40, -.28], [1.40, .40, -.46]], r: .020, c: [FORCE, FORCE] },
      { pts: [[1.40, .40, -.44], [1.37, .34, -.42], [1.31, .31, -.36], [1.27, .30, -.29]], r: .020, c: [FORCE, FORCE] },
      { pts: [[1.27, .30, -.29], [1.275, .302, -.45], [1.32, .3184, -.70]], r: .020, c: [FORCE, FORCE] },
      { pts: [[1.27, .30, -.29], [1.27, .30, .10], [1.275, .302, .34], [1.32, .3184, .70]], r: .020, c: [FORCE, FORCE] },
    ],
    steps: [
      [[1.40, .52, .20], 'Crankshaft', 'Turns the pistons’ up and down into round and round.'],
      [[1.40, .62, -.19], 'Clutch', 'Joins the engine to the gearbox. The left pedal pulls it apart.'],
      [[1.42, .55, -.42], 'Gearbox', 'Low gears trade speed for pulling power.'],
      [[1.26, .22, -.26], 'Differential', 'Lets the outside wheel turn faster in a bend.'],
      [[1.32, .42, .50], 'Driveshafts', 'Jointed at both ends so the wheels can steer and bounce.'],
    ],
  },
  electric: {
    name: 'Electrics', color: '#ffe14d',
    text: 'Everything runs on 12 volts. The battery’s big job is starting the engine, and after that the alternator takes over.',
    parts: /^(el_|eng_(alt|starter|coils|plugs)$|b_(headlamp|taillamp)_)/,
    view: { pos: [4.1, 2.1, 1.7], target: [1.0, .6, -.05], fit: 1.6, phoneFit: .95 },
    modes: ['Running', 'Starting'],
    modeText: ['The alternator, spun by its own belt, powers the car and tops up the battery.', 'Turning the key sends a huge burst of current from the battery to the starter motor.'],
    run: { gear: 'N', timeScale: .06, rpm: 1000 },
    pipes: [
      { pts: [[1.19, .77, -.385], [1.34, .74, -.325], [1.37, .58, -.37], [1.44, .50, -.25], [1.50, .50, -.16]], r: .013, c: [AMP, AMP], mode: 1 },
      { pts: [[1.58, .62, .30], [1.62, .52, .18], [1.60, .46, -.02], [1.50, .50, -.20], [1.38, .57, -.37], [1.34, .74, -.325], [1.19, .78, -.385]], r: .011, c: [AMP, AMP], mode: 0 },
      { pts: [[1.33, .76, -.33], [1.37, .755, -.45], [1.52, .7625, -.486], [1.57, .78, -.57]], r: .010, c: [AMP, AMP], mode: 0 },
      { pts: [[1.60, .76, -.57], [1.70, .74, -.55], [1.76, .66, -.40], [1.78, .64, -.28]], r: .008, c: [AMP, AMP], mode: 0 },
      { pts: [[1.78, .66, -.26], [1.64, .74, -.18], [1.48, .78, -.10], [1.40, .79, .0], [1.40, .79, .30]], r: .008, c: [AMP, AMP], mode: 0 },
      ...both((s) => ({ pts: [[1.62, .74, -.57], [1.74, .66, -.54], ...(s > 0 ? [[1.84, .62, -.40], [1.86, .60, 0], [1.84, .62, .42], [1.86, .66, .60]] : [[1.86, .66, -.60]])], r: .007, c: [AMP, AMP], mode: 0 })),
      { pts: [[1.52, .74, -.59], [1.05, .62, -.60], [.86, .36, -.64], [.6, .285, -.70], [-.8, .285, -.70], [-1.4, .72, -.70], [-1.95, .80, -.66]], r: .007, c: [AMP, AMP], mode: 0 },
    ],
    steps: [
      [[1.19, .88, -.385], 'Battery', 'Beside the left strut tower.'],
      [[1.52, .62, -.14], 'Starter motor', 'Spins the engine until it fires.', 1],
      [[1.64, .72, .35], 'Alternator', 'A small generator turned by the engine.', 0],
      [[1.57, .88, -.57], 'Fuse box', 'Each circuit has its own fuse, so one fault does not take out the lot.', 0],
      [[1.80, .78, -.28], 'Engine computer', 'Reads the sensors and decides on fuel and spark.', 0],
      [[1.40, .88, .12], 'Ignition coils', 'One per cylinder. They turn 12 volts into the spark.', 0],
    ],
  },
  wiring: {
    name: 'Wiring', color: '#ff9f45', wires: 1,
    text: 'The black sleeving comes off so you can see each wire in the engine bay. Tap one to light it up from end to end.',
    parts: /^(el_|eng_(alt|starter|coils|sensors|knock|thermo|cvvtsol)$|int_(rail|throttle|maf)$|exh_o2$)/,
    solid: /^(eng_loom|el_harness|el_batcables|el_ecm)$/, soft: .55,
    view: { pos: [2.62, 1.62, -.72], target: [1.53, .65, -.03], fit: 1.25, phoneFit: .98 },
    modes: ['All', 'Ignition', 'Fuel', 'Air', 'Sensors', 'Computer', 'Power', 'Lights'],
    modeText: ['', 'Each coil has a battery feed, an earth, a trigger wire of its own and one shared wire.', 'All five injectors share one feed. The computer opens each one by earthing its other wire.', 'The throttle needs six wires because it has a motor and position sensors inside.', 'These wires carry tiny signals from the sensors back to the engine computer.', 'These wires link the engine computer to the rest of the car.', 'Feeds from the fuse box, the main earth and the thick alternator cable.', 'The branch along the front panel feeds the headlamps, horns and cooling fan.'],
    pipes: [], steps: [],
  },
};

const VERT = 'varying vec2 vU; varying vec3 vN; varying vec3 vP; void main(){ vU=uv; vec4 p=modelViewMatrix*vec4(position,1.); vP=-p.xyz; vN=normalMatrix*normal; gl_Position=projectionMatrix*p; }';
const FRAG = `uniform vec3 a,b; uniform float t,len,on,drip; varying vec2 vU; varying vec3 vN,vP;
void main(){
  float s=vU.x*len, chev=abs(fract(vU.y*2.)-.5)*.045;
  float p=fract((s+chev)*mix(8.,14.,drip)-t);
  float pulse=smoothstep(0.,.55,p)*(1.-smoothstep(.72,.8,p));
  float rim=pow(1.-abs(dot(normalize(vN),normalize(vP))),2.);
  vec3 c=mix(a,b,vU.x);
  c=mix(c*.55,mix(c,vec3(1.),.38),pulse)+rim*.12*c;
  float ends=smoothstep(0.,.02,vU.x)*smoothstep(1.,.98,vU.x);
  gl_FragColor=vec4(c,(mix(.34,1.,pulse)*on+.1*(1.-on))*mix(.6,1.,ends));
  #include <colorspace_fragment>
}`;

// glass-like ghost: clear face on, bright where a surface turns away, so outlines read and insides stay clean
const ghostMat = (color, edge, face, power) => {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { c: { value: new THREE.Color(color) }, e: { value: edge }, f: { value: face }, q: { value: power } },
    vertexShader: 'varying vec3 vN,vP; void main(){ vec4 p=vec4(position,1.); vec3 n=normal;\n#ifdef USE_INSTANCING\n p=instanceMatrix*p; n=mat3(instanceMatrix)*n;\n#endif\n p=modelViewMatrix*p; vP=-p.xyz; vN=normalMatrix*n; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'uniform vec3 c; uniform float e,f,q; varying vec3 vN,vP; void main(){ float r=pow(1.-abs(dot(normalize(vN),normalize(vP))),q); gl_FragColor=vec4(c*(.75+r*.5),f+e*r);\n#include <colorspace_fragment>\n}' });
  return m;
};
// everything outside the chosen system: the shell and wheels stay as an outline, the rest is left out
const SHELL = /^(b_(?!card|speaker|strut|wiper|rear_wiper|badge|cowl)|wh_)/;

const numberTex = (n, color) => canvasTex(96, 96, (g, w, h) => {
  g.beginPath(); g.arc(w / 2, h / 2, 42, 0, 7); g.fillStyle = '#101d2aee'; g.fill(); g.lineWidth = 6; g.strokeStyle = color; g.stroke();
  g.fillStyle = '#fff'; g.font = '700 50px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, w / 2, h / 2 + 3);
});

export function makeFlow({ root, state, view, modules, onChange }) {
  const built = new Map();
const faint = ghostMat(0x7fa6d6, .34, .012, 2.6), core = ghostMat(0x9db6cf, .30, .02, 2.2);
  let active = null, mode = 0, clock = 0, started = false;
  const saved = {};

  function build(id) {
    if (built.has(id)) return built.get(id);
    const F = FLOWS[id], g = new THREE.Group(); g.visible = false; root.add(g);
    const tint = ghostMat(new THREE.Color(F.color).lerp(new THREE.Color(0xffffff), .35), .62 * (F.soft ?? 1), .05 * (F.soft ?? 1), 1.9);
    const pipes = F.pipes.map((p) => {
      const curve = new THREE.CatmullRomCurve3(p.pts.map((q) => V(...q)), false, 'centripetal');
      const len = curve.getLength();
      const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, toneMapped: false,
        uniforms: { a: { value: new THREE.Color(p.c[0]) }, b: { value: new THREE.Color(p.c[1]) }, t: { value: 0 }, len: { value: len }, on: { value: 1 }, drip: { value: p.drip ? 1 : 0 } } });
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(12, Math.round(len * 46)), p.r, 10, false), mat);
      m.renderOrder = 8; m.raycast = () => {}; g.add(m);
      return { ...p, m, mat };
    });
    const marks = F.steps.map(([pos, , , only], i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: numberTex(i + 1, F.color), depthTest: false, transparent: true, sizeAttenuation: false }));
      s.position.set(...pos); s.scale.setScalar(.042); s.renderOrder = 30; s.raycast = () => {}; g.add(s);
      return { s, only };
    });
    const o = { F, g, tint, pipes, marks }; built.set(id, o); return o;
  }
  function paint(o) {
    for (const [id, p] of PARTS) {
      const solid = o?.F.solid?.test(id), part = o?.F.parts.test(id), context = /^eng_(block|head)$/.test(id), shell = SHELL.test(id);
      for (const stack = [...p.children]; stack.length;) {
        const x = stack.pop();
        if (x.userData.part) continue; // a part inside a part is handled on its own turn
        stack.push(...x.children);
        if (!x.isMesh) continue;
        if (x.userData.preFlow) { x.material = x.userData.preFlow; x.castShadow = x.userData.preShadow; x.visible = x.userData.preVisible; delete x.userData.preFlow; }
        if (o && !solid) {
          x.userData.preFlow = x.material; x.userData.preShadow = x.castShadow; x.userData.preVisible = x.visible;
          x.material = part ? o.tint : shell ? faint : core; x.castShadow = false;
          if (!part && !shell && !context) x.visible = false;
        }
      }
    }
  }
  function applyMode(o) {
    for (const p of o.pipes) p.m.visible = p.mode === undefined || p.mode === mode;
    for (const k of o.marks) k.s.visible = k.only === undefined || k.only === mode;
  }
  function restore() {
    if (!started) return;
    Object.assign(state, saved, { throttle: 0, brake: 0 }); started = false;
  }
  function set(id, m = 0) {
    const o = id ? build(id) : null;
    if (active && active !== o) { active.g.visible = false; if (!o) paint(null); }
    if (o && active !== o) {
      paint(o); restore();
      Object.assign(saved, { running: state.running, gear: state.gear, timeScale: state.timeScale, starting: 0, shift: null }); started = true;
      state.brake = 0;
      if (o.F.run) Object.assign(state, { running: true, starting: 0, rpm: o.F.run.rpm, gear: o.F.run.gear, timeScale: o.F.run.timeScale, shift: null, clutch: 0 });
      else Object.assign(state, { running: false, gear: 'N' });
    }
    if (!o) restore();
    active = o; mode = m; view.flow = id || null;
    if (o) { o.g.visible = true; applyMode(o); }
    onChange?.();
  }
  function update(dt, camera, height, px) {
    if (!active) return;
    // number badges keep one size on screen
    const size = px / height * 2 * Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
    for (const k of active.marks) k.s.scale.setScalar(size);
    clock += dt;
    const rate = active.F.run ? .55 + state.rpm / 2600 : 1;
    const strokes = modules.engine?.strokes?.(state.theta);
    let live = 1;
    if (view.flow === 'brakes') { live = clock % 3.4 < 1.9 ? 1 : 0; state.brake = mode === 0 ? live : 0; }
    for (const p of active.pipes) {
      let on = live;
      if (p.stroke && strokes) on = strokes[p.cyl] === p.stroke ? 1 : 0;
      p.on = (p.on ?? 0) + (on - (p.on ?? 0)) * (1 - Math.exp(-dt * 11));
      p.mat.uniforms.on.value = p.on;
      p.mat.uniforms.t.value = (p.mat.uniforms.t.value + dt * rate * (view.flow === 'brakes' ? p.on * 1.5 : p.drip ? 1.2 : 1)) % 1000;
    }
  }
  return { set, update, get active() { return view.flow; } };
}

// ---------------------------------------------------------------- headlamps and tail lamps on the floor at night
// Painted light pools and soft beams. Real light sources would cost far more on a phone.
export function makeNightLights(root) {
  const g = new THREE.Group(); g.visible = false; root.add(g);
  const pool = canvasTex(256, 256, (c, w, h) => {
    const id = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = (y / h - .5) * 2, spread = .22 + .78 * u, e = Math.max(0, 1 - (v / spread) ** 2);
      const f = Math.min(1, u * 9) * Math.pow(1 - u, 1.35) * e * e, k = (y * w + x) * 4;
      id.data[k] = id.data[k + 1] = id.data[k + 2] = 255; id.data[k + 3] = 255 * clamp(f * 1.5, 0, 1);
    }
    c.putImageData(id, 0, 0);
  }, { srgb: false });
  const glow = canvasTex(128, 128, (c, w, h) => { const q = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.35, 'rgba(255,255,255,.35)'); q.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = q; c.fillRect(0, 0, w, h); }, { srgb: false });
  for (const t of [pool, glow]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const add = (map, color, o = {}) => new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide, toneMapped: false, fog: false, ...o });
  const flat = (w, h, mat, x, z, y = .012) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.raycast = () => {}; g.add(m); return m; };
  const head = add(pool, 0xfff0d2), main = add(pool, 0xf2f6ff), fog = add(pool, 0xffe9bf), tail = add(glow, 0xff1408), amber = [add(glow, 0xff8a10), add(glow, 0xff8a10)], white = add(glow, 0xffffff);
  for (const z of [-.58, .58]) flat(5.2, 3.0, head, 4.75, z);
  flat(10, 5.4, main, 7.1, 0, .014); flat(2.6, 4.2, fog, 3.4, 0, .016);
  flat(2.4, 3.0, tail, -2.95, 0); flat(1.8, 2.0, white, -2.9, 0, .014);
  amber.forEach((m, i) => { const z = i ? -.9 : .9; flat(1.5, 1.5, m, 2.1, z, .015); flat(1.5, 1.5, m, -2.2, z, .015); });
  // faint beams in the air
  const beam = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, uniforms: { k: { value: 0 } },
    vertexShader: 'varying float vX; varying vec3 vN,vP; void main(){ vX=uv.y; vec4 p=modelViewMatrix*vec4(position,1.); vP=-p.xyz; vN=normalMatrix*normal; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'uniform float k; varying float vX; varying vec3 vN,vP; void main(){ float f=pow(abs(dot(normalize(vN),normalize(vP))),1.6); gl_FragColor=vec4(vec3(1.,.95,.85),k*f*pow(vX,2.2)*.34); }' });
  for (const z of [-.625, .625]) {
    const c = new THREE.ConeGeometry(.62, 3.4, 28, 1, true); c.translate(0, -1.7, 0); c.rotateZ(Math.PI / 2 - .075);
    const m = new THREE.Mesh(c, beam); m.position.set(1.95, .665, z); m.scale.z = 1.35; m.raycast = () => {}; g.add(m);
  }
  return function update(state, dark, lift) {
    const L = state.lights, ground = clamp(1 - lift / .7, 0, 1);
    const lit = L.head || L.fog || L.brake || L.reverse || L.hazard || L.indLeft || L.indRight;
    g.visible = !!(dark && lit && ground > .02);
    if (!g.visible) return;
    const B = state.blink ? 1 : 0;
    head.opacity = (L.head ? .62 : 0) * ground; main.opacity = (L.head === 2 ? .5 : 0) * ground; fog.opacity = (L.fog ? .5 : 0) * ground;
    tail.opacity = (L.brake ? .85 : L.head ? .28 : 0) * ground; white.opacity = (L.reverse ? .6 : 0) * ground;
    amber[0].opacity = (L.hazard || L.indRight ? B * .55 : 0) * ground; amber[1].opacity = (L.hazard || L.indLeft ? B * .55 : 0) * ground;
    beam.uniforms.k.value = L.head === 2 ? 1 : L.head ? .6 : 0;
  };
}
