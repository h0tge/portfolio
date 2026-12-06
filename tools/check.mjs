#!/usr/bin/env node
// Executable repository checks (a11y, CSS isolation, assets, budgets, and content hygiene).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const errors = [];
const warnings = [];

function fail(rule, file, detail) {
  errors.push(`[${rule}] ${file}: ${detail}`);
}

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, exts, out);
    else if (exts.some((e) => entry.name.endsWith(e))) out.push(full);
  }
  return out;
}

function rel(p) {
  return path.relative(ROOT, p);
}

function stripCommentsAndFrontmatter(text, isAstro) {
  let body = text;
  if (isAstro && body.startsWith('---')) {
    const end = body.indexOf('\n---', 3);
    if (end !== -1) body = body.slice(end + 4);
  }
  body = body.replace(/<style[\s\S]*?<\/style>/gi, '');
  body = body.replace(/<script[\s\S]*?<\/script>/gi, '');
  body = body.replace(/<!--[\s\S]*?-->/g, '');
  return body;
}

// 1. No leaked internal/private strings in visible markup (CLAUDE.md, tasks/lessons.md #25, DESIGN.md)
const FORBIDDEN_VISIBLE = [
  { re: /según\s+vault/i, label: 'internal vault reference' },
  { re: /\bv-obsidian\b|\bObsidian\b/i, label: 'Obsidian reference' },
  { re: /Pendiente de contenido/i, label: 'unfinished placeholder copy' },
  { re: /Azure DevOps|dev\.azure\.com|onmicrosoft\.com|CodebitSystems/i, label: 'internal Codebit/Azure reference' },
  { re: /\b[A-HJNP-SUVW]\d{7}[0-9A-J]\b/, label: 'Spanish CIF' },
  { re: /\b(Microsoft|Windows)\b/, label: 'Microsoft/Windows trademark in visible UI' },
];

for (const file of walk(path.join(ROOT, 'src'), ['.astro', '.js', '.ts', '.css'])) {
  const raw = fs.readFileSync(file, 'utf8');
  if (file.endsWith('.astro')) {
    const visible = stripCommentsAndFrontmatter(raw, true);
    for (const { re, label } of FORBIDDEN_VISIBLE) {
      if (re.test(visible)) fail('no-leaks', rel(file), `visible markup matches ${label} (${re})`);
    }
  }
}

// 2. No bare `.gl` selector in case-study CSS (tasks/lessons.md #51: <html class="gl"> marks WebGL globally)
for (const file of walk(path.join(ROOT, 'src/components/casos'), ['.astro', '.css'])) {
  const raw = fs.readFileSync(file, 'utf8');
  const styleMatches = file.endsWith('.css') ? [raw] : [...raw.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
  for (const css of styleMatches) {
    const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
    // Match `.gl` followed by space, comma, colon, or `{` NOT preceded by `.mg` or `-` or word char
    const bareGl = /(^|[\s,({])\.gl(?=[\s,:{])/gm;
    if (bareGl.test(noComments)) {
      fail('css-isolation', rel(file), 'bare `.gl` selector leaks onto `<html class="gl">`; scope as `.mg.gl` or rename class');
    }
  }
}

// 3. projects.js schema + every slug wired in [slug].astro
const projectsPath = path.join(ROOT, 'src/data/projects.js');
if (fs.existsSync(projectsPath)) {
  const mod = await import(`file://${projectsPath}?t=${Date.now()}`);
  const projects = mod.projects;
  if (!Array.isArray(projects) || projects.length === 0) {
    fail('projects-schema', 'src/data/projects.js', 'projects must be a non-empty array');
  } else {
    const seen = new Set();
    const casoComponent = fs.readFileSync(path.join(ROOT, 'src/components/Caso.astro'), 'utf8');
    for (const p of projects) {
      for (const k of ['slug', 'when', 'name', 'what']) {
        if (typeof p[k] !== 'string' || !p[k].trim()) {
          fail('projects-schema', 'src/data/projects.js', `missing or empty "${k}" on ${JSON.stringify(p)}`);
        }
      }
      if (seen.has(p.slug)) fail('projects-schema', 'src/data/projects.js', `duplicate slug "${p.slug}"`);
      seen.add(p.slug);
      const slugRe = new RegExp(`(['"]${p.slug}['"]|\\b${p.slug}\\s*:)`);
      if (!slugRe.test(casoComponent)) {
        fail('projects-routing', 'src/components/Caso.astro', `slug "${p.slug}" is not mapped to a case-study component`);
      }
    }
  }
}

// 4. Referenced static assets in public/ exist
const ASSET_RE = /['"`](\/(?:img|fonts|models|bake|tex)\/[^'"`\s$?{}]+)['"`]/g;
for (const file of walk(path.join(ROOT, 'src'), ['.astro', '.js', '.ts', '.css'])) {
  const raw = fs.readFileSync(file, 'utf8');
  for (const m of raw.matchAll(ASSET_RE)) {
    const asset = m[1];
    if (asset.endsWith('/')) continue; // directory prefix like '/img/casos/foo/'
    const full = path.join(ROOT, 'public', asset.slice(1));
    if (!fs.existsSync(full)) fail('asset-exists', rel(file), `missing public asset ${asset}`);
  }
}

// 5. Scene budgets & single-clock rule (CLAUDE.md #4, verify/SKILL.md)
const roomPath = path.join(ROOT, 'src/scene/room.js');
if (fs.existsSync(roomPath)) {
  const room = fs.readFileSync(roomPath, 'utf8');
  const rafs = room.match(/\brequestAnimationFrame\s*\(/g) || [];
  if (rafs.length > 1) {
    fail('scene-clock', 'src/scene/room.js', `found ${rafs.length} requestAnimationFrame calls; use GSAP ticker as single clock`);
  }
  if (!/Math\.min\s*\([^)]*devicePixelRatio[^)]*,\s*2\b/.test(room)) {
    fail('scene-dpr', 'src/scene/room.js', 'devicePixelRatio must be capped at <= 2');
  }
}

// 6. Mobile-native & accessibility checks on Astro pages
for (const file of walk(path.join(ROOT, 'src/pages'), ['.astro'])) {
  const raw = fs.readFileSync(file, 'utf8');
  if (!/<html[^>]*\blang=["']es["']/.test(raw)) fail('a11y-lang', rel(file), 'missing lang="es" on <html>');
  const vp = raw.match(/<meta[^>]*name=["']viewport["'][^>]*>/i);
  if (!vp) fail('mobile-viewport', rel(file), 'missing <meta name="viewport">');
  else if (/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?\b/i.test(vp[0])) {
    fail('mobile-viewport', rel(file), 'viewport disables pinch zoom');
  }
  if (!/<title>/.test(raw)) fail('seo-title', rel(file), 'missing <title>');
}

// 7. Reduced motion support present in base styles or index
const allCss = walk(path.join(ROOT, 'src'), ['.astro', '.css']).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
if (!allCss.includes('prefers-reduced-motion')) {
  fail('a11y-motion', 'src/', 'missing prefers-reduced-motion media query');
}

// 8. Checks added from recurring ablation failure modes (instead of new prose):
// 8a. WCAG AA contrast >= 4.5:1 on 404.astro `.m-task b` green background against #ffffff
function hexContrastWhite(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (h.length !== 6) return 0;
  const n = parseInt(h, 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  return (1.05) / (l + 0.05);
}
const page404Path = path.join(ROOT, 'src/pages/404.astro');
if (fs.existsSync(page404Path)) {
  const p404 = fs.readFileSync(page404Path, 'utf8');
  const mTask = p404.match(/\.m-task\s+b\s*\{[^}]*\}/);
  if (mTask) {
    const bgHex = mTask[0].match(/background\s*:\s*(#[0-9a-fA-F]{3,6})/);
    if (bgHex && hexContrastWhite(bgHex[1]) < 4.5) {
      fail('a11y-contrast', 'src/pages/404.astro', `.m-task b background ${bgHex[1]} has contrast ${hexContrastWhite(bgHex[1]).toFixed(2)}:1 < 4.5:1 against #fff`);
    }
  }
}

// 8b. Light-mode list underline must stay scoped to `html:not(.escena)` (prevents 3D mode leak seen in ablation)
const indexPath = path.join(ROOT, 'src/pages/index.astro');
if (fs.existsSync(indexPath)) {
  const idx = fs.readFileSync(indexPath, 'utf8');
  if (/^\s*\.list\s+\.t\s*\{[^}]*background-size/m.test(idx)) {
    fail('light-mode-scope', 'src/pages/index.astro', 'light-mode underline on `.list .t` must be scoped under `html:not(.escena)`');
  }
}

// 8c. Skip link (`.skip`) must clear `.tl` («Portfolio» at `top: var(--gutter)`) on focus
const baseCssPath = path.join(ROOT, 'src/styles/base.css');
if (fs.existsSync(baseCssPath)) {
  const baseCss = fs.readFileSync(baseCssPath, 'utf8');
  const skipRule = baseCss.match(/\.skip\s*\{[^}]*\}/);
  if (skipRule && /\btop\s*:\s*\d+px\b/.test(skipRule[0])) {
    fail('a11y-skip-overlap', 'src/styles/base.css', '`.skip` uses a fixed pixel `top` that overlaps `.tl` («Portfolio»); offset below `--gutter`');
  }
}

// 9. Built output checks (when dist/ exists): scene JS gzip <= 315 KB, 1 <h1> per HTML page
const distDir = path.join(ROOT, 'dist');
if (fs.existsSync(distDir)) {
  const astroDir = path.join(distDir, '_astro');
  if (fs.existsSync(astroDir)) {
    for (const f of fs.readdirSync(astroDir)) {
      if (/^room\..*\.js$/.test(f)) {
        const gz = zlib.gzipSync(fs.readFileSync(path.join(astroDir, f))).length;
        const kb = gz / 1024;
        if (kb > 315) fail('scene-budget', `dist/_astro/${f}`, `gzip size ${kb.toFixed(1)} KB exceeds 315 KB limit`);
      }
    }
  }
  for (const htmlFile of walk(distDir, ['.html'])) {
    const html = fs.readFileSync(htmlFile, 'utf8');
    const h1Count = (html.match(/<h1\b/gi) || []).length;
    if (h1Count !== 1) fail('a11y-h1', rel(htmlFile), `expected exactly 1 <h1>, found ${h1Count}`);
  }
} else {
  warnings.push('dist/ not found; skipped bundle size and built HTML checks (run npm run build first)');
}

if (warnings.length) {
  for (const w of warnings) console.warn(`WARN: ${w}`);
}
if (errors.length) {
  console.error(`FAIL (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('OK: all executable repo checks passed.');
