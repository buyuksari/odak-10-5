import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { test } from 'node:test';
import pg from 'pg';
import { chromium } from 'playwright-core';
import { createApi } from '../../backend/api.mjs';
import { databasePool } from '../../backend/config.mjs';
import { localServer } from '../../backend/local.mjs';
import { preview } from '../../backend/preview.mjs';

const { PGHOST, PGPORT, PGDATABASE } = process.env;
const date = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

test('Chrome, gerçek HTTP ve PostgreSQL 17.12 rezervasyon entegrasyonu', async (t) => {
  assert.equal(PGHOST, '127.0.0.1');
  assert.match(PGDATABASE, /^odak_test_[a-z0-9_]+$/);
  const owner = new pg.Pool();
  // Bu regresyon akışında yarışın tek uygun grup masası üzerinde gerçekleşmesini sağla.
  await owner.query("update odak.places set active=false where code in ('G-01','G-03','G-04','G-05')");
  const password = randomBytes(24).toString('hex');
  await owner.query("create role odak_browser_test login password '" + password +
    "'; grant odak_booking_writer to odak_browser_test");
  const booking = databasePool('postgresql://odak_browser_test:' + password + '@127.0.0.1:' + PGPORT + '/' + PGDATABASE, 'local');
  const actor = randomUUID();
  await owner.query('insert into auth.users(id) values ($1)', [actor]);
  await owner.query('insert into odak.admin_memberships(user_id) values ($1)', [actor]);
  let handler;
  const server = localServer((...args) => handler(...args));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  handler = preview(createApi({ origin, secret: randomBytes(32), booking }), origin);
  const browser = await chromium.launch({
    executablePath: process.env.ODAK_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  });
  t.after(async () => {
    await browser.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await Promise.all([booking.end(), owner.end()]);
  });
  const target = origin + '/rezervasyon.html?mod=veritabani';
  const screenshots = 'docs/f204';
  await mkdir(screenshots, { recursive: true });

  async function page(width = 1440) {
    const context = await browser.newContext({ viewport: { width, height: 950 }, timezoneId: 'UTC' });
    const p = await context.newPage();
    p.setDefaultTimeout(8000);
    p.errors = [];
    p.failedAssets = [];
    p.on('response', (res) => {
      if (res.status() >= 400 && new URL(res.url()).pathname.startsWith('/assets/')) p.failedAssets.push(res.url());
    });
    p.on('pageerror', (error) => p.errors.push(error));
    await p.goto(target);
    await p.waitForFunction(() => !document.querySelector('#rez-ileri').disabled);
    await p.evaluate(async () => { await document.fonts.ready; });
    assert.equal(await p.evaluate(() => [...document.fonts].some((font) =>
      font.family === 'Manrope' && font.status === 'loaded') && [...document.fonts].some((font) =>
      font.family === 'Fraunces' && font.status === 'loaded')), true);
    return p;
  }
  const next = (p) => p.locator('#rez-ileri').click();
  const hasStatus = (p, re) => p.waitForFunction((source) =>
    new RegExp(source).test(document.querySelector('#rez-db-durum').textContent), re.source);
  const getReference = (p) => p.evaluate(() => sessionStorage.getItem('odak-reservation-reference'));
  const section = async (p, index) => { await p.locator('[data-adim="' + index + '"]').waitFor({ state: 'visible' }); };
  async function select(p, area, offset, party = 6) {
    await p.locator('label:has(input[name="alan"][value="' + area + '"])').click();
    await next(p);
    await section(p, 1);
    await fillPlan(p, offset, party);
  }
  async function fillPlan(p, offset, party) {
    await p.locator('#tarih').fill(date(offset));
    await p.locator('#saat').fill('23:30');
    await p.locator('#sure').fill('2');
    await p.locator('#kisi').fill(String(party));
  }
  async function submit(p) {
    await p.locator('#ad').fill('Örnek Öğrenci');
    await p.locator('#ulasim').fill('ogrenci@example.invalid');
    for (const [index, name] of (await p.locator('#rez-katilimcilar input[id$="-0"]').all()).entries()) {
      await name.fill('Örnek Öğrenci');
      await p.locator('#katilimci-' + (index+2) + '-1').fill('ogrenci'+index+'@example.invalid');
    }
    await next(p);
    await section(p, 3);
    await p.evaluate(() => {
      const button = document.querySelector('#rez-ileri');
      button.click();
      button.click();
    });
    await section(p, 4);
    await hasStatus(p, /Yönetici onayı bekleniyor/);
  }
  async function expire(id, pending = false) {
    const submitted = pending ? ", submitted_at=now()-interval '20 minutes'" : '';
    await owner.query("update odak.reservations set created_at=now()-interval '30 minutes', hold_until=now()-interval '5 minutes'" +
      submitted + ' where id=$1', [id]);
  }

  const desktop = await page();
  await select(desktop, 'bir', 2);
  await desktop.locator('#tarih').fill('2020-01-01');
  await desktop.locator('#saat').fill('');
  await next(desktop);
  assert.match(await desktop.locator('#tarih-hata').textContent(), /Geçmiş/);
  assert.match(await desktop.locator('#saat-hata').textContent(), /Başlangıç/);
  await fillPlan(desktop, 2, 7);
  await next(desktop);
  await desktop.locator('#kisi-hata').getByText(/yeterli kapasite yok/).waitFor();
  await fillPlan(desktop, 2, 6);
  await next(desktop);
  await section(desktop, 2);
  await hasStatus(desktop, /geçici olarak ayrıldı/);
  assert.match(await desktop.locator('#rez-db-sure').textContent(), /14 dk|15 dk/);
  assert.equal((await desktop.locator('[data-ozet="yer"]').textContent()).trim(), 'G-02');
  const original = await getReference(desktop);
  const cookie = (await desktop.context().cookies(origin + '/api/reservations/' + original))
    .find((value) => value.name === 'odak_access');
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, 'Strict');
  const firstDeadline = (await owner.query('select hold_until from odak.reservations where id=$1', [original])).rows[0].hold_until;
  await desktop.reload();
  await section(desktop, 2);
  assert.equal(await getReference(desktop), original);
  assert.equal(+firstDeadline, +(await owner.query('select hold_until from odak.reservations where id=$1', [original])).rows[0].hold_until);
  await desktop.evaluate(() => { Date.now = () => 0; });
  assert.match(await desktop.locator('#rez-db-sure').textContent(), /14 dk|15 dk/);
  await desktop.screenshot({ path: screenshots + '/yer-tutma-1440.png', fullPage: true });
  await submit(desktop);
  assert.equal((await owner.query('select count(*)::int as n from odak.reservation_contacts where reservation_id=$1', [original])).rows[0].n, 1);
  const storage = await desktop.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
  assert.doesNotMatch(storage, /ogrenci|odak_access/);
  const until = (await owner.query('select extract(epoch from hold_until-submitted_at)::int as seconds from odak.reservations where id=$1', [original])).rows[0];
  assert.equal(until.seconds, 7200);
  await desktop.reload();
  await hasStatus(desktop, /Yönetici onayı bekleniyor/);

  const mobile = await page(390);
  await mobile.locator('label:has(input[name="yontem"][value="asistan"])').click();
  await mobile.locator('[data-ihtiyac="grup"]').focus();
  await mobile.keyboard.press('Enter');
  assert.match(await mobile.locator('#rez-yanit').textContent(), /veritabanından kontrol/);
  await mobile.locator('#rez-aktar').click();
  assert.ok(await mobile.locator('input[name="alan"][value="bir"]').isChecked());
  await next(mobile);
  await fillPlan(mobile, 2, 6);
  await next(mobile);
  await hasStatus(mobile, /Uygun yer bulunamadı/);
  const forbidden = await mobile.request.get(origin + '/api/reservations/' + original);
  assert.equal(forbidden.status(), 401);
  await owner.query("select odak.api_admin_transition($1,'confirmed',$2)", [original, actor]);
  await desktop.locator('#rez-db-yenile').click();
  await hasStatus(desktop, /Test rezervasyonu onaylandı/);
  await desktop.screenshot({ path: screenshots + '/onay-1440.png', fullPage: true });

  await fillPlan(mobile, 3, 4);
  await next(mobile);
  await section(mobile, 2);
  const previous = await getReference(mobile);
  await mobile.locator('#rez-geri').click();
  await section(mobile, 1);
  await mobile.locator('#rez-geri').click();
  await select(mobile, 'zemin', 3, 2);
  await next(mobile);
  await section(mobile, 2);
  assert.equal((await owner.query('select status from odak.reservations where id=$1', [previous])).rows[0].status, 'cancelled');
  await submit(mobile);
  await mobile.screenshot({ path: screenshots + '/talep-390.png', fullPage: true });
  await expire(await getReference(mobile), true);
  await mobile.locator('#rez-db-yenile').click();
  await hasStatus(mobile, /Süre doldu/);

  const expiring = await page(768);
  await select(expiring, 'iki', 4, 1);
  await next(expiring);
  await section(expiring, 2);
  const held = await getReference(expiring);
  await owner.query("update odak.reservations set hold_until=clock_timestamp()+interval '3 seconds' where id=$1", [held]);
  await expiring.locator('#rez-db-yenile').click();
  await expiring.waitForFunction(() => /0 dk/.test(document.querySelector('#rez-db-sure').textContent));
  await hasStatus(expiring, /Süre doldu/);

  const [a, b] = await Promise.all([page(320), page(390)]);
  await Promise.all([select(a, 'bir', 5), select(b, 'bir', 5)]);
  await Promise.all([next(a), next(b)]);
  await Promise.all([hasStatus(a, /geçici olarak ayrıldı|Uygun yer bulunamadı|uygun yer kalmadı/),
    hasStatus(b, /geçici olarak ayrıldı|Uygun yer bulunamadı|uygun yer kalmadı/)]);
  const real = (await owner.query("select count(*)::int as n from odak.reservations where starts_at=($1::date+time '23:30') at time zone 'Europe/Istanbul' and status='held'", [date(5)])).rows[0];
  assert.equal(real.n, 1);
  const winning = (await getReference(a)) ? a : b;
  await winning.locator('#rez-db-iptal').click();
  await hasStatus(winning, /iptal edildi/i);

  const network = await page(320);
  await select(network, 'iki', 6, 1);
  await network.route('**/api/availability', (route) => route.abort('internetdisconnected'));
  await next(network);
  await hasStatus(network, /Sistem bağlantı hatası/);
  await network.unroute('**/api/availability');
  let errorPool;
  try {
    errorPool = databasePool('postgresql://odak_no_such_role:' + password + '@127.0.0.1:' + PGPORT + '/' + PGDATABASE, 'local');
    handler = preview(createApi({ origin, secret: randomBytes(32), booking: errorPool }), origin);
    await next(network);
    await hasStatus(network, /Beklenmeyen bir hata/);
    assert.doesNotMatch(await network.locator('#rez-db-durum').textContent(), /odak_no_such_role|postgres/i);
    const unused = localServer(() => new Response());
    await new Promise((resolve) => unused.listen(0, '127.0.0.1', resolve));
    const deadPort = unused.address().port;
    await new Promise((resolve) => unused.close(resolve));
    const disconnected = databasePool('postgresql://odak_browser_test:' + password + '@127.0.0.1:' + deadPort + '/' + PGDATABASE, 'local');
    try {
      handler = preview(createApi({ origin, secret: randomBytes(32), booking: disconnected }), origin);
      await next(network);
      await hasStatus(network, /Rezervasyon hizmetine şu anda ulaşılamıyor/);
    } finally { await disconnected.end(); }
  } finally { await errorPool?.end(); }
  assert.equal(await getReference(network), null);

  for (const p of [desktop, mobile, expiring, a, b, network]) {
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(p.errors, []);
    assert.deepEqual(p.failedAssets, []);
  }
  await network.goto(origin + '/rezervasyon.html');
  await network.waitForFunction(() => !document.querySelector('#rez-uygulama').inert);
  assert.match(await network.locator('#rez-mod-notu').textContent(), /Ders projesi simülasyonu/);
  assert.equal((await network.request.get(origin + '/docs/reservation-api.md')).status(), 404);
  assert.equal((await network.request.get(origin + '/.env.example')).status(), 404);
});
