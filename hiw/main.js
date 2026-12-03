// ==========================================================
// hiw/main.js — แอป "หิ้วของ" แบบแยก: หัวแอป เมนู ธีม สำรองข้อมูล นำเข้าจาก Life Planner
// ใช้หน้า/ฟอร์มหิ้วของชุดเดียวกับใน Life Planner (js/features/shopping.js, js/forms/shopForm.js)
// ==========================================================
import { setPhotoDB, putPhoto, cleanupPhotos } from '../js/core/photoStore.js';
import { setShopSource, items, totals } from '../js/core/shopping.js';
import { $ } from '../js/core/utils.js';
import { icon, tile } from '../js/ui/icons.js';
import { openModal, confirmDialog } from '../js/ui/modal.js';
import { toast } from '../js/ui/toast.js';
import { confetti } from '../js/ui/confetti.js';
import { idbGet } from '../js/core/persist.js';
import { data, shopSource } from './data.js';
import { initSnow, snowLevel, setSnowLevel, SNOW_LEVELS } from './snow.js';

setPhotoDB('hiw-photos'); // รูปของแอปนี้แยกจาก Life Planner (ไม่ถูกล้างโดย Planner)
setShopSource(shopSource);
const { default: page } = await import('../js/features/shopping.js');
const { openShopForm, openShopPaste, openTripSettings } = await import('../js/forms/shopForm.js');

// ---------- ธีม ----------
const prefersDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;
const isDark = () => (data.state.theme === 'auto' ? prefersDark() : data.state.theme === 'dark');
function applyTheme() {
  const t = data.state.theme;
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  $('#h-theme').innerHTML = icon(isDark() ? 'sun' : 'moon');
  document.querySelector('meta[name="theme-color"]:not([media])')?.setAttribute('content', isDark() ? '#110f26' : '#f4f2fb');
}

// ---------- หัวแอป ----------
const renderSub = () => {
  const t = totals(items());
  $('#h-sub').textContent = t.count ? `ซื้อแล้ว ${t.bought}/${t.count - t.none} รายการ` : 'รายการที่เพื่อนฝากซื้อ';
};
// โคมไฟ: แตะแล้วแกว่งแรงขึ้น + กลีบซากุระ
$('#h-logo').addEventListener('click', (e) => {
  const l = e.currentTarget;
  l.classList.remove('swing');
  void l.offsetWidth;
  l.classList.add('swing');
  const r = l.getBoundingClientRect();
  confetti({ x: r.left + r.width / 2, y: r.bottom, count: 16, power: 5, sakura: true });
});
$('#h-menu').innerHTML = icon('settings');
$('#h-add').innerHTML = `${icon('plus')}<span>เพิ่มของ</span>`;
$('#h-theme').addEventListener('click', () => data.setTheme(isDark() ? 'light' : 'dark'));
$('#h-add').addEventListener('click', () => openShopForm());
$('#h-menu').addEventListener('click', () => openMenu());

// ---------- หน้า ----------
const view = $('#view');
const instance = page.mount(view, { navigate: () => {} });
view.firstElementChild?.classList.add('view-enter');
data.subscribe((c) => {
  if (c.type === 'theme') return applyTheme();
  instance.update?.(c);
  renderSub();
});
data.onError(() => toast('บันทึกไม่สำเร็จ พื้นที่ในเครื่องอาจเต็ม ลองลบรูปที่ไม่ใช้', { icon: '⚠️', duration: 7000 }));
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
let rz;
window.addEventListener('resize', () => {
  clearTimeout(rz);
  rz = setTimeout(() => instance.onResize?.(), 100);
});
document.fonts?.ready.then(() => instance.onResize?.());
applyTheme();
renderSub();

// ปุ่มลัด: N = เพิ่มของ, V = วางจากแชท
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.modal-overlay')) return;
  if (e.target.closest('input, textarea, select, [contenteditable]')) return;
  if (e.key.toLowerCase() === 'n') { e.preventDefault(); openShopForm(); }
  if (e.key.toLowerCase() === 'v') { e.preventDefault(); openShopPaste(); }
});

// ---------- เมนู ----------
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e;
});
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const snowLabel = () => `ตอนนี้: ${SNOW_LEVELS.find((l) => l.id === snowLevel()).label} · แตะเพื่อเปลี่ยน`;

function openMenu() {
  const row = (act, ic, color, title, sub) =>
    `<button type="button" class="hiw-row" data-act="${act}">${tile(ic, color, 'sm')}<span><b>${title}</b><small>${sub}</small></span>${icon('right', 'chev')}</button>`;
  openModal({
    title: '⚙️ เมนู',
    size: 480,
    body: `
      <div class="hiw-menu">
        ${row('trip', 'plane', '#0ea5e9', 'ตั้งค่าทริป', 'ชื่อทริป เรทเงินเยน ค่าหิ้ว')}
        ${row('paste', 'clipboard', '#d9a21b', 'วางรายการจากแชท', 'คัดลอกรายการที่เพื่อนส่งใน LINE มาวาง')}
        ${row('snow', 'snow', '#38bdf8', '❄️ หิมะ 雪', snowLabel())}
        ${standalone() ? '' : row('install', 'download', '#5b4bc4', 'ติดตั้งเป็นแอปบนมือถือ', isIOS() ? 'Safari: ปุ่มแชร์ → เพิ่มไปยังหน้าจอโฮม' : 'มีไอคอนบนหน้าจอ ใช้ได้แม้ไม่มีเน็ต')}
        <p class="hiw-sec">ข้อมูล</p>
        ${row('export', 'download', '#16a34a', 'สำรองข้อมูล (ไฟล์)', 'เก็บไว้ หรือย้ายไปเครื่องอื่น')}
        ${row('import', 'upload', '#0ea5e9', 'นำเข้าจากไฟล์', 'ไฟล์ของแอปนี้ หรือไฟล์สำรองของ Life Planner')}
        ${row('planner', 'repeat', '#8b5cf6', 'ดึงรายการจาก Life Planner', 'รายการในหน้า "หิ้วของ" ของ Planner บนเครื่องนี้')}
        ${row('clear', 'trash', '#e11d48', 'ล้างข้อมูลทั้งหมด', 'ลบทุกรายการในแอปนี้')}
        <input type="file" accept=".json,application/json" hidden id="hiw-file" />
        <p class="hiw-note muted">ข้อมูลเก็บในเครื่องนี้เท่านั้น ไม่ได้ซิงก์ข้ามเครื่อง ควรสำรองเป็นไฟล์ไว้ก่อนเดินทาง</p>
      </div>`,
    onMount(root, close) {
      const later = (fn) => {
        close();
        setTimeout(fn, 230);
      };
      $('#hiw-file', root).addEventListener('change', async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try {
          const r = data.mergeFrom(JSON.parse(await f.text()));
          close();
          toast(`นำเข้าแล้ว: เพิ่ม ${r.added} · อัปเดต ${r.updated} รายการ`, { icon: '📥' });
        } catch (err) {
          toast(err instanceof SyntaxError ? 'อ่านไฟล์ไม่ได้ ไม่ใช่ไฟล์สำรอง' : err.message, { icon: '⚠️' });
        }
      });
      root.addEventListener('click', async (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (!act) return;
        if (act === 'trip') return later(openTripSettings);
        if (act === 'paste') return later(() => openShopPaste());
        if (act === 'snow') {
          const i = SNOW_LEVELS.findIndex((l) => l.id === snowLevel());
          const next = SNOW_LEVELS[(i + 1) % SNOW_LEVELS.length].id;
          setSnowLevel(next);
          $('[data-act="snow"] small', root).textContent = snowLabel();
          return;
        }
        if (act === 'install') return later(install);
        if (act === 'export') return exportFile();
        if (act === 'import') return $('#hiw-file', root).click();
        if (act === 'planner') return later(importPlanner);
        if (act === 'clear') {
          close();
          setTimeout(async () => {
            if (await confirmDialog({ title: 'ล้างข้อมูลทั้งหมด?', message: `ลบ ${items().length} รายการในแอปนี้ (ข้อมูลใน Life Planner ไม่ถูกลบ)`, okLabel: 'ล้างข้อมูล', danger: true })) {
              data.clearAll();
              toast('ล้างข้อมูลแล้ว', { icon: '🗑️' });
            }
          }, 230);
        }
      });
    },
  });
}

async function install() {
  if (installEvt) {
    installEvt.prompt();
    installEvt = null;
    return;
  }
  openModal({
    title: '📲 ติดตั้งเป็นแอป',
    size: 440,
    body: isIOS()
      ? '<ol class="hiw-steps"><li>เปิดหน้านี้ใน <b>Safari</b></li><li>แตะปุ่ม <b>แชร์</b> (สี่เหลี่ยมมีลูกศรขึ้น)</li><li>เลือก <b>เพิ่มไปยังหน้าจอโฮม</b></li><li>จะได้ไอคอน "หิ้วของ" แยกจาก Planner</li></ol>'
      : '<ol class="hiw-steps"><li>แตะเมนู <b>⋮</b> ของเบราว์เซอร์</li><li>เลือก <b>ติดตั้งแอป</b> หรือ <b>เพิ่มลงในหน้าจอหลัก</b></li></ol>',
  });
}

async function exportFile() {
  const name = `hiwkhong-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([data.exportJSON()], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return;
    }
  } catch (e) {
    if (e.name === 'AbortError') return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
  toast('ดาวน์โหลดไฟล์สำรองแล้ว', { icon: '💾' });
}

/** อ่านข้อมูล Life Planner ในเครื่องนี้ (ฉบับล่าสุด: IndexedDB หรือสำเนาใน localStorage) */
async function plannerState() {
  let best = null;
  try {
    const rec = await idbGet('state');
    if (rec?.json) best = { savedAt: rec.savedAt || 0, data: JSON.parse(rec.json) };
  } catch (_) {}
  try {
    const raw = localStorage.getItem('planner.v1');
    const d = raw && JSON.parse(raw);
    if (d && (!best || (d.savedAt || 0) > best.savedAt)) best = { savedAt: d.savedAt || 0, data: d };
  } catch (_) {}
  return best?.data || null;
}

/** คัดลอกรูปชัดจากที่เก็บรูปของ Planner มาไว้ในแอปนี้ */
function copyPlannerPhotos(keys) {
  return new Promise((resolve) => {
    if (!keys.length || !('indexedDB' in window)) return resolve(0);
    const req = indexedDB.open('planner-photos');
    req.onupgradeneeded = () => {
      req.transaction.abort(); // ไม่มีที่เก็บรูปของ Planner: ไม่สร้างใหม่
      resolve(0);
    };
    req.onerror = () => resolve(0);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('photos')) return resolve(0);
      const st = db.transaction('photos', 'readonly').objectStore('photos');
      const found = [];
      keys.forEach((k) => {
        const g = st.get(k);
        g.onsuccess = () => g.result && found.push([k, g.result]);
      });
      st.transaction.oncomplete = async () => {
        db.close();
        for (const [k, blob] of found) await putPhoto(k, blob);
        resolve(found.length);
      };
      st.transaction.onerror = () => resolve(0);
    };
  });
}

async function importPlanner() {
  const st = await plannerState();
  const list = st?.shopping || [];
  if (!list.length) {
    return toast('ไม่พบรายการหิ้วของจาก Life Planner ในเครื่องนี้ ลองใช้ไฟล์สำรองของ Planner แทน', { icon: '🔍', duration: 7000 });
  }
  if (!(await confirmDialog({ title: 'ดึงรายการจาก Life Planner?', message: `พบ ${list.length} รายการ จะเพิ่มเข้าแอปนี้ (รายการที่ดึงมาแล้วจะถูกอัปเดตเป็นข้อมูลจาก Planner)`, okLabel: 'ดึงรายการ' }))) return;
  const keys = list.flatMap((i) => (i.photos || []).map((p) => p.pid && `l:${p.pid}`)).filter(Boolean);
  const photos = await copyPlannerPhotos(keys);
  const r = data.mergeFrom({ shopping: list, settings: st.settings });
  toast(`ดึงมาแล้ว: เพิ่ม ${r.added} · อัปเดต ${r.updated} รายการ${photos ? ` · รูป ${photos} รูป` : ''}`, { icon: '📥', duration: 5000 });
}

// ล้างรูปชัดที่ไม่มีรายการไหนใช้แล้ว (หลังเปิดแอปสักพัก)
setTimeout(() => {
  const used = new Set(items().flatMap((i) => (i.photos || []).map((p) => p.pid && `l:${p.pid}`)).filter(Boolean));
  cleanupPhotos(used);
}, 15000);

document.documentElement.classList.add('hiw-ready');
initSnow();

// ปิดหน้าเปิดแอป (โชว์อย่างน้อย ~1.9 วินาที ให้เห็นพระอาทิตย์ขึ้น)
const splash = document.getElementById('hiw-splash');
if (splash) {
  const wait = Math.max(0, 1900 - (Date.now() - (window.__hiwT0 || 0)));
  setTimeout(() => {
    splash.classList.add('out');
    setTimeout(() => {
      splash.remove();
      view.firstElementChild?.classList.remove('view-enter');
      void view.offsetWidth;
      view.firstElementChild?.classList.add('view-enter');
    }, 750);
  }, wait);
}
