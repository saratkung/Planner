// ==========================================================
// hiw/sw.js — service worker ของแอป "หิ้วของ" (ขอบเขต /hiw/): เปิดได้แม้ไม่มีอินเทอร์เน็ต
// ⚠️ เปลี่ยน VERSION ทุกครั้งที่แก้ไฟล์ในรายการด้านล่าง (รวมไฟล์ที่ใช้ร่วมกับ Life Planner ใน ../js และ ../css)
// ==========================================================
const VERSION = 'hiw-v4';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './hiw.css',
  './main.js',
  './data.js',
  './snow.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-64.png',
  '../css/base.css',
  '../css/animations.css',
  '../css/components.css',
  '../css/layout.css',
  '../css/views.css',
  '../js/core/constants.js',
  '../js/core/persist.js',
  '../js/core/photoStore.js',
  '../js/core/shopping.js',
  '../js/core/promptpay.js',
  '../js/core/qr.js',
  '../js/core/utils.js',
  '../js/features/shopping.js',
  '../js/forms/shopForm.js',
  '../js/ui/confetti.js',
  '../js/ui/icons.js',
  '../js/ui/lightbox.js',
  '../js/ui/modal.js',
  '../js/ui/toast.js',
  '../js/ui/widgets.js',
];

self.addEventListener('install', (e) => {
  // ไม่ใช้ HTTP cache ตอนติดตั้ง: ได้ไฟล์ชุดล่าสุดตรงกันทั้งหมด
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hiw-v') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts: ใช้ของที่แคชไว้ก่อน แล้วอัปเดตเบื้องหลัง
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(
      caches.open('hiw-fonts').then(async (cache) => {
        const hit = await cache.match(req);
        const net = fetch(req)
          .then((res) => {
            if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
            return res;
          })
          .catch(() => hit);
        return hit || net;
      }),
    );
    return;
  }
  if (url.origin !== self.location.origin) return;

  // หน้าแอป: โหลดจากเน็ตก่อน ถ้าออฟไลน์ใช้ของในแคช
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true })),
    );
    return;
  }

  // ไฟล์อื่น: ใช้แคชก่อน (ชุดเดียวกับ VERSION) ถ้าไม่มีค่อยโหลด
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
