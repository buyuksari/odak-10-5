const stage = document.querySelector('#maket-stage');
const fallback = document.querySelector('#maket-fallback');
const status = document.querySelector('#maket-status');
const tools = document.querySelector('.maket-tools');
const areas = [...document.querySelectorAll('.maket-controls [data-area]')];
const photos = [...document.querySelectorAll('[data-gallery-area]')];
const photoGrid = document.querySelector('#galeri-fotograflar .galeri-izgara');
const photoTitle = document.querySelector('#galeri-fotograflar-baslik');
const panelPhoto = document.querySelector('#maket-panel-photo');
const panelTitle = document.querySelector('#maket-panel-title');
const tourButton = document.querySelector('[data-model-tour]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const sequence = areas.map((button) => button.dataset.area);
let model;
let selected = 'genel';
let filterAnimation;

function select(area) {
  const changed = area !== selected;
  selected = area;
  for (const button of areas) button.setAttribute('aria-pressed', String(button.dataset.area === area));
  for (const photo of photos) photo.hidden = area !== 'genel' && photo.dataset.galleryArea !== area;
  const title = areas.find((button) => button.dataset.area === area).textContent;
  photoTitle.textContent = area === 'genel' ? 'Fotoğraf galerisi' : title + ' fotoğrafları';
  if (changed) {
    filterAnimation?.cancel();
    if (!reduced.matches) {
      filterAnimation = photoGrid.animate([{ opacity: .6 }, { opacity: 1 }], { duration: 170, easing: 'ease-out' });
    }
  }
  const image = photos.find((photo) => photo.dataset.galleryArea === area)?.querySelector('img');
  if (image) {
    panelPhoto.src = image.src;
    panelPhoto.alt = image.alt;
  }
  panelTitle.textContent = area === 'genel' ? 'Bina ve bahçe' : title;
  status.textContent = model ? '' : '3D görünüm kullanılamıyor, fotoğraflar aşağıda.';
}

for (const button of areas) {
  button.onclick = () => model ? model.choose(button.dataset.area) : select(button.dataset.area);
  button.onpointerenter = (event) => {
    if (event.pointerType === 'mouse') model?.hover(button.dataset.area);
  };
  button.onpointerleave = () => model?.hover(null);
}
document.querySelector('#maket-reset').hidden = false;
document.querySelector('#maket-reset').onclick = () => areas[0].click();

const AREA_OF_FLOOR = { 1: 'zemin', 2: 'bir', 3: 'iki' };
const DEG = Math.PI / 180;

async function mount() {
  const probe = document.createElement('canvas');
  if (!probe.getContext('webgl2')) { select(selected); return; }
  const [{ createVisitorMaket }] = await Promise.all([
    import('./galeri-crm-maket.js?v=kabuk-1'),
    document.fonts.load('700 24px Fraunces'), document.fonts.load('700 14px Manrope'),
  ]);
  const dark = () => document.documentElement.dataset.theme === 'dark';
  let tour = false;
  let tourTimer = 0;
  let engine;

  function stop() {
    tour = false;
    clearTimeout(tourTimer);
    engine?.setTour(false);
    tourButton.textContent = 'Turu başlat';
    tourButton.title = 'Katları sırayla göster';
    tourButton.setAttribute('aria-pressed', 'false');
  }

  function choose(area, automatic = false) {
    if (!automatic) stop();
    select(area);
    engine.setView(area);
    if (tour) {
      clearTimeout(tourTimer);
      tourTimer = setTimeout(() => choose(sequence[sequence.indexOf(selected) + 1] ?? 'genel', true), 6900);
    }
  }

  const failed = () => {
    stop();
    themeObserver.disconnect();
    engine?.dispose();
    engine = null;
    tools.hidden = true;
    fallback.hidden = false;
    model = null;
    select(selected);
  };
  engine = createVisitorMaket(stage, {
    dark: dark(),
    onError: failed,
    onInteract: stop,
    onPickFloor: (no) => choose(AREA_OF_FLOOR[no]),
  });
  const themeObserver = new MutationObserver(() => engine?.setDark(dark()));
  themeObserver.observe(document.documentElement, { attributeFilter: ['data-theme'] });

  // Kontrol şeridi sahnenin altına biner; model onun üstünde kalacak şekilde yerleştirilir.
  const fitInset = () => engine?.setInset(Math.max(0, stage.getBoundingClientRect().bottom - tools.getBoundingClientRect().top) + 10);
  new ResizeObserver(fitInset).observe(stage);
  tools.hidden = false;
  fitInset();

  tourButton.onclick = () => {
    if (tour) { stop(); return; }
    tour = true;
    tourButton.textContent = 'Turu duraklat';
    tourButton.title = 'Otomatik kat turunu duraklat';
    tourButton.setAttribute('aria-pressed', 'true');
    engine.setTour(true);
    choose('genel', true);
  };
  tools.querySelector('[data-reset-view]').onclick = () => choose('genel');
  tools.querySelector('[data-model-top]').onclick = () => { stop(); engine.top(); };
  for (const button of tools.querySelectorAll('[data-view]')) {
    button.onclick = () => {
      stop();
      const action = button.dataset.view;
      if (action === 'in') engine.zoom(1.25);
      else if (action === 'out') engine.zoom(.8);
      else engine.rotate((action === 'left' ? -30 : 30) * DEG);
    };
  }
  model = { choose, hover() {} };
  engine.canvas.setAttribute('aria-label', 'Döndürülebilir Odak 10,5 mimari maketi');
  fallback.hidden = true;
  tools.hidden = false;
  choose(selected);
}

mount().catch((error) => {
  console.error('Galeri maketi başlatılamadı.', error);
  select(selected);
});
