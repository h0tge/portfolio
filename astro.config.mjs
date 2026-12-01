// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  site: 'https://portfolio-jorge-wq9.pages.dev',
  integrations: [sitemap()],
  // CSS dentro del HTML: sin hojas que bloqueen el pintado ni compitan con la fuente precargada (LCP en móvil lento).
  build: { inlineStylesheets: 'always' },
});
