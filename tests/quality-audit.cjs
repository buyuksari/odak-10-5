const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const base = process.env.ODAK_TEST_URL || 'http://127.0.0.1:8766/';
const pages = ['index', 'hakkimizda', 'kesfet', 'galeri', 'rezervasyon', 'iletisim'];
const widths = [320, 360, 390, 768, 980, 1024, 1440, 1920];
const chrome = process.env.ODAK_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const results = { checks: {}, measurements: {}, observations: [] };
let browser;

async function check(name, run) {
  try { await run(); results.checks[name] = 'OK'; }
  catch (error) { results.checks[name] = error.message; }
  console.log(name + ': ' + results.checks[name]);
}

async function open(name, width, options = {}) {
  const p = await browser.newPage({ viewport: { width, height: 1000 }, timezoneId: 'Europe/Istanbul', ...options });
  p.setDefaultTimeout(12000);
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (e) => { if (e.type() === 'error') p.errors.push(e.text()); });
  p.on('response', (r) => { if (r.status() >= 400) p.errors.push(r.status() + ' ' + r.url()); });
  if (name) await go(p, name);
  return p;
}

async function go(p, name) {
  assert.equal((await p.goto(base + name + '.html')).status(), 200);
}

async function scope(p, run, errors = true) {
  try { await run(); if (errors) assert.deepEqual(p.errors, []); }
  finally { await p.close(); }
}

async function media(p) {
  for (const img of await p.locator('img:visible').all()) {
    await img.scrollIntoViewIfNeeded();
    await img.evaluate((el) => el.decode());
  }
}

async function dialogBounds(p, dialog) {
  assert.ok(await dialog.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.matches(':modal') && el.scrollWidth <= el.clientWidth + 1 && r.top >= -1
      && r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  }));
}

async function layout(name, width) {
  const p = await open(name, width, { reducedMotion: 'reduce', hasTouch: width <= 390, isMobile: width <= 390 });
  await scope(p, async () => {
    await p.evaluate(() => document.fonts.ready);
    const m = await p.evaluate(() => {
      const html = document.documentElement;
      const favicon = document.querySelector('link[rel=icon]');
      const main = document.querySelector('main');
      const focused = document.querySelector('.site-header [aria-current="page"]');
      const rendered = (el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
      const textCut = [...main.querySelectorAll('h1,h2,h3,p,label,summary,figcaption')].filter(rendered).filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0).map((el) => el.textContent.trim().slice(0, 55));
      const inputs = [...main.querySelectorAll('input:not([type=hidden]),select,textarea')].filter(rendered);
      const missingLabels = inputs.filter((el) => !el.labels?.length && !el.getAttribute('aria-label')).map((el) => el.id);
      const ids = [...document.querySelectorAll('[id]')].map((el) => el.id);
      return {
        lang: html.lang, title: document.title, description: document.querySelector('meta[name=description]')?.content,
        overflow: html.scrollWidth - innerWidth, textCut, missingLabels, current: focused?.getAttribute('href'),
        currentCount: document.querySelectorAll('[aria-current=page]').length, idUnique: ids.length === new Set(ids).size,
        slogan: document.querySelector('.footer-slogan').textContent, favicon: favicon.getAttribute('href'),
        headerLogo: document.querySelector('.site-header img').getAttribute('src'),
        footerLogo: document.querySelector('.site-footer img').getAttribute('src'),
        h1: main.querySelectorAll('h1').length, bodyFont: getComputedStyle(document.body).fontFamily,
        headingFont: getComputedStyle(main.querySelector('h1')).fontFamily,
        nav: [...document.querySelectorAll('.site-header nav a')].map((el) => el.getAttribute('href')),
        links: [...document.querySelectorAll('a[href]')].map((el) => el.getAttribute('href')),
        opaque: [...main.querySelectorAll('button:enabled,summary')].filter(rendered).map((el) => {
          const r = el.getBoundingClientRect();
          return [Math.round(r.width), Math.round(r.height), el.textContent.trim().slice(0, 26)];
        }).filter(([x,y]) => x < 24 || y < 24)
      };
    });
    assert.equal(m.lang, 'tr'); assert.equal(m.current, name + '.html'); assert.equal(m.currentCount, 1);
    assert.equal(m.h1, 1); assert.ok(m.title && m.description && m.idUnique);
    assert.equal(m.slogan, 'Senin alanın. Senin ritmin.');
    assert.equal(m.headerLogo, 'assets/images/logo-header.webp'); assert.equal(m.footerLogo, 'assets/images/logo.png');
    assert.match(m.favicon, /assets\/images\/favicon\.png/);
    assert.match(m.bodyFont, /Manrope/); assert.match(m.headingFont, /Fraunces/);
    assert.equal(m.overflow, 0); assert.deepEqual(m.textCut, []); assert.deepEqual(m.missingLabels, []);
    if (m.opaque.length) results.observations.push({ name, width, smallTargets: m.opaque });
    for (const href of new Set(m.links)) {
      if (href.startsWith('#')) assert.ok(await p.evaluate((id) => document.getElementById(id) !== null, href.slice(1)));
      else if (href.endsWith('.html')) assert.ok(pages.includes(href.slice(0, -5)));
    }
    assert.equal((await p.request.get(base + m.favicon)).status(), 200);
    await media(p);
    const missingAlt = await p.locator('main img:visible').evaluateAll((imgs) =>
      imgs.filter((img) => !img.hasAttribute('alt')).map((img) => img.src));
    assert.deepEqual(missingAlt, []);
    if (width <= 980) {
      const toggle = p.locator('.menu-toggle');
      await toggle.focus();
      await p.keyboard.press('Enter');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
      const nav = p.locator('#primary-navigation');
      assert.ok(await nav.isVisible());
      await nav.locator('nav a').first().focus();
      await p.keyboard.press('Escape');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      assert.ok(await toggle.evaluate((el) => el === document.activeElement));
    } else {
      assert.ok(await p.locator('.menu-toggle').isHidden());
      assert.ok(await p.locator('#primary-navigation').isVisible());
    }
    if (['kesfet', 'galeri'].includes(name)) {
      const trigger = p.locator(name === 'kesfet' ? '.urun-karti button' : '.galeri-fotograf').first();
      const d = p.locator('dialog');
      await trigger.click(); await dialogBounds(p, d); await p.keyboard.press('Escape');
      assert.ok(await trigger.evaluate((el) => el === document.activeElement));
    }
    if ([390, 1440].includes(width)) {
      await p.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
      await p.waitForTimeout(120);
      await p.screenshot({ path: 'docs/i10/' + name + '-' + width + '.jpg', fullPage: true, type: 'jpeg', quality: 85 });
    }
  });
}

async function hero() {
  const p = await open('index', 1440);
  await scope(p, async () => {
    const v = p.locator('#hero-video'), toggle = p.getByRole('button', { name: /Videoyu/ });
    await p.waitForFunction(() => document.querySelector('video').currentTime > .1);
    assert.deepEqual(await v.evaluate((e) => [e.videoWidth, e.videoHeight, e.duration, e.muted, e.loop]), [1600, 900, 10, true, true]);
    assert.match(await v.getAttribute('src'), /odak-hero\.mp4\?v=/);
    await toggle.focus(); await p.keyboard.press('Enter');
    assert.ok(await v.evaluate((e) => e.paused));
    await p.keyboard.press('Space');
    await p.waitForFunction(() => !document.querySelector('video').paused);
    await v.evaluate((e) => { e.currentTime = 9.85; });
    await p.waitForFunction(() => document.querySelector('video').currentTime < .65);
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.waitForFunction(() => !document.querySelector('video').hasAttribute('src'));
    assert.ok(await toggle.isHidden());
    await p.locator('.hikaye-baglanti').click(); await p.waitForURL('**/hakkimizda.html');
  });
  const mobile = await open('index', 390);
  await scope(mobile, async () => {
    assert.equal(await mobile.locator('video').getAttribute('src'), null);
    assert.match(await mobile.locator('picture img').evaluate((el) => el.currentSrc), /odak-hero-mobile/);
  });
  const fail = await open(null, 1440);
  await scope(fail, async () => {
    await fail.route('**/odak-hero.mp4?*', (r) => r.abort());
    await go(fail, 'index');
    await fail.waitForFunction(() => Boolean(document.querySelector('video').error));
    assert.equal(await fail.locator('.home-hero').getAttribute('data-video-hazir'), null);
    assert.match(await fail.locator('.hero-medya img').evaluate((el) => el.currentSrc), /odak-hero-desktop/);
  }, false);
}

async function menus() {
  const p = await open('galeri', 390);
  await scope(p, async () => {
    const toggle = p.locator('.menu-toggle');
    await toggle.click(); await p.locator('h1').click(); assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    await toggle.click(); await p.setViewportSize({ width: 1440, height: 950 });
    await toggle.waitFor({ state: 'hidden' });
    await p.evaluate(() => scrollTo(0, 500));
    assert.ok(await p.locator('.site-header').evaluate((el) => Math.abs(el.getBoundingClientRect().top) < 1));
    await p.setViewportSize({ width: 390, height: 950 });
    await toggle.waitFor({ state: 'visible' });
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  });
  const no = await open('galeri', 390, { javaScriptEnabled: false });
  await scope(no, async () => assert.ok(await no.locator('#primary-navigation').isVisible()));
}

async function catalog() {
  const p = await open('kesfet', 390);
  await scope(p, async () => {
    assert.equal(await p.locator('.urun-karti:visible').count(), 9);
    for (const category of ['katlar', 'destek', 'kafe', 'tumu']) {
      const filter = p.locator('.urun-filtreleri [data-kategori=' + category + ']');
      await filter.click();
      assert.equal(await filter.getAttribute('aria-pressed'), 'true');
      assert.equal(await p.locator('.urun-filtreleri [aria-pressed=true]').count(), 1);
      assert.equal(await p.locator('.urun-karti:visible').count(), category === 'tumu' ? 9 : 3);
    }
    const d = p.locator('dialog');
    for (const [i, t] of (await p.locator('.urun-karti button').all()).entries()) {
      await t.focus(); await p.keyboard.press('Enter'); await dialogBounds(p, d);
      assert.equal(await d.locator('.urun-detay-baglanti').getAttribute('href'), i < 3 ? 'rezervasyon.html' : 'iletisim.html');
      await p.keyboard.press('Shift+Tab');
      assert.ok(await d.locator('.urun-detay-baglanti').evaluate((el) => el === document.activeElement));
      if (i === 0) await p.mouse.click(1, 1);
      else if (i === 1) await d.locator('.urun-detay-kapat').click();
      else await p.keyboard.press('Escape');
      await d.waitFor({ state: 'hidden' });
      assert.ok(await t.evaluate((el) => el === document.activeElement));
    }
  });
}

async function gallery() {
  const p = await open('galeri', 320);
  await scope(p, async () => {
    const t = p.locator('.galeri-fotograf'), d = p.locator('dialog'), count = d.locator('.galeri-sayac');
    assert.equal(await t.count(), 6);
    for (const [i, btn] of (await t.all()).entries()) {
      await btn.focus(); await p.keyboard.press('Enter'); await dialogBounds(p, d);
      assert.equal(await count.textContent(), '0' + (i + 1) + ' / 06');
      await d.locator('img').evaluate((el) => el.decode());
      assert.ok(await d.locator('img').evaluate((el) => Math.abs(el.clientWidth/el.clientHeight-el.naturalWidth/el.naturalHeight)<.03));
      await p.keyboard.press('ArrowRight');
      await d.locator('.galeri-onceki').click();
      await d.locator('.galeri-sonraki').click();
      await p.keyboard.press('ArrowLeft');
      assert.equal(await count.textContent(), '0' + (i + 1) + ' / 06');
      await p.keyboard.press('Escape');
      assert.ok(await btn.evaluate((el) => el === document.activeElement));
    }
  });
}

async function booking() {
  const p = await open(null, 390);
  await scope(p, async () => {
    await p.clock.setFixedTime(new Date('2026-12-08T15:00:00+03:00')); await go(p, 'rezervasyon');
    const id = (x) => p.locator('#'+x), next = () => id('rez-ileri').click();
    const fill = (x,v) => id(x).fill(v), summary = (x) => p.locator('[data-ozet='+x+']').textContent();
    await next(); assert.match(await id('alan-hata').textContent(), /kat seç/);
    await p.locator('[name=alan][value=bir]').check(); await next();
    for (const [k,v] of Object.entries({tarih:'2026-12-07',saat:'12:00',sure:'2',kisi:'2'})) await fill(k,v);
    await next(); assert.match(await id('tarih-hata').textContent(), /Geçmiş/);
    await fill('tarih','2026-12-08'); await next(); assert.match(await id('saat-hata').textContent(), /gelecekte/);
    await fill('tarih','2026-12-09'); await fill('saat','10:30'); await fill('kisi','7');
    await next(); assert.match(await id('rez-uygunluk').textContent(), /kişi sayına/);
    await fill('kisi','3'); await next(); assert.match(await id('rez-uygunluk').textContent(), /dolu/);
    await p.locator('#rez-alternatif button').last().click(); assert.equal(await id('saat').inputValue(),'12:00');
    await id('rez-geri').click(); await p.locator('[name=yontem][value=asistan]').check();
    await id('ihtiyac').fill('Tek başıma sınava çalışacağım.'); await id('ihtiyac').press('Enter');
    assert.equal(await summary('alan'),'İkinci kat'); await next();
    await fill('saat','23:30'); await fill('kisi','1');
    await id('rez-aktar').click(); assert.ok(await p.locator('[name=yontem][value=klasik]').isChecked());
    assert.match(await summary('bitis'), /10 Ara.*01:30/); assert.equal(await summary('yer'),'S-01');
    await next(); await fill('ad','Örnek Kişi'); await fill('ulasim','ornek'); await next();
    assert.match(await id('ulasim-hata').textContent(), /Geçerli/);
    await fill('ulasim','ornek@example.test'); await next(); await next();
    assert.match(await p.locator('[data-adim="4"]').textContent(), /Gerçek rezervasyon yapılmadı/);
    await id('rez-yeni').click(); await p.locator('[name=alan][value=iki]').check(); await next();
    for (const [k,v] of Object.entries({tarih:'2026-12-10',saat:'00:30',sure:'1',kisi:'1'})) await fill(k,v);
    assert.equal(await summary('yer'),'S-02');
    assert.equal(await p.evaluate(() => localStorage.length+sessionStorage.length),0);
  });
}

async function bookingStartup() {
  const off = await open(null, 320);
  const session = await off.context().newCDPSession(off);
  await session.send('Emulation.setScriptExecutionDisabled', { value: true });
  await go(off, 'rezervasyon');
  await scope(off, async () => {
    await off.locator('#rez-yukleme').waitFor({ state: 'visible' });
    assert.ok(await off.locator('#rez-uygulama').isHidden());
    await off.keyboard.press('Tab');
    assert.ok(await off.locator('#rez-uygulama').evaluate((el) => el.inert && !el.contains(document.activeElement)));
  });
  const p = await open(null, 1440);
  await scope(p, async () => {
    await p.addInitScript(() => {
      window.auditShifts = [];
      new PerformanceObserver((l) => window.auditShifts.push(...l.getEntries()
        .filter((e) => !e.hadRecentInput).map((e) => e.value)))
        .observe({type:'layout-shift', buffered:true});
    });
    await p.route('**/js/reservation.js', async (r) => {
      await new Promise((ok) => setTimeout(ok, 650));
      await r.continue();
    });
    await go(p, 'rezervasyon');
    await p.waitForTimeout(250);
    const bound = await p.evaluate(() => window.auditShifts.reduce((a, b) => a + b, 0));
    assert.ok(bound <= .1, 'Initial shift with delayed module: ' + bound);
    assert.ok(await p.locator('#rez-uygulama').isVisible());
    results.observations.push({ name: 'bookingStartup', delayedModuleMs: 650, shiftSumUpperBound: bound });
  });
}

async function contact() {
  for (const mode of ['local','success','error']) {
    const p = await open(null, 390);
    await scope(p, async () => {
      const mock = 'https://formspree.io/f/mocktest';
      let hits = 0;
      if (mode !== 'local') await p.route(base+'iletisim.html', (r) => r.fulfill({contentType:'text/html; charset=utf-8',
        body:fs.readFileSync('iletisim.html','utf8').replace('data-formspree-url=""','data-formspree-url="'+mock+'"')}));
      await p.route('https://**/*', (r) => {
        assert.equal(r.request().url(),mock); hits++;
        return r.fulfill({status:mode==='success'?200:429,json:mode==='success'?{ok:true}:{ok:false}});
      });
      await go(p,'iletisim'); const id = x => p.locator('#iletisim-'+x), btn = id('form').locator('button');
      await btn.click(); assert.equal(await id('form').locator('[aria-invalid=true]').count(),4);
      await id('ad').fill('Örnek Kişi');await id('eposta').fill('ornek@example.test');await id('konu').selectOption({label:'Genel bilgi'});
      await id('mesaj').fill('x'.repeat(1001));assert.equal(await id('sayac').textContent(),'1000 / 1000 karakter');
      await id('mesaj').fill('Yerel test');await btn.click();assert.ok(await id('onizleme').isVisible());assert.equal(hits,0);
      assert.equal(await p.locator('details').count(),8);
      if (mode === 'local') {
        assert.ok(await id('gonder').isHidden());
        for (const item of await p.locator('details').all()) {
          const summary = item.locator('summary');
          await summary.focus();
          await p.keyboard.press('Enter');
          assert.ok(await item.evaluate((el) => el.open));
          await p.keyboard.press('Space');
          assert.ok(await item.evaluate((el) => !el.open));
        }
      }
      else {
        await id('gonder').click();await p.waitForFunction(() => /kabul edildi|sınırına/.test(document.querySelector('#iletisim-gonderim-durum').textContent));
        assert.match(await id('gonderim-durum').textContent(), mode==='success'?/kabul edildi/:/sınırına/);
        assert.equal(hits,1);
      }
    }, mode !== 'error');
  }
}

async function performanceFor(name, width) {
  const p = await open(null, width, { isMobile: width < 500, hasTouch: width < 500 });
  await scope(p, async () => {
    await p.addInitScript(() => {
      window.auditPerf = { lcp: null, cls: 0, clsWindow: 0, firstShift: 0, lastShift: 0 };
      new PerformanceObserver((l) => { for (const e of l.getEntries()) {
        window.auditPerf.lcp = Math.round(e.startTime);
        window.auditPerf.lcpElement = e.element?.tagName || null;
      }}).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) {
        const a = window.auditPerf;
        if (!a.clsWindow || e.startTime - a.lastShift > 1000 || e.startTime - a.firstShift > 5000) {
          a.clsWindow = 0; a.firstShift = e.startTime;
        }
        a.lastShift = e.startTime; a.clsWindow += e.value; a.cls = Math.max(a.cls, a.clsWindow);
      }}).observe({ type: 'layout-shift', buffered: true });
    });
    await go(p,name); await p.waitForTimeout(1000);
    results.measurements[name+'-'+width] = await p.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const res = performance.getEntriesByType('resource');
      return { lcp: window.auditPerf.lcp, element: window.auditPerf.lcpElement, cls: +window.auditPerf.cls.toFixed(4),
        dom: Math.round(nav.domContentLoadedEventEnd), fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0),
        bytes: res.reduce((s, x) => s+x.transferSize, nav.transferSize), resources: res.length };
    });
  });
}

(async () => {
  browser = await chromium.launch({ executablePath: chrome });
  try {
    for (const w of widths) for (const name of pages) await check('layout '+w+' '+name, () => layout(name,w));
    for (const [name, fn] of Object.entries({ hero, menus, catalog, gallery, booking, bookingStartup, contact })) await check(name, fn);
    for (const width of [390,1440]) for (const name of pages) await check('perf '+width+' '+name, () => performanceFor(name,width));
  } finally { await browser.close(); }
  fs.mkdirSync('docs/i10', { recursive: true });
  fs.writeFileSync('docs/i10/results.json', JSON.stringify(results, null, 2)+'\n');
  if (Object.values(results.checks).some((v) => v !== 'OK')) process.exitCode=1;
})().catch(e => { console.error(e); process.exitCode=1; });
