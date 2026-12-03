// ==========================================================
// shopping.js — รายการหิ้วของ (เพื่อนฝากซื้อ): คำนวณเงิน เยน→บาท, แยกข้อความที่วางจากแชท, ข้อความสรุปส่งเพื่อน
//
// ไม่ผูกกับที่เก็บข้อมูล: แอปที่ใช้ต้องเรียก setShopSource() ก่อน
//   - Life Planner → js/core/shopSourcePlanner.js (ข้อมูลอยู่ใน store ของ Planner ซิงก์ Drive ได้)
//   - แอปหิ้วของแยก (/hiw/) → hiw/data.js (ข้อมูลของแอปเอง)
// source = { items(), find(id), settings(), setSettings(obj), add(data), addMany(list), update(id, patch),
//            remove(id) -> snap, restore(snap), renameFriend(from, to, friends) }
// ==========================================================
import { parsePromptPayId } from './promptpay.js';

let src = null;
export function setShopSource(s) {
  src = s;
}
export const shopSrc = () => {
  if (!src) throw new Error('ยังไม่ได้ตั้งที่เก็บข้อมูลหิ้วของ (setShopSource)');
  return src;
};

export const STATUSES = [
  { id: 'todo', label: 'ยังไม่ซื้อ', emoji: '⏳', color: '#c98a0b' },
  { id: 'bought', label: 'ซื้อแล้ว', emoji: '✅', color: '#16a34a' },
  { id: 'none', label: 'ไม่มีของ', emoji: '❌', color: '#e11d48' },
];
export const shopStatus = (id) => STATUSES.find((s) => s.id === id) || STATUSES[0];

/** ย่าน/เมืองที่มักแวะซื้อของในฮอกไกโด (เลือกได้เร็ว ๆ ตอนเพิ่มของ) */
export const AREAS = ['ซัปโปโร', 'โอตารุ', 'ฮาโกดาเตะ', 'ฟุราโนะ · บิเอ', 'อาซาฮิกาวะ', 'สนามบินชิโตเสะ', 'ที่ไหนก็ได้'];

/** ร้านที่มักใช้ซื้อของฝาก (คำแนะนำในช่องกรอก) */
export const STORES = [
  'Don Quijote (ดองกี้)', 'Matsumoto Kiyoshi', 'Sundrug', 'Tsuruha Drug', 'Daimaru', 'Uniqlo', 'GU', 'Daiso',
  'Loft', 'Muji', 'Pokémon Center', 'LeTAO', 'Rokkatei', 'Kitakaro', 'Royce\'', 'Ishiya (Shiroi Koibito Park)',
  'ร้านในสนามบินชิโตเสะ', 'ร้านสะดวกซื้อ', 'ซูเปอร์มาร์เก็ต',
];

/** ของฝากยอดนิยมจากฮอกไกโด (คำแนะนำในช่องชื่อของ) */
export const SUGGEST = [
  'Shiroi Koibito (ชิโรอิ โคอิบิโตะ)', 'Royce\' Nama Chocolate', 'Royce\' Potato Chip Chocolate', 'LeTAO Double Fromage',
  'Rokkatei Marusei Butter Sandwich', 'Jaga Pokkuru', 'Kitakaro Baumkuchen', 'Kit Kat รสเมลอนฮอกไกโด',
  'เยลลี่เมลอนยูบาริ', 'Calbee Jagarico', 'Sapporo Classic (เบียร์)', 'ราเมงซัปโปโร (กึ่งสำเร็จรูป)',
  'นมฮอกไกโด / ขนมนม', 'น้ำหอมลาเวนเดอร์ฟุราโนะ', 'Rohto ยาหยอดตา', 'Kao Megrhythm แผ่นแปะตาอุ่น',
];

export const shopCfg = () => {
  const s = shopSrc().settings() || {};
  return {
    trip: s.trip || 'ฮอกไกโด',
    rate: Number(s.rate) > 0 ? Number(s.rate) : 0.22, // 1 เยน = กี่บาท
    feePct: Number(s.feePct) > 0 ? Number(s.feePct) : 0, // ค่าหิ้ว (% ของราคาของ)
    friends: s.friends && typeof s.friends === 'object' ? s.friends : {},
    ppId: s.ppId || '', // เลขพร้อมเพย์ของคนหิ้ว (รับเงินจากเพื่อน)
    ppName: s.ppName || '', // ชื่อบัญชี (แสดงให้เพื่อนเห็น)
  };
};

/** ข้อมูลของเพื่อนแต่ละคน: มัดจำ / จ่ายครบ / ส่งของแล้ว */
export const friendInfo = (name) => ({ deposit: 0, paid: false, delivered: false, ...(shopCfg().friends[name] || {}) });

export function setFriendInfo(name, patch) {
  const c = shopCfg();
  shopSrc().setSettings({ ...shopSrc().settings(), friends: { ...c.friends, [name]: { ...friendInfo(name), ...patch } } });
}

export const items = () => shopSrc().items() || [];
export const friendNames = () => [...new Set(items().map((i) => i.friend || 'ไม่ระบุชื่อ'))];

const nf = new Intl.NumberFormat('en-US');
export const yen = (n) => `¥${nf.format(Math.round(n || 0))}`;
export const baht = (n) => `฿${nf.format(Math.ceil(n || 0))}`;
export const toBaht = (y) => (y || 0) * shopCfg().rate;
export const lineYen = (it) => (Number(it.price) || 0) * (Number(it.qty) || 1);

/**
 * ยอดของรายการชุดหนึ่ง (ไม่นับของที่ "ไม่มีของ")
 * yenAll/bahtAll = ยอดทั้งหมด (ประมาณการ), bought = ที่ซื้อแล้ว, noPrice = ยังไม่ใส่ราคา
 */
export function totals(list) {
  const c = shopCfg();
  const live = list.filter((i) => i.status !== 'none');
  const yenAll = live.reduce((a, i) => a + lineYen(i), 0);
  const yenBought = live.filter((i) => i.status === 'bought').reduce((a, i) => a + lineYen(i), 0);
  const goods = yenAll * c.rate;
  const fee = goods * (c.feePct / 100);
  return {
    count: list.length,
    pieces: live.reduce((a, i) => a + (Number(i.qty) || 1), 0),
    bought: list.filter((i) => i.status === 'bought').length,
    todo: list.filter((i) => i.status === 'todo').length,
    none: list.filter((i) => i.status === 'none').length,
    noPrice: live.filter((i) => !(Number(i.price) > 0)).length,
    yenAll,
    yenBought,
    goods: Math.ceil(goods),
    fee: Math.ceil(fee),
    total: Math.ceil(goods) + Math.ceil(fee),
  };
}

/** ยอดของเพื่อนคนหนึ่ง + มัดจำ + คงเหลือ */
export function friendSummary(name) {
  const list = items().filter((i) => (i.friend || 'ไม่ระบุชื่อ') === name);
  const t = totals(list);
  const f = friendInfo(name);
  const deposit = Number(f.deposit) || 0;
  return { name, list, ...t, ...f, deposit, due: f.paid ? 0 : Math.max(0, t.total - deposit) };
}

// ---------- วางรายการจากแชท ----------
const UNITS = 'ชิ้น|กล่อง|ห่อ|ถุง|อัน|ขวด|แพ็ค|แพค|ซอง|กระป๋อง|หลอด|ตลับ|ชุด|คู่|ตัว|เล่ม|แผ่น|pcs?|box(?:es)?|packs?';
const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
const arabic = (s) => s.replace(/[๐-๙]/g, (d) => THAI_DIGITS.indexOf(d));

/** แยกบรรทัดเดียว: "Royce ช็อกโกแลต 2 กล่อง ¥800" -> { title, qty, price, note } */
export function parseLine(raw) {
  let s = arabic(String(raw || '')).trim();
  s = s.replace(/^\s*(?:[-*•·▪️✅⏳☐□]+|\d{1,2}[.)]\s)\s*/u, '').trim();
  if (!s) return null;
  let price = null;
  let qty = 1;
  // ราคา: ¥1,200 / 1200 เยน / 1200yen
  s = s.replace(/(?:[¥￥]\s?([\d,]+))|(?:([\d,]+)\s?(?:เยน|yen|円))/i, (_, a, b) => {
    price = Number(String(a || b).replace(/,/g, '')) || null;
    return ' ';
  });
  // จำนวน: x2 / ×2 / 2 กล่อง / *2
  s = s.replace(new RegExp(`(?:^|\\s)[x×*]\\s?(\\d{1,3})(?=\\s|$)|(\\d{1,3})\\s?(?:${UNITS})(?=\\s|$|[,.)])`, 'i'), (_, a, b) => {
    qty = Number(a || b) || 1;
    return ' ';
  });
  // หมายเหตุในวงเล็บ / หลังขีด
  let note = '';
  s = s.replace(/\(([^)]+)\)\s*$/, (_, n) => {
    note = n.trim();
    return ' ';
  });
  const title = s.replace(/\s{2,}/g, ' ').replace(/[\s,:;-]+$/, '').trim();
  if (!title) return null;
  return { title: title.slice(0, 140), qty: Math.min(qty, 999), price, note };
}

/** ส่งข้อความเข้า LINE: มือถือเปิดแอป LINE ให้เลือกห้องแชท */
export function shareLine(text) {
  const url = `https://line.me/R/share?text=${encodeURIComponent(text)}`;
  const w = window.open(url, '_blank', 'noopener');
  if (!w) location.href = url;
}

export const parseList = (text) => String(text || '').split(/\r?\n/).map(parseLine).filter(Boolean);

// ---------- ข้อความสรุปส่งเพื่อน ----------
export function friendText(name) {
  const c = shopCfg();
  const s = friendSummary(name);
  const lines = s.list.map((i) => {
    const st = shopStatus(i.status).emoji;
    const q = Number(i.qty) > 1 ? ` x${i.qty}` : '';
    const p = Number(i.price) > 0 && i.status !== 'none' ? ` · ${yen(lineYen(i))} (${baht(toBaht(lineYen(i)))})` : i.status === 'none' ? ' · ไม่มีของ' : '';
    return `${st} ${i.title}${q}${p}${i.note ? `\n    ↳ ${i.note}` : ''}`;
  });
  const out = [`🛍️ รายการฝากหิ้วจาก${c.trip} — ${name}`, '', ...lines, ''];
  out.push(`รวมค่าของ ${yen(s.yenAll)} ≈ ${baht(s.goods)} (เรท ${c.rate} บาท/เยน)`);
  if (c.feePct) out.push(`ค่าหิ้ว ${c.feePct}%: ${baht(s.fee)}`);
  out.push(`💰 ยอดรวม ${baht(s.total)}`);
  if (s.deposit) out.push(`มัดจำแล้ว ${baht(s.deposit)}`);
  out.push(s.paid ? '✔️ ชำระครบแล้ว ขอบคุณครับ 🙏' : `👉 คงเหลือ ${baht(s.due)}`);
  const pp = parsePromptPayId(c.ppId);
  if (!s.paid && s.due > 0 && pp) out.push(`💳 โอนพร้อมเพย์: ${pp.label}${c.ppName ? ` (${c.ppName})` : ''}`);
  if (s.noPrice) out.push(`(ยังไม่ใส่ราคา ${s.noPrice} รายการ ยอดอาจเปลี่ยน)`);
  return out.join('\n');
}

// ---------- ปลอดภาษี (免税) ----------
// ญี่ปุ่น: ร้านเดียวกัน วันเดียวกัน ยอดก่อนภาษีตั้งแต่ ¥5,000 (≈ ¥5,500 รวม VAT 10%)
// ตั้งแต่ 1 พ.ย. 2026 ใช้ระบบคืนเงิน: จ่ายราคารวมภาษีที่ร้าน แล้วขอคืนตอนออกจากญี่ปุ่น
// ราคาที่จดในแอปถือเป็นราคารวมภาษี (ป้ายราคาในญี่ปุ่นแสดงราคารวมภาษี)
export const TAXFREE_MIN = 5000;
const VAT = 0.1; // ภาษีทั่วไป 10%
export function taxFreeCheck(yenWithTax) {
  return {
    ok: Math.round(yenWithTax) * 10 >= TAXFREE_MIN * 11, // ก่อนภาษี ≥ ¥5,000 (คิดเป็นจำนวนเต็ม กันทศนิยมคลาด)
    short: Math.max(0, Math.ceil(TAXFREE_MIN * (1 + VAT) - yenWithTax)),
    refund: Math.floor((yenWithTax * VAT) / (1 + VAT)), // ประมาณ (ของกินภาษี 8% จะได้น้อยกว่านี้)
  };
}
const dayKey = (ts) => {
  const d = new Date(ts || Date.now());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const storeKey = (s) => String(s || '').trim().toLowerCase();

/**
 * สรุปปลอดภาษี
 *   bought: ซื้อแล้ว แยกร้าน+วัน → ได้สิทธิ์ไหม คืนได้ประมาณเท่าไร
 *   plan:   ของที่ยังไม่ซื้อ แยกร้าน (รวมที่ซื้อร้านนั้นไปแล้ววันนี้) → ถ้าซื้อวันเดียวกันจะครบไหม
 *   noStore: จำนวนของที่ยังไม่ซื้อและยังไม่ใส่ชื่อร้าน
 */
export function taxFreeInfo() {
  const live = items().filter((i) => i.status !== 'none' && Number(i.price) > 0 && String(i.store || '').trim());
  const today = dayKey();
  const bought = new Map();
  live.filter((i) => i.status === 'bought').forEach((i) => {
    const day = dayKey(i.boughtAt || i.createdAt);
    const k = `${storeKey(i.store)}|${day}`;
    if (!bought.has(k)) bought.set(k, { store: i.store.trim(), day, yen: 0, list: [] });
    const g = bought.get(k);
    g.yen += lineYen(i);
    g.list.push(i);
  });
  const plan = new Map();
  live.filter((i) => i.status === 'todo').forEach((i) => {
    const k = storeKey(i.store);
    if (!plan.has(k)) plan.set(k, { store: i.store.trim(), yen: 0, todayYen: bought.get(`${k}|${today}`)?.yen || 0, list: [] });
    const g = plan.get(k);
    g.yen += lineYen(i);
    g.list.push(i);
  });
  const withCheck = (g, total) => ({ ...g, total, ...taxFreeCheck(total) });
  const b = [...bought.values()].map((g) => withCheck(g, g.yen)).sort((x, y) => y.day.localeCompare(x.day) || y.yen - x.yen);
  const p = [...plan.values()].map((g) => withCheck(g, g.yen + g.todayYen)).sort((x, y) => y.ok - x.ok || x.short - y.short);
  return {
    bought: b,
    plan: p,
    refund: b.filter((g) => g.ok).reduce((a, g) => a + g.refund, 0),
    noStore: items().filter((i) => i.status === 'todo' && !String(i.store || '').trim()).length,
    today,
  };
}
