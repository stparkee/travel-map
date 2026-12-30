/* ════════════════════════════════════════════════════════════════════
   박목수의 세상구경 지도 v4 — 화면 스크립트
   데이터는 data.js 의 window.TRAVEL_MAP_DATA 에만 있습니다.
   · ① 핫이슈 가로 스크롤(10선) / ② 지도 9권역 + 권역 확대 지도(01~10 핀) / ③ 권역 패널
   · ④ 해외여행 바로가기 카드 / ⑤ 명소 상세 모달(호텔 목록 ↔ 지도 보기, 클릭 가능한 호텔 카드)
   · 앱 설치(PWA) 버튼·안내 모달(인앱 브라우저 안내) / 서비스워커 등록
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const DATA = window.TRAVEL_MAP_DATA;
  if (!DATA) {
    document.body.insertAdjacentHTML('afterbegin', '<p style="padding:20px">데이터(data.js)를 불러오지 못했습니다.</p>');
    return;
  }
  const META = DATA.meta;
  const REGIONS = DATA.regions;
  const REGION_ORDER = DATA.regionOrder;
  const MAP_GROUPS = DATA.mapGroups;

  const ICON = {
    bed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18V7"/><path d="M3 14h18v4"/><path d="M21 14v-3a2 2 0 0 0-2-2h-8v5"/><circle cx="7" cy="11.2" r="1.6"/></svg>',
    arrow: '<span aria-hidden="true">↗</span>'
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = id => document.getElementById(id);
  const pad2 = n => String(n).padStart(2, '0');

  /* ───────── 등장방형 투영 (v1/v2 지도 SVG 와 같은 식) ───────── */
  const KX = Math.cos(36 * Math.PI / 180), SCALE = 68, LON_LEFT = 124.5, LAT_TOP = 38.72, PAD = 6;
  function proj(lon, lat) {
    return { x: (lon - LON_LEFT) * KX * SCALE + PAD, y: (LAT_TOP - lat) * SCALE + PAD };
  }
  function hashStr(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  /* 호텔 위도·경도 — data 에 실제 좌표(lat/lon)가 있으면 그대로, 없으면 명소 좌표 주변(0.9~2.4km)에
     이름 해시로 정해지는 고정 위치(exact:false)에 둔다. */
  function hotelLatLon(spot, h) {
    if (h.lat != null && h.lon != null) return { lat: h.lat, lon: h.lon, exact: true };
    const seed = hashStr(h.name + '|' + spot.id + '|' + (h.loc || ''));
    const ang = ((seed % 360) / 180) * Math.PI;
    const r = 0.008 + ((seed >>> 9) % 1000) / 1000 * 0.014;   // 위도 도(°): 0.008~0.022 ≈ 0.9~2.4 km
    return {
      lat: spot.lat + r * Math.sin(ang),
      lon: spot.lon + (r * Math.cos(ang)) / Math.cos(spot.lat * Math.PI / 180),
      exact: false
    };
  }

  /* ───────── DOM 참조 ───────── */
  const track = $('hot-track'), prevBtn = $('hot-prev'), nextBtn = $('hot-next');
  const fadeL = $('hot-fade-l'), fadeR = $('hot-fade-r');
  const svg = $('kr-map'), panel = $('region-panel'), toast = $('toast');
  const segGroup = $('seg-group');
  const mapCard = $('map-card'), mapBox = $('map-box');
  const pinLayer = $('pin-layer'), pinLeaders = $('pin-leaders'), mapPop = $('map-pop');
  const mapBar = $('map-bar'), backBtn = $('btn-back-national'), pinToggle = $('pin-toggle'), pinLegend = $('pin-legend');
  const provs = Array.from(svg.querySelectorAll('.prov'));
  const labelEls = Array.from(svg.querySelectorAll('.prov-label[data-for]'));
  const NATIONAL_VB = (svg.getAttribute('viewBox') || '0 0 365 388').trim().split(/\s+/).map(Number);

  let current = null;
  let zoomed = false;
  let pinMode = 'spots';         // 'spots' | 'all'
  let pinItems = [];             // 마지막으로 그린 핀 목록(팝오버에서 참조)

  /* 모든 명소를 id 로 바로 찾을 수 있게 */
  const SPOT_INDEX = {};
  REGION_ORDER.forEach(rk => REGIONS[rk].spots.forEach(s => { SPOT_INDEX[s.id] = { spot: s, regionKey: rk, regionName: REGIONS[rk].name }; }));

  /* ════════════════ ① 핫이슈 가로 스크롤 ════════════════ */
  function renderHot() {
    track.innerHTML = DATA.hotIssues.map(h => {
      const inner = `
        <img src="${esc(h.img)}" alt="${esc(h.alt || '')}" decoding="async" loading="lazy" draggable="false">
        <span class="hot-badge"><i style="background:${esc(h.tone || '#0E7C7B')}"></i>${esc(h.badge)}</span>
        <span class="hot-arrow${h.kind === 'modal' ? ' more' : ''}" aria-hidden="true">${h.kind === 'modal' ? '›' : '↗'}</span>
        <span class="hot-body"><h3>${esc(h.title)}</h3><p>${esc(h.sub || '')}</p></span>`;
      if (h.kind === 'modal') {
        return `<button class="hot-card" type="button" data-spot="${esc(h.spotId)}" aria-haspopup="dialog" aria-label="${esc(h.title)} — 명소 소개 보기">${inner}</button>`;
      }
      return `<a class="hot-card" href="${esc(h.url)}" target="_blank" rel="noopener" aria-label="${esc(h.title)} — 새 창에서 블로그 글 열기">${inner}</a>`;
    }).join('');
  }
  function hotStep() {
    const card = track.querySelector('.hot-card');
    if (!card) return 300;
    const gap = parseFloat(getComputedStyle(track).columnGap || getComputedStyle(track).gap) || 12;
    return card.getBoundingClientRect().width + gap;
  }
  function updateHotNav() {
    const max = track.scrollWidth - track.clientWidth;
    const x = track.scrollLeft;
    prevBtn.disabled = x <= 2;
    nextBtn.disabled = x >= max - 2;
    fadeL.classList.toggle('show', x > 4);
    fadeR.classList.toggle('show', max > 4 && x < max - 4);
  }
  function bindHot() {
    prevBtn.addEventListener('click', () => track.scrollBy({ left: -hotStep() * 2, behavior: 'smooth' }));
    nextBtn.addEventListener('click', () => track.scrollBy({ left: hotStep() * 2, behavior: 'smooth' }));
    track.addEventListener('scroll', updateHotNav, { passive: true });
    window.addEventListener('resize', updateHotNav);
    track.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { e.preventDefault(); track.scrollBy({ left: hotStep(), behavior: 'smooth' }); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); track.scrollBy({ left: -hotStep(), behavior: 'smooth' }); }
    });
    let drag = null, moved = false, justDragged = false;
    track.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { x: e.clientX, left: track.scrollLeft }; moved = false;
    });
    window.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!moved && Math.abs(dx) > 5) { moved = true; track.classList.add('dragging'); }
      if (moved) track.scrollLeft = drag.left - dx;
    });
    window.addEventListener('pointerup', () => {
      if (!drag) return;
      if (moved) { justDragged = true; setTimeout(() => { justDragged = false; }, 60); }
      track.classList.remove('dragging'); drag = null;
    });
    track.addEventListener('click', e => {
      if (justDragged) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  }

  /* ════════════════ ② 지도 · 확대 지도 핀 · ③ 권역 패널 ════════════════ */
  function renderSeg() {
    segGroup.innerHTML = REGION_ORDER.filter(k => k !== 'overseas').map(k =>
      `<button class="seg-btn" type="button" data-region="${k}" aria-pressed="false">${esc(REGIONS[k].name)}</button>`).join('');
  }
  function regionsTotal() {
    return MAP_GROUPS.reduce((sum, k) => sum + (REGIONS[k] ? REGIONS[k].spots.length : 0), 0);
  }
  function fillTpl(tpl, n, total) {
    return String(tpl == null ? '' : tpl).replace(/\{n\}/g, n).replace(/\{total\}/g, total);
  }

  function renderPanel(key) {
    const r = REGIONS[key];
    const n = r.spots.length;
    const totalAll = regionsTotal();
    const isOverseas = key === 'overseas';
    const kinds = r.spots.map(s => s.kind);
    const allBlog = kinds.every(k => k === 'blog');
    const allModal = kinds.every(k => k === 'modal');
    const hint = allBlog ? '누르면 블로그 원문으로 이동 ↗' : allModal ? '누르면 명소 소개와 방문 팁 · 추천 호텔' : '새 명소는 소개 카드 · 기존 글은 블로그로';
    const countLabel = allBlog ? `글 ${n}편` : `명소 ${n}곳`;

    const spots = r.spots.map((s, i) => {
      const num = pad2(i + 1);
      const thumb = `<span class="spot-thumb"><span class="spot-num" aria-hidden="true">${num}</span><img src="${esc(s.img)}" alt="${esc(s.alt || '')}" decoding="async" loading="lazy"></span>`;
      const txt = `<span class="spot-txt"><strong title="${esc(s.title)}">${esc(s.title)}</strong><em>${esc(s.sub)}</em></span>`;
      const aria = `${num}번 ${esc(s.title)}`;
      if (s.kind === 'modal') {
        return `<li class="spot-li" data-spot-id="${esc(s.id)}"><button class="spot detail" type="button" data-spot="${esc(s.id)}" aria-haspopup="dialog" aria-label="${aria} — 명소 소개 보기">${thumb}${txt}<span class="spot-go" aria-hidden="true">›</span></button></li>`;
      }
      return `<li class="spot-li" data-spot-id="${esc(s.id)}"><a class="spot" href="${esc(s.url)}" target="_blank" rel="noopener" aria-label="${aria} — 새 창에서 블로그 글 열기">${thumb}${txt}<span class="spot-go" aria-hidden="true">↗</span></a></li>`;
    }).join('');

    const guides = (r.guides && r.guides.length) ? `
      <div class="guide-row"><span class="guide-label">함께 보기</span>${r.guides.map(g =>
        `<a class="guide-link" href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.label)} ${ICON.arrow}</a>`).join('')}</div>` : '';

    const stays = r.stays.map(st => {
      const rel = st.affiliate ? 'sponsored noopener' : 'noopener';
      return `<a class="stay-btn ${st.style || 'secondary'}" href="${esc(st.url)}" target="_blank" rel="${rel}" data-affiliate="${st.affiliate ? 'true' : 'false'}">${esc(st.label)} ${ICON.arrow}</a>`;
    }).join('');

    const liveLabel = isOverseas ? '해외 여행 코스' : '지금 여행 가능';
    const topBadge = isOverseas ? `해외 여행 글 ${n}편` : fillTpl(META.regionTopBadge, n, totalAll);
    const updTeal = isOverseas ? `해외 여행 글 ${n}편 · 계속 확장` : fillTpl(META.regionBadge, n, totalAll);
    const legendLine = `여행 가능 ${MAP_GROUPS.filter(g => REGIONS[g]).length} · 곧 업데이트 ${new Set(provs.map(p => p.dataset.group).filter(g => !MAP_GROUPS.includes(g))).size} · ${fillTpl(META.totalBadge, n, totalAll)}`;
    const affBadge = isOverseas ? '' : (r.isAffiliate
      ? '<span class="stay-badge aff">제휴 링크</span>'
      : '<span class="stay-badge gen">일반 검색 페이지</span>');
    const stayDisc = isOverseas || r.isAffiliate ? META.hotelDisclosureAffiliate : META.hotelDisclosureGeneral;
    const dateTip = isOverseas ? '' : `<p class="date-tip" role="note">${esc(META.dateTip || '')}</p>`;

    panel.innerHTML = `<div class="rp-inner">
      <div class="rp-kicker">
        <span class="badge-live"><i></i>${liveLabel}</span>
        <span class="rp-topbadge">${esc(topBadge)}</span>
        <span class="rp-stat">${esc(legendLine)}</span>
        <span class="rp-count">${countLabel}${r.guides && r.guides.length ? ` · 가이드 ${r.guides.length}편` : ''}</span>
      </div>
      <h2 class="rp-title" id="panel-title">${esc(r.name)}<small>${esc(r.area)}</small></h2>
      <p class="rp-desc">${esc(r.desc)}</p>
      <div class="rp-body">
        <h3 class="rp-sub">대표 명소 <small>${hint}</small></h3>
        <ul class="spot-list" data-count="${n}">${spots}</ul>
        ${guides}
        <div class="stay-box ${isOverseas || r.isAffiliate ? 'aff' : 'gen'}" data-region="${esc(key)}" data-affiliate="${isOverseas || r.isAffiliate ? 'true' : 'false'}">
          <div class="stay-top">
            <span class="stay-ico">${ICON.bed}</span>
            <div class="stay-txt"><strong>${esc(r.stayTitle)} ${affBadge}</strong><span>${esc(isOverseas || r.isAffiliate ? META.affiliateNote : '권역 이름으로 숙소를 검색합니다')}</span></div>
          </div>
          ${dateTip}
          <div class="stay-btns">${stays}</div>
          <p class="stay-note">${esc(r.stayNote)} ${esc(stayDisc)}</p>
        </div>
        <p class="rp-upd"><span class="upd-badge teal">${esc(updTeal)}</span><span class="upd-badge">${esc(META.hotBadge)}</span></p>
      </div>
    </div>`;
    panel.dataset.region = key;
    if ($('lg-total')) $('lg-total').textContent = totalAll;
  }

  /* ── 지도 확대(viewBox 전환) ── */
  const BOX_RATIO = 365 / 388;
  function regionBBox(key) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    provs.forEach(p => {
      if (p.dataset.group !== key) return;
      const b = p.getBBox();
      x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y);
      x2 = Math.max(x2, b.x + b.width); y2 = Math.max(y2, b.y + b.height);
    });
    if (!isFinite(x1)) return null;
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  function zoomViewBox(key) {
    const b = regionBBox(key);
    if (!b) return null;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    let w = b.w * 1.20, h = b.h * 1.20;             // 사방 10% 여백
    if (w / h < BOX_RATIO) w = h * BOX_RATIO; else h = w / BOX_RATIO;
    return [cx - w / 2, cy - h / 2, w, h];
  }
  function clearPins() {
    pinLayer.innerHTML = '';
    pinLeaders.innerHTML = '';
    pinItems = [];
    hideMapPop();
  }
  function applyZoom(key) {
    const vb = zoomViewBox(key);
    if (!vb) return;
    svg.setAttribute('viewBox', vb.map(v => v.toFixed(2)).join(' '));
    svg.classList.add('is-zoomed');
    mapBox.classList.add('zoomed');
    mapCard.classList.add('zoomed');
    zoomed = true;
    mapBar.hidden = false;
    pinLegend.hidden = false;
    layoutPins();
  }
  function clearZoom() {
    svg.setAttribute('viewBox', NATIONAL_VB.join(' '));
    svg.classList.remove('is-zoomed');
    mapBox.classList.remove('zoomed', 'dense');
    mapCard.classList.remove('zoomed');
    zoomed = false;
    mapBar.hidden = true;
    pinLegend.hidden = true;
    clearPins();
  }

  /* ── 확대 지도 핀(HTML 버튼) — 실제 위도·경도 → SVG 좌표 → 화면 픽셀 ── */
  function svgPointToPx(p) {
    const ctm = svg.getScreenCTM();
    const pt = svg.createSVGPoint();
    pt.x = p.x; pt.y = p.y;
    const q = pt.matrixTransform(ctm);
    const r = mapBox.getBoundingClientRect();
    return { x: q.x - r.left, y: q.y - r.top };
  }
  function layoutPins() {
    if (!zoomed || !MAP_GROUPS.includes(current)) { clearPins(); return; }
    hideMapPop();
    const r = REGIONS[current];
    const boxW = mapBox.clientWidth, boxH = mapBox.clientHeight;
    const small = boxW < 380;
    const dense = pinMode === 'all';
    const items = [];
    r.spots.forEach((s, i) => {
      const px = svgPointToPx(proj(s.lon, s.lat));
      items.push({ type: 'spot', i, spot: s, tx: px.x, ty: px.y, x: px.x, y: px.y });
    });
    if (pinMode === 'all') {
      r.spots.forEach((s, i) => (s.hotels || []).forEach((h, j) => {
        const ll = hotelLatLon(s, h);
        const px = svgPointToPx(proj(ll.lon, ll.lat));
        items.push({ type: 'hotel', i, j, spot: s, hotel: h, exact: ll.exact, tx: px.x, ty: px.y, x: px.x, y: px.y });
      }));
    }
    // 겹침 완화: 핀끼리 최소 거리 유지(도심 밀집 지역 — 예: 서울)
    const dSpot = small ? 24 : (dense ? 27 : 33), dOther = small ? 17 : (dense ? 19 : 24);
    for (let it = 0; it < 140; it++) {
      let moved = false;
      for (let a = 0; a < items.length; a++) {
        for (let b = a + 1; b < items.length; b++) {
          const A = items[a], B = items[b];
          let dx = B.x - A.x, dy = B.y - A.y;
          let d = Math.sqrt(dx * dx + dy * dy);
          const min = (A.type === 'spot' || B.type === 'spot') ? dSpot : dOther;
          if (d < min) {
            if (d < 0.01) { dx = ((a + b) % 2 ? 1 : -1); dy = 0.5; d = 1.1; }
            const push = (min - d) / 2;
            const ux = dx / d, uy = dy / d;
            A.x -= ux * push; A.y -= uy * push;
            B.x += ux * push; B.y += uy * push;
            moved = true;
          }
        }
      }
      items.forEach(p => {
        p.x = Math.min(boxW - 15, Math.max(15, p.x));
        p.y = Math.min(boxH - 15, Math.max(15, p.y));
      });
      if (!moved) break;
    }
    // 그리기
    pinLayer.innerHTML = '';
    pinLeaders.setAttribute('viewBox', `0 0 ${boxW || 1} ${boxH || 1}`);
    let leaders = '';
    items.forEach((p, k) => {
      const dx = p.x - p.tx, dy = p.y - p.ty, dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 3.5) {
        const ux = dx / dist, uy = dy / dist;
        leaders += `<line x1="${p.tx.toFixed(1)}" y1="${p.ty.toFixed(1)}" x2="${(p.x - ux * 11).toFixed(1)}" y2="${(p.y - uy * 11).toFixed(1)}"/>`;
      }
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'pin ' + (p.type === 'spot' ? 'pin-spot' : 'pin-hotel' + (p.exact ? '' : ' is-approx'));
      el.style.left = p.x.toFixed(1) + 'px';
      el.style.top = p.y.toFixed(1) + 'px';
      el.dataset.pinIdx = String(k);
      if (p.type === 'spot') {
        el.innerHTML = `<span aria-hidden="true">${pad2(p.i + 1)}</span>`;
        el.setAttribute('aria-label', `${pad2(p.i + 1)}번 ${p.spot.title} — ${p.spot.kind === 'modal' ? '명소 소개 보기' : '블로그 글 카드로 이동'}`);
      } else {
        el.innerHTML = ICON.bed;
        el.setAttribute('aria-label', `${p.hotel.name} — ${p.hotel.note || ''} (추천 숙소)`);
      }
      pinLayer.appendChild(el);
    });
    pinLeaders.innerHTML = leaders;
    pinItems = items;
  }
  function setPinMode(mode) {
    pinMode = mode === 'all' ? 'all' : 'spots';
    pinToggle.querySelectorAll('.seg-btn').forEach(b => b.setAttribute('aria-pressed', b.dataset.pinmode === pinMode ? 'true' : 'false'));
    pinLegend.classList.toggle('show-hotel', pinMode === 'all');
    mapBox.classList.toggle('dense', pinMode === 'all');
    mapCard.classList.toggle('dense', pinMode === 'all');
    if (zoomed) layoutPins();
  }

  /* ── 확대 지도 핀 위 팝오버 ── */
  function showMapPop(item, el) {
    if (!mapPop) return;
    const r = mapPop.getBoundingClientRect;
    const boxW = mapBox.clientWidth;
    let html = '';
    if (item.type === 'hotel') {
      const h = item.hotel;
      html = `<b>${esc(h.name)}</b><em>${esc(h.note || '')}</em><span>${esc(h.loc || '')}</span>`
        + `<a class="mp-go" href="${esc(h.searchUrl)}" target="_blank" rel="noopener" title="네이버 지도에서 검색 (새 창)">보기 <span aria-hidden="true">↗</span></a>`;
    } else {
      const s = item.spot;
      html = `<b>${pad2(item.i + 1)} ${esc(s.title)}</b><em>${esc(s.sub)}</em>`
        + (s.kind === 'modal'
          ? `<button class="mp-go" type="button" data-spot="${esc(s.id)}">명소 소개 보기 <span aria-hidden="true">›</span></button>`
          : `<a class="mp-go" href="${esc(s.url)}" target="_blank" rel="noopener">블로그 글 보기 <span aria-hidden="true">↗</span></a>`);
    }
    mapPop.innerHTML = html;
    mapPop.hidden = false;
    const pw = mapPop.offsetWidth || 190, ph = mapPop.offsetHeight || 90;
    let left = Math.min(Math.max(item.x, pw / 2 + 6), boxW - pw / 2 - 6);
    let top = item.y - 16;
    mapPop.classList.toggle('below', item.y < ph + 26);
    mapPop.style.left = left + 'px';
    mapPop.style.top = item.y + 'px';
    // 화면 밖으로 넘치면(아래쪽) 위치 보정
    const boxH = mapBox.clientHeight;
    if (!mapPop.classList.contains('below') && item.y - ph - 16 < 0) mapPop.classList.add('below');
    if (mapPop.classList.contains('below') && item.y + ph + 16 > boxH) mapPop.classList.remove('below');
    mapPop.style.top = item.y + 'px';
  }
  function hideMapPop() {
    if (!mapPop) return;
    mapPop.hidden = true; mapPop.innerHTML = '';
  }

  function selectRegion(key, opts) {
    opts = opts || {};
    if (!REGIONS[key]) return;
    const changed = key !== current;
    current = key;
    provs.forEach(p => {
      const g = p.dataset.group, active = MAP_GROUPS.includes(g);
      p.classList.toggle('on', active);
      p.classList.toggle('soon', !active);
      p.classList.toggle('sel', active && g === key);
    });
    labelEls.forEach(l => l.classList.toggle('sel', l.dataset.for === key));
    segGroup.querySelectorAll('.seg-btn').forEach(b => b.setAttribute('aria-pressed', b.dataset.region === key ? 'true' : 'false'));
    if (changed || opts.force) renderPanel(key);
    if (opts.zoom === false || key === 'overseas' || !MAP_GROUPS.includes(key)) {
      if (zoomed) clearZoom();
    } else {
      applyZoom(key);
    }
    if (opts.hash !== false) { try { history.replaceState(null, '', '#' + key); } catch (_e) {} }
  }
  function hoverGroup(g, on) {
    provs.forEach(p => { if (p.dataset.group === g) p.classList.toggle('is-hover', on); });
  }
  function highlightSpotCard(id) {
    const card = panel.querySelector(`.spot-li[data-spot-id="${id}"]`);
    if (!card) return;
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash');
    setTimeout(() => card.classList.remove('flash'), 1900);
  }
  function bindMap() {
    svg.addEventListener('click', e => {
      const p = e.target.closest('.prov');
      if (p) { const g = p.dataset.group; if (REGIONS[g] && MAP_GROUPS.includes(g)) selectRegion(g); return; }
      const l = e.target.closest('.prov-label[data-for]');
      if (l && REGIONS[l.dataset.for] && MAP_GROUPS.includes(l.dataset.for)) selectRegion(l.dataset.for);
    });
    svg.addEventListener('mouseover', e => {
      const p = e.target.closest('.prov') || e.target.closest('.prov-label[data-for]');
      const g = p && (p.dataset.group || p.dataset.for);
      if (g) hoverGroup(g, true);
    });
    svg.addEventListener('mouseout', e => {
      const p = e.target.closest('.prov') || e.target.closest('.prov-label[data-for]');
      const g = p && (p.dataset.group || p.dataset.for);
      if (g) hoverGroup(g, false);
    });
    segGroup.addEventListener('click', e => {
      const b = e.target.closest('.seg-btn');
      if (b) selectRegion(b.dataset.region);
    });
    backBtn.addEventListener('click', () => {
      clearZoom();
      const active = segGroup.querySelector('.seg-btn[aria-pressed="true"]');
      if (active) active.focus({ preventScroll: true });
    });
    pinToggle.addEventListener('click', e => {
      const b = e.target.closest('.seg-btn');
      if (b) setPinMode(b.dataset.pinmode);
    });
    pinLayer.addEventListener('click', e => {
      const b = e.target.closest('.pin');
      if (!b) return;
      const item = pinItems[Number(b.dataset.pinIdx)];
      if (!item) return;
      if (item.type === 'spot') {
        if (item.spot.kind === 'modal') { openSpot(item.spot.id, b); }
        else {
          highlightSpotCard(item.spot.id);
          showToast(`<b>${esc(item.spot.title)}</b> — 오른쪽 카드에서 블로그 글로 이동하세요`);
          showMapPop(item, b);
        }
      } else {
        pinLayer.querySelectorAll('.pin').forEach(p => p.classList.toggle('is-active', p === b));
        showMapPop(item, b);
      }
    });
    mapBox.addEventListener('click', e => {
      if (e.target.closest('.pin') || e.target.closest('.map-pop')) return;
      hideMapPop();
      pinLayer.querySelectorAll('.pin.is-active').forEach(p => p.classList.remove('is-active'));
    });
    window.addEventListener('resize', () => {
      if (zoomed) layoutPins();
      if (spotModal.classList.contains('open') && modalHotelView === 'map') { /* 모달 미니 지도 재배치 */ renderModalMap(); }
    });
    window.addEventListener('hashchange', () => {
      const h = decodeURIComponent(location.hash.replace(/^#/, ''));
      if (h.indexOf('spot=') === 0) { openSpot(h.slice(5)); return; }
      if (REGIONS[h]) selectRegion(h);
    });
  }

  /* ════════════════ ④ 해외여행 바로가기 ════════════════ */
  function renderOverseas() {
    const blog = $('ovs-blog');
    if (blog && META.overseasBlogUrl) blog.href = META.overseasBlogUrl;
    const grid = $('ovs-grid');
    if (!grid) return;
    grid.innerHTML = (DATA.overseasDestinations || []).map(d => {
      if (d.status === 'open') {
        return `<article class="ovs-card open" data-ovs-id="${esc(d.id)}">
          <div class="ovs-photo"><img src="${esc(d.img)}" alt="${esc(d.alt || '')}" loading="lazy" decoding="async"><span class="ovs-badge open">${esc(d.badge)}</span></div>
          <div class="ovs-body">
            <h3>${esc(d.name)} <small>${esc(d.sub)}</small></h3>
            <p class="ovs-desc">${esc(d.desc)}</p>
            <div class="ovs-links">
              <button class="ovs-btn" type="button" data-ovs-panel="${esc(d.regionKey)}">코스·후기 글 3편 보기 <span aria-hidden="true">›</span></button>
              ${d.links.map(l => `<a class="ovs-link ${esc(l.style || 'secondary')}" href="${esc(l.url)}" target="_blank" rel="sponsored noopener">${esc(l.label)} <span aria-hidden="true">↗</span></a>`).join('')}
            </div>
            <p class="ovs-note">제휴 마케팅 링크가 연결되어 있으며, 예약 시 일정액의 수수료를 제공받을 수 있습니다.</p>
          </div>
        </article>`;
      }
      return `<article class="ovs-card soon" aria-disabled="true">
        <div class="ovs-body">
          <span class="ovs-badge soon">${esc(d.badge)}</span>
          <h3>${esc(d.name)} <small>${esc(d.sub)}</small></h3>
          <p class="ovs-desc">${esc(d.desc)}</p>
        </div>
      </article>`;
    }).join('');
    grid.addEventListener('click', e => {
      const b = e.target.closest('[data-ovs-panel]');
      if (!b) return;
      selectRegion(b.dataset.ovsPanel);
      const sec = $('map-section');
      if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ════════════════ 토스트 ════════════════ */
  let toastTimer = null;
  function showToast(html) {
    toast.innerHTML = html;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
  }

  /* ════════════════ 모달 공통 ════════════════ */
  const spotModal = $('spot-modal'), guideModal = $('guide-modal');
  const openModals = [];
  let lastFocus = null;

  function openModal(el, focusTarget) {
    if (!openModals.length) lastFocus = document.activeElement;
    if (openModals.indexOf(el) === -1) openModals.push(el);
    el.classList.add('open');
    el.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    const target = focusTarget || el.querySelector('.modal-x, .guide-ok, [href], button');
    if (target && target.focus) {
      const tryFocus = () => { try { target.focus({ preventScroll: true }); } catch (_e) {} return el.contains(document.activeElement); };
      if (!tryFocus()) {
        let tries = 0;
        const timer = setInterval(() => {
          tries++;
          if (tryFocus() || tries > 12 || !el.classList.contains('open')) clearInterval(timer);
        }, 40);
      }
    }
  }
  function closeModal(el) {
    const i = openModals.indexOf(el);
    if (i === -1) return;
    openModals.splice(i, 1);
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
    if (!openModals.length) {
      document.body.classList.remove('modal-open');
      if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (_e) {} }
    }
    if (el === guideModal) {
      try { sessionStorage.setItem('sg_install_guide_seen', '1'); } catch (_e) {}
    }
    if (el === spotModal) {
      delete spotModal.dataset.currentSpot;
      modalSpot = null;
      try { if (current) history.replaceState(null, '', '#' + current); } catch (_e) {}
    }
  }
  function bindModals() {
    [spotModal, guideModal].forEach(m => {
      m.addEventListener('click', e => {
        if (e.target.closest('[data-close]')) closeModal(m);
      });
    });
    document.addEventListener('keydown', e => {
      if (!openModals.length) return;
      const top = openModals[openModals.length - 1];
      if (e.key === 'Escape') { e.preventDefault(); closeModal(top); return; }
      if (e.key === 'Tab') {
        const f = Array.from(top.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'))
          .filter(el => el.offsetParent !== null || el === document.activeElement);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    document.addEventListener('click', e => {
      const t = e.target.closest('[data-spot]');
      if (!t || t === spotModal || track.classList.contains('dragging')) return;
      if (t.dataset.spot) { if (t.tagName !== 'A') e.preventDefault(); openSpot(t.dataset.spot, t); }
    });
    /* 모달 숙소: 목록 보기 ↔ 지도 보기 */
    spotModal.addEventListener('click', e => {
      const tab = e.target.closest('.mh-tab');
      if (tab) { setHotelView(tab.dataset.mhView); return; }
      const pin = e.target.closest('.mh-pin');
      if (pin) {
        const idx = Number(pin.dataset.mhPin);
        if (idx >= 0) showModalMapPop(idx, pin); else hideModalMapPop();
        return;
      }
      if (e.target.closest('.mh-map-box') && !e.target.closest('.mh-map-pop')) {
        hideModalMapPop();
        document.querySelectorAll('.mh-pin.is-active').forEach(p => p.classList.remove('is-active'));
      }
    });
  }

  /* ════════════════ 명소 상세 모달 + 숙소 목록/지도 ════════════════ */
  let modalSpot = null;       // { spot, regionKey }
  let modalHotelView = 'list';

  function setHotelView(view, opts) {
    modalHotelView = view === 'map' ? 'map' : 'list';
    spotModal.querySelectorAll('.mh-tab').forEach(b => {
      const on = b.dataset.mhView === modalHotelView;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const list = $('spot-modal-hotels'), map = $('spot-modal-map');
    if (list) list.hidden = modalHotelView !== 'list';
    if (map) map.hidden = modalHotelView !== 'map';
    const note = $('spot-modal-hotel-note');
    if (note) note.hidden = false;
    if (modalHotelView === 'map') {
      if (opts && opts.scroll) {
        const el = $('spot-modal-map');
        if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
      renderModalMap();
    }
  }

  function openSpot(id, opener) {
    const hit = SPOT_INDEX[id];
    if (!hit || hit.spot.kind !== 'modal') return;
    const s = hit.spot;
    const region = REGIONS[hit.regionKey];
    modalSpot = { spot: s, regionKey: hit.regionKey };
    const img = $('spot-modal-img');
    img.src = s.img; img.alt = s.alt || '';
    $('spot-modal-region').lastElementChild.textContent = hit.regionName;
    $('spot-modal-title').textContent = s.title;
    $('spot-modal-sub').textContent = s.sub;
    $('spot-modal-intro').innerHTML = (s.intro || []).map(l => `<li>${esc(l)}</li>`).join('');
    $('spot-modal-tip').textContent = s.tip || '';
    const c = s.credit || {};
    $('spot-modal-credit').innerHTML = `사진 <b>${esc(c.author)}</b> · ${esc(c.license)} · <a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(c.source || 'Wikimedia Commons')} 원본 보기 ↗</a> — 최대 720px로 줄여 실었습니다.`;

    /* 근처 추천 유명 호텔 · 숙소 — 클릭 가능한 <a> 카드 + 보기 ↗ */
    const hotels = s.hotels || [];
    const hList = $('spot-modal-hotels');
    if (hList) {
      hList.innerHTML = hotels.map((h, i) =>
        `<li class="mh-item"><a class="mh-link" href="${esc(h.searchUrl)}" target="_blank" rel="noopener" data-hotel-idx="${i}" aria-label="${esc(h.name)} — 네이버 지도에서 검색 (새 창)">`
        + `<span class="mh-ico" aria-hidden="true">${pad2(i + 1)}</span>`
        + `<span class="mh-txt"><b>${esc(h.name)}</b><em>${esc(h.note || '')}</em><span>${esc(h.loc || '')}</span></span>`
        + `<span class="mh-go">보기 <span aria-hidden="true">↗</span></span></a></li>`).join('');
      $('spot-modal-hotel-sub').textContent = `실제 숙소 ${hotels.length}곳`;
    }
    if ($('spot-modal-hotel-title')) $('spot-modal-hotel-title').textContent = META.hotelTitle || '근처 추천 유명 호텔 · 숙소';
    if ($('spot-modal-hotel-note')) $('spot-modal-hotel-note').textContent = `${META.hotelNote || ''} ${META.hotelSearchNote || ''}`.trim();
    if ($('spot-modal-promo-text')) $('spot-modal-promo-text').textContent = META.hotelPromoText || '';
    if ($('spot-modal-date-tip')) $('spot-modal-date-tip').textContent = META.dateTip || '';

    /* CTA — 제휴 링크가 있는 권역(전국 9개 권역 모두)은 3ha.in 제휴 링크로, 제휴 링크가 없는 권역만 일반 검색 URL 로 */
    const aff = !!region.isAffiliate && !!region.affiliateUrl;
    const cta = $('spot-modal-cta');
    cta.href = aff ? region.affiliateUrl : region.fallbackSearchUrl;
    cta.rel = aff ? 'sponsored noopener' : 'noopener';
    cta.dataset.affiliate = aff ? 'true' : 'false';
    cta.dataset.region = hit.regionKey;
    if ($('spot-modal-promo-title')) $('spot-modal-promo-title').textContent = aff ? META.hotelPromoTitle : '숙소 검색 · 실시간 요금 확인';
    if ($('spot-modal-cta-text')) $('spot-modal-cta-text').textContent = aff ? META.hotelCtaAffiliate : META.hotelCtaGeneral;
    if ($('spot-modal-hotel-disclosure')) $('spot-modal-hotel-disclosure').textContent = aff ? META.hotelDisclosureAffiliate : META.hotelDisclosureGeneral;

    $('spot-modal-scroll').scrollTop = 0;
    spotModal.dataset.currentSpot = id;
    hideModalMapPop();
    setHotelView('list');
    openModal(spotModal, spotModal.querySelector('.modal-x'));
    try { history.replaceState(null, '', '#spot=' + id); } catch (_e) {}
  }

  /* ── 모달 미니 지도: 명소 중심 + 추천 호텔 핀(100% 자체 SVG, 실제 lat/lon) ── */
  function hideModalMapPop() {
    const pop = $('spot-modal-map-pop');
    if (pop) { pop.hidden = true; pop.innerHTML = ''; }
  }
  function renderModalMap() {
    if (!modalSpot) return;
    const { spot: s, regionKey } = modalSpot;
    const region = REGIONS[regionKey];
    const mSvg = $('spot-modal-map-svg'), mBox = $('spot-modal-map-box'), mPins = $('spot-modal-map-pins');
    if (!mSvg || !mBox || !mPins) return;
    hideModalMapPop();
    const hotels = s.hotels || [];
    const pts = [];
    const sp = proj(s.lon, s.lat);
    pts.push({ ...sp, type: 'spot' });
    const hInfo = hotels.map((h, i) => {
      const ll = hotelLatLon(s, h);
      const p = proj(ll.lon, ll.lat);
      pts.push({ ...p, type: 'hotel' });
      return { ll, p, h, i };
    });
    /* 화면(viewBox) 범위: 명소+호텔 좌표를 모두 담고, 최소 폭 13 SVG 단위(≈15km) · 16:10 비율 */
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    pts.forEach(p => { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); });
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    let w = Math.max((x2 - x1) * 1.5, 14), h = Math.max((y2 - y1) * 1.5, 14 * 10 / 16);
    const RATIO = 16 / 10;
    if (w / h < RATIO) w = h * RATIO; else h = w / RATIO;
    const vb = [cx - w / 2, cy - h / 2, w, h];

    /* 배경 지도: 시·도 경계 path 를 그대로 옮겨 온다(다른 권역은 옅게, 이 권역은 진하게) */
    let paths = '';
    provs.forEach(p => {
      const d = p.getAttribute('d'); if (!d) return;
      const inRegion = p.dataset.group === regionKey;
      paths += `<path class="${inRegion ? 'mh-prov in' : 'mh-prov'}" d="${d}"/>`;
    });
    /* 거리 고리(2·5·10km) + 도시 이름 — 경계만으로는 축척을 알 수 없어 넣는다 (1km ≈ 0.613 SVG 단위) */
    const KM = SCALE / 111.0;
    let rings = '';
    [2, 5, 10].forEach(km => {
      const rr = km * KM;
      if (rr * 2 > Math.max(vb[2], vb[3]) * 0.98) return;
      rings += `<circle class="mh-ring" cx="${sp.x.toFixed(2)}" cy="${sp.y.toFixed(2)}" r="${rr.toFixed(3)}"/>`;
      const lx = sp.x + rr * 0.7071 + 0.2, ly = sp.y - rr * 0.7071 - 0.15;
      if (lx < vb[0] + vb[2] - 1 && ly > vb[1] + 0.8) rings += `<text class="mh-ring-label" x="${lx.toFixed(2)}" y="${ly.toFixed(2)}">${km}km</text>`;
    });
    /* 1km 격자 — 경계 자료만으로는 도로가 없어, 축척을 읽을 수 있게 옅은 격자를 깐다 */
    let grid = '';
    const g0x = Math.floor(vb[0] / KM), g0y = Math.floor(vb[1] / KM);
    for (let gx = g0x; gx * KM < vb[0] + vb[2]; gx++) {
      grid += `<line class="mh-grid" x1="${(gx * KM).toFixed(3)}" y1="${vb[1].toFixed(2)}" x2="${(gx * KM).toFixed(3)}" y2="${(vb[1] + vb[3]).toFixed(2)}"/>`;
    }
    for (let gy = g0y; gy * KM < vb[1] + vb[3]; gy++) {
      grid += `<line class="mh-grid" x1="${vb[0].toFixed(2)}" y1="${(gy * KM).toFixed(3)}" x2="${(vb[0] + vb[2]).toFixed(2)}" y2="${(gy * KM).toFixed(3)}"/>`;
    }
    /* 같은 권역의 다른 명소 — 주변 지형 대신 '무엇이 가까운지'를 보여 주는 표식 */
    let near = '';
    REGIONS[regionKey].spots.forEach((o, oi) => {
      if (o.id === s.id || o.lat == null) return;
      const p2 = proj(o.lon, o.lat);
      if (p2.x < vb[0] + 0.3 || p2.x > vb[0] + vb[2] - 0.3 || p2.y < vb[1] + 0.3 || p2.y > vb[1] + vb[3] - 0.3) return;
      const label = o.title.split(' ')[0].slice(0, 8);
      near += `<circle class="mh-near-dot" cx="${p2.x.toFixed(2)}" cy="${p2.y.toFixed(2)}" r=".13"/>`
        + `<text class="mh-near-label" x="${(p2.x + 0.22).toFixed(2)}" y="${(p2.y + 0.12).toFixed(2)}">${esc(label)}</text>`;
    });
    mSvg.setAttribute('viewBox', vb.map(v => v.toFixed(2)).join(' '));
    mSvg.innerHTML = `<g class="mh-grid-layer">${grid}</g>` + paths + `<g class="mh-near">${near}</g>` + `<g class="mh-rings">${rings}</g>`
      + `<text class="mh-city" x="${(vb[0] + 0.5).toFixed(2)}" y="${(vb[1] + 0.9).toFixed(2)}">${esc(String(s.title).startsWith(s.city || '#') ? s.title : (s.city ? s.city + ' · ' + s.title : s.title))} 인근</text>`;
    mSvg.style.display = 'block';

    /* 지역 위치 인셋 — 이 권역의 시·도 경계 전체 안에서 명소가 어디인지 */
    const inset = $('spot-modal-map-inset');
    if (inset) {
      const bb = regionBBox(regionKey);
      if (bb) {
        const pad = Math.max(bb.w, bb.h) * 0.08;
        let iw = bb.w + pad * 2, ih = bb.h + pad * 2;
        if (iw / ih < 1) iw = ih; else ih = iw;
        let ip = '';
        provs.forEach(p => {
          const d = p.getAttribute('d'); if (!d) return;
          ip += `<path class="${p.dataset.group === regionKey ? 'in' : ''}" d="${d}"/>`;
        });
        const cxI = bb.x + bb.w / 2, cyI = bb.y + bb.h / 2;
        inset.innerHTML = ip + `<circle class="pin-dot" cx="${sp.x.toFixed(2)}" cy="${sp.y.toFixed(2)}" r="${(iw * 0.028).toFixed(3)}"/>`;
        inset.setAttribute('viewBox', `${(cxI - iw / 2).toFixed(2)} ${(cyI - ih / 2).toFixed(2)} ${iw.toFixed(2)} ${ih.toFixed(2)}`);
      }
    }

    /* 핀 배치 — 화면 픽셀로 변환 */
    const ctm = mSvg.getScreenCTM();
    const boxRect = mBox.getBoundingClientRect();
    const toPx = p => {
      const pt = mSvg.createSVGPoint(); pt.x = p.x; pt.y = p.y;
      const q = pt.matrixTransform(ctm);
      return { x: q.x - boxRect.left, y: q.y - boxRect.top };
    };
    const boxW = mBox.clientWidth || 320, boxH = mBox.clientHeight || 200;
    const items = [];
    items.push({ idx: -1, ...toPx(sp), type: 'spot' });
    hInfo.forEach(hi => items.push({ idx: hi.i, ...toPx(hi.p), type: 'hotel', exact: hi.ll.exact }));
    // 겹침 완화
    for (let it = 0; it < 90; it++) {
      let moved = false;
      for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
        const A = items[a], B = items[b];
        let dx = B.x - A.x, dy = B.y - A.y, d = Math.sqrt(dx * dx + dy * dy);
        const min = (A.type === 'spot' || B.type === 'spot') ? 30 : 23;
        if (d < min) {
          if (d < 0.01) { dx = 1; dy = 0.4; d = 1.08; }
          const push = (min - d) / 2, ux = dx / d, uy = dy / d;
          A.x -= ux * push; A.y -= uy * push; B.x += ux * push; B.y += uy * push; moved = true;
        }
      }
      items.forEach(p => { p.x = Math.min(boxW - 16, Math.max(16, p.x)); p.y = Math.min(boxH - 16, Math.max(16, p.y)); });
      if (!moved) break;
    }
    mPins.innerHTML = items.map(p => {
      if (p.type === 'spot') {
        return `<button class="mh-pin mh-pin-spot" type="button" data-mh-pin="-1" style="left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px" aria-label="명소 ${esc(s.title)}">★</button>`;
      }
      return `<button class="mh-pin mh-pin-hotel${p.exact ? '' : ' is-approx'}" type="button" data-mh-pin="${p.idx}" style="left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px" aria-label="${esc(hotels[p.idx].name)} — 추천 숙소 정보 보기">${pad2(p.idx + 1)}</button>`;
    }).join('');
    mPins._items = items;
  }
  function showModalMapPop(idx, el) {
    if (!modalSpot) return;
    const mPins = $('spot-modal-map-pins');
    const pop = $('spot-modal-map-pop'), mBox = $('spot-modal-map-box');
    const s = modalSpot.spot;
    let html = '';
    if (idx >= 0) {
      const h = s.hotels[idx]; if (!h) return;
      html = `<b>${esc(h.name)}</b><em>${esc(h.note || '')}</em><span>${esc(h.loc || '')}</span>`
        + `<a class="mp-go" href="${esc(h.searchUrl)}" target="_blank" rel="noopener">보기 <span aria-hidden="true">↗</span></a>`;
    } else {
      html = `<b>${esc(s.title)}</b><em>${esc(s.sub)}</em>`;
    }
    pop.innerHTML = html;
    pop.hidden = false;
    document.querySelectorAll('.mh-pin.is-active').forEach(p => p.classList.remove('is-active'));
    el.classList.add('is-active');
    const boxW = mBox.clientWidth, boxH = mBox.clientHeight;
    const px = parseFloat(el.style.left), py = parseFloat(el.style.top);
    const pw = pop.offsetWidth || 180, ph = pop.offsetHeight || 80;
    const left = Math.min(Math.max(px, pw / 2 + 6), boxW - pw / 2 - 6);
    pop.classList.toggle('below', py < ph + 22);
    pop.style.left = left + 'px';
    pop.style.top = py + 'px';
    /* 팝오버가 명소 핀(★)을 가리면 아래로 뒤집는다 */
    const star = mPins.querySelector('.mh-pin-spot');
    if (star) {
      const a = pop.getBoundingClientRect(), b2 = star.getBoundingClientRect();
      const overlap = !(a.right < b2.left || a.left > b2.right || a.bottom < b2.top || a.top > b2.bottom);
      if (overlap) {
        const wasBelow = pop.classList.contains('below');
        pop.classList.toggle('below', !wasBelow);
        const a2 = pop.getBoundingClientRect();
        if (!(a2.right < b2.left || a2.left > b2.right || a2.bottom < b2.top || a2.top > b2.bottom)) pop.classList.toggle('below', wasBelow);
      }
    }
    // 팝오버가 모달 스크롤 창 밖으로 나가면 살짝 스크롤해서 보이게
    const sc = $('spot-modal-scroll');
    if (sc) {
      const pr = pop.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      if (pr.bottom > sr.bottom - 8) sc.scrollTop += pr.bottom - sr.bottom + 14;
      else if (pr.top < sr.top + 8) sc.scrollTop -= sr.top - pr.top + 14;
    }
  }

  /* ════════════════ PWA · 앱 설치 ════════════════ */
  const installBtn = $('btn-install');
  let deferredPrompt = null;
  const isStandalone = () => {
    try { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }
    catch (_e) { return false; }
  };
  const INAPP_RE = /KAKAOTALK|kakaotalk|Instagram|FBAN|FBAV|FB_IAB|Line\/|NAVER\(|DaumApps|MicroMessenger|; wv\)/i;
  function openGuide() {
    if (INAPP_RE.test(navigator.userAgent || '')) guideModal.classList.add('is-inapp');
    openModal(guideModal, guideModal.querySelector('.guide-ok'));
  }
  function bindInstall() {
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredPrompt = e;
      installBtn.classList.add('ready');
      installBtn.setAttribute('aria-label', '이 지도를 앱으로 설치 (지금 바로 설치 가능)');
    });
    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      installBtn.classList.remove('ready');
      showToast('<b>세상구경 지도</b>가 홈 화면에 앱으로 설치되었습니다');
    });
    installBtn.addEventListener('click', async () => {
      if (deferredPrompt) {
        const p = deferredPrompt;
        deferredPrompt = null;
        try {
          p.prompt();
          const choice = await p.userChoice;
          if (choice && choice.outcome === 'accepted') showToast('<b>세상구경 지도</b> 설치를 시작합니다');
          else openGuide();
        } catch (_e) { openGuide(); }
      } else {
        openGuide();
      }
    });
    if (!isStandalone()) {
      let seen = null;
      try { seen = sessionStorage.getItem('sg_install_guide_seen'); } catch (_e) {}
      if (!seen) {
        setTimeout(() => {
          let seenNow = null;
          try { seenNow = sessionStorage.getItem('sg_install_guide_seen'); } catch (_e) {}
          if (deferredPrompt || isStandalone() || openModals.length || seenNow) return;
          openGuide();
        }, 3000);
      }
    }
  }
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    const okProto = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (!okProto) return;
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
  }

  /* ════════════════ 시작 ════════════════ */
  function fillMeta() {
    $('hot-week').textContent = META.hotWeek;
    $('hot-badge-long').textContent = META.hotBadge;
    $('hot-badge-short').textContent = '매주 갱신';
    if ($('disclosure-text')) $('disclosure-text').textContent = META.disclosure;
    if ($('foot-disc')) $('foot-disc').textContent = META.disclosure;
    if ($('foot-license')) $('foot-license').textContent = META.licenseNote;
    const list = $('credit-list');
    if (list) {
      list.innerHTML = META.credits.map(c =>
        `<li><b>${esc(c.title)}</b> — ${esc(c.author)} · ${esc(c.license)} · <a href="${esc(c.page)}" target="_blank" rel="noopener">Commons 원본 ↗</a></li>`).join('')
        + '<li><b>기존 명소·핫이슈 사진 9장</b> — 승태 님(박목수) 촬영 · 「박목수의 세상구경」 게시 사진</li>';
      $('credits-foot').textContent = `CC BY · CC BY-SA 사진은 저작자 표시(및 동일 조건 공유) 조건으로 최대 720px 축소본을 사용했습니다. 전체 ${META.credits.length}장 명소 사진 + 승태 님 촬영 9장. 제목을 누르면 사진마다의 Commons 원본 문서로 연결됩니다.`;
    }
  }
  function init() {
    const openCount = MAP_GROUPS.filter(g => REGIONS[g]).length;
    const soonCount = new Set(provs.map(p => p.dataset.group).filter(g => !MAP_GROUPS.includes(g))).size;
    $('lg-open').textContent = openCount;
    $('lg-soon').textContent = soonCount;
    if ($('lg-total')) $('lg-total').textContent = regionsTotal();

    fillMeta();
    renderHot();
    renderOverseas();
    renderSeg();
    bindHot();
    bindMap();
    bindModals();
    bindInstall();
    registerSW();

    const fromHash = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (fromHash.indexOf('spot=') === 0 && SPOT_INDEX[fromHash.slice(5)]) {
      const hit = SPOT_INDEX[fromHash.slice(5)];
      selectRegion(hit.regionKey, { zoom: true, force: true });
      if (hit.spot.kind === 'modal') openSpot(fromHash.slice(5));
    } else if (REGIONS[fromHash] && fromHash !== 'overseas') {
      selectRegion(fromHash, { zoom: true, force: true });
    } else if (fromHash === 'overseas') {
      selectRegion('overseas', { zoom: false, force: true });
    } else {
      /* 첫 화면: 전국 지도(9권역) 가 펼쳐진 채로, 오른쪽 패널에는 강원 명소 */
      selectRegion('gangwon', { zoom: false, force: true, hash: false });
    }
    updateHotNav();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(updateHotNav);
    window.addEventListener('load', updateHotNav);
  }
  init();
})();
