const names = { bahce: 'Bahçe', zemin: 'Kafe alanı', bir: 'Grup masaları', toplanti: 'Toplantı odaları', iki: 'Sessiz çalışma alanı' };
const empty = () => Object.fromEntries(['area', 'date', 'time', 'minutes', 'party', 'purpose', 'environment', 'later'].map((key) => [key, null]));
const floors = { bahce: 'Zemin kat', zemin: 'Zemin kat', bir: '1. kat', toplanti: '1. kat', iki: '2. kat' };
const calendarDate = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'full' });
const formattedDate = (date) => calendarDate.format(new Date(date + 'T12:00:00+03:00'));
const welcome = 'Merhaba! Çalışma planını anlatabilirsin. Örneğin “Yarın 15.00’te iki saat grup çalışması yapacağız.”';

export function mountChat(template, approve) {
  const panel = template.content.firstElementChild.cloneNode(true);
  template.after(panel);
  const at = (suffix) => panel.querySelector('#odak-chat-' + suffix);
  const input = at('message');
  const log = at('log');
  const sending = at('send');
  const status = at('status');
  const errorNotice = at('error');
  let draft = empty();
  let session;
  let request;
  let reviewTimer;
  let mode = 'off';
  let pending = null;
  let earlier = [];
  let ready = false;
  const confirmation = at('transfer');

  function message(speaker, text) {
    const line = document.createElement('p');
    const label = document.createElement('strong');
    label.textContent = speaker === 'visitor' ? 'Sen' : 'Odak Asistanı';
    line.className = 'odak-chat-line';
    line.dataset.speaker = speaker;
    line.append(label, document.createTextNode(text));
    log.append(line);
    if (log.children.length > 24) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  function summarize(end, availability, participationNote) {
    ready = Boolean(availability?.available && end && !draft.later &&
      ['area', 'date', 'time', 'minutes', 'party'].every((field) => draft[field] != null));
    confirmation.hidden = !ready;
    confirmation.disabled = !ready;
    at('edit').hidden = !ready;
    const summary = at('summary');
    summary.replaceChildren();
    for (const [label, value] of Object.entries({
      Alan: draft.area && floors[draft.area] + ' · ' + names[draft.area],
      Tarih: draft.date && formattedDate(draft.date), Başlangıç: draft.time,
      Bitiş: end && (end.date !== draft.date ? formattedDate(end.date) + ' · ' : '') + end.time,
      Süre: draft.minutes && draft.minutes + ' dk', Kişi: draft.party,
    })) {
      const item = document.createElement('div');
      const name = document.createElement('dt');
      const detail = document.createElement('dd');
      name.textContent = label;
      detail.textContent = value || '—';
      item.dataset.empty = value ? 'false' : 'true';
      item.append(name, detail);
      summary.append(item);
    }
    const card = panel.querySelector('.odak-chat-draft');
    if (card) {
      card.dataset.state = ready ? 'ready'
        : (Object.values(draft).some(Boolean) || availability || participationNote) ? 'partial' : 'empty';
    }
    at('availability').textContent = participationNote || (availability ? 'Son kontrol ' +
      new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', timeStyle: 'short' }).format(new Date(availability.checkedAt)) +
      (availability.available ? ' · Uygun görünüyor, yer ayrılmadı.' : ' · Uygun yer bulunamadı.') : '');
  }

  function reset(greet) {
    request?.abort();
    request = null;
    clearTimeout(reviewTimer);
    input.readOnly = false;
    if (session && ['groq', 'gemini'].includes(mode)) {
      fetch('/api/assistant/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session }), keepalive: true }).catch(() => {});
    }
    session = crypto.randomUUID();
    draft = empty();
    pending = null;
    earlier = [];
    log.replaceChildren();
    input.value = '';
    status.textContent = '';
    errorNotice.textContent = '';
    input.removeAttribute('aria-invalid');
    at('options').replaceChildren();
    sending.disabled = mode === 'off';
    if (greet) {
      message('assistant', welcome);
      choice('Alan önerisi al', () => send('Çalışma alanları arasından nasıl seçim yapabilirim?'));
      choice('Alanları tanı', () => send('Çalışma alanları arasındaki farklar nelerdir?'));
    }
    summarize();
  }

  function expireLater() {
    clearTimeout(reviewTimer);
    reviewTimer = setTimeout(() => {
      reset(false);
      status.textContent = 'Sohbet 20 dakika kullanılmadığı için temizlendi.';
    }, 20 * 60 * 1000);
  }

  async function send(text = input.value) {
    if (request || mode === 'off' || !text.trim()) return;
    const turn = new AbortController();
    request = turn;
    expireLater();
    sending.disabled = true;
    confirmation.disabled = true;
    input.value = text;
    input.readOnly = true;
    errorNotice.textContent = '';
    input.removeAttribute('aria-invalid');
    status.textContent = 'Odak Asistanı yanıt hazırlıyor…';
    try {
      const response = await fetch('/api/assistant/turn', { method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.any([turn.signal, AbortSignal.timeout(mode === 'gemini' ? 65000 : 38000)]),
        body: JSON.stringify({ session, message: text, draft, pending, earlier }) });
      const outcome = await response.json();
      if (request !== turn) return;
      if (!response.ok) {
        if (outcome.error?.code === 'assistant_privacy') input.setAttribute('aria-invalid', 'true');
        const seconds = outcome.error?.retryAfter;
        errorNotice.textContent = (outcome.error?.message || 'Asistan şu anda kullanılamıyor.') +
          (seconds ? ' Yaklaşık ' + (seconds < 60 ? seconds + ' saniye' : Math.ceil(seconds / 60) + ' dakika') +
            ' sonra tekrar deneyebilirsin.' : '') + ' Taslağın korundu.';
        return;
      }
      input.value = '';
      earlier = [...earlier, text.slice(0, 600)].slice(-4);
      at('options').replaceChildren();
      message('visitor', text);
      draft = outcome.draft;
      pending = outcome.pending || outcome.missing[0] || null;
      message('assistant', outcome.reply);
      summarize(outcome.end, outcome.availability, outcome.participationNote);
      if (outcome.pending?.startsWith('party:')) {
        choice('Evet, ' + outcome.pending.split(':')[1] + ' kişi', () => send('Evet'));
        choice('Hayır, değiştireceğim', () => send('Hayır'));
      }
      if (outcome.missing.includes('participation')) {
        choice('Ortak başlangıç seç', () => send('Ortak başlangıç istiyorum'));
        choice('Yalnızca kendim için', () => send('Yalnızca ben, kendi çalışma planım'));
      }
      for (const plan of outcome.alternatives) {
        choice(names[plan.area] + ' · ' + plan.time, () => {
          send(names[plan.area] + ' alanını seçiyorum. Tarih ' + plan.date + ', başlangıç ' + plan.time + '.');
        });
      }
    } catch {
      if (request === turn) errorNotice.textContent = 'Bağlantı kurulamadı. Mesajın ve taslağın duruyor. Yeniden gönderebilirsin.';
    } finally {
      if (request === turn) {
        request = null;
        sending.disabled = false;
        confirmation.disabled = !ready || Boolean(errorNotice.textContent);
        input.readOnly = false;
        status.textContent = '';
      }
    }
  }

  function choice(text, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.onclick = action;
    at('options').append(button);
  }
  at('mode').textContent = 'Asistan durumu kontrol ediliyor…';
  input.disabled = sending.disabled = true;
  fetch('/api/assistant/status', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    .then((response) => response.json()).then((data) => {
      mode = ['mock', 'groq', 'gemini'].includes(data.mode) ? data.mode : 'off';
      at('mode').textContent = mode === 'mock' ? 'Yerel test · Taklit sağlayıcı' :
        ['groq', 'gemini'].includes(mode) ? 'Odak 10,5 Yapay Zekâ Asistanı · Kişisel bilgi paylaşma' : 'Yapay zekâ bağlantısı kapalı';
      input.disabled = sending.disabled = mode === 'off';
    }).catch(() => { at('mode').textContent = 'Asistana bağlanılamadı. Klasik form kullanılabilir.'; });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      send();
    }
  });
  sending.onclick = () => send();
  at('new').onclick = () => {
    if ((log.children.length > 1 || input.value || ready) &&
        !window.confirm('Yeni sohbet açılırsa bu görüşme ve taslak silinir. Devam edilsin mi?')) return;
    reset(true);
    input.focus();
  };
  at('edit').onclick = () => {
    input.focus();
    if (!input.value) input.placeholder = 'Örneğin “Saati 16.00 olarak değiştir.”';
  };
  confirmation.onclick = () => { if (ready && !request) approve(draft); };
  reset(true);
  return panel;
}
