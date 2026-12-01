// Escritorio en HTML encima de la pantalla 3D cuando estás sentado: iconos, ventanas y barra de tareas.
// Mide W×H píxeles lógicos, los mismos que el canvas de la pantalla (que hace de fondo), y se escala para cubrir
// el rectángulo que ocupa la pantalla en la vista. Las ventanas se arrastran por la barra de título, se minimizan
// a la barra de tareas y la que pulsas pasa delante. Maximizar entra en la pantalla: el caso se lee a toda la
// ventana del navegador (en el móvil, abrir un icono va directo ahí). Abrir, mover o cerrar ventanas no toca el
// historial; leer un caso añade una entrada /proyectos/<slug> (que también existe como página) y el menú Inicio la suya en «/» (capas.js): Atrás los cierra.
// Sin la escena (sin WebGL o con movimiento reducido) no existe.
// Además de los proyectos, el escritorio tiene un juego propio, «Buscaminas» (una cuadrícula con minas ocultas), que abre en
// su ventana (en el móvil, a toda la ventana, con su entrada en «/»). El icono se dibuja aquí, no en room.js.
import { capa, marcar } from './capas.js';
const N = 9, M = 10; // tamaño del juego: cuadrícula N×N con M minas
const GAME = { name: 'Buscaminas', // el nombre sale solo de aquí
  slug: 'buscaminas', x: 248, y: 180, game: true }; // en la segunda columna, bajo Grupo Lual: los otros cuatro, en room.js
const ART = [ // el icono (56×56): se usa como SVG en el HTML y como Path2D en la pantalla pintada
  ['M6 0h44a6 6 0 0 1 6 6v44a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6V6a6 6 0 0 1 6-6z', '#1c47a8'],
  [[0, 1, 2, 3, 5, 6, 7, 8].map((k) => `M${5 + (k % 3) * 16} ${5 + (k / 3 | 0) * 16}h14v14h-14z`).join(''), '#3a78e0'],
  ['M21 21h14v14H21z', '#f4f1ea'], ['M28 23a5 5 0 1 0 .01 0z', '#c94a3a'],
];

// El juego: devuelve su elemento. Clic destapa, clic derecho o pulsación larga marca; flechas, Intro y F/espacio con teclado.
function makeGame() {
  const root = document.createElement('div');
  root.className = 'game';
  root.innerHTML = '<div class="g-top"><span class="g-left"></span><p class="g-msg" role="status"></p><button type="button" class="g-new">Otra vez</button></div><div class="g-grid" role="group"></div>';
  root.querySelector('.g-grid').setAttribute('aria-label', `${GAME.name}: cuadrícula de ${N} por ${N} con ${M} minas`);
  const grid = root.querySelector('.g-grid'), left = root.querySelector('.g-left'), msg = root.querySelector('.g-msg');
  const els = Array.from({ length: N * N }, (_, k) => { const e = document.createElement('div'); e.className = 'g-cell'; e.setAttribute('role', 'button'); e.dataset.k = k; return e; });
  grid.append(...els);
  let cells, placed, over, cur, flags;
  const near = (k) => { const r = k / N | 0, c = k % N, o = []; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if ((dr || dc) && rr >= 0 && rr < N && cc >= 0 && cc < N) o.push(rr * N + cc); } return o; };
  const draw = (k) => {
    const s = cells[k], e = els[k];
    const wrong = s.f && !s.m && over?.boom !== undefined; // al perder, la bandera que no tenía mina debajo se tacha
    e.className = 'g-cell' + (s.o || wrong ? ' open' : '') + (wrong ? ' wrong' : s.f ? ' flag' : '') + (s.o && s.m ? ' mine' : '') + (k === over?.boom ? ' boom' : '');
    e.dataset.n = s.o && !s.m ? s.n : 0; e.textContent = s.o && !s.m && s.n ? s.n : ''; e.tabIndex = k === cur ? 0 : -1;
    e.setAttribute('aria-label', `Fila ${(k / N | 0) + 1}, columna ${k % N + 1}: ${wrong ? 'bandera mal puesta' : s.f ? 'marcada' : !s.o ? 'tapada' : s.m ? 'mina' : s.n ? s.n + ' minas vecinas' : 'vacía'}`);
  };
  const render = () => { els.forEach((_, k) => draw(k)); left.textContent = `Minas: ${M - flags}`; };
  const reset = () => {
    cells = Array.from({ length: N * N }, () => ({ m: false, o: false, f: false, n: 0 }));
    placed = false; over = null; cur = 40; flags = 0; msg.textContent = ''; render();
  };
  const reveal = (k) => {
    if (over || cells[k].o || cells[k].f) return;
    if (!placed) { // las minas se reparten tras el primer clic, que nunca es mina
      placed = true;
      const free = els.map((_, j) => j).filter((j) => j !== k);
      for (let j = 0; j < M; j++) cells[free.splice(Math.random() * free.length | 0, 1)[0]].m = true;
      cells.forEach((s, j) => { s.n = near(j).filter((q) => cells[q].m).length; });
    }
    const stack = [k];
    while (stack.length) {
      const j = stack.pop(), s = cells[j];
      if (s.o || s.f) continue;
      s.o = true;
      if (s.m) { over = { boom: j }; break; }
      if (!s.n) stack.push(...near(j));
    }
    if (over) { cells.forEach((s) => { if (s.m && !s.f) s.o = true; }); msg.textContent = 'Pisaste una mina.'; }
    else if (cells.filter((s) => s.o).length === N * N - M) { over = { won: true }; cells.forEach((s) => { s.f = s.m; }); flags = M; msg.textContent = '¡Terreno despejado!'; }
    render();
  };
  const mark = (k) => { const s = cells[k]; if (over || s.o || (!s.f && flags >= M)) return; s.f = !s.f; flags += s.f ? 1 : -1; render(); };
  const go = (k, focus = true) => { cur = k; render(); if (focus) els[k].focus({ preventScroll: true }); };
  let touch = false, timer = 0, long = false;
  grid.addEventListener('pointerdown', (e) => {
    touch = e.pointerType !== 'mouse'; long = false; clearTimeout(timer);
    const k = e.target.dataset.k;
    if (touch && k !== undefined) timer = setTimeout(() => { long = true; go(+k); mark(+k); }, 450); // pulsación larga: marcar
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => grid.addEventListener(t, () => clearTimeout(timer)));
  grid.addEventListener('click', (e) => { const k = e.target.dataset.k; if (k === undefined || long) { long = false; return; } go(+k); reveal(+k); });
  grid.addEventListener('contextmenu', (e) => { e.preventDefault(); const k = e.target.dataset.k; if (k !== undefined && !touch) { go(+k); mark(+k); } });
  grid.addEventListener('focusin', (e) => { const k = e.target.dataset.k; if (k !== undefined && +k !== cur) { cur = +k; render(); } });
  grid.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key], r = cur / N | 0, c = cur % N;
    if (d) go(Math.min(N - 1, Math.max(0, r + d[0])) * N + Math.min(N - 1, Math.max(0, c + d[1])));
    else if (e.key === 'Enter') reveal(cur);
    else if (e.key === ' ' || e.key === 'f' || e.key === 'F') mark(cur);
    else return;
    e.preventDefault();
  });
  root.querySelector('.g-new').addEventListener('click', () => { reset(); els[cur].focus({ preventScroll: true }); });
  reset();
  return root;
}

export function createOS({ host, canvas, W, H, icons: projects, select, enter }) {
  const icons = [...projects, GAME];
  // El juego no está en la lista de proyectos de la página: room.js no lo pinta sentado, así que su resalte es del HTML (.sel).
  const pick = (i) => { select(i < projects.length ? i : null); buttons[projects.length].classList.toggle('sel', i === projects.length); };
  const el = document.createElement('div');
  el.className = 'os'; el.style.width = W + 'px'; el.style.height = H + 'px';
  el.append(canvas);
  const winsEl = document.createElement('div'), tasks = document.createElement('div');
  tasks.className = 'os-tasks';
  const wins = new Map(); // slug → { slug, i, el, task, x, y, w, h }
  let z = 1, version = 0, scale = 1, chosen = null, lab = 22; // lab: alto de los rótulos de los iconos (room.js lo sube en pantallas estrechas)
  const band = () => Math.max(30, lab + 6); // franja del rótulo (y la del resalte), desde y + 68
  const changed = () => { version++; };
  const narrow = () => W * scale < 700; // pantalla pequeña: el caso se abre directamente a toda la ventana

  const focus = (win) => {
    win.el.style.zIndex = ++z;
    wins.forEach((o) => o.task.classList.toggle('active', o === win && !win.el.classList.contains('min')));
    changed();
  };
  const close = (slug) => { const w = wins.get(slug); w.el.remove(); w.task.remove(); wins.delete(slug); changed(); };
  const minimize = (win, on) => { win.el.classList.toggle('min', on); if (on) win.task.classList.remove('active'); else focus(win); changed(); };

  /* ---------- lectura a toda la ventana: la cámara entra en la pantalla y el azul la cubre ---------- */
  const reader = document.createElement('div');
  reader.className = 'reader'; reader.setAttribute('role', 'dialog'); reader.setAttribute('aria-modal', 'true');
  reader.innerHTML = `<div class="case"><header class="case-bar"><span></span><button type="button" data-a="restore" aria-label="Volver al escritorio">❐</button><button type="button" class="x" data-a="close" aria-label="Cerrar">×</button></header><div class="case-body"></div></div>`;
  document.body.append(reader);
  const behind = (on) => document.querySelectorAll('body > .skip, body > .home, body > #work').forEach((e) => { e.inert = on; }); // leyendo, lo de detrás no recibe foco ni toques
  let reading = null; // índice del icono que se lee
  const openReader = (i, push = true) => {
    const ic = icons[i]; reading = i;
    reader.querySelector('.case-bar span').textContent = ic.name;
    reader.setAttribute('aria-label', ic.name);
    reader.querySelector('.case-body').replaceChildren(ic.game ? makeGame() : document.getElementById(`caso-${ic.slug}`).content.cloneNode(true));
    reader.scrollTop = 0; reader.classList.add('on'); enter(true); behind(true);
    // Una sola entrada para la lectura, sea un caso o el juego (que no es una página: su entrada se queda en «/», con su nombre en el estado).
    // Abrir otra lectura sin cerrar la primera sustituye la entrada en vez de apilar otra.
    if (push) marcar('leer', true, { leer: ic.slug }, ic.game ? undefined : `/proyectos/${ic.slug}`); // capas.js: abrir otra la sustituye
    reader.querySelector('[data-a="restore"]').focus({ preventScroll: true });
  };
  const closeReader = (closeWin, fromPop) => {
    if (reading === null) return;
    const slug = icons[reading].slug; reading = null;
    reader.classList.remove('on'); enter(false); behind(false);
    if (!fromPop) marcar('leer', false); // quita la entrada de la lectura: la dirección vuelve a «/»
    const win = wins.get(slug);
    if (win && closeWin) close(slug);
    else if (win) win.el.querySelector('[data-a="max"], [data-a="close"]').focus({ preventScroll: true }); // la del juego no tiene maximizar
  };
  // «Siguiente caso» (Ayudas.astro) dentro del escritorio: no navega, abre el otro caso encima de la portada (leyendo, sustituye la entrada de la lectura).
  const next = (fn) => (e) => {
    const slug = e.target.closest('a[data-sig]')?.dataset.sig;
    if (!slug || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); fn(icons.findIndex((ic) => ic.slug === slug));
  };
  reader.querySelector('.case-body').addEventListener('click', next((i) => openReader(i)));
  winsEl.addEventListener('click', next((i) => open(i)));
  reader.querySelector('.case-bar').addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (a) closeReader(a === 'close');
  });

  const open = (i, touch = false) => {
    if (touch || narrow() || reading !== null) { openReader(i); return; } // con el dedo o el lápiz no hay ventanas que arrastrar: se lee a toda la ventana // leyendo, la cámara está dentro de la pantalla (escala grande): otro icono cambia lo que se lee, sin ventana escondida detrás
    const ic = icons[i], had = wins.get(ic.slug);
    if (had) { minimize(had, false); return; }
    const n = wins.size, win = { slug: ic.slug, i, x: 230, y: 16 + n * 30, w: 775, h: 490 }; // 775 × 490: el texto del caso, a unos 14 px en pantalla a 1280 × 800 (con .64 y 620 × 430 se quedaba en 11,5); escalonadas solo en alto (a lo ancho no queda sitio), caben 4 sobre la barra de tareas (653 − 52); arriba del todo, para que no asome el resalte del icono de detrás // el juego, a la medida de su contenido (abajo)
    win.el = document.createElement('section');
    win.el.className = 'os-win'; win.el.setAttribute('aria-label', ic.name);
    win.el.innerHTML = `<header class="os-bar"><span>${ic.name}</span><button type="button" data-a="min" aria-label="Minimizar">–</button>${ic.game ? '' : '<button type="button" data-a="max" aria-label="Maximizar: leer a toda pantalla">□</button>'}<button type="button" data-a="close" aria-label="Cerrar">×</button></header><div class="os-body"></div>`;
    win.el.querySelector('.os-body').append(ic.game ? makeGame() : document.getElementById(`caso-${ic.slug}`).content.cloneNode(true));
    const place = () => Object.assign(win.el.style, { left: win.x + 'px', top: win.y + 'px' }, ic.game ? {} : { width: win.w + 'px', height: win.h + 'px' });
    win.task = document.createElement('button'); win.task.type = 'button'; win.task.textContent = ic.name;
    win.task.addEventListener('click', () => minimize(win, !win.el.classList.contains('min') && win.task.classList.contains('active')));
    win.el.addEventListener('pointerdown', () => focus(win));
    win.el.querySelector('.os-bar').addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'close') close(ic.slug);
      else if (a === 'min') minimize(win, true);
      else if (a === 'max') openReader(i);
    });
    win.el.querySelector('.os-bar').addEventListener('dblclick', (e) => { if (!e.target.closest('button') && !ic.game) openReader(i); });
    // arrastrar por la barra de título (en píxeles del escritorio: el movimiento del ratón se divide por la escala)
    const bar = win.el.querySelector('.os-bar');
    bar.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const x0 = e.clientX, y0 = e.clientY, l0 = win.x, t0 = win.y;
      bar.setPointerCapture(e.pointerId);
      const move = (m) => {
        win.x = Math.min(W - 80, Math.max(80 - win.w, l0 + (m.clientX - x0) / scale));
        win.y = Math.min(H - 52 - 34, Math.max(0, t0 + (m.clientY - y0) / scale));
        place(); changed();
      };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('lostpointercapture', () => bar.removeEventListener('pointermove', move), { once: true }); // llega tras pointerup y también si el sistema corta el gesto
    });
    winsEl.append(win.el); tasks.append(win.task);
    if (ic.game) { win.w = win.el.offsetWidth; win.h = win.el.offsetHeight; } // con un tamaño fijo, el tablero se cortaba por un lado
    win.x = Math.min(win.x, W - win.w); win.y = Math.min(win.y, H - 52 - win.h); place(); // entera dentro de la pantalla, sobre la barra de tareas
    wins.set(ic.slug, win); focus(win);
    win.el.querySelector(ic.game ? '.g-cell[tabindex="0"]' : '[data-a="close"]').focus({ preventScroll: true });
  };

  // Atrás cierra la lectura; Adelante la reabre. De pie no hay escritorio que mostrar: la entrada de caso se queda en «/».
  addEventListener('popstate', () => {
    const slug = location.pathname.match(/^\/proyectos\/([^/]+)/)?.[1] || history.state?.leer, i = icons.findIndex((ic) => ic.slug === slug);
    if (i < 0) { closeReader(false, true); return; }
    if (!el.classList.contains('on')) { history.replaceState({ capas: history.state?.capas?.filter((n) => n !== 'leer') }, '', '/'); return; }
    if (reading !== i) openReader(i, false);
  });

  // iconos: un clic selecciona, doble clic (o Intro, o un toque) abre
  const buttons = icons.map((ic, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'os-icon'; b.style.left = ic.x + 'px'; b.style.top = ic.y - 26 + 'px'; // 192×150, como en room.js
    b.setAttribute('aria-label', `Abrir ${ic.name}`);
    if (ic.game) { b.classList.add('os-game'); b.innerHTML = `<svg viewBox="0 0 56 56" aria-hidden="true">${ART.map(([d, c]) => `<path d="${d}" fill="${c}"/>`).join('')}</svg><span>${ic.name}</span>`; }
    let ptype = ''; // tipo de puntero del gesto: el toque abre en el click, cuando ya ha terminado (si no, el click caía en la casilla del juego que se abre debajo)
    b.addEventListener('pointerdown', (e) => { ptype = e.pointerType; });
    b.addEventListener('pointercancel', () => { ptype = ''; }); // el dedo se fue a desplazar: no hay click que lo consuma
    b.addEventListener('click', () => { const t = ptype; ptype = ''; chosen = i; pick(i); if (t === 'touch' || t === 'pen') open(i, true); });
    b.addEventListener('dblclick', () => open(i));
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); open(i); } });
    b.addEventListener('pointerenter', () => pick(i));
    b.addEventListener('pointerleave', () => pick(chosen));
    return b;
  });
  canvas.addEventListener('pointerdown', () => { chosen = null; pick(null); }); // clic en el fondo: nada seleccionado

  /* ---------- menú Inicio: los proyectos, el juego, créditos, versión ligera y levantarse ---------- */
  // En el escritorio sale dentro de la pantalla, sobre «Inicio». Si la pantalla es pequeña (móvil), ocho filas de 44 px no caben en
  // ella y el menú es una ficha que sube desde abajo, a la escala de la vista. Abrirlo no toca el historial.
  const start = document.createElement('button'), menu = document.createElement('div');
  start.type = 'button'; start.className = 'os-start'; start.setAttribute('aria-label', 'Inicio'); // el rótulo lo pinta room.js en el canvas
  start.setAttribute('aria-haspopup', 'menu'); start.setAttribute('aria-expanded', 'false'); start.setAttribute('aria-controls', 'os-menu');
  const svg = (d) => `<svg viewBox="0 0 26 26" aria-hidden="true">${d}</svg>`;
  const art = (ic) => { // el mismo icono que en el escritorio
    if (ic.game) return `<svg viewBox="0 0 56 56" aria-hidden="true">${ART.map(([d, c]) => `<path d="${d}" fill="${c}"/>`).join('')}</svg>`;
    const c = document.createElement('canvas'); c.width = c.height = 56; ic.draw(c.getContext('2d'), 0, 0);
    return `<img src="${c.toDataURL()}" alt="">`;
  };
  const item = (i, label, a) => `<button type="button" role="menuitem" tabindex="-1" data-m="${a}">${i}<span>${label}</span></button>`;
  menu.className = 'os-menu'; menu.id = 'os-menu';
  menu.innerHTML = `<div class="m-box"><p class="m-head" aria-hidden="true">Portfolio<button type="button" class="m-x" tabindex="-1">Cerrar</button></p><div class="m-list" role="menu" aria-label="Inicio">`
    + `<div class="m-l" role="none">${projects.map((ic, i) => item(art(ic), ic.name, i)).join('')}<div class="m-sep" role="separator"></div>${item(art(GAME), GAME.name, projects.length)}</div>`
    + `<div class="m-r" role="none">${item(svg('<path d="M3 3h20v20H3z" fill="#f3d36b"/><path d="M3 3h20v5H3z" fill="#e0b440"/><path d="M7 12h12M7 16h12M7 20h8" stroke="#8a6d1f" stroke-width="1.6"/>'), 'Créditos', 'notes')}`
    + `<a role="menuitem" tabindex="-1" href="/?ligera=1">${svg('<path d="M5 2h12l5 5v17H5z" fill="#fff" stroke="#7d8aa3"/><path d="M9 11h9M9 15h9M9 19h6" stroke="#7d8aa3" stroke-width="1.6"/>')}<span>Versión ligera</span></a></div>`
    + `<div class="m-foot" role="none">${item(svg('<rect x="1" y="1" width="24" height="24" rx="5" fill="#c94a3a"/><path d="M13 6v7M9 8.6a6 6 0 1 0 8 0" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>'), 'Levantarse', 'stand')}</div></div></div>`;
  const list = menu.querySelector('.m-list'), entries = [...list.querySelectorAll('[role="menuitem"]')], game = entries[projects.length];
  const coarse = matchMedia('(pointer: coarse)');
  let menuOn = false, sheet = false, swallow = false;
  const closeMenu = (back) => {
    if (!menuOn) return;
    menuOn = false; marcar('menu', false); menu.classList.remove('on'); start.setAttribute('aria-expanded', 'false'); changed();
    if (back) start.focus({ preventScroll: true });
  };
  const openMenu = () => {
    sheet = narrow() || (coarse.matches && 52 * scale < 44); // filas de 52 px del escritorio: con el dedo, menos de 44 en la vista no vale
    (sheet ? document.body : el).append(menu); menu.classList.toggle('sheet', sheet);
    menu.querySelector(sheet ? '.m-r' : '.m-l')[sheet ? 'prepend' : 'append'](game); entries.splice(0, entries.length, ...list.querySelectorAll('[role="menuitem"]')); // en la ficha, el juego encabeza la segunda columna: 4 y 4
    menuOn = true; marcar('menu', true); void menu.offsetWidth; menu.classList.add('on'); start.setAttribute('aria-expanded', 'true'); changed();
    entries[0].focus({ preventScroll: true });
  };
  start.addEventListener('click', () => (menuOn ? closeMenu(true) : openMenu()));
  list.addEventListener('keydown', (e) => {
    const k = entries.indexOf(document.activeElement), n = { ArrowDown: k + 1, ArrowUp: k - 1, Home: 0, End: entries.length - 1 }[e.key];
    if (n !== undefined) { e.preventDefault(); entries[(n + entries.length) % entries.length].focus({ preventScroll: true }); }
    else if (e.key === 'Tab') closeMenu(false);
  });
  list.addEventListener('click', (e) => {
    const a = e.target.closest('[role="menuitem"]')?.dataset.m;
    if (a === undefined) return; // «Versión ligera» es un enlace: navega
    const touch = sheet; closeMenu(true);
    if (a === 'notes') dispatchEvent(new CustomEvent('computer-notes'));
    else if (a === 'stand') dispatchEvent(new CustomEvent('computer-stand'));
    else open(+a, touch);
  });
  menu.addEventListener('click', (e) => { if (e.target === menu || e.target.closest('.m-x')) closeMenu(true); }); // la ficha: el velo de arriba o «Cerrar»
  // Un clic fuera solo cierra el menú: ese clic no llega a lo de debajo (no te levanta ni abre un icono).
  addEventListener('pointerdown', (e) => { swallow = menuOn && !menu.contains(e.target) && !start.contains(e.target); if (swallow) closeMenu(false); }, true);
  addEventListener('click', (e) => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
  ['pointerup', 'pointercancel'].forEach((t) => addEventListener(t, () => setTimeout(() => { swallow = false; }), true)); // sin click detrás (botón derecho, desplazamiento): no se traga el siguiente Intro
  capa('menu', (on) => (on ? openMenu() : closeMenu(false))); // Atrás lo cierra sin levantarse; Adelante lo reabre (capas.js)

  el.append(...buttons, winsEl, tasks, start, menu);
  host.append(el);

  return {
    get version() { return version; },
    get on() { return el.classList.contains('on'); },
    get reading() { return reading !== null; },
    get menu() { return menuOn; },
    closeReader, closeMenu,
    show(on) {
      if (!on) closeMenu(false);
      el.classList.toggle('on', on);
      if (on) buttons[0].focus({ preventScroll: true }); else if (el.contains(document.activeElement)) document.activeElement.blur();
    },
    // rectángulo de la pantalla en píxeles CSS de la vista
    place(x, y, w) { scale = w / W; el.style.transform = `translate(${x}px, ${y}px) scale(${scale})`; },
    // Las ventanas pintadas en el canvas de la pantalla, para que sigan ahí al levantarse.
    // Rótulos de los iconos: a `px` píxeles del escritorio, con contorno oscuro para que se lean también sobre las nubes; los largos se estrechan para caber en el icono.
    label(px) { lab = px; el.style.setProperty('--lab', px + 'px'); el.style.setProperty('--band', band() + 'px'); changed(); },
    get band() { return band(); },
    get lab() { return lab; },
    drawLabel(g, name, x, y) {
      g.save(); g.textAlign = 'center'; g.fontStretch = 'condensed'; g.font = `600 ${lab}px Archivo, sans-serif`; g.lineJoin = 'round';
      const base = y + 68 + band() / 2 + lab * 0.35;
      g.lineWidth = Math.max(3, lab * 0.16); g.strokeStyle = 'rgba(12,28,64,.7)'; g.strokeText(name, x + 96, base, 184);
      g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 4; g.fillText(name, x + 96, base, 184); g.restore();
    },
    paint(g) {
      g.save(); g.translate(GAME.x + 68, GAME.y); ART.forEach(([d, c]) => { g.fillStyle = c; g.fill(new Path2D(d)); }); g.restore(); // el icono del juego (el HTML solo existe sentado)
      this.drawLabel(g, GAME.name, GAME.x, GAME.y);
      [...wins.values()].filter((o) => !o.el.classList.contains('min')).sort((a, b) => a.el.style.zIndex - b.el.style.zIndex).forEach((o) => {
        const name = o.el.getAttribute('aria-label');
        g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(o.x + 6, o.y + 8, o.w, o.h);
        g.fillStyle = '#f4f1ea'; g.fillRect(o.x, o.y, o.w, o.h);
        const tb = g.createLinearGradient(0, o.y, 0, o.y + 34); tb.addColorStop(0, '#3a78e0'); tb.addColorStop(1, '#1c47a8');
        g.fillStyle = tb; g.fillRect(o.x, o.y, o.w, 34);
        g.fillStyle = '#fff'; g.font = '700 17px Archivo, sans-serif'; g.textAlign = 'left'; g.fillText(name, o.x + 12, o.y + 23);
        g.fillStyle = '#1b1b1b'; g.font = '800 28px Archivo, sans-serif'; g.fillText(name, o.x + 22, o.y + 80);
        g.fillStyle = '#c9c4b8'; for (let l = 0; l < 3; l++) g.fillRect(o.x + 22, o.y + 104 + l * 24, Math.min(o.w - 44, 420 - l * 90), 10);
      });
    },
    paintTasks(g) {
      let x = 160;
      wins.forEach((o) => {
        g.fillStyle = o.task.classList.contains('active') ? 'rgba(0,0,0,.25)' : 'rgba(255,255,255,.18)'; g.fillRect(x, H - 46, 196, 40);
        g.fillStyle = '#fff'; g.font = '600 15px Archivo, sans-serif'; g.textAlign = 'left'; g.fillText(o.el.getAttribute('aria-label'), x + 10, H - 20);
        x += 202;
      });
    },
  };
}
