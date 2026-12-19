import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { istanbul } from '../../backend/assistant-plan.mjs';

const origin = 'http://127.0.0.1:' + Number(process.env.ODAK_PILOT_PORT || 8799);
const browser = await chromium.launch({ executablePath: process.env.ODAK_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
try {
  const page = await browser.newPage();
  const writes = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() !== 'GET' && /^\/api\/(?:holds|reservations\/|manage\/)/.test(path)) writes.push(path);
  });
  await page.goto(origin + '/rezervasyon.html');
  await page.locator('[value=asistan]').check();
  await page.getByText('Yapay zekâ pilotu · Yalnız sentetik bilgi kullan').waitFor();
  const input = page.locator('#odak-chat-message');
  async function send(message) { await input.fill(message); await input.press('Enter'); }
  await wait(60500 - Date.now() % 60000);
  let ms;
  for (const message of ['Yarın 15.00 iki saat grup çalışması 3 kişiyiz',
    'Grup masası. Yarın 15:00. Süre 120 dakika. Toplam 3 kişi.']) {
    const start = performance.now();
    const received = page.waitForResponse((response) => response.url().endsWith('/api/assistant/turn'), { timeout: 25000 });
    await send(message);
    const response = await received;
    const result = await response.json();
    if (result.availability?.available && result.draft?.party === 3 && result.draft?.minutes === 120) {
      await page.getByText('Uygun görünüyor, yer ayrılmadı.', { exact: false }).last().waitFor();
      ms = Math.round(performance.now() - start);
      break;
    }
    console.log(JSON.stringify({ case: 26, initialAttemptStatus: response.status(), integrationDraftReady: false }));
  }
  const passed = [];
  const expectedParty = await page.locator('#odak-chat-summary dd').last().textContent();
  for (const [code, status] of [['assistant_quota', 429], ['assistant_output', 502]]) {
    await page.route('**/api/assistant/turn', (route) => route.fulfill({ status, json: { error: { code, message: 'Sentetik hata ' + status } } }), { times: 1 });
    await send('Aslında dört kişiyiz');
    await page.getByText('Sentetik hata ' + status).waitFor();
    assert.equal(await page.locator('#odak-chat-summary dd').last().textContent(), expectedParty);
    passed.push(status === 429 ? 29 : 30);
  }
  if (ms) {
    await page.locator('#odak-chat-transfer').click();
    assert.equal(await page.locator('#saat').inputValue(), '15:00');
    assert.equal(await page.locator('#tarih').inputValue(), istanbul(new Date(Date.now() + 86400000)).date);
    assert.equal(await page.locator('#kisi').inputValue(), '3');
    assert.equal(await page.locator('#sure').inputValue(), '2');
    assert.equal(await page.locator('[name=alan]:checked').inputValue(), 'bir');
    passed.push(26);
  }
  await page.goto(origin + '/rezervasyon.html');
  await page.locator('[value=asistan]').check();
  await page.getByText('Yapay zekâ pilotu · Yalnız sentetik bilgi kullan').waitFor();
  let release;
  const delayed = new Promise((done) => { release = done; });
  let intercepted;
  const captured = new Promise((done) => { intercepted = done; });
  let responded;
  const finished = new Promise((done) => { responded = done; });
  await page.route('**/api/assistant/turn', async (route) => {
    intercepted();
    await delayed;
    try {
      await route.fulfill({ json: { draft: { party: 99 }, reply: 'Gecikmiş sentetik yanıt' } });
    } catch {
      // A new chat may already have aborted the browser request.
    } finally { responded(); }
  }, { times: 1 });
  await send('Bahçe');
  await captured;
  await page.locator('#odak-chat-new').click();
  release();
  await finished;
  assert.equal(await page.getByText('Gecikmiş sentetik yanıt').count(), 0);
  assert.deepEqual(writes, []);
  passed.push(31);
  const result = { passed, actualTransferMs: ms ?? null };
  await writeFile('test-results/assistant-pilot-browser' + (process.env.ODAK_PILOT_PORT ? '-' + Number(process.env.ODAK_PILOT_PORT) : '') + '.json', JSON.stringify(result));
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
