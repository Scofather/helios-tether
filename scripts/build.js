import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULE_ORDER = [
  'src/math.js',
  'src/chassis.js',
  'src/reactor.js',
  'src/enemies.js',
  'src/upgrades.js',
  'src/director.js',
  'src/storage.js',
  'src/game.js',
  'src/audio.js',
  'src/renderer.js',
  'src/gamepad.js',
  'src/session.js',
  'src/main.js',
];

// Normalise line endings so every OS builds a byte-identical dist/index.html.
const readText = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

function stripModuleSyntax(source) {
  // Remove multi-line or single-line ES imports from local './...' files
  let out = source.replace(/^\s*import\s+[\s\S]*?from\s+['"]\.\/[^'"]+['"];?\s*$/gm, '');
  // Convert `export function/const/let/class` to local declarations inside bundle IIFE
  out = out.replace(/^\s*export\s+(function|const|let|class)\s+/gm, '$1 ');
  return out.trim();
}

export function buildSingleFileGame(rootDir = process.cwd()) {
  const htmlPath = path.resolve(rootDir, 'index.html');
  const cssPath = path.resolve(rootDir, 'styles.css');
  const distDir = path.resolve(rootDir, 'dist');
  const outPath = path.join(distDir, 'index.html');

  let html = readText(htmlPath);
  const css = readText(cssPath);

  const bundledJs = [
    '(function () {',
    '"use strict";',
    ...MODULE_ORDER.map((rel) => {
      const full = path.resolve(rootDir, rel);
      const code = readText(full);
      return `// --- ${rel} ---\n${stripModuleSyntax(code)}`;
    }),
    '})();',
  ].join('\n\n');

  // Remove local-only Mable debug script tag (just as Mable upload stripping does)
  html = html.replace(/\s*<script\s+data-mable-local-debug[^>]*><\/script>/i, '');
  // Inline stylesheet
  html = html.replace(
    /<link\s+rel="stylesheet"\s+href="styles\.css"\s*\/?>/i,
    () => `<style>\n${css}\n</style>`
  );
  // Inline bundled JS (use replacer function so `$` in JS strings is never interpreted)
  const safeJs = bundledJs.replace(/<\/script/gi, '<\\/script');
  html = html.replace(
    /<script\s+type="module"\s+src="src\/main\.js"><\/script>/i,
    () => `<script>\n${safeJs}\n</script>`
  );

  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
  return outPath;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const out = buildSingleFileGame();
  const sizeKb = (fs.statSync(out).size / 1024).toFixed(1);
  console.log(`Built ${out} (${sizeKb} KiB)`);
}
