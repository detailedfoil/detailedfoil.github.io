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

// Inspect all twenty followers at both ends of the simulated inlet timing range.
// Sample every 2 crank degrees so each cylinder's nominal peak is included.
export function checkValves({THREE,PARTS,modules,state}) {
  const moving = id => PARTS.get('eng_'+id).children.find(o=>o.userData.dyn);
  const pistons = Array.from({length:5},(_,i)=>moving('piston'+(i+1)));
  const crowns = pistons.map(p => {
    let top=-Infinity;
    for (const child of p.children) if (child.isMesh) {
      child.geometry.computeBoundingBox();
      top=Math.max(top,child.geometry.boundingBox.max.y);
    }
    return top;
  });
  const m = new THREE.Matrix4(), spring = new THREE.Matrix4();
  const requireFit = (ok,label) => { if (!ok) throw Error('Valve check failed at '+label); };
  const banks = ['in','ex'].map((bank,i) => {
    const [valves,springs] = PARTS.get('eng_valves'+bank).children.filter(o=>o.isInstancedMesh);
    requireFit(valves.count===10 && springs.count===10,bank+' instance count');
    const pos=valves.geometry.getAttribute('position');
    let radius=0, top=-Infinity, bottom=Infinity, head=0, tip=-Infinity;
    for (let j=0;j<pos.count;j++) {
      const r=Math.hypot(pos.getX(j),pos.getZ(j)), y=pos.getY(j);
      top=Math.max(top,y); bottom=Math.min(bottom,y);
      if (y<.005) head=Math.max(head,r);
      if (Math.abs(r-.00297)<1e-6) tip=Math.max(tip,y);
      if (y>.08) radius=Math.max(radius,r);
    }
    requireFit(Math.abs(tip-bottom-[.102,.10105][i])<1e-6,bank+' stem and valve length');
    requireFit(Math.abs(radius-.016)<1e-6,bank+' bucket diameter');
    requireFit(Math.abs(head-[.0155,.0135][i])<1e-6,bank+' head diameter');
    const cam=moving('cam'+bank);
    // Read one end face of every baked lobe in shaft coordinates. Preserve
    // its actual phase rather than reconstructing it from firing order.
    const lobes=Array.from({length:10},(_,k)=>{
      valves.getMatrixAt(k,m);
      const z=m.elements[14]+.0065, points=new Map();
      for (const child of cam.children) {
        if (!child.isMesh) continue;
        const p=child.geometry.getAttribute('position');
        for (let j=0;j<p.count;j++) if (Math.abs(p.getZ(j)-z)<1e-6) {
          const x=p.getX(j), y=p.getY(j);
          points.set(x+','+y,[x,y]);
        }
      }
      requireFit(points.size>=100,bank+' lobe section '+k);
      return [...points.values()];
    });
    springs.geometry.computeBoundingBox();
    const springTop=springs.geometry.boundingBox.max.y;
    return {bank,cam,valves,springs,springTop,top,bottom,head,lobes,peak:[.00868,.00905][i]};
  });
  let gap=Infinity, maxError=0;
  try {
    for (const advance of [0,20]) {
      for (const b of banks) {
        b.lo=Array(10).fill(Infinity);
        b.hi=Array(10).fill(-Infinity);
      }
      for (let deg=0;deg<=720;deg+=2) {
        modules.engine.update(deg*Math.PI/180,advance);
        for (const b of banks) {
          for (let i=0;i<10;i++) {
            b.valves.getMatrixAt(i,m); b.springs.getMatrixAt(i,spring);
            const e=m.elements, ux=e[4], uy=e[5];
            const d=(b.cam.position.x-e[12])*ux+(b.cam.position.y-e[13])*uy;
            b.lo[i]=Math.min(b.lo[i],d); b.hi[i]=Math.max(b.hi[i],d);
            const low=e[13]+b.bottom*uy-b.head*Math.abs(ux);
            gap=Math.min(gap,low-pistons[i>>1].position.y-crowns[i>>1]);
            requireFit(spring.elements[5]>0,b.bank+' spring travel');
            const wireTop=spring.elements[13]+spring.elements[5]*b.springTop;
            requireFit(Math.abs(wireTop-e[13]-.088*uy)<1e-6,b.bank+' spring retainer '+i);
            const rot=b.cam.rotation.z-Math.atan2(-ux,uy);
            const sx=-Math.sin(rot), sy=-Math.cos(rot);
            let support=-Infinity;
            for (const p of b.lobes[i]) support=Math.max(support,p[0]*sx+p[1]*sy);
            maxError=Math.max(maxError,Math.abs(d-b.top-support));
          }
        }
      }
      for (const b of banks) for (let i=0;i<10;i++)
        requireFit(Math.abs(b.hi[i]-b.lo[i]-b.peak)<1e-6,b.bank+' lift '+i);
    }
    requireFit(gap>0,'piston crown envelope');
    requireFit(maxError<2e-6,'cam contact');
    const measured=b=>+((b.hi[0]-b.lo[0])*1000).toFixed(3);
    return {inletLiftMm:measured(banks[0]), exhaustLiftMm:measured(banks[1]), minCrownGapMm:+(gap*1000).toFixed(3),
      maxContactErrorMm:+(maxError*1000).toFixed(5)};
  } finally {
    modules.engine.update(state.theta,state.vvt);
  }
}
