const formatter = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul', dateStyle: 'medium', timeStyle: 'short',
});
const dateFormatter = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', year: 'numeric' });
const timeFormatter = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const floor = (number) => number === 0 ? 'Zemin kat' : number + '. kat';
const period = (card) => formatter.format(new Date(card.starts_at)) + ' – ' + formatter.format(new Date(card.ends_at));
function slot(card) {
  const start = new Date(card.starts_at);
  const end = new Date(card.ends_at);
  const minutes = Math.round((end - start) / 60000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const length = [hours ? hours + ' sa' : '', rest ? rest + ' dk' : ''].filter(Boolean).join(' ');
  return {
    date: dateFormatter.format(start),
    range: timeFormatter.format(start) + ' – ' + timeFormatter.format(end),
    length,
  };
}
function text(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function roundedPath(ink, x, y, w, h, r) {
  ink.beginPath();
  ink.moveTo(x + r, y);
  ink.arcTo(x + w, y, x + w, y + h, r);
  ink.arcTo(x + w, y + h, x, y + h, r);
  ink.arcTo(x, y + h, x, y, r);
  ink.arcTo(x, y, x + w, y, r);
  ink.closePath();
}

async function saveCard(card) {
  const qr = new Image();
  qr.src = card.image;
  await qr.decode();
  try { await document.fonts?.ready; } catch { /* yedek yazı tipleri kullanılır */ }
  const serif = '"Fraunces", Georgia, serif';
  const sans = '"Manrope", system-ui, sans-serif';
  const when = slot(card);
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1260;
  const ink = canvas.getContext('2d');
  ink.textBaseline = 'alphabetic';

  ink.fillStyle = '#F4EFE3';
  ink.fillRect(0, 0, 900, 1260);

  const X = 44, Y = 44, W = 812, H = 1172, cx = 450;
  ink.save();
  ink.shadowColor = 'rgba(11, 31, 58, 0.16)';
  ink.shadowBlur = 36;
  ink.shadowOffsetY = 12;
  ink.fillStyle = '#FFFFFF';
  roundedPath(ink, X, Y, W, H, 28);
  ink.fill();
  ink.restore();

  ink.save();
  roundedPath(ink, X, Y, W, H, 28);
  ink.clip();
  const head = ink.createLinearGradient(X, Y, X + W, Y + 186);
  head.addColorStop(0, '#0E294B');
  head.addColorStop(1, '#143663');
  ink.fillStyle = head;
  ink.fillRect(X, Y, W, 186);
  const stripe = ink.createLinearGradient(X, 0, X + W, 0);
  stripe.addColorStop(0, '#EE5406');
  stripe.addColorStop(1, '#34B388');
  ink.fillStyle = stripe;
  ink.fillRect(X, Y, W, 6);
  ink.restore();

  ink.textAlign = 'left';
  ink.fillStyle = '#FAF7F0';
  ink.font = '600 40px ' + serif;
  ink.fillText('Odak 10,5', X + 40, Y + 96, 380);
  ink.fillStyle = 'rgba(250,247,240,0.75)';
  ink.font = '500 19px ' + sans;
  ink.fillText('7/24 Kütüphane & Kafe · Bandırma', X + 40, Y + 132, 400);

  const badge = 'ONAYLI · QR GİRİŞ';
  ink.font = '700 16px ' + sans;
  const badgeText = Math.min(ink.measureText(badge).width, 200);
  const bw = badgeText + 62, bh = 44, bx = X + W - 36 - bw, by = Y + 93 - bh / 2 + 4;
  roundedPath(ink, bx, by, bw, bh, bh / 2);
  ink.fillStyle = 'rgba(52,179,136,0.18)';
  ink.fill();
  ink.lineWidth = 1.5;
  ink.strokeStyle = '#34B388';
  ink.stroke();
  ink.fillStyle = '#34B388';
  ink.beginPath();
  ink.arc(bx + 24, by + bh / 2, 4, 0, Math.PI * 2);
  ink.fill();
  ink.fillStyle = '#A7F3D0';
  ink.fillText(badge, bx + 40, by + bh / 2 + 6, 200);

  const colA = X + 40, colB = X + 420;
  ink.fillStyle = '#64748B';
  ink.font = '700 14px ' + sans;
  ink.fillText('ZİYARETÇİ', colA, 282);
  ink.fillStyle = '#0F3D6E';
  ink.font = '600 34px ' + serif;
  ink.fillText(card.name, colA, 326, W - 80);
  ink.fillStyle = '#E3D9C4';
  ink.fillRect(colA, 352, W - 80, 1.5);

  const label = (value, x, y) => { ink.fillStyle = '#64748B'; ink.font = '700 14px ' + sans; ink.fillText(value, x, y); };
  const value = (v, x, y, w) => { ink.fillStyle = '#0F3D6E'; ink.font = '700 25px ' + sans; ink.fillText(v, x, y, w); };
  label('ALAN', colA, 396);
  value(floor(card.floor) + ' · ' + card.area, colA, 436, 340);
  label('YER KODU', colB, 396);
  ink.font = '800 28px ' + sans;
  const pw = Math.max(Math.min(ink.measureText(String(card.place)).width, 200) + 44, 96);
  roundedPath(ink, colB, 408, pw, 48, 24);
  ink.fillStyle = '#FFF1E6';
  ink.fill();
  ink.lineWidth = 1.5;
  ink.strokeStyle = '#EE5406';
  ink.stroke();
  ink.fillStyle = '#0F3D6E';
  ink.textAlign = 'center';
  ink.fillText(String(card.place), colB + pw / 2, 442, 200);
  ink.textAlign = 'left';
  label('TARİH', colA, 506);
  value(when.date, colA, 546, 340);
  label('SAAT ARALIĞI', colB, 506);
  value(when.range + (when.length ? ' (' + when.length + ')' : ''), colB, 546, 396);

  const py = 610;
  ink.save();
  ink.setLineDash([10, 8]);
  ink.lineWidth = 2;
  ink.strokeStyle = '#D8CEBA';
  ink.beginPath();
  ink.moveTo(X + 30, py);
  ink.lineTo(X + W - 30, py);
  ink.stroke();
  ink.restore();
  ink.fillStyle = '#F4EFE3';
  ink.beginPath(); ink.arc(X, py, 18, -Math.PI / 2, Math.PI / 2); ink.fill();
  ink.beginPath(); ink.arc(X + W, py, 18, Math.PI / 2, Math.PI * 1.5); ink.fill();

  ink.save();
  ink.shadowColor = 'rgba(11, 31, 58, 0.10)';
  ink.shadowBlur = 16;
  ink.shadowOffsetY = 4;
  ink.fillStyle = '#FFFFFF';
  roundedPath(ink, cx - 190, 650, 380, 380, 20);
  ink.fill();
  ink.restore();
  ink.lineWidth = 1.5;
  ink.strokeStyle = '#E3D9C4';
  roundedPath(ink, cx - 190, 650, 380, 380, 20);
  ink.stroke();
  ink.imageSmoothingEnabled = false;
  ink.drawImage(qr, cx - 170, 670, 340, 340);
  ink.imageSmoothingEnabled = true;

  roundedPath(ink, cx - 220, 1054, 440, 84, 12);
  ink.fillStyle = '#FAF7F0';
  ink.fill();
  ink.lineWidth = 1;
  ink.strokeStyle = '#E3D9C4';
  ink.stroke();
  ink.textAlign = 'center';
  ink.fillStyle = '#64748B';
  ink.font = '700 13px ' + sans;
  ink.fillText('MANUEL GİRİŞ KODU', cx, 1080);
  ink.fillStyle = '#0F3D6E';
  ink.font = '700 28px "Courier New", ui-monospace, monospace';
  ink.fillText(card.manual, cx, 1116, 400);

  ink.fillStyle = '#475569';
  ink.font = '600 16px ' + sans;
  ink.fillText('Ref: ' + card.reference, cx, 1172, W - 80);
  ink.fillStyle = '#64748B';
  ink.font = '500 15px ' + sans;
  ink.fillText('Ödeme girişte yapılır · Saatlik ücret yoktur', cx, 1196, W - 80);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('download_failed');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'odak-giris-' + card.reference + '-' + card.position + '.png';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function info(term, detail, className) {
  const group = document.createElement('div');
  const dt = text('dt', term);
  const dd = text('dd', detail, className);
  group.append(dt, dd);
  return group;
}

export function entryCards(cards) {
  const fragment = document.createDocumentFragment();
  for (const card of cards) {
    const when = slot(card);
    const article = document.createElement('article');
    article.className = 'giris-bilet';

    const top = document.createElement('div');
    top.className = 'giris-bilet-ust';
    const pill = text('span', 'Onaylı · QR Giriş', 'giris-bilet-rozet');
    top.append(text('span', 'Odak 10,5 · Dijital Giriş Kartı', 'giris-bilet-marka'), pill);

    const details = document.createElement('dl');
    details.className = 'giris-bilet-bilgi';
    details.append(
      info('Alan', floor(card.floor) + ' · ' + card.area),
      info('Yer kodu', String(card.place), 'giris-bilet-kod'),
      info('Tarih ve saat', when.date + ' · ' + when.range + (when.length ? ' (' + when.length + ')' : '')),
      info('Referans', card.reference),
    );

    const divider = document.createElement('div');
    divider.className = 'giris-bilet-ayrac';
    divider.setAttribute('aria-hidden', 'true');

    const image = new Image(180, 180);
    image.src = card.image;
    image.alt = card.name + ' için giriş QR kodu';

    const manual = document.createElement('div');
    manual.className = 'giris-bilet-manuel';
    manual.append(text('span', 'Manuel giriş kodu'), text('code', card.manual));

    const download = text('button', 'Giriş kartını indir', 'giris-bilet-indir');
    download.type = 'button';
    const copy = text('button', 'Kodu kopyala', 'giris-bilet-kopyala');
    copy.type = 'button';
    const status = text('p', '');
    status.setAttribute('role', 'status');
    download.onclick = async () => {
      try { await saveCard(card); status.textContent = 'Giriş kartı indirildi.'; }
      catch { status.textContent = 'Kart indirilemedi. Yeniden dene.'; }
    };
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(card.manual); status.textContent = 'Kod kopyalandı.'; }
      catch { status.textContent = 'Kod kopyalanamadı. Elle seçip kopyala.'; }
    };
    const actions = document.createElement('div');
    actions.className = 'giris-bilet-eylem';
    actions.append(download, copy);

    const side = document.createElement('div');
    side.className = 'giris-bilet-yan';
    side.append(manual, actions, status);
    const bottom = document.createElement('div');
    bottom.className = 'giris-bilet-alt';
    bottom.append(image, side);

    article.append(top, text('h3', card.name), details, divider, bottom);
    fragment.append(article);
  }
  return fragment;
}
