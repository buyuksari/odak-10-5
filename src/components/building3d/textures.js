/**
 * Referans fotoğraflardan çizilen CanvasTexture'lar: tabelalar, halı, karo, beton, deck,
 * kitaplık ve yazı tahtaları. Dış görsel yüklenmez; tüm dokular burada üretilir.
 */
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

/** Sabit tohumlu rastgele: her açılışta aynı doku. */
export const seeded = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

function makeTexture(width, height, draw, repeat) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(...repeat);
  }
  return texture;
}

const SIGN_STYLES = {
  navy: { bg: '#0c2a50', ink: '#f7f1e3', accent: '#f08a3c', page: '#2f7f8f' },
  green: { bg: '#174536', ink: '#f7f1e3', accent: '#f0944a', page: '#3fa68a' },
  anthracite: { bg: '#2a323c', ink: '#fbf3e2', accent: '#ff7a1f', page: '#2f7f8f' },
  light: { bg: '#eee5d0', ink: '#10283f', accent: '#b9561d', page: '#1f5a66' },
};

/** Logodaki açık kitap, fincan, buhar ve yıldız. */
function emblem(ctx, cx, top, { ink, accent, page }) {
  const wing = (dir) => {
    [[accent, 0], ['#f3e6c8', 22], [page, 42]].forEach(([color, drop]) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(cx + dir * 42, top + 180 + drop * 0.45);
      ctx.quadraticCurveTo(cx + dir * 110, top + 60 + drop, cx + dir * 232, top + 66 + drop);
      ctx.stroke();
    });
  };
  ctx.lineCap = 'round';
  wing(-1);
  wing(1);
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.moveTo(cx - 66, top + 150);
  ctx.lineTo(cx + 66, top + 150);
  ctx.quadraticCurveTo(cx + 62, top + 238, cx, top + 240);
  ctx.quadraticCurveTo(cx - 62, top + 238, cx - 66, top + 150);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx + 72, top + 180, 26, -1.4, 1.6);
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(cx - 4, top + 138);
  ctx.bezierCurveTo(cx - 56, top + 96, cx + 48, top + 84, cx + 6, top + 44);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  [[0, -30], [8, -8], [30, 0], [8, 8], [0, 30], [-8, 8], [-30, 0], [-8, -8]].forEach(([x, y], i) => {
    ctx[i ? 'lineTo' : 'moveTo'](cx + x, top + 18 + y * 0.9);
  });
  ctx.fill();
}

function drawSign(ctx, w, h, style) {
  ctx.fillStyle = style.bg;
  ctx.fillRect(0, 0, w, h);
  emblem(ctx, w / 2, 30, style);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = "600 190px Fraunces, Georgia, serif";
  const left = 'Odak';
  const right = '10,5';
  const leftWidth = ctx.measureText(left).width;
  const total = leftWidth + ctx.measureText(right).width + 8;
  const x = (w - total) / 2;
  ctx.fillStyle = style.ink;
  ctx.fillText(left, x, 450);
  ctx.fillStyle = style.accent;
  ctx.fillText(right, x + leftWidth + 8, 450);
  ctx.textAlign = 'center';
  ctx.fillStyle = style.ink;
  ctx.font = '800 58px Manrope, system-ui, sans-serif';
  ctx.letterSpacing = '8px';
  ctx.fillText('KÜTÜPHANE + KAFE', w / 2, 548);
  ctx.letterSpacing = '0px';
  ctx.fillStyle = style.accent;
  ctx.fillRect(w / 2 - 70, 580, 140, 8);
}

/** Web yazı tipi geç gelirse tabela aynı tuvalde yeniden çizilir. */
export function signTexture(variant, onUpdate) {
  const style = SIGN_STYLES[variant];
  const texture = makeTexture(1024, 620, (ctx, w, h) => drawSign(ctx, w, h, style));
  const canvas = texture.image;
  Promise.all([
    document.fonts?.load('600 190px Fraunces', 'Odak 10,5'),
    document.fonts?.load('800 58px Manrope', 'KÜTÜPHANE + KAFE'),
  ]).then(() => {
    if (texture.userData.disposed) return;
    drawSign(canvas.getContext('2d'), canvas.width, canvas.height, style);
    texture.needsUpdate = true;
    onUpdate?.();
  }).catch(() => {});
  texture.addEventListener('dispose', () => { texture.userData.disposed = true; });
  return texture;
}

function speckle(ctx, w, h, count, random, alpha) {
  for (let i = 0; i < count; i += 1) {
    ctx.fillStyle = random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(random() * w, random() * h, 2, 2);
  }
}

/** 2. Kat: gri-beyaz kareli akustik halı (bir doku = 2×2 karo). */
export const carpetTexture = (repeat) => makeTexture(256, 256, (ctx) => {
  const random = seeded(31);
  [['#cfd1d4', 0, 0], ['#9da1a8', 128, 0], ['#9da1a8', 0, 128], ['#cfd1d4', 128, 128]].forEach(([color, x, y]) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 128, 128);
  });
  speckle(ctx, 256, 256, 2600, random, 0.14);
}, repeat);

/** 1. Kat: açık krem-gri büyük karo. */
export const tileTexture = (repeat) => makeTexture(256, 256, (ctx) => {
  const random = seeded(22);
  ctx.fillStyle = '#dbd7cc';
  ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, 1800, random, 0.09);
  ctx.strokeStyle = '#bdb8ac';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, 256, 256);
}, repeat);

/** Zemin Kat: açık gri cilalı beton. */
export const concreteTexture = (repeat) => makeTexture(512, 512, (ctx) => {
  const random = seeded(11);
  ctx.fillStyle = '#b4aea5';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i += 1) {
    const x = 40 + random() * 432;
    const y = 40 + random() * 432;
    const r = 14 + random() * 38;
    const tone = random() > 0.5 ? '255,250,240' : '80,72,62';
    const blot = ctx.createRadialGradient(x, y, 0, x, y, r);
    blot.addColorStop(0, `rgba(${tone},0.14)`);
    blot.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = blot;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(ctx, 512, 512, 2400, random, 0.08);
}, repeat);

/** Bahçe: ahşap deck tahtaları (z yönünde uzanır). */
export const deckTexture = (repeat) => makeTexture(512, 512, (ctx) => {
  const random = seeded(7);
  const tones = ['#8a5433', '#7b482b', '#94603b', '#80502f'];
  for (let i = 0; i < 12; i += 1) {
    const x = (i * 512) / 12;
    ctx.fillStyle = tones[Math.floor(random() * tones.length)];
    ctx.fillRect(x, 0, 512 / 12, 512);
    ctx.fillStyle = 'rgba(38,20,8,0.55)';
    ctx.fillRect(x, 0, 3, 512);
    ctx.fillRect(x, random() * 512, 512 / 12, 3);
    ctx.strokeStyle = 'rgba(50,26,10,0.18)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 4; k += 1) {
      const gx = x + 6 + random() * 30;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(gx + 5, 170, gx - 5, 340, gx, 512);
      ctx.stroke();
    }
  }
}, repeat);

/** Zemin Kat: renkli kitap sırtlarıyla ahşap kitaplık cephesi. */
export const bookshelfTexture = () => makeTexture(512, 640, (ctx, w, h) => {
  const random = seeded(19);
  const colors = ['#b4542b', '#e0a53a', '#1f5a48', '#0f3d6e', '#e9dfc8', '#8c2f28', '#4d7c8a', '#333f4c'];
  ctx.fillStyle = '#4a2f1b';
  ctx.fillRect(0, 0, w, h);
  for (let row = 0; row < 5; row += 1) {
    const base = 122 + row * 124;
    for (let x = 16; x < w - 30;) {
      const bw = 14 + random() * 20;
      const bh = 70 + random() * 34;
      if (random() > 0.1) {
        ctx.fillStyle = colors[Math.floor(random() * colors.length)];
        ctx.fillRect(x, base - bh, bw, bh);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(x + 2, base - bh + 12, bw - 4, 5);
      }
      x += bw + 3;
    }
    ctx.fillStyle = '#c58a4e';
    ctx.fillRect(0, base, w, 14);
  }
});

/** 1. Kat yazı tahtası: ince diyagramlar ve isteğe bağlı büyük yazı. */
export const whiteboardTexture = (seed, words = []) => makeTexture(768, 384, (ctx, w, h) => {
  const random = seeded(seed);
  ctx.fillStyle = '#fbfcfa';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#56616b';
  ctx.lineWidth = 2.5;
  const clear = (x) => words.length === 0 || x < 180 || x > w - 180;
  for (let i = 0; i < 9; i += 1) {
    const x = 30 + random() * (w - 160);
    const y = 30 + random() * (h - 130);
    if (!clear(x + 50)) continue;
    ctx.beginPath();
    if (i % 3 === 0) {
      ctx.arc(x + 40, y + 40, 18 + random() * 22, 0, Math.PI * 2);
      ctx.moveTo(x + 70, y + 40);
      ctx.lineTo(x + 130, y + 10);
    } else if (i % 3 === 1) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 80);
      ctx.lineTo(x + 100, y + 80);
      ctx.moveTo(x, y + 70);
      ctx.quadraticCurveTo(x + 45, y + 60, x + 90, y + 8);
    } else {
      for (let line = 0; line < 4; line += 1) {
        ctx.moveTo(x, y + line * 18);
        ctx.lineTo(x + 50 + random() * 70, y + line * 18 + random() * 5);
      }
    }
    ctx.stroke();
  }
  ctx.fillStyle = '#20262c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 76px Manrope, system-ui, sans-serif';
  words.forEach((word, i) => ctx.fillText(word, w / 2, h / 2 + (i - (words.length - 1) / 2) * 84));
});

/** Küçük oda etiketi (K1-O01 …). */
export const labelTexture = (text) => makeTexture(256, 80, (ctx, w, h) => {
  ctx.fillStyle = '#153e31';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 46px Manrope, system-ui, sans-serif';
  ctx.fillText(text, w / 2, h / 2 + 2);
});
