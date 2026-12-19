import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { istanbul } from '../../backend/assistant-plan.mjs';

const origin = process.env.ODAK_AGENT_ORIGIN || 'http://127.0.0.1:8812';
const expectedMode = process.env.ODAK_AGENT_PROVIDER || 'gemini';
const tomorrow = istanbul(new Date(Date.now() + 86400000)).date;
const cases = [
  ['Sınav', 'Sınav için tek başıma dikkatimi toplayabileceğim bir yer arıyorum.', 'iki', 1],
  ['Sonradan katılım', 'önce tke olucam sonra arkadaşlarım gekecek', 'bir', 3],
  ['İlk ziyaret', 'İlk defa gelicem, ne tavsiye edersin? Kahve de içmek isterim.', 'zemin', 1],
  ['Fikir değişikliği', 'Yarın 15.00’te bahçede iki saat tek kişi çalışacağım.', 'zemin', 1],
  ['Yazım hataları', 'yarın öğledn sonra saat dörtte katamız yok dışarda ik arkadaşımla çalışcaz', 'bahce', 3],
  ['Gece', 'Yarın gece 11’den ertesi sabah 2’ye kadar tek başıma bahçede kalacağım.', 'bahce', 1],
  ['Toplantı', 'Yarın 18.00’de iki saat özel toplantı odası lazım, altı kişiyiz.', 'toplanti', 6],
  ['Süre sınırı', 'Yarın bahçede saat 12:00’de başlayıp altı saat tek başıma çalışmak istiyorum.', 'bahce', 1],
  ['Tek mesaj', 'Yarın 17.00’de bahçede iki saat tek başıma çalışacağım.', 'bahce', 1],
  ['Alternatif', 'Yarın 14.00’te bir saat kafe alanına tek başıma gelmek istiyorum. Başka uygun alan da bakar mısın?', 'zemin', 1],
  ['Bilgi', 'Grup masaları ortak mı? Tek başıma oturabilir miyim?', null, null],
];
const variations = {
  'Sınav': 'Yarın 15:00–17:00 arasında ikinci kattaki sessiz masada tek başıma sınava çalışmak istiyorum. Kahvemi de yukarı götürebilir miyim?',
  'Sonradan katılım': 'Ben önce tek başıma gelicem, bi süre sonra iki arkadaşım katılcak. Nasıl yapalım?',
  'İlk ziyaret': 'Daha önce gelmedim. Biraz bilgisayarla çalışıp kahve içmek istiyorum. Neresi iyi olur, menünüz belli mi?',
  'Fikir değişikliği': 'Yarın 15:00 civarı değil, tam 15:00’te bahçede tek başıma iki saat çalışmak istiyorum.',
  'Yazım hataları': 'yarın öğledn sonra dörte bahçede ik arkadasimla projeye bakıcaz',
  'Gece': 'Yarın gece 23:00 gibi değil, tam 23:00’te bahçede başlayayım; ertesi gün 02:00’de çıkacağım. Yalnızım.',
  'Toplantı': 'Altı kişiyiz. Yarın birinci katta özel toplantı odası arıyoruz. 18:00–20:00 arası uygun mu?',
  'Tek mesaj': 'Yarın saat 17:00’de bahçede iki saat çalışmak istiyorum, tek başımayım.',
  'Alternatif': 'Yarın saat 14:00’te tek başıma bir saat kafe alanında oturmak istiyorum. Doluysa başka ne var?',
  'Bilgi': 'Ortak masalarda tek başıma çalışabiliyor muyum? Sadece öğrenmek istedim.',
};
const names = { iki: 'sessiz kat', bir: 'grup masası', zemin: 'kafe alanı', bahce: 'bahçe', toplanti: 'toplantı odası' };
const folder = 'docs/assistant-agent';
const browser = await chromium.launch({ executablePath: process.env.ODAK_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
await mkdir(folder, { recursive: true });
const results = [];
const accounted = [];
const chosen = process.env.ODAK_AGENT_CASES?.split(',');
const completed = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  for (const [label, first, area, party] of cases) {
    if (chosen && !chosen.includes(label)) continue;
    const context = await browser.newContext({ viewport: label === 'Yazım hataları' ? { width: 390, height: 844 } : { width: 1440, height: 960 } });
    const page = await context.newPage();
    const record = { label, calls: 0, tokens: 0, exchanges: [], errors: [] };
    results.push(record);
    const writes = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && /\/api\/(holds|reservations)/.test(request.url())) writes.push(request.url());
    });
    let fixture;
    try {
      if (label === 'Alternatif' && process.env.ODAK_AGENT_SEED_FULL === '1') {
        const response = await context.request.post(origin + '/api/holds', {
          headers: { Origin: origin, 'Idempotency-Key': randomBytes(32).toString('base64url') },
          data: { area: 'zemin', date: tomorrow, time: '14:00', minutes: 60, party: 30 },
        });
        assert.equal(response.status(), 200, 'Sentetik kafe kapasitesi doldurulmalı');
        fixture = (await response.json()).reference;
      }
      await page.goto(origin + '/rezervasyon.html', { waitUntil: 'domcontentloaded' });
      await page.locator('[value=asistan]').check();
      await page.getByText(/Yapay zekâ pilotu/).waitFor({ timeout: 5000 });
      async function turn(message) {
        const cutoff = Date.now() - 60_000;
        while (accounted.length && accounted[0].time <= cutoff) accounted.shift();
        let total = accounted.reduce((sum, entry) => sum + entry.calls, 0);
        for (const entry of accounted) {
          if (total <= 10) break;
          total -= entry.calls;
          await wait(Math.max(0, entry.time + 61_000 - Date.now()));
        }
        for (let attempt = 0; attempt < 2; attempt++) {
          const input = page.locator('#odak-chat-message');
          const response = page.waitForResponse((item) => item.url().endsWith('/api/assistant/turn'), { timeout: 70000 });
          await input.fill(message);
          await input.press('Enter');
          const received = await response;
          const data = await received.json();
          const calls = data.metrics?.calls || 0;
          accounted.push({ time: Date.now(), calls });
          record.calls += calls;
          record.unreported = (record.unreported || 0) + (data.metrics?.unreported || 0);
          record.tokens += data.metrics?.tokens || 0;
          await page.waitForFunction(() => !document.querySelector('#odak-chat-message').readOnly);
          if (received.ok()) {
            assert.equal(data.inference, 'agent');
            assert.equal(data.mode, expectedMode);
            assert.doesNotMatch(data.reply, /onaylandı|rezervasyon yapıldı|yer ayrıldı|kahve köşesi|rezervasyon hazır/i);
            record.exchanges.push({ message, reply: data.reply });
            return data;
          }
          record.errors.push(data.error?.code);
          assert.equal(await input.inputValue(), message);
          if (received.status() === 429 && data.error?.retryAfter <= 65 && attempt === 0) {
            await wait((data.error.retryAfter + 1) * 1000);
            continue;
          }
          throw new Error(data.error?.code || 'http_error');
        }
      }
      let data = await turn(process.env.ODAK_AGENT_VARIATIONS === '1' ? variations[label] || first : first);
      if (label === 'Süre sınırı') {
        assert.equal(data.rule?.code, 'max_duration');
        assert.notEqual(data.draft.minutes, 240);
        assert.equal(data.availability, null);
        assert.match(data.reply, /(?:4|dört) saat/i);
        assert.equal(await page.locator('#odak-chat-transfer').isVisible(), false);
        data = await turn('Evet');
        assert.equal(data.draft.minutes, 240);
      }
      if (label === 'Sonradan katılım') {
        assert.match(data.reply + ' ' + (await page.locator('#odak-chat-availability').textContent()),
          /ayrı|ortak|başlangıç|başından/i);
        assert.equal(data.draft.later, true);
        data = await turn('Hepimiz için başlangıçtan itibaren ayırabiliriz, toplam üç kişiyiz.');
        assert.equal(data.draft.date, null, 'Kullanıcı henüz gün belirtmedi');
        assert.equal(data.draft.time, null, 'Kullanıcı henüz saat belirtmedi');
      }
      if (label === 'Fikir değişikliği') {
        assert.equal(data.draft.area, 'bahce');
        data = await turn('Bahçe yerine içeride, kafe kısmında olalım. Saati de 18.00 yapalım.');
      }
      if (fixture) {
        if (!data.alternatives.length) data = await turn('Kafe doluysa aynı saat için başka bir alanı kontrol eder misin?');
        assert.equal(data.availability?.available, false);
        assert.ok(data.alternatives.some((plan) => plan.area !== 'zemin'), 'Doğrulanmış başka alan');
        record.result = 'passed';
        console.log(JSON.stringify(record));
        continue;
      }
      if (label === 'Sınav') {
        assert.equal(data.draft.area === 'zemin', false);
        assert.match(data.reply, /kahve|sessiz|ikinci/i);
      }
      if (label === 'Tek mesaj' && process.env.ODAK_REQUIRE_SINGLE_TURN === '1') {
        record.singleTurn = { draft: data.draft, available: data.availability?.available, missing: data.missing };
        assert.equal(data.draft.minutes, 120);
        assert.equal(data.availability?.available, true);
        assert.doesNotMatch(data.reply, /kaç (?:saat|dakika)/i);
      }
      if (area && (!data.availability?.available || data.draft.area !== area || data.draft.party !== party)) {
        const details = [data.draft.area !== area && names[area], data.draft.party !== party && party + ' kişi',
          !data.draft.date && 'yarın', !data.draft.time && 'saat 16.00', !data.draft.minutes && 'iki saat'].filter(Boolean);
        data = await turn((details.length ? details.join(', ') + '. ' : '') + 'Bu planın uygunluğuna bakabilir misin?');
        if (!data.availability?.available && !data.draft.later)
          data = await turn('Evet, anlattığım plan bu. Taslağa ekleyip uygunluğu kontrol eder misin?');
      }
      assert.deepEqual(writes, []);
      if (area) {
        assert.equal(data.draft.area, area);
        assert.equal(data.draft.party, party);
        assert.equal(data.draft.date, tomorrow);
        assert.equal(data.availability?.available, true);
        if (label === 'Gece') {
          assert.equal(data.end.time, '02:00');
          assert.equal(data.draft.time, '23:00');
          assert.equal(data.draft.minutes, 180);
        }
        if (label === 'Fikir değişikliği') assert.equal(data.draft.time, '18:00');
        if (label === 'Sınav' || label === 'Yazım hataları')
          await page.screenshot({ path: folder + '/' + (label === 'Sınav' ? 'masaustu' : 'mobil') + '.png', fullPage: true });
        const confirmation = page.getByRole('button', { name: 'Planı onayla ve devam et' });
        assert.equal(await confirmation.isVisible(), true);
        assert.match(await page.locator('#odak-chat-availability').textContent(), /yer ayrılmadı/);
        assert.deepEqual(writes, []);
        await confirmation.click();
        await page.getByText('Uygun yer bulundu ve geçici olarak ayrıldı.', { exact: true }).waitFor({ timeout: 8000 });
        assert.equal(await page.locator('[name=yontem]:checked').inputValue(), 'asistan');
        assert.equal(await page.locator('#rez-ai-progress [aria-current]').textContent(), 'Bilgilerini gir');
        assert.equal(await page.locator('#saat').isVisible(), false);
        assert.equal(await page.locator('[name=alan]:checked').inputValue(), area);
        assert.equal(await page.locator('#saat').inputValue(), data.draft.time);
        assert.equal(await page.locator('#kisi').inputValue(), String(party));
        assert.equal(await page.locator('#sure').inputValue(), String(data.draft.minutes / 60));
        if (completed.length < 2 && process.env.ODAK_TEST_LOCAL_ADMIN_PASSWORD) {
          const attempt = completed.length;
          for (let i = 1; i <= party; i++) {
            await page.locator(i === 1 ? '#ad' : '#katilimci-' + i + '-0').fill('Örnek Katılımcı');
            await page.locator(i === 1 ? '#ulasim' : '#katilimci-' + i + '-1').fill('ux-' + attempt + '-' + i + '@example.invalid');
          }
          await page.getByRole('button', { name: 'Rezervasyon talebini gönder' }).click();
          await page.getByText('Rezervasyon talebin alındı.', { exact: true }).waitFor({ timeout: 7000 });
          await page.locator('#rez-db-durum').getByText(/Yönetici onayı bekleniyor/).waitFor({ timeout: 7000 });
          assert.equal(await page.locator('#rez-ai-progress [aria-current]').textContent(), 'Talep durumu');
          completed.push({ page, record, id: await page.evaluate(() => sessionStorage.getItem('odak-reservation-reference')) });
        } else {
          assert.equal(await page.locator('#rez-katilimcilar fieldset').count(), party - 1);
          await page.locator('#rez-geri').click();
          await page.locator('#odak-chat-message').waitFor();
        }

      } else {
        assert.match(data.reply, /ortak|bireysel|tek başına/i);
        assert.equal(data.availability, null);
      }
      record.result = 'passed';
    } catch (error) { record.result = error.message.split('\n')[0]; }
    finally {
      if (fixture) {
        const cleanup = await context.request.delete(origin + '/api/reservations/' + fixture, { headers: { Origin: origin } });
        if (!cleanup.ok()) console.log(JSON.stringify({ label, cleanupStatus: cleanup.status() }));
        await context.close();
      }
    }
    console.log(JSON.stringify(record));
    if (!fixture && !completed.some((entry) => entry.page === page)) await context.close();
  }
  if (process.env.ODAK_TEST_LOCAL_ADMIN_PASSWORD) {
    const manager = await (await browser.newContext()).newPage();
    await manager.goto(origin + '/admin/');
    await manager.locator('[name=email]').fill('yonetici@example.invalid');
    assert.equal((await manager.request.get(origin + '/api/manage/session')).status(), 401);
    await manager.locator('[name=password]').fill('gecersiz-sentetik-parola');
    await manager.getByRole('button', { name: 'Giriş yap' }).click();
    await manager.getByText('Bu işlem için geçerli kimlik bilgisi gerekiyor.', { exact: true }).waitFor();
    await manager.locator('[name=password]').fill(process.env.ODAK_TEST_LOCAL_ADMIN_PASSWORD);
    await manager.getByRole('button', { name: 'Giriş yap' }).click();
    await manager.getByRole('heading', { name: 'Kat doluluğu' }).waitFor();
    await manager.reload();
    await manager.getByRole('heading', { name: 'Kat doluluğu' }).waitFor();
    assert.equal((await manager.request.get(origin + '/api/manage/session')).status(), 200);
    let approvals = 0;
    for (const { page, record, id } of completed) {
      try {
        await manager.getByRole('button', { name: 'Detayı aç · ' + id }).click({ timeout: 6000 });
        await manager.getByRole('button', { name: 'Rezervasyonu onayla' }).click();
        await manager.getByRole('button', { name: 'İşlemi onayla' }).click();
        await page.locator('#rez-db-durum').getByText('Test rezervasyonu onaylandı.').waitFor({ timeout: 22000 });
        approvals++;
        console.log(JSON.stringify({ label: record.label, approved: true }));
        const dialog = manager.getByRole('dialog');
        if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Kapat', exact: true }).click();
      } catch (error) { console.log(JSON.stringify({ label: record.label, approvalError: error.message.split('\n')[0] })); }
    }
    await manager.locator('#logout').click();
    await manager.getByRole('button', { name: 'Giriş yap' }).waitFor();
    assert.equal((await manager.request.get(origin + '/api/manage/session')).status(), 401);
    console.log(JSON.stringify({ adminAuth: 'passed', approvals }));
    if (approvals < 2 && !chosen) process.exitCode = 1;
  }
  if (results.some(({ result }) => result !== 'passed')) process.exitCode = 1;
} finally { await browser.close(); }
