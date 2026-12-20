import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import net from 'node:net';
import { test } from 'node:test';
import pg from 'pg';
import { chromium } from 'playwright-core';
import { databasePool } from '../../backend/config.mjs';
import { demoServer } from '../../backend/local.mjs';

test('Güncel rezervasyon kuralları: PostgreSQL, HTTP ve Chrome', async (t) => {
  assert.equal(process.env.PGHOST, '127.0.0.1');
  assert.equal(process.env.PGDATABASE, 'odak_test_rules');
  const owner = new pg.Pool();
  const password = randomBytes(16).toString('hex');
  await owner.query("create role odak_rules login password '" + password + "'; grant odak_booking_writer to odak_rules");
  const pool = databasePool('postgresql://odak_rules:' + password + '@127.0.0.1:' +
    process.env.PGPORT + '/odak_test_rules', 'local');
  const port = await new Promise((resolve) => {
    const socket = net.createServer();
    socket.listen(0,'127.0.0.1', () => { const chosen=socket.address().port; socket.close(() => resolve(chosen)); });
  });
  const origin = 'http://127.0.0.1:' + port;
  const server = demoServer({ booking: pool, origin, secret: randomBytes(32) }, null);
  await new Promise((resolve) => server.listen(port,'127.0.0.1',resolve));
  let browser;
  t.after(async () => {
    await browser?.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await Promise.all([owner.end(),pool.end()]);
  });
  const inventory = (await owner.query('select a.code,count(*)::int as n,min(p.capacity) as low,max(p.capacity) as high from odak.areas a join odak.places p on p.area_id=a.id where p.active group by a.code')).rows;
  assert.deepEqual(Object.fromEntries(inventory.map(({code,n,low,high})=>[code,[n,low,high]])),
    { bahce:[1,15,15],zemin:[1,30,30],toplanti:[4,6,6],bir:[5,6,6],iki:[40,1,1] });
  browser = await chromium.launch({ executablePath: process.env.ODAK_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const context = await browser.newContext();
  const date = new Date(Date.now()+3*86400000).toISOString().slice(0,10);
  const plan = (area,party,time='19:00',minutes=60) => ({area,party,date,time,minutes});
  const post = (path,data,extra={}) => context.request.post(origin+'/api/'+path,{headers:{Origin:origin,...extra},data});
  const hold = async (data) => {
    const result = await post('holds',data,{'Idempotency-Key':randomBytes(32).toString('base64url')});
    assert.equal(result.status(),200, await result.text());
    return (await result.json()).reference;
  };
  const email = (value) => ({name:'Örnek Kişi',channel:'email',value});
  const phone = (value) => ({name:'Örnek Kişi',channel:'phone',value});
  const submit = (id,participants) => post('reservations/'+id+'/submit',{participants});
  for (const [area,party,ok] of [['bahce',15,200],['bahce',16,422],['zemin',30,200],['bir',1,200],['iki',2,422]]) {
    assert.equal((await post('availability',plan(area,party))).status(),ok);
  }
  assert.equal((await (await post('availability',plan('zemin',1,'19:00',270))).json()).error.code,'max_duration');
  const first = await hold(plan('bir',1,'18:00'));
  const firstResult = await submit(first,[email('Ornek@EXAMPLE.invalid')]);
  assert.equal(firstResult.status(),200,await firstResult.text());
  const duplicate = await hold(plan('iki',1,'19:00'));
  assert.equal((await (await submit(duplicate,[email('ornek@example.invalid')])).json()).error.code,'person_day_conflict');
  const group = await hold(plan('bahce',2,'19:00'));
  assert.equal((await (await submit(group,[email('a@example.invalid')])).json()).error.code,'invalid_participants');
  assert.equal((await (await submit(group,[phone('05550000000'),phone('+90 555 000 00 00')])).json()).error.code,'duplicate_participant');
  assert.equal((await (await submit(group,[email('a@example.invalid'),email('ornek@example.invalid')])).json()).error.code,'participant_day_conflict');
  const groupResult = await submit(group,[email('a@example.invalid'),phone('05550000000')]);
  assert.equal(groupResult.status(),200,await groupResult.text());
  assert.equal((await owner.query('select count(*)::int n from odak.reservation_participants where reservation_id=$1',[group])).rows[0].n,2);
  const other = await hold(plan('toplanti',1,'21:00'));
  assert.equal((await (await submit(other,[phone('00905550000000')])).json()).error.code,'person_day_conflict');

  const dbHold = async (key, area, at, party=1, time='12:00', minutes=60) => (await owner.query(
    'select * from odak.create_reservation($1,$2,$3::date,$4::time,$5,$6)',
    [key,area,at,time,minutes,party])).rows[0];
  const submitDb = (key,row,people) => owner.query(
    'select odak.submit_reservation($1,$2,$3::jsonb) as status',[row.reservation_id,key,JSON.stringify(people)]);
  const names = (count, seed) => Array.from({length:count},(_,i)=>email(seed+i+'@example.invalid'));
  const raceDay = new Date(Date.now()+4*86400000).toISOString().slice(0,10);
  const keys = [randomUUID(),randomUUID()];
  const holds = await Promise.all([dbHold(keys[0],'bahce',raceDay),dbHold(keys[1],'zemin',raceDay)]);
  const race = await Promise.allSettled(holds.map((row,index) => owner.query(
    'select odak.submit_reservation($1,$2,$3::jsonb)',[row.reservation_id,keys[index],
      JSON.stringify([email('concurrent@example.invalid')])])));
  assert.equal(race.filter((item)=>item.status==='fulfilled').length,1);
  assert.equal(race.find((item)=>item.status==='rejected').reason.message,'person_day_conflict');

  const quietDay = new Date(Date.now()+5*86400000).toISOString().slice(0,10);
  for (let n=1;n<=40;n++) {
    assert.equal((await dbHold(randomUUID(),'iki',quietDay)).place_code,'S-'+String(n).padStart(2,'0'));
  }
  await assert.rejects(dbHold(randomUUID(),'iki',quietDay),{message:'no_available_place'});
  for (const [area,count] of [['toplanti',3],['bir',5]]) {
    for (let n=1;n<=count;n++) await dbHold(randomUUID(),area,quietDay,6);
    await assert.rejects(dbHold(randomUUID(),area,quietDay),{message:'no_available_place'});
  }

  const sharedDay = new Date(Date.now()+8*86400000).toISOString().slice(0,10);
  const garden = [];
  for (const count of [1,5,9]) {
    const id = randomUUID();
    const row = await dbHold(id,'bahce',sharedDay,count);
    garden.push(row);
    assert.equal((await submitDb(id,row,names(count,'garden'+count+'x'))).rows[0].status,'pending');
  }
  assert.equal(new Set(garden.map((row)=>row.place_code)).size,1);
  await assert.rejects(dbHold(randomUUID(),'bahce',sharedDay),{message:'no_available_place'});
  const actor = randomUUID();
  await owner.query('insert into auth.users values($1)',[actor]);
  await owner.query('insert into odak.admin_memberships(user_id) values($1)',[actor]);
  const detail = (await owner.query("select odak.admin_operation($1,'detail',jsonb_build_object('reference',$2::text)) as detail",
    [actor,garden[1].reservation_id])).rows[0].detail;
  assert.equal(detail.participants.length,5);
  await owner.query("select odak.api_admin_transition($1,'cancelled',$2)",[garden[1].reservation_id,actor]);
  await assert.rejects(dbHold(randomUUID(),'bahce',sharedDay,6),{message:'no_available_place'});
  assert.equal((await dbHold(randomUUID(),'bahce',sharedDay,5)).place_code,'B-01');
  const cafe = await Promise.allSettled([dbHold(randomUUID(),'zemin',sharedDay,16), dbHold(randomUUID(),'zemin',sharedDay,16)]);
  assert.equal(cafe.filter((item)=>item.status==='fulfilled').length,1);
  const spare = await dbHold(randomUUID(),'zemin',sharedDay,14);
  await assert.rejects(dbHold(randomUUID(),'zemin',sharedDay),{message:'no_available_place'});
  await owner.query("update odak.reservations set created_at=now()-interval '25 minutes',hold_until=now()-interval '5 minutes' where id=$1",
    [spare.reservation_id]);
  await assert.rejects(dbHold(randomUUID(),'zemin',sharedDay,15),{message:'no_available_place'});
  assert.equal((await dbHold(randomUUID(),'zemin',sharedDay,14)).place_code,'Z-01');
  const tables = [];
  for (const count of [1,2,3,5]) tables.push((await dbHold(randomUUID(),'bir',sharedDay,count)).place_code);
  assert.deepEqual(tables,['G-01','G-01','G-01','G-02']);
  const midnightDay = new Date(Date.now()+9*86400000).toISOString().slice(0,10);
  const tomorrow = new Date(Date.now()+10*86400000).toISOString().slice(0,10);
  const key1 = randomUUID();
  const firstNight = await dbHold(key1,'iki',midnightDay,1,'23:00',240);
  await submitDb(key1,firstNight,[{...email(' mixed@example.invalid '),alternate:' +90 (555) 111-22-33 '}]);
  const key2 = randomUUID();
  const secondDay = await dbHold(key2,'iki',tomorrow,1,'16:00');
  await assert.rejects(submitDb(key2,secondDay,[phone('0555 111 22 33')]),{message:'person_day_conflict'});
  await assert.rejects(submitDb(key2,secondDay,[email('MIXED@example.invalid')]),{message:'person_day_conflict'});
  const key3 = randomUUID();
  const boundary = await dbHold(key3,'iki',midnightDay,1,'23:00',60);
  await submitDb(key3,boundary,[email('boundary@example.invalid')]);
  assert.equal((await submitDb(key2,secondDay,[email('boundary@example.invalid')])).rows[0].status,'pending');
  await owner.query("select odak.api_admin_transition($1,'cancelled',$2)",[firstNight.reservation_id,actor]);
  const cancelledKey = randomUUID();
  const retry = await dbHold(cancelledKey,'iki',tomorrow,1,'17:00');
  assert.equal((await submitDb(cancelledKey,retry,[phone('0555 111 22 33')])).rows[0].status,'pending');
  await owner.query("update odak.reservations set created_at=now()-interval '30 minutes',submitted_at=now()-interval '20 minutes',hold_until=now()-interval '5 minutes' where id=$1",[retry.reservation_id]);
  const expiredKey = randomUUID();
  const expiredRetry = await dbHold(expiredKey,'iki',tomorrow,1,'18:00');
  assert.equal((await submitDb(expiredKey,expiredRetry,[phone('00905551112233')])).rows[0].status,'pending');

  const get = await browser.newContext({viewport:{width:390,height:800}});
  const page = await get.newPage();
  await page.goto(origin+'/rezervasyon.html');
  await page.getByText(/Yerel veritabanı testi/).waitFor();
  const choose = (area) => page.locator('label:has(input[name="alan"][value="'+area+'"])').click();
  const next = () => page.locator('#rez-ileri').click();
  await choose('bir');
  await next();
  await page.locator('#kisi').fill('2');
  await page.locator('#rez-geri').click();
  await choose('iki');
  await page.getByText(/Kişi sayısı 1 olarak güncellendi/).waitFor();
  await next();
  assert.equal(await page.locator('#kisi').inputValue(),'1');
  assert.equal(await page.locator('#kisi').getAttribute('max'),'1');
  assert.equal(await page.locator('#kisi').evaluate((field)=>field.readOnly),true);
  await page.locator('#tarih').fill(date);
  await page.locator('#saat').fill('22:00');
  await page.locator('#sure').fill('4.5');
  await next();
  assert.equal(await page.locator('#sure-hata').textContent(),'Bir rezervasyon en fazla 4 saat olabilir.');
  await page.locator('#sure').fill('4');
  await next();
  await page.locator('#ad').fill('Örnek Öğrenci');
  await page.locator('#ulasim').fill('son@example.invalid');
  await next();
  await page.getByRole('button',{name:'Rezervasyonu tamamla'}).click();
  await page.getByText(/Yönetici onayı bekleniyor/).waitFor();
  const ref = await page.evaluate(() => sessionStorage.getItem('odak-reservation-reference'));
  await owner.query("update odak.reservations set status='cancelled' where id=$1",[ref]);
  await page.locator('#rez-db-yenile').click();
  await page.getByText(/Bu rezervasyon iptal edildi/).waitFor();
  const link = page.locator('#rez-db-durum').getByRole('link',{name:'İletişim'});
  assert.equal(await link.getAttribute('href'),'iletisim.html');
  assert.equal((await page.request.get(origin+'/iletisim.html')).status(),200);
  await page.locator('#rez-yeni').click();
  await choose('zemin');
  await next();
  await page.locator('#tarih').fill(date);
  await page.locator('#saat').fill('22:30');
  await page.locator('#sure').fill('1');
  await page.locator('#kisi').fill('2');
  await next();
  await page.locator('#ad').fill('Örnek Katılımcı');
  await page.locator('#ulasim').fill('ayni@example.invalid');
  await next();
  await page.locator('#katilimci-2-0-hata').getByText('Adını ve soyadını gir.').waitFor();
  await page.locator('#katilimci-2-0').fill('Örnek Katılımcı');
  await page.locator('#katilimci-2-1').fill('AYNI@example.invalid');
  await next();
  await page.locator('#katilimci-2-1-hata').getByText(/Bu iletişim bilgisi zaten kullanıldı/).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth),true);
});
