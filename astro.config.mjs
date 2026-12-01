// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  // CSS dentro del HTML: sin hojas que bloqueen el pintado ni compitan con la fuente precargada (LCP en móvil lento).
  build: { inlineStylesheets: 'always' },
});
