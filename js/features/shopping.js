// ==========================================================
// shopping.js — หน้า "หิ้วของ": รายการที่เพื่อนฝากซื้อ แยกตามเพื่อน / ตามสถานที่ซื้อ
// ==========================================================
import { esc, enterTracker, $ } from '../core/utils.js';
import { COLORS } from '../core/constants.js';
import { icon, tile } from '../ui/icons.js';
import { checkbox, emptyState, bar, animateMeters, meterMemory, segmented, bindSegmented, moveSegIndicator } from '../ui/widgets.js';
import { toast } from '../ui/toast.js';
import { confetti } from '../ui/confetti.js';
import { STATUSES, shopCfg, items, totals, friendSummary, friendText, yen, baht, toBaht, lineYen, shopSrc, shareLine, taxFreeInfo } from '../core/shopping.js';
import { openShopForm, openShopPaste, openFriendSheet, openTripSettings, openShopPhotos, removeShopItem, openPromptPayQR, openTaxFree } from '../forms/shopForm.js';
import { parsePromptPayId } from '../core/promptpay.js';

const NONAME = 'ไม่ระบุชื่อ';
const STANDALONE = /\/hiw\//.test(location.pathname); // เปิดอยู่ในแอปหิ้วของแยก
const NOWHERE = 'ยังไม่ระบุที่ซื้อ';

/** ปุ่ม 免税 บนการ์ดทริป: นับร้านที่ครบเกณฑ์ */
function taxFreeBadge() {
  const t = taxFreeInfo();
  const ok = t.bought.filter((g) => g.ok).length + t.plan.filter((g) => g.ok).length;
  return `<span class="shp-tf-jp">免税</span><span class="shp-tf-lbl">ปลอดภาษี</span>${ok ? `<b class="shp-tf-n">${ok}</b>` : ''}`;
}
const MODES = [
  { id: 'friend', label: 'ตามเพื่อน' },
  { id: 'area', label: 'ตามที่ซื้อ' },
  { id: 'all', label: 'ทั้งหมด' },
];

const colorOf = (name) => COLORS[[...name].reduce((a, ch) => (a * 31 + ch.codePointAt(0)) >>> 0, 7) % COLORS.length];
const initial = (name) => [...name.trim()].find((ch) => /[\p{L}\p{N}]/u.test(ch)) || '?';
const statusRank = { todo: 0, bought: 1, none: 2 };

export default {
  id: 'shopping',
  label: 'หิ้วของ',
  icon: 'bag',
  subtitle: () => `รายการที่เพื่อนฝากซื้อจาก${shopCfg().trip}`,

  mount(root) {
    const track = enterTracker();
    const mem = meterMemory();
    let mode = 'friend';
    let filter = 'all';
    let justBought = null; // รายการที่เพิ่งติ๊ก: เล่นแอนิเมชันประทับตรา 済 ครั้งเดียว

    root.innerHTML = `
      <div class="shop-view">
        <section class="card shp-hero" id="shp-hero"></section>
        <div class="tasks-toolbar shp-toolbar">
          <div id="shp-mode"></div>
          <div class="shp-btns">
            <button class="btn btn-ghost" id="shp-paste">${icon('clipboard')}<span>วางจากแชท</span></button>
            <button class="btn btn-primary" id="shp-new">${icon('plus')}<span>เพิ่มของ</span></button>
          </div>
        </div>
        <div class="chips" id="shp-filter"></div>
        <div class="shp-groups" id="shp-list"></div>
      </div>`;

    const list = $('#shp-list', root);

    $('#shp-mode', root).innerHTML = segmented(MODES, mode, { name: 'shpmode' });
    bindSegmented($('[data-seg="shpmode"]', root), (v) => {
      mode = v;
      track.reset();
      renderList();
    });

    const renderHero = () => {
      const c = shopCfg();
      const all = items();
      const t = totals(all);
      const friends = [...new Set(all.map((i) => i.friend || NONAME))];
      const due = friends.reduce((a, n) => a + friendSummary(n).due, 0);
      const pct = t.count - t.none ? Math.round((t.bought / (t.count - t.none)) * 100) : 0;
      $('#shp-hero', root).innerHTML = `
        <div class="shp-hero-top">
          <div class="shp-trip">
            <span class="shp-plane">${icon('plane')}</span>
            <div><h2>ทริป${esc(c.trip)}</h2>
              <p class="muted">เพื่อนฝาก ${friends.length} คน · ${t.count} รายการ (${t.pieces} ชิ้น)</p></div>
          </div>
          <div class="shp-hero-btns">
            <button class="btn btn-ghost btn-sm" id="shp-trip" title="ตั้งค่าทริป เรทเงิน ค่าหิ้ว พร้อมเพย์">${icon('settings')}<span>¥1 = ฿${c.rate}</span></button>
            <button class="btn btn-ghost btn-sm shp-tf-btn" id="shp-taxfree" title="ปลอดภาษี: ร้านไหนซื้อครบเกณฑ์แล้ว">${taxFreeBadge()}</button>
            ${STANDALONE ? '' : `<a class="btn btn-ghost btn-sm" href="hiw/" target="_blank" rel="noopener" title="เปิดแอปหิ้วของแยก (ติดตั้งเป็นไอคอนของตัวเองได้)">${icon('bag')}<span>แอปแยก</span></a>`}
          </div>
        </div>
        <div class="shp-progress">
          <div class="shp-progress-lbl"><b>ซื้อแล้ว ${t.bought}/${t.count - t.none}</b><span class="muted">${pct}%</span></div>
          ${bar(pct, 'var(--good)', mem('hero', pct))}
        </div>
        <div class="shp-stats">
          <div>${tile('coins', '#d9a21b', 'sm')}<span><small class="muted">ค่าของทั้งหมด</small><b>${yen(t.yenAll)}</b><small>≈ ${baht(t.goods)}</small></span></div>
          <div>${tile('bag', '#16a34a', 'sm')}<span><small class="muted">จ่ายไปแล้ว</small><b>${yen(t.yenBought)}</b><small>≈ ${baht(toBaht(t.yenBought))}</small></span></div>
          <div>${tile('users', '#ec4899', 'sm')}<span><small class="muted">รอเก็บเงินเพื่อน</small><b>${baht(due)}</b>${c.feePct ? `<small>รวมค่าหิ้ว ${c.feePct}%</small>` : '<small>หักมัดจำแล้ว</small>'}</span></div>
        </div>
        ${t.noPrice ? `<p class="shp-warn">${icon('alert')}ยังไม่ใส่ราคา ${t.noPrice} รายการ ยอดเงินยังไม่ครบ</p>` : ''}`;
      animateMeters($('#shp-hero', root));
    };

    const renderFilter = () => {
      const all = items();
      const n = (id) => all.filter((i) => i.status === id).length;
      $('#shp-filter', root).innerHTML = [
        `<button class="chip${filter === 'all' ? ' active' : ''}" data-f="all">ทั้งหมด <span class="seg-count">${all.length}</span></button>`,
        ...STATUSES.map((s) => `<button class="chip${filter === s.id ? ' active' : ''}" data-f="${s.id}">${s.emoji} ${s.label} <span class="seg-count">${n(s.id)}</span></button>`),
      ].join('');
    };

    const row = (i, { showFriend = true, showWhere = true } = {}) => {
      const { cls, vars } = track.attrs(i.id);
      const line = lineYen(i);
      const where = [i.area, i.store].filter(Boolean).join(' · ');
      const meta = [
        showFriend && i.friend ? `<span class="tag" style="--fc:${colorOf(i.friend)}"><i class="shp-dot"></i>${esc(i.friend)}</span>` : '',
        showWhere && where ? `<span class="tag">${icon('pin')}${esc(where)}</span>` : '',
        !showWhere && i.store ? `<span class="tag">${icon('pin')}${esc(i.store)}</span>` : '',
        line ? `<span class="tag gold">${yen(line)} ≈ ${baht(toBaht(line))}</span>` : i.status !== 'none' ? '<span class="tag muted-tag">ยังไม่ใส่ราคา</span>' : '',
        i.link ? `<a class="tag accent" href="${esc(i.link)}" target="_blank" rel="noopener" data-link>${icon('link')}ดูรูป/ลิงก์</a>` : '',
      ].filter(Boolean);
      return `
        <li class="shp-item is-${i.status}${cls}${i.id === justBought ? ' just-bought' : ''}" style="${vars}" data-shop="${i.id}">
          <span class="shp-hanko" aria-hidden="true">済</span>
          ${checkbox(i.status === 'bought', { round: true, label: `ซื้อ ${i.title} แล้ว` })}
          ${i.photos?.length ? `<button type="button" class="shp-thumb" data-photo aria-label="ดูรูป ${esc(i.title)}"><img src="${esc(i.photos[0].thumb)}" alt="" loading="lazy" />${i.photos.length > 1 ? `<span>${i.photos.length}</span>` : ''}</button>` : ''}
          <div class="shp-main" data-edit>
            <div class="shp-title"><b>${esc(i.title)}</b>${Number(i.qty) > 1 ? `<span class="shp-qtytag">x${i.qty}</span>` : ''}${i.status === 'none' ? '<span class="tag bad">ไม่มีของ</span>' : ''}</div>
            ${i.note ? `<p class="shp-note">${esc(i.note)}</p>` : ''}
            ${meta.length ? `<div class="shp-meta">${meta.join('')}</div>` : ''}
          </div>
          <div class="shp-acts">
            <button class="icon-btn sm" data-none title="${i.status === 'none' ? 'กลับเป็นยังไม่ซื้อ' : 'ไม่มีของ / หาไม่เจอ'}" aria-label="${i.status === 'none' ? 'กลับเป็นยังไม่ซื้อ' : 'ทำเครื่องหมายว่าไม่มีของ'}">${icon(i.status === 'none' ? 'repeat' : 'x')}</button>
            <button class="icon-btn sm danger" data-del aria-label="ลบ ${esc(i.title)}">${icon('trash')}</button>
          </div>
        </li>`;
    };

    const sortItems = (arr) => [...arr].sort((a, b) => statusRank[a.status] - statusRank[b.status] || (a.createdAt || 0) - (b.createdAt || 0));
    const visible = () => items().filter((i) => filter === 'all' || i.status === filter);

    const friendCard = (name, vis) => {
      const s = friendSummary(name);
      const live = s.count - s.none;
      const pct = live ? Math.round((s.bought / live) * 100) : 0;
      const c = colorOf(name);
      const tags = [
        s.delivered ? `<span class="tag good">${icon('check')}ส่งของแล้ว</span>` : '',
        s.paid ? `<span class="tag good">${icon('coins')}จ่ายครบ</span>` : s.deposit ? `<span class="tag">มัดจำ ${baht(s.deposit)}</span>` : '',
        !s.paid && s.due ? `<span class="tag warn">ค้าง ${baht(s.due)}</span>` : '',
      ].filter(Boolean).join('');
      return `
        <article class="card shp-group${pct === 100 && live ? ' complete' : ''}" style="--gc:${c}" data-friend="${esc(name)}">
          <header class="shp-head">
            <span class="shp-ava" style="--c:${c}">${esc(initial(name))}</span>
            <div class="shp-head-info" data-info>
              <h3>${esc(name)}</h3>
              <p class="muted">ซื้อแล้ว ${s.bought}/${live} · ${yen(s.yenAll)} ≈ <b>${baht(s.total)}</b></p>
              ${tags ? `<div class="shp-meta">${tags}</div>` : ''}
            </div>
            <div class="shp-head-acts">
              <button class="icon-btn sm" data-line title="ส่งสรุปให้เพื่อนทาง LINE" aria-label="ส่งสรุปให้ ${esc(name)} ทาง LINE">${icon('upload')}</button>
              ${parsePromptPayId(shopCfg().ppId) && s.due > 0 ? `<button class="icon-btn sm" data-qr title="QR พร้อมเพย์ ${baht(s.due)}" aria-label="QR พร้อมเพย์ให้ ${esc(name)} จ่าย ${baht(s.due)}">${icon('qr')}</button>` : ''}
              <button class="icon-btn sm" data-info title="มัดจำ / จ่ายครบ / ส่งของ" aria-label="ข้อมูลเงินของ ${esc(name)}">${icon('coins')}</button>
              <button class="icon-btn sm" data-add title="เพิ่มของให้ ${esc(name)}" aria-label="เพิ่มของให้ ${esc(name)}">${icon('plus')}</button>
            </div>
          </header>
          ${bar(pct, c, mem(`f:${name}`, pct))}
          <ul class="shp-items">${sortItems(vis).map((i) => row(i, { showFriend: false })).join('')}</ul>
        </article>`;
    };

    const areaCard = (area, vis) => {
      const left = vis.filter((i) => i.status === 'todo').length;
      return `
        <article class="card shp-group" style="--gc:var(--accent)" data-area="${esc(area)}">
          <header class="shp-head">
            ${tile('pin', area === NOWHERE ? '#64748b' : '#0ea5e9', 'sm')}
            <div class="shp-head-info">
              <h3>${esc(area)}</h3>
              <p class="muted">${left ? `ต้องซื้ออีก ${left} รายการ` : 'ซื้อครบแล้ว 🎉'} · ${yen(totals(vis).yenAll)}</p>
            </div>
          </header>
          <ul class="shp-items">${[...vis]
            .sort((a, b) => statusRank[a.status] - statusRank[b.status] || (a.store || '').localeCompare(b.store || '', 'th') || (a.friend || '').localeCompare(b.friend || '', 'th'))
            .map((i) => row(i, { showWhere: false }))
            .join('')}</ul>
        </article>`;
    };

    const renderList = () => {
      track.frame();
      const all = items();
      if (!all.length) {
        list.innerHTML = `<div class="card shp-empty">${emptyState('🧳', 'ยังไม่มีของฝากหิ้ว', 'เพิ่มของที่เพื่อนฝากซื้อ หรือคัดลอกรายการจากแชท LINE มาวางได้เลย')}
          <div class="shp-empty-acts"><button class="btn btn-ghost" data-paste>${icon('clipboard')}วางรายการจากแชท</button><button class="btn btn-primary" data-new>${icon('plus')}เพิ่มของชิ้นแรก</button></div></div>`;
        return;
      }
      const vis = visible();
      if (!vis.length) {
        const st = STATUSES.find((s) => s.id === filter);
        list.innerHTML = `<div class="card shp-empty">${emptyState(filter === 'todo' ? '🎉' : '🔍', filter === 'todo' ? 'ซื้อครบทุกอย่างแล้ว!' : `ไม่มีรายการ “${st?.label || ''}”`, filter === 'todo' ? 'เหลือแค่เอาของไปส่งให้เพื่อน' : '')}</div>`;
        return;
      }
      const groupBy = (key, empty) => {
        const m = new Map();
        vis.forEach((i) => {
          const k = i[key] || empty;
          if (!m.has(k)) m.set(k, []);
          m.get(k).push(i);
        });
        return [...m.entries()];
      };
      if (mode === 'friend') {
        const groups = groupBy('friend', NONAME).sort((a, b) => {
          const ta = a[1].filter((i) => i.status === 'todo').length ? 0 : 1;
          const tb = b[1].filter((i) => i.status === 'todo').length ? 0 : 1;
          return ta - tb || a[0].localeCompare(b[0], 'th');
        });
        list.innerHTML = groups.map(([n, v]) => friendCard(n, v)).join('');
      } else if (mode === 'area') {
        const groups = groupBy('area', NOWHERE).sort((a, b) => (a[0] === NOWHERE) - (b[0] === NOWHERE) || b[1].filter((i) => i.status === 'todo').length - a[1].filter((i) => i.status === 'todo').length);
        list.innerHTML = groups.map(([n, v]) => areaCard(n, v)).join('');
      } else {
        list.innerHTML = `<article class="card shp-group shp-flat"><ul class="shp-items">${sortItems(vis).map((i) => row(i)).join('')}</ul></article>`;
      }
      animateMeters(list);
    };

    const renderAll = () => {
      renderHero();
      renderFilter();
      renderList();
    };

    const toggleBought = (id, check) => {
      const it = items().find((x) => x.id === id);
      if (!it) return;
      const willBuy = it.status !== 'bought';
      check.classList.toggle('checked', willBuy);
      check.classList.remove('animate');
      void check.offsetWidth;
      check.classList.add('animate');
      check.closest('.shp-item')?.classList.toggle('is-bought', willBuy);
      if (willBuy) {
        const r = check.getBoundingClientRect();
        confetti({ x: r.left + r.width / 2, y: r.top + r.height / 2, count: 22, power: 6, sakura: true });
      }
      setTimeout(() => {
        justBought = willBuy ? id : null;
        shopSrc().update(id, { status: willBuy ? 'bought' : 'todo', boughtAt: willBuy ? Date.now() : null });
        justBought = null;
        if (!willBuy) return;
        const name = it.friend || NONAME;
        const s = friendSummary(name);
        if (it.friend && s.todo === 0 && s.bought) {
          confetti({ x: innerWidth * 0.3, y: innerHeight * 0.45, count: 50, power: 12, spread: Math.PI / 1.5, sakura: true });
          confetti({ x: innerWidth * 0.7, y: innerHeight * 0.45, count: 50, power: 12, spread: Math.PI / 1.5, sakura: true });
          const pp = parsePromptPayId(shopCfg().ppId) && s.due > 0;
          toast(`ซื้อของให้${name}ครบแล้ว! รวม ${baht(s.total)} · ありがとう`, { icon: '🌸', action: pp ? 'QR เก็บเงิน' : 'ส่งสรุป', duration: 6000, onAction: () => (pp ? openPromptPayQR(name) : shareLine(friendText(name))) });
        } else if (!(Number(it.price) > 0)) {
          toast(`ซื้อ “${it.title}” แล้ว ใส่ราคาด้วยไหม?`, { icon: '🛍️', action: 'ใส่ราคา', duration: 5000, onAction: () => openShopForm(shopSrc().find(id)) });
        }
      }, 360);
    };

    root.addEventListener('click', (e) => {
      if (e.target.closest('#shp-new, [data-new]')) return openShopForm();
      if (e.target.closest('#shp-paste, [data-paste]')) return openShopPaste();
      if (e.target.closest('#shp-trip')) return openTripSettings();
      if (e.target.closest('#shp-taxfree')) return openTaxFree();
      const f = e.target.closest('[data-f]');
      if (f) {
        filter = f.dataset.f;
        track.reset();
        renderFilter();
        return renderList();
      }
      if (e.target.closest('[data-link]')) return; // เปิดลิงก์ตามปกติ
      const itemEl = e.target.closest('[data-shop]');
      if (itemEl) {
        const id = itemEl.dataset.shop;
        const check = e.target.closest('[data-check]');
        if (check) return toggleBought(id, check);
        if (e.target.closest('[data-photo]')) return openShopPhotos(shopSrc().find(id));
        if (e.target.closest('[data-del]')) return removeShopItem(id, itemEl);
        if (e.target.closest('[data-none]')) {
          const it = shopSrc().find(id);
          return shopSrc().update(id, { status: it.status === 'none' ? 'todo' : 'none', boughtAt: null });
        }
        if (e.target.closest('[data-edit]')) return openShopForm(shopSrc().find(id));
        return;
      }
      const card = e.target.closest('[data-friend]');
      if (card) {
        const name = card.dataset.friend;
        if (e.target.closest('[data-line]')) return shareLine(friendText(name));
        if (e.target.closest('[data-add]')) return openShopForm(null, { friend: name === NONAME ? '' : name });
        if (e.target.closest('[data-qr]')) return openPromptPayQR(name);
        if (e.target.closest('[data-info]')) return openFriendSheet(name);
      }
    });

    renderAll();

    return {
      update: renderAll,
      onResize: () => moveSegIndicator($('[data-seg="shpmode"]', root), true),
    };
  },
};
