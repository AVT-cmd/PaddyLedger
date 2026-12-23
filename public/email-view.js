document.addEventListener('click', e => {
  const btn = e.target.closest('[data-email-lang]');
  if (!btn) return;
  e.preventDefault();
  const lang = btn.getAttribute('data-email-lang');
  document.querySelectorAll('[data-lang-card]').forEach(card => {
    card.style.display = lang === 'all' || card.getAttribute('data-lang-card') === lang ? 'block' : 'none';
  });
  document.querySelectorAll('[data-email-lang]').forEach(b => {
    const active = b.getAttribute('data-email-lang') === lang;
    b.style.background = active ? '#d8eb9c' : (b.getAttribute('data-email-lang') === 'all' ? '#23503c' : '#ffffff');
    b.style.color = active ? '#183e30' : (b.getAttribute('data-email-lang') === 'all' ? '#e6efdf' : '#183e30');
  });
});
