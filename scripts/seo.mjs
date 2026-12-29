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
