// M56H transaxle. The three shafts and two pinions follow the M56 power flow.
// Measured ratios drive the animation. The casing, turret, cable bracket, mount bracket and clutch pipe follow the
// factory pictures of this gearbox; shaft spacing is scaled from them. Tooth counts are illustrative.
import {THREE, V, D2R, part, grp, dyn, bake, box, cyl, ring, lathe, torus, tube, sph, bolt,
  addMesh, gearGeo, extrude, shape, circlePts, M, PARTS, clamp, lerp} from './core.js';
import {rod, hullCircles, rbx, nut, roundPoly, inset, loft, limb, pipe, hexAt, zprof, pressing} from './chassis.js';
import {FINAL,GEARS} from './ratios.js';
import {STARTER} from './engine.js';

const TAU=Math.PI*2;
// Outline of circles [x, y, r] seen from c, as n points at even angles. hull=true wraps them, otherwise it is their union.
function around(c,circles,n,hull=false){
  const poly=hull?hullCircles(circles,26):null,out=[];
  for(let i=0;i<n;i++){
    const a=i/n*TAU,ux=Math.cos(a),uy=Math.sin(a);let far=0;
    if(poly)poly.forEach((p,k)=>{
      const q=poly[(k+1)%poly.length],ex=q[0]-p[0],ey=q[1]-p[1],den=ux*ey-uy*ex;if(Math.abs(den)<1e-12)return;
      const wx=p[0]-c[0],wy=p[1]-c[1],t=(wx*ey-wy*ex)/den,u=(wx*uy-wy*ux)/den;if(t>far&&u>=-1e-9&&u<=1+1e-9)far=t;
    });
    else for(const [x,y,r] of circles){const wx=x-c[0],wy=y-c[1],b=wx*ux+wy*uy,d=b*b-(wx*wx+wy*wy-r*r);if(d>=0)far=Math.max(far,b+Math.sqrt(d));}
    out.push([c[0]+ux*far,c[1]+uy*far]);
  }
  return out;
}
const at=(o,z)=>o.map(([x,y])=>[x,y,z]);
// tapered stiffening ribs in one mesh: [base A, base B, outward at A, outward at B, half thickness, side vector]
function ribs(p,mat,list){
  const pos=[],quad=(a,b,c,d)=>pos.push(...a,...b,...c,...a,...c,...d);
  const off=(q,o,s,k)=>[q[0]+o[0]+s[0]*k,q[1]+o[1]+s[1]*k,q[2]+o[2]+s[2]*k],O=[0,0,0];
  for(const [A,B,oa,ob,t,s] of list){
    const m=t*.55,l0=off(A,O,s,-t),r0=off(A,O,s,t),l1=off(B,O,s,-t),r1=off(B,O,s,t),L0=off(A,oa,s,-m),R0=off(A,oa,s,m),L1=off(B,ob,s,-m),R1=off(B,ob,s,m);
    quad(l0,l1,L1,L0);quad(r1,r0,R0,R1);quad(L0,L1,R1,R0);quad(l0,L0,R0,r0);quad(r1,R1,L1,l1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(pos.length/3*2),2));g.computeVertexNormals();
  return addMesh(p,g,mat);
}

export function buildTrans({root, PT, E}) {
  const frame=grp(PT,...E.PT_POS.map(n=>-n));
  // Shaft centres from the gear meshes: input to both output shafts CD, both pinions to the ring gear, first gear to reverse.
  const CD=.098, RG=.110, PG=RG/FINAL, I=[1.4,.4], lean=211.07*D2R, dir=[Math.cos(lean),Math.sin(lean)];
  const half=CD*(3.07+2.99)/4.07/2, near=Math.sqrt(CD*CD-half*half), far=Math.sqrt((RG+PG)**2-half*half);
  const mid=[I[0]+dir[0]*near,I[1]+dir[1]*near], D=[mid[0]+dir[0]*far,mid[1]+dir[1]*far];
  const L=[mid[0]-dir[1]*half,mid[1]+dir[0]*half], U=[mid[0]+dir[1]*half,mid[1]-dir[0]*half];
  const make=(id,title,desc,off,specs,parent=frame)=>part('tr_'+id,title,'trans',desc,parent,{explode:V(...off),specs});
  const rotor=(p,xy,z=0)=>dyn(grp(p,...xy,z));
  const radial=(n,fn,start=0)=>{for(let i=0;i<n;i++){const a=start+i*TAU/n;fn(Math.cos(a),Math.sin(a),a,i)}};
  const al=M.aluCut, N=64, O=[1.352,.378]; // O: point the casing outlines are measured from
  const hullAt=(ri,rl,ru,rd)=>around(O,[[...I,ri],[...L,rl],[...U,ru],...(rd?[[...D,rd]]:[])],N,true);
  const band=(p,o,z0,z1,d)=>loft(p,al,[at(inset(o,.004),z0),at(inset(o,-d),z0),at(inset(o,-d),z1),at(inset(o,.004),z1)],true,true);

  // ---- main case: flange, tapering body with the back half of the differential housing, and the ribbed end dome
  const casePart=make('case','M56H gearbox casing','This ribbed aluminium housing holds the three transmission shafts and the final drive. Both output pinions turn the same differential ring gear. The two plugs are for draining and filling the oil.',[-.13,.12,-.55],{'Forward ratios':'3.07 / 1.77 / 1.19 / 0.87 / 0.70',Reverse:'2.99', 'Final drive':'4.25 to 1'});
  const joint=hullAt(.102,.088,.087,.121), body=[
    [-.309,hullAt(.097,.0865,.0855,.1185)],[-.330,hullAt(.086,.086,.0845,.1150)],[-.342,hullAt(.080,.0855,.0835,.1020)],[-.350,hullAt(.077,.085,.083,.0740)],
    [-.356,hullAt(.075,.0845,.0825)],[-.390,hullAt(.071,.0765,.0745)],[-.414,hullAt(.069,.0690,.0655)]];
  const dome=[[-.424,hullAt(.0685,.0660,.0620)],[-.446,hullAt(.0665,.0620,.0580)],[-.468,hullAt(.0640,.0580,.0535)],[-.4795,hullAt(.0590,.0530,.0480)],[-.4870,hullAt(.0490,.0430,.0380)]];
  const seam=body[6][1];
  band(casePart,joint,-.2975,-.3100,.0065);
  loft(casePart,al,body.map(([z,o])=>at(o,z)));
  band(casePart,seam,-.4125,-.4245,.0065);
  loft(casePart,al,dome.map(([z,o])=>at(o,z)));
  extrude(casePart,al,shape(dome[4][1]),.002,'z',0,0,-.4865);
  // bearing covers on the end, and ribs running down the dome and the body
  for(const [xy,r] of [[I,.029],[L,.031],[U,.029]]){
    lathe(casePart,al,zprof([[r,.4868],[r*.9,.4920],[r*.72,.4936],[.0005,.4938]],-1),'z',...xy,0,20);
    radial(6,(x,y)=>ribs(casePart,al,[[[xy[0]+x*r*.95,xy[1]+y*r*.95,-.4870],[xy[0]+x*(r+.013),xy[1]+y*(r+.013),-.4866],[0,0,-.0045],[0,0,-.0015],.0016,[-y,x,0]]]),xy[0]);
  }
  const along=(a,b,step,h0,h1,skip=()=>false)=>{
    const list=[];
    for(let i=0;i<N;i+=step){
      const p=a[1][i],q=b[1][i],n=[p[0]-O[0],p[1]-O[1]],l=Math.hypot(...n);n[0]/=l;n[1]/=l;if(skip(p))continue;
      list.push([[...p,a[0]],[...q,b[0]],[n[0]*h0,n[1]*h0,0],[n[0]*h1,n[1]*h1,0],.0021,[-n[1],n[0],0]]);
    }
    return list;
  };
  ribs(casePart,al,along([-.4245,dome[0][1]],[-.4800,dome[3][1]],3,.0070,.0030));
  ribs(casePart,al,along([-.3560,body[4][1]],[-.4125,seam],4,.0075,.0065));
  ribs(casePart,al,along([-.3100,body[0][1]],[-.3480,body[3][1]],4,.0065,.0110,p=>p[0]>D[0]+.03));
  // differential output on the left, with its oil seal
  lathe(casePart,al,zprof([[.0720,.349],[.0620,.354],[.0480,.356],[.0465,.366],[.0420,.368]],-1),'z',...D,0,30);
  ring(casePart,M.rubberCut,.017,.042,.004,'z',...D,-.3655,26);
  radial(8,(x,y)=>ribs(casePart,al,[[[D[0]+x*.047,D[1]+y*.047,-.3565],[D[0]+x*.068,D[1]+y*.068,-.3525],[0,0,-.0085],[0,0,-.001],.0018,[-y,x,0]]]));
  // bolts in long bosses round both flanges
  const j2=inset(joint,-.0035),s2=inset(seam,-.0030);
  for(let i=1;i<N;i+=5){const [x,y]=j2[i];cyl(casePart,al,.0072,.0078,.030,'z',x,y,-.3180,9);hexAt(casePart,M.zincCut,[x,y,-.3330],V(0,0,-1),.0052,.0060);}
  for(let i=3;i<N;i+=9){const [x,y]=s2[i];cyl(casePart,al,.0062,.0066,.020,'z',x,y,-.4230,8);hexAt(casePart,M.zincCut,[x,y,-.4330],V(0,0,-1),.0046,.0055);}
  // drain plug under the differential, filler plug on the front
  cyl(casePart,al,.0150,.0170,.010,'y',D[0]+.052,D[1]-.1060,-.3190,14);hexAt(casePart,M.steelDark,[D[0]+.052,D[1]-.1110,-.3190],V(0,-1,0),.0105,.0090);
  cyl(casePart,al,.0150,.0170,.012,'x',1.4720,.3780,-.3720,14);hexAt(casePart,M.steelDark,[1.4780,.3780,-.3720],V(1,0,0),.0105,.0090);
  const feet=[[1.366,.4780,-.3240],[1.460,.4530,-.3240],[1.372,.4550,-.4560],[1.444,.4450,-.4560]];
  for(const [x,y,z] of feet)cyl(casePart,al,.0115,.0140,.026,'y',x,y-.008,z,12);

  // ---- clutch housing: bolting face, bell, front half of the differential housing
  const bell=make('bell','Clutch bellhousing','The wide end fits around the flywheel and clutch and bolts to the engine. Dowels line the gearbox input shaft up with the crankshaft. The round pocket at the front takes the nose of the starter motor.',[.21,.13,-.21]);
  const ears=[114,75,58,-12,-39,-52,-115,-143,170,140].map(d=>[I[0]+.169*Math.cos(d*D2R),I[1]+.169*Math.sin(d*D2R)]),sm=[I[0]+.158,I[1]+.070];
  const face=around(I,[[...I,.1650],[...sm,.0440],...ears.map(e=>[...e,.0125]),...STARTER.map(([x,y])=>[I[0]+x,I[1]+y,.0115])],160);
  extrude(bell,al,shape(face,[around(I,[[...I,.1560],[...sm,.0300]],160).reverse()]),.011,'z',0,0,-.1605);
  const un=(ri,rs,rd)=>around(O,[[...I,ri],...(rs?[[...sm,rs]]:[]),...(rd?[[...D,rd]]:[])],N),neck=hullAt(.110,.0890,.0880,.1190);
  loft(bell,al,[at(un(.1625,.0410),-.1660),at(un(.1610,.0400),-.1950),at(un(.1590,.0360),-.2140),at(un(.1580,.0180),-.2200),at(un(.1540,0,.0920),-.2420),at(un(.1440,0,.1120),-.2620),at(neck,-.2850)]);
  band(bell,joint,-.2850,-.2970,.0065);
  {
    const st=[[-.1660,un(.1625,.0410),.0100],[-.2200,un(.1580,.0180),.0085],[-.2420,un(.1540,0,.0920),.0075],[-.2620,un(.1440,0,.1120),.0070],[-.2850,neck,.0060]],list=[];
    for(let i=0;i<N;i+=4)for(let k=0;k<4;k++){
      const [z0,p,h0]=st[k],[z1,q,h1]=st[k+1],n=[p[i][0]-O[0],p[i][1]-O[1]],l=Math.hypot(...n);n[0]/=l;n[1]/=l;
      list.push([[...p[i],z0],[...q[i],z1],[n[0]*h0,n[1]*h0,0],[n[0]*h1,n[1]*h1,0],.0022,[-n[1],n[0],0]]);
    }
    ribs(bell,al,list);
    for(const e of ears){cyl(bell,al,.0095,.0115,.026,'z',...e,-.1790,10);hexAt(bell,M.zincCut,[...e,-.1920],V(0,0,-1),.0066,.0080);}
    for(let i=1;i<N;i+=5){const [x,y]=j2[i];cyl(bell,al,.0072,.0078,.016,'z',x,y,-.2790,9);}
    cyl(bell,al,.0370,.0400,.004,'z',...sm,-.2170,20);
  }
  // back wall inside the bell, with the bosses of both output shafts and stiffening ribs
  lathe(bell,al,zprof([[.0240,.2765],[.0300,.2765],[.0300,.2815],[.1180,.2815],[.1470,.2640]],-1),'z',...I,0,40);
  for(const [xy,r] of [[U,.036],[L,.033]])lathe(bell,al,zprof([[.0005,.2680],[r*.97,.2690],[r,.2820]],-1),'z',...xy,0,22);
  radial(11,(x,y,a)=>{if(Math.cos(a-2.75)<.55&&Math.cos(a-4.5)<.72)ribs(bell,al,[[[I[0]+x*.036,I[1]+y*.036,-.2815],[I[0]+x*.128,I[1]+y*.128,-.2765],[0,0,.011],[0,0,.004],.0020,[-y,x,0]]])},.2);
  // differential housing on the engine side: ribbed cone, tube and oil seal for the right-hand shaft
  lathe(bell,al,zprof([[.0420,.1940],[.0465,.1955],[.0475,.2260],[.0620,.2330],[.0950,.2440],[.1130,.2600],[.1190,.2860]],-1),'z',...D,0,38);
  ring(bell,M.rubberCut,.0150,.0420,.004,'z',...D,-.1965,26);
  radial(12,(x,y)=>ribs(bell,al,[[[D[0]+x*.0475,D[1]+y*.0475,-.2280],[D[0]+x*.1120,D[1]+y*.1120,-.2590],[0,0,.0200],[x*.004,y*.004,.0030],.0021,[-y,x,0]]]),.13);
  radial(5,(x,y)=>{cyl(bell,al,.0085,.0095,.016,'z',D[0]+.099*x,D[1]+.099*y,-.2440,9);hexAt(bell,M.zincCut,[D[0]+.099*x,D[1]+.099*y,-.2360],V(0,0,1),.0050,.0058)},.7);
  const rodFeet=[[1.198,.2190],[1.268,.2030],[1.338,.2200]];
  for(const [x,y] of rodFeet)cyl(bell,al,.0105,.0125,.030,'z',x,y,-.2480,12);

  // ---- clutch. The engine already provides the ring gear and flywheel face at z = -0.198.
  const plate=make('disc','Clutch friction disc','The driven plate slides on the splines of the input shaft. The friction faces carry torque when clamped between flywheel and pressure plate.',[.08,.04,-.185]);
  const disc=rotor(plate,I,-.202);
  ring(disc,M.iron,.073,.115,.007,'z',0,0,0,44);
  ring(disc,M.steelDark,.014,.078,.004,'z',0,0,0,30);
  ring(disc,M.steel,.013,.028,.028,'z',0,0,0,24);
  radial(20,(x,y,a)=>{box(disc,M.rubber,.032,.0015,.0074,.095*x,.095*y,0,0,0,a+.12);cyl(disc,M.copper,.002,.002,.0076,'z',.082*x,.082*y,0,6)});
  radial(6,(x,y,a)=>{const g=grp(disc,.05*x,.05*y);g.rotation.z=a;box(g,M.iron,.021,.041,.014,0,0,0);for(let j=-2;j<=2;j++)torus(g,M.brass,.008,.0022,'y',0,.0062*j,0,8,3)});
  const clutch=make('clutch','Clutch pressure plate','A diaphragm spring presses the disc against the flywheel. Pressing the clutch pedal lifts the plate, allowing the engine to turn independently of the gearbox.',[.12,.19,-.33]);
  const cover=rotor(clutch,I), pressure=rotor(clutch,I);
  ring(pressure,M.iron,.070,.116,.011,'z',0,0,-.211,38);
  ring(cover,M.aluDark,.118,.125,.039,'z',0,0,-.203,38);
  ring(cover,M.steelDark,.092,.125,.006,'z',0,0,-.224,38);
  radial(18,(x,y,a,i)=>{
    box(cover,M.steel,.076,.009,.003,.061*x,.061*y,-.229,0,.0,a);
    if(!(i%3)) {box(cover,M.steelDark,.018,.027,.031,.121*x,.121*y,-.204,0,0,a);bolt(cover,M.zinc,.0045,.008,'z',.121*x,.121*y,-.231)}
  });
  const release=make('release','Hydraulic release bearing','The slave cylinder surrounds the input shaft. Fluid from the clutch pedal pushes the bearing against the centre of the spring, which frees the clutch.',[0,.19,-.41]);
  const thrust=rotor(release,I);
  ring(release,M.alu,.017,.037,.020,'z',...I,-.266,26);
  for(const a of [-1.9,.55]){const x=Math.cos(a),y=Math.sin(a);limb(release,M.alu,[[I[0]+.030*x,I[1]+.030*y,-.272,.005,.012],[I[0]+.050*x,I[1]+.050*y,-.273,.004,.009]],V(0,0,1),2,8);}
  rod(release,M.alu,[I[0]+.030,I[1]+.016,-.268],[I[0]+.070,I[1]+.032,-.270],.0065,10);
  ring(thrust,M.rubber,.017,.029,.019,'z',0,0,-.252,24);
  ring(thrust,M.steel,.019,.034,.008,'z',0,0,-.239,26);
  // clutch pipe: elbow on the front of the casing, then over the gearbox to the pedal cylinder on the bulkhead
  const cp=make('clutchpipe','Clutch hydraulic pipe','Carries fluid from the clutch pedal cylinder to the release bearing inside the bell housing. The elbow has the bleed screw used when changing the fluid.',[-.05,.25,.05]);
  rod(cp,M.plastic,[I[0]+.066,I[1]+.031,-.270],[1.5050,.4420,-.2790],.0075,10);
  cyl(cp,M.plasticGrey,.0100,.0100,.030,'y',1.5090,.4560,-.2800,14);cyl(cp,M.plasticGrey,.0125,.0125,.009,'y',1.5090,.4740,-.2800,14);
  rod(cp,M.zinc,[1.5090,.4430,-.2800],[1.5090,.4430,-.3080],.0070,10);nut(cp,M.zinc,.0078,.008,'z',1.5090,.4430,-.3060);rod(cp,M.rubber,[1.5090,.4430,-.3080],[1.5090,.4430,-.3200],.0050,8);
  pipe(cp,M.steelDark,[[1.5090,.4780,-.2800],[1.5090,.5300,-.2810],[1.4720,.5680,-.2840],[1.3600,.6000,-.2880],[1.2300,.6060,-.2860],[1.1000,.5950,-.2700],[.9860,.5650,-.2000],[.9820,.5650,.0600],[.9800,.5900,.1700],[.9660,.6200,.2050]],.0034,.035,7);
  tube(cp,M.hose,[[1.3300,.6030,-.2885],[1.2800,.6050,-.2875],[1.2300,.6060,-.2860],[1.1800,.6030,-.2790]],.0062,10,8);

  // ---- gear train
  const input=make('input','Gearbox input shaft','The clutch drives the central shaft. In neutral it can spin without turning either output shaft.',[.21,.08,-.4]);
  const out=make('output','Lower output shaft','This shaft carries first to fourth. Its pinion meshes directly with the final drive.',[.06,-.25,-.45]);
  const up=make('upper','Upper output shaft','The second, shorter path carries fifth and reverse. Sharing the final drive between two output shafts makes the gearbox compact.',[-.19,.26,-.42]);
  const inputSpin=rotor(input,I), outSpin=rotor(out,L), upSpin=rotor(up,U);
  cyl(inputSpin,M.steel,.013,.013,.298,'z',0,0,-.335,18);
  for(const g of [outSpin,upSpin]){
    cyl(g,M.steel,.015,.015,.205,'z',0,0,-.382,18);
    addMesh(g,gearGeo(PG,.024,16,.0036),M.steelDark,0,0,-.293);
  }
  for (const g of [inputSpin,outSpin,upSpin])for(const z of [-.480,-.319]){
    ring(g,M.iron,.016,.024,.009,'z',0,0,z,18);ring(g,M.steel,.015,.019,.006,'z',0,0,z,18);
  }
  const diffP=make('diff','Differential and crown wheel','The ring gear turns the carrier. The bevel gears inside let the front wheels travel different distances in a bend. This demonstration uses equal wheel speeds.',[-.32,-.14,-.22],{'Final drive':'4.25 to 1'});
  const diff=rotor(diffP,D);
  addMesh(diff,gearGeo(RG,.022,68,.0036),M.steelDark,0,0,-.293);
  ring(diff,M.iron,.064,.090,.013,'z',0,0,-.277,34);
  radial(10,(x,y)=>{bolt(diff,M.zinc,.005,.008,'z',x*.078,y*.078,-.268);bolt(diff,M.zinc,.004,.007,'z',x*.078,y*.078,-.307)});
  ring(diff,M.iron,.021,.047,.019,'z',0,0,-.247,26);ring(diff,M.iron,.021,.040,.020,'z',0,0,-.335,26);
  for(const s of [-1,1]){
    box(diff,M.iron,.018,.034,.065,s*.048,0,-.270);
    cyl(diff,M.steel,.011,.011,.053,'x',s*.025,0,-.272,10);
    cyl(diff,M.satin,.016,.023,.014,'x',s*.027,0,-.272,14);
    cyl(diff,M.steelDark,.025,.015,.016,'z',0,0,-.272+s*.02,16);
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
        ring(g,M.steelDark,.017,R*.83,.0014,'z',0,0,.0083*side,22);
        ring(g,M.brass,.017,.021,.002,'z',0,0,.009*side,16);
      }
      bake(g);
    };
    if(a)wheel(a,r,ni);
    wheel(b,r*Math.abs(ratio),no);
    trains.push({gear,ratio,a,b,m,freeInput:gear===3||gear===4});
  }
  const selection=make('selector','Synchronisers and forks','A fork slides each bronze synchroniser towards a gear. It matches speeds before the sleeve locks the free gear to its shaft.',[-.15,.35,-.33]);
  const sleeves=[];
  for (const [xy,z,first,second,rx,ry] of [[L,-.358,1,2,-.062,.030],[I,-.428,3,4,-.052,.034],[U,-.392,'R',5,-.040,.040]]){
    const sleeve=rotor(selection,xy,z), sz=first==='R'?.030:.011;
    ring(sleeve,M.brass,.017,.034,sz,'z',0,0,0,28);
    ring(sleeve,M.steelDark,.030,.038,.006,'z',0,0,0,28);
    box(sleeve,M.zinc,.011,.046,.006,-.040,0,0);
    limb(sleeve,M.zinc,[[-.038,.014,0,.003,.007],[rx*.7-.012,ry*.75,0,.003,.007],[rx,ry,0,.004,.008]],V(0,0,1),3,8);
    cyl(selection,M.steel,.004,.004,.140,'z',xy[0]+rx,xy[1]+ry,-.395,10);
    sleeves.push({sleeve,z,first,second,d:first==='R'?.03:.007});
    bake(sleeve);
  }

  // ---- selector turret on top of the casing, cable bracket and the two cables to the cabin lever
  const shifter=make('link','Gear selector turret and cables','One cable picks a gate and the other engages the gear. The heavy cylinder on the lever smooths the change, and the switch on the front of the housing turns on the reversing lights. The cabin lever and this selector move together.',[-.21,.39,-.04]);
  const sx=1.292,sz=-.372;
  pressing(shifter,al,roundPoly([[1.236,-.316,.014],[1.346,-.316,.014],[1.350,-.400,.016],[1.322,-.436,.016],[1.240,-.428,.014]],4),.470,.5180,.004);
  pressing(shifter,al,roundPoly([[1.258,-.340,.012],[1.326,-.340,.012],[1.326,-.410,.012],[1.258,-.410,.012]],4),.5160,.5640,.007);
  for(const [x,z] of [[1.246,-.326],[1.337,-.326],[1.341,-.402],[1.316,-.427],[1.247,-.419]])hexAt(shifter,M.zinc,[x,.5180,z],V(0,1,0),.0056,.0062);
  for(const z of [-.342,-.360,-.378])sph(shifter,al,.0078,1.3400,.5175,z,10);
  hexAt(shifter,M.steelDark,[1.2720,.5640,-.3980],V(0,1,0),.0100,.0100,.004); // breather plug
  // reversing light switch with its plug and lead
  cyl(shifter,al,.0125,.0135,.010,'x',1.3300,.5420,-.3860,14);nut(shifter,M.steel,.0115,.012,'x',1.3400,.5420,-.3860);cyl(shifter,M.plastic,.0085,.0085,.018,'x',1.3540,.5420,-.3860,14);rbx(shifter,M.plastic,.022,.015,.017,.003,1.3720,.5420,-.3860);
  tube(shifter,M.wire,[[1.3820,.5420,-.3860],[1.3980,.5425,-.3865],[1.4120,.5490,-.3890],[1.4240,.5555,-.3910]],.0026,10,5); // joins the engine loom
  // gear engaging lever: shaft, weight and arm with the cable pin
  const arm=dyn(grp(shifter,sx,.578,sz));
  cyl(arm,M.steel,.0070,.0070,.030,'y',0,-.012,0,14);lathe(arm,M.steelDark,[[.0005,-.0040],[.0190,-.0040],[.0205,-.0020],[.0205,.0170],[.0190,.0190],[.0110,.0190],[.0100,.0165],[.0005,.0165]],'y',0,0,0,26);
  limb(arm,M.steelDark,[[.004,.0015,-.012,.0045,.012],[.012,.0015,-.034,.0040,.013],[.004,.0015,-.050,.0040,.010]],V(0,1,0),6,10,.6);
  cyl(arm,M.steel,.0040,.0040,.022,'y',0,.014,-.048,10);
  const gate=dyn(grp(shifter,sx-.004,.556,-.3300)); // gate lever beside it
  cyl(gate,M.steelDark,.0090,.0090,.018,'z',0,0,0,16);limb(gate,M.steelDark,[[0,.004,0,.0042,.0095],[0,.022,.002,.0036,.0075],[0,.038,.003,.0036,.0075]],V(0,0,1),4,8,.6);cyl(gate,M.steel,.0038,.0038,.020,'z',0,.038,.006,10);
  // pressed bracket bolted across the casing, with a large rubber bush for each cable
  const bx=1.206,bush1=V(bx,.594,-.420),bush2=V(bx,.594,-.324);
  extrude(shifter,M.steelDark,shape(roundPoly([[.446,.500,.008],[.300,.500,.008],[.298,.606,.018],[.350,.612,.018],[.358,.572,.016],[.386,.572,.016],[.394,.612,.018],[.446,.606,.018]],4)),.0035,'x',bx,0,0);
  for(const z of [-.330,-.414]){rbx(shifter,M.steelDark,.044,.0035,.030,.001,bx+.020,.5015,z);hexAt(shifter,M.zinc,[bx+.030,.5030,z],V(0,1,0),.0062,.0065);}
  const links=[];
  for(const [b,host,ball,vert] of [[bush1,arm,V(0,.021,-.048),true],[bush2,gate,V(0,.038,.012),false]]){
    lathe(shifter,M.plastic,[[.0080,-.0200],[.0165,-.0195],[.0180,-.0160],[.0180,-.0040],[.0155,-.0030],[.0155,.0030],[.0180,.0040],[.0180,.0140],[.0160,.0180],[.0080,.0190]],'x',b.x,b.y,b.z,22);
    ring(shifter,M.zinc,.0180,.0190,.004,'x',b.x-.010,b.y,b.z,22);
    const sleeve=dyn(grp(shifter,b.x,b.y,b.z)),wire=dyn(grp(shifter,b.x,b.y,b.z)),tip=dyn(grp(shifter)),pr=[[.0105,.018]];
    for(let i=0;i<=12;i++)pr.push([i%2?.0074:.0104,.0205+i*.0026]);
    pr.push([.0055,.055],[.0032,.056]);
    lathe(sleeve,M.rubber,pr,'z',0,0,0,14);
    cyl(wire,M.steel,.0030,.0030,1,'z',0,0,.5,8);
    cyl(tip,M.plastic,.0098,.0105,.0130,vert?'y':'z',0,0,0,16);cyl(tip,M.plasticGrey,.0060,.0060,.0030,vert?'y':'z',0,vert?.0078:0,vert?0:.0078,12);rod(tip,M.plastic,[-.008,0,0],[-.022,0,0],.0052,10);
    for(const g of [sleeve,wire,tip])bake(g);
    links.push({sleeve,wire,tip,b,host,ball});
  }
  for(const s of [-1,1])pipe(shifter,M.hose,[[bx-.018,.594,s<0?-.420:-.324],[1.120,.594,s<0?-.418:-.328],[1.020,.572,-.330+s*.024],[.960,.500,-.190+s*.022],[.905,.455,-.095+s*.024],[.760,.418,s*.024],[.540,.400,s*.024],[.230,.416,s*.024]],.0065,.060,8);

  // ---- left gearbox mount: rubber pad under the battery shelf, and the arm that hangs the gearbox from it
  const mount=make('mount','Left gearbox mount','The gearbox hangs from this round rubber pad under the battery shelf. The four-legged alloy arm bolts to the top of the casing, and the pad keeps vibration out of the body.',[0,.19,-.51]);
  const px=1.402,pz=-.452,pt=.5275;
  pressing(mount,M.steelDark,roundPoly([[1.336,-.396,.014],[1.468,-.396,.014],[1.482,-.500,.02],[1.482,-.552,.010],[1.322,-.552,.010],[1.322,-.500,.02]],4),pt,pt+.004,.0012);
  for(const x of [1.350,1.454]){rbx(mount,M.steelDark,.034,.062,.005,.0015,x,pt-.029,-.5490);rbx(mount,M.steelDark,.040,.005,.030,.0015,x,.4715,-.5360);hexAt(mount,M.zinc,[x,.4740,-.5300],V(0,1,0),.0078,.0085);}
  lathe(mount,M.rubber,[[.0120,.486],[.0360,.4865],[.0440,.4930],[.0470,.5040],[.0500,.5200]],'y',px,0,pz,30);lathe(mount,M.steelDark,[[.0500,.5030],[.0560,.5040],[.0575,.5090],[.0575,.5265],[.0500,.5275]],'y',px,0,pz,32);
  hexAt(mount,M.zinc,[px,pt+.0030,pz],V(0,1,0),.0115,.0060);
  lathe(mount,M.alu,[[.0005,.4470],[.0230,.4480],[.0255,.4530],[.0230,.4780],[.0205,.4860],[.0005,.4865]],'y',px,0,pz,20);
  for(const [x,y,z] of feet){
    limb(mount,M.alu,[[px+(x-px)*.12,.4640,pz+(z-pz)*.12,.0130,.0150],[(px+x)/2,(.4640+y+.006)/2+.006,(pz+z)/2,.0095,.0125],[x,y+.0100,z,.0065,.0135]],V(0,1,0),5,10,.65);
    hexAt(mount,M.zinc,[x,y+.0160,z],V(0,1,0),.0078,.0080);
  }

  // ---- lower torque rod: alloy bracket on the differential housing, rod running back into the front subframe
  const tb=make('rodbracket','Lower torque rod bracket','Cast alloy arm bolted along the bottom of the differential housing. The lower torque rod bolts to its back end and runs into the front subframe, which stops the engine and gearbox rocking when you pull away or brake.',[-.02,-.22,.12]);
  const zb=-.2240,bo=roundPoly([[1.150,.2360,.014],[1.184,.2420,.010],[1.214,.2300,.02],[1.268,.2160,.03],[1.322,.2340,.02],[1.352,.2340,.014],[1.354,.2060,.014],[1.300,.1880,.03],[1.210,.1840,.03],[1.152,.2060,.014]],4);
  extrude(tb,M.alu,shape(bo,[roundPoly([[1.226,.2120,.004],[1.262,.2020,.004],[1.216,.1980,.004]],3),roundPoly([[1.284,.2030,.004],[1.318,.2180,.004],[1.322,.2070,.004]],3)]),.016,'z',0,0,zb,.0015);
  for(const [x,y] of rodFeet)hexAt(tb,M.zinc,[x,y,zb+.0095],V(0,0,1),.0088,.0085);
  const rodPart=PARTS.get('eng_torquerod');
  if(rodPart){ // the rod itself belongs to engine.js: refit it between this bracket and the subframe pocket
    for(const c of [...rodPart.children])rodPart.remove(c);
    const g=grp(rodPart,...E.PT_POS.map(n=>-n)),z=-.2000;
    limb(g,M.alu,[[1.150,.2190,z,.0170,.0105],[1.128,.2160,z,.0165,.0105],[1.108,.2130,z+.002,.0190,.0150],[1.094,.2115,z+.002,.0190,.0240]],V(0,1,0),8,12,.6);
    cyl(g,M.alu,.0170,.0170,.022,'z',1.1680,.2210,z,18);limb(g,M.alu,[[1.168,.2210,z,.0160,.0100],[1.150,.2190,z,.0170,.0105]],V(0,1,0),2,10,.6);
    hexAt(g,M.zinc,[1.1680,.2210,z+.0110],V(0,0,1),.0092,.0090);
    ring(g,M.alu,.0225,.0275,.040,'y',1.0720,.2110,z+.002,26);ring(g,M.rubber,.0080,.0225,.038,'y',1.0720,.2110,z+.002,22);
    cyl(g,M.steelDark,.0080,.0080,.052,'y',1.0720,.2090,z+.002,12);hexAt(g,M.steelDark,[1.0720,.1810,z+.002],V(0,-1,0),.0105,.0095);
  }
  for(const g of [disc,pressure,cover,thrust,inputSpin,outSpin,upSpin,diff,arm,gate])bake(g);

  // ---- driveshafts, in car coordinates; they follow the actual steering knuckles
  const zj=.372;
  const support=make('support','Intermediate shaft support bearing','This bracket, bolted to the back of the engine, carries a ball bearing that supports the long shaft, so both driveshafts can be the same length.',[-.2,-.09,.3]);
  ring(support,M.alu,.0265,.0365,.028,'z',...D,.342,26);ring(support,M.steelDark,.0215,.0265,.016,'z',...D,.342,24);ring(support,M.steel,.0125,.0165,.016,'z',...D,.342,20);ring(support,M.rubber,.0165,.0215,.013,'z',...D,.342,20);
  for(const [x,y] of [[1.2880,.3560],[1.2300,.3720]]){limb(support,M.alu,[[D[0]+(x-D[0])*.7,D[1]+(y-D[1])*.45,.342,.0110,.0110],[x,y,.340,.0095,.0110],[x+.018,y+.018,.338,.0090,.0110]],V(0,0,1),4,10,.65);hexAt(support,M.steelDark,[x-.002,y,.3500],V(0,0,1),.0072,.0080);}
  const ext=make('extension','Right intermediate shaft','The gearbox sits on the left. This supported extension takes drive across the back of the engine to the right inner CV joint.',[-.06,-.25,.16]);
  const bar=rotor(ext,D);
  lathe(bar,M.steel,[[.0005,-.232],[.0145,-.232],[.0145,-.196],[.0125,-.190],[.0125,.316],[.0155,.322],[.0155,.352],[.0200,.356],[.0200,.366],[.0125,.368]],'z',0,0,0,16);
  ring(bar,M.steelDark,.0125,.0185,.010,'z',0,0,-.184,16);
  bake(bar);
  const axles=[];
  for(const s of [-1,1]){
    const key=s>0?'fr':'fl',name=s>0?'Right':'Left';
    const shaft=make('shaft_'+key,name+' front driveshaft','The driveshaft transmits torque through a plunging inner joint to an outer CV joint that follows the steering.',[.08,-.18,.32*s],null,root);
    const cv=make('cv_'+key,name+' outer CV joint','The outer constant velocity joint can transmit drive with the wheels turned. A concertina boot keeps grease in and dirt out.',[.14,-.06,.42*s],null,root);
    // the outer joint is centred on the steering axis, so it only turns, never moves, when you steer
    const start=V(...D,zj*s),pivot=dyn(grp(shaft,...start.toArray())),spin=dyn(grp(pivot)),outer=dyn(grp(cv)),hub=dyn(grp(outer));
    const end=V(1.3265,.3184,.6886*s),length=end.distanceTo(start);
    lathe(spin,M.iron,[[.0005,-.004],[.0230,-.004],[.0260,.002],[.0390,.008],[.0420,.014],[.0420,.056],[.0405,.060]],'z',0,0,0,22);
    lathe(spin,M.steelDark,[[.0132,.10],[.0132,length*.42],[.0148,length*.44],[.0148,length*.60],[.0132,length*.62],[.0132,length-.02]],'z',0,0,0,14);
    ring(spin,M.rubber,.0148,.0235,.032,'z',0,0,length*.52,18);
    for(const [z0,r0,len,f,d] of [[.050,.0425,.090,6,1],[length-.004,.0445,.084,5,-1]]){
      const prof=[[r0,0],[r0+.0008,.004],[r0+.0008,.012]],q=(len-.028)/f;
      for(let j=0;j<f;j++){const k=j/f;prof.push([lerp(r0-.006,.0165,k),.016+j*q],[lerp(r0+.0015,.0215,k),.0195+j*q],[lerp(r0+.0010,.0210,k),.0220+j*q]);}
      prof.push([.0162,len-.010],[.0162,len]);
      const boot=lathe(spin,M.rubber,prof,'z',0,0,z0,20);if(d<0)boot.rotation.y=Math.PI;
      ring(spin,M.zinc,r0+.0008,r0+.0018,.006,'z',0,0,z0+.008*d,20);ring(spin,M.zinc,.0162,.0172,.005,'z',0,0,z0+(len-.005)*d,16);
    }
    // bell on the wheel side of the boot and the splined stub through the hub bearing
    lathe(hub,M.iron,zprof([[.0360,-.0140],[.0452,-.0130],[.0465,-.0080],[.0455,.0060],[.0380,.0130],[.0265,.0165],[.0245,.0200],[.0170,.0205],[.0170,.0300],[.0145,.0320],[.0145,.1280],[.0005,.1290]],s),'z',0,0,0,24);
    ring(hub,M.steelDark,.0455,.0478,.0080,'z',0,0,s*-.0040,24);
    for(let j=0;j<6;j++){const a=j*TAU/6;sph(hub,M.steel,.008,.030*Math.cos(a),.030*Math.sin(a),-s*.006,7)}
    bake(spin);bake(hub);axles.push({key,start,end,pivot,spin,outer,hub,length,s});
  }

  const axis=V(0,0,1),yAxis=V(0,1,0),vec=V(),turn=V(),ballPos=V();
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
    // selector levers: one turns to engage, the other picks the gate and lifts the shaft; the cable ends follow both
    arm.rotation.y=gear==='N'?0:([1,3,5].includes(+gear)?.34:-.34);
    gate.rotation.z=[1,2].includes(+gear)?-.26:(+gear===5||gear==='R'?.26:0);
    arm.position.y=.578+gate.rotation.z*.030;
    for(const l of links){
      ballPos.copy(l.ball).applyEuler(l.host.rotation).add(l.host.position);
      l.tip.position.copy(ballPos);const len=vec.subVectors(ballPos,l.b).length();vec.divideScalar(len);
      l.wire.quaternion.setFromUnitVectors(axis,vec);l.wire.scale.z=len;l.sleeve.quaternion.copy(l.wire.quaternion);
      l.tip.quaternion.setFromAxisAngle(yAxis,Math.atan2(-vec.z,vec.x));
    }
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
