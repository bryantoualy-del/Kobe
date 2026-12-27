import {premiumFragment} from './kobe-premium-shader.js';

const NAVY=[.38,.61,1], GOLD=[1,.63,.24], GREEN=[.29,.95,.64], VIOLET=[.68,.47,1], PINK=[1,.42,.67];
const effects={
 fireball:[0,GOLD,1.75], firebolt:[1,GOLD,1.13], 'firebolt-miss':[2,GOLD,.92],
 'firebolt-critical':[3,GOLD,1.32], kharvek:[4,GOLD,1.42], inspiration:[5,GOLD,1.62],
 heal:[6,GREEN,1.45], enhance:[6,NAVY,1.40],
 ward:[7,NAVY,1.55], mantle:[7,GOLD,1.43], aid:[7,GREEN,1.43],
 mirror:[8,NAVY,1.5], illusion:[8,VIOLET,1.43],
 control:[9,VIOLET,1.37], whisper:[9,[.61,.34,.91],1.52], majesty:[9,GOLD,1.52],
 charm:[9,PINK,1.4], cry:[9,[1,.30,.10],1.36],
 slow:[10,[.47,.82,1],1.5], bind:[10,VIOLET,1.43],
 craft:[11,GOLD,1.37], repair:[11,GREEN,1.37], dispel:[11,[.91,.67,1],1.47],
};
const svgNs='http://www.w3.org/2000/svg';
let renderer, stopCurrent;

function initRenderer(){
 const canvas=document.createElement('canvas');
 canvas.className='kobe-premium-fx';
 canvas.setAttribute('aria-hidden','true');
 const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:false,antialias:false,depth:false});
 if(!gl)return null;
 function compile(type,source){
  const shader=gl.createShader(type);
  gl.shaderSource(shader,source);
  gl.compileShader(shader);
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
  return shader;
 }
 const program=gl.createProgram();
 gl.attachShader(program,compile(gl.VERTEX_SHADER,'attribute vec2 point;void main(){gl_Position=vec4(point,0.,1.);}'));
 gl.attachShader(program,compile(gl.FRAGMENT_SHADER,premiumFragment));
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 const buffer=gl.createBuffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 const point=gl.getAttribLocation(program,'point');
 gl.enableVertexAttribArray(point);
 gl.vertexAttribPointer(point,2,gl.FLOAT,false,0,0);
 const uniforms=Object.fromEntries(['size','origin','effect','tint','time'].map(name=>[name,gl.getUniformLocation(program,name)]));
 return {canvas,gl,uniforms};
}

function originFor(kind){
 const selector=kind==='kharvek'?'.kharvek-art, .combat-resources [data-combat-view=kharvek]':
   kind==='inspiration'?'.bardic-seals':null;
 const rect=selector&&document.querySelector(selector)?.getBoundingClientRect();
 if(!rect||rect.bottom<0||rect.top>innerHeight)return [.534,.495];
 return [(rect.left+rect.width/2)/innerWidth,1-(rect.top+rect.height/2)/innerHeight];
}

function liveDisplacement(kind){
 const selector=kind==='kharvek'?'.kharvek-art':'.turn-board, .turn-sidebar, .grimoire-grid';
 const panels=[...document.querySelectorAll(selector)];
 if(!panels.length)return null;
 const svg=document.createElementNS(svgNs,'svg');
 svg.classList.add('kobe-premium-distortion');
 svg.setAttribute('aria-hidden','true');
 svg.setAttribute('width','0');
 svg.setAttribute('height','0');
 svg.innerHTML='<defs><filter id="kobe-live-distortion" x="-8%" y="-8%" width="116%" height="116%" color-interpolation-filters="sRGB"><feTurbulence baseFrequency=".022 .035" numOctaves="1" seed="7" result="wave"/><feDisplacementMap in="SourceGraphic" in2="wave" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter></defs>';
 document.body.append(svg);
 const wave=svg.querySelector('feDisplacementMap');
 return {
  draw(time){
   const age=time-(kind==='fireball'?.58:.35);
   const scale=age>0&&age<.56?Math.sin(Math.PI*age/.56)*Math.exp(-age*2.5)*(kind==='fireball'?12:11):0;
   wave.setAttribute('scale',String(scale));
   for(const panel of panels)panel.classList.toggle('kobe-premium-refract',scale>0);
  },
  close(){
   for(const panel of panels)panel.classList.remove('kobe-premium-refract');
   svg.remove();
  },
 };
}

export function stopPremiumFx(){
 stopCurrent?.();
}

export function playPremiumFx(kind,onFinish){
 const spec=effects[kind];
 if(!Object.hasOwn(effects,kind)||!spec)return false;
 stopPremiumFx();
 if(renderer===undefined){
  try{renderer=initRenderer();}catch{renderer=null;}
 }
 if(!renderer||renderer.gl.isContextLost())return false;
 const [shape,tint,duration]=spec;
 const {canvas,gl,uniforms}=renderer;
 const maxEdge=kind==='fireball'?720:860;
 const ratio=Math.min(1,maxEdge/Math.max(innerWidth,innerHeight));
 canvas.width=Math.max(1,Math.round(innerWidth*ratio));
 canvas.height=Math.max(1,Math.round(innerHeight*ratio));
 canvas.dataset.effect=kind;
 gl.viewport(0,0,canvas.width,canvas.height);
 gl.uniform2f(uniforms.size,canvas.width,canvas.height);
 gl.uniform2fv(uniforms.origin,originFor(kind));
 gl.uniform1i(uniforms.effect,shape);
 gl.uniform3fv(uniforms.tint,tint);
 function draw(time){
  gl.uniform1f(uniforms.time,time);
  gl.drawArrays(gl.TRIANGLES,0,3);
 }
 draw(0);
 document.body.append(canvas);
 const displacement=(kind==='fireball'||kind==='kharvek')&&liveDisplacement(kind);
 let frame;
 const start=performance.now();
 function close(){
  cancelAnimationFrame(frame);
  clearTimeout(timeout);
  canvas.remove();
  if(displacement)displacement.close();
  stopCurrent=null;
  onFinish?.();
 }
 // The timeout also removes the overlay if animation frames are throttled in the background.
 const timeout=setTimeout(close,duration*1000+100);
 stopCurrent=close;
 function tick(now){
  const time=(now-start)/1000;
  if(time>=duration||gl.isContextLost()){close();return;}
  draw(time);
  if(displacement)displacement.draw(time);
  frame=requestAnimationFrame(tick);
 }
 frame=requestAnimationFrame(tick);
 return true;
}
