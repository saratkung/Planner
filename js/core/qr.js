// ==========================================================
// qr.js — สร้าง QR Code ในเครื่อง (ไม่ต้องใช้เน็ต) สำหรับ QR พร้อมเพย์
// โหมด byte, ระดับแก้ข้อผิดพลาด M, เวอร์ชัน 1–9 (ข้อความยาวได้ถึง 180 ไบต์ — พร้อมเพย์ใช้ไม่ถึง 100)
// ตามมาตรฐาน ISO/IEC 18004
// ==========================================================

// ระดับ M: [จำนวน EC ต่อบล็อก, [จำนวนบล็อก, ไบต์ข้อมูลต่อบล็อก], ...]
const EC_M = [
  null,
  [10, [1, 16]],
  [16, [1, 28]],
  [26, [1, 44]],
  [18, [2, 32]],
  [24, [2, 43]],
  [16, [4, 27]],
  [18, [4, 31]],
  [22, [2, 38], [2, 39]],
  [22, [3, 36], [2, 37]],
];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];

const dataBytes = (v) => EC_M[v].slice(1).reduce((a, [n, k]) => a + n * k, 0);

// ---------- Reed–Solomon บน GF(256) ----------
function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}
function rsDivisor(deg) {
  const r = new Array(deg).fill(0);
  r[deg - 1] = 1;
  let root = 1;
  for (let i = 0; i < deg; i++) {
    for (let j = 0; j < deg; j++) {
      r[j] = gfMul(r[j], root);
      if (j + 1 < deg) r[j] ^= r[j + 1];
    }
    root = gfMul(root, 2);
  }
  return r;
}
function rsRemainder(data, div) {
  const r = new Array(div.length).fill(0);
  for (const b of data) {
    const f = b ^ r.shift();
    r.push(0);
    div.forEach((c, i) => (r[i] ^= gfMul(c, f)));
  }
  return r;
}

// ---------- ข้อมูล → codewords ----------
function codewords(bytes, v) {
  const cap = dataBytes(v);
  const bits = [];
  const put = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  put(0b0100, 4); // byte mode
  put(bytes.length, 8);
  bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; data.length < cap; pad ^= 0xec ^ 0x11) data.push(pad);

  // แบ่งบล็อก + EC แล้วสลับลำดับ (interleave)
  const [ecLen, ...groups] = EC_M[v];
  const div = rsDivisor(ecLen);
  const blocks = [];
  let k = 0;
  groups.forEach(([n, len]) => {
    for (let i = 0; i < n; i++) {
      const d = data.slice(k, k + len);
      k += len;
      blocks.push({ d, e: rsRemainder(d, div) });
    }
  });
  const out = [];
  const maxD = Math.max(...blocks.map((b) => b.d.length));
  for (let i = 0; i < maxD; i++) blocks.forEach((b) => i < b.d.length && out.push(b.d[i]));
  for (let i = 0; i < ecLen; i++) blocks.forEach((b) => out.push(b.e[i]));
  return out;
}

// ---------- วาดตาราง ----------
const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function build(v, cw, mask) {
  const size = v * 4 + 17;
  const m = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => {
    m[y][x] = dark;
    fn[y][x] = true;
  };
  // timing
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // finder (+ ขอบขาว)
  [[3, 3], [size - 4, 3], [3, size - 4]].forEach(([cx, cy]) => {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
  });
  // alignment
  const al = ALIGN[v];
  al.forEach((ay, i) =>
    al.forEach((ax, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }),
  );
  // format (ระดับ M = 00)
  const fmt = (() => {
    const d = mask; // (00 << 3) | mask
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    return ((d << 10) | r) ^ 0x5412;
  })();
  const fb = (i) => ((fmt >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) set(8, i, fb(i));
  set(8, 7, fb(6));
  set(8, 8, fb(7));
  set(7, 8, fb(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, fb(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, fb(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, fb(i));
  set(8, size - 8, true);
  // version info (v7+)
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const bits = (v << 12) | r;
    for (let i = 0; i < 18; i++) {
      const b = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const c = Math.floor(i / 3);
      set(a, c, b);
      set(c, a, b);
    }
  }
  // ข้อมูล (ซิกแซกจากมุมขวาล่าง)
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const up = ((right + 1) & 2) === 0;
        const y = up ? size - 1 - vert : vert;
        if (!fn[y][x]) {
          if (i < cw.length * 8) m[y][x] = ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
          i++;
          if (MASKS[mask](x, y)) m[y][x] = !m[y][x];
        }
      }
    }
  }
  return m;
}

// คะแนนความ "อ่านยาก" ของแต่ละ mask (ต่ำ = ดี)
function penalty(m) {
  const n = m.length;
  let p = 0;
  const lines = [];
  for (let y = 0; y < n; y++) lines.push(m[y]);
  for (let x = 0; x < n; x++) lines.push(m.map((r) => r[x]));
  const pat = [1, 0, 1, 1, 1, 0, 1];
  for (const l of lines) {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && l[i] === l[i - 1]) run++;
      else {
        if (run >= 5) p += run - 2;
        run = 1;
      }
    }
    for (let i = 0; i + 7 <= n; i++) {
      if (!pat.every((b, k) => l[i + k] === !!b)) continue;
      const before = i >= 4 && [1, 2, 3, 4].every((k) => !l[i - k]);
      const after = i + 11 <= n && [7, 8, 9, 10].every((k) => !l[i + k]);
      if (before || after) p += 40;
    }
  }
  let dark = 0;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (m[y][x]) dark++;
      if (x < n - 1 && y < n - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
    }
  const k = Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1;
  return p + Math.max(0, k) * 10;
}

/** ข้อความ → ตาราง QR (array ของแถว true = ดำ) · mask: บังคับลาย 0–7 (ปกติเลือกลายที่อ่านง่ายสุดให้เอง) */
export function qrMatrix(text, mask = null) {
  const bytes = [...new TextEncoder().encode(String(text))];
  let v = 1;
  while (v <= 9 && 12 + bytes.length * 8 > dataBytes(v) * 8) v++;
  if (v > 9) throw new Error('ข้อความยาวเกินไปสำหรับ QR');
  const cw = codewords(bytes, v);
  if (mask !== null) return build(v, cw, mask);
  let best = null;
  let bestP = Infinity;
  for (let k = 0; k < 8; k++) {
    const m = build(v, cw, k);
    const p = penalty(m);
    if (p < bestP) {
      best = m;
      bestP = p;
    }
  }
  return best;
}

/** วาด QR ลง canvas (มีขอบขาว 4 ช่องตามมาตรฐาน) */
export function qrCanvas(text, px = 8, { dark = '#000', light = '#fff' } = {}) {
  const m = qrMatrix(text);
  const q = 4;
  const n = m.length + q * 2;
  const c = document.createElement('canvas');
  c.width = c.height = n * px;
  const g = c.getContext('2d');
  g.fillStyle = light;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = dark;
  m.forEach((row, y) => row.forEach((on, x) => on && g.fillRect((x + q) * px, (y + q) * px, px, px)));
  return c;
}
