// ==========================================================
// promptpay.js — ข้อความ QR พร้อมเพย์ (มาตรฐาน EMVCo / Thai QR Payment) พร้อมจำนวนเงิน
// รองรับ: เบอร์มือถือ (10 หลัก), เลขบัตรประชาชน/เลขผู้เสียภาษี (13 หลัก), e-Wallet ID (15 หลัก)
// ==========================================================
const tlv = (id, value) => `${id}${String(value.length).padStart(2, '0')}${value}`;

/** CRC-16/CCITT-FALSE (poly 0x1021, เริ่ม 0xFFFF) */
export function crc16(str) {
  let crc = 0xffff;
  for (const b of new TextEncoder().encode(str)) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** ตรวจ/จัดรูปเลขพร้อมเพย์ → { type, tag, value, label } หรือ null */
export function parsePromptPayId(raw) {
  const d = String(raw || '').replace(/[^\d]/g, '');
  if (/^0\d{9}$/.test(d)) return { type: 'phone', tag: '01', value: `0066${d.slice(1)}`, label: `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` };
  if (/^66\d{9}$/.test(d)) return { type: 'phone', tag: '01', value: `00${d}`, label: `0${d.slice(2, 4)}-${d.slice(4, 7)}-${d.slice(7)}` };
  if (/^\d{13}$/.test(d)) return { type: 'id', tag: '02', value: d, label: `${d[0]}-${d.slice(1, 5)}-${d.slice(5, 10)}-${d.slice(10, 12)}-${d[12]}` };
  if (/^\d{15}$/.test(d)) return { type: 'ewallet', tag: '03', value: d, label: d };
  return null;
}

/** ข้อความสำหรับสร้าง QR (amount เป็นบาท, ไม่ใส่ = ให้คนจ่ายกรอกเอง) */
export function promptPayPayload(id, amount) {
  const p = parsePromptPayId(id);
  if (!p) throw new Error('เลขพร้อมเพย์ไม่ถูกต้อง');
  const amt = Number(amount) > 0 ? (Math.round(Number(amount) * 100) / 100).toFixed(2) : '';
  let s = tlv('00', '01') + tlv('01', amt ? '12' : '11') + tlv('29', tlv('00', 'A000000677010111') + tlv(p.tag, p.value)) + tlv('53', '764');
  if (amt) s += tlv('54', amt);
  s += tlv('58', 'TH') + '6304';
  return s + crc16(s);
}
