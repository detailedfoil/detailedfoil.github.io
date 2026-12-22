// Studio lighting and backdrop, all generated. No downloaded maps or other art are needed.
import {THREE, canvasTex, clamp, lerp, smooth} from './core.js';

// The reflections come from a simple photo studio worked out ray by ray: a room with long ceiling softboxes,
// a pale sweep behind the car and a floor that darkens towards it. Straight panels give the paint
// straight, crisp highlights, so the shoulder line and bonnet creases read clearly.
const ROOM={x:9,z:7,floor:-.72,ceil:3.6};
const soft=(q,centre,half,blur)=>smooth(clamp((half+blur-Math.abs(q-centre))/(2*blur),0,1));
function studio(dx,dy,dz){
  const tx=ROOM.x/Math.abs(dx||1e-6),tz=ROOM.z/Math.abs(dz||1e-6),ty=(dy>0?ROOM.ceil:ROOM.floor)/(dy||1e-6);
  const t=Math.min(tx,tz,ty),x=dx*t,y=dy*t,z=dz*t;
  if(t===ty&&dy>0){
    // ceiling: a broad centre panel and one long strip above each side of the car
    const along=soft(x,0,4.7,.35);
    return [.1+along*(2.6*soft(z,0,.62,.12)+5.2*soft(Math.abs(z),2.75,.5,.1)),0];
  }
  if(t===ty){
    // floor: shaded close to the car, a little brighter towards the sweep
    const r=Math.hypot(x/2.6,z/1.25);
    return [.035+.13*smooth(clamp((r-.75)/2.6,0,1)),1];
  }
  const h=(y-ROOM.floor)/(ROOM.ceil-ROOM.floor),side=t===tz;
  // walls: dark skirting, a soft glow at window height, dark again near the ceiling
  let v=.1+.5*soft(h,.36,.05,.13)+.1*soft(h,.7,.12,.1);
  // long strip lights on the side walls, taller soft boxes at the ends
  if(side)v+=2.5*soft(h,.5,.055,.015)*soft(x,0,6.6,.4);
  else v+=2.2*soft(h,.5,.16,.03)*soft(Math.abs(z),2.6,1.15,.15);
  return [v,0];
}
export function lighting(renderer) {
  const w=1024,h=512,pixels=new Uint16Array(w*h*4),half=THREE.DataUtils.toHalfFloat,one=half(1);
  for(let j=0;j<h;j++){
    const lat=((j+.5)/h-.5)*Math.PI,y=Math.sin(lat),c=Math.cos(lat);
    for(let i=0;i<w;i++){
      const a=((i+.5)/w-.5)*2*Math.PI,k=(j*w+i)*4,[v,warm]=studio(Math.cos(a)*c,y,Math.sin(a)*c);
      pixels[k]=half(v*(warm?.985:.965));pixels[k+1]=half(v*.99);pixels[k+2]=half(v*(warm?1.0:1.045));pixels[k+3]=one;
    }
  }
  const tex=new THREE.DataTexture(pixels,w,h,THREE.RGBAFormat,THREE.HalfFloatType);
  tex.mapping=THREE.EquirectangularReflectionMapping;tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.needsUpdate=true;
  const pmrem=new THREE.PMREMGenerator(renderer);
  const env=pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose();tex.dispose();
  return env;
}

export function background(night=false){
  return canvasTex(8,512,(g,w,h)=>{
    const gr=g.createLinearGradient(0,0,0,h);
    const colors=night?['#0c131f','#1b2533','#273141','#141c2a']:['#c3cdd6','#f2f5f7','#e0e6ea','#b9c5d0'];
    [0,.42,.63,1].forEach((v,i)=>gr.addColorStop(v,colors[i]));
    g.fillStyle=gr;g.fillRect(0,0,w,h);
  });
}
