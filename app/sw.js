// Einfacher Offline-Cache: App-Dateien zuerst aus dem Netz, sonst aus dem Cache.
const CACHE = 'fame-v123'; // gleich wie APP_VERSION in js/app.js
const ASSETS = [
  './', 'index.html', 'css/app.css', 'css/prestige-v88.css', 'css/black-gold-v89.css', 'css/diamond-glass-v90.css', 'css/home-gem-tilt-v91.css', 'css/cave-stage14-v94.css', 'css/card-lux-v96.css', 'css/home-shimmer-v97.css', 'css/holo-pages-v98.css', 'css/legal-v99.css', 'css/profile-v105.css', 'css/pay-v111.css', 'css/card-be-v117.css', 'js/gemphoto.js', 'css/home-v106.css', 'css/fly-v101.css', 'css/cards-v122.css', 'css/start-v123.css', 'css/fonts.css', 'impressum.html', 'agb.html', 'widerruf.html', 'datenschutz.html', 'privacy.html', 'manifest.webmanifest',
  'js/app.js', 'js/home-gem-tilt.js', 'js/cave-reveal.js', 'js/data.js', 'js/ui.js', 'js/fx.js', 'js/gem-lazy.js', 'js/diamond3d.js', 'js/gem3d.js', 'js/gems.js', 'js/refraction.js', 'js/particles.js', 'js/share.js', 'js/cardfx.js', 'js/connect.js', 'js/config.js', 'js/auth.js', 'js/i18n.js', 'js/i18n-en.js', 'js/gems-en.js', 'js/story.js',
  'vendor/three.module.min.js', 'vendor/supabase.js', 'vendor/three-mesh-bvh.module.js', 'assets/icon.svg', 'assets/icon-180.png', 'assets/icon-192.png', 'assets/icon-512.png',
  'assets/fonts/press-start-2p.woff2', 'assets/fonts/source-code-pro.woff2', 'assets/fonts/cormorant-garamond.woff2', 'assets/fonts/cormorant-garamond-italic.woff2', 'assets/hom/stone.png', 'assets/hom/crystals-bottom.png', 'assets/hom/crystals-top.png', 'assets/hom/pick.png', 'assets/hom/torch.png', 'assets/hom/gem.png',
  'assets/moon/kap2.jpg', 'assets/moon/kap3.jpg', 'assets/moon/kap4.jpg', 'assets/moon/epilog.jpg', 'assets/moon/landsitz.jpg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // Eigene Dateien immer frisch vom Server holen (am Browser-Cache vorbei), damit Updates sofort ankommen
  const own = new URL(e.request.url).origin === location.origin;
  e.respondWith(
    (own ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request))
      .then((res) => {
        if (res.ok && new URL(e.request.url).origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});
