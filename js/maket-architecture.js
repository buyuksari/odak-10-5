import * as T from './maket-three.js';

const geometries = {
  box: new T.BoxGeometry(1, 1, 1),
  round: new T.CylinderGeometry(.5, .5, 1, 16),
  leaf: new T.IcosahedronGeometry(.5, 2),
};
const white = { stone: 0xf8f7f4, edge: 0xdddcd8, wood: 0xf6f5f1, fabric: 0xecebe8, glass: 0xf5f5f1, plants: 0xe9e8e3 };
const hoverColors = { zemin: 0xee5406, bir: 0x1f5a48, iki: 0x0f3d6e, bahce: 0x1f5a48 };
const colors = {
  zemin: { wood: 0xa8774d, fabric: 0xc27951, edge: 0x394759, glass: 0xc7d8d7, plants: 0x52714a },
  bir: { wood: 0xbd9c70, fabric: 0x1f5a48, edge: 0x334954, glass: 0xcadbd7, plants: 0x52714a },
  iki: { wood: 0xd9c5a3, fabric: 0x0f3d6e, edge: 0x4e6174, glass: 0xc9d8df, plants: 0x52714a },
  bahce: { stone: 0xd5c4aa, wood: 0xa77950, fabric: 0x708375, edge: 0x344d42, plants: 0x53734b },
};

function builder() {
  const batches = new Map();
  return {
    put(x, y, z, w, h, d, material = 'stone', kind = 'box', angle = 0) {
      const key = material + ':' + kind;
      if (!batches.has(key)) batches.set(key, { material, kind, transforms: [] });
      batches.get(key).transforms.push([x, y, z, w, h, d, angle]);
    },
    build() {
      const group = new T.Group();
      const pose = new T.Object3D();
      for (const { material, kind, transforms } of batches.values()) {
        const surface = new T.MeshStandardMaterial({ color: white[material], roughness: .88,
          transparent: material === 'glass', opacity: material === 'glass' ? .19 : 1, depthWrite: material !== 'glass' });
        const mesh = new T.InstancedMesh(geometries[kind], surface, transforms.length);
        transforms.forEach(([x, y, z, w, h, d, angle], i) => {
          pose.position.set(x, y, z);
          pose.scale.set(w, h, d);
          pose.rotation.y = angle;
          pose.updateMatrix();
          mesh.setMatrixAt(i, pose.matrix);
        });
        mesh.userData.material = material;
        mesh.castShadow = material !== 'glass';
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      return group;
    },
  };
}

function chair(b, x, z, face = 0, scale = 1) {
  const at = (px, py, pz, w, h, d, material) => {
    const sin = Math.sin(face), cos = Math.cos(face);
    b.put(x + (px * cos + pz * sin) * scale, py * scale, z + (pz * cos - px * sin) * scale,
      w * scale, h * scale, d * scale, material, 'box', face);
  };
  at(0, .48, 0, .52, .105, .49, 'fabric');
  at(0, .73, -.207, .52, .42, .085, 'fabric');
  for (const px of [-.19, .19]) for (const pz of [-.17, .17]) at(px, .23, pz, .043, .46, .043, 'edge');
}

function table(b, x, z, w, d, count = 6) {
  b.put(x, .83, z, w, .12, d, 'wood');
  for (const px of [-1, 1]) for (const pz of [-1, 1])
    b.put(x + px * w * .39, .39, z + pz * d * .36, .095, .78, .095, 'edge');
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / 2) - (Math.ceil(count / 2) - 1) / 2;
    const side = i % 2 ? 1 : -1;
    chair(b, x + row * (w / Math.ceil(count / 2)), z + side * (d / 2 + .45), side > 0 ? Math.PI : 0);
  }
}

function plant(b, x, z, scale, angle = 0) {
  b.put(x, .21 * scale, z, .6 * scale, .42 * scale, .6 * scale, 'edge', 'round');
  b.put(x, .85 * scale, z, .09 * scale, 1.46 * scale, .09 * scale, 'wood', 'round');
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + angle;
    const y = 1.12 + (i % 3) * .22;
    b.put(x + Math.cos(a) * .25 * scale, y * scale, z + Math.sin(a) * .25 * scale,
      .74 * scale, .66 * scale, .72 * scale, 'plants', 'leaf', a);
  }
}

function floor(key, index) {
  const body = builder(), facade = builder(), interior = builder();
  const group = new T.Group();
  group.userData.area = key;
  group.position.y = index * 3.22;
  body.put(0, -.14, 0, 18.8, .30, 12.4);
  body.put(0, -.31, 0, 18.5, .08, 12.2, 'edge');
  // Deep asymmetric portal over the glass facade, echoing the reference.
  facade.put(-9.05, 1.49, 6.04, .68, 3.04, .63);
  facade.put(8.98, 1.49, 6.05, .76, 3.04, .72, 'edge');
  facade.put(0, 3.02, 6.01, 18.6, .30, .66);
  for (let i = 0; i < 10; i++) {
    const x = -8.72 + i * 1.94;
    facade.put(x, 1.43, 5.94, .073, 2.87, .16, 'edge');
    if (i < 9) facade.put(x + .97, 1.44, 5.925, 1.87, 2.82, .029, 'glass');
  }
  facade.put(.04, 1.08, 5.99, 17.7, .065, .13, 'edge');
  for (const side of [-1, 1]) {
    const x = side * 9.06;
    for (let i = 0; i < 7; i++) {
      const z = -5.86 + i * 1.95;
      facade.put(x, 1.43, z, .14, 2.87, .076, 'edge');
      if (i < 6) facade.put(x, 1.43, z + .975, .028, 2.82, 1.87, 'glass');
    }
    facade.put(x, 1.12, 0, .13, .063, 11.8, 'edge');
  }
  facade.put(0, 1.46, -5.93, 18.3, 2.92, .20);
  for (let i = 0; i < 9; i++) facade.put(i * 2 - 8, 1.48, -6.05, .03, 2.90, .018, 'edge');
  if (index === 0) {
    facade.put(-5.4, 2.38, 6.15, 3.6, .24, .68, 'edge');
    for (const x of [-6.8, -4]) facade.put(x, 1.05, 6.02, .13, 2.1, .15, 'edge');
    facade.put(-5.4, .21, 6.48, 3.8, .18, .68);
    facade.put(-5.4, .09, 6.85, 4.3, .10, .65);
    for (const z of [-2.75, 1.75]) for (const x of [-5.4, -.55, 4.6]) table(interior, x, z, 2.78, 1.18, x === -.55 ? 6 : 4);
    // Two wall-side cafe stools bring the cafe layout to exactly 30 seats.
    chair(interior, -7.3, 4.3, -Math.PI / 2);
    chair(interior, -5.95, 4.3, -Math.PI / 2);
    interior.put(3.45, .53, -4.85, 9.6, 1.06, .84, 'wood');
    interior.put(3.45, 1.11, -4.85, 9.7, .13, .98);
    for (let i = 0; i < 24; i++) interior.put(-1.19 + i * .4, .54, -4.407, .048, 1.01, .035, 'edge');
    interior.put(5.3, 1.43, -4.85, 1.32, .58, .60, 'edge');
    interior.put(7.15, 1.41, -4.85, 1.62, .50, .69, 'glass');
    for (const x of [4.38, 6.25]) interior.put(x, 1.46, -4.85, .19, .61, .19, 'edge', 'round');
  } else if (index === 1) {
    for (let i = 0; i < 3; i++) {
      const x = -6 + i * 6;
      interior.put(x, 1.02, -5.55, 5.7, 2.04, .13);
      interior.put(x - 2.82, .82, -3.70, .11, 1.64, 3.66, 'glass');
      interior.put(x, .20, -1.85, 5.69, .39, .08, 'edge');
      interior.put(x, 1.57, -5.45, 2.0, .93, .06);
      interior.put(x, 1.85, -3.8, .42, .16, .34, 'edge');
      table(interior, x, -3.63, 2.65, .9);
    }
    for (let i = 0; i < 5; i++) table(interior, -6.3 + (i % 3) * 5.7, 0.05 + Math.floor(i / 3) * 3.52, 2.93, 1.08);
  } else {
    for (let row = 0; row < 5; row++) {
      const z = -4.1 + row * 1.95;
      for (let col = 0; col < 11; col++) {
        const x = -7.95 + col * 1.55 + (col > 4 ? .82 : 0);
        interior.put(x, .80, z, 1.06, .09, .63, 'wood');
        for (const side of [-1, 1]) interior.put(x + .46 * side, .40, z, .055, .77, .57, 'edge');
        interior.put(x, 1.08, z - .29, 1.08, .49, .065, 'fabric');
        chair(interior, x, z + .61, Math.PI, .84);
      }
    }
    for (let i = 0; i < 11; i++) interior.put(-7.6 + i * 1.45, .80, -5.55, 1.40, 1.60, .29, 'edge');
  }
  for (const [i, [x,z]] of [[-8.25,-4.9], [8.2,4.9], [-8.3,4.75]].entries()) plant(interior, x, z, .65, i);
  if (index === 2) {
    facade.put(0, 3.29, 0, 19.25, .45, 12.83);
    facade.put(0, 3.47, 0, 18.63, .12, 12.28, 'edge');
    for (let i = 0; i < 9; i++) facade.put(-8.8 + i * 2.15, 3.30, 6.429, .028, .39, .018, 'edge');
    facade.put(3.15, 2.71, 6.23, 11.15, .80, .56, 'edge');
    const sign = document.createElement('canvas');
    sign.width = 768; sign.height = 100;
    const pen = sign.getContext('2d');
    pen.fillStyle = '#faf9f4';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.font = '600 72px Fraunces, Georgia, serif';
    pen.fillText('Odak 10,5', 384, 52);
    const texture = new T.CanvasTexture(sign);
    texture.colorSpace = T.SRGBColorSpace;
    const lettering = new T.Mesh(new T.PlaneGeometry(7.2, .72), new T.MeshStandardMaterial({
      map: texture, transparent: true, depthWrite: false, roughness: 1,
    }));
    lettering.position.set(3.15, 2.71, 6.52);
    group.userData.lettering = lettering;
  }
  const shell = facade.build();
  if (group.userData.lettering) shell.add(group.userData.lettering);
  group.add(body.build(), interior.build(), shell);
  return { group, shell, base: index * 3.22 };
}

export function architecture() {
  const plot = builder();
  plot.put(3, -.54, 1.2, 27, .56, 17.2);
  plot.put(3, -.85, 1.2, 26.6, .10, 16.8, 'edge');
  for (let i = 0; i < 24; i++) plot.put(-10.1 + i * 1.13, -.245, 7.87, 1.085, .048, 2.75, 'edge');
  const garden = builder();
  garden.put(12.6, -.17, .05, 6.2, .24, 12.25, 'stone');
  for (let i = 0; i < 33; i++) garden.put(11.64, -.015, -5.59 + i * .346, 3.75, .045, .312, 'wood');
  garden.put(15.0, .18, -.5, 1.2, .42, 11.4, 'stone');
  garden.put(12.46, .22, -5.75, 5.3, .48, .77, 'stone');
  for (let i = 0; i < 9; i++) {
    const z = -5 + i * 1.21;
    garden.put(15, .53, z, .86, .56, 1.34, 'plants', 'leaf', i);
  }
  for (const [i,z] of [-4.85,-.6,4.9].entries()) plant(garden, 14.9, z, 1.39 + .12 * i, i);
  for (const [i,z] of [-3.6,-.18,3.32].entries()) table(garden, 11.95, z, 2.61, .92, 5);
  const yard = garden.build();
  yard.userData.area = 'bahce';
  return { plot: plot.build(), zones: {
    zemin: floor('zemin', 0), bir: floor('bir', 1), iki: floor('iki', 2), bahce: { group: yard, base: 0 },
  } };
}

export function finish(zone, key, selected, hover, vivid = false) {
  const active = key === selected;
  const muted = !!selected && !active;
  const accent = new T.Color(hoverColors[key]);
  zone.shell && (zone.shell.visible = !selected);
  zone.group.traverse((mesh) => {
    const material = mesh.userData.material;
    if (!material) return;
    const glass = material === 'glass';
    mesh.material.color.set(active ? colors[key][material] ?? white[material] : white[material]);
    if (!selected && hover === key && !glass)
      mesh.material.color.lerp(accent, vivid ? .58 : .17);
    if (vivid && active && !glass)
      mesh.material.color.lerp(accent, material === 'wood' ? .12 : .36);
    mesh.material.opacity = glass ? active ? .26 : .18 : muted ? .19 : 1;
    mesh.material.transparent = glass || muted;
    mesh.material.depthWrite = !glass && !muted;
    mesh.castShadow = !glass && !muted;
  });
  zone.group.userData.lift = selected && !active && key !== 'bahce' ? -.36 : !selected && hover === key ? .18 : 0;
}
