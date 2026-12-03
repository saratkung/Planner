// ==========================================================
// shopForm.js — รายการหิ้วของ: เพิ่ม/แก้ของ, วางรายการจากแชท, ข้อมูลเพื่อน (มัดจำ/จ่ายครบ/ส่งของ), ตั้งค่าทริป
// ==========================================================
import { store } from '../core/store.js';
import { esc, uid, $, $$ } from '../core/utils.js';
import { openModal, confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { icon } from '../ui/icons.js';
import { segmented, bindSegmented } from '../ui/widgets.js';
import { removeWithUndo } from '../core/actions.js';
import {
  STATUSES, AREAS, STORES, SUGGEST, shopCfg, friendNames, friendInfo, setFriendInfo, friendSummary,
  friendText, parseList, yen, baht, toBaht,
} from '../core/shopping.js';
import { sendToLine } from './learnReport.js';
import { makeThumb } from './portfolioForm.js';
import { putPhoto, makePreview } from '../core/photoStore.js';
import { openLightbox } from '../ui/lightbox.js';

const MAX_PHOTOS = 4;

/** ดูรูปสินค้าเต็มจอ */
export function openShopPhotos(item, start = 0) {
  const photos = (item?.photos || []).filter((f) => f.thumb || f.pid);
  if (photos.length) openLightbox(photos.map((file) => ({ file, title: item.title })), start);
}

/** เก็บรูป: รูปย่อ (อยู่ในข้อมูล ซิงก์ทุกเครื่อง) + รูปชัด (เก็บในเครื่องนี้) */
async function addPhoto(file) {
  if (!/^image\//.test(file.type)) throw new Error('แนบได้เฉพาะไฟล์รูป');
  const pid = uid();
  const [thumb] = await Promise.all([makeThumb(file, 360, 0.7), makePreview(file).then((b) => putPhoto(`l:${pid}`, b))]);
  if (!thumb) throw new Error('อ่านรูปนี้ไม่ได้ ลองรูปอื่น');
  return { pid, thumb, name: file.name || 'รูปสินค้า' };
}

const opts = (list) => [...new Set(list)].map((v) => `<option value="${esc(v)}"></option>`).join('');
const allStores = () => [...STORES, ...(store.state.shopping || []).map((i) => i.store).filter(Boolean)];
const allAreas = () => [...AREAS, ...(store.state.shopping || []).map((i) => i.area).filter(Boolean)];

function friendChips(current = '') {
  const names = friendNames().filter((n) => n !== 'ไม่ระบุชื่อ');
  if (!names.length) return '';
  return `<div class="chips shp-pick" data-pick="friend">${names
    .map((n) => `<button type="button" class="chip${n === current ? ' active' : ''}" data-v="${esc(n)}">${esc(n)}</button>`)
    .join('')}</div>`;
}
const areaChips = (current = '') =>
  `<div class="chips shp-pick" data-pick="area">${AREAS.map((a) => `<button type="button" class="chip${a === current ? ' active' : ''}" data-v="${esc(a)}">${esc(a)}</button>`).join('')}</div>`;

/** กดชิปแล้วใส่ค่าในช่อง (กดซ้ำ = ล้าง) */
function bindPickers(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.shp-pick [data-v]');
    if (!b) return;
    const box = b.closest('[data-pick]');
    const input = $(`[name="${box.dataset.pick}"]`, root);
    const on = !b.classList.contains('active');
    $$('.chip', box).forEach((c) => c.classList.toggle('active', on && c === b));
    input.value = on ? b.dataset.v : '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  root.addEventListener('input', (e) => {
    const name = e.target.name;
    const box = name && $(`[data-pick="${name}"]`, root);
    if (box) $$('.chip', box).forEach((c) => c.classList.toggle('active', c.dataset.v === e.target.value));
  });
}

function shake(el) {
  el.classList.add('invalid', 'shake');
  setTimeout(() => el.classList.remove('shake'), 400);
  el.focus();
}

/** เพิ่ม / แก้ไขของหนึ่งรายการ */
export function openShopForm(item = null, preset = {}) {
  const isEdit = !!item;
  const it = { title: '', friend: '', qty: 1, price: '', store: '', area: '', note: '', link: '', status: 'todo', ...preset, ...(item || {}) };
  let status = it.status;
  let photos = [...(it.photos || [])];
  let busy = 0;

  const body = `
    <form class="form-grid" id="shp-form" novalidate>
      <div class="field">
        <label for="sf-title">ของที่ฝากซื้อ</label>
        <input class="input" id="sf-title" name="title" list="sf-suggest" placeholder="เช่น Shiroi Koibito 36 ชิ้น" value="${esc(it.title)}" maxlength="140" autocomplete="off" autofocus />
        <datalist id="sf-suggest">${opts(SUGGEST)}</datalist>
      </div>
      <div class="field">
        <label for="sf-friend">เพื่อนที่ฝาก</label>
        <input class="input" id="sf-friend" name="friend" list="sf-friends" placeholder="ชื่อเพื่อน" value="${esc(it.friend)}" maxlength="60" autocomplete="off" />
        <datalist id="sf-friends">${opts(friendNames().filter((n) => n !== 'ไม่ระบุชื่อ'))}</datalist>
        ${friendChips(it.friend)}
      </div>
      <div class="row">
        <div class="field">
          <label for="sf-qty">จำนวน</label>
          <div class="shp-qty">
            <button type="button" class="icon-btn" data-q="-1" aria-label="ลดจำนวน">−</button>
            <input class="input" id="sf-qty" name="qty" type="number" inputmode="numeric" min="1" max="999" value="${Number(it.qty) || 1}" />
            <button type="button" class="icon-btn" data-q="1" aria-label="เพิ่มจำนวน">${icon('plus')}</button>
          </div>
        </div>
        <div class="field">
          <label for="sf-price">ราคาต่อชิ้น (เยน)</label>
          <input class="input" id="sf-price" name="price" type="number" inputmode="numeric" min="0" step="1" placeholder="¥" value="${Number(it.price) > 0 ? it.price : ''}" />
        </div>
      </div>
      <p class="shp-calc" id="sf-calc" aria-live="polite"></p>
      <div class="field">
        <label for="sf-area">ซื้อที่ไหน <span class="muted">(เมือง/ย่าน)</span></label>
        <input class="input" id="sf-area" name="area" list="sf-areas" placeholder="เช่น ซัปโปโร" value="${esc(it.area)}" maxlength="60" autocomplete="off" />
        <datalist id="sf-areas">${opts(allAreas())}</datalist>
        ${areaChips(it.area)}
      </div>
      <div class="field">
        <label for="sf-store">ร้าน <span class="muted">(ถ้ามี)</span></label>
        <input class="input" id="sf-store" name="store" list="sf-stores" placeholder="เช่น Don Quijote, Matsumoto Kiyoshi" value="${esc(it.store)}" maxlength="80" autocomplete="off" />
        <datalist id="sf-stores">${opts(allStores())}</datalist>
      </div>
      <div class="field">
        <label for="sf-note">รายละเอียด <span class="muted">(สี ไซซ์ รสชาติ ของแทนถ้าหมด)</span></label>
        <textarea class="textarea" id="sf-note" name="note" rows="2" placeholder="เช่น ไซซ์ M สีกรม / ถ้าไม่มีเอารสช็อกโกแลตแทน">${esc(it.note)}</textarea>
      </div>
      <div class="field">
        <span class="field-label">รูปสินค้า <span class="muted">(ถ่ายหรือเลือกจากเครื่อง สูงสุด ${MAX_PHOTOS} รูป)</span></span>
        <div class="shp-photos" id="sf-photos"></div>
      </div>
      <div class="field">
        <label for="sf-link">ลิงก์รูปหรือสินค้า <span class="muted">(ถ้ามี)</span></label>
        <input class="input" id="sf-link" name="link" type="url" inputmode="url" placeholder="https://" value="${esc(it.link)}" maxlength="500" />
      </div>
      ${isEdit ? `<div class="field"><span class="field-label">สถานะ</span>${segmented(STATUSES.map((s) => ({ id: s.id, label: `${s.emoji} ${s.label}` })), status, { name: 'sfstatus', block: true })}</div>` : ''}
    </form>`;

  const footer = `
    ${isEdit ? `<button class="btn btn-danger" type="button" data-del>${icon('trash')}ลบ</button>` : ''}
    <span class="spacer"></span>
    ${isEdit ? '' : `<button class="btn btn-ghost" type="button" data-more>${icon('plus')}บันทึกแล้วเพิ่มต่อ</button>`}
    <button class="btn btn-primary" type="submit" form="shp-form">${icon('check')}${isEdit ? 'บันทึก' : 'เพิ่มในรายการ'}</button>`;

  openModal({
    title: isEdit ? '✏️ แก้ไขของฝาก' : '🛍️ เพิ่มของฝากหิ้ว',
    size: 560,
    body,
    footer,
    onMount(root, close) {
      const form = $('#shp-form', root);
      const qtyEl = $('#sf-qty', root);
      const priceEl = $('#sf-price', root);
      bindPickers(root);
      if (isEdit) bindSegmented($('[data-seg="sfstatus"]', root), (v) => (status = v));

      const calc = () => {
        const q = Math.max(1, Number(qtyEl.value) || 1);
        const p = Number(priceEl.value) || 0;
        $('#sf-calc', root).innerHTML = p
          ? `${icon('coins')}รวม <b>${yen(p * q)}</b> ≈ <b>${baht(toBaht(p * q))}</b> <span class="muted">(เรท ${shopCfg().rate})</span>`
          : `<span class="muted">${icon('coins')}ยังไม่รู้ราคาก็เว้นไว้ได้ ใส่ทีหลังตอนซื้อจริง</span>`;
      };
      qtyEl.addEventListener('input', calc);
      priceEl.addEventListener('input', calc);
      root.addEventListener('click', (e) => {
        const b = e.target.closest('[data-q]');
        if (!b) return;
        qtyEl.value = Math.min(999, Math.max(1, (Number(qtyEl.value) || 1) + Number(b.dataset.q)));
        calc();
      });
      calc();

      // ---------- รูปสินค้า ----------
      const photoBox = $('#sf-photos', root);
      const renderPhotos = () => {
        photoBox.innerHTML = `${photos
          .map((f, k) => `<div class="shp-ph"><button type="button" class="shp-ph-img" data-ph="${k}" aria-label="ดูรูปที่ ${k + 1}"><img src="${esc(f.thumb)}" alt="" /></button>
            <button type="button" class="shp-ph-rm" data-rmph="${k}" aria-label="ลบรูปที่ ${k + 1}">${icon('x')}</button></div>`)
          .join('')}${Array.from({ length: busy }, () => '<div class="shp-ph loading"><span class="lb-spin"></span></div>').join('')}${
          photos.length + busy < MAX_PHOTOS
            ? `<label class="shp-ph-add">${icon('image')}<span>${photos.length ? 'เพิ่มรูป' : 'ใส่รูป'}</span><input type="file" accept="image/*" multiple hidden data-phin /></label>`
            : ''
        }`;
      };
      const takeFiles = async (files) => {
        const list = [...files].filter((f) => /^image\//.test(f.type)).slice(0, MAX_PHOTOS - photos.length - busy);
        if (!list.length) return;
        busy += list.length;
        renderPhotos();
        for (const file of list) {
          try {
            photos.push(await addPhoto(file));
          } catch (err) {
            toast(err.message, { icon: '⚠️' });
          } finally {
            busy--;
            renderPhotos();
          }
        }
      };
      photoBox.addEventListener('change', (e) => {
        if (!e.target.matches('[data-phin]')) return;
        const files = [...e.target.files];
        e.target.value = '';
        takeFiles(files);
      });
      photoBox.addEventListener('click', (e) => {
        const rm = e.target.closest('[data-rmph]');
        if (rm) {
          photos.splice(Number(rm.dataset.rmph), 1);
          return renderPhotos();
        }
        const ph = e.target.closest('[data-ph]');
        if (ph) openShopPhotos({ title: form.elements.title.value || 'รูปสินค้า', photos }, Number(ph.dataset.ph));
      });
      // วางรูปที่คัดลอกมา (เช่นรูปจากแชท LINE บนคอม)
      root.addEventListener('paste', (e) => {
        const files = [...(e.clipboardData?.files || [])].filter((f) => /^image\//.test(f.type));
        if (!files.length) return;
        e.preventDefault();
        takeFiles(files);
      });
      renderPhotos();

      const save = (again = false) => {
        if (busy) return toast('รอให้รูปโหลดเสร็จก่อนนะครับ', { icon: '⏳' });
        const fd = new FormData(form);
        const title = String(fd.get('title')).trim();
        if (!title) return shake($('#sf-title', root));
        const data = {
          title,
          friend: String(fd.get('friend')).trim(),
          qty: Math.min(999, Math.max(1, Number(fd.get('qty')) || 1)),
          price: Number(fd.get('price')) > 0 ? Number(fd.get('price')) : null,
          area: String(fd.get('area')).trim(),
          store: String(fd.get('store')).trim(),
          note: String(fd.get('note')).trim(),
          link: String(fd.get('link')).trim(),
          photos: photos.map(({ pid, thumb, name }) => ({ pid, thumb, name })),
        };
        if (isEdit) {
          const was = item.status;
          store.update('shopping', item.id, { ...data, status, boughtAt: status === 'bought' ? (was === 'bought' ? item.boughtAt : Date.now()) : null });
          toast('บันทึกแล้ว', { icon: '💾' });
          return close();
        }
        store.add('shopping', { ...data, status: 'todo', boughtAt: null });
        if (!again) {
          toast(`เพิ่ม “${title}”${data.friend ? ` ของ${data.friend}` : ''} แล้ว`, { icon: '🛍️' });
          return close();
        }
        // เพิ่มต่อ: เก็บเพื่อน/สถานที่ไว้ ล้างช่องอื่น
        toast(`เพิ่ม “${title}” แล้ว ใส่ชิ้นต่อไปได้เลย`, { icon: '🛍️' });
        ['title', 'price', 'note', 'link', 'store'].forEach((n) => (form.elements[n].value = ''));
        qtyEl.value = 1;
        photos = [];
        renderPhotos();
        calc();
        $('#sf-title', root).focus();
      };
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        save(false);
      });
      $('[data-more]', root)?.addEventListener('click', () => save(true));
      $('[data-del]', root)?.addEventListener('click', () => {
        close();
        removeWithUndo('shopping', item.id, document.querySelector(`[data-shop="${item.id}"]`));
      });
    },
  });
}

/** วางรายการที่เพื่อนส่งมาในแชท: บรรทัดละ 1 ชิ้น */
export function openShopPaste(friend = '') {
  openModal({
    title: '📋 วางรายการจากแชท',
    size: 560,
    body: `
      <form class="form-grid" id="shpf-paste" novalidate>
        <div class="field">
          <label for="sp-friend">ของใคร</label>
          <input class="input" id="sp-friend" name="friend" list="sp-friends" placeholder="ชื่อเพื่อน" value="${esc(friend)}" maxlength="60" autocomplete="off" />
          <datalist id="sp-friends">${opts(friendNames().filter((n) => n !== 'ไม่ระบุชื่อ'))}</datalist>
          ${friendChips(friend)}
        </div>
        <div class="field">
          <label for="sp-text">รายการ <span class="muted">(บรรทัดละ 1 อย่าง)</span></label>
          <textarea class="textarea" id="sp-text" name="text" rows="7" placeholder="Shiroi Koibito 2 กล่อง\nRoyce ช็อกโกแลตนม x3\nยาหยอดตา Rohto ¥1,200 (สีชมพู)\nKit Kat เมลอน"></textarea>
          <p class="muted shp-hint">ใส่จำนวนได้แบบ “2 กล่อง” หรือ “x2” · ราคา “¥800” หรือ “800 เยน” · รายละเอียดในวงเล็บท้ายบรรทัด</p>
        </div>
        <div class="field">
          <label for="sp-area">ซื้อที่ไหน <span class="muted">(ใช้กับทุกรายการ ถ้ามี)</span></label>
          <input class="input" id="sp-area" name="area" placeholder="เช่น สนามบินชิโตเสะ" maxlength="60" autocomplete="off" />
          ${areaChips()}
        </div>
        <div id="sp-preview" class="shp-preview" aria-live="polite"></div>
      </form>`,
    footer: `<span class="spacer"></span>
      <button class="btn btn-ghost" type="button" data-close>ยกเลิก</button>
      <button class="btn btn-primary" type="submit" form="shpf-paste" id="sp-ok" disabled>${icon('check')}เพิ่มรายการ</button>`,
    onMount(root, close) {
      const form = $('#shpf-paste', root);
      bindPickers(root);
      const preview = () => {
        const list = parseList(form.elements.text.value);
        $('#sp-ok', root).disabled = !list.length;
        $('#sp-ok', root).innerHTML = `${icon('check')}เพิ่ม ${list.length || ''} รายการ`;
        $('#sp-preview', root).innerHTML = list.length
          ? `<p class="field-label">จะเพิ่ม ${list.length} รายการ</p><ul>${list
              .map((i) => `<li><b>${esc(i.title)}</b>${i.qty > 1 ? ` <span class="tag accent">x${i.qty}</span>` : ''}${i.price ? ` <span class="tag">${yen(i.price)}</span>` : ''}${i.note ? ` <span class="muted">· ${esc(i.note)}</span>` : ''}</li>`)
              .join('')}</ul>`
          : '';
      };
      form.elements.text.addEventListener('input', preview);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const list = parseList(form.elements.text.value);
        if (!list.length) return shake(form.elements.text);
        const who = form.elements.friend.value.trim();
        const area = form.elements.area.value.trim();
        const now = Date.now();
        store.batch((s) => {
          list.forEach((i, n) =>
            s.shopping.push({ id: uid(), createdAt: now + n, friend: who, area, store: '', link: '', status: 'todo', boughtAt: null, ...i }),
          );
        });
        toast(`เพิ่ม ${list.length} รายการ${who ? ` ของ${who}` : ''} แล้ว`, { icon: '📋' });
        close();
      });
    },
  });
}

/** ข้อมูลเพื่อน: มัดจำ จ่ายครบ ส่งของแล้ว เปลี่ยนชื่อ และส่งสรุปทาง LINE */
export function openFriendSheet(name) {
  const f = friendInfo(name);
  const s = friendSummary(name);
  openModal({
    title: `👤 ${esc(name)}`,
    size: 480,
    body: `
      <form class="form-grid" id="shp-friend" novalidate>
        <div class="shp-sum">
          <div><span class="muted">ค่าของ</span><b>${yen(s.yenAll)}</b><small>≈ ${baht(s.goods)}</small></div>
          ${shopCfg().feePct ? `<div><span class="muted">ค่าหิ้ว ${shopCfg().feePct}%</span><b>${baht(s.fee)}</b></div>` : ''}
          <div><span class="muted">ยอดรวม</span><b>${baht(s.total)}</b></div>
        </div>
        ${name === 'ไม่ระบุชื่อ' ? '' : `<div class="field">
          <label for="ff-name">ชื่อ</label>
          <input class="input" id="ff-name" name="name" value="${esc(name)}" maxlength="60" />
        </div>`}
        <div class="field">
          <label for="ff-dep">รับมัดจำแล้ว (บาท)</label>
          <input class="input" id="ff-dep" name="deposit" type="number" inputmode="numeric" min="0" value="${Number(f.deposit) || ''}" placeholder="0" />
        </div>
        <label class="switch-row"><input type="checkbox" name="paid" ${f.paid ? 'checked' : ''} /><span class="switch" aria-hidden="true"></span>เพื่อนจ่ายเงินครบแล้ว</label>
        <label class="switch-row"><input type="checkbox" name="delivered" ${f.delivered ? 'checked' : ''} /><span class="switch" aria-hidden="true"></span>ส่งของให้เพื่อนแล้ว</label>
      </form>`,
    footer: `
      <button class="btn btn-ghost" type="button" data-line>${icon('upload')}ส่งสรุปทาง LINE</button>
      <span class="spacer"></span>
      <button class="btn btn-primary" type="submit" form="shp-friend">${icon('check')}บันทึก</button>`,
    onMount(root, close) {
      const form = $('#shp-friend', root);
      $('[data-line]', root).addEventListener('click', () => sendToLine(friendText(name)));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const next = form.elements.name ? form.elements.name.value.trim() : name;
        const patch = { deposit: Math.max(0, Number(form.elements.deposit.value) || 0), paid: form.elements.paid.checked, delivered: form.elements.delivered.checked };
        if (next && next !== name) {
          const merge = friendNames().includes(next);
          if (merge && !(await confirmDialog({ title: 'รวมรายการ?', message: `มีรายการของ “${esc(next)}” อยู่แล้ว จะย้ายรายการของ “${esc(name)}” ไปรวมกัน`, okLabel: 'รวมรายการ' }))) return;
          const c = shopCfg();
          const friends = { ...c.friends };
          delete friends[name];
          const old = friendInfo(next);
          friends[next] = merge ? { ...old, deposit: (Number(old.deposit) || 0) + patch.deposit, paid: old.paid && patch.paid, delivered: old.delivered && patch.delivered } : patch;
          store.batch((st) => {
            st.shopping.forEach((i) => (i.friend || 'ไม่ระบุชื่อ') === name && (i.friend = next));
            st.settings.shopping = { ...st.settings.shopping, friends };
          });
          toast(`เปลี่ยนชื่อเป็น “${next}” แล้ว`, { icon: '👤' });
          return close();
        }
        setFriendInfo(name, patch);
        toast('บันทึกแล้ว', { icon: '💾' });
        close();
      });
    },
  });
}

/** ตั้งค่าทริป: ชื่อทริป เรทเงินเยน ค่าหิ้ว */
export function openTripSettings() {
  const c = shopCfg();
  openModal({
    title: '✈️ ตั้งค่าทริป',
    size: 440,
    body: `
      <form class="form-grid" id="shpf-trip" novalidate>
        <div class="field">
          <label for="st-trip">ชื่อทริป</label>
          <input class="input" id="st-trip" name="trip" value="${esc(c.trip)}" maxlength="40" />
        </div>
        <div class="field">
          <label for="st-rate">เรทเงิน: 1 เยน = กี่บาท</label>
          <input class="input" id="st-rate" name="rate" type="number" inputmode="decimal" min="0.01" step="0.0001" value="${c.rate}" />
          <p class="muted shp-hint" id="st-ex"></p>
        </div>
        <div class="field">
          <label for="st-fee">ค่าหิ้ว (% ของราคาของ) <span class="muted">ไม่คิดใส่ 0</span></label>
          <input class="input" id="st-fee" name="feePct" type="number" inputmode="decimal" min="0" max="100" step="0.5" value="${c.feePct}" />
        </div>
      </form>`,
    footer: `<span class="spacer"></span>
      <button class="btn btn-ghost" type="button" data-close>ยกเลิก</button>
      <button class="btn btn-primary" type="submit" form="shpf-trip">${icon('check')}บันทึก</button>`,
    onMount(root, close) {
      const form = $('#shpf-trip', root);
      const ex = () => {
        const r = Number(form.elements.rate.value) || 0;
        $('#st-ex', root).textContent = r ? `¥1,000 ≈ ฿${(1000 * r).toFixed(0)} · ¥10,000 ≈ ฿${(10000 * r).toLocaleString('en-US', { maximumFractionDigits: 0 })} — ดูเรทจริงจากร้านแลกเงิน/บัตรที่ใช้` : '';
      };
      form.elements.rate.addEventListener('input', ex);
      ex();
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const rate = Number(form.elements.rate.value);
        if (!(rate > 0)) return shake(form.elements.rate);
        store.setSettings({
          shopping: {
            ...store.state.settings.shopping,
            trip: form.elements.trip.value.trim() || 'ฮอกไกโด',
            rate,
            feePct: Math.min(100, Math.max(0, Number(form.elements.feePct.value) || 0)),
          },
        });
        toast('บันทึกการตั้งค่าทริปแล้ว', { icon: '✈️' });
        close();
      });
    },
  });
}
