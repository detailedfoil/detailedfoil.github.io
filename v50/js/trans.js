// M56H transaxle. The three shafts and two pinions follow the M56 power flow.
// Measured ratios drive the animation. Tooth counts, casings and sizes are illustrative.
import {THREE, V, part, grp, dyn, bake, box, cyl, ring, lathe, torus, tube, sph, bolt,
  addMesh, gearGeo, extrude, shape, M, clamp, lerp} from './core.js';
import {hullOfCircles} from './engine.js';
import {FINAL,GEARS} from './ratios.js';

export function buildTrans({root, PT, E}) {
  const frame=grp(PT,...E.PT_POS.map(n=>-n));
  // Shaft centres from the gear meshes: input to both output shafts CD, both pinions to the ring gear, and first gear to reverse.
  const CD=.098, RG=.110, PG=RG/FINAL, I=[1.4,.4], dir=[-.8321,-.5547];
  const half=CD*(3.07+2.99)/4.07/2, near=Math.sqrt(CD*CD-half*half), far=Math.sqrt((RG+PG)**2-half*half);
  const mid=[I[0]+dir[0]*near,I[1]+dir[1]*near], D=[mid[0]+dir[0]*far,mid[1]+dir[1]*far];
  const L=[mid[0]-dir[1]*half,mid[1]+dir[0]*half], U=[mid[0]+dir[1]*half,mid[1]-dir[0]*half];
  const TAU=Math.PI*2;
  const make=(id,title,desc,off,specs,parent=frame)=>part('tr_'+id,title,'trans',desc,parent,{explode:V(...off),specs});
  const rotor=(p,xy,z=0)=>dyn(grp(p,...xy,z));
  const rim=(p,m,r,t,z,n=36)=>ring(p,m,r-t,r,.006,'z',0,0,z,n);
  const radial=(n,fn,start=0)=>{for(let i=0;i<n;i++){const a=start+i*TAU/n;fn(Math.cos(a),Math.sin(a),a,i)}};
  const casePart=make('case','M56H gearbox casing','This ribbed aluminium housing holds the three transmission shafts and the final drive. Both output pinions turn the same differential ring gear.',[-.13,.12,-.55],{'Forward ratios':'3.07 / 1.77 / 1.19 / 0.87 / 0.70',Reverse:'2.99', 'Final drive':'4.25 to 1'});
  // Thin walled castings leave a hollow space behind the section plane.
  const hull=(rr)=>hullOfCircles(rr,28);
  function casting(p,arr,z,w,mat,wall=.006){
    const out=hull(arr),inner=hull(arr.map(([x,y,r])=>[x,y,r-wall]));
    extrude(p,mat,shape(out,[inner]),w,'z',0,0,z);
    return out;
  }
  const C=[[...I,.072],[...L,.084],[...U,.082]];
  const main=casting(casePart,C,-.395,.202,M.aluCut);
  extrude(casePart,M.aluDarkCut,shape(main),.008,'z',0,0,-.496);
  for(const z of [-.314,-.482])casting(casePart,C.map(([x,y,r])=>[x,y,r+.006]),z,.009,M.aluDarkCut,.009);
  for(let i=0;i<main.length;i+=3){
    const [x,y]=main[i];cyl(casePart,M.aluCut,.004,.006,.182,'z',x,y,-.398,7);
    bolt(casePart,M.zincCut,.0038,.007,'z',x,y,-.502);
  }
  for (const xy of [I,L,U]){
    cyl(casePart,M.aluCut,.036,.037,.014,'z',...xy,-.502,22);
    ring(casePart,M.aluDarkCut,.024,.027,.005,'z',...xy,-.510,24);
    cyl(casePart,M.zincCut,.014,.014,.005,'z',...xy,-.512,8);
  }
  const bell=make('bell','Clutch bellhousing','The wide end fits around the flywheel and clutch. Dowels locate the transmission input shaft on the crankshaft axis.',[.21,.13,-.21]);
  lathe(bell,M.aluCut,[[.156,-.154],[.165,-.154],[.165,-.169],[.158,-.171],[.148,-.238],[.112,-.28],[.025,-.281],[.025,-.275],[.108,-.274],[.142,-.235],[.152,-.167],[.156,-.154]],'z',...I,0,48);
  radial(14,(x,y,a,i)=>{
    const rib=grp(bell,...I,0);rib.rotation.z=a;
    box(rib,M.aluCut,.014,.006,.086,.156,0,-.203,0,-.15);
    if(i%2===0){cyl(rib,M.aluCut,.011,.010,.028,'z',.165,0,-.169,12);bolt(rib,M.zincCut,.005,.009,'z',.165,0,-.186)}
  });
  const fd=[[...D,.120],[...U,.046],[...L,.046],[...I,.049]];
  casting(bell,fd,-.293,.039,M.aluCut);
  for (let z of [-.313,-.273])extrude(bell,M.aluDarkCut,shape(hull(fd)),.004,'z',0,0,z);
  for(let s of [-1,1]){
    const z=s<0?-.33:-.17;
    cyl(bell,M.aluCut,.050,.049,s<0?.018:.101,'z',...D,s<0?-.321:-.222,26);
    ring(bell,M.rubberCut,.017,.036,.01,'z',...D,z,24);
    radial(6,(x,y)=>bolt(bell,M.zincCut,.003,.006,'z',D[0]+.043*x,D[1]+.043*y,z));
  }
  // The engine already provides the ring gear and flywheel face at z = -0.198.
  const plate=make('disc','Clutch friction disc','The driven plate slides on the splines of the input shaft. The friction faces carry torque when clamped between flywheel and pressure plate.',[.08,.04,-.185]);
  const disc=rotor(plate,I,-.202);
  ring(disc,M.iron,.073,.115,.007,'z',0,0,0,48);
  ring(disc,M.steelDark,.014,.078,.004,'z',0,0,0,32);
  ring(disc,M.steel,.013,.028,.028,'z',0,0,0,24);
  radial(20,(x,y,a)=>{box(disc,M.rubber,.032,.0015,.0074,.095*x,.095*y,0,0,0,a+.12);cyl(disc,M.copper,.002,.002,.0076,'z',.082*x,.082*y,0,7)});
  radial(6,(x,y,a)=>{const g=grp(disc,.05*x,.05*y);g.rotation.z=a;box(g,M.iron,.021,.041,.014,0,0,0);for(let j=-3;j<=3;j++)torus(g,M.brass,.008,.0018,'y',0,.004*j,0,10,4)});
  const clutch=make('clutch','Clutch pressure plate','A diaphragm spring presses the disc against the flywheel. Pressing the clutch pedal lifts the plate, allowing the engine to turn independently of the gearbox.',[.12,.19,-.33]);
  const cover=rotor(clutch,I), pressure=rotor(clutch,I);
  ring(pressure,M.iron,.070,.116,.011,'z',0,0,-.211,42);
  ring(cover,M.aluDark,.118,.125,.039,'z',0,0,-.203,40);
  ring(cover,M.steelDark,.092,.125,.006,'z',0,0,-.224,40);
  radial(18,(x,y,a,i)=>{
    box(cover,M.steel,.076,.009,.003,.061*x,.061*y,-.229,0,.0,a);
    if(!(i%3)) {box(cover,M.steelDark,.018,.027,.031,.121*x,.121*y,-.204,0,0,a);bolt(cover,M.zinc,.0045,.008,'z',.121*x,.121*y,-.231)}
  });
  const release=make('release','Hydraulic release bearing','The slave cylinder surrounds the input shaft. Holding the clutch moves the bearing towards the centre of the spring.',[0,.19,-.41]);
  const thrust=rotor(release,I);
  ring(release,M.alu,.017,.039,.017,'z',...I,-.264,24);
  ring(thrust,M.rubber,.017,.029,.019,'z',0,0,-.252,26);
  ring(thrust,M.steel,.019,.034,.008,'z',0,0,-.239,28);
  tube(bell,M.steelDark,[[1.4,.437,-.264],[1.37,.467,-.264],[1.358,.531,-.243],[1.29,.543,-.237],[1.05,.535,-.2],[.923,.62,.29]],.0037,24,6);
  const input=make('input','Gearbox input shaft','The clutch drives the central shaft. In neutral it can spin without turning either output shaft.',[.21,.08,-.4]);
  const out=make('output','Lower output shaft','This shaft carries first to fourth. Its pinion meshes directly with the final drive.',[.06,-.25,-.45]);
  const up=make('upper','Upper output shaft','The second, shorter path carries fifth and reverse. Sharing the final drive between two output shafts makes the gearbox compact.',[-.19,.26,-.42]);
  const inputSpin=rotor(input,I), outSpin=rotor(out,L), upSpin=rotor(up,U);
  cyl(inputSpin,M.steel,.013,.013,.308,'z',0,0,-.34,18);
  for(const g of [outSpin,upSpin]){
    cyl(g,M.steel,.016,.016,.215,'z',0,0,-.387,18);
    addMesh(g,gearGeo(PG,.024,16,.0036),M.steelDark,0,0,-.293);
  }
  for (const g of [inputSpin,outSpin,upSpin]){
    for(const z of [-.483,-.319]){
      ring(g,M.iron,.017,.025,.009,'z',0,0,z,20);
      rim(g,M.steel,.020,.004,z);
    }
  }
  const diffP=make('diff','Differential and crown wheel','The ring gear turns the carrier. The bevel gears inside let the front wheels travel different distances in a bend. This demonstration uses equal wheel speeds.',[-.32,-.14,-.22],{'Final drive':'4.25 to 1'});
  const diff=rotor(diffP,D);
  addMesh(diff,gearGeo(RG,.022,68,.0036),M.steelDark,0,0,-.293);
  ring(diff,M.iron,.064,.090,.013,'z',0,0,-.277,34);
  radial(10,(x,y)=>{bolt(diff,M.zinc,.005,.008,'z',x*.078,y*.078,-.268);bolt(diff,M.zinc,.004,.007,'z',x*.078,y*.078,-.307)});
  ring(diff,M.iron,.021,.049,.021,'z',0,0,-.234,26);
  for(const s of [-1,1]){
    box(diff,M.iron,.018,.034,.065,s*.048,0,-.26);
    cyl(diff,M.steel,.011,.011,.053,'x',s*.025,0,-.265,10);
    cyl(diff,M.satin,.016,.023,.014,'x',s*.027,0,-.265,14);
    cyl(diff,M.steelDark,.025,.015,.016,'z',0,0,-.265+s*.02,16);
  }
  const trains=[];
  const accent=new THREE.Color(0x0699f0);
  const gears=[[1,-.337,15,46],[2,-.38,22,39],[3,-.406,27,32],[4,-.45,31,27],[5,-.47,33,23],['R',-.337,15,45]];
  for(const [gear,z,ni,no] of gears){
    const ratio=GEARS[gear],rev=gear==='R', onUpper=rev||gear===5;
    const p=make('gear_'+gear,(rev?'Reverse':'Gear '+gear)+' pair',rev?'The first-gear wheel also acts as the reverse idler. That extra mesh reverses the direction of the upper shaft.':'The selected pair glows blue. The other pairs remain in mesh, with a free gear running on its bearing.',[.2*(onUpper?-1:1),.08*(rev?3:gear-3),-.38+(z+.32)*2],{'Ratio':Math.abs(ratio).toFixed(2)+' to 1',Output:onUpper?'Upper shaft':'Lower shaft'});
    const m=M.steel.clone(),a=rev?null:rotor(p,I,z),b=rotor(p,onUpper?U:L,z);
    const r=CD/(1+(rev?3.07:ratio));
    const wheel=(g,R,n)=>{
      addMesh(g,gearGeo(R,.016,n,.004),m);
      for(const side of [-1,1]) {
        ring(g,M.steelDark,.017,R*.83,.0014,'z',0,0,.0083*side,24);
        ring(g,M.brass,.017,.021,.002,'z',0,0,.009*side,20);
      }
      bake(g);
    };
    if(a)wheel(a,r,ni);
    wheel(b,r*Math.abs(ratio),no);
    trains.push({gear,ratio,a,b,m,freeInput:gear===3||gear===4});
  }
  const selection=make('selector','Synchronisers and forks','A fork slides each bronze synchroniser towards a gear. It matches speeds before the sleeve locks the free gear to its shaft.',[-.15,.35,-.33]);
  const sleeves=[];
  for (const [xy,z,first,second] of [[L,-.358,1,2],[I,-.428,3,4],[U,-.392,'R',5]]){
    const sleeve=rotor(selection,xy,z);
    const sz=first==='R'?.030:.011;
    ring(sleeve,M.brass,.017,.036,sz,'z',0,0,0,28);
    ring(sleeve,M.steelDark,.032,.040,.006,'z',0,0,0,28);
    box(sleeve,M.zinc,.011,.05,.006,-.042,0,0);
    box(sleeve,M.zinc,.042,.009,.006,-.057,.021,0);
    cyl(selection,M.steel,.004,.004,.146,'z',xy[0]-.078,xy[1]+.021,-.395,10);
    sleeves.push({sleeve,z,first,second,d:first==='R'?.03:.007});
    bake(sleeve);
  }
  const shifter=make('link','Two-cable gear selector','One cable picks a gate and the other engages the gear. The cabin lever and the selector on top of the casing move together.',[-.21,.39,-.04]);
  const arm=dyn(grp(shifter,1.324,.52,-.383));
  cyl(shifter,M.alu,.03,.035,.055,'y',1.324,.49,-.383,16);
  box(arm,M.steelDark,.116,.012,.032,0,0,0);sph(arm,M.zinc,.012,.051,.009,0,12);
  for (let s of [-1,1]){
    tube(shifter,M.hose,[[1.314+.04*s,.52,-.383],[1.197,.542,-.36+s*.03],[1.01,.51,-.29+s*.03],[.918,.457,-.10+s*.025],[.54,.40,.024*s],[.23,.416,.024*s]],.0065,32,7);
    cyl(shifter,M.zinc,.009,.009,.047,'x',1.188,.54,-.36+s*.03,10);
  }
  const mount=make('mount','Left gearbox mount','A rubber bush carries the gearbox on the left chassis rail and isolates vibration from the body.',[0,.19,-.51]);
  box(mount,M.aluDark,.125,.024,.124,1.423,.473,-.481);
  cyl(mount,M.rubber,.051,.049,.062,'y',1.43,.49,-.527,26);
  box(mount,M.alu,.12,.013,.105,1.43,.522,-.527);
  for(let s of [-1,1])bolt(mount,M.zinc,.006,.01,'y',1.43+.045*s,.533,-.53);
  for(const g of [disc,pressure,cover,thrust,inputSpin,outSpin,upSpin,diff,arm])bake(g);
  // Driveshafts use car coordinates and follow the actual steering knuckles.
  const support=make('support','Intermediate shaft support bearing','This bracket supports the long shaft behind the sump and keeps the right inner joint near the wheel.',[-.2,-.09,.3]);
  ring(support,M.alu,.026,.038,.042,'z',...D,.22,22);
  ring(support,M.rubber,.014,.026,.044,'z',...D,.22,22);
  box(support,M.alu,.081,.048,.025,1.281,.284,.22);
  bolt(support,M.steelDark,.006,.012,'z',1.302,.286,.238);
  const ext=make('extension','Right intermediate shaft','The gearbox sits on the left. This supported extension takes drive across the back of the engine to the right inner CV joint.',[-.06,-.25,.16]);
  const bar=rotor(ext,D);
  cyl(bar,M.steel,.014,.014,.438,'z',0,0,.034,16);
  for(let z of [-.143,.071,.194,.245])ring(bar,M.steelDark,.014,.019,.012,'z',0,0,z,16);
  bake(bar);
  const axles=[];
  for(const side of [-1,1]){
    const s=side,key=s>0?'fr':'fl',name=s>0?'Right':'Left';
    const shaft=make('shaft_'+key,name+' front driveshaft','The driveshaft transmits torque through a plunging inner joint to an outer CV joint that follows the steering.',[.08,-.18,.32*s],null,root);
    const joint=make('cv_'+key,name+' outer CV joint','The outer constant velocity joint can transmit drive with the wheels turned. A concertina boot keeps grease in and dirt out.',[.14,-.06,.42*s],null,root);
    const start=V(...D,s>0?.244:-.33),pivot=dyn(grp(shaft,...start.toArray())),spin=dyn(grp(pivot)),outer=dyn(grp(joint)),hub=dyn(grp(outer));
    const end=V(1.32,.316,.707*s),length=end.distanceTo(start);
    cyl(spin,M.steelDark,.014,.014,length,'z',0,0,length/2,16);
    cyl(spin,M.iron,.042,.040,.056,'z',0,0,.024,18);
    cyl(spin,M.steel,.016,.016,.08,'z',0,0,length/2,16);
    box(spin,M.yellow,.01,.004,.015,0,.015,length*.55);
    for(const t of [1,-1]){
      const z=t>0?.046:length-.015;
      const prof=[[.04,0],[.041,.008]];
      for(let j=0;j<6;j++)prof.push([.026-j*.0025,.012+j*.011],[.041-j*.0039,.016+j*.011]);
      prof.push([.016,.081],[.016,.094]);
      const boot=lathe(spin,M.rubber,prof,'z',0,0,z,20);if(t<0)boot.rotation.y=Math.PI;
      for(let [r,h] of [[.041,.005],[.016,.087]])ring(spin,M.zinc,r,r+.001,.005,'z',0,0,z+h*t,18);
    }
    cyl(hub,M.iron,.042,.046,.052,'z',0,0,s*.012,22);
    cyl(hub,M.steel,.017,.017,.104,'z',0,0,s*.075,16);
    for(let j=0;j<6;j++){const a=j*TAU/6;sph(hub,M.steel,.009,.034*Math.cos(a),.034*Math.sin(a),-s*.01,8)}
    bake(spin);bake(hub);axles.push({key,start,end,pivot,spin,outer,hub,length,s});
  }
  const axis=V(0,0,1),vec=V(),turn=V();
  let lastTheta=0,lastWheel=0,turnIn=0;
  function update(s,dt){
    const theta=s.theta||0, wheel=s.wheelAngle||0, gear=s.gear||'N', clutch=clamp(s.clutch||0,0,1);
    const ratio=GEARS[gear]||0,output=wheel*FINAL;
    const inputDelta=clutch<.5?theta-lastTheta:(wheel-lastWheel)*FINAL*ratio;
    turnIn+=inputDelta;lastTheta=theta;lastWheel=wheel;
    cover.rotation.z=pressure.rotation.z=-theta;pressure.position.z=-.004*clutch;
    thrust.position.z=.009*clutch;
    disc.rotation.z=inputSpin.rotation.z=-turnIn;
    outSpin.rotation.z=upSpin.rotation.z=output;
    diff.rotation.z=bar.rotation.z=-wheel;
    arm.rotation.y=gear==='N'?0:([1,3,5].includes(+gear)?.38:-.38);
    arm.position.y=.52+([1,2].includes(+gear)?-.01:(+gear===5||gear==='R'?.01:0));
    for(const g of trains) {
      if(g.a)g.a.rotation.z=g.freeInput?-output*g.ratio:-turnIn;
      g.b.rotation.z=g.freeInput?output:turnIn/g.ratio;
      g.m.emissive.copy(accent);g.m.emissiveIntensity=String(gear)===String(g.gear)?(clutch>.5?.13:1.25):0;
    }
    for(const x of sleeves) x.sleeve.position.z=lerp(x.sleeve.position.z,x.z+x.d*(gear==x.first?1:gear==x.second?-1:0),1-Math.exp(-dt*23));
    for(const a of axles){
      const steer=a.steer ||= root.getObjectByName('steer_'+a.key);
      turn.copy(a.end);
      if(steer){turn.sub(steer.position).applyQuaternion(steer.quaternion).add(steer.position);a.outer.quaternion.copy(steer.quaternion)}
      a.outer.position.copy(turn);
      const len=vec.subVectors(turn,a.start).length();
      a.pivot.quaternion.setFromUnitVectors(axis,vec.normalize());a.pivot.scale.z=len/a.length;
      a.spin.rotation.z=-a.s*wheel; a.hub.rotation.z=-wheel;
    }
  }
  return { update, axles, trains, inputSpin, diff, thrust };
}
