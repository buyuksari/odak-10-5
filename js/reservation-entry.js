const databaseMode = document.querySelector('meta[name="odak-reservation-mode"]')?.content === 'database' ||
  new URLSearchParams(location.search).get('mod') === 'veritabani';
const entryPass = /^#giris-karti=([0-9a-f-]{36}\.\d{10}\.[A-Za-z0-9_-]{43})$/i.exec(location.hash)?.[1];
if (databaseMode && entryPass) {
  const status = document.getElementById('rez-yukleme');
  const cardsSection = document.createElement('section');
  const heading = document.createElement('h2');
  heading.textContent = 'Giriş kartların';
  const list = document.createElement('div');
  list.id = 'rez-entry-list';
  cardsSection.append(heading, list);
  status.after(cardsSection);
  status.setAttribute('role', 'status');
  status.textContent = 'Giriş kartları yükleniyor…';
  document.getElementById('rez-uygulama').hidden = true;
  history.replaceState(history.state, '', location.pathname + location.search);
  try {
    const { entryCards } = await import('./reservation-cards.js');
    const response = await fetch('/api/entry-pass', {
      method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: entryPass }), cache: 'no-store', referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error('entry_pass_unavailable');
    const { cards } = await response.json();
    list.replaceChildren(entryCards(cards));
    status.hidden = true;
  } catch {
    status.textContent = 'Giriş kartları açılamadı. Bağlantı geçersiz olabilir veya rezervasyonun süresi dolmuş olabilir.';
  }
} else {
  if (databaseMode && new URLSearchParams(location.search).get('odak-pilot') === '1') {
    try {
      const response = await fetch('/api/assistant/status', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (response.ok && (await response.json()).mode === 'gemini') {
        const meta = document.createElement('meta');
        meta.name = 'odak-assistant';
        meta.content = 'enabled';
        document.head.append(meta);
      }
    } catch { /* Klasik form, pilot servisi erişilemezken açılır. */ }
  }
  import(databaseMode ? './reservation-live.js' : './reservation.js');
}
