// Sends the /contact-us form to /api/contact (replaces Webflow's form handler, which doesn't work off Webflow).
(() => {
  const form = document.getElementById('wf-form-Message-Form');
  if (!form) return;
  const wrap = form.closest('.w-form');
  const done = wrap && wrap.querySelector('.w-form-done');
  const fail = wrap && wrap.querySelector('.w-form-fail');
  const submit = form.querySelector('input[type=submit]');
  const show = (ok) => {
    if (ok) { form.style.display = 'none'; if (fail) fail.style.display = 'none'; if (done) done.style.display = 'block'; }
    else if (fail) fail.style.display = 'block';
  };
  const q = new URLSearchParams(location.search);
  if (q.get('sent')) show(true); else if (q.get('error')) show(false);

  // Capture phase + stopImmediatePropagation so Webflow's own submit handler never runs.
  document.addEventListener('submit', async (e) => {
    if (e.target !== form) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const label = submit && submit.value;
    if (submit) { submit.disabled = true; submit.value = submit.dataset.wait || 'Please wait...'; }
    if (fail) fail.style.display = 'none';
    try {
      const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      show(r.ok);
    } catch { show(false); }
    if (window.turnstile && form.querySelector('.cf-turnstile')) { try { window.turnstile.reset(); } catch {} }
    if (submit) { submit.disabled = false; submit.value = label; }
  }, true);
})();
