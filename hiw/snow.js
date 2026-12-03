// ==========================================================
// hiw/snow.js — หิมะฮอกไกโดแบบมีมิติ (canvas 2 ชั้น)
//   ชั้นหลัง: เกล็ดเล็ก/กลาง อยู่หลังการ์ด · ชั้นหน้า: ผลึกหิมะ (雪華) ใหญ่ ลอยผ่านหน้าการ์ดบาง ๆ
//   ปลิวตามลม · เลื่อนจอแล้วเกล็ดขยับต่างระดับ (parallax) · แตะพื้นที่ว่าง = หิมะฟุ้ง
//   ระดับ: ปิด / เบา / หนัก (เก็บใน localStorage 'hiw.snow')
// ==========================================================
const KEY = 'hiw.snow';
export const SNOW_LEVELS = [
  { id: 'off', label: 'ปิด' },
  { id: 'light', label: 'เบา ๆ' },
  { id: 'heavy', label: 'หนัก (พายุหิมะ)' },
];
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export function snowLevel() {
  const v = localStorage.getItem(KEY);
  return SNOW_LEVELS.some((l) => l.id === v) ? v : reduced() ? 'off' : 'light';
}

const SPEED = [16, 30, 50]; // px/วินาที ตามความลึก
const PARALLAX = [0.08, 0.22, 0.5];
const ALPHA = [0.5, 0.75, 0.85];

let back;
let front;
let bctx;
let fctx;
let W = 0;
let H = 0;
let dpr = 1;
let flakes = [];
let puffs = [];
let raf = 0;
let last = 0;
let t = 0;
let lastScroll = 0;
let level = 'off';
let gust = 0;
const sprites = {};

const isDark = () => {
  const th = document.documentElement.dataset.theme;
  return th ? th === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
};

/** วาดเกล็ด/ผลึกไว้ล่วงหน้า (เร็วกว่าวาดใหม่ทุกเฟรม) */
function buildSprites() {
  const dark = isDark();
  const edge = dark ? 'rgba(255,255,255,0)' : 'rgba(120,140,210,0)';
  const mid = dark ? 'rgba(255,255,255,0.55)' : 'rgba(150,170,230,0.55)';
  // เกล็ดกลม นุ่ม
  const d = document.createElement('canvas');
  d.width = d.height = 32;
  const g = d.getContext('2d');
  const rg = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  rg.addColorStop(0, '#fff');
  rg.addColorStop(0.45, '#fff');
  rg.addColorStop(0.7, mid);
  rg.addColorStop(1, edge);
  g.fillStyle = rg;
  g.fillRect(0, 0, 32, 32);
  sprites.dot = d;
  // ผลึกหิมะ 6 แฉก
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  x.translate(32, 32);
  x.lineCap = 'round';
  const arms = (color, w) => {
    x.strokeStyle = color;
    x.lineWidth = w;
    for (let i = 0; i < 6; i++) {
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(0, -26);
      x.moveTo(0, -11);
      x.lineTo(-7, -17);
      x.moveTo(0, -11);
      x.lineTo(7, -17);
      x.moveTo(0, -19);
      x.lineTo(-5, -24);
      x.moveTo(0, -19);
      x.lineTo(5, -24);
      x.stroke();
      x.rotate(Math.PI / 3);
    }
  };
  arms(dark ? 'rgba(190,210,255,0.35)' : 'rgba(110,135,215,0.45)', 6);
  arms('#fff', 2.6);
  x.fillStyle = '#fff';
  x.beginPath();
  x.arc(0, 0, 4, 0, Math.PI * 2);
  x.fill();
  sprites.crystal = c;
}

function make(anywhere) {
  const z = Math.random();
  const layer = z < 0.58 ? 0 : z < 0.9 ? 1 : 2;
  const r = [1 + Math.random() * 1.3, 2 + Math.random() * 1.8, 5 + Math.random() * 5][layer];
  return {
    x: Math.random() * W,
    y: anywhere ? Math.random() * H : -12 - Math.random() * 40,
    r,
    layer,
    vy: SPEED[layer] * (0.75 + Math.random() * 0.5),
    ph: Math.random() * 6.28,
    amp: 8 + Math.random() * 22,
    fq: 0.35 + Math.random() * 0.8,
    crystal: layer === 2 || (layer === 1 && Math.random() < 0.15),
    rot: Math.random() * 6.28,
    vr: (Math.random() - 0.5) * 1.4,
  };
}

const target = () => {
  const area = Math.min(2.4, Math.max(0.55, (W * H) / (390 * 844)));
  return Math.round(area * (level === 'heavy' ? 150 : level === 'light' ? 55 : 0));
};

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  for (const cv of [back, front]) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function draw(ctx, f, a) {
  const s = f.crystal ? sprites.crystal : sprites.dot;
  const size = f.crystal ? f.r * 2.4 : f.r * 2.6;
  ctx.globalAlpha = a;
  if (f.crystal) {
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    ctx.drawImage(s, -size / 2, -size / 2, size, size);
    ctx.restore();
  } else {
    ctx.drawImage(s, f.x - size / 2, f.y - size / 2, size, size);
  }
}

function frame(now) {
  raf = 0;
  const dt = Math.min(0.05, (now - (last || now)) / 1000);
  last = now;
  t += dt;
  // เลื่อนจอ: เกล็ดใกล้ขยับมากกว่าเกล็ดไกล
  const sy = window.scrollY;
  const dy = sy - lastScroll;
  lastScroll = sy;
  gust *= Math.pow(0.25, dt);
  const wind = Math.sin(t * 0.07) * 14 + Math.sin(t * 0.23 + 1) * 7 + gust + (level === 'heavy' ? 18 : 0);

  // เติม/ลดจำนวนเกล็ดให้ตรงระดับ
  const want = target();
  if (flakes.length < want) for (let i = 0; i < Math.min(4, want - flakes.length); i++) flakes.push(make(false));
  else if (flakes.length > want) flakes.length = Math.max(want, flakes.length - 4);

  bctx.clearRect(0, 0, W, H);
  fctx.clearRect(0, 0, W, H);
  for (const f of flakes) {
    f.y += f.vy * dt - dy * PARALLAX[f.layer];
    f.x += (Math.sin(t * f.fq + f.ph) * f.amp * 0.5 + wind * (0.35 + f.layer * 0.35)) * dt;
    f.rot += f.vr * dt;
    if (f.y > H + 16) Object.assign(f, make(false));
    else if (f.y < -60) f.y = H + 10;
    if (f.x > W + 20) f.x = -20;
    else if (f.x < -20) f.x = W + 20;
    draw(f.layer === 2 ? fctx : bctx, f, ALPHA[f.layer] * (f.layer === 2 ? 0.75 : 1) * Math.min(1, (f.y + 20) / 60 + 0.2));
  }
  // หิมะฟุ้งตรงที่แตะ
  puffs = puffs.filter((p) => (p.life -= dt) > 0);
  for (const p of puffs) {
    p.vx *= Math.pow(0.3, dt);
    p.vy = p.vy * Math.pow(0.3, dt) + 40 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    draw(fctx, p, Math.min(1, p.life / 0.5) * 0.95);
  }
  bctx.globalAlpha = 1;
  fctx.globalAlpha = 1;
  if (flakes.length || puffs.length) schedule();
}

function schedule() {
  if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
}

/** หิมะฟุ้งออกจากจุดหนึ่ง (แตะพื้นที่ว่าง / ฉลองซื้อครบ) */
export function snowPuff(x, y, n = 18) {
  if (!front) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 60 + Math.random() * 170;
    puffs.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, r: 2 + Math.random() * 5, crystal: Math.random() < 0.5, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 6, life: 0.9 + Math.random() * 0.7 });
  }
  gust += (x < W / 2 ? 1 : -1) * 25;
  last = performance.now();
  schedule();
}

export function setSnowLevel(id) {
  level = id;
  try {
    localStorage.setItem(KEY, id);
  } catch (_) {}
  document.documentElement.dataset.snow = id;
  if (id === 'off') {
    flakes = [];
    bctx?.clearRect(0, 0, W, H);
    fctx?.clearRect(0, 0, W, H);
  } else if (!flakes.length) {
    for (let i = 0; i < target(); i++) flakes.push(make(true));
  }
  last = performance.now();
  schedule();
}

export function initSnow() {
  back = document.getElementById('hiw-snow-back');
  front = document.getElementById('hiw-snow-front');
  if (!back || !front) return;
  bctx = back.getContext('2d');
  fctx = front.getContext('2d');
  buildSprites();
  resize();
  lastScroll = window.scrollY;
  let rz;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(resize, 120);
  });
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    schedule();
  });
  // ธีมเปลี่ยน: วาดเกล็ดใหม่ให้เข้ากับพื้น
  new MutationObserver(buildSprites).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', buildSprites);
  // แตะพื้นที่ว่าง = หิมะฟุ้ง
  document.addEventListener('pointerdown', (e) => {
    if (level === 'off' || e.button > 0) return;
    if (e.target.closest('button, a, input, textarea, select, label, .card, .modal-overlay, .modal, .toast, [data-act], .hiw-top')) return;
    snowPuff(e.clientX, e.clientY);
  });
  setSnowLevel(snowLevel());
}
