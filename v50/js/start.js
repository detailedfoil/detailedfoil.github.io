let fallback=false;
async function alternative(reason){
  if(fallback)return;
  fallback=true;
  document.body.classList.add('flat');
  const {gallery}=await import('./gallery.js');
  await gallery(reason);
  document.getElementById('load').classList.add('done');
}
const canvas=document.getElementById('c');
try {
  const gl=window.WebGL2RenderingContext&&canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance',stencil:false,preserveDrawingBuffer:new URLSearchParams(location.search).has('test')});
  if(!gl)await alternative('WebGL 2 is unavailable');
  else{
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();window.APP?.renderer?.setAnimationLoop(null);alternative('The graphics session stopped');});
    const {boot}=await import('./app.js');
    await boot;
  }
}catch(e){
  console.warn('Switching to the rendered views.',e);
  await alternative('3D could not start');
}
