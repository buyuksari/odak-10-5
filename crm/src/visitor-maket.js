/**
 * Ziyaretçi galerisi için CRM'in 3D bina modelinin React'siz sürümü.
 * Model (`building3d/floors.js`, `textures.js`) CRM ile aynı dosyalardır; kamera, ışık ve gölge ayarları
 * `Building3DScene.jsx` içindeki motorla birebir aynıdır. Fark: canlı CRM verisi yoktur (boş durum),
 * tıklama yalnız kat seçer; ayrıca bahçe odağı, otomatik tur ve tepeden görünüm eklidir.
 * `vite.visitor.config.js` bunu tek dosyalık `js/galeri-crm-maket.js` olarak derler.
 */
import {
  ACESFilmicToneMapping, Box3, BoxGeometry, DirectionalLight, Group, HemisphereLight, InstancedMesh, MathUtils,
  Matrix4, Mesh, MeshStandardMaterial, OrthographicCamera, PCFShadowMap, PlaneGeometry, PointLight, Quaternion,
  Raycaster, SRGBColorSpace, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { buildFloor, createShapes } from './components/building3d/floors.js';
import { signTexture } from './components/building3d/textures.js';

/** Katlar ayrıkken (tek kat seçili) aralık. */
const GAP = 9.6;
/** Bina kapalıyken (bütün bina) kat aralığı: duvar yüksekliği 3,2 + döşeme. */
const STACK = 3.72;
const CLICK_SLOP = 5;
const DEG = Math.PI / 180;
const VIEWS = {
  all: { azimuth: 34 * DEG, elevation: 29 * DEG },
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

/**
 * Binanın dış kabuğu: her katın dört yüzünde cam cephe + siyah doğrama, üstte taş kenarlı çatı ve tabelalar.
 * Yalnız "bütün bina" görünümünde görünür; bir kat seçilince solar ve çatı yukarı kalkar.
 * Ölçüler CRM kat plakasına (x, z ∈ [-8, 8], duvar 3,2) göre kurulmuştur. Zemin katın ön yüzü bahçeye açıktır:
 * orada yalnız üst cam şeridi (üstlük) vardır.
 */
function buildShell(no, unitBox, onUpdate) {
  const group = new Group();
  const materials = [];
  const textures = [];
  const signs = [];
  const track = (material) => {
    material.userData.baseOpacity = material.opacity;
    material.userData.baseTransparent = material.transparent;
    materials.push(material);
    return material;
  };
  const glass = track(new MeshStandardMaterial({
    color: '#bcd9e8', roughness: 0.15, metalness: 0, transparent: true, opacity: 0.2, depthWrite: false,
  }));
  const black = track(new MeshStandardMaterial({ color: '#1f2226', roughness: 0.6 }));
  const matrices = [];
  const place = (x, y, z, w, h, d) => matrices.push(
    new Matrix4().compose(new Vector3(x, y + h / 2, z), new Quaternion(), new Vector3(w, h, d)),
  );
  const solid = (target, material, x, y, z, w, h, d) => {
    const mesh = new Mesh(unitBox, material);
    mesh.position.set(x, y + h / 2, z);
    mesh.scale.set(w, h, d);
    target.add(mesh);
    return mesh;
  };

  const LENGTH = 16.8;
  const OFFSET = 8.32;
  const WALL = 3.2;
  [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([nx, nz]) => {
    const alongX = nz !== 0;
    const cx = nx * OFFSET;
    const cz = nz * OFFSET;
    const open = no === 1 && nz === 1;
    const yMin = open ? 1.75 : 0;
    const mesh = solid(group, glass, cx, yMin, cz, alongX ? LENGTH : 0.05, WALL - yMin, alongX ? 0.05 : LENGTH);
    mesh.renderOrder = 2;
    for (let i = 0; i <= 16; i += 1) {
      const t = -LENGTH / 2 + (i * LENGTH) / 16;
      place(alongX ? t : cx, yMin, alongX ? cz : t, 0.1, WALL - yMin, 0.1);
    }
    [0.05, 2.1, 3.05].filter((y) => y >= yMin).concat(open ? [yMin - 0.1] : [])
      .forEach((y) => place(cx, y, cz, alongX ? LENGTH : 0.09, 0.09, alongX ? 0.09 : LENGTH));
    // Döşeme kenarını saran siyah kuşak.
    place(cx, -0.52, cz, alongX ? LENGTH + 0.4 : 0.2, 0.52, alongX ? 0.2 : LENGTH + 0.4);
  });
  [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => place(sx * OFFSET, -0.52, sz * OFFSET, 0.22, WALL + 0.52, 0.22));
  const frame = new InstancedMesh(unitBox, black, matrices.length);
  matrices.forEach((matrix, i) => frame.setMatrixAt(i, matrix));
  frame.computeBoundingSphere();
  group.add(frame);

  let roof = null;
  if (no === 3) {
    roof = new Group();
    group.add(roof);
    const core = track(new MeshStandardMaterial({ color: '#20232c', roughness: 0.8 }));
    const stone = track(new MeshStandardMaterial({ color: '#d1bda6', roughness: 0.9 }));
    const vent = track(new MeshStandardMaterial({ color: '#8b8f96', roughness: 0.7 }));
    solid(roof, core, 0, WALL, 0, 16.7, 2.0, 16.7);
    solid(roof, stone, 0, WALL + 2.0, 0, 17.1, 0.5, 17.1);
    [[-4.5, -3, 1.6, 0.7], [3.5, -4.5, 1.2, 0.9], [4.5, 3, 1.4, 0.6]]
      .forEach(([x, z, w, h]) => solid(roof, vent, x, WALL + 2.5, z, w, h, 1.1));
    const texture = signTexture('anthracite', onUpdate);
    textures.push(texture);
    const sign = track(new MeshStandardMaterial({ map: texture, roughness: 0.8, emissive: '#ffffff', emissiveMap: texture }));
    signs.push({ material: sign, day: 0.3, night: 1 });
    const plane = new PlaneGeometry(3.4, 2.06);
    [[0, 0], [Math.PI / 2, 1], [Math.PI, 2], [-Math.PI / 2, 3]].forEach(([ry]) => {
      const mesh = new Mesh(plane, sign);
      mesh.rotation.y = ry;
      mesh.position.set(Math.sin(ry) * 8.37, WALL + 1.0, Math.cos(ry) * 8.37);
      roof.add(mesh);
    });
    group.userData.signGeometry = plane;
  }
  return { group, roof, materials, textures, signs, geometry: group.userData.signGeometry };
}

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
    floor.group.position.y = 0;
    floor.opacity = state.mode === 'all' || state.mode === no ? 1 : 0;
    scene.add(floor.group);
    return floor;
  });

  const unitBox = new BoxGeometry(1, 1, 1);
  const shells = floors.map((f) => {
    const shell = buildShell(f.no, unitBox, invalidate);
    f.group.add(shell.group);
    return shell;
  });
  const shellMaterials = shells.flatMap((shell) => shell.materials);
  let shellOpacity = state.mode === 'all' ? 1 : 0;
  const floorY = (f) => (f.no - 2) * (state.mode === 'all' ? STACK : GAP);
  floors.forEach((f) => { f.group.position.y = floorY(f); });

  const direction = (azimuth, elevation) => new Vector3(
    Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation),
  );
  const boundsOf = (floor) => {
    if (state.focus === 'garden' && floor.no === 1) return GARDEN_BOX;
    if (state.mode !== 'all') return floor.bounds;
    // Kapalı bina: cam kabuk ve çatı da çerçeveye girer.
    const box = floor.bounds.clone();
    box.min.set(-8.8, -0.6, Math.min(box.min.z, -8.8));
    box.max.set(8.8, floor.no === 3 ? 6.4 : box.max.y, Math.max(box.max.z, 8.8));
    return box;
  };
  const offsetOf = (floor) => new Vector3(0, floorY(floor), 0);

  /** Görünür katların sınır kutusunu verilen açıda ekrana sığdıran ölçek. */
  function frameView(azimuth, elevation) {
    const view = viewFor(state);
    const az = azimuth ?? view.azimuth;
    const el = elevation ?? view.elevation;
    const selected = floors.filter((f) => state.mode === 'all' || f.no === state.mode);
    const box = boundsOf(selected[0]).clone().translate(offsetOf(selected[0]));
    selected.slice(1).forEach((f) => box.union(boundsOf(f).clone().translate(offsetOf(f))));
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
          .add(offsetOf(f)).sub(goal.center);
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
    shells.forEach((shell) => shell.signs.forEach((sign) => { sign.material.emissiveIntensity = night ? sign.night : sign.day; }));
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
    floors.forEach((f) => { f.group.position.y = approach(f.group.position.y, floorY(f), 0.01); });
    shellOpacity = approach(shellOpacity, state.mode === 'all' ? 1 : 0, 0.03, 2);
    shellMaterials.forEach((material) => {
      const transparent = material.userData.baseTransparent || shellOpacity < 1;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.needsUpdate = true;
      }
      material.opacity = material.userData.baseOpacity * shellOpacity;
    });
    shells.forEach((shell) => {
      shell.group.visible = shellOpacity > 0.01;
      if (shell.roof) shell.roof.position.y = (1 - shellOpacity) * 9;
    });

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
      geometries.add(unitBox);
      shells.forEach((shell) => {
        if (shell.geometry) geometries.add(shell.geometry);
        shell.materials.forEach((material) => material.dispose());
        shell.textures.forEach((texture) => texture.dispose());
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
