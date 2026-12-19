import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';
import { chromium } from 'playwright-core';
import { localProvider } from '../../backend/admin.mjs';
import { localServer } from '../../backend/local.mjs';
import { preview, reservationCookies } from '../../backend/preview.mjs';
import { sharedRateLimit } from '../../backend/rate-limit.mjs';
import manage from '../../netlify/functions/manage.mjs';
import reservations from '../../netlify/functions/reservations.mjs';

test('Bağımsız PostgreSQL bağlantıları ortak kotayı atomik olarak uygular', async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.match(process.env.PGDATABASE, /^odak_test_/);
  const clients = [new pg.Client(), new pg.Client()];
  await Promise.all(clients.map((client) => client.connect()));
  t.after(() => Promise.all(clients.map((client) => client.end())));
  const result = await clients[0].query("select extract(second from clock_timestamp()) as second");
  const second = Number(result.rows[0].second);
  if (second > 55) await new Promise((resolve) => setTimeout(resolve, (60 - second) * 1000 + 100));
  await Promise.all(clients.map((client) => client.query('set role odak_booking_writer')));
  const secret = randomBytes(32);
  const limits = clients.map((client) => sharedRateLimit(client, secret));
  const outcomes = (await Promise.all(limits.map(async (consume) => {
    const results = [];
    for (let i = 0; i < 5; i++) {
      try { await consume('192.0.2.23', 'holds'); results.push(200); }
      catch (error) { results.push(error.status); }
    }
    return results;
  }))).flat();
  assert.deepEqual(outcomes.sort(), [200, 200, 200, 200, 200, 200, 429, 429, 429, 429]);
  await limits[0]('192.0.2.24', 'holds');
  await limits[1]('192.0.2.23', 'submit');
  await assert.rejects(clients[0].query('select * from odak.rate_buckets'), { code: '42501' });
  await clients[0].query('reset role');
  const plan = await clients[0].query(`explain (analyze, buffers, format json)
    select count(*) from odak.reservations where place_id=1
    and status in ('held','pending','confirmed')
    and tstzrange(starts_at,ends_at,'[)') && tstzrange(now(),now()+interval '4 hours','[)')`);
  t.diagnostic('Sentetik envanter çakışma sorgusu (ms): ' + plan.rows[0]['QUERY PLAN'][0]['Execution Time']);
  await clients[0].query('set role anon');
  await assert.rejects(clients[0].query("select odak.consume_rate('holds', $1)", ['a'.repeat(64)]), { code: '42501' });
  await assert.rejects(limits[0]('invalid', 'holds'), { status: 503 });
});

test('Dağıtım bağdaştırıcıları ve HTTPS rezervasyon çerezi', async () => {
  const origin = 'https://example.invalid';
  const reference = '12345678-abcd-4321-abcd-123456789012';
  const accessToken = 'a'.repeat(43);
  const create = () => new Request(origin + '/api/holds', { method: 'POST', headers: { origin } });
  const handler = reservationCookies((request) => request.method === 'POST'
    ? Response.json({ reference, accessToken })
    : Response.json({ authorized: request.headers.get('authorization') === 'Bearer ' + accessToken }),
    origin, { secure: true });
  const response = await handler(create());
  assert.deepEqual(await response.json(), { reference });
  assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Secure; Path=\/api\/reservations\//);
  const url = origin + '/api/reservations/' + reference;
  const status = (headers) => handler(new Request(url, { headers })).then((res) => res.json());
  assert.equal((await status({ authorization: 'Bearer ' + accessToken })).authorized, false);
  assert.equal((await status({ cookie: 'odak_access=' + accessToken })).authorized, true);
  assert.equal((await handler(new Request(origin + '/api/holds', { method: 'POST' }))).status, 403);
  assert.equal(localProvider({ ODAK_API_MODE: 'local', NETLIFY: 'true' }), null);
  assert.equal((await reservations(create(), { ip: '192.0.2.23' })).status, 503);
  assert.equal((await manage(new Request(origin + '/api/manage/session'), { ip: '192.0.2.23' })).status, 503);
});

test('Chrome ile altı ziyaretçi sayfası ve yönetim girişi', async (t) => {
  let handler;
  const server = localServer((...args) => handler(...args));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  handler = preview(() => Response.json({}), origin);
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  const browser = await chromium.launch({ executablePath: process.env.ODAK_CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400 && response.url().startsWith(origin)) errors.push(response.url());
  });
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/hakkimizda.html', '/kesfet.html', '/galeri.html',
      '/rezervasyon.html', '/iletisim.html', '/admin/']) {
      await page.goto(origin + path);
      await page.evaluate(() => document.fonts.ready);
      const actual = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(actual <= width, path + ' @ ' + width + ': ' + actual);
      assert.equal(await page.locator('html').getAttribute('lang'), 'tr');
      assert.ok(await page.locator('main').count());
      if (width === 390 && path === '/') {
        const menu = page.locator('.menu-toggle');
        await menu.focus();
        await page.keyboard.press('Enter');
        assert.equal(await menu.getAttribute('aria-expanded'), 'true');
        await page.keyboard.press('Escape');
        assert.equal(await menu.getAttribute('aria-expanded'), 'false');
      }
    }
  }
  assert.deepEqual(errors, []);
});
