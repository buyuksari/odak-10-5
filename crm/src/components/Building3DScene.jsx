/**
 * Yalın Three.js mimari maket: ortografik kamera, patlatılmış 3 kat, kat izolasyonu.
 * Kare yalnız bir şey değiştiğinde çizilir. React.lazy ile ayrı parça olarak yüklenir.
 * Canlı CRM durumu sahne yeniden kurulmadan `engine.setLive` ile işlenir.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, Minus, Plus, RotateCcw, RotateCw, ScanEye } from 'lucide-react';
import {
  ACESFilmicToneMapping, BoxGeometry, DirectionalLight, EdgesGeometry, Group, HemisphereLight, LineBasicMaterial,
  LineSegments, MathUtils, Mesh, MeshBasicMaterial, OrthographicCamera, PCFShadowMap,
  PointLight, Raycaster, SRGBColorSpace, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { cn } from '@/lib/utils';
import { buildFloor, createShapes } from './building3d/floors.js';

const GAP = 9.6;
/** Bu kadar pikselden az hareket eden basma-bırakma tıklamadır. */
const CLICK_SLOP = 5;
const DEG = Math.PI / 180;
/** Alttaki cam hap düğmeler modelin üstüne binmesin diye ayrılan şerit (px). */
const CONTROL_SPACE = 44;
const VIEWS = {
  // Basık açı: katlar sıkışınca üsttekinin alttakini örtmesi azalır.
  all: { azimuth: 34 * DEG, elevation: 27 * DEG },
  one: { azimuth: 38 * DEG, elevation: 40 * DEG },
};
const viewFor = (mode) => (mode === 'all' ? VIEWS.all : VIEWS.one);

/** Bir kaynağın dolu bilgisi: busyDetails (Map ya da nesne) → { name, range }; yoksa `taken` kümesi → {}; boşsa null. */
function busyOf(live, id) {
  const details = live?.busyDetails;
  const info = details instanceof Map ? details.get(id) : details?.[id];
  return info ?? (live?.taken?.has(id) ? {} : null);
}

const subscribeTheme = (notify) => {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ['data-odak-theme'] });
  return () => observer.disconnect();
};
const useDark = () => useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.odakTheme === 'dark');

/** Canvas dışındaki her şey: sahne, ışıklar, kamera, döngü ve temizlik. */
function createEngine(container, { mode, dark, live, onError, onPick, onHover, onPickResource, onHoverResource, canPick }) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  // r187'de PCFSoftShadowMap kaldırıldı; PCFShadowMap zaten yumuşak filtrelidir.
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
  const state = { mode, dark, live, zoom: 1, width: 1, height: 1 };
  const current = { azimuth: 0, elevation: 0, scale: 1, center: new Vector3() };
  const goal = { azimuth: 0, elevation: 0, scale: 1, center: new Vector3() };
  let frame = 0;
  let last = 0;
  let started = false;
  let floors = [];

  const invalidate = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };

  const shapes = createShapes();
  floors = [3, 2, 1].map((no) => {
    const floor = buildFloor(no, shapes, invalidate);
    floor.group.position.y = (no - 2) * GAP;
    floor.opacity = mode === 'all' || mode === no ? 1 : 0;
    scene.add(floor.group);
    return floor;
  });
  scene.userData.lockerMeshes = floors[0].lockerMeshes;

  const direction = (azimuth, elevation) => new Vector3(
    Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation),
  );

  /** Görünür katların sınır kutusunu, görünümün varsayılan açısında ekrana sığdıran ölçek. */
  function frameView() {
    const selected = floors.filter((f) => state.mode === 'all' || f.no === state.mode);
    const box = selected[0].bounds.clone().translate(selected[0].group.position);
    selected.slice(1).forEach((f) => box.union(f.bounds.clone().translate(f.group.position)));
    box.getCenter(goal.center);
    const { azimuth, elevation } = viewFor(state.mode);
    const forward = direction(azimuth, elevation);
    const right = new Vector3(Math.cos(azimuth), 0, -Math.sin(azimuth));
    const up = new Vector3().crossVectors(forward, right);
    let halfW = 0;
    let halfH = 0;
    selected.forEach((f) => {
      const { min, max } = f.bounds;
      for (let i = 0; i < 8; i += 1) {
        const corner = new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
          .add(f.group.position).sub(goal.center);
        halfW = Math.max(halfW, Math.abs(corner.dot(right)));
        halfH = Math.max(halfH, Math.abs(corner.dot(up)));
      }
    });
    goal.scale = Math.min(state.width / (halfW * 2), (state.height - CONTROL_SPACE) / (halfH * 2)) * (state.mode === 'all' ? 1 : 0.97);
  }

  function resetView() {
    const view = viewFor(state.mode);
    // En kısa yoldan dön.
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
    applyLive();
  }

  function applyLive() {
    floors.forEach((f) => f.update(state.live, state.dark));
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
    // Modeli kontrol şeridinin yarısı kadar yukarı al.
    const up = new Vector3().crossVectors(forward, new Vector3(Math.cos(current.azimuth), 0, -Math.sin(current.azimuth)));
    const aim = current.center.clone().addScaledVector(up, -CONTROL_SPACE / 2 / current.scale);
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

  const rotate = (delta) => { goal.azimuth += delta; invalidate(); };
  const zoom = (factor) => { state.zoom = MathUtils.clamp(state.zoom * factor, 0.7, 3); invalidate(); };

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const shown = (object) => !object || (object.visible && shown(object.parent));
  /** İmlecin altındaki kat. `floors` üstten alta sıralıdır; üst kat ekranda da üste çizilir. */
  function floorAt(e) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(pointer, camera);
    // Raycaster görünmezleri de vurur: gizli duvar ve işaretçiler elenir.
    return floors.find((f) => raycaster.intersectObject(f.group, true).some((hit) => shown(hit.object)))?.no ?? null;
  }

  // Tek kat izole modda kaynak üstüne gelince çıkan ince vurgu kutusu.
  const boxGeometry = new BoxGeometry(1, 1, 1);
  const edgesGeometry = new EdgesGeometry(boxGeometry);
  const highlight = new Group();
  const fillMaterial = new MeshBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false });
  const lineMaterial = new LineBasicMaterial({ toneMapped: false });
  highlight.add(new Mesh(boxGeometry, fillMaterial), new LineSegments(edgesGeometry, lineMaterial));
  highlight.visible = false;
  highlight.renderOrder = 10;
  highlight.children.forEach((child) => { child.renderOrder = 10; });

  /** İmlecin altındaki kaynak kutusu (yalnız tek kat modunda). */
  function resourceAt(e) {
    const floor = floors.find((f) => f.no === state.mode);
    if (!floor) return null;
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(floor.hits, false)[0]?.object ?? null;
  }

  let hoveredMesh = null;
  function applyResource(mesh) {
    hoveredMesh = mesh;
    highlight.removeFromParent();
    highlight.visible = Boolean(mesh);
    if (mesh) {
      const busy = busyOf(state.live, mesh.userData.resource.id);
      fillMaterial.color.set(busy ? '#94a3b8' : '#ee5406');
      lineMaterial.color.set(busy ? '#cbd5e1' : '#ff8a3d');
      highlight.position.copy(mesh.position);
      highlight.scale.copy(mesh.scale).addScalar(0.04);
      mesh.parent.add(highlight);
      canvas.style.cursor = busy ? 'not-allowed' : canPick() ? 'pointer' : 'default';
    } else canvas.style.cursor = 'grab';
    onHoverResource(mesh ? mesh.userData.resource : null);
    invalidate();
  }
  const setResource = (mesh) => { if (mesh !== hoveredMesh) applyResource(mesh); };

  let hovered = null;
  const hover = (no) => {
    canvas.style.cursor = no ? 'pointer' : 'grab';
    if (no === hovered) return;
    hovered = no;
    onHover(no);
  };

  // Sürükle-döndür / tıkla-seç. Tekerlek bilerek dinlenmez: sayfa kaydırması bozulmasın.
  let drag = null;
  const onDown = (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, travel: 0 };
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    if (!drag) {
      if (e.pointerType === 'mouse') {
        hover(state.mode === 'all' ? floorAt(e) : null);
        setResource(state.mode === 'all' ? null : resourceAt(e));
      }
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
    setResource(null);
    canvas.style.cursor = 'grabbing';
    goal.azimuth -= dx * 0.008;
    goal.elevation = MathUtils.clamp(goal.elevation + dy * 0.005, 16 * DEG, 72 * DEG);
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
    if (clicked && state.mode !== 'all') {
      const mesh = resourceAt(e);
      if (mesh && !busyOf(state.live, mesh.userData.resource.id) && canPick()) {
        setResource(null);
        onPickResource(mesh.userData.resource);
      } else setResource(mesh);
      return;
    }
    if (!clicked || state.mode !== 'all') return;
    const no = floorAt(e);
    if (!no) return;
    hover(null);
    onPick(no);
  };
  const onLeave = (e) => {
    hover(null);
    if (e.pointerType === 'mouse') setResource(null);
  };
  const onLost = (e) => {
    e.preventDefault();
    onError();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('webglcontextlost', onLost);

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

  current.azimuth = viewFor(mode).azimuth;
  resetView();
  current.elevation = goal.elevation;
  current.center.copy(goal.center);
  applyTheme();
  resize();
  observer.observe(container);

  return {
    setMode(next) {
      if (next === state.mode) return;
      state.mode = next;
      hover(null);
      setResource(null);
      resetView();
      invalidate();
    },
    setLive(next) {
      state.live = next;
      applyLive();
      if (hoveredMesh) applyResource(hoveredMesh);
      invalidate();
    },
    setDark(next) {
      state.dark = next;
      applyTheme();
      invalidate();
    },
    rotate,
    zoom,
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
      highlight.removeFromParent();
      [boxGeometry, edgesGeometry, fillMaterial, lineMaterial].forEach((item) => item.dispose());
      sun.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

const CONTROLS = [
  ['Sola 45° döndür', RotateCcw, (engine) => engine.rotate(-45 * DEG)],
  ['Sağa 45° döndür', RotateCw, (engine) => engine.rotate(45 * DEG)],
  ['Yakınlaştır', Plus, (engine) => engine.zoom(1.25)],
  ['Uzaklaştır', Minus, (engine) => engine.zoom(0.8)],
  ['Kamerayı sıfırla', ScanEye, (engine) => engine.reset()],
];

/** Kat başına renk anahtarı; renkler floors.js'teki canlı ışıklarla aynıdır. */
const LEGEND = {
  3: [['#34d399', 'Dolu dolap'], ['#ee5406', '7 günde bitiyor'], ['#ffab00', 'Dolu masa']],
  2: [['#ee5406', 'Dolu oda'], ['#34d399', 'Boş oda'], ['#ffab00', 'Dolu masa']],
  1: [['#ffab00', 'Dolu masa']],
};

export default function Building3DScene({ viewMode, label, live, distribution, onSelectFloor, onPickResource, onError, className }) {
  const host = useRef(null);
  const engine = useRef(null);
  const [ready, setReady] = useState(false);
  const [hovered, setHovered] = useState(null);
  const [hoveredResource, setHoveredResource] = useState(null);
  const dark = useDark();
  const latest = useRef(null);
  latest.current = { mode: viewMode, dark, live, onError, onSelectFloor, onPickResource };

  useEffect(() => {
    try {
      engine.current = createEngine(host.current, {
        ...latest.current,
        onError: () => latest.current.onError(),
        onPick: (no) => latest.current.onSelectFloor(no),
        onHover: setHovered,
        onHoverResource: setHoveredResource,
        onPickResource: (resource) => latest.current.onPickResource?.(resource),
        canPick: () => Boolean(latest.current.onPickResource),
      });
      setReady(true);
    } catch (error) {
      console.warn('3D sahne açılamadı, 2D görünüme dönülüyor.', error);
      latest.current.onError();
    }
    return () => {
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);

  useEffect(() => { engine.current?.setMode(viewMode); }, [viewMode]);
  useEffect(() => { engine.current?.setDark(dark); }, [dark]);
  useEffect(() => { engine.current?.setLive(live); }, [live]);

  const tip = viewMode === 'all' && distribution.find((f) => f.no === hovered);
  const resource = viewMode !== 'all' && hoveredResource;
  const resourceBusy = resource && busyOf(live, resource.id);
  let resourceText = '';
  if (resource) {
    resourceText = `${resource.id} · ${resource.zone} · `;
    if (resourceBusy) resourceText += `Dolu${resourceBusy.name ? ` · ${resourceBusy.name} (${resourceBusy.range})` : ''}`;
    else resourceText += onPickResource ? 'Boş — Rezervasyon aç' : 'Boş';
  }

  return (
    <div className={cn('ok-scene3d @container relative h-[340px] w-full overflow-hidden rounded-xl border border-border md:h-[460px]', className)} data-ready={ready}>
      <div ref={host} className="absolute inset-0" role="img" aria-label={label} />
      {tip && (
        <p className="ok-scene3d-pill pointer-events-none absolute left-2 top-2 max-w-[calc(100%-1rem)] rounded-2xl border px-3 py-1.5 text-xs font-bold text-foreground">
          {tip.title} · {tip.shareText} · <span className="font-semibold text-muted-foreground">incelemek için tıklayın</span>
        </p>
      )}
      {viewMode !== 'all' && (
        <>
          <div className="pointer-events-none absolute left-2 top-2 flex max-w-[calc(100%-1rem)] items-start gap-2">
            <button type="button" onClick={() => onSelectFloor('all')}
              className="ok-scene3d-pill pointer-events-auto flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-bold text-foreground">
              <ArrowLeft className="size-3.5" aria-hidden="true" />3 Katı Gör
            </button>
            {resource && (
              <p className="ok-scene3d-pill min-w-0 rounded-2xl border px-3 py-1.5 text-xs font-bold leading-4 text-foreground" role="status">{resourceText}</p>
            )}
          </div>
          <ul className="ok-scene3d-pill pointer-events-none absolute bottom-2 left-2 hidden h-[42px] items-center gap-3 rounded-full border px-3 text-[11px] font-bold text-foreground @lg:flex" aria-label="Canlı renk anahtarı">
            {LEGEND[viewMode].map(([color, text]) => (
              <li key={text} className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="size-2 rounded-full" style={{ background: color }} aria-hidden="true" />{text}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="ok-scene3d-pill absolute bottom-2 right-2 flex gap-0.5 rounded-full border p-1" role="group" aria-label="Kamera kontrolleri">
        {CONTROLS.map(([name, Icon, action]) => (
          <button key={name} type="button" aria-label={name} title={name}
            className="grid size-8 place-items-center rounded-full text-foreground hover:bg-foreground/10"
            onClick={() => engine.current && action(engine.current)}>
            <Icon className="size-4" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}
