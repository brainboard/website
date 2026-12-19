// Builds ./dist from the wget mirror in this folder, fixing what breaks off Cloudflare/Webflow.
// The mirror files are never modified.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SKIP = new Set(['dist', 'roadmap', 'scripts', 'node_modules', '.git', '.vercel', 'vercel.json', 'package.json', '.gitignore', 'README.md']);

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
for (const name of fs.readdirSync(ROOT)) {
  if (SKIP.has(name) || name.startsWith('.')) continue;
  fs.cpSync(path.join(ROOT, name), path.join(DIST, name), { recursive: true });
}

// 1. "cloud-architectures?75c07184_page=N.html" -> "cloud-architectures-page-N.html"
//    (a "?" in a filename cannot be served by a static host)
for (const f of fs.readdirSync(DIST)) {
  const m = f.match(/^(.+)\?75c07184_page=(\d+)\.html$/);
  if (m) fs.renameSync(path.join(DIST, f), path.join(DIST, `${m[1]}-page-${m[2]}.html`));
}

// 2. Rewrite every HTML file
const walk = (d) =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });

let touched = 0;
for (const file of walk(DIST).filter((f) => f.endsWith('.html'))) {
  let h = fs.readFileSync(file, 'utf8');
  const before = h;
  // pagination links
  h = h.replace(/([\w-]+)(?:%3F|\?)75c07184_page=(\d+)\.html/g, '$1-page-$2.html');
  // Cloudflare Rocket Loader: drop the loader and restore the real script types
  h = h.replace(/<script[^>]*rocket-loader[^>]*><\/script>/g, '');
  h = h.replace(/type="[0-9a-f]{20,}-text\/javascript"/g, 'type="text/javascript"');
  h = h.replace(/\sdata-cf-settings="[^"]*"/g, '');
  // wget's link conversion mangled JS string concatenation inside blog post layout scripts:
  //   src="' + authorImgUrl + '"  ->  src="https://www.brainboard.co/blog/'&#32;+&#32;authorImgUrl&#32;+&#32;'"
  // which is a syntax error that kills the script (hero, breadcrumb, TOC, author card never render).
  h = h.replace(/="[^"'\s]*'&#32;\+&#32;([\w.]+)&#32;\+&#32;'"/g, `="' + $1 + '"`);
  if (h !== before) {
    fs.writeFileSync(file, h);
    touched++;
  }
}

// 3. 404 page for Vercel
if (!fs.existsSync(path.join(DIST, '404.html'))) fs.copyFileSync(path.join(DIST, 'index.html'), path.join(DIST, '404.html'));

// 4. Public roadmap (feature requests + changelog) lives in ./roadmap and is served at /roadmap
execFileSync(process.execPath, [path.join(ROOT, 'roadmap/scripts/build.mjs'), '--out', path.join(DIST, 'roadmap'), '--base', '/roadmap', '--site', 'https://www.brainboard.co'], { stdio: 'inherit' });

console.log(`dist ready: ${walk(DIST).length} files, ${touched} html files rewritten`);
