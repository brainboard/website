// One-off import of a Feedbear export (CSV) into data/*.json + public/uploads.
// Usage: node scripts/import-feedbear.mjs <export-dir> [--no-images]
// Personal data (emails, user ids, non-staff names) is NOT written to data/.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { readCSV } from './csv.mjs';

const dir = process.argv[2];
if (!dir) { console.error('usage: node scripts/import-feedbear.mjs <export-dir> [--no-images]'); process.exit(1); }
const skipImages = process.argv.includes('--no-images');
const ROOT = path.resolve(import.meta.dirname, '..');
const find = (name) => path.join(dir, fs.readdirSync(dir).find((f) => f.startsWith(name + '_')));

const users = readCSV(find('users'));
// Staff = brainboard.co addresses. Only their first name is kept; everyone else is "Community member".
const staff = new Map(users.filter((u) => /@brainboard\.co$/i.test(u.email)).map((u) => [u.id, u.name.trim().split(/\s+/)[0]]));
const who = (id) => ({ name: staff.get(id) || 'Community member', staff: staff.has(id) });

const tags = readCSV(find('post_tags'));
const tagName = new Map(tags.map((t) => [t.id, t.name]));
const postTags = new Map();
for (const t of readCSV(find('post_taggings'))) {
  if (!tagName.has(t.post_tag_id)) continue;
  (postTags.get(t.post_id) || postTags.set(t.post_id, []).get(t.post_id)).push(tagName.get(t.post_tag_id));
}

const clean = (s) => s.replace(/\s+/g, ' ').trim();
const STATUS = { 'Done ✅': 'done', 'In progress 🚀': 'in-progress', 'Planned 📆': 'planned', 'Not set': 'open' };

// ---- images: download feedbear-hosted images and rewrite URLs ----
const imgMap = JSON.parse(fs.existsSync(path.join(ROOT, 'data/images.json')) ? fs.readFileSync(path.join(ROOT, 'data/images.json'), 'utf8') : '{}');
const pending = new Set();
const decode = (u) => u.replace(/&amp;/g, '&');
const isFB = (u) => /^https?:\/\/(brainboard|app)\.feedbear\.com\//.test(u);
const localName = (u) => crypto.createHash('sha1').update(u).digest('hex').slice(0, 16);
const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg' };

function rewriteHTML(html) {
  html = dropVideoAttachments(html || '');
  // Slack community links were retired: send people to support instead.
  html = html.replace(/<a\b[^>]*href="https:\/\/brainboard-community\.slack\.com[^"]*"[^>]*>(<strong>)?please reach out to our support team on our Public Slack Channel\.(<\/strong>)?<\/a>/g, '<a href="https://www.brainboard.co/contact-us">$1please reach out to our support team.$2</a>');
  html = html.replace(/<a\b[^>]*href="https:\/\/brainboard-community\.slack\.com[^"]*"[^>]*>([\s\S]*?)<\/a>/g, '$1');
  html = html.replace(/\sdata-trix-[a-z-]+="[^"]*"/g, '').replace(/\sdata-trix-[a-z-]+/g, '');
  html = html.replace(/<(script|style|iframe|object|embed)\b[\s\S]*?<\/\1>/gi, '').replace(/\son\w+="[^"]*"/gi, '').replace(/href="\s*javascript:[^"]*"/gi, 'href="#"');
  html = html.replace(/(src|href)="([^"]+)"/g, (m, attr, url) => {
    const u = decode(url);
    if (!isFB(u)) return m;
    if (attr === 'href') return m; // links to attachments handled below via src only
    pending.add(u);
    return `${attr}="@@IMG:${localName(u)}:${encodeURIComponent(u)}@@"`;
  });
  return html;
}
// attachment links around images point at the same blob; drop wrapping feedbear hrefs.
const unlinkFB = (html) => html.replace(/<a [^>]*href="https?:\/\/(?:brainboard|app)\.feedbear\.com\/[^"]*"[^>]*>(\s*<img[\s\S]*?>\s*)<\/a>/g, '$1');

// Video attachments (mp4) were signed Feedbear URLs that now 403; drop the blocks.
const dropVideoAttachments = (html) => html.replace(/<figure[^>]*attachment--file[\s\S]*?<\/figure>/g, '');

const wrapText = (t) => (/<[a-z][\s\S]*>/i.test(t) ? t : '<p>' + t.replace(/&/g, '&amp;').replace(/</g, '&lt;').split(/\n{2,}/).map((x) => x.replace(/\n/g, '<br>')).join('</p><p>') + '</p>');

const rawPosts = readCSV(find('posts'));
const comments = readCSV(find('comments'));
const byPost = new Map();
for (const c of comments) (byPost.get(c.post_id) || byPost.set(c.post_id, []).get(c.post_id)).push(c);

const posts = rawPosts.map((p) => ({
  id: p.id,
  slug: p.slug,
  title: clean(p.title),
  content: p.content ? unlinkFB(rewriteHTML(wrapText(p.content))) : '',
  status: STATUS[p.status] || 'open',
  votes: Number(p.cached_votes_total) + Number(p.manual_upvotes || 0),
  createdAt: p.created_at.replace(' UTC', 'Z').replace(' ', 'T'),
  author: who(p.user_id),
  tags: (postTags.get(p.id) || []).sort(),
  mergedTo: p.merged_to_post_id || null,
  comments: (byPost.get(p.id) || [])
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((c) => ({ id: c.id, parent: c.parent_comment_id || null, body: unlinkFB(rewriteHTML(wrapText(c.body))), createdAt: c.created_at.replace(' UTC', 'Z').replace(' ', 'T'), author: who(c.user_id) })),
}));

const changelog = readCSV(find('changelogs'))
  .filter((c) => c.published_at)
  .map((c) => ({
    id: c.id,
    slug: c.slug,
    title: clean(c.title),
    body: unlinkFB(rewriteHTML(c.body)),
    publishedAt: c.published_at.replace(' UTC', 'Z').replace(' ', 'T'),
    labels: c.labels.split(',').map(clean).filter(Boolean),
  }))
  .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

// ---- download ----
if (!skipImages) {
  fs.mkdirSync(path.join(ROOT, 'public/uploads'), { recursive: true });
  const todo = [...pending].filter((u) => !(localName(u) in imgMap));
  console.log(`images: ${pending.size} referenced, ${todo.length} to download`);
  let i = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < todo.length) {
      const u = todo[i++];
      try {
        const r = await fetch(decode(u), { redirect: 'follow' });
        if (!r.ok) throw new Error(r.status);
        const ext = EXT[(r.headers.get('content-type') || '').split(';')[0]] || path.extname(new URL(r.url).pathname) || '.bin';
        const name = localName(u) + ext;
        fs.writeFileSync(path.join(ROOT, 'public/uploads', name), Buffer.from(await r.arrayBuffer()));
        imgMap[localName(u)] = '/uploads/' + name;
      } catch (e) { imgMap[localName(u)] = null; console.warn('  failed', e.message, decode(u).slice(0, 90)); }
    }
  }));
}
// Big GIFs (up to 57MB) -> looping muted mp4 via ffmpeg, served in <video>.
const GIF_LIMIT = 1_000_000;
if (!skipImages) {
  for (const [h, rel] of Object.entries(imgMap)) {
    if (!rel || !rel.endsWith('.gif')) continue;
    const gif = path.join(ROOT, 'public', rel);
    if (!fs.existsSync(gif) || fs.statSync(gif).size < GIF_LIMIT) continue;
    const mp4 = gif.replace(/\.gif$/, '.mp4');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', gif, '-movflags', 'faststart', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-an', '-crf', '28', mp4]);
    fs.rmSync(gif);
    imgMap[h] = rel.replace(/\.gif$/, '.mp4');
  }
}
const toVideo = (html) => html.replace(/<img\b[^>]*?src="(@@IMG:[0-9a-f]+:[^@]*@@)"[^>]*>/g, (m, tok) => {
  const h = tok.match(/@@IMG:([0-9a-f]+):/)[1];
  const alt = (m.match(/alt="([^"]*)"/) || [])[1] || '';
  return imgMap[h] && imgMap[h].endsWith('.mp4') ? `<video src="${imgMap[h]}" autoplay loop muted playsinline preload="metadata" aria-label="${alt}"></video>` : m;
});
const fix = (html) => toVideo(html).replace(/@@IMG:([0-9a-f]+):([^@]*)@@/g, (_, h, u) => imgMap[h] || decodeURIComponent(u));
const dropBroken = (html) => html.replace(/<figure[^>]*>\s*<img[^>]*src="https?:\/\/(?:brainboard|app)\.feedbear\.com[^"]*"[\s\S]*?<\/figure>/g, '');
for (const p of posts) { p.content = fix(p.content); for (const c of p.comments) c.body = fix(c.body); }
for (const c of changelog) c.body = dropBroken(fix(c.body));
for (const p of posts) { p.content = dropBroken(p.content); }

fs.writeFileSync(path.join(ROOT, 'data/posts.json'), JSON.stringify(posts, null, 1));
fs.writeFileSync(path.join(ROOT, 'data/changelog.json'), JSON.stringify(changelog, null, 1));
fs.writeFileSync(path.join(ROOT, 'data/images.json'), JSON.stringify(imgMap, null, 1));
const n = (s) => posts.filter((p) => p.status === s).length;
console.log(`posts ${posts.length} (in-progress ${n('in-progress')}, planned ${n('planned')}, done ${n('done')}, open ${n('open')}), comments ${comments.length}, changelog ${changelog.length}`);
