// ==========================================================
// hiw/data.js — ที่เก็บข้อมูลของแอป "หิ้วของ" (แยกจาก Life Planner)
// เก็บใน localStorage ของเครื่องนี้ (รูปชัดอยู่ใน IndexedDB 'hiw-photos')
// ==========================================================
import { uid } from '../js/core/utils.js';

const KEY = 'hiw.v1';
const defaults = () => ({ trip: 'ฮอกไกโด', rate: 0.22, feePct: 0, friends: {} });
const listeners = new Set();
let errorHandler = null;

function normalize(d = {}) {
  const items = (Array.isArray(d.items) ? d.items : []).filter((i) => i && i.title).map((i) => ({
    id: i.id || uid(),
    title: String(i.title),
    friend: i.friend || '',
    qty: Number(i.qty) > 0 ? Number(i.qty) : 1,
    price: Number(i.price) > 0 ? Number(i.price) : null,
    area: i.area || '',
    store: i.store || '',
    note: i.note || '',
    link: i.link || '',
    status: ['todo', 'bought', 'none'].includes(i.status) ? i.status : 'todo',
    boughtAt: i.boughtAt || null,
    photos: Array.isArray(i.photos) ? i.photos.filter((p) => p && p.thumb) : [],
    createdAt: i.createdAt || Date.now(),
  }));
  const settings = { ...defaults(), ...(d.settings || {}) };
  settings.friends = { ...(settings.friends || {}) };
  return { items, settings, theme: ['light', 'dark'].includes(d.theme) ? d.theme : 'auto' };
}

function load() {
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY) || '{}'));
  } catch (_) {
    return normalize();
  }
}

let state = load();

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    errorHandler?.(e);
  }
}

function emit(change = {}) {
  save();
  listeners.forEach((fn) => fn(change));
}

// เปิดแอปหลายแท็บ: อัปเดตตามแท็บอื่น
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  state = load();
  listeners.forEach((fn) => fn({ type: 'reload' }));
});

export const data = {
  get state() {
    return state;
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  onError(fn) {
    errorHandler = fn;
  },
  setTheme(theme) {
    state.theme = theme;
    emit({ type: 'theme' });
  },
  /** ข้อมูลสำรองทั้งหมด (ไฟล์ .json) */
  exportJSON() {
    return JSON.stringify({ app: 'hiwkhong', version: 1, exportedAt: new Date().toISOString(), items: state.items, settings: state.settings }, null, 1);
  },
  /**
   * รวมข้อมูลจากไฟล์ (ของแอปนี้ หรือไฟล์สำรองของ Life Planner ที่มี shopping)
   * รายการ id เดียวกันใช้ของในไฟล์ · คืนจำนวนที่เพิ่ม/อัปเดต
   */
  mergeFrom(raw) {
    const src = Array.isArray(raw?.items) ? raw : Array.isArray(raw?.shopping) ? { items: raw.shopping, settings: raw.settings?.shopping } : null;
    if (!src) throw new Error('ไฟล์นี้ไม่มีรายการหิ้วของ');
    const inc = normalize(src);
    let added = 0;
    let updated = 0;
    inc.items.forEach((it) => {
      const i = state.items.findIndex((x) => x.id === it.id);
      if (i < 0) {
        state.items.push(it);
        added++;
      } else {
        state.items[i] = it;
        updated++;
      }
    });
    if (src.settings) {
      state.settings = { ...state.settings, ...inc.settings, friends: { ...state.settings.friends, ...inc.settings.friends } };
    }
    emit({ type: 'reload' });
    return { added, updated };
  },
  clearAll() {
    state = normalize({ theme: state.theme });
    emit({ type: 'reload' });
  },
};

/** ที่เก็บข้อมูลสำหรับ js/core/shopping.js (setShopSource) */
export const shopSource = {
  items: () => state.items,
  find: (id) => state.items.find((i) => i.id === id),
  settings: () => state.settings,
  setSettings(s) {
    state.settings = { ...defaults(), ...s };
    emit({ type: 'settings' });
  },
  add(d) {
    const it = { id: uid(), createdAt: Date.now(), photos: [], ...d };
    state.items.push(it);
    emit({ type: 'add', id: it.id });
    return it;
  },
  addMany(list) {
    state.items.push(...list);
    emit({ type: 'add' });
  },
  update(id, patch) {
    const it = state.items.find((i) => i.id === id);
    if (!it) return null;
    Object.assign(it, patch);
    emit({ type: 'update', id });
    return it;
  },
  remove(id) {
    const idx = state.items.findIndex((i) => i.id === id);
    if (idx < 0) return null;
    const [item] = state.items.splice(idx, 1);
    emit({ type: 'remove', id });
    return { idx, item };
  },
  restore(snap) {
    if (!snap) return;
    state.items.splice(Math.min(snap.idx, state.items.length), 0, snap.item);
    emit({ type: 'add', id: snap.item.id });
  },
  renameFriend(from, to, friends) {
    state.items.forEach((i) => (i.friend || 'ไม่ระบุชื่อ') === from && (i.friend = to));
    state.settings = { ...state.settings, friends };
    emit({ type: 'update' });
  },
};
