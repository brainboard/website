# Brainboard public roadmap (served at https://www.brainboard.co/roadmap)

Feature requests, roadmap and changelog migrated from Feedbear. Built into the website by `../scripts/prepare.mjs`
(output goes to `dist/roadmap`), so it deploys with the rest of the site.

- `data/` – cleaned export (posts, comments, changelog). No emails or personal data; only Brainboard staff first names, everyone else is "Community member".
- `public/` – logo, favicon and `uploads/` (images/videos mirrored from Feedbear; big GIFs converted to mp4).
- `scripts/build.mjs` – generator, no dependencies. Standalone: `node roadmap/scripts/build.mjs`.
  Options: `--out <dir> --base /roadmap --site https://www.brainboard.co`.
- `scripts/import-feedbear.mjs` – one-off importer: `node roadmap/scripts/import-feedbear.mjs <export-dir>` (needs ffmpeg for GIF→mp4).

URLs: `/roadmap`, `/roadmap/feature-requests`, `/roadmap/p/<slug>`, `/roadmap/updates`, `/roadmap/updates/<slug>`, `/roadmap/updates/rss.xml`, `/roadmap/sitemap.xml`.
Old `roadmap.brainboard.co/*` links redirect to `/roadmap/*` (see `vercel.json`, once that domain is attached to this Vercel project).

Voting and submitting requests are not implemented (static site); the CTA links to the contact page.
