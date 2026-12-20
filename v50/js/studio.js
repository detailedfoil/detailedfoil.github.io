// A procedural photographic studio. Horizontal light banks bring out the
// shoulder line in dark paint. No downloaded maps or other art are needed.
import {THREE, canvasTex, clamp, smooth} from './core.js';

export function lighting(renderer) {
  const w=768,h=384,pixels=new Uint16Array(w*h*4),half=THREE.DataUtils.toHalfFloat;
  for(let j=0;j<h;j++){
    const v=(j+.5)/h, y=Math.sin((v-.5)*Math.PI);
    const box=(q,centre,width,blur)=>smooth(clamp((width+blur-Math.abs(q-centre))/(2*blur),0,1));
    for(let i=0;i<w;i++){
      const u=(i+.5)/w, k=(j*w+i)*4;
      const banks = box(u,.23,.132,.014)+box(u,.73,.138,.018)+box(u,.47,.045,.008)+box(u,.965,.025,.003);
      const strip=box(v,.582,.029,.013)*banks;
      const roof=box(v,.796,.055,.026)*(box(u,.25,.129,.058)+box(u,.75,.11,.047));
      const rim=box(v,.655,.078,.031)*(box(u,.04,.025,.008)+box(u,.537,.051,.011));
      const floor=.42*box(v,.24,.22,.043);
      const base=.07+floor+.48*Math.max(0,y)+.24*box(v,.516,.036,.032);
      // Broad softboxes and a narrow low strip reveal the side swage in black paint.
      const wall=box(v,.526,.016,.009)*(box(u,.25,.208,.014)+box(u,.75,.208,.014));
      const kicker=box(v,.415,.037,.011)*banks;
      const level=base*.42+strip*1.62+roof*1.55+rim*1.55+wall*.49+kicker*.55;
      pixels[k]=half(level*.94+floor*.044);pixels[k+1]=half(level*.992+floor*.025);pixels[k+2]=half(level*1.08);pixels[k+3]=half(1);
    }
  }
  const tex=new THREE.DataTexture(pixels,w,h,THREE.RGBAFormat,THREE.HalfFloatType);
  tex.mapping=THREE.EquirectangularReflectionMapping;tex.needsUpdate=true;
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
