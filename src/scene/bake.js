// Luz horneada (ver tools/bake/README.md). La geometría viva no se cambia: cada malla horneada recibe su `uv1` (o, si es muy fina, su luz
// por vértice) y un material Lambert con `lightMap`, que no hace caso de las luces en vivo. Las mallas se emparejan por una clave
// (nº de vértices | centro del bbox en mundo, en mm), la que calcula tools/bake/export.mjs; el centro, con 2 cm de tolerancia (las cortinas se mecen).
import * as THREE from 'three';

const v = new THREE.Vector3(), box = new THREE.Box3();
const centerOf = (geo, matrix) => { // centro del bbox en mundo, en mm
  box.makeEmpty(); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(matrix));
  box.getCenter(v); return [v.x * 1000, v.y * 1000, v.z * 1000];
};

// Todo o nada: devuelve los datos de todos los grupos, o null si falta alguno (y la escena sigue con la luz en vivo).
export async function loadBake(groups, texLoader, done) { // done(url): cada archivo que llega, para la barra de carga
  const skip = () => { groups.forEach((g) => ['.json', '.bin', '-lk.avif'].forEach((x) => done(`/bake/${g}${x}`))); return null; }; // sin horneado: la barra de carga no lo espera
  if (/[?&]nobake/.test(location.search) || !('DecompressionStream' in window)) return skip(); // ?nobake: para exportar y comparar; sin DecompressionStream no se abre el .bin
  try {
    return await Promise.all(groups.map(async (g) => {
      const got = (url) => (x) => { done(url); return x; };
      const [meta, bin, lk] = await Promise.all([
        fetch(`/bake/${g}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(got(`/bake/${g}.json`)),
        fetch(`/bake/${g}.bin`).then((r) => { if (!r.ok) throw new Error(r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then(got(`/bake/${g}.bin`)),
        texLoader.loadAsync(`/bake/${g}-lk.avif`).then(got(`/bake/${g}-lk.avif`)),
      ]);
      lk.channel = 1; lk.flipY = false; lk.colorSpace = THREE.SRGBColorSpace; lk.anisotropy = 4;
      const [A, B] = meta.offs, raw = new Uint8Array(bin), n16 = (B - A) / 2, u16 = new Uint16Array(bin, A, n16), lo = raw.slice(A, A + n16), hi = raw.slice(A + n16, B);
      for (let i = 0; i < n16; i++) u16[i] = ((lo[i] | (hi[i] << 8)) + (i >= 2 ? u16[i - 2] : 0)) & 0xffff; // deshace lo que hace encode.mjs para comprimir
      for (let i = B + 3; i < raw.length; i++) raw[i] = (raw[i] + raw[i - 3]) & 255;
      return { meta, bin, lk };
    }));
  } catch (e) { console.warn('luz horneada: sin mapas, luz en vivo', e); return skip(); }
}

// Parte los vértices de las esquinas en costura del atlas: cada una recibe una copia de su vértice con su propio uv1.
function split(geo, corners, uvs) {
  const idx = geo.index.array, n = geo.attributes.position.count, extra = new Map(), src = [];
  const newIdx = new (n + corners.length > 65535 ? Uint32Array : idx.constructor)(idx);
  corners.forEach((c, i) => { const k = `${idx[c]},${uvs[i * 2]},${uvs[i * 2 + 1]}`; if (!extra.has(k)) { extra.set(k, n + src.length); src.push(i); } newIdx[c] = extra.get(k); });
  for (const [name, a] of Object.entries(geo.attributes)) {
    const s = a.itemSize, raw = a.isInterleavedBufferAttribute ? (i, c) => a.data.array[i * a.data.stride + a.offset + c] : (i, c) => a.array[i * s + c]; // los modelos con meshopt traen atributos entrelazados
    const arr = new a.array.constructor((n + src.length) * s);
    for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) arr[i * s + c] = raw(i, c);
    src.forEach((i, j) => { const from = idx[corners[i]]; for (let c = 0; c < s; c++) arr[(n + j) * s + c] = raw(from, c); });
    geo.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
  }
  geo.setIndex(new THREE.BufferAttribute(newIdx, 1));
  return src.map((i) => [uvs[i * 2], uvs[i * 2 + 1]]);
}

// Lambert no tiene metal: el difuso de un material metálico es color·(1−metalness). Con mapa de metal (canal B), se multiplica el mapa de color píxel a píxel,
// dejando la mitad: en vivo el metal no sale negro porque refleja el entorno.
const diffuseMap = (old) => {
  if (!old.map || !old.metalnessMap || !old.metalness) return old.map;
  const img = old.map.image, w = img.width, h = img.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(old.metalnessMap.image, 0, 0, w, h); const m = g.getImageData(0, 0, w, h).data;
  g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, w, h);
  for (let i = 0; i < d.data.length; i += 4) { const f = (1 - 0.5 * old.metalness * m[i + 2] / 255) ** (1 / 2.2); d.data[i] *= f; d.data[i + 1] *= f; d.data[i + 2] *= f; } // el mapa está en sRGB
  g.putImageData(d, 0, 0); const t = old.map.clone(); t.image = c; t.needsUpdate = true; return t;
};

const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true; // luz por vértice: el mapa es 1 y manda el color

// Aplica los grupos cargados, todo o nada: si alguna malla horneada no tiene pareja en la escena, no toca ninguna. Devuelve cuántas se hornearon.
export function applyBake(scene, data) {
  scene.updateMatrixWorld(true);
  const byCount = new Map(), cache = new Map(); let total = 0; // nº de vértices → [[centro, datos, malla]]
  for (const d of data) for (const m of d.meta.meshes) { const [c, xyz] = m.k.split('|'); if (!byCount.has(c)) byCount.set(c, []); byCount.get(c).push([xyz.split(',').map(Number), d, m]); total++; }
  const find = (mesh) => {
    const list = byCount.get(String(mesh.geometry.attributes.position.count)), c = centerOf(mesh.geometry, mesh.matrixWorld);
    let best = null, bd = 20; for (const e of list) { const dd = Math.hypot(e[0][0] - c[0], e[0][1] - c[1], e[0][2] - c[2]); if (dd < bd) { bd = dd; best = e; } }
    if (best) list.splice(list.indexOf(best), 1); return best && [best[1], best[2]];
  };
  const lit = (old, d, perVertex) => { // un Lambert por (material, grupo, tipo): mismo color difuso (el metal no tiene: ×(1−metalness)), texturas y emisivo; la luz, del mapa
    const k = `${old.uuid}|${d.lk.uuid}|${perVertex}`;
    if (!cache.has(k)) {
      const p = { name: old.name, color: old.color.clone().multiplyScalar(old.metalnessMap ? 1 : 1 - 0.5 * (old.metalness || 0)), map: diffuseMap(old), side: old.side,
        vertexColors: perVertex || old.vertexColors, lightMap: perVertex ? white : d.lk, lightMapIntensity: perVertex ? Math.PI : d.meta.intensity,
        alphaMap: old.alphaMap, alphaTest: old.alphaTest, transparent: old.transparent, opacity: old.opacity }; // alphaTest: las hojas de la planta
      if (old.emissive) Object.assign(p, { emissive: old.emissive, emissiveMap: old.emissiveMap, emissiveIntensity: old.emissiveIntensity });
      const mat = new THREE.MeshLambertMaterial(p);
      mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('lightMapTexel.rgb * lightMapIntensity', 'lightMapTexel.rgb * lightMapTexel.rgb * lightMapIntensity')); }; // el mapa guarda la raíz de la luz
      mat.customProgramCacheKey = () => 'lk2';
      cache.set(k, mat);
    }
    return cache.get(k);
  };
  const skip = (m) => [].concat(m.material).some((x) => x.transparent || x.isShaderMaterial || x.isMeshBasicMaterial); // lo que export.mjs no hornea: si no, una caja de CD transparente (24 vértices, mismo centro) robaba la pareja de la opaca
  const hits = []; scene.traverse((m) => { if (m.isMesh && !m.userData.noBake && !skip(m) && byCount.has(String(m.geometry.attributes.position.count))) hits.push(m); });
  const pairs = hits.map((mesh) => [mesh, find(mesh)]).filter(([, h]) => h);
  if (pairs.length < total) { console.warn('luz horneada:', total - pairs.length, 'mallas sin pareja: luz en vivo'); return 0; }
  let n = 0;
  for (const [mesh, hit] of pairs) {
    const [d, m] = hit, [A, B] = d.meta.offs, geo = mesh.geometry.clone(), nv = geo.attributes.position.count;
    if (m.vtx !== undefined) {
      const b = new Uint8Array(d.bin, B + m.vtx, nv * 3), col = new Float32Array(nv * 3), old = geo.attributes.color;
      for (let i = 0; i < nv * 3; i++) col[i] = (b[i] / 255) ** 2 * d.meta.vscale * (old ? old.array[(i / 3 | 0) * old.itemSize + i % 3] : 1);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    } else {
      const u16 = new Uint16Array(d.bin, A, (B - A) / 2), uv = Array.from(u16.subarray(m.uv, m.uv + nv * 2));
      if (m.ex && geo.index) for (const [u, v] of split(geo, new Uint32Array(d.bin, m.ex[0] * 4, m.ex[1]), u16.subarray(m.uv + nv * 2, m.uv + nv * 2 + m.ex[1] * 2))) uv.push(u, v);
      geo.setAttribute('uv1', new THREE.BufferAttribute(Uint16Array.from(uv), 2, true));
    }
    mesh.geometry = geo;
    const pv = m.vtx !== undefined;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((x) => lit(x, d, pv)) : lit(mesh.material, d, pv);
    mesh.castShadow = mesh.receiveShadow = false; n++;
  }
  // Lo transparente (cajas de CD) no se hornea y ya no hay luces que lo alumbren: color propio, sin luz, claro y tenue: en vivo blanquea por los reflejos y deja leer los lomos de debajo.
  scene.traverse((m) => { const x = m.material; if (m.isMesh && x?.transparent && x.isMeshStandardMaterial && !x.isMeshPhysicalMaterial && !x.map) m.material = new THREE.MeshBasicMaterial({ color: x.color.clone().multiplyScalar(1.15), transparent: true, opacity: x.opacity * 0.35, depthWrite: x.depthWrite }); });
  return n;
}
