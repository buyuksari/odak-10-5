import { overview, information } from './maket-gallery-data.js';
const stage = document.querySelector('#maket-stage');
const fallback = document.querySelector('#maket-fallback');
const status = document.querySelector('#maket-status');
const photo = document.querySelector('#maket-photo');
const buttons = [...document.querySelectorAll('[data-area]')];
const tools = document.querySelector('.maket-tools');
const gallery = document.querySelector('#galeri-fotograflar');
const reset = document.querySelector('#maket-reset');
const thumbnails = document.querySelector('#maket-thumbnails');
let sceneControls;
let selected = null;

function updatePanel(area) {
  if (!photo) return;
  const info = information[area] || overview;
  const photos = gallery
    ? [...gallery.querySelectorAll(`[data-gallery-area="${area ?? 'genel'}"] img`)]
    : info.photos;
  document.querySelector('#maket-info-title').textContent = info.title;
  document.querySelector('#maket-description').textContent = info.description;
  document.querySelector('#maket-features').replaceChildren(...info.features.map((feature) => {
    const item = document.createElement('li');
    item.textContent = feature;
    return item;
  }));
  function show(imageIndex) {
    const image = photos[imageIndex];
    photo.src = image.src;
    photo.alt = image.alt;
    if (fallback.hidden || !gallery) {
      fallback.src = image.src;
      fallback.alt = image.alt;
    }
    thumbnails?.querySelectorAll('button').forEach((button, index) => {
      button.setAttribute('aria-pressed', String(index === imageIndex));
    });
  }
  if (thumbnails) {
    thumbnails.replaceChildren();
    thumbnails.hidden = photos.length < 2;
    if (!thumbnails.hidden) photos.forEach((image, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', image.alt);
      const preview = document.createElement('img');
      preview.src = image.src;
      preview.alt = '';
      button.append(preview);
      button.onclick = () => show(index);
      thumbnails.append(button);
    });
  }
  show(0);
}

function choose(area) {
  selected = area;
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.area === area));
  updatePanel(area);
  gallery?.querySelectorAll('[data-gallery-area]').forEach((figure) => {
    figure.hidden = Boolean(area && figure.dataset.galleryArea !== area);
  });
  if (sceneControls) {
    sceneControls.select(area);
    status.textContent = area ? information[area].title + ' seçildi.' : 'Başlangıç görünümü.';
  } else {
    status.textContent = '3D görünüm kullanılamıyor. Kat fotoğraflarını inceleyebilir veya ';
    const link = document.createElement('a');
    link.href = gallery ? '#galeri-fotograflar' : 'galeri.html';
    link.textContent = 'fotoğraf galerisine gidebilirsin';
    status.append(link, '.');
  }
}
for (const button of buttons) {
  button.addEventListener('click', () => choose(button.dataset.area));
  button.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') sceneControls?.hover(button.dataset.area);
  });
  button.addEventListener('pointerleave', () => sceneControls?.hover(null));
}
reset.hidden = false;
reset.onclick = () => choose(null);
tools.querySelector('[data-reset-view]')?.addEventListener('click', () => choose(null));
for (const button of tools.querySelectorAll('[data-view]'))
  button.onclick = () => sceneControls?.adjust(button.dataset.view);

async function mount() {
  const probe = document.createElement('canvas');
  if (!probe.getContext('webgl2')) { choose(null); return; }
  probe.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  try {
    const [T, { OrbitControls }, { architecture, finish }] = await Promise.all([
      import('./maket-three.js'), import('./maket-orbit-controls.js'), import('./maket-architecture.js'),
    ]);
    await document.fonts.load('600 24px Fraunces');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const scene = new T.Scene();
    scene.background = new T.Color(0xdcd9d0);
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    renderer.domElement.setAttribute('aria-label', 'Döndürülebilir Odak 10,5 mimari maketi');
    stage.append(renderer.domElement);
    const canvas = renderer.domElement;
    const camera = new T.OrthographicCamera(-20, 20, 14, -14, .1, 190);
    const initial = new T.Vector3(30, 22, 36);
    const center = new T.Vector3(2.2, 3.4, 1.1);
    const overviewZoom = 1;
    camera.zoom = overviewZoom;
    camera.position.copy(initial);
    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(center);
    controls.minZoom = .65;
    controls.maxZoom = 3.1;
    controls.minPolarAngle = .29;
    controls.maxPolarAngle = Math.PI / 2 - .12;
    controls.enablePan = false;
    controls.update();

    const ambient = new T.HemisphereLight(0xffffff, 0xaa9f87, 2.05);
    scene.add(ambient);
    const sun = new T.DirectionalLight(0xfff9e9, 2.15);
    sun.position.set(-16, 31, 17);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: .5, far: 85 });
    sun.shadow.mapSize.set(1536, 1536);
    sun.shadow.normalBias = .032;
    sun.shadow.radius = 3;
    scene.add(sun);
    const fill = new T.DirectionalLight(0xe7efff, .52);
    fill.position.set(12, 9, -17);
    scene.add(fill);

    const plane = new T.Mesh(new T.PlaneGeometry(160, 160), new T.ShadowMaterial({ opacity: .23 }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = -.92;
    plane.receiveShadow = true;
    scene.add(plane);
    const { plot, zones } = architecture();
    scene.add(plot, ...Object.values(zones).map(({ group }) => group));
    const zoneItems = Object.entries(zones);
    const ray = new T.Raycaster();
    const pointer = new T.Vector2();
    let hovered = null, frame = 0, moving, last = 0, drag, stopped = false;

    function request() {
      if (!stopped && !frame) frame = requestAnimationFrame(render);
    }
    function render(now) {
      frame = 0;
      const elapsed = Math.min(now - (last || now), 60);
      const blend = reduced.matches ? 1 : 1 - Math.exp(-elapsed / 65);
      last = now;
      let animate = false;
      for (const [key, zone] of zoneItems) {
        const lift = zone.group.userData.lift || 0;
        const above = selected && selected !== 'bahce' && zone.base > zones[selected].base && key !== 'bahce';
        zone.group.visible = !above;
        const nextY = zone.base + lift;
        zone.group.position.y += (nextY - zone.group.position.y) * blend;
        animate ||= Math.abs(nextY - zone.group.position.y) > .008;
      }
      if (moving) {
        const progress = reduced.matches ? 1 : Math.min(1, (now - moving.start) / 650);
        const ease = 1 - (1 - progress) ** 3;
        camera.position.lerpVectors(moving.from, moving.to, ease);
        controls.target.lerpVectors(moving.startTarget, moving.endTarget, ease);
        camera.zoom = T.MathUtils.lerp(moving.fromZoom, moving.zoom, ease);
        camera.updateProjectionMatrix();
        controls.update();
        if (progress === 1) moving = null;
        else animate = true;
      }
      renderer.render(scene, camera);
      if (animate) request();
    }
    function paint() {
      for (const [key, zone] of zoneItems) finish(zone, key, selected, hovered, Boolean(gallery));
      request();
    }
    function resize() {
      const { width, height } = stage.getBoundingClientRect();
      if (!width || !height) return;
      const aspect = width / height;
      const halfHeight = Math.max(12, 16 / aspect);
      Object.assign(camera, { left: -halfHeight * aspect, right: halfHeight * aspect, top: halfHeight, bottom: -halfHeight });
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      request();
    }
    const layout = new ResizeObserver(resize);
    layout.observe(stage);
    controls.addEventListener('change', request);
    controls.addEventListener('start', () => { moving = null; });
    reduced.addEventListener('change', request);
    function pick(event) {
      const rect = canvas.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects(zoneItems.map(([, zone]) => zone.group), true).find(({ object }) => {
        for (let node = object; node; node = node.parent) if (!node.visible) return false;
        return true;
      });
      for (let node = hit?.object; node; node = node.parent) if (node.userData.area) return node.userData.area;
      return null;
    }
    canvas.onpointerdown = (event) => { drag = { x: event.clientX, y: event.clientY }; };
    canvas.onpointermove = (event) => {
      if (event.pointerType !== 'mouse' || event.buttons) return;
      const area = pick(event);
      if (area !== hovered) { hovered = area; paint(); }
    };
    canvas.onpointerleave = () => { hovered = null; paint(); };
    canvas.onpointerup = (event) => {
      if (!drag || Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6) return;
      const area = pick(event);
      if (area) choose(area);
    };
    sceneControls = {
      hover(area) { hovered = area; paint(); },
      select(area) {
        hovered = null;
        paint();
        const endTarget = !area ? center : area === 'bahce' ? new T.Vector3(12.1, .45, .6) :
          new T.Vector3(.1, zones[area].base + .54, .9);
        const to = !area ? initial : endTarget.clone().add(area === 'bahce' ?
          new T.Vector3(13, 17, 18) : new T.Vector3(16, 22, 23));
        moving = { start: performance.now(), from: camera.position.clone(), to,
          startTarget: controls.target.clone(), endTarget, fromZoom: camera.zoom,
          zoom: area === 'bahce' ? 2 : area ? 1.57 : overviewZoom };
        request();
      },
      adjust(action) {
        moving = null;
        if (action === 'left' || action === 'right') {
          const offset = camera.position.clone().sub(controls.target);
          offset.applyAxisAngle(new T.Vector3(0, 1, 0), (action === 'left' ? 1 : -1) * Math.PI / 9);
          camera.position.copy(controls.target).add(offset);
        } else {
          camera.zoom = T.MathUtils.clamp(camera.zoom * (action === 'in' ? 1.18 : 1 / 1.18), controls.minZoom, controls.maxZoom);
          camera.updateProjectionMatrix();
        }
        controls.update();
        request();
      },
    };
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      stopped = true;
      cancelAnimationFrame(frame);
      layout.disconnect();
      controls.dispose();
      canvas.remove();
      fallback.hidden = false;
      tools.hidden = true;
      sceneControls = null;
      choose(selected);
    });
    fallback.hidden = true;
    tools.hidden = false;
    resize();
    choose(selected);
  } catch {
    stage.querySelector('canvas')?.remove();
    fallback.hidden = false;
    tools.hidden = true;
    sceneControls = null;
    choose(selected);
  }
}
mount();
