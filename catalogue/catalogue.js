(() => {
  const q = document.getElementById('q');
  const cat = document.getElementById('cat');
  const risk = document.getElementById('risk');
  const gov = document.getElementById('gov');
  const count = document.getElementById('count');
  const cards = Array.from(document.querySelectorAll('[data-project]'));
  if (!q || !cards.length) return;
  const apply = () => {
    const term = q.value.trim().toLowerCase();
    let shown = 0;
    for (const c of cards) {
      const ok = (!term || c.dataset.search.includes(term))
        && (!cat.value || c.dataset.category === cat.value)
        && (!risk.value || c.dataset.risk === risk.value)
        && (!gov.value || c.dataset.governance === gov.value);
      c.hidden = !ok;
      if (ok) shown += 1;
    }
    count.textContent = shown + ' / ' + cards.length + ' projects shown';
  };
  [q, cat, risk, gov].forEach((el) => el.addEventListener('input', apply));
  window.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'SELECT') {
      e.preventDefault(); q.focus();
    }
  });
  apply();
})();
