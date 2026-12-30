/* 박목수의 세상구경 지도 v4 — 서비스워커 (앱 셸 오프라인 캐시 · 안전한 network-first)
   - 화면(document) 요청: network-first → 성공하면 캐시에 최신본 저장, 오프라인이면 캐시한 index.html
   - 같은 출처의 정적 파일: cache-first + 뒤에서 조용히 갱신(stale-while-revalidate)
   - 다른 출처(Blogger·세시간전 링크 등)와 GET 이 아닌 요청은 그대로 통과시킨다 */
const VERSION = 'sg-map-v4.2-2026-12-30';
const CACHE = VERSION;
const SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./data.js",
  "./data.json",
  "./manifest.webmanifest",
  "./icon-180.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-512-maskable.png",
  "./og-share.jpg",
  "./assets/photo-seorak-ulsan-02.jpg",
  "./assets/photo-sokcho-cheongcho.jpg",
  "./assets/photo-deogyu-ridge.jpg",
  "./assets/photo-seorak-ulsan-01.jpg",
  "./assets/photo-neunggyeong-03.jpg",
  "./assets/spot-gyeongju.jpg",
  "./assets/spot-seongsan.jpg",
  "./assets/spot-hyangilam.jpg",
  "./assets/spot-gyeongbok.jpg",
  "./assets/spot-dodam.jpg",
  "./assets/spot-namsan.jpg",
  "./assets/spot-changdeokgung.jpg",
  "./assets/spot-lotteworld.jpg",
  "./assets/spot-deoksugung.jpg",
  "./assets/spot-cheonggye.jpg",
  "./assets/spot-ddp.jpg",
  "./assets/spot-seoulforest.jpg",
  "./assets/spot-bukhansan.jpg",
  "./assets/spot-banpo.jpg",
  "./assets/spot-dumul.jpg",
  "./assets/spot-suwon.jpg",
  "./assets/spot-imjingak.jpg",
  "./assets/spot-achimgoyo.jpg",
  "./assets/spot-sanjung.jpg",
  "./assets/spot-gwangmyeong.jpg",
  "./assets/spot-songdo.jpg",
  "./assets/spot-jeondeungsa.jpg",
  "./assets/spot-koreanfolk.jpg",
  "./assets/spot-namhansanseong.jpg",
  "./assets/spot-gyeongpo.jpg",
  "./assets/spot-woljeongsa.jpg",
  "./assets/spot-namiseom.jpg",
  "./assets/spot-jeongseon.jpg",
  "./assets/spot-hajodae.jpg",
  "./assets/spot-jangho.jpg",
  "./assets/spot-baekdamsa.jpg",
  "./assets/spot-gongsan.jpg",
  "./assets/spot-anmyeon.jpg",
  "./assets/spot-buyeo.jpg",
  "./assets/spot-daecheon.jpg",
  "./assets/spot-cheongpung.jpg",
  "./assets/spot-tangeumdae.jpg",
  "./assets/spot-cheongnamdae.jpg",
  "./assets/spot-haemi.jpg",
  "./assets/spot-oeam.jpg",
  "./assets/photo-deogyu-sangje.jpg",
  "./assets/spot-jeonju.jpg",
  "./assets/spot-naejang.jpg",
  "./assets/spot-chaeseokgang.jpg",
  "./assets/spot-seonyudo.jpg",
  "./assets/spot-gwanghallu.jpg",
  "./assets/spot-maisan.jpg",
  "./assets/spot-seonunsa.jpg",
  "./assets/spot-daedunsan.jpg",
  "./assets/spot-mireuksa.jpg",
  "./assets/spot-homigot.jpg",
  "./assets/spot-hahoe.jpg",
  "./assets/spot-mungyeong.jpg",
  "./assets/spot-dosanseowon.jpg",
  "./assets/spot-buseoksa.jpg",
  "./assets/spot-juwangsan.jpg",
  "./assets/spot-palgongsan.jpg",
  "./assets/spot-suseongmot.jpg",
  "./assets/spot-hoeryongpo.jpg",
  "./assets/spot-busan.jpg",
  "./assets/spot-tongyeong.jpg",
  "./assets/spot-geoje.jpg",
  "./assets/spot-haeinsa.jpg",
  "./assets/spot-ulsan.jpg",
  "./assets/spot-gamcheon.jpg",
  "./assets/spot-taejongdae.jpg",
  "./assets/spot-ganjeolgot.jpg",
  "./assets/spot-jinjuseong.jpg",
  "./assets/spot-tongdosa.jpg",
  "./assets/spot-suncheon.jpg",
  "./assets/spot-juknok.jpg",
  "./assets/spot-boseong.jpg",
  "./assets/spot-ttangkkeut.jpg",
  "./assets/spot-mokpo.jpg",
  "./assets/spot-heuksando.jpg",
  "./assets/spot-hwaeomsa.jpg",
  "./assets/spot-cheongsando.jpg",
  "./assets/spot-mudeungsan.jpg",
  "./assets/spot-hallasan.jpg",
  "./assets/spot-seopji.jpg",
  "./assets/spot-hyeopjae.jpg",
  "./assets/spot-udo.jpg",
  "./assets/spot-cheonjiyeon.jpg",
  "./assets/spot-jusangjeolli.jpg",
  "./assets/spot-aewol.jpg",
  "./assets/spot-bijarim.jpg",
  "./assets/spot-sanbangsan.jpg",
  "./assets/photo-turkiye-11.jpg",
  "./assets/photo-turkiye-31-3.jpg",
  "./assets/photo-turkiye-1-1.jpg"
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (_e) { return; }
  if (url.origin !== self.location.origin) return;   /* 외부 링크·이미지는 가로채지 않음 */

  if (req.mode === 'navigate') {
    /* network-first: 최신 화면을 먼저, 오프라인이면 캐시한 앱 셸 */
    event.respondWith(
      fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put('./index.html', copy));
        }
        return res;
      }).catch(() =>
        caches.match(req, { ignoreSearch: true })
          .then(hit => hit || caches.match('./index.html'))
      )
    );
    return;
  }

  /* 같은 출처 정적 파일: cache-first + 백그라운드 갱신 */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(cached => {
      const fresh = fetch(req).then(res => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(req, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || fresh;
    })
  );
});
