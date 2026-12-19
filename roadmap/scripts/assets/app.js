// Progressive enhancement: filters on /feature-requests and /updates.
(() => {
  const params = new URLSearchParams(location.search);
  const list = document.getElementById('fr-list');
  if (list) {
    const rows = [...list.children];
    const q = document.getElementById('q'), status = document.getElementById('status'), tag = document.getElementById('tag'), sort = document.getElementById('sort');
    const count = document.getElementById('result-count');
    if (params.get('status')) status.value = params.get('status');
    if (params.get('tag')) tag.value = params.get('tag');
    if (params.get('q')) q.value = params.get('q');
    const apply = () => {
      const term = q.value.trim().toLowerCase();
      let n = 0;
      rows.sort(sort.value === 'new' ? (a, b) => b.dataset.date.localeCompare(a.dataset.date) : (a, b) => b.dataset.votes - a.dataset.votes || b.dataset.date.localeCompare(a.dataset.date));
      for (const r of rows) {
        const ok = (!term || r.dataset.q.includes(term)) && (!status.value || r.dataset.status === status.value) && (!tag.value || r.dataset.tags.split('|').includes(tag.value));
        r.hidden = !ok; if (ok) n++; list.appendChild(r);
      }
      count.textContent = n + (n === 1 ? ' request' : ' requests');
    };
    [q, status, tag, sort].forEach((el) => el.addEventListener('input', apply));
    apply();
  }
  const tl = document.getElementById('cl-list');
  if (tl) {
    const chips = [...document.querySelectorAll('.chip')], items = [...tl.children];
    const set = (label) => { chips.forEach((c) => c.classList.toggle('on', c.dataset.label === label)); items.forEach((e) => (e.hidden = !!label && !e.dataset.labels.split('|').includes(label))); };
    chips.forEach((c) => c.addEventListener('click', () => set(c.dataset.label)));
  }
})();
