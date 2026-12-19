import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { istanbul } from '../../backend/assistant-plan.mjs';

const origin = 'http://127.0.0.1:' + Number(process.env.ODAK_PILOT_PORT || 8807);
const tomorrow = istanbul(new Date(Date.now() + 86400000)).date;
const browser = await chromium.launch({ executablePath: process.env.ODAK_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const results = [];
async function conversation(label, messages, expected) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(origin + '/rezervasyon.html');
  await page.locator('[value=asistan]').check();
  await page.getByText(/Yapay zekâ pilotu/).waitFor();
  let calls = 0, tokens = 0, validModel = 0;
  const writes = [];
  page.on('request', (req) => {
    if (req.method() !== 'GET' && /\/api\/(holds|reservations\/)/.test(req.url())) writes.push(req.url());
  });
  for (const message of messages) {
    const waiting = page.waitForResponse((r) => r.url().endsWith('/api/assistant/turn'));
    const input = page.locator('#odak-chat-message');
    await input.fill(message);
    await input.press('Enter');
    const response = await waiting;
    const result = await response.json();
    assert.ok(response.ok(), JSON.stringify({ label, message, error: result.error }));
    calls += result.metrics.calls;
    tokens += result.metrics.tokens || 0;
    validModel += Number(result.inference === 'model');
    await page.waitForFunction(() => !document.querySelector('#odak-chat-message').readOnly);
  }
  assert.ok(validModel, label + ' gerçek model yanıtı');
  await page.getByText('Uygun görünüyor, yer ayrılmadı.', { exact: false }).last().waitFor({ timeout: 5000 });
  await page.locator('#odak-chat-transfer').click();
  assert.deepEqual(writes, []);
  assert.equal(await page.locator('[name=alan]:checked').inputValue(), expected.area);
  for (const [key, value] of Object.entries({ tarih: tomorrow, saat: expected.time, sure: '2', kisi: expected.party }))
    assert.equal(await page.locator('#' + key).inputValue(), value);
  results.push({ label, calls, tokens, validModel, transfer: true });
  console.log(JSON.stringify(results.at(-1)));
  return page;
}

try {
  const page = await conversation('öneri', ['Daha önce hiç gelmedim, ne yapacağıma karar veremedim. Nerede otursam?',
    'Sınava hazırlanacağım, kalabalıkta dikkatim dağılıyor', 'Sessiz kat', '1 kişi', 'Yarın', '15.00', 'iki saat'],
  { area: 'iki', time: '15:00', party: '1' });
  await conversation('sonradan katılım', ['önce tke olucam sonra arkadaşlarım gekecek', 'Ortak başlangıç istiyorum',
    'Grup masası', '3 kişi', 'Yarın','16.00','iki saat'], { area: 'bir', time: '16:00', party: '3' });
  await conversation('tek mesaj', ['Yarın saat 17.00 bahçede iki kişi olacağız', 'iki saat'],
    { area: 'bahce', time: '17:00', party: '2' });
  await conversation('fikir değişikliği', ['Bahçe','Yarın','14.00','iki saat','2 kişi',
    'Aslında bahçeden vazgeçtim, içerisi olsun. 18.00 daha iyi.'], { area: 'zemin', time: '18:00', party: '2' });
  const password = process.env.ODAK_TEST_LOCAL_ADMIN_PASSWORD;
  assert.ok(password, 'Sentetik yönetici oturumu gerekli');
  const manager = await (await browser.newContext()).newPage();
  await manager.goto(origin + '/admin/');
  await manager.locator('[name=email]').fill('yonetici@example.invalid');
  await manager.locator('[name=password]').fill(password);
  await manager.getByRole('button',{name:'Giriş yap'}).click();
  await manager.getByRole('heading',{name:'Kat doluluğu'}).waitFor();
  const next = () => page.locator('#rez-ileri').click();
  await next();
  await page.getByText('Uygun yer bulundu ve geçici olarak ayrıldı.',{exact:true}).waitFor();
  await page.locator('#ad').fill('Örnek Katılımcı');
  await page.locator('#ulasim').fill('teslim-kontrol@example.invalid');
  await next();
  await next();
  await page.locator('#rez-db-durum').getByText(/Yönetici onayı bekleniyor/).waitFor();
  const id = await page.evaluate(() => sessionStorage.getItem('odak-reservation-reference'));
  await manager.getByRole('button',{name:'Detayı aç · '+id}).click();
  await manager.getByRole('button',{name:'Rezervasyonu onayla'}).click();
  await manager.getByRole('button',{name:'İşlemi onayla'}).click();
  await page.locator('#rez-db-durum').getByText('Test rezervasyonu onaylandı.').waitFor({timeout:22000});
  console.log('Talep oluşturuldu, yönetici onayladı, ziyaretçi onayı gördü.');
} finally {
  await browser.close();
}
