// User interface: tabs and panels, part info card, picking, engine sound, adaptive quality.
import { THREE, M, SYS, SYSTEM_LIST, PARTS, clamp, lerp } from './core.js';
import * as LOG from './log.js';
import { startGame, gameJobs, forgetJob, starsFor, clockText } from './game.js';

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  }
  for (const k of [].concat(kids)) if (k) e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
  return e;
};
const ICON = {
  view: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  parts: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  engine: '<rect x="5" y="8" width="11" height="9" rx="1"/><path d="M16 11h3v4h-3M8 8V5h5v3M2 11h3v4H2"/>',
  drive: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M12 14v7M10.2 11 3.5 9M13.8 11l6.7-2"/>',
  body: '<path d="M3 15l2-5c.5-1.3 1.5-2 3-2h8c1.5 0 2.5.7 3 2l2 5v3H3z"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/>',
  explode: '<rect x="9" y="9" width="6" height="6"/><path d="M3 3l4 4M21 3l-4 4M3 21l4-4M21 21l-4-4"/>',
  lift: '<path d="M4 20V4M20 20V4M4 12h16M9 8l3-3 3 3M9 16l3 3 3-3"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  flow: '<path d="M3 8c3-4 6-4 9 0s6 4 9 0M3 16c3-4 6-4 9 0s6 4 9 0"/>',
  jobs: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
};

export function initUI(APP) {
  const { state, view, lift, camera, controls, renderer, VIEWS } = APP;
  const canvas = renderer.domElement;
  let selected = null;
  const sysName = Object.fromEntries(SYSTEM_LIST.map(([id, n]) => [id, n]));
  const sysColor = Object.fromEntries(SYSTEM_LIST.map(([id, , c]) => [id, c]));
  view.explodeSys = Object.fromEntries(SYSTEM_LIST.map(([id]) => [id, true]));

  // ------------------------------------------------------------ toast
  let toastT = 0;
  const toast = (msg, ms = 2200) => { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); };

  // ------------------------------------------------------------ sheet + tabs
  const tabs = [
    ['view', 'View'], ['parts', 'Parts'], ['engine', 'Engine'], ['drive', 'Drive'], ['body', 'Doors'], ['flow', 'Flow'], ['jobs', 'Jobs'], ['explode', 'Explode'], ['lift', 'Lift'], ['more', 'More'],
  ];
  let openTab=null,job=null,step=-1,blipT,engineDisplay=null;
  const presets=[['front34','Front three-quarter'],['rear34','Rear three-quarter'],['side','Side profile'],['front','Front'],['rear','Rear'],['top','Top'],['bay','Engine bay'],['engine','Engine detail'],['section','Engine cutaway'],['timing','Timing belt'],['gearbox','Inside the M56'],['drive','Powertrain'],
    ['interior','Cabin'],['driver',"Driver's seat"],['console','Centre console'],['seats','Front seat'],['bench','Rear seats'],
    ['boot','Boot'],['wheel','Front wheel'],['under','Underneath']];
  const sceneName=()=>view.flow?APP.FLOWS[view.flow].name:presets.find(x=>x[0]===view.current)?.[1]||'Part detail';
  const labelView=()=>{
    $('shot-label').textContent=sceneName();
    document.body.classList.toggle('night',!!(view.dark||view.flow));
    document.body.classList.toggle('workshop',!!(view.workshop||lift.target));
    document.body.classList.toggle('busy',!!(openTab||selected||step>=0));
  };
  const go=(name)=>{
    closeInfo();APP.setFlow(null);
    if(view.mode==='isolated'||!SYS.body.visible&&name!=='gearbox')APP.showAll();
    if(!['bay','engine'].includes(name))state.doorTarget.bonnet=0;
    if(name!=='boot')state.doorTarget.tailgate=0;
    if(VIEWS[name]?.mode)APP.setDims(false);
    APP.setView(name);labelView();
  };
  const cycle=(dir)=>go(presets[(presets.findIndex(x=>x[0]===view.current)+dir+presets.length)%presets.length][0]);
  $('prev').onclick=()=>cycle(-1);$('next').onclick=()=>cycle(1);
  $('shot-label').onclick=()=>toggleTab('view');
  $('guide').onclick=()=>tour.start();
  $('home').onclick=()=>reset();
  const coverIds=['eng_cover','eng_tcover','eng_tcovertop','eng_camcover','int_manifold'];
  const byId=id=>PARTS.get(id);
  function neutral(){
    clearTimeout(blipT);APP.setFlow(null);
    Object.assign(state,{running:false,starting:0,throttle:0,gear:'N',shift:null,clutch:0,brake:0,wipers:0,steerTarget:0,wheelSpeed:0,rpm:0,speedKmh:0,timeScale:.12});
    for(const k of Object.keys(state.lights))state.lights[k]=0;
    for(const k of Object.keys(state.doorTarget))state.doorTarget[k]=0;
    for(const k of Object.keys(view.explodeSys))view.explodeSys[k]=true;
    lift.target=0;controls.autoRotate=false;view.explodeTarget=0;view.workshop=false;
    APP.setDims(false);APP.setGhost(false);APP.showAll();APP.setDark(false);
  }
  function reset(){
    closeInfo();step=-1;job=null;toggleTab(null);$('tour').classList.remove('open');
    neutral();go('front34');
  }
  const sheet = $('sheet'), sheetB = $('sheet-b'), sheetT = $('sheet-t');
  const tabBtns = {};
  for (const [id, label] of tabs) {
    const b = el('button', { class: 'tab', 'aria-label': label }, []);
    b.innerHTML = '<svg viewBox="0 0 24 24">' + ICON[id] + '</svg>' + label;
    b.addEventListener('click', () => toggleTab(id));
    $('tabs').appendChild(b); tabBtns[id] = b;
  }
  $('sheet-x').addEventListener('click', () => toggleTab(null));
  function toggleTab(id) {
    if(step>=0) {step=-1;$('tour').classList.remove('open');neutral();go('front34');}
    if(job){job=null;closeInfo();neutral();go('front34');}
    if(openTab==='drive'){state.brake=0;if(!state.shift)state.clutch=0;}
    engineDisplay=null;
    if(openTab===id||!id){
      openTab=null;sheet.classList.remove('open');for(const bt of Object.values(tabBtns))bt.classList.remove('on');labelView();return;
    }
    closeInfo();openTab=id;
    if(id!=='flow'&&view.flow)go('front34');
    if((id==='body'||id==='lift')&&view.mode!=='car'){APP.showAll();go('front34');}
    if(id==='body' && view.ghostBody)APP.setGhost(false);
    for(const [k,bt] of Object.entries(tabBtns))bt.classList.toggle('on',k===id);
    sheetT.textContent=tabs.find(t=>t[0]===id)[1];
    sheetB.innerHTML=''; PANELS[id](sheetB);sheet.classList.add('open');sheet.scrollTop=0;labelView();
  }
  const btn = (label, fn, cls = '') => el('button', { class: 'btn ' + cls, onclick: fn }, [label]);
  const lbl = (t) => el('div', { class: 'lbl', text: t });
  const row = (...k) => el('div', { class: 'row' }, k);
  function slider(label, min, max, step, value, fmt, oninput) {
    const out = el('output', { text: fmt(value) });
    const inp = el('input', { type: 'range', min, max, step, value, 'aria-label': label });
    inp.addEventListener('input', () => { const v = parseFloat(inp.value); out.textContent = fmt(v); oninput(v); });
    return { node: el('div', { class: 'sl' }, [el('span', { text: label }), inp, out]), inp, out };
  }
  const toggleBtn = (label, get, set) => { const b = btn(label, () => { set(!get()); b.classList.toggle('on', get()); }); b.classList.toggle('on', get()); return b; };

  // ------------------------------------------------------------ panels
  const PANELS = {};
  PANELS.view = (b) => {
    const add=(title,items)=>{
      b.appendChild(lbl(title));const r=row();
      for(const [k,n] of items)r.appendChild(btn(n,()=>{toggleTab(null);go(k);},view.current===k?'on':''));
      b.appendChild(r);
    };
    add('Exterior',presets.slice(0,6));add('Mechanical',presets.slice(6,12));add('Interior',presets.slice(12,17));
    add('Details',presets.slice(17));
    b.appendChild(lbl('Display'));
    b.appendChild(row(
      toggleBtn('X-ray body', () => view.ghostBody, (v) => APP.setGhost(v)),
      toggleBtn('Dimensions', () => !!view.dims, (v) => { view.dims = v; APP.setDims(v); }),
      toggleBtn('Auto rotate', () => controls.autoRotate, (v) => { controls.autoRotate = v; controls.autoRotateSpeed = 0.8; }),
      toggleBtn('Workshop',()=>view.workshop,v=>{if(view.mode!=='car')go('front34');view.workshop=v;labelView();APP.markShadows();}),
      toggleBtn('Shadows', () => renderer.shadowMap.enabled, (v) => { renderer.shadowMap.enabled = v; APP.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }),
    ));
    b.appendChild(el('p', { class: 'note', text: 'Drag to spin, pinch or scroll to zoom, two fingers to pan. Tap any part to see what it is.' }));
  };
  // open the right view for a part, then its card
  function showPart(p){
    toggleTab(null);APP.showAll();APP.setGhost(false);view.explodeTarget=0;
    const id=p.userData.id;
    if(id.startsWith('eng_')&&/piston|rod|valves|crank|cam(in|ex)/.test(id))go('section');
    else if(id.startsWith('tr_')&&/gear_|clutch|disc|diff|input|upper|output|selector|release/.test(id))go('gearbox');
    else if(p.userData.sys==='interior')APP.setSystemVisible('body',false);
    else if(p.userData.sys!=='body'&&p.userData.sys!=='wheels'){APP.setGhost(true);state.doorTarget.bonnet=1;}
    const dir=p.userData.sys==='interior'?[.16,.65,-1]:id.startsWith('tr_')?[1,.52,-.7]:[1,.57,.45];
    APP.focusPart(p,dir);select(p);
  }
  const allParts=()=>SYSTEM_LIST.flatMap(([sid])=>SYS[sid].parts.map(p=>({id:p.userData.id,system:SYS[sid].name,name:p.userData.name,specs:p.userData.specs,desc:p.userData.desc,p})));
  let partsMode='all';
  function myLog(b){
    const found=new Map(allParts().map(x=>[x.id,x]));
    const rank={over:0,soon:1,'':2};
    const items=LOG.entries().filter(([id])=>found.has(id)).map(([id,e])=>({...found.get(id),e,d:LOG.dueState(e.due)}))
      .sort((a,c)=>rank[a.d]-rank[c.d]||(a.e.due||'9').localeCompare(c.e.due||'9')||a.name.localeCompare(c.name));
    const list=el('div',{class:'logs'});
    for(const x of items){
      const bits=[x.e.changed&&'Changed '+LOG.nice(x.e.changed),x.e.cost&&'£'+x.e.cost.replace(/^£/,''),x.e.number&&'No. '+x.e.number].filter(Boolean).join(' · ');
      const d=el('button',{class:'logit'},[el('b',{text:x.name}),el('span',{text:bits||x.system})]);
      if(x.e.due)d.append(el('em',{class:x.d,text:(x.d==='over'?'Overdue: ':'Due ')+LOG.nice(x.e.due)}));
      d.addEventListener('click',()=>showPart(x.p));list.append(d);
    }
    if(!items.length)list.append(el('p',{class:'note',text:'Nothing logged yet. Tap any part, then Service log.'}));
    const file=el('input',{type:'file',accept:'.json,application/json',hidden:''});
    file.addEventListener('change',async()=>{
      try{const n=await LOG.restore(file.files[0]);toast('Restored '+n+' entries');b.innerHTML='';PANELS.parts(b);}
      catch{toast('That file is not a log backup');}
    });
    b.append(list,row(btn('Back up log',()=>LOG.backup()),btn('Restore',()=>file.click())),file,
      el('p',{class:'note',text:'Saved only in this browser on this device. Clearing site data removes it, so back it up now and then.'}));
  }
  PANELS.parts = (b) => {
    const mode=(id,name)=>btn(name,()=>{partsMode=id;b.innerHTML='';PANELS.parts(b);},partsMode===id?'on':'');
    b.appendChild(row(mode('all','All '+PARTS.size+' parts'),mode('log','My log'),btn('Download list',()=>LOG.downloadList(allParts()))));
    if(partsMode==='log'){myLog(b);return;}
    const search = el('input', { id: 'search', type: 'search', placeholder: 'Find a part, e.g. timing belt' });
    b.appendChild(search);
    b.appendChild(row(btn('Show everything', () => { APP.showAll();APP.setGhost(false);view.explodeTarget=0;go('front34');b.innerHTML='';PANELS.parts(b); })));
    const list = el('div', { class: 'plist' });
    b.appendChild(list);
    const build = (q = '') => {
      list.innerHTML = '';
      const ql = q.trim().toLowerCase();
      for (const [sid] of SYSTEM_LIST) {
        const sys = SYS[sid];
        let parts = sys.parts.slice().sort((a, c) => a.userData.name.localeCompare(c.userData.name));
        if (ql) parts = parts.filter((p) => (p.userData.name + ' ' + p.userData.desc).toLowerCase().includes(ql));
        if (!parts.length) continue;
        const eye = el('button', { class: 'eye' + (sys.visible ? '' : ' off'), text: sys.visible ? 'Shown' : 'Hidden' });
        eye.addEventListener('click', (e) => { e.stopPropagation(); APP.setSystemVisible(sid, !sys.visible); eye.textContent = sys.visible ? 'Shown' : 'Hidden'; eye.classList.toggle('off', !sys.visible); });
        const head = el('div', { class: 'sys' + (ql ? ' open' : '') }, [el('span', { class: 'dot', style: 'background:' + sys.color }), el('b', { text: sys.name }), el('small', { text: String(parts.length) }), eye]);
        head.addEventListener('click', () => head.classList.toggle('open'));
        const items = el('div', { class: 'items' });
        for (const p of parts) {
          const it = el('div', { class: 'it' + (p.userData.hidden ? ' hid' : '') + (p.userData.removed ? ' rem' : ''), text: p.userData.name });
          it.addEventListener('click', () => showPart(p));
          items.appendChild(it);
        }
        list.appendChild(head); list.appendChild(items);
      }
      if (!list.children.length) list.appendChild(el('p', { class: 'note', text: 'Nothing matches that.' }));
    };
    search.addEventListener('input', () => build(search.value));
    build();
  };
  function power(){
    const on=()=>state.running||state.starting>0;
    const x=btn(on()?'Stop engine':'Start engine',()=>{
      if(on()){
        state.running=false;state.starting=0;sound.stop();
      }else{state.starting=.86;sound.start();}
      x.textContent=on()?'Stop engine':'Start engine';x.className='btn big '+(on()?'stop':'pri');
    },'big '+(on()?'stop':'pri'));
    return x;
  }
  const throttle=()=>slider('Throttle',0,1,.01,state.throttle,v=>Math.round(v*100)+'%',v=>state.throttle=v);
  const audio=()=>toggleBtn('Sound',()=>sound.enabled,v=>sound.setEnabled(v));
  PANELS.engine=b=>{
    const rev=throttle();
    b.append(row(power(),audio(),btn('Blip',()=>{
      clearTimeout(blipT);state.throttle=.72;blipT=setTimeout(()=>state.throttle=Number(rev.inp.value),300);
    })),rev.node);
    const ts=slider('Motion speed',0,1,.01,Math.log10(state.timeScale*100)/2,v=>Math.round(10**(v*2))+'%',v=>state.timeScale=10**(v*2)/100);
    b.append(ts.node,row(btn('Cutaway',()=>go(view.cutaway?'bay':'section')),btn('Timing belt',()=>go('timing')),btn('Engine bay',()=>go('bay')),
      toggleBtn('Hide covers',()=>byId('eng_cover').userData.hidden,v=>{for(const id of coverIds)APP.setPartHidden(byId(id),v);go('engine');})));
    const cyl=row(),chips=[];
    for(let i=0;i<5;i++){const c=el('span',{class:'stroke'});chips.push(c);cyl.appendChild(c);}
    const vvt=el('p',{class:'note'});
    b.append(lbl('Firing order  1 · 2 · 4 · 5 · 3'),cyl,vvt,el('p',{class:'note',text:'Choose Cutaway to see each stroke. Motion speed slows the model while the synthesised engine sound stays at full speed.'}));
    const colors={Power:'#ff897c',Exhaust:'#bdc6d1',Intake:'#6bc6ff',Compression:'#ffd274'};
    engineDisplay=()=>{
      APP.modules.engine?.strokes(state.theta).forEach((stroke,i)=>{
        chips[i].textContent=(i+1)+'  '+stroke;chips[i].style.color=colors[stroke];
      });
      vvt.textContent='Inlet cam advance  '+Math.round(state.vvt)+'°'+(state.running?'':'  ·  Engine off');
    };engineDisplay();
  };
  PANELS.drive=b=>{
    b.append(row(power(),audio()),row(btn('Inside the M56',()=>go('gearbox')),btn('Front wheel',()=>go('wheel')),btn('Powertrain',()=>go('drive'))));
    const gr=row();gr.classList.add('gears');
    for(const g of ['R','N',1,2,3,4,5]){
      gr.appendChild(btn(String(g),()=>{
        state.shift={gear:g,t:0};state.clutch=1;
        for(const x of gr.children)x.classList.toggle('on',x.textContent===String(g));
      },(state.shift?.gear??state.gear)===g?'on':''));
    }
    const st=slider('Steering',-1,1,.01,state.steerTarget/.6,v=>v===0?'Straight':Math.round(Math.abs(v)*100)+'% '+(v>0?'L':'R'),v=>state.steerTarget=v*.6);
    function hold(label,key){
      const x=btn(label,()=>{});
      const press=()=>{if(key==='clutch')state.shift=null;state[key]=1;x.classList.add('on');};
      const release=()=>{if(key!=='clutch'||!state.shift)state[key]=0;x.classList.remove('on');};
      x.addEventListener('pointerdown',press);
      for(const ev of ['pointerup','pointerleave','pointercancel','blur'])x.addEventListener(ev,release);
      x.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();press();}};x.onkeyup=release;
      return x;
    }
    b.append(lbl('Five-speed manual'),gr,throttle().node,st.node,row(hold('Hold brake','brake'),hold('Hold clutch','clutch'),
      btn('Centre steering',()=>{state.steerTarget=0;st.inp.value=0;st.out.textContent='Straight';})));
    b.append(el('p',{class:'note',text:'The active gear glows blue inside the M56. Speed is calculated from front wheel rotation. Braking automatically disengages drive in this demonstration.'}));
  };
  // one system at a time, drawn moving through a see-through car
  let flowMode=0;
  PANELS.flow=b=>{
    b.innerHTML='';
    const r=row();r.classList.add('flows');
    for(const [id,f] of Object.entries(APP.FLOWS)){
      const x=btn(f.name,()=>{flowMode=0;showFlow(id);PANELS.flow(b);sheet.scrollTop=0;},view.flow===id?'on':'');
      x.prepend(el('i',{style:'background:'+f.color}));r.appendChild(x);
    }
    const f=APP.FLOWS[view.flow];
    if(!f){b.append(el('p',{class:'note',text:'Pick a system. The car turns see-through and you can follow it from start to finish.'}),r);return;}
    b.append(r);
    if(f.modes)b.append(row(...f.modes.map((m,i)=>btn(m,()=>{flowMode=i;APP.setFlow(view.flow,i);PANELS.flow(b);},flowMode===i?'on':''))));
    b.append(el('p',{class:'lead',text:f.text+(f.modeText?' '+f.modeText[flowMode]:'')}));
    if(f.wires){
      b.append(row(btn('Back to the car',()=>{toggleTab(null);go('front34');})));
      const list=el('div',{class:'wires'});
      for(const x of APP.wiring.list(flowMode)){
        const d=el('button',{class:'wire'},[el('i',{style:'background:'+x.css}),el('span',{text:x.label}),el('small',{text:x.colour})]);
        d.addEventListener('click',()=>{select(APP.wiring.wirePart(x.wire));APP.focusPart(selected);});list.append(d);
      }
      b.append(lbl('Every wire'),list,el('p',{class:'note',text:'Pins and colours come from Volvo’s 2006 wiring diagram for this engine, so a 2004 car may differ in places. Bends and lengths are my reconstruction.'}));return;
    }
    const ol=el('ol',{class:'steps',style:'--c:'+f.color});
    f.steps.forEach(([,name,what,only],i)=>{if(only===undefined||only===flowMode)ol.append(el('li',{value:String(i+1)},[el('b',{text:name}),el('span',{text:what})]));});
    b.append(ol,row(btn('Back to the car',()=>{toggleTab(null);go('front34');})));
  };
  function showFlow(id){
    closeInfo();APP.showAll();APP.setGhost(false);APP.setDims(false);APP.setDark(false);view.explodeTarget=0;view.workshop=false;
    for(const k of Object.keys(state.doorTarget))state.doorTarget[k]=0;
    APP.setView('flow_'+id);APP.setFlow(id,flowMode);labelView();
  }
  PANELS.body = (b) => {
    b.appendChild(lbl('Open and close'));
    const d = (k, n) => toggleBtn(n, () => state.doorTarget[k] > 0.5, (v) => (state.doorTarget[k] = v ? 1 : 0));
    b.appendChild(row(d('fr', 'Driver door'), d('fl', 'Passenger door'), d('rr', 'Rear right'), d('rl', 'Rear left')));
    b.appendChild(row(d('bonnet', 'Bonnet'), d('tailgate', 'Tailgate'), d('fuel', 'Fuel flap'),
      btn(Object.values(state.doorTarget).every(Boolean)?'Close all':'Open all', () => { const open = Object.values(state.doorTarget).some((v) => v < 0.5); for (const k of Object.keys(state.doorTarget)) state.doorTarget[k] = open ? 1 : 0; PANELS.body((b.innerHTML = '', b)); })));
    b.appendChild(lbl('Lights and wipers'));
    const hb = {}; const hr = row();
    for (const [v, n] of [[0, 'Lights off'], [1, 'Dipped'], [2, 'Main beam']]) { const x = btn(n, () => { state.lights.head = v; for (const [k, y] of Object.entries(hb)) y.classList.toggle('on', +k === v); }); hb[v] = x; hr.appendChild(x); }
    hb[state.lights.head].classList.add('on'); b.appendChild(hr);
    b.appendChild(row(
      toggleBtn('Hazards', () => !!state.lights.hazard, (v) => (state.lights.hazard = v ? 1 : 0)),
      toggleBtn('Left indicator', () => !!state.lights.indLeft, (v) => { state.lights.indLeft = v ? 1 : 0; if (v) state.lights.indRight = 0;b.innerHTML='';PANELS.body(b); }),
      toggleBtn('Right indicator', () => !!state.lights.indRight, (v) => { state.lights.indRight = v ? 1 : 0; if (v) state.lights.indLeft = 0;b.innerHTML='';PANELS.body(b); }),
      toggleBtn('Fog lights', () => !!state.lights.fog, (v) => (state.lights.fog = v ? 1 : 0)),
      toggleBtn('Night',()=>view.dark,v=>{APP.setDark(v);labelView();}),toggleBtn('Wipers', () => !!state.wipers, (v) => (state.wipers = v ? 1 : 0)),
    ));
    b.appendChild(lbl('Paint'));
    const sw = row();
    // colour, name, metallic
    for (const [c, n, flake] of [[0x0b0d10, 'Solid black', 0], [0x14181f, 'Black metallic', 1], [0x4b5056, 'Titanium grey', 1], [0xa4a9ae, 'Silver', 1], [0x1b3354, 'Dark blue', 1], [0x7a0d12, 'Red', 0], [0xe2e3df, 'White', 0], [0x36483f, 'Green', 1]]) {
      const s = el('button', { class: 'sw' + (M.paint.color.getHex() === c ? ' on' : ''), title: n, 'aria-label': n, style: 'background:#' + c.toString(16).padStart(6, '0') });
      s.addEventListener('click', () => { M.paint.color.setHex(c); M.paint.metalness = flake ? .62 : 0; M.paint.roughness = flake ? .36 : .55; for (const x of sw.children) x.classList.remove('on'); s.classList.add('on'); toast(n); });
      sw.appendChild(s);
    }
    b.appendChild(sw);
  };
  PANELS.explode = (b) => {
    const s = slider('Explode', 0, 1, 0.01, view.explodeTarget, (v) => Math.round(v * 100) + '%', (v) => (view.explodeTarget = v));
    b.appendChild(s.node);
    const spread=(kind)=>{
      const level=kind==='reset'?0:1;
      for(const key in view.explodeSys)view.explodeSys[key]=true;
      APP.showAll();APP.setGhost(false);
      view.explodeTarget=level;go(kind==='engine'?'drive':'front34');
      if(level)APP.zoomOut(kind==='engine'?1.52:1.28);
      b.innerHTML='';PANELS.explode(b);
    };
    b.append(row(btn('Together',()=>spread('reset')),btn('Apart',()=>spread('all')),btn('Just the engine',()=>spread('engine'))));
    b.appendChild(lbl('Which systems move apart'));
    const r = row();
    for (const [id, n, c] of SYSTEM_LIST) r.appendChild(toggleBtn(n, () => view.explodeSys[id], (v) => (view.explodeSys[id] = v)));
    b.appendChild(r);
  };
  PANELS.lift = (b) => {
    const s = slider('Lift height', 0, 1.6, 0.01, lift.target, (v) => Math.round(v * 100) + ' cm', v=>{if(view.current==='under'&&v<1.25)go('front34');lift.target=v;});
    b.appendChild(s.node);
    b.appendChild(row(btn('Lower', () => { if(view.current==='under')go('front34');lift.target = 0; s.inp.value = 0; s.out.textContent = '0 cm'; }), btn('Working height', () => { lift.target = 1.25; s.inp.value = 1.25; s.out.textContent = '125 cm'; }), btn('Full height', () => { lift.target = 1.6; s.inp.value = 1.6; s.out.textContent = '160 cm'; }), btn('Look underneath',()=>{go('under');s.inp.value=1.55;s.out.textContent='155 cm';})));
  };
  PANELS.more = (b) => {
    b.appendChild(lbl('About this model'));
    b.appendChild(btn('Project handover',()=>{window.location.href='./handover.html'}));
    b.appendChild(el('p',{class:'note',text:'A UK right-hand-drive V50 estate, built in code with '+PARTS.size+' selectable parts and assemblies. The body contours, cabin trim, gear teeth and individual components are approximate. The model illustrates movement and layout. Use workshop data for actual repairs.'}));
    b.appendChild(lbl('Key figures'));
    const t=el('table',{style:'width:100%;font-size:13px;border-collapse:collapse;margin-bottom:8px'});
    for(const [k,v] of [['Engine','B5244S4 · 2,435 cc · 20 valves'],['Power','170 PS / 125 kW'],['Torque','230 Nm'],['Bore × stroke','83 × 90 mm'],['Gearbox','M56H · front-wheel drive'],['Final drive','4.25 to 1'],['Length','4,514 mm'],['Width','1,770 mm'],['Height','1,452 mm'],['Wheelbase','2,640 mm']])
      t.appendChild(el('tr', {}, [el('td', { style: 'padding:5px 0;border-top:1px solid var(--line);color:var(--tx2)', text: k }), el('td', { style: 'padding:5px 0;border-top:1px solid var(--line);text-align:right', text: v })]));
    b.appendChild(t);
    b.appendChild(lbl('Garage'));
    b.appendChild(row(toggleBtn('Lights out', () => !!APP.view.dark, (v) => { APP.setDark(v);labelView(); if (v) toast('Try the headlights and hazards in Doors'); })));
    b.appendChild(lbl('Quality'));
    const q = slider('Resolution', 0.5, 2, 0.05, renderer.getPixelRatio(), (v) => v.toFixed(2) + 'x', (v) => { quality.manual = true; renderer.setPixelRatio(v); APP.onResize && APP.onResize(); });
    b.appendChild(q.node);
    b.appendChild(row(btn('Reset everything', () => { location.reload(); })));
  };


  // ------------------------------------------------------------ guided jobs (strip-down sequences)
  const jobs=[
    ['Timing belt','engine',['eng_mountR','eng_auxbelt','eng_damper','eng_tcovertop','eng_tcover','eng_tbelt','eng_wpump'],[.38,.61,1]],
    ['Spark plugs and coils','engine',['int_manifold','eng_cover','eng_loom','eng_coils','eng_plugs'],[.46,1,.13]],
    ['Oil and filter','under',['ch_undershield','eng_oilfilter','eng_sump'],[.25,-1,.15]],
    ['Air filter','bay',['int_hose','int_maf','int_airboxlid','int_filter','int_airbox'],[.3,1,-.39]],
    ['Battery','bay',['el_batcover','el_batcables','el_battery','el_battray'],[.36,1,-.27]],
    ['Front discs and pads','wheel',['wh_fr','br_caliper_fr','br_pads_fr','br_carrier_fr','br_disc_fr','fs_hub_fr'],[.22,.1,1]],
    ['Clutch and gearbox','drive',['tr_link','tr_mount','tr_case','tr_bell','tr_release','tr_clutch','tr_disc','eng_flywheel'],[.44,.36,-1]]
  ];
  function displayJob(){
    closeInfo();sheetB.innerHTML='';
    const [name,initial,ids,dir]=jobs[job.n];
    const p=byId(ids[job.i]),last=job.i===ids.length-1;
    sheetB.append(lbl(name+'  /  '+(job.i+1)+' of '+ids.length),el('strong',{text:p.userData.name}),el('p',{class:'note',text:p.userData.desc}));
    select(p,true);
    if(job.i>0||initial==='wheel')APP.focusPart(p,dir);
    else APP.setView(initial);
    const back=btn('Back',()=>{if(!job.i)return;APP.removePart(byId(ids[--job.i]),false);displayJob();});
    back.disabled=!job.i;
    sheetB.append(row(back,btn(last?'Finish and refit':'Remove and continue',()=>{
      if(last){finishJob();return;}
      APP.removePart(p,true);job.i++;displayJob();
    },'pri'),btn('Quit',finishJob)));
    sheet.scrollTop=0;
  }
  function finishJob(){job=null;closeInfo();neutral();go('front34');sheetB.innerHTML='';PANELS.jobs(sheetB);}
  PANELS.jobs=b=>{
    b.append(lbl('Mechanic game'));
    const play=(id,fresh)=>{if(fresh)forgetJob(id);reset();startGame(APP,id,()=>{reset();if(openTab!=='jobs')toggleTab('jobs');});};
    for(const j of gameJobs()){
      const x=btn(j.name,()=>play(j.id),'job'+(j.at?' pri':''));
      x.append(el('small',{text:j.at?'step '+(j.at+1)+' of '+j.steps:j.best?'★'.repeat(starsFor(j.best.mistakes))+'  '+clockText(j.best.ms):j.level+', '+j.steps+' steps'}));
      if(!j.at){b.append(x);continue;}
      const again=btn('Restart',()=>play(j.id,true));again.setAttribute('aria-label','Start '+j.name+' again');b.append(row(x,again));
    }
    b.append(lbl('Take it apart'));
    b.append(el('p',{class:'note',text:'Explore one assembly at a time. Each step highlights a part in blue. Back refits the last one. These sequences show how the model fits together.'}));
    jobs.forEach(([name,initial,ids],n)=>{
      const x=btn(name,()=>{neutral();job={n,i:0};displayJob();},'job');
      x.append(el('small',{text:ids.length+' parts'}));b.append(x);
    });
  };
  const stops=[
    ['front34','The V50','Drag to orbit the estate. The front wheels steer and drive the car. The five-cylinder engine sits across the engine bay.'],
    ['side','Dimensions','The wheels sit 2.64 metres apart from front to rear. The long roof extends over the boot behind the back seats.'],
    ['bay','Under the bonnet','The ribbed black moulding is the inlet manifold. Its five pipes sweep over the engine, so it doubles as the cover. The air box sits right in front of it.'],
    ['section','The five-cylinder cycle','Watch the crank turn and the valves open in slow motion. Each cylinder fires once in two revolutions, in the order 1, 2, 4, 5, 3.'],
    ['timing','Timing belt','The crank drives the toothed belt up to both camshafts and round the water pump. The camshafts turn at half crank speed to time the valves.'],
    ['gearbox','M56 five-speed','Third gear is highlighted in blue. The clutch connects the flywheel to the input shaft. The output shafts feed the differential.'],
    ['drive','Front-wheel drive','The two driveshafts take torque to the front hubs. The rubber boots protect the joints as they turn and steer.'],
    ['under','On the lift','Look between the suspension arms. The exhaust runs from the front pipe along the centre tunnel to the rear silencer.'],
    ['flow_coolant','See how it works','Open the Flow tab to turn the car to glass and follow the air, coolant, oil, petrol, brakes, drive or electrics.'],
    ['interior','The right-hand-drive cabin','The gear lever sits to the driver’s left. Look for the floating centre console and the separate clutch, brake and accelerator pedals.']
  ];
  function stopAt(n){
    if(n<0||n>=stops.length){reset();return;}
    const [name,title,text]=stops[n];
    closeInfo();neutral();step=n;go(name);
    if(name.startsWith('flow_'))APP.setFlow(name.slice(5));
    if(n===1)APP.setDims(true);
    if(n>=3&&n<=6){
      Object.assign(state,{running:true,rpm:720,timeScale:.045,gear:n>=5?3:'N'});
      if(n===6)state.steerTarget=.27;
    }
    $('tour-n').textContent=(n+1)+' / '+stops.length+'    '+title;
    $('tour-t').textContent=text;$('tour-back').disabled=n===0;
    $('tour-next').textContent=n===stops.length-1?'Finish':'Next';
    $('tour').classList.add('open');labelView();
  }
  const tour={start:()=>{toggleTab(null);stopAt(0);}};
  $('tour-back').onclick=()=>stopAt(step-1);$('tour-next').onclick=()=>stopAt(step+1);$('tour-end').onclick=reset;
  APP.jobs=jobs;
  function closeInfo() { $('info').classList.remove('open'); if (selected) APP.setHighlight(selected, false); APP.wiring.clear(); selected=view.selected=null;labelView(); }
  $('i-x').addEventListener('click', closeInfo);
  const OPEN = (id) => {
    const m = id.match(/(?:door|window|handle|card)_?(fl|fr|rl|rr)|door(FL|FR|RL|RR)/i);
    if (m) return (m[1] || m[2]).toLowerCase();
    if (/bonnet|hood/i.test(id)) return 'bonnet';
    if (/tailgate|tg_glass|rear_wiper|spoiler/i.test(id)) return 'tailgate';
    if (/fuel_?flap|fuelflap|filler_?flap/i.test(id)) return 'fuel';
    return null;
  };
  function select(p,silent=false) {
    if (selected) APP.setHighlight(selected, false);
    if(!p.userData.wire)APP.wiring.clear();
    selected=view.selected=p;
    if(!p.userData.wire)APP.setHighlight(p, true);
    if(silent)return;
    const u = p.userData;
    $('i-name').textContent = u.name;
    $('i-sys').textContent = sysName[u.sys] || u.sys;
    $('i-sys').style.color = sysColor[u.sys];
    $('i-desc').textContent = u.desc || '';
    const t = $('i-specs'); t.innerHTML = '';
    if (u.specs) for (const [k, v] of Object.entries(u.specs)) t.appendChild(el('tr', {}, [el('td', { text: k }), el('td', { text: v })]));
    const a = $('i-acts'); a.innerHTML = '';
    logCard(u);
    a.appendChild(btn('Zoom to it', () => APP.focusPart(p)));
    if(u.wire){
      a.appendChild(btn('Show all wires',()=>{closeInfo();APP.setView('flow_wiring');}));
      $('info').classList.add('open');if(openTab)toggleTab(null);labelView();return;
    }
    const ok = OPEN(u.id);
    if (ok) a.appendChild(btn(state.doorTarget[ok] > 0.5 ? 'Close' : 'Open', (e) => { state.doorTarget[ok] = state.doorTarget[ok] > 0.5 ? 0 : 1; e.target.textContent = state.doorTarget[ok] > 0.5 ? 'Close' : 'Open'; }));
    a.appendChild(btn(u.removed ? 'Refit' : 'Remove', (e) => { APP.removePart(p, !u.removed); e.target.textContent = u.removed ? 'Refit' : 'Remove'; if (u.removed) toast(u.name + ' removed. Tap Refit or use Parts to put it back.'); }));
    a.appendChild(btn('Hide', () => { APP.setPartHidden(p, true); closeInfo(); toast(u.name + ' hidden'); }));
    a.appendChild(btn('Show only this', () => { APP.isolatePart(p); APP.focusPart(p); }));
    a.appendChild(btn('Show all',()=>{closeInfo();APP.showAll();APP.setGhost(false);go('front34');}));
    $('info').classList.add('open');
    if(openTab)toggleTab(null);labelView();
  }
  APP.select = select;

  function logCard(u){
    const box=$('i-log');box.innerHTML='';
    if(u.wire)return;
    const id=u.id,form=el('div',{class:'logform'});form.hidden=true;
    const summary=()=>{
      const e=LOG.entry(id),d=LOG.dueState(e.due);
      toggle.textContent=Object.keys(e).length?'Service log'+(e.due?(d==='over'?' · overdue':' · due '+LOG.nice(e.due)):' · saved'):'Service log';
      toggle.className='btn '+d;
    };
    const toggle=btn('Service log',()=>{form.hidden=!form.hidden;});
    for(const [key,label,type] of LOG.FIELDS){
      const inp=el(type==='area'?'textarea':'input',{maxlength:500,...(type==='area'?{rows:2}:{type}),...(key==='cost'?{inputmode:'decimal'}:{})});
      inp.value=LOG.entry(id)[key]||'';
      inp.addEventListener('input',()=>{if(!LOG.set(id,key,inp.value))toast('This browser is not letting the log save');summary();});
      form.append(el('label',{},[el('span',{text:label}),inp]));
    }
    form.append(el('p',{class:'note',text:'Saves as you type, on this device only.'}));
    summary();box.append(toggle,form);
  }

  // ------------------------------------------------------------ picking: tap vs drag, hover tooltip
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; });
  canvas.addEventListener('pointerup', (e) => {
    if (APP.game||job||step>=0||!down || down.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t;
    down = null;
    if (moved > 7 || dt > 600) return;
    const h = APP.pick(e.clientX, e.clientY);
    if (h?.wire) select(APP.wiring.wirePart(h.wire));
    else if (h) { select(h.part); if (lastTap && performance.now() - lastTap.t < 350 && lastTap.p === h.part) APP.focusPart(h.part); lastTap = { t: performance.now(), p: h.part }; }
    else closeInfo();
  });
  let lastTap = null;
  const tip = $('tip'); let hoverT = 0;
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) { tip.style.display = 'none'; return; }
    clearTimeout(hoverT);
    hoverT = setTimeout(() => {
      const h = APP.pick(e.clientX, e.clientY);
      if (h) { tip.textContent = h.wire ? APP.wiring.label(h.wire) : h.part.userData.name; tip.style.display = 'block'; tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 12 + 'px'; canvas.style.cursor = 'pointer'; }
      else { tip.style.display = 'none'; canvas.style.cursor = 'grab'; }
    }, 60);
  });
  canvas.addEventListener('pointerleave', () => (tip.style.display = 'none'));

  // ------------------------------------------------------------ gauges
  const gR = $('g-rpm'), gG = $('g-gear'), gM = $('g-mph');
  let gt = 0;
  // ------------------------------------------------------------ adaptive quality
  const quality = { manual: false, acc: 0, n: 0, max: renderer.getPixelRatio(), t: 0 };
  APP.onFrame = (dt) => {
    gt += dt;
    if (gt > .075) { gt = 0;
      if(engineDisplay)engineDisplay();
      if($('shot-label').textContent!==sceneName()||document.body.classList.contains('workshop')!==!!(view.workshop||lift.target))labelView(); gR.textContent = Math.round(state.rpm / 10) * 10; gG.textContent = String(state.gear); gM.textContent = Math.round(state.speedKmh * 0.6214); }
    sound.update(dt);
    if (!quality.manual) {
      quality.acc += dt; quality.n++; quality.t += dt;
      if (quality.t > 2.5) {
        const avg = quality.acc / quality.n; let pr = renderer.getPixelRatio();
        if (avg > 0.045 && pr > 0.75) { renderer.setPixelRatio(Math.max(0.75, pr - 0.25)); APP.onResize && APP.onResize(); }
        else if (avg < 0.022 && pr < quality.max) { renderer.setPixelRatio(Math.min(quality.max, pr + 0.25)); APP.onResize && APP.onResize(); }
        quality.acc = 0; quality.n = 0; quality.t = 0;
      }
    }
  };

  // ------------------------------------------------------------ engine sound (synthesised)
  const sound = makeSound(state);
  labelView();
  document.addEventListener('visibilitychange',()=>{if(document.hidden){state.brake=0;if(!state.shift)state.clutch=0;sound.stop();}});
  // keyboard shortcuts on desktop
  window.addEventListener('keydown', (e) => {
    if (['INPUT','BUTTON','TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === 'Escape') { closeInfo(); toggleTab(null); }
    if (e.key === ' ') { e.preventDefault(); state.throttle = 0.8; }
  });
  window.addEventListener('keyup', (e) => { if(e.key===' '&&!['INPUT','BUTTON','TEXTAREA'].includes(e.target.tagName))state.throttle=0; });
}

// Five-cylinder engine sound: one 720 degree cycle with five slightly uneven firing pulses, looped and
// pitched with rpm, plus filtered intake noise and a starter whine.
function makeSound(state) {
  let ctx = null, src = null, gain = null, lp = null, noiseG = null, starterO = null, starterG = null;
  const S = { enabled:false };
  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const sr = ctx.sampleRate, base = 1000, cyc = 120 / base, n = Math.round(cyc * sr);
    const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    const amps = [1.0, 0.86, 0.95, 0.8, 0.92];
    for (let k = 0; k < 5; k++) {
      const s0 = Math.round((k / 5) * n);
      for (let i = 0; i < n; i++) {
        const t = ((i - s0 + n) % n) / sr;
        const env = Math.exp(-t * 95) * (1 - Math.exp(-t * 2500));
        d[i] += amps[k] * env * (Math.sin(2 * Math.PI * 95 * t) * 0.9 + Math.sin(2 * Math.PI * 210 * t + 1) * 0.45 + Math.sin(2 * Math.PI * 420 * t) * 0.18 + (Math.random() - 0.5) * 0.35);
      }
    }
    let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] /= mx;
    src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 0.8;
    gain = ctx.createGain(); gain.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    src.connect(lp); lp.connect(gain); gain.connect(comp); comp.connect(ctx.destination);
    // intake/mechanical noise
    const nb = ctx.createBuffer(1, sr, sr), nd = nb.getChannelData(0); for (let i = 0; i < sr; i++) nd[i] = Math.random() * 2 - 1;
    const ns = ctx.createBufferSource(); ns.buffer = nb; ns.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.7;
    noiseG = ctx.createGain(); noiseG.gain.value = 0;
    ns.connect(bp); bp.connect(noiseG); noiseG.connect(comp); ns.start();
    S.bp = bp;
    // starter whine
    starterO = ctx.createOscillator(); starterO.type = 'sawtooth'; starterO.frequency.value = 160;
    const sl = ctx.createBiquadFilter(); sl.type = 'lowpass'; sl.frequency.value = 900;
    starterG = ctx.createGain(); starterG.gain.value = 0;
    starterO.connect(sl); sl.connect(starterG); starterG.connect(comp); starterO.start();
    src.start();
  }
  S.start = () => { if (!S.enabled) return; try { if (!ctx) build(); if (ctx.state === 'suspended') ctx.resume(); } catch (e) { /* audio not available */ } };
  S.stop=()=>{if(ctx&&gain)for(const node of [gain,noiseG,starterG]){node.gain.cancelScheduledValues(ctx.currentTime);node.gain.setTargetAtTime(0,ctx.currentTime,.04);}};
  S.setEnabled = (v) => { S.enabled = v; if (v && (state.running || state.starting > 0)) S.start(); if(!v)S.stop(); };
  S.update = (dt) => {
    if (!ctx || !S.enabled) return;
    const t = ctx.currentTime, rpm = Math.max(state.rpm, 1);
    const on = state.running || state.starting > 0 || rpm > 120;
    src.playbackRate.setTargetAtTime(Math.max(0.05, rpm / 1000), t, 0.03);
    lp.frequency.setTargetAtTime(350 + rpm * 0.35 + state.throttle * 2600, t, 0.05);
    gain.gain.setTargetAtTime(on ? 0.32 + state.throttle * 0.35 : 0, t, 0.08);
    noiseG.gain.setTargetAtTime(on ? 0.01 + state.throttle * 0.06 * (rpm / 4000) : 0, t, 0.08);
    S.bp.frequency.setTargetAtTime(500 + rpm * 0.4, t, 0.1);
    starterG.gain.setTargetAtTime(state.starting > 0 ? 0.08 : 0, t, 0.03);
    starterO.frequency.setTargetAtTime(150 + Math.sin(t * 40) * 6, t, 0.02);
  };
  return S;
}
