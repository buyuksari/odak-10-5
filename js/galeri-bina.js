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

async function mount() {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) { select(selected); return; }
  const [T, { buildGalleryModel }] = await Promise.all([
    import('./maket-three.js'), import('./galeri-bina-modeli.js?v=bahce-3'),
    document.fonts.load('700 24px Fraunces'), document.fonts.load('700 14px Manrope'),
  ]);
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-10, 10, 10, -10, .1, 140);
  let frameId = 0;
  let disposed = false;
  let tour = false;
  let startedAt = 0;
  let view;
  let tween;
  let hovered;
  let span;
  let stamp;
  let pointerMove;
  const request = () => {
    if (!disposed && !frameId) frameId = requestAnimationFrame(frame);
  };
  const { floors, fronts, roof, garden, step, shadowMaterial } = buildGalleryModel(T, scene, request);
  const zones = { zemin: floors[0], bir: floors[1], iki: floors[2], bahce: garden };
  const tints = { zemin: 0xee5406, bir: 0x1f5a48, iki: 0x0f3d6e, bahce: 0x1f5a48 };
  const picker = [
    ['zemin', floors[0], [-8.4, -.3, -4.6], [8.4, 3.28, 4.58]],
    ['bir', floors[1], [-8.4, -.3, -4.6], [8.4, 3.28, 4.58]],
    ['iki', floors[2], [-8.4, -.3, -4.6], [8.4, 3.28, 4.58]],
    ['iki', roof, [-8.4, -.1, -4.8], [8.4, 1.94, 5.01]],
    ['bahce', garden, [-8.3, -.36, 4.62], [8.3, 2.8, 10.55]],
    ['bahce', garden, [-11.5, -.36, -8.2], [-8.2, 3.2, 10.5]],
    ['bahce', garden, [8.2, -.36, -8.2], [11.5, 3.2, 10.5]],
    ['bahce', garden, [-8.2, -.36, -8.3], [8.2, 3.2, -4.6]],
  ].map(([area, group, min, max]) => ({ area, group, bounds: new T.Box3(new T.Vector3(...min), new T.Vector3(...max)) }));
  const ray = new T.Raycaster();
  const point = new T.Vector3();
  const bounds = new T.Box3();

  function hit(event) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera({ x: (event.clientX - rect.left) / rect.width * 2 - 1,
      y: 1 - (event.clientY - rect.top) / rect.height * 2 }, camera);
    let nearest = Infinity;
    let area = null;
    for (const item of picker) {
      if (!item.group.visible) continue;
      bounds.copy(item.bounds).applyMatrix4(item.group.matrixWorld);
      if (!ray.ray.intersectBox(bounds, point)) continue;
      const distance = point.distanceToSquared(ray.ray.origin);
      if (distance < nearest) { nearest = distance; area = item.area; }
    }
    return area;
  }

  function tint(area, color) {
    if (!zones[area]) return;
    zones[area].traverse((mesh) => {
      if (!mesh.instanceColor || mesh.material === shadowMaterial) return;
      const values = mesh.instanceColor.array;
      mesh.userData.baseColors ??= values.slice();
      const base = mesh.userData.baseColors;
      if (color) {
        for (let i = 0; i < values.length; i += 3) {
          values[i] = base[i] * .66 + color.r * .34;
          values[i + 1] = base[i + 1] * .66 + color.g * .34;
          values[i + 2] = base[i + 2] * .66 + color.b * .34;
        }
      } else values.set(base);
      mesh.instanceColor.needsUpdate = true;
    });
  }

  function hover(area) {
    if (area === 'genel') area = null;
    if (hovered === area) return;
    tint(hovered);
    hovered = area;
    if (area) tint(area, new T.Color(tints[area]));
    canvas.style.cursor = area ? 'pointer' : '';
    request();
  }

  function target(area) {
    const level = ['zemin', 'bir', 'iki'].indexOf(area);
    const overview = area === 'genel';
    const outside = area === 'bahce';
    const next = overview ? { a: .46, e: .24, x: 0, y: 5.45, z: 1.15, size: 1.1 }
      : { a: -.27, e: 1.028, x: 0, y: .62, z: outside ? 1.15 : 0, size: outside ? 1.35 : .8 };
    for (let i = 0; i < floors.length; i++) {
      next['f' + i] = overview ? i * step : level === i ? 0 : i > level ? 14 : -9;
      next['b' + i] = overview ? 1 : .12;
      next['s' + i] = overview || level === i ? 1 : 0;
    }
    next.r = overview ? step * 3 : 27;
    next.g = overview || outside ? 1 : 0;
    return next;
  }

  function stop() {
    tour = false;
    tourButton.textContent = 'Turu başlat';
    tourButton.title = 'Katları sırayla göster';
    tourButton.setAttribute('aria-pressed', 'false');
  }

  function move(next, duration = 1150) {
    if (!view || reduced.matches) {
      view = next;
      tween = null;
    } else tween = { from: { ...view }, to: next, at: performance.now(), duration };
    renderer.shadowMap.needsUpdate = true;
    request();
  }

  function choose(area, automatic = false) {
    if (!automatic) stop();
    hover(null);
    select(area);
    startedAt = performance.now();
    const next = target(area);
    if (view) next.a += Math.round((view.a - next.a) / (2 * Math.PI)) * 2 * Math.PI;
    move(next, 1350);
  }

  function resize() {
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    request();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  function adjust(change, duration) {
    stop();
    move({ ...(tween?.to ?? view), ...change }, duration);
  }
  function zoom(factor) {
    adjust({ size: T.MathUtils.clamp((tween?.to ?? view).size * factor, .19, 2) }, 280);
  }

  const pointers = new Map();
  let start;
  let dragging = false;
  function distance() {
    const [a, b] = pointers.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }
  canvas.onpointerdown = (event) => {
    stop();
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
    start = event;
    dragging = pointers.size > 1;
  };
  canvas.onpointermove = (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) {
      if (event.pointerType === 'mouse') { pointerMove = event; request(); }
      return;
    }
    if (!dragging && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 4) return;
    dragging = true;
    hover(null);
    if (tween) { view = { ...tween.to }; tween = null; renderer.shadowMap.needsUpdate = true; }
    const dx = event.clientX - previous.clientX;
    const dy = event.clientY - previous.clientY;
    const before = pointers.size === 2 ? distance() : 0;
    pointers.set(event.pointerId, event);
    if (before) view.size = T.MathUtils.clamp(view.size * before / Math.max(1, distance()), .19, 2);
    if (event.buttons === 2 || event.shiftKey || before) {
      const scale = span / stage.clientHeight * (before ? .5 : 1);
      view.x -= scale * (dx * Math.cos(view.a) + dy * Math.sin(view.a));
      view.z -= scale * (dy * Math.cos(view.a) - dx * Math.sin(view.a));
    } else {
      view.a -= dx * .007;
      view.e = T.MathUtils.clamp(view.e + dy * .007, .07, 1.5707);
    }
    request();
  };
  canvas.onpointerup = (event) => {
    pointers.delete(event.pointerId);
    if (dragging || event.button !== 0) return;
    const area = hit(event);
    if (area) choose(area);
  };
  canvas.onpointercancel = (event) => pointers.delete(event.pointerId);
  canvas.onpointerleave = () => { pointerMove = null; hover(null); };
  canvas.oncontextmenu = (event) => event.preventDefault();
  canvas.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoom(Math.exp(event.deltaY * .0012));
  }, { passive: false });

  function frame(now) {
    frameId = 0;
    if (pointerMove) {
      const event = pointerMove;
      pointerMove = null;
      hover(hit(event));
    }
    if (tour && now - startedAt >= 6900) {
      const next = sequence[sequence.indexOf(selected) + 1];
      if (next) choose(next, true);
      else choose('genel');
    }
    if (tween) {
      const q = T.MathUtils.clamp((now - tween.at) / tween.duration, 0, 1);
      const progress = q * q * (3 - 2 * q);
      for (const key of Object.keys(tween.to)) view[key] = T.MathUtils.lerp(tween.from[key], tween.to[key], progress);
      if (q === 1) tween = null;
      renderer.shadowMap.needsUpdate = true;
    } else if (tour && !reduced.matches) {
      const base = target(selected);
      const p = T.MathUtils.clamp((now - startedAt - 1350) / 5550, 0, 1);
      view.a = base.a + (selected === 'genel' ? -.68 : .54) * p * p * (3 - 2 * p);
      view.size = base.size * (1 - .055 * Math.sin(Math.PI * p));
    }
    floors.forEach((floor, i) => {
      floor.position.y = view['f' + i];
      floor.visible = view['s' + i] > .48;
      floor.scale.setScalar(T.MathUtils.clamp((view['s' + i] - .48) * 2.6, .001, 1));
      fronts[i].scale.y = view['b' + i];
    });
    garden.visible = view.g > .48;
    garden.scale.setScalar(T.MathUtils.clamp((view.g - .48) * 2.6, .001, 1));
    roof.position.y = view.r;
    roof.visible = view.r < 13.5;
    roof.scale.setScalar(T.MathUtils.clamp((13.5 - view.r) / 3.54, .001, 1));

    const { a, e, x, y, z, size } = view;
    const aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
    span = Math.max(17, 23 / aspect) * size;
    camera.top = span / 2;
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    camera.position.set(x + 60 * Math.sin(a) * Math.cos(e), y + 60 * Math.sin(e), z + 60 * Math.cos(a) * Math.cos(e));
    camera.lookAt(x, y, z);
    renderer.render(scene, camera);
    if (tween || tour) request();
  }

  tourButton.onclick = () => {
    if (tour) { stop(); return; }
    tour = true;
    tourButton.textContent = 'Turu duraklat';
    tourButton.title = 'Otomatik kat turunu duraklat';
    tourButton.setAttribute('aria-pressed', 'true');
    choose('genel', true);
  };
  tools.querySelector('[data-reset-view]').onclick = () => choose('genel');
  tools.querySelector('[data-model-top]').onclick = () => adjust({ a: 0, e: 1.5707 });
  for (const button of tools.querySelectorAll('[data-view]')) {
    button.onclick = () => {
      const action = button.dataset.view;
      if (action === 'in' || action === 'out') zoom(action === 'in' ? .8 : 1.25);
      else adjust({ a: (tween?.to ?? view).a + (action === 'left' ? .32 : -.32) }, 280);
    };
  }
  canvas.addEventListener('webglcontextlost', () => {
    disposed = true;
    cancelAnimationFrame(frameId);
    observer.disconnect();
    canvas.remove();
    tools.hidden = true;
    fallback.hidden = false;
    model = null;
    select(selected);
  }, { once: true });
  model = { choose, hover };
  canvas.setAttribute('aria-label', 'Döndürülebilir Odak 10,5 mimari maketi');
  stage.append(canvas);
  fallback.hidden = true;
  tools.hidden = false;
  resize();
  choose(selected);
}

mount().catch((error) => {
  console.error('Galeri maketi başlatılamadı.', error);
  select(selected);
});
