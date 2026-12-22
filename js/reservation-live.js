import { reservationError, focusReservationField } from './reservation-errors.js';
import { entryCards } from './reservation-cards.js';
import { alanOner } from './assistant.js';
import { mountChat } from './reservation-chat.js';
import { participantsUi } from './reservation-participants.js';
import { areaDetails, cancellationMessage, contactEmail, durationNotice, quietNotice } from './reservation-rules.js';

const byId = (name) => document.getElementById(name);
const app = byId('rez-uygulama');
const form = byId('rez-form');
const participants = participantsUi();
const steps = [...form.querySelectorAll('[data-adim]')];
const fields = ['tarih', 'saat', 'sure', 'kisi', 'ad', 'ulasim'];
const proceed = byId('rez-ileri');
const banner = byId('rez-db-durum');
const timer = byId('rez-db-sure');
const reference = byId('rez-db-referans');
const areaList = new Map();
const storageKey = 'odak-reservation-reference';
const statuses = {
  held: 'Uygun yer bulundu ve geçici olarak ayrıldı.',
  pending: 'Yönetici onayı bekleniyor.',
  confirmed: 'Rezervasyonun onaylandı.',
  cancelled: cancellationMessage,
  expired: 'Süre doldu. Yer artık sana ayrılmış değil.',
};
const timeZone = 'Europe/Istanbul';
const formatter = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone });
const statusClock = new Intl.DateTimeFormat('tr-TR', { timeStyle: 'medium', timeZone });
const dateFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
let step = 0;
let record;
let retry;
let busy = false;
let anchor;
let checkedExpiry;
let areasReady = false;
let loadingFailed = false;
let restoring = false;
const mailReference = /^#giris-karti=([0-9a-f-]{36})$/i.exec(location.hash)?.[1];
let linkedReference = mailReference;
let statusCheckedAt;
let polling = false;
let cardReference;
const chatEnabled = document.querySelector('meta[name="odak-assistant"]')?.content === 'enabled';
const aiMode = app.querySelector('input[name="yontem"][value="asistan"]');
const chat = chatEnabled ? mountChat(byId('rez-sohbet-sablon'), approveChat) : null;
const aiFlow = () => Boolean(chat && aiMode.checked);

function remembered(value) {
  try {
    if (value === undefined) return sessionStorage.getItem(storageKey);
    if (value) sessionStorage.setItem(storageKey, value);
    else sessionStorage.removeItem(storageKey);
  } catch { return null; }
}

function notify(message, error = false) {
  banner.textContent = message;
  if (message === cancellationMessage) {
    const link = document.createElement('a');
    link.href = contactEmail ? 'mailto:' + contactEmail : 'iletisim.html';
    link.textContent = contactEmail || 'İletişim';
    banner.append(link, contactEmail ? ' adresinden bize ulaşabilirsiniz.' : ' sayfamız üzerinden bize ulaşabilirsiniz.');
  }
  banner.dataset.error = error;
}

async function api(path, method = 'GET', data, key) {
  let response;
  const start = performance.now();
  try {
    response = await fetch('/api/' + path, {
      method, cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(7000),
      headers: { ...(data && { 'Content-Type': 'application/json' }), ...(key && { 'Idempotency-Key': key }) },
      ...(data && { body: JSON.stringify(data) }),
    });
  } catch { throw new Error('Sistem bağlantı hatası. Bağlantını kontrol edip yeniden dene.'); }
  const serverTime = Date.parse(response.headers.get('X-Odak-Server-Time'));
  if (Number.isFinite(serverTime)) {
    anchor = { time: serverTime, tick: performance.now(), overhead: performance.now() - start };
    byId('tarih').min = dateFormatter.format(serverTime);
  }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Yerel rezervasyon API’si kullanılamıyor. Test sunucusunu kontrol et.');
  }
  const result = await response.json();
  if (!response.ok) {
    const error = new Error((result.error?.message || 'Sistem bağlantı hatası.') +
      (result.error?.code === 'no_available_place' ? ' Başka bir saat veya alan seçip yeniden sorgulayabilirsin.' : ''));
    error.status = response.status;
    throw error;
  }
  return result;
}

function selected() { return form.querySelector('input[name="alan"]:checked')?.value || ''; }
function displaySummary() {
  const area = record?.area || selected();
  const rows = {
    alan: areaList.get(area)?.name || 'Seçilmedi',
    basla: record ? formatter.format(new Date(record.starts_at)) : (byId('tarih').value && byId('saat').value ?
      byId('tarih').value + ' · ' + byId('saat').value : 'Belirlenmedi'),
    bitis: record ? formatter.format(new Date(record.ends_at)) : 'Belirlenmedi',
    sure: record ? (Date.parse(record.ends_at) - Date.parse(record.starts_at)) / 3600000 + ' saat' :
      byId('sure').value ? byId('sure').value + ' saat' : 'Belirlenmedi',
    kisi: record?.party_size || byId('kisi').value || 'Belirlenmedi',
    yer: record?.place_code || 'Atanmadı',
  };
  for (const [key, value] of Object.entries(rows)) app.querySelector('[data-ozet="' + key + '"]').textContent = value;
}

function secondsLeft() {
  if (!record?.expires_at || !anchor) return null;
  return Math.max(0, Math.ceil((Date.parse(record.expires_at) - anchor.time -
    (performance.now() - anchor.tick) - anchor.overhead) / 1000));
}

function render(focus = false) {
  for (const [index, section] of steps.entries()) section.hidden = index !== step;
  const mode = app.querySelector('input[name="yontem"]:checked').value;
  const chatting = Boolean(chat && mode === 'asistan' && step === 0);
  form.dataset.chat = chatting ? 'active' : 'off';
  app.dataset.chat = form.dataset.chat;
  if (chat) { chat.hidden = !chatting; chat.inert = busy; }
  byId('rez-asistan').hidden = mode !== 'asistan' || Boolean(chat);
  byId('rez-aktar').hidden = step !== 0 || mode !== 'asistan' || Boolean(chat);
  const ai = aiFlow();
  const progress = byId('rez-ai-progress');
  progress.hidden = !ai;
  for (const [index, item] of [...progress.children].entries()) {
    if (index === (step === 4 ? 2 : step === 2 ? 1 : 0)) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  }
  byId('rez-adim').hidden = ai;
  const method = app.querySelector('.rez-yontem');
  method.hidden = ai && step > 0;
  method.disabled = busy;
  app.dataset.aiContact = ai && step === 2 ? 'true' : 'false';
  const contactPlan = byId('rez-ai-contact-plan');
  contactPlan.hidden = !(ai && step === 2 && record);
  contactPlan.textContent = contactPlan.hidden ? '' : [
    areaList.get(record.area)?.name, formatter.format(new Date(record.starts_at)),
    'Bitiş ' + formatter.format(new Date(record.ends_at)), record.party_size + ' kişi',
  ].join(' · ');
  byId('rez-adim').textContent = step === 4 ? 'Talep durumu' :
    'Adım ' + (step + 1) + ' / 4 · ' + ['Çalışma alanı', 'Zaman ve kişi sayısı', 'İletişim bilgisi', 'Talep özeti'][step];
  byId('rez-geri').hidden = step === 0 || step === 4;
  byId('rez-yeni').hidden = step !== 4;
  byId('rez-db-yenile').hidden = !loadingFailed && !restoring && !record;
  const updated = byId('rez-db-guncelleme');
  updated.hidden = !record || !statusCheckedAt;
  if (!updated.hidden) updated.textContent = 'Son durum kontrolü: ' + statusClock.format(statusCheckedAt);
  byId('rez-db-yenile').textContent = loadingFailed ? 'Alanları yeniden yükle' : 'Durumu güncelle';
  byId('rez-db-iptal').hidden = record?.status !== 'held';
  proceed.hidden = chatting || step === 4;
  proceed.textContent = ['Devam et', 'Uygunluğu kontrol et ve yer ayır', 'Özeti incele', 'Rezervasyonu tamamla'][step] || '';
  if (ai && step === 2) proceed.textContent = 'Rezervasyon talebini gönder';
  byId('rez-geri').textContent = ai && step === 2 ? 'Bilgileri değiştir' : 'Geri';
  const notice = byId('rez-ai-result');
  notice.hidden = !ai || !['pending', 'confirmed'].includes(record?.status);
  notice.textContent = record?.status === 'pending' ? 'Rezervasyon talebin alındı.' :
    record?.status === 'confirmed' ? 'Rezervasyonun onaylandı.' : '';
  proceed.disabled = busy || !areasReady || restoring || (step >= 2 && secondsLeft() === 0);
  byId('rez-db-yenile').disabled = busy;
  byId('rez-db-iptal').disabled = busy;
  byId('rez-geri').disabled = busy;
  byId('rez-yeni').disabled = busy;
  byId('rez-aktar').disabled = busy;
  reference.hidden = !record || step !== 4;
  reference.textContent = reference.hidden ? '' : 'Talep referansı: ' + record.reference;
  displaySummary();
  updateTimer(false);
  if (focus) steps[step].querySelector('h2').focus();
}

function updateTimer(refresh = true) {
  const left = secondsLeft();
  timer.hidden = !['held', 'pending'].includes(record?.status) || left === null;
  if (timer.hidden) return;
  if (left === 0) {
    timer.textContent = 'Gösterilen süre doldu. Durumu sistemden doğrula.';
    if (step >= 2) proceed.disabled = true;
    if (refresh && !busy && record.expires_at !== checkedExpiry) {
      checkedExpiry = record.expires_at;
      run('Durum doğrulanıyor…', () => refreshRecord(true), true);
    }
    return;
  }
  timer.textContent = (record.status === 'held' ? 'Yer tutma süresi: ' : 'Onay için kalan süre: ') +
    Math.floor(left / 60) + ' dk ' + String(left % 60).padStart(2, '0') + ' sn';
}

async function run(message, action, preserve = false) {
  if (busy) return;
  busy = true;
  form.setAttribute('aria-busy', 'true');
  document.activeElement?.matches('#rez-ileri,#rez-db-yenile,#rez-db-iptal,#rez-geri,#rez-yeni') &&
    document.activeElement.blur();
  if (message) notify(message);
  for (const field of form.querySelectorAll('input')) field.disabled = true;
  render();
  try { await action(); }
  catch (error) { notify(error.message || 'Sistem bağlantı hatası.', true); banner.tabIndex = -1; banner.focus(); }
  finally {
    busy = false;
    form.removeAttribute('aria-busy');
    for (const field of form.querySelectorAll('input')) field.disabled = field.name === 'alan' && !areaList.has(field.value);
    render();
    if (!preserve && document.activeElement === document.body) {
      if (step === 4) steps[step].querySelector('h2').focus();
      else if (!proceed.disabled) proceed.focus();
    }
  }
}

async function updateCards(next) {
  const section = byId('rez-entry');
  const list = byId('rez-entry-list');
  if (next?.status !== 'confirmed') {
    cardReference = null;
    section.hidden = true;
    list.replaceChildren();
    return;
  }
  if (cardReference === next.reference) return;
  cardReference = next.reference;
  try {
    const { cards } = await api('reservations/' + next.reference + '/entry-cards');
    if (cardReference !== next.reference || record?.status !== 'confirmed') return;
    list.replaceChildren(entryCards(cards));
    section.hidden = !cards.length;
  } catch {
    if (cardReference === next.reference) {
      cardReference = null;
      list.textContent = 'Giriş kartları yüklenemedi. Durumu güncelleyip yeniden dene.';
      section.hidden = false;
    }
  }
}

function showRecord(next, focus = false) {
  record = next;
  statusCheckedAt = new Date(anchor?.time || Date.now());
  if (next.status === 'held') {
    participants.count(next.party_size);
    byId('rez-iletisim-notu').textContent = 'Ad ve iletişim bilgini gir. Bilgilerin yalnızca rezervasyonunu yönetmek için kullanılır.' +
      (next.party_size > 1 ? ' Her katılımcı kendi giriş kartını aldığı için herkesin adı ve iletişim bilgisi gerekir.' : '');
  }
  if (next.status === 'held') step = Math.max(2, Math.min(step, 3));
  else step = 4;
  remembered(next.reference);
  updateCards(next);
  try { sessionStorage.setItem(storageKey + '-method', aiFlow() ? 'asistan' : 'klasik'); } catch { /* storage optional */ }
  notify(next.status === 'pending' && !aiFlow() ? 'Talep alındı. ' + statuses.pending : statuses[next.status]);
  render(focus);
}

async function refreshRecord(focus = false) {
  const id = linkedReference || record?.reference || remembered();
  if (!id) return;
  try {
    const next = await api('reservations/' + id);
    if (restoring) {
      restorePlan(next);
      try { if (chat && sessionStorage.getItem(storageKey + '-method') === 'asistan') aiMode.checked = true; }
      catch { /* storage optional */ }
    }
    restoring = false;
    linkedReference = undefined;
    if (mailReference && location.hash.startsWith('#giris-karti=')) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    showRecord(next, focus && record?.status !== next.status);
  } catch (error) {
    if (!restoring || ![401, 404].includes(error.status)) throw error;
    if (!linkedReference) remembered(null);
    const fromEmail = Boolean(linkedReference);
    linkedReference = undefined;
    restoring = false;
    notify(fromEmail ? 'Giriş kartlarını görmek için rezervasyonu yaptığın tarayıcıyı aç.' :
      'Önceki kayıt bu oturumda açılamadı. Yeni bir plan oluşturabilirsin.');
  }
}

async function release() {
  if (record?.status !== 'held') return;
  const current = await api('reservations/' + record.reference, 'DELETE');
  remembered(null);
  record = { ...record, status: current.status, expires_at: null, place_code: null };
  statusCheckedAt = new Date(anchor?.time || Date.now());
  retry = null;
}

function validation(errors) {
  let first;
  for (const id of fields) {
    const field = byId(id);
    if (['ad', 'ulasim'].includes(id) && !errors[id]) continue;
    reservationError(field, errors[id]);
    if (errors[id]) first ??= field;
  }
  focusReservationField(first);
  return !first;
}

function planValidation() {
  const errors = {};
  const date = byId('tarih').value;
  const time = byId('saat').value;
  const minutes = Number(byId('sure').value) * 60;
  const party = Number(byId('kisi').value);
  if (!date) errors.tarih = 'Tarihi seç.';
  else if (byId('tarih').min && date < byId('tarih').min) errors.tarih = 'Geçmiş bir tarih seçemezsin.';
  if (!time) errors.saat = 'Başlangıç saatini seç.';
  else if (date && !errors.tarih && Date.parse(date + 'T' + time + ':00+03:00') <=
      (anchor ? anchor.time + performance.now() - anchor.tick : Date.now()))
    errors.saat = 'Başlangıç saati geçmişte kaldı. Gelecekteki bir saat seç.';
  if (minutes < 30 || minutes > 240 || minutes % 30) errors.sure = minutes > 240 ? durationNotice : '0,5 ile 4 saat arasında, yarım saatlik bir süre gir.';
  const max = Number(byId('kisi').max);
  if (!Number.isInteger(party) || party < 1 || party > max) errors.kisi =
    selected() === 'iki' ? quietNotice : 'Bu alanda yeterli kapasite yok. En fazla ' + max + ' kişi girebilirsin.';
  return { errors, plan: { area: selected(), date, time, minutes, party } };
}

function readPlan() {
  const { errors, plan } = planValidation();
  return validation(errors) ? plan : null;
}

function updateCapacity(code) {
  const input = byId('kisi');
  const max = code === 'iki' ? 1 : areaList.get(code)?.max_party || 30;
  const adjusted = code === 'iki' && Number(input.value) > 1;
  input.readOnly = code === 'iki';
  if (code === 'iki') input.value = '1';
  input.max = max;
  byId('rez-kisi-bilgi').textContent = code === 'iki' ? quietNotice +
    (adjusted ? ' Kişi sayısı 1 olarak güncellendi.' : '') : '';
  byId('kisi-kural').textContent = code === 'iki' ? quietNotice : 'Bu seçim için en fazla ' + max + ' kişi.';
}

function setSelection(code) {
  for (const radio of form.querySelectorAll('input[name="alan"]')) radio.checked = radio.value === code;
  updateCapacity(code);
  displaySummary();
}

function approveChat(draft) {
  if (step !== 0 || busy || !areasReady || !aiFlow() || draft.later || !areaList.has(draft.area)) return;
  const { area, date, time, minutes, party } = draft;
  run('Planın uygunluğu yeniden kontrol ediliyor…', async () => {
    const held = await holdPlan({ area, date, time, minutes, party });
    restorePlan(held);
    showRecord(held, true);
  });
}

async function holdPlan(plan) {
  const fingerprint = JSON.stringify(plan);
  if (retry?.fingerprint !== fingerprint) {
    const availability = await api('availability', 'POST', plan);
    if (!availability.available)
      throw new Error('Uygun yer bulunamadı. Alanı veya saati değiştirip yeniden deneyebilirsin.');
    retry = { fingerprint, key: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') };
  }
  try {
    const held = await api('holds', 'POST', plan, retry.key);
    retry = null;
    return held;
  } catch (error) {
    if (error.status && error.status < 500 && error.status !== 429) retry = null;
    throw error;
  }
}

async function submitHeld(data) {
  const submitted = await api('reservations/' + record.reference + '/submit', 'POST', { participants: data,
    marketingConsent: byId('rez-kampanya').checked });
  participants.clear();
  byId('rez-kampanya').checked = false;
  byId('rez-katilimci-ozet').textContent = '';
  showRecord(submitted, true);
}

function applyAreas(areas) {
  const container = app.querySelector('.rez-alanlar');
  for (const area of areas) {
    areaList.set(area.code, area);
    let radio = [...container.querySelectorAll('input')].find((node) => node.value === area.code);
    if (!radio) {
      const label = document.createElement('label');
      const text = document.createElement('strong');
      radio = document.createElement('input');
      label.className = 'rez-kat';
      Object.assign(radio, { type: 'radio', name: 'alan', value: area.code });
      const content = document.createElement('span');
      const note = document.createElement('small');
      content.append(radio, text, note);
      const image = container.querySelector('input[value="' + (area.code === 'bahce' ? 'zemin' : 'bir') + '"]')
        ?.closest('label').querySelector('img')?.cloneNode();
      if (image) label.append(image);
      label.append(content);
      container.append(label);
    }
    radio.closest('label').querySelector('strong').textContent = area.name;
    radio.closest('label').querySelector('small').textContent = areaDetails[area.code] || '';
  }
  for (const radio of container.querySelectorAll('input')) {
    radio.closest('label').hidden = !areaList.has(radio.value);
  }
  areasReady = areaList.size > 0;
}

function assignNew() {
  record = null;
  updateCards(null);
  statusCheckedAt = null;
  retry = null;
  remembered(null);
  form.reset();
  participants.clear();
  updateCapacity('');
  byId('rez-yanit').textContent = '';
  byId('alan-hata').textContent = '';
  validation({});
  step = 0;
  notify('');
  render(true);
}

function restorePlan(next) {
  setSelection(next.area);
  byId('tarih').value = dateFormatter.format(new Date(next.starts_at));
  byId('saat').value = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23' }).format(new Date(next.starts_at));
  byId('sure').value = (Date.parse(next.ends_at) - Date.parse(next.starts_at)) / 3600000;
  byId('kisi').value = next.party_size;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (busy || !areasReady) return;
  if (step === 0) {
    if (aiFlow()) return;
    if (!selected()) {
      const field = form.querySelector('input[name="alan"]:not(:disabled)');
      reservationError(field, 'Devam etmek için bir çalışma alanı seç.');
      focusReservationField(field);
      return;
    }
    step = 1;
    notify('');
    render(true);
  } else if (step === 1) {
    const plan = readPlan();
    if (!plan) return;
    run('Uygun yer aranıyor…', async () => showRecord(await holdPlan(plan), true));
  } else if (step === 2) {
    const data = participants.read();
    if (!data) return;
    if (aiFlow()) {
      if (record?.status === 'held' && secondsLeft() !== 0) run('Talep gönderiliyor…', () => submitHeld(data));
      return;
    }
    byId('rez-katilimci-ozet').textContent = 'Katılımcılar: ' + data.map((person) => person.name).join(', ');
    step = 3;
    render(true);
  } else if (step === 3 && record?.status === 'held' && secondsLeft() !== 0) {
    const data = participants.read(false);
    if (!data) return;
    run('Talep gönderiliyor…', () => submitHeld(data));
  }
});

form.addEventListener('input', ({ target }) => {
  if (target.name === 'alan') {
    for (const field of form.querySelectorAll('input[name="alan"][aria-invalid]')) reservationError(field);
    byId('alan-hata').textContent = '';
    updateCapacity(target.value);
  }
  if (target.id === 'kisi' && selected() === 'iki' && Number(target.value) > 1) updateCapacity('iki');
  if (fields.includes(target.id)) {
    if (['tarih', 'saat', 'sure', 'kisi'].includes(target.id) && target.hasAttribute('aria-invalid'))
      reservationError(target, planValidation().errors[target.id]);
  }
  displaySummary();
});

function suggest(text) {
  const result = alanOner(text);
  byId('ihtiyac').value = '';
  if (areaList.has(result.alan)) {
    setSelection(result.alan);
    byId('rez-yanit').textContent = result.metin + ' Uygunluk, zamanı seçtiğinde veritabanından kontrol edilir.';
  } else byId('rez-yanit').textContent = result.alan ? 'Önerilen alan şu anda listede yok. Açık alanlardan birini seç.' : result.metin;
}

for (const button of form.querySelectorAll('[data-ihtiyac]')) button.onclick = () => { if (!busy) suggest(button.dataset.ihtiyac); };
byId('ihtiyac-yanitla').onclick = () => { if (!busy) suggest(byId('ihtiyac').value); };
byId('ihtiyac').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); if (!busy) suggest(event.target.value); }
});
app.querySelector('.rez-yontem').addEventListener('change', () => {
  if (step === 1 && aiFlow()) { step = 0; validation({}); }
  render();
});
byId('rez-aktar').onclick = () => {
  app.querySelector('input[name="yontem"][value="klasik"]').checked = true;
  render(true);
};
byId('rez-geri').onclick = () => {
  if (step === 2 && record?.status === 'held') {
    run('Önceki yer tutma bırakılıyor…', async () => {
      await release();
      record = null;
      step = aiFlow() ? 0 : 1;
      notify(aiFlow() ? 'Önceki yer bırakıldı. Sohbette planı değiştirebilirsin.' :
        'Önceki yer bırakıldı. Planı düzenleyip yeniden uygunluk sorgula.');
      render(!aiFlow());
      if (aiFlow()) byId('odak-chat-message').focus();
    });
  } else { step -= 1; validation({}); render(true); }
};
byId('rez-db-iptal').onclick = () => run('Yer tutma iptal ediliyor…', async () => {
  await release();
  step = 4;
  notify(statuses[record.status]);
  render(true);
});
byId('rez-db-yenile').onclick = () => loadingFailed ? loadAreas() :
  run('Durum sorgulanıyor…', () => refreshRecord(), true);
byId('rez-yeni').onclick = assignNew;

function initialize() {
  document.querySelector('.rez-giris p').textContent =
    'Çalışma alanını ve saat aralığını seç, yerini birkaç adımda ayırt.';
  byId('rez-mod-notu').textContent = 'Ön rezervasyon sistemi · Ödeme girişte yapılır, saatlik ücret yoktur. Seçtiğin alana göre en uygun masa otomatik atanır.';
  const paketAdlari = { cay: 'Giriş + Çay (150 TL)', filtre: 'Giriş + Filtre Kahve (180 TL)', ozel: 'Giriş + Özel Kahve (220 TL)' };
  const paketAnahtari = new URLSearchParams(location.search).get('paket');
  if (Object.hasOwn(paketAdlari, paketAnahtari)) {
    byId('rez-mod-notu').textContent = `Seçilen giriş paketi: ${paketAdlari[paketAnahtari]} · Ödeme girişte yapılır, saatlik ücret yoktur. Seçtiğin alana göre en uygun masa otomatik atanır.`;
  }
  byId('rez-zaman-notu').textContent = 'Saatler cihazının yerel saatine göredir. 7/24 her saat aralığı için rezervasyon yapılabilir. Yer, geçici ayırma başarılı olduğunda tutulur.';
  byId('rez-iletisim-notu').textContent = 'Ad ve iletişim bilgini gir. Bilgilerin yalnızca rezervasyonunu yönetmek için kullanılır.';
  byId('rez-onizleme-notu').textContent = 'Alanı ve zamanı özette kontrol et. Talep gönderildiğinde yönetici onayı beklenir.';
  byId('rez-sonuc-notu').textContent = 'Talebin yönetici onayından sonra kesinleşir.';
  byId('sonuc-baslik').textContent = 'Rezervasyon özeti';
  byId('rez-not-alani').hidden = true;
  Object.assign(byId('sure'), { min: 0.5, max: 4, step: 0.5 });
  Object.assign(byId('kisi'), { min: 1, max: 30, step: 1 });
  app.querySelector('[data-ozet="yer"]').previousElementSibling.textContent = 'Atanan yer';
  byId('sure-kural').textContent = durationNotice;
  updateCapacity('');
  app.inert = false;
  byId('rez-yukleme').hidden = true;
  render();
}

function loadAreas() {
  run('Aktif çalışma alanları yükleniyor…', async () => {
    loadingFailed = true;
    const { areas } = await api('areas');
    loadingFailed = false;
    applyAreas(areas);
    notify(areasReady ? '' : 'Şu anda etkin çalışma alanı yok.');
    const id = linkedReference || remembered();
    if (id && /^[0-9a-f-]{36}$/.test(id)) {
      restoring = true;
      await refreshRecord();
    }
  }, true);
}

initialize();
loadAreas();
setInterval(updateTimer, 1000);

async function pollStatus() {
  if (document.hidden || busy || polling || step !== 4 || !['pending', 'confirmed'].includes(record?.status)) return;
  polling = true;
  const before = record;
  try {
    const latest = await api('reservations/' + before.reference);
    if (record !== before || busy) return;
    if (latest.status !== before.status) showRecord(latest);
    else {
      statusCheckedAt = new Date(anchor?.time || Date.now());
      byId('rez-db-guncelleme').textContent = 'Son durum kontrolü: ' + statusClock.format(statusCheckedAt);
      if (banner.dataset.error === 'true') notify(statuses[latest.status]);
    }
  } catch {
    if (record === before && !busy) notify('Son durum doğrulanamadı. Bağlantı geldiğinde yeniden denenecek.', true);
  } finally { polling = false; }
}

setInterval(pollStatus, 12000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pollStatus(); });
