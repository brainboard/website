// Injects the announcement banner (configured in banner.config.mjs) into a page.
//
// - The banner is in the HTML with a fixed height, so nothing shifts when the page loads.
// - A tiny script in <head> hides it before first paint for people who dismissed it.
// - It stays visible while scrolling. The nav and everything else that sticks below it start one
//   banner height lower (see STICKY), and scripts that scroll to a section allow for it too.
import config from './banner.config.mjs';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const js = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

const ON = 'html:not(.bb-banner-off)';
// Elements that stick below the nav, with the `top` they have without the banner.
const STICKY = {
  '.content-items': '7.5rem',
  '.large-container.sticky.model': 'var(--bb-model-top)', // homepage, varies by width
  '.feature-list.header': '4.0625rem',
  '.step-section-title-wrap': '100px',
  '.inpage-nav': '100px',
  '.csx-aside': '90px',
  '.bp-sidebar': '96px',
  '.fs-toc_link-content': '5.75rem',
  '.cp-share-options': '5.75rem',
};
const stickyCss = Object.entries(STICKY).map(([sel, top]) => `${ON} ${sel}{top:calc(${top} + var(--bb-banner-h))}`).join('\n');

// Links are underlined with a background line because browsers don't draw text-decoration thinner than 1px.
const css = `
:root{--bb-banner-h:40px}
@media (max-width:767px){:root{--bb-banner-h:56px}}
:root{--bb-model-top:1.5625rem}
@media (min-width:1440px){:root{--bb-model-top:3.125rem}}
@media (min-width:1920px){:root{--bb-model-top:9.375rem}}
.bb-banner{position:sticky;top:0;z-index:9990;box-sizing:border-box;display:flex;align-items:center;justify-content:center;width:100%;height:var(--bb-banner-h);padding:0 64px;background:#5037b5;color:#fff;font:500 14px/20px Inter,Arial,sans-serif;letter-spacing:normal;text-align:center}
.bb-banner-off .bb-banner{display:none}
.bb-banner p.bb-banner-text{margin:0;color:inherit;font:inherit;letter-spacing:inherit;text-wrap:balance}
.bb-banner-text strong{font-weight:700}
.bb-banner a.bb-banner-link{padding:0 0 1px;background:linear-gradient(#ffffffb3,#ffffffb3) 0 100%/100% 1px no-repeat;color:#fff;white-space:nowrap;text-decoration:none}
@media (min-resolution:2dppx){.bb-banner a.bb-banner-link{background-image:linear-gradient(#fff0 50%,#fff 50%)}}
.bb-banner a.bb-banner-link:hover{background-image:linear-gradient(#fff,#fff);color:#fff}
.bb-banner button.bb-banner-close{position:absolute;top:50%;right:20px;display:flex;align-items:center;justify-content:center;width:36px;height:36px;margin:-18px 0 0;padding:0;border:0;border-radius:6px;background:none;color:#fff;cursor:pointer}
.bb-banner button.bb-banner-close:hover{background:#10071a40}
.bb-banner a.bb-banner-link:focus-visible{outline:2px solid #fff;outline-offset:2px;border-radius:2px}
.bb-banner button.bb-banner-close:focus-visible{outline:2px solid #fff;outline-offset:-4px;border-radius:6px}
@media (max-width:767px){.bb-banner{padding:0 44px 0 12px;font-size:13px;line-height:20px}.bb-banner button.bb-banner-close{right:4px}}
@media (max-width:359px){.bb-banner{font-size:12px}}
${ON}{scroll-padding-top:var(--bb-banner-h)}
${ON} .navigation,${ON} .site-header{top:var(--bb-banner-h)!important}
/* these wrappers clip overflow, so the desktop nav inside scrolls away with the page and needs no offset */
@media (min-width:992px){${ON} .page-wrapper:not(.overflow-off) .navigation{top:0!important}}
${ON} .fixed-header{top:var(--bb-banner-h)}
${stickyCss}
@media (max-width:991px){${ON} .bb-header-navbar-menu-container.active{height:calc(100dvh - 72px - var(--bb-banner-h))}}
${ON}[data-bb-fixed-nav] .bb-banner{margin:-72px 0 72px}
`.trim();

const head = `<script>try{if(localStorage.getItem(${js(config.storageKey)}))document.documentElement.classList.add('bb-banner-off')}catch(e){}</script><style>${css}</style>`;

const script = `(function(){
var bar=document.querySelector('.bb-banner');
window.bbBannerHeight=function(){return bar.offsetHeight};
function track(){if(window.plausible)window.plausible(${js(config.plausibleEvent)})}
bar.querySelectorAll('.bb-banner-link').forEach(function(link){
link.addEventListener('click',track);
link.addEventListener('auxclick',function(e){if(e.button===1)track()});
});
bar.querySelector('.bb-banner-close').addEventListener('click',function(){
document.documentElement.classList.add('bb-banner-off');
try{localStorage.setItem(${js(config.storageKey)},'1')}catch(e){}
});
})()`;

const text = esc(config.text).replace(/\[([^\]]+)\]/g, (_, label) => `<a class="bb-banner-link" href="${esc(config.url)}">${label}</a>`).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

const body = `<aside class="bb-banner" aria-label="Announcement"><p class="bb-banner-text">${text}</p><button type="button" class="bb-banner-close" aria-label="Dismiss announcement"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg></button></aside><script>${script}</script>`;

export function injectBanner(html) {
  // pages without <body> are bare meta-refresh redirects (merged roadmap requests)
  if (!config.enabled || !html.includes('</head>') || !/<body[^>]*>/.test(html)) return html;
  // Blog pages pin the nav at every width and make room for it with a 72px body padding.
  if (/\.navigation\s*\{\s*position:\s*fixed\s*!important/.test(html)) html = html.replace(/<html\b/, () => '<html data-bb-fixed-nav');
  // Table-of-contents scripts (blog posts, MSX case study) use fixed offsets that only allow for the nav.
  html = html
    .replace(/window\.(pageYOffset|scrollY) ?- ?(100|88)\b/g, 'window.$1 - $2 - bbBannerHeight()')
    .replace(/window\.scrollY \+ 120\b/g, 'window.scrollY + 120 + bbBannerHeight()')
    .replace(/getBoundingClientRect\(\)\.top<=150\b/g, 'getBoundingClientRect().top<=150+bbBannerHeight()');
  return html.replace('</head>', () => `${head}</head>`).replace(/<body[^>]*>/, (tag) => tag + body);
}
