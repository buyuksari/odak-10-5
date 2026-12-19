import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { istanbul } from '../../backend/assistant-plan.mjs';

const origin = 'http://127.0.0.1:' + Number(process.env.ODAK_PILOT_PORT || 8805);
const browser = await chromium.launch({ executablePath: process.env.ODAK_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const report = [];
const screenshots = 'docs/f3023';
await mkdir(screenshots, { recursive: true });
await mkdir('test-results', { recursive: true });
const output = 'test-results/assistant-hybrid-browser-' + new URL(origin).port + '.json';

async function open(width) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  await page.goto(origin + '/rezervasyon.html');
  await page.locator('[value=asistan]').check();
  await page.getByText('Yapay zekâ pilotu · Yalnız sentetik bilgi kullan').waitFor();
  return page;
}

async function send(page, message) {
  const input = page.locator('#odak-chat-message');
  await input.fill(message);
  const response = page.waitForResponse((r) => r.url().endsWith('/api/assistant/turn'));
  await input.press('Enter');
  const result = await (await response).json();
  report.push({ width: page.viewportSize().width, message, ...result });
  await writeFile(output, JSON.stringify(report, null, 2));
  await page.waitForFunction(() => !document.querySelector('#odak-chat-message').readOnly);
  assert.ok(!result.error, JSON.stringify(result.error));
  return result;
}

try {
  const desktop = await open(1440);
  const mobile = await open(390);
  for (const [page,label] of [[desktop,'masaustu'],[mobile,'mobil']]) {
    page.on('request', (request) => {
      if (request.method() !== 'GET' && /\/api\/(?:holds|reservations\/|manage\/)/.test(new URL(request.url()).pathname))
        assert.fail('Sohbet rezervasyon yazma isteği gönderdi');
    });
    const start = label === 'masaustu' ? 'önce tke olucam sonra arkadaşlarım gekecek' : 'iki arkadaşımla gelicem';
    const first = await send(page,start);
    assert.equal(first.metrics.calls,1);
    if (label === 'masaustu') {
      assert.equal(first.draft.later,true);
      assert.equal(first.inference,'model');
      assert.equal((await send(page,'Ortak başlangıç istiyorum')).metrics.calls,0);
    } else assert.equal(first.draft.party,3);
    const shorthand = await send(page,'bahçe4');
    assert.equal(shorthand.pending,'party:4');
    assert.equal(shorthand.metrics.calls,0);
    for (const message of ['Evet','Yarın',label === 'masaustu' ? '15.00' : '16.00','iki saat']) {
      const outcome = await send(page,message);
      assert.equal(outcome.metrics.calls,0);
      if (message === 'iki saat') assert.equal(outcome.availability.available,true);
    }
    await page.locator('.odak-chat').screenshot({ path: screenshots + '/hibrit-' + label + '.png' });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('#odak-chat-transfer').click();
    assert.equal(await page.locator('#kisi').inputValue(),'4');
    assert.equal(await page.locator('#sure').inputValue(),'2');
    assert.equal(await page.locator('#tarih').inputValue(),istanbul(new Date(Date.now()+86400000)).date);
    assert.equal(await page.locator('#saat').inputValue(),label === 'masaustu' ? '15:00' : '16:00');
  }
  const cases = [
    ['üç değil dört kişiyiz', (r) => r.draft.party===4],
    ['ben önce tek başıma gelirim', (r) => r.draft.party===1],
    ['arkadaşlarım bir saat sonra gelecek', (r) => r.draft.later===true],
    ['sessiz olsun ama konuşmamız da gerekiyor', (r) => ['bir','toplanti'].includes(r.draft.area)],
    ['yarın 2den 5e', (r) => r.draft.time===null && r.missing.includes('time')],
    ['aslında bahçe değil içerisi olsun', (r) => r.draft.area==='zemin'],
    ['bana uygun bi yer bulsana', (r) => r.reply.includes('?') || Boolean(r.draft.area)],
  ];
  let extra = await open(390);
  for (const [index,[message,expected]] of cases.entries()) {
    if (index === 4) await new Promise((done) => setTimeout(done,61000));
    if ([1,3,4,5,6].includes(index)) {
      await extra.context().close();
      extra = await open(390);
    }
    const outcome = await send(extra,message);
    assert.ok(expected(outcome),JSON.stringify({ message, outcome }));
  }
} finally { await browser.close(); }
