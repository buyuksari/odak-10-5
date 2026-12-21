/**
 * Ziyaretçi galerisi için CRM'in 3D bina modelinin React'siz sürümü.
 * Model (`building3d/floors.js`, `textures.js`) CRM ile aynı dosyalardır; kamera, ışık ve gölge ayarları
 * `Building3DScene.jsx` içindeki motorla birebir aynıdır. Fark: canlı CRM verisi yoktur (boş durum),
 * tıklama yalnız kat seçer; ayrıca bahçe odağı, otomatik tur ve tepeden görünüm eklidir.
 * `vite.visitor.config.js` bunu tek dosyalık `js/galeri-crm-maket.js` olarak derler.
 */
import {
  ACESFilmicToneMapping, Box3, DirectionalLight, HemisphereLight, MathUtils, OrthographicCamera,
  PCFShadowMap, PointLight, Raycaster, SRGBColorSpace, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { buildFloor, createShapes } from './components/building3d/floors.js';

const GAP = 9.6;
const CLICK_SLOP = 5;
const DEG = Math.PI / 180;
const VIEWS = {
  all: { azimuth: 34 * DEG, elevation: 27 * DEG },
  one: { azimuth: 38 * DEG, elevation: 40 * DEG },
  garden: { azimuth: 24 * DEG, elevation: 32 * DEG },
};
/** Zemin katın +z yönündeki bahçe kutusu (kat yerel koordinatı). */
const GARDEN_BOX = new Box3(new Vector3(-8.3, -0.5, 4.2), new Vector3(8.3, 3.2, 15.8));
const EMPTY_LIVE = { lockers: new Set(), endingLockers: new Set(), taken: new Set(), busyDetails: new Map() };

/** area: genel | bahce | zemin | bir | iki  →  kat modu + odak. */
const AREAS = {
  genel: { mode: 'all', focus: null },
  bahce: { mode: 1, focus: 'garden' },
  zemin: { mode: 1, focus: null },
  bir: { mode: 2, focus: null },
  iki: { mode: 3, focus: null },
};
const viewFor = ({ mode, focus }) => (focus === 'garden' ? VIEWS.garden : mode === 'all' ? VIEWS.all : VIEWS.one);

export function createVisitorMaket(container, { dark = false, onError = () => {}, onHoverFloor = () => {}, onPickFloor = () => {}, onInteract = () => {} } = {}) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.autoClear = false;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab';
  container.appendChild(canvas);

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 400);

  const hemi = new HemisphereLight();
  const sun = new DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 60 });
  sun.shadow.camera.updateProjectionMatrix();
  const fill = new DirectionalLight();
  fill.position.set(-10, 7, 4);
  const lamps = [new PointLight('#ffb466', 0, 16, 2), new PointLight('#ffb466', 0, 16, 2)];
  scene.add(hemi, sun, sun.target, fill, ...lamps);

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const state = { ...AREAS.genel, dark, zoom: 1, width: 1, height: 1, tour: false, inset: 0 };
  const current = { azimuth: 0, elevation: 0, scale: 1, center: new Vector3() };
  const goal = { azimuth: 0, elevation: 0, scale: 1, center: new Vector3() };
  let frame = 0;
  let last = 0;
  let started = false;

  const invalidate = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };

  const shapes = createShapes();
  const floors = [3, 2, 1].map((no) => {
    const floor = buildFloor(no, shapes, invalidate);
    floor.group.position.y = (no - 2) * GAP;
    floor.opacity = state.mode === 'all' || state.mode === no ? 1 : 0;
    scene.add(floor.group);
    return floor;
  });

  const direction = (azimuth, elevation) => new Vector3(
    Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation),
  );
  const boundsOf = (floor) => (state.focus === 'garden' && floor.no === 1 ? GARDEN_BOX : floor.bounds);

  /** Görünür katların sınır kutusunu verilen açıda ekrana sığdıran ölçek. */
  function frameView(azimuth, elevation) {
    const view = viewFor(state);
    const az = azimuth ?? view.azimuth;
    const el = elevation ?? view.elevation;
    const selected = floors.filter((f) => state.mode === 'all' || f.no === state.mode);
    const box = boundsOf(selected[0]).clone().translate(selected[0].group.position);
    selected.slice(1).forEach((f) => box.union(boundsOf(f).clone().translate(f.group.position)));
    box.getCenter(goal.center);
    const forward = direction(az, el);
    const right = new Vector3(Math.cos(az), 0, -Math.sin(az));
    const up = new Vector3().crossVectors(forward, right);
    let halfW = 0;
    let halfH = 0;
    selected.forEach((f) => {
      const { min, max } = boundsOf(f);
      for (let i = 0; i < 8; i += 1) {
        const corner = new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
          .add(f.group.position).sub(goal.center);
        halfW = Math.max(halfW, Math.abs(corner.dot(right)));
        halfH = Math.max(halfH, Math.abs(corner.dot(up)));
      }
    });
    goal.scale = Math.min(state.width / (halfW * 2), (state.height - state.inset) / (halfH * 2)) * (state.mode === 'all' ? 0.96 : 0.94);
  }

  function resetView() {
    const view = viewFor(state);
    goal.azimuth = view.azimuth + Math.round((current.azimuth - view.azimuth) / (Math.PI * 2)) * Math.PI * 2;
    goal.elevation = view.elevation;
    state.zoom = 1;
    frameView();
  }

  function applyTheme() {
    const night = state.dark;
    hemi.color.set(night ? '#8fa8d8' : '#fff6e6');
    hemi.groundColor.set(night ? '#3a2b22' : '#b7a58a');
    hemi.intensity = night ? 0.85 : 1.75;
    sun.color.set(night ? '#a9c2ff' : '#fff0d6');
    sun.intensity = night ? 0.75 : 1.9;
    fill.color.set(night ? '#ff9a55' : '#e4ecff');
    fill.intensity = night ? 0.3 : 0.55;
    lamps.forEach((lamp) => { lamp.intensity = night ? 38 : 0; });
    floors.forEach((f) => f.glows.forEach((g) => { g.material.emissiveIntensity = night ? g.night : g.day; }));
    floors.forEach((f) => f.update(EMPTY_LIVE, state.dark));
  }

  function fade(floor, value) {
    floor.opacity = value;
    floor.group.visible = value > 0.01;
    floor.materials.forEach((material) => {
      const transparent = material.userData.baseTransparent || value < 1;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.needsUpdate = true;
      }
      material.opacity = material.userData.baseOpacity * value;
    });
  }

  function render(time) {
    frame = 0;
    const dt = Math.min((time - (last || time - 16)) / 1000, 0.1);
    last = time;
    const k = reduced.matches || !started ? 1 : 1 - Math.exp(-dt * 8);
    started = true;

    let moving = false;
    if (state.tour && !reduced.matches) {
      goal.azimuth += dt * 0.16;
      moving = true;
    }
    const approach = (value, target, epsilon, speed = 1) => {
      const next = MathUtils.lerp(value, target, 1 - (1 - k) ** speed);
      if (Math.abs(next - target) < epsilon) return target;
      moving = true;
      return next;
    };
    current.azimuth = approach(current.azimuth, goal.azimuth, 0.001);
    current.elevation = approach(current.elevation, goal.elevation, 0.001);
    current.scale = approach(current.scale, goal.scale * state.zoom, 0.02);
    if (current.center.distanceTo(goal.center) > 0.02 && k < 1) {
      current.center.lerp(goal.center, k);
      moving = true;
    } else current.center.copy(goal.center);
    floors.forEach((f) => fade(f, approach(f.opacity, state.mode === 'all' || f.no === state.mode ? 1 : 0, 0.03, 2)));

    const forward = direction(current.azimuth, current.elevation);
    // Alttaki kontrol şeridi modelin üstüne binmesin diye model yarı şerit kadar yukarı alınır.
    const up = new Vector3().crossVectors(forward, new Vector3(Math.cos(current.azimuth), 0, -Math.sin(current.azimuth)));
    const aim = current.center.clone().addScaledVector(up, -state.inset / 2 / current.scale);
    camera.position.copy(aim).addScaledVector(forward, 120);
    camera.lookAt(aim);
    const halfW = state.width / 2 / current.scale;
    const halfH = state.height / 2 / current.scale;
    Object.assign(camera, { left: -halfW, right: halfW, top: halfH, bottom: -halfH });
    camera.updateProjectionMatrix();

    const flat = new Vector3(forward.x, 0, forward.z).normalize();
    floors.forEach((f) => f.walls.forEach((wall) => { wall.group.visible = wall.normal.dot(flat) < 0.2; }));

    // Her kat ayrı geçişte çizilir: üst kat alt kata gölge düşürmez, gölge kutusu dar kalır.
    renderer.clear();
    const visible = floors.filter((f) => f.group.visible);
    [...visible].reverse().forEach((floor) => {
      floors.forEach((f) => { f.group.visible = f === floor; });
      const { y } = floor.group.position;
      const z = floor.no === 1 ? 3.6 : 0;
      sun.target.position.set(0, y, z);
      sun.position.set(8, y + 17, z + 10);
      lamps.forEach((lamp, i) => lamp.position.set(floor.lamps[i][0], y + floor.lamps[i][1], floor.lamps[i][2]));
      renderer.clearDepth();
      renderer.render(scene, camera);
    });
    floors.forEach((f) => { f.group.visible = visible.includes(f); });

    if (moving) invalidate();
    else last = 0;
  }

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const shown = (object) => !object || (object.visible && shown(object.parent));
  function floorAt(e) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(pointer, camera);
    return floors.find((f) => raycaster.intersectObject(f.group, true).some((hit) => shown(hit.object)))?.no ?? null;
  }

  let hovered = null;
  const hover = (no) => {
    canvas.style.cursor = no ? 'pointer' : 'grab';
    if (no === hovered) return;
    hovered = no;
    onHoverFloor(no);
  };

  let drag = null;
  const onDown = (e) => {
    if (e.button !== 0) return;
    onInteract();
    drag = { x: e.clientX, y: e.clientY, travel: 0 };
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    if (!drag) {
      if (e.pointerType === 'mouse') hover(state.mode === 'all' ? floorAt(e) : null);
      return;
    }
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.travel += Math.hypot(dx, dy);
    if (drag.travel < CLICK_SLOP) {
      drag.x = e.clientX;
      drag.y = e.clientY;
      return;
    }
    hover(null);
    canvas.style.cursor = 'grabbing';
    goal.azimuth -= dx * 0.008;
    goal.elevation = MathUtils.clamp(goal.elevation + dy * 0.005, 16 * DEG, 88 * DEG);
    drag.x = e.clientX;
    drag.y = e.clientY;
    current.azimuth = goal.azimuth;
    current.elevation = goal.elevation;
    invalidate();
  };
  const onUp = (e) => {
    const clicked = drag && drag.travel < CLICK_SLOP && e.type === 'pointerup';
    drag = null;
    canvas.style.cursor = 'grab';
    if (!clicked || state.mode !== 'all') return;
    const no = floorAt(e);
    if (!no) return;
    hover(null);
    onPickFloor(no);
  };
  const onLeave = () => hover(null);
  const onLost = (e) => {
    e.preventDefault();
    onError();
  };
  /** Tekerlek yalnız Ctrl/Cmd ile yakınlaştırır; sayfa kaydırması bozulmaz. */
  const onWheel = (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.0012));
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  const resize = () => {
    const { clientWidth, clientHeight } = container;
    if (!clientWidth || !clientHeight) return;
    state.width = clientWidth;
    state.height = clientHeight;
    renderer.setSize(clientWidth, clientHeight, false);
    frameView();
    current.scale = goal.scale * state.zoom;
    cancelAnimationFrame(frame);
    frame = 0;
    render(performance.now());
  };
  const observer = new ResizeObserver(resize);

  function zoom(factor) {
    state.zoom = MathUtils.clamp(state.zoom * factor, 0.6, 3.2);
    invalidate();
  }

  current.azimuth = viewFor(state).azimuth;
  resetView();
  current.elevation = goal.elevation;
  current.center.copy(goal.center);
  applyTheme();
  resize();
  observer.observe(container);

  return {
    setView(area) {
      const next = AREAS[area] ?? AREAS.genel;
      if (next.mode === state.mode && next.focus === state.focus) { resetView(); invalidate(); return; }
      Object.assign(state, next);
      hover(null);
      resetView();
      invalidate();
    },
    setDark(next) {
      state.dark = next;
      applyTheme();
      invalidate();
    },
    /** Sahnenin altında modelin üstüne binen şeridin yüksekliği (px). */
    setInset(px) {
      if (px === state.inset) return;
      state.inset = px;
      resize();
    },
    setTour(on) {
      state.tour = on;
      invalidate();
    },
    rotate(delta) { goal.azimuth += delta; invalidate(); },
    zoom,
    top() {
      goal.elevation = 88 * DEG;
      frameView(goal.azimuth, goal.elevation);
      invalidate();
    },
    reset() { resetView(); invalidate(); },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('wheel', onWheel);
      const geometries = new Set(Object.values(shapes));
      scene.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        if (object.isInstancedMesh) object.dispose();
      });
      geometries.forEach((geometry) => geometry.dispose());
      floors.forEach((f) => {
        f.materials.forEach((material) => material.dispose());
        f.textures.forEach((texture) => texture.dispose());
      });
      sun.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
    canvas,
  };
}
