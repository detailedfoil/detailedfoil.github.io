// A small turntable and part catalogue for restricted browsers.
// All pictures and catalogue entries come from the same procedural model.
export async function gallery(reason){
  const $=id=>document.getElementById(id);
  const data=[
    ['spin0','Exterior','Drag left or right to rotate the car.'],
    ['open','Doors open','The four doors, fuel flap, bonnet and tailgate each have their own pivot.'],
    ['bay','Engine bay','The black inlet manifold sweeps over the top of the engine and doubles as its cover.'],
    ['section','Cutaway','The five pistons share a crankshaft. Red edges show the section through the block.'],
    ['timing','Timing belt','The toothed belt turns both camshafts at half crank speed.'],
    ['gearbox','Gearbox','Third gear is highlighted in blue in the M56 five-speed manual.'],
    ['drive','Powertrain','The differential sends drive to the two front hubs through jointed shafts.'],
    ['interior','Cabin','The driver sits on the right, beside the thin centre console.'],
    ['driver','Driver\'s seat','The view from behind the wheel, with the two dials and the slim console.'],
    ['console','Centre console','The floating panel, five-speed lever and handbrake.'],
    ['seats','Front seat','Dark cloth seats with stitched bolsters.'],
    ['bench','Rear seats','The rear bench folds in two parts to extend the boot.'],
    ['boot','Boot','A compact spare sits under the load floor.'],
    ['under','Underneath','The exhaust follows the centre tunnel towards the rear silencer.'],
    ['brakes','Front brake','The caliper clamps the pads against the disc.'],
    ['exploded','Exploded','The body panels lift away to reveal the cabin and mechanical assemblies.'],
    ['dark','Night lights','Rear lamp clusters wrap around the shoulders and climb beside the tailgate.']
  ];
  const css=document.createElement('link');css.rel='stylesheet';css.href='views.css';document.head.append(css);
  $('sheet').classList.remove('open');$('tour').classList.remove('open');$('info').classList.remove('open');
  document.body.className='flat';
  $('gauges').innerHTML='<button id="mode" title="About rendered views"><span></span> Rendered views <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.3"/></svg></button>';
  $('guide').innerHTML='<svg viewBox="0 0 24 24"><path d="M7 6h14M7 12h14M7 18h14M3 6h.1M3 12h.1M3 18h.1"/></svg>Parts';
  const reel=document.createElement('div');
  reel.id='reel';reel.innerHTML='<div id="surface"><img id="frame" alt="" draggable="false"></div>';
  document.body.prepend(reel);
  const surface=$('surface'),img=$('frame'),tabs=$('tabs'),sheet=$('sheet'),body=$('sheet-b');
  tabs.innerHTML='';
  let index=0,angle=0,magnify=1,dx=0,dy=0,last=null,touches=new Map(),lastDist=0,cache={},pending=0;
  const source=id=>'views/'+id+'.webp';
  const wrap=(a,n)=>(a%n+n)%n;
  const spinSrc=()=>source('spin'+angle);
  const apply=()=>{
    const maxX=surface.offsetWidth*(magnify-1)/2,maxY=surface.offsetHeight*(magnify-1)/2;
    dx=Math.min(maxX,Math.max(-maxX,dx));dy=Math.min(maxY,Math.max(-maxY,dy));
    img.style.transform='translate('+dx+'px,'+dy+'px) scale('+magnify+')';
  };
  function paint(src){
    const id=++pending;
    const object=cache[src]??=new Image();
    object.onload=()=>{if(pending===id)img.src=src;};
    if(!object.src)object.src=src;
    if(object.complete&&object.naturalWidth)img.src=src;
  }
  function preload(){
    for(const j of [1,-1,2,-2,3,-3]){
      const url=source('spin'+wrap(angle+j,48));
      if(!cache[url]){const x=cache[url]=new Image();x.src=url;}
    }
  }
  const turn=delta=>{
    angle=wrap(angle+delta,48);paint(spinSrc());preload();
  };
  function change(n){
    index=wrap(n,data.length);angle=0;dx=dy=0;magnify=1;apply();
    const [file,name,note]=data[index];
    surface.classList.toggle('inset',['interior','driver','console','seats','bench','boot','under','dark','bay','brakes'].includes(file));
    img.alt='Black 2004 Volvo V50 2.4i, '+name;
    if(img.getAttribute('src')===null)img.src=source(file);
    paint(source(file));
    $('shot-label').textContent=name+(index===0?'  360°':'');
    $('hint').textContent=note;
    for(const [i,x] of Array.from(tabs.children).entries()){
      x.setAttribute('aria-pressed',String(i===index));
      if(i===index)x.scrollIntoView({behavior:'smooth',block:'nearest',inline:'nearest'});
    }
    if(!index)preload();
  }
  for(const [i,[file,name]] of data.entries()){
    const bt=document.createElement('button');
    bt.className='thumb';bt.innerHTML='<img loading="lazy" alt="" src="'+source(file)+'"><span>'+name+'</span>';
    bt.onclick=()=>{dismiss();change(i);};tabs.appendChild(bt);
  }
  const dismiss=()=>{sheet.classList.remove('open');document.body.classList.remove('busy');};
  function panel(title){
    sheet.classList.add('open');document.body.classList.add('busy');
    $('sheet-t').textContent=title;body.innerHTML='';sheet.scrollTop=0;
  }
  $('mode').onclick=()=>{
    panel('About rendered views');
    const p=document.createElement('p');p.className='note';
    p.textContent=reason+' in this browser. Drag to rotate the exterior, pinch or scroll to zoom, or choose a detail below. The parts catalogue is available here too.';
    body.append(p);
    body.insertAdjacentHTML('beforeend','<p class="note">For free orbit, running engine, part removal and the guided tour, open this page in a browser with WebGL 2 enabled.</p><button class="btn pri" id="retry">Retry 3D</button>');
    $('retry').onclick=()=>location.reload();
    const handover=document.createElement('button');
    handover.className='btn';handover.textContent='Project handover';
    handover.onclick=()=>{location.href='./handover.html'};
    body.append(handover);
  };
  let parts;
  $('guide').onclick=async()=>{
    if(sheet.classList.contains('open')&&$('search')){dismiss();return;}
    panel('Parts catalogue');
    body.innerHTML='<input type="search" id="search" placeholder="Find a part or system" aria-label="Find a part or system"><div id="count" class="lbl">Loading parts</div><div id="matches"></div>';
    const q=$('search'),count=$('count'),results=$('matches');
    try{
      parts??=await fetch('views/parts.json').then(r=>r.json());
    }catch{count.textContent='Could not load the parts list. Reopen to retry.';return;}
    const fill=()=>{
      const term=q.value.trim().toLowerCase();
      const rows=parts.filter(o=>(o.name+' '+o.group+' '+o.desc).toLowerCase().includes(term));
      results.innerHTML='';count.textContent=rows.length+' of '+parts.length+' parts and assemblies';
      for(const o of rows){
        const card=document.createElement('details');
        const head=document.createElement('summary');head.textContent=o.name;card.append(head);
        const group=document.createElement('small');group.textContent=o.group;card.append(group);
        const desc=document.createElement('p');desc.className='note';desc.textContent=o.desc;card.append(desc);
        for(const [key,value] of Object.entries(o.specs||{})){
          const line=document.createElement('div');line.className='spec';line.textContent=key+'  ·  '+value;card.append(line);
        }
        results.append(card);
      }
    };
    q.oninput=fill;fill();
  };
  $('sheet-x').onclick=dismiss;
  $('home').onclick=()=>{dismiss();change(0);};
  $('prev').onclick=()=>change(index-1);$('next').onclick=()=>change(index+1);
  $('shot-label').onclick=()=>{if(!index)turn(6);else change(0);};
  function coords(e){return [e.clientX,e.clientY];}
  reel.addEventListener('pointerdown',e=>{
    if(sheet.classList.contains('open')){dismiss();return;}
    reel.setPointerCapture(e.pointerId);touches.set(e.pointerId,coords(e));last=coords(e);lastDist=0;
  });
  reel.addEventListener('pointermove',e=>{
    if(!touches.has(e.pointerId)||!last)return;
    touches.set(e.pointerId,coords(e));const [x,y]=coords(e);
    if(touches.size===2){
      const [a,b]=touches.values(),d=Math.hypot(a[0]-b[0],a[1]-b[1]);
      if(lastDist)magnify=Math.min(4,Math.max(1,magnify*d/lastDist));
      lastDist=d;apply();last=[x,y];
    }else if(magnify>1){dx+=x-last[0];dy+=y-last[1];last=[x,y];apply();}
    else if(index===0){
      const delta=Math.trunc((x-last[0])/Math.max(7,innerWidth/65));
      if(delta){turn(-delta);last=[x,y];}
    }
  });
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])reel.addEventListener(ev,e=>{
    if(!touches.has(e.pointerId))return;
    if(ev==='pointerup'&&last&&!lastDist&&index&&magnify===1&&Math.abs(e.clientX-last[0])>56)change(index+Math.sign(last[0]-e.clientX));
    touches.delete(e.pointerId);last=null;lastDist=0;
  });
  reel.onwheel=e=>{e.preventDefault();magnify=Math.min(4,Math.max(1,magnify*Math.exp(-e.deltaY*.0018)));apply();};
  reel.ondblclick=()=>{dx=dy=0;magnify=magnify>1?1:1.9;apply();};
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape')dismiss();
    if(e.target.tagName==='INPUT')return;
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      const dir=e.key==='ArrowLeft'?-1:1;
      if(index===0&&!e.shiftKey)turn(dir);else change(index+dir);
    }
  });
  change(0);
}
