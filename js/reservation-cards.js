const formatter = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul', dateStyle: 'medium', timeStyle: 'short',
});
const floor = (number) => number === 0 ? 'Zemin kat' : number + '. kat';
const period = (card) => formatter.format(new Date(card.starts_at)) + ' – ' + formatter.format(new Date(card.ends_at));
function text(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

async function saveCard(card) {
  const qr = new Image();
  qr.src = card.image;
  await qr.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 820;
  canvas.height = 850;
  const ink = canvas.getContext('2d');
  ink.fillStyle = '#E6DEC8';
  ink.fillRect(0, 0, canvas.width, canvas.height);
  ink.fillStyle = '#0F3D6E';
  ink.font = 'bold 40px serif';
  ink.fillText('Odak 10,5 · Giriş kartı', 36, 65, 748);
  ink.font = '24px sans-serif';
  const lines = [card.name, floor(card.floor) + ' · ' + card.area + ' · Yer ' + card.place,
    period(card), 'Rezervasyon: ' + card.reference];
  lines.forEach((line, index) => ink.fillText(line, 36, 110 + index * 41, 748));
  ink.drawImage(qr, 36, 275, 448, 448);
  ink.font = '22px sans-serif';
  ink.fillText('Manuel giriş kodu', 36, 770);
  ink.fillText(card.manual, 36, 806, 748);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('download_failed');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'odak-giris-' + card.reference + '-' + card.position + '.png';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export function entryCards(cards) {
  const fragment = document.createDocumentFragment();
  for (const card of cards) {
    const article = document.createElement('article');
    const image = new Image(190, 190);
    image.src = card.image;
    image.alt = card.name + ' için giriş QR kodu';
    const download = text('button', 'Giriş kartını indir');
    download.type = 'button';
    const status = text('p', '');
    status.setAttribute('role', 'status');
    download.onclick = async () => {
      try { await saveCard(card); status.textContent = 'Giriş kartı indirildi.'; }
      catch { status.textContent = 'Kart indirilemedi. Yeniden dene.'; }
    };
    article.append(text('h3', card.name), text('p', period(card)),
      text('p', floor(card.floor) + ' · ' + card.area + ' · Yer ' + card.place),
      text('p', 'Rezervasyon referansı: ' + card.reference),
      image, text('p', 'Manuel giriş kodu: ' + card.manual), download, status);
    fragment.append(article);
  }
  return fragment;
}
