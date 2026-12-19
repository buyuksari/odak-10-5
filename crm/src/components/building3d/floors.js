/**
 * Referans fotoğraflara göre üç katın low-poly modeli. Birim ≈ metre; kat plakası x,z ∈ [-8, 8],
 * Zemin Kat bahçesi +z yönünde taşar. Tekrar eden parçalar (şekil + malzeme) başına tek InstancedMesh.
 * CRM'e bağlı parçalar (dolap LED'leri, oda ışıkları, masa işaretçileri) tek tek mesh'tir; yalnız
 * görünürlük/malzeme değiştirilerek güncellenir.
 */
import {
  AdditiveBlending, Box3, BoxGeometry, CanvasTexture, CylinderGeometry, Euler, Group, IcosahedronGeometry,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NormalBlending, PlaneGeometry,
  Quaternion, SphereGeometry, Vector3,
} from 'three';
import { LOCKER_IDS, resourceIds } from '../../domain/constants.js';
import {
  bookshelfTexture, carpetTexture, concreteTexture, deckTexture, labelTexture, seeded, signTexture,
  tileTexture, whiteboardTexture,
} from './textures.js';

const NAVY = '#0f3d6e';
const GREEN = '#1f5a48';
const ORANGE = '#ee5406';
const HALF = 8;
const WALL_H = 3.2;
const UP = new Vector3(0, 1, 0);
/** Canlı durum renkleri. */
const LIVE = { full: '#34d399', ending: '#ee5406', empty: '#2c3e5a', desk: '#ffab00' };

/** Kat başına malzeme önbelleği + örnekli parça toplayıcı. */
function createBuilder(shapes, onUpdate) {
  const group = new Group();
  const materials = new Map();
  const textures = [];
  const glows = [];
  const walls = [];
  const hits = [];
  const batches = new Map();
  const stack = [new Matrix4()];
  let target = group;

  const track = (material) => {
    material.userData.baseOpacity = material.opacity;
    material.userData.baseTransparent = material.transparent;
    return material;
  };

  /** opts: MeshStandardMaterial alanları + glow: [gündüz, gece] ışıma şiddeti. */
  const mat = (color, opts = {}) => {
    const key = `${color}|${JSON.stringify(opts)}`;
    if (!materials.has(key)) {
      const { glow, ...rest } = opts;
      const material = track(new MeshStandardMaterial({
        color, roughness: 0.88, metalness: 0, ...(glow ? { emissive: color } : {}), ...rest,
      }));
      if (glow) glows.push({ material, day: glow[0], night: glow[1] });
      materials.set(key, material);
    }
    return materials.get(key);
  };

  const textured = (texture, { glow, ...opts } = {}) => {
    textures.push(texture);
    const material = track(new MeshStandardMaterial({
      map: texture, roughness: 0.88, metalness: 0,
      ...(glow ? { emissive: '#ffffff', emissiveMap: texture } : {}), ...opts,
    }));
    if (glow) glows.push({ material, day: glow[0], night: glow[1] });
    materials.set(material.uuid, material);
    return material;
  };

  /** Işıktan etkilenmeyen, ton eşlemesiz düz renk: gündüz de gece de aynı keskinlikte okunur. */
  const basic = (color, opts = {}) => {
    const key = `basic|${color}|${JSON.stringify(opts)}`;
    if (!materials.has(key)) materials.set(key, track(new MeshBasicMaterial({ color, toneMapped: false, ...opts })));
    return materials.get(key);
  };

  let haloMap;
  /** Yumuşak yuvarlak hale; gecede toplamalı karışımla parlar. */
  const halo = (color, opacity, additive = true) => {
    if (!haloMap) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext('2d');
      const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, 'rgba(255,255,255,1)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 64);
      haloMap = new CanvasTexture(canvas);
      textures.push(haloMap);
    }
    return basic(color, {
      map: haloMap, transparent: true, opacity, depthWrite: false, blending: additive ? AdditiveBlending : NormalBlending,
    });
  };

  let hitMaterial;
  /** Görünmez raycast kutusu (merkez x, y, z). userData.resource: { id, floor, resourceType, zone }. */
  const hit = (resource, x, y, z, w, h, d) => {
    if (!hitMaterial) {
      hitMaterial = track(new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      materials.set('hit', hitMaterial);
    }
    const mesh = new Mesh(shapes.box, hitMaterial);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.userData.resource = resource;
    group.add(mesh);
    hits.push(mesh);
    return mesh;
  };

  /** Tek tek güncellenebilen mesh (x, y, z: merkez). */
  const part = (shape, material, x, y, z, sx, sy, sz, rx = 0) => {
    const mesh = new Mesh(shapes[shape], material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.x = rx;
    group.add(mesh);
    return mesh;
  };

  const compose = (x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => stack.at(-1).clone().multiply(
    new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')), new Vector3(sx, sy, sz)),
  );

  const push = (shape, material, matrix) => {
    let perTarget = batches.get(target);
    if (!perTarget) batches.set(target, (perTarget = new Map()));
    const key = `${shape}|${material.uuid}`;
    if (!perTarget.has(key)) perTarget.set(key, { shape, material, matrices: [] });
    perTarget.get(key).matrices.push(matrix);
  };

  const b = {
    group, mat, textured, basic, halo, part, hit, hits, glows, walls,
    /** (live, night) => void güncelleyicileri. */
    live: [],
    textures,
    onUpdate,
    /** y her zaman parçanın ALT yüzüdür (ico hariç: merkez). */
    box(material, x, y, z, w, h, d, ry, rx, rz) { push('box', material, compose(x, y + h / 2, z, w, h, d, ry, rx, rz)); },
    cyl(material, x, y, z, r, h) { push('cyl', material, compose(x, y + h / 2, z, r * 2, h, r * 2)); },
    ico(material, x, y, z, sx, sy = sx, sz = sx, ry, rx) { push('ico', material, compose(x, y, z, sx, sy, sz, ry, rx)); },
    rod(material, from, to, r) {
      const a = new Vector3(...from);
      const dir = new Vector3(...to).sub(a);
      const length = dir.length();
      const matrix = new Matrix4().compose(
        a.addScaledVector(dir, 0.5), new Quaternion().setFromUnitVectors(UP, dir.normalize()), new Vector3(r * 2, length, r * 2),
      );
      push('cyl', material, stack.at(-1).clone().multiply(matrix));
    },
    /** Dokulu düz yüzey; ön yüzü +z'ye bakar (ry ile döner), arkadan görünmez → yazı ters okunmaz. */
    plane(material, x, y, z, w, h, ry = 0, rx = 0) {
      const mesh = new Mesh(shapes.plane, material);
      mesh.applyMatrix4(compose(x, y, z, w, h, 1, ry, rx));
      mesh.receiveShadow = true;
      target.add(mesh);
      return mesh;
    },
    at(x, z, ry, fn, y = 0) {
      stack.push(compose(x, y, z, 1, 1, 1, ry));
      fn();
      stack.pop();
    },
    /** Kamera duvarın dış tarafına geçince gizlenen grup (nx, nz: dış yön). */
    wall(nx, nz, fn) {
      const wallGroup = new Group();
      group.add(wallGroup);
      walls.push({ group: wallGroup, normal: new Vector3(nx, 0, nz) });
      const previous = target;
      target = wallGroup;
      fn();
      target = previous;
    },
    flush() {
      batches.forEach((perTarget, parent) => perTarget.forEach(({ shape, material, matrices }) => {
        const mesh = new InstancedMesh(shapes[shape], material, matrices.length);
        matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
        mesh.computeBoundingSphere();
        mesh.castShadow = !material.transparent;
        mesh.receiveShadow = true;
        parent.add(mesh);
      }));
    },
    materials: () => [...materials.values()],
  };
  return b;
}

/* ---------- Ortak mobilyalar ---------- */

/** Sandalye; ry = 0 iken oturan +z'ye bakar. */
function chair(b, x, z, ry, seat, leg = '#2b2f36') {
  b.at(x, z, ry, () => {
    const s = b.mat(seat);
    const l = b.mat(leg);
    b.box(s, 0, 0.44, 0, 0.52, 0.09, 0.5);
    b.box(s, 0, 0.62, -0.25, 0.5, 0.42, 0.08);
    [[-0.21, -0.21], [0.21, -0.21], [-0.21, 0.2], [0.21, 0.2]].forEach(([lx, lz]) => b.box(l, lx, 0, lz, 0.05, 0.45, 0.05));
    [-0.21, 0.21].forEach((lx) => b.box(l, lx, 0.5, -0.24, 0.04, 0.16, 0.04));
  });
}

function table(b, x, z, w, d, top, leg, y = 0.74) {
  b.box(b.mat(top), x, y, z, w, 0.07, d);
  [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => {
    b.box(b.mat(leg), x + sx * (w / 2 - 0.08), 0, z + sz * (d / 2 - 0.08), 0.07, y, 0.07);
  }));
}

/** ry = 0: ekran, +z tarafında oturan kişiye bakar. */
function laptop(b, x, z, ry, y = 0.81) {
  b.at(x, z, ry, () => {
    b.box(b.mat('#59616b'), 0, 0, 0, 0.42, 0.025, 0.3);
    b.box(b.mat('#2b3038'), 0, 0.02, -0.17, 0.42, 0.28, 0.02, 0, -0.25);
    b.box(b.mat('#9cc7f5', { glow: [0.25, 1.1] }), 0, 0.045, -0.155, 0.37, 0.23, 0.01, 0, -0.25);
  }, y);
}

function book(b, x, z, ry, y = 0.81) {
  b.box(b.mat('#f4f1e8'), x, y, z, 0.34, 0.035, 0.26, ry);
}

function plant(b, x, z, height, pot, y = 0) {
  const leaf = b.mat('#3f8a45', { flatShading: true });
  const leaf2 = b.mat('#5aa552', { flatShading: true });
  b.cyl(b.mat(pot), x, y, z, height * 0.17, height * 0.3);
  b.cyl(b.mat('#5d4228'), x, y + height * 0.28, z, height * 0.025, height * 0.35);
  for (let i = 0; i < 9; i += 1) {
    const angle = (i / 9) * Math.PI * 2;
    const reach = height * (i % 2 ? 0.17 : 0.24);
    b.ico(i % 2 ? leaf2 : leaf, x + Math.sin(angle) * reach, y + height * (i % 2 ? 0.82 : 0.68), z + Math.cos(angle) * reach,
      height * 0.08, height * 0.035, height * 0.3, angle, i % 2 ? -0.7 : -0.3);
  }
}

/* ---------- Ortak kabuk ---------- */

function slab(b, floorMaterial, sideColor) {
  b.box(b.mat(sideColor), 0, -0.5, 0, HALF * 2 + 0.3, 0.48, HALF * 2 + 0.3);
  b.plane(floorMaterial, 0, 0, 0, HALF * 2, HALF * 2, 0, -Math.PI / 2);
  // Gizlenen duvarların yerinde alçak süpürgelik kalır.
  const curb = b.mat(sideColor);
  [-1, 1].forEach((s) => {
    b.box(curb, 0, 0, s * (HALF + 0.07), HALF * 2 + 0.3, 0.09, 0.16);
    b.box(curb, s * (HALF + 0.07), 0, 0, 0.16, 0.09, HALF * 2 + 0.3);
  });
}

const backWall = (b, color) => b.box(b.mat(color), 0, 0, -HALF - 0.13, HALF * 2 + 0.3, WALL_H, 0.2);
const sideWall = (b, side, color) => b.box(b.mat(color), side * (HALF + 0.13), 0, 0, 0.2, WALL_H, HALF * 2 + 0.3);

/** Yan duvarda çerçeveli pencere dizisi (iç yüz). */
function windows(b, side, frame, zs, width = 2.6) {
  const x = side * HALF;
  const glass = b.mat('#b9d8ee', { roughness: 0.3, glow: [0.22, 0.04] });
  const f = b.mat(frame);
  zs.forEach((z) => {
    b.box(glass, x, 0.95, z, 0.06, 1.95, width);
    [0.95, 1.6, 2.86].forEach((y) => b.box(f, x - side * 0.03, y, z, 0.08, 0.07, width + 0.1));
    [-0.5, -0.17, 0.17, 0.5].forEach((t) => b.box(f, x - side * 0.03, 0.95, z + t * width, 0.08, 1.95, 0.07));
  });
}

/** Dikey akustik çıta panel; ry ile duvara döner. */
function slats(b, x, z, ry) {
  b.at(x, z, ry, () => {
    b.box(b.mat('#8b93a3'), 0, 0.55, 0, 1.2, 2.3, 0.05);
    for (let i = 0; i < 9; i += 1) b.box(b.mat('#c9cdd6'), -0.52 + i * 0.13, 0.55, 0.04, 0.06, 2.3, 0.06);
  });
}

/* ---------- 2. Kat (floor 3) — Derin Odak ---------- */

function deepFocus(b) {
  slab(b, b.textured(carpetTexture([8, 8])), '#0b2a4d');

  b.wall(0, -1, () => {
    backWall(b, NAVY);
    b.plane(b.textured(signTexture('navy', b.onUpdate), { glow: [0.18, 0.75] }), -1.1, 2.02, -HALF + 0.02, 3.9, 2.36);
    slats(b, -4.5, -HALF + 0.03, 0);
    slats(b, -6.6, -HALF + 0.03, 0);
  });
  b.wall(-1, 0, () => {
    sideWall(b, -1, '#e9e2d0');
    windows(b, -1, '#25405f', [-5.2, -1.7, 1.8, 5.3], 2.9);
    [-6.9, -3.45, 0.05, 3.55, 7].forEach((z) => b.box(b.mat(NAVY), -HALF + 0.12, 0, z, 0.32, WALL_H, 0.45));
  });
  b.wall(1, 0, () => {
    sideWall(b, 1, '#e9e2d0');
    [-5.4, -1.8, 1.8, 5.4].forEach((z, i) => {
      if (i % 2) slats(b, HALF - 0.02, z, -Math.PI / 2);
      else b.box(b.mat('#f7f8f6'), HALF - 0.02, 1.35, z, 0.05, 1.15, 1.9);
    });
    [-3.6, 0, 3.6].forEach((z) => b.box(b.mat(NAVY), HALF - 0.15, 0, z, 0.45, WALL_H, 0.6));
  });

  /** K2-M01…M40 sırası: sol kabinler, sağ kabinler, ortak masalar, masa başları. */
  const seats = [];
  // Krem çerçeveli, lacivert bölücülü bireysel kabinler.
  const cream = b.mat('#e6dec8');
  const panel = b.mat('#17498a');
  const zs = [-5.1, -3.3, -1.5, 0.3, 2.1, 3.9, 5.7];
  [-1, 1].forEach((side) => {
    zs.forEach((z) => {
      b.box(cream, side * 7.3, 0.73, z, 0.85, 0.07, 1.72);
      b.box(panel, side * 7.74, 0.8, z, 0.09, 0.55, 1.72);
      b.box(cream, side * 7.74, 1.35, z, 0.12, 0.06, 1.72);
      chair(b, side * 6.45, z, (side * Math.PI) / 2, '#1c4fa0', '#1c4fa0');
      book(b, side * 7.25, z - 0.1, Math.PI / 2, 0.8);
      seats.push([side * 7.25, z, 0.8, 1.75]);
    });
    [...zs.map((z) => z - 0.9), zs.at(-1) + 0.9].forEach((z) => {
      b.box(cream, side * 7.28, 0, z, 1.02, 1.42, 0.09);
      b.box(panel, side * 7.3, 0.82, z, 0.92, 0.54, 0.11);
    });
  });

  // Ortada 3 uzun açık meşe ortak masa: ince siyah ayırıcı, priz noktaları.
  const black = b.mat('#22262d');
  [-4.1, 0.1, 4.3].forEach((z, index) => {
    table(b, 0, z, 2.3, 3.5, '#e4d3b0', '#3a3f47');
    b.box(black, 0, 1.06, z, 0.05, 0.06, 3.4);
    [-1.5, 0, 1.5].forEach((dz) => b.box(black, 0, 0.81, z + dz, 0.05, 0.27, 0.05));
    [-1, 1].forEach((side) => {
      [-1.275, -0.425, 0.425, 1.275].forEach((dz, i) => {
        seats.push([side * 0.66, z + dz, 0.81, 1.6]);
        chair(b, side * 1.6, z + dz, (-side * Math.PI) / 2, '#1c4fa0', '#1c4fa0');
        b.box(black, side * 0.24, 0.81, z + dz + 0.3, 0.16, 0.012, 0.22);
        if ((index + i + (side > 0 ? 1 : 0)) % 2) laptop(b, side * 0.66, z + dz, (side * Math.PI) / 2);
        else book(b, side * 0.68, z + dz, side * 0.12 + Math.PI / 2);
      });
    });
  });
  // Orta aksın iki ucunda masa başı koltukları.
  [[-6.35, 0], [6.55, Math.PI]].forEach(([z, ry]) => {
    chair(b, 0, z, ry, '#1c4fa0', '#1c4fa0');
    seats.push([0, z + (ry ? -0.8 : 0.8), 0.81, 1.6]);
  });
  [[-7.3, -7.2], [-4, -2], [3.9, 2.2], [-4, 6.9], [7.2, 7.1]].forEach(([x, z]) => plant(b, x, z, 1.9, '#2a5d9c'));

  deskPins(b, resourceIds(3, 'masa'), seats, 3, (i) => {
    if (i < 7) return { zone: 'Pencere Kabinleri', w: 0.9, d: 1.6 };
    if (i < 14) return { zone: 'Duvar Kabinleri', w: 0.9, d: 1.6 };
    return { zone: 'Orta Uzun Masalar', w: i < 38 ? 1.05 : 1.2, d: i < 38 ? 0.8 : 1 };
  });
  return lockerWall(b);
}

/** Arka duvarın sağ köşesinde 4×15 = 60 kapak; her kapağın LED'i LOCKER_IDS sırasıyla canlıdır. */
function lockerWall(b) {
  const meshes = [];
  const originX = 2.35;
  const z = -7.55;
  b.box(b.mat('#3a4a66'), originX + 15 * 0.172, 0, z - 0.16, 15 * 0.344 + 0.14, 2.42, 0.56);
  const door = b.mat('#2b466b');
  const geometry = new BoxGeometry(0.3, 0.52, 0.06);
  const led = { full: b.basic(LIVE.full), ending: b.basic(LIVE.ending), empty: b.basic(LIVE.empty) };
  const shine = { full: b.halo(LIVE.full, 0.75), ending: b.halo(LIVE.ending, 0.9) };
  const lights = LOCKER_IDS.map((id, i) => {
    const x = originX + 0.172 + (i % 15) * 0.344;
    const y = 2.05 - Math.floor(i / 15) * 0.575;
    const mesh = new Mesh(geometry, door);
    mesh.position.set(x, y, z + 0.14);
    mesh.name = id;
    mesh.userData.lockerId = id;
    mesh.receiveShadow = true;
    b.group.add(mesh);
    meshes.push(mesh);
    b.box(b.mat('#d9dee6'), x + 0.08, y - 0.14, z + 0.19, 0.035, 0.11, 0.025);
    return {
      id,
      lamp: b.part('box', led.empty, x, y + 0.13, z + 0.185, 0.19, 0.13, 0.03),
      glow: b.part('plane', shine.full, x, y + 0.13, z + 0.215, 0.44, 0.38, 1),
    };
  });
  b.live.push(({ lockers, endingLockers }, night) => lights.forEach(({ id, lamp, glow }) => {
    const state = endingLockers.has(id) ? 'ending' : lockers.has(id) ? 'full' : 'empty';
    lamp.material = led[state];
    glow.visible = night && state !== 'empty';
    if (glow.visible) glow.material = shine[state];
  }));

  // Üst çerçeve etiketi: labelTexture tuvali uzun yazı için genişletilip yeniden çizilir.
  const sign = labelTexture('');
  const canvas = sign.image;
  canvas.width = 460;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#153e31';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 46px Manrope, system-ui, sans-serif';
  ctx.fillText('60 Akıllı Dolap', canvas.width / 2, canvas.height / 2 + 2);
  b.plane(b.textured(sign, { glow: [0.25, 0.6] }), originX + 15 * 0.172, 2.68, z + 0.14, 2.9, 0.5);
  return meshes;
}

/** Dolu masa işaretçileri: iğne başlı küre + masada hale. `seats[i]`, `ids[i]` kaynağının yeridir. */
function deskPins(b, ids, seats, floor, meta) {
  const head = b.basic(LIVE.desk);
  const stem = b.mat(METAL);
  const day = b.halo('#ee5406', 0.7, false);
  const night = b.halo('#ff9a3c', 0.95);
  const pins = ids.map((id, i) => {
    const [x, z, deskY, pinY] = seats[i];
    const { zone, w, d, resourceType = 'masa' } = meta(i);
    b.hit({ id, floor, resourceType, zone }, x, deskY + 0.12, z, w, 0.36, d);
    const parts = [
      b.part('dot', head, x, pinY, z, 0.4, 0.4, 0.4),
      b.part('cyl', stem, x, (deskY + pinY) / 2, z, 0.05, pinY - deskY, 0.05),
    ];
    const glow = b.part('plane', day, x, deskY + 0.02, z, 1.2, 1.2, 1, -Math.PI / 2);
    return { id, parts: [...parts, glow], glow };
  });
  b.live.push(({ taken }, dark) => pins.forEach(({ id, parts, glow }) => {
    parts.forEach((mesh) => { mesh.visible = taken.has(id); });
    glow.material = dark ? night : day;
  }));
}

/* ---------- 1. Kat (floor 2) — Üretim & Sınav ---------- */

function production(b) {
  slab(b, b.textured(tileTexture([10, 10])), '#14443a');
  const stripe = b.mat(GREEN);
  [-2.3, 2.3].forEach((x) => b.box(stripe, x, 0.004, 1.95, 0.22, 0.012, 11.9));

  const boardWords = [['FAIL', 'FORWARD'], [], ['BRAINSTORM', 'NOW'], []];
  const roomIds = resourceIds(2, 'grup_odasi');
  b.wall(0, -1, () => {
    backWall(b, '#e8e0cc');
    roomIds.forEach((_, i) => {
      b.plane(b.textured(whiteboardTexture(41 + i, boardWords[i]), { glow: [0, 0.22] }), -6 + i * 4, 1.62, -HALF + 0.02, 3, 1.5);
    });
  });
  b.wall(-1, 0, () => {
    sideWall(b, -1, '#e8e0cc');
    b.box(b.mat(GREEN), -HALF, 0, 1.2, 0.08, WALL_H, 4.6);
    b.plane(b.textured(signTexture('green', b.onUpdate), { glow: [0.18, 0.7] }), -HALF + 0.06, 1.9, 1.2, 4, 2.42, Math.PI / 2);
    windows(b, -1, '#4a525c', [5.6], 2.6);
  });
  b.wall(1, 0, () => {
    sideWall(b, 1, '#e8e0cc');
    windows(b, 1, '#4a525c', [-2, 1.6, 5.2], 2.6);
  });

  // 4 cam grup odası: yeşil kolonlar, cam cephe, toplantı masası.
  const glass = b.mat('#bfe0e4', { transparent: true, opacity: 0.2, roughness: 0.15, depthWrite: false });
  const frame = b.mat('#8d949b', { roughness: 0.5 });
  const front = -4.3;
  [-7.9, -4, 0, 4, 7.9].forEach((x) => {
    b.box(b.mat(GREEN), x, 0, front, 0.3, 2.95, 0.32);
    if (Math.abs(x) < 7) {
      b.box(glass, x, 0, (front - HALF) / 2, 0.04, 2.55, HALF + front - 0.3);
      b.box(frame, x, 2.55, (front - HALF) / 2, 0.08, 0.07, HALF + front);
    }
  });
  const status = { free: b.basic(LIVE.full), busy: b.basic(LIVE.ending) };
  const shine = { free: b.halo(LIVE.full, 0.7), busy: b.halo(LIVE.ending, 0.95) };
  const rug = b.basic(LIVE.ending, { transparent: true, opacity: 0.24, depthWrite: false });
  const rooms = roomIds.map((id, i) => {
    const x = -6 + i * 4;
    return {
      id,
      lamp: b.part('dot', status.free, x + 0.85, 2.82, front + 0.1, 0.32, 0.32, 0.32),
      glow: b.part('plane', shine.free, x + 0.85, 2.82, front + 0.2, 0.95, 0.95, 1),
      rug: b.part('plane', rug, x, 0.025, (front - HALF) / 2, 3.6, HALF + front - 0.2, 1, -Math.PI / 2),
    };
  });
  b.live.push(({ taken }, night) => rooms.forEach((room) => {
    const state = taken.has(room.id) ? 'busy' : 'free';
    room.lamp.material = status[state];
    room.glow.material = shine[state];
    room.glow.visible = night;
    room.rug.visible = state === 'busy';
  }));
  roomIds.forEach((id, i) => {
    const x = -6 + i * 4;
    b.box(glass, x - 0.55, 0, front, 2.55, 2.55, 0.04);
    b.box(glass, x + 1.3, 0, front, 1.0, 2.55, 0.04);
    b.box(frame, x, 2.55, front, 3.75, 0.09, 0.09);
    [-1.82, 0.74, 0.8, 1.82].forEach((dx) => b.box(frame, x + dx, 0, front, 0.05, 2.55, 0.07));
    b.box(frame, x + 0.9, 0.95, front + 0.05, 0.05, 0.55, 0.04);
    b.hit({ id, floor: 2, resourceType: 'grup_odasi', zone: 'Grup Odası' }, x, 0.6, (front - HALF) / 2, 3.4, 1.2, HALF + front - 0.3);
    b.plane(b.textured(labelTexture(id), { glow: [0.25, 0.6] }), x, 2.82, front + 0.06, 1.15, 0.36);
    table(b, x, -6.05, 2.2, 1.1, '#e3cfa6', '#8d949b');
    [-0.6, 0.6].forEach((dx) => {
      chair(b, x + dx, -6.9, 0, GREEN, '#8d949b');
      chair(b, x + dx, -5.2, Math.PI, GREEN, '#8d949b');
    });
    book(b, x - 0.4, -6.05, 0.2);
    laptop(b, x + 0.5, -6, 0);
  });

  // 4'lü sınav masaları: yeşil ve bej çapraz akustik bölücüler.
  const beige = b.mat('#c3b59a');
  const green = b.mat('#1f6a54');
  const pods = [[-5, -1.8], [0, -1.8], [5, -1.8], [-5, 1.9], [0, 1.9], [-5, 5.6], [0, 5.6], [5.2, 5.6]];
  const seats = []; // K1-DNM01…30
  pods.forEach(([x, z], index) => {
    table(b, x, z, 2.7, 1.55, '#e8d5ae', '#9aa0a6');
    b.box(green, x, 0.81, z, 2.6, 0.46, 0.07);
    b.box(beige, x, 0.812, z, 0.07, 0.42, 1.5);
    [-0.68, 0.68].forEach((dx, i) => {
      seats.push([x + dx, z - 0.45, 0.81, 1.65], [x + dx, z + 0.45, 0.81, 1.65]);
      chair(b, x + dx, z - 1.12, 0, GREEN, '#9aa0a6');
      chair(b, x + dx, z + 1.12, Math.PI, GREEN, '#9aa0a6');
      if ((index + i) % 2) {
        laptop(b, x + dx, z + 0.45, 0);
        book(b, x + dx, z - 0.45, 0.15);
      } else {
        book(b, x + dx, z + 0.45, -0.1);
        laptop(b, x + dx, z - 0.45, Math.PI);
      }
    });
  });

  // Bej kare kolon: yeşil şerit, noktalar ve logo.
  const cx = 4.9;
  const cz = 1.9;
  b.box(b.mat('#eee5d0'), cx, 0, cz, 1.45, 3.5, 1.45);
  b.box(b.mat(GREEN), cx + 0.55, 1.6, cz + 0.735, 0.12, 1.9, 0.02);
  for (let i = 0; i < 9; i += 1) b.box(b.mat(GREEN), cx + 0.32, 1.95 + i * 0.17, cz + 0.735, 0.06, 0.06, 0.02);
  const logo = b.textured(signTexture('light', b.onUpdate), { glow: [0, 0.3] });
  b.plane(logo, cx - 0.08, 1.3, cz + 0.735, 1.42, 0.86);
  b.plane(logo, cx - 0.735, 1.3, cz, 1.42, 0.86, -Math.PI / 2);
  b.plane(logo, cx + 0.735, 1.3, cz, 1.42, 0.86, Math.PI / 2);

  [[-7.2, -3.3], [7.2, -3.3], [-7.2, 7.1], [7.2, 7.1], [7.1, 1.9]].forEach(([x, z]) => plant(b, x, z, 2.2, '#2f353c'));
  deskPins(b, resourceIds(2, 'deneme'), seats, 2, () => ({ zone: 'Deneme Salonu', w: 1.3, d: 0.75, resourceType: 'deneme' }));
  return [];
}

/* ---------- Zemin Kat (floor 1) — Kafe & Bahçe ---------- */

const WOOD = '#c98a45';
const LEATHER = '#a8592a';
const METAL = '#2a2d31';

function espressoBar(b) {
  const top = b.mat('#3a3b3f', { roughness: 0.55 });
  const chrome = b.mat('#c7ccd2', { roughness: 0.35, metalness: 0.5 });
  b.box(b.mat('#8a5a33'), -6.05, 0, -0.4, 0.95, 1.05, 6.6);
  for (let i = 0; i < 16; i += 1) b.box(b.mat('#754a29'), -5.56, 0.05, -3.55 + i * 0.42, 0.03, 0.95, 0.08);
  b.box(top, -6.05, 1.05, -0.4, 1.12, 0.09, 6.75);
  // Espresso makinesi ve fincan dizisi.
  b.box(b.mat(METAL), -6.1, 1.14, 1.55, 0.72, 0.42, 1.25);
  b.box(chrome, -6.1, 1.56, 1.55, 0.74, 0.07, 1.27);
  [1.2, 1.55, 1.9].forEach((z) => b.cyl(chrome, -5.69, 1.2, z, 0.05, 0.16));
  for (let i = 0; i < 15; i += 1) b.cyl(b.mat('#fbf8f1'), -6.3 + (i % 3) * 0.2, 1.63, 1.12 + Math.floor(i / 3) * 0.22, 0.075, 0.1);
  for (let i = 0; i < 6; i += 1) b.cyl(b.mat(i % 2 ? '#6b4327' : '#e0a53a'), -6.05, 1.14, 2.25 + i * 0.1, 0.045, 0.2);
  // Kasa.
  b.box(b.mat(METAL), -6.05, 1.14, 0.1, 0.45, 0.08, 0.5);
  b.box(b.mat(METAL), -6.2, 1.2, 0.1, 0.07, 0.36, 0.5, 0, 0, 0.25);
  b.box(b.mat('#9cc7f5', { glow: [0.3, 1] }), -6.235, 1.23, 0.1, 0.02, 0.28, 0.42, 0, 0, 0.25);
  // Işıklı pasta / kruvasan vitrini.
  b.box(b.mat('#ffd9a0', { glow: [0.35, 1.6] }), -6.05, 1.14, -2.2, 0.85, 0.05, 1.8);
  b.box(b.mat('#ffd9a0', { glow: [0.35, 1.6] }), -6.05, 1.55, -2.2, 0.8, 0.03, 1.75);
  const croissant = b.mat('#d98a2b', { flatShading: true });
  for (let i = 0; i < 18; i += 1) {
    b.ico(croissant, -6.25 + (i % 3) * 0.22, (i < 9 ? 1.27 : 1.66), -2.85 + Math.floor((i % 9) / 3) * 0.62 + (i % 3) * 0.05, 0.11, 0.075, 0.17, i);
  }
  b.box(b.mat('#fff1cf', { transparent: true, opacity: 0.22, roughness: 0.15, depthWrite: false }), -6.05, 1.14, -2.2, 0.92, 0.82, 1.88);
  [[-6.51, -3.14], [-5.59, -3.14], [-6.51, -1.26], [-5.59, -1.26]].forEach(([x, z]) => b.box(b.mat(METAL), x, 1.14, z, 0.05, 0.84, 0.05));
  b.box(b.mat(METAL), -6.05, 1.96, -2.2, 0.98, 0.05, 1.94);
}

function cafeInterior(b) {
  espressoBar(b);

  // Arka köşede ahşap kitaplık ve üstünde bitki.
  b.box(b.mat('#5a3a21'), -6.55, 0, -7.6, 2.5, 2.55, 0.6);
  b.plane(b.textured(bookshelfTexture(), { glow: [0.05, 0.3] }), -6.55, 1.29, -7.29, 2.34, 2.42);
  plant(b, -7.3, -7.6, 0.8, '#b5602f', 2.55);
  plant(b, -5.8, -7.6, 0.65, '#b5602f', 2.55);

  // Arka duvar boyunca kahverengi deri bank + 2 meşe kafe masası.
  const leather = b.mat(LEATHER, { roughness: 0.84 });
  b.box(b.mat('#5a3620'), 1.1, 0, -7.45, 10.2, 0.28, 0.85);
  for (let i = 0; i < 7; i += 1) {
    b.box(leather, -3.28 + i * 1.46, 0.28, -7.43, 1.42, 0.22, 0.88);
    b.box(leather, -3.28 + i * 1.46, 0.5, -7.76, 1.42, 0.68, 0.24);
  }
  [-1.6, 3.8].forEach((x) => {
    table(b, x, -6.3, 2.2, 1.05, WOOD, METAL);
    [-0.55, 0.55].forEach((dx) => chair(b, x + dx, -5.45, Math.PI, LEATHER, METAL));
    laptop(b, x - 0.35, -6.45, Math.PI);
    b.cyl(b.mat('#fbf8f1'), x + 0.5, 0.81, -6.15, 0.08, 0.13);
  });
  [-4.6, 6.9].forEach((x) => plant(b, x, -7.35, 1.7, '#b5602f'));

  // Orta aksta 3 büyük meşe ortak masa.
  [-2.9, 0.75, 4.4].forEach((z, index) => {
    table(b, -0.5, z, 2.1, 3, WOOD, METAL);
    b.box(b.mat('#a86f33'), -0.5, 0.812, z, 0.05, 0.004, 2.96);
    plant(b, -0.5, z + (index === 1 ? 0 : 0.9), 0.55, '#b5602f', 0.81);
    [-1, 1].forEach((side) => {
      [-0.75, 0.75].forEach((dz, i) => {
        chair(b, -0.5 + side * 1.42, z + dz, (-side * Math.PI) / 2, LEATHER, METAL);
        if ((index + i + (side > 0 ? 1 : 0)) % 3 !== 0) laptop(b, -0.5 + side * 0.6, z + dz, (side * Math.PI) / 2);
      });
    });
  });

  // Sağ cephede yüksek ahşap bar ve tabureler.
  b.box(b.mat(WOOD), 7.3, 1.04, -3.1, 0.7, 0.08, 5.2);
  [-5.5, -0.7].forEach((z) => b.box(b.mat(METAL), 7.3, 0, z, 0.5, 1.04, 0.07));
  [-4.8, -3.4, -2, -0.6 - 0.4].forEach((z) => {
    b.cyl(b.mat(LEATHER), 6.55, 0.72, z, 0.27, 0.09);
    b.cyl(b.mat(METAL), 6.55, 0, z, 0.05, 0.72);
    b.cyl(b.mat(METAL), 6.55, 0, z, 0.24, 0.04);
    laptop(b, 7.3, z, Math.PI / 2, 1.12);
  });
  plant(b, 7.3, 0.2, 1.1, '#b5602f');

  // Ön sağda hardal ve kiremit lounge berjerler + yuvarlak koyu sehpa.
  [['#d99a2b', 5.6, 2.1, -0.25], ['#d99a2b', 6.1, 4.8, Math.PI + 0.45], ['#c4582f', 3.9, 5.5, 2.35]].forEach(([color, x, z, ry]) => {
    b.at(x, z, ry, () => {
      const fabric = b.mat(color);
      b.box(fabric, 0, 0.2, 0, 1.05, 0.34, 0.95);
      b.box(fabric, 0, 0.54, -0.39, 1.05, 0.62, 0.22, 0, -0.1);
      [-0.45, 0.45].forEach((dx) => b.box(fabric, dx, 0.54, 0.05, 0.17, 0.28, 0.82));
      [[-0.4, -0.35], [0.4, -0.35], [-0.4, 0.35], [0.4, 0.35]].forEach(([lx, lz]) => b.box(b.mat('#6b4327'), lx, 0, lz, 0.07, 0.2, 0.07));
    });
  });
  b.cyl(b.mat('#33363c'), 5.5, 0.56, 3.55, 0.62, 0.07);
  b.cyl(b.mat(METAL), 5.5, 0, 3.55, 0.08, 0.56);
  b.cyl(b.mat(METAL), 5.5, 0, 3.55, 0.36, 0.04);
  plant(b, 5.5, 3.55, 0.4, '#b5602f', 0.63);
}

/** Cam kapılı bahçe cephesi: alçak tuğla köşeler, siyah doğramalı cam ve açık iki kanat. */
function facade(b) {
  const metal = b.mat('#1f2226');
  const glass = b.mat('#bfe0e4', { transparent: true, opacity: 0.16, roughness: 0.15, depthWrite: false });
  [-1, 1].forEach((side) => {
    b.box(b.mat('#a85138'), side * 7.35, 0, 8.05, 1.3, 1.35, 0.35);
    [0.35, 0.7, 1.05].forEach((y) => b.box(b.mat('#d9c4ae'), side * 7.35, y, 8.05, 1.32, 0.03, 0.37));
    b.box(glass, side * 4.35, 0.12, 8.02, 4.6, 1.5, 0.04);
    [0.1, 0.9, 1.62].forEach((y) => b.box(metal, side * 4.35, y, 8.02, 4.7, 0.07, 0.08));
    for (let i = 0; i <= 4; i += 1) b.box(metal, side * (2.05 + i * 1.15), 0.1, 8.02, 0.07, 1.59, 0.08);
    // Bahçeye açılan kapı kanadı.
    b.at(side * 1.95, 8.05, side * 0.3, () => {
      b.box(glass, 0, 0.1, 0.8, 0.04, 1.75, 1.5);
      [0.1, 0.95, 1.82].forEach((y) => b.box(metal, 0, y, 0.8, 0.09, 0.08, 1.58));
      [0.04, 0.8, 1.56].forEach((z) => b.box(metal, 0, 0.1, z, 0.09, 1.8, 0.07));
    });
  });
}

const GARDEN_TABLES = [[-4.6, 10.4], [-3, 13.5], [5.2, 10.3], [5.1, 13.6]];

function garden(b) {
  const GZ = 15.6;
  const deck = b.textured(deckTexture([3, 1.6]));
  b.box(b.mat('#54331f'), 0, -0.5, (8.15 + GZ) / 2, 16.3, 0.46, GZ - 8.15);
  b.plane(deck, 0, -0.035, (8.15 + GZ) / 2, 16.2, GZ - 8.15, 0, -Math.PI / 2);
  b.box(b.mat('#9a6a45'), 0, -0.035, 8.45, 3.8, 0.1, 0.6);

  const random = seeded(77);
  const pebble = b.mat('#ece7db', { flatShading: true });
  const soil = b.mat('#3b2b1e');
  const greens = ['#2f6b35', '#43843e', '#569a48'].map((c) => b.mat(c, { flatShading: true }));
  const bloom = b.mat('#f7f5ec', { flatShading: true });
  const bush = (x, z, r, y = 0) => b.ico(greens[Math.floor(random() * 3)], x, y + r * 0.7, z, r, r * 0.85, r, random() * 3);
  const flower = (x, z, y) => b.ico(bloom, x, y, z, 0.15, 0.12, 0.15, random() * 3);

  // Beyaz çakıl çerçeveli ortanca adası.
  const ix = 1.9;
  const iz = 11.9;
  b.box(soil, ix, -0.03, iz, 2.5, 0.1, 2.9);
  for (let i = 0; i < 40; i += 1) {
    const t = i / 40;
    [[ix - 1.4, iz - 1.6 + t * 3.2], [ix + 1.4, iz - 1.6 + t * 3.2], [ix - 1.4 + t * 2.8, iz - 1.6], [ix - 1.4 + t * 2.8, iz + 1.6]]
      .forEach(([x, z]) => b.ico(pebble, x + random() * 0.1, 0.03, z + random() * 0.1, 0.09 + random() * 0.05, 0.06, 0.1));
  }
  for (let i = 0; i < 16; i += 1) {
    const x = ix - 0.85 + random() * 1.7;
    const z = iz - 1.05 + random() * 2.1;
    bush(x, z, 0.3 + random() * 0.2);
    if (i % 2) for (let k = 0; k < 3; k += 1) flower(x + random() * 0.4 - 0.2, z + random() * 0.4 - 0.2, 0.55 + random() * 0.15);
  }

  // Kenar çalı bordürleri.
  const border = (x, z) => {
    bush(x, z, 0.34 + random() * 0.22);
    if (random() > 0.72) flower(x, z, 0.62);
    b.ico(pebble, x + (Math.abs(x) > 7 ? -Math.sign(x) * 0.55 : 0), 0.02, z - (z > 15 ? 0.55 : 0), 0.12, 0.05, 0.12);
  };
  for (let z = 8.9; z < GZ - 0.3; z += 0.55) [-7.7, 7.7].forEach((x) => border(x, z));
  for (let x = -7.1; x < 7.2; x += 0.55) border(x, GZ - 0.35);

  // Low-poly ağaçlar.
  [[-7.2, 9.6], [7.2, 9.4], [-7.1, 15], [7.1, 15], [0.2, 15.1]].forEach(([x, z], i) => {
    const h = i === 4 ? 1.1 : 1.7;
    b.cyl(b.mat('#6b4a2f'), x, 0, z, 0.13, h);
    b.ico(greens[0], x, h + 0.35, z, 0.75, 0.66, 0.75, i);
    b.ico(greens[1], x + 0.42, h + 0.75, z - 0.15, 0.5, 0.46, 0.5, i * 2);
    b.ico(greens[2], x - 0.36, h + 0.85, z + 0.2, 0.46, 0.42, 0.46, i * 3);
  });

  // 4 ahşap bahçe masası + koyu metal sandalyeler.
  GARDEN_TABLES.forEach(([x, z], i) => {
    table(b, x, z, 1.25, 1.25, '#a9693a', METAL);
    chair(b, x - 1, z, Math.PI / 2, METAL, METAL);
    chair(b, x + 1, z, -Math.PI / 2, METAL, METAL);
    chair(b, x, i % 2 ? z + 1 : z - 1, i % 2 ? Math.PI : 0, METAL, METAL);
    if (i % 2) laptop(b, x, z + 0.2, 0);
    else book(b, x, z, 0.3);
  });

  // Köşe fenerleri ve direkten direğe çapraz Edison dizi ışıkları.
  const post = b.mat('#15171a');
  const lamp = b.mat('#ffc56b', { glow: [0.7, 3.2] });
  const posts = [[-6.5, 9.2], [6.5, 9.2], [-6.5, 14.6], [6.5, 14.6]];
  posts.forEach(([x, z]) => {
    b.cyl(post, x, 0, z, 0.07, 2.7);
    b.cyl(post, x, 0, z, 0.2, 0.12);
    b.box(lamp, x, 2.7, z, 0.24, 0.32, 0.24);
    b.box(post, x, 3.02, z, 0.38, 0.08, 0.38);
    b.box(post, x, 2.66, z, 0.3, 0.05, 0.3);
  });
  [[posts[0], posts[3]], [posts[2], posts[1]]].forEach(([from, to]) => {
    const point = (t) => [from[0] + (to[0] - from[0]) * t, 2.68 - Math.sin(Math.PI * t) * 0.45, from[1] + (to[1] - from[1]) * t];
    for (let i = 0; i < 16; i += 1) {
      b.rod(post, point(i / 16), point((i + 1) / 16), 0.014);
      if (i) {
        const [x, y, z] = point(i / 16);
        b.ico(lamp, x, y - 0.11, z, 0.11);
      }
    }
  });
}

function cafe(b) {
  slab(b, b.textured(concreteTexture([2, 2])), '#b9500f');

  b.wall(0, -1, () => {
    backWall(b, '#2f3640');
    b.plane(b.textured(signTexture('anthracite', b.onUpdate), { glow: [0.35, 1.1] }), 0.4, 2.17, -HALF + 0.02, 3.6, 2.18);
  });
  b.wall(-1, 0, () => {
    sideWall(b, -1, '#d9660f');
    // Duvardan kollu iki sıcak sarkıt ampul.
    const bulb = b.mat('#ffc56b', { glow: [0.8, 2.6] });
    [-1, 1.1].forEach((z) => {
      b.box(b.mat(METAL), -7.05, 2.95, z, 1.9, 0.05, 0.05);
      b.box(b.mat(METAL), -6.12, 2.32, z, 0.02, 0.63, 0.02);
      b.cyl(b.mat(METAL), -6.12, 2.28, z, 0.24, 0.13);
      b.ico(bulb, -6.12, 2.18, z, 0.17);
    });
  });
  b.wall(1, 0, () => {
    sideWall(b, 1, '#e8dfca');
    windows(b, 1, '#1f2226', [-4.8, -1.7, 1.4, 4.5], 2.7);
  });

  cafeInterior(b);
  facade(b);
  garden(b);
  // ZK-M01…M12: bank masaları, ortak masaların iki yarısı, bahçe masaları.
  deskPins(b, resourceIds(1, 'masa'), [
    ...[-1.6, 3.8].map((x) => [x, -6.3, 0.81, 1.75]),
    ...[-2.9, 0.75, 4.4].flatMap((z) => [-0.75, 0.75].map((dz) => [-0.5, z + dz, 0.81, 1.75])),
    ...GARDEN_TABLES.map(([x, z]) => [x, z, 0.81, 1.75]),
  ], 1, (i) => {
    if (i < 2) return { zone: 'Deri Bank', w: 2, d: 0.95 };
    if (i < 8) return { zone: 'Ortak Meşe Masalar', w: 1.9, d: 1.4 };
    return { zone: 'Ahşap Bahçe', w: 1.2, d: 1.2 };
  });
  return [];
}

/* ---------- Dışa açılan ---------- */

const PLANS = {
  3: { build: deepFocus, bounds: [[-8.3, -0.5, -8.3], [8.3, 3.2, 8.3]], lamps: [[-2.5, 2.8, -2], [2.5, 2.8, 3]] },
  2: { build: production, bounds: [[-8.3, -0.5, -8.3], [8.3, 3.2, 8.3]], lamps: [[-3, 2.8, -3], [3, 2.8, 3]] },
  1: { build: cafe, bounds: [[-8.3, -0.5, -8.3], [8.3, 3.2, 15.8]], lamps: [[-4.5, 2.4, 0], [0, 2.6, 11.8]] },
};

export function createShapes() {
  return {
    box: new BoxGeometry(1, 1, 1),
    cyl: new CylinderGeometry(0.5, 0.5, 1, 14),
    ico: new IcosahedronGeometry(1, 0),
    plane: new PlaneGeometry(1, 1),
    dot: new SphereGeometry(0.5, 16, 12),
  };
}

export function buildFloor(no, shapes, onUpdate) {
  const plan = PLANS[no];
  const b = createBuilder(shapes, onUpdate);
  const lockerMeshes = plan.build(b);
  b.flush();
  b.group.userData.lockerMeshes = lockerMeshes;
  return {
    no,
    group: b.group,
    walls: b.walls,
    hits: b.hits,
    glows: b.glows,
    materials: b.materials(),
    textures: b.textures,
    lockerMeshes,
    update: (live, night) => b.live.forEach((apply) => apply(live, night)),
    lamps: plan.lamps,
    bounds: new Box3(new Vector3(...plan.bounds[0]), new Vector3(...plan.bounds[1])),
  };
}
