/* ════════════════════════════════════════════════════════════════════
   박목수의 세상구경 지도 v3 — 화면 스크립트
   데이터는 data.js 의 window.TRAVEL_MAP_DATA 에만 있습니다.
   · ① 핫이슈 가로 스크롤(10선) / ② 지도 7권역 + 해외 / ③ 권역 패널
   · 신규 명소 상세 모달 / 앱 설치(PWA) 버튼·안내 모달 / 서비스워커 등록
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
    flight: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>',
    arrow: '<span aria-hidden="true">↗</span>'
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = id => document.getElementById(id);

  const track = $('hot-track'), prevBtn = $('hot-prev'), nextBtn = $('hot-next');
  const fadeL = $('hot-fade-l'), fadeR = $('hot-fade-r');
  const svg = $('kr-map'), panel = $('region-panel'), toast = $('toast');
  const overseasBtn = $('btn-overseas'), segGroup = $('seg-group');
  const provs = Array.from(svg.querySelectorAll('.prov'));
  const labelEls = Array.from(svg.querySelectorAll('.prov-label[data-for]'));
  let current = null;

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
    /* 마우스로 잡아 끌어서도 넘길 수 있게 */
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

  /* ════════════════ ② 지도 · ③ 권역 패널 ════════════════ */
  function segLabel(key) {
    const r = REGIONS[key];
    return `${key === 'overseas' ? ICON.flight : ''}${esc(r.name)}`;
  }
  function renderSeg() {
    segGroup.innerHTML = REGION_ORDER.map(k =>
      `<button class="seg-btn" type="button" data-region="${k}" aria-pressed="false">${segLabel(k)}</button>`).join('');
  }

  /* 권역별 명소 수 — 배열 길이 그대로 (10곳 고정 제한 없음) */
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
      const num = String(i + 1).padStart(2, '0');
      const thumb = `<span class="spot-thumb"><span class="spot-num" aria-hidden="true">${num}</span><img src="${esc(s.img)}" alt="${esc(s.alt || '')}" decoding="async" loading="lazy"></span>`;
      const txt = `<span class="spot-txt"><strong title="${esc(s.title)}">${esc(s.title)}</strong><em>${esc(s.sub)}</em></span>`;
      const aria = `${num}번 ${esc(s.title)}`;
      if (s.kind === 'modal') {
        return `<li><button class="spot detail" type="button" data-spot="${esc(s.id)}" aria-haspopup="dialog" aria-label="${aria} — 명소 소개 보기">${thumb}${txt}<span class="spot-go" aria-hidden="true">›</span></button></li>`;
      }
      return `<li><a class="spot" href="${esc(s.url)}" target="_blank" rel="noopener" aria-label="${aria} — 새 창에서 블로그 글 열기">${thumb}${txt}<span class="spot-go" aria-hidden="true">↗</span></a></li>`;
    }).join('');

    const guides = (r.guides && r.guides.length) ? `
      <div class="guide-row"><span class="guide-label">함께 보기</span>${r.guides.map(g =>
        `<a class="guide-link" href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.label)} ${ICON.arrow}</a>`).join('')}</div>` : '';

    const stays = r.stays.map(st =>
      `<a class="stay-btn ${st.style || 'secondary'}" href="${esc(st.url)}" target="_blank" rel="sponsored noopener">${esc(st.label)} ${ICON.arrow}</a>`).join('');

    const liveLabel = isOverseas ? '해외 여행 코스' : '지금 여행 가능';
    const topBadge = isOverseas ? `해외 여행 글 ${n}편` : fillTpl(META.regionTopBadge, n, totalAll);
    const updTeal = isOverseas ? `해외 여행 글 ${n}편 · 계속 확장` : fillTpl(META.regionBadge, n, totalAll);
    const legendLine = `여행 가능 ${MAP_GROUPS.filter(g => REGIONS[g]).length} · 곧 업데이트 ${new Set(provs.map(p => p.dataset.group).filter(g => !REGIONS[g])).size} · ${fillTpl(META.totalBadge, n, totalAll)}`;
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
        <div class="stay-box">
          <div class="stay-top">
            <span class="stay-ico">${ICON.bed}</span>
            <div class="stay-txt"><strong>${esc(r.stayTitle)}</strong><span>${esc(META.affiliateNote)}</span></div>
          </div>
          <div class="stay-btns">${stays}</div>
          <p class="stay-note">${esc(r.stayNote)} 제휴 마케팅 링크로 연결되며, 예약 시 일정액의 수수료를 제공받을 수 있습니다.</p>
        </div>
        <p class="rp-upd"><span class="upd-badge teal">${esc(updTeal)}</span><span class="upd-badge">${esc(META.hotBadge)}</span></p>
      </div>
    </div>`;
    panel.dataset.region = key;
    if ($('lg-total')) $('lg-total').textContent = totalAll;
  }

  function selectRegion(key, force) {
    if (!REGIONS[key]) return;
    const changed = key !== current;
    current = key;
    provs.forEach(p => {
      const g = p.dataset.group, active = !!REGIONS[g];
      p.classList.toggle('on', active);
      p.classList.toggle('soon', !active);
      p.classList.toggle('sel', active && g === key);
    });
    labelEls.forEach(l => l.classList.toggle('sel', l.dataset.for === key));
    const ovOn = key === 'overseas';
    overseasBtn.classList.toggle('is-on', ovOn);
    overseasBtn.setAttribute('aria-pressed', ovOn ? 'true' : 'false');
    segGroup.querySelectorAll('.seg-btn').forEach(b => b.setAttribute('aria-pressed', b.dataset.region === key ? 'true' : 'false'));
    if (changed || force) renderPanel(key);
    try { history.replaceState(null, '', '#' + key); } catch (_e) {}
  }
  function hoverGroup(g, on) {
    provs.forEach(p => { if (p.dataset.group === g) p.classList.toggle('is-hover', on); });
  }
  function bindMap() {
    svg.addEventListener('click', e => {
      const p = e.target.closest('.prov');
      if (p) { const g = p.dataset.group; if (REGIONS[g]) selectRegion(g); return; }
      const l = e.target.closest('.prov-label[data-for]');
      if (l && REGIONS[l.dataset.for]) selectRegion(l.dataset.for);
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
    overseasBtn.addEventListener('click', () => selectRegion('overseas'));
    segGroup.addEventListener('click', e => {
      const b = e.target.closest('.seg-btn');
      if (b) selectRegion(b.dataset.region);
    });
    window.addEventListener('hashchange', () => {
      const h = decodeURIComponent(location.hash.replace(/^#/, ''));
      if (h.indexOf('spot=') === 0) { openSpot(h.slice(5)); return; }
      if (REGIONS[h]) selectRegion(h);
    });
  }

  /* ════════════════ 토스트 ════════════════ */
  let toastTimer = null;
  function showToast(html) {
    toast.innerHTML = html;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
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
      /* 모달이 화면에 나타난 뒤(투명도 전환 중에도) 포커스가 들어가도록 몇 번 재시도한다 */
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
      delete spotModal.dataset.spot;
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
    /* 화면 어디서든 [data-spot] 을 누르면 상세 모달 */
    document.addEventListener('click', e => {
      const t = e.target.closest('[data-spot]');
      if (!t || track.classList.contains('dragging')) return;
      if (t.tagName === 'A' && !t.hasAttribute('data-spot-force')) { /* 외부 링크는 그대로 */ }
      if (t.dataset.spot) { if (t.tagName !== 'A') e.preventDefault(); openSpot(t.dataset.spot, t); }
    });
  }

  function openSpot(id, opener) {
    const hit = SPOT_INDEX[id];
    if (!hit || hit.spot.kind !== 'modal') return;
    const s = hit.spot;
    const img = $('spot-modal-img');
    img.src = s.img; img.alt = s.alt || '';
    $('spot-modal-region').lastElementChild.textContent = hit.regionName;
    $('spot-modal-title').textContent = s.title;
    $('spot-modal-sub').textContent = s.sub;
    $('spot-modal-intro').innerHTML = (s.intro || []).map(l => `<li>${esc(l)}</li>`).join('');
    $('spot-modal-tip').textContent = s.tip || '';
    const c = s.credit || {};
    $('spot-modal-credit').innerHTML = `사진 <b>${esc(c.author)}</b> · ${esc(c.license)} · <a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(c.source || 'Wikimedia Commons')} 원본 보기 ↗</a> — 최대 720px로 줄여 실었습니다.`;
    /* 근처 추천 유명 호텔 · 숙소 + 특별 할인가·프로모션 안내 (가격·할인율은 표시하지 않음) */
    const hotels = s.hotels || [];
    const hList = $('spot-modal-hotels');
    if (hList) {
      hList.innerHTML = hotels.map((h, i) =>
        `<li class="mh-item"><span class="mh-ico" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span><span class="mh-txt"><b>${esc(h.name)}</b><em>${esc(h.note || '')}</em><span>${esc(h.loc || '')}</span></span></li>`).join('');
      $('spot-modal-hotel-sub').textContent = `실제 숙소 ${hotels.length}곳`;
    }
    if ($('spot-modal-hotel-title')) $('spot-modal-hotel-title').textContent = META.hotelTitle || '근처 추천 유명 호텔 · 숙소';
    if ($('spot-modal-hotel-note')) $('spot-modal-hotel-note').textContent = META.hotelNote || '';
    if ($('spot-modal-promo-title')) $('spot-modal-promo-title').textContent = META.hotelPromoTitle || '특별 할인가 · 프로모션 소식';
    if ($('spot-modal-promo-text')) $('spot-modal-promo-text').textContent = META.hotelPromoText || '';
    if ($('spot-modal-cta-text')) $('spot-modal-cta-text').textContent = META.hotelCta || '실시간 특가·할인 프로모션 확인';
    if ($('spot-modal-hotel-disclosure')) $('spot-modal-hotel-disclosure').textContent = META.hotelDisclosure || '';
    $('spot-modal-cta').href = META.affiliate.domestic;
    $('spot-modal-scroll').scrollTop = 0;
    spotModal.dataset.spot = id;
    openModal(spotModal, spotModal.querySelector('.modal-x'));
    try { history.replaceState(null, '', '#spot=' + id); } catch (_e) {}
  }

  /* ════════════════ PWA · 앱 설치 ════════════════ */
  const installBtn = $('btn-install');
  let deferredPrompt = null;
  const isStandalone = () => {
    try { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }
    catch (_e) { return false; }
  };
  function openGuide() {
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
          if (choice && choice.outcome === 'accepted') {
            showToast('<b>세상구경 지도</b> 설치를 시작합니다');
          } else {
            openGuide();
          }
        } catch (_e) { openGuide(); }
      } else {
        openGuide();
      }
    });
    /* 설치 버튼이 없는 브라우저(iOS Safari·PC Firefox 등)나 설치 거절 후에는 3초 뒤 안내 모달을 한 번 띄운다 */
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
    if (!okProto) return; /* file:// 로 바로 열었을 때는 서비스워커를 쓰지 않는다 */
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  /* ════════════════ 시작 ════════════════ */
  function fillMeta() {
    $('hot-week').textContent = META.hotWeek;
    $('hot-badge-long').textContent = META.hotBadge;
    $('hot-badge-short').textContent = '매주 갱신';
    if ($('disclosure-text')) $('disclosure-text').textContent = META.disclosure;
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
    /* 범례 숫자: 데이터에서 자동 계산 (권역 수·곧 업데이트·전국 명소 수) */
    const openCount = MAP_GROUPS.filter(g => REGIONS[g]).length;
    const soonCount = new Set(provs.map(p => p.dataset.group).filter(g => !REGIONS[g])).size;
    $('lg-open').textContent = openCount;
    $('lg-soon').textContent = soonCount;
    if ($('lg-total')) $('lg-total').textContent = regionsTotal();

    fillMeta();
    renderHot();
    renderSeg();
    bindHot();
    bindMap();
    bindModals();
    bindInstall();
    registerSW();

    /* 주소에 #권역 / #spot=id 가 있으면 바로 열기 */
    const fromHash = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (fromHash.indexOf('spot=') === 0 && SPOT_INDEX[fromHash.slice(5)]) {
      const hit = SPOT_INDEX[fromHash.slice(5)];
      selectRegion(hit.regionKey, true);
      if (hit.spot.kind === 'modal') openSpot(fromHash.slice(5));
    } else {
      selectRegion(REGIONS[fromHash] ? fromHash : 'gangwon', true);
    }
    updateHotNav();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(updateHotNav);
    window.addEventListener('load', updateHotNav);
  }
  init();
})();
