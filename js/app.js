// ==========================================================
// app.js — bootstraps the app: navigation, routing, shortcuts
// ==========================================================
import { store, storeReady } from './core/store.js';
import { onSaveError } from './core/persist.js';
import { $, $$ } from './core/utils.js';
import { overdueCount } from './core/selectors.js';
import { icon } from './ui/icons.js';
import { isModalOpen } from './ui/modal.js';
import { openTaskForm } from './forms/taskForm.js';
import { openEventForm } from './forms/eventForm.js';
import { openGoalForm } from './forms/goalForm.js';
import { openSmartPaste } from './forms/smartPaste.js';
import { openSearch } from './features/search.js';
import { openSettings, applyTheme, isDark } from './features/settings.js';
import { setupPWA } from './pwa.js';
import { splashStep, hideSplash } from './ui/splash.js';
import { setupLock, isLocked } from './ui/lock.js';
import { setupNotify } from './ui/notify.js';
import { setupFocus, startFocus, focusActive } from './ui/focus.js';
import { startAfk, setupAfk } from './ui/afk.js';
import { setupGcal, syncNow, gcalStatus, onGcalChange } from './sync/gcal.js';
import { setupDrive, syncData } from './sync/drive.js';
import { setupNotion, syncNotion, notionReady } from './sync/notion.js';
import { syncSummary, timeAgo } from './sync/gcalPanel.js';
import { toast } from './ui/toast.js';

import dashboard from './features/dashboard.js';
import tasks from './features/tasks.js';
import calendar from './features/calendar.js';
import schedule from './features/schedule.js';
import goals from './features/goals.js';
import meetings from './features/meetings.js';
import learn from './features/learn.js';
import portfolio from './features/portfolio.js';
import './core/shopSourcePlanner.js'; // ที่เก็บข้อมูลของหน้าหิ้วของ (ต้องมาก่อนหน้าหิ้วของ)
import shopping from './features/shopping.js';
import { openShopForm } from './forms/shopForm.js';
import { openPortfolioForm } from './forms/portfolioForm.js';
import { openPortfolioPaste } from './forms/portfolioPaste.js';
import { openModal } from './ui/modal.js';
import { openWeekly } from './features/weekly.js';
import { navCfg, navSig } from './core/navConfig.js';

const ALL_FEATURES = [dashboard, tasks, meetings, calendar, schedule, goals, learn, portfolio, shopping];
const byId = (id) => ALL_FEATURES.find((f) => f.id === id);
// เมนูตามที่ผู้ใช้เลือก (ตั้งค่า → เมนู): หน้าที่แสดง และหน้าที่อยู่บนแถบล่างมือถือ
let FEATURES = ALL_FEATURES;
let MOBILE_TABS = [];
let lastNav = '';
function applyNavCfg() {
  const c = navCfg();
  FEATURES = c.visible.map(byId).filter(Boolean);
  MOBILE_TABS = c.tabs;
  lastNav = navSig();
}
applyNavCfg();
// ปุ่มลัดในเมนู "สร้างใหม่" ที่ผูกกับหน้า (ซ่อนตามหน้า)
const QUICK_PAGE = { task: 'tasks', learn: 'learn', portfolio: 'portfolio', meeting: 'meetings', goal: 'goals', shop: 'shopping' };
let viewEl = $('#view');
let active = null; // { feature, instance }

// ---------- navigation ----------
function buildNav() {
  const link = (f) =>
    `<a href="#${f.id}" data-route="${f.id}">${icon(f.icon)}<span>${f.label}</span>${
      f.id === 'tasks' ? '<b class="badge" hidden></b>' : ''
    }</a>`;
  $('#nav').innerHTML = `<span class="nav-indicator"></span>${FEATURES.map(link).join('')}`;
  const tabs = MOBILE_TABS.map(byId).filter(Boolean);
  $('#tabbar').innerHTML = `<span class="nav-indicator"></span>${tabs.map(link).join('')}
    <a href="#" class="tab-more" data-more aria-haspopup="dialog">${icon('grid')}<span>เพิ่มเติม</span></a>`;
  $('#tabbar').style.setProperty('--tabs', tabs.length + 1);
  $('#btn-settings').innerHTML = `${icon('settings')}<span class="label">ตั้งค่า</span>`;
  $('#btn-settings-m').innerHTML = icon('settings');
  $('#btn-quick').innerHTML = `${icon('plus')}<span class="label">สร้างใหม่</span>`;
  $('#quick-menu').innerHTML = [
    ['paste', 'clipboard', 'วางข้อความ → แปลงอัตโนมัติ', '#d9a21b', 'V'],
    ['task', 'checkSquare', 'งานใหม่', '#6366f1', 'N'],
    ['learn', 'bulb', 'วันนี้เรียนรู้อะไร', '#d9a21b', 'L'],
    ['portfolio', 'trophy', 'วางข้อความ → แฟ้มผลงาน', '#5b4bc4', 'P'],
    ['focus', 'clock', 'จับเวลาโฟกัส 25 นาที', '#10b981', 'F'],
    ['meeting', 'users', 'นัดประชุม', '#0ea5e9', 'M'],
    ['event', 'calendar', 'นัดหมาย / ตาราง', '#ec4899', 'E'],
    ['goal', 'target', 'เป้าหมาย', '#10b981', 'G'],
    ['shop', 'bag', 'ของฝากหิ้ว', '#ec4899', 'H'],
  ]
    .filter(([id]) => !QUICK_PAGE[id] || FEATURES.some((f) => f.id === QUICK_PAGE[id]))
    .map(
      ([id, ic, label, c, k]) =>
        `<button role="menuitem" data-quick="${id}"><span class="menu-ico" style="--c:${c};--c-soft:color-mix(in srgb, ${c} 14%, transparent)">${icon(ic)}</span>${label}<kbd>${k}</kbd></button>`,
    )
    .join('');
}

function moveIndicators() {
  ['#nav', '#tabbar'].forEach((sel) => {
    const nav = $(sel);
    const a = nav.querySelector('a.active');
    const ind = nav.querySelector('.nav-indicator');
    if (!a || !ind) return;
    if (sel === '#nav') ind.style.transform = `translateY(${a.offsetTop}px)`;
    else {
      ind.style.width = a.offsetWidth + 'px';
      ind.style.transform = `translateX(${a.offsetLeft - 6}px)`;
    }
  });
}

function updateBadge() {
  const n = overdueCount();
  $$('.badge').forEach((b) => {
    b.hidden = !n;
    b.textContent = n;
  });
}

function updateHeader() {
  if (!active) return;
  $('#page-title').textContent = active.feature.label;
  $('#page-sub').textContent = active.feature.subtitle?.() || '';
}

// ---------- routing ----------
function route() {
  const id = location.hash.replace(/^#\/?/, '') || 'dashboard';
  // หน้าที่ซ่อนจากเมนูยังเปิดได้ (เช่น จากผลการค้นหา)
  const feature = ALL_FEATURES.find((f) => f.id === id) || dashboard;
  if (active?.feature === feature) return;

  active?.instance?.unmount?.();
  // ใช้ container ใหม่ทุกครั้งที่เปลี่ยนหน้า: listener ของหน้าเดิมจะไม่ค้าง
  // (ถ้าใช้ตัวเดิม การเข้าหน้าเดิมซ้ำจะทำให้กดครั้งเดียวทำงานซ้ำหลายรอบ)
  const fresh = viewEl.cloneNode(false);
  viewEl.replaceWith(fresh);
  viewEl = fresh;
  viewEl.classList.remove('view-enter');
  viewEl.dataset.view = feature.id;

  active = { feature, instance: null };
  active.instance = feature.mount(viewEl, { navigate });
  void viewEl.offsetWidth;
  viewEl.firstElementChild?.classList.add('view-enter');

  $$('[data-route]').forEach((a) => a.classList.toggle('active', a.dataset.route === feature.id));
  $('#tabbar [data-more]')?.classList.toggle('active', !MOBILE_TABS.includes(feature.id));
  moveIndicators();
  updateHeader();
  document.title = `${feature.label} · Life Planner`;
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

export function navigate(id) {
  location.hash = `#${id}`;
}

// ---------- เมนู "เพิ่มเติม" (มือถือ) ----------
function openMoreSheet() {
  const pages = FEATURES.filter((f) => !MOBILE_TABS.includes(f.id));
  const tools = [
    ['search', 'search', 'ค้นหา', '#0ea5e9'],
    ['afk', 'moon', 'โหมด AFK', '#8b5cf6'],
    ['weekly', 'chart', 'สรุปสัปดาห์', '#10b981'],
    ['settings', 'settings', 'ตั้งค่า', '#64748b'],
  ];
  const tile = (attr, ic, label, c, isActive = false, i = 0) =>
    `<button type="button" class="more-tile${isActive ? ' active' : ''}" ${attr} style="--c:${c};--i:${i}"><span>${icon(ic)}</span>${label}</button>`;
  const colors = { schedule: '#ec4899', goals: '#10b981', portfolio: '#d9a21b', shopping: '#e11d48' };
  openModal({
    title: 'เมนูเพิ่มเติม',
    size: 460,
    body: `<div class="more-grid">${pages.map((f, i) => tile(`data-go="${f.id}"`, f.icon, f.label, colors[f.id] || '#5b4bc4', active?.feature === f, i)).join('')}
      ${tools.map(([id, ic, label, c], i) => tile(`data-tool="${id}"`, ic, label, c, false, pages.length + i)).join('')}</div>`,
    onMount(root, close) {
      root.addEventListener('click', (e) => {
        const go = e.target.closest('[data-go]')?.dataset.go;
        const tool = e.target.closest('[data-tool]')?.dataset.tool;
        if (!go && !tool) return;
        close();
        if (go) return navigate(go);
        setTimeout(() => {
          if (tool === 'search') openSearch({ navigate });
          if (tool === 'afk') startAfk();
          if (tool === 'weekly') openWeekly();
          if (tool === 'settings') openSettings();
        }, 230);
      });
    },
  });
}

// ---------- quick add menu ----------
function setupQuickMenu() {
  const btn = $('#btn-quick');
  const menu = $('#quick-menu');
  const toggle = (open) => {
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', open);
  };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggle(menu.hidden);
  });
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !e.target.closest('.quick-add')) toggle(false);
  });
  menu.addEventListener('click', (e) => {
    const q = e.target.closest('[data-quick]')?.dataset.quick;
    if (!q) return;
    toggle(false);
    quickCreate(q);
  });
}

function quickCreate(kind) {
  if (kind === 'paste') return openSmartPaste('', { navigate });
  if (kind === 'focus') return focusActive() ? toast('กำลังจับเวลาอยู่ แตะนาฬิกามุมล่างเพื่อดู', { icon: '⏱️' }) : startFocus();
  if (kind === 'learn') return openLearn();
  if (kind === 'portfolio') return openPortfolioPaste();
  if (kind === 'task') openTaskForm();
  if (kind === 'event') openEventForm();
  if (kind === 'meeting') openEventForm(null, { isMeeting: true });
  if (kind === 'goal') openGoalForm();
  if (kind === 'shop') openShopForm();
}

/** ไปหน้าเรียนรู้แล้วเริ่มพิมพ์ได้เลย */
function openLearn() {
  if (active?.feature.id !== 'learn') navigate('learn');
  setTimeout(() => active?.instance?.focusInput?.(), active?.feature.id === 'learn' ? 0 : 380);
}

// ---------- theme ----------
function renderThemeBtn() {
  $('#btn-theme').innerHTML = icon(isDark() ? 'sun' : 'moon');
  $('#btn-theme').title = isDark() ? 'โหมดสว่าง' : 'โหมดมืด';
}
function toggleTheme() {
  const next = isDark() ? 'light' : 'dark';
  store.setSettings({ theme: next });
  applyTheme(next);
  renderThemeBtn();
  $('#btn-theme').animate(
    [{ transform: 'rotate(-90deg) scale(0.6)', opacity: 0 }, { transform: 'none', opacity: 1 }],
    { duration: 450, easing: 'cubic-bezier(0.34,1.56,0.64,1)' },
  );
}

// ---------- keyboard shortcuts ----------
function setupShortcuts() {
  document.addEventListener('keydown', (e) => {
    // ค้นหา: Ctrl/Cmd + K (ใช้ได้แม้กำลังพิมพ์อยู่)
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !isLocked()) {
      e.preventDefault();
      if (!document.getElementById('srch-q')) openSearch({ navigate });
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || isModalOpen() || isLocked()) return;
    if (e.key === '/' && !e.target.closest('input, textarea, select, [contenteditable]')) {
      e.preventDefault();
      return openSearch({ navigate });
    }
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    const k = e.key.toLowerCase();
    if (k === 'n') { e.preventDefault(); openTaskForm(); }
    else if (k === 'e') { e.preventDefault(); openEventForm(); }
    else if (k === 'm') { e.preventDefault(); openEventForm(null, { isMeeting: true }); }
    else if (k === 'v') { e.preventDefault(); openSmartPaste('', { navigate }); }
    else if (k === 'f') { e.preventDefault(); quickCreate('focus'); }
    else if (k === 'g') { e.preventDefault(); openGoalForm(); }
    else if (k === 'l') { e.preventDefault(); openLearn(); }
    else if (k === 'p') { e.preventDefault(); openPortfolioForm(); }
    else if (k === 'h') { e.preventDefault(); openShopForm(); }
    else if (k === 't') toggleTheme();
    else if (k === 'a') startAfk($('#btn-afk'));
    else if (/^[1-9]$/.test(k) && FEATURES[Number(k) - 1]) navigate(FEATURES[Number(k) - 1].id);
  });
}

// ---------- Google Calendar sync button ----------
function setupSyncButton() {
  const btn = $('#btn-sync');
  const render = () => {
    const st = gcalStatus();
    btn.hidden = !st.connected;
    if (!st.connected) return;
    btn.innerHTML = icon('repeat');
    btn.classList.toggle('spinning', st.state === 'syncing' || st.state === 'connecting');
    btn.classList.toggle('attention', st.state === 'needs-auth' || st.state === 'error');
    btn.title =
      st.state === 'needs-auth'
        ? 'แตะเพื่อเข้าสู่ระบบ Google และซิงก์'
        : st.state === 'error'
        ? `ซิงก์ไม่สำเร็จ: ${st.error}`
        : `Google Calendar · ซิงก์ล่าสุด ${timeAgo(store.state.settings.gcal.lastSync)}`;
  };
  btn.addEventListener('click', () => syncAll());
  onGcalChange(render);
  // เปิดแอปแล้วยังไม่มีสิทธิ์ Google: ชวนแตะซิงก์ (ต้องแตะเอง เพราะเบราว์เซอร์ไม่ให้เปิดหน้าล็อกอินเอง)
  setTimeout(() => {
    const st = gcalStatus();
    if (st.connected && st.state === 'needs-auth' && !isLocked())
      toast('แตะเพื่อดึงข้อมูลล่าสุดจากเครื่องอื่น', { icon: '🔄', action: 'ซิงก์', duration: 9000, onAction: () => syncAll() });
  }, 2600);
  store.subscribe((c) => c.type === 'settings' || c.type === 'sync' ? render() : null);
  render();
}

// ---------- วางข้อความ / แชร์มาจากแอปอื่น ----------
function setupSmartPaste() {
  // วางข้อความ (Ctrl/Cmd+V หรือกดค้างแล้ววาง) ตรงไหนก็ได้ที่ไม่ใช่ช่องกรอก
  document.addEventListener('paste', (e) => {
    if (isModalOpen() || isLocked()) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    const text = e.clipboardData?.getData('text/plain')?.trim();
    if (!text || text.length < 3) return;
    e.preventDefault();
    if (active?.feature.id === 'portfolio') return openPortfolioPaste(text);
    openSmartPaste(text, { navigate });
  });
}

/** Android: แชร์ข้อความจาก LINE ฯลฯ มาที่ Planner (manifest share_target) */
function sharedText() {
  const q = new URLSearchParams(location.search);
  const parts = ['title', 'text', 'url'].map((k) => q.get(k)).filter(Boolean);
  if (!parts.length) return '';
  history.replaceState(null, '', location.pathname + location.hash);
  return [...new Set(parts)].join('\n');
}

/** ซิงก์ทั้งหมด: ปฏิทิน Google + ข้อมูลระหว่างเครื่อง (Drive) */
async function syncAll() {
  try {
    const cal = await syncNow({ interactive: true });
    let data = null;
    if (store.state.settings.backup.auto) data = await syncData({ interactive: true });
    const n = (cal ? cal.added + cal.updated + cal.removed : 0) + (data ? data.added + data.updated + data.removed : 0);
    let extra = '';
    if (notionReady()) {
      try {
        const r = await syncNotion({ manual: true });
        if (r.sent) extra = ` · ส่งไป Notion ${r.sent} รายการ`;
      } catch (e) {
        extra = ` · Notion: ${e.message}`;
      }
    }
    toast((n ? `ซิงก์แล้ว: อัปเดต ${n} รายการ` : 'ซิงก์แล้ว ข้อมูลตรงกันทุกเครื่อง') + extra, { icon: '🔄' });
  } catch (e) {
    toast(e.message, { icon: '⚠️', action: 'ตั้งค่า', onAction: () => openSettings({ focusGcal: true }) });
  }
}

// ---------- ความปลอดภัยของข้อมูล ----------
function setupDataSafety() {
  // บันทึกไม่สำเร็จ (เช่น พื้นที่เต็ม): แจ้งผู้ใช้ (ไม่เกินนาทีละครั้ง)
  let lastErr = 0;
  onSaveError(() => {
    if (Date.now() - lastErr < 60000) return;
    lastErr = Date.now();
    toast('บันทึกข้อมูลไม่สำเร็จ พื้นที่ในเครื่องอาจเต็ม', { icon: '⚠️', action: 'ดูพื้นที่', onAction: () => openSettings(), duration: 8000 });
  });
  // ไม่ได้สำรองนาน: ชวนสำรอง (หลังเปิดแอปสักพัก)
  setTimeout(async () => {
    if (isLocked()) return;
    const { checkBackupReminder } = await import('./features/dataSafety.js');
    checkBackupReminder({ onBackup: () => syncAll(), onOpenSettings: () => openSettings() });
  }, 7000);
}

// ---------- boot ----------
function init() {
  splashStep(35, 'กำลังโหลดข้อมูล…');
  applyTheme();
  buildNav();
  renderThemeBtn();
  setupQuickMenu();
  setupShortcuts();

  $('#btn-theme').addEventListener('click', toggleTheme);
  $('#tabbar').addEventListener('click', (e) => {
    if (!e.target.closest('[data-more]')) return;
    e.preventDefault();
    openMoreSheet();
  });
  $('#btn-search').insertAdjacentHTML('beforebegin', '<button class="icon-btn" id="btn-afk" type="button" aria-label="โหมด AFK (ไม่อยู่ที่โต๊ะ)" title="โหมด AFK (A)"><span>AFK</span></button>');
  $('#btn-afk').addEventListener('click', (e) => startAfk(e.currentTarget));
  $('#btn-search').innerHTML = icon('search');
  $('#btn-search').addEventListener('click', () => openSearch({ navigate }));
  $('#btn-settings').addEventListener('click', () => openSettings());
  $('#btn-settings-m').addEventListener('click', () => openSettings());
  setupPWA({ onSuggestInstall: () => openSettings({ focusInstall: true }) });
  setupGcal();
  setupDrive();
  setupLock();
  setupSmartPaste();
  setupNotify();
  setupFocus();
  setupNotion();
  setupAfk();
  setupDataSafety();
  // ล้างรูปชัดในเครื่องที่ไม่มีผลงานไหนใช้แล้ว (หลังเปิดแอปสักพัก)
  setTimeout(async () => {
    const { cleanupPhotos } = await import('./core/photoStore.js');
    const used = new Set();
    (store.state.portfolio || []).forEach((p) => (p.files || []).forEach((f) => {
      if (f.id) used.add(`d:${f.id}`);
      if (f.pid) used.add(`l:${f.pid}`);
    }));
    // รูปสินค้าในรายการหิ้วของ
    (store.state.shopping || []).forEach((i) => (i.photos || []).forEach((f) => f.pid && used.add(`l:${f.pid}`)));
    cleanupPhotos(used);
  }, 20000);
  setupSyncButton();

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderThemeBtn);

  store.subscribe((change) => {
    if (change.type === 'settings') renderThemeBtn();
    // เปลี่ยนเมนูที่ใช้ (ตั้งค่า หรือซิงก์จากอีกเครื่อง): วาดเมนูใหม่
    if ((change.type === 'settings' || change.type === 'merge' || change.type === 'reset') && navSig() !== lastNav) {
      applyNavCfg();
      buildNav();
      if (active) {
        $$('[data-route]').forEach((a) => a.classList.toggle('active', a.dataset.route === active.feature.id));
        $('#tabbar [data-more]')?.classList.toggle('active', !MOBILE_TABS.includes(active.feature.id));
      }
      requestAnimationFrame(moveIndicators);
    }
    active?.instance?.update?.(change);
    updateBadge();
    updateHeader();
  });

  let rz;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      moveIndicators();
      active?.instance?.onResize?.();
    }, 100);
  });

  window.addEventListener('hashchange', route);
  splashStep(70, 'กำลังจัดตารางวันนี้…');
  route();
  updateBadge();
  // fonts can change nav metrics after load
  const fontsReady = Promise.race([document.fonts?.ready || Promise.resolve(), new Promise((r) => setTimeout(r, 2500))]);
  fontsReady.then(() => {
    splashStep(90, 'เกือบเสร็จแล้ว…');
    const shared = sharedText();
    hideSplash(() => {
      if (shared) setTimeout(() => openSmartPaste(shared, { navigate }), 300);
      // เล่น animation ของหน้าแรกอีกครั้งตอนเปิดเข้าแอป
      const first = viewEl.firstElementChild;
      if (first) {
        first.classList.remove('view-enter');
        void first.offsetWidth;
        first.classList.add('view-enter');
      }
      document.querySelector('.app')?.classList.add('app-reveal');
      moveIndicators();
    });
  });
  document.fonts?.ready.then(() => {
    moveIndicators();
    active?.instance?.onResize?.();
  });
}

// รอข้อมูลจาก IndexedDB ก่อนเริ่มแอป (ถ้ามีปัญหาก็เริ่มด้วยข้อมูลที่มี)
storeReady.then(init, init);
