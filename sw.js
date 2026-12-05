/**
 * sw.js —— 让传讯能装到桌面、断网也能开
 *
 * 策略：
 *   页面导航 → 先走网络（永远拿最新版），断网才用缓存；
 *   同源静态资源 → 先用缓存立刻出图，同时后台拉新版留给下次；
 *   跨域资源（CDN 图片等）不接管，直接走网络。
 * 改了文件记得把 VER 的版本号跟着 index.html 的版本戳一起换。
 */
const VER = 'cx-1211du';
const BASE = self.registration.scope;
const abs = (p) => new URL(p, BASE).href;
const CORE = [
    './',
    './index.html',
    './manifest.json',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-512-maskable.png',
    './icons/apple-touch-icon.png'
].map(abs);

self.addEventListener('install', (e) => {
    e.waitUntil((async () => {
        const c = await caches.open(VER);
        await Promise.all(CORE.map(async (u) => {
            try { await c.add(new Request(u, { cache: 'reload' })); } catch (err) { }
        }));
        self.skipWaiting();
    })());
});

self.addEventListener('activate', (e) => {
    e.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k !== VER).map((k) => caches.delete(k)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET') return;

    let url;
    try { url = new URL(req.url); } catch (err) { return; }
    if (url.origin !== self.location.origin) return;   // CDN 资源不插手

    if (req.mode === 'navigate') {
        e.respondWith((async () => {
            try {
                const r = await fetch(req);
                if (r && r.ok) {
                    const c = await caches.open(VER);
                    c.put(abs('./index.html'), r.clone());
                }
                return r;
            } catch (err) {
                const c = await caches.open(VER);
                return (await c.match(req, { ignoreSearch: true }))
                    || (await c.match(abs('./index.html')))
                    || new Response('离线了，连不上网', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
            }
        })());
        return;
    }

    e.respondWith((async () => {
        const c = await caches.open(VER);
        const hit = await c.match(req);
        const net = fetch(req).then((r) => {
            if (r && r.ok && r.type === 'basic') c.put(req, r.clone());
            return r;
        }).catch(() => null);
        return hit || (await net) || new Response('', { status: 504 });
    })());
});
