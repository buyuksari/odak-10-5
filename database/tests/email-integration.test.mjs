import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { test } from 'node:test';
import pg from 'pg';
import { chromium } from 'playwright-core';
import { preview } from '../../backend/preview.mjs';
import { localServer } from '../../backend/local.mjs';
import { createMockMail, deliverNotifications, renderNotification } from '../../backend/notifications.mjs';

test('Netlify form taklidi ve PostgreSQL bildirim kuyruğu', async (t) => {
  assert.equal(process.env.PGHOST,'127.0.0.1');
  assert.equal(process.env.PGDATABASE,'odak_test_email');
  const db = new pg.Pool();
  t.after(() => db.end());
  const actor = randomUUID();
  await db.query('insert into auth.users values($1)',[actor]);
  await db.query('insert into odak.admin_memberships(user_id) values($1)',[actor]);

  const day = new Date(Date.now()+3*86400000).toISOString().slice(0,10);
  async function pending(area,value,channel='email',alternate=null) {
    const key = randomUUID();
    const {rows:[held]}=await db.query("select * from odak.create_reservation($1,$2,$3::date,'23:30',60,1)",[key,area,day]);
    await db.query('select odak.submit_reservation($1,$2,$3::jsonb)',[held.reservation_id,key,
      JSON.stringify([{name:'Örnek Öğrenci',channel,value,alternate}])]);
    return held.reservation_id;
  }
  const id = await pending('iki','ornek@example.invalid');
  const mock = createMockMail();
  const options = {business:'isletme@example.invalid'};
  const outcomes=await Promise.all([deliverNotifications(db,mock,options),deliverNotifications(db,mock,options)]);
  assert.equal(outcomes.reduce((sum,value)=>sum+value.sent,0),2);
  assert.deepEqual(new Set(mock.messages.map((m)=>m.to)),new Set(['ornek@example.invalid','isletme@example.invalid']));
  assert.ok(mock.messages.every((m)=>m.html.includes(id) && m.text.includes('Ticari rezervasyon oluşturmaz')));
  assert.ok(mock.messages.every((m)=>!m.text.includes('Örnek Öğrenci')));
  assert.match(renderNotification({kind:'pending',audience:'visitor',area:'<alan>',reservation_id:id,
    starts_at:'2030-01-01T12:00Z',ends_at:'2030-01-01T13:00Z',party_size:1}).html,/&lt;alan&gt;/);
  await db.query("insert into odak.reservation_events(reservation_id,to_status) values($1,'pending')",[id]);
  assert.equal((await deliverNotifications(db,mock,options)).sent,0);

  await db.query("select odak.api_admin_transition($1,'confirmed',$2)",[id,actor]);
  await deliverNotifications(db,mock,options);
  assert.match(mock.messages.at(-1).subject,/onaylandı/);
  await db.query("select odak.api_admin_transition($1,'cancelled',$2)",[id,actor]);
  await deliverNotifications(db,mock,options);
  assert.match(mock.messages.at(-1).subject,/iptal edildi/);

  const expiry = await pending('zemin','dolum@example.invalid');
  await deliverNotifications(db,mock,options);
  await db.query("update odak.reservations set created_at=now()-interval '30 minutes',submitted_at=now()-interval '20 minutes',hold_until=now()-interval '5 minutes' where id=$1",[expiry]);
  await deliverNotifications(db,mock,options);
  assert.match(mock.messages.at(-1).subject,/onay süresi doldu/);
  const noEmail = await pending('bir','05550000111','phone');
  await deliverNotifications(db,mock,options);
  const phoneJobs=(await db.query('select audience from odak.notification_outbox where reservation_id=$1',[noEmail])).rows;
  assert.deepEqual(phoneJobs,[{audience:'business'}]);

  const secondary=await pending('bahce','05550000222','phone','ikinci@example.invalid');
  await deliverNotifications(db,mock,options);
  assert.ok(mock.messages.some((m)=>m.to==='ikinci@example.invalid' && m.text.includes(secondary)));
  const failed=await pending('toplanti','hata@example.invalid');
  mock.rejectNext();
  const delivered=await deliverNotifications(db,mock,options);
  assert.equal(delivered.failed,1);
  assert.equal((await db.query('select status from odak.reservations where id=$1',[failed])).rows[0].status,'pending');
  assert.equal((await deliverNotifications(db,mock,options)).sent,0);
  await db.query("select odak.api_admin_transition($1,'confirmed',$2)",[failed,actor]);
  mock.uncertainNext();
  assert.equal((await deliverNotifications(db,mock,options)).review,1);
  assert.equal((await deliverNotifications(db,mock,options)).sent,0);
  assert.equal((await db.query('select status from odak.reservations where id=$1',[failed])).rows[0].status,'confirmed');

  const port=await new Promise((done)=>{
    const probe=createServer();
    probe.listen(0,'127.0.0.1',()=>{ const p=probe.address().port; probe.close(()=>done(p)); });
  });
  const origin='http://127.0.0.1:'+port;
  const server=localServer(preview(()=>new Response(null,{status:404}),origin));
  await new Promise((done)=>server.listen(port,'127.0.0.1',done));
  t.after(async()=>{ server.closeAllConnections(); await new Promise((done)=>server.close(done)); });
  const browser=await chromium.launch({executablePath:process.env.ODAK_CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  t.after(()=>browser.close());
  const local=await browser.newPage({viewport:{width:390,height:900}});
  await local.goto(origin+'/iletisim.html');
  const form=local.locator('#iletisim-form');
  const prepare=(page)=>page.getByRole('button',{name:'Mesajı ön izle'});
  await prepare(local).click();
  await local.getByText('4 alanı düzeltmen gerekiyor.').waitFor();
  const complete=async(page,message)=>{
    await page.locator('#iletisim-ad').fill('Örnek Öğrenci');
    await page.locator('#iletisim-eposta').fill('ogrenci@example.invalid');
    await page.locator('#iletisim-konu').selectOption({label:'Genel bilgi'});
    await page.locator('#iletisim-mesaj').fill(message);
    await prepare(page).click();
  };
  await local.locator('#iletisim-mesaj').fill('a'.repeat(1001));
  assert.equal((await local.locator('#iletisim-mesaj').inputValue()).length,1000);
  assert.match(await local.locator('#iletisim-sayac').textContent(),/1000 \/ 1000/);
  await complete(local,'Yerel test mesajı.');
  await local.getByRole('heading',{name:'Mesaj ön izlemesi'}).waitFor();
  assert.equal(await local.locator('#iletisim-gonder').isVisible(),false);
  assert.equal(await form.getAttribute('data-netlify'),'true');

  const mocked=await browser.newPage();
  const fake='https://odak.example.invalid';
  const posted=[];
  let responseStatus=429;
  await mocked.route('**/*',async(route)=>{
    const url=new URL(route.request().url());
    if(url.origin!==fake) return route.abort();
    if(route.request().method()==='POST') {
      posted.push(new URLSearchParams(route.request().postData()));
      if(responseStatus===0) return route.abort('failed');
      await new Promise((done)=>setTimeout(done,150));
      return route.fulfill({status:responseStatus,body:'Mock provider response'});
    }
    if(url.pathname==='/iletisim.html') return route.fulfill({
      contentType:'text/html; charset=UTF-8',
      body:(await readFile('iletisim.html','utf8')).replace(' data-netlify="true"',''),
    });
    if(url.pathname==='/js/contact-settings.js') return route.fulfill({
      contentType:'text/javascript; charset=UTF-8',
      body:(await readFile('js/contact-settings.js','utf8')).replace("contactFormMode = 'preview'","contactFormMode = 'netlify'"),
    });
    const response=await route.fetch({url:origin+url.pathname+url.search});
    return route.fulfill({response});
  });
  await mocked.goto(fake+'/iletisim.html');
  await complete(mocked,'Taklit gönderim.');
  const send=mocked.locator('#iletisim-gonder');
  await mocked.locator('[name="bot-field"]').evaluate((field)=>{field.value='bot';});
  await send.click();
  await mocked.getByText(/Alanları kontrol edip yeniden deneyebilirsin/).waitFor();
  assert.equal(posted.length,0);
  await mocked.locator('[name="bot-field"]').evaluate((field)=>{field.value='';});
  await send.click();
  await mocked.getByText(/Gönderim sınırına/).waitFor();
  responseStatus=200;
  await send.evaluate((button)=>{button.click();button.click();});
  await mocked.getByText(/Mesaj Netlify Forms tarafından kabul edildi/).waitFor();
  assert.equal(posted.length,2);
  assert.equal(posted[1].get('form-name'),'iletisim');
  assert.equal(posted[1].get('message'),'Taklit gönderim.');
  assert.equal(await send.isVisible(),false);
  await mocked.getByRole('button',{name:'Yeni mesaj'}).click();
  await complete(mocked,'Bağlantısı kesilen örnek.');
  responseStatus=0;
  await send.click();
  await mocked.getByText(/Gönderim sonucu doğrulanamadı/).waitFor();
  await send.click();
  await mocked.getByText(/Aynı taslak/).waitFor();
  assert.equal(posted.length,3);
});
