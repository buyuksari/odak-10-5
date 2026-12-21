const $ = (id) => document.getElementById(id);
const panel = $('panel');
const detail = $('detail');
const states = { held: 'Geçici tutma', pending: 'Onay bekliyor', confirmed: 'Onaylandı', cancelled: 'İptal edildi', expired: 'Süresi doldu' };
const titles = { overview: 'Genel bakış', reservations: 'Rezervasyonlar', calendar: 'Rezervasyon takvimi',
  inventory: 'Çalışma alanı ve kapasite', settings: 'Sistem ayarları', history: 'İşlem geçmişi', checkin: 'Giriş kontrolü', admins: 'Yöneticiler' };
const actions = { reservation_confirmed: 'Rezervasyon onaylandı', reservation_cancelled: 'Rezervasyon iptal edildi',
  add_place: 'Çalışma yeri eklendi', edit_place: 'Çalışma yeri düzenlendi', toggle_area: 'Alan durumu değişti', save_settings: 'Süre ayarları değişti',
  admin_added: 'Yönetici eklendi', admin_activated: 'Yönetici yetkisi etkinleştirildi', admin_deactivated: 'Yönetici yetkisi kaldırıldı' };
const zone = 'Europe/Istanbul';
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('tr-TR', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' });
const date = (value) => value ? timeFormat.format(new Date(value)) : '—';
const today = () => dayFormat.format(new Date());
let page = 'overview';
let generation = 0;
let authenticated = false;
let authenticationVersion = 0;
let submitting = false;
let autoBusy = false;
let reading = false;
let appliedFilter = null;
const clock = new Intl.DateTimeFormat('tr-TR', { timeZone: zone, timeStyle: 'medium' });
const markUpdated = () => { $('last-update').textContent = 'Son güncelleme ' + clock.format(new Date()); };
function statusBadge(value) {
  const label = element('span', states[value] || value);
  label.className = 'status-tag status-' + value;
  return label;
}
function occupancy(row) {
  const capacity = row.unit === 'seats' ? row.seat_capacity : row.places;
  const used = row.unit === 'seats' ? row.occupied_seats : row.occupied;
  const value = capacity ? Math.round(used / capacity * 100) : 0;
  if (!capacity) return element('span', 'Etkin yer yok');
  const wrap = element('div');
  wrap.className = 'occupancy';
  const meter = element('meter');
  meter.min = 0;
  meter.max = 100;
  meter.value = value;
  meter.setAttribute('aria-label', row.name + ' doluluk oranı');
  wrap.append(meter, element('span', value + '%'));
  return wrap;
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(text, action) {
  const node = element('button', text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}
function notify(text, error = false) {
  $('notice').classList.toggle('error', error);
  $('notice').textContent = text;
}
function session(active) {
  authenticated = active;
  authenticationVersion++;
  generation++;
  $('login').hidden = active;
  $('dashboard').hidden = !active;
  $('logout').hidden = !active;
  $('login-form').hidden = false;
  $('mfa-form').hidden = true;
  $('mfa-enrollment').hidden = true;
  $('mfa-qr').removeAttribute('src');
  $('mfa-secret').textContent = '';
  if (!active) {
    panel.replaceChildren();
    $('detail-data').replaceChildren();
    $('detail-actions').replaceChildren();
    if (detail.open) detail.close();
  }
}
async function api(path, method = 'GET', data) {
  const version = authenticationVersion;
  let response;
  try {
    response = await fetch('/api/manage' + path, {
      method, cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(8000),
      ...(data ? { body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } } : {}),
    });
  } catch { throw new Error('Bağlantı kurulamadı. Yeniden dene.'); }
  if (version !== authenticationVersion) throw new Error('Oturum değişti. İşlemi yeniden başlat.');
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && authenticated) {
      session(false);
      $('login-form').elements.email.focus();
      notify('Oturum sona erdi. Yeniden giriş yap.', true);
      throw new Error('Oturum sona erdi. Yeniden giriş yap.');
    }
    const error = new Error(result?.error?.message || 'İşlem tamamlanamadı.');
    error.status = response.status;
    throw error;
  }
  return result;
}
async function act(control, task, onError = (error) => notify(error.message, true)) {
  if (control.disabled) return;
  control.disabled = true;
  try { await task(); } catch (error) { onError(error); } finally { control.disabled = false; }
}
function table(columns, rows, empty = 'Gösterilecek kayıt yok.') {
  if (!rows.length) return element('p', empty);
  const wrap = element('div');
  wrap.className = 'table-wrap';
  const table = element('table');
  table.setAttribute('role','table');
  const head = table.createTHead();
  head.setAttribute('role','rowgroup');
  const header = head.insertRow();
  header.setAttribute('role','row');
  for (const label of columns) {
    const th = element('th', label);
    th.scope = 'col';
    th.setAttribute('role','columnheader');
    header.append(th);
  }
  const body = table.createTBody();
  body.setAttribute('role','rowgroup');
  for (const row of rows) {
    const tr = body.insertRow();
    tr.setAttribute('role','row');
    row.forEach((value, index) => {
      const cell = tr.insertCell();
      cell.setAttribute('role','cell');
      cell.dataset.label = columns[index];
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value;
    });
  }
  wrap.append(table);
  return wrap;
}
function field(label, name, type, value = '', choices) {
  const wrapper = element('label', label);
  const control = element(choices ? 'select' : 'input');
  control.name = name;
  control.id = name;
  if (choices) for (const [key, text] of choices) control.append(new Option(text, key));
  else control.type = type;
  control.value = value;
  wrapper.append(control);
  return wrapper;
}
function onForm(form, task) {
  form.onsubmit = (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    act(event.submitter, () => task(values));
  };
}
function metrics(data) {
  const list = element('dl');
  list.className = 'metrics';
  for (const [label, value] of data) {
    const item = element('div');
    if (label === states.pending) item.className = 'metric-priority';
    item.append(element('dt', label), element('dd', value));
    list.append(item);
  }
  return list;
}
async function overview() {
  const data = await api('/overview');
  const node = element('div');
  node.append(metrics([['Bugünkü talepler', data.today_requests], ...Object.entries(states).map(([key, label]) => [label, data.states[key] || 0])]),
    element('h2', 'Kat doluluğu'),
    element('p', date(data.at) + ' · Anlık doluluk ortak alanlarda kişi, toplantı odalarında oda, sessiz alanda tek kişilik masa üzerinden hesaplanır.'),
    table(['Alan', 'Ölçü ve kapasite', 'Doluluk'], data.occupancy.map((row) =>
      [row.name,
        row.unit === 'seats' ? row.occupied_seats + ' / ' + row.seat_capacity + ' kişi' +
          (row.code === 'bir' ? ' · ' + row.places + ' masa' : '') :
          row.occupied + ' / ' + row.places + (row.unit === 'rooms' ? ' oda' : ' tek kişilik masa'),
        occupancy(row)])),
    element('h2', 'Yaklaşan rezervasyonlar'),
    table(['Başlangıç', 'Kat', 'Yer', 'Durum', 'Kayıt'], data.upcoming.map((row) =>
      [date(row.starts_at), row.area_name, row.place, statusBadge(row.status), detailButton(row.reference)])));
  return node;
}
function detailButton(ref) {
  const control = button('Detayı aç', () => act(control, () => openDetail(ref)));
  control.setAttribute('aria-label', 'Detayı aç · ' + ref);
  return control;
}
function reservationTable(rows) {
  return table(['Başlangıç', 'Bitiş', 'Kat', 'Yer', 'Kişi', 'Durum', 'Kayıt'], rows.map((row) => [
    date(row.starts_at), date(row.ends_at), row.area_name, row.place, row.party_size, statusBadge(row.status), detailButton(row.reference),
  ]));
}
async function openDetail(ref) {
  const item = await api('/reservations/' + ref);
  const info = { 'Referans': item.reference, 'Kat ve yer': item.area_name + ' · ' + item.place,
    'Başlangıç': date(item.starts_at), 'Bitiş': date(item.ends_at),
    'Süre': (Date.parse(item.ends_at) - Date.parse(item.starts_at)) / 60000 + ' dk',
    'Kişi': item.party_size, 'Durum': states[item.status], 'Oluşturma': date(item.created_at),
    'Talep gönderimi': date(item.submitted_at), 'Onay süresi sonu': item.status === 'pending' ? date(item.hold_until) : '—',
    'İletişim': item.contact ? item.contact.name + ' · ' + item.contact.value : 'İletişim kaydı yok' };
  if (item.participants?.length) {
    delete info['İletişim'];
    for (const person of item.participants) {
      info[person.position === 1 ? 'Başvuran' : 'Katılımcı ' + person.position] =
        [person.name, person.value, person.alternate].filter(Boolean).join(' · ');
    }
  }
  $('detail-data').replaceChildren(...Object.entries(info).flatMap(([label, value]) => [element('dt', label), element('dd', value)]));
  const controls = $('detail-actions');
  const feedback = $('detail-status');
  const confirm = $('confirm');
  feedback.textContent = '';
  controls.replaceChildren();
  confirm.hidden = true;
  const labels = { confirm: 'Rezervasyonu onayla', cancel: 'Rezervasyonu iptal et' };
  for (const op of (item.status === 'pending' ? ['confirm', 'cancel'] : ['held','confirmed'].includes(item.status) ? ['cancel'] : [])) {
    const trigger = button(labels[op], () => {
      confirm.hidden = false;
      controls.hidden = true;
      $('confirm-message').textContent = op === 'confirm' ? 'Bu talebi onaylıyor musun?' : 'Bu kayıt iptal edilsin mi? Yer yeniden kullanılabilir olacak.';
      $('abort-action').onclick = () => { confirm.hidden = true; controls.hidden = false; trigger.focus(); };
      $('abort-action').focus();
      confirm.onsubmit = (event) => {
        event.preventDefault();
        act(event.submitter, async () => {
          const result = await api('/reservations/' + ref + '/' + op, 'POST');
          await openDetail(ref);
          feedback.textContent = states[result.status];
          $('close-detail').focus();
          await refresh(false);
        }, (error) => { feedback.textContent = error.message; });
      };
    });
    controls.append(trigger);
  }
  controls.hidden = false;
  if (!detail.open) { detail.showModal(); $('close-detail').focus(); }
}
$('close-detail').onclick = () => detail.close();
detail.addEventListener('close', () => $('detail-data').replaceChildren());

async function records(calendar) {
  const inventory = await api('/inventory');
  const node = element('div');
  const form = element('form');
  form.className = 'filters';
  const result = element('div');
  const areas = [['','Tümü'], ...inventory.map((entry) => [entry.code, entry.name])];
  form.append(field('Tarih', 'date', 'date', calendar ? today() : ''), field('Kat', 'area', null, '', areas));
  if (calendar) form.append(field('Görünüm', 'days', null, '1', [['1','Günlük'],['7','Haftalık']]));
  else form.append(field('Çalışma yeri', 'place', null, '', [['','Tümü'], ...inventory.flatMap((a) => a.places.map((x) => [x.code,x.code]))]),
    field('Durum', 'status', null, '', [['','Tümü'], ...Object.entries(states)]), field('Referans', 'reference', 'text'));
  form.append(element('button', calendar ? 'Takvimi göster' : 'Filtrele'));
  const load = async (values) => {
    reading = true;
    appliedFilter = values;
    try {
    const query = new URLSearchParams(Object.entries(values).filter(([, value]) => value));
    if (!calendar && !values.date && !values.reference) query.set('days', '7');
    const rows = await api('/reservations?' + query);
    result.replaceChildren();
    if (!calendar) result.append(reservationTable(rows));
    else {
      result.append(element('p', 'Türkiye saati. Bekleyen ve onaylanan kayıtlar, geçerli süreleri boyunca yeri tutar.'));
      const base = new Date((values.date || today()) + 'T00:00Z');
      for (let i=0; i<Number(values.days || 1); i++) {
        const day = new Date(+base + i*86400000).toISOString().slice(0,10);
        const start = Date.parse(day + 'T00:00:00+03:00');
        const displayed = rows.filter((row) => Date.parse(row.starts_at) < start+86400000 && Date.parse(row.ends_at)>start);
        result.append(element('h2', new Intl.DateTimeFormat('tr-TR',{ timeZone: 'UTC', dateStyle: 'full' }).format(new Date(day))),
          reservationTable(displayed));
      }
    }
    markUpdated();
    } finally { reading = false; }
  };
  node.refreshData = () => load(appliedFilter || Object.fromEntries(new FormData(form)));
  node.append(form, ...(calendar ? [] : [element('p', 'Tarih seçilmezse bugünden başlayan 7 gün listelenir.')]), result);
  onForm(form, load);
  for (const [key,value] of Object.entries(appliedFilter || {})) {
    if (form.elements[key]) form.elements[key].value = value;
  }
  await load(Object.fromEntries(new FormData(form)));
  return node;
}
async function inventory() {
  const entries = await api('/inventory');
  const node = element('div');
  node.append(element('p', 'Pasif kat veya yer yeni atamaya alınmaz.'));
  for (const area of entries) {
    const section = element('section');
    section.className = 'inventory-area';
    const head = element('div');
    head.className = 'inventory-head';
    const toggle = button(area.active ? 'Katı bakıma al' : 'Katı yeniden aç', () =>
      act(toggle, async () => { await api('/areas', 'PATCH', { area_id: area.id, active: !area.active });
        notify('Kat durumu güncellendi.'); await refresh(false); }));
    const livePlaces = area.places.filter((place) => place.active);
    const seatTotal = livePlaces.reduce((total, place) => total + place.capacity, 0);
    const units = { bir: ' masa · ' + seatTotal + ' kişi', toplanti: ' oda', iki: ' tek kişilik masa' };
    const capacityText = Object.hasOwn(units,area.code) ? livePlaces.length + units[area.code] : seatTotal + ' kişi';
    head.append(element('h2', area.name + (area.active ? '' : ' · Bakımda')), element('p',capacityText), toggle);
    const create = button('Çalışma yeri ekle', () => placeForm(editor, area.id));
    const editor = element('div');
    section.append(head, table(['Yer kodu','Kapasite','Durum','İşlem'], area.places.map((place) =>
      [place.code,place.capacity,place.active ? 'Aktif' : 'Pasif',button('Düzenle', () => placeForm(editor, area.id, place))])),
    create, editor);
    node.append(section);
  }
  return node;
}
function placeForm(target, area, place) {
  const form = element('form');
  form.className = 'filters';
  form.append(field('Yer kodu','code','text',place?.code),field('Kişi kapasitesi','capacity','number',place?.capacity || 1),
    field('Yer durumu','active',null,place?.active === false ? 'no' : 'yes',[['yes','Aktif'],['no','Pasif']]),
    element('button','Yeri kaydet'),button('Vazgeç', () => target.replaceChildren()));
  target.replaceChildren(form);
  form.elements.code.required = true;
  form.elements.code.maxLength = 32;
  form.elements.capacity.min = 1;
  form.elements.capacity.max = 30;
  form.elements.code.focus();
  onForm(form, async (data) => {
    await api('/places',place ? 'PATCH' : 'POST',{ ...(place ? { id: place.id } : { area_id: area }),
      code:data.code,capacity:Number(data.capacity),active:data.active === 'yes' });
    notify('Çalışma yeri kaydedildi.');
    await refresh(false);
  });
}
async function settings() {
  const values = await api('/settings');
  const node = element('div');
  const form = element('form');
  form.className = 'configuration';
  form.append(field('Geçici yer tutma (dakika)','checkout_minutes','number',values.checkout_minutes),
    field('Yönetici onayı (dakika)','approval_minutes','number',values.approval_minutes),element('button','Ayarları kaydet'));
  for (const [name,max] of [['checkout_minutes',60],['approval_minutes',10080]]) {
    Object.assign(form.elements[name],{ required:true,min:1,max,step:1 });
  }
  onForm(form, async (data) => {
    await api('/settings','PUT',{ checkout_minutes:Number(data.checkout_minutes),approval_minutes:Number(data.approval_minutes) });
    notify('Ayarlar kaydedildi. Mevcut bitiş süreleri korundu.');
    await refresh(false);
  });
  node.append(element('p','Yeni süreler sonraki tutma ve talep gönderme işlemlerinde kullanılır.'),form);
  return node;
}
async function history() {
  const rows = await api('/history');
  return table(['Zaman','İşlem','İlgili kayıt','Yönetici kimliği'],rows.map((row) =>
    [date(row.occurred_at),actions[row.action] || row.action,row.target,row.actor_id || 'Silinmiş hesap']));
}
async function admins() {
  const data = await api('/admins');
  const node = element('section');
  if (!data.enabled) {
    node.append(element('p', 'Yönetici hesabı oluşturma yalnızca güvenli Supabase yönetim bağlantısı etkin olduğunda kullanılabilir.'));
    return node;
  }
  const form = element('form');
  form.className = 'configuration';
  form.append(element('h2', 'Yeni yönetici ekle'),
    field('E-posta', 'new_admin_email', 'email'),
    field('Parola (en az 14 karakter)', 'new_admin_password', 'password'),
    element('button', 'Yönetici hesabı oluştur'));
  Object.assign(form.elements.new_admin_email, { required: true, maxLength: 254, autocomplete: 'off' });
  Object.assign(form.elements.new_admin_password, { required: true, minLength: 14, maxLength: 200, autocomplete: 'new-password' });
  onForm(form, async (values) => {
    try {
      await api('/admins', 'POST', { email: values.new_admin_email, password: values.new_admin_password });
      form.reset();
      notify('Yönetici hesabı oluşturuldu. İlk girişte doğrulama uygulaması kurulmalıdır.');
      await refresh(false);
    } finally { form.elements.new_admin_password.value = ''; }
  });
  node.append(element('p', 'Yeni yöneticiye güçlü bir parola belirle. İlk girişte kendi doğrulama uygulamasını kurması gerekir.'),
    form, element('h2', 'Yönetici hesapları'),
    table(['E-posta', 'Durum', 'Yetki'], data.accounts.map((account) => {
      const control = button(account.active ? 'Yetkiyi kaldır' : 'Yetkiyi etkinleştir', () =>
        act(control, async () => {
          if (!confirm(account.active ? 'Bu yöneticinin erişimi kaldırılsın mı?' : 'Bu yönetici yeniden etkinleştirilsin mi?')) return;
          await api('/admins', 'PATCH', { id: account.id, active: !account.active });
          notify('Yönetici yetkisi güncellendi.');
          await refresh(false);
        }));
      return [account.email || 'E-posta yok', account.active ? 'Etkin' : 'Devre dışı',
        account.id === data.actor ? 'Mevcut oturum' : control];
    })));
  return node;
}
function checkIn() {
  const node = element('section');
  node.className = 'entry-check';
  const form = element('form');
  const label = element('label', 'Manuel giriş kodu');
  const input = element('input');
  Object.assign(input, { id: 'entry-code', autocomplete: 'off', required: true, maxLength: 50 });
  label.htmlFor = input.id;
  const submit = element('button', 'Kodu doğrula');
  const feedback = element('p');
  feedback.setAttribute('role', 'status');
  const result = element('div');
  const video = element('video');
  video.playsInline = true;
  video.muted = true;
  video.hidden = true;
  const canvas = element('canvas');
  const pixels = canvas.getContext('2d', { willReadFrequently: true });
  let stream;
  let frame;
  let pendingCamera = false;
  let busy = false;
  const statusLabels = {
    invalid: 'Giriş kodu geçersiz.', pending: 'Rezervasyon yönetici onayı bekliyor.',
    held: 'Rezervasyon henüz kesinleşmedi.', cancelled: 'Rezervasyon iptal edilmiş.',
    expired: 'Giriş süresi dolmuş.', too_early: 'Rezervasyon aralığı henüz başlamadı.',
    eligible: 'Girişe uygun. Kaydetmek için onay ver.',
    checked_in: 'Giriş kaydedildi.', already_checked_in: 'Bu katılımcının girişi daha önce kaydedildi.',
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    video.hidden = true;
    camera.textContent = 'Kamerayı aç';
  };
  const visibility = () => { if (document.hidden) stop(); };
  const observer = new MutationObserver(() => {
    if (!node.isConnected) {
      stop();
      observer.disconnect();
      document.removeEventListener('visibilitychange', visibility);
    }
  });
  async function show(code, proof) {
    if (busy) return;
    busy = true;
    submit.disabled = true;
    result.replaceChildren();
    feedback.textContent = proof ? 'Giriş kaydediliyor…' : 'Giriş doğrulanıyor…';
    try {
      const data = await api('/check-in/' + (proof ? 'confirm' : 'verify'), 'POST', { code, ...(proof && { proof }) });
      feedback.textContent = statusLabels[data.state] || 'Giriş durumu doğrulanamadı.';
      if (!data.name) return;
      result.append(element('h2', data.name),
        element('p', (data.floor === 0 ? 'Zemin kat' : data.floor + '. kat') + ' · ' + data.area + ' · Yer ' + data.place),
        element('p', date(data.starts_at) + ' – ' + date(data.ends_at)),
        element('p', 'Rezervasyon referansı ' + data.reference));
      if (data.checked_in_at) result.append(element('p', 'Kayıtlı giriş ' + date(data.checked_in_at)));
      if (data.proof) result.append(button('Girişi onayla', () => show(code, data.proof)));
      if (data.group?.length > 1) {
        const list = element('ul');
        for (const member of data.group)
          list.append(element('li', member.name + ' · ' + (member.checked_in_at ? date(member.checked_in_at) : 'Henüz giriş yapmadı')));
        result.append(element('h3', 'Grup girişleri'), list);
      }
    } catch (error) { feedback.textContent = error.message; }
    finally { busy = false; submit.disabled = false; }
  }
  function scan() {
    if (!stream || !node.isConnected || document.hidden) { stop(); return; }
    if (video.readyState >= 2) {
      canvas.width = Math.min(video.videoWidth, 640);
      canvas.height = Math.max(1, Math.round(video.videoHeight * canvas.width / video.videoWidth));
      pixels.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = pixels.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = window.jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
      if (decoded && /^ODAK1:[a-f0-9-]{36}$/i.test(decoded.data)) {
        stop();
        show(decoded.data);
        return;
      }
    }
    frame = requestAnimationFrame(scan);
  }
  const camera = button('Kamerayı aç', async () => {
    if (stream) { stop(); return; }
    if (pendingCamera) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.jsQR || !pixels) {
      feedback.textContent = 'Kamera kullanılamıyor. Ayrı manuel giriş kodunu kullan.';
      return;
    }
    pendingCamera = true;
    try {
      const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (!node.isConnected || document.hidden) { next.getTracks().forEach((track) => track.stop()); return; }
      stream = next;
      video.srcObject = stream;
      video.hidden = false;
      await video.play();
      camera.textContent = 'Kamerayı kapat';
      scan();
    } catch {
      stop();
      feedback.textContent = 'Kamera açılamadı. Kamera iznini kontrol et veya manuel giriş kodunu kullan.';
    } finally { pendingCamera = false; }
  });
  form.onsubmit = (event) => {
    event.preventDefault();
    stop();
    const code = input.value.trim();
    if (!/^ODAKM1:[a-f0-9-]{36}$/i.test(code)) {
      feedback.textContent = 'Giriş kartındaki ODAKM1 ile başlayan manuel kodu gir.';
      input.focus();
      return;
    }
    show(code);
  };
  input.oninput = () => { if (!busy) { result.replaceChildren(); feedback.textContent = ''; } };
  form.append(label, input, submit);
  node.append(element('p', 'QR kodu tara veya karttaki ayrı manuel kodu gir. Doğrulama giriş kaydı oluşturmaz.'),
    camera, video, form, feedback, result);
  observer.observe(panel, { childList: true });
  document.addEventListener('visibilitychange', visibility);
  return node;
}

const renderers = { overview, reservations:() => records(false), calendar:() => records(true), inventory, settings, history, checkin: checkIn, admins };
async function refresh(focus = true) {
  const current = ++generation;
  $('title').textContent = titles[page];
  panel.setAttribute('aria-busy','true');
  panel.replaceChildren(element('p','Veriler yükleniyor…'));
  try {
    const content = await renderers[page]();
    if (current !== generation) return;
    panel.replaceChildren(content);
    markUpdated();
    if (focus) $('content').focus();
  } catch (error) {
    if (current === generation) panel.replaceChildren(element('p',error.message),button('Yeniden dene', () => refresh()));
  } finally {
    if (current === generation) panel.removeAttribute('aria-busy');
  }
}

function menu(open) {
  $('navigation').classList.toggle('open',open);
  $('nav-toggle').setAttribute('aria-expanded',String(open));
}
$('nav-toggle').onclick = () => menu($('nav-toggle').getAttribute('aria-expanded') !== 'true');
$('navigation').addEventListener('keydown', (event) => { if (event.key === 'Escape') { menu(false); $('nav-toggle').focus(); } });
for (const nav of $('navigation').querySelectorAll('button')) nav.onclick = () => {
  page = nav.dataset.page;
  appliedFilter = null;
  for (const item of $('navigation').querySelectorAll('button')) item.removeAttribute('aria-current');
  nav.setAttribute('aria-current','page');
  menu(false);
  notify('');
  refresh();
};
for (const [formId, route] of [['login-form','/login'],['mfa-form','/mfa']]) {
  onForm($(formId), async (data) => {
    if (submitting) return;
    submitting = true;
    const submit = $(formId).querySelector('button:not([type="button"])');
    const original = submit.textContent;
    submit.textContent = 'Doğrulanıyor…';
    notify('');
    try {
      const result = await api(route,'POST',data);
      $(formId).reset();
      if (result.mfa) {
        $('login-form').hidden = true;
        $('mfa-form').hidden = false;
        if (result.enrollment) {
          $('mfa-qr').src = result.enrollment.image;
          $('mfa-secret').textContent = result.enrollment.secret;
          $('mfa-enrollment').hidden = false;
        }
        $('mfa-form').elements.code.focus();
      } else {
        session(true);
        try {
          const identity = await api('/session');
          $('account-id').textContent = 'Oturum · ' + identity.actor.slice(0,8);
        } catch { /* Bir sonraki korumalı istek oturum durumunu kontrol eder. */ }
        notify('');
        await refresh();
      }
    } finally {
      submitting = false;
      submit.textContent = original;
      if (data.password) $(formId).elements.password.value = '';
    }
  });
}
$('logout').onclick = () => act($('logout'),async () => {
  if (detail.open) detail.close();
  await api('/logout','POST');
  session(false);
  notify('Oturum kapatıldı.');
  $('login-form').elements.email.focus();
});
$('mfa-cancel').onclick = () => act($('mfa-cancel'), async () => {
  await api('/logout','POST');
  $('mfa-form').reset();
  session(false);
  notify('');
  $('login-form').elements.email.focus();
});
try {
  const identity = await api('/session');
  session(true);
  $('account-id').textContent = 'Oturum · ' + identity.actor.slice(0,8);
  await refresh(false);
} catch (error) {
  session(false);
  if (error.status !== 401) notify(error.message, true);
}

$('password-toggle').onclick = () => {
  const control = $('admin-password');
  const visible = control.type === 'password';
  control.type = visible ? 'text' : 'password';
  $('password-toggle').textContent = visible ? 'Gizle' : 'Göster';
  $('password-toggle').setAttribute('aria-pressed', String(visible));
};

$('password-toggle').disabled = false;
for (const id of ['login-form','mfa-form']) $(id).querySelector('button:not([type="button"])').disabled = false;

async function updateVisible(manual = false) {
  if (!authenticated || autoBusy || reading || (!manual && (document.hidden || detail.open ||
      panel.getAttribute('aria-busy') === 'true'))) return;
  if (!manual && !['overview', 'reservations', 'calendar'].includes(page)) return;
  const view = page;
  const current = generation;
  autoBusy = true;
  $('refresh-now').disabled = true;
  try {
    if (view === 'overview') {
      // Focused row actions stay mounted until the operator finishes interacting.
      if (!manual && panel.contains(document.activeElement)) return;
      const next = await overview();
      if (current === generation && authenticated) { panel.replaceChildren(next); markUpdated(); }
    } else if (['reservations', 'calendar'].includes(view) && panel.firstElementChild?.refreshData) {
      if (!manual && panel.querySelector('.table-wrap:focus-within')) return;
      await panel.firstElementChild.refreshData();
    } else if (manual) await refresh(false);
  } catch (error) {
    if (authenticated && current === generation) {
      $('last-update').textContent = 'Güncelleme bekliyor · ' + $('last-update').textContent.replace(/^Güncelleme bekliyor · /, '');
      if (manual) notify(error.message, true);
    }
  } finally { autoBusy = false; $('refresh-now').disabled = false; }
}
$('refresh-now').onclick = () => updateVisible(true);
setInterval(updateVisible, 12000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) updateVisible(); });
