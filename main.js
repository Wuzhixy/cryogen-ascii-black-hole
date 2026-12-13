import * as THREE from './vendor/three.module.js';
import { makeAtlas, makeNoise } from './atlas.js';

const byId = id => document.getElementById(id);
const canvas = byId('field');
const panel = byId('panel');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const radians = degrees => degrees * Math.PI / 180;
const sizes = [[5,7], [4,6], [3,5], [2,4]];
const palettes = [
  ['020407','101C32','315C88','83BBD4','E5F3FA'],
  ['030603','182517','536D29','A8C65B','D4E783','F4F8CF'],
  ['070403','301710','915036','EA9460','FFCE86','FFF2D3'],
  ['020509','0A2232','185D76','4EBAB5','97EEE2','ECFFFC'],
  ['06030C','27152F','654586','B988CC','F5BADE','FFF3DA']
].map(colors => {
  const stops = colors.map(hex => new THREE.Vector3(...hex.match(/../g).map(x => parseInt(x,16)/255)));
  // The shared ramp samples at 0.605, 0.80 and 1.00. Keep the last
  // CRYOGEN interval linear from Ice Blue through Silver White.
  if (stops.length === 5) stops.splice(4,0,stops[3].clone().lerp(stops[4],0.195/0.395));
  return stops;
});
const defaults = {
  speed: 0.35, turbulence: 0.65, inclination: 12, roll: 9, zoom: 1, exposure: 1.72,
  gridScale: 2, glyphScale: 1, direction: 1, blend: 1, quality: 2, palette: 0, mode: 0
};
const settings = { ...defaults };
let paused = false;
let invalidate = true;
let elapsed = 0;
let scale = 1;
let fps = 0;

function report(message) {
  byId('notice').textContent = message;
  byId('notice').hidden = false;
}
async function start() {
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance'
  });
  if (!gl) throw new Error('请在支持 WebGL 2 的浏览器中打开，并启用硬件加速。');
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  renderer.autoClear = false;
  const hdr = !!gl.getExtension('EXT_color_buffer_float');
  const maxSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  const uniforms = {};
  const lutSize = new THREE.Vector2(3072, 1024);
  const resolution = new THREE.Vector2();
  const extent = new THREE.Vector2();
  const cell = new THREE.Vector2();
  const stepUV = new THREE.Vector2();
  function set(values) {
    for (const [key,value] of Object.entries(values)) {
      if (uniforms[key]) uniforms[key].value = value;
      else uniforms[key] = { value };
    }
  }
  function target(width, height, useHDR=false, count=1) {
    return new THREE.WebGLRenderTarget(width,height,{
      count,
      type: useHDR && hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: false, stencilBuffer: false, generateMipmaps: false
    });
  }
  const orbits = target(lutSize.x,lutSize.y);
  const field = target(1,1,true);
  const blurX = target(1,1,true);
  const glow = target(1,1,true);
  const cells = target(1,1,false,2);
  set({ lutSize, resolution, extent, cell, stepUV, ...makeAtlas(), noiseMap: makeNoise(),
    orbits: orbits.texture, field: field.texture, glow: glow.texture, cells: cells.textures[0],
    traits: cells.textures[1],
    source: field.texture, rangeScale: hdr ? 1 : 8 });
  const camera = new THREE.Camera();
  const plane = new THREE.PlaneGeometry(2,2);
  const mesh = new THREE.Mesh(plane);
  mesh.frustumCulled = false;
  const vertexShader = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }`;
  const names = ['orbits','field','blur','cells','glyph'];
  const passes = {};
  await Promise.all(names.map(async name => {
    const response = await fetch('./shaders/' + name + '.glsl');
    if (!response.ok) throw new Error('着色器加载失败 · ' + name);
    const fragmentShader = 'varying vec2 vUv;\n' + await response.text();
    passes[name] = new THREE.ShaderMaterial({ name, uniforms, vertexShader, fragmentShader,
      glslVersion: name === 'cells' ? THREE.GLSL3 : null,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  }));
  function draw(name, destination) {
    mesh.material = passes[name];
    renderer.setRenderTarget(destination);
    renderer.render(mesh,camera);
  }
  function resize() {
    const width = Math.max(1,canvas.clientWidth);
    const height = Math.max(1,canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, maxSize/Math.max(width,height),
                         Math.sqrt(16777216/(width*height)));
    resolution.set(Math.round(width*dpr),Math.round(height*dpr));
    renderer.setSize(resolution.x,resolution.y,false);
    cell.set(...sizes[settings.quality]).multiplyScalar(settings.gridScale).round();
    const columns = Math.ceil(resolution.x/cell.x);
    const rows = Math.ceil(resolution.y/cell.y);
    cells.setSize(columns,rows);
    const factor = Math.min(1.52 * settings.gridScale, Math.sqrt(760000/(columns*rows))) * scale;
    field.setSize(Math.ceil(columns*factor),Math.ceil(rows*factor));
    const blurW = Math.ceil(columns/3);
    const blurH = Math.ceil(rows/3);
    blurX.setSize(blurW,blurH);
    glow.setSize(blurW,blurH);
    invalidate = true;
  }
  let dpr = window.devicePixelRatio;
  function render() {
    if (dpr !== window.devicePixelRatio) {
      dpr = window.devicePixelRatio;
      resize();
    }
    const aspect = resolution.x / resolution.y;
    const radius = Math.min(0.213,0.252*aspect,0.128*aspect + 0.068*Math.max(0,1.65-aspect)) * settings.zoom;
    extent.set(aspect/radius,1/radius);
    const blend = settings.mode === 2 ? 0 : settings.blend * (settings.mode === 1 ? 0.56 : 1);
    set({ clock: elapsed, inclination: radians(settings.inclination), roll: radians(settings.roll),
      palette: palettes[settings.palette], blend, exposure: settings.exposure,
      glyphScale: settings.glyphScale, direction: settings.direction, turbulence: settings.turbulence });
    draw('field',field);
    stepUV.set(1.7 / blurX.width,0);
    set({ source: field.texture });
    draw('blur',blurX);
    stepUV.set(0,1.7 / glow.height);
    set({ source: blurX.texture });
    draw('blur',glow);
    draw('cells',cells);
    draw('glyph',null);
    invalidate = false;
  }
  resize();
  draw('orbits',orbits);
  window.addEventListener('resize',resize);
  canvas.addEventListener('webglcontextrestored',() => {
    draw('orbits',orbits);
    resize();
  });
  setupControls(resize);
  let lastFrame = 0;
  let startSample = 0;
  let count = 0;
  let slow = 0;
  let fast = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    const delta = lastFrame ? (now-lastFrame)/1000 : 0;
    lastFrame = now;
    if (document.hidden || (paused && !invalidate)) return;
    if (!paused) elapsed += Math.min(delta,0.10)*settings.speed;
    render();
    if (!startSample || delta > 0.45 || paused) {
      startSample = now;
      count = 0;
    }
    count++;
    if (now-startSample >= 1100) {
      fps = count*1000/(now-startSample);
      count = 0;
      startSample = now;
      slow = fps < 42 ? slow+1 : 0;
      fast = fps > 56 ? fast+1 : 0;
      if (slow >= 2 && scale>0.52) {
        scale = Math.max(0.52,scale-0.16);
        slow = 0;
        resize();
      } else if (fast >= 6 && scale<1) {
        scale = Math.min(1,scale+0.08);
        fast = 0;
        resize();
      }
    }
    if (!panel.hidden) {
      const count = (cells.width*cells.height).toLocaleString('en-US');
      const status = paused ? '暂停' : Math.round(fps) + ' FPS';
      byId('meter').textContent = `${resolution.x}×${resolution.y} · ${cell.x}×${cell.y} px · ${count} · ${status}`;
    }
  }
  requestAnimationFrame(tick);
}

function setupControls(resize) {
  const ranges = [
    ['gridScale','字符大小',1,4,0.25],
    ['glyphScale','字形缩放',0.55,1.65,0.01], ['direction','方向影响',0,1,0.01],
    ['blend','字符混合',0,1,0.01], ['speed','流动速度',0,1.5,0.01],
    ['turbulence','湍流',0,1.4,0.01], ['inclination','仰角',2,78,1],
    ['roll','旋转',-90,90,1], ['zoom','镜头缩放',0.48,2.8,0.01], ['exposure','曝光',0.35,3,0.01]
  ];
  const inputs = {};
  for (const [key,title,min,max,step] of ranges) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    const output = document.createElement('output');
    Object.assign(input, { type:'range', min, max, step, id:key });
    input.addEventListener('input',() => {
      settings[key] = input.valueAsNumber;
      if (key==='gridScale') resize();
      sync();
    });
    label.append(title, input, output);
    byId('sliders').append(label);
    inputs[key] = { input, output, step };
  }
  const modes = [...byId('modes').children];
  function sync() {
    for (const [key,{input,output,step}] of Object.entries(inputs)) {
      input.value = settings[key];
      output.value = settings[key].toFixed(step===1 ? 0 : 2) + (step===1 ? '°' : '');
    }
    byId('palette').selectedIndex = settings.palette;
    byId('theme').textContent = byId('palette').value;
    byId('quality').selectedIndex = settings.quality;
    byId('pause').textContent = paused ? '继续' : '暂停';
    byId('full').textContent = document.fullscreenElement ? '退出全屏' : '全屏';
    modes.forEach((button,i) => button.setAttribute('aria-pressed',String(i===settings.mode)));
    invalidate = true;
  }
  function toggle() {
    panel.hidden = !panel.hidden;
    if (panel.hidden) canvas.focus();
    sync();
  }
  function pause() {
    paused = !paused;
    sync();
  }
  async function full() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      report('当前窗口限制了全屏显示，请在浏览器中打开。');
      setTimeout(() => { byId('notice').hidden = true; },3000);
    }
  }
  function reset() {
    Object.assign(settings,defaults);
    paused = false;
    elapsed = 0;
    resize();
    sync();
  }
  modes.forEach((button,i) => button.onclick = () => { settings.mode = i; sync(); });
  byId('palette').onchange = event => { settings.palette = event.target.selectedIndex; sync(); };
  byId('quality').onchange = event => { settings.quality = event.target.selectedIndex; resize(); sync(); };
  byId('hide').onclick = toggle;
  byId('full').onclick = full;
  byId('pause').onclick = pause;
  byId('reset').onclick = reset;
  document.addEventListener('fullscreenchange',sync);
  window.addEventListener('keydown',event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    if (event.code === 'KeyH' || (event.code === 'Escape' && !panel.hidden)) toggle();
    if (event.target.matches('select,button,input') && event.code === 'Space') return;
    if (event.code === 'Space') { event.preventDefault(); pause(); }
    if (event.code === 'KeyF') full();
    if (event.code === 'KeyC') { settings.palette = (settings.palette+1)%palettes.length; sync(); }
    if (event.key === '-' || event.key === '=' || event.key === '+') {
      settings.gridScale = clamp(settings.gridScale + (event.key === '-' ? -0.25 : 0.25),1,4);
      resize();
      sync();
    }
    if (event.code === 'KeyR') reset();
  });
  canvas.addEventListener('wheel',event => {
    event.preventDefault();
    const amount = event.deltaY * (event.deltaMode===1 ? 16 : 1);
    settings.zoom = clamp(settings.zoom*Math.exp(-amount*0.001),0.48,2.8);
    sync();
  },{passive:false});
  const points = new Map();
  let hold;
  let idle;
  const distance = () => {
    const [a,b] = points.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
  };
  canvas.addEventListener('pointerdown',event => {
    canvas.setPointerCapture(event.pointerId);
    points.set(event.pointerId,{x:event.clientX,y:event.clientY});
    clearTimeout(hold);
    if (points.size===1) hold = setTimeout(toggle,650);
  });
  canvas.addEventListener('pointermove',event => {
    canvas.classList.remove('idle');
    clearTimeout(idle);
    idle = setTimeout(() => canvas.classList.add('idle'),1800);
    const point = points.get(event.pointerId);
    if (!point) return;
    clearTimeout(hold);
    const before = points.size===2 ? distance() : 0;
    const dx = event.clientX - point.x;
    const dy = event.clientY - point.y;
    point.x = event.clientX;
    point.y = event.clientY;
    if (before) settings.zoom = clamp(settings.zoom*distance()/before,0.48,2.8);
    else {
      settings.roll = clamp(settings.roll + dx*0.19,-90,90);
      settings.inclination = clamp(settings.inclination - dy*0.16,2,78);
    }
    sync();
  });
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    canvas.addEventListener(name,event => { points.delete(event.pointerId); clearTimeout(hold); });
  }
  canvas.addEventListener('dblclick',full);
  sync();
}
start().catch(error => { console.error(error); report(error.message); });
