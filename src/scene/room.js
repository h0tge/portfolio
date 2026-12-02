// La habitación: escritorio de principios de los 2000 delante de una ventana de noche con lluvia.
// Un solo reloj (ticker de GSAP), DPR ≤ 2, pausa fuera de pantalla. Medidas en metros.
import * as THREE from 'three';
import { gsap } from 'gsap';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createOS } from './os.js';
import { loadBake, applyBake } from './bake.js';
import { capa, marcar } from './capas.js';

const DESK_Y = 0.74;

export async function mount(stage, progress) { // progress(url, bytes): lo que llega de modelos y horneado, para la barra de carga (Infinity: completo)
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.append(renderer.domElement);
  let lost = false; // contexto perdido: no se recompone, se avisa (index.astro muestra el velo)
  renderer.domElement.addEventListener('webglcontextlost', () => { lost = true; dispatchEvent(new Event('scene-lost')); });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1016);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // reflejos suaves en los materiales
  scene.environmentIntensity = 0.05;
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 60);
  const camBase = new THREE.Vector3(0.04, 1.28, 1.25);
  const lookAt = new THREE.Vector3(0, 1.1, -0.9);

  const texLoader = new THREE.TextureLoader();
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o });
  const add = (geo, mat, x, y, z, parent = scene, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const rbox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, r); // cantos redondeados para muebles y aparatos

  /* ---------- habitación ---------- */
  const wallNoise = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const im = g.createImageData(256, 256);
    for (let i = 0; i < im.data.length; i += 4) { const v = 200 + Math.random() * 55; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); return t;
  })();
  const wallMat = std(0x5e5246, { roughness: 0.95, map: wallNoise, bumpMap: wallNoise, bumpScale: 0.6 }); // gotelé suave
  const WIN = { x0: -0.95, x1: 0.95, y0: 0.88, y1: 2.3 }, WALL_Z = -1.05;
  add(box(0.7, 2.8, 0.12), wallMat, -1.3, 1.4, WALL_Z, scene, false);
  add(box(0.7, 2.8, 0.12), wallMat, 1.3, 1.4, WALL_Z, scene, false);
  add(box(1.9, WIN.y0, 0.12), wallMat, 0, WIN.y0 / 2, WALL_Z, scene, false);
  add(box(1.9, 2.8 - WIN.y1, 0.12), wallMat, 0, (2.8 + WIN.y1) / 2, WALL_Z, scene, false);
  add(box(0.1, 2.8, 3), wallMat, -1.65, 1.4, 0.4, scene, false);
  add(box(0.1, 2.8, 3), wallMat, 1.65, 1.4, 0.4, scene, false);
  add(box(3.4, 0.05, 3), std(0x1b1e25), 0, -0.025, 0.4, scene, false);
  add(box(3.4, 0.05, 3), std(0x1e222b), 0, 2.82, 0.4, scene, false);

  /* ---------- ventana de madera: marco, dos hojas, travesaño con montantes, manilla y alféizar ---------- */
  // Veta a lo largo de cada pieza: una textura para las horizontales y otra girada para las verticales.
  const WOOD = '/tex/oak_veneer_01_diff_512.jpg';
  const woodH = texLoader.load(WOOD, () => { woodV.needsUpdate = true; }), woodV = woodH.clone();
  for (const t of [woodH, woodV]) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 0.2); }
  woodV.center.set(0.5, 0.5); woodV.rotation = Math.PI / 2;
  const woodMatH = std(0xe0bd92, { map: woodH, roughness: 0.55 }), woodMatV = std(0xe0bd92, { map: woodV, roughness: 0.55 }); // madera clara, cálida a la luz del globo
  const fz = WALL_Z + 0.02, ft = 0.075, sw = 0.05, yT = WIN.y1 - 0.34; // ft: marco; sw: bastidor de las hojas; yT: altura del travesaño
  const bar = (w, h, x, y, z = fz, d = 0.08) => add(rbox(w, h, d, Math.min(0.006, w / 3, h / 3)), w >= h ? woodMatH : woodMatV, x, y, z, scene, false); // cantos biselados
  const WW = WIN.x1 - WIN.x0, WH = WIN.y1 - WIN.y0, wcy = (WIN.y0 + WIN.y1) / 2;
  bar(WW, ft, 0, WIN.y1 - ft / 2); bar(WW, ft, 0, WIN.y0 + ft / 2); bar(ft, WH, WIN.x0 + ft / 2, wcy); bar(ft, WH, WIN.x1 - ft / 2, wcy); // marco
  bar(WW - 2 * ft, 0.065, 0, yT, fz + 0.006, 0.095); // travesaño
  const gasket = std(0x14110e, { roughness: 0.8 }), bronze = std(0xa8814e, { metalness: 0.6, roughness: 0.32 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0c121c, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, envMap: scene.environment, envMapIntensity: 0.35, depthWrite: false }); // cristal: brillo de las luces y un reflejo leve
  const pane = (xa, xb, ya, yb, t, z) => { // una hoja: junta, bastidor, junquillos y cristal
    const hw = xb - xa, hh = yb - ya, hx = (xa + xb) / 2, hy = (ya + yb) / 2;
    for (const [gw, gh, gx, gy] of [[hw + 0.008, 0.004, hx, ya - 0.002], [hw + 0.008, 0.004, hx, yb + 0.002], [0.004, hh, xa - 0.002, hy], [0.004, hh, xb + 0.002, hy]]) add(box(gw, gh, 0.03), gasket, gx, gy, z - 0.01, scene, false); // junta: una línea oscura alrededor de la hoja
    bar(hw, t, hx, ya + t / 2, z, 0.05); bar(hw, t, hx, yb - t / 2, z, 0.05); bar(t, hh - 2 * t, xa + t / 2, hy, z, 0.05); bar(t, hh - 2 * t, xb - t / 2, hy, z, 0.05);
    const ga = xa + t, gb = xb - t, gy0 = ya + t, gy1 = yb - t, bd = 0.014; // junquillos alrededor del cristal
    bar(gb - ga, bd, (ga + gb) / 2, gy0 + bd / 2, z + 0.012, 0.018); bar(gb - ga, bd, (ga + gb) / 2, gy1 - bd / 2, z + 0.012, 0.018);
    bar(bd, gy1 - gy0 - 2 * bd, ga + bd / 2, (gy0 + gy1) / 2, z + 0.012, 0.018); bar(bd, gy1 - gy0 - 2 * bd, gb - bd / 2, (gy0 + gy1) / 2, z + 0.012, 0.018);
    add(new THREE.PlaneGeometry(gb - ga, gy1 - gy0), glass, (ga + gb) / 2, (gy0 + gy1) / 2, z + 0.004, scene, false);
  };
  for (const sx of [-1, 1]) { // dos hojas que se juntan en el centro, y un montante encima de cada una
    const xa = sx < 0 ? WIN.x0 + ft : 0.003, xb = sx < 0 ? -0.003 : WIN.x1 - ft, z = fz + 0.028;
    pane(xa, xb, WIN.y0 + ft, yT - 0.033, sw, z); pane(xa, xb, yT + 0.033, WIN.y1 - ft, sw * 0.8, z);
    const hingeX = sx < 0 ? xa + 0.004 : xb - 0.004; // bisagras en el lado de fuera
    for (const hy of [WIN.y0 + ft + 0.12, yT - 0.15]) add(new THREE.CylinderGeometry(0.007, 0.007, 0.07, 12), bronze, hingeX, hy, z + 0.028, scene, false);
  }
  add(rbox(0.026, 0.075, 0.01, 0.004), bronze, 0.03, wcy, fz + 0.06, scene, false); // manilla: placa
  add(rbox(0.014, 0.12, 0.016, 0.006), bronze, 0.03, wcy - 0.045, fz + 0.075, scene, false); // manilla: palanca, hacia abajo
  add(rbox(WW + 0.18, 0.035, 0.22, 0.012), woodMatH, 0, WIN.y0 - 0.0175, WALL_Z + 0.075, scene, false); // alféizar con canto redondeado
  add(rbox(WW + 0.06, 0.05, 0.02, 0.005), woodMatH, 0, WIN.y0 - 0.06, WALL_Z + 0.075, scene, false); // faldón bajo el alféizar

  // Persiana: cajón sobre la ventana, lamas un poco bajadas por fuera del cristal y la cinta con su recogedor.
  add(box(2.0, 0.2, 0.035), std(0xb3b0a8, { roughness: 0.7 }), 0, WIN.y1 + 0.1, WALL_Z + 0.075, scene, false);
  const slatMat = std(0xcfc8b8, { roughness: 0.7 });
  for (let i = 0; i < 6; i++) add(box(WIN.x1 - WIN.x0, 0.022, 0.012), slatMat, 0, WIN.y1 - 0.012 - i * 0.024, WALL_Z - 0.04, scene, false);
  const strapX = 1.02;
  add(box(0.022, WIN.y1 + 0.1 - 1.08, 0.002), std(0xb9b2a2, { roughness: 0.9 }), strapX, (WIN.y1 + 0.1 + 1.08) / 2, WALL_Z + 0.062, scene, false);
  add(box(0.045, 0.12, 0.03), std(0xb3b0a8, { roughness: 0.6 }), strapX, 1.02, WALL_Z + 0.075);

  /* ---------- fuera: la ciudad vista a través del cristal mojado ---------- */
  // Una sola foto (Santiago bajo la lluvia) proyectada como si estuviera a 7 m tras la pared: cada píxel de la ventana
  // mira por su rayo desde la cámara, así que al mover el puntero hay paralaje. Desenfocada (el foco está en el cristal),
  // con gotas que la refractan invertida, regueros que bajan y vaho abajo.
  const cityTex = texLoader.load('/tex/ciudad.webp'); cityTex.colorSpace = THREE.SRGBColorSpace; cityTex.anisotropy = 4;
  const city = new THREE.ShaderMaterial({
    uniforms: { uCity: { value: cityTex }, uTime: { value: 0 }, uBase: { value: camBase }, uWin: { value: new THREE.Vector3(0, wcy, WALL_Z) },
      uSize: { value: new THREE.Vector2(9.6, 8.9) }, uCenter: { value: new THREE.Vector2(0.5, 0.7) }, uAspect: { value: (WIN.x1 - WIN.x0) / (WIN.y1 - WIN.y0) }, uGlobe: { value: new THREE.Vector3(-0.55, 1.0, -0.6) } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      varying vec2 vUv; varying vec3 vW;
      uniform sampler2D uCity; uniform float uTime, uAspect; uniform vec3 uBase, uWin, uGlobe; uniform vec2 uSize, uCenter;
      const float ZP = ${(WALL_Z - 7).toFixed(2)};
      vec2 hit(vec3 o, vec3 p){ vec3 d = p - o; return (o + d * ((ZP - o.z) / d.z)).xy; }
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      // Gotas de una capa. xy: normal de la gota (-1..1, hacia dónde refracta); z: cuánto hay de gota; w: reguero (cristal lavado).
      vec4 drops(vec2 uv, float scale, float speed, float amount){
        vec2 g = uv * vec2(scale * uAspect, scale); vec2 id = floor(g), f = fract(g) - 0.5;
        float r = h(id);
        // gota quieta: redonda y un poco achatada abajo, como cuelga en el cristal
        vec2 c = vec2(h(id + 3.1) - 0.5, h(id + 7.7) - 0.5) * 0.55; float rad = 0.09 + 0.13 * h(id + 5.3);
        vec2 q = (f - c) / rad; q.y *= q.y < 0.0 ? 0.85 : 1.08;
        float m = step(1.0 - amount, h(id + 1.3)) * smoothstep(1.0, 0.86, length(q));
        vec4 o = vec4(q, m, 0.0);
        // gota que resbala a tirones, con su reguero detrás
        if (speed > 0.0 && r > 0.72) {
          float t = fract(uTime * speed * (0.5 + r) + r * 7.0); t = t + 0.06 * sin(t * 40.0 + r * 9.0); // avanza y se frena
          float y = 0.55 - t * 1.25, x = (r - 0.86) * 2.0 + 0.03 * sin(f.y * 9.0 + r * 20.0);
          vec2 q2 = (f - vec2(x, y)) / vec2(0.12, 0.15); q2.y *= q2.y < 0.0 ? 0.8 : 1.15;
          float m2 = smoothstep(1.0, 0.86, length(q2));
          float trail = smoothstep(0.05, 0.0, abs(f.x - x)) * step(y, f.y) * (1.0 - smoothstep(y, y + 0.7, f.y));
          if (m2 > o.z) o = vec4(q2, m2, 0.0);
          o.w = trail;
        }
        return o;
      }
      void main(){
        vec2 uv = (hit(cameraPosition, vW) - hit(uBase, uWin)) / uSize + uCenter;
        uv = vec2((uv.x * 1237.0 + 360.0) / 1743.0, 1.0 - (1.0 - uv.y) * 1145.0 / 1163.0); // foto rellenada por el dueño: la de antes (1237×1145) queda en x 360, y 0 de la nueva (1743×1163); mirando fuera el rayo salía por los lados (uv.x de -0,23 a 1,1) y se estiraba el borde
        vec4 d1 = drops(vUv, 15.0, 0.045, 0.3), d2 = drops(vUv + 0.31, 28.0, 0.03, 0.4), d3 = drops(vUv + 0.73, 55.0, 0.0, 0.55);
        vec4 d = d1.z > 0.01 ? d1 : (d2.z > 0.01 ? d2 : d3);
        float wet = max(max(d1.w, d2.w), 0.0);
        float fog = smoothstep(0.2, 0.0, vUv.y) * 0.55;                                         // vaho abajo
        vec3 col = textureLod(uCity, uv, mix(1.1, 0.3, wet) + fog * 2.5).rgb;                    // fuera de foco; más nítido donde ha lavado un reguero
        float rr = length(d.xy), zz = sqrt(max(0.0, 1.0 - rr * rr));
        vec3 lens = textureLod(uCity, uv - d.xy * 0.022 * (1.0 + zz), 0.0).rgb;                  // dentro de la gota: la ciudad invertida, nítida
        col = mix(col, lens * 1.1, d.z);
        col *= 1.0 - d.z * 0.35 * smoothstep(0.75, 1.0, rr) * smoothstep(-0.2, 0.6, d.y);         // canto inferior un poco oscuro, sin aro gris
        col += vec3(1.0, 0.9, 0.78) * smoothstep(0.2, 0.0, length(d.xy - vec2(-0.35, 0.45))) * d.z * 0.05; // brillo de la lámpara en la gota
        col = mix(col, vec3(0.05, 0.045, 0.04) + col * 0.65, fog);
        // El globo reflejado en el cristal: su imagen especular tras el plano de la ventana, con paralaje real.
        vec3 v = normalize(vW - cameraPosition), mg = vec3(uGlobe.xy, 2.0 * uWin.z - uGlobe.z);
        float a = 1.0 - dot(v, normalize(mg - cameraPosition));
        col += vec3(1.0, 0.55, 0.22) * (exp(-a * 9000.0) * 0.5 + exp(-a * 250.0) * 0.12);
        float l = dot(col, vec3(0.3, 0.59, 0.11));
        col += col * pow(max(l - 0.25, 0.0), 1.5) * 4.0;                                       // las luces pasan del umbral del bloom
        gl_FragColor = vec4(col * 1.3, 1.0);
      }`,
  });
  const cityPane = add(new THREE.PlaneGeometry(WIN.x1 - WIN.x0, WIN.y1 - WIN.y0), city, 0, wcy, WALL_Z - 0.06, scene, false); // detrás de las lamas de la persiana
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const canvasTex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  };

  /* ---------- cortinas de lino, sueltas a los lados, colgadas de una barra con anillas ---------- */
  // Trama de lino pintada en un canvas: hilos finos y alguna irregularidad, como relieve.
  const linen = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 2) { g.fillStyle = `rgba(255,255,255,${0.12 + rnd() * 0.18})`; g.fillRect(0, i, 128, 1); g.fillStyle = `rgba(0,0,0,${0.1 + rnd() * 0.15})`; g.fillRect(i, 0, 1, 128); }
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(255,255,255,${0.2 * rnd()})`; g.fillRect(0, (rnd() * 128) | 0, 128, 1); } // hilos más gruesos
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 120); return t;
  })();
  const curtainMat = new THREE.MeshPhysicalMaterial({ emissive: 0x3a2614, color: 0xd9c5a5, roughness: 0.95, sheen: 1, sheenColor: new THREE.Color(0xffe2bc), sheenRoughness: 0.5, vertexColors: true, bumpMap: linen, bumpScale: 0.5, side: THREE.DoubleSide });
  const ROD_Y = 2.69, ROD_Z = WALL_Z + 0.21, CH = 2.64; // la tela cuelga por delante del alféizar
  add(new THREE.CylinderGeometry(0.013, 0.013, 3.24, 16), std(0x4a3828, { roughness: 0.45 }), 0, ROD_Y, ROD_Z, scene, false).rotation.z = Math.PI / 2; // barra
  for (const x of [-1.62, 1.62]) { add(new THREE.SphereGeometry(0.026, 16, 12), std(0x4a3828, { roughness: 0.45 }), x, ROD_Y, ROD_Z, scene, false); add(box(0.02, 0.02, 0.12), bronze, x - Math.sign(x) * 0.06, ROD_Y, ROD_Z - 0.06, scene, false); } // remates y soportes
  const ringMat = std(0x6a5038, { roughness: 0.4, metalness: 0.3 });
  const curtains = [[-1.17, 1.0, 3, 1.0], [0.9, 0.5, 7, 0.5]].map(([x, w, seed0, fabric]) => { // fabric: ancho de tela; si es mayor que w, la cortina está recogida // anchas: tapan los lados de la ventana, como en la referencia
    const geo = new THREE.PlaneGeometry(w, CH, 180, 90), q = geo.attributes.position, col = new Float32Array(q.count * 3);
    const gather = fabric / w, n = Math.round(fabric / 0.12), ph = [seed0, seed0 * 1.7, seed0 * 2.3]; // pliegues de unos 12 cm
    for (let i = 0; i < q.count; i++) {
      const u = q.getX(i) / w + 0.5, sDown = Math.max(0, (CH / 2 - q.getY(i)) / CH); // u: de lado a lado; sDown: 0 arriba, 1 abajo
      const a = (u * n + 0.35 * Math.sin(u * 6 + ph[0]) + 0.18 * Math.sin(u * 17 + ph[1])) * Math.PI * 2 + 0.5 * Math.sin(u * 9 + ph[0] + sDown * 1.5); // pliegues de ancho irregular que se tuercen un poco al bajar
      const amp = (0.007 + 0.012 * Math.pow(sDown, 0.7)) * Math.min(1.7, Math.sqrt(gather)) * (0.8 + 0.3 * Math.sin(u * 11 + ph[2])); // apretados arriba, más hondos abajo; más hondo, la cámara vería el revés de la tela
      const f = Math.sin(a) + 0.15 * Math.sin(2 * a + ph[1]);
      q.setZ(i, amp * f + 0.01 * Math.sin(u * 5 + ph[2]) * sDown + (sDown > 0.985 ? (sDown - 0.985) * 1.2 : 0)); // el bajo se curva hacia fuera
      q.setX(i, q.getX(i) * (0.92 + 0.08 * sDown)); // arriba fruncida en las anillas, abajo se abre
      const ao = 0.6 + 0.4 * Math.pow(f / 1.15 * 0.5 + 0.5, 0.8); // fondo del pliegue más oscuro
      const shade = ao * (0.85 + 0.15 * Math.min(1, sDown * 6)) * (sDown > 0.975 ? 0.85 : 1); // un poco más oscuro bajo la barra y en el dobladillo
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const c = add(geo, curtainMat, x, ROD_Y - 0.03 - CH / 2, ROD_Z, scene, false);
    for (let r = 0; r <= n; r++) { const ring = add(new THREE.TorusGeometry(0.02, 0.004, 8, 20), ringMat, x - w * 0.46 + (r / n) * w * 0.92, ROD_Y, ROD_Z, scene, false); ring.rotation.y = Math.PI / 2; } // anillas en la barra
    return c;
  });

  /* ---------- escritorio de melamina ---------- */
  const oak = texLoader.load('/tex/oak_veneer_01_diff_512.jpg');
  oak.colorSpace = THREE.SRGBColorSpace; oak.wrapS = oak.wrapT = THREE.RepeatWrapping; oak.repeat.set(2, 1);
  const deskMat = std(0xffffff, { map: oak, roughness: 0.55 });
  add(rbox(1.5, 0.03, 0.72, 0.008), deskMat, 0, DESK_Y - 0.015, -0.4);
  add(box(0.025, DESK_Y - 0.03, 0.7), deskMat, -0.735, (DESK_Y - 0.03) / 2, -0.4);
  add(box(0.025, DESK_Y - 0.03, 0.7), deskMat, 0.735, (DESK_Y - 0.03) / 2, -0.4);
  add(box(1.45, 0.35, 0.02), deskMat, 0, 0.5, -0.74);

  /* ---------- modelos (Sketchfab, CC BY, créditos en el pie; planta y lapicero de Poly Haven, CC0) ---------- */
  // Se cargan todos antes de enseñar la escena, para que nada aparezca de golpe después del fundido.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const names = ['monitor', 'webcam', 'psp', 'cascos', 'globo', 'planta', 'lapicero', 'objetos', 'estanteria', 'balon', 'mochila', 'paraguas', 'termo', 'coche_asti', 'coche_sanremo', 'coche_lasley', 'cuadro', 'taza'];
  const bakeP = loadBake(['mesa', 'cuarto'], texLoader, (url) => progress(url, Infinity)); // a la vez que los modelos: se usa más abajo
  const M = Object.fromEntries(await Promise.all(names.map((n) => { const url = `/models/${n}.glb`; return loader.loadAsync(url, (e) => progress(url, e.loaded)).then((g) => { progress(url, Infinity); return [n, g.scene]; }); })));
  const V = () => new THREE.Vector3();
  // Escala el modelo a su medida real (axis: 'x', 'y', 'z' o 'h' = lo más largo en planta), lo apoya en y y lo mete en un grupo girado ry.
  const place = (o, axis, size, x, y, z, ry = 0) => {
    o.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; if (m.material.metalness > 0.3) m.material.metalness = 0.3; } }); // con tan poco reflejo de ambiente, el metal sale negro
    const sz = new THREE.Box3().setFromObject(o).getSize(V());
    o.scale.multiplyScalar(size / (axis === 'h' ? Math.max(sz.x, sz.z) : sz[axis]));
    const b = new THREE.Box3().setFromObject(o, true), c = b.getCenter(V()); // caja exacta para apoyarlo: la aproximada crece al girar el modelo y lo dejaba flotando (la PSP, 3 cm)
    o.position.sub(new THREE.Vector3(c.x, b.min.y, c.z));
    const g = new THREE.Group(); g.add(o); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g); g.updateMatrixWorld(true);
    return g;
  };
  const byMat = (o, name) => { let r; o.traverse((m) => { if (m.isMesh && m.material.name === name) r = m; }); return r; };

  /* ---------- monitor plano 4:3 ---------- */
  M.monitor.traverse((m) => { if (m.isMesh && m.material.name !== 'screen') { m.material.color.set(0x8f8e8a); m.material.roughness = 0.62; } }); // blanco del modelo a plata gastada, algo cálida: de noche brillaba demasiado
  place(M.monitor, 'x', 0.42, 0, DESK_Y, -0.52);
  // La pantalla del modelo se cambia por el escritorio pintado en un canvas (iconos, reloj, globo de aviso).
  const panel = byMat(M.monitor, 'screen');
  panel.material = new THREE.MeshBasicMaterial({ color: 0x07080b });
  const sb = new THREE.Box3().setFromObject(panel), sc = sb.getCenter(V()), ss = sb.getSize(V());
  const scr = document.createElement('canvas'); scr.width = 1024; scr.height = Math.round((1024 * ss.y) / ss.x); // con la proporción real de la pantalla (casi 16:10), no 4:3: si no, el escritorio sale estirado
  const sg = scr.getContext('2d');
  const screenTex = new THREE.CanvasTexture(scr); screenTex.colorSpace = THREE.SRGBColorSpace; screenTex.anisotropy = 4;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(ss.x, ss.y), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false, color: new THREE.Color(0.74, 0.74, 0.76) }));
  screen.position.set(sc.x, sc.y, sb.max.z + 0.0008); scene.add(screen);

  const spill = new THREE.PointLight(0x8fb2ff, 0.6, 2.2, 1.5); spill.position.set(0, DESK_Y + 0.35, -0.25); scene.add(spill); // la luz de la pantalla rebota en la habitación

  /* ---------- torre beige ---------- */
  const grain = (() => { // grano fino del plástico, como relieve
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), im = g.createImageData(128, 128);
    for (let i = 0; i < im.data.length; i += 4) { const v = 118 + Math.random() * 20; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); return t;
  })();
  const beige = std(0xc4b796, { roughness: 0.72, bumpMap: grain, bumpScale: 0.25 }); // beige amarillento: plástico de veinte años
  const tower = new THREE.Group(); tower.position.set(0.6, DESK_Y, -0.5); tower.rotation.y = -0.08; scene.add(tower);
  add(rbox(0.19, 0.42, 0.44, 0.012), beige, 0, 0.21, 0, tower);
  add(box(0.002, 0.39, 0.002), std(0x6f675a, { roughness: 0.9 }), -0.0955, 0.21, 0.19, tower, false); // junta de la tapa lateral
  // Frontal: una pieza de plástico con su dibujo (bahías, disquetera, rejilla, puertos, rótulos) pintado en un canvas,
  // con el mismo dibujo como relieve; encima, en 3D, las tapas de las bahías y los botones.
  const FW = 0.186, FH = 0.416, S = 2400; // píxeles por metro
  const fw = Math.round(FW * S), fh = Math.round(FH * S), Y = (y) => fh - y * S; // y en metros desde abajo
  const paint = (relief) => canvasTex(fw, fh, (g) => {
    const base = relief ? '#808080' : '#d2c7a9', dark = relief ? '#2a2a2a' : '#4a4438', light = relief ? '#c8c8c8' : '#e2d8bd';
    g.fillStyle = base; g.fillRect(0, 0, fw, fh);
    if (!relief) { const v = g.createLinearGradient(0, 0, 0, fh); v.addColorStop(0, 'rgba(255,250,235,.08)'); v.addColorStop(1, 'rgba(60,50,30,.12)'); g.fillStyle = v; g.fillRect(0, 0, fw, fh); }
    const groove = (x, y, w, h) => { g.fillStyle = dark; g.fillRect(x, y, w, 3); g.fillRect(x, y, 3, h); g.fillStyle = light; g.fillRect(x, y + h - 3, w, 3); g.fillRect(x + w - 3, y, 3, h); };
    // marco de las bahías
    groove(28, Y(0.39), fw - 56, Math.round(0.135 * S));
    // rejilla de abajo: ranuras verticales en un hueco
    const gx = 40, gy = Y(0.1), gw = fw - 80, gh = Math.round(0.075 * S);
    g.fillStyle = relief ? '#3a3a3a' : '#9c917a'; g.fillRect(gx, gy, gw, gh);
    for (let x = gx + 10; x < gx + gw - 10; x += 16) { g.fillStyle = relief ? '#111' : '#2b2722'; g.fillRect(x, gy + 10, 7, gh - 20); }
    groove(gx, gy, gw, gh);
    // puertos delanteros: dos USB, auriculares y micro
    const py = Y(0.135);
    for (const x of [120, 170]) { g.fillStyle = relief ? '#111' : '#1b1a18'; g.fillRect(x, py, 36, 14); g.fillStyle = relief ? '#555' : '#6c6a66'; g.fillRect(x + 4, py + 4, 28, 5); }
    for (const [x, c] of [[260, '#4d8f3a'], [300, '#d77fa1']]) { g.fillStyle = relief ? '#111' : c; g.beginPath(); g.arc(x, py + 7, 9, 0, 7); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(x, py + 7, 4, 0, 7); g.fill(); }
    // rótulos y LEDs
    if (!relief) {
      g.fillStyle = '#6c6454'; g.font = '600 15px Arial, sans-serif'; g.textAlign = 'center';
      g.fillText('POWER', fw / 2, Y(0.148)); g.fillText('HDD', fw / 2 + 120, Y(0.205)); g.fillText('PWR', fw / 2 + 120 - 60, Y(0.205)); g.fillText('RESET', fw / 2 + 120, Y(0.152));
      g.fillStyle = '#b9ae92'; g.fillRect(fw / 2 - 130, Y(0.236), 260, 2); // línea decorativa
    }
  });
  const front = add(new THREE.PlaneGeometry(FW, FH), new THREE.MeshStandardMaterial({ map: paint(false), bumpMap: paint(true), bumpScale: 1.2, roughness: 0.62 }), 0, 0.21, 0.2215, tower);
  front.castShadow = false;
  const F = 0.2225, bayMat = std(0xc9bd9e, { roughness: 0.58 }), slot = std(0x1b1b1d, { roughness: 0.8 }), btn = std(0xbfb396, { roughness: 0.5 });
  // CD-ROM: bandeja, botón de expulsar, LED, minijack y volumen
  add(rbox(0.148, 0.042, 0.006, 0.0015), bayMat, 0, 0.363, F, tower);
  add(box(0.132, 0.0012, 0.002), slot, -0.006, 0.35, F + 0.003, tower, false);
  add(rbox(0.016, 0.006, 0.004, 0.0015), btn, 0.054, 0.347, F + 0.003, tower, false);
  add(box(0.004, 0.002, 0.002), new THREE.MeshBasicMaterial({ color: 0x3c8a4a }), 0.036, 0.347, F + 0.004, tower, false);
  add(new THREE.CylinderGeometry(0.0022, 0.0022, 0.003, 12), slot, -0.06, 0.347, F + 0.003, tower, false).rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 16), btn, -0.048, 0.347, F + 0.003, tower, false).rotation.x = Math.PI / 2;
  // tapa ciega
  add(rbox(0.148, 0.042, 0.006, 0.0015), bayMat, 0, 0.317, F, tower);
  // disquetera: ranura con su trampilla, botón y LED
  add(rbox(0.104, 0.028, 0.006, 0.0015), bayMat, 0, 0.274, F, tower);
  add(box(0.074, 0.0035, 0.002), slot, -0.008, 0.277, F + 0.003, tower, false);
  add(rbox(0.012, 0.006, 0.004, 0.0015), btn, 0.036, 0.267, F + 0.003, tower, false);
  add(box(0.004, 0.002, 0.002), std(0x2c4a2c), -0.036, 0.267, F + 0.004, tower, false);
  // encendido con aro, reset y LEDs
  add(new THREE.TorusGeometry(0.0165, 0.0018, 10, 40), std(0xa89c80, { roughness: 0.45 }), 0, 0.176, F + 0.001, tower, false);
  add(new THREE.CylinderGeometry(0.0145, 0.0145, 0.006, 40), btn, 0, 0.176, F + 0.002, tower).rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.004, 0.004, 0.004, 16), btn, 0.05, 0.168, F + 0.001, tower, false).rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.0022, 0.0022, 0.002, 12), new THREE.MeshBasicMaterial({ color: 0x3fae5a }), 0.025, 0.192, F + 0.001, tower, false).rotation.x = Math.PI / 2;
  const hdd = add(new THREE.CylinderGeometry(0.0022, 0.0022, 0.002, 12), new THREE.MeshBasicMaterial({ color: 0xff9a3a }), 0.05, 0.192, F + 0.001, tower, false); hdd.rotation.x = Math.PI / 2;
  add(box(0.002, 0.39, 0.002), slot, -0.0955, 0.21, 0.19, tower, false); // junta de la tapa lateral
  for (const [x, z] of [[-0.08, 0.19], [0.08, 0.19], [-0.08, -0.19], [0.08, -0.19]]) add(box(0.025, 0.006, 0.03), slot, x, -0.003, z, tower, false); // patas

  /* ---------- teclado de 105 teclas en español, hecho aquí: teclas con su rotulación nítida ---------- */
  // Cada tecla es una caja redondeada; todas van en una sola malla. La rotulación se pinta en un canvas visto desde arriba
  // y se proyecta en planta sobre las teclas (los laterales cogen el color del borde de cada tecla).
  const kbd = new THREE.Group(); kbd.position.set(-0.03, DESK_Y, -0.2); kbd.rotation.y = 0.03; scene.add(kbd);
  {
    const U = 0.019, KW = 22.5 * U, KD = 6.5 * U; // paso de tecla 19 mm; ancho y fondo del bloque de teclas
    const keys = []; // [x, fila, ancho, alto, texto, modificador]
    const row = (r, x0, list) => { let x = x0; for (const k of list) { if (typeof k === 'number') { x += k; continue; } const [t, w = 1, h = 1, mod = false] = k; keys.push([x, r, w, h, t, mod]); x += w; } };
    const F = (t) => [t, 1, 1, true];
    row(0, 0, [F('Esc'), 1, F('F1'), F('F2'), F('F3'), F('F4'), 0.5, F('F5'), F('F6'), F('F7'), F('F8'), 0.5, F('F9'), F('F10'), F('F11'), F('F12'), 0.25, F('Impr'), F('Bloq'), F('Pausa')]);
    row(1.5, 0, [['º'], ['1'], ['2'], ['3'], ['4'], ['5'], ['6'], ['7'], ['8'], ['9'], ['0'], ["'"], ['¡'], ['←', 2, 1, true], 0.25, F('Insert'), F('Inicio'), F('RePág'), 0.25, F('Num'), ['/'], ['*'], ['-']]);
    row(2.5, 0, [['Tab', 1.5, 1, true], ['Q'], ['W'], ['E'], ['R'], ['T'], ['Y'], ['U'], ['I'], ['O'], ['P'], ['`'], ['+'], ['Intro', 1.5, 1, true], 0.25, F('Supr'), F('Fin'), F('AvPág'), 0.25, ['7'], ['8'], ['9'], ['+', 1, 2]]);
    row(3.5, 0, [['Bloq Mayús', 1.75, 1, true], ['A'], ['S'], ['D'], ['F'], ['G'], ['H'], ['J'], ['K'], ['L'], ['Ñ'], ['´'], ['Ç'], ['', 1.25, 1, true], 3.5, ['4'], ['5'], ['6']]);
    row(4.5, 0, [['⇧', 1.25, 1, true], ['<'], ['Z'], ['X'], ['C'], ['V'], ['B'], ['N'], ['M'], [','], ['.'], ['-'], ['⇧', 2.75, 1, true], 1.25, F('↑'), 1.25, ['1'], ['2'], ['3'], ['Intro', 1, 2, true]]);
    row(5.5, 0, [['Ctrl', 1.5, 1, true], ['', 1, 1, true], ['Alt', 1.5, 1, true], ['', 7, 1], ['Alt Gr', 1.5, 1, true], ['', 1, 1, true], ['Ctrl', 1.5, 1, true], 0.25, F('←'), F('↓'), F('→'), 0.25, ['0', 2], ['.']]);
    const PX = 64, cw = Math.round(KW / U * PX), ch = Math.round(KD / U * PX);
    const legend = canvasTex(cw, ch, (g) => {
      g.fillStyle = '#bdb5a2'; g.fillRect(0, 0, cw, ch);
      g.textBaseline = 'middle';
      for (const [x, r, w, h, t, mod] of keys) {
        const px = x * PX, py = r * PX, pw = w * PX, ph = h * PX;
        g.fillStyle = mod ? '#c3baa4' : '#d9d1bf'; // beige de teclado viejo: el blanco se quemaba con la luz de la pantalla g.fillRect(px, py, pw, ph);
        g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(px + 8, py + 6, pw - 16, 3); // canto de luz arriba
        g.fillStyle = '#2a2723'; g.font = `${t.length > 2 ? 600 : 700} ${t.length > 4 ? 15 : t.length > 2 ? 19 : 30}px Arial, sans-serif`;
        if (t) g.fillText(t, px + 11, py + (t.length > 2 ? ph - 18 : 26));
      }
    });
    legend.anisotropy = 8;
    const geos = [];
    for (const [x, r, w, h] of keys) {
      const kw = w * U - 0.0032, kd = h * U - 0.0032;
      const gk = new RoundedBoxGeometry(kw, 0.008, kd, 2, 0.0016);
      gk.translate(x * U + (w * U) / 2 - KW / 2, 0.0145 + r * 0.0006, r * U + (h * U) / 2 - KD / 2); // la fila de arriba un pelo más alta
      geos.push(gk);
    }
    const keysGeo = mergeGeometries(geos), p = keysGeo.attributes.position, uv = keysGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + KW / 2) / KW, 1 - (p.getZ(i) + KD / 2) / KD); // proyección en planta
    const keyMesh = new THREE.Mesh(keysGeo, new THREE.MeshStandardMaterial({ map: legend, roughness: 0.55 }));
    keyMesh.castShadow = keyMesh.receiveShadow = true;
    const plate = new THREE.Group(); plate.position.z = 0.012; plate.add(keyMesh); kbd.add(plate);
    const body = std(0xd6cfbd, { roughness: 0.6 });
    add(rbox(KW + 0.022, 0.016, KD + 0.04, 0.006), body, 0, 0.008, 0.006, kbd); // carcasa
    add(rbox(KW + 0.006, 0.004, KD + 0.006, 0.002), std(0x8f897b, { roughness: 0.8 }), 0, 0.0145, 0.012, kbd, false); // fondo oscuro entre teclas
    for (const [k, on] of [[0, true], [1, false], [2, false]]) add(box(0.004, 0.001, 0.002), on ? new THREE.MeshBasicMaterial({ color: 0x5cff7a }) : std(0x3a4a3c), KW / 2 - 0.07 + k * 0.016, 0.0165, -KD / 2 + 0.004, kbd, false); // luces: Bloq Num encendida
    kbd.rotation.x = 0.045; // patas de atrás desplegadas
  }

  /* ---------- ratón óptico de la época, con su luz roja debajo ---------- */
  const mouse = new THREE.Group(); mouse.position.set(0.335, DESK_Y + 0.003, -0.19); mouse.rotation.y = 0.35; scene.add(mouse); // girado: se ven los botones y el perfil
  {
    const L = 0.115, W = 0.062, H = 0.032;
    const mg = new THREE.SphereGeometry(1, 64, 40), mp = mg.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      let x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i); // z: -1 delante, +1 atrás
      const back = (z + 1) / 2;
      x = Math.sign(x) * Math.pow(Math.abs(x), 0.75) * (W / 2) * (0.8 + 0.2 * back); // laterales más rectos; más estrecho delante
      y = y < 0 ? y * 0.08 * H : Math.pow(y, 0.6) * H * (0.6 + 0.4 * Math.sin(back * Math.PI * 0.85)); // base plana, lomo ancho y joroba hacia atrás
      z *= L / 2;
      mp.setXYZ(i, x, y + 0.003, z);
    }
    mg.computeVertexNormals(); mg.computeBoundingBox();
    const MP = 256, shell = canvasTex(MP, MP * 2, (g, w, h) => { // botones y rueda dibujados en planta
      g.fillStyle = '#e8e3d6'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#7d776b'; g.fillRect(w / 2 - 1.5, 0, 3, h * 0.42); // raya entre botones
      g.strokeStyle = '#7d776b'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, h * 0.44); g.quadraticCurveTo(w / 2, h * 0.36, w, h * 0.44); g.stroke(); // fin de los botones
      g.fillStyle = '#2b2a28'; g.fillRect(w / 2 - 9, h * 0.13, 18, h * 0.14); // hueco de la rueda
    });
    for (let i = 0; i < mp.count; i++) mg.attributes.uv.setXY(i, mp.getX(i) / W + 0.5, 1 - (mp.getZ(i) / L + 0.5));
    const m = add(mg, new THREE.MeshStandardMaterial({ map: shell, roughness: 0.42 }), 0, 0, 0, mouse);
    const wheel = add(new THREE.CylinderGeometry(0.0085, 0.0085, 0.007, 24), std(0x3a3936, { roughness: 0.7 }), 0, H * (0.6 + 0.4 * Math.sin(0.2 * Math.PI * 0.85)) + 0.003 - 0.0062, -L / 2 + L * 0.2, mouse); wheel.rotation.z = Math.PI / 2; // rueda
    const red = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,40,30,.9)'); gr.addColorStop(1, 'rgba(255,40,30,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
    add(new THREE.PlaneGeometry(0.085, 0.12), new THREE.MeshBasicMaterial({ map: red, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.3 }), 0, 0.0012, 0, mouse, false).rotation.x = -Math.PI / 2; // la luz roja del sensor, que se escapa por debajo
    m.castShadow = true;
  }
  const padTex = canvasTex(256, 220, (g, w, h) => { // tela azul con una onda clara en una esquina
    g.fillStyle = '#26385e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.05})`; g.fillRect(rnd() * w, rnd() * h, 1, 1); }
    g.strokeStyle = 'rgba(170,200,240,.35)'; g.lineWidth = 5; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(0, h - 30 - k * 14); g.bezierCurveTo(60, h - 70 - k * 14, 120, h - 10 - k * 14, 200, h - 40 - k * 14); g.stroke(); }
  });
  add(rbox(0.21, 0.003, 0.18, 0.0014), [std(0x1d2b4a), std(0x1d2b4a), new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.95 }), std(0x1d2b4a), std(0x1d2b4a), std(0x1d2b4a)], 0.335, DESK_Y + 0.0015, -0.2, scene, false).rotation.y = 0.06; // alfombrilla, de tela

  // Cables: del teclado y del ratón a la parte de atrás de la torre, apoyados en la mesa.
  const cable = (pts, color) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, DESK_Y + y, z))), 96, 0.0028, 10), std(color, { roughness: 0.6 }), 0, 0, 0, scene, false); // 2,8 mm, como un cable de verdad (con MSAA ya no se pinta a trozos)
  // Recorridos por los huecos: el del teclado rodea el pie del monitor por la derecha; los dos entran por detrás de la torre.
  cable([[-0.03, 0.008, -0.279], [0.04, 0.0045, -0.33], [0.13, 0.0045, -0.4], [0.16, 0.0045, -0.55], [0.22, 0.0045, -0.68], [0.45, 0.0045, -0.74], [0.54, 0.05, -0.74]], 0xbdb6a4);
  cable([[0.316, 0.008, -0.246], [0.33, 0.0045, -0.31], [0.41, 0.0045, -0.42], [0.43, 0.0045, -0.66], [0.47, 0.0045, -0.745], [0.56, 0.08, -0.745]], 0xbdb6a4);

  /* ---------- consola portátil, sin logos, con una partida en pantalla ---------- */
  // La pantalla va pintada en la textura del modelo: una calle de noche vista desde arriba con un taxi, dibujada por nosotros.
  M.psp.traverse((m) => { if (m.isMesh && m.material.emissiveMap) Object.assign(m.material, { emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.9 }); });

  /* ---------- PSP: el modelo viene inclinado; se gira para dejarla plana ---------- */
  const layFlat = (o) => {
    const pts = []; o.updateMatrixWorld(true);
    o.traverse((m) => { if (m.isMesh) { const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i += 3) pts.push(V().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)); } });
    const c = pts.reduce((acc, q) => acc.add(q), V()).divideScalar(pts.length), C = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const q of pts) { const d = [q.x - c.x, q.y - c.y, q.z - c.z]; for (let i = 0; i < 9; i++) C[i] += d[(i / 3) | 0] * d[i % 3]; }
    const t = C[0] + C[4] + C[8]; let v = new THREE.Vector3(0.3, 0.8, 0.5);
    for (let k = 0; k < 60; k++) v.set(t * v.x - (C[0] * v.x + C[1] * v.y + C[2] * v.z), t * v.y - (C[3] * v.x + C[4] * v.y + C[5] * v.z), t * v.z - (C[6] * v.x + C[7] * v.y + C[8] * v.z)).normalize(); // eje de menos varianza
    const w = new THREE.Group(); w.add(o); w.quaternion.setFromUnitVectors(v, new THREE.Vector3(0, 1, 0)); return w;
  };
  place(layFlat(M.psp), 'h', 0.17, -0.2, DESK_Y, -0.37, 0.12); // la PSP, plana sobre la mesa (el modelo viene inclinado), a la izquierda del teclado

  /* ---------- globo terráqueo, en tostados y encendido por dentro ---------- */
  const sphere = byMat(M.globo, 'material');
  { // la bola gira sobre su propio centro: se lleva la geometría al origen
    sphere.geometry.computeBoundingBox(); const c = sphere.geometry.boundingBox.getCenter(V());
    sphere.geometry.translate(-c.x, -c.y, -c.z);
    sphere.position.add(c.applyMatrix4(new THREE.Matrix4().compose(V(), sphere.quaternion, sphere.scale)));
  }
  Object.assign(sphere.material, { emissive: new THREE.Color(0xffb877), emissiveMap: sphere.material.map, emissiveIntensity: 0.8 }); // es la lámpara de la mesa
  sphere.userData.noBake = true; // gira: su luz no se hornea
  const sphereQ = sphere.quaternion.clone(), spin = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const AXIS = (() => { // eje de los polos, en la malla: del polo norte (vértices con uv.y ≈ 1) al sur (≈ 0); la Y del modelo no lo es y el globo daba tumbos
    const pos = sphere.geometry.attributes.position, uv = sphere.geometry.attributes.uv, S = V(), N = V();
    for (let i = 0; i < pos.count; i++) { const v = uv.getY(i); if (v < 0.02) S.add(V().fromBufferAttribute(pos, i)); else if (v > 0.98) N.add(V().fromBufferAttribute(pos, i)); }
    return S.sub(N).normalize();
  })();
  const REST = 1.0, globe = { a: REST }; // quieta con España en el centro (en horizontal) de la cara que se ve de pie (calculado con el eje de lado: 0,99 en escritorio, 1,00 en vertical); un clic (o su botón de teclado) le da una vuelta y vuelve a quedar igual
  const spinGlobe = () => { if (!gsap.isTweening(globe)) gsap.to(globe, { a: REST + Math.PI * 2, duration: 1.6, ease: 'power2.inOut', onComplete: () => { globe.a = REST; } }); };
  M.globo.rotation.y = Math.PI / 2; // el modelo trae el eje inclinado 20° hacia quien mira; girado, se inclina de lado, en el plano del meridiano, como un globo de mesa (el dueño)
  place(M.globo, 'y', 0.34, -0.55, DESK_Y, -0.6);
  // El globo hace de lámpara: luz cálida que baña la mesa y da sombras, contra el azul de la pantalla y la noche.
  const globeLight = new THREE.PointLight(0xffa050, 0.9, 2.2, 2); globeLight.position.copy(new THREE.Box3().setFromObject(sphere).getCenter(V())).add(V().set(0, 0.06, 0.04)); M.globo.traverse((m) => { if (m.isMesh) m.castShadow = false; }); scene.add(globeLight); city.uniforms.uGlobe.value.copy(globeLight.position); // en el centro de la bola; el pie y el meridiano no proyectan su sombra (salía una franja detrás)
  globeLight.castShadow = true; globeLight.shadow.mapSize.set(512, 512); globeLight.shadow.bias = -0.002; globeLight.shadow.camera.near = 0.13; // empieza fuera de la bola

  /* ---------- cascos, tumbados en la mesa ---------- */
  M.cascos.rotation.x = -Math.PI / 2;
  place(M.cascos, 'h', 0.2, -0.27, DESK_Y, -0.64, 0.6);

  /* ---------- webcam de bola, encima de la torre ---------- */
  M.webcam.traverse((m) => { if (m.isMesh && m.material.color && m.material.color.getHSL({}).l > 0.6) { m.material.color.set(0xc9c5bc); m.material.roughness = 0.6; } }); // blanco puro a gris claro
  place(M.webcam, 'y', 0.1, 0.6, DESK_Y + 0.42, -0.42, -0.5);

  /* ---------- caja del juego de la consola, con su portada (decisión del dueño) ---------- */
  {
    // Como las de la consola (3n, el dueño): estuche de plástico transparente con brillo y cantos redondeados, la hoja de la portada dentro y su franja de arriba en negro, sin logo.
    const cv2 = document.createElement('canvas'); cv2.width = 300; cv2.height = 514;
    const cover = new THREE.CanvasTexture(cv2); cover.colorSpace = THREE.SRGBColorSpace; cover.anisotropy = 4; // la misma textura antes y después de cargar: el horneado la copia al montar
    texLoader.load('/tex/gta-lcs.jpg', (t) => { const g = cv2.getContext('2d'); g.drawImage(t.image, 0, 0); g.filter = 'blur(5px)'; g.drawImage(t.image, 0, 0); g.filter = 'none'; g.fillStyle = '#111214'; g.fillRect(0, 0, 300, 68); cover.needsUpdate = true; }); // la portada real (decisión del dueño), difuminada para que el logotipo no se lea (debajo, sin difuminar, para que los bordes no se oscurezcan); la franja de arriba, en negro
    const c = new THREE.Group(); c.position.set(-0.37, DESK_Y, -0.46); c.rotation.y = 0.3; scene.add(c);
    const sheetSide = std(0x16171a, { roughness: 0.6 }); // canto de la hoja: el lomo negro de estas cajas
    add(box(0.097, 0.0008, 0.17), [sheetSide, sheetSide, new THREE.MeshStandardMaterial({ map: cover, color: 0xb0b0b0, roughness: 0.8 }), sheetSide, sheetSide, sheetSide], 0, 0.0134, 0, c); // la hoja con la portada, fina bajo la tapa (gruesa se leía como un libro, el dueño): misma caja de 24 vértices y centro a 6 mm del de antes, así sigue casando con el horneado
    const clear = add(new RoundedBoxGeometry(0.104, 0.0145, 0.178, 3, 0.0035), new THREE.MeshStandardMaterial({ color: 0xdfe6ee, transparent: true, opacity: 0.12, roughness: 0.1, depthWrite: false }), 0, 0.00725, 0, c, false); // el estuche: transparente, no se hornea (con horneado pasa a un brillo tenue)
    clear.renderOrder = 1;
    // 3n, segunda vuelta (el dueño: «aún se puede mejorar»): que se lea estuche y no bloque. Sin hornear y sin luz propia (MeshBasic): con el horneado no quedan luces que las alumbren.
    // Hueco oscuro bajo la hoja, ranuras de la bisagra a la izquierda, labio claro en el canto de arriba y el brillo del plástico en diagonal.
    const flat = (color, o = {}) => new THREE.MeshBasicMaterial({ color, ...o });
    add(new RoundedBoxGeometry(0.101, 0.0128, 0.175, 2, 0.002), flat(0x0b0b0d), 0.0005, 0.0066, 0, c, false); // el hueco de la caja, oscuro: se ve por las paredes transparentes, sin canto claro de hojas
    const lip = flat(0xf3efe6, { transparent: true, opacity: 0.22, depthWrite: false });
    [-0.0485, -0.0455].forEach((x) => { const m = add(box(0.0006, 0.0004, 0.174), lip, x, 0.0147, 0, c, false); m.renderOrder = 2; }); // las dos ranuras de la bisagra, en el plástico: sin lomo negro, la funda da la vuelta por debajo (la barra oscura se veía falsa, el dueño)
    [[0.0985, 0.0012, 0, 0.0866], [0.0985, 0.0012, 0, -0.0866], [0.0012, 0.172, 0.0508, 0]].forEach(([w, d, x, z]) => { const m = add(box(w, 0.0004, d), lip, x + (w > 0.01 ? 0.003 : 0), 0.0147, z, c, false); m.renderOrder = 2; }); // labio del plástico en los cantos (el del lomo ya lo hace la bisagra)
    const gc = document.createElement('canvas'); gc.width = 64; gc.height = 128; const gg = gc.getContext('2d');
    const gl = gg.createLinearGradient(0, 128, 64, 0); [[0.22, 0], [0.34, 0.7], [0.42, 0.18], [0.5, 0], [0.56, 0.4], [0.6, 0]].forEach(([t, a]) => gl.addColorStop(t, `rgba(255,250,240,${a})`)); gg.fillStyle = gl; gg.fillRect(0, 0, 64, 128); // dos franjas de brillo, una ancha y otra fina
    const glint = add(new THREE.PlaneGeometry(0.098, 0.172), flat(0xffffff, { map: new THREE.CanvasTexture(gc), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }), 0.003, 0.0149, 0, c, false);
    glint.rotation.x = -Math.PI / 2; glint.renderOrder = 2;
  }


  /* ---------- planta en el alféizar, a contraluz de la ciudad ---------- */
  place(M.planta, 'y', 0.2, -0.4, WIN.y0, -0.909, 0.6); // 20 cm y girada para ocupar poco fondo: así cabe delante de la ventana (la parte de atrás, a 1 cm de las hojas de la ventana, más que lo que se mece)

  /* ---------- lapicero: el vaso del modelo con los lápices de pie dentro ---------- */
  {
    const meshes = [];
    M.lapicero.updateMatrixWorld(true);
    M.lapicero.traverse((m) => { if (m.isMesh) meshes.push(m); });
    const tag = (m) => m.name + ' ' + (m.parent ? m.parent.name : '');
    const cupM = meshes.find((m) => /pencilcup/.test(tag(m))) || meshes[0];
    const g = new THREE.Group(); g.position.set(-0.66, DESK_Y, -0.36); g.rotation.y = 0.5; scene.add(g);
    let k = 1; // escala para que el vaso mida 10 cm
    for (const m of meshes) {
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld); geo.computeBoundingBox();
      const sz = geo.boundingBox.getSize(V()), c = geo.boundingBox.getCenter(V());
      geo.translate(-c.x, -c.y, -c.z);
      if (m === cupM) k = 0.1 / sz.y;
      m.userData.geo = geo; m.userData.sz = sz;
    }
    let i = 0;
    for (const m of meshes) {
      const { geo, sz } = m.userData, long = Math.max(sz.x, sz.y, sz.z);
      if (m !== cupM && long !== sz.y) { if (long === sz.x) geo.rotateZ(Math.PI / 2); else geo.rotateX(Math.PI / 2); } // de pie
      geo.scale(k, k, k); geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, m.material); mesh.castShadow = mesh.receiveShadow = true;
      const h = geo.boundingBox.max.y - geo.boundingBox.min.y;
      if (m === cupM) mesh.position.set(0, h / 2, 0);
      else if (/eraser/.test(tag(m))) { mesh.geometry.rotateZ(Math.PI / 2); mesh.geometry.computeBoundingBox(); const hh = mesh.geometry.boundingBox.max.y; mesh.position.set(0.075, hh, 0.03); } // la goma, fuera, tumbada en la mesa
      else { const a = i++ * 2.4; mesh.position.set(Math.cos(a) * 0.012, 0.012 + h / 2, Math.sin(a) * 0.012); mesh.rotation.set(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12); }
      g.add(mesh);
    }
  }


  /* ---------- pila de CDs y cajas de juegos de PC, con portadas inventadas ---------- */
  {
    const lomo = (txt, bg, fg) => canvasTex(512, 40, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = '700 22px Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText(txt, 14, h / 2 + 1); });
    const portada = (title, bg, fg, deco) => canvasTex(256, 256, (g) => { g.fillStyle = bg; g.fillRect(0, 0, 256, 256); deco(g); g.fillStyle = fg; g.font = '800 30px Arial, sans-serif'; g.fillText(title, 16, 226); });
    const stack = new THREE.Group(); stack.position.set(0.3, DESK_Y, -0.56); stack.rotation.y = -0.25; scene.add(stack);
    const clear = std(0xd8dde0, { roughness: 0.15, transparent: true, opacity: 0.45 });
    const items = [ // [ancho, alto, fondo, lomo, portada]
      // Juegos con títulos inventados, en letra genérica, sin logos ni portadas originales.
      [0.135, 0.016, 0.19, lomo('TAXI NOCTURNO', '#f2c230', '#141414'), portada('TAXI NOCTURNO', '#f2c230', '#141414', (g) => { g.fillStyle = '#141414'; for (let x = 0; x < 256; x += 32) { g.fillRect(x, 20, 16, 16); g.fillRect(x + 16, 36, 16, 16); } g.fillStyle = '#d0563a'; g.beginPath(); g.arc(70, 130, 22, 0, 7); g.arc(186, 130, 22, 0, 7); g.fill(); })],
      [0.135, 0.016, 0.19, lomo('ASFALTO SALVAJE', '#101010', '#e8e8e8'), portada('ASFALTO SALVAJE', '#101010', '#e8e8e8', (g) => { g.strokeStyle = '#e0a42c'; g.lineWidth = 3; for (let k = 0; k < 9; k++) { g.beginPath(); g.moveTo(0, 60 + k * 14); g.lineTo(256, 40 + k * 18); g.stroke(); } })],
      [0.142, 0.01, 0.125, lomo('MIX VERANO', '#f4f1ea', '#222'), portada('mix verano', '#f4f1ea', '#222', (g) => { g.fillStyle = '#e0a42c'; g.beginPath(); g.arc(180, 70, 40, 0, 7); g.fill(); })],
      [0.142, 0.01, 0.125, lomo('DIRECTO EN SANTIAGO', '#2b2b2b', '#e9e3d2'), portada('DIRECTO', '#2b2b2b', '#e9e3d2', (g) => { g.fillStyle = '#d0563a'; g.fillRect(20, 30, 216, 8); })],
      [0.142, 0.01, 0.125, lomo('Drivers placa base', '#3a5d8f', '#fff'), portada('DRIVERS', '#3a5d8f', '#fff', (g) => { g.fillStyle = '#fff'; g.fillRect(20, 40, 120, 10); })],
      [0.142, 0.01, 0.125, lomo('CD-R  fotos Sanxenxo', '#d8d4c8', '#333'), portada('fotos', '#d8d4c8', '#333', () => {})],
    ];
    let y = 0;
    items.forEach(([w, h, d, sp, cov], i) => {
      const side = std(0xd9d6cf, { roughness: 0.4 }), spine = new THREE.MeshStandardMaterial({ map: sp, roughness: 0.45 }), top = new THREE.MeshStandardMaterial({ map: cov, roughness: 0.35 });
      const ry = -Math.PI / 2 + (i % 2 ? 0.03 : -0.025) * (1 + i * 0.25); // apiladas a mano, pero sin volar // +x (lomo) mira a la cámara tras girar; +y, portada
      const it = add(box(w, h, d), [spine, side, top, side, side, side], 0, y + h / 2, 0, stack); it.rotation.y = ry; it.userData.bakeVtx = true; // por vértice: en el atlas sus islas salían aplastadas (≈2 px) y el lomo cogía la luz de la isla vecina
      if (h < 0.012) add(box(w + 0.002, h + 0.001, d + 0.002), clear, 0, y + h / 2, 0, stack, false).rotation.y = ry; // caja de plástico transparente
      y += h;
    });
  }

  /* ---------- corcho en la pared del fondo, entero (con el marco, de x 1,175 a 1,585; la pared lateral empieza en 1,60), con una entrada y dos fotos ---------- */
  {
    const cork = canvasTex(390, 360, (g, w, h) => {
      g.fillStyle = '#a77a4c'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) { const v = 120 + rnd() * 90; g.fillStyle = `rgba(${v | 0},${(v * 0.72) | 0},${(v * 0.45) | 0},0.5)`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
      g.save(); g.translate(18, 20); g.rotate(-0.03); g.scale(1.25, 1.25); // entrada de fútbol, sin equipos ni escudos
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(4, 5, 200, 84); g.fillStyle = '#efe6d2'; g.fillRect(0, 0, 200, 84); g.fillStyle = '#2f7a4a'; g.fillRect(0, 0, 200, 22);
      g.fillStyle = '#fff'; g.font = '700 14px Arial'; g.fillText('ENTRADA · FÚTBOL', 10, 16); g.fillStyle = '#222'; g.font = '700 17px Arial'; g.fillText('Estadio San Lázaro', 10, 46); g.font = '14px Arial'; g.fillText('Domingo · 17:00 h', 10, 66); g.font = '12px Arial'; g.fillText('Tribuna · Fila 8', 10, 80);
      g.setLineDash([4, 4]); g.strokeStyle = '#999'; g.beginPath(); g.moveTo(160, 22); g.lineTo(160, 84); g.stroke(); g.restore();
      const photo = (x, y, r, paint) => { g.save(); g.translate(x, y); g.rotate(r); g.scale(1.05, 1.05); // foto con borde blanco
        g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(5, 6, 150, 170); g.fillStyle = '#f4f2ec'; g.fillRect(0, 0, 150, 170);
        g.save(); g.beginPath(); g.rect(10, 10, 130, 130); g.clip(); paint(); g.restore();
        g.restore(); };
      photo(22, 150, 0.05, () => { // atardecer en el monte: lomas y unos pinos, sin nada reconocible
        const sk = g.createLinearGradient(0, 10, 0, 90); sk.addColorStop(0, '#7f8fb0'); sk.addColorStop(1, '#f2c48a'); g.fillStyle = sk; g.fillRect(10, 10, 130, 90);
        g.fillStyle = '#f8e2b0'; g.beginPath(); g.arc(104, 78, 9, 0, 7); g.fill();
        for (const [y0, a, c] of [[82, 10, '#7a8a6a'], [96, 14, '#4f6a46'], [116, 12, '#2f4a30']]) { g.fillStyle = c; g.beginPath(); g.moveTo(10, 140); for (let x = 10; x <= 140; x += 5) g.lineTo(x, y0 - a * Math.sin(x * 0.045 + y0)); g.lineTo(140, 140); g.fill(); }
        g.fillStyle = '#1f3322'; for (const [tx, ty, th] of [[30, 112, 22], [40, 116, 16], [122, 108, 26]]) { g.beginPath(); g.moveTo(tx, ty - th); g.lineTo(tx - th * 0.3, ty); g.lineTo(tx + th * 0.3, ty); g.fill(); }
      });
      photo(205, 135, -0.07, () => { // playa al atardecer
        const ph = g.createLinearGradient(0, 10, 0, 140); ph.addColorStop(0, '#f0a35a'); ph.addColorStop(0.55, '#e7c08a'); ph.addColorStop(0.56, '#3d6f8f'); ph.addColorStop(1, '#d8c49a'); g.fillStyle = ph; g.fillRect(10, 10, 130, 130);
      });
      for (const [x, y, c] of [[246, 30, '#d0563a'], [100, 156, '#2f6fbf'], [287, 140, '#3fa05a']]) { g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(x + 3, y + 3, 6, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); } // chinchetas
    });
    const bw = 0.38, bh = 0.35, cx = 1.38, cy = 1.45, frame = std(0x6a4a2c, { roughness: 0.7 });
    add(box(bw, bh, 0.012), [frame, frame, frame, frame, new THREE.MeshStandardMaterial({ map: cork, roughness: 0.95 }), frame], cx, cy, WALL_Z + 0.066, scene, false); // apoyado en la pared (su espalda, en WALL_Z + 0,06)
    const fr = std(0x8a6a48, { roughness: 0.6 });
    for (const [w, h, x, y] of [[bw + 0.018, 0.018, cx, cy + bh / 2], [bw + 0.018, 0.018, cx, cy - bh / 2], [0.018, bh, cx - bw / 2, cy], [0.018, bh, cx + bw / 2, cy]]) add(box(w, h, 0.02), fr, x, y, WALL_Z + 0.07, scene, false); // marco de madera: los largueros cubren justo los montantes en las esquinas, y todo pegado a la pared
  }

  /* ---------- laterales (se ven al girar la cámara): restos de la infancia y lo de cada día ---------- */
  // A su medida real, con el origen en la base: perchero hecho en Blender por script (tools/models/objetos.py); estantería y balón de Poly Haven (CC0);
  // mochila, paraguas, termo y las tres maquetas de coches, de Sketchfab (CC BY, créditos en el pie), preparados con tools/models/sketchfab.py.
  const put = (name, x, y, z, ry = 0) => { // en un grupo: el nodo trae su propia escala y traslación (posiciones cuantizadas con meshopt)
    const o = M[name] || M.objetos.getObjectByName(name), g = new THREE.Group(); o.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
    g.add(o); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g); return g;
  };
  M.estanteria.traverse((m) => { if (m.isMesh) m.material.color.set(0xa98a6a); }); // la madera gris del modelo, a la luz cálida, salía rosada
  const SHELF_TOP = new THREE.Box3().setFromObject(place(M.estanteria, 'h', 0.893, -1.44, 0, -0.33, Math.PI / 2), true).max.y; // estantería baja contra la pared izquierda, a escala real, cortada por la tercera balda
  for (const [n, x, y, z, ry] of [['coche_lasley', -1.46, SHELF_TOP + 0.0082, -0.49, 0.95], ['coche_sanremo', -1.4, SHELF_TOP, -0.2, -0.6], ['coche_asti', -1.47, SHELF_TOP, 0.02, 0.2]]) put(n, x, y, z, ry).scale.setScalar(1.6); // maquetas de rally a escala 1:28 (unos 15 cm): una encima de la revista, otra en diagonal hacia la habitación y otra aparcada
  { // Lo que hay en la estantería: libros de texto, diccionarios, juegos de PC, revistas, cómics, manga, novelas, CDs, cintas y una lata de galletas.
    // Títulos, editoriales y grupos, inventados; sin marcas. Libros con volumen (tapas, bloque de páginas y lomo curvo), colores apagados y algo de desgaste.
    // Todo en una malla y un material con un atlas pintado aquí: una llamada de dibujo, y se hornea como el resto.
    let sd = 7; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647; // su propia serie: rnd() es la de las nubes del fondo de pantalla
    const FRONT = -1.3, ZA = -0.712, ZB = 0.058, K = 1100, AW = 2048, AH = 1024, items = []; // FRONT: lomos 2 cm por dentro del canto; ZA..ZB: hueco útil; K: px del atlas por metro
    const mute = (hex, k = 0.38) => { const c = new THREE.Color(hex), l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; c.lerp(new THREE.Color(l, l, l), k).multiplyScalar(0.86); return '#' + c.getHexString(); }; // menos saturado y algo más oscuro: papel y cartón de años
    // it: d fondo, h alto, t grueso; kind: hard (tapa dura), soft (rústica), case (caja de plástico); flat: tumbado; lean: inclinado hacia -z, apoyado en el anterior; dx: cuánto sobresale (+) o se mete (-)
    const shelf = (y, z, list) => {
      for (const it of list) {
        if (it.gap) { z += it.gap; continue; }
        if (it.pile) { let yy = y; for (const p of it.pile) { items.push({ ...p, flat: true, x: FRONT - p.d / 2 - 0.004 + (r() - 0.5) * 0.006, y: yy, z: z + 0.008 + it.len / 2 + (r() - 0.5) * 0.004, ry: (r() - 0.5) * 0.04 }); yy += p.t; } z += it.len + 0.016; continue; } // descuadradas a mano, sin salirse
        if (it.at) { items.push({ ...it, x: FRONT - it.d / 2 + (it.dx || 0), y: y + (it.at.y || 0), z: it.at.z }); continue; } // colocado a mano (encima de una fila, detrás de otra)
        const sl = it.lean ? it.h * Math.sin(it.lean) : 0;
        items.push({ ...it, x: FRONT - it.d / 2 + (it.dx ?? (r() - 0.5) * 0.012), y, z: z + it.t / 2 + sl }); z += it.t + 0.0008 + sl;
      }
      if (z > ZB + 0.002) console.warn('estantería: la balda de', y, 'se sale', (z - ZB).toFixed(3), 'm');
    };
    const tb = (title, sub, bg, t, o = {}) => ({ kind: 'hard', title, sub, bg: mute(bg), t, d: 0.19 + r() * 0.015, h: 0.226 + r() * 0.01, fg: '#eee6d4', ...o });
    shelf(0.108, ZA, [ // abajo: libros de texto de 4.º de ESO, diccionarios (uno apoyado) y juegos de PC
      tb('MATEMÁTICAS 4', 'ESO · Alameda', '#2a5d9a', 0.022, { band: '#d8b24a' }), tb('LINGUA GALEGA E LITERATURA 4', 'ESO · Alameda', '#3c7a52', 0.02, { band: '#e8dcc0' }), tb('LENGUA CASTELLANA Y LITERATURA 4', 'ESO · Alameda', '#a8473a', 0.024, { band: '#e8dcc0' }),
      tb('FÍSICA E QUÍMICA 4', 'ESO · Alameda', '#6d4f8a', 0.018, { dx: 0.012 }), tb('XEOGRAFÍA E HISTORIA 4', 'ESO · Alameda', '#c08040', 0.026, { band: '#3a3026' }), tb('BIOLOXÍA E XEOLOXÍA 4', 'ESO · Alameda', '#3f8a80', 0.019),
      tb("ENGLISH 4 · STUDENT'S BOOK", 'Oakfield', '#c9503f', 0.013, { kind: 'soft' }), tb('ENGLISH 4 · WORKBOOK', 'Oakfield', '#e6dcc4', 0.007, { kind: 'soft', fg: '#a8473a', dx: -0.01 }), tb('TECNOLOXÍA 4', 'ESO · Alameda', '#55606a', 0.016),
      { gap: 0.006 }, tb('DICCIONARIO DE LA LENGUA', 'Ed. Brétema', '#7a2a2c', 0.056, { h: 0.226, d: 0.165, band: '#b8964a' }),
      tb('DICIONARIO GALEGO', 'Ed. Brétema', '#2c4660', 0.043, { h: 0.212, d: 0.15, band: '#b8964a', lean: 0.24, dx: -0.004 }), { gap: 0.03 },
      ...[['VELOCIDAD EXTREMA II', '#a82a24'], ['ISLA PERDIDA', '#24607a'], ['TORNEO DE CAMPEONES', '#2a2a2a'], ['GUERRA DE CLANES', '#6a6630']].map(([title, bg]) => ({ kind: 'case', title, sub: 'PC', bg: mute(bg, 0.25), fg: '#ececec', d: 0.135, h: 0.19, t: 0.0145, dx: 0 })),
      { gap: 0.01 }, ...[['MATEMÁTICAS 3', '#7a3a5a'], ['LINGUA GALEGA 3', '#5a7a3a'], ['FÍSICA E QUÍMICA 3', '#3a5a7a'], ['XEOGRAFÍA 3', '#8a6a3a']].map(([t, c], i) => tb(t, 'ESO · Alameda', c, 0.017 + 0.004 * (i % 2), { dx: -0.006 - 0.004 * i })), // los del curso pasado, más metidos
      { gap: 0.012 }, { len: 0.19, pile: [['RUTA NOCTURNA', '#141820', '#e0b440'], ['IMPERIOS DE BRONCE', '#5b3a1e', '#eedcb4'], ['COMANDO ÁRTICO', '#cfd6da', '#20364d'], ['LIGA MÁNAGER', '#1f6a3a', '#fff'], ['DRAGONES DE ÁMBAR', '#3c1f4f', '#e0ac4c']].map(([title, bg, fg]) => ({ kind: 'case', title, sub: 'PC CD-ROM', bg: mute(bg, 0.25), fg, d: 0.135, h: 0.19, t: 0.0145 })) },
    ]);
    const manga = Array.from({ length: 11 }, (_, i) => ({ kind: 'soft', title: `KAZE NO KEN  ${i + 1}`, sub: '', bg: '#e9e4d8', fg: '#262422', d: 0.113, h: 0.178, t: 0.0152, band: mute(['#c2342b', '#2a6fb0', '#e09a24'][i % 3], 0.25), manga: true, dx: 0, lean: i === 10 ? 0.19 : 0 }));
    shelf(0.392, ZA, [ // en medio: revistas de juegos, cómics, una serie de manga y dos novelas tumbadas encima
      { len: 0.285, pile: Array.from({ length: 15 }, (_, i) => ({ kind: 'soft', title: `PAD & PÍXEL · nº ${22 + i}`, sub: `${['ene', 'feb', 'mar', 'abr', 'mai', 'xuñ', 'xul', 'ago', 'set', 'out', 'nov', 'dec'][(i + 9) % 12]}`, bg: mute(['#d0563a', '#1b2a4a', '#e8c040', '#2f7a4a', '#e6dcc4', '#3d6f8f'][i % 6], 0.3), fg: i % 6 === 2 || i % 6 === 4 ? '#2a2a2a' : '#f2ede2', d: 0.21, h: 0.285, t: 0.0042 + r() * 0.0015 })) },
      ...['CAPITÁN BREZO 1', 'CAPITÁN BREZO 2', 'CAPITÁN BREZO 3', 'LOS CORSARIOS DEL SUR', 'EL ÚLTIMO VERANO'].map((title, i) => ({ kind: 'hard', title, sub: 'cómic', bg: mute(['#d8b040', '#d8b040', '#d8b040', '#22313f', '#a6452d'][i], 0.3), fg: i < 3 ? '#1b2a4a' : '#efe8d8', d: 0.17, h: 0.222, t: 0.0115, band: i < 3 ? '#26344e' : null })),
      { gap: 0.006 }, ...manga, { gap: 0.004 },
      { len: 0.17, pile: ['ZARPAS 1', 'ZARPAS 2', 'LA PATRULLA DEL MUELLE', 'ZARPAS 3'].map((title, i) => ({ kind: 'soft', title, sub: '', bg: mute(['#3a7ab0', '#3a7ab0', '#c0502a', '#3a7ab0'][i], 0.3), fg: '#f2ede2', d: 0.26, h: 0.17, t: 0.004 + r() * 0.002 })) }, // tebeos de grapa, tumbados
    ]);
    const mg = items.filter((i) => i.manga && !i.lean), mz = (mg[0].z + mg[mg.length - 1].z) / 2; // dos novelas tumbadas encima de la fila de manga (sin el inclinado)
    shelf(0.392, 0, [{ ...{ kind: 'soft', title: 'LA CASA DE LAS MAREAS', sub: 'M. Varela', bg: mute('#2d4a63'), fg: '#efe4c8', d: 0.205, h: 0.135, t: 0.017, flat: true, ry: 0.06 }, at: { y: 0.178, z: mz } }, { ...{ kind: 'soft', title: 'O CABO DO MUNDO', sub: 'X. Lourido', bg: mute('#c46a2b'), fg: '#fff', d: 0.198, h: 0.13, t: 0.014, flat: true, ry: -0.05 }, at: { y: 0.195, z: mz + 0.01 } }]);
    const cds = [['LOS FAROS', 'Mar de fondo', '#0f1d33'], ['NÉBOA', 'Inverno', '#e3dfd4'], ['RUIDO BLANCO', 'Ondas', '#232323'], ['MAREA ALTA', 'En directo', '#8a2a2a'], ['VERANO', 'recopilatorio', '#e0b440'], ['LA BRECHA', 'Sur', '#3b6b4a'], ['CAMPO SANTO', 'Vol. 2', '#552c66'],
      ['LOS FAROS', 'Faro norte', '#0f1d33'], ['NOVENTA Y SIETE', 'Los éxitos', '#c4c0b6'], ['ÁNCORA', 'Ancla', '#253c5a'], ['ESTRELLA POLAR', 'Ruta', '#a1381f'], ['MIX COCHE', 'grabado', '#d8d4c8'], ['TRES DE AGOSTO', 'Maquetas', '#2f2f2f'], ['NÉBOA', 'Primavera', '#e3dfd4']];
    const z0cd = ZA;
    shelf(0.672, ZA, [ // arriba: CDs (con un atlas de canto detrás), cintas grabadas, las lecturas del curso y la lata de galletas
      ...cds.map(([title, sub, bg]) => ({ kind: 'case', title: `${title} · ${sub}`, sub: '', bg: mute(bg, 0.2), fg: ['#e3dfd4', '#e0b440', '#c4c0b6', '#d8d4c8'].includes(bg) ? '#262626' : '#e8e8e8', d: 0.142, h: 0.125, t: 0.0104, dx: (r() - 0.5) * 0.004, cd: true })),
      { kind: 'hard', title: 'ATLAS ESCOLAR', sub: 'Alameda', bg: mute('#2f7a4a'), fg: '#efe8d8', d: 0.14, h: 0.236, t: 0.016, dx: -0.147, at: { z: z0cd + 0.09 } },
      { gap: 0.016 }, { len: 0.11, pile: [['MIX VERANO', '#e6e0cc'], ['RADIO GRABADO', '#d9d2bd'], ['INGLÉS · LISTENING', '#2e5a8c'], ['FIESTAS DO BARRIO', '#e6e0cc']].map(([title, bg]) => ({ kind: 'case', title, sub: '', bg: '#4a4744', fg: '#2a3550', hand: true, d: 0.07, h: 0.11, t: 0.017 })) },
      { gap: 0.012 }, ...[['EL VIAJE DEL SALMÓN', 'A. Souto', '#e2d8bf', '#7a2a24'], ['NOCHE DE SAN XOÁN', 'L. Mouriño', '#1d1d1d', '#d8b040'], ['LA BIBLIOTECA DE ARENA', 'R. Tellado', '#7d8c5a', '#fff'], ['EL FARO DE LOS AHOGADOS', 'P. Insua', '#5a3c2c', '#efe4c8']]
        .map(([title, sub, bg, fg], i) => ({ kind: 'soft', title, sub, bg: mute(bg), fg, d: 0.13 + r() * 0.01, h: 0.198 + 0.008 * (i % 3), t: 0.013 + 0.005 * (i % 3), lean: i === 3 ? 0.17 : 0 })),
      { gap: 0.02 }, { kind: 'tin', title: '', sub: '', bg: '#2b4a7a', d: 0.19, h: 0.085, t: 0.19, dx: -0.04 }, { gap: 0.012 },
      tb('CUADERNO DE VERANO', 'repaso', '#d8b040', 0.008, { kind: 'soft', h: 0.215, fg: '#2a2a2a' }), tb('ENCICLOPEDIA JUVENIL 3', 'Ed. Brétema', '#2c4660', 0.026, { h: 0.23, d: 0.17, band: '#b8964a', lean: 0.12 }),
    ]);
    // Atlas: un lomo por cosa, por filas; regiones fijas para las páginas (canto de arriba y de delante) y la lata.
    const atlas = document.createElement('canvas'); atlas.width = AW; atlas.height = AH; const g = atlas.getContext('2d');
    const PT = [AW - 70, AH - 70, 64, 64], PS = [AW - 140, AH - 70, 64, 64], TS = [AW - 520, AH - 140, 360, 64], TL = [AW - 70, AH - 140, 64, 64]; // páginas arriba / de canto; lata: lado y tapa
    for (const [x, y, w, h, vert] of [[...PT, false], [...PS, true]]) { g.fillStyle = '#ddd2b6'; g.fillRect(x, y, w, h); for (let k = 0; k < 64; k += 2) { g.fillStyle = `rgba(110,90,60,${0.12 + r() * 0.12})`; vert ? g.fillRect(x + k, y, 1, h) : g.fillRect(x, y + k, w, 1); } }
    { const [x, y, w, h] = TS; g.fillStyle = '#2b4a7a'; g.fillRect(x, y, w, h); g.fillStyle = '#d8c48a'; g.fillRect(x, y + 4, w, 3); g.fillRect(x, y + h - 7, w, 3); for (let k = 0; k < 12; k++) { g.fillStyle = '#e8dcc0'; g.beginPath(); g.arc(x + 15 + k * 30, y + h / 2, 8, 0, 7); g.fill(); g.fillStyle = '#9c3a32'; g.beginPath(); g.arc(x + 15 + k * 30, y + h / 2, 3, 0, 7); g.fill(); } } // lata: flores y ribetes, sin marca
    { const [x, y, w, h] = TL; g.fillStyle = '#2b4a7a'; g.fillRect(x, y, w, h); g.strokeStyle = '#d8c48a'; g.lineWidth = 3; g.beginPath(); g.arc(x + w / 2, y + h / 2, 26, 0, 7); g.stroke(); g.fillStyle = '#e8dcc0'; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(x + w / 2 + Math.cos(k) * 14, y + h / 2 + Math.sin(k) * 14, 5, 0, 7); g.fill(); } }
    let ax = 0, ay = 0, rowH = 0;
    for (const it of items) {
      if (it.kind === 'tin') continue;
      const w = Math.max(4, Math.round((it.flat ? it.h : it.t) * K)), h = Math.max(4, Math.round((it.flat ? it.t : it.h) * K));
      if (ax + w > AW - 150) { ax = 0; ay += rowH + 2; rowH = 0; }
      it.rect = [ax, ay, w, h]; ax += w + 2; rowH = Math.max(rowH, h);
      const [x0, y0] = it.rect;
      g.fillStyle = it.bg; g.fillRect(x0, y0, w, h);
      if (it.hand) { g.fillStyle = '#e9e2cc'; g.fillRect(x0 + w * 0.12, y0 + 1, w * 0.76, h - 2); } // cinta: caja ahumada y la etiqueta de papel escrita a mano
      if (it.band) { g.fillStyle = it.band; if (it.flat) g.fillRect(x0, y0, w * 0.1, h); else if (it.manga) g.fillRect(x0, y0, w, h * 0.15); else { g.fillRect(x0, y0 + h * 0.83, w, h * 0.07); g.fillRect(x0, y0 + h * 0.05, w, h * 0.025); } }
      g.fillStyle = it.fg; g.textBaseline = 'middle'; g.textAlign = 'center';
      const hand = it.hand ? '"Segoe Print", "Bradley Hand", cursive' : 'Arial';
      if (it.flat) { g.font = `${it.hand ? 400 : 700} ${Math.max(5, Math.min(h * 0.7, 14))}px ${hand}`; g.fillText(it.title, x0 + w * 0.52, y0 + h / 2 + 0.5, w * 0.72); }
      else {
        g.save(); g.translate(x0 + w / 2, y0 + h * (it.manga ? 0.55 : 0.44)); g.rotate(-Math.PI / 2);
        g.font = `${it.cd ? 600 : 700} ${Math.max(5, Math.min(w * 0.58, 16))}px Arial`; g.fillText(it.title, 0, 0, h * (it.manga ? 0.6 : 0.72)); g.restore();
        if (it.sub) { g.font = `600 ${Math.max(4, Math.min(w * 0.36, 9))}px Arial`; g.save(); g.translate(x0 + w / 2, y0 + h * 0.94); g.rotate(-Math.PI / 2); g.fillText(it.sub, 0, 0, h * 0.11); g.restore(); }
      }
      // uso: el sol y el polvo aclaran arriba, cantos más oscuros y alguna rozadura
      const top = it.flat ? g.createLinearGradient(x0, 0, x0 + w, 0) : g.createLinearGradient(0, y0, 0, y0 + h); top.addColorStop(0, 'rgba(255,245,225,.16)'); top.addColorStop(0.25, 'rgba(255,245,225,0)'); top.addColorStop(1, 'rgba(0,0,0,.08)');
      g.fillStyle = top; g.fillRect(x0, y0, w, h);
      g.fillStyle = 'rgba(0,0,0,.28)'; if (it.flat) { g.fillRect(x0, y0, w, 1); g.fillRect(x0, y0 + h - 1, w, 1); } else { g.fillRect(x0, y0, 1, h); g.fillRect(x0 + w - 1, y0, 1, h); }
      for (let k = 0; k < 3; k++) { g.fillStyle = `rgba(255,250,235,${0.08 + r() * 0.12})`; g.fillRect(x0 + r() * w, y0 + r() * h, 1 + r() * 2, 1 + r() * (it.flat ? 2 : 6)); }
    }
    const tex = new THREE.CanvasTexture(atlas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const uvRect = (uv, i0, n, [x, y, w, h]) => { for (let i = i0; i < i0 + n; i++) uv.setXY(i, (x + uv.getX(i) * w) / AW, 1 - (y + (1 - uv.getY(i)) * h) / AH); };
    const boxG = (dx, dy, dz, faces) => { const b = new THREE.BoxGeometry(dx, dy, dz); faces.forEach((f, k) => uvRect(b.attributes.uv, k * 4, 4, f)); return b; }; // caras: +x, -x, +y, -y, +z, -z
    const geos = [];
    for (const it of items) {
      const parts = [];
      if (it.kind === 'tin') { // lata redonda con su tapa
        const side = new THREE.CylinderGeometry(it.t / 2, it.t / 2, it.h * 0.85, 28, 1, true); uvRect(side.attributes.uv, 0, side.attributes.uv.count, TS); side.translate(0, it.h * 0.425, 0);
        const lid = new THREE.CylinderGeometry(it.t / 2 + 0.003, it.t / 2 + 0.003, it.h * 0.2, 28, 1, false); uvRect(lid.attributes.uv, 0, lid.attributes.uv.count, TL); lid.translate(0, it.h * 0.9, 0);
        parts.push(side.toNonIndexed(), lid.toNonIndexed());
      } else {
        const [x, y, w, h] = it.rect, cover = [x + w - 3, y + h - 3, 2, 2], spine = it.rect; // tapas: el color del lomo abajo a la derecha, lejos de bandas y textos
        if (it.kind === 'case') parts.push(boxG(it.d, it.h, it.t, [spine, cover, cover, cover, cover, cover]).toNonIndexed());
        else { // libro: dos tapas, bloque de páginas metido entre ellas y lomo curvo
          const hard = it.kind === 'hard', c = hard ? 0.0018 : 0.0005, ov = hard ? 0.0025 : 0, bulge = hard ? 0.0035 : 0.0012;
          for (const s of [-1, 1]) { const b = boxG(it.d, it.h, c, [cover, cover, cover, cover, cover, cover]); b.translate(-it.d / 2, 0, s * (it.t / 2 - c / 2)); parts.push(b.toNonIndexed()); }
          const pb = boxG(it.d - ov - 0.002, it.h - 2 * ov, it.t - 2 * c, [cover, PS, PT, PT, cover, cover]); pb.translate(-(it.d - ov) / 2 - 0.001, 0, 0); parts.push(pb.toNonIndexed());
          const sp = new THREE.CylinderGeometry(it.t / 2, it.t / 2, it.h, 7, 1, true, 0, Math.PI); uvRect(sp.attributes.uv, 0, sp.attributes.uv.count, spine);
          sp.scale(bulge / (it.t / 2), 1, 1); parts.push(sp.toNonIndexed());
        }
        for (const p of parts) p.translate(it.kind === 'case' ? 0 : it.d / 2, 0, 0); // el lomo, en x = 0 relativo al centro del fondo
      }
      const geo = mergeGeometries(parts.map((p) => { p.deleteAttribute('normal'); return p; })); geo.computeVertexNormals();
      if (it.kind !== 'tin') { if (it.flat) { geo.rotateX(Math.PI / 2); geo.translate(0, it.t / 2, 0); } else geo.translate(0, it.h / 2, 0); }
      if (it.lean) geo.rotateX(-it.lean).translate(0, it.t / 2 * Math.sin(it.lean), 0); // apoyado en el anterior (hacia -z), sobre su canto de abajo
      if (it.ry) geo.rotateY(it.ry);
      geos.push(geo.translate(it.x, it.y, it.z));
    }
    // Comprobación: ninguna cosa (caja orientada, con 1 mm de margen) se mete en otra ni se sale de su hueco. Avisa por consola: err.mjs lo ve.
    const E = 0.001, BOARDS = [[0.108, 0.348], [0.392, 0.628], [0.672, 0.916]], V3 = (x, y, z) => new THREE.Vector3(x, y, z);
    const obb = items.map((it) => {
      const hy = (it.flat ? it.t : it.h) / 2, R = new THREE.Matrix4().makeRotationY(it.ry || 0).multiply(new THREE.Matrix4().makeRotationX(-(it.lean || 0)));
      const c = V3(0, hy, 0).applyMatrix4(R).add(V3(it.x, it.y + (it.lean ? it.t / 2 * Math.sin(it.lean) : 0), it.z));
      return { it, c, ax: [0, 1, 2].map((i) => V3().setFromMatrixColumn(R, i)), he: [it.d / 2 - E, hy - E, (it.flat ? it.h : it.t) / 2 - E] };
    });
    const proj = (o, a) => o.he.reduce((s, h, i) => s + h * Math.abs(o.ax[i].dot(a)), 0);
    const hit = (A, B) => { const d = B.c.clone().sub(A.c); for (const a of [...A.ax, ...B.ax, ...A.ax.flatMap((u) => B.ax.map((v) => u.clone().cross(v)))]) { if (a.lengthSq() < 1e-8) continue; a.normalize(); if (Math.abs(d.dot(a)) > proj(A, a) + proj(B, a)) return false; } return true; };
    const bad = [];
    obb.forEach((A, i) => {
      const ext = [0, 1, 2].map((k) => A.he.reduce((s, h, n) => s + h * Math.abs(A.ax[n].getComponent(k)), 0)), [lo, hi] = BOARDS.find(([f, c]) => A.it.y >= f - 0.001 && A.it.y < c) ?? [-1, -1]; // fuera de toda balda: se avisa abajo
      if (A.c.x - ext[0] < -1.59 || A.c.x + ext[0] > -1.279 || A.c.z - ext[2] < ZA - E || A.c.z + ext[2] > ZB + E || A.c.y - ext[1] < lo - E || A.c.y + ext[1] > hi) bad.push(`${A.it.title || A.it.kind} se sale del hueco`);
      for (const B of obb.slice(i + 1)) if (hit(A, B)) bad.push(`${A.it.title || A.it.kind} × ${B.it.title || B.it.kind}`);
    });
    if (bad.length) console.warn('estantería: solapes', bad.join(' | '));
    const shelfStuff = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }));
    shelfStuff.castShadow = shelfStuff.receiveShadow = true; shelfStuff.userData.bakeVtx = true; scene.add(shelfStuff); // luz por vértice al hornear: miles de caras pequeñas, que en el atlas eran casi todo margen
  }
  {
    const page = (left) => canvasTex(256, 340, (g, w, h) => { // revista de videojuegos abierta: cabecera y análisis inventados
      g.fillStyle = '#f2efe6'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#d0563a'; g.fillRect(0, 0, w, 26); g.fillStyle = '#fff'; g.font = '800 15px Arial'; g.fillText(left ? 'PAD & PÍXEL · nº 37' : 'ANÁLISIS', 10, 18);
      if (left) { g.fillStyle = '#1b2a4a'; g.fillRect(12, 40, w - 24, 130); g.fillStyle = '#e0a42c'; g.beginPath(); g.arc(70, 120, 26, 0, 7); g.fill(); g.fillStyle = '#222'; g.font = '800 24px Arial'; g.fillText('Ruta Nocturna', 12, 205); }
      else { g.fillStyle = '#3d6f8f'; g.fillRect(12, 40, w - 24, 90); g.fillStyle = '#d0563a'; g.beginPath(); g.arc(w - 50, 290, 30, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '800 26px Arial'; g.fillText('92', w - 66, 299); }
      g.fillStyle = '#9a968c'; for (let y = left ? 220 : 145; y < h - 20; y += 9) g.fillRect(12, y, (left ? w - 24 : w - 100) * (0.75 + 0.25 * ((y * 7) % 10) / 10), 3); // columnas de texto
    });
    const mag = new THREE.Group(); mag.position.set(-1.46, SHELF_TOP, -0.52); mag.rotation.y = Math.PI / 2 + 0.22; scene.add(mag);
    const edge = std(0xe8e4da, { roughness: 0.9 });
    for (const s of [-1, 1]) { const m = add(box(0.2, 0.004, 0.27), [edge, edge, new THREE.MeshStandardMaterial({ map: page(s < 0), roughness: 0.7 }), edge, edge, edge], s * 0.1, 0.002, 0, mag); m.rotation.z = -s * 0.04; m.position.y += 0.004; } // las dos páginas, un poco en V
  }
  put('paraguas', -1.28, 0.876, -0.7).rotation.set(Math.PI, 0, -0.09); // del revés en el modelo: la punta en el suelo y el puño apoyado en el canto de la estantería, junto a la cortina
  { // charquito al pie del paraguas: sin luz propia (no se hornea). Contorno irregular y nítido, suelo mojado más oscuro y,
    // como el agua es un espejo a ras de suelo, el reflejo de la cortina iluminada (arriba en la textura = hacia la ventana).
    const wet = canvasTex(256, 192, (g, w, h) => {
      const blob = (cx, cy, rx, ry, k) => { for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2, r = 1 + 0.12 * Math.sin(a * 3 + k) + 0.07 * Math.sin(a * 7 + k * 2) + 0.04 * Math.sin(a * 13 + k); g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r); } g.closePath(); };
      const shape = () => { g.beginPath(); blob(w * 0.45, h * 0.5, w * 0.34, h * 0.3, 1); blob(w * 0.74, h * 0.64, w * 0.15, h * 0.16, 4); };
      g.fillStyle = 'rgba(6,6,8,.3)'; g.beginPath(); blob(w * 0.5, h * 0.52, w * 0.46, h * 0.4, 2); g.fill(); // halo de suelo húmedo
      g.save(); shape(); g.clip();
      g.fillStyle = 'rgba(4,4,6,.85)'; g.fillRect(0, 0, w, h);
      g.filter = 'blur(4px)'; // el agua no es un espejo perfecto
      const refl = g.createLinearGradient(0, 0, 0, h); refl.addColorStop(0, 'rgba(235,160,90,.5)'); refl.addColorStop(0.6, 'rgba(200,120,60,.1)'); refl.addColorStop(1, 'rgba(200,120,60,0)');
      g.fillStyle = refl; g.fillRect(0, 0, w, h); // la cortina, reflejada
      for (const [x, ww] of [[18, 10], [52, 6], [80, 12], [118, 7], [150, 11], [186, 8], [214, 12]]) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, 0, ww, h * 0.6); } // sus pliegues
      g.restore();
      for (const [x, y, r] of [[0.9, 0.3, 5], [0.95, 0.85, 3], [0.08, 0.35, 4], [0.55, 0.9, 3]]) { g.fillStyle = 'rgba(4,4,6,.6)'; g.beginPath(); g.ellipse(x * w, y * h, r, r * 0.8, 0, 0, 7); g.fill(); } // gotas sueltas
    });
    add(new THREE.PlaneGeometry(0.26, 0.2), new THREE.MeshBasicMaterial({ map: wet, transparent: true, depthWrite: false }), -1.17, 0.001, -0.68, scene, false).rotation.x = -Math.PI / 2;
  }
  put('perchero', 1.6, 1.08, -0.35, -Math.PI / 2); // perchero en la pared derecha, vacío, bajo el cuadro
  put('mochila', 1.41, 0.004, -0.33, Math.PI).rotation.set(0.12, Math.PI, 0.13); // la mochila en el suelo, debajo: tirantes contra la pared, recostada en ella y medio caída hacia un lado
  place(M.balon, 'y', 0.22, 1.25, 0, -0.08, 0.7);
  put('termo', 0.68, DESK_Y, -0.22);

  /* ---------- bajo la mesa (3l): alfombra, reposapiés y la regleta con el cable de la torre ---------- */
  // Todo en coordenadas de mundo.
  const under = new THREE.Group(); scene.add(under);
  {
    const RUG = 0.008; // grosor de la alfombra: lo que va encima apoya a esta altura
    const rug = canvasTex(256, 192, (g, w, h) => { g.fillStyle = '#7a6652'; g.fillRect(0, 0, w, h); g.strokeStyle = '#9a805f'; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28); g.strokeStyle = '#4e4236'; g.lineWidth = 3; g.strokeRect(28, 28, w - 56, h - 56); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,240,220'},.05)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 1); } }); // lana lisa y gastada, con una cenefa
    add(rbox(1.3, RUG, 1.43, 0.003), [std(0x4e4236), std(0x4e4236), new THREE.MeshStandardMaterial({ map: rug, roughness: 1 }), std(0x4e4236), std(0x4e4236), std(0x4e4236)], -0.05, RUG / 2, -0.265, under, false); // de la pared (z −0,98) a z +0,45
    // Reposapiés: una barra en la alfombra y la placa inclinada, con el canto delantero en la alfombra y el trasero sobre la barra.
    const f = new THREE.Group(); f.position.set(-0.05, RUG, -0.3); f.rotation.y = 0.04; under.add(f);
    const plast = std(0x5c5f66, { roughness: 0.7 }), BAR = 0.07, tilt = Math.atan2(BAR, 0.26);
    add(rbox(0.42, BAR, 0.05, 0.006), plast, 0, BAR / 2, -0.12, f);
    const plate = add(rbox(0.45, 0.022, 0.3, 0.008), plast, 0, BAR / 2 + 0.011 / Math.cos(tilt), 0.01, f); plate.rotation.x = tilt; // de z −0,12 (sobre la barra) a z +0,14 (en la alfombra)
    for (let i = 0; i < 6; i++) add(box(0.4, 0.004, 0.012), plast, 0, 0.012, -0.11 + i * 0.044, plate, false); // nervios antideslizantes
    // Regleta de cuatro bases schuko: carcasa en dos piezas, interruptor basculante encendido, prensacables y la clavija de la torre.
    const RX = 0.1, RZ = -0.6, Y = RUG, TOP = Y + 0.042, white = std(0xdcdad4, { roughness: 0.5 }), black = std(0x3c3e43, { roughness: 0.55 }); // negro algo levantado: en lo oscuro de bajo la mesa, uno de verdad no se ve
    const grp = (x, y, z, rx = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.x = rx; under.add(g); return g; };
    const recess = std(0x9f9c95, { roughness: 0.8 }), hole = std(0x161618, { roughness: 0.9 }), metal = std(0xa8a8a2, { roughness: 0.35, metalness: 0.3 });
    const socket = (g) => { // base schuko con su +y hacia fuera: fondo hundido, reborde, dos agujeros y las pestañas de tierra
      add(new THREE.CircleGeometry(0.0175, 32).rotateX(-Math.PI / 2), recess, 0, 0.0006, 0, g, false);
      add(new THREE.TorusGeometry(0.0182, 0.0014, 6, 36).rotateX(Math.PI / 2), white, 0, 0.0006, 0, g, false);
      for (const s of [-1, 1]) { add(new THREE.CircleGeometry(0.0026, 16).rotateX(-Math.PI / 2), hole, s * 0.0095, 0.0009, 0, g, false); add(box(0.007, 0.0016, 0.0035), metal, 0, 0.0012, s * 0.0158, g, false); }
    };
    const plugGeo = new THREE.LatheGeometry([[0, 0], [0.0168, 0], [0.0168, 0.005], [0.0196, 0.007], [0.0196, 0.026], [0.0172, 0.034], [0.0095, 0.041], [0.0062, 0.045], [0.0056, 0.058], [0, 0.0585]].map(([r, h]) => new THREE.Vector2(r, h)), 28);
    const plug = (g, mat) => { add(plugGeo, mat, 0, 0, 0, g, false); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, rib = add(box(0.0024, 0.015, 0.004), mat, Math.cos(a) * 0.0196, 0.017, Math.sin(a) * 0.0196, g, false); rib.rotation.y = -a; } }; // clavija recta (la del enchufe de pared), con estrías para agarrarla
    add(rbox(0.344, 0.013, 0.062, 0.005), std(0xb9b6ae, { roughness: 0.6 }), RX, Y + 0.0065, RZ, under); // tapa de abajo, algo más gris: se ve la junta
    add(rbox(0.34, 0.031, 0.058, 0.009), white, RX, Y + 0.0265, RZ, under);
    for (const dx of [-0.07, -0.01, 0.05, 0.11]) socket(grp(RX + dx, TOP, RZ));
    add(rbox(0.026, 0.006, 0.036, 0.002), std(0x2a2b2e, { roughness: 0.6 }), RX - 0.137, TOP + 0.002, RZ, under); // marco del interruptor
    add(rbox(0.02, 0.006, 0.03, 0.002), new THREE.MeshBasicMaterial({ color: 0xff3a1e }), RX - 0.137, TOP + 0.006, RZ, under).rotation.x = -0.2; // tecla roja encendida, pulsada por un lado
    add(new THREE.CylinderGeometry(0.0045, 0.0075, 0.022, 16).rotateZ(Math.PI / 2), white, RX - 0.181, Y + 0.018, RZ, under); // prensacables
    { // clavija de la torre, acodada: el cable sale de lado, hacia atrás, por su manguito
      const g = grp(RX + 0.11, TOP, RZ);
      add(new THREE.LatheGeometry([[0, 0], [0.0168, 0], [0.0168, 0.005], [0.0196, 0.007], [0.0196, 0.03], [0.015, 0.038], [0, 0.04]].map(([r, h]) => new THREE.Vector2(r, h)), 28), black, 0, 0, 0, g, false);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, rib = add(box(0.0024, 0.015, 0.004), black, Math.cos(a) * 0.0196, 0.018, Math.sin(a) * 0.0196, g, false); rib.rotation.y = -a; } // estrías
      add(new THREE.CylinderGeometry(0.0055, 0.0075, 0.016, 16).rotateX(Math.PI / 2), black, 0, 0.022, -0.026, g, false);
    }
    const tube = (pts, mat, r = 0.0035) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), 128, r, 8), mat, 0, 0, 0, under, false);
    // Cable de la torre: sale de su espalda, cruza el canto trasero de la mesa, baja por el hueco entre el faldón y la pared,
    // pasa por debajo del faldón por la alfombra y entra en la clavija por detrás.
    tube([[RX + 0.11, TOP + 0.022, RZ - 0.033], [RX + 0.11, TOP + 0.02, RZ - 0.05], [RX + 0.115, TOP + 0.002, RZ - 0.07], [RX + 0.13, Y + 0.0035, RZ - 0.1], [0.32, Y + 0.0035, -0.69], [0.4, Y + 0.0035, -0.73], [0.55, Y + 0.0035, -0.79], [0.62, Y + 0.006, -0.83], [0.64, 0.12, -0.86], [0.65, 0.5, -0.86], [0.65, DESK_Y - 0.02, -0.83], [0.645, DESK_Y + 0.006, -0.785], [0.64, DESK_Y + 0.004, -0.755], [0.635, DESK_Y + 0.05, -0.735], [0.63, DESK_Y + 0.09, -0.725]], black);
    // La regleta va a un enchufe de pared bajo, a ras de la alfombra, por debajo del faldón: marco, base y su clavija blanca.
    const WX = -0.3, WY = 0.065, WF = WALL_Z + 0.072; // centro y cara del enchufe
    add(rbox(0.078, 0.078, 0.012, 0.005), white, WX, WY, WF - 0.006, under);
    socket(grp(WX, WY, WF, Math.PI / 2)); plug(grp(WX, WY, WF, Math.PI / 2), white);
    tube([[RX - 0.19, Y + 0.018, RZ], [RX - 0.225, Y + 0.0035, RZ - 0.012], [-0.2, Y + 0.0035, -0.68], [-0.28, Y + 0.0035, -0.83], [-0.3, Y + 0.0035, -0.88], [WX, Y + 0.02, WF + 0.075], [WX, WY - 0.004, WF + 0.066], [WX, WY, WF + 0.057]], white);
  }

  /* ---------- cuadro, reloj, agenda y taza ---------- */
  { // Cuadro en la pared derecha: el marco gastado de Poly Haven con una marina al óleo pintada aquí (atardecer, reflejo del sol y una punta de rocas).
    const marina = canvasTex(1024, 680, (g, w, h) => { // marina al óleo pintada aquí: pinceladas con cerdas, cielo de atardecer, mar con el reflejo del sol y una punta de rocas
      let s = 5; const q = () => (s = (s * 16807) % 2147483647) / 2147483647;
      const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), rgb = (c, j = 0) => `rgb(${c.map((v) => Math.max(0, Math.min(255, v + (q() - 0.5) * j)) | 0)})`;
      const ramp = (stops, t) => { for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0])); return stops[stops.length - 1][1]; };
      const brush = (x, y, len, th, ang, col, a = 0.7) => { // una pincelada: cerdas paralelas que se vacían hacia el final
        g.save(); g.translate(x, y); g.rotate(ang); g.lineCap = 'round';
        const n = Math.max(3, th / 1.6 | 0), bend = (q() - 0.5) * th;
        for (let k = 0; k < n; k++) { const o = (k / (n - 1) - 0.5) * th, l = len * (0.75 + q() * 0.25); g.strokeStyle = rgb(col, 18); g.globalAlpha = a * (0.45 + q() * 0.55); g.lineWidth = 1.2 + q() * 1.8; g.beginPath(); g.moveTo(-l / 2, o); g.quadraticCurveTo(0, o + bend, l / 2, o + (q() - 0.5) * 2); g.stroke(); }
        g.restore(); g.globalAlpha = 1;
      };
      const HZ = h * 0.5, SX = w * 0.34, SY = HZ - h * 0.06;
      const sky = [[0, [62, 72, 104]], [0.45, [132, 104, 118]], [0.75, [222, 146, 96]], [1, [246, 196, 128]]];
      const sea = [[0, [196, 150, 118]], [0.12, [104, 112, 120]], [0.5, [52, 72, 82]], [1, [22, 36, 44]]];
      for (let y = 0; y < HZ; y++) { g.fillStyle = rgb(ramp(sky, y / HZ)); g.fillRect(0, y, w, 1); } // fondo del cielo
      for (let y = HZ; y < h; y++) { g.fillStyle = rgb(ramp(sea, (y - HZ) / (h - HZ))); g.fillRect(0, y, w, 1); } // fondo del mar
      for (let i = 0; i < 520; i++) { const y = q() * HZ; brush(q() * w, y, 60 + q() * 160, 8 + q() * 12, (q() - 0.5) * 0.08, ramp(sky, y / HZ), 0.5); } // el cielo, a pinceladas anchas
      for (let b = 0; b < 4; b++) { const cy = h * (0.12 + b * 0.08), cx = w * (0.2 + q() * 0.7); for (let i = 0; i < 40; i++) { const x = cx + (q() - 0.5) * w * 0.45, y = cy + (q() - 0.5) * 26; brush(x, y, 50 + q() * 120, 6 + q() * 8, (q() - 0.5) * 0.06, mix([96, 76, 98], [236, 164, 110], q() < 0.3 ? 0.7 : 0.1), 0.55); } } // nubes en bandas, con el borde de abajo encendido
      { const gl = g.createRadialGradient(SX, SY, 0, SX, SY, h * 0.32); gl.addColorStop(0, 'rgba(255,226,160,.85)'); gl.addColorStop(0.15, 'rgba(255,200,130,.45)'); gl.addColorStop(1, 'rgba(255,170,110,0)'); g.fillStyle = gl; g.fillRect(0, 0, w, HZ); }
      for (let i = 0; i < 26; i++) { const a = q() * 7, r = q() * 24; brush(SX + Math.cos(a) * r, SY + Math.sin(a) * r * 0.8, 18 + q() * 20, 6, q() * 3, [255, 236, 190], 0.8); } // el sol, empastado
      for (let i = 0; i < 1100; i++) { // el mar: pinceladas horizontales, más largas y gruesas cerca del espectador
        const t = q() ** 1.4, y = HZ + 2 + t * (h - HZ), len = 30 + t * 220, th = 3 + t * 14;
        let col = ramp(sea, t); if (q() < 0.25) col = mix(col, [150, 170, 175], 0.35); if (q() < 0.12) col = mix(col, [10, 20, 26], 0.5); // crestas y senos
        brush(q() * w, y, len * (0.5 + q()), th, (q() - 0.5) * 0.05, col, 0.6);
      }
      for (let i = 0; i < 420; i++) { // el reflejo del sol: una columna rota que se abre hacia abajo
        const t = q() ** 0.9, y = HZ + 3 + t * (h - HZ - 10), spread = 18 + t * 150, x = SX + (q() + q() - 1) * spread;
        brush(x, y, 10 + t * 70 * q(), 2 + t * 6, 0, mix([255, 226, 160], [230, 150, 90], t), 0.5 + 0.4 * (1 - t));
      }
      for (let i = 0; i < 90; i++) brush(q() * w, HZ + q() * 4, 40 + q() * 90, 2, 0, [238, 186, 130], 0.5); // la línea del horizonte, encendida
      // Punta de rocas a la derecha: contorno irregular de varias frecuencias, sombra fría y el canto que mira al sol encendido
      const ridge = (x) => { const u = (x - w * 0.6) / (w * 0.4); return HZ + 4 - h * (0.11 * Math.sin(Math.min(1, u * 1.1) * 1.6) + 0.03 * Math.sin(u * 9 + 1) + 0.018 * Math.sin(u * 23 + 2) + 0.008 * Math.sin(u * 61)) * Math.min(1, u * 3); };
      const shore = (t) => [w * (0.6 + 0.13 * t) + 26 * Math.sin(t * 11 + 1) + 12 * Math.sin(t * 31) + 6 * Math.sin(t * 77), HZ + 4 + t * (h - HZ - 4)]; // la orilla, irregular, de la punta al primer plano
      g.beginPath(); g.moveTo(w * 0.6, HZ + 4); for (let x = w * 0.6; x <= w; x += 3) g.lineTo(x, ridge(x)); g.lineTo(w, h); for (let k = 60; k >= 0; k--) g.lineTo(...shore(k / 60)); g.closePath();
      g.save(); g.clip();
      const rk = g.createLinearGradient(w * 0.6, 0, w, 0); rk.addColorStop(0, '#4a3a33'); rk.addColorStop(1, '#22201f'); g.fillStyle = rk; g.fillRect(w * 0.5, HZ - h * 0.25, w * 0.5, h);
      const facet = (x, y) => Math.sin(x * 0.031 + y * 0.012) + 0.7 * Math.sin(x * 0.013 - y * 0.027 + 2) + 0.4 * Math.sin(x * 0.07 + y * 0.05); // caras de la roca: unas al sol, otras en sombra
      for (let i = 0; i < 1600; i++) { const x = w * 0.6 + q() * w * 0.4, top = ridge(x), y = top + q() ** 0.8 * (h - top), f = facet(x, y), sun = Math.max(0, f - 0.3) * Math.max(0.25, 1 - (y - top) / 260) * (1.1 - (x - w * 0.6) / (w * 0.5));
        brush(x, y, 10 + q() * 26, 3 + q() * 6, f > 0.3 ? -1.1 + q() * 0.5 : 0.9 + q() * 0.5, mix(mix([30, 27, 27], [78, 64, 54], Math.max(0, f + 1) / 3), [216, 142, 92], Math.min(0.8, sun)), 0.8); }
      g.restore();
      for (let c = 0; c < 40; c++) { // espuma en manchas donde rompe el mar, sobre la orilla y alrededor de las piedras
        const t = q() ** 0.8, [sx, sy] = shore(t), n = 4 + (q() * 8 | 0), sc = 0.35 + 0.8 * t;
        for (let i = 0; i < n; i++) brush(sx - q() * 40 * sc, sy + (q() - 0.5) * 14 * sc, (8 + q() * 26) * sc, (2 + q() * 4) * sc, (q() - 0.5) * 0.4, mix([200, 202, 196], [240, 206, 166], q() * 0.5), 0.2 + q() * 0.3);
      }
      for (let i = 0; i < 160; i++) { const t = q(), [sx, sy] = shore(t); brush(sx - 30 - q() * 160 * (0.3 + t), sy + (q() - 0.5) * 30, 20 + q() * 60, 1.5 + q() * 2, 0, [200, 210, 208], 0.18); } // restos de espuma que se lleva el agua
      for (let i = 0; i < 26000; i++) { g.fillStyle = q() < 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.04)'; g.fillRect(q() * w | 0, q() * h | 0, 2, 2); } // grano del lienzo, sin trama regular
      g.fillStyle = 'rgba(60,40,30,.6)'; g.font = 'italic 20px Georgia, serif'; g.fillText('Rial', w - 74, h - 20); // firma inventada
      const v = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.7); v.addColorStop(0, 'rgba(255,240,210,0)'); v.addColorStop(1, 'rgba(70,50,30,.3)'); g.fillStyle = v; g.fillRect(0, 0, w, h); // barniz amarilleado
    });
    marina.flipY = false; // UV de glTF
    M.cuadro.traverse((m) => { if (m.isMesh) for (const x of [].concat(m.material)) if (/artwork/.test(x.name)) Object.assign(x, { map: marina, color: new THREE.Color(0xffffff), roughness: 0.75 }); });
    place(M.cuadro, 'x', 0.56, 1.584, 1.3, -0.38, -Math.PI / 2); // 56 × 37 cm, encima del perchero: así entran los dos en la vista girada a −20°
  }
  const clockHands = []; // reloj de pared encima de la estantería: plástico blanco, esfera sin marca y la hora de verdad
  {
    const face = canvasTex(256, 256, (g, w) => {
      g.fillStyle = '#f2eee4'; g.fillRect(0, 0, w, w); g.fillStyle = '#222'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 26px Arial';
      for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillText(String(i), w / 2 + Math.sin(a) * 96, w / 2 - Math.cos(a) * 96); }
      for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, l = i % 5 ? 4 : 9; g.fillRect(w / 2 + Math.sin(a) * 118 - 1, w / 2 - Math.cos(a) * 118 - 1, 2, 2); if (!(i % 5)) { g.save(); g.translate(w / 2 + Math.sin(a) * (118 - l / 2), w / 2 - Math.cos(a) * (118 - l / 2)); g.rotate(a); g.fillRect(-1.5, -l / 2, 3, l); g.restore(); } }
    });
    const clock = new THREE.Group(); clock.position.set(-1.6, 1.48, -0.33); clock.rotation.y = Math.PI / 2; scene.add(clock); // en la pared izquierda, mirando a la habitación
    const aro = new THREE.CylinderGeometry(0.135, 0.13, 0.04, 48).rotateX(Math.PI / 2).translate(0, 0, 0.02); aro.attributes.uv.array.fill(0.01); // aro de plástico: el blanco de una esquina de la esfera
    add(mergeGeometries([aro, new THREE.CircleGeometry(0.118, 48).translate(0, 0, 0.0412)]), new THREE.MeshStandardMaterial({ map: face, roughness: 0.55 }), 0, 0, 0, clock); // una malla: aro y esfera, delante de la tapa
    const handMat = std(0x1d1d1d, { roughness: 0.5 });
    for (const [l, wd, z] of [[0.065, 0.007, 0.0435], [0.098, 0.005, 0.0455], [0.105, 0.0015, 0.0475]]) { // horas, minutos, segundos: giran, no se hornean; el segundero, sin luz (con la luz horneada no hay luces en vivo)
      const geo = new THREE.BoxGeometry(wd, l, 0.002); geo.translate(0, l / 2 - 0.015, 0);
      const h = add(geo, z > 0.047 ? new THREE.MeshBasicMaterial({ color: 0x8a2620 }) : handMat, 0, 0, z, clock, false); h.userData.noBake = true; clockHands.push(h);
    }
  }
  const AG_DONE = ['Mercados Galegos', 'StatsValo', 'CS2 Notifier', 'Grupo Lual'], AG_NEXT = '¿Lo siguiente...?'; // lo que pone la agenda: el dibujo y el rótulo del botón de teclado
  let agenda; // la malla, para el clic que la acerca (más abajo)
  { // Agenda abierta donde estaba la chocolatina: los proyectos hechos, tachados, y lo que viene; con la letra del corcho y sin fechas
    const hand = '"Segoe Print", "Bradley Hand", cursive';
    const tex = canvasTex(1280, 840, (g) => { g.scale(2, 2); // las dos páginas y, a la derecha, los colores del canto, las tapas y las anillas; al doble, para leerla de cerca
      for (const [x0, left] of [[0, true], [320, false]]) {
        const w = 300, h = 420; g.save(); g.translate(x0, 0);
        g.fillStyle = '#d9d2c2'; g.fillRect(0, 0, w, h); // papel algo gris: tan cerca del globo, el blanco se quemaba
        g.fillStyle = '#2d4a75'; g.fillRect(18, 40, w - 36, 2);
        g.strokeStyle = 'rgba(80,110,160,.35)'; g.lineWidth = 1; for (let y = 70; y < h - 10; y += 26) { g.beginPath(); g.moveTo(18, y); g.lineTo(w - 18, y); g.stroke(); }
        g.fillStyle = '#161d2e'; g.strokeStyle = '#161d2e'; g.font = `600 22px ${hand}`;
        if (left) AG_DONE.forEach((t, i) => { // hechos: tachados
          const y = 90 + i * 52, tw = g.measureText(t).width; g.fillText(t, 26, y); g.lineWidth = 2.2; g.beginPath(); g.moveTo(20, y - 7 + (i % 2)); g.lineTo(32 + tw, y - 9 - (i % 3)); g.stroke();
        });
        else { // lo que viene, sin tachar: subrayado dos veces y una flecha
          g.font = `600 26px ${hand}`; g.fillText(AG_NEXT, 30, 150); g.lineWidth = 2; for (const dy of [10, 16]) { g.beginPath(); g.moveTo(28, 150 + dy); g.quadraticCurveTo(140, 146 + dy, 250, 152 + dy); g.stroke(); }
          g.beginPath(); g.moveTo(60, 200); g.quadraticCurveTo(90, 250, 170, 240); g.moveTo(170, 240); g.lineTo(152, 228); g.moveTo(170, 240); g.lineTo(154, 252); g.stroke();
        }
        g.restore();
      }
      for (const [y, c] of [[0, '#e8e2d2'], [20, '#24406a'], [40, '#9a9ca0']]) { g.fillStyle = c; g.fillRect(620, y, 20, 20); }
    });
    const patch = (geo, u, v, uw = 0, vh = 0) => { const a = geo.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, u + a.getX(i) * uw, v + a.getY(i) * vh); return geo; }; // uv dentro de una zona del lienzo
    const EDGE = [630 / 640, 1 - 10 / 420], COVER = [630 / 640, 1 - 30 / 420], RING = [630 / 640, 1 - 50 / 420];
    const parts = [patch(new THREE.BoxGeometry(0.305, 0.004, 0.215), ...COVER).translate(0, 0.002, 0)]; // tapas, abiertas
    for (const sgn of [-1, 1]) {
      const p = new THREE.BoxGeometry(0.145, 0.009, 0.205), a = p.attributes.uv;
      for (let i = 0; i < a.count; i++) if (i < 8 || i >= 12) a.setXY(i, ...EDGE); else a.setXY(i, (sgn < 0 ? 0 : 320 / 640) + a.getX(i) * 300 / 640, a.getY(i)); // la cara de arriba, su página
      parts.push(p.rotateZ(-sgn * 0.035).translate(sgn * 0.075, 0.0085, 0));
    }
    for (let i = 0; i < 9; i++) parts.push(patch(new THREE.TorusGeometry(0.007, 0.0012, 6, 14, Math.PI), ...RING).rotateY(Math.PI / 2).translate(0, 0.012, -0.09 + i * 0.0225)); // anillas
    agenda = add(mergeGeometries(parts), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }), -0.46, DESK_Y, -0.22); agenda.rotation.y = 0.32; // una malla y un material
  }
  { // Taza de gres (escaneo) con cacao: se coloca a la vista de la cámara y el líquido se ajusta a su borde, medido en la malla
    const mug = put('taza', 0.235, DESK_Y, -0.36, -2.2); mug.updateMatrixWorld(true);
    const pts = []; mug.traverse((m) => { if (m.isMesh) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) pts.push(V().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)); } });
    const top = Math.max(...pts.map((p) => p.y)), rim = pts.filter((p) => p.y > top - 0.004), c = rim.reduce((a, p) => a.add(p), V()).divideScalar(rim.length);
    const rIn = Math.min(...rim.map((p) => Math.hypot(p.x - c.x, p.z - c.z))) * 0.97;
    add(new THREE.CircleGeometry(rIn, 40), std(0x6a4128, { roughness: 0.35 }), c.x, top - 0.016, c.z, scene, false).rotation.x = -Math.PI / 2; // cacao en polvo
  }
  // Taco de pósits delante del pie del monitor, entre la PSP y el teclado: a la vista para darle clic (se ve también en el móvil), sin nada escrito: al clic se despega la hoja de arriba con los créditos (más abajo).
  const NOTE = 0.076, NOTE_H = 0.012, notePad = new THREE.Group(); notePad.position.set(-0.03, DESK_Y, -0.36); notePad.rotation.y = 0.08; scene.add(notePad);
  const noteMat = std(0xd6bd48, { roughness: 0.9 });
  const noteSide = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#d6bd48'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(120,100,30,.35)'; for (let y = 2; y < h; y += 3) g.fillRect(0, y, w, 1); }); // canto: las hojas apiladas
  const sideMat = new THREE.MeshStandardMaterial({ map: noteSide, roughness: 0.9 });
  add(box(NOTE, NOTE_H, NOTE), [sideMat, sideMat, noteMat, noteMat, sideMat, sideMat], 0, NOTE_H / 2, 0, notePad);
  const sheet = add(new THREE.PlaneGeometry(NOTE, NOTE, 3, 12).rotateX(-Math.PI / 2), std(0xd6bd48, { roughness: 0.9, side: THREE.DoubleSide }), 0, NOTE_H + 0.0004, 0, notePad, false);
  sheet.userData.bakeVtx = sheet.userData.noBakeShadow = true; sheet.frustumCulled = false; // se hornea en reposo, por vértice: al curvarla en la CPU la luz va con cada vértice; sin sombra en el mapa, o el taco sale negro al despegarla
  // Polvo flotando a contraluz de la ventana: puntos finos y lentos en un shader (no se hornea). Con movimiento reducido la escena no se monta (index.astro).
  const dust = (() => {
    const n = 360, pos = new Float32Array(n * 3), seed = new Float32Array(n); let s = 9; const q = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { pos.set([WIN.x0 + q() * (WIN.x1 - WIN.x0), 0.8 + q() * 1.5, WALL_Z + 0.08 + q() * 0.75], i * 3); seed[i] = q(); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uPx: { value: 1 } },
      vertexShader: `attribute float seed; uniform float uTime, uPx; varying float vA;
        void main(){ vec3 p = position; float t = uTime * (0.6 + seed * 0.8);
          p += vec3(sin(t * 0.11 + seed * 40.0) * 0.06, sin(t * 0.07 + seed * 17.0) * 0.05 - fract(t * 0.004 + seed) * 0.12, cos(t * 0.09 + seed * 29.0) * 0.05);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = uPx * (1.2 + seed * 1.6) / -mv.z;
          float inWin = smoothstep(${(WIN.x0 - 0.1).toFixed(2)}, ${WIN.x0.toFixed(2)}, p.x) * (1.0 - smoothstep(${WIN.x1.toFixed(2)}, ${(WIN.x1 + 0.1).toFixed(2)}, p.x)) * smoothstep(0.75, 0.95, p.y);
          vA = inWin * (0.35 + 0.65 * sin(seed * 80.0 + uTime * 0.5) * 0.5 + 0.3) * (1.0 - smoothstep(${(WALL_Z + 0.1).toFixed(2)}, ${(WALL_Z + 0.9).toFixed(2)}, p.z)); }`, // brillan más cerca del cristal y delante de él
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0, 0.92, 0.8) * vA * smoothstep(0.5, 0.1, d), 1.0); }` });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts); return mat;
  })();

  /* ---------- sombras de contacto: donde cada objeto toca la mesa, una sombra suave ---------- */
  // La luz en tiempo real no da oclusión ambiental; sin esto los objetos parecen posados encima.
  {
    const blob = canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
    const shade = (x, z, w, d, ry = 0, o = 0.5, y = DESK_Y) => { const m = add(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), x, y + 0.0004, z, scene, false); m.rotation.set(-Math.PI / 2, 0, ry); m.receiveShadow = false; m.userData.onDesk = y < WIN.y0; return m; };
    shade(0.6, -0.5, 0.26, 0.5, -0.08, 0.6); // torre
    shade(0, -0.52, 0.26, 0.2, 0, 0.45); // pie del monitor
    shade(-0.03, -0.194, 0.5, 0.2, 0.03, 0.4); // teclado
    shade(0.335, -0.19, 0.08, 0.13, 0.35, 0.55, DESK_Y + 0.003); // ratón, sobre la alfombrilla
    shade(0.235, -0.36, 0.12, 0.12, 0, 0.55); // taza
    shade(-0.46, -0.22, 0.34, 0.24, 0.32, 0.35); // agenda
    shade(-0.2, -0.37, 0.2, 0.09, 0.12, 0.5); // PSP
    shade(-0.37, -0.46, 0.13, 0.21, 0.3, 0.4); // caja del juego
    shade(0.3, -0.56, 0.2, 0.22, -0.25, 0.45); // CDs
    shade(-0.66, -0.36, 0.1, 0.1, 0, 0.55); // lapicero
    shade(-0.55, -0.6, 0.26, 0.26, 0, 0.45); // base del globo
    shade(-0.27, -0.64, 0.24, 0.2, 0.6, 0.4); // cascos
    shade(-0.4, -0.897, 0.12, 0.12, 0, 0.5, WIN.y0); // maceta en el alféizar
    shade(0.68, -0.22, 0.1, 0.1, 0, 0.55); // termo
    shade(-0.03, -0.36, 0.1, 0.1, 0.08, 0.5); // pósits
    shade(1.43, -0.33, 0.36, 0.3, 0, 0.6, 0); // mochila en el suelo (con la luz horneada, ya está en el mapa)
    shade(1.25, -0.08, 0.2, 0.2, 0, 0.55, 0); // balón
    shade(-0.05, -0.3, 0.6, 0.42, 0.04, 0.5, 0.008); // reposapiés en la alfombra
    shade(0.1, -0.6, 0.46, 0.12, 0, 0.6, 0); // regleta
  }
  // Paredes, cortinas y ciudad no reciben sombras: casi no se notan ahí y leerlas en tanta superficie cuesta (~5 ms en una GPU integrada).
  // La madera de la ventana sí: la maceta necesita su sombra en el alféizar.
  scene.traverse((m) => { if (m.isMesh && [wallMat, curtainMat, city].includes(m.material)) m.receiveShadow = false; });

  // Luz horneada en Blender (tools/bake): la mesa y el cuarto traen su luz y sus sombras en mapas de luz. Con eso hecho, fuera las luces en vivo
  // y las sombras (era lo que más costaba) y fuera las manchas falsas de contacto sobre la mesa. Si algún mapa falla, queda la luz en vivo de siempre.
  const bakeData = await bakeP;
  let baked = false;
  try { baked = !!bakeData && applyBake(scene, bakeData) > 0; } catch (e) { console.warn('luz horneada: no se pudo aplicar, luz en vivo', e); }
  if (baked) { for (const l of [spill, globeLight]) l.removeFromParent(); renderer.shadowMap.enabled = false; scene.traverse((m) => { if (m.userData.onDesk) m.visible = false; }); }
  // El pie del globo es madera roja lacada, y su mapa de luz sale rojo (pegado a la bombilla): de ese mapa se usa solo el brillo, que da el volumen, con un tinte cálido.
  if (baked) M.globo.traverse((m) => {
    const x = m.material; if (!m.isMesh || x.name !== 'Wood_Stand' || !x.lightMap) return;
    x.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('lightMapTexel.rgb * lightMapIntensity', 'vec3(1.0, 0.85, 0.7) * pow(max(lightMapTexel.r, max(lightMapTexel.g, lightMapTexel.b)), 2.0) * lightMapIntensity')); }; // al cuadrado: el mapa guarda la raíz de la luz
    x.customProgramCacheKey = () => 'pie'; x.needsUpdate = true;
  });

  // La planta se mece un poco, como con la corriente de la ventana: solo en el shader (la malla no se mueve y la luz horneada sigue valiendo).
  // Sobre el material que tenga ya (horneado o no), encadenando su onBeforeCompile; las hojas se mueven más cuanto más altas sobre la maceta.
  const sway = { value: 0 };
  M.planta.traverse((m) => {
    if (!m.isMesh) return;
    for (const mat of [].concat(m.material)) {
      if (mat.userData.sway) continue;
      const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey(); mat.userData.sway = true;
      mat.onBeforeCompile = (sh, r) => {
        prev.call(mat, sh, r); sh.uniforms.uSway = sway;
        sh.vertexShader = 'uniform float uSway;\n' + sh.vertexShader.replace('#include <project_vertex>', `vec4 mvPosition = modelMatrix * vec4(transformed, 1.0);
          float hS = max(0.0, mvPosition.y - ${(WIN.y0 + 0.1).toFixed(3)});
          mvPosition.xz += vec2(sin(uSway * 1.3 + mvPosition.y * 9.0 + mvPosition.x * 13.0), 0.6 * sin(uSway * 0.9 + mvPosition.y * 7.0 + mvPosition.z * 11.0)) * 0.2 * hS * hS;
          mvPosition = viewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`);
      };
      mat.customProgramCacheKey = () => key + '|sway'; // si no, comparte programa con los Lambert horneados sin balanceo
      mat.needsUpdate = true;
    }
  });

  /* ---------- luces ---------- */
  if (!baked) {
  // Luz de la pantalla. Sus tablas LTC pesan ~100 KB gzip y solo las pide la luz en vivo; si no llegan, mount falla y queda la imagen fija.
  const { RectAreaLightUniformsLib } = await import('three/examples/jsm/lights/RectAreaLightUniformsLib.js');
  RectAreaLightUniformsLib.init();
  const screenLight = new THREE.RectAreaLight(0x8fb2ff, 10, ss.x, ss.y);
  screenLight.position.set(sc.x, sc.y, sb.max.z + 0.002); screenLight.lookAt(sc.x, sc.y - 0.025, 1);
  scene.add(screenLight);
  scene.add(new THREE.HemisphereLight(0x4a5a80, 0x14151a, 0.55));
  const moon = new THREE.DirectionalLight(0x8ea4d8, 0.9);
  moon.position.set(-0.6, 3, -3.5); moon.target.position.set(0, DESK_Y, -0.3); scene.add(moon.target);
  moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); moon.shadow.bias = -0.0005; moon.shadow.normalBias = 0.02;
  Object.assign(moon.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.5, far: 8 });
  scene.add(moon);
  const fill = new THREE.PointLight(0xffa868, 0.28, 2.6, 2); fill.position.set(1.0, 1.7, 0.2); scene.add(fill); // luz cálida suave por la derecha: la habitación no acaba en el globo
  const bounce = new THREE.PointLight(0xffb27a, 0.3, 3.2, 2); bounce.position.set(-0.2, 1.4, 0.7); scene.add(bounce); // rebote cálido de la habitación, desde detrás de la cámara
  const wallWarm = new THREE.PointLight(0xffb27a, 0.22, 1.4, 2); wallWarm.position.set(1.25, 1.35, -0.6); scene.add(wallWarm); // algo de luz en la pared del corcho: el lado derecho no se hunde en negro
  const streetLight = new THREE.PointLight(0xffa860, 1.3, 5, 1.5); streetLight.position.set(0.9, 1.3, -1.6); scene.add(streetLight);
  }

  /* ---------- pantalla: el escritorio de la época, dibujado por nosotros ---------- */
  await document.fonts.load('600 24px Archivo').catch(() => {});
  const icons = [ // dos columnas alineadas (3 y 3): cada icono ocupa 192×150 desde (x, y−26), lo bastante para el dedo en el móvil (≥ 44 px en 360); el juego, en os.js
    { name: 'Mercados Galegos', slug: 'mercados-galegos', x: 24, y: 30, draw: (g, x, y) => { // puesto de mercado: mostrador con fruta bajo un toldo de rayas
      g.fillStyle = '#6b4630'; for (const dx of [5, 47]) g.fillRect(x + dx, y + 18, 4, 24);
      for (let i = 0; i < 6; i++) { g.fillStyle = ['#e8963a', '#7fae3f', '#e8c64a'][i >> 1]; g.beginPath(); g.arc(x + 11.5 + i * 6.6, y + 38 - (i % 2) * 3, 4.5, 0, 7); g.fill(); }
      g.fillStyle = '#a8703f'; g.fillRect(x + 2, y + 40, 52, 16); g.fillStyle = '#6b4630'; g.fillRect(x + 2, y + 40, 52, 3); g.fillRect(x + 2, y + 49, 52, 2);
      for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#e9e6dd' : '#d0563a'; const a = x + i * 11.2; g.beginPath(); g.moveTo(x + 7 + i * 8.4, y + 2); g.lineTo(x + 15.4 + i * 8.4, y + 2); g.lineTo(a + 11.2, y + 18); g.arc(a + 5.6, y + 18, 5.6, 0, Math.PI); g.fill(); } } },
    { name: 'StatsValo', slug: 'statsvalo', x: 24, y: 180, draw: (g, x, y) => { g.fillStyle = '#1b2a4a'; g.fillRect(x, y, 56, 56); g.fillStyle = '#ff5a5f'; [18, 34, 26, 44].forEach((hh, i) => g.fillRect(x + 6 + i * 12, y + 52 - hh, 8, hh)); } },
    { name: 'CS2 Notifier', slug: 'cs2-notifier', x: 24, y: 330, draw: (g, x, y) => { g.fillStyle = '#e8b04a'; g.beginPath(); g.moveTo(x + 28, y + 2); g.quadraticCurveTo(x + 50, y + 8, x + 50, y + 40); g.lineTo(x + 56, y + 48); g.lineTo(x, y + 48); g.lineTo(x + 6, y + 40); g.quadraticCurveTo(x + 6, y + 8, x + 28, y + 2); g.fill(); g.beginPath(); g.arc(x + 28, y + 52, 6, 0, 7); g.fill(); } },
    { name: 'Grupo Lual', slug: 'grupo-lual', x: 248, y: 30, draw: (g, x, y) => { // coche de perfil
      g.fillStyle = '#2f9c95'; g.fill(new Path2D(`M${x} ${y + 40}V${y + 28}Q${x} ${y + 23} ${x + 8} ${y + 22}L${x + 17} ${y + 10}H${x + 39}L${x + 47} ${y + 22}Q${x + 56} ${y + 24} ${x + 56} ${y + 30}V${y + 40}Z`));
      g.fillStyle = '#e9e6dd'; g.fill(new Path2D(`M${x + 13} ${y + 22}L${x + 20} ${y + 14}H${x + 26}V${y + 22}ZM${x + 30} ${y + 14}H${x + 37}L${x + 43} ${y + 22}H${x + 30}Z`));
      for (const cx of [x + 13, x + 43]) { g.fillStyle = '#1b2a4a'; g.beginPath(); g.arc(cx, y + 40, 8, 0, 7); g.fill(); g.fillStyle = '#e9e6dd'; g.beginPath(); g.arc(cx, y + 40, 3, 0, 7); g.fill(); } } },
    { name: 'Excursiones por QR', slug: 'excursiones-qr', x: 248, y: 330, draw: (g, x, y) => { // código QR: tres esquinas y unos módulos
      g.fillStyle = '#f4f1ea'; g.fillRect(x, y, 56, 56); g.fillStyle = '#1b2a4a';
      for (const [a, b] of [[4, 4], [34, 4], [4, 34]]) { g.fillRect(x + a, y + b, 18, 18); g.fillStyle = '#f4f1ea'; g.fillRect(x + a + 3, y + b + 3, 12, 12); g.fillStyle = '#1b2a4a'; g.fillRect(x + a + 6, y + b + 6, 6, 6); }
      for (const [a, b] of [[26, 4], [26, 14], [4, 26], [14, 26], [26, 26], [34, 26], [44, 30], [26, 36], [36, 40], [46, 46], [30, 46]]) g.fillRect(x + a, y + b, 6, 6); } },
  ];
  const pad = (n) => String(n).padStart(2, '0');
  // Fondo de pantalla: un prado verde bajo un cielo azul con nubes, pintado por nosotros.
  // Evoca el fondo por defecto de la época sin usar la foto original, que tiene derechos.
  const SW = scr.width, SH = scr.height, sy = SH / 768; // el dibujo se pensó a 1024×768: las alturas se escalan
  const wall = document.createElement('canvas'); wall.width = SW; wall.height = SH;
  {
    const g = wall.getContext('2d');
    const skyG = g.createLinearGradient(0, 0, 0, 520 * sy); skyG.addColorStop(0, '#4a76b4'); skyG.addColorStop(1, '#b4cde4');
    g.fillStyle = skyG; g.fillRect(0, 0, SW, SH);
    for (let i = 0; i < 9; i++) { const cx = 60 + i * 115 + rnd() * 40, cy = (90 + rnd() * 200) * sy; g.fillStyle = 'rgba(255,255,255,.55)'; for (let j = 0; j < 5; j++) { g.beginPath(); g.ellipse(cx + j * 22 - 44, cy + Math.sin(j) * 8, 46 + rnd() * 20, 18 + rnd() * 8, 0, 0, 7); g.fill(); } }
    const hill = (y0, peakX, peakY, c0, c1) => { y0 *= sy; peakY *= sy; const hg = g.createLinearGradient(0, peakY, 0, SH); hg.addColorStop(0, c0); hg.addColorStop(1, c1); g.fillStyle = hg; g.beginPath(); g.moveTo(0, y0); g.quadraticCurveTo(peakX, peakY, SW, y0 + 30); g.lineTo(SW, SH); g.lineTo(0, SH); g.fill(); };
    hill(560, 560, 330, '#72a650', '#356b27');
    hill(700, 260, 560, '#5a8d3c', '#2b5a22');
  }
  // Proyecto seleccionado desde la lista de la página (evento `project-hover`): su icono se marca como en el escritorio.
  let selected = null;
  addEventListener('project-hover', (e) => { selected = e.detail; });
  const drawScreen = (balloon) => {
    const g = sg, W = SW, H = SH;
    g.drawImage(wall, 0, 0);
    g.textAlign = 'center'; g.fontStretch = 'condensed';
    icons.forEach((ic, i) => {
      if (i === selected) { g.fillStyle = 'rgba(49,106,197,.55)'; g.fillRect(ic.x + 4, ic.y - 10, 184, 76); g.fillStyle = '#316ac5'; g.fillRect(ic.x, ic.y + 68, 192, os.band); }
      ic.draw(g, ic.x + 68, ic.y);
      os.drawLabel(g, ic.name, ic.x, ic.y);
    });
    if (!os.on) os.paint(g); // sentado, las ventanas son HTML; de pie, pintadas en la pantalla
    const bar = g.createLinearGradient(0, H - 52, 0, H); bar.addColorStop(0, '#3a78e0'); bar.addColorStop(1, '#1c47a8');
    g.fillStyle = bar; g.fillRect(0, H - 52, W, 52);
    g.fillStyle = '#3c9a3c'; g.fillRect(0, H - 52, 150, 52);
    g.fillStyle = '#fff'; g.font = 'italic 700 26px Archivo, sans-serif'; g.textAlign = 'left'; g.fillText('Inicio', 30, H - 17);
    if (!os.on) os.paintTasks(g);
    g.fillStyle = '#1a8de0'; g.fillRect(W - 140, H - 52, 140, 52);
    const d = new Date(); g.fillStyle = '#fff'; g.font = '600 24px Archivo, sans-serif'; g.textAlign = 'center';
    g.fillText(`${pad(d.getHours())}:${pad(d.getMinutes())}`, W - 70, H - 18);
    if (balloon) {
      g.fillStyle = '#ffffe1'; g.strokeStyle = '#111'; g.lineWidth = 2; g.fillRect(W - 470, H - 170, 450, 104); g.strokeRect(W - 470, H - 170, 450, 104);
      g.fillStyle = '#111'; g.textAlign = 'left'; g.font = '700 24px Archivo, sans-serif'; g.fillText('CS2 Notifier', W - 450, H - 132);
      g.font = '400 22px Archivo, sans-serif'; g.fillText('Nueva actualización enviada a Discord', W - 450, H - 96);
    }
    screenTex.needsUpdate = true;
  };
  const os = createOS({ host: stage.parentElement, canvas: scr, W: SW, H: SH, icons, select: (i) => { selected = i; }, enter: (on) => enter(on) }); // enter se declara más abajo

  // «Proyectos» abierto (index.astro, evento computer-work): la cámara se acerca a la mesa y la vista se corre para que la escena quede junto a la hoja
  // (a su izquierda) o sobre el carrusel (encima). Lo cierran un clic en la escena, N, Esc o abrir otra cosa (sentarse, mirar fuera, la agenda, los créditos).
  const pj = { k: 0, x: 0, y: 0, z: 0 }, workEl = document.getElementById('work');
  let pjOn = false, vw = 1, vh = 1;
  const pjSize = () => { if (!workEl) return; const side = workEl.offsetWidth < innerWidth - 1; pj.x = side ? workEl.offsetWidth / 2 : 0; pj.y = side ? 0 : workEl.offsetHeight / 2; pj.z = side ? 0.2 : 0.05; }; // en vertical apenas se acerca: el monitor ya va al borde
  const closeWork = () => { if (pjOn) dispatchEvent(new CustomEvent('work', { detail: false })); };
  addEventListener('computer-work', (e) => {
    pjOn = e.detail;
    if (pjOn) { sit(false); lookOut(false); closeNotes(); readAgenda(false); showHint(null); pjSize(); }
    gsap.to(pj, { k: pjOn ? 1 : 0, duration: 1.1, ease: 'power2.inOut', overwrite: true });
  });

  /* ---------- tamaño, puntero, reloj ---------- */
  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    vw = w; vh = h; pjSize();
    renderer.setSize(w, h, false); camera.aspect = w / h;
    // En vertical la cámara se aleja, se corre a la izquierda para que el globo entre entero (de él a la taza) y mira hacia abajo:
    // el canto delantero de la mesa queda a ~62 % del alto y debajo se ve lo de bajo la mesa (3l), sobre «Entrar».
    const portrait = w / h < 0.8;
    camera.fov = portrait ? 58 : 44;
    if (portrait) { camBase.set(-0.22, 1.36, 1.45); lookAt.set(-0.22, 0.82, -0.6); }
    else { camBase.set(0.03, 1.2, 1.0); lookAt.set(0.02, 1.02, -0.7); }
    // Rótulos de los iconos: al menos 11 px en pantalla sentado (la pantalla ocupa el 86 % de la vista), entre 22 y 36 píxeles del escritorio.
    os.label(Math.round(clamp(11 / (Math.min(0.86 * w, 0.86 * h * ss.x / ss.y) / SW), 22, 36)));
    out.look.y = portrait ? 1.06 : 1.48; OUT.up = portrait ? 0 : deg(3); // mirando fuera en vertical la vista es más alta: 3° más abajo y sin subir, para no ver los cristales de arriba (sin ciudad detrás)
    city.uniforms.uCenter.value.x = portrait ? 0.64 : 0.5; // en vertical la ventana se ve estrecha: la catedral, dentro
    camera.updateProjectionMatrix();
    // Sentado: la cámara, de frente a la pantalla, a la distancia a la que esta ocupa el 86 % de la vista (queda sitio para «Levantarse»).
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), d = Math.max(ss.y / 2 / t, ss.x / 2 / (t * camera.aspect)) / 0.86;
    seat.look.copy(screen.position); seat.pos.copy(screen.position).add(V().set(0, 0, d));
    // La agenda, de frente a sus renglones y desde arriba (60°), a la distancia a la que llena el 80 % de la vista (en vertical, casi todo el ancho: si no, la letra queda pequeña).
    agenda.updateMatrixWorld(); ag.look.set(0, 0.012, 0.012).applyMatrix4(agenda.matrixWorld); ag.pos.set(0, Math.sin(1.05), Math.cos(1.05)).applyAxisAngle(UP, agenda.rotation.y).multiplyScalar(Math.max(0.34 / (2 * t * camera.aspect), 0.2 / (2 * t)) / (portrait ? 0.95 : 0.8)).add(ag.look);
    insidePos.copy(screen.position).add(V().set(0, 0, 0.12)); // la entrada se queda a 12 cm: más cerca, el plano cercano (5 cm) cortaría la pantalla
  };
  /* ---------- sentarse ante el ordenador: clic en el monitor o «Entrar»; Esc, clic fuera o «Levantarse» para volver ---------- */
  const seat = { k: 0, pos: V(), look: V() }; // k: 0 en la habitación, 1 sentado
  let seated = false;
  // Entrar en la pantalla (maximizar una ventana): la cámara avanza y el azul de la lectura la cubre; con la lectura delante no se pinta nada.
  const inside = { k: 0 }, insidePos = V();
  let reading = false;
  const enter = (on) => {
    reading = false;
    gsap.to(inside, { k: on ? 1 : 0, duration: 0.9, ease: on ? 'power2.in' : 'power2.out', overwrite: true, onComplete: () => { reading = on; } });
  };
  // Mirar fuera (Z o clic en la ventana): la cámara se acerca al cristal por encima del monitor; Esc, Z o un clic vuelven.
  const out = { k: 0, pos: V().set(0.12, 1.5, 0.1), look: V().set(0.12, 1.48, -8) };
  let outside = false;
  const lookOut = (on) => {
    if (on === outside) return;
    if (on) { closeNotes(); readAgenda(false); closeWork(); }
    outside = on; look.ty = look.tp = look.vy = look.vp = 0; // el giro de pie no pasa a la ventana, ni al revés
    if (on) scrollTo(0, 0);
    document.documentElement.classList.toggle('outside', on); marcar('out', on);
    gsap.to(out, { k: on ? 1 : 0, duration: 1.4, ease: 'power2.inOut', overwrite: true });
    dispatchEvent(new CustomEvent('computer-state', { detail: on ? 'window' : 'room' }));
  };
  // Leer la agenda (clic en ella o su botón de teclado): la cámara baja hasta tenerla delante, casi de arriba, y se lee lo que pone. Esc, un clic o la rueda vuelven.
  const ag = { k: 0, pos: V(), look: V() }; // pos y look, en resize (la distancia depende del encuadre)
  let agendaOn = false, agendaBack = null;
  const readAgenda = (on) => {
    if (on === agendaOn) return;
    if (on) { closeNotes(); lookOut(false); closeWork(); agendaBack = document.activeElement; showHint(null); look.tz = 1; scrollTo(0, 0); }
    agendaOn = on; look.ty = look.tp = look.vy = look.vp = 0;
    document.documentElement.classList.toggle('agenda', on); marcar('agenda', on);
    if (touch.matches) { if (on) { notes.after(agNote); void agNote.offsetWidth; agNote.focus({ preventScroll: true }); } else setTimeout(() => agendaOn || agNote.remove(), 400); agNote.classList.toggle('on', on); } // solo en la página mientras se ve: la de créditos sigue siendo la única .notes // en el móvil la letra de la agenda quedaba pequeña: ficha con lo mismo, como la de créditos
    else gsap.to(ag, { k: on ? 1 : 0, duration: 1.3, ease: 'power2.inOut', overwrite: true });
    dispatchEvent(new CustomEvent('computer-state', { detail: on ? 'agenda' : 'room' }));
    if (!on && (agendaBack === agendaBtn || agNote.contains(document.activeElement))) (agendaBack === agendaBtn ? agendaBtn : cv).focus({ preventScroll: true });
  };
  const sit = (on) => {
    if (on === seated) return;
    lookOut(false); closeNotes(); readAgenda(false); if (on) closeWork(); // también al levantarse: los créditos se abren sentados desde el menú Inicio
    seated = on;
    if (on) scrollTo(0, 0);
    document.documentElement.classList.toggle('seated', on); marcar('sit', on);
    if (!on) os.show(false); // al levantarse el HTML se va y queda la pantalla pintada, con las ventanas abiertas
    gsap.to(seat, { k: on ? 1 : 0, duration: 1.6, ease: 'power2.inOut', overwrite: true, onComplete: () => { if (seated) os.show(true); } });
    dispatchEvent(new CustomEvent('computer-state', { detail: on ? 'seated' : 'room' }));
  };
  capa('sit', sit); capa('out', lookOut); capa('agenda', readAgenda); // Atrás y Adelante (capas.js); los créditos, abajo
  addEventListener('computer-sit', () => sit(true));
  addEventListener('computer-stand', () => sit(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (notesOpen) closeNotes(); else if (agendaOn) readAgenda(false); else if (os.menu) os.closeMenu(true); else if (os.reading) os.closeReader(false); else if (outside) lookOut(false); else sit(false); } }); // leyendo, Esc vuelve al escritorio
  // Atajos de pie (la línea de ayuda de index.astro): C sentarse, N abre y cierra «Proyectos», Z mirar fuera. Sentado o escribiendo, las letras son del escritorio.
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || seated || e.target.closest?.('input, textarea, select, [contenteditable], .os, .reader')) return;
    const key = e.key.toLowerCase();
    if (key === 'c') sit(true);
    else if (key === 'z') lookOut(!outside);
    else if (key === 'n') dispatchEvent(new CustomEvent('work', { detail: !pjOn }));
    else return;
    e.preventDefault();
  });
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const pick = (e) => { // qué objeto usable hay bajo el puntero: 'monitor', 'window', 'notes', 'agenda', 'globe' o null
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    const o = ray.intersectObjects([M.monitor, screen, cityPane, notePad, agenda, sphere], true)[0]?.object;
    return !o ? null : o === cityPane ? 'window' : o.parent === notePad ? 'notes' : o === agenda ? 'agenda' : o === sphere ? 'globe' : 'monitor';
  };
  // Mirar arrastrando (ratón): gira alrededor de la mesa, ±20° a los lados y ±8° en vertical; al soltar sigue con inercia y vuelve al centro.
  // Mirando fuera, el mismo gesto gira la vista desde el sitio: a los lados y sobre todo hacia abajo, a la calle (topes en OUT, sin ver el borde de la ciudad).
  // La rueda acerca (hasta el 60 % de la distancia); al tope de lejos no hace nada (la portada no tiene scroll). En táctil, el dedo hace lo mismo que el ratón.
  const cv = renderer.domElement, hint = document.getElementById('hint');
  const look = { yaw: 0, pitch: 0, ty: 0, tp: 0, vy: 0, vp: 0, py: 0, pp: 0, zoom: 1, tz: 1, drag: null };
  const deg = THREE.MathUtils.degToRad, YAW = deg(20), PITCH = deg(8), ZMIN = 0.6, clamp = THREE.MathUtils.clamp;
  const OUT = { y: deg(12), up: deg(3), down: deg(14) }; // mirando fuera: tp > 0 baja la vista
  const limit = () => { look.ty = clamp(look.ty, -(outside ? OUT.y : YAW), outside ? OUT.y : YAW); look.tp = clamp(look.tp, outside ? -OUT.up : -PITCH, outside ? OUT.down : PITCH); };
  let dragged = false; // el clic que llega al soltar un arrastre no cuenta
  const showHint = (what) => {
    if (!hint) return;
    hint.textContent = { monitor: 'Usar ordenador', window: 'Mirar fuera', notes: 'Créditos', agenda: 'Leer la agenda', globe: 'Girar el globo' }[what] ?? '';
    hint.classList.toggle('on', !!what);
  };
  cv.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || seated || notesOpen || agendaOn) return;
    look.drag = { x: e.clientX, y: e.clientY, moved: 0, touch: e.pointerType === 'touch' }; dragged = false;
    cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; showHint(null);
  });
  cv.addEventListener('pointermove', (e) => {
    const d = look.drag;
    if (d) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y, k = 0.9 / innerWidth; // ~52° por ancho de pantalla
      d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy);
      look.ty += dx * k; look.tp += dy * k; limit();
      return;
    }
    if (e.pointerType !== 'mouse') return;
    const what = seated || outside || notesOpen || agendaOn ? null : pick(e);
    cv.style.cursor = seated ? '' : outside || agendaOn ? 'zoom-out' : what ? 'pointer' : 'grab';
    showHint(what);
    if (hint) hint.style.transform = `translate(${e.clientX + 18}px, ${e.clientY + 18}px)`;
  }, { passive: true });
  const release = () => {
    if (!look.drag) return;
    dragged = look.drag.moved > (look.drag.touch ? 12 : 5); look.drag = null; // el dedo tiembla más que el ratón: un toque sigue siendo un toque cv.style.cursor = seated ? '' : outside ? 'zoom-out' : 'grab'; // con movimiento reducido la escena no se monta: no hace falta otra vuelta sin inercia
  };
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);
  cv.addEventListener('pointerleave', () => { if (!look.drag) showHint(null); });
  cv.addEventListener('wheel', (e) => {
    if (outside || agendaOn) { lookOut(false); readAgenda(false); e.preventDefault(); return; } // mirando fuera o leyendo la agenda, la rueda vuelve a la mesa
    if (seated || scrollY > 0) return;
    const next = clamp(look.tz + (e.deltaMode ? e.deltaY * 33 : e.deltaY) * 0.0008, ZMIN, 1);
    if (next === look.tz) return;
    e.preventDefault(); look.tz = next;
  }, { passive: false });
  cv.addEventListener('click', (e) => {
    if (dragged) { dragged = false; return; }
    if (pjOn) { closeWork(); return; }
    if (outside) { lookOut(false); return; }
    if (agendaOn) { readAgenda(false); return; }
    if (notesOpen) { closeNotes(); return; } // abiertos, un clic fuera solo los cierra
    const what = pick(e);
    if (what === 'globe' && !seated) spinGlobe(); else if (what === 'notes' && !seated) openNotes(); else if (what === 'agenda' && !seated) readAgenda(true); else if (what === 'window' && !seated) lookOut(true); else sit(what === 'monitor');
  });
  // Créditos en el taco de pósits: la hoja de arriba se curva desde el canto de delante (la tira de pegamento queda detrás), se suelta,
  // vuela delante de la cámara y la tapa una nota en HTML del mismo tamaño con el colofón del pie (una sola fuente). Esc, clic fuera o «Cerrar».
  // Con teclado, un botón que solo se ve con el foco, encima del taco. Con movimiento reducido la escena no se monta: quedan los créditos del pie.
  const notes = document.createElement('div'), notesBtn = document.createElement('button');
  notes.className = 'notes'; notes.setAttribute('role', 'dialog'); notes.setAttribute('aria-label', 'Créditos'); notes.tabIndex = -1;
  notes.innerHTML = '<div class="notes-h"><p class="notes-t">Créditos</p><button type="button" class="notes-x">Cerrar</button></div>';
  const credits = document.getElementById('creditos'); if (credits) notes.append(credits.content.cloneNode(true)); // los datos del colofón del pie, por grupos (index.astro)
  const touch = matchMedia('(hover: none)'); // en táctil la nota es una ficha que sube desde abajo, sin el vuelo de la hoja
  notesBtn.type = 'button'; notesBtn.className = 'notes-btn'; notesBtn.textContent = 'Créditos';
  stage.parentElement.append(notesBtn, notes);
  let notesOpen = false, notesBack = null, rest = null;
  const peel = { a: 0, b: 0 }, N = 48, prof = new Float32Array((N + 1) * 2), p0 = sheet.position.clone(), q0 = sheet.quaternion.clone(), tp = V(), tq = new THREE.Quaternion();
  const shapeSheet = () => { // a: cuánto se curva (hasta ~110°): sobre todo junto al pegamento y algo más en el canto suelto, como el papel; b: de la mesa a delante de la cámara, ya plana
    const geo = sheet.geometry, pos = geo.attributes.position, phi = peel.a * (1 - peel.b) * 1.9;
    rest ??= pos.array.slice(); // después de applyBake: la geometría horneada es otra
    let y = 0, z = -NOTE / 2; prof[0] = z; prof[1] = y;
    for (let i = 1; i <= N; i++) { const u = (i - 0.5) / N, t = Math.min(1, u / 0.45), f = phi * (0.6 * t * t * (3 - 2 * t) + 0.4 * u * u); z += (Math.cos(f) * NOTE) / N; y += (Math.sin(f) * NOTE) / N; prof[i * 2] = z; prof[i * 2 + 1] = y; }
    for (let i = 0; i < pos.count; i++) { const u = ((rest[i * 3 + 2] + NOTE / 2) / NOTE) * N, j = Math.min(N - 1, Math.max(0, u | 0)), w = u - j; pos.setXYZ(i, rest[i * 3], rest[i * 3 + 1] + prof[j * 2 + 1] * (1 - w) + prof[j * 2 + 3] * w, prof[j * 2] * (1 - w) + prof[j * 2 + 2] * w); }
    pos.needsUpdate = true; geo.computeVertexNormals(); geo.boundingSphere = null;
    sheet.position.lerpVectors(p0, tp, peel.b); sheet.quaternion.slerpQuaternions(q0, tq, peel.b);
  };
  const tl = gsap.timeline({ paused: true, onUpdate: shapeSheet, onComplete: () => { sheet.visible = false; notes.classList.add('on'); notes.focus({ preventScroll: true }); } })
    .to(peel, { a: 1, duration: 0.55, ease: 'power2.out' }).to(peel, { b: 1, duration: 0.6, ease: 'power2.inOut' }, '-=0.1');
  const openNotes = () => {
    if (notesOpen || outside) return; closeWork(); // sentado se abre desde el menú Inicio, sin el vuelo: el taco no está a la vista
    notesOpen = true; marcar('notes', true); notesBack = document.activeElement; showHint(null); look.tz = 1;
    if (touch.matches || seated) { notes.classList.add('on'); notes.focus({ preventScroll: true }); return; }
    // Destino: delante de la cámara, a la distancia a la que la hoja mide lo mismo que la nota en pantalla, con la tira de pegamento arriba.
    const d = (NOTE * stage.clientHeight) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * notes.offsetHeight);
    const inv = notePad.getWorldQuaternion(new THREE.Quaternion()).invert();
    tq.copy(inv).multiply(camera.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(V().set(1, 0, 0), Math.PI / 2));
    tp.set(0, 0, -d).applyQuaternion(camera.quaternion).add(camera.position); notePad.worldToLocal(tp);
    tl.play();
  };
  const closeNotes = () => {
    if (!notesOpen) return;
    notesOpen = false; marcar('notes', false); notes.classList.remove('on'); sheet.visible = true; if (tl.progress() > 0) tl.reverse();
    if (notes.contains(document.activeElement)) notesBack?.focus({ preventScroll: true });
  };
  notes.querySelector('.notes-x').addEventListener('click', closeNotes);
  notesBtn.addEventListener('click', openNotes);
  capa('notes', (on) => (on ? openNotes() : closeNotes()));
  addEventListener('computer-notes', openNotes); // el botón «Créditos» de abajo, en táctil (index.astro)
  const over = (btn, obj, y) => btn.addEventListener('focus', () => { // el botón aparece encima de su objeto
    const p = obj.localToWorld(V().set(0, y, 0)).project(camera);
    btn.style.left = `${((p.x + 1) / 2) * stage.clientWidth}px`; btn.style.top = `${((1 - p.y) / 2) * stage.clientHeight}px`;
  });
  over(notesBtn, notePad, NOTE_H);
  // La agenda con teclado: el mismo botón que el taco, con lo que pone para el lector de pantalla.
  const agendaBtn = document.createElement('button');
  agendaBtn.type = 'button'; agendaBtn.className = 'agenda-btn'; agendaBtn.textContent = 'Agenda';
  agendaBtn.setAttribute('aria-label', `Agenda: ${AG_DONE.join(', ')}, tachados; ${AG_NEXT}`);
  const agNote = document.createElement('div');
  agNote.className = 'notes ag-note'; agNote.setAttribute('role', 'dialog'); agNote.setAttribute('aria-label', 'Agenda'); agNote.tabIndex = -1;
  agNote.innerHTML = `<div class="notes-h"><p class="notes-t">Agenda</p><button type="button" class="notes-x">Cerrar</button></div><div class="notes-b ag-b"><ul>${AG_DONE.map((t) => `<li><s>${t}</s></li>`).join('')}</ul><p>${AG_NEXT}</p></div>`;
  agNote.querySelector('.notes-x').addEventListener('click', () => readAgenda(false));
  notes.after(agendaBtn); over(agendaBtn, agenda, 0.02);
  agendaBtn.addEventListener('click', () => readAgenda(!agendaOn));
  const globeBtn = document.createElement('button'); // el globo con teclado, igual que la agenda
  globeBtn.type = 'button'; globeBtn.className = 'globe-btn'; globeBtn.textContent = 'Girar el globo';
  agendaBtn.after(globeBtn); over(globeBtn, sphere, 0); globeBtn.addEventListener('click', spinGlobe);
  addEventListener('pointerdown', (e) => { if (agendaOn && touch.matches && e.target !== cv && e.target !== agendaBtn && !agNote.contains(e.target)) readAgenda(false); }); // la ficha: un toque fuera la cierra (en la escena, el click de arriba)
  addEventListener('pointerdown', (e) => { if (notesOpen && e.target !== cv && e.target !== notesBtn && e.target.id !== 'credits' && !notes.contains(e.target)) closeNotes(); }); // el clic en la escena lo cierra arriba, sin sentarse
  // Post-proceso: brillo de lo que emite luz (pantalla, farolas, globo), viñeta y grano fino.
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.6, 0.78);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const fxaa = new ShaderPass(FXAAShader); // suaviza los bordes; el MSAA 4× costaba ~25 ms por frame en una GPU integrada
  composer.addPass(fxaa);
  const finish = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
      void main(){ vec4 c = texture2D(tDiffuse, vUv); float v = smoothstep(0.95, 0.3, length(vUv - 0.5)); c.rgb *= mix(0.62, 1.0, v); c.rgb += (h(vUv * 800.0) - 0.5) * 0.035; gl_FragColor = c; }`,
  });
  composer.addPass(finish);
  // Con la luz horneada sobra GPU para MSAA 4× de verdad: solo en el objetivo donde se pinta la escena (en los dos, y con FXAA encima, costaba ~20 ms más).
  if (baked) { composer.renderTarget2.samples = 4; fxaa.enabled = false; }
  // Resolución que se adapta: si la GPU no llega (~25 FPS), baja por pasos hasta 0,75 (en pantallas de DPR 2, hasta 1 px por píxel); si va sobrada, vuelve a subir.
  // Con DPR > 1 (UHD 630 a 1440 y DPR 2: 12 FPS a escala 1 y 41 a 1 px por píxel CSS):
  // - Pintar a escala 1 en una GPU que no llega atasca la GPU y congela la página 1-1,5 s; cambiar de tamaño, en sí, cuesta 50-150 ms. Por eso una GPU integrada de escritorio empieza ya a 1 px por píxel.
  // - Si en reposo no llega ni a 30 (> 33 ms), baja de una vez a 1 px por píxel, y ya no vuelve a la escala de la que bajó (histéresis).
  // - Para subir mide lo que tarda de verdad un frame en la GPU (el intervalo entre frames topa en el refresco, 16,7 ms) y elige la escala más alta que, al mismo coste por píxel, quede por debajo de 20 ms.
  //   Esa subida espera al siguiente cambio de tamaño (sentarse, levantarse, cambiar la ventana): sin tirón ni salto de nitidez en reposo. Al subir queda el tope de 30 FPS.
  let scale = 1, top = 1, want = 0, from = 0, probe = false, query = null, qScale = 1, moving = false; // moving: la cámara va de camino (sentarse o levantarse) y se pinta a menos resolución; top: hasta dónde puede volver a subir; want: la escala a la que pasar en el próximo cambio de tamaño; from: la escala de la que acaba de subir; probe: medir la GPU en el próximo frame
  const dense = Math.min(devicePixelRatio, 2) > 1, minScale = dense ? 1 / Math.min(devicePixelRatio, 2) : 0.75;
  const gl = renderer.getContext(), timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), gpuName = gl.getExtension('WEBGL_debug_renderer_info'); // sin timer (Safari, Firefox) no sube
  if (dense && /intel|swiftshader|llvmpipe|basic render/i.test(gl.getParameter(gpuName ? gpuName.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) scale = minScale; // integrada de escritorio o por software; un móvil (Mali, Adreno, PowerVR, Apple GPU) arranca a escala 1 (primera impresión nítida) y, si no llega, baja la red de seguridad
  const sizeComposer = () => {
    if (want) { from = want > scale ? scale : 0; scale = want; want = 0; gap = Math.max(gap, 0.03); } // con tope de 30 FPS: sin él, la GPU integrada iba al 100 % y el siguiente cambio de tamaño daba tirones de 250-400 ms (la medida de la GPU no ve esa saturación)
    const w = stage.clientWidth, h = stage.clientHeight, pr = Math.min(devicePixelRatio, 2) * scale * (moving ? 0.65 : 1);
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    composer.setPixelRatio(pr); composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2);
    fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
    dust.uniforms.uPx.value = (h * pr) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * 0.0016; // partículas de ~1,5 mm
  };
  new ResizeObserver(() => { resize(); sizeComposer(); }).observe(stage); resize(); sizeComposer();

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(stage);

  const cron = () => { const d = new Date(); return (d.getMinutes() % 15) * 60 + d.getSeconds(); }; // segundos desde el último */15
  let lastKey = '', lastT = 0, acc = 0, frames = 0, gap = 0, t0 = -1; // gap: tiempo mínimo entre frames (0, 30 o 20 FPS fijos); t0: primer frame
  const lookNow = V(), off = V(), side = V(), oLook = V();
  // El escritorio HTML, encima del rectángulo que ocupa la pantalla en la vista (en píxeles CSS, no del búfer: la resolución cambia sola).
  const corner = V(), osRect = [0, 0, 0];
  const placeOS = () => {
    const cw = stage.clientWidth, ch = stage.clientHeight;
    corner.set(screen.position.x - ss.x / 2, screen.position.y + ss.y / 2, screen.position.z).project(camera);
    const x = ((corner.x + 1) / 2) * cw, y = ((1 - corner.y) / 2) * ch;
    corner.set(screen.position.x + ss.x / 2, screen.position.y + ss.y / 2, screen.position.z).project(camera);
    const w = ((corner.x + 1) / 2) * cw - x;
    if (Math.abs(x - osRect[0]) + Math.abs(y - osRect[1]) + Math.abs(w - osRect[2]) > 0.2) { osRect[0] = x; osRect[1] = y; osRect[2] = w; os.place(x, y, w); }
  };
  const tick = (time) => {
    if (lost || !visible || document.hidden || reading) return;
    const nowMoving = gsap.isTweening(seat) || gsap.isTweening(inside) || gsap.isTweening(out) || gsap.isTweening(ag); // en marcha, más FPS a cambio de nitidez, que en movimiento no se echa de menos
    if (nowMoving !== moving) { moving = nowMoving; sizeComposer(); acc = frames = 0; }
    // Si la GPU no llega a 60, 30 FPS fijos: un ritmo regular se ve más suave que frames que van y vienen entre 16 y 33 ms.
    // Si ni a 30 llega con la resolución al mínimo, 20 fijos, mejor que frames de 33 y 50 ms alternos.
    const now = performance.now() / 1000; // reloj real: el de gsap no ve los frames lentos (lagSmoothing, abajo) y la resolución tiene que verlos
    if (!moving && now - lastT < gap) return;
    const dt = now - lastT; lastT = now;
    if (t0 < 0) t0 = now;
    if (dt < 1 && !moving && now > t0 + 3) { acc += dt; frames++; } // ni un salto largo (pestaña oculta, escena fuera de vista) ni los primeros segundos (shaders, texturas) cuentan
    if (acc > 1.5) {
      const ms = (acc / frames) * 1000; acc = frames = 0;
      if (from && ms > 36 && ms <= 40) { top = scale - 0.125; want = from; } // la subida no llega ni a los 30 FPS del tope: sigue así hasta el próximo cambio de tamaño, que vuelve a la escala de antes; ya no sube tanto
      else if (ms > 33 && dense && !gap && scale > minScale) { top = scale - 0.125; want = 0; scale = minScale; sizeComposer(); }
      else {
        if (ms > 20) gap = Math.max(gap, 0.03);
        if (ms > 40 && scale === minScale) gap = 0.048;
        const next = ms > 40 ? Math.max(minScale, scale - 0.125) : ms < 22 && !dense ? Math.min(top, scale + 0.125) : scale;
        if (next < scale && dense) { top = next; want = 0; }
        if (next !== scale) { scale = next; sizeComposer(); }
        probe = timer && dense && !want && scale < top; // también con el tope de 30 FPS puesto: un frame largo suelto (una captura, el recolector) no debe impedir subir
      }
      from = 0;
    }
    city.uniforms.uTime.value = time; sway.value = time; dust.uniforms.uTime.value = time;
    { const d = new Date(), sec = d.getSeconds() + d.getMilliseconds() / 1000, min = d.getMinutes() + sec / 60; [((d.getHours() % 12) + min / 60) / 12, min / 60, sec / 60].forEach((k, i) => { clockHands[i].rotation.z = -k * Math.PI * 2; }); } // el reloj, en hora
    sphere.quaternion.copy(sphereQ).multiply(spin.setFromAxisAngle(AXIS, globe.a));
    curtains[0].rotation.y = Math.sin(time * 0.4) * 0.01; curtains[1].rotation.y = Math.sin(time * 0.37 + 1) * 0.01;
    const k = seat.k, par = Math.max(0, 1 - k - out.k - ag.k), s = Math.min(dt, 0.1); // sentado o mirando fuera, sin giro ni zoom
    if (look.drag) { look.vy = (look.ty - look.py) / Math.max(s, 1e-3); look.vp = (look.tp - look.pp) / Math.max(s, 1e-3); } // velocidad del arrastre, para la inercia
    else { // al soltar: sigue con la velocidad que llevaba, que se frena, y vuelve al centro
      const damp = Math.exp(-s * 5), back = Math.exp(-s * 1.6);
      look.ty = (look.ty + look.vy * s) * back; look.tp = (look.tp + look.vp * s) * back; limit(); look.vy *= damp; look.vp *= damp;
    }
    look.py = look.ty; look.pp = look.tp;
    const f = 1 - Math.exp(-s * 8); // suavizado: a pocos FPS no va a saltos
    look.yaw += (look.ty - look.yaw) * f; look.pitch += (look.tp - look.pitch) * f; look.zoom += (look.tz - look.zoom) * f;
    off.copy(camBase).sub(lookAt).multiplyScalar((1 - (1 - look.zoom) * par) * (1 - pj.z * pj.k)).applyAxisAngle(UP, -look.yaw * par); // +yaw: la cámara pasa a la izquierda
    off.applyAxisAngle(side.crossVectors(UP, off).normalize(), -look.pitch * par);
    camera.position.copy(lookAt).add(off).lerp(seat.pos, k).lerp(out.pos, out.k).lerp(ag.pos, ag.k);
    if (inside.k > 0) camera.position.lerp(insidePos, inside.k);
    if (pj.k > 0) camera.setViewOffset(vw, vh, pj.k * pj.x, pj.k * pj.y, vw, vh); else if (camera.view?.enabled) camera.clearViewOffset(); // la escena, a un lado de la hoja
    oLook.copy(out.look).sub(out.pos).applyAxisAngle(UP, -look.yaw * out.k); oLook.applyAxisAngle(side.crossVectors(UP, oLook).normalize(), look.pitch * out.k).add(out.pos); // mirando fuera: arrastrar a la derecha mira a la derecha; abajo, a la calle
    camera.lookAt(lookNow.copy(lookAt).lerp(seat.look, k).lerp(oLook, out.k).lerp(ag.look, ag.k));
    if (os.on) placeOS();
    const d = new Date(), balloon = cron() < 8, key = `${selected}|${d.getHours()}:${d.getMinutes()}|${balloon}|${os.on || os.version}|${os.lab}`;
    if (key !== lastKey) { drawScreen(balloon); lastKey = key; } // la pantalla se repinta solo si cambia algo: subir la textura cada poco daba tirones
    hdd.visible = Math.sin(time * 7.3) + Math.sin(time * 13.1) > 0.9; // el disco duro trabaja a ratos
    finish.uniforms.uTime.value = time % 10;
    if (probe && !query) { probe = false; qScale = scale; query = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, query); composer.render(); gl.endQuery(timer.TIME_ELAPSED_EXT); }
    else composer.render();
    if (query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) { // lo que tardó el frame en la GPU, sin esperarla (readPixels la esperaba y daba tirones de 100-600 ms)
      const g = gl.getParameter(timer.GPU_DISJOINT_EXT) ? Infinity : gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(query); query = null;
      if (!want) for (let to = top; to > qScale; to -= 0.125) if (g * (to / qScale) ** 2 < 20) { want = to; break; }
    }
  };
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(60, 33); // un parón de la GPU (60-180 ms al realojar el composer al sentarse) cuenta como un frame: sin él la cámara, que va por reloj, recuperaba el tiempo de golpe y daba un zoom instantáneo
  drawScreen(false);
  requestAnimationFrame(() => { renderer.domElement.classList.add('ready'); dispatchEvent(new CustomEvent('computer-ready', { detail: scr })); }); // detail: la pantalla pintada, para la entrega del arranque (index.astro)
}
