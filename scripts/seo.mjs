// Build-time SEO fixes for the mirrored Webflow pages (everything outside /roadmap).
// The mirror files are never modified; these run on the copies in ./dist.
import fs from 'fs';
import path from 'path';

export const ORIGIN = 'https://www.brainboard.co';

// Pages that duplicate another page declare that page as canonical.
const CANONICAL_OVERRIDE = { 'cloud-architectures-page-1.html': 'cloud-architectures.html' };

// dist-relative file path ("features/gitops-workflow.html") -> clean public path ("/features/gitops-workflow")
export const cleanPath = (rel) => {
  const p = '/' + rel.replace(/\\/g, '/').replace(/\.html$/, '');
  return p === '/index' ? '/' : p.replace(/\/index$/, '') || '/';
};

// Resolve an href found in a page at `rel` and, if it points at a mirrored .html page, return its clean
// root-relative URL (with query/hash kept). Returns null for anything else (external, assets, anchors).
const retarget = (href, rel, exists) => {
  const m = href.match(/^([^?#]*)([?#].*)?$/);
  let p = m[1];
  const tail = m[2] || '';
  if (!p) return null;
  if (/^https?:\/\//i.test(p)) {
    if (!p.startsWith(ORIGIN + '/') && p !== ORIGIN) return null;
    p = p.slice(ORIGIN.length) || '/';
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(p) || p.startsWith('//')) {
    return null;
  }
  if (!p.startsWith('/')) p = path.posix.join('/', path.posix.dirname(rel.replace(/\\/g, '/')), p);
  p = path.posix.normalize(p);
  if (!p.endsWith('.html') || !exists(p.slice(1))) return null;
  return cleanPath(p.slice(1)) + tail;
};

// 1. Internal links point straight at the final clean URL (no `.html` -> clean 308 hop for people or crawlers),
//    and every page declares an absolute, clean canonical.
export function normalizeLinks(h, rel, exists) {
  h = h.replace(/(<a\s[^>]*?\bhref=")([^"]+)(")/g, (all, a, href, z) => {
    const t = retarget(href.replace(/&amp;/g, '&'), rel, exists);
    return t ? a + t.replace(/&/g, '&amp;') + z : all;
  });
  const canonical = ORIGIN + cleanPath(CANONICAL_OVERRIDE[rel] || rel);
  const tag = `<link href="${canonical}" rel="canonical"/>`;
  h = /<link[^>]*rel="canonical"[^>]*>/.test(h) ? h.replace(/<link[^>]*rel="canonical"[^>]*>/, tag) : h.replace('</head>', tag + '</head>');
  // schema.org values that were left root-relative ("/", "/features/...") must be absolute to be valid
  h = h.replace(/("(?:url|item|@id)": ?")(\/[^"]*)(")/g, (all, a, u, z) => a + ORIGIN + u + z);
  return h;
}

// 2. sitemap.xml and robots.txt
const NOINDEX = /<meta[^>]*name="robots"[^>]*noindex/i;
export function writeSitemapAndRobots(dist, files) {
  const urls = [];
  for (const rel of files) {
    if (rel === '404.html' || rel.startsWith('roadmap/')) continue;
    if (/^(other-pages|components|production)(\/|$)/.test(rel)) continue;
    if (NOINDEX.test(fs.readFileSync(path.join(dist, rel), 'utf8'))) continue;
    urls.push(ORIGIN + cleanPath(rel));
  }
  urls.sort();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`;
  fs.writeFileSync(path.join(dist, 'sitemap.xml'), xml);
  fs.writeFileSync(
    path.join(dist, 'robots.txt'),
    ['User-agent: *', 'Disallow: /other-pages/', 'Disallow: /components', 'Disallow: /production', 'Disallow: /cdn-cgi/', 'Disallow: /api/', 'Disallow: */rss.xml', '', `Sitemap: ${ORIGIN}/sitemap.xml`, `Sitemap: ${ORIGIN}/roadmap/sitemap.xml`, ''].join('\n'),
  );
  return urls.length;
}

// 3. Cloudflare email obfuscation. The mirror kept the encoded markup ("[email protected]") but not the script that
//    decodes it, so visitors saw "[email protected]" and each link pointed at /cdn-cgi/l/email-protection, which 404s.
//    Decode @brainboard.co addresses back into plain text and mailto: links; drop the decoder script tag.
const cfDecode = (hex) => {
  const key = parseInt(hex.slice(0, 2), 16);
  let out = '';
  for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  return out;
};
const ours = (addr) => /@brainboard\.co$/i.test(addr.split("?")[0]);
export function decodeEmails(h) {
  // <a href=".../cdn-cgi/l/email-protection#HEX" ...>...</a>  -> mailto link
  h = h.replace(/(<a\s[^>]*?href=")[^"]*\/cdn-cgi\/l\/email-protection#([0-9a-f]+)(")/g, (all, a, hex, z) => {
    const addr = cfDecode(hex);
    return ours(addr) ? `${a}mailto:${addr}${z}` : all;
  });
  // <a href=".../email-protection" class="__cf_email__" data-cfemail="HEX">[email protected]</a>
  h = h.replace(/<a\s([^>]*?)href="[^"]*\/cdn-cgi\/l\/email-protection"([^>]*?)\sdata-cfemail="([0-9a-f]+)"([^>]*)>[^<]*<\/a>/g, (all, p1, p2, hex, p3) => {
    const addr = cfDecode(hex);
    return ours(addr) ? `<a ${p1}href="mailto:${addr}"${p2}${p3}>${addr}</a>` : all;
  });
  // <span class="__cf_email__" data-cfemail="HEX">[email protected]</span>
  h = h.replace(/<span\s[^>]*?data-cfemail="([0-9a-f]+)"[^>]*>[^<]*<\/span>/g, (all, hex) => {
    const addr = cfDecode(hex);
    return ours(addr) ? addr : all;
  });
  return h.replace(/<script[^>]*email-decode\.min\.js[^>]*><\/script>/g, '');
}

// 4. 404 page. Vercel serves this body for every unknown URL, at whatever depth. The mirror used a copy of the
//    homepage whose links are relative, so on /cdn-cgi/l/x/y a link to "features/x.html" became
//    /cdn-cgi/l/x/features/x.html, which is another 404 with more relative links: an endless crawl trap.
//    This page uses root-relative links only, and is noindex.
export const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Page not found | Brainboard</title>
<meta name="robots" content="noindex">
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0610;color:#fff;font:16px/1.5 Inter,Arial,sans-serif;text-align:center}
main{max-width:30rem;padding:2rem}
h1{margin:0 0 .5rem;font-size:2rem}
p{margin:0 0 1.5rem;color:#c9c3d1}
a{color:#fff}
.btn{display:inline-block;padding:.7rem 1.4rem;border-radius:.5rem;background:#7c4dff;text-decoration:none;font-weight:600}
nav{margin-top:1.5rem;display:flex;gap:1.25rem;justify-content:center;flex-wrap:wrap}
</style></head>
<body><main>
<h1>Page not found</h1>
<p>The page you are looking for does not exist or has moved.</p>
<a class="btn" href="/">Go to the homepage</a>
<nav><a href="/pricing">Pricing</a><a href="/blog">Blog</a><a href="/cloud-architectures">Cloud architectures</a><a href="/contact-us">Contact us</a></nav>
</main></body></html>
`;
