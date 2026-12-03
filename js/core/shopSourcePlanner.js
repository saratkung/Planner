// ==========================================================
// shopSourcePlanner.js — ให้หน้า "หิ้วของ" ใน Life Planner เก็บข้อมูลใน store ของ Planner
// (คอลเลกชัน shopping + settings.shopping → ซิงก์ระหว่างเครื่องผ่าน Google Drive ได้)
// ==========================================================
import { store } from './store.js';
import { setShopSource } from './shopping.js';

setShopSource({
  items: () => store.state.shopping || [],
  find: (id) => store.find('shopping', id),
  settings: () => store.state.settings.shopping || {},
  setSettings: (shopping) => store.setSettings({ shopping }),
  add: (data) => store.add('shopping', data),
  addMany: (list) => store.batch((s) => s.shopping.push(...list)),
  update: (id, patch) => store.update('shopping', id, patch),
  remove: (id) => store.remove('shopping', id),
  restore: (snap) => store.restore(snap),
  renameFriend: (from, to, friends) =>
    store.batch((s) => {
      s.shopping.forEach((i) => (i.friend || 'ไม่ระบุชื่อ') === from && (i.friend = to));
      s.settings.shopping = { ...s.settings.shopping, friends };
    }),
});
