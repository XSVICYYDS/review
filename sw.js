/* ============================================================
 * sw.js — 轻量离线缓存（仅同源 GET；不拦截 Range 请求，避免影响 PDF / 音频拖动）
 * 策略：
 *   页面导航      network-first → 离线回落缓存首页
 *   JS / CSS / 数据 network-first → 失败回落缓存（保证更新及时，离线仍可用）
 *   图片 / 字体    cache-first（体积大、变动少）
 * ============================================================ */
const VERSION = 'zk-review-v5';
const CORE_CACHE = VERSION + '-core';
const RUNTIME_CACHE = VERSION + '-runtime';

const CORE_ASSETS = [
    './',
    './index.html',
    './whiteboard.html',
    './assets/css/ui-feedback.css',
    './assets/css/style.css',
    './assets/css/modules.css',
    './assets/css/preview.css',
    './assets/css/beauty.css',
    './assets/css/responsive.css',
    './assets/css/whiteboard.css',
    './assets/css/geoboard.css',
    './assets/vendor/katex/katex.min.css',
    './assets/js/icons.js',
    './assets/js/ui-feedback.js',
    './assets/js/config.js',
    './assets/js/preview.js',
    './assets/js/app.js',
    './assets/js/modules.js',
    './assets/js/ink-core.js',
    './assets/js/whiteboard.js',
    './assets/js/geoboard-register.js',
    './assets/js/geoboard/geoboard.js',
    './assets/js/geoboard/math.js',
    './assets/js/geoboard/model.js',
    './assets/vendor/katex/katex.min.js',
    './assets/vendor/katex/auto-render.min.js',
    './assets/data/materials.js',
    './assets/data/questions.js',
    './assets/data/qb-images.js',
    './site.webmanifest'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CORE_CACHE)
            .then(cache => Promise.all(CORE_ASSETS.map(url => cache.add(new Request(url, { cache: 'reload' })).catch(() => null))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k.indexOf(VERSION) !== 0).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

function isRange(req) {
    return req.headers.has('range');
}

function isStaticMedia(url) {
    return /\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|ttf|mp3|mp4)$/i.test(url.pathname);
}

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (isRange(req)) return; // 交给浏览器原生处理（PDF / 音频分段请求）

    // 页面导航：网络优先，离线回落首页
    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req)
                .then(res => {
                    const copy = res.clone();
                    caches.open(RUNTIME_CACHE).then(c => c.put(req, copy)).catch(() => {});
                    return res;
                })
                .catch(() => caches.match('./index.html').then(r => r || caches.match('./')))
        );
        return;
    }

    // 图片 / 字体 / 音频：缓存优先
    if (isStaticMedia(url)) {
        event.respondWith(
            caches.match(req).then(hit => {
                if (hit) return hit;
                return fetch(req).then(res => {
                    if (res && res.status === 200 && res.type === 'basic') {
                        const copy = res.clone();
                        caches.open(RUNTIME_CACHE).then(c => c.put(req, copy)).catch(() => {});
                    }
                    return res;
                });
            })
        );
        return;
    }

    // 其余同源资源（JS / CSS / JSON / 数据脚本）：网络优先，离线回落缓存
    event.respondWith(
        fetch(req)
            .then(res => {
                if (res && res.status === 200) {
                    const copy = res.clone();
                    caches.open(RUNTIME_CACHE).then(c => c.put(req, copy)).catch(() => {});
                }
                return res;
            })
            .catch(() => caches.match(req).then(hit => hit || Response.error()))
    );
});
