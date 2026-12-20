// Inspect the baked meshes in engine-local metres. No scene or camera changes.
export function checkRearFlange({PARTS}) {
  // Vertices in the end-plane discs. Baking has already applied local transforms.
  function section(id, z) {
    const points = new Map();
    PARTS.get(id).traverse(o => {
      if (!o.isMesh) return;
      const p = o.geometry.getAttribute('position');
      for (let i=0; i<p.count; i++) {
        if (Math.abs(p.getZ(i)-z) > 1e-6) continue;
        const x=p.getX(i), y=p.getY(i), r=Math.hypot(x,y);
        if (r<.00001 || r>.05) continue;
        const angle = Math.abs(y)<1e-7 && x<0 ? Math.PI : Math.atan2(y,x);
        points.set(Math.round(angle*1e5), {x,y,r});
      }
    });
    return [...points.entries()].sort(([a],[b])=>a-b).map(([,p])=>p);
  }
  const flange = section('eng_crank',-.278);
  if (flange.length!==28 || flange.some(p=>Math.abs(p.r-.042)>1e-6))
    throw Error('Expected the 84 mm crank flange at the flywheel');
  const radius = Math.max(...flange.map(p=>p.r));
  const gaps = {};
  for (const id of ['eng_block','eng_bedplate']) {
    let min = Infinity;
    for (const z of [.275,.263,-.275,-.263]) {
      const arc = section(id,z);
      if (arc.length!==17) throw Error('Incomplete crank opening in '+id+' at '+z);
      if (z>0) {
        if (arc.some(p=>Math.abs(p.r-.036)>1e-6)) throw Error('Front opening changed in '+id);
        continue;
      }
      // Sort the lower half along its arc too, from -pi to 0.
      if (id==='eng_bedplate') arc.unshift(arc.pop());
      for (let i=1; i<arc.length; i++) {
        const a=arc[i-1], b=arc[i];
        const flat=Math.abs(a.x*b.y-a.y*b.x)/Math.hypot(b.x-a.x,b.y-a.y);
        min=Math.min(min,flat-radius);
      }
    }
    if (!(min>0 && min<.0001)) throw Error('Rear crank opening in '+id+' has gap '+min);
    gaps[id]=+(1000*min).toFixed(4);
  }
  return gaps;
}
