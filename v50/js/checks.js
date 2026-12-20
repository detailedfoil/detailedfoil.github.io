import {checkRearFlange, checkValves} from './engine-checks.js';
// On /v50/?test, run await (await import('./js/checks.js')).checkV50()
// This uses only the workshop's own Three.js instance and test controls.
export async function checkV50(a = window.APP) {
  if (!a?.ready || !new URLSearchParams(location.search).has('test')) {
    throw Error('Load the workshop with ?test and wait until the car is ready.');
  }
  const {THREE, PARTS} = a;
  const check = (ok, label) => { if (!ok) throw Error('V50 check failed at ' + label); };
  const v = new THREE.Vector3();
  // Measure individual parts without a mirror or handle inflating its parent door.
  function bounds(id) {
    const part = PARTS.get(id), box = new THREE.Box3();
    check(part, id);
    function visit(o) {
      if (o !== part && o.userData.part) return;
      if (o.isMesh) {
        const p = o.geometry.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
          check(Number.isFinite(v.x + v.y + v.z), id);
          box.expandByPoint(v);
        }
      }
      o.children.forEach(visit);
    }
    visit(part);
    return box;
  }
  const frame = async opts => {
    await a.test({reset:true,view:'front34', ...opts});
    a.root.updateMatrixWorld(true);
    check(!a.buildErrors.length && !Object.values(a.modules).some(m => m?._err), 'module errors');
  };
  const lit = (id, threshold=3) => {
    let yes = false;
    PARTS.get(id).traverse(o => { if (o.material?.emissiveIntensity > threshold) yes = true; });
    return yes;
  };
  try {
    await frame({});
    check(PARTS.size === 311, 'part count');
    // A failed screen intersection once put both A-pillar trims across
    // the centre of the glass. Guard the clear opening on both sides.
    const pillars = bounds('in_pillar_a');
    check(pillars.min.z < -.7 && pillars.max.z > .7, 'both windscreen pillars');
    PARTS.get('in_pillar_a').traverse(o=>{
      if (!o.isMesh) return;
      const p=o.geometry.getAttribute('position');
      for (let i=0;i<p.count;i++)
        check(Math.abs(v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).z)>.45, 'clear windscreen');
    });
    const key=bounds('in_ignition'), wheel=bounds('in_wheel');
    check(key.min.z>bounds('in_stack').max.z && key.max.z<wheel.min.z,
      'RHD ignition between centre stack and wheel');
    const skin = new THREE.Box3(), all = {};
    for (const id of PARTS.keys()) {
      all[id] = bounds(id);
      if (id.startsWith('b_') && !/^b_(handle|mirror|rail)_/.test(id)) skin.union(all[id]);
    }
    const size = b => b.getSize(new THREE.Vector3());
    const mid = id => all[id].getCenter(new THREE.Vector3());
    const measurements = {};
    function mm(label, metres, goal) {
      const actual = +(metres * 1000).toFixed(2);
      measurements[label] = actual;
      check(Math.abs(actual - goal) < .5, label + ' measured ' + actual + ' mm, expected ' + goal);
    }
    mm('Body length', size(skin).x, 4514);
    mm('Body width without mirrors or handles', size(skin).z, 1770);
    mm('Roof height without rails', all.b_roof.max.y, 1452);
    // Use the rotation pivots. The alloy lip and hub cap are asymmetric.
    const hub = id => PARTS.get('wh_' + id).children.find(o => o.userData.dyn).getWorldPosition(new THREE.Vector3());
    mm('Wheelbase', hub('fr').x - hub('rr').x, 2640);
    for (const end of ['f','r']) {
      const r = all['wh_' + end + 'r'], l = all['wh_' + end + 'l'];
      mm(end === 'f' ? 'Front track' : 'Rear track', hub(end + 'r').z - hub(end + 'l').z, end === 'f' ? 1535 : 1531);
      for (const wheel of [r, l]) {
        mm('Road tyre diameter', size(wheel).y, 636.8);
        check(Math.abs(wheel.min.y) < .0005, 'ground contact');
      }
    }
    check(all.in_handbrake.max.z < all.in_cupholders.min.z, 'manual tunnel layout');
    const lever=PARTS.get('in_gearlever').children.find(o=>o.userData.dyn);
    const knob=()=>lever.localToWorld(new THREE.Vector3(0,.235,0));
    const neutral=knob();
    const ids = ['b_door_fl','b_door_fr','b_door_rl','b_door_rr','b_card_fl','b_card_fr','b_card_rl','b_card_rr','b_mirror_r','b_bonnet','b_tailgate','b_fuel_flap'];
    const doors = Object.fromEntries(Object.keys(a.state.doors).map(k => [k, 1]));
    await frame({state:{doors, gear:'1', clutch:1, throttle:1, brake:1, steer:.38, steerTarget:.38, blink:true, lights:{indRight:1}}});
    for (const id of ids) check(mid(id).distanceTo(bounds(id).getCenter(new THREE.Vector3())) > .03, id + ' pivot');
    check(size(bounds('wh_fr')).z > size(all.wh_fr).z + .05, 'steering');
    const first=knob();
    check(first.x>neutral.x+.03 && first.z<neutral.z-.02, 'first gear forward left');
    for(const id of ['in_pedal_clutch','in_pedal_brake','in_pedal_accel'])
      check(bounds(id).min.x>all[id].min.x+.035,id+' pedal travel');
    let turned=false;
    PARTS.get('in_wheel').traverse(o=>{
      if(o.userData.dyn && Math.abs(o.rotation.z-.38*15)<.001) turned=true;
    });
    check(turned,'cabin steering ratio');
    for (const id of ['b_mirror_','b_taillamp_','b_headlamp_']) check(lit(id+'r') && !lit(id+'l'), id+'right');
    await frame({state:{blink:true,lights:{hazard:1}}});
    for (const side of ['l','r']) check(lit('b_mirror_'+side), 'hazard ' + side);
    await frame({state:{blink:false,lights:{hazard:1}}});
    check(!lit('b_mirror_r') && !lit('b_mirror_l'), 'hazards off phase');
    await frame({state:{gear:'R',lights:{reverse:1}}});
    const reverse=knob();
    check(reverse.x<neutral.x-.03 && reverse.z>neutral.z+.02, 'reverse back right');
    for (const side of ['l','r']) check(lit('b_taillamp_'+side,2), 'reverse '+side);
    check(!lit('b_tailgate',2), 'reverse isolated from plate lamps');
    await frame({state:{lights:{brake:1}}});
    for (const side of ['l','r']) check(lit('b_taillamp_'+side), 'brake '+side);
    return {parts:PARTS.size, mm:measurements, rearFlangeGapMm:checkRearFlange(a),
      valves:checkValves(a), movingParts:'passed'};
  } finally { await frame({}); }
}
