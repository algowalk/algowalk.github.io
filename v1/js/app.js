/* 알고 걷자 통합 보행분석 v1 — 화면 · localStorage · MediaPipe 연동 */
(function () {
  'use strict';
  function boot() {
  var SC = window.AG_SCORING, AGT = window.AG_AGT || null, GP = window.AG_GP, GS = window.AG_GS, EX = window.AG_EX;
  /* 배포본에서 걸음 판단 100선(AGT) 잠금이 안 풀린 상태 = 암호문만 있고 window.AG_AGT 가 없음 */
  var LOCKED = !AGT;
  var ENG = window.AGEngine, FEAT = window.AGFeatures;
  var FEEL = window.AGFeel;
  var WALK = window.WALKING100 ? window.WALKING100.sets[0].items : [];
  var WBYNO = {}; WALK.forEach(function (w) { WBYNO[w.no] = w; });
  var GPBYID = {}; GP.patterns.forEach(function (g) { GPBYID[g.id] = g; });
  var EXBYID = {}; EX.exercises.forEach(function (e) { EXBYID[e.id] = e; });
  var NORMAL_DATA = window.AG_NORMAL || { notice: '', counts: {}, items: [] };
  var NORMAL = (window.AG_NORMAL && window.AG_NORMAL.items) ? window.AG_NORMAL.items : [];
  var NORMALBYID = {}; NORMAL.forEach(function (n) { NORMALBYID[n.id] = n; });
  var NBYNO = {}; NORMAL.forEach(function (n) { NBYNO[n.no] = n; });
  /* 보행 교정 운동 100선 카테고리 7종 — 표시 순서(소장님 안내 순: 근력 · 보행 드릴 · 가동성·스트레칭 · 호흡·체간 · 밸런스 · 감각·수용 · 자세 교정) */
  var EX_CATEGORY_ORDER = ['근력', '보행 드릴', '가동성·스트레칭', '호흡·체간', '밸런스', '감각·수용', '자세 교정'];
  function exCategories() {
    var counts = {};
    EX.exercises.forEach(function (e) { counts[e.category] = (counts[e.category] || 0) + 1; });
    return EX_CATEGORY_ORDER.filter(function (c) { return counts[c]; }).map(function (c) { return { name: c, count: counts[c] }; })
      .concat(Object.keys(counts).filter(function (c) { return EX_CATEGORY_ORDER.indexOf(c) < 0; }).map(function (c) { return { name: c, count: counts[c] }; }));
  }
  var AGTBYID = {}; if (AGT && AGT.types) AGT.types.forEach(function (t) { AGTBYID[t.id] = t; });
  var GSBYID = {}; GS.questions.forEach(function (q) { GSBYID[q.id] = q; });
  var SIDE_OPTS = GS.side_options || ['왼쪽', '오른쪽', '양쪽'];
  var GS_SAFETY_NOTICE = GS.safety_notice || '통증·저림·감각 저하가 계속되거나 심해지면 진료·전문의 상담을 권해 드립니다.';
  var THREE_LANGS_SENTENCE = GS.core_sentence || '정상 보행 패턴 100선은 움직임의 원리이고, 잘못된 보행 패턴 100선은 관찰의 언어이며, 신체감각 100선은 느낌의 언어이다.';
  function gsCatName(q) { return q.category_name || q.category || q.zone_name || ''; }
  function gsCatNo(q) { return q.category_no || q.category || q.zone || 0; }
  function isSafetyQ(q) { return !!q && (q.is_safety === true || gsCatNo(q) >= 9); }
  var KEY = 'agv1.records';
  var FBKEY = 'agv1.feedback';
  var GSKEY_PREFIX = 'agv1.gs.';
  var GS_STANDALONE_KEY = 'agv1.gs.standalone';   // 영상 기록 없이 따로 체크한 신체감각(GS) 기록 배열
  var GS_STANDALONE_OPT = '__standalone__';       // #gs-record 선택상자에서 「영상 없이 따로 기록」을 뜻하는 값
  /* 2026-12-28: 방향별 결과 보관 — 한 방향을 다시 분석해도 다른 방향 결과는 덮어쓰지 않는다 */
  var RVKEY = 'agv1.resultsByView';
  var RACTIVE = 'agv1.activeResultView';
  /* 2026-12-28(소장 지시): 결과 방향 칸 다섯 — 왼쪽 옆모습 · 오른쪽 옆모습 · 뒷모습 · 앞모습 · 통합.
   *  왼쪽·오른쪽 옆모습을 각각 다른 키(side-left · side-right)로 보관해 덮어쓰기(예전 'side' 하나)를 없앤다.
   *  옛 'side' 기록은 읽을 때 cameraSide에 따라 side-left/side-right로 옮겨 호환한다. */
  var VIEW_KEYS = ['side-left', 'side-right', 'rear', 'front', 'combined'];
  var INT_KEYS = ['side-left', 'side-right', 'rear', 'front'];
  var SLOT_KEYS = ['side-left', 'side-right', 'rear', 'front', 'combined'];
  var VIEW_LABEL = { 'side-left': '왼쪽 옆모습', 'side-right': '오른쪽 옆모습', rear: '뒷모습', front: '앞모습', combined: '통합', side: '옆모습(옛 기록)', all: '방향 제한 없음' };
  var VIEW_DESC = { 'side-left': '걷는 분의 왼쪽에서 걸어가는 모습', 'side-right': '걷는 분의 오른쪽에서 걸어가는 모습', rear: '등을 보이며 걸어감', front: '걸어오는 모습(정면)', combined: '왔다 갔다 한 번에 — 앞·뒤·옆 자동 나눔' };
  function viewLabel(v) { return VIEW_LABEL[v] || v || '방향 미지정'; }
  function normalizeResultKey(k) { return k === 'side' ? 'side-left' : k; }
  function resultKeyFor(view, cameraSide) { if (view === 'side') return cameraSide === 'right' ? 'side-right' : 'side-left'; return view || 'side-left'; }
  function resultDirLabel(res) {
    if (!res) return '방향 미지정';
    if (res.viewKey) return viewLabel(res.viewKey);
    if (res.view === 'side') return res.cameraSide === 'right' ? viewLabel('side-right') : (res.cameraSide === 'left' ? viewLabel('side-left') : '옆모습');
    return viewLabel(res.view);
  }
  function slotView(k) { return (k === 'side-left' || k === 'side-right') ? 'side' : k; }
  function slotCameraSide(k) { return k === 'side-left' ? 'left' : (k === 'side-right' ? 'right' : null); }

  /* ================= 화면 표기 규칙 (2026-12-28) =================
   *  약어를 풀어 쓴 이름 + 번호(앞자리 0 없음). 약어는 각 화면 첫 등장에만 괄호로 붙인다.
   *  걸음 판단 99번(AGT-99) · 잘못된 걷기 패턴 60번(GP-60) · 신체감각 60번(GS-60) · 운동 60번(EX-60)
   *  GP는 전체 번호 하나만 쓰고 문제 부위를 작게 붙인다. pattern_code(C01·T10…)와 분류는 ⓘ(근거)에만. */
  function idNo(id) { var m = String(id === undefined || id === null ? '' : id).match(/(\d+)/); return m ? parseInt(m[1], 10) : id; }
  function agtNo(t) { return (t && t.no !== undefined) ? t.no : idNo(t && t.id); }
  function agtLabel(no, abbr) { return '걸음 판단' + (abbr ? '(AGT)' : '') + ' ' + no + '번'; }
  function agtLabelId(id, abbr) { return agtLabel(idNo(id), abbr); }
  function gpNo(g) { return (g && g.no !== undefined) ? g.no : idNo(g && g.id); }
  function gpPlainName(g) { return String((g && g.name) || '').replace(/^[A-Z]{1,2}\d{2}\s+/, ''); }
  function gpLabel(no, abbr) { return '잘못된 걷기 패턴' + (abbr ? '(GP)' : '') + ' ' + no + '번'; }
  function gsLabel(q, abbr) { return '신체감각' + (abbr ? '(GS)' : '') + ' ' + idNo(q && q.id) + '번'; }
  function exLabel(e, abbr) { return '운동' + (abbr ? '(EX)' : '') + ' ' + idNo(e && e.id) + '번'; }
  function gsLabelById(id, abbr) { return gsLabel({ id: id }, abbr); }
  function exLabelById(id, abbr) { return exLabel({ id: id }, abbr); }
  function gpLabelById(id, abbr) { return gpLabel(idNo(id), abbr); }

  var state = { items: null, view: 'side', mode: null, analysis: null, result: null, currentRecord: null, comparing: null, fb: { change: null, tags: [], memo: '' }, exFilter: '', resultsByView: {}, activeResultView: null, camSideChoice: 'unknown', gpObserverMode: false, mirrorChoice: 'normal', mirrorTouched: false, handConfirm: null, handBy: 'self', lastRun: null, slots: {}, f2Dir: '' };
  try { state.gpObserverMode = localStorage.getItem('agv1.gpObserverMode') === '1'; } catch (e) {}

  /* ================= 걸음 판단 100선(AGT) 비밀번호 잠금 (2026-12-29) =================
   *  배포본에는 AGT 자료가 암호문으로만 실린다(data/ag_agt.js · js/agt-lock.js).
   *  비밀번호를 넣어 열면 이 기기에 열쇠를 기억하고 화면을 다시 불러온다 — 그때부터 AGT 가 정상 로드된다. */
  function agtLockBoxHtml() {
    return '<div class="agt-lock" data-agt-lock>' +
      '<div class="agt-lock-head"><span aria-hidden="true">🔒</span> <b>알고걷자 윤남훈의 걸음 판단 100선(AGT)</b></div>' +
      '<p class="agt-lock-lead">이 자료는 소장이 허락한 사람만 보는 <b>핵심 자료</b>라 잠가 두었어요. 비밀번호를 넣으면 열려요.</p>' +
      '<div class="agt-lock-row"><label class="agt-lock-label">비밀번호 <input type="password" class="agt-lock-input" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done"></label>' +
      '<button type="button" class="btn primary agt-lock-open" data-agt-lock-open>열기</button></div>' +
      '<p class="tiny agt-lock-msg" role="status" aria-live="polite"></p>' +
      '<p class="tiny agt-lock-hint">한 번 열면 이 기기에서는 다음에도 열려 있어요. 공용 기기에서는 연 뒤 「이 기기에서 다시 잠그기」를 눌러 주세요.</p>' +
      '</div>';
  }
  function agtUnlockClick(btn) {
    var box = btn && btn.closest ? btn.closest('[data-agt-lock]') : null; if (!box) return;
    var input = box.querySelector('.agt-lock-input'), msgEl = box.querySelector('.agt-lock-msg');
    var pw = input ? input.value : '';
    if (!pw) { if (msgEl) msgEl.textContent = '비밀번호를 넣어 주세요.'; if (input) input.focus(); return; }
    var L = window.AGLock;
    if (!L || !L.tryUnlock) { if (msgEl) msgEl.textContent = '이 화면에서는 잠금을 풀 수 없어요 (HTTPS 주소로 열어 주세요).'; return; }
    btn.disabled = true; if (msgEl) msgEl.textContent = '확인 중…';
    L.tryUnlock(pw).then(function (r) {
      if (r && r.ok) { if (msgEl) msgEl.textContent = '열렸어요 — 화면을 다시 불러옵니다…'; try { window.location.reload(); } catch (e) {} return; }
      btn.disabled = false;
      if (input) { try { input.select(); } catch (e) {} input.focus(); }
      var reason = r && r.reason;
      if (msgEl) msgEl.textContent = (reason === 'config' || reason === 'no-crypto')
        ? '잠금 설정을 불러오지 못했어요. 잠시 뒤 다시 시도하거나 HTTPS 주소로 열어 주세요.'
        : '비밀번호가 맞지 않아요. 다시 넣어 주세요.';
    }).catch(function () { btn.disabled = false; if (msgEl) msgEl.textContent = '확인하지 못했어요. 잠시 뒤 다시 해 주세요.'; });
  }
  function agtRelockClick() {
    try { if (window.AGLock && window.AGLock.relock) window.AGLock.relock(); } catch (e) {}
    try { window.location.reload(); } catch (e) {}
  }
  /* 잠긴 상태에서 영상을 분석하려 할 때 — ① 탭 버튼 아래에 비밀번호 칸을 펼쳐 준다 */
  function agtLockPrompt() {
    var slot = $('#analyze-lock');
    if (!slot) { toast('걸음 판단 100선(AGT)이 잠겨 있어요 — 비밀번호를 넣으면 열려요'); switchTab('result'); return; }
    if (!slot.innerHTML) slot.innerHTML = agtLockBoxHtml();
    slot.hidden = false;
    try { slot.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
    var i = slot.querySelector('.agt-lock-input'); if (i) i.focus();
    toast('걸음 판단 100선(AGT)이 잠겨 있어요 — 비밀번호를 넣어 주세요');
  }
  function enterLockedMode() {
    var rr = $('#result-root');
    if (rr) rr.innerHTML = '<div class="card" id="result-lock-card"><h2>② 지금 영상 결과 보기 — 🔒 잠김</h2>' + agtLockBoxHtml() +
      '<p class="tiny">잠금을 풀면 ① 영상 올리기에서 영상을 분석해 결과를 볼 수 있어요. 다른 100선(정상 보행 패턴 · 잘못된 보행 패턴 · 신체감각 · 보행 교정 운동)은 ⑤ 보행 분석 기준 100선에서 그대로 볼 수 있어요.</p></div>';
    var ir = $('#integrated-root'); if (ir) ir.innerHTML = '';
    var hl = $('#history-list');
    if (hl) hl.innerHTML = loadRecords().length
      ? '<p class="tiny">🔒 걸음 판단 100선(AGT)이 잠긴 상태예요. 이 기기에 저장된 기록이 있지만 잠금을 풀고 화면을 다시 열면 이어서 볼 수 있어요.</p>'
      : '<p class="tiny">저장된 기록이 없습니다.</p>';
    var nh = $('#analyze-lock'); if (nh) { nh.innerHTML = ''; nh.hidden = true; }
  }

  /* ================= 촬영 방향 선택(다섯 칸: 왼쪽 옆모습 · 오른쪽 옆모습 · 뒷모습 · 앞모습(정면) · 통합) =================
   *  · 왼쪽 옆모습 = 옛 「옆모습」 + 카메라가 걷는 분의 왼쪽 → view 'side', cameraSide 'left'
   *  · 오른쪽 옆모습 = view 'side', cameraSide 'right' (select 값 'side-right')
   *  · 아래 카메라 좌우 버튼(모르겠음 포함)으로 바꿀 수 있는 것은 그대로 둔다. */
  function viewSelRaw() { return ($('#view-select') && $('#view-select').value) || 'side'; }
  function currentViewSel() { var raw = viewSelRaw(); return raw === 'side-right' ? 'side' : raw; }
  function viewSelCameraSide() { var raw = viewSelRaw(); return raw === 'side' ? 'left' : (raw === 'side-right' ? 'right' : null); }
  function camSideShownFor(view) { return view === 'side' || view === 'combined'; }
  function currentCameraSide() { if (!camSideShownFor(currentViewSel())) return null; var c = state.camSideChoice; return (c === 'left' || c === 'right') ? c : null; }
  function syncCamSideFromView() {
    var vs = viewSelCameraSide();
    if (vs) state.camSideChoice = vs;
    try { localStorage.setItem('agv1.camSideChoice', state.camSideChoice); } catch (e) {}
  }
  function updateCamSideUI() {
    var v = currentViewSel(), wrap = $('#cam-side-wrap');
    var show = camSideShownFor(v);
    if (wrap) wrap.hidden = !show;
    var cur = show ? (state.camSideChoice || 'unknown') : null;
    $$('#cam-side-buttons .cam-side-btn').forEach(function (b) {
      var on = cur !== null && b.dataset.cam === cur;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  $$('#cam-side-buttons .cam-side-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      state.camSideChoice = b.dataset.cam; // 'left' | 'right' | 'unknown' — 방향을 바꿨다 돌아와도 남는다
      try { localStorage.setItem('agv1.camSideChoice', state.camSideChoice); } catch (e) {}
      updateCamSideUI();
    });
  });
  try { var csc = localStorage.getItem('agv1.camSideChoice'); if (csc === 'left' || csc === 'right' || csc === 'unknown') state.camSideChoice = csc; } catch (e) {}
  syncCamSideFromView();
  /* ================= 거울(셀피) 모드 · 주먹 쥔 손 확인 (2026-12-28) ================= */
  if ($('#mirror-select')) {
    $('#mirror-select').value = state.mirrorChoice;
    $('#mirror-select').addEventListener('change', function () { state.mirrorChoice = this.value; state.mirrorTouched = true; });
  }
  function resolveMirror(frames, mode, view) {
    if (state.mirrorTouched) return { value: state.mirrorChoice, source: 'user', basis: null };
    if (mode !== 'video') return { value: 'normal', source: 'default', basis: null };
    var est = FEAT.estimateMirror(frames);
    if (est.value === 'mirror' || est.value === 'normal') return { value: est.value, source: 'estimate', basis: est.basis };
    return { value: 'unknown', source: 'unknown', basis: est.basis };
  }
  function handByLabel() { return state.handBy === 'observer' ? '옆에서 본 사람' : '영상 올린 분'; }
  function mirrorNoticeHtml(res) {
    var mi = res && res.analysis && res.analysis.mirrorInfo; if (!mi || !mi.note) return '';
    if (mi.value === 'mirror') return '<div class="card mirror-notice" id="mirror-notice">🪞 <b>' + esc(mi.note) + '</b> <span class="tiny">(' + (mi.source === 'estimate' ? '영상 추정 — ' : '') + '좌우 지표·접지 L/R·좌우 비교·패턴 좌우를 모두 뒤집어 계산)' + (mi.basis ? ' <details class="info-fold"><summary>ⓘ</summary>' + esc(mi.basis) + '</details>' : '') + '</span></div>';
    if (mi.value === 'unknown') return '<div class="card mirror-notice mirror-warn" id="mirror-warn">⚠ <b>' + esc(mi.note) + '</b> <span class="tiny">' + esc(mi.basis || '') + '</span></div>';
    return '';
  }
  function handConfirmHtml(res) {
    if (!state.lastRun) return '';
    if (res.view !== 'side' && res.view !== 'combined') return '';
    var fs = (res.analysis && res.analysis.fistScene) || null;
    if (!fs || !fs.found) {
      // 주먹 쥔 장면이 실제로 없을 때는 질문을 묻지 않고 한 줄 안내만 남긴다 (촬영 안내 박스는 ① 탭 맨 위에 늘 있음).
      return '<div class="card fist-none" id="fist-none">영상에 주먹을 쥐어 보여 주는 장면이 없어 좌우를 자동으로만 맞췄습니다 — 다음부터는 오른손을 주먹 쥐고 보여 주세요.</div>';
    }
    var hc = (res.analysis && res.analysis.handConfirm) || {};
    var ans = state.handConfirm;
    var stateTxt = ans === 'yes' ? '✅ 좌우 확정 — 주먹 쥔 손 = 오른손 (' + esc(handByLabel()) + ' 확인)'
      : ans === 'no' ? '✅ 좌우 확정 — 주먹 쥔 손 = 왼손 → 좌우를 뒤집어 계산했습니다 (' + esc(handByLabel()) + ' 확인)'
        : '⚠ 좌우는 아직 확인되지 않았습니다';
    return '<div class="card hand-confirm" id="hand-confirm"><div class="hc-q"><b>영상에서 주먹을 쥔 손이 오른손입니까?</b></div>' +
      '<div class="tiny hc-found" id="hc-found">' + esc(fs.basis || '') + '</div>' +
      '<div class="row"><button type="button" class="btn small ' + (ans === 'yes' ? 'on primary' : '') + '" id="btn-hand-yes">예, 오른손입니다</button><button type="button" class="btn small ' + (ans === 'no' ? 'on primary' : '') + '" id="btn-hand-no">아니요, 왼손입니다</button></div>' +
      '<div class="row"><label class="tiny">답한 사람 <select id="hand-by-select"><option value="self"' + (state.handBy === 'self' ? ' selected' : '') + '>영상 올린 분</option><option value="observer"' + (state.handBy === 'observer' ? ' selected' : '') + '>옆에서 본 사람</option></select></label></div>' +
      '<div class="tiny hc-state" id="hand-confirm-state">' + stateTxt + (hc.applied === false && ans ? ' — 가까운 쪽 다리를 판별하지 못해 계산에는 적용하지 못했습니다' : '') + '</div></div>';
  }
  function rerunLast() {
    if (LOCKED) { agtLockPrompt(); return; }
    var lr = state.lastRun; if (!lr) return;
    var opts = { fps: lr.fps, cameraSide: lr.cameraSide, mirror: lr.mirror.value, mirrorSource: lr.mirror.source, mirrorBasis: lr.mirror.basis, handConfirm: state.handConfirm, handBy: handByLabel() };
    var an;
    if (lr.view === 'combined') an = FEAT.analyzeCombined(lr.frames, opts);
    else { opts.view = lr.view; an = FEAT.analyzeFrames(lr.frames, opts); }
    if (!an.ok) { toast(an.error || '다시 계산하지 못했습니다'); return; }
    // 2026-12-29: 같은 분석을 다시 계산하는 것(주먹 확인 등)은 새 기록을 쌓지 않고 같은 결과(resultId)의 기록을 고친다.
    var cur = state.result, meta = {};
    if (cur && cur.resultId && cur.view === lr.view) { meta.resultId = cur.resultId; meta.viewKey = cur.viewKey; }
    finishAnalysis(an, lr.mode, meta);
  }
  function cameraSideInfo(res) {
    var view = res && res.view, an = res && res.analysis;
    if (!view || !camSideShownFor(view)) return { label: '해당 없음', cls: 'na', code: 'na' };
    if (view === 'combined') {
      var csc2 = an && an.combinedCameraSide;
      if (csc2 === 'left') return { label: '왼쪽에서 촬영(걷는 분 기준)', cls: 'left', code: 'left' };
      if (csc2 === 'right') return { label: '오른쪽에서 촬영(걷는 분 기준)', cls: 'right', code: 'right' };
      if (an) return { label: '모르겠음 — 옆 구간 이동 방향으로 추정', cls: 'unknown', code: 'unknown', estimated: true };
      return { label: '해당 없음(수동 체크)', cls: 'na', code: 'na' };
    }
    var cs = (an && (an.cameraSide || (an.sideInfo && an.sideInfo.cameraSide))) || null;
    if (cs === 'left') return { label: '왼쪽에서 촬영(걷는 분 기준)', cls: 'left', code: 'left' };
    if (cs === 'right') return { label: '오른쪽에서 촬영(걷는 분 기준)', cls: 'right', code: 'right' };
    if (an) return { label: '모르겠음 — 영상에서 추정', cls: 'unknown', code: 'unknown', estimated: true };
    return { label: '해당 없음(수동 체크)', cls: 'na', code: 'na' };
  }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function toast(msg) {
    var t = document.getElementById('toast') || (function () { var d = document.createElement('div'); d.id = 'toast'; d.className = 'toast'; document.body.appendChild(d); return d; })();
    t.textContent = msg; t.classList.add('show'); clearTimeout(t._tm); t._tm = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function emptyItems() { var o = {}; ENG.itemList(SC).forEach(function (it) { o[it.code] = 0; }); return o; }
  function fmtScore(v) { return (v === null || v === undefined) ? '—' : (Math.round(v * 10) / 10).toFixed(1); }
  /* ===== 판정 % · 영상 3단계 문구 (2026-12-29 09:27 소장 확정) =====
   *  판정 % = 20항목 점수 합(100점 만점) 그대로 % — 1~5점 × 20항목 = 만점 100 → 합계 85점이면 85%.
   *  판단 불가(0점) 항목은 빼고 만점으로 환산한다(ENG.verdictPct). 정성 배지(판정/보류)와 판정 신뢰도(높음/중간/낮음)는 화면에서 쓰지 않는다.
   *  영상 3단계 문구 — 20/20 영상이 충분해요 · 10~19/20 영상이 조금 부족해요 · 10개 미만 영상이 다시 필요해요 (ENG.videoStage). */
  function fmtPct(v) { return (v === null || v === undefined) ? '—' : (String(Math.round(v * 10) / 10) + '%'); }
  function pctOfTotal(t) { return ENG.verdictPct(t); }
  function stageOfTotal(t) { return ENG.videoStage(t ? t.judgeable : 0, t ? t.totalItems : 20); }
  function judgedLine(t) { if (!t) return ''; return (t.totalItems || 20) + '가지 중 ' + (t.judgeable || 0) + '가지를 봤어요'; }
  function pctStageLine(t) { var st = stageOfTotal(t); return '판정 ' + fmtPct(pctOfTotal(t)) + ' · ' + st.label + ' (' + judgedLine(t) + ')'; }

  /* ================= 신체감각(GS) 위치 속성 공통 ================= */
  function gsItemHtml(q, checked, side) {
    var cno = gsCatNo(q);
    var catCls = cno >= 9 ? (' c' + cno) : '';
    return '<div class="gs-item' + (cno >= 9 ? ' is-safety' : '') + (checked ? ' is-on' : '') + '" data-gs-item="' + esc(q.id) + '" data-cat="' + cno + '">' +
      '<label class="gs-check"><input type="checkbox" data-gs="' + esc(q.id) + '"' + (checked ? ' checked' : '') + '> <span class="gs-id">' + esc(gsLabel(q)) + '</span> <span class="gs-text">' + esc(q.text) + '</span> <span class="gs-cat' + catCls + '">' + esc(gsCatName(q)) + '</span> <span class="chip draft gs-provisional">(임시)</span></label>' +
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

  /* ================= 잘못된 보행 패턴(GP) 위치 속성 — 관찰·분석(치료사) 기록 =================
     GP는 소비자 자가입력·설문(문진)이 아니라 관찰자(치료사·분석)가 영상에서 본 기록이다.
     GS(느낌의 언어 · 본인이 느끼는 것)와 시각적으로 구분한다(파란 계열 + 관찰자 배지). */
  function gpItemHtml(g, hint) {
    var side = hint && hint.side ? hint.side : null;
    var checked = !!side;
    var src = side ? 'ai' : '';
    return '<div class="item-card gp-item' + (g.source === 'notion' ? '' : ' draft-card') + (checked ? ' is-on' : '') + '" data-gp-item="' + esc(g.id) + '" data-side-source="' + src + '"' + (side ? ' data-ai-side="' + esc(side) + '"' : '') + '>' +
      '<label class="gp-check"><input type="checkbox" data-gp="' + esc(g.id) + '"' + (checked ? ' checked' : '') + '> <span class="gs-id">' + esc(gpNo(g)) + '번</span> <span class="gp-name">' + esc(gpPlainName(g)) + '</span> <span class="chip ' + (g.source === 'notion' ? 'ok' : 'draft') + '">' + (g.source === 'notion' ? '노션 원문' : '가상 초안') + '</span></label>' +
      '<div class="tiny"><b>' + esc(g.problem_area || g.category || '') + '</b> <span class="gp-code-i">ⓘ <details class="gp-code-info"><summary>근거·코드 보기</summary><div>잘못된 걷기 패턴 ' + esc(gpNo(g)) + '번 · 원문 코드 ' + esc(g.pattern_code || '없음') + ' · 분류 ' + esc(g.category || '없음') + (g.priority ? ' · 우선순위 ' + esc(g.priority) : '') + '</div></details></span></div>' +
      '<div class="gp-side-row" role="group" aria-label="관찰 위치 선택 — 관찰자 기록"><span class="gp-side-label">관찰 위치 <small>(관찰 기록)</small></span>' +
      SIDE_OPTS.map(function (s) { return '<button type="button" class="side-btn gp-side-btn' + (side === s ? ' on' : '') + '" data-gp-side="' + esc(g.id) + '" data-side="' + esc(s) + '" aria-pressed="' + (side === s ? 'true' : 'false') + '">' + esc(s) + '</button>'; }).join('') +
      '<span class="gp-side-src tiny">' + (side ? (src === 'ai' ? '영상으로 추정' : '관찰자 확인') : '고르면 기록에 남습니다') + '</span></div>' +
      (hint && hint.basis ? '<div class="gp-ai-note" data-ai-basis="' + esc(hint.basis) + '"><b>영상으로 추정</b> — ' + esc(hint.basis) + ' · 다르면 버튼을 눌러 바꿔 주세요</div>' : '') +
      '<div>' + esc(g.definition || g.check_point) + '</div>' + (g.patient_explain ? '<div class="tiny">쉬운 설명: ' + esc(g.patient_explain) + '</div>' : '') + (g.check_point ? '<div class="tiny">판별 포인트: ' + esc(g.check_point) + '</div>' : '') + '</div>';
  }
  function updateGpSrcLabel(item, cb) {
    if (!item) return;
    var src = $('.gp-side-src', item); if (!src) return;
    if (!cb || !cb.checked) src.textContent = '관찰자가 고르면 기록에 남습니다';
    else if ($('.side-btn.on', item)) src.textContent = item.dataset.sideSource === 'ai' ? '영상으로 추정' : '관찰자 확인';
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
        if (note && item.dataset.aiSide) note.textContent = '영상으로 추정: ' + item.dataset.aiSide + ' (근거: ' + (note.dataset.aiBasis || '') + ') → 관찰자 확인 ' + b.dataset.side + '으로 바꿈';
      }
      updateGpSrcLabel(item, cb);
      syncAutoRecordEdits(); // 걷기 패턴 위치를 바꾸면 자동 저장된 기록에도 바로 반영(2026-12-29)
    });
    root.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'gp-observer-switch') {
        state.gpObserverMode = !!e.target.checked;
        try { localStorage.setItem('agv1.gpObserverMode', state.gpObserverMode ? '1' : ''); } catch (er) {}
        var sec = document.getElementById('gp-section'); if (sec) sec.classList.toggle('observer-on', state.gpObserverMode);
        syncAutoRecordEdits();
        return;
      }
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
      syncAutoRecordEdits(); // 걷기 패턴 체크/해제도 자동 저장된 기록에 바로 반영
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
      var nm = gpPlainName(g) || e.name || '';
      return '<span class="chip gp-chip" data-gp-chip="' + esc(id) + '"' + (nm ? ' title="' + esc(nm) + '"' : '') + '>' + esc(gpLabelById(id) + ' · ' + (e.side || '위치 미선택')) + '</span>';
    }).join('');
  }

  /* ================= 탭 ================= */
  function switchTab(name) {
    $$('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === name); });
    $$('.tab').forEach(function (s) { s.classList.toggle('on', s.id === 'tab-' + name); });
    if (name === 'feel' && FEEL) FEEL.onShow();
    if (name === 'equip' && window.FootArchUI && window.FootArchUI.onShow) window.FootArchUI.onShow();
    if (name === 'result') { renderIntegrated(); if (state.result && $('#conclusion-card')) refreshScenarioCard(); else refreshFeelWidgets(); }
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }
  $$('#tabs button').forEach(function (b) { b.addEventListener('click', function () { switchTab(b.dataset.tab); }); });
  /* 2026-12-31: 연구소 첫 화면 「측정 기구」 링크(v1/?tab=equip)로 ⑥ 탭을 바로 연다 */
  function openTabFromUrl() {
    var want = null;
    try { want = new URLSearchParams(location.search).get('tab'); } catch (e) {}
    if (!want) { var mm = /^#tab-(\w+)$/.exec(location.hash || ''); if (mm) want = mm[1]; }
    var okTabs = { analyze: 1, result: 1, feel: 1, history: 1, data: 1, equip: 1 };
    if (want && okTabs[want]) switchTab(want);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openTabFromUrl);
  else setTimeout(openTabFromUrl, 0);

  /* ================= 20항목 직접 표시 — 결과 안 「직접 확인 · 관찰 기록」 · 영상 실패 시 「영상 없이 직접 표시하기」 =================
     영상에서 웹이 자동으로 판정하는 것이 기본이다. 수동 20항목 화면은 상단 탭이 아니라 결과 안 접힌 칸으로만 열린다. */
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
  /* ================= 본인의 보행 느낌 — 감각 팩터(점수 아님) 와 20항목 영상 채점 말 사다리 (2026-12-28) =================
   *  · 영상 채점(보행 점수 100, 5영역×4항목)은 웹이 영상에서 본 것 — 「웹이 영상에서 봄」.
   *  · 본인의 보행 느낌(감각 팩터)은 본인이 걸어 보고 답하는 느낌 — GS(신체감각 100선)와 연결, 점수·등급 없음(개수만 셈). */
  /* 2026-12-29 소장 확정(쉬운 말) — 20항목은 한글 부위명 「발 1 · 뒤꿈치가 닿는 곳」 형식 · F1~A1 영문 코드는 3층 접힘(ⓘ·details)에만 */
  var AREA_KO = { F: '발', K: '무릎', H: '고관절', P: '골반', A: '상체' };
  function areaCodeLabel(code) { var m = String(code || '').match(/^([A-Z])(\d+)$/); return m ? ((AREA_KO[m[1]] || m[1]) + ' ' + parseInt(m[2], 10)) : String(code || ''); }
  var AREA_LEGEND = '영역 이름: F=발 · K=무릎 · H=고관절 · P=골반 · A=상체';
  /* 5가지 힘 점수 이름 (2026-12-29 소장 확정 — 소비자 말) */
  var DOMAIN_EASY = {
    F: '발이 바닥을 받아 나아가는 힘', K: '무릎이 충격을 받아주는 힘', H: '엉덩이가 몸을 받아주는 힘',
    P: '몸통이 앞으로 넘어가는 흐름', A: '머리·어깨·팔이 따라오는 리듬'
  };
  function domainEasyName(code, fallback) { return DOMAIN_EASY[code] || fallback || code; }
  var FEEL_NAMES = {
    F1: '뒤꿈치가 닿는 곳', F2: '발끝이 향하는 방향', F3: '발이 뒤꿈치에서 앞쪽으로 넘어가는 흐름', F4: '발이 마지막에 밀고 나가는 방향',
    K1: '발이 닿은 직후 무릎이 굽혀 받아 주는가', K2: '무릎이 발끝 쪽을 향하는가', K3: '좌우 무릎이 비슷한 리듬으로 움직이는가', K4: '무릎이 대신 버티고 있지 않은가',
    H1: '체중이 딛는 발 위로 잘 올라가는가', H2: '엉덩이가 몸을 받아 주는가', H3: '다리가 뒤로 자연스럽게 남는가', H4: '좌우로 체중 받는 시간이 비슷한가',
    P1: '골반이 좌우로 흔들리지 않는가', P2: '중심이 스르륵 넘어가는가', P3: '골반과 몸통이 함께 움직이는가', P4: '골반과 몸통이 리듬에 맞게 돌아가는가',
    A1: '머리가 한쪽으로 기울지 않는가', A2: '어깨 좌우 높이가 비슷한가', A3: '좌우 팔이 비슷하게 흔들리는가', A4: '상체가 걸음 리듬에 맞게 따라오는가'
  };
  var FEEL_VERB = { F2: '향한다', F3: '넘어간다', F4: '밀고 나간다', K1: '받아 준다', K2: '향한다', K3: '이어진다', K4: '받는다', H1: '올라간다', H2: '받아 준다', H3: '펴진다', H4: '비슷하다', P1: '유지된다', P2: '넘어간다', P3: '이어진다', P4: '돌아간다', A1: '있다', A2: '같다', A3: '흔들린다', A4: '따라온다' };
  var F1_DIAGRAM = '<div class="f1-diagram" aria-label="뒤꿈치 원 도해: 테두리 외측·가운데·내측, 중심"><svg viewBox="0 0 190 78" width="190" height="78" role="img">' +
    '<ellipse cx="95" cy="40" rx="78" ry="30" fill="#f6fbf9" stroke="#0b6e4f" stroke-width="2"/>' +
    '<circle cx="24" cy="40" r="5" fill="#15803d"/><text x="8" y="72" font-size="10" fill="#14532d">외측 ①</text>' +
    '<circle cx="95" cy="10" r="5" fill="#0b6e4f"/><text x="70" y="8" font-size="10" fill="#124b3a">가운데 ②</text>' +
    '<circle cx="95" cy="40" r="6" fill="#b45309"/><text x="104" y="44" font-size="10" fill="#8a5a00">중심 ③</text>' +
    '<circle cx="166" cy="40" r="5" fill="#b91c1c"/><text x="156" y="72" font-size="10" fill="#7f1d1d">내측 ④</text></svg></div>';
  /* 풋 2 도해 — 위에서 본 발 셋(안쪽 말림 · 일자 · 바깥 벌어짐). 2027-01-02 안 C: 점수는 5단계, 방향은 따로 표기 */
  var F2_DIAGRAM = (function () {
    function pair(cx, deg, label) {
      return '<g transform="translate(' + cx + ',36)"><ellipse cx="-8" cy="-13" rx="4.2" ry="10.5" transform="rotate(' + (-deg) + ' -8 0)" fill="#e8f5ee" stroke="#0b6e4f" stroke-width="1.4"/><ellipse cx="8" cy="-13" rx="4.2" ry="10.5" transform="rotate(' + deg + ' 8 0)" fill="#e8f5ee" stroke="#0b6e4f" stroke-width="1.4"/><text x="-16" y="11" font-size="8.5" fill="#14532d">' + label + '</text></g>';
    }
    return '<div class="f2-diagram" aria-label="위에서 본 발 세 모양: 안쪽 말림·일자·바깥 벌어짐"><svg viewBox="0 0 210 52" width="210" height="52" role="img">' + pair(34, -10, '안쪽 말림') + pair(104, 0, '일자(0°)') + pair(174, 14, '바깥 벌어짐') + '</svg></div>';
  })();
  /* F2 벗어난 정도 5단계 말 — 2027-01-02 안 C(방향은 옆에 따로). 5점 구간은 0~12° 바깥(잠정) */
  var F2_LADDER = ['평균 범위 안', '조금 벗어남', '꽤 벗어남', '많이 벗어남', '크게 벗어남'];
  function f2DirWord(d) { return d === 'in' ? '안쪽' : (d === 'out' ? '바깥' : ''); }
  function feelLadder(code) {
    if (code === 'F1') return ['뒤꿈치 테두리 외측이 먼저 닿는다', '뒤꿈치 테두리 가운데가 먼저 닿는다', '뒤꿈치 원의 중심이 먼저 닿는다', '뒤꿈치 테두리 내측이 먼저 닿는다', '발 전체·앞축부터 닿는다'];
    var v = FEEL_VERB[code] || '된다';
    if (v === '있다') return ['아주 잘 지킨다', '잘 지킨다', '좀 덜 지킨다', '많이 덜 지킨다', '거의 못 지킨다'];
    if (v === '같다') return ['아주 잘 같다', '잘 같다', '좀 덜 같다', '많이 덜 같다', '거의 안 같다'];
    return ['아주 잘 ' + v, '잘 ' + v, '좀 덜 ' + v, '많이 덜 ' + v, '거의 안 ' + v];
  }
  function feelWord(code, val) {
    if (!val) return '모르겠음';
    // 2027-01-02 안 C: 풋 2 발 진행 방향은 5~1점 5단계(벗어난 정도) — 안쪽/바깥 방향은 점수 옆에 따로 표기한다(점수 말에 방향을 섞지 않는다).
    if (code === 'F2') return F2_LADDER[5 - val] || '';
    var l = feelLadder(code); return l[5 - val] || '';
  }
  function feelStateText(code, v) {
    if (!v) return '아직 고르지 않음 (모르겠음)';
    var w = feelWord(code, v);
    if (code === 'F2' && state.f2Dir) w = f2DirWord(state.f2Dir) + ' · ' + w;
    return w + ' · ' + v + '점(원래 척도)';
  }
  function feelItemName(code) { return FEEL_NAMES[code] || code; }
  function easyItemName(code, fallback) { return FEEL_NAMES[code] || fallback || code || ''; }

  function manualViewOptions(sel) {
    return [['side', '옆모습'], ['rear', '뒷모습'], ['front', '정면'], ['all', '방향 제한 없음(20항목 모두)']].map(function (o) {
      return '<option value="' + o[0] + '"' + (o[0] === sel ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('');
  }
  function manualRowHtml(it, view, items, allow) {
    var inView = view === 'all' || allow[it.code];
    var v0 = Number((items && items[it.code]) || 0);
    var code = it.code;
    var head = '<div class="name"><b>' + esc(areaCodeLabel(code)) + ' · ' + esc(feelItemName(code)) + '</b>' + (inView ? '' : ' <span class="chip draft">이 방향 판단 불가</span>') +
      ' <details class="why-info feel-i"><summary aria-label="항목 코드와 원래 기준">ⓘ</summary><div class="tiny">' + esc(code) + ' · ' + esc(AREA_LEGEND) + ' · 원래 항목명: ' + esc(it.name) + ' · 원래 기준: ' + esc(it.criterion) + '</div></details>' +
      '<div class="tiny feel-state" data-feel-state="' + code + '">' + (v0 ? esc(feelStateText(code, v0)) : '아직 고르지 않음 (모르겠음)') + '</div></div>';
    if (code === 'F2') {
      var f2sel = v0, f2dir = state.f2Dir || '';
      var f2opts = [5, 4, 3, 2, 1].map(function (v) {
        return '<button type="button" class="feel-btn f2b' + (f2sel === v ? ' on' : '') + '" data-code="F2" data-val="' + v + '">' + esc(F2_LADDER[5 - v]) + '</button>';
      }).join('') + '<button type="button" class="feel-btn zero' + (f2sel === 0 ? ' on' : '') + '" data-code="F2" data-val="0">모르겠음</button>';
      var f2dirs = [['out', '바깥으로 벌어짐(팔자)'], ['in', '안쪽으로 말림(안짱)']].map(function (o) {
        return '<button type="button" class="feel-btn f2d' + (f2dir === o[0] ? ' on' : '') + '" data-f2dir="' + o[0] + '">' + esc(o[1]) + '</button>';
      }).join('') + '<button type="button" class="feel-btn zero f2d' + (f2dir === '' ? ' on' : '') + '" data-f2dir="">모르겠음</button>';
      return '<div class="manual-row feel-row f2-row" data-code="F2" data-view-ok="' + inView + '">' + head +
        '<div class="tiny">뒷모습·앞모습 영상에서 보는 항목입니다(옆모습은 제외 — 깊이 추정 오차). 발끝이 평균 범위(0~12° 바깥)에서 얼마나 벗어났는지 고르고, 어느 쪽으로 벗어났는지(안쪽/바깥)를 따로 고르세요. <span class="f2-review-tag">참고 기준 — 5~1점 경계와 안쪽·바깥 폭은 문헌 근거가 아직 없어 ‘검토 중’ 2번 잠정 기준입니다.</span></div>' +
        F2_DIAGRAM + '<div class="seg mseg feel-btns f2-btns" role="group" aria-label="발 2 발끝이 향하는 방향 (벗어난 정도 5단계)">' + f2opts + '</div>' +
        '<div class="seg mseg feel-btns f2-dirs" role="group" aria-label="발 2 어느 쪽으로 벗어났나 (방향)">' + f2dirs + '</div></div>';
    }
    var lad = feelLadder(code);
    var f1note = code === 'F1' ? '<div class="tiny">발이 처음 땅에 닿는 순간, 뒤꿈치를 원으로 보았을 때 어느 곳이 먼저 닿는지 고르세요. ① 외측이 정상이고, 순서는 가운데 · 원의 중심 · 내측이며, 발 전체·앞축부터 닿으면 가장 나쁩니다. <span class="f1-review-tag">참고 기준 — 점수는 이 순서로 매기되, 원의 중심과 내측의 순서는 아직 문헌 근거가 없어 ‘검토 중’ 1번으로 두고 나중 조사 뒤 조정합니다.</span></div>' + F1_DIAGRAM : '';
    var f3note = code === 'F3' ? '<div class="tiny f3-feel-link">발바닥에서 체중이 어디로 지나가는지는 <a href="#gs-section" data-goto-feel="next">③ 내가 느낀 걸음 검사</a> 쪽에서 답합니다 — 같은 문항을 두 곳에서 묻지 않습니다.</div>' : '';
    var btns = [5, 4, 3, 2, 1].map(function (v) {
      return '<button type="button" class="feel-btn' + (v0 === v ? ' on' : '') + '" data-code="' + code + '" data-val="' + v + '">' + esc(lad[5 - v]) + '</button>';
    }).join('') + '<button type="button" class="feel-btn zero' + (v0 === 0 ? ' on' : '') + '" data-code="' + code + '" data-val="0">모르겠음</button>';
    return '<div class="manual-row feel-row" data-code="' + code + '" data-view-ok="' + inView + '">' + head + f1note + f3note + '<div class="seg mseg feel-btns" role="group" aria-label="' + esc(feelItemName(code)) + '">' + btns + '</div></div>';
  }
  function manualFormHtml(view, items) {
    var allow = {}; if (view !== 'all') (SC.views[view] || []).forEach(function (c) { allow[c] = true; });
    return SC.domains.map(function (d) {
      return '<h3>' + esc(domainEasyName(d.code, d.name)) + ' (' + d.max + '점)</h3>' + d.items.map(function (it) { return manualRowHtml(it, view, items, allow); }).join('');
    }).join('') +
      '<div class="tiny f3-plate-note"><b>참고 · 발바닥 압력</b><br>실제 발바닥 압력은 영상으로 보이지 않아 압력판으로 따로 확인해야 합니다. 종이 발자국으로 아치 지수(발 가운데 1/3의 접촉 면적 비율)를 볼 수 있고, 그걸로 아치가 무너졌는지 높은지와 압력이 쏠릴 만한 곳을 어느 정도 유추해 볼 수는 있습니다(실제 측정은 아님). 연구소에 압력판이 준비되면 방문 첫 측정은 무료로 해 드립니다.<br><b>검토 중 1번(F1)</b> — 이 항목도 점수는 그대로 매깁니다. 다만 뒤꿈치 원의 중심과 내측 중 어느 쪽이 더 나쁜지는 문헌 근거가 아직 없어, 지금 순서(중심 3·내측 2)는 소장 판단으로 둔 잠정 기준이며 더 조사한 뒤 조정합니다.<br><b>검토 중 2번(F2)</b> — 발 진행 방향의 5~1점 경계와 안쪽·바깥 폭도 아직 문헌 합의가 없어 잠정 기준입니다. 정상 성인 평균 약 5~7° 바깥, 정상 범위 약 −3~+20°(0°도 정상 범위 안)이며, 5점은 0~12° 바깥으로 두었습니다. 방향은 점수와 따로 표기하고 옆모습 영상에서는 채점하지 않습니다.</div>';
  }
  function manualFixCurView() { var sel = $('#manual-view'); return sel ? sel.value : 'side'; }
  function redrawManualFix() {
    var el = $('#manual-form'); if (el) el.innerHTML = manualFormHtml(manualFixCurView(), state.items || emptyItems());
  }
  function runManualFix() {
    // 2026-12-29: 같은 방향 결과를 고치는 것이면 방향 칸(viewKey)·카메라 좌우·resultId 를 그대로 이어받는다(새 기록 중복 방지).
    var mv = manualFixCurView(), cur = state.result, meta = {};
    if (cur && cur.resultId && cur.view === mv) {
      meta.resultId = cur.resultId; meta.viewKey = cur.viewKey;
      if (mv === 'side' && cur.cameraSide) meta.cameraSide = cur.cameraSide;
    }
    runBoundary(Object.assign({}, state.items || emptyItems()), mv, 'manual', null, meta);
  }
  function bindManualFix(root) {
    if (!root || root._manualFixBound) return; root._manualFixBound = true;
    root.addEventListener('click', function (e) {
      var t = e.target;
      if (t && t.id === 'btn-manual-run') { runManualFix(); return; }
      if (t && t.id === 'btn-manual-reset') { state.items = emptyItems(); state.f2Dir = ''; redrawManualFix(); return; }
      if (t && t.id === 'btn-manual-only') { openManualOnly(); return; }
      if (t && t.id === 'btn-hand-yes') { state.handConfirm = 'yes'; rerunLast(); return; }
      if (t && t.id === 'btn-hand-no') { state.handConfirm = 'no'; rerunLast(); return; }
      var b = t && t.closest ? t.closest('.mseg button[data-code]') : null;
      if (b && root.contains(b)) {
        state.items = state.items || emptyItems();
        var v = Number(b.dataset.val);
        state.items[b.dataset.code] = v;
        $$('button', b.parentNode).forEach(function (x) { x.classList.toggle('on', Number(x.dataset.val) === v); });
        var stEl = root.querySelector('[data-feel-state="' + b.dataset.code + '"]');
        if (stEl) stEl.textContent = feelStateText(b.dataset.code, v);
        return;
      }
      var db = t && t.closest ? t.closest('.f2d[data-f2dir]') : null;
      if (db && root.contains(db)) {
        state.f2Dir = db.dataset.f2dir || '';
        $$('.f2d', db.parentNode).forEach(function (x) { x.classList.toggle('on', (x.dataset.f2dir || '') === state.f2Dir); });
        var stEl2 = root.querySelector('[data-feel-state="F2"]');
        if (stEl2) stEl2.textContent = feelStateText('F2', (state.items && state.items.F2) || 0);
        return;
      }
    });
    root.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'hand-by-select') { state.handBy = e.target.value; rerunLast(); return; }
      if (!e.target || e.target.id !== 'manual-view') return;
      var view = e.target.value;
      state.items = state.items || emptyItems();
      if (view !== 'all') { var allow = {}; (SC.views[view] || []).forEach(function (c) { allow[c] = true; }); ENG.itemList(SC).forEach(function (it) { if (!allow[it.code]) state.items[it.code] = 0; }); }
      redrawManualFix();
    });
  }
  function manualFixBoxHtml(fixView) {
    return '<details class="card fix-box" id="manual-fix"><summary>직접 확인 · 관찰 기록 — 20항목 직접 표시 (영상 채점용)</summary>' +
      '<p class="tiny">위 결과는 <b>웹이 영상에서 본 것</b>입니다. 이 20항목은 <b>보행 점수 100(영상 채점)</b>을 고치는 칸입니다. 본인이 걸어 보고 느낀 것(감각 팩터)은 결과 아래 「본인의 보행 느낌」에서 따로 표시합니다 — 점수와 섞지 않습니다.</p>' +
      '<div class="row"><label>촬영 방향 <select id="manual-view">' + manualViewOptions(fixView) + '</select></label><button type="button" class="btn small" id="btn-manual-reset">초기화(모두 0)</button></div>' +
      '<div id="manual-form">' + manualFormHtml(fixView, state.items) + '</div>' +
      '<div class="row"><button type="button" id="btn-manual-run" class="btn primary">이 체크로 다시 보기</button></div></details>';
  }
  function openManualOnly() {
    state.items = state.items || emptyItems();
    var root = $('#result-root');
    root.innerHTML = '<div class="card manual-only-card" id="manual-only-card"><h2>영상 없이 직접 표시하기 — 20항목</h2>' +
      '<p class="tiny">영상 분석 없이, 직접 본 대로 20항목을 표시해 같은 점수·판정을 계산합니다.</p>' +
      '<div class="row"><label>촬영 방향 <select id="manual-view">' + manualViewOptions('side') + '</select></label><button type="button" class="btn small" id="btn-manual-reset">초기화(모두 0)</button></div>' +
      '<div id="manual-form">' + manualFormHtml('side', state.items) + '</div>' +
      '<div class="row"><button type="button" id="btn-manual-run" class="btn primary">이 체크로 점수·유형 보기</button></div></div>';
    bindManualFix(root);
    switchTab('result');
    window.scrollTo({ top: 0 });
  }

  /* ================= ① 영상 올리기 ================= */
  $('#btn-demo-synth').addEventListener('click', function () {
    if (LOCKED) { agtLockPrompt(); return; }
    // 합성 랜드마크 시퀀스(걸음 사건 검출→각도→점수→판정 전체 경로 시험)
    var view = currentViewSel(), an;
    var mirrorR = { value: state.mirrorTouched ? state.mirrorChoice : 'normal', source: state.mirrorTouched ? 'user' : 'default', basis: null };
    var hOpts = { handConfirm: state.handConfirm, handBy: handByLabel() };
    var frames0;
    if (view === 'combined') {
      frames0 = FEAT.makeSyntheticCombined({});
      an = FEAT.analyzeCombined(frames0, Object.assign({ fps: 30, cameraSide: currentCameraSide(), mirror: mirrorR.value, mirrorSource: mirrorR.source }, hOpts));
    } else {
      var prof = { heelFirstDeg: 3, toeOffDeg: 5, kneeLoadDeg: 5, hyperExtDeg: 4, hipContactDeg: 12, hipAcceptDeg: 5, hipExtDeg: 4, shoulderHipCoupling: 0.5, headForward: 0.09, armSwingAmp: 0.05, armAsym: 0.45, trunkOscDeg: 5, stanceAsym: 0.12, kneeAsym: 0.25, stepCv: 0.11 };
      if (view === 'rear' || view === 'front') prof = { heelFirstDeg: 8, toeOffDeg: 12, kneeLoadDeg: 14, hyperExtDeg: 1, hipContactDeg: 16, hipAcceptDeg: 7, hipExtDeg: 8, shoulderHipCoupling: 0.4, headForward: 0.05, armSwingAmp: 0.05, armAsym: 0.35, trunkOscDeg: 4, stanceAsym: 0.08, kneeAsym: 0.15, stepCv: 0.06 };
      frames0 = (view === 'rear' || view === 'front') ? FEAT.makeSyntheticRearGait(prof) : FEAT.makeSyntheticGait(prof);
      an = FEAT.analyzeFrames(frames0, Object.assign({ view: view, fps: 30, cameraSide: currentCameraSide(), mirror: mirrorR.value, mirrorSource: mirrorR.source }, hOpts));
    }
    if (!an.ok) { toast(an.error || '합성 분석 실패'); return; }
    state.lastRun = { mode: 'synthetic', view: view, frames: frames0, fps: 30, cameraSide: currentCameraSide(), mirror: mirrorR };
    finishAnalysis(an, 'synthetic');
  });

  var visionModPromise = null;
  /* 2026-12-28: VIDEO 모드 PoseLandmarker는 앞 영상의 추적(tracking) 상태를 그대로 이어 받는다.
   *  그러면 두 번째 영상의 랜드마크가 첫 영상에 끌려가서 접지 검출이 흔들린다(실측: 오른쪽 옆모습 5→3접지).
   *  그래서 영상마다 새 landmarker를 만들고 다 쓰면 닫는다. (모델 파일·wasm은 한 번만 불러오고 캐시한다.) */
  async function createLandmarker(onMsg) {
    onMsg && onMsg('자세 추정 모델 불러오는 중…');
    var vbase = new URL('vendor/', document.baseURI).href;
    if (!visionModPromise) visionModPromise = import(vbase + 'vision_bundle.mjs');
    var vision = await visionModPromise;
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
  }
  function getLandmarker(onMsg) { return createLandmarker(onMsg); }

  /* ================= ① 영상 올리기 — 결정적(Deterministic) 프레임 샘플링 =================
     실시간 재생 + requestAnimationFrame 루프는 기기 속도에 따라 프레임 수가 훑들려(33↔35) 점수가 달라졌다.
     고정 타임스탐프(1/10초)로 video.currentTime = t → seeked 대기 → detectForVideo 로 항상 같은 프레임을 샘플링한다. */
  var SAMPLE_FPS = 10;            // 고정 샘플링 간격(초당 10프레임)
  var MAX_SAMPLE_FRAMES = 100;    // 최대 100프레임(= 10초 × 10fps)
  var MAX_ANALYZE_SEC = 10;
  /* 2026-12-28: 한 페이지에서 영상을 연달아 분석할 때 두 번째 영상의 프레임이 흔들리지 않게
   *  ① 새 파일을 넣기 전에 이전 src를 끊고 video.load()로 재생기를 비운다.
   *  ② seeked 뒤 requestVideoFrameCallback(그 프레임이 실제로 그려질 때까지)을 기다렸다가 detectForVideo를 부른다.
   *  (영상 집수·검출 공식은 그대로 두고 프레임 샘플링 타이밍만 잡는다.) */
  function waitVideoFrame(video, timeoutMs) {
    return new Promise(function (resolve) {
      var done = false;
      function fin() { if (done) return; done = true; resolve(); }
      if (typeof video.requestVideoFrameCallback === 'function') {
        try { video.requestVideoFrameCallback(function () { fin(); }); } catch (e) {}
      } else if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(function () { requestAnimationFrame(fin); });
      }
      setTimeout(fin, timeoutMs || 120);
    });
  }
  function seekTo(video, t) {
    return new Promise(function (resolve) {
      var done = false;
      function fin() { if (done) return; done = true; video.removeEventListener('seeked', fin); resolve(); }
      video.addEventListener('seeked', fin);
      video.currentTime = t;
      setTimeout(fin, 5000); // 안전장치: seeked가 오지 않아도 멈추지 않게
    }).then(function () { return waitVideoFrame(video, 120); });
  }
  /* ================= 2026-12-28(소장 지시) 네 방향 칸 + 통합 칸 — ① 영상 올리기 =================
   *  · 왼쪽 옆모습 · 오른쪽 옆모습 · 뒷모습 · 앞모습(정면) 네 칸 + 통합 칸 하나. 칸마다 방향이 고정이라 방향을 다시 고르지 않는다.
   *  · 「영상 분석 시작」 → 담긴 영상들을 차례로 자동 분석(왼쪽 옆모습 → 오른쪽 옆모습 → 뒷모습 → 앞모습 → 통합).
   *  · MediaPipe 타임스탬프: VIDEO 모드는 같은 landmarker에 들어오는 timestamp가 계속 커져야 한다.
   *    영상마다 0초부터 다시 넣으면 두 번째 영상에서 "timestamp must be monotonically increasing" 오류로 실패하므로,
   *    DETECT_CLOCK.alloc(영상 길이)으로 영상마다 이어지는 시작값을 받아 그 위에 t×1000을 더한다. */
  var DETECT_CLOCK = {
    next: 0,
    alloc: function (spanMs) { var base = this.next; this.next = base + Math.max(0, Math.round(spanMs || 0)) + 1000; return base; },
    reset: function () { this.next = 0; }
  };
  function slotEntry(k) { return state.slots && state.slots[k]; }
  function slotStatusText(k) {
    var st = slotEntry(k);
    if (!st || !st.file) return '미담김';
    if (st.status === 'analyzing') return '분석 중…';
    if (st.status === 'done') return '완료' + (st.scoreText ? ' · ' + st.scoreText : '');
    if (st.status === 'error') return '실패' + (st.msg ? ' — ' + st.msg : '');
    return '담긴 영상 ' + (st.durationSec ? fmtScore(st.durationSec) + '초' : '(길이 확인 중)');
  }
  function setSlotStatus(k, status, msg, scoreText) {
    var st = slotEntry(k);
    if (st) { st.status = status; st.msg = msg || ''; if (scoreText !== undefined) st.scoreText = scoreText; }
    updateSlotUI(k);
  }
  function updateSlotUI(k) {
    var el = document.querySelector('.slot[data-slot="' + k + '"]'); if (!el) return;
    var st = slotEntry(k);
    var nameEl = el.querySelector('.slot-name'), statEl = el.querySelector('.slot-status');
    if (nameEl) nameEl.textContent = (st && st.file) ? (st.name + (st.durationSec ? ' · ' + fmtScore(st.durationSec) + '초' : '')) : '고른 영상 없음';
    if (statEl) { statEl.textContent = slotStatusText(k); statEl.dataset.state = (st && st.file) ? (st.status || 'ready') : 'empty'; }
    el.classList.toggle('has', !!(st && st.file));
    el.classList.toggle('analyzing', !!(st && st.file && st.status === 'analyzing'));
    el.classList.toggle('done', !!(st && st.file && st.status === 'done'));
    el.classList.toggle('failed', !!(st && st.file && st.status === 'error'));
  }
  function updateAllSlotUI() { SLOT_KEYS.forEach(updateSlotUI); }
  function probeVideoDuration(file, cb) {
    var v, u;
    try {
      v = document.createElement('video'); v.preload = 'metadata'; u = URL.createObjectURL(file);
      var done = false;
      function fin(sec) { if (done) return; done = true; try { URL.revokeObjectURL(u); } catch (e) {} cb(sec); }
      v.onloadedmetadata = function () { fin(isFinite(v.duration) ? Math.round(v.duration * 10) / 10 : null); };
      v.onerror = function () { fin(null); };
      v.src = u;
      setTimeout(function () { fin(null); }, 4000);
    } catch (e) { cb(null); }
  }
  function setSlotFile(k, file) {
    if (!file) { state.slots[k] = null; updateSlotUI(k); return; }
    state.slots[k] = { file: file, name: file.name || '영상', durationSec: null, status: 'ready', msg: '', scoreText: '' };
    updateSlotUI(k);
    probeVideoDuration(file, function (sec) {
      var cur = state.slots[k];
      if (cur && cur.file === file) { cur.durationSec = sec; updateSlotUI(k); }
    });
  }
  $$('.slot-file').forEach(function (inp) {
    inp.addEventListener('change', function () {
      var k = inp.dataset.slot; var f = inp.files && inp.files[0];
      setSlotFile(k, f || null);
      // 합성 샘플·호환용 숨은 select를 마지막으로 고른 칸에 맞춘다
      var sel = $('#view-select');
      if (sel && f) {
        sel.value = (k === 'side-left') ? 'side' : k;
        sel.dispatchEvent(new Event('change'));
      }
    });
  });
  if ($('#btn-clear-slots')) $('#btn-clear-slots').addEventListener('click', function () {
    SLOT_KEYS.forEach(function (k) { state.slots[k] = null; var inp = document.querySelector('.slot-file[data-slot="' + k + '"]'); if (inp) inp.value = ''; updateSlotUI(k); });
    var msg = $('#video-msg'); if (msg) msg.textContent = '';
    var prog = $('#video-progress'); if (prog) prog.hidden = true;
  });

  function newSlotError(k, errTxt) { return { ok: false, slot: k, error: errTxt }; }

  /** 영상 파일 1개 → 랜드마크 프레임(결정적 샘플링 10fps·최대 100프레임). 타임스탬프는 DETECT_CLOCK으로 이어 준다. */
  async function extractFramesFromVideo(file, video, opts) {
    opts = opts || {};
    try { video.pause(); } catch (e0) {}
    if (video._blobUrl) { try { URL.revokeObjectURL(video._blobUrl); } catch (e1) {} }
    try { video.removeAttribute('src'); video.load(); } catch (e2) {}
    var url = URL.createObjectURL(file); video._blobUrl = url;
    await new Promise(function (res, rej) {
      var settled = false;
      video.onloadedmetadata = function () { if (settled) return; settled = true; res(); };
      video.onerror = function () { if (settled) return; settled = true; rej(new Error('영상 디코딩 실패')); };
      video.src = url;
    });
    await waitVideoFrame(video, 150);
    var maxDur = Math.min(video.duration || MAX_ANALYZE_SEC, MAX_ANALYZE_SEC);
    if (video.duration > 15 && opts.onMsg) opts.onMsg('15초가 넘어 앞 10초만 사용합니다.');
    var landmarker = await getLandmarker(opts.onMsg);
    var times = [];
    for (var k = 0; times.length < MAX_SAMPLE_FRAMES; k++) {
      var tt = k / SAMPLE_FPS;
      if (tt >= maxDur - 1e-6) break;
      times.push(Math.round(tt * 1000) / 1000);
    }
    var tsBase = DETECT_CLOCK.alloc(Math.round(maxDur * 1000));
    var frames = [];
    try {
      for (var i = 0; i < times.length; i++) {
        await seekTo(video, times[i]);
        try {
          var out = landmarker.detectForVideo(video, tsBase + Math.round(times[i] * 1000));
          if (out && out.landmarks && out.landmarks[0]) {
            frames.push({ t: times[i], landmarks: out.landmarks[0].map(function (p) { return { x: p.x, y: p.y, z: p.z, visibility: p.visibility }; }) });
          }
        } catch (e) { /* 프레임 스킵 */ }
        if (opts.onProgress) opts.onProgress((i + 1) / times.length, i + 1, times.length, times[i], maxDur);
        if (i % 3 === 0) await new Promise(function (r) { setTimeout(r, 0); });
      }
    } finally {
      try { if (landmarker && landmarker.close) landmarker.close(); } catch (e3) {}
    }
    if (frames.length < 10) throw new Error('자세를 충분히 인식하지 못했습니다(프레임 ' + frames.length + '). 전신이 화면에 꽉 차게 다시 찍어 주세요.');
    var spanT = frames[frames.length - 1].t - frames[0].t;
    var fps = spanT > 0 ? (frames.length - 1) / spanT : SAMPLE_FPS;
    return { frames: frames, fps: fps, maxDur: maxDur, times: times };
  }

  /** 슬롯 하나(방향 고정) 분석 — 실행 함수 기본값은 실제 MediaPipe. 시험에서는 opts.exec 로 바꿔 끼울 수 있다. */
  async function analyzeSlotFile(k, opts) {
    opts = opts || {};
    var st = slotEntry(k);
    if (!st || !st.file) throw new Error('담긴 영상이 없습니다');
    var view = slotView(k), camSide = slotCameraSide(k);
    var video = $('#video-preview');
    var ex = await extractFramesFromVideo(st.file, video, { onMsg: opts.onMsg, onProgress: opts.onProgress });
    var frames = ex.frames, fps = ex.fps;
    var mirrorR = resolveMirror(frames, 'video', view);
    var vOpts = { fps: fps, cameraSide: camSide, mirror: mirrorR.value, mirrorSource: mirrorR.source, mirrorBasis: mirrorR.basis, handConfirm: state.handConfirm, handBy: handByLabel() };
    var an = view === 'combined' ? FEAT.analyzeCombined(frames, vOpts) : FEAT.analyzeFrames(frames, Object.assign({ view: view }, vOpts));
    if (!an.ok) throw new Error(an.error || '걸음 검출 실패');
    an.sampling = { targetFps: SAMPLE_FPS, requested: ex.times.length, captured: frames.length, durationSec: Math.round(ex.maxDur * 1000) / 1000, fps: Math.round(fps * 100) / 100 };
    return { an: an, frames: frames, fps: fps, mirrorR: mirrorR, cameraSide: camSide, view: view, slotKey: k, maxDur: ex.maxDur };
  }

  /** 담긴 영상들(네 방향 + 통합)을 차례로 자동 분석 — 진행 상황에 지금 분석 중인 방향을 표시 */
  async function analyzeSlots(opts) {
    if (LOCKED) { agtLockPrompt(); return { ok: false, error: 'locked', done: [], failed: [] }; }
    opts = opts || {};
    var exec = opts.exec || analyzeSlotFile;
    var keys = SLOT_KEYS.filter(function (k) { return state.slots[k] && state.slots[k].file; });
    var prog = $('#video-progress'), bar = $('#video-bar'), msg = $('#video-msg');
    if (!keys.length) { toast('영상 파일을 먼저 담아 주세요'); return { ok: false, error: 'no_files', done: [], failed: [] }; }
    if (prog) { prog.hidden = false; bar.style.width = '2%'; msg.textContent = '준비 중…'; }
    var video = $('#video-preview'); if (video) video.hidden = false;
    var pc = $('#pose-canvas'); if (pc) pc.hidden = true;
    var failBox = $('#model-status .video-fail'); if (failBox) failBox.remove();
    var done = [], failed = [], autoAdded = 0;
    for (var idx = 0; idx < keys.length; idx++) {
      var k = keys[idx];
      var head = viewLabel(k) + ' 분석 중 (' + (idx + 1) + '/' + keys.length + ')';
      setSlotStatus(k, 'analyzing');
      if (msg) msg.textContent = head + '…';
      try {
        var r = await exec(k, {
          onMsg: function (m) { if (msg) msg.textContent = head + ' — ' + m; },
          onProgress: function (frac, i, n, t, maxDur) {
            if (bar) bar.style.width = Math.min(99, Math.round(frac * 98)) + '%';
            if (msg) msg.textContent = head + ' — 자세 점 추정 ' + i + '/' + n + '프레임 (' + t.toFixed(1) + '초 / ' + maxDur.toFixed(1) + '초)';
          }
        });
        state.lastRun = { mode: 'video', view: r.view, frames: r.frames, fps: r.fps, cameraSide: r.cameraSide, mirror: r.mirrorR, slotKey: k };
        var res = finishAnalysis(r.an, 'video', { viewKey: k, silent: true, cameraSide: r.cameraSide });
        // 화면에 아직 안 그린 방향도 결과가 나오자마자 기록에 조용히 자동 저장한다(통합 결론 A의 재료가 되는 방향 기록들).
        var asv = res ? autoSaveResult(res, { useDomGp: false, toast: false, syncButtons: false }) : null;
        if (asv && asv.status === 'added') autoAdded++;
        var sc = res && res.score && res.score.total;
        var scoreTxt = sc ? fmtPct(ENG.verdictPct(sc)) : '';
        setSlotStatus(k, 'done', '', scoreTxt);
        done.push(k);
      } catch (err) {
        console.error(err);
        setSlotStatus(k, 'error', (err && err.message) || String(err));
        failed.push({ slot: k, error: (err && err.message) || String(err) });
      }
    }
    if (bar) bar.style.width = '100%';
    if (msg) msg.textContent = '분석 끝 — 완료 ' + done.length + '개' + (failed.length ? ' · 실패 ' + failed.length + '개 (' + failed.map(function (f) { return viewLabel(f.slot); }).join(', ') + ')' : '');
    if (done.length) {
      renderIntegrated();
      showResultView(done[done.length - 1]);
      switchTab('result');
      if (autoAdded > 0) toast('분석 결과 ' + autoAdded + '개를 기록에 자동 저장했습니다 (총 ' + loadRecords().length + '개)');
    } else {
      toast('영상 분석 실패 — 영상 없이 직접 표시할 수 있어요');
    }
    return { ok: done.length > 0, done: done, failed: failed };
  }
  $('#btn-analyze-video').addEventListener('click', function () { if (LOCKED) { agtLockPrompt(); return; } analyzeSlots(); });

  $('#photo-file').addEventListener('change', function () {
    var f = this.files[0];
    $('#photo-note').textContent = f ? '사진이 선택되었습니다: ' + f.name + ' — 사진은 정적 자세 참고용이며 보행점수 100은 영상으로 계산합니다.' : '';
  });

  function finishAnalysis(an, mode, meta) {
    meta = meta || {};
    state.view = an.view; state.mode = mode; state.analysis = an;
    state.items = Object.assign({}, an.items);
    return runBoundary(state.items, an.view, mode, an, meta);
  }

  /* ================= 공통: 점수·판정 → 결과 렌더 ================= */
  function runBoundary(items, view, mode, analysis, meta) {
    if (LOCKED) { agtLockPrompt(); return null; }
    meta = meta || {};
    state.items = items; state.view = view; state.mode = mode; state.analysis = analysis || null;
    var res = ENG.judge(items, AGT.types, SC);
    res.analysis = analysis || null; res.mode = mode; res.view = view;
    res.cameraSide = (analysis && analysis.cameraSide) || meta.cameraSide || null;
    if (view === 'side' && !res.cameraSide) res.cameraSide = (state.camSideChoice === 'right') ? 'right' : (state.camSideChoice === 'left' ? 'left' : null);
    res.viewKey = meta.viewKey || (res.mode === 'integrated' ? 'integrated' : resultKeyFor(view, res.cameraSide));
    res.f2Dir = (view !== 'side' && state.f2Dir) ? state.f2Dir : null; // F2 방향(수동 선택: 'in'/'out') — 점수와 따로 붙는 방향 표기
    res.cameraSideLabel = cameraSideInfo(res).label;
    // 2026-12-29: 결과 하나마다 식별자(resultId) — 자동 기록 저장의 중복 방지 열쇠.
    // 새 분석이면 새 값, 같은 결과를 다시 손보면(주먹 확인·20항목 고치기) meta.resultId 로 같은 값을 이어받는다.
    res.resultId = meta.resultId || newResultId();
    state.result = res;
    storeResultForView(res.viewKey);
    renderResultTabs();
    renderIntegrated();
    if (!meta.silent) {
      renderResult(); switchTab('result');
      // 결과가 화면에 나온 뒤 자동 저장 — 손으로 「기록에 저장」을 누르지 않아도 된다(2026-12-29 소장 지시).
      autoSaveResult(res, { useDomGp: true, toast: true });
    }
    return res;
  }

  /* ================= 방향별 결과 보관(덮어쓰기 금지) · localStorage 보존 =================
   *  키 다섯: side-left · side-right · rear · front · combined. 옛 'side' 키는 읽을 때 옮긴다(호환). */
  function saveResultsByView(map) { try { localStorage.setItem(RVKEY, JSON.stringify(map)); return true; } catch (e) { return false; } }
  function migrateResultsMap(map) {
    var changed = false;
    if (map && map.side) {
      var legacy = map.side;
      var cs = (legacy.result && legacy.result.cameraSide) || legacy.cameraSide || null;
      var nk = cs === 'right' ? 'side-right' : 'side-left';
      if (!map[nk]) { map[nk] = Object.assign({}, legacy, { viewKey: nk }); }
      delete map.side; changed = true;
    }
    if (map) Object.keys(map).forEach(function (k) {
      if (VIEW_KEYS.indexOf(k) >= 0 && map[k] && !map[k].viewKey) { map[k].viewKey = k; changed = true; }
    });
    return { map: map || {}, changed: changed };
  }
  function loadResultsByView() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(RVKEY) || '{}'); } catch (e) { raw = {}; }
    var m = migrateResultsMap((raw && typeof raw === 'object') ? raw : {});
    if (m.changed) saveResultsByView(m.map);
    return m.map;
  }
  function cloneResultForStore(res) {
    // ranked·candidates는 화면에 쓰지 않으므로 저장에서 뺀다(용량 절약). 나머지는 그대로 보존해 다시 그린다.
    try { return JSON.parse(JSON.stringify(res, function (k, v) { if (k === 'ranked' || k === 'candidates') return undefined; return v; })); } catch (e) { return null; }
  }
  function storeResultForView(viewKey) {
    if (!state.result) return null;
    var key = normalizeResultKey(viewKey || state.result.viewKey || resultKeyFor(state.view, state.result && state.result.cameraSide));
    if (VIEW_KEYS.indexOf(key) < 0) key = resultKeyFor(state.view, state.result && state.result.cameraSide);
    var clean = cloneResultForStore(state.result);
    if (!clean) return null;
    var map = state.resultsByView || (state.resultsByView = loadResultsByView());
    map[key] = { view: clean.view || state.view, viewKey: key, cameraSide: clean.cameraSide || null, mode: state.mode, items: Object.assign({}, state.items), result: clean, savedAt: new Date().toISOString() };
    state.resultsByView = map;
    var ok = saveResultsByView(map);
    state.activeResultView = key;
    try { localStorage.setItem(RACTIVE, key); } catch (e) {}
    return ok;
  }
  function resultViewTabHtml() {
    return VIEW_KEYS.map(function (k) {
      var snap = state.resultsByView && state.resultsByView[k];
      var on = state.activeResultView === k;
      var st = snap ? (snap.result && snap.result.score ? fmtPct(ENG.verdictPct(snap.result.score.total)) : '결과 있음') : '아직 없음';
      return '<button type="button" class="rtab' + (on ? ' on' : '') + (snap ? ' has' : ' none') + '" data-rview="' + k + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(VIEW_LABEL[k] + (VIEW_DESC[k] ? ' — ' + VIEW_DESC[k] : '')) + '"><b>' + esc(VIEW_LABEL[k]) + '</b><small>' + esc(st) + '</small></button>';
    }).join('');
  }
  function renderResultTabs() {
    var root = $('#result-view-tabs'); if (!root) return;
    root.innerHTML = resultViewTabHtml();
    $$('.rtab', root).forEach(function (b) { b.addEventListener('click', function () { showResultView(b.dataset.rview); scrollToResultTop(); }); });
  }
  function scrollToResultTop() {
    var root = $('#result-root'); if (root && root.scrollIntoView) root.scrollIntoView({ block: 'start' });
  }
  function showResultView(k) {
    var raw = k;
    k = normalizeResultKey(k);
    if (raw === 'side' && state.resultsByView && !state.resultsByView['side-left'] && state.resultsByView['side-right']) k = 'side-right';
    if (VIEW_KEYS.indexOf(k) < 0) return;
    state.activeResultView = k;
    var snap = state.resultsByView && state.resultsByView[k];
    try { localStorage.setItem(RACTIVE, k); } catch (e) {}
    if (snap && snap.result) {
      state.result = snap.result; state.analysis = snap.result.analysis || null;
      state.items = Object.assign({}, snap.items); state.view = snap.result.view || snap.view || k; state.mode = snap.mode || snap.result.mode;
      renderResultTabs(); renderResult();
    } else {
      renderResultTabs();
      $('#result-root').innerHTML = '<div class="card empty-view" id="empty-view-card"><h2>' + esc(VIEW_LABEL[k]) + ' 결과 — 아직 없음</h2>' +
        '<p class="tiny">① 영상 올리기에서 「' + esc(VIEW_LABEL[k]) + '」 칸에 영상을 담아 분석하면 이 칸에 따로 남습니다. 다른 방향을 다시 분석해도 이 칸의 결과는 그대로 남아 있습니다.</p></div>';
    }
  }
  function initResultViews() {
    state.resultsByView = loadResultsByView();
    var active = null; try { active = localStorage.getItem(RACTIVE); } catch (e) {}
    active = active ? normalizeResultKey(active) : null;
    if (!active || !state.resultsByView[active]) {
      for (var i = VIEW_KEYS.length - 1; i >= 0; i--) { if (state.resultsByView[VIEW_KEYS[i]]) { active = VIEW_KEYS[i]; break; } }
    }
    state.activeResultView = active || null;
    renderResultTabs();
    renderIntegrated();
    if (active && state.resultsByView[active]) {
      var snap = state.resultsByView[active];
      state.result = snap.result; state.analysis = (snap.result && snap.result.analysis) || null;
      state.items = Object.assign({}, snap.items); state.view = snap.result.view || snap.view || active; state.mode = snap.mode || snap.result.mode;
      renderResult();
    }
  }

  /* ================= 2026-12-28(소장 지시) 통합 결론 A(네 방향) · A↔B 짜맞춤 카드 =================
   *  A = 왼쪽 옆모습 · 오른쪽 옆모습 · 뒷모습 · 앞모습 결과를 항목별로 합친 하나의 결론(5영역 점수 100 · AGT · GP).
   *  B = 통합 영상 결과. A·B는 합산하지 않고 나란히 견준다. */
  function integratedData() {
    var snaps = state.resultsByView || {};
    var dirs = {};
    INT_KEYS.forEach(function (k) { if (snaps[k] && snaps[k].items) dirs[k] = snaps[k]; });
    if (!Object.keys(dirs).length) return null;
    var A = ENG.integrateDirections(dirs);
    var resA = ENG.judge(A.items, AGT.types, SC);
    resA.analysis = null; resA.mode = 'integrated'; resA.view = 'all'; resA.items = A.items; resA.viewKey = 'integrated'; resA.cameraSide = null;
    var bSnap = (snaps.combined && snaps.combined.items && snaps.combined.result) ? snaps.combined : null;
    var cmp = bSnap ? ENG.compareAB(dirs, bSnap, SC) : null;
    return { A: A, resA: resA, bSnap: bSnap, cmp: cmp };
  }
  function integSourceTableHtml(A) {
    var rows = ENG.itemList(SC).map(function (it) {
      var code = it.code, v = A.items[code] || 0, src = A.sources[code];
      var chips;
      if (!src) chips = '<span class="chip draft">판단 불가 — 합친 방향 중 이 항목을 판단한 방향 없음</span>';
      else {
        chips = src.used.map(function (p) { return '<span class="chip src-badge">' + esc(p.label) + ' ' + p.value + '점</span>'; }).join('');
        if (src.used.length > 1) chips += ' <span class="tiny">→ 평균 ' + src.value + '점</span>';
        if (src.rule === 'approx') chips += ' <span class="chip warn">옆 대략(확신 낮음)</span>';
        var excluded = src.parts.filter(function (p) { return src.used.indexOf(p) < 0; });
        if (excluded.length) chips += '<div class="tiny">제외: ' + esc(excluded.map(function (p) { return p.label + ' ' + p.value + '점'; }).join(' · ')) + ' (뒤·앞 주 채점 우선)</div>';
      }
      return '<tr' + (v ? '' : ' style="color:#8a8f98"') + '><td><b>' + esc(areaCodeLabel(code) + ' · ' + feelItemName(code)) + '</b> <span class="tiny">' + esc(it.name) + '</span></td><td class="num"><b>' + (v || '—') + '</b></td><td>' + chips + '</td></tr>';
    }).join('');
    return '<details class="integ-src"><summary>20항목 항목별 출처 배지 보기 — 어느 방향에서 온 값인지</summary>' +
      '<table class="tbl integ-tbl"><thead><tr><th>항목</th><th class="num">A 점수</th><th>출처(방향 배지)</th></tr></thead><tbody>' + rows + '</tbody></table></details>';
  }
  function integratedHtml(d) {
    var A = d.A, resA = d.resA, sc = resA.score;
    var rank = ENG.scenarioRank(resA);
    var sv = ENG.scenarioVector(resA, {}, WALK, GS.questions || [], NORMAL, GP.patterns || []);
    var pct = pctOfTotal(sc.total), stg = stageOfTotal(sc.total);
    var badge = rank.state === 'likely' ? '<span class="chip warn">1순위 유력 후보</span>' : '';
    var tA = resA.representative ? resA.representative.type : (resA.top[0] ? resA.top[0].type : null);
    var gp = tA ? gpAutoItems(tA, null, A.items) : [];
    var confCls = { '높음': 'ok', '중간': 'warn', '낮음': 'draft', '판단 보류': 'draft' };
    var gpHtml = gp.length ? '<div class="gp-auto-list" id="integ-gp-list">' + gp.map(function (a) {
      return '<div class="gp-auto-item" data-gp-item="' + esc(a.g.id) + '"><div><b>' + esc(a.no + '번 · ' + a.name) + '</b> <span class="chip ' + (confCls[a.conf] || 'draft') + '">확신 ' + esc(a.conf) + '</span> <span class="chip draft">좌우 ' + esc(a.side) + '</span></div><div class="tiny">영상에서 본 것 <details class="why-info"><summary aria-label="판정 근거">ⓘ</summary><div class="tiny">' + esc(a.basis) + '</div></details></div></div>';
    }).join('') + '</div>' : '<p class="tiny">통합 결론에 연결된 걷기 패턴이 없습니다.</p>';
    var dirChips = A.dirs.map(function (k) { return '<span class="chip dir-chip dir-' + esc(k) + '">' + esc(viewLabel(k)) + '</span>'; }).join('');
    return '<div class="card integrated" id="integrated-a-card">' +
      '<div class="concl-kicker">🔗 통합 결론 A — 전체 방향을 합친 종합 결과</div>' +
      '<div class="tiny">합친 방향(' + A.dirCount + '개): ' + dirChips + (A.dirCount === 1 ? ' <span class="tiny">— 방향이 1개뿐이라 통합 결론 A는 이 방향 결과와 같습니다.</span>' : '') + '</div>' +
      '<div class="integ-score"><div class="score-big' + (stg.key === 'redo' ? ' hold' : '') + '">' + fmtPct(pct) + '</div>' +
      '<div class="score-sub">판정 % — 20항목 점수 합을 100점 만점으로 환산한 값 그대로 (1~5점 × 20항목 = 100점) · 원점수 ' + sc.total.raw + '점 / 판단가능 최대 ' + sc.total.max + '점 (' + sc.total.judgeable + '/' + sc.total.totalItems + '항목 판단, ' + sc.total.missing + '항목 판단 불가)</div></div>' +
      '<p class="tiny stage-line" id="integ-stage"><b>' + esc(stg.label) + '</b> — ' + esc(judgedLine(sc.total)) + (sc.total.judgeable < 10 ? '. 전체 방향을 찍어 올리면 20가지를 볼 수 있어요.' : (sc.total.judgeable < sc.total.totalItems ? '. 빠진 방향 영상을 올리면 못 본 항목을 더 볼 수 있어요.' : '')) + '</p>' +
      '<h3>5가지 힘 점수</h3>' + domainBars(sc) +
      '<h3>걸음 판단 100선(AGT)</h3>' +
      '<div class="integ-agt">' + badge + ' <b>걸음 판단 ' + esc(rank.no) + '번 · 「' + esc(rank.name) + '」</b> <span class="tiny">' + pctStageLine(sc.total) + (sv && sv.pairing ? ' · 3축 짝짓기 점수 ' + sv.pairing.score : '') + '</span>' +
      (tA && tA.plain ? '<div class="concl-plain">' + esc(tA.plain) + '</div>' : '') + '</div>' +
      '<h3>잘못된 걷기 패턴(GP) — 통합 결론 A</h3>' + gpHtml +
      integSourceTableHtml(A) +
      '<p class="tiny integ-rule" id="integ-rule">' + esc(A.rule) + '</p>' +
      '</div>';
  }
  function abCompareHtml(d) {
    if (!d) return '';
    if (!d.bSnap) {
      return '<div class="card ab-card" id="ab-compare-card"><div class="concl-kicker">⚖ A ↔ B 짜맞춤 — 통합 결론 A ↔ 통합 영상 B</div>' +
        '<div class="tiny ab-sub">두 결과가 얼마나 같은가</div>' +
        '<p class="tiny" id="ab-empty">아직 통합 영상(B) 결과가 없습니다. ① 영상 올리기의 「통합」 칸에 왔다 갔다 한 번에 담은 영상을 넣어 분석하면, 통합 결론 A와 통합 영상 B를 항목별로 나란히 견줘 보여 드립니다. (A와 B는 합산하지 않고 따로 병기합니다)</p></div>';
    }
    var cmp = d.cmp;
    if (!cmp) return '';
    var bTot = d.bSnap.result.score.total;
    var aTot = d.resA.score.total;
    var badgeOf = { same: '<span class="chip ok">일치</span>', diff: '<span class="chip warn">다름</span>', 'a-only': '<span class="chip draft">A만 판단</span>', 'b-only': '<span class="chip draft">B만 판단</span>' };
    var rowsHtml = cmp.rows.map(function (r) {
      var aSrc = r.aSource;
      var aTxt = r.a ? ('<b>' + r.a + '점</b>' + (aSrc ? ' <span class="chip src-badge">' + esc(aSrc.label) + '</span>' : '')) : '—';
      var bTxt = r.b ? ('<b>' + r.b + '점</b>' + (r.bDetail && r.bDetail.contributors.length ? ' <span class="chip src-badge">' + esc(r.bDetail.contributors.map(function (c) { return c.label; }).join('·')) + '</span>' : '')) : '—';
      return '<div class="ab-row ab-' + r.status + (r.status === 'diff' && r.magnitude >= 3 ? ' ab-big' : '') + '" data-code="' + esc(r.code) + '" data-status="' + r.status + '">' +
        '<div class="ab-head"><b>' + esc(areaCodeLabel(r.code) + ' · ' + feelItemName(r.code)) + '</b> ' + badgeOf[r.status] + (r.status === 'diff' && r.magnitude >= 3 ? ' <span class="chip bad">크게 다름(' + r.magnitude + '점)</span>' : '') + '</div>' +
        '<div class="ab-vals"><span class="ab-v ab-a"><small>통합 결론 A</small> ' + aTxt + '</span><span class="ab-v ab-b"><small>통합 영상 B</small> ' + bTxt + '</span></div>' +
        '<div class="tiny ab-note">' + esc(r.note) + '</div></div>';
    }).join('');
    return '<div class="card ab-card" id="ab-compare-card">' +
      '<div class="concl-kicker">⚖ A ↔ B 짜맞춤 — 통합 결론 A(전체 방향) ↔ 통합 영상 B — 합산하지 않고 나란히</div>' +
      '<div class="tiny ab-sub">두 결과가 얼마나 같은가</div>' +
      (cmp.warn ? '<p class="ab-warn" id="ab-warn">⚠ ' + esc(cmp.warnText) + '</p>' : '<p class="tiny ab-ok" id="ab-ok">' + (cmp.bigDiff.length ? ('큰 차이(3점 이상) 항목 ' + cmp.bigDiff.length + '개 — 경고 기준(2개 이상)에는 못 미칩니다. 두 결과를 함께 봐 주세요.') : 'A와 B가 크게 어긋난 항목은 없습니다(3점 이상 차이 없음).') + '</p>') +
      '<div class="ab-summary" id="ab-summary">' +
      '<span class="chip ok">일치 ' + cmp.counts.same + '</span> <span class="chip warn">다름 ' + cmp.counts.diff + '</span> <span class="chip draft">A만 ' + cmp.counts.aOnly + '</span> <span class="chip draft">B만 ' + cmp.counts.bOnly + '</span>' +
      '<div class="tiny">A 점수 ' + fmtPct(pctOfTotal(aTot)) + ' (' + aTot.judgeable + '/20) · B 점수 ' + fmtPct(pctOfTotal(bTot)) + ' (' + bTot.judgeable + '/20) — 합산하지 않고 따로 병기합니다.</div></div>' +
      '<details class="ab-details" id="ab-details"><summary>항목별 A ↔ B 비교 펼치기 (' + cmp.rows.length + '항목 · 일치 ' + cmp.counts.same + ' · 다름 ' + cmp.counts.diff + ' · A만 ' + cmp.counts.aOnly + ' · B만 ' + cmp.counts.bOnly + ')</summary>' +
      '<div id="ab-rows">' + rowsHtml + '</div></details>' +
      '<p class="tiny ab-rule" id="ab-rule">' + esc(cmp.rule) + '</p>' +
      '</div>';
  }
  function renderIntegrated() {
    var root = $('#integrated-root'); if (!root) return;
    var d = integratedData();
    if (!d) { root.innerHTML = ''; return; }
    root.innerHTML = integratedHtml(d) + abCompareHtml(d);
    wrapTbl(root);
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
      return '<div class="domain"><div class="dhead"><span>' + esc(domainEasyName(d.code, d.name)) + '</span><span>' + (d.status === '보류' ? '판단 보류' : d.converted + '점') + ' <small>(' + d.raw + '/' + d.max + ' · ' + d.judgeable + '/4)</small></span></div>' +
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
        var infoTxt = it.code + ' · ' + AREA_LEGEND + ' · 원래 항목명: ' + it.name + ' · 숫자 ' + v + ' (5 매우 양호 · 4 약간 문제 · 3 중등도 문제 · 2 명확한 문제 · 1 심한 문제 · 0 판단 불가)';
        rows += '<tr' + (v === 0 ? ' style="color:#8a8f98"' : '') + '><td><b>' + esc(areaCodeLabel(it.code) + ' · ' + feelItemName(it.code)) + '</b> <details class="why-info"><summary aria-label="코드와 원래 숫자">ⓘ</summary><div class="tiny">' + esc(infoTxt) + '</div></details></td><td><b>' + esc(feelWord(it.code, v)) + '</b> <span class="chip tiny">웹이 영상에서 봄</span>' + lrLineHtml(analysis, it.code) + '</td><td>' + esc(ev ? ev.reason : crit) + '</td></tr>';
      });
    });
    return '<table class="tbl"><thead><tr><th>항목</th><th>웹이 영상에서 봄</th><th>근거·관찰 기준</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  /* 2026-12-28: 발 1·발 2는 왼발·오른발 점수를 따로 적고, 출처(뒤에서 봄 / 옆에서 봄)와 확신도를 나란히 보여 준다 */
  function lrLineHtml(analysis, code) {
    var d = analysis && analysis.itemLR && analysis.itemLR[code]; if (!d) return '';
    function viewTag(v) { return v === 'rear' ? '뒤에서 봄' : (v === 'front' ? '앞에서 봄' : '옆에서 봄'); }
    function one(tag, x) {
      if (!x) return '';
      var L = x.L ? ('왼발 ' + x.L.score + '점' + (x.L.label ? ' · ' + x.L.label : '')) : '왼발 판단불가';
      var R = x.R ? ('오른발 ' + x.R.score + '점' + (x.R.label ? ' · ' + x.R.label : '')) : '오른발 판단불가';
      return tag + ': ' + L + ' / ' + R + (x.confidence ? ' (확신도 ' + x.confidence + ')' : '');
    }
    var parts = [one(viewTag(d.view), d)];
    (d.others || []).forEach(function (o) { parts.push(one(viewTag(o.view), o)); });
    return '<div class="lr-line" data-lr="' + code + '">' + esc(parts.join(' / ')) + '</div>';
  }
  function lrSummaryHtml(analysis) {
    if (!analysis || !analysis.itemLR) return '';
    var out = [];
    ['F1', 'F2'].forEach(function (code) {
      var h = lrLineHtml(analysis, code);
      if (h) out.push('<div class="lr-sum-item"><b>' + esc(areaCodeLabel(code) + ' · ' + feelItemName(code)) + '</b> ' + h + '</div>');
    });
    return out.length ? '<div class="lr-summary" id="lr-summary"><div class="concl-sub">발 1·발 2 — 왼발·오른발 점수</div>' + out.join('') + '</div>' : '';
  }
  function wrapTbl(root) {
    if (!root) return;
    $$('table.tbl', root).forEach(function (tb) {
      if (tb.parentNode && tb.parentNode.classList && tb.parentNode.classList.contains('tbl-wrap')) return;
      var w = document.createElement('div'); w.className = 'tbl-wrap';
      tb.parentNode.insertBefore(w, tb); w.appendChild(tb);
    });
  }

  function typeCard(res) {
    var rep = res.representative;
    var top = res.top;
    function row(t, k) {
      return '<tr><td class="num">' + (k + 1) + '</td><td><b>' + esc(agtLabelId(t.id)) + '</b> · ' + esc(t.name) + (t.type && t.type.plain ? '<div class="tiny">' + esc(t.type.plain) + '</div>' : '') + '</td><td class="num">' + esc(ENG.simLabel(t)) + '</td><td class="num">' + t.raw + '</td><td>' + (t.eligible ? '<span class="chip ok">후보</span>' : '<span class="chip draft">핵심 불일치</span>') + '</td></tr>';
    }
    var html = '';
    if (rep) {
      html += '<div class="area-box"><div class="tiny">가장 가까운 걸음 판단</div><div class="pa">' + esc(agtLabelId(rep.id)) + ' · ' + esc(rep.name) + '</div>' +
        (rep.type.plain ? '<div><b>' + esc(rep.type.plain) + '</b></div>' : '') +
        '<div>' + esc(rep.type.summary) + '</div>' +
        '<div class="tiny">' + esc(pctStageLine(res.score.total)) + '</div></div>';
    } else {
      var top1 = top[0];
      html += '<div class="area-box" style="background:#f6f6f6;border-color:#ddd"><div class="tiny">가장 가까운 후보</div><div class="pa">' + (top1 ? esc(agtLabelId(top1.id)) + ' · ' + esc(top1.name) : '후보 없음') + '</div><div class="tiny">' + esc(pctStageLine(res.score.total)) + '</div></div>';
    }
    html += '<h3>유사도 1~3순위</h3><table class="tbl"><thead><tr><th class="num">#</th><th>유형</th><th class="num">일치도</th><th class="num">점수</th><th>판정</th></tr></thead><tbody>' + top.map(row).join('') + '</tbody></table>' +
      '<p class="tiny" id="sim-note">※ 판단된 특징이 ' + ENG.SIM_MIN_JUDGED + '개 미만인 유형은 일치율(%) 대신 <b>일치 특징 수</b>로 표시합니다 — 특징 2~3개가 맞았다고 ‘일치율 100%’로 보이는 과장을 막기 위함입니다.</p>';
    return html;
  }

  function exerciseCard(full, ex, i) {
    return '<div class="exercise"><h4>' + (i === 0 ? '오늘의 운동 ①' : '오늘의 운동 ②') + ' · ' + esc(exLabel(full)) + ' ' + esc(full.name) + ' <span class="chip cat-badge">카테고리: ' + esc(full.category) + '</span> <span class="chip draft">(임시)</span></h4>' +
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

  function goFeedback() {
    switchTab('history'); renderHistory();
    var r = $('#nextstep-root'); if (r) r.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function normalBasisChip(basis) {
    if (basis === 'inferred') return '<span class="chip draft">임시 후보</span>';
    if (basis === 'gp_link') return '<span class="chip">GP 원문 링크</span>';
    return '<span class="chip ok">원문 링크</span>';
  }

  /* ===== 3축 짝짓기 상세 카드 (2026-12-28 정비) — 정상 보행 패턴 100선(N) ↔ 잘못된 패턴(GP) ↔ 감각(GS · 임시) + 보행점수 20항목 =====
     소장님 구상: ① 정상 보행 기준(정상 보행 패턴 100선 N-001~N-100) ② 잘못된 보행 패턴 100선(GP-100) ③ 당사자가 이야기하는 감각(GS-100, 임시)
     + 보행점수 20항목을 짝지어 "이 사람의 걸음은 걸음 판단 100선(AGT) 중 몇 번"인지 근거와 함께 보여 준다.
     근거가 부족한 연결(임시 후보 N, GS 임시)은 임시·후보로 표시하고, 체크 전 감각은 '확인 필요'로 둔다. */
  function scenarioCardHtml(res, gsMap) {
    var sv = ENG.scenarioVector(res, gsMap || {}, WALK, GS.questions || [], NORMAL, GP.patterns || []);
    if (!sv) return '';
    var sc = res.score;
    var nrm = sv.normal;
    var domHtml = nrm.domains.map(function (d) {
      var parts = [];
      if (d.weak.length) parts.push('<span class="sv-weak">어긋남: ' + esc(d.weak.map(function (x) { return easyItemName(x.code, x.name) + ' ' + x.value + '점'; }).join(', ')) + '</span>');
      if (d.even.length) parts.push('<span class="sv-even">엇갈림: ' + esc(d.even.map(function (x) { return easyItemName(x.code, x.name) + ' ' + x.value + '점'; }).join(', ')) + '</span>');
      if (d.strong.length) parts.push('<span class="sv-strong">기준에 가까움: ' + esc(d.strong.map(function (x) { return easyItemName(x.code, x.name) + ' ' + x.value + '점'; }).join(', ')) + '</span>');
      if (!d.judged && !d.status) parts = ['<span class="sv-na">판단 불가 항목만 있음</span>'];
      return '<li><b>' + esc(domainEasyName(d.code, d.name)) + '</b> ' + (d.status === '보류' ? '판단 보류(영역)' : ('<b>' + d.converted + '점</b>')) + ' <small>(' + d.raw + '/' + d.max + ' · ' + d.judgeable + '/' + d.count + '항목)</small><div class="tiny">' + parts.join(' · ') + '</div></li>';
    }).join('');
    var refsHtml = (nrm.refs && nrm.refs.length) ? nrm.refs.map(function (r) {
      return '<li class="normal-ref" data-normal-ref="' + esc(r.id) + '"><b>' + esc(r.id) + ' · ' + esc(r.title) + '</b> ' + normalBasisChip(r.basis) +
        (r.phase ? ' <span class="chip phase-chip">' + esc(r.phase) + '</span>' : '') +
        '<div>' + esc(r.core_summary) + '</div>' +
        ((r.body_parts && r.body_parts.length) ? '<div class="tiny">관련 부위: ' + esc(r.body_parts.join(' · ')) + '</div>' : '') + '</li>';
    }).join('') : nrm.principles.map(function (p) {
      return '<li><b>보행 ' + p.no + '선 「' + esc(String(p.title).replace(/^보행\s*\d+선\s*/, '').replace(/^[(（]|[)）]$/g, '')) + '」</b>' + (p.oneLine ? ' — ' + esc(p.oneLine) : '') + '</li>';
    }).join('');
    var pat = sv.pattern;
    var patRefsHtml = (pat.refs || []).map(function (g) {
      return '<li><b>' + esc(gpLabelById(g.id)) + ' · ' + esc(String(g.name || '').replace(/^[A-Z]{1,2}\d{2}\s+/, '')) + '</b>' + (g.score_items && g.score_items.length ? ' <span class="chip phase-chip">' + esc(g.score_items.map(function (c) { return areaCodeLabel(c); }).join('/')) + '</span>' : '') +
        (g.definition ? '<div class="tiny">' + esc(g.definition) + '</div>' : '') + '</li>';
    }).join('');
    var senseHtml = sv.sensation.items.map(function (s) {
      return '<li class="gs-ref" data-gs-ref="' + esc(s.id) + '">' + esc(gsLabelById(s.id)) + ' <span class="chip draft">(임시)</span> <span class="chip">' + esc(s.category) + '</span> ' + esc(s.text) + ' — ' +
        (s.checked ? '<span class="chip ok">확인됨' + (s.side ? ' · ' + esc(s.side) : '') + '</span>' : '<span class="chip draft">확인 필요</span>') + '</li>';
    }).join('') || '<li class="tiny">후보 유형에 연결된 감각 문항이 없습니다.</li>';
    var pr = sv.pairing;
    var prHtml = pr ? ('<div class="sv-pairing"><b>3축 짝짓기 점수 ' + pr.score + '</b> <small>(패턴 ' + pr.breakdown.pattern_fit + ' · 정상 기준 ' + pr.breakdown.normal_fit + ' · 감각[임시] ' + pr.breakdown.sensation_fit + ' · 보행점수 ' + pr.breakdown.score_fit + ')</small>' +
      '<div class="tiny">가중치: 패턴 0.40 · 정상 기준 0.25 · 감각[임시] 0.15 · 보행점수 20항목 0.20 — ' + esc(pr.note) + '</div></div>') : '';
    return '<div class="card scenario" id="scenario-card">' +
      '<div class="concl-kicker">🧩 3축 짝짓기 상세 — 정상 보행 패턴 100선 ↔ 영상에서 본 걷기 패턴(GP) ↔ 신체감각(GS · 임시) + 보행점수 20항목</div>' +
      '<div class="sv-axis"><div class="sv-axis-title"><span class="sv-no">①</span> 정상 기준 — 정상 보행 패턴 100선 (N-001~N-100) 짝 · 20항목 점수</div>' +
      '<div class="sv-score">' + fmtPct(pctOfTotal(sc.total)) + ' <small>— 판정 % · ' + esc(stageOfTotal(sc.total).label) + ' · 원점수 ' + sc.total.raw + '/' + sc.total.max + ' · ' + sc.total.judgeable + '/' + sc.total.totalItems + '항목 판단</small></div>' +
      '<ul class="sv-list">' + domHtml + '</ul>' +
      '<div class="tiny"><b>이 걸음 판단과 짝지어진 정상 보행 패턴 100선 (' + (nrm.refs ? nrm.refs.length : 0) + '개)</b> — 정상 기준에서 어디가 어긋났는지 비교합니다.</div><ul class="sv-list sv-principles sv-normal-refs">' + refsHtml + '</ul></div>' +
      '<div class="sv-axis"><div class="sv-axis-title"><span class="sv-no">②</span> 어긋난 패턴 — 영상에서 본 걷기 패턴 100선 짝</div>' +
      '<div><b>' + esc(agtLabelId(pat.id)) + ' · ' + esc(pat.name) + '</b></div>' +
      '<div class="tiny">보행점수 항목: ' + esc((pat.score_items || []).map(function (c) { return areaCodeLabel(c); }).join(', ')) + '</div>' +
      (pat.alternatives.length ? '<div class="tiny">다음 후보: ' + esc(pat.alternatives.map(function (a) { return agtLabelId(a.id) + ' ' + a.name; }).join(' · ')) + '</div>' : '') +
      '<ul class="sv-list sv-pattern-refs">' + patRefsHtml + '</ul></div>' +
      '<div class="sv-axis"><div class="sv-axis-title"><span class="sv-no">③</span> 감각 — 신체감각 100선 (임시) · ' + (sv.sensation.confirmed ? sv.sensation.checkedCount + '/' + sv.sensation.total + ' 확인됨' : '확인 필요') + '</div>' +
      '<ul class="sv-list">' + senseHtml + '</ul>' +
      '<div class="tiny">신체감각 100선은 정식 완성본 전의 <b>(임시)</b> 초안입니다. ③ 내가 느낀 걸음 검사에서 답하면 함께 표시되며, 답하기 전에는 감각 축을 ‘확인 필요’로 둡니다.</div></div>' +
      prHtml +
      '<div class="sv-headline"><b>시나리오:</b> ' + esc(sv.headline) + '</div>' +
      '<div class="tiny">확정도 <b>' + esc(sv.confidence) + '</b> — ' + esc(sv.basis.join(' · ')) + '</div>' +
      '</div>';
  }
  /* 결과 두 칸 — 「영상에서 본 것」(웹이 영상에서 봄) vs 「본인이 느낀 것」(내가 느낀 걸음 검사 — 영상 점수와 따로) */
  function twoBranchHtml(res, gsMap) {
    var t = res.representative ? res.representative.type : (res.top[0] ? res.top[0].type : null);
    if (!t) return '';
    var rank = ENG.scenarioRank(res);
    var qids = t.sensations || [];
    var gps = (t.patterns || []).map(function (id) { var g = GPBYID[id]; return g ? gpNo(g) + '번 ' + gpPlainName(g) : ''; }).filter(Boolean).slice(0, 3).join(' · ');
    return '<div class="card two-branch" id="two-branch"><div class="tb-col tb-web"><div class="tb-title">🎥 영상에서 본 것 <span class="tiny">(웹이 영상에서 봄)</span></div>' +
      '<div><b>' + esc(agtLabel(rank.no)) + ' · 「' + esc(rank.name) + '」</b>' + (t.plain ? ' — ' + esc(t.plain) : '') + '</div>' +
      '<div class="tiny">걷기 패턴: ' + esc(gps || '—') + ' · ' + esc(pctStageLine(res.score.total)) + '</div></div>' +
      '<div class="tb-col tb-me"><div class="tb-title">🖐 본인이 느낀 것 <span class="tiny">(내가 느낀 걸음 — 영상 점수와 따로)</span></div>' +
      '<div class="tiny">이 유형에 연결된 느낌 문항 ' + qids.length + '개는 <b>③ 내가 느낀 걸음</b> 검사에서 답해요 — 점수·등급은 매기지 않고 영상 점수와 합산하지 않습니다.</div>' +
      '<div id="tb-feel-body">' + feelSummaryBodyHtml() + '</div>' +
      '<details class="tiny"><summary>ⓘ 영상 채점과 내가 느낀 걸음은 왜 따로인가요?</summary><div>보행 점수 100(5가지×4항목)은 웹이 영상에서 본 것을 채점하는 것이고, 내가 느낀 걸음 점수는 걸어 본 본인이 느낀 것을 답한 것입니다 — 둘을 하나의 점수로 합치지 않습니다.</div></details></div></div>';
  }
  function fmtDateShort(d) { try { return new Date(d).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function feelGsMap() {
    var out = {};
    if (!FEEL) return out;
    var ans = FEEL.getAnswers() || {};
    var sideKo = { left: '왼쪽', right: '오른쪽', both: '양쪽' };
    Object.keys(ans).forEach(function (id) {
      var a = ans[id];
      if (FEEL.hasAnyAnswer(a)) out[id] = { checked: true, side: a.side ? (sideKo[a.side] || null) : null };
    });
    return out;
  }
  function feelInlineLine() {
    if (!FEEL) return '③ 내가 느낀 걸음에서 답해요';
    var si = FEEL.summaryInfo();
    if (!si.has) return '아직 없음 — 20개 시작';
    if (si.inProgress) return '20개 진행 중 ' + si.inProgress.done + ' / ' + si.inProgress.total + ' · 이어하기(남은 ' + si.inProgress.remaining + '개)';
    var lat = si.latest, sc = lat && lat.score;
    var txt = sc ? (lat.stage + '개 기준 ' + (sc.status === 'ok' ? sc.value + '점' : '보류')) : '기록 있음';
    if (si.nextStage) txt += ' · ' + si.nextStage + '개 ' + (si.nextAnsweredNew > 0 ? '이어하기(남은 ' + si.nextRemainingNew + '개)' : '시작하기(남은 ' + si.nextRemainingNew + '개)');
    return txt;
  }
  /* ② 지금 영상 결과 보기의 「본인의 보행 느낌」 자리 — 새 20·50·70·100 검사 요약 + ③ 이동 버튼 (기존 감각 팩터 체크리스트 대체) */
  function feelSummaryBodyHtml() {
    if (!FEEL) return '';
    var si = FEEL.summaryInfo();
    if (!si.has) {
      return '<p class="tiny">아직 내가 느낀 걸음 검사 기록이 없어요.</p>' +
        '<div class="row"><button type="button" class="btn primary small" data-goto-feel="20">③ 내가 느낀 걸음에서 20개 시작</button></div>';
    }
    if (si.inProgress) {
      return '<p class="tiny">20개 검사 진행 중 — <b>' + si.inProgress.done + ' / ' + si.inProgress.total + '</b> · 남은 ' + si.inProgress.remaining + '개</p>' +
        '<div class="row"><button type="button" class="btn primary small" data-goto-feel="20">③ 내가 느낀 걸음에서 이어하기(남은 ' + si.inProgress.remaining + '개)</button></div>';
    }
    var lat = si.latest, sc = lat && lat.score;
    var h = '<div class="feel-mini-score">최근 내가 느낀 걸음 점수 <b>' + (sc ? (sc.status === 'ok' ? sc.value + '점' : '점수 보류') : '—') + '</b>' +
      ' <span class="tiny">(' + (lat ? lat.stage + '개 기준 · ' + fmtDateShort(lat.date) : '') + ')</span></div>';
    if (sc && sc.subs) {
      var subTxt = ['20', '50', '70'].filter(function (k) { return sc.subs[k] && Number(k) < lat.stage; }).map(function (k) { return k + '개 기준 ' + (sc.subs[k].status === 'ok' ? sc.subs[k].value + '점' : '보류'); }).join(' · ');
      if (subTxt) h += '<div class="tiny">' + esc(subTxt) + '</div>';
    }
    h += '<p class="tiny">높을수록 걸을 때 몸이 수월하게 느껴진다는 뜻이에요 · 영상 보행 점수와 합산하지 않아요.</p>';
    if (si.nextStage) {
      h += '<div class="row"><button type="button" class="btn primary small" data-goto-feel="' + si.nextStage + '">③ 내가 느낀 걸음 · ' + si.nextStage + '개 ' + (si.nextAnsweredNew > 0 ? '이어하기(남은 ' + si.nextRemainingNew + '개)' : '시작하기(남은 ' + si.nextRemainingNew + '개)') + '</button>' +
        '<button type="button" class="btn small" data-goto-feel="home">③ 내가 느낀 걸음 열기</button></div>';
    } else {
      h += '<div class="row"><button type="button" class="btn small" data-goto-feel="home">③ 내가 느낀 걸음 보기</button></div>';
    }
    return h;
  }
  function feelSummaryCardHtml() {
    return '<div id="gs-section" class="owner-card owner-self feel-summary-card">' +
      '<h3><span class="owner-ico" aria-hidden="true">🖐</span> 본인의 보행 느낌 <span class="owner-badge">본인이 느낀 것</span></h3>' +
      '<p class="gs-guide-line">걸어 보고, 걸음이 어떻게 느껴지는지 표시해 주세요.</p>' +
      '<div id="feel-summary-body">' + feelSummaryBodyHtml() + '</div>' +
      '<p class="tiny">새 검사는 <b>③ 내가 느낀 걸음</b> 탭의 20·50·70·100에서 해요. 이 칸은 영상 채점(보행 점수 100)과 따로이며 점수를 섞지 않습니다.</p>' +
      '</div>';
  }
  function refreshFeelWidgets() {
    var b = $('#feel-summary-body'); if (b) b.innerHTML = feelSummaryBodyHtml();
    var tb = $('#tb-feel-body'); if (tb) tb.innerHTML = feelSummaryBodyHtml();
  }
  function refreshScenarioCard() {
    if (!state.result) return;
    var gs = feelGsMap();
    [['scenario-card', scenarioCardHtml], ['conclusion-card', conclusionHtml], ['two-branch', twoBranchHtml]].forEach(function (pair) {
      var el = document.getElementById(pair[0]); if (!el) return;
      var tmp = document.createElement('div'); tmp.innerHTML = pair[1](state.result, gs);
      var nw = tmp.firstElementChild; if (nw) el.parentNode.replaceChild(nw, el);
    });
    refreshFeelWidgets();
    var gf = $('#btn-go-feedback'); if (gf) gf.addEventListener('click', goFeedback);
    bindResultButtons();
  }

  /* 왜 그렇게 보이나요? — 근거 갈래를 쉬운 제목으로, 뜻은 ⓘ (접기) 안에 */
  var EASY_WHY = {
    F: { title: '발 접지·압력선', desc: '발이 땅에 닿는 순간부터 발끝으로 밀고 나가는 힘까지 이어지는 흐름이에요.' },
    K: { title: '충격 흡수·무릎', desc: '발이 닿을 때 무릎이 굽혀 충격을 받아주고 발끝 쪽으로 잘 정렬되는지예요.' },
    H: { title: '체중 수용·고관절', desc: '몸의 무게가 지지발 위로 올라가 고관절이 받아주고 다음 걸음으로 밀어주는 힘이에요.' },
    P: { title: '중심 이동·리듬', desc: '골반과 몸통이 흔들리지 않고 부드럽게 돌며 몸 중심이 발 위로 넘어가는지예요.' },
    A: { title: '회전 리듬·팔 흔들림', desc: '머리·어깨가 수평을 지키고 팔이 다리와 번갈아 흔들리는 리듬이에요.' },
    CHAIN: { title: '보행 사슬', desc: '발부터 손까지 걸음이 한 줄로 이어지는 전체 흐름이에요.' }
  };
  function doseFor(cat) {
    if (!cat) return '10회 × 2세트';
    if (/근력/.test(cat)) return '10회 × 2세트';
    if (/보행 드릴/.test(cat)) return '10걸음 × 3번';
    if (/가동성|스트레칭/.test(cat)) return '30초 × 2번 (양쪽)';
    if (/호흡|체간/.test(cat)) return '천천히 5번';
    if (/밸런스/.test(cat)) return '10초 × 3번 (한 발씩)';
    if (/감각|수용/.test(cat)) return '30초 × 2번';
    if (/자세/.test(cat)) return '10회 × 2세트';
    return '10회 × 2세트';
  }
  /* 오늘 바로 할 일 — 그 유형의 운동·드릴에서 하나씩만: 무엇을 / 몇 번·몇 초 / 큐 / 확인 질문 */
  function todayPlanHtml(t) {
    if (!t) return '';
    var exId = (t.exercise_ids || [])[0];
    var ex1 = exId ? (EXBYID[exId] || null) : null;
    var exName = (ex1 && ex1.name) || (t.exercises && t.exercises[0] && t.exercises[0].name) || '';
    var exCat = (ex1 && ex1.category) || '';
    var ask = (ex1 && ex1.awareness && ex1.awareness.ask) || (t.exercises && t.exercises[0] && t.exercises[0].awareness && t.exercises[0].awareness.ask) || '';
    var drill = (t.drills || [])[0] || null;
    var items = [];
    if (exName) items.push('<li><b>① ' + esc(exName) + '</b> <span class="tiny">(운동 ' + esc(idNo(exId)) + '번' + (exCat ? ' · ' + esc(exCat) : '') + ')</span><div>오늘은 <b>' + esc(doseFor(exCat)) + '</b>만 해 보세요.</div>' + (t.cue ? '<div>큐: <b>' + esc(t.cue) + '</b></div>' : '') + (ask ? '<div class="tiny">확인 질문: ' + esc(ask) + '</div>' : '') + '</li>');
    if (drill && drill.name) items.push('<li><b>② ' + esc(drill.name) + '</b> <span class="tiny">(보행 드릴)</span>' + (drill.cue ? '<div>큐: <b>' + esc(drill.cue) + '</b></div>' : '') + '</li>');
    if (!items.length) return '';
    return '<div class="today-box" id="today-box"><div class="today-title">✅ 오늘 바로 할 일 <span class="tiny">— 한두 가지만, 짧게</span></div>' +
      '<ol class="today-list">' + items.join('') + '</ol>' +
      '<div class="tiny">횟수·시간은 기본 제안입니다 — 힘들면 줄여서 해 주세요.</div>' +
      '<div class="row today-btns"><button type="button" class="btn primary small" id="btn-today-only">오늘 할 일만 보기</button><button type="button" class="btn small" id="btn-save-today">기록에 저장</button></div></div>';
  }

  /* 결과 카드 한 줄 요약 줄 — 항목명·번호·성격을 한 줄에, 3개까지 + “외 n개”, 누르면 해당 상세로 이동 */
  function conclSummaryLines(t) {
    if (!t) return '';
    function nums(arr) { return arr.slice(0, 3).join(', ') + (arr.length > 3 ? ' 외 ' + (arr.length - 3) + '개' : ''); }
    var gps = (t.patterns || []).map(function (id) { var g = GPBYID[id]; return gpNo(g || { id: id }) + '번'; });
    var exs = (t.exercise_ids || []).map(function (id) { var e = EXBYID[id]; return idNo(id) + '번' + (e ? ' ' + e.name : ''); });
    var ns = (t.normal_refs || []).map(function (id) { return idNo(id) + '번'; });
    var lines = [];
    if (gps.length) lines.push('<a class="sum-line" href="#gp-section"><b>영상에서 본 걷기 패턴</b> · ' + esc(nums(gps)) + ' <span class="tiny">(영상에서 본 기록)</span></a>');
    lines.push('<a class="sum-line" href="#gs-section" data-goto-feel="next"><b>본인의 보행 느낌</b> · ' + esc(feelInlineLine()) + ' <span class="tiny">(③ 내가 느낀 걸음 검사 · 영상 점수와 따로)</span></a>');
    if (exs.length) lines.push('<a class="sum-line" href="#ex-section"><b>해결 운동</b> · ' + esc(nums(exs)) + ' <span class="tiny">(오늘 해 볼 운동)</span></a>');
    if (ns.length) lines.push('<a class="sum-line" href="#normal-refs"><b>관련 정상 보행 원리</b> · ' + esc(nums(ns)) + ' <span class="tiny">(정상 기준)</span></a>');
    return lines.length ? '<div class="concl-sums" id="concl-sums">' + lines.join('') + '</div>' : '';
  }

  function conclusionHtml(res, gsMap) {
    var cr = ENG.conclusionReasons(res, SC);
    if (!cr.chosen) return '';
    var sc = res.score;
    var rank = ENG.scenarioRank(res);
    var sv = ENG.scenarioVector(res, gsMap || {}, WALK, GS.questions || [], NORMAL, GP.patterns || []);
    var decided = rank ? rank.state === 'decided' : !!res.representative;
    var t = res.representative ? res.representative.type : (res.top[0] ? res.top[0].type : null);
    var agtLabelNo = agtLabel(rank.no);
    var plainLine = (t && t.plain) ? '<div class="concl-plain" id="concl-plain">' + esc(t.plain) + '</div>' : '';
    var head = rank.state === 'decided'
      ? '걸음 판단 100선(AGT) 중 <b>' + esc(agtLabelNo) + ' · 「' + esc(rank.name) + '」</b>'
      : (rank.state === 'likely'
        ? '걸음 판단 100선(AGT) 중 <b>1순위 유력 후보 — ' + esc(agtLabelNo) + ' · 「' + esc(rank.name) + '」</b> <span class="chip warn">1순위 유력 후보</span>'
        : '걸음 판단 100선(AGT) — <b>1순위 후보: ' + esc(agtLabelNo) + ' · 「' + esc(rank.name) + '」</b>') + plainLine;
    var reasonsHtml = cr.reasons.map(function (r, i) {
      var easy = EASY_WHY[r.domain] || { title: r.principle, desc: '' };
      return '<li class="why-item"><b>' + esc(easy.title) + '</b> <details class="why-info"><summary aria-label="무슨 뜻인가요">ⓘ</summary><div class="tiny">' + esc(easy.desc) + ' <span class="why-jargon">(' + esc(r.principle) + ')</span></div></details><div class="why-line">' + esc(r.line.replace(r.principle + ' — ', '')) + '</div></li>';
    }).join('');
    // 3축 한눈에 — 정상 기준 ↔ 어긋난 패턴 ↔ 감각(임시)
    var axisHtml = '';
    if (sv) {
      var nrefs = (sv.normal.refs || []).slice(0, 3).map(function (r) {
        return '<b>' + esc(r.id) + ' ' + esc(r.title.replace(/^보행\s*\d+선\s*/, '')) + '</b>' + (r.basis === 'inferred' ? ' <span class="chip draft">임시 후보</span>' : '');
      }).join(' · ') + ((sv.normal.refs || []).length > 3 ? ' 외 ' + ((sv.normal.refs || []).length - 3) + '개' : '');
      var weakTxt = sv.normal.weak.length ? sv.normal.weak.map(function (w) { return esc(easyItemName(w.code, w.name)) + ' ' + w.value + '점'; }).join(', ') : '두드러진 약점 항목 없음';
      var patRefs = (sv.pattern.refs || []).slice(0, 3).map(function (g) { return '<b>' + esc(gpLabelById(g.id) + ' ' + gpPlainName(g)) + '</b>'; }).join(' · ');
      var senseTxt = sv.sensation.items.map(function (s) {
        return esc(gsLabelById(s.id)) + ' <span class="chip draft">(임시)</span> ' + esc(s.text) + (s.checked ? ' <span class="chip ok">확인됨' + (s.side ? ' · ' + esc(s.side) : '') + '</span>' : ' <span class="chip draft">확인 필요</span>');
      }).join('<br>');
      axisHtml = '<div class="concl-why">' +
        '<div class="concl-sub">왜 그런가요? — 정상 기준 ↔ 어긋난 패턴 ↔ 감각(임시)</div>' +
        '<div class="concl-axis-row"><span class="axis-tag n">① 정상 기준</span><div><b>정상 보행 패턴 100선:</b> ' + (nrefs || '연결된 정상선 없음') + '<br><span class="tiny">어긋난 20항목: ' + weakTxt + ' · 판정 ' + fmtPct(pctOfTotal(sc.total)) + ' (' + esc(stageOfTotal(sc.total).label) + ')</span></div></div>' +
        '<div class="concl-axis-row"><span class="axis-tag p">② 어긋난 패턴</span><div><b>영상에서 본 걷기 패턴:</b> ' + (patRefs || '연결된 패턴 없음') + '<br><span class="tiny">' + esc(agtLabel(rank.no)) + ' · 「' + esc(rank.name) + '」</span></div></div>' +
        '<div class="concl-axis-row"><span class="axis-tag g">③ 감각 <span class="chip draft">(임시)</span></span><div><b>신체감각 100선 (임시):</b><br>' + senseTxt + '</div></div>' +
        '</div>';
    }
    var prTxt = sv && sv.pairing ? (' · 3축 짝짓기 점수 <b>' + sv.pairing.score + '</b> (패턴 ' + sv.pairing.breakdown.pattern_fit + ' · 정상 기준 ' + sv.pairing.breakdown.normal_fit + ' · 감각[임시] ' + sv.pairing.breakdown.sensation_fit + ' · 보행점수 ' + sv.pairing.breakdown.score_fit + ')') : '';
    var plan = '';
    if (t) {
      var exList = t.exercise_ids.slice(0, 2).map(function (id, i) {
        var f = EXBYID[id]; var nm = f ? f.name : (t.exercises.filter(function (x) { return x.id === id; })[0] || {}).name || id;
        return '<div><span class="chip ok">운동 ' + (i + 1) + '</span> <b>' + esc(f ? exLabel(f) + ' ' + nm : nm) + '</b>' + (f ? ' <span class="chip cat-badge">카테고리: ' + esc(f.category) + '</span> <span class="chip draft">(임시)</span>' : '') + '</div>';
      }).join('');
      var drillList = (t.drills || []).slice(0, 2).map(function (d, i) {
        return '<div><span class="chip">드릴 ' + (i + 1) + '</span> <b>' + esc(d.name) + '</b></div>';
      }).join('');
      plan = '<div class="concl-plan"><div class="concl-plan-title">어떻게 고칠까 — 오늘 바로 할 해결책' + (decided ? '' : ' (1순위 후보 기준)') + '</div>' +
        exList + drillList +
        '<div class="concl-cue">핵심 큐: <b>' + esc(t.cue) + '</b></div>' +
        '<div class="row"><a class="btn small" href="#detail-card">↓ 운동·드릴 자세히 보기</a><button class="btn small" id="btn-go-feedback">운동 후 소감 남기기(④) →</button></div></div>';
    }
    return '<div class="card conclusion" id="conclusion-card">' +
      '<div class="concl-kicker">🏁 최종 결론 — 걸음 판단 100선(AGT) (3축 짝짓기: 정상 보행 패턴 100선 · 영상에서 본 걷기 패턴 · 신체감각 100선[임시])</div>' +
      '<div class="concl-head">' + head + '</div>' +
      conclSummaryLines(t) +
      '<div class="tiny" id="concl-pct">판정 <b>' + fmtPct(pctOfTotal(sc.total)) + '</b> · <b>' + esc(stageOfTotal(sc.total).label) + '</b> — ' + esc(judgedLine(sc.total)) + prTxt + '</div>' +
      axisHtml +
      '<div class="concl-reasons-wrap"><div class="concl-sub">왜 그렇게 보이나요? — 근거 ' + cr.reasons.length + '가지</div>' +
      (reasonsHtml ? '<ol class="concl-reasons">' + reasonsHtml + '</ol>' : '<p class="tiny">일치한 관찰 특징이 적어 이유를 풀어내기 어렵습니다.</p>') +
      (cr.summary ? '<div class="tiny">한 줄 요약: ' + esc(cr.summary) + '</div>' : '') +
      '</div>' + plan + todayPlanHtml(t) + '</div>';
  }

  function pctDiff(l, r) { var m = Math.max(Math.abs(l), Math.abs(r), 1e-6); return Math.round(Math.abs(l - r) / m * 1000) / 10; }
  /* 좌우 비교 결과 — 수치는 그대로 두고 앞에 쉬운 한 줄 */
  function sideCompareHtml(an) {
    var sc = an && an.sideCompare; if (!sc) return '';
    var defs = [['무릎 굽힘 정도', 'kneeLoad', '°'], ['무릎 과신전', 'kneeHyperExt', '°'], ['뒤꿈치 들림(접지)', 'heelPitch', '°'], ['고관절 굴곡(접지 때)', 'hipContact', '°'], ['한 발 지지 시간', 'stanceLen', '초'], ['팔 흔들림 폭', 'armSwing', '']];
    var rows = defs.map(function (r) {
      var o = sc[r[1]]; if (!o) return '';
      return '<tr><td>' + esc(r[0]) + '</td><td class="num">' + o.L + r[2] + '</td><td class="num">' + o.R + r[2] + '</td><td class="num"><b>' + pctDiff(o.L, o.R) + '%</b></td></tr>';
    }).join('');
    if (!rows) return '';
    return '<div class="side-cmp" id="side-compare"><div class="concl-sub">좌우 비교 결과</div>' +
      '<p class="tiny easy-lead">좌우 차이는 클수록 한쪽으로 더 쏠린다는 뜻입니다.</p>' +
      '<table class="tbl"><thead><tr><th>항목</th><th class="num">왼쪽</th><th class="num">오른쪽</th><th class="num">좌우 차이</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="tiny">이 숫자들은 영상에서 본 참고값입니다(진단 아님).</p></div>';
  }
  /* ================= 영상에서 본 걷기 패턴(GP) — 웹이 영상에서 먼저 짚고(확신도), 옆에서 봐 주는 사람이 고친다 ================= */
  function gpAutoItems(t, an, itemsOverride) {
    var out = [];
    var sc = (an && an.view === 'side' && an.sideCompare) ? an.sideCompare : null;
    var itemVals = itemsOverride || state.items || (state.result && state.result.items) || {};
    (t.patterns || []).forEach(function (id) {
      var g = GPBYID[id]; if (!g) return;
      var est = sc ? ENG.estimateGpSide(g, sc, an.view) : null;
      var codes = g.score_items || [];
      var vals = codes.map(function (c) { return Number(itemVals[c] || 0); });
      var judged = vals.filter(function (v) { return v > 0; });
      var low = judged.filter(function (v) { return v <= 2; }).length;
      var conf;
      if ((est && est.side) && judged.length >= 2 && low >= 1) conf = '높음';
      else if ((est && est.side) && judged.length >= 1) conf = '중간';
      else if (low >= 2) conf = '중간';
      else if (judged.length >= 1 || (est && est.side)) conf = '낮음';
      else conf = '판단 보류';
      var sideTxt = est && est.side ? est.side : '판단 보류';
      var basis = [];
      if (est && est.basis) basis.push('좌우: ' + est.basis);
      if (codes.length) basis.push('점수 항목(' + codes.join('/') + '): ' + codes.map(function (c, i) { return c + ' ' + (vals[i] > 0 ? vals[i] + '점' : '판단불가'); }).join(' · ') + ' — 낮은 항목 ' + low + '/' + judged.length);
      if (!est) basis.push((an && an.view !== 'side') ? '이 촬영 방향에서는 좌우 자동 추정을 하지 않습니다.' : '좌우 비교 지표가 없어 좌우는 판단 보류입니다.');
      out.push({ g: g, no: gpNo(g), name: gpPlainName(g), side: sideTxt, conf: conf, basis: basis.join(' · ') });
    });
    return out;
  }
  function gpSectionHtml(t, an) {
    var auto = gpAutoItems(t, an);
    var confCls = { '높음': 'ok', '중간': 'warn', '낮음': 'draft', '판단 보류': 'draft' };
    var autoHtml = auto.map(function (a) {
      return '<div class="gp-auto-item" data-gp-item="' + esc(a.g.id) + '" data-conf="' + esc(a.conf) + '">' +
        '<div><b>' + esc(a.no + '번 · ' + a.name) + '</b> <span class="chip ' + (confCls[a.conf] || 'draft') + '">확신 ' + esc(a.conf) + '</span> <span class="chip gp-side-est">' + esc(a.side) + '</span></div>' +
        '<div class="tiny"><b>영상에서 본 것</b> <details class="why-info"><summary aria-label="판정 근거">ⓘ</summary><div class="tiny">' + esc(a.basis) + '</div></details></div></div>';
    }).join('');
    var sc0 = (an && an.view === 'side' && an.sideCompare) ? an.sideCompare : null;
    var gpList = (t.patterns || []).map(function (id) {
      var g = GPBYID[id]; if (!g) return '';
      return gpItemHtml(g, sc0 ? ENG.estimateGpSide(g, sc0, an.view) : null);
    }).join('');
    return '<div id="gp-section" class="owner-card owner-video' + (state.gpObserverMode ? ' observer-on' : '') + '">' +
      '<h3 id="gp-heading"><span class="owner-ico" aria-hidden="true">🎥</span> 영상에서 본 걷기 패턴 <span class="abbr-once">(GP)</span> <span class="owner-badge">영상에서 본 것</span></h3>' +
      '<p class="gp-guide-line">영상을 보는 사람이 체크합니다. 올린 분이 직접 해도 되고, 옆에서 봐 주는 치료사가 해도 됩니다.</p>' +
      '<p class="gp-guide-sub tiny">본인이 답하는 설문이 아닙니다.</p>' +
      '<p class="tiny gp-auto-note"><b>웹이 영상에서 먼저 짚었습니다.</b> 이름·번호·좌우와 확신도를 먼저 보여 드립니다. 확신이 낮은 항목은 옆에서 봐 주는 사람이 고칠 수 있습니다.</p>' +
      (autoHtml ? '<div class="gp-auto-list" id="gp-auto-list">' + autoHtml + '</div>' : '') +
      '<label class="obs-switch"><input type="checkbox" id="gp-observer-switch"' + (state.gpObserverMode ? ' checked' : '') + '> <b>다른 사람이 볼 때</b> <span class="tiny">— 옆에서 봐 주는 사람이 체크하고 고칠 때 켜세요</span></label>' +
      '<p class="tiny gp-observer-only-note">이 칸은 옆에서 봐 주는 사람(치료사 등)이 채우는 칸입니다. 혼자 보셨다면 비워 두고 넘어가셔도 됩니다.</p>' +
      ((an && an.view !== 'side' && an.sideAiDisabled) ? '<p class="gp-ai-off" id="gp-ai-off">⚠ ' + esc(an.sideAiNote || ((an.view === 'rear' ? '뒷모습' : '정면') + ' 영상은 좌우가 헷갈려 보일 수 있어 패턴 좌우 자동 추정을 비워 두었습니다. 영상을 보고 직접 골라 주세요.')) + '</p>' : '') +
      '<details class="gp-fix" id="gp-fix"><summary>틀린 항목이 있으면 고치기</summary>' + gpList + '</details>' +
      '</div>';
  }
  function collectGpFinal(res) {
    var root = $('#result-root');
    var dom = collectGp(root);
    var t = res.representative ? res.representative.type : (res.top[0] ? res.top[0].type : null);
    var out = {};
    (t ? gpAutoItems(t, res.analysis) : []).forEach(function (a) {
      var estSide = (a.side === '왼쪽' || a.side === '오른쪽' || a.side === '양쪽') ? a.side : null;
      out[a.g.id] = { checked: true, side: estSide, sideSource: 'web', confidence: a.conf, name: a.g.name, category: a.g.category, problem_area: a.g.problem_area, savedAt: new Date().toISOString() };
    });
    Object.keys(dom).forEach(function (id) {
      var prev = out[id] || {};
      out[id] = { checked: true, side: dom[id].side || prev.side || null, sideSource: dom[id].sideSource === 'therapist' ? 'therapist' : (prev.sideSource || dom[id].sideSource || 'therapist'), confidence: prev.confidence || null, name: dom[id].name, category: dom[id].category, problem_area: dom[id].problem_area, savedAt: dom[id].savedAt };
    });
    return out;
  }
  function typeDetail(t, res) {
    if (!t) return '';
    var an = (res && res.analysis) || null;
    // GP AI 좌우 초기값은 옆모습(side)의 sideCompare에서만 계산한다. 뒷모습·정면은 각도 착시를 막기 위해 비워 둔다.
    var sc = (an && an.view === 'side' && an.sideCompare) ? an.sideCompare : null;
    var gpHtml = t.patterns.map(function (id) {
      var g = GPBYID[id]; if (!g) return '';
      return gpItemHtml(g, sc ? ENG.estimateGpSide(g, sc, an.view) : null);
    }).join('');
    // 정상 보행 패턴 100선(NORMAL-100) 짝 — normal_refs(N-xxx) 우선, 없으면 기존 principles 번호로 호환
    var wHtml = (t.normal_refs && t.normal_refs.length ? t.normal_refs.map(function (nid) {
      var n = NORMALBYID[nid];
      if (!n) return '<span class="chip">' + esc(nid) + '</span>';
      var basis = (t.normal_ref_basis && t.normal_ref_basis[nid]) || 'principle';
      return '<div class="item-card normal-ref" data-normal-ref="' + esc(n.id) + '"><h4>' + esc(n.id + ' · ' + n.title) + ' ' + normalBasisChip(basis) + ' <span class="chip phase-chip">' + esc(n.phase) + '</span></h4>' +
        '<div>' + esc(n.core_summary) + '</div>' +
        '<div class="tiny">관련 부위: ' + esc((n.body_parts || []).join(' · ')) + (n.related_patterns && n.related_patterns.length ? ' · 연결 GP ' + n.related_patterns.length + '개' : '') + '</div>' +
        (n.one_line && n.one_line !== n.core_summary ? '<details><summary>원문 한줄 통찰 보기</summary><div class="tiny">' + esc(n.one_line) + '</div></details>' : '') + '</div>';
    }).join('') : t.principles.map(function (no) {
      var w = WBYNO[no]; if (!w) return '<span class="chip">보행 ' + no + '선</span>';
      return '<div class="item-card"><h4>보행 ' + w.no + '선 · ' + esc(w.title) + '</h4><div>' + esc(w.oneLine || '') + '</div>' +
        (w.insight ? '<details><summary>통찰 풀이 보기</summary><div class="tiny" style="white-space:pre-wrap">' + esc(w.insight) + '</div></details>' : '') + '</div>';
    }).join(''));
    var exHtml = t.exercises.map(function (ex, i) {
      var full = EXBYID[ex.id] || ex;
      return exerciseCard(full, ex, i);
    }).join('');
    var drillHtml = t.drills.map(function (d) {
      return '<div class="item-card"><h4>' + esc(d.name) + ' <span class="chip ' + (d.origin === 'notion' ? 'ok' : 'draft') + '">' + (d.origin === 'notion' ? '노션 ' + esc(d.source) + ' 원문 드릴' : '보행 교정 운동 100선 ' + esc(d.source) + '') + '</span></h4>' +
        (d.purpose ? '<div class="tiny">목적: ' + esc(d.purpose) + '</div>' : '') + (d.method ? '<div class="tiny">방법: ' + esc(d.method) + '</div>' : '') + (d.cue ? '<div>큐: <b>' + esc(d.cue) + '</b></div>' : '') + '</div>';
    }).join('');
    return '<div class="card" id="detail-card"><h2>문제 부위 → 원인 가설 → 운동</h2>' +
      '<div class="area-box"><div class="tiny">문제 부위(관찰 소견)</div><div class="pa">' + esc(t.problem_area) + '</div><div class="tiny">하위 문제: ' + esc(t.sub_problem) + '</div></div>' +
      '<p class="tiny">※ “원인”은 진단이 아니라 영상에서 보인 특징으로 추정한 <b>가능한 원인</b>입니다.</p>' +
      sideCompareHtml(an) +
      gpSectionHtml(t, an) +
      feelSummaryCardHtml() +
      '<h3 id="ex-section">오늘의 운동 (보행 교정 운동 100선 연결 <span class="chip draft">(임시)</span> · 카테고리 표시)</h3>' + exHtml +
      '<h3>오늘의 보행 드릴</h3>' + drillHtml +
      '<h3>재관찰 방법</h3><p>' + esc(t.recheck) + '</p>' +
      '<p class="tiny autosave-line" id="autosave-line">이 결과는 화면에 나오면 기록(④ 기록 비교)에 <b>자동으로 저장</b>됩니다 — 이 기기에만, 최근 30개. 아래 버튼을 누르면 걷기 패턴 위치처럼 고친 내용을 다시 저장합니다.</p>' +
      '<div class="row"><button class="btn primary" id="btn-save">기록에 저장(이 기기에만)</button><button class="btn" id="btn-print">인쇄 / PDF</button><button class="btn" id="btn-again">다시 찍기(①로)</button></div>' +
      '<p class="tiny">이 결과는 영상에서 눈으로 보이는 움직임만 본 참고용 점검입니다. 압력·COP·지면반력·근력은 측정하지 않았고, 통증의 원인이나 질환을 진단하지 않습니다. 기술 시험판 — 기준·판정은 연구 중이며 달라질 수 있습니다.</p>' +
      '</div><h3 class="card" id="normal-refs" style="display:block">관련 「정상 보행 패턴 100선」 (NORMAL-100 · N-001~N-100)</h3>' + wHtml + '</div>';
  }

  function combinedNoticeHtml(res) {
    var an = res && res.analysis; if (!an || !an.segmentSummary) return '';
    var sm = an.segmentSummary, cam = cameraSideInfo(res);
    var segRows = (an.segments || []).map(function (s) {
      var sideTxt = s.view === 'side' ? (s.directionText || '옆') + (s.cameraSees ? ' · ' + (s.cameraSees === 'left' ? '왼쪽' : '오른쪽') + ' 시점' : '') : '—';
      return '<tr' + (s.ok ? '' : ' style="color:#8a8f98"') + '><td class="num">' + s.no + '</td><td>' + esc(s.viewLabel) + (s.view === 'front' ? ' (걷어옴)' : s.view === 'rear' ? ' (걷어감)' : '') + '</td><td class="num">' + s.startT.toFixed(1) + '~' + s.endT.toFixed(1) + '초</td><td class="num">' + s.frames + '</td><td class="num">' + (s.ok ? s.judgeable + '/20' : '판단 불가') + '</td><td class="tiny">' + esc(sideTxt) + '</td></tr>';
    }).join('');
    var h = '<div class="card combined-notice" id="combined-notice">' +
      '<div class="tiny"><b>통합 촬영 · 구간 자동 판별(확신 ' + esc(sm.confidence) + ')</b> — 구간 방향은 영상으로 자동 판별한 추정입니다. 확정이 아니니 참고로 봐 주세요.</div>' +
      '<div class="cmb-summary" id="combined-summary"><b>' + esc(sm.text) + '</b> <span class="tiny">(판별 ' + sm.classifiedSec.toFixed(1) + '초 / 전체 ' + sm.totalSec.toFixed(1) + '초 · 구간 ' + sm.count + '개 중 ' + sm.okCount + '개 판단' + (sm.droppedShort ? ' · 짧은 조각 ' + sm.droppedShort + '개 버림' : '') + ')</span></div>' +
      '<div class="tiny">카메라 좌우(걷는 분 기준): <span class="chip cam-chip ' + cam.cls + '">' + esc(cam.label) + '</span>' + (cam.estimated ? ' — 옆 구간은 화면 이동 방향으로 왼쪽/오른쪽 시점을 나눠 계산했습니다.' : '') + '</div>' +
      '<details class="cmb-table-wrap" open><summary>구간 표 보기 (번호·방향·시간·프레임·판단 항목)</summary>' +
      '<table class="tbl cmb-tbl"><thead><tr><th class="num">구간</th><th>방향</th><th class="num">시간</th><th class="num">프레임</th><th class="num">판단 항목</th><th>이동·좌우</th></tr></thead><tbody>' + (segRows || '<tr><td colspan="6">구간 없음</td></tr>') + '</tbody></table></details>' +
      '<p class="tiny">각 구간에서 그 방향으로 판단 가능한 항목만 계산해 모았습니다. 판단하지 못한 항목은 0(판단불가)으로 분모에서 제외합니다. ' + esc(stageOfTotal(res.score.total).label) + ' — 20가지 중 ' + res.score.total.judgeable + '가지를 봤어요.</p>' +
      '</div>';
    return h;
  }
  function camSideNoticeHtml(res) {
    if (!res) return '';
    if (res.view === 'combined') return combinedNoticeHtml(res);
    if (res.view !== 'side') return '';
    var cam = cameraSideInfo(res);
    var si = res.analysis && res.analysis.sideInfo;
    var h = '<div class="card cam-notice" id="cam-notice"><div class="tiny"><b>촬영 방향</b> 옆모습 · <b>카메라 좌우(걷는 분 기준)</b> <span class="chip cam-chip ' + cam.cls + '" id="cam-side-chip">' + esc(cam.label) + '</span></div>';
    if (si && si.mismatch) h += '<p class="cam-mismatch" id="cam-mismatch">⚠ 선택하신 촬영 방향과 영상이 맞지 않을 수 있습니다</p><p class="tiny" id="cam-side-note">' + esc(si.note) + '</p>';
    else {
      if (cam.estimated) h += '<p class="tiny est-line" id="cam-side-est"><b>좌우는 영상에서 추정했습니다.</b> 한쪽에서 고정해 찍고 「어느 쪽에서 찍으셨나요?」를 고르면 더 정확합니다.</p>';
      if (si && si.note) h += '<p class="tiny" id="cam-side-note">' + esc(si.note) + '</p>';
      if (!cam.estimated && cam.code !== 'na') h += '<p class="tiny" id="cam-side-fixed">선택하신 쪽을 기준으로 좌우 다리를 고정해 계산했습니다.' + (si && si.swapped ? ' (영상의 좌우 표지가 반대여서 바꿔 계산)' : '') + '</p>';
      if (cam.code === 'na') h += '<p class="tiny">수동 체크는 카메라 좌우 선택이 해당 없습니다.</p>';
    }
    return h + '</div>';
  }

  function renderResult() {
    var res = state.result; if (!res) return;
    var sc = res.score, t = res.representative ? res.representative.type : (res.top[0] ? res.top[0].type : null);
    var root = $('#result-root');
    var camInfo = cameraSideInfo(res);
    var modeTxt = res.mode === 'video' ? '영상 분석' : res.mode === 'synthetic' ? '합성 샘플(시험)' : res.mode === 'manual' ? '수동 체크' : '시나리오';
    var pct = pctOfTotal(sc.total), stg = stageOfTotal(sc.total);
    var head = '<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start">' +
      '<div><div class="tiny">알고 걷자 보행점수 100 · ' + esc(resultDirLabel(res)) + ' · 카메라 좌우: ' + esc(camInfo.label) + ' · ' + modeTxt + '</div>' +
      '<div class="score-big' + (stg.key === 'redo' ? ' hold' : '') + '">' + fmtPct(pct) + '</div>' +
      '<div class="score-sub">판정 % — 20항목 점수 합을 100점 만점으로 환산한 값 그대로 (1~5점 × 20항목 = 100점) · 원점수 ' + sc.total.raw + '점 / 판단가능 최대 ' + sc.total.max + '점 (' + sc.total.judgeable + '/' + sc.total.totalItems + '항목 판단, ' + sc.total.missing + '항목 판단 불가) — 0점 항목은 감점하지 않고 환산합니다.</div>' +
      '<div class="score-sub"><b>' + esc(stg.label) + '</b> — ' + esc(judgedLine(sc.total)) + (res.analysis ? ' · 핵심 관절 가시율 ' + Math.round(res.analysis.visibility * 100) + '% · 걸음 ' + res.analysis.events.steps + '회' : '') + '</div></div>' +
      '<span class="chip">참고용 점검</span></div>' +
      (stg.key === 'redo' ? '<p class="tiny" style="color:#b45309">영상이 다시 필요해요 — 지금 ' + esc(judgedLine(sc.total)) + '. 전체 방향을 찍어 올리면 20가지를 볼 수 있어요.</p>' : '') +
      ((res.view === 'rear' || res.view === 'front') ? '<p class="tiny" id="view-limit-note">' + (res.view === 'rear' ? '뒷모습' : '앞모습(정면)') + ' 영상은 옆모습에서만 볼 수 있는 각도 항목은 빼고(판단 불가), 이 방향에서 볼 수 있는 항목만으로 점수를 냅니다. <details class="info-fold"><summary>어떤 항목을 빼는지 ⓘ</summary><div class="tiny">옆모습 전용 각도 항목(H1·H2·K4·F3·F4·K1·H3)은 판단불가(0)로 두고, 이 방향에서 볼 수 있는 2D 지표(풋 1 뒤꿈치 접촉 위치 F1·발 진행 방향 F2·무릎 정렬 K2·골반 좌우 흔들림 P1·회전 리듬 P4·어깨 높이 A2 + 접지 검출기로 다시 계산한 K3·H4·P2 등)로 계산한 판단 가능 항목만으로 환산합니다.</div></details></p>' : (res.view === 'side' ? '<p class="tiny" id="view-limit-note-side">옆모습 영상에서는 <b>발 2 · 발끝이 향하는 방향(F2)</b>을 채점하지 않습니다(판단 불가) — 옆모습의 깊이 추정은 오차가 커서 2027-01-02 제외했고, 뒷모습·앞모습 영상에서만 봅니다.</p>' : '')) +
      '<h3>5가지 힘 점수</h3>' + domainBars(sc) + lrSummaryHtml(res.analysis) +
      '<details><summary>20항목 세부 점수·근거 보기</summary>' + itemTable(sc, res.analysis) + '</details></div>';
    var tc = '<div class="card"><h2>걸음 판단 100선(AGT) 판정</h2>' + typeCard(res) +
      '<details><summary>근거 특징 일치·불일치 표 보기</summary>' + evidenceHtml(res) + '</details>' +
      '<p class="tiny">판정 %는 20항목 점수 합(1~5점 × 20항목 = 100점)을 그대로 %로 쓴 값입니다 — 판단 불가(0점) 항목은 빼고 만점으로 환산합니다. 연구용 분류입니다. 통증의 원인·질환을 영상으로 단정하지 않습니다.</p></div>';
    var fixView = (res.view === 'side' || res.view === 'rear' || res.view === 'front' || res.view === 'all') ? res.view : 'side';
    var fgs = feelGsMap();
    root.innerHTML = mirrorNoticeHtml(res) + handConfirmHtml(res) + camSideNoticeHtml(res) + conclusionHtml(res, fgs) + twoBranchHtml(res, fgs) + scenarioCardHtml(res, fgs) + head + manualFixBoxHtml(fixView) + tc + (t ? typeDetail(t, res) : '');
    wrapTbl(root);
    bindGsContainer(root); bindGpContainer(root); bindManualFix(root); updateGsSafety(root); refreshFeelWidgets();
    if (!root._svBound) {
      root._svBound = true;
      root.addEventListener('change', function (e) {
        if (e.target && e.target.matches && e.target.matches('input[data-gs]')) refreshScenarioCard();
      });
    }
    var b = $('#btn-save'); if (b) b.addEventListener('click', saveRecord);
    var p = $('#btn-print'); if (p) p.addEventListener('click', function () { window.print(); });
    var a = $('#btn-again'); if (a) a.addEventListener('click', function () { switchTab('analyze'); });
    var gf = $('#btn-go-feedback'); if (gf) gf.addEventListener('click', goFeedback);
    bindResultButtons();
    syncSaveButtons(res); // 이미 자동 저장된 결과면 「✓ 기록에 자동 저장됨」으로 보여 준다
  }
  function bindResultButtons() {
    var st = $('#btn-save-today'); if (st) st.addEventListener('click', saveRecord);
    var to = $('#btn-today-only'); if (to) to.addEventListener('click', toggleTodayOnly);
  }
  function toggleTodayOnly() {
    var root = $('#result-root'); if (!root) return;
    var on = !root.classList.contains('today-only');
    root.classList.toggle('today-only', on);
    var b = $('#btn-today-only'); if (b) b.textContent = on ? '전체 결과 보기' : '오늘 할 일만 보기';
    if (on) { var tb = $('#today-box'); if (tb) tb.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }

  /* ================= ④ 기록 비교 ================= */
  function loadRecords() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function saveRecords(list) { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30))); } catch (e) { toast('저장 실패 — 화면을 캡처해 두세요'); } }
  /* 2026-12-29(소장 지시): 결과는 화면에 나올 때 손으로 누르지 않아도 기록(KEY)에 자동 저장된다.
   *  - 결과마다 resultId(새 분석마다 새 값, 같은 결과를 고치면 유지)를 붙여, 같은 결과를 다시 그려도 한 건만 남긴다.
   *  - 같은 방향을 다시 분석하면 새 resultId → 새 기록(④에서 지난 기록과 비교 가능). 방향별 결과 보관(RVKEY)의 덮어쓰기와는 따로(기록은 이력).
   *  - 기록하는 것은 방향 다섯 가지의 분석 결과(통합 영상 B 포함). 통합 결론 A는 방향 결과를 합쳐 그때그때 계산하는 파생 결론이라 따로 기록하지 않는다. */
  var resultSeq = 0;
  function newResultId() { resultSeq++; return 'Q' + Date.now().toString(36) + '-' + resultSeq + '-' + Math.random().toString(36).slice(2, 6); }
  function recordAutoKey(res) {
    if (!res || !res.resultId) return '';
    return normalizeResultKey(res.viewKey || resultKeyFor(res.view, res.cameraSide)) + '|' + res.resultId;
  }
  function findRecordIndexByKey(list, autoKey) {
    if (!autoKey) return -1;
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].autoKey === autoKey) return i;
    return -1;
  }
  function autoGpRecord(res) {
    // 화면(DOM)을 보지 않고 결과만으로 GP 관찰 기록을 만든다 — 화면에 아직 안 그린 방향을 조용히 저장할 때
    var t = res.representative ? res.representative.type : (res.top[0] ? res.top[0].type : null);
    var out = {};
    (t ? gpAutoItems(t, res.analysis) : []).forEach(function (a) {
      var estSide = (a.side === '왼쪽' || a.side === '오른쪽' || a.side === '양쪽') ? a.side : null;
      out[a.g.id] = { checked: true, side: estSide, sideSource: 'web', confidence: a.conf, name: a.g.name, category: a.g.category, problem_area: a.g.problem_area, savedAt: new Date().toISOString() };
    });
    return out;
  }
  function buildRecord(res, useDomGp) {
    var t = res.representative ? res.representative.type : null;
    // GP 관찰 패턴 위치(side) — 관찰·분석(치료사) 기록, 기존 기록 형식에 gp 필드로 추가(하위 호환)
    var gp = ENG.normalizeGpRecord(useDomGp ? collectGpFinal(res) : autoGpRecord(res));
    var gpFilledBy = state.gpObserverMode ? '옆에서 봐 주는 사람' : '웹 자동 판정(영상)';
    var camR = cameraSideInfo(res);
    var siR = res.analysis && res.analysis.sideInfo;
    return {
      id: 'R' + Date.now(), date: new Date().toISOString(), mode: res.mode, view: res.view,
      viewKey: res.viewKey || resultKeyFor(res.view, res.cameraSide),
      resultId: res.resultId || null,
      f2Dir: res.f2Dir || null,
      cameraSide: camR.code === 'left' || camR.code === 'right' ? camR.code : null,
      cameraSideLabel: camR.label, cameraSideEstimated: !!camR.estimated, cameraSideSource: siR ? siR.method : null, cameraSideMismatch: !!(siR && siR.mismatch),
      items: Object.assign({}, state.items), converted: res.score.total.converted, raw: res.score.total.raw, max: res.score.total.max,
      judgeable: res.score.total.judgeable, agt: t ? t.id : null, agtName: t ? t.name : null,
      top1: res.top[0] ? { id: res.top[0].id, name: res.top[0].name, similarity: res.top[0].similarity } : null,
      gp: gp, gpObserver: !!state.gpObserverMode, gpFilledBy: gpFilledBy,
      mirror: (res.analysis && res.analysis.mirror) || 'normal', mirrorSource: (res.analysis && res.analysis.mirrorSource) || null,
      handConfirm: state.handConfirm, handBy: state.handConfirm ? handByLabel() : null, handApplied: !!(res.analysis && res.analysis.handConfirm && res.analysis.handConfirm.applied),
      combined: res.view === 'combined',
      segments: (res.analysis && res.analysis.segmentSummary) ? { text: res.analysis.segmentSummary.text, confidence: res.analysis.segmentSummary.confidence, count: res.analysis.segmentSummary.count, seconds: res.analysis.segmentSummary.seconds } : null,
      segmentsDetail: (res.analysis && res.analysis.segments) ? res.analysis.segments.map(function (s) { return { no: s.no, view: s.view, viewLabel: s.viewLabel, startT: s.startT, endT: s.endT, durSec: s.durSec, frames: s.frames, ok: s.ok, judgeable: s.judgeable, directionText: s.directionText, cameraSees: s.cameraSees }; }) : null
    };
  }
  function recordNoteText(out) {
    return (out.gpCount ? ' · 걷기 패턴 ' + out.gpCount + '개' : '') + (out.gsCount ? ' · 감각 ' + out.gsCount + '개' : '');
  }
  /* 기록 하나를 넣거나(added) 이미 있는 같은 결과의 기록을 고친다(updated). 같은 결과(resultId)로 여러 건이 쌓이지 않는다. */
  function upsertRecord(res, opts) {
    opts = opts || {};
    if (!res) return null;
    var list = loadRecords();
    var rec = buildRecord(res, opts.useDomGp !== false);
    rec.auto = true;
    var autoKey = recordAutoKey(res);
    if (autoKey) rec.autoKey = autoKey;
    var idx = findRecordIndexByKey(list, autoKey);
    var status = 'added';
    if (idx >= 0) {
      status = 'updated';
      rec.id = list[idx].id;              // 기록 번호는 그대로 — 운동 후 소감·감각 기록이 이 기록에 붙어 있으므로
      rec.date = list[idx].date;          // 처음 저장된 시각 유지
      rec.updatedAt = new Date().toISOString();
      list[idx] = rec;
    } else {
      list.unshift(rec);
    }
    saveRecords(list);
    // GS 체크(감각) 저장(있으면) — 위치 속성(side: 왼쪽/오른쪽/양쪽) 포함
    var gs = collectGs($('#result-root'));
    try { localStorage.setItem(GSKEY_PREFIX + rec.id, JSON.stringify(gs)); } catch (e) {}
    // 2026-12-29: 새 기록이면 알고걷자 연구소 서버로도 올린다(js/collect.js · 설정 data/collect-config.js).
    // 설정의 endpoint가 비어 있으면 아무 것도 하지 않고, 실패해도 화면·기기 저장을 막지 않는다(조용히 대기열).
    if (status === 'added' && window.AGCollect && typeof window.AGCollect.send === 'function') {
      try { window.AGCollect.send(rec, { gs: gs }); } catch (e) {}
    }
    return { status: status, rec: rec, count: Math.min(list.length, 30), gpCount: Object.keys(rec.gp || {}).length, gsCount: Object.keys(gs).length };
  }
  function isCurrentResultSaved(res) {
    var ak = recordAutoKey(res);
    return !!ak && findRecordIndexByKey(loadRecords(), ak) >= 0;
  }
  /* 「기록에 저장」 버튼 문구를 저장 상태에 맞춘다 — 이미 저장돼 있으면 「✓ 기록에 자동 저장됨」 */
  function syncSaveButtons(res) {
    var saved = isCurrentResultSaved(res || state.result);
    var b = $('#btn-save');
    if (b) { b.textContent = saved ? '✓ 기록에 자동 저장됨(이 기기에만)' : '기록에 저장(이 기기에만)'; b.classList.toggle('is-saved', saved); b.setAttribute('aria-pressed', saved ? 'true' : 'false'); }
    var st = $('#btn-save-today');
    if (st) { st.textContent = saved ? '✓ 기록에 저장됨' : '기록에 저장'; st.classList.toggle('is-saved', saved); }
  }
  /* 분석이 끝나 결과가 화면에 나오면 자동 호출 — 누르지 않아도 기록에 저장된다 */
  function autoSaveResult(res, opts) {
    opts = opts || {};
    if (!res || !res.resultId) return null;       // 이 기능 전에 저장된 옛 결과(resultId 없음)는 건드리지 않는다
    var out = upsertRecord(res, opts);
    if (!out) return null;
    if (out.status === 'added' || out.status === 'updated') renderHistory();
    if (opts.toast !== false) {
      if (out.status === 'added') toast('분석 결과를 기록에 자동 저장했습니다 (' + out.count + '개)' + recordNoteText(out));
      else if (out.status === 'updated') toast('바뀐 결과를 기록에 자동 저장했습니다 (' + out.count + '개)' + recordNoteText(out));
    }
    if (opts.syncButtons !== false) syncSaveButtons(res);
    return out;
  }
  /* 걷기 패턴 위치(관찰 기록)·관찰자 모드처럼 결과 화면에서 고친 내용을 이 결과의 자동 저장 기록에도 바로 반영 */
  function syncAutoRecordEdits() {
    var res = state.result; if (!res || !res.resultId) return;
    if (!isCurrentResultSaved(res)) return;
    if (upsertRecord(res, { useDomGp: true })) renderHistory();
  }
  function saveRecord() {
    // 버튼을 눌러도 새 기록을 쌓지 않는다 — 같은 결과(resultId)의 기록을 고쳐 저장(걷기 패턴 위치 등 고친 내용 반영).
    var res = state.result; if (!res) return;
    if (!res.resultId) res.resultId = newResultId();
    var out = upsertRecord(res, { useDomGp: true });
    if (!out) return;
    renderHistory();
    syncSaveButtons(res);
    if (out.status === 'updated') toast('이미 기록에 자동 저장돼 있어요 — 고친 내용을 다시 저장했습니다 (' + out.count + '개)' + recordNoteText(out));
    else toast('기록에 저장했습니다 (' + out.count + '개)' + recordNoteText(out));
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
      agtId: B.agt || (B.top1 && B.top1.id) || (A ? A.agt : null), delta: delta,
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
      '<div class="ns-kicker">다음 단계 해결책 · ' + esc((ns.typeId ? agtLabelId(ns.typeId) : '') + ' ' + ns.typeName) + '</div>' +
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
    return '<br><span class="tiny gp-obs-line"><b>관찰 기록(GP 위치)</b> <span class="gp-owner-badge">영상에서 본 것(관찰 기록)</span> ' + chips + '</span>';
  }

  /* ---- 신체감각 기록 — 위치 속성(side)과 함께 localStorage 저장 (영상 기록 붙임 · 영상 없이 따로) ---- */
  function loadGsRecord(recId) { try { var o = JSON.parse(localStorage.getItem(GSKEY_PREFIX + recId) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; } }
  function saveGsRecord(recId, obj) { try { localStorage.setItem(GSKEY_PREFIX + recId, JSON.stringify(obj)); return true; } catch (e) { return false; } }
  /* 영상 기록 없이 따로 체크한 신체감각(GS) 기록 — 영상 기록 목록(agv1.records)과 섞이지 않는 별도 배열 */
  function loadStandaloneGsList() { try { var a = JSON.parse(localStorage.getItem(GS_STANDALONE_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function saveStandaloneGsList(list) { try { localStorage.setItem(GS_STANDALONE_KEY, JSON.stringify(list.slice(0, 100))); return true; } catch (e) { return false; } }
  function newStandaloneGsId() { return 'GS' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); }
  function gsCollectOn() { try { return !!(window.AGCollect && typeof window.AGCollect.enabled === 'function' && window.AGCollect.enabled()); } catch (e) { return false; } }
  function sendGsToLab(rec) { try { if (window.AGCollect && typeof window.AGCollect.sendGs === 'function' && rec) window.AGCollect.sendGs(rec); } catch (e) {} }
  function fmtGsDate(d) { try { return new Date(d).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(d || ''); } }
  function gsChipsHtml(saved) {
    return Object.keys(saved || {}).map(function (id) {
      var s = saved[id]; var q = GSBYID[id] || {};
      var txt = q.text || (s && s.text) || id;
      var side = s && typeof s === 'object' ? s.side : null;
      return '<span class="chip">' + esc(gsLabelById(id) + ' · ' + txt) + (side ? ' · ' + esc(side) : ' <span class="tiny">(위치 미선택)</span>') + '</span>';
    }).join('');
  }
  function renderGsSavedList(recId) {
    var root = $('#gs-saved-list'); if (!root) return;
    var rows = [];
    var standaloneMode = recId === GS_STANDALONE_OPT;
    if (!recId || standaloneMode) {
      loadStandaloneGsList().forEach(function (rec) {
        var ks = Object.keys((rec && rec.items) || {}); if (!ks.length) return;
        rows.push('<div class="gs-saved gs-saved-standalone"><b>영상 없이 따로 저장한 감각 기록 ' + ks.length + '개</b> (' + esc(fmtGsDate(rec.date)) + ')<br>' + gsChipsHtml(rec.items) + '</div>');
      });
    }
    if (!standaloneMode) {
      var list = loadRecords();
      list.forEach(function (rec) {
        if (recId && rec.id !== recId) return;
        var saved = loadGsRecord(rec.id);
        var ks = Object.keys(saved); if (!ks.length) return;
        rows.push('<div class="gs-saved"><b>저장된 감각 기록 ' + ks.length + '개</b> (' + esc(fmtGsDate(rec.date)) + ')<br>' + gsChipsHtml(saved) + '</div>');
      });
    }
    root.innerHTML = rows.join('') || '<p class="tiny">저장된 감각 기록이 없습니다.</p>';
  }
  /* 영상 없이 따로: 신체감각 100선(GS-001~100) 전체 체크리스트 — 최근 저장본을 불러와 보여 준다 */
  function renderGsStandalone() {
    var root = $('#gs-history-root'); if (!root) return;
    var list = loadStandaloneGsList();
    var last = list[0] || null;
    var saved = (last && last.items) || {};
    var head = '<p class="tiny gs-standalone-note">영상 없이 <b>신체감각 100선(GS-001~100)</b>을 바로 체크합니다. 체크한 항목은 위치(왼쪽·오른쪽·양쪽)를 고르고 아래 「감각 기록 저장」을 누르면 ' +
      (gsCollectOn() ? '이 기기에 저장되고 알고걷자 연구소에도 자동으로 올라갑니다.' : '이 기기에 저장됩니다.') +
      (last ? ' (최근 저장본 ' + esc(fmtGsDate(last.date)) + ' 불러옴)' : '') + '</p>';
    root.innerHTML = head + GS.questions.map(function (q) {
      var s = saved[q.id];
      var checked = s ? (typeof s === 'boolean' ? s : !!s.checked) : false;
      var side = (s && typeof s === 'object') ? (s.side || null) : null;
      return gsItemHtml(q, checked, side);
    }).join('');
    updateGsSafety($('#gs-card'));
    renderGsSavedList(GS_STANDALONE_OPT);
  }
  function renderGsHistory(recId) {
    var root = $('#gs-history-root'); if (!root) return;
    if (!recId || recId === GS_STANDALONE_OPT) { renderGsStandalone(); return; }
    var list = loadRecords(); var rec = list.filter(function (x) { return x.id === recId; })[0];
    if (!rec) {
      root.innerHTML = '<p class="tiny">저장된 기록이 없습니다 — ② 지금 영상 결과 보기에서 기록에 저장하거나 위에서 「영상 없이 따로 기록」을 골라 주세요.</p>';
      updateGsSafety($('#gs-card')); renderGsSavedList(); return;
    }
    var saved = loadGsRecord(rec.id);
    var t = rec.agt ? AGTBYID[rec.agt] : null;
    var candNote = '';
    if (!t && rec.top1 && AGTBYID[rec.top1.id]) {
      // 판정 보류(대표 유형 없음) 기록도 결과 화면에서 보여 준 1순위 후보의 GS 문항을 그대로 이어 보여 준다.
      t = AGTBYID[rec.top1.id];
      candNote = '<p class="tiny gs-cand-note">이 기록은 가장 맞는 유형을 고르지 못한 기록이라 ② 지금 영상 결과 보기에서 보여 드린 1순위 후보(' + esc(agtLabel(agtNo(t))) + ' · ' + esc(t.name) + ')의 신체감각 문항을 그대로 이어 보여 드립니다.</p>';
    }
    var ids = (t && t.sensations) ? t.sensations.slice() : [];
    Object.keys(saved).forEach(function (id) { if (ids.indexOf(id) < 0 && GSBYID[id]) ids.push(id); });
    if (!ids.length) {
      root.innerHTML = '<p class="tiny">이 기록에는 연결된 신체감각 문항이 없습니다.</p>';
      updateGsSafety($('#gs-card')); renderGsSavedList(rec.id); return;
    }
    root.innerHTML = candNote + ids.map(function (id) {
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
    var id = $('#gs-record').value || GS_STANDALONE_OPT;
    var gs = collectGs($('#gs-history-root'));
    var n = Object.keys(gs).length;
    if (!n) { toast('체크한 감각 항목이 없어요 — 먼저 체크해 주세요'); return; }
    var labNote = gsCollectOn() ? ' — 연구소에도 자동으로 올립니다' : '';
    if (id === GS_STANDALONE_OPT) {
      var rec = { id: newStandaloneGsId(), kind: 'gs', date: new Date().toISOString(), items: gs };
      var slist = loadStandaloneGsList(); slist.unshift(rec);
      if (!saveStandaloneGsList(slist)) { toast('감각 기록 저장 실패 — 기기 저장공간을 확인해 주세요'); return; }
      sendGsToLab(rec);   // 연구소 자동 저장(서버 주소가 비어 있으면 아무 것도 안 함, 실패는 조용히 대기열)
      renderGsStandalone();
      toast('감각 기록을 저장했습니다 (느낌 ' + n + '개)' + labNote);
      return;
    }
    if (!saveGsRecord(id, gs)) { toast('감각 기록 저장 실패 — 기기 저장공간을 확인해 주세요'); return; }
    sendGsToLab({ id: newStandaloneGsId(), kind: 'gs', date: new Date().toISOString(), recordId: id, items: gs });
    renderGsHistory(id);
    toast('감각 기록을 저장했습니다 (느낌 ' + n + '개)' + labNote);
  });
  /* #gs-record 선택상자 채우기 — 맨 위 「영상 없이 따로 기록」 기본 · 아래에 영상 기록들 */
  function renderGsCardSelect() {
    var gsel = $('#gs-record'); if (!gsel) return;
    var list = loadRecords();
    var gprev = gsel.value;
    gsel.innerHTML = '<option value="' + GS_STANDALONE_OPT + '">영상 없이 따로 기록 (신체감각 100선 바로 체크)</option>' + list.map(function (r) {
      return '<option value="' + r.id + '">' + new Date(r.date).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · [' + esc(recordViewLabel(r)) + '] · ' + (r.converted === null ? '보류' : fmtScore(r.converted) + '점') + ' · ' + (r.agt ? agtLabelId(r.agt) : '보류') + '</option>';
    }).join('');
    if (gprev && (gprev === GS_STANDALONE_OPT || list.some(function (r) { return r.id === gprev; }))) gsel.value = gprev;
    else gsel.value = GS_STANDALONE_OPT;
    renderGsHistory(gsel.value);
  }

  function recordViewKey(r) {
    if (!r) return 'all';
    if (r.viewKey && VIEW_KEYS.indexOf(r.viewKey) >= 0) return r.viewKey;
    if (r.view === 'side') return r.cameraSide === 'right' ? 'side-right' : 'side-left';
    return r.view || 'all';
  }
  function recordViewLabel(r) { return viewLabel(recordViewKey(r)); }
  function recordDirChip(r) {
    var k = recordViewKey(r);
    return '<span class="chip dir-chip dir-' + esc(k) + '" data-dir="' + esc(k) + '">' + esc(viewLabel(k)) + '</span>';
  }
  /* 기록 카드의 카메라 좌우 배지 — 지정(왼쪽/오른쪽)=초록, 모르겠음·해당 없음=회색(점선) */
  function recordCamChip(r) {
    var cs = r && r.cameraSide;
    if (cs === 'left') return '<span class="chip cam-chip left" data-cam="left">왼쪽에서 촬영</span>';
    if (cs === 'right') return '<span class="chip cam-chip right" data-cam="right">오른쪽에서 촬영</span>';
    if (r && r.view === 'combined' && r.cameraSideEstimated) return '<span class="chip cam-chip unknown" data-cam="unknown">모르겠음(옆 구간 이동 방향으로 추정)</span>';
    if (r && r.view === 'side' && (r.cameraSideEstimated || r.mode === 'video' || r.mode === 'synthetic')) return '<span class="chip cam-chip unknown" data-cam="unknown">모르겠음(영상 추정)</span>';
    return '<span class="chip cam-chip na" data-cam="na">카메라 좌우 해당 없음</span>';
  }
  function recordDateKey(r) { var d = new Date(r.date); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function renderHistory() {
    var list = loadRecords();
    var selA = $('#cmp-a'), selB = $('#cmp-b');
    var opts = list.map(function (r) { return '<option value="' + r.id + '">' + new Date(r.date).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · [' + esc(recordViewLabel(r)) + '] · ' + (r.converted === null ? '보류' : fmtScore(r.converted) + '점') + ' · ' + (r.agt ? agtLabelId(r.agt) : '보류') + '</option>'; }).join('');
    selA.innerHTML = opts; selB.innerHTML = opts;
    if (list.length > 1) { selA.value = list[1].id; selB.value = list[0].id; }
    // 소감 기록 선택상자
    var fbsel = $('#fb-record');
    if (fbsel) {
      var fbMap = loadFeedback();
      var prevSel = fbsel.value;
      fbsel.innerHTML = list.length ? list.map(function (r) {
        return '<option value="' + r.id + '">' + new Date(r.date).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · [' + esc(recordViewLabel(r)) + '] · ' + (r.converted === null ? '보류' : fmtScore(r.converted) + '점') + ' · ' + (r.agt || '보류') + (fbMap[r.id] ? ' · 소감 있음' : '') + '</option>';
      }).join('') : '<option value="">저장된 기록이 없습니다 — ② 지금 영상 결과 보기에서 기록에 저장하세요</option>';
      if (list.length && prevSel && list.some(function (r) { return r.id === prevSel; }) && list.length === state.fbListLen) fbsel.value = prevSel;
      else if (list.length) fbsel.value = list[0].id;
      state.fbListLen = list.length;
      if (list.length) { loadDraftForRecord(fbsel.value); showNextStep(fbsel.value); }
      else { state.fb = { change: null, tags: [], memo: '' }; renderFeedbackControls(); $('#nextstep-root').innerHTML = ''; }
    }
    // 신체감각 기록 선택상자(③ #gs-card) — 「영상 없이 따로 기록」 기본 + 영상 기록들
    renderGsCardSelect();
    var root = $('#history-list');
    if (!list.length) { root.innerHTML = '<p class="tiny">저장된 기록이 없습니다.</p>'; return; }
    // 같은 날짜(같은 묶음) 기록은 한 묶음으로 보여 주고, 각 기록에는 촬영 방향 배지를 붙인다.
    var groups = [], gmap = {};
    list.forEach(function (r) { var k = recordDateKey(r); if (!gmap[k]) { gmap[k] = { date: k, rows: [] }; groups.push(gmap[k]); } gmap[k].rows.push(r); });
    root.innerHTML = groups.map(function (g) {
      var dirs = {}; g.rows.forEach(function (r) { dirs[recordViewKey(r)] = 1; });
      var dirTxt = Object.keys(dirs).map(function (v) { return viewLabel(v); }).join(' · ');
      return '<div class="record-group" data-group-date="' + esc(g.date) + '"><div class="record-group-head"><b>' + esc(g.date) + '</b> <span class="tiny">기록 ' + g.rows.length + '개 · ' + esc(dirTxt) + '</span></div>' +
        g.rows.map(function (r) {
          return '<div class="record"><div><b>' + (r.converted === null ? '보류' : fmtScore(r.converted) + '점') + '</b> · ' + esc(r.agt ? agtLabelId(r.agt) : '판정 보류') + ' ' + esc(r.agtName || '') + ' ' + recordDirChip(r) + ' ' + recordCamChip(r) + '<br><span class="tiny">' + new Date(r.date).toLocaleString('ko-KR') + ' · ' + esc(r.mode) + ' · ' + esc(recordViewLabel(r)) + ' · 판단 ' + r.judgeable + '/20' + (r.mirror === 'mirror' ? ' · 🪞 거울 반전' : (r.mirror === 'unknown' ? ' · 거울 여부 모름(좌우 반대 가능)' : '')) + (r.handConfirm === 'yes' ? ' · 주먹=오른손 확인(' + esc(r.handBy || '') + ')' : (r.handConfirm === 'no' ? ' · 주먹=왼손 → 반전(' + esc(r.handBy || '') + ')' : '')) + '</span>' + (r.segments ? '<br><span class="tiny cmb-seg-line"><b>통합 구간</b> ' + esc(r.segments.text) + ' · 확신 ' + esc(r.segments.confidence) + (r.segmentsDetail ? ' · ' + r.segmentsDetail.map(function (s) { return s.no + ' ' + esc(s.viewLabel) + (s.directionText ? ' (' + esc(s.directionText) + ')' : ''); }).join(', ') : '') + '</span>' : '') + fbSummaryHtml(r) + gpSummaryHtml(r) + '</div>' +
            '<button class="btn small danger" data-del="' + r.id + '">삭제</button></div>';
        }).join('') + '</div>';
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
    if (!id) { toast('먼저 ② 지금 영상 결과 보기에서 기록을 저장해 주세요'); return; }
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
      '<div class="tiny cmp-dirs">A ' + recordDirChip(A) + ' ' + recordCamChip(A) + ' → B ' + recordDirChip(B) + ' ' + recordCamChip(B) + (recordViewKey(A) !== recordViewKey(B) ? ' <span class="chip warn">서로 다른 촬영 방향 묶음</span>' : '') + (A.view === 'side' && B.view === 'side' && (A.cameraSide || null) !== (B.cameraSide || null) ? ' <span class="chip warn">카메라 좌우 값이 다름</span>' : '') + '</div>' +
      (A.segments || B.segments ? '<div class="tiny cmp-segs">A 구간: ' + esc(A.segments ? A.segments.text : '—') + ' · B 구간: ' + esc(B.segments ? B.segments.text : '—') + '</div>' : '') +
      '<div class="pa">' + (A.converted === null ? '보류' : fmtScore(A.converted) + '점') + ' → ' + (B.converted === null ? '보류' : fmtScore(B.converted) + '점') +
      (dTotal === null ? '' : ' <span class="' + (dTotal > 0 ? 'delta-up' : (dTotal < 0 ? 'delta-down' : 'delta-same')) + '">(' + (dTotal > 0 ? '+' : '') + fmtScore(dTotal) + ')</span>') + '</div>' +
      '<div class="tiny">타입 A: ' + esc(A.agt ? agtLabelId(A.agt) : '보류') + ' ' + esc(A.agtName || '') + ' → B: ' + esc(B.agt ? agtLabelId(B.agt) : '보류') + ' ' + esc(B.agtName || '') + '</div>' +
      '<div class="tiny">판단 항목 A ' + A.judgeable + '/20 → B ' + B.judgeable + '/20</div>' +
      '<div class="gp-cmp"><b>관찰 기록 — GP 패턴 위치(side)</b> <span class="gp-owner-badge">영상에서 본 것(관찰 기록)</span>' +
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
    wrapTbl($('#compare-root'));
  }
  $('#btn-compare').addEventListener('click', function () {
    var list = loadRecords(); var A = list.filter(function (x) { return x.id === $('#cmp-a').value; })[0], B = list.filter(function (x) { return x.id === $('#cmp-b').value; })[0];
    if (!A || !B) { toast('기록이 2개 이상 필요합니다'); return; }
    compare(A, B);
  });

  /* ================= ⑤ 보행 분석 기준 100선 ================= */
  function renderDataList(kind) {
    var root = $('#data-list'); var h = '';
    if (kind === 'gp') {
      h = '<p class="tiny"><b>영상에서 본 걷기 패턴(GP) 100선</b> — 영상을 보는 사람(올린 분 또는 옆에서 봐 주는 치료사)이 체크하는 것입니다. 본인이 답하는 설문이 아닙니다. 위치는 ' + esc((GP.side_options || SIDE_OPTS).join(' / ')) + ' 중에서 고릅니다.</p>' +
        '<p class="tiny">1~80번: 노션 원문 74 + 빈 행 35~40 초안 6 · 81~100번: 노션 원문 없음(초안 20)</p>' +
        GP.patterns.map(function (g) { return '<div class="item-card gp-item ' + (g.source === 'notion' ? '' : 'draft-card') + '"><h4>' + esc(gpLabel(gpNo(g)) + ' · ' + gpPlainName(g)) + ' <span class="chip ' + (g.source === 'notion' ? 'ok' : 'draft') + '">' + (g.source === 'notion' ? '노션 원문' : '가상 초안') + '</span></h4><div class="tiny"><b>' + esc(g.problem_area || g.category || '') + '</b> <span class="gp-code-i">ⓘ <details class="gp-code-info"><summary>근거·코드 보기</summary><div>원문 코드 ' + esc(g.pattern_code || '없음') + ' · 분류 ' + esc(g.category || '없음') + (g.priority ? ' · 우선순위 ' + esc(g.priority) : '') + ' · 위치 속성 ' + esc(((g.side_attribute && g.side_attribute.options) || SIDE_OPTS).join('/')) + '</div></details></span></div><div>' + esc(g.definition) + '</div></div>'; }).join('');
    } else if (kind === 'gs') {
      h = gsDataHtml();
    } else if (kind === 'ex') {
      var catsEx = exCategories();
      var exFilter = state.exFilter || '';
      h = '<p class="tiny">보행 교정 운동(EX) 100선 — 전 항목 <b>(임시)</b> 초안, 소장 감수 전. 카테고리 7종: ' + catsEx.map(function (c) { return esc(c.name) + ' ' + c.count + '개'; }).join(' · ') + '</p>' +
        '<p class="tiny">운동마다 <b>특징(feature)</b> · <b>일반적 효과(general_effect)</b> · <b>알고 하는 운동의 꿀팁(algowalk_tip)</b> · 인지 5항목(awareness)을 담았습니다. 카테고리 칩을 눌러 골라 볼 수 있습니다.</p>' +
        '<div class="row ex-filter" id="ex-filter">' +
        '<button type="button" class="btn small' + (!exFilter ? ' on' : '') + '" data-ex-cat="">전체 (' + EX.exercises.length + ')</button>' +
        catsEx.map(function (c) { return '<button type="button" class="btn small' + (exFilter === c.name ? ' on' : '') + '" data-ex-cat="' + esc(c.name) + '">' + esc(c.name) + ' (' + c.count + ')</button>'; }).join('') + '</div>';
      var exGroups = catsEx.filter(function (c) { return !exFilter || c.name === exFilter; });
      h += exGroups.map(function (c) {
        var list = EX.exercises.filter(function (e) { return e.category === c.name; });
        return '<div class="ex-group" data-ex-group="' + esc(c.name) + '"><h3 class="ex-group-title">' + esc(c.name) + ' <span class="chip cat-badge">카테고리: ' + esc(c.name) + '</span> <small>' + c.count + '개 · (임시)</small></h3>' +
          list.map(function (e) {
            return '<details class="item-card ' + (e.id === 'EX-001' ? '' : 'draft-card') + '"><summary><b>' + esc(exLabel(e)) + ' · ' + esc(e.name) + '</b> (' + esc(e.name_en) + ') <span class="chip cat-badge">카테고리: ' + esc(e.category) + '</span> <span class="chip draft">(임시)</span></summary>' +
              (e.feature ? '<div class="ex-feature"><b>특징</b> ' + esc(e.feature) + '</div>' : '') +
              (e.general_effect ? '<div class="ex-effect"><b>일반적 효과</b> ' + esc(e.general_effect) + '</div>' : '') +
              (e.algowalk_tip ? '<div class="ex-tip"><div class="ex-tip-title">알고 하는 운동의 꿀팁</div><div>' + esc(e.algowalk_tip) + '</div></div>' : '') +
              '<div class="tiny">일반 개념: ' + esc(e.concept) + '</div><div class="tiny">소장 관점: ' + esc(e.insight) + '</div>' +
              '<div class="aware"><b>인지</b> · 힘: ' + esc(e.awareness.force) + ' / 체중: ' + esc(e.awareness.weight) + ' / 느낌: ' + esc(e.awareness.feel) + ' / 잘못: ' + esc(e.awareness.wrong) + ' / 질문: ' + esc(e.awareness.ask) + '</div>' +
              (e.id === 'EX-001' && e.video_url ? '<div class="video-slot"><video controls src="' + esc(e.video_url) + '"></video></div>' : '<div class="video-slot">쇼츠 임베드 슬롯 (video_url: ' + (e.video_url ? esc(e.video_url) : '비어 있음') + ') · 대본 ' + esc(e.shorts_script.duration_s) + '초</div>') +
              '<details><summary>쇼츠 대본 보기</summary><div class="tiny">후크: ' + esc(e.shorts_script.hook) + '<br>일반: ' + esc(e.shorts_script.general) + '<br>소장 관점: ' + esc(e.shorts_script.insight) + '<br>큐: ' + esc(e.shorts_script.cue_line) + '<br>질문: ' + esc(e.shorts_script.ask) + '</div></details></details>';
          }).join('') + '</div>';
      }).join('');
    } else if (kind === 'agt') {
      if (LOCKED) { root.innerHTML = agtLockBoxHtml(); return; }
      h = '<p class="tiny">🔓 잠금 풀림 — 이 기기에 기억되어 다음에도 열려요. <button type="button" class="btn small" id="btn-agt-relock">이 기기에서 다시 잠그기</button></p>' +
        '<p class="tiny">알고걷자 윤남훈의 걸음 판단 100선(AGT) — 3축 짝짓기: ① 정상 보행 패턴 100선 ② 영상에서 본 걷기 패턴 ③ 신체감각 100선(임시) + ④ 보행점수 20항목.</p>' +
        AGT.types.map(function (t) {
        return '<details class="item-card"><summary><b>' + esc(agtLabel(agtNo(t))) + ' · ' + esc(t.name) + '</b> <span class="concl-plain-inline">' + esc(t.plain || '') + '</span> <span class="tiny">' + esc(t.problem_area) + '</span></summary>' +
          '<div><b>' + esc(t.plain || '') + '</b></div>' +
          '<div class="tiny">' + esc(t.summary) + '</div>' +
          '<div class="tiny">① 정상 기준: ' + esc((t.normal_refs || []).join(', ')) + '</div>' +
          '<div class="tiny">② 영상에서 본 걷기 패턴: ' + esc((t.patterns || []).map(function (id) { return gpLabelById(id); }).join(', ')) + '</div>' +
          '<div class="tiny">③ 신체감각(임시): ' + esc((t.sensations || []).map(function (id) { return gsLabelById(id); }).join(', ')) + '</div>' +
          '<div class="tiny">④ 점수 항목: ' + esc((t.score_items || []).join(', ')) + ' · 핵심: ' + t.features.filter(function (f) { return f.role === 'core'; }).map(function (f) { return esc(f.item + f.op + f.value); }).join(', ') + ' · 보조: ' + t.features.filter(function (f) { return f.role === 'support'; }).map(function (f) { return esc(f.item + f.op + f.value); }).join(', ') + '</div>' +
          '<div class="tiny">운동: ' + esc(t.exercise) + ' (' + esc((t.exercise_ids || []).map(function (id) { return exLabelById(id); }).join(', ')) + ') · 드릴: ' + esc(t.drill) + '</div><div class="tiny">큐: ' + esc(t.cue) + '</div></details>';
      }).join('');
    } else if (kind === 'w100') {
      h = '<p class="tiny">' + esc(NORMAL_DATA.notice || '') + ' — 총 ' + NORMAL.length + '개 (1~100번선, 101·100-1·100-2 제외).</p>' +
        NORMAL.map(function (n) {
          return '<div class="item-card normal-ref" data-normal-ref="' + esc(n.id) + '"><h4>' + esc(n.id + ' · ' + n.title) + ' <span class="chip phase-chip">' + esc(n.phase) + '</span></h4>' +
            '<div>' + esc(n.core_summary) + '</div>' +
            '<div class="tiny">관련 부위: ' + esc((n.body_parts || []).join(' · ')) + (n.related_patterns && n.related_patterns.length ? ' · 연결 GP: ' + esc(n.related_patterns.slice(0, 8).join(', ')) + (n.related_patterns.length > 8 ? ' 외 ' + (n.related_patterns.length - 8) + '개' : '') : '') + '</div>' +
            (n.one_line && n.one_line !== n.core_summary ? '<div class="tiny">원문 한줄 통찰: ' + esc(n.one_line) + '</div>' : '') + '</div>';
        }).join('');
    }
    root.innerHTML = h;
    wrapTbl(root);
    if (kind === 'gs') {
      $$('#gs-filter button').forEach(function (b) {
        b.addEventListener('click', function () {
          state.gsFilter = Number(b.dataset.gsCat) || 0;
          renderDataList('gs');
        });
      });
    }
    if (kind === 'ex') {
      $$('#ex-filter button').forEach(function (b) {
        b.addEventListener('click', function () {
          state.exFilter = b.dataset.exCat || '';
          renderDataList('ex');
        });
      });
    }
  }
  function gsDataHtml() {
    var cats = GS.categories || GS.zones || [];
    var filter = Number(state.gsFilter || 0);
    var h = '<p class="three-langs">' + esc(THREE_LANGS_SENTENCE) + '</p>';
    h += '<p class="tiny">신체감각(GS) 100선 · <b class="chip draft">(임시)</b> 10개 분류 × 10문항 = 100문항 · 정식 완성본 전까지 전부 가상 연구용 초안 · 기준: ' + esc(GS.framework_ref || '2026-12-15 신체감각 100선 개발 구상') + ' · 좌우는 문항이 아니라 위치 속성(side: 왼쪽/오른쪽/양쪽)으로 기록합니다.</p>';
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
          return '<tr><td>' + esc(r.moment) + '</td><td>' + esc(r.sensation) + (r.gs_ref && r.gs_ref.length ? ' <span class="gs-id">' + esc(r.gs_ref.map(function (id) { return gsLabelById(id); }).join(', ')) + '</span>' : '') + '</td><td>' + esc(r.interpretation) + '</td></tr>';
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
      return '<div class="item-card draft-card gs-q" data-cat="' + cno + '"><h4>' + esc(gsLabel(q)) + ' · ' + esc(q.text) + ' <span class="gs-cat' + (cno >= 9 ? ' c' + cno : '') + '">' + esc(gsCatName(q)) + '</span> <span class="chip draft">(임시)</span></h4>' +
        '<div class="gs-question-note"><b>치료자 해석 가설(별도)</b> ' + esc(q.therapist_note || '') + '</div>' +
        (isSafetyQ(q) ? '<div class="tiny" style="color:#8f1d1d">' + esc(GS_SAFETY_NOTICE) + '</div>' : '') + '</div>';
    }).join('');
    return h;
  }
  $$('#data-buttons button').forEach(function (b) { b.addEventListener('click', function () { renderDataList(b.dataset.list); }); });

  /* ================= 시작 ================= */
  function updateViewHint() {
    var el = $('#view-hint'); if (!el) return;
    var v = currentViewSel();
    if (v === 'side') el.textContent = (viewSelRaw() === 'side-right' ? '오른쪽 옆모습' : '왼쪽 옆모습') + ': 옆에서 본 각도 항목 16개(발 1·발 2는 대략 판단)를 계산합니다. 걸어가는 모습을 옆에서 찍은 영상을 고르세요.';
    else if (v === 'combined') el.textContent = '통합: 앞·뒤·옆이 섞인 영상을 구간(최소 1.2초·12프레임)으로 나눠 그 구간에서 판단 가능한 항목만 계산합니다. 구간 방향은 영상으로 자동 판별한 추정입니다. 발 1·발 2는 뒤·앞 구간 값이 있으면 그 값을 우선합니다.';
    else el.textContent = (v === 'rear' ? '뒷모습' : '앞모습(정면)') + ': 옆모습 전용 각도 항목(고관절 1·고관절 2·무릎 4·발 3·발 4·무릎 1·고관절 3)은 판단불가(0)로 두고, 뒤·앞에서 보는 2D 지표(발 1·발 2·무릎 2·골반 1·골반 4·상체 2)와 전용 접지 검출기로 다시 계산한 항목(무릎 3·고관절 4·골반 2 등)만 계산합니다. 좌우 각도 착시를 막기 위해 GP AI 좌우 자동 추정도 비웁니다.';
  }
  if ($('#view-select')) { $('#view-select').addEventListener('change', function () { syncCamSideFromView(); updateViewHint(); updateCamSideUI(); }); updateViewHint(); }
  updateCamSideUI();
  state.items = emptyItems();
  bindManualFix($('#result-root'));
  bindGsContainer($('#result-root'));
  bindGsContainer($('#gs-card'));
  bindGpContainer($('#result-root'));
  var tl = $('#three-langs'); if (tl) tl.dataset.sentence = THREE_LANGS_SENTENCE;
  /* ③ 내가 느낀 걸음 검사 초기화 (20·50·70·100) */
  if (FEEL) {
    FEEL.init({
      toast: toast,
      goTab: switchTab,
      getSnapshots: function () { return state.resultsByView || {}; },
      getActiveView: function () { return state.activeResultView || null; },
      onChange: function () { refreshFeelWidgets(); }
    });
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-goto-feel]') : null;
    if (!t || !FEEL) return;
    e.preventDefault();
    var val = t.getAttribute('data-goto-feel');
    switchTab('feel');
    if (val === 'next') {
      var si = FEEL.summaryInfo();
      if (si.inProgress) FEEL.openStage(20);
      else if (si.nextStage) FEEL.openStage(si.nextStage);
      else if (si.latest) FEEL.showResult(si.latest.id);
      else FEEL.showHome();
    } else if (val === 'home' || val === '') {
      FEEL.showHome();
    } else if (val) {
      FEEL.openStage(Number(val));
      FEEL.onShow();
    }
  });
  document.addEventListener('click', function (e) {
    var el = e.target;
    var ob = el && el.closest ? el.closest('[data-agt-lock-open]') : null;
    if (ob) { e.preventDefault(); agtUnlockClick(ob); return; }
    var rb = el && el.closest ? el.closest('#btn-agt-relock') : null;
    if (rb) { e.preventDefault(); agtRelockClick(); return; }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !e.target || !e.target.classList || !e.target.classList.contains('agt-lock-input')) return;
    var box = e.target.closest ? e.target.closest('[data-agt-lock]') : null;
    var b = box && box.querySelector('[data-agt-lock-open]');
    if (b) { e.preventDefault(); agtUnlockClick(b); }
  });
  if (LOCKED) {
    enterLockedMode();
    renderDataList('gp');
    renderGsCardSelect();
  } else {
    renderHistory();
    initResultViews();
    renderDataList('gp');
  }
  window.__AG_APP__ = { state: state, runBoundary: runBoundary, compare: compare, SCENARIOS: SCENARIOS, FEAT: FEAT, ENG: ENG, showNextStep: showNextStep, nextStepObj: nextStepObj, nextStepHtml: nextStepHtml, renderHistory: renderHistory, collectGs: collectGs, renderGsHistory: renderGsHistory, loadGsRecord: loadGsRecord, loadStandaloneGsList: loadStandaloneGsList, renderGsStandalone: renderGsStandalone, renderGsCardSelect: renderGsCardSelect, gsCatName: gsCatName, isSafetyQ: isSafetyQ, collectGp: collectGp, typeDetail: typeDetail, gpItemHtml: gpItemHtml, showResultView: showResultView, storeResultForView: storeResultForView, resultViewTabHtml: resultViewTabHtml, loadResultsByView: loadResultsByView, viewLabel: viewLabel, samplingConfig: { targetFps: SAMPLE_FPS, maxFrames: MAX_SAMPLE_FRAMES }, FEEL: FEEL, feelGsMap: feelGsMap, feelSummaryBodyHtml: feelSummaryBodyHtml,
    VIEW_KEYS: VIEW_KEYS, INT_KEYS: INT_KEYS, SLOT_KEYS: SLOT_KEYS, normalizeResultKey: normalizeResultKey, resultKeyFor: resultKeyFor, setSlotFile: setSlotFile, updateAllSlotUI: updateAllSlotUI, analyzeSlots: analyzeSlots, analyzeSlotFile: analyzeSlotFile, detectClock: DETECT_CLOCK, integratedData: integratedData, renderIntegrated: renderIntegrated, recordViewKey: recordViewKey, recordDirChip: recordDirChip };
  updateAllSlotUI();
  }
  /* 잠긴 배포본에서는 설정을 읽고(이 기기에 기억된 열쇠가 있으면 조용히 풀고) 준비가 끝난 뒤에 앱을 시작한다. 평문(개발본)은 바로 시작. */
  if (window.AGLock && window.AGLock.ready) window.AGLock.ready.then(function () { boot(); });
  else boot();
})();
