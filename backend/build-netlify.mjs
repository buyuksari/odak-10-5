import { mkdir, readFile, readdir, rm, writeFile, copyFile, cp, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const destination = resolve(root, 'dist');
const pages = ['index', 'hakkimizda', 'kesfet', 'galeri', 'rezervasyon', 'iletisim', 'gizlilik'];
const files = [
  ...pages.map((page) => page + '.html'),
  'admin/index.html', 'admin/panel.css', 'admin/panel-revizyon.css', 'admin/panel.js',
  'admin/qr-decoder.js', 'admin/qr-decoder-LICENSE.txt',
  'assets/video/odak-hero.mp4', 'assets/video/odak-tanitim.mp4', 'robots.txt', 'sitemap.xml', '404.html',
  ...['favicon.png', 'logo-header.webp', 'logo.png', 'hikaye.webp',
    'odak-hero-desktop.webp', 'odak-hero-mobile.webp', 'odak-mimari-doku.webp'].map((name) => 'assets/images/' + name),
  ...['fraunces.ttf', 'fraunces-italic.ttf', 'manrope.ttf',
    'fraunces-OFL.txt', 'manrope-OFL.txt'].map((name) => 'assets/fonts/' + name),
  ...['tokens', 'style', 'footer', 'anasayfa', 'galeri', 'hakkimizda', 'iletisim', 'iletisim-yeni', 'gece-modu', 'odak-revizyon', 'mimari-maket',
    'rezervasyon', 'urunler'].map((name) => 'css/' + name + '.css'),
  ...['assistant', 'business-pricing', 'contact-settings', 'contact', 'galeri-bina-modeli', 'galeri-crm-maket',
    'galeri-bina', 'gallery', 'maket-three-core', 'maket-three', 'reservation-cards',
    'reservation-chat', 'reservation-data', 'reservation-entry', 'reservation-errors',
    'reservation-live', 'reservation-participants', 'reservation-rules', 'reservation',
    'script', 'urunler-data', 'urunler', 'validation'].map((name) => 'js/' + name + '.js'),
];
for (const folder of ['assets/images/galeri', 'assets/images/urunler']) {
  for (const entry of await readdir(resolve(root, folder), { withFileTypes: true })) {
    if (entry.isFile() && /^[a-z0-9-]+\.webp$/.test(entry.name)) files.push(folder + '/' + entry.name);
  }
}

await rm(destination, { recursive: true, force: true });
for (const file of files) {
  const source = resolve(root, file);
  const target = resolve(destination, file);
  await mkdir(dirname(target), { recursive: true });
  if (file === 'rezervasyon.html') {
    const html = await readFile(source, 'utf8');
    await writeFile(target, html.replace('<head>', '<head>\n  <meta name="odak-reservation-mode" content="database">'));
  } else if (file === 'js/contact-settings.js' && (process.env.CONTEXT === 'production' || process.env.VERCEL === '1')) {
    const sourceText = await readFile(source, 'utf8');
    await writeFile(target, sourceText.replace("contactFormMode = 'preview'", "contactFormMode = 'api'"));
  } else {
    await copyFile(source, target);
  }
}
// Mobil uygulama: yalnız izinli türler kopyalanır; sw.js önbellek adı içerik özetiyle damgalanır.
const appFiles = ['index.html', 'manifest.json'];
for (const entry of await readdir(resolve(root, 'app/assets'), { withFileTypes: true })) {
  if (entry.isFile() && /^[A-Za-z0-9_-]+\.(?:js|css|ttf|jpg|png|ico|txt)$/.test(entry.name)) appFiles.push('assets/' + entry.name);
}
const appHash = createHash('sha256');
await mkdir(resolve(destination, 'app/assets'), { recursive: true });
for (const file of appFiles.sort()) {
  appHash.update(await readFile(resolve(root, 'app', file)));
  await copyFile(resolve(root, 'app', file), resolve(destination, 'app', file));
}
const worker = await readFile(resolve(root, 'app/sw.js'), 'utf8');
await writeFile(resolve(destination, 'app/sw.js'), worker.replace('__ODAK_VERSION__', appHash.digest('hex').slice(0, 12)));

const crmSource = await (async () => {
  for (const candidate of [resolve(root, 'crm/dist'), resolve(root, 'crm-dist'), resolve(root, '../odak-crm/dist')]) {
    if (await stat(candidate).then((info) => info.isDirectory(), () => false)) return candidate;
  }
  return null;
})();
if (crmSource) {
  await cp(crmSource, resolve(destination, 'crm'), { recursive: true });
  console.log('CRM derlemesi dist/crm/ altına kopyalandı: ' + crmSource);
} else {
  console.warn('Uyarı: CRM derlemesi bulunamadı (crm-dist veya ../odak-crm/dist); dist/crm oluşturulmadı.');
}
console.log('Netlify yayın dizini hazır (' + files.length + ' site dosyası, ' + (appFiles.length + 1) + ' uygulama dosyası).');
