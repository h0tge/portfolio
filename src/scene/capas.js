// Lo que se abre sobre la portada (la hoja de «Proyectos», sentarse, mirar fuera, la agenda, los créditos, el menú Inicio y la lectura)
// tiene una entrada en el historial con la misma dirección (la lectura de un caso, la suya): Atrás cierra lo de arriba y Adelante lo reabre.
// Cada entrada lleva la pila de capas abiertas (history.state.capas). Lo que se abre y se cierra en un mismo gesto (abrir una cosa cierra otra)
// se junta y se aplica de una vez al acabar: si no, el back() asíncrono del cierre se comería la entrada que se acaba de crear.
const fns = {}, drop = new Set(), add = [];
let applying = false, moving = false, queued = false, pending = null;
const home = location.href;
const now = () => history.state?.capas || [];

// La capa se registra con la función que la abre o la cierra sin tocar el historial (la llaman Atrás y Adelante).
export const capa = (name, fn) => { fns[name] = fn; };

// La interfaz abrió o cerró una capa. extra: datos de su entrada; url: su dirección (si no, la de la portada).
export const marcar = (name, on, extra, url) => {
  if (applying) return;
  const i = add.findIndex((a) => a.name === name);
  if (i >= 0) add.splice(i, 1);
  if (on) { if (now().includes(name)) drop.add(name); add.push({ name, extra, url }); } // ya abierta (otra lectura): sustituye su entrada
  else if (i < 0) drop.add(name);
  if (!queued) { queued = true; queueMicrotask(flush); }
};

const write = (want, from, first) => want.slice(from).forEach((w, k) => history[k || !first ? 'pushState' : 'replaceState']({ capas: want.slice(0, from + k + 1).map((x) => x.name), ...w.item?.extra }, '', w.item?.url || home));
function flush() {
  queued = false;
  if (moving) return; // se aplica al llegar el popstate del recorrido en curso
  const cur = now(), want = cur.filter((n) => !drop.has(n)).map((name) => ({ name })).concat(add.map((item) => ({ name: item.name, item })));
  drop.clear(); add.length = 0;
  let p = 0; while (p < cur.length && p < want.length && !want[p].item && want[p].name === cur[p]) p++;
  const back = cur.length - p;
  if (!back) write(want, p, false);
  else if (want.length === p) { moving = true; history.go(-back); }
  else if (back === 1) write(want, p, true); // la de arriba se sustituye: un solo paso, sin recorrido
  else { moving = true; pending = () => write(want, p, true); history.go(1 - back); }
}

addEventListener('popstate', () => {
  if (moving) { moving = false; const f = pending; pending = null; f?.(); flush(); return; }
  const want = now(); applying = true;
  try { for (const n in fns) if (!want.includes(n)) fns[n](false); for (const n of want) fns[n]?.(true); } finally { applying = false; }
});

// Sin bfcache, la portada vuelve a cargarse con la entrada que tenía: solo la hoja se puede reabrir (index.astro); lo demás se quita de la entrada.
if (now().some((n) => n !== 'work')) history.replaceState(now().includes('work') ? { capas: ['work'] } : null, '');
