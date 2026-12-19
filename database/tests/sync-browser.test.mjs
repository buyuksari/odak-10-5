import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { test } from 'node:test';
import pg from 'pg';
import { chromium } from 'playwright-core';
import { localProvider } from '../../backend/admin.mjs';
import { databasePool } from '../../backend/config.mjs';
import { demoServer } from '../../backend/local.mjs';

function availablePort() {
  const listener = createServer();
  return new Promise((resolve,reject) => {
    listener.once('error',reject);
    listener.listen(0,'127.0.0.1',() => {
      const number = listener.address().port;
      listener.close((error) => error ? reject(error) : resolve(number));
    });
  });
}

test('İki oturumda baştan sona gecikme ve rezervasyon tutarlılığı', async (t) => {
  assert.equal(process.env.PGHOST,'127.0.0.1');
  assert.equal(process.env.PGDATABASE,'odak_test_f2051');
  const owner = new pg.Pool();
  const password = randomBytes(16).toString('hex');
  const actor = randomUUID();
  await owner.query("create role odak_sync_visitor login password '"+password+"'; "+
    "create role odak_sync_admin login password '"+password+"'; "+
    'grant odak_booking_writer to odak_sync_visitor; grant odak_admin_bridge to odak_sync_admin;');
  await owner.query('insert into auth.users values ($1)',[actor]);
  await owner.query('insert into odak.admin_memberships(user_id) values ($1)',[actor]);
  const uri = (name) => 'postgresql://'+name+':'+password+'@127.0.0.1:'+process.env.PGPORT+'/'+process.env.PGDATABASE;
  const booking = databasePool(uri('odak_sync_visitor'),'local');
  const admin = databasePool(uri('odak_sync_admin'),'local');
  const port = await availablePort();
  const origin = 'http://127.0.0.1:'+port;
  const env = { ODAK_API_MODE:'local',ODAK_LOCAL_ADMIN_EMAIL:'operator@example.invalid',
    ODAK_LOCAL_ADMIN_PASSWORD:'Demo-Only-2051',ODAK_LOCAL_ADMIN_ACTOR:actor };
  const server = demoServer({ origin,secret:randomBytes(32),booking,admin },localProvider(env),
    { ODAK_API_MODE:'local', ODAK_AI_MODE:'mock' });
  await new Promise((resolve,reject) => { server.once('error',reject); server.listen(port,'127.0.0.1',resolve); });
  let browser;
  t.after(async () => {
    await browser?.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await Promise.all([booking.end(),admin.end(),owner.end()]);
  });
  browser = await chromium.launch({ executablePath:process.env.ODAK_CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const dir = process.env.ODAK_SYNC_OUTPUT || 'docs/f2051';
  await mkdir(dir,{recursive:true});
  const metrics = {};
  const errors = [];
  const date = new Date(Date.now()+3*86400000).toISOString().slice(0,10);
  const plan = { area:'bahce',date,time:'23:30',minutes:60,party:15 };
  async function tab(width=1440) {
    const context = await browser.newContext({ viewport:{ width,height:920 } });
    const p = await context.newPage();
    p.setDefaultTimeout(18000);
    p.on('pageerror',(error)=>errors.push(error.message));
    return p;
  }
  const manager = await tab();
  const visitor = await tab(390);
  await manager.goto(origin+'/admin/');
  await manager.locator('#password-toggle').click();
  assert.equal(await manager.locator('#admin-password').getAttribute('type'),'text');
  await manager.locator('#password-toggle').click();
  await manager.screenshot({path:dir+'/giris-1440.png',fullPage:true});
  await manager.locator('[name=email]').fill(env.ODAK_LOCAL_ADMIN_EMAIL);
  await manager.locator('[name=password]').fill(env.ODAK_LOCAL_ADMIN_PASSWORD);
  await manager.getByRole('button',{name:'Giriş yap'}).click();
  await manager.getByRole('heading',{name:'Kat doluluğu'}).waitFor();
  const initial = await manager.locator('#last-update').textContent();

  await visitor.goto(origin+'/rezervasyon.html');
  await visitor.getByText(/Yerel veritabanı testi/).waitFor();
  const next = (page) => page.locator('#rez-ileri').click();
  async function enterPlan(page) {
    await page.locator('label:has(input[value="bahce"])').click();
    await next(page);
    await page.locator('#tarih').fill(plan.date);
    await page.locator('#saat').fill(plan.time);
    await page.locator('#sure').fill(String(plan.minutes/60));
    await page.locator('#kisi').fill(String(plan.party));
    await next(page);
  }
  const bookingCount = async () => (await owner.query('select count(*)::int as n from odak.reservations')).rows[0].n;
  const beforeAssistant = await bookingCount();
  await visitor.locator('[value=asistan]').check();
  await visitor.getByText('Yerel test · Taklit sağlayıcı').waitFor();
  for (const message of ['Bahçe',plan.date,plan.time,plan.minutes + ' dakika',plan.party + ' kişi']) {
    const response = visitor.waitForResponse((r) => r.url().endsWith('/api/assistant/turn'));
    await visitor.locator('#odak-chat-message').fill(message);
    await visitor.locator('#odak-chat-message').press('Enter');
    const body = await (await response).json();
    assert.equal(body.metrics.calls,0);
    await visitor.locator('#odak-chat-send').waitFor({ state:'visible' });
  }
  await visitor.getByText('Uygun görünüyor, yer ayrılmadı.', {exact:false}).last().waitFor();
  assert.equal(await bookingCount(),beforeAssistant);
  await visitor.locator('#odak-chat-transfer').click();
  await visitor.getByText('Uygun yer bulundu ve geçici olarak ayrıldı.',{exact:true}).waitFor();
  assert.equal(await visitor.locator('#kisi').inputValue(),String(plan.party));
  await visitor.locator('#ad').fill('Örnek Kullanıcı');
  await visitor.locator('#ulasim').fill('ornek@example.invalid');
  for (let i=2;i<=15;i++) {
    await visitor.locator('#katilimci-'+i+'-0').fill('Örnek Katılımcı');
    await visitor.locator('#katilimci-'+i+'-1').fill('ornek'+i+'@example.invalid');
  }
  let timestamp = performance.now();
  await next(visitor);
  await visitor.locator('#rez-db-durum').getByText(/Yönetici onayı bekleniyor/).waitFor();
  const id = await visitor.evaluate(() => sessionStorage.getItem('odak-reservation-reference'));
  const cardUrl = origin + '/api/reservations/' + id + '/entry-cards';
  assert.deepEqual((await (await visitor.request.get(cardUrl)).json()).cards, []);
  await manager.getByRole('button',{name:'Detayı aç · '+id}).waitFor();
  metrics.newRequestSeconds = +( (performance.now() - timestamp)/1000 ).toFixed(2);
  assert.notEqual(await manager.locator('#last-update').textContent(),initial);
  await manager.screenshot({path:dir+'/genel-bakis-1440.png',fullPage:true});

  await manager.getByRole('button',{name:'Detayı aç · '+id}).click();
  await manager.getByText('Katılımcı 15',{exact:true}).waitFor();
  await manager.getByText('Örnek Katılımcı · ornek15@example.invalid',{exact:true}).waitFor();
  await manager.getByRole('button',{name:'Rezervasyonu onayla'}).click();
  timestamp = performance.now();
  await manager.getByRole('button',{name:'İşlemi onayla'}).click();
  await visitor.locator('#rez-db-durum').getByText('Test rezervasyonu onaylandı.').waitFor();
  metrics.confirmSeconds = +((performance.now()-timestamp)/1000).toFixed(2);
  assert.equal((await visitor.request.get(origin+'/api/manage/session')).status(),401);
  assert.equal((await manager.request.get(origin+'/api/reservations/'+id)).status(),401);

  const collision = await tab();
  await collision.goto(origin+'/rezervasyon.html');
  await enterPlan(collision);
  await collision.locator('#rez-db-durum').getByText(/Uygun yer bulunamadı/).waitFor();
  const slot = "starts_at = ($1::date + time '23:30') at time zone 'Europe/Istanbul'";
  const count = async () => (await owner.query(
    "select count(*)::int as total from odak.reservations where "+slot+
    " and status in ('held','pending','confirmed')",[date])).rows[0].total;
  assert.equal(await count(),1);
  await visitor.getByRole('heading', { name: 'Giriş kartların' }).waitFor();
  const cards = (await (await visitor.request.get(cardUrl)).json()).cards;
  assert.equal(cards.length, 15);
  assert.equal(new Set(cards.map((card) => card.manual)).size, 15);
  assert.equal((await manager.request.get(cardUrl)).status(), 401);
  await visitor.addScriptTag({ url: origin + '/admin/qr-decoder.js' });
  const qr = await visitor.evaluate(async (source) => {
    const image = await createImageBitmap(await (await fetch(source)).blob());
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    return window.jsQR(ctx.getImageData(0, 0, image.width, image.height).data, image.width, image.height)?.data;
  }, cards[0].image);
  assert.match(qr, /^ODAK1:[0-9a-f-]{36}$/);
  assert.notEqual(qr.split(':')[1], cards[0].manual.split(':')[1]);
  const downloading = visitor.waitForEvent('download');
  await visitor.getByRole('button', { name: 'Giriş kartını indir' }).first().click();
  assert.match((await downloading).suggestedFilename(), /\.png$/);
  const check = (page, action, data) => page.request.post(origin + '/api/manage/check-in/' + action, { headers: { Origin: origin }, data });
  assert.equal((await check(visitor, 'verify', { code: qr })).status(), 401);
  assert.equal((await (await check(manager, 'verify', { code: 'ODAK1:' + randomUUID() })).json()).state, 'invalid');
  assert.equal((await (await check(manager, 'verify', { code: qr })).json()).state, 'too_early');

  const old = (await owner.query('select starts_at,ends_at,created_at,hold_until,submitted_at from odak.reservations where id=$1',[id])).rows[0];
  await owner.query(`update odak.reservations set starts_at=now()-interval '5 minutes',
    ends_at=now()-interval '5 minutes'+interval '1 hour', created_at=now()-interval '2 hours',
    hold_until=now()-interval '10 minutes', submitted_at=now()-interval '30 minutes' where id=$1`,[id]);
  const verified = await (await check(manager, 'verify', { code: qr })).json();
  assert.equal(verified.state, 'eligible');
  assert.equal(verified.group.length, 15);
  assert.equal(verified.checked_in_at, null);
  assert.equal((await check(manager, 'confirm', { code: qr, proof: 'invalid' })).status(),400);
  const replay = await Promise.all([1,2].map(async () => (await (await check(manager,'confirm',{ code:qr, proof:verified.proof })).json()).state));
  assert.deepEqual(replay.sort(), ['already_checked_in','checked_in']);
  await manager.getByRole('button',{name:'Kapat',exact:true}).click();
  await manager.getByRole('button',{name:'Giriş kontrolü',exact:true}).click();
  await manager.getByLabel('Manuel giriş kodu').fill(cards[1].manual);
  await manager.getByRole('button',{name:'Kodu doğrula'}).click();
  await manager.getByText('Girişe uygun. Kaydetmek için onay ver.').waitFor();
  await manager.getByRole('button',{name:'Girişi onayla'}).click();
  await manager.getByText('Giriş kaydedildi.',{exact:true}).waitFor();
  assert.equal((await owner.query('select count(*)::int as n from odak.reservation_participants where reservation_id=$1 and checked_in_at is not null',[id])).rows[0].n,2);
  await owner.query('update odak.reservations set starts_at=$2,ends_at=$3,created_at=$4,hold_until=$5,submitted_at=$6 where id=$1',
    [id,old.starts_at,old.ends_at,old.created_at,old.hold_until,old.submitted_at]);
  await manager.getByRole('button',{name:'Genel bakış',exact:true}).click();
  await manager.getByRole('button',{name:'Detayı aç · '+id}).click();

  await manager.getByRole('button',{name:'Rezervasyonu iptal et'}).click();
  timestamp = performance.now();
  await manager.getByRole('button',{name:'İşlemi onayla'}).click();
  await visitor.locator('#rez-db-durum').getByText(/iptal edildi/i).waitFor();
  metrics.cancelSeconds = +((performance.now()-timestamp)/1000).toFixed(2);
  assert.equal(await count(),0);
  assert.equal((await (await check(manager, 'verify', { code: qr })).json()).state, 'cancelled');
  assert.deepEqual((await (await visitor.request.get(cardUrl)).json()).cards, []);
  assert.equal((await owner.query('select status from odak.reservations where id=$1',[id])).rows[0].status,'cancelled');
  assert.equal((await owner.query('select count(*)::int as n from odak.reservation_events where reservation_id=$1 and to_status in (\'confirmed\',\'cancelled\')',[id])).rows[0].n,2);
  await next(collision);
  await collision.locator('#rez-db-durum').getByText(/geçici olarak ayrıldı/).waitFor();
  assert.equal(await count(),1);
  await manager.getByRole('button',{name:'Kapat',exact:true}).click();
  await manager.getByRole('button',{name:'Takvim',exact:true}).click();
  await manager.locator('#date').fill(date);
  await manager.getByRole('button',{name:'Takvimi göster'}).click();
  await manager.locator('#panel').getByText('İptal edildi',{exact:true}).waitFor();
  await manager.setViewportSize({ width:390,height:920 });
  assert.equal(await manager.evaluate(() => document.documentElement.scrollWidth<=innerWidth),true);
  await manager.screenshot({path:dir+'/takvim-390.png',fullPage:true});
  for (const width of [320,390,768,1024,1440]) {
    await manager.setViewportSize({width,height:920});
    assert.equal(await manager.evaluate(() => document.documentElement.scrollWidth<=innerWidth),true);
  }
  const classic = await tab();
  await classic.goto(origin + '/rezervasyon.html');
  await classic.locator('[value=iki]').check();
  await next(classic);
  await classic.locator('#tarih').fill(date);
  await classic.locator('#saat').fill('20:30');
  await classic.locator('#sure').fill('1');
  await next(classic);
  await classic.getByText('Uygun yer bulundu ve geçici olarak ayrıldı.',{exact:true}).waitFor();
  await next(classic);
  assert.equal(await classic.evaluate(() => document.activeElement.id),'ad');
  await classic.locator('#ad').fill('Örnek Bireysel');
  await classic.locator('#ulasim').fill('yanlis-adres');
  await next(classic);
  assert.equal(await classic.evaluate(() => document.activeElement.id),'ulasim');
  assert.ok(await classic.locator('#ulasim-hata').textContent());
  await classic.locator('#ulasim').fill('bireysel@example.invalid');
  assert.equal(await classic.locator('#ulasim-hata').textContent(),'');
  await next(classic);
  await next(classic);
  await classic.locator('#rez-db-durum').getByText(/Yönetici onayı bekleniyor/).waitFor();
  const singleId = await classic.evaluate(() => sessionStorage.getItem('odak-reservation-reference'));
  const singleCode = (await owner.query('select manual_entry from odak.reservation_participants where reservation_id=$1',[singleId])).rows[0].manual_entry;
  const code = 'ODAKM1:' + singleCode;
  assert.equal((await (await check(manager,'verify',{code})).json()).state,'pending');
  const confirmed = await manager.request.post(origin + '/api/manage/reservations/' + singleId + '/confirm', { headers: { Origin: origin } });
  assert.equal(confirmed.status(),200);
  await classic.getByRole('heading',{name:'Giriş kartların'}).waitFor();
  assert.equal(await classic.locator('#rez-entry-list article').count(),1);
  await owner.query(`update odak.reservations set starts_at=now()-interval '5 minutes',
    ends_at=now()+interval '55 minutes', created_at=now()-interval '2 hours',
    hold_until=now()-interval '10 minutes', submitted_at=now()-interval '30 minutes' where id=$1`,[singleId]);
  const single = await (await check(manager,'verify',{code})).json();
  assert.equal(single.state,'eligible');
  assert.equal((await (await check(manager,'confirm',{code,proof:single.proof})).json()).state,'checked_in');
  await owner.query(`update odak.reservations set starts_at=now()-interval '2 hours',
    ends_at=now()-interval '1 hour', created_at=now()-interval '4 hours',
    hold_until=now()-interval '3 hours', submitted_at=now()-interval '3 hours 30 minutes' where id=$1`,[singleId]);
  assert.equal((await (await check(manager,'verify',{code})).json()).state,'expired');
  assert.deepEqual(errors,[]);
  await writeFile(dir+'/measurements.json',JSON.stringify(metrics,null,2)+'\n');
  console.log(JSON.stringify(metrics));
});
