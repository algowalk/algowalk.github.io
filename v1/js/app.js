/* 알고 걷자 통합 보행분석 v1 — 화면 · localStorage · MediaPipe 연동 */
(function () {
  'use strict';
  var SC = window.AG_SCORING, AGT = window.AG_AGT, GP = window.AG_GP, GS = window.AG_GS, EX = window.AG_EX;
  var ENG = window.AGEngine, FEAT = window.AGFeatures;
  var WALK = window.WALKING100 ? window.WALKING100.sets[0].items : [];
  var WBYNO = {}; WALK.forEach(function (w) { WBYNO[w.no] = w; });
  var GPBYID = {}; GP.patterns.forEach(function (g) { GPBYID[g.id] = g; });
  var EXBYID = {}; EX.exercises.forEach(function (e) { EXBYID[e.id] = e; });
  var AGTBYID = {}; AGT.types.forEach(function (t) { AGTBYID[t.id] = t; });
  var GSBYID = {}; GS.questions.forEach(function (q) { GSBYID[q.id] = q; });
  var SIDE_OPTS = GS.side_options || ['왼쪽', '오른쪽', '양쪽'];
  var GS_SAFETY_NOTICE = GS.safety_notice || '통증·저림·감각 저하가 계속되거나 심해지면 진료·전문의 상담을 권해 드립니다.';
  var THREE_LANGS_SENTENCE = GS.core_sentence || '보행 100선은 움직임의 원리이고, 잘못된 보행패턴 100선은 관찰의 언어이며, 신체감각 100선은 느낌의 언어이다.';
  function gsCatName(q) { return q.category_name || q.category || q.zone_name || ''; }
  function gsCatNo(q) { return q.category_no || q.category || q.zone || 0; }
  function isSafetyQ(q) { return !!q && (q.is_safety === true || gsCatNo(q) >= 9); }
  var KEY = 'agv1.records';
  var FBKEY = 'agv1.feedback';
  var GSKEY_PREFIX = 'agv1.gs.';

  var state = { items: null, view: 'side', mode: null, analysis: null, result: null, currentRecord: null, comparing: null, fb: { change: null, tags: [], memo: '' } };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function toast(msg) {
    var t = document.getElementById('toast') || (function () { var d = document.createElement('div'); d.id = 'toast'; d.className = 'toast'; document.body.appendChild(d); return d; })();
    t.textContent = msg; t.classList.add('show'); clearTimeout(t._tm); t._tm = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function emptyItems() { var o = {}; ENG.itemList(SC).forEach(function (it) { o[it.code] = 0; }); return o; }
  function fmtScore(v) { return (v === null || v === undefined) ? '—' : (Math.round(v * 10) / 10).toFixed(1); }

  /* ================= 신체감각(GS) 위치 속성 공통 ================= */
  function gsItemHtml(q, checked, side) {
    var cno = gsCatNo(q);
    var catCls = cno >= 9 ? (' c' + cno) : '';
    return '<div class="gs-item' + (cno >= 9 ? ' is-safety' : '') + (checked ? ' is-on' : '') + '" data-gs-item="' + esc(q.id) + '" data-cat="' + cno + '">' +
      '<label class="gs-check"><input type="checkbox" data-gs="' + esc(q.id) + '"' + (checked ? ' checked' : '') + '> <span class="gs-id">' + esc(q.id) + '</span> <span class="gs-text">' + esc(q.text) + '</span> <span class="gs-cat' + catCls + '">' + esc(gsCatName(q)) + '</span></label>' +
      '<div class="gs-side" role="group" aria-label="위치 선택"><span class="gs-side-label">위치</span>' +
      SIDE_OPTS.map(function (s) { return '<button type="button" class="side-btn' + (side === s ? ' on' : '') + '" data-gs-side="' + esc(q.id) + '" data-side="' + esc(s) + '" aria-pressed="' + (side === s ? 'true' : 'false') + '">' + esc(s) + '</button>'; }).join('') +
      '</div>' +
      (q.therapist_note ? '<details class="gs-note"><summary>치료자 해석 가설 보기(감각과 분리)</summary><div class="tiny">' + esc(q.therapist_note) + '</div></details>' : '') +
      '</div>';
  }
  function updateGsSafety(root) {
    if (!root) return false;
    var any = $$('input[data-gs]:checked', root).some(function (cb) { return isSafetyQ(GSBYID[cb.dataset.gs]); });
    $$('.gs-safety', root).forEach(function (el) { el.hidden = !any; });
    return any;
  }
  function bindGsContainer(root) {
    if (!root || root._gsBound) return; root._gsBound = true;
    root.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.side-btn') : null;
      if (!b || !root.contains(b)) return;
      var id = b.dataset.gsSide, side = b.dataset.side;
      var item = root.querySelector('.gs-item[data-gs-item="' + id + '"]');
      if (!item) return;
      var wasOn = b.classList.contains('on');
      $$('.side-btn[data-gs-side="' + id + '"]', root).forEach(function (x) { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
      var cb = $('input[data-gs="' + id + '"]', root);
      if (!wasOn) {
        b.classList.add('on'); b.setAttribute('aria-pressed', 'true');
        if (cb) cb.checked = true;
        item.classList.add('is-on');
      } else if (cb && !cb.checked) {
        item.classList.remove('is-on');
      }
      updateGsSafety(root);
    });
    root.addEventListener('change', function (e) {
      var cb = e.target;
      if (!cb || !cb.matches || !cb.matches('input[data-gs]')) return;
      var id = cb.dataset.gs;
      var item = root.querySelector('.gs-item[data-gs-item="' + id + '"]');
      if (item) item.classList.toggle('is-on', cb.checked);
      if (!cb.checked) $$('.side-btn[data-gs-side="' + id + '"]', root).forEach(function (x) { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
      updateGsSafety(root);
    });
  }
  function collectGs(root) {
    var out = {};
    $$('.gs-item', root).forEach(function (item) {
      var id = item.dataset.gsItem;
      var cb = $('input[data-gs="' + id + '"]', item);
      if (!cb || !cb.checked) return;
      var sb = $('.side-btn.on', item);
      var q = GSBYID[id] || {};
      out[id] = {
        checked: true, side: sb ? sb.dataset.side : null,
        text: q.text || '', category_no: gsCatNo(q), category_name: gsCatName(q),
        therapist_note: q.therapist_note || '', safety: isSafetyQ(q), savedAt: new Date().toISOString()
      };
    });
    return out;
  }

  /* ================= 잘못된 보행패턴(GP) 위치 속성 — 관찰·분석(치료사) 기록 =================
     GP는 소비자 자가입력·설문(문진)이 아니라 관찰자(치료사·분석)가 영상에서 본 기록이다.
     GS(느낌의 언어 · 본인이 느끼는 것)와 시각적으로 구분한다(파란 계열 + 관찰자 배지). */
  function gpItemHtml(g, hint) {
    var side = hint && hint.side ? hint.side : null;
    var checked = !!side;
    var src = side ? 'ai' : '';
    return '<div class="item-card gp-item' + (g.source === 'notion' ? '' : ' draft-card') + (checked ? ' is-on' : '') + '" data-gp-item="' + esc(g.id) + '" data-side-source="' + src + '"' + (side ? ' data-ai-side="' + esc(side) + '"' : '') + '>' +
      '<label class="gp-check"><input type="checkbox" data-gp="' + esc(g.id) + '"' + (checked ? ' checked' : '') + '> <span class="gs-id">' + esc(g.id) + '</span> <span class="gp-name">' + esc(g.name) + '</span> <span class="chip ' + (g.source === 'notion' ? 'ok' : 'draft') + '">' + (g.source === 'notion' ? '노션 원문' : '가상 초안') + '</span></label>' +
      '<div class="tiny">' + esc(g.category) + (g.pattern_code ? ' · 코드 ' + esc(g.pattern_code) : '') + (g.priority ? ' · 우선순위 ' + esc(g.priority) : '') + '</div>' +
      '<div class="gp-side-row" role="group" aria-label="관찰 위치 선택 — 관찰자(치료사) 기록"><span class="gp-side-label">관찰 위치 <small>(치료사·분석 기록)</small></span>' +
      SIDE_OPTS.map(function (s) { return '<button type="button" class="side-btn gp-side-btn' + (side === s ? ' on' : '') + '" data-gp-side="' + esc(g.id) + '" data-side="' + esc(s) + '" aria-pressed="' + (side === s ? 'true' : 'false') + '">' + esc(s) + '</button>'; }).join('') +
      '<span class="gp-side-src tiny">' + (side ? (src === 'ai' ? 'AI 영상 추정' : '관찰자 선택') : '관찰자가 고르면 기록에 남습니다') + '</span></div>' +
      (hint && hint.basis ? '<div class="gp-ai-note" data-ai-basis="' + esc(hint.basis) + '">AI 추정 근거: ' + esc(hint.basis) + ' · 관찰자가 다르면 버튼으로 고치세요</div>' : '') +
      '<div>' + esc(g.definition || g.check_point) + '</div>' + (g.patient_explain ? '<div class="tiny">쉬운 설명: ' + esc(g.patient_explain) + '</div>' : '') + (g.check_point ? '<div class="tiny">판별 포인트: ' + esc(g.check_point) + '</div>' : '') + '</div>';
  }
  function updateGpSrcLabel(item, cb) {
    if (!item) return;
    var src = $('.gp-side-src', item); if (!src) return;
    if (!cb || !cb.checked) src.textContent = '관찰자가 고르면 기록에 남습니다';
    else if ($('.side-btn.on', item)) src.textContent = item.dataset.sideSource === 'ai' ? 'AI 영상 추정' : '관찰자 선택';
    else src.textContent = '위치 미선택';
  }
  function bindGpContainer(root) {
    if (!root || root._gpBound) return; root._gpBound = true;
    root.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.side-btn[data-gp-side]') : null;
      if (!b || !root.contains(b)) return;
      var id = b.dataset.gpSide;
      var item = root.querySelector('.gp-item[data-gp-item="' + id + '"]');
      if (!item) return;
      var wasOn = b.classList.contains('on');
      $$('.side-btn[data-gp-side="' + id + '"]', root).forEach(function (x) { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
      var cb = $('input[data-gp="' + id + '"]', root);
      if (!wasOn) {
        b.classList.add('on'); b.setAttribute('aria-pressed', 'true');
        if (cb) cb.checked = true;
        item.classList.add('is-on');
        item.dataset.sideSource = 'therapist';
        var note = $('.gp-ai-note', item);
        if (note && item.dataset.aiSide) note.textContent = 'AI 추정: ' + item.dataset.aiSide + ' (근거: ' + (note.dataset.aiBasis || '') + ') → 관찰자가 ' + b.dataset.side + '으로 고침';
      }
      updateGpSrcLabel(item, cb);
    });
    root.addEventListener('change', function (e) {
      var cb = e.target;
      if (!cb || !cb.matches || !cb.matches('input[data-gp]')) return;
      var id = cb.dataset.gp;
      var item = root.querySelector('.gp-item[data-gp-item="' + id + '"]');
      if (item) item.classList.toggle('is-on', cb.checked);
      if (!cb.checked) {
        $$('.side-btn[data-gp-side="' + id + '"]', root).forEach(function (x) { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
        if (item) item.dataset.sideSource = '';
      }
      updateGpSrcLabel(item, cb);
    });
  }
  function collectGp(root) {
    var out = {};
    $$('.gp-item', root).forEach(function (item) {
      var id = item.dataset.gpItem;
      var cb = $('input[data-gp="' + id + '"]', item);
      if (!cb || !cb.checked) return;
      var sb = $('.side-btn.on', item);
      var g = GPBYID[id] || {};
      out[id] = {
        checked: true, side: sb ? sb.dataset.side : null,
        sideSource: sb ? (item.dataset.sideSource || 'therapist') : null,
        name: g.name || '', category: g.category || '', problem_area: g.problem_area || '', savedAt: new Date().toISOString()
      };
    });
    return out;
  }
  function gpChipsHtml(gp) {
    var o = ENG.normalizeGpRecord(gp), ks = Object.keys(o);
    if (!ks.length) return '';
    return ks.map(function (id) {
      var e = o[id], g = GPBYID[id] || {};
      var nm = g.name || e.name || '';
      return '<span class="chip gp-chip" data-gp-chip="' + esc(id) + '"' + (nm ? ' title="' + esc(nm) + '"' : '') + '>' + esc(id + ' · ' + (e.side || '위치 미선택')) + '</span>';
    }).join('');
  }

  /* ================= 탭 ================= */
  function switchTab(name) {
    $$('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === name); });
    $$('.tab').forEach(function (s) { s.classList.toggle('on', s.id === 'tab-' + name); });
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }
  $$('#tabs button').forEach(function (b) { b.addEventListener('click', function () { switchTab(b.dataset.tab); }); });

  /* ================= ② 수동 체크 ================= */
  function buildManualForm() {
    var root = $('#manual-form'); root.innerHTML = '';
    var view = $('#manual-view').value;
    var allow = {}; if (view !== 'all') (SC.views[view] || []).forEach(function (c) { allow[c] = true; });
    SC.domains.forEach(function (d) {
      var h = document.createElement('h3'); h.textContent = d.name + ' (' + d.max + '점)'; root.appendChild(h);
      d.items.forEach(function (it) {
        var row = document.createElement('div'); row.className = 'manual-row';
        var inView = view === 'all' || allow[it.code];
        row.innerHTML = '<div class="name">' + esc(it.code + ' · ' + it.name) + (inView ? '' : ' <span class="chip draft">이 방향 판단 불가</span>') + '<small>' + esc(it.criterion) + '</small></div>';
        var seg = document.createElement('div'); seg.className = 'seg';
        [0, 1, 2, 3, 4, 5].forEach(function (v) {
          var b = document.createElement('button'); b.type = 'button'; b.textContent = v; b.dataset.code = it.code; b.dataset.val = v;
          if (v === 0) b.className = 'zero';
          b.title = v === 0 ? '판단 불가' : SC.scale[String(v)].label;
          b.addEventListener('click', function () {
            state.items[it.code] = v;
            $$('button', seg).forEach(function (x) { x.classList.toggle('on', Number(x.dataset.val) === v); });
          });
          seg.appendChild(b);
        });
        row.appendChild(seg); root.appendChild(row);
      });
    });
    state.items = state.items || emptyItems();
    if (view !== 'all') ENG.itemList(SC).forEach(function (it) { if (!allow[it.code]) state.items[it.code] = 0; });
    syncManualForm();
  }
  function syncManualForm() {
    $$('#manual-form .seg button').forEach(function (b) {
      b.classList.toggle('on', Number(state.items[b.dataset.code] || 0) === Number(b.dataset.val));
    });
  }
  $('#manual-view').addEventListener('change', buildManualForm);
  $('#btn-manual-reset').addEventListener('click', function () { state.items = emptyItems(); syncManualForm(); });
  $('#btn-manual-run').addEventListener('click', function () {
    runBoundary(state.items, state.view, 'manual');
  });

  /* 4개 시나리오(검증용) — 노션 AG-001 사례 포함 */
  var SCENARIOS = [
    { key: 'ag001', name: 'AG-001 사례(뒤모습·65.3점)',
      view: 'rear',
      items: { F1: 0, F2: 4, F3: 0, F4: 0, K1: 0, K2: 4, K3: 4, K4: 3, H1: 3, H2: 3, H3: 0, H4: 3, P1: 3, P2: 3, P3: 3, P4: 3, A1: 4, A2: 3, A3: 3, A4: 3 } },
    { key: 'footknee', name: '발·무릎 접지 약화형',
      view: 'side',
      items: { F1: 1, F3: 1, F4: 2, K1: 1, K3: 4, K4: 3, H1: 4, H2: 4, H3: 4, H4: 4, P2: 4, P3: 4, A1: 4, A3: 4, A4: 4 } },
    { key: 'hipback', name: '고관절 신전 부족·허리 보상형',
      view: 'side',
      items: { F1: 4, F3: 4, F4: 4, K1: 4, K3: 4, K4: 3, H1: 4, H2: 2, H3: 1, H4: 4, P2: 3, P3: 3, A1: 4, A3: 4, A4: 2 } },
    { key: 'arms', name: '팔 흔들림 감소·상지 리듬 단절형',
      view: 'rear',
      items: { F2: 4, K2: 4, K3: 4, K4: 4, H4: 4, P1: 4, P4: 2, A1: 4, A2: 4, A3: 1, A4: 2, H1: 4, P2: 4, P3: 2, H2: 4 } }
  ];
  function buildScenarioButtons() {
    var root = $('#scenario-buttons'); root.innerHTML = '';
    SCENARIOS.forEach(function (s) {
      var b = document.createElement('button'); b.className = 'btn small'; b.textContent = s.name;
      b.addEventListener('click', function () {
        state.items = emptyItems();
        var allowS = {}; (SC.views[s.view] || []).forEach(function (c) { allowS[c] = true; });
        Object.keys(s.items).forEach(function (k) { state.items[k] = allowS[k] ? s.items[k] : 0; });
        state.view = s.view;
        $('#manual-view').value = s.view;
        buildManualFormKeep(s.items);
        switchTab('manual');
        runBoundary(state.items, s.view, 'scenario:' + s.key);
      });
      root.appendChild(b);
    });
  }
  function buildManualFormKeep(items) {
    var root = $('#manual-form'); root.innerHTML = '';
    var view = $('#manual-view').value;
    var allow = {}; if (view !== 'all') (SC.views[view] || []).forEach(function (c) { allow[c] = true; });
    SC.domains.forEach(function (d) {
      var h = document.createElement('h3'); h.textContent = d.name + ' (' + d.max + '점)'; root.appendChild(h);
      d.items.forEach(function (it) {
        var row = document.createElement('div'); row.className = 'manual-row';
        var inView = view === 'all' || allow[it.code];
        row.innerHTML = '<div class="name">' + esc(it.code + ' · ' + it.name) + (inView ? '' : ' <span class="chip draft">이 방향 판단 불가</span>') + '<small>' + esc(it.criterion) + '</small></div>';
        var seg = document.createElement('div'); seg.className = 'seg';
        [0, 1, 2, 3, 4, 5].forEach(function (v) {
          var b = document.createElement('button'); b.type = 'button'; b.textContent = v; b.dataset.code = it.code; b.dataset.val = v;
          if (v === 0) b.className = 'zero';
          b.title = v === 0 ? '판단 불가' : SC.scale[String(v)].label;
          b.classList.toggle('on', Number(state.items[it.code] || 0) === v);
          b.addEventListener('click', function () {
            state.items[it.code] = v;
            $$('button', seg).forEach(function (x) { x.classList.toggle('on', Number(x.dataset.val) === v); });
          });
          seg.appendChild(b);
        });
        row.appendChild(seg); root.appendChild(row);
      });
    });
  }

  /* ================= ① 영상 분석 ================= */
  $('#btn-demo-synth').addEventListener('click', function () {
    // 합성 랜드마크 시퀀스(걸음 사건 검출→각도→점수→판정 전체 경로 시험)
    var view = $('#view-select').value;
    var prof = { heelFirstDeg: 3, toeOffDeg: 5, kneeLoadDeg: 5, hyperExtDeg: 4, hipContactDeg: 12, hipAcceptDeg: 5, hipExtDeg: 4, shoulderHipCoupling: 0.5, headForward: 0.09, armSwingAmp: 0.05, armAsym: 0.45, trunkOscDeg: 5, stanceAsym: 0.12, kneeAsym: 0.25, stepCv: 0.11 };
    if (view === 'rear') prof = { heelFirstDeg: 8, toeOffDeg: 12, kneeLoadDeg: 14, hyperExtDeg: 1, hipContactDeg: 16, hipAcceptDeg: 7, hipExtDeg: 8, shoulderHipCoupling: 0.4, headForward: 0.05, armSwingAmp: 0.05, armAsym: 0.35, trunkOscDeg: 4, stanceAsym: 0.08, kneeAsym: 0.15, stepCv: 0.06 };
    var frames = FEAT.makeSyntheticGait(prof);
    var an = FEAT.analyzeFrames(frames, { view: view, fps: 30 });
    if (!an.ok) { toast(an.error || '합성 분석 실패'); return; }
    finishAnalysis(an, 'synthetic');
  });

  var landmarkerPromise = null;
  async function getLandmarker(onMsg) {
    if (landmarkerPromise) return landmarkerPromise;
    landmarkerPromise = (async function () {
      onMsg && onMsg('자세 추정 모델 불러오는 중…');
      var vbase = new URL('vendor/', document.baseURI).href;
      var vision = await import(vbase + 'vision_bundle.mjs');
      var fileset = await vision.FilesetResolver.forVisionTasks(vbase + 'wasm');
      var opts = {
        baseOptions: { modelAssetPath: vbase + 'pose_landmarker_lite.task', delegate: 'GPU' },
        runningMode: 'VIDEO', numPoses: 1,
        minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5
      };
      try { return await vision.PoseLandmarker.createFromOptions(fileset, opts); }
      catch (e) {
        opts.baseOptions.delegate = 'CPU';
        return await vision.PoseLandmarker.createFromOptions(fileset, opts);
      }
    })();
    landmarkerPromise.catch(function () { landmarkerPromise = null; });
    return landmarkerPromise;
  }

  $('#btn-analyze-video').addEventListener('click', async function () {
    var file = $('#video-file').files[0];
    var prog = $('#video-progress'), bar = $('#video-bar'), msg = $('#video-msg');
    if (!file) { toast('영상 파일을 먼저 골라 주세요'); return; }
    prog.hidden = false; bar.style.width = '2%'; msg.textContent = '준비 중…';
    var video = $('#video-preview'); video.hidden = false;
    $('#pose-canvas').hidden = true;
    video.src = URL.createObjectURL(file);
    try {
      await new Promise(function (res, rej) { video.onloadedmetadata = res; video.onerror = function () { rej(new Error('영상 디코딩 실패')); }; });
      if (video.duration > 15) msg.textContent = '15초가 넘어 앞 10초만 사용합니다.';
      var maxDur = Math.min(video.duration || 10, 10);
      var landmarker = await getLandmarker(function (m) { msg.textContent = m; });
      msg.textContent = '자세 점 추정 중…';
      var frames = [];
      video.currentTime = 0;
      await new Promise(function (r) { video.onseeked = r; });
      await video.play();
      var t0 = performance.now();
      await new Promise(function (resolve) {
        function loop() {
          if (video.ended || video.currentTime >= maxDur) { resolve(); return; }
          var now = performance.now();
          try {
            var out = landmarker.detectForVideo(video, now);
            if (out && out.landmarks && out.landmarks[0]) {
              frames.push({ t: video.currentTime, landmarks: out.landmarks[0].map(function (p) { return { x: p.x, y: p.y, z: p.z, visibility: p.visibility }; }) });
            }
          } catch (e) { /* 프레임 스킵 */ }
          var pct = Math.min(95, 5 + 90 * (video.currentTime / maxDur));
          bar.style.width = pct.toFixed(0) + '%';
          msg.textContent = '자세 점 추정 중… ' + frames.length + '프레임 (' + Math.round(video.currentTime) + '초 / ' + Math.round(maxDur) + '초)';
          requestAnimationFrame(loop);
        }
        loop();
      });
      video.pause();
      bar.style.width = '100%';
      if (frames.length < 10) throw new Error('자세를 충분히 인식하지 못했습니다(프레임 ' + frames.length + '). 전신이 화면에 꽉 차게, 옆모습으로 다시 찍어 주세요.');
      var fps = frames.length / Math.max(0.1, frames[frames.length - 1].t - frames[0].t);
      var view = $('#view-select').value;
      var an = FEAT.analyzeFrames(frames, { view: view, fps: Math.max(5, Math.min(60, fps)) });
      if (!an.ok) throw new Error(an.error || '걸음 검출 실패');
      finishAnalysis(an, 'video');
      msg.textContent = '완료 — ' + frames.length + '프레임 · 걸음 ' + an.events.steps + '회 · 관절 가시율 ' + Math.round(an.visibility * 100) + '%';
    } catch (err) {
      console.error(err);
      prog.hidden = true;
      $('#model-status').innerHTML = '<b>영상 분석을 실행할 수 없습니다:</b> ' + esc(err.message || err) + ' — <b>② 수동 체크</b>로 같은 점수·판정을 계산할 수 있습니다. (로컬 서버 필요: <code>python3 serve.py</code> 또는 <code>실행-로컬서버.bat</code>)';
      toast('영상 분석 실패 — 수동 체크를 이용해 주세요');
    }
  });

  $('#photo-file').addEventListener('change', function () {
    var f = this.files[0];
    $('#photo-note').textContent = f ? '사진이 선택되었습니다: ' + f.name + ' — 사진은 정적 자세 참고용이며 보행점수 100은 영상으로 계산합니다.' : '';
  });

  function finishAnalysis(an, mode) {
    state.view = an.view; state.mode = mode; state.analysis = an;
    state.items = Object.assign({}, an.items);
    runBoundary(state.items, an.view, mode, an);
  }

  /* ================= 공통: 점수·판정 → 결과 렌더 ================= */
  function runBoundary(items, view, mode, analysis) {
    state.items = items; state.view = view; state.mode = mode; state.analysis = analysis || null;
    var res = ENG.judge(items, AGT.types, SC);
    res.analysis = analysis || null; res.mode = mode; res.view = view;
    state.result = res;
    renderResult();
    switchTab('result');
  }

  function evidenceHtml(res) {
    var top = res.representative || res.top[0];
    if (!top) return '';
    var t = AGTBYID[top.id];
    var rows = top.evidence.map(function (e) {
      var it = ENG.itemList(SC).filter(function (x) { return x.code === e.item; })[0] || { name: e.item };
      var st = e.matched === null ? '<span class="chip draft">판단 불가</span>' : (e.matched ? '<span class="chip ok">일치</span>' : '<span class="chip bad">불일치</span>');
      return '<tr><td>' + esc(e.item + ' ' + it.name) + '</td><td class="num">' + (e.role === 'core' ? '핵심' : '보조') + '</td><td class="num">' + e.op + ' ' + e.value + '</td><td class="num">' + (e.actual || '0(판단불가)') + '</td><td>' + st + '</td></tr>';
    }).join('');
    return '<table class="tbl"><thead><tr><th>관찰 특징(점수 항목)</th><th class="num">역할</th><th class="num">조건</th><th class="num">점수</th><th>결과</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function domainBars(sc) {
    return sc.domains.map(function (d) {
      var pct = d.status === '보류' ? 0 : d.converted;
      var color = d.status === '보류' ? '#9ca3af' : (d.converted >= 80 ? '#15803d' : (d.converted >= 60 ? '#0e8a63' : (d.converted >= 40 ? '#b45309' : '#b91c1c')));
      return '<div class="domain"><div class="dhead"><span>' + esc(d.name) + '</span><span>' + (d.status === '보류' ? '판단 보류' : d.converted + '점') + ' <small>(' + d.raw + '/' + d.max + ' · ' + d.judgeable + '/4)</small></span></div>' +
        '<div class="track"><div class="fill" style="width:' + pct + '%;background:' + color + '"></div></div></div>';
    }).join('');
  }

  function itemTable(sc, analysis) {
    var rows = '';
    sc.domains.forEach(function (d) {
      d.items.forEach(function (it) {
        var v = it.value;
        var ev = analysis && analysis.evidence && analysis.evidence[it.code];
        var crit = SC.domains.filter(function (x) { return x.code === d.code; })[0].items.filter(function (x) { return x.code === it.code; })[0].criterion;
        rows += '<tr' + (v === 0 ? ' style="color:#8a8f98"' : '') + '><td>' + esc(it.code + ' ' + it.name) + '</td><td class="num"><b>' + (v === 0 ? '판단불가' : v) + '</b></td><td>' + esc(ev ? ev.reason : crit) + '</td></tr>';
      });
    });
    return '<table class="tbl"><thead><tr><th>항목</th><th class="num">점수</th><th>근거·관찰 기준</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function typeCard(res) {
    var rep = res.representative;
    var top = res.top;
    function row(t, k) {
      var sim = Math.round(t.similarity);
      return '<tr><td class="num">' + (k + 1) + '</td><td><b>' + esc(t.id) + '</b> · ' + esc(t.name) + '</td><td class="num">' + sim + '%</td><td class="num">' + t.raw + '</td><td>' + (t.eligible ? '<span class="chip ok">후보</span>' : '<span class="chip draft">핵심 불일치</span>') + '</td></tr>';
    }
    var html = '';
    if (rep) {
      html += '<div class="area-box"><div class="tiny">가장 가까운 복합 유형</div><div class="pa">' + esc(rep.id) + ' · ' + esc(rep.name) + '</div>' +
        '<div>' + esc(rep.type.summary) + '</div>' +
        '<div class="tiny">일치율 ' + rep.similarity + '% · 일치 가중 ' + rep.hitWeight + ' · 1·2위 차이 ' + res.margin + ' · 신뢰도 ' + res.score.total.reliability + '</div></div>';
    } else {
      html += '<div class="area-box" style="background:#f6f6f6;border-color:#ddd"><div class="tiny">판정 보류</div><div class="pa">대표 유형을 정하지 않았습니다</div><div class="tiny">' + esc(res.reasons.join(' ')) + '</div></div>';
    }
    html += '<h3>유사도 1~3순위</h3><table class="tbl"><thead><tr><th class="num">#</th><th>유형</th><th class="num">유사도</th><th class="num">점수</th><th>판정</th></tr></thead><tbody>' + top.map(row).join('') + '</tbody></table>';
    if (top.length > 1 && res.status !== '대표') html += '<p class="tiny">보류 사유: ' + esc(res.reasons.join(' ')) + '</p>';
    return html;
  }

  function exerciseCard(full, ex, i) {
    return '<div class="exercise"><h4>' + (i === 0 ? '오늘의 운동 ①' : '오늘의 운동 ②') + ' · ' + esc(full.name) + ' <span class="chip">' + esc(full.category) + '</span> <small>' + esc(ex.id) + '</small></h4>' +
      (full.feature ? '<div class="ex-feature"><b>특징</b> ' + esc(full.feature) + '</div>' : '') +
      (full.general_effect ? '<div class="ex-effect"><b>일반적 효과</b> ' + esc(full.general_effect) + '</div>' : '') +
      (full.algowalk_tip ? '<div class="ex-tip"><div class="ex-tip-title">알고 하는 운동의 꿀팁</div><div>' + esc(full.algowalk_tip) + '</div></div>' : '') +
      '<div class="tiny">일반 개념: ' + esc(full.concept || '') + '</div>' +
      '<div class="tiny">소장 관점: ' + esc(full.insight || '') + ' <span class="chip draft">감수 전</span></div>' +
      '<div class="aware"><b>인지(awareness) — 이 느낌이 왔는지 확인</b>' +
      '<div>① 힘: ' + esc(ex.awareness.force) + '</div><div>② 체중·무게중심: ' + esc(ex.awareness.weight) + '</div><div>③ 정상 수축 느낌: ' + esc(ex.awareness.feel) + '</div><div>④ 흔한 잘못된 느낌: ' + esc(ex.awareness.wrong) + '</div><div><b>확인 질문: ' + esc(ex.awareness.ask) + '</b></div></div>' +
      '<div>큐: <b>' + esc(full.cue || ex.cue) + '</b></div><div class="tiny">스스로 점검: ' + esc(full.how_to_check || ex.how_to_check) + '</div>' +
      (full.video_url ? '<div class="video-slot"><video controls src="' + esc(full.video_url) + '"></video></div>' : '<div class="video-slot">쇼츠 임베드 슬롯 · 영상 준비 중 (대본 있음 · <code>EX-100</code> ' + esc(full.id) + ')</div>') +
      '</div>';
  }

  function conclusionHtml(res) {
    var cr = ENG.conclusionReasons(res, SC);
    if (!cr.chosen) return '';
    var sc = res.score;
    var decided = cr.decided;
    var t = res.representative ? res.representative.type : (res.top[0] ? res.top[0].type : null);
    var head = decided
      ? '「알고 걷자 분석 결론 100선」 중 <b>제' + cr.chosen.no + '번 · ' + esc(cr.chosen.id) + ' · 「' + esc(cr.chosen.name) + '」</b> 형태로 보입니다.'
      : '「알고 걷자 분석 결론 100선」 중 아직 하나로 단정하기 어렵습니다(판정 보류). 가장 가까운 후보는 <b>제' + cr.chosen.no + '번 · ' + esc(cr.chosen.id) + ' · 「' + esc(cr.chosen.name) + '」</b> (일치율 ' + Math.round(cr.chosen.similarity) + '%)입니다.';
    var reasonsHtml = cr.reasons.map(function (r, i) {
      return '<li><b>' + esc(r.principle) + '</b> — ' + esc(r.line.replace(r.principle + ' — ', '')) + '</li>';
    }).join('');
    var plan = '';
    if (t) {
      var exList = t.exercise_ids.slice(0, 2).map(function (id, i) {
        var f = EXBYID[id]; var nm = f ? f.name : (t.exercises.filter(function (x) { return x.id === id; })[0] || {}).name || id;
        return '<div><span class="chip ok">운동 ' + (i + 1) + '</span> <b>' + esc(nm) + '</b>' + (f ? ' <small>' + esc(f.category) + '</small>' : '') + '</div>';
      }).join('');
      var drillList = (t.drills || []).slice(0, 2).map(function (d, i) {
        return '<div><span class="chip">드릴 ' + (i + 1) + '</span> <b>' + esc(d.name) + '</b></div>';
      }).join('');
      plan = '<div class="concl-plan"><div class="concl-plan-title">오늘 바로 할 해결책' + (decided ? '' : ' (1순위 후보 기준)') + '</div>' +
        exList + drillList +
        '<div class="concl-cue">핵심 큐: <b>' + esc(t.cue) + '</b></div>' +
        '<div class="row"><a class="btn small" href="#detail-card">↓ 운동·드릴 자세히 보기</a><button class="btn small" id="btn-go-feedback">운동 후 소감 남기기(④) →</button></div></div>';
    }
    return '<div class="card conclusion" id="conclusion-card">' +
      '<div class="concl-kicker">🏁 최종 결론 — 「알고 걷자 분석 결론 100선」</div>' +
      '<div class="concl-head">' + head + '</div>' +
      '<div class="tiny">일치율 ' + Math.round(cr.chosen.similarity) + '% · 일치 특징 ' + cr.matchedCount + '개 · 종합 보행점수 ' + (sc.total.status === '보류' ? '보류' : fmtScore(sc.total.converted) + '점') + ' · 판단 신뢰도 ' + sc.total.reliability + (decided ? '' : ' · 보류 사유: ' + esc(res.reasons.join(' '))) + '</div>' +
      '<div class="concl-reasons-wrap"><div class="concl-sub">왜 그렇게 보나요? — 보행적 관점에서 타당한 이유</div>' +
      (reasonsHtml ? '<ol class="concl-reasons">' + reasonsHtml + '</ol>' : '<p class="tiny">일치한 관찰 특징이 적어 이유를 풀어내기 어렵습니다.</p>') +
      (cr.summary ? '<div class="tiny">한 줄 요약: ' + esc(cr.summary) + '</div>' : '') +
      '</div>' + plan + '</div>';
  }

  function typeDetail(t, res) {
    if (!t) return '';
    var sc = (res && res.analysis && res.analysis.sideCompare) || null;
    var gpHtml = t.patterns.map(function (id) {
      var g = GPBYID[id]; if (!g) return '';
      return gpItemHtml(g, sc ? ENG.estimateGpSide(g, sc) : null);
    }).join('');
    var wHtml = t.principles.map(function (no) {
      var w = WBYNO[no]; if (!w) return '<span class="chip">보행 ' + no + '선</span>';
      return '<div class="item-card"><h4>보행 ' + w.no + '선 · ' + esc(w.title) + '</h4><div>' + esc(w.oneLine || '') + '</div>' +
        (w.insight ? '<details><summary>통찰 풀이 보기</summary><div class="tiny" style="white-space:pre-wrap">' + esc(w.insight) + '</div></details>' : '') + '</div>';
    }).join('');
    var sensHtml = t.sensations.map(function (sid) {
      var q = GSBYID[sid]; if (!q) return '';
      return gsItemHtml(q, false, null);
    }).join('');
    var exHtml = t.exercises.map(function (ex, i) {
      var full = EXBYID[ex.id] || ex;
      return exerciseCard(full, ex, i);
    }).join('');
    var drillHtml = t.drills.map(function (d) {
      return '<div class="item-card"><h4>' + esc(d.name) + ' <span class="chip ' + (d.origin === 'notion' ? 'ok' : 'draft') + '">' + (d.origin === 'notion' ? '노션 ' + esc(d.source) + ' 원문 드릴' : '운동 100선 ' + esc(d.source) + '') + '</span></h4>' +
        (d.purpose ? '<div class="tiny">목적: ' + esc(d.purpose) + '</div>' : '') + (d.method ? '<div class="tiny">방법: ' + esc(d.method) + '</div>' : '') + (d.cue ? '<div>큐: <b>' + esc(d.cue) + '</b></div>' : '') + '</div>';
    }).join('');
    return '<div class="card" id="detail-card"><h2>문제 부위 → 원인 가설 → 운동</h2>' +
      '<div class="area-box"><div class="tiny">문제 부위(관찰 소견)</div><div class="pa">' + esc(t.problem_area) + '</div><div class="tiny">하위 문제: ' + esc(t.sub_problem) + '</div></div>' +
      '<p class="tiny">※ “원인”은 진단이 아니라 영상에서 보인 특징으로 추정한 <b>가능한 원인</b>입니다.</p>' +
      '<h3 id="gp-heading">관련 잘못된 보행패턴 (GP — 관찰의 언어 · <span class="gp-owner-badge">관찰·분석(치료사) 기록</span>)</h3>' +
      '<p class="tiny gp-owner-note">GP는 <b>관찰자(치료사·분석자)</b>가 영상에서 본 보행패턴으로, 소비자 자가입력·설문(문진)이 아닙니다. 각 패턴을 확인 체크하고 <b>[왼쪽] [오른쪽] [양쪽]</b> 관찰 위치를 남기면 기록에 저장됩니다' + (sc ? ' — 영상에 좌우 차이가 보이면 AI가 추정한 초기값을 미리 채워 두고, 관찰자가 다르면 버튼으로 고칩니다.' : ' — 수동 체크에는 좌우 영상 지표가 없어 위치를 비워 두었으니 관찰자가 직접 고릅니다.') + '</p>' +
      gpHtml +
      '<h3>확인할 불편감·감각 (GS — 신체감각 100선 · 느낌의 언어 · 본인이 느끼는 것)</h3>' +
      '<p class="tiny">문항은 환자가 느끼는 순수 감각만 담았습니다. 위치는 옆의 <b>[왼쪽] [오른쪽] [양쪽]</b> 버튼으로 함께 기록하며, 해석 가설은 질문과 분리해 접어 두었습니다. 실제 감각은 직접 기록(기기에만 저장)입니다.</p>' +
      sensHtml +
      '<p class="gs-safety" id="gs-safety-result" hidden>' + esc(GS_SAFETY_NOTICE) + '</p>' +
      '<p class="tiny">위 문항은 10개 분류 × 10문항(가상 연구용 초안 · 기준: 2026-12-15 신체감각 100선 개발 구상) 중 이 유형에 연결된 문항입니다. 이 질문은 진단이 아닙니다.</p>' +
      '<h3>오늘의 운동 (운동 100선 연결)</h3>' + exHtml +
      '<h3>오늘의 보행 드릴</h3>' + drillHtml +
      '<h3>재관찰 방법</h3><p>' + esc(t.recheck) + '</p>' +
      '<div class="row"><button class="btn primary" id="btn-save">기록에 저장(이 기기에만)</button><button class="btn" id="btn-print">인쇄 / PDF</button><button class="btn" id="btn-again">다시 찍기(①로)</button></div>' +
      '<p class="tiny">이 결과는 영상에서 눈으로 보이는 움직임만 본 참고용 점검입니다. 압력·COP·지면반력·근력은 측정하지 않았고, 통증의 원인이나 질환을 진단하지 않습니다. 기술 시험판 — 기준·판정은 연구 중이며 달라질 수 있습니다.</p>' +
      '</div><h3 class="card" style="display:block">관련 「보행 100선」 원리</h3>' + wHtml + '</div>';
  }

  function renderResult() {
    var res = state.result; if (!res) return;
    var sc = res.score, t = res.representative ? res.representative.type : (res.top[0] ? res.top[0].type : null);
    var root = $('#result-root');
    var head = '<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start">' +
      '<div><div class="tiny">알고 걷자 보행점수 100 · ' + (res.view === 'side' ? '옆모습' : res.view === 'rear' ? '뒷모습' : res.view === 'front' ? '정면' : '방향 제한 없음') + ' · ' + (res.mode === 'video' ? '영상 분석' : res.mode === 'synthetic' ? '합성 샘플(시험)' : res.mode === 'manual' ? '수동 체크' : '시나리오') + '</div>' +
      '<div class="score-big">' + (sc.total.status === '보류' ? '보류' : fmtScore(sc.total.converted)) + (sc.total.status === '보류' ? '' : '점') + '</div>' +
      '<div class="score-sub">원점수 ' + sc.total.raw + '점 / 판단가능 최대 ' + sc.total.max + '점 (' + sc.total.judgeable + '/' + sc.total.totalItems + '항목 판단, ' + sc.total.missing + '항목 판단 불가) — 0점 항목은 감점하지 않고 환산합니다.</div>' +
      '<div class="score-sub">판단 신뢰도: <b>' + sc.total.reliability + '</b>' + (res.analysis ? ' · 핵심 관절 가시율 ' + Math.round(res.analysis.visibility * 100) + '% · 걸음 ' + res.analysis.events.steps + '회' : '') + '</div></div>' +
      '<span class="chip">참고용 점검</span></div>' +
      (sc.total.status === '보류' ? '<p class="tiny" style="color:#b45309">종합 점수 보류 — 판단 가능한 항목이 12개에 못 미칩니다(현재 ' + sc.total.judgeable + '/20). 촬영을 다시 해 주세요.</p>' : '') +
      '<h3>영역별 점수 (5영역 × 20점)</h3>' + domainBars(sc) +
      '<details><summary>20항목 세부 점수·근거 보기</summary>' + itemTable(sc, res.analysis) + '</details></div>';
    var tc = '<div class="card"><h2>복합 보행 유형 판정 (AGT-100)</h2>' + typeCard(res) +
      '<details><summary>근거 특징 일치·불일치 표 보기</summary>' + evidenceHtml(res) + '</details>' +
      (res.representative ? '<p class="tiny">대표 유형 조건: 판단가능 ≥ 12/20 · 일치 가중 ≥ 4 · 1·2위 차이 ≥ 2. 연구용 분류입니다. 통증의 원인·질환을 영상으로 단정하지 않습니다.</p>' : '') + '</div>';
    root.innerHTML = conclusionHtml(res) + head + tc + (t ? typeDetail(t, res) : '');
    bindGsContainer(root); bindGpContainer(root); updateGsSafety(root);
    var b = $('#btn-save'); if (b) b.addEventListener('click', saveRecord);
    var p = $('#btn-print'); if (p) p.addEventListener('click', function () { window.print(); });
    var a = $('#btn-again'); if (a) a.addEventListener('click', function () { switchTab('analyze'); });
    var gf = $('#btn-go-feedback'); if (gf) gf.addEventListener('click', function () { switchTab('history'); renderHistory(); var r = $('#nextstep-root'); if (r) r.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }

  /* ================= ④ 기록·비교 ================= */
  function loadRecords() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function saveRecords(list) { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30))); } catch (e) { toast('저장 실패 — 화면을 캡처해 두세요'); } }
  function saveRecord() {
    var res = state.result; if (!res) return;
    var list = loadRecords();
    var t = res.representative ? res.representative.type : null;
    // GP 관찰 패턴 위치(side) — 관찰·분석(치료사) 기록, 기존 기록 형식에 gp 필드로 추가(하위 호환)
    var gp = ENG.normalizeGpRecord(collectGp($('#result-root')));
    var rec = {
      id: 'R' + Date.now(), date: new Date().toISOString(), mode: res.mode, view: res.view,
      items: Object.assign({}, state.items), converted: res.score.total.converted, raw: res.score.total.raw, max: res.score.total.max,
      judgeable: res.score.total.judgeable, agt: t ? t.id : null, agtName: t ? t.name : null,
      top1: res.top[0] ? { id: res.top[0].id, name: res.top[0].name, similarity: res.top[0].similarity } : null,
      gp: gp
    };
    list.unshift(rec); saveRecords(list);
    // GS 체크(감각) 저장(있으면) — 위치 속성(side: 왼쪽/오른쪽/양쪽) 포함
    var gs = collectGs($('#result-root'));
    try { localStorage.setItem(GSKEY_PREFIX + rec.id, JSON.stringify(gs)); } catch (e) {}
    renderHistory();
    toast('기록에 저장했습니다 (' + list.length + '개)' + (Object.keys(gp).length ? ' · GP 관찰 ' + Object.keys(gp).length + '개' : '') + (Object.keys(gs).length ? ' · 감각 ' + Object.keys(gs).length + '개' : ''));
  }
  /* ---- 운동 후 소감·변화 → 다음 단계 해결책 (④) ---- */
  function loadFeedback() { try { var o = JSON.parse(localStorage.getItem(FBKEY) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; } }
  function saveFeedbackMap(m) { try { localStorage.setItem(FBKEY, JSON.stringify(m)); } catch (e) { toast('소감 저장 실패 — 기기 저장공간을 확인해 주세요'); } }

  function renderFeedbackControls() {
    var croot = $('#fb-change-buttons'); if (!croot) return;
    croot.innerHTML = '';
    ENG.FB_CHANGES.forEach(function (c) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'fb-btn' + (state.fb.change === c.key ? ' on' : ''); b.textContent = c.label; b.dataset.change = c.key;
      b.addEventListener('click', function () { state.fb.change = c.key; renderFeedbackControls(); });
      croot.appendChild(b);
    });
    var troot = $('#fb-tag-buttons'); troot.innerHTML = '';
    ENG.FB_TAGS.forEach(function (t) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'fb-btn tag' + (state.fb.tags.indexOf(t) >= 0 ? ' on' : ''); b.textContent = t; b.dataset.tag = t;
      b.addEventListener('click', function () {
        var i = state.fb.tags.indexOf(t);
        if (i >= 0) state.fb.tags.splice(i, 1); else state.fb.tags.push(t);
        renderFeedbackControls();
      });
      troot.appendChild(b);
    });
    var memo = $('#fb-memo'); if (memo && document.activeElement !== memo) memo.value = state.fb.memo || '';
  }
  function loadDraftForRecord(id) {
    var fb = loadFeedback()[id] || {};
    state.fb = { change: fb.change || null, tags: Array.isArray(fb.tags) ? fb.tags.slice() : [], memo: fb.memo || '' };
    renderFeedbackControls();
  }

  function nextStepObj(B, A, fb) {
    var delta = (A && A.converted != null && B.converted != null) ? Math.round((B.converted - A.converted) * 10) / 10 : null;
    return ENG.nextStep({
      agtId: B.agt || (A ? A.agt : null), delta: delta,
      fromScore: A ? A.converted : null, toScore: B.converted,
      change: fb ? fb.change : null, tags: fb ? fb.tags : [], agt: AGT, ex: EX
    });
  }
  function nextStepHtml(ns) {
    if (!ns) return '<p class="tiny">이 기록에는 연결된 유형(AGT)이 없어 다음 단계를 계산할 수 없습니다.</p>';
    var exHtml = ns.exercises.map(function (e, i) {
      return '<div class="ns-item"><div><span class="chip ok">운동 ' + (i + 1) + '</span> <b>' + esc(e.name) + '</b> <small>' + esc(e.id + (e.category ? ' · ' + e.category : '')) + '</small></div>' +
        (e.feature ? '<div class="tiny">' + esc(e.feature) + '</div>' : '') +
        '<div class="tiny"><b>' + esc(e.note) + '</b></div>' + (e.cue ? '<div class="tiny">큐: ' + esc(e.cue) + '</div>' : '') + '</div>';
    }).join('');
    var drillHtml = ns.drills.map(function (d, i) {
      return '<div class="ns-item"><div><span class="chip">드릴 ' + (i + 1) + '</span> <b>' + esc(d.name) + '</b></div><div class="tiny"><b>' + esc(d.note) + '</b></div>' + (d.cue ? '<div class="tiny">큐: ' + esc(d.cue) + '</div>' : '') + '</div>';
    }).join('');
    return '<div class="nextstep ns-' + ns.level + '">' +
      '<div class="ns-kicker">다음 단계 해결책 · ' + esc(ns.typeId + ' ' + ns.typeName) + '</div>' +
      '<div class="ns-level">' + esc(ns.levelLabel) + '</div>' +
      '<div class="ns-headline">' + esc(ns.headline) + '</div>' +
      '<ul class="ns-because">' + ns.because.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>' +
      '<div class="ns-block"><div class="ns-title">해결 운동</div>' + exHtml + '</div>' +
      '<div class="ns-block"><div class="ns-title">보행 드릴</div>' + drillHtml + '</div>' +
      '<div class="ns-cue"><b>핵심 큐</b> ' + esc(ns.cue) + '<br><span class="tiny">확인 질문: ' + esc(ns.ask) + '</span></div>' +
      '<div class="ns-caution">' + esc(ns.caution) + '</div>' +
      (ns.recheck ? '<div class="tiny">재촬영: ' + esc(ns.recheck) + '</div>' : '') +
      '</div>';
  }
  function previousRecord(list, rec) {
    var idx = -1; list.forEach(function (r, i) { if (r.id === rec.id) idx = i; });
    return (idx >= 0 && idx + 1 < list.length) ? list[idx + 1] : null;
  }
  function showNextStep(recId, A) {
    var root = $('#nextstep-root'); if (!root) return;
    var list = loadRecords(); var B = list.filter(function (x) { return x.id === recId; })[0];
    if (!B) { root.innerHTML = '<p class="tiny">기록을 고르면 다음 단계 해결책이 여기에 나옵니다.</p>'; return; }
    var fb = loadFeedback()[recId] || null;
    if (!fb) { root.innerHTML = '<p class="tiny">이 기록에는 아직 소감이 없습니다. 위에서 변화·느낌을 골라 저장하면 <b>다음 단계 해결책</b>이 여기에 나옵니다.</p>'; return; }
    if (!A) A = previousRecord(list, B);
    root.innerHTML = nextStepHtml(nextStepObj(B, A, fb));
  }
  function fbSummaryHtml(r) {
    var fb = loadFeedback()[r.id]; if (!fb) return '';
    var label = ENG.fbChangeLabel(fb.change) || '변화 미입력';
    return '<br><span class="tiny">소감: <b>' + esc(label) + '</b>' + ((fb.tags && fb.tags.length) ? ' · ' + esc(fb.tags.join(', ')) : '') + (fb.memo ? ' · "' + esc(fb.memo) + '"' : '') + '</span>';
  }
  function gpSummaryHtml(r) {
    var chips = gpChipsHtml(r && r.gp);
    if (!chips) return '';
    return '<br><span class="tiny gp-obs-line"><b>관찰 기록(GP 위치)</b> <span class="gp-owner-badge">치료사·분석 기록</span> ' + chips + '</span>';
  }

  /* ---- 신체감각 기록(④) — 위치 속성(side)과 함께 localStorage 저장 ---- */
  function loadGsRecord(recId) { try { var o = JSON.parse(localStorage.getItem(GSKEY_PREFIX + recId) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; } }
  function saveGsRecord(recId, obj) { try { localStorage.setItem(GSKEY_PREFIX + recId, JSON.stringify(obj)); return true; } catch (e) { return false; } }
  function renderGsSavedList(recId) {
    var root = $('#gs-saved-list'); if (!root) return;
    var list = loadRecords(); var rows = [];
    list.forEach(function (rec) {
      if (recId && rec.id !== recId) return;
      var saved = loadGsRecord(rec.id);
      var ks = Object.keys(saved); if (!ks.length) return;
      var chips = ks.map(function (id) {
        var s = saved[id]; var q = GSBYID[id] || {};
        var txt = q.text || (s && s.text) || id;
        var side = s && typeof s === 'object' ? s.side : null;
        return '<span class="chip">' + esc(id + ' ' + txt) + (side ? ' · ' + esc(side) : ' <span class="tiny">(위치 미선택)</span>') + '</span>';
      }).join('');
      rows.push('<div class="gs-saved"><b>저장된 감각 기록 ' + ks.length + '개</b> (' + new Date(rec.date).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ')<br>' + chips + '</div>');
    });
    root.innerHTML = rows.join('') || '<p class="tiny">저장된 감각 기록이 없습니다.</p>';
  }
  function renderGsHistory(recId) {
    var root = $('#gs-history-root'); if (!root) return;
    var list = loadRecords(); var rec = list.filter(function (x) { return x.id === recId; })[0];
    if (!rec) {
      root.innerHTML = '<p class="tiny">저장된 기록이 없습니다 — ③ 결과에서 기록에 저장하세요.</p>';
      updateGsSafety($('#gs-card')); renderGsSavedList(); return;
    }
    var saved = loadGsRecord(rec.id);
    var t = rec.agt ? AGTBYID[rec.agt] : null;
    var ids = (t && t.sensations) ? t.sensations.slice() : [];
    Object.keys(saved).forEach(function (id) { if (ids.indexOf(id) < 0 && GSBYID[id]) ids.push(id); });
    if (!ids.length) {
      root.innerHTML = '<p class="tiny">이 기록에는 연결된 신체감각 문항이 없습니다.</p>';
      updateGsSafety($('#gs-card')); renderGsSavedList(rec.id); return;
    }
    root.innerHTML = ids.map(function (id) {
      var q = GSBYID[id]; if (!q) return '';
      var s = saved[id];
      var checked = s ? (typeof s === 'boolean' ? s : !!s.checked) : false;
      var side = (s && typeof s === 'object') ? (s.side || null) : null;
      return gsItemHtml(q, checked, side);
    }).join('');
    bindGsContainer($('#gs-card'));
    updateGsSafety($('#gs-card'));
    renderGsSavedList(rec.id);
  }
  $('#gs-record').addEventListener('change', function () { renderGsHistory(this.value); });
  $('#btn-gs-save').addEventListener('click', function () {
    var id = $('#gs-record').value;
    if (!id) { toast('먼저 ③ 결과에서 기록을 저장해 주세요'); return; }
    var gs = collectGs($('#gs-history-root'));
    if (!saveGsRecord(id, gs)) { toast('감각 기록 저장 실패 — 기기 저장공간을 확인해 주세요'); return; }
    renderGsHistory(id);
    toast('감각 기록을 저장했습니다 (느낌 ' + Object.keys(gs).length + '개)');
  });

  function renderHistory() {
    var list = loadRecords();
    var selA = $('#cmp-a'), selB = $('#cmp-b');
    var opts = list.map(function (r) { return '<option value="' + r.id + '">' + new Date(r.date).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · ' + (r.converted === null ? '보류' : fmtScore(r.converted) + '점') + ' · ' + (r.agt || '보류') + '</option>'; }).join('');
    selA.innerHTML = opts; selB.innerHTML = opts;
    if (list.length > 1) { selA.value = list[1].id; selB.value = list[0].id; }
    // 소감 기록 선택상자
    var fbsel = $('#fb-record');
    if (fbsel) {
      var fbMap = loadFeedback();
      var prevSel = fbsel.value;
      fbsel.innerHTML = list.length ? list.map(function (r) {
        return '<option value="' + r.id + '">' + new Date(r.date).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · ' + (r.converted === null ? '보류' : fmtScore(r.converted) + '점') + ' · ' + (r.agt || '보류') + (fbMap[r.id] ? ' · 소감 있음' : '') + '</option>';
      }).join('') : '<option value="">저장된 기록이 없습니다 — ③ 결과에서 기록에 저장하세요</option>';
      if (list.length && prevSel && list.some(function (r) { return r.id === prevSel; }) && list.length === state.fbListLen) fbsel.value = prevSel;
      else if (list.length) fbsel.value = list[0].id;
      state.fbListLen = list.length;
      if (list.length) { loadDraftForRecord(fbsel.value); showNextStep(fbsel.value); }
      else { state.fb = { change: null, tags: [], memo: '' }; renderFeedbackControls(); $('#nextstep-root').innerHTML = ''; }
    }
    // 신체감각 기록 선택상자(④)
    var gsel = $('#gs-record');
    if (gsel) {
      var gprev = gsel.value;
      gsel.innerHTML = list.length ? list.map(function (r) {
        return '<option value="' + r.id + '">' + new Date(r.date).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · ' + (r.converted === null ? '보류' : fmtScore(r.converted) + '점') + ' · ' + (r.agt || '보류') + '</option>';
      }).join('') : '<option value="">저장된 기록이 없습니다 — ③ 결과에서 기록에 저장하세요</option>';
      if (list.length && gprev && list.some(function (r) { return r.id === gprev; })) gsel.value = gprev;
      else if (list.length) gsel.value = list[0].id;
      renderGsHistory(list.length ? gsel.value : null);
    }
    var root = $('#history-list');
    if (!list.length) { root.innerHTML = '<p class="tiny">저장된 기록이 없습니다.</p>'; return; }
    root.innerHTML = list.map(function (r) {
      return '<div class="record"><div><b>' + (r.converted === null ? '보류' : fmtScore(r.converted) + '점') + '</b> · ' + esc(r.agt || '판정 보류') + ' ' + esc(r.agtName || '') + '<br><span class="tiny">' + new Date(r.date).toLocaleString('ko-KR') + ' · ' + esc(r.mode) + ' · ' + esc(r.view) + ' · 판단 ' + r.judgeable + '/20</span>' + fbSummaryHtml(r) + gpSummaryHtml(r) + '</div>' +
        '<button class="btn small danger" data-del="' + r.id + '">삭제</button></div>';
    }).join('');
    $$('#history-list [data-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        saveRecords(loadRecords().filter(function (x) { return x.id !== b.dataset.del; }));
        try { localStorage.removeItem(GSKEY_PREFIX + b.dataset.del); } catch (e) {}
        var fm = loadFeedback(); if (fm[b.dataset.del]) { delete fm[b.dataset.del]; saveFeedbackMap(fm); }
        renderHistory();
      });
    });
  }
  $('#fb-record').addEventListener('change', function () { loadDraftForRecord(this.value); showNextStep(this.value); });
  $('#fb-memo').addEventListener('input', function () { state.fb.memo = this.value; });
  $('#btn-fb-save').addEventListener('click', function () {
    var id = $('#fb-record').value;
    if (!id) { toast('먼저 ③ 결과에서 기록을 저장해 주세요'); return; }
    if (!state.fb.change) { toast('운동 후 변화를 먼저 선택해 주세요'); return; }
    var map = loadFeedback();
    map[id] = { change: state.fb.change, tags: state.fb.tags.slice(), memo: (state.fb.memo || '').trim(), savedAt: new Date().toISOString() };
    saveFeedbackMap(map);
    renderHistory();
    toast('소감을 저장했습니다 — 다음 단계 해결책을 만들었어요');
  });
  $('#btn-clear-history').addEventListener('click', function () { if (confirm('저장된 기록과 소감을 모두 지울까요?')) {
    saveRecords([]); saveFeedbackMap({});
    try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf(GSKEY_PREFIX) === 0) localStorage.removeItem(k); }); } catch (e) {}
    renderHistory(); $('#compare-root').innerHTML = '';
  } });

  function compare(A, B) {
    var items = ENG.itemList(SC);
    var rows = items.map(function (it) {
      var a = Number(A.items[it.code] || 0), b = Number(B.items[it.code] || 0);
      var both = a > 0 && b > 0;
      var d = both ? b - a : null;
      var cls = d === null ? 'delta-same' : (d > 0 ? 'delta-up' : (d < 0 ? 'delta-down' : 'delta-same'));
      var txt = d === null ? '비교 불가' : (d > 0 ? '+' + d + ' 좋아짐' : (d < 0 ? d + ' 나빠짐' : '그대로'));
      return { it: it, a: a, b: b, d: d, cls: cls, txt: txt };
    });
    var improved = rows.filter(function (r) { return r.d > 0; });
    var same = rows.filter(function (r) { return r.d === 0; });
    var worse = rows.filter(function (r) { return r.d !== null && r.d < 0; });
    var dTotal = (A.converted !== null && B.converted !== null) ? (B.converted - A.converted) : null;
    var html = '<div class="area-box"><div class="tiny">비교 A → B</div>' +
      '<div class="pa">' + (A.converted === null ? '보류' : fmtScore(A.converted) + '점') + ' → ' + (B.converted === null ? '보류' : fmtScore(B.converted) + '점') +
      (dTotal === null ? '' : ' <span class="' + (dTotal > 0 ? 'delta-up' : (dTotal < 0 ? 'delta-down' : 'delta-same')) + '">(' + (dTotal > 0 ? '+' : '') + fmtScore(dTotal) + ')</span>') + '</div>' +
      '<div class="tiny">유형 A: ' + esc(A.agt || '보류') + ' ' + esc(A.agtName || '') + ' → B: ' + esc(B.agt || '보류') + ' ' + esc(B.agtName || '') + '</div>' +
      '<div class="tiny">판단 항목 A ' + A.judgeable + '/20 → B ' + B.judgeable + '/20</div>' +
      '<div class="gp-cmp"><b>관찰 기록 — GP 패턴 위치(side)</b> <span class="gp-owner-badge">치료사·분석 기록</span>' +
      '<div class="tiny">A ' + (gpChipsHtml(A.gp) || 'GP 위치 기록 없음') + '</div>' +
      '<div class="tiny">B ' + (gpChipsHtml(B.gp) || 'GP 위치 기록 없음') + '</div></div></div>' +
      '<p><b>좋아진 항목</b> (' + improved.length + '): ' + (improved.length ? improved.map(function (r) { return '<span class="chip ok">' + esc(r.it.code + ' ' + r.it.name) + ' +' + r.d + '</span>'; }).join('') : '없음') + '</p>' +
      '<p><b>그대로인 항목</b> (' + same.length + '): ' + (same.length ? same.map(function (r) { return '<span class="chip">' + esc(r.it.code + ' ' + r.it.name) + '</span>'; }).join('') : '없음') + '</p>' +
      '<p><b>나빠진 항목</b> (' + worse.length + '): ' + (worse.length ? worse.map(function (r) { return '<span class="chip bad">' + esc(r.it.code + ' ' + r.it.name) + ' ' + r.d + '</span>'; }).join('') : '없음') + '</p>' +
      '<details open><summary>20항목 비교표</summary><table class="tbl"><thead><tr><th>항목</th><th class="num">A</th><th class="num">B</th><th class="num">변화</th></tr></thead><tbody>' +
      rows.map(function (r) { return '<tr><td>' + esc(r.it.code + ' ' + r.it.name) + '</td><td class="num">' + (r.a || '—') + '</td><td class="num">' + (r.b || '—') + '</td><td class="num ' + r.cls + '">' + r.txt + '</td></tr>'; }).join('') +
      '</tbody></table></details>';
    html += '<h3>운동 후 소감 → 다음 단계 해결책</h3>' + nextStepHtml(nextStepObj(B, A, loadFeedback()[B.id] || null));
    $('#compare-root').innerHTML = html;
  }
  $('#btn-compare').addEventListener('click', function () {
    var list = loadRecords(); var A = list.filter(function (x) { return x.id === $('#cmp-a').value; })[0], B = list.filter(function (x) { return x.id === $('#cmp-b').value; })[0];
    if (!A || !B) { toast('기록이 2개 이상 필요합니다'); return; }
    compare(A, B);
  });

  /* ================= ⑤ 자료 ================= */
  function renderDataList(kind) {
    var root = $('#data-list'); var h = '';
    if (kind === 'gp') {
      h = '<p class="tiny"><span class="gp-owner-badge">관찰·분석(치료사) 기록</span> 위치 속성 <b>side: ' + esc((GP.side_options || SIDE_OPTS).join(' / ')) + '</b> — GP의 위치는 소비자 자가입력·설문(문진)이 아니라 관찰자(치료사·분석)가 영상에서 본 기록입니다(문장에는 왼쪽/오른쪽을 쓰지 않음).</p>' +
        (GP.side_note ? '<p class="tiny">' + esc(GP.side_note) + '</p>' : '') +
        '<p class="tiny">GP-001~080: 노션 원문 74 + 빈 행 35~40 초안 6 · GP-081~100: 노션 원문 없음(초안 20)</p>' +
        GP.patterns.map(function (g) { return '<div class="item-card gp-item ' + (g.source === 'notion' ? '' : 'draft-card') + '"><h4>' + esc(g.id + ' ' + g.name) + ' <span class="chip ' + (g.source === 'notion' ? 'ok' : 'draft') + '">' + (g.source === 'notion' ? '노션 원문' : '가상 초안') + '</span></h4><div class="tiny">' + esc(g.problem_area) + ' · ' + esc(g.category) + (g.pattern_code ? ' · ' + esc(g.pattern_code) : '') + (g.priority ? ' · 우선순위 ' + esc(g.priority) : '') + ' · <span class="gp-side-meta">위치 속성 side: ' + esc(((g.side_attribute && g.side_attribute.options) || SIDE_OPTS).join('/')) + '</span></div><div>' + esc(g.definition) + '</div></div>'; }).join('');
    } else if (kind === 'gs') {
      h = gsDataHtml();
    } else if (kind === 'ex') {
      h = '<p class="tiny">운동 100선 전 항목: 이름 · 특징(feature) · 일반적 효과(general_effect) · 알고 하는 운동의 꿀팁(algowalk_tip) · 인지 5항목(awareness) — 전부 초안, 소장 감수 전.</p>' +
        EX.exercises.map(function (e) {
        return '<details class="item-card ' + (e.id === 'EX-001' ? '' : 'draft-card') + '"><summary><b>' + esc(e.id + ' ' + e.name) + '</b> (' + esc(e.name_en) + ') · ' + esc(e.category) + '</summary>' +
          (e.feature ? '<div class="ex-feature"><b>특징</b> ' + esc(e.feature) + '</div>' : '') +
          (e.general_effect ? '<div class="ex-effect"><b>일반적 효과</b> ' + esc(e.general_effect) + '</div>' : '') +
          (e.algowalk_tip ? '<div class="ex-tip"><div class="ex-tip-title">알고 하는 운동의 꿀팁</div><div>' + esc(e.algowalk_tip) + '</div></div>' : '') +
          '<div class="tiny">일반 개념: ' + esc(e.concept) + '</div><div class="tiny">소장 관점: ' + esc(e.insight) + '</div>' +
          '<div class="aware"><b>인지</b> · 힘: ' + esc(e.awareness.force) + ' / 체중: ' + esc(e.awareness.weight) + ' / 느낌: ' + esc(e.awareness.feel) + ' / 잘못: ' + esc(e.awareness.wrong) + ' / 질문: ' + esc(e.awareness.ask) + '</div>' +
          (e.id === 'EX-001' && e.video_url ? '<div class="video-slot"><video controls src="' + esc(e.video_url) + '"></video></div>' : '<div class="video-slot">쇼츠 임베드 슬롯 (video_url: ' + (e.video_url ? esc(e.video_url) : '비어 있음') + ') · 대본 ' + esc(e.shorts_script.duration_s) + '초</div>') +
          '<details><summary>쇼츠 대본 보기</summary><div class="tiny">후크: ' + esc(e.shorts_script.hook) + '<br>일반: ' + esc(e.shorts_script.general) + '<br>소장 관점: ' + esc(e.shorts_script.insight) + '<br>큐: ' + esc(e.shorts_script.cue_line) + '<br>질문: ' + esc(e.shorts_script.ask) + '</div></details></details>';
      }).join('');
    } else if (kind === 'agt') {
      h = AGT.types.map(function (t) {
        return '<details class="item-card"><summary><b>' + esc(t.id + ' ' + t.name) + '</b> · ' + esc(t.problem_area) + ' · ' + esc(t.sub_problem) + '</summary>' +
          '<div>' + esc(t.summary) + '</div><div class="tiny">핵심: ' + t.features.filter(function (f) { return f.role === 'core'; }).map(function (f) { return esc(f.item + f.op + f.value); }).join(', ') + ' · 보조: ' + t.features.filter(function (f) { return f.role === 'support'; }).map(function (f) { return esc(f.item + f.op + f.value); }).join(', ') + '</div>' +
          '<div class="tiny">운동: ' + esc(t.exercise) + ' (' + esc(t.exercise_ids.join(', ')) + ') · 드릴: ' + esc(t.drill) + '</div><div class="tiny">큐: ' + esc(t.cue) + '</div></details>';
      }).join('');
    } else if (kind === 'w100') {
      h = WALK.map(function (w) { return '<div class="item-card"><h4>보행 ' + w.no + '선 · ' + esc(w.title) + '</h4><div>' + esc(w.oneLine || '') + '</div></div>'; }).join('');
    }
    root.innerHTML = h;
    if (kind === 'gs') {
      $$('#gs-filter button').forEach(function (b) {
        b.addEventListener('click', function () {
          state.gsFilter = Number(b.dataset.gsCat) || 0;
          renderDataList('gs');
        });
      });
    }
  }
  function gsDataHtml() {
    var cats = GS.categories || GS.zones || [];
    var filter = Number(state.gsFilter || 0);
    var h = '<p class="three-langs">' + esc(THREE_LANGS_SENTENCE) + '</p>';
    h += '<p class="tiny">신체감각 100선(GS-001~GS-100) · 10개 분류 × 10문항 = 100문항 · 전부 가상 연구용 초안(source: draft) · 기준: ' + esc(GS.framework_ref || '2026-12-15 신체감각 100선 개발 구상') + ' · 좌우는 문항이 아니라 위치 속성(side: 왼쪽/오른쪽/양쪽)으로 기록합니다.</p>';
    if (GS.principles && GS.principles.length) {
      h += '<div class="gs-block"><h3>핵심 원칙 5가지</h3><ol class="gs-principles">' + GS.principles.map(function (p) {
        return '<li><b>' + esc(p.name) + '</b> — ' + esc(p.text) + '</li>';
      }).join('') + '</ol></div>';
    }
    var ce = GS.clinical_example;
    if (ce) {
      h += '<div class="gs-block gs-example"><h3>' + esc(ce.title) + '</h3>' +
        '<table class="tbl"><thead><tr><th>발생 시점</th><th>환자가 느낀 감각 (느낌의 언어)</th><th>치료자 해석 (가설 · 감각과 분리)</th></tr></thead><tbody>' +
        (ce.rows || []).map(function (r) {
          return '<tr><td>' + esc(r.moment) + '</td><td>' + esc(r.sensation) + (r.gs_ref && r.gs_ref.length ? ' <span class="gs-id">' + esc(r.gs_ref.join(', ')) + '</span>' : '') + '</td><td>' + esc(r.interpretation) + '</td></tr>';
        }).join('') + '</tbody></table>' +
        '<div class="ex-line"><b>검증 방법</b> ' + esc(ce.verification) + '</div>' +
        '<div class="ex-line"><b>핵심 큐</b> ' + esc(ce.cue) + '</div>' +
        '<div class="ex-line"><b>교정 드릴</b> ' + esc(ce.drill) + '</div>' +
        '<div class="ex-line"><b>재평가</b> ' + esc(ce.recheck) + '</div>' +
        (ce.note ? '<div class="tiny">' + esc(ce.note) + '</div>' : '') + '</div>';
    }
    h += '<div class="row gs-filter" id="gs-filter">' +
      '<button type="button" class="btn small' + (filter === 0 ? ' on' : '') + '" data-gs-cat="0">전체 (' + GS.questions.length + ')</button>' +
      cats.map(function (c) {
        var no = c.no || c.zone;
        var nm = c.name || '';
        var cnt = GS.questions.filter(function (q) { return gsCatNo(q) === no; }).length;
        return '<button type="button" class="btn small' + (filter === no ? ' on' : '') + '" data-gs-cat="' + no + '">' + no + '. ' + esc(nm) + ' (' + cnt + ')</button>';
      }).join('') + '</div>';
    var qs = GS.questions.filter(function (q) { return filter === 0 || gsCatNo(q) === filter; });
    h += '<p class="tiny">' + (filter === 0 ? '10개 분류 전체 100문항' : (filter + '. ' + esc(gsCatName(qs[0] || {})) + ' ' + qs.length + '문항')) + ' · 문항 문장은 순수 감각, 원인 해석은 <b>치료자 해석 가설(별도)</b>로 분리</p>';
    h += qs.map(function (q) {
      var cno = gsCatNo(q);
      return '<div class="item-card draft-card gs-q" data-cat="' + cno + '"><h4>' + esc(q.id + ' ' + q.text) + ' <span class="gs-cat' + (cno >= 9 ? ' c' + cno : '') + '">' + esc(gsCatName(q)) + '</span> <span class="chip draft">초안</span></h4>' +
        '<div class="gs-question-note"><b>치료자 해석 가설(별도)</b> ' + esc(q.therapist_note || '') + '</div>' +
        (isSafetyQ(q) ? '<div class="tiny" style="color:#8f1d1d">' + esc(GS_SAFETY_NOTICE) + '</div>' : '') + '</div>';
    }).join('');
    return h;
  }
  $$('#data-buttons button').forEach(function (b) { b.addEventListener('click', function () { renderDataList(b.dataset.list); }); });

  /* ================= 시작 ================= */
  state.items = emptyItems();
  buildManualForm();
  buildScenarioButtons();
  bindGsContainer($('#result-root'));
  bindGsContainer($('#gs-card'));
  bindGpContainer($('#result-root'));
  var tl = $('#three-langs'); if (tl) tl.dataset.sentence = THREE_LANGS_SENTENCE;
  renderHistory();
  renderDataList('gp');
  window.__AG_APP__ = { state: state, runBoundary: runBoundary, compare: compare, SCENARIOS: SCENARIOS, FEAT: FEAT, ENG: ENG, showNextStep: showNextStep, nextStepObj: nextStepObj, nextStepHtml: nextStepHtml, renderHistory: renderHistory, collectGs: collectGs, renderGsHistory: renderGsHistory, loadGsRecord: loadGsRecord, gsCatName: gsCatName, isSafetyQ: isSafetyQ, collectGp: collectGp, typeDetail: typeDetail, gpItemHtml: gpItemHtml };
})();
