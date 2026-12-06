// Helpers compartidos para imágenes responsivas de los casos de estudio.
export const makeImg = (base, page) => {
  const lazy = (s) => ({ loading: 'lazy', decoding: 'async', sizes: `auto, ${s}` });
  const xl = (n, height = 768) => ({ srcset: `${base}${n}.webp 1216w, ${base}${n}-xl.webp 2400w`, src: `${base}${n}.webp`, width: 1216, height });
  const hero = page ? { fetchpriority: 'high', decoding: 'async', sizes: '(min-width: 900px) 62vw, 80vw' } : lazy('(min-width: 900px) 62vw, 80vw');
  return { xl, lazy, hero };
};
