import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import pg from 'pg';
import { chromium } from 'playwright-core';
import { createAdmin, localProvider } from '../../backend/admin.mjs';
import { createApi } from '../../backend/api.mjs';
import { databasePool } from '../../backend/config.mjs';
import { localServer } from '../../backend/local.mjs';
import { preview } from '../../backend/preview.mjs';

test('Yönetim paneli · Chrome, HTTP ve PostgreSQL', async (t) => {
  assert.equal(process.env.PGHOST,'127.0.0.1');
  assert.match(process.env.PGDATABASE,/^odak_test_[a-z0-9_]+$/);
  const owner = new pg.Pool();
  const password = randomBytes(24).toString('hex');
  const actor = randomUUID(), second = randomUUID(), outsider = randomUUID();
  const adminUri = (user) => 'postgresql://' + user + ':' + password + '@127.0.0.1:' +
    process.env.PGPORT + '/' + process.env.PGDATABASE;
  await owner.query("create role odak_f205_admin login password '" + password + "';" +
    "create role odak_f205_guest login password '" + password + "';" +
    'grant odak_admin_bridge to odak_f205_admin; grant odak_booking_writer to odak_f205_guest;');
  await owner.query('insert into auth.users values($1),($2),($3)',[actor,second,outsider]);
  await owner.query('insert into odak.admin_memberships(user_id) values($1),($2)',[actor,second]);
  const admin = databasePool(adminUri('odak_f205_admin'),'local');
  const booking = databasePool(adminUri('odak_f205_guest'),'local');
  const source = { ODAK_API_MODE:'local',ODAK_LOCAL_ADMIN_EMAIL:'yonetici@example.invalid',
    ODAK_LOCAL_ADMIN_PASSWORD:'Sentetik-test-205',ODAK_LOCAL_ADMIN_ACTOR:actor };
  assert.equal(localProvider({ ...source, NETLIFY:'true' }), null);
  assert.equal(localProvider({ ...source, ODAK_API_MODE:'supabase' }), null);
  let handle;
  const server = localServer((...args) => handle(...args));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await Promise.all([owner.end(),admin.end(),booking.end()]);
  });
  await new Promise((resolve) => server.listen(0,'127.0.0.1',resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const secret = randomBytes(32);
  const provider = {
    ...localProvider(source),
    password: (input) => localProvider(input.email === 'ikinci@example.invalid' ?
      { ...source, ODAK_LOCAL_ADMIN_EMAIL:input.email,ODAK_LOCAL_ADMIN_ACTOR:second } :
      input.email === 'ziyaretci@example.invalid' ?
        { ...source, ODAK_LOCAL_ADMIN_EMAIL:input.email,ODAK_LOCAL_ADMIN_ACTOR:outsider } : source).password(input),
  };
  let management;
  function configure(db = admin) {
    management = createAdmin({ db, origin, secret, provider, local:true });
    const visitor = createApi({ origin, secret, booking });
    handle = preview((req,ip) => new URL(req.url).pathname.startsWith('/api/manage/') ?
      management(req,ip) : visitor(req,ip),origin);
  }
  configure();
  const browser = await chromium.launch({ executablePath:process.env.ODAK_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  t.after(async () => browser.close());
  const requests = [];
  const day = new Date(Date.now()+12*86400000).toISOString().slice(0,10);

  function call(context,path,options={}) {
    return context.request.fetch(origin+'/api/manage'+path,{ ...options,
      headers:{ Origin:origin,...options.headers } });
  }
  async function createPending(time='23:30') {
    const context = await browser.newContext();
    const key = randomBytes(32).toString('base64url');
    const held = await context.request.post(origin+'/api/holds',{ headers:{ Origin:origin,'Idempotency-Key':key },
      data:{ area:'bahce',date:day,time,minutes:120,party:1 } });
    assert.equal(held.status(),200);
    const { reference } = await held.json();
    const submitted = await context.request.post(origin+'/api/reservations/'+reference+'/submit',{
      headers:{ Origin:origin },data:{ participants:[{ name:'Örnek Kişi',channel:'email',value:time === '23:30' ? 'test@example.invalid' : 'test'+time.replace(':','')+'@example.invalid' }] } });
    assert.equal(submitted.status(),200);
    assert.equal((await submitted.json()).status,'pending');
    return { context, reference };
  }
  const first = await createPending();
  const guest = await browser.newContext();
  assert.equal((await call(guest,'/reservations/'+first.reference)).status(),401);
  assert.equal((await call(guest,'/login',{ method:'POST',data:{ email:'ziyaretci@example.invalid',password:source.ODAK_LOCAL_ADMIN_PASSWORD } })).status(),403);
  assert.equal((await call(guest,'/login',{ method:'POST',data:{ email:source.ODAK_LOCAL_ADMIN_EMAIL,password:'wrong' } })).status(),401);
  const context = await browser.newContext({ viewport:{ width:1440,height:960 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8500);
  page.on('pageerror',(error) => requests.push(error.message));
  await page.goto(origin+'/admin/');
  await page.locator('[name=email]').fill(source.ODAK_LOCAL_ADMIN_EMAIL);
  await page.locator('[name=password]').fill(source.ODAK_LOCAL_ADMIN_PASSWORD);
  await page.getByRole('button',{name:'Giriş yap'}).click();
  await page.getByRole('heading',{name:'Kat doluluğu'}).waitFor();
  const sessionCookie = (await context.cookies(origin+'/api/manage/session')).find((item) => item.name==='odak_admin');
  assert.ok(sessionCookie?.httpOnly && sessionCookie.sameSite==='Strict');
  assert.equal((await call(context,'/settings',{ method:'PUT',headers:{Origin:'https://fake.example'},
    data:{checkout_minutes:30,approval_minutes:90} })).status(),403);
  const screenshots = process.env.ODAK_ADMIN_TEST_OUTPUT || 'docs/f205';
  await mkdir(screenshots,{recursive:true});
  await page.screenshot({path:join(screenshots,'genel-bakis-1440.png'),fullPage:true});

  await page.getByRole('button',{name:'Rezervasyonlar',exact:true}).click();
  await page.locator('#reference').fill(first.reference);
  await page.getByRole('button',{name:'Filtrele'}).click();
  await page.getByRole('button',{name:/Detayı aç/}).click();
  await page.getByText('Örnek Kişi · test@example.invalid',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Rezervasyonu onayla'}).click();
  await page.getByRole('button',{name:'İşlemi onayla'}).click();
  await page.locator('#detail-status').getByText('Onaylandı',{exact:true}).waitFor();
  assert.equal((await (await first.context.request.get(origin+'/api/reservations/'+first.reference)).json()).status,'confirmed');
  await page.getByRole('button',{name:'Kapat',exact:true}).click();

  const inventory = await (await call(context,'/inventory')).json();
  const floor = inventory.find((area) => area.code==='bahce');
  const occupied = floor.places.find((place) => place.code==='B-01');
  assert.equal((await call(context,'/places',{ method:'PATCH',
    data:{ id:occupied.id,code:occupied.code,capacity:5,active:true } })).status(),409);
  assert.equal((await call(context,'/areas',{ method:'PATCH',data:{area_id:floor.id,active:false} })).status(),409);
  const meeting = inventory.find((area) => area.code==='toplanti');
  const add = await call(context,'/places',{ method:'POST',data:{area_id:meeting.id,code:'TEST-T-01',capacity:2,active:true} });
  assert.equal(add.status(),200);
  const extra = (await add.json()).id;
  assert.equal((await call(context,'/places',{method:'PATCH',data:{id:extra,code:'TEST-T-02',capacity:3,active:false}})).status(),200);
  const deadline = (await owner.query('select hold_until from odak.reservations where id=$1',[first.reference])).rows[0].hold_until;
  assert.equal((await call(context,'/settings',{ method:'PUT',data:{checkout_minutes:25,approval_minutes:90} })).status(),200);
  assert.equal((await call(context,'/settings',{ method:'PUT',data:{checkout_minutes:0,approval_minutes:90000} })).status(),400);
  assert.equal(+(await owner.query('select hold_until from odak.reservations where id=$1',[first.reference])).rows[0].hold_until,+deadline);

  const rejected = await createPending('12:00');
  await owner.query("update odak.reservations set created_at=now()-interval '30 minutes',submitted_at=now()-interval '20 minutes',hold_until=now()-interval '5 minutes' where id=$1",[rejected.reference]);
  const expiry = await call(context,'/reservations/'+rejected.reference+'/confirm',{method:'POST'});
  assert.equal((await expiry.json()).status,'expired');

  const race = await createPending('15:00');
  const anotherAdmin = await browser.newContext();
  assert.equal((await call(anotherAdmin,'/login',{method:'POST',data:{email:'ikinci@example.invalid',password:source.ODAK_LOCAL_ADMIN_PASSWORD}})).status(),200);
  const operations = await Promise.all([context,anotherAdmin].map((c) =>
    call(c,'/reservations/'+race.reference+'/confirm',{method:'POST'})));
  assert.deepEqual(operations.map((res)=>res.status()).sort(),[200,409]);
  const cancel = await call(context,'/reservations/'+race.reference+'/cancel',{method:'POST'});
  assert.equal((await cancel.json()).status,'cancelled');
  assert.equal((await call(context,'/reservations/'+race.reference+'/confirm',{method:'POST'})).status(),409);
  const audit = await (await call(context,'/history')).json();
  for (const kind of ['add_place','edit_place','save_settings','reservation_confirmed','reservation_cancelled'])
    assert.ok(audit.some((entry)=>entry.action===kind && entry.actor_id));
  assert.doesNotMatch(JSON.stringify(audit),/example\.invalid|Sentetik-test/);

  await page.getByRole('button',{name:'Takvim',exact:true}).click();
  await page.locator('#date').fill(day);
  await page.locator('#days').selectOption('7');
  await page.getByRole('button',{name:'Takvimi göster'}).click();
  await page.locator('#panel h2').nth(6).waitFor();
  assert.ok((await page.getByText('Onaylandı',{exact:true}).count()) >= 2);
  for (const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({ width,height:950 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth),true);
    if (width===390) {
      await page.getByRole('button',{name:'Yönetim menüsü'}).focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Escape');
      assert.equal(await page.getByRole('button',{name:'Yönetim menüsü'}).getAttribute('aria-expanded'),'false');
      await page.screenshot({path:join(screenshots,'takvim-390.png'),fullPage:true});
    }
  }

  await owner.query("update odak.admin_sessions set expires_at=now()-interval '1 second' where digest=$1",
    [createHash('sha256').update(sessionCookie.value).digest('hex')]);
  await page.getByRole('button',{name:'Genel bakış'}).click();
  await page.getByRole('heading',{name:'Yönetici girişi'}).waitFor();
  await page.getByText(/Oturum sona erdi/).waitFor();
  const secondCookie = (await anotherAdmin.cookies(origin+'/api/manage/session')).find((item)=>item.name==='odak_admin');
  assert.equal((await call(anotherAdmin,'/logout',{method:'POST'})).status(),200);
  assert.equal((await call(guest,'/session',{headers:{Cookie:'odak_admin='+secondCookie.value}})).status(),401);

  assert.equal((await call(context,'/login',{method:'POST',data:{email:source.ODAK_LOCAL_ADMIN_EMAIL,password:source.ODAK_LOCAL_ADMIN_PASSWORD}})).status(),200);
  const invalidDb = databasePool(adminUri('odak_no_such_admin'),'local');
  try {
    configure(invalidDb);
    const failed = await call(context,'/settings');
    assert.equal(failed.status(),500);
    assert.doesNotMatch(await failed.text(),/odak_no_such_admin|password/i);
  } finally { await invalidDb.end(); }
  assert.deepEqual(requests,[]);
});
