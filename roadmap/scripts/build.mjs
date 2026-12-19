// Builds the static roadmap site into ./dist from data/*.json and public/.
// URL scheme mirrors Feedbear: /updates/<slug> (changelog), /p/<slug> (feature request).
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
// Options (all optional; defaults build a standalone site at the domain root):
//   --out <dir>   output directory           (default ./dist)
//   --base <path> URL prefix, e.g. /roadmap   (default none)
//   --site <url>  public origin               (default https://roadmap.brainboard.co)
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const DIST = path.resolve(arg('out', path.join(ROOT, 'dist')));
const BASE = arg('base', '').replace(/\/$/, '');
const SITE = arg('site', 'https://roadmap.brainboard.co');
const ORIGIN = SITE + BASE; // canonical root of the roadmap
// Prefix root-relative URLs (href/src/poster="/x", meta refresh) with BASE.
const withBase = (h) => (BASE ? h.replace(/\b(href|src|poster)="\/(?!\/)([^"]*)"/g, (_, a, r) => `${a}="${BASE}${r ? '/' + r : ''}"`).replace(/url=\/(?!\/)/g, `url=${BASE}/`) : h);
const posts = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/posts.json'), 'utf8'));
const changelog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/changelog.json'), 'utf8'));

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
fs.cpSync(path.join(ROOT, 'public'), DIST, { recursive: true });
fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'scripts/assets/style.css'), path.join(DIST, 'assets/style.css'));
fs.copyFileSync(path.join(ROOT, 'scripts/assets/app.js'), path.join(DIST, 'assets/app.js'));

const write = (rel, content) => { const f = path.join(DIST, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, rel.endsWith('.html') ? withBase(content) : content); };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<\/(p|div|li|h\d|figure|figcaption|br)>|<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const excerpt = (html, n = 200) => { const t = text(html); return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t; };
const date = (iso) => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const STATUS = { 'in-progress': 'In progress', planned: 'Planned', done: 'Shipped', open: 'Under consideration' };
const badge = (s) => `<span class="badge badge-${s}">${STATUS[s]}</span>`;
const byId = new Map(posts.map((p) => [p.id, p]));
const visible = posts.filter((p) => !p.mergedTo && byId.get(p.id));
const byVotes = (a, b) => b.votes - a.votes || b.createdAt.localeCompare(a.createdAt);

const NAV = [['/', 'Roadmap'], ['/feature-requests', 'Feature requests'], ['/updates', 'Changelog']];
function page({ title, desc, path: p, active, body, extraHead = '', robots = '' }) {
  const url = ORIGIN + (p === '/' ? '' : p);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">${robots ? `<meta name="robots" content="${robots}">` : ''}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:type" content="website"><meta property="og:site_name" content="Brainboard Roadmap">
<meta name="twitter:card" content="summary">
<link rel="icon" href="/favicon.png"><link rel="alternate" type="application/rss+xml" title="Brainboard changelog" href="/updates/rss.xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/style.css">${extraHead}
<!-- Privacy-friendly analytics by Plausible (same site script as www.brainboard.co) -->
<script async src="https://plausible.io/js/pa-4jKrGZ6mDSl-t7x51byfg.js"></script>
<script>window.plausible=window.plausible||function(){(plausible.q=plausible.q||[]).push(arguments)},plausible.init=plausible.init||function(i){plausible.o=i||{}};plausible.init()</script>
</head><body>
<header class="site-header"><div class="header-in">
<a class="logo" href="https://www.brainboard.co" aria-label="Brainboard"><img src="/logo.svg" alt="Brainboard cloud designer logo" width="154" height="26"></a>
<nav class="tabs" aria-label="Sections">${NAV.map(([h, l]) => `<a href="${h}"${active === h ? ' class="active" aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
<div class="header-cta"><a class="nav-link" href="https://www.brainboard.co/contact-us">Contact us</a><a class="btn btn-dark btn-sm" href="https://app.brainboard.co/">Login</a><a class="btn btn-primary btn-sm" href="https://app.brainboard.co">Start for free</a></div>
</div></header>
<main>${body}</main>
<footer class="site-footer"><div class="footer-in">
<div class="footer-grid">
<div class="footer-about"><img src="/logo.svg" alt="Brainboard" width="154" height="26"><p>Brainboard is an AI driven platform to visually design and manage cloud infrastructure, collaboratively.</p><p>It’s the only solution that automatically generates IaC code for any cloud provider, with an embedded CI/CD.</p></div>
<div><h3>Quick links</h3><ul><li><a href="https://app.brainboard.co">Free sign up</a></li><li><a href="https://meetings.hubspot.com/chafik-belhaoues/discovery-call">Book a demo</a></li><li><a href="https://security.brainboard.co/">Security portal</a></li><li><a href="https://status.brainboard.co/">Status page</a></li><li><a href="https://www.brainboard.co/contact-us">Contact us</a></li></ul></div>
<div><h3>Resources</h3><ul><li><a href="https://www.brainboard.co/use-cases">Use cases</a></li><li><a href="https://docs.brainboard.co">Documentation</a></li><li><a href="https://www.brainboard.co/blog">Blog</a></li><li><a href="/updates">Changelog</a></li><li><a href="/feature-requests">Feature requests</a></li></ul></div>
<div><h3>Legal</h3><ul><li><a href="https://www.brainboard.co/legal/terms-of-service">Terms of Service</a></li><li><a href="https://www.brainboard.co/legal/privacy-policy">Privacy policy</a></li><li><a href="https://www.brainboard.co/legal/cookies-policy">Cookies</a></li><li><a href="https://www.brainboard.co/legal/general-data-protection-regulation">EU Regulation (GDPR)</a></li></ul></div>
</div>
<div class="footer-bottom"><span>©${new Date().getFullYear()} - Brainboard</span><a href="/updates/rss.xml">RSS</a></div>
</div></footer>
<script src="/assets/app.js" defer></script></body></html>`;
}

const card = (p) => `<a class="card" href="/p/${p.slug}"><span class="votes" title="Votes"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2l4.5 6.5h-9z" fill="currentColor"/></svg>${p.votes}</span><span class="card-body"><span class="card-title">${esc(p.title)}</span>${p.tags.length ? `<span class="tags">${p.tags.slice(0, 3).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</span>` : ''}</span></a>`;

const ASK = `<section class="cta"><h2>Have an idea for Brainboard?</h2><p>Tell us what would make it better. We read every request and use it to shape the roadmap.</p><div class="cta-btns"><a class="btn btn-primary btn-lg" href="https://www.brainboard.co/contact-us">Share a feature request</a><a class="btn btn-dark btn-lg" href="https://app.brainboard.co">Start for free <span aria-hidden="true">→</span></a></div></section>`;

// ---------------- Roadmap ----------------
{
  const col = (id, title, sub, list, more = '') => `<section class="col col-${id}"><header><h2>${title} <span class="count">${list.length}</span></h2><p>${sub}</p></header><div class="cards">${list.map(card).join('') || '<p class="empty">Nothing here right now.</p>'}</div>${more}</section>`;
  const inprog = visible.filter((p) => p.status === 'in-progress').sort(byVotes);
  const planned = visible.filter((p) => p.status === 'planned').sort(byVotes);
  const open = visible.filter((p) => p.status === 'open').sort(byVotes);
  const done = visible.filter((p) => p.status === 'done');
  const latest = changelog.slice(0, 6);
  const body = `<div class="hero"><h1>What we’re <em>building</em> next.</h1><p>See what’s in progress, what’s planned, and which of your requests have already shipped.</p><div class="hero-btns"><a class="btn btn-primary btn-lg" href="/feature-requests">Browse feature requests</a><a class="btn btn-dark btn-lg" href="/updates">Read the changelog <span aria-hidden="true">→</span></a></div></div>
<div class="wrap">
<div class="board">
${col('progress', 'In progress', 'We’re working on these now', inprog)}
${col('planned', 'Planned', 'Up next', planned)}
${col('open', 'Under consideration', 'Most requested ideas', open.slice(0, 8), `<a class="more" href="/feature-requests?status=open">See all ${open.length} ideas →</a>`)}
</div>
<section class="shipped"><div class="section-head"><h2>Recently shipped</h2><a href="/updates">Full changelog →</a></div>
<ul class="updates-mini">${latest.map((c) => `<li><time datetime="${c.publishedAt}">${date(c.publishedAt)}</time><a href="/updates/${c.slug}">${esc(c.title)}</a></li>`).join('')}</ul>
<p class="muted">${done.length} feature requests have shipped. <a href="/feature-requests?status=done">Browse them →</a></p></section>
${ASK}
</div>`;
  write('index.html', page({ title: 'Brainboard Roadmap — what we’re building', desc: 'The public Brainboard roadmap: what is in progress, planned and under consideration, plus the latest releases.', path: '/', active: '/', body }));
}

// ---------------- Feature requests ----------------
{
  const allTags = [...new Set(visible.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b));
  const list = [...visible].sort(byVotes);
  const body = `<div class="wrap narrow"><div class="page-head"><h1>Feature requests</h1><p>Ideas from the Brainboard community. Pick one to read the discussion.</p></div>
<div class="filters" role="search">
<input id="q" type="search" placeholder="Search requests…" aria-label="Search requests">
<select id="status" aria-label="Status"><option value="">All statuses</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
<select id="tag" aria-label="Topic"><option value="">All topics</option>${allTags.map((t) => `<option>${esc(t)}</option>`).join('')}</select>
<select id="sort" aria-label="Sort"><option value="votes">Most votes</option><option value="new">Newest</option></select>
</div>
<p id="result-count" class="muted" aria-live="polite">${list.length} requests</p>
<div id="fr-list" class="list">${list.map((p) => `<a class="row" href="/p/${p.slug}" data-status="${p.status}" data-tags="${esc(p.tags.join('|'))}" data-votes="${p.votes}" data-date="${p.createdAt}" data-q="${esc((p.title + ' ' + excerpt(p.content, 300)).toLowerCase())}"><span class="votes"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2l4.5 6.5h-9z" fill="currentColor"/></svg>${p.votes}</span><span class="row-main"><span class="row-title">${esc(p.title)}</span><span class="row-sub">${esc(excerpt(p.content, 140))}</span></span>${badge(p.status)}</a>`).join('')}</div>
${ASK}</div>`;
  write('feature-requests.html', page({ title: 'Feature requests — Brainboard Roadmap', desc: 'Browse and search feature requests from the Brainboard community.', path: '/feature-requests', active: '/feature-requests', body }));
}

// ---------------- Post pages ----------------
for (const p of posts) {
  if (p.mergedTo && byId.get(p.mergedTo)) {
    const t = byId.get(p.mergedTo);
    write(`p/${p.slug}.html`, `<!doctype html><meta charset="utf-8"><title>Merged — ${esc(p.title)}</title><link rel="canonical" href="${ORIGIN}/p/${t.slug}"><meta http-equiv="refresh" content="0;url=/p/${t.slug}"><meta name="robots" content="noindex"><p>This request was merged into <a href="/p/${t.slug}">${esc(t.title)}</a>.</p>`);
    continue;
  }
  const kids = new Map();
  for (const c of p.comments) (kids.get(c.parent) || kids.set(c.parent, []).get(c.parent)).push(c);
  const render = (c) => `<li class="comment" id="c-${c.id.slice(0, 8)}"><div class="c-head"><strong>${esc(c.author.name)}</strong>${c.author.staff ? '<span class="staff">Brainboard</span>' : ''}<time datetime="${c.createdAt}">${date(c.createdAt)}</time></div><div class="prose">${c.body}</div>${kids.get(c.id) ? `<ul class="comments nested">${kids.get(c.id).map(render).join('')}</ul>` : ''}</li>`;
  const top = (kids.get(null) || []).concat([...kids.entries()].filter(([k]) => k && !p.comments.some((c) => c.id === k)).flatMap(([, v]) => v));
  const body = `<div class="wrap narrow post"><a class="back" href="/feature-requests">← All feature requests</a>
<article><header class="post-head"><div class="votebox"><svg width="16" height="16" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2l4.5 6.5h-9z" fill="currentColor"/></svg><strong>${p.votes}</strong><span>votes</span></div>
<div><div class="meta">${badge(p.status)}<span>Requested ${date(p.createdAt)}</span><span>by ${esc(p.author.name)}</span></div><h1>${esc(p.title)}</h1>${p.tags.length ? `<div class="tags">${p.tags.map((t) => `<a class="tag" href="/feature-requests?tag=${encodeURIComponent(t)}">${esc(t)}</a>`).join('')}</div>` : ''}</div></header>
${p.content ? `<div class="prose">${p.content}</div>` : ''}</article>
<section class="discussion"><h2>Discussion <span class="count">${p.comments.length}</span></h2>${top.length ? `<ul class="comments">${top.map(render).join('')}</ul>` : '<p class="muted">No comments yet.</p>'}</section>
<section class="cta"><h2>Want this too?</h2><p>Let us know how it would help your team and we’ll factor it into prioritization.</p><div class="cta-btns"><a class="btn btn-primary btn-lg" href="https://www.brainboard.co/contact-us">Tell us more</a></div></section></div>`;
  write(`p/${p.slug}.html`, page({ title: `${p.title} — Brainboard Roadmap`, desc: excerpt(p.content, 160) || `Feature request: ${p.title}`, path: `/p/${p.slug}`, active: '/feature-requests', body }));
}

// ---------------- Changelog ----------------
const demote = (h) => h.replace(/<(\/?)h1\b/g, '<$1h2');
{
  const labels = [...new Set(changelog.flatMap((c) => c.labels))].sort((a, b) => a.localeCompare(b));
  const body = `<div class="wrap narrow"><div class="page-head"><h1>Changelog</h1><p>New features, improvements and fixes in Brainboard. <a href="/updates/rss.xml">Subscribe via RSS</a></p></div>
<div class="chips" role="group" aria-label="Filter by label"><button class="chip on" data-label="">All</button>${labels.map((l) => `<button class="chip" data-label="${esc(l)}">${esc(l)}</button>`).join('')}</div>
<div id="cl-list" class="timeline">${changelog.map((c) => `<article class="entry" data-labels="${esc(c.labels.join('|'))}"><time datetime="${c.publishedAt}">${date(c.publishedAt)}</time><div><h2><a href="/updates/${c.slug}">${esc(c.title)}</a></h2><p>${esc(excerpt(c.body, 220))}</p><div class="tags">${c.labels.map((l) => `<span class="tag">${esc(l)}</span>`).join('')}</div></div></article>`).join('')}</div></div>`;
  write('updates.html', page({ title: 'Changelog — Brainboard Roadmap', desc: 'Everything new in Brainboard: features, improvements and bug fixes.', path: '/updates', active: '/updates', body }));
  changelog.forEach((c, i) => {
    const newer = changelog[i - 1], older = changelog[i + 1];
    const b = `<div class="wrap narrow post"><a class="back" href="/updates">← Changelog</a><article><header><div class="meta"><time datetime="${c.publishedAt}">${date(c.publishedAt)}</time></div><h1>${esc(c.title)}</h1><div class="tags">${c.labels.map((l) => `<span class="tag">${esc(l)}</span>`).join('')}</div></header><div class="prose">${demote(c.body)}</div></article>
<nav class="pager">${older ? `<a href="/updates/${older.slug}">← ${esc(older.title)}</a>` : '<span></span>'}${newer ? `<a href="/updates/${newer.slug}">${esc(newer.title)} →</a>` : '<span></span>'}</nav></div>`;
    write(`updates/${c.slug}.html`, page({ title: `${c.title} — Brainboard Changelog`, desc: excerpt(c.body, 160), path: `/updates/${c.slug}`, active: '/updates', body: b }));
  });
  const rss = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Brainboard changelog</title><link>${ORIGIN}/updates</link><description>What’s new in Brainboard</description>${changelog.slice(0, 50).map((c) => `<item><title>${esc(c.title)}</title><link>${ORIGIN}/updates/${c.slug}</link><guid>${ORIGIN}/updates/${c.slug}</guid><pubDate>${new Date(c.publishedAt).toUTCString()}</pubDate><description>${esc(excerpt(c.body, 400))}</description></item>`).join('')}</channel></rss>`;
  write('updates/rss.xml', rss);
}

// ---------------- misc ----------------
const urls = ['/', '/feature-requests', '/updates', ...visible.map((p) => `/p/${p.slug}`), ...changelog.map((c) => `/updates/${c.slug}`)];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${ORIGIN}${u}</loc></url>`).join('')}</urlset>`);
if (!BASE) write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`);
if (!BASE) write('404.html', page({ title: 'Page not found — Brainboard Roadmap', desc: 'Page not found', path: '/404', active: '', robots: 'noindex', body: `<div class="wrap narrow page-head"><h1>Page not found</h1><p>That page doesn’t exist. Try the <a href="/">roadmap</a>, the <a href="/feature-requests">feature requests</a> or the <a href="/updates">changelog</a>.</p></div>` }));

console.log(`dist ready: ${visible.length} requests, ${changelog.length} updates`);
