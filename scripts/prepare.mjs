// Builds ./dist from the wget mirror in this folder, fixing what breaks off Cloudflare/Webflow.
// The mirror files are never modified.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { normalizeLinks, writeSitemapAndRobots, decodeEmails, fillMissingMeta, titlePagination, dropPersonalEmail, fixJsonLd, NOT_FOUND_HTML } from './seo.mjs';
import { injectBanner } from './banner.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SKIP = new Set(['dist', 'api', 'roadmap', 'scripts', 'node_modules', '.git', '.vercel', 'vercel.json', 'package.json', 'package-lock.json', '.gitignore', 'README.md']);

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
for (const name of fs.readdirSync(ROOT)) {
  if (SKIP.has(name) || name.startsWith('.')) continue;
  fs.cpSync(path.join(ROOT, name), path.join(DIST, name), { recursive: true });
}

// 1. The cloud-architectures listing pages are kept in ./cloud-architectures (index.html, page-N.html)
//    but their HTML was mirrored from the site root, so they are served from where they came from:
//    index.html -> /cloud-architectures.html, page-N.html -> /cloud-architectures-page-N.html
//    (the mirror named those "cloud-architectures?75c07184_page=N.html"; links to that form are
//    rewritten below, and vercel.json rewrites the ?75c07184_page=N query to the same page)
{
  const dir = path.join(DIST, 'cloud-architectures');
  fs.renameSync(path.join(dir, 'index.html'), path.join(DIST, 'cloud-architectures.html'));
  for (const f of fs.readdirSync(dir)) {
    const m = f.match(/^page-(\d+)\.html$/);
    if (m) fs.renameSync(path.join(dir, f), path.join(DIST, `cloud-architectures-page-${m[1]}.html`));
  }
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

// 3. 404 page for Vercel (own page with root-relative links only; see NOT_FOUND_HTML in seo.mjs)
fs.writeFileSync(path.join(DIST, '404.html'), NOT_FOUND_HTML);

// 4. Contact form: post to /api/contact (serverless, emails contact@brainboard.co) instead of Webflow
{
  const file = path.join(DIST, 'contact-us.html');
  let h = fs.readFileSync(file, 'utf8');
  h = h.replace(/(<form id="wf-form-Message-Form"[^>]*?) method="get"/, '$1 method="post" action="/api/contact"');
  // honeypot field for bots (hidden from people and assistive tech)
  h = h.replace('<input type="submit" data-wait="Please wait..."', '<input type="text" name="hp_url" id="hp_url" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;opacity:0;height:0;width:0"/><input type="submit" data-wait="Please wait..."');
  // CAPTCHA: Cloudflare Turnstile widget right above the send button (needs TURNSTILE_SITE_KEY at build time)
  const siteKey = process.env.TURNSTILE_SITE_KEY || '0x4AAAAAAG54hTc52EnqXVR-'; // public by design
  if (siteKey) {
    h = h.replace('<input type="text" name="hp_url"', `<div class="cf-turnstile" data-sitekey="${siteKey}" data-action="contact" data-theme="auto" style="margin:0 0 16px"></div><input type="text" name="hp_url"`);
    h = h.replace('</body>', '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script></body>');
  } else {
    console.warn('TURNSTILE_SITE_KEY not set: contact form built without captcha');
  }
  h = h.replace('We have received your message and reply as soon as possible.', "We have received your message. We'll get back to you as soon as possible.");
  h = h.replace('</body>', '<script src="/contact-form.js" defer></script></body>');
  fs.writeFileSync(file, h);
  fs.copyFileSync(path.join(ROOT, 'scripts/contact-form.js'), path.join(DIST, 'contact-form.js'));
}

// 4b. SEO: internal links go straight to the clean URLs, canonicals are absolute (mirror pages only; the roadmap
//     is built after this step and does its own). See scripts/seo.mjs.
const mirrorPages = walk(DIST).filter((f) => f.endsWith('.html')).map((f) => path.relative(DIST, f)).filter((rel) => rel !== '404.html');
for (const rel of mirrorPages) {
  const file = path.join(DIST, rel);
  const h = fs.readFileSync(file, 'utf8');
  let out = normalizeLinks(h, rel, (p) => fs.existsSync(path.join(DIST, p)));
  for (const fix of [decodeEmails, (x) => fillMissingMeta(x, rel), (x) => titlePagination(x, rel), dropPersonalEmail, fixJsonLd]) out = fix(out);
  if (out !== h) fs.writeFileSync(file, out);
}

// Cloudflare's rocket-loader and email-decode scripts are no longer referenced by any page.
fs.rmSync(path.join(DIST, 'cdn-cgi'), { recursive: true, force: true });

// 5. Public roadmap (feature requests + changelog) lives in ./roadmap and is served at /roadmap
execFileSync(process.execPath, [path.join(ROOT, 'roadmap/scripts/build.mjs'), '--out', path.join(DIST, 'roadmap'), '--base', '/roadmap', '--site', 'https://www.brainboard.co'], { stdio: 'inherit' });

// 6. Vercel Web Analytics on every page (script is served by Vercel at /_vercel/insights/script.js once
//    Analytics is enabled for the project; it 404s harmlessly elsewhere, e.g. local preview).
const VA = '<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};</script><script defer src="/_vercel/insights/script.js"></script>';
for (const file of walk(DIST).filter((f) => f.endsWith('.html'))) {
  const h = fs.readFileSync(file, 'utf8');
  if (file.endsWith('404.html') || h.includes('/_vercel/insights/script.js') || !h.includes('</head>')) continue;
  fs.writeFileSync(file, h.replace('</head>', VA + '</head>'));
}

// 7. Announcement banner above the nav on every page (copy, URL and on/off switch: scripts/banner.config.mjs)
for (const file of walk(DIST).filter((f) => f.endsWith('.html'))) {
  const h = fs.readFileSync(file, 'utf8');
  if (file.endsWith('404.html')) continue;
  const out = injectBanner(h);
  if (out !== h) fs.writeFileSync(file, out);
}

// 8. sitemap.xml + robots.txt (the mirror shipped a robots.txt pointing at a sitemap that never existed).
//    cloud-architectures-page-1 is the same listing as /cloud-architectures, so it is not listed.
const listed = mirrorPages.filter((rel) => rel !== 'cloud-architectures-page-1.html');
console.log(`sitemap: ${writeSitemapAndRobots(DIST, listed)} urls`);

console.log(`dist ready: ${walk(DIST).length} files, ${touched} html files rewritten`);
