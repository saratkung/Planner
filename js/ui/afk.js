// ==========================================================
// afk.js — โหมด AFK (ไม่อยู่ที่โต๊ะ): หน้าจอพักเต็มจอ มีแอนิเมชัน
// นาฬิกาใหญ่ · เหตุผลที่ไม่อยู่ · นับเวลาที่ไม่อยู่ / นับถอยหลังกลับ · นัดถัดไป
// ซ่อนข้อมูลในแอปไว้ข้างหลัง, กดค้างเพื่อกลับ (ถ้าตั้ง PIN ไว้ จะถาม PIN ก่อน)
// ==========================================================
import { store } from '../core/store.js';
import { esc, pad, todayKey, THAI_DAYS, THAI_MONTHS, thaiYear, prefersReducedMotion, timeToMin, nowMinutes } from '../core/utils.js';
import { eventsOn } from '../core/selectors.js';
import { icon } from './icons.js';
import { toast } from './toast.js';
import { lockNow, isLocked } from './lock.js';

const KEY = 'planner.afk';
const HOLD_MS = 700;

export const AFK_REASONS = [
  { id: 'break', emoji: '☕', label: 'พักเบรก', fx: 'steam', c1: '#f59e0b', c2: '#f97316' },
  { id: 'meal', emoji: '🍜', label: 'กินข้าว', fx: 'steam', c1: '#f97316', c2: '#ef4444' },
  { id: 'meeting', emoji: '👥', label: 'ประชุม', fx: 'ripple', c1: '#0ea5e9', c2: '#6366f1' },
  { id: 'field', emoji: '🚓', label: 'ลงพื้นที่', fx: 'ripple', c1: '#3b82f6', c2: '#ef4444' },
  { id: 'rest', emoji: '😴', label: 'พักผ่อน', fx: 'zzz', c1: '#8b5cf6', c2: '#6366f1' },
];
const BACK_IN = [0, 15, 30, 60];

let st = load(); // { since, reason, back }
let el = null;
let timer = null;
let raf = null;
let wake = null;
let idleT = null;
let audio = null;
let rang = false;

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch (_) {
    return null;
  }
}
function persist() {
  try {
    if (st) localStorage.setItem(KEY, JSON.stringify(st));
    else localStorage.removeItem(KEY);
  } catch (_) {}
}

export const afkActive = () => !!el;
const reason = () => AFK_REASONS.find((r) => r.id === st?.reason) || AFK_REASONS[0];

function awayLabel(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'เพิ่งออกไป';
  if (m < 60) return `${m} นาที`;
  return `${Math.floor(m / 60)} ชม. ${m % 60 ? `${m % 60} นาที` : ''}`.trim();
}

function nextUp() {
  const now = nowMinutes();
  const ev = eventsOn(todayKey()).find((e) => e.start && timeToMin(e.start) > now);
  return ev ? `${ev.start} · ${ev.title}` : '';
}

// ---------------- เปิด ----------------
/** from: ปุ่มที่กด (ใช้เป็นจุดเริ่มวงกลมขยาย) */
export function startAfk(from = null, opts = {}) {
  if (el) return;
  try {
    openAfk(from, opts);
  } catch (err) {
    console.error('AFK', err);
    el?.remove();
    el = null;
    clearInterval(timer);
    document.querySelector('.app')?.removeAttribute('inert');
    toast(`เปิดโหมด AFK ไม่สำเร็จ: ${err?.message || err}`, { icon: '⚠️', duration: 8000 });
  }
}

function openAfk(from, { reasonId, restore = false } = {}) {
  if (!restore) {
    st = { since: Date.now(), reason: reasonId || st?.reason || 'break', back: null };
    persist();
  }
  rang = false;
  primeAudio();
  const r = from?.getBoundingClientRect?.();
  const ox = r ? r.left + r.width / 2 : innerWidth / 2;
  const oy = r ? r.top + r.height / 2 : innerHeight / 2;

  el = document.createElement('div');
  el.className = 'afk';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'โหมด AFK');
  el.style.setProperty('--ox', ox + 'px');
  el.style.setProperty('--oy', oy + 'px');
  el.style.setProperty('--r', Math.ceil(Math.hypot(Math.max(ox, innerWidth - ox), Math.max(oy, innerHeight - oy))) + 2 + 'px');
  el.innerHTML = `
    <div class="afk-reveal" aria-hidden="true"></div>
    <div class="afk-bg" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div>
    <canvas class="afk-stars" aria-hidden="true"></canvas>
    <div class="afk-stage">
      <div class="afk-drift">
        <div class="afk-orb" aria-hidden="true">
          <span class="ring r1"><b></b></span><span class="ring r2"><b></b></span>
          <span class="afk-ripple"></span><span class="afk-ripple d2"></span>
          <span class="afk-emoji"></span>
          <span class="afk-fx"></span>
        </div>
        <div class="afk-word" aria-hidden="true">${[...'AFK'].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('')}</div>
        <p class="afk-status"><span class="afk-dot"></span><span data-status></span></p>
        <div class="afk-clock" aria-live="off"><span data-hm></span><small data-s></small></div>
        <p class="afk-date" data-date></p>
        <p class="afk-next" data-next hidden></p>
      </div>
    </div>
    <div class="afk-controls">
      <div class="afk-chips" role="group" aria-label="ไม่อยู่เพราะ">
        ${AFK_REASONS.map((x) => `<button type="button" class="afk-chip" data-reason="${x.id}">${x.emoji} ${x.label}</button>`).join('')}
      </div>
      <div class="afk-chips" role="group" aria-label="กลับใน">
        <span class="afk-back-label">⏱️ กลับใน</span>
        ${BACK_IN.map((m) => `<button type="button" class="afk-chip sm" data-back="${m}">${m ? `${m} นาที` : 'ไม่กำหนด'}</button>`).join('')}
      </div>
      <button type="button" class="afk-exit" data-exit>
        <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/></svg>
        ${icon('left')}<span>กดค้างเพื่อกลับ</span>
      </button>
    </div>`;
  document.body.appendChild(el);
  document.querySelector('.app')?.setAttribute('inert', '');
  document.documentElement.classList.add('afk-on');
  if (restore || prefersReducedMotion()) el.classList.add('instant');

  applyReason();
  renderTime();
  timer = setInterval(renderTime, 1000);
  bind();
  startStars();
  keepAwake();
  poke();
  el.getBoundingClientRect();
  requestAnimationFrame(() => requestAnimationFrame(() => el?.classList.add('in')));
  setTimeout(() => el?.querySelector('[data-exit]')?.focus({ preventScroll: true }), 600);
}

function applyReason() {
  const x = reason();
  el.style.setProperty('--c1', x.c1);
  el.style.setProperty('--c2', x.c2);
  el.dataset.fx = x.fx;
  const emo = el.querySelector('.afk-emoji');
  emo.textContent = x.emoji;
  emo.classList.remove('pop');
  void emo.offsetWidth;
  emo.classList.add('pop');
  el.querySelector('.afk-fx').innerHTML =
    x.fx === 'zzz' ? '<i>z</i><i>z</i><i>Z</i>' : x.fx === 'steam' ? '<i></i><i></i><i></i>' : '';
  el.querySelectorAll('[data-reason]').forEach((b) => b.classList.toggle('on', b.dataset.reason === x.id));
  el.querySelector('[data-reason].on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  const backMin = st.back ? Math.round((st.back - st.since) / 60000) : 0;
  el.querySelectorAll('[data-back]').forEach((b) => b.classList.toggle('on', Number(b.dataset.back) === backMin));
}

function renderTime() {
  if (!el || !st) return;
  const d = new Date();
  el.querySelector('[data-hm]').innerHTML = `${pad(d.getHours())}<i class="colon">:</i>${pad(d.getMinutes())}`;
  el.querySelector('[data-s]').textContent = pad(d.getSeconds());
  el.querySelector('[data-date]').textContent = `วัน${THAI_DAYS[d.getDay()]}ที่ ${d.getDate()} ${THAI_MONTHS[d.getMonth()]} ${thaiYear(d)}`;
  const s = el.querySelector('[data-status]');
  const x = reason();
  if (st.back) {
    const left = Math.round((st.back - Date.now()) / 1000);
    if (left > 0) {
      const m = Math.floor(left / 60);
      s.textContent = `${x.label} · กลับใน ${m}:${pad(left % 60)}`;
      el.classList.remove('due');
    } else {
      s.textContent = `${x.label} · ถึงเวลากลับแล้ว ⏰`;
      el.classList.add('due');
      if (!rang) {
        rang = true;
        chime();
        navigator.vibrate?.([200, 100, 200]);
      }
    }
  } else s.textContent = `${x.label} · ไม่อยู่ ${awayLabel(Date.now() - st.since)}`;
  const n = nextUp();
  const ne = el.querySelector('[data-next]');
  ne.hidden = !n;
  if (n) ne.innerHTML = `${icon('calendar')} ถัดไป ${esc(n)}`;
}

// ---------------- ปุ่ม / การแตะ ----------------
function bind() {
  el.addEventListener('click', (e) => {
    poke();
    const rb = e.target.closest('[data-reason]');
    if (rb) {
      st.reason = rb.dataset.reason;
      persist();
      applyReason();
      renderTime();
      return;
    }
    const bb = e.target.closest('[data-back]');
    if (bb) {
      const m = Number(bb.dataset.back);
      st.back = m ? Date.now() + m * 60000 : null;
      rang = false;
      persist();
      applyReason();
      renderTime();
    }
  });
  el.addEventListener('pointermove', poke, { passive: true });

  // กดค้างเพื่อกลับ (กันแตะโดนโดยไม่ตั้งใจ) · คีย์บอร์ด: Enter / Space / Esc ออกได้ทันที
  const exit = el.querySelector('[data-exit]');
  let holdT = null;
  const cancel = () => {
    clearTimeout(holdT);
    exit.classList.remove('holding');
  };
  exit.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    exit.classList.add('holding');
    holdT = setTimeout(() => stopAfk(), HOLD_MS);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => exit.addEventListener(t, cancel));
  exit.addEventListener('click', (e) => {
    if (e.detail === 0) stopAfk(); // กดจากคีย์บอร์ด
    else if (!exit.classList.contains('holding')) {
      exit.classList.add('hint');
      setTimeout(() => exit.classList.remove('hint'), 900);
    }
  });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('visibilitychange', onVis);
}

function onKey(e) {
  if (!el || isLocked()) return;
  // ปุ่มลัดของแอป (N, E, Ctrl+K …) ไม่ทำงานระหว่าง AFK
  e.stopPropagation();
  if (e.key === 'Escape') {
    e.preventDefault();
    stopAfk();
  } else poke();
}

function onVis() {
  if (document.visibilityState === 'visible' && el) {
    keepAwake();
    renderTime();
  }
}

// ไม่แตะสักพัก: ซ่อนปุ่ม เหลือแต่นาฬิกา (เหมือนนาฬิกาตั้งโต๊ะ)
function poke() {
  if (!el) return;
  el.classList.remove('idle');
  clearTimeout(idleT);
  idleT = setTimeout(() => el?.classList.add('idle'), 6000);
}

// ---------------- ปิด ----------------
export function stopAfk() {
  if (!el) return;
  const node = el;
  const away = Date.now() - (st?.since || Date.now());
  const x = reason();
  el = null;
  clearInterval(timer);
  clearTimeout(idleT);
  cancelAnimationFrame(raf);
  document.removeEventListener('keydown', onKey, true);
  document.removeEventListener('visibilitychange', onVis);
  wake?.release?.().catch(() => {});
  wake = null;
  st = null;
  persist();

  // ถ้าตั้ง PIN ไว้: ขอ PIN ก่อนเห็นข้อมูล (หน้าล็อกขึ้นทับก่อน แล้วค่อยปิดหน้า AFK)
  if (store.state.settings.lock?.enabled) lockNow();
  const done = () => {
    node.remove();
    document.documentElement.classList.remove('afk-on');
    if (!document.querySelector('.lockscreen')) document.querySelector('.app')?.removeAttribute('inert');
  };
  if (prefersReducedMotion()) done();
  else {
    node.classList.add('out');
    setTimeout(done, 650);
  }
  setTimeout(
    () => toast(`ยินดีต้อนรับกลับ! ${x.emoji} ${x.label} ${away >= 60000 ? awayLabel(away) : 'แป๊บเดียว'}`, { icon: '👋' }),
    450,
  );
}

// ---------------- เปิดจอค้าง ----------------
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && !wake && document.visibilityState === 'visible') {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener?.('release', () => (wake = null));
    }
  } catch (_) {}
}

// ---------------- ดาว (canvas) ----------------
function startStars() {
  const cv = el.querySelector('.afk-stars');
  const ctx = cv.getContext('2d');
  const dpr = Math.min(2, devicePixelRatio || 1);
  let w, h, stars, shoot = null;
  const size = () => {
    w = cv.width = innerWidth * dpr;
    h = cv.height = innerHeight * dpr;
    const n = Math.round((innerWidth * innerHeight) / 9000);
    stars = Array.from({ length: Math.min(160, n) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: (Math.random() * 1.3 + 0.3) * dpr,
      p: Math.random() * Math.PI * 2,
      s: Math.random() * 0.02 + 0.006,
      v: (Math.random() * 0.06 + 0.02) * dpr,
    }));
  };
  size();
  const onResize = () => size();
  addEventListener('resize', onResize);
  const still = prefersReducedMotion();
  const frame = () => {
    if (!cv.isConnected) return removeEventListener('resize', onResize);
    ctx.clearRect(0, 0, w, h);
    for (const s of stars) {
      if (!still) {
        s.p += s.s;
        s.y -= s.v;
        if (s.y < -4) (s.y = h + 4), (s.x = Math.random() * w);
      }
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(s.p));
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // ดาวตก นาน ๆ ที
    if (!still) {
      if (!shoot && Math.random() < 0.004) shoot = { x: Math.random() * w * 0.7, y: Math.random() * h * 0.35, t: 0 };
      if (shoot) {
        shoot.t += 1;
        const len = 90 * dpr;
        const x = shoot.x + shoot.t * 9 * dpr;
        const y = shoot.y + shoot.t * 4 * dpr;
        const g = ctx.createLinearGradient(x, y, x - len, y - len * 0.45);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = Math.max(0, 1 - shoot.t / 45);
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.6 * dpr;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - len, y - len * 0.45);
        ctx.stroke();
        if (shoot.t > 45) shoot = null;
      }
    }
    ctx.globalAlpha = 1;
    if (!still) raf = requestAnimationFrame(frame);
  };
  frame();
}

// ---------------- เสียงเตือนเมื่อถึงเวลากลับ ----------------
function primeAudio() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch (_) {}
}
function chime() {
  if (!audio) return;
  try {
    [0, 0.2].forEach((t, i) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = [784, 1047][i];
      g.gain.setValueAtTime(0.0001, audio.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.2, audio.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + t + 0.5);
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + t);
      o.stop(audio.currentTime + t + 0.55);
    });
  } catch (_) {}
}

/** เปิดแอปใหม่ระหว่าง AFK: กลับเข้าหน้า AFK ต่อ */
export function setupAfk() {
  if (st) startAfk(null, { restore: true });
}
