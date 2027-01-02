/* 알고 걷자 보행 연구소 — ③ 내가 느낀 걸음 (20·50·70·100 누적 사다리 · GS-100 원문 기반)
 *  · 데이터: data/ag_feel.js (AG_FEEL) · 원문: data/ag_gs.js (AG_GS)
 *  · 저장: localStorage agfeel.progress.v1 · agfeel.sessions.v1 (이 기기) — 수집 서버가 켜져 있으면(AGCollect) 검사를 마칠 때 연구소에도 자동 저장
 *  · 점수: 단계 점수 = round( Σ값 ÷ (5 × 응답 수) × 100 ), 응답(보기·정도)만 분자·분모 · 잘 모르겠음/내 말로 적기 제외
 *  · 영상 보행 점수(보행 점수 100)와 합산하지 않는다.
 */
(function (global) {
  'use strict';
  var F = global.AG_FEEL;
  if (!F) { return; }
  var NORMAL = (global.AG_NORMAL && global.AG_NORMAL.items) || [];
  var NORMBYID = {}; NORMAL.forEach(function (n) { NORMBYID[n.id] = n; });
  var STAGES = F.stages || [20, 50, 70, 100];
  var SIDE_LABEL = { left: '왼쪽', right: '오른쪽', both: '비슷해요' };
  var AGREE_LABEL = { same: '나도 그런 것 같다', unsure: '잘 모르겠다', no: '아니었다' };
  var AREA_ALIAS = F.area_alias || {};

  var app = {
    toast: function () {},
    goTab: function () {},
    getSnapshots: function () { return {}; },
    getActiveView: function () { return null; },
    onChange: function () {},
    confirm: function (msg) { return global.confirm ? global.confirm(msg) : true; }
  };

  var ui = { view: 'home', stage: 20, index: 0, sessionId: null, notice: '', noticeStage: null, cmpA: null, cmpB: null, moreOpen: false, degreeOpen: false, compareMsg: '' };
  var progress = null;
  var sessions = null;
  var inited = false;

  /* ---------- 기본 유틸 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return null; } }
  function readJSON(k, def) { try { var s = global.localStorage.getItem(k); return s ? JSON.parse(s) : def; } catch (e) { return def; } }
  function writeJSON(k, v) { try { global.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function fmtDate(d) { try { return new Date(d).toLocaleString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(d || ''); } }
  function fmtDateShort(d) { try { return new Date(d).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(d || ''); } }
  /* 연구소 자동 저장(AGCollect)이 켜져 있는지 — 꺼져 있으면 예전처럼 「이 기기에만」이라고 안내한다 */
  function collectOn() { try { return !!(global.AGCollect && typeof global.AGCollect.enabled === 'function' && global.AGCollect.enabled()); } catch (e) { return false; } }
  function storageNote() { return collectOn() ? '답과 기록은 이 기기에 저장되고, 검사를 마치면 알고걷자 연구소에도 자동으로 저장돼요.' : '답과 기록은 이 기기에만 저장돼요.'; }
  function notifyCollected(sess) { try { if (global.AGCollect && typeof global.AGCollect.sendFeel === 'function') global.AGCollect.sendFeel(sess); } catch (e) {} }
  function stageKey(s) { return String(s); }
  function info(stage) { return F.stage_info[stageKey(stage)] || { stage: stage, total: stage, newCount: stage, prev: null, time: '', newTime: '', label: stage + '개', sub: '' }; }
  function stageItems(stage) { return (F.stage_items[stageKey(stage)] || []).slice(); }
  function stageNew(stage) { return (F.stage_new[stageKey(stage)] || []).slice(); }
  function item(id) { return F.items[id] || null; }
  function prevStage(stage) { return info(stage).prev; }
  function nextStage(stage) { var i = STAGES.indexOf(Number(stage)); return i >= 0 && i + 1 < STAGES.length ? STAGES[i + 1] : null; }
  function minToText(sec) { var m = Math.max(1, Math.round(sec / 60)); return '약 ' + m + '분'; }
  function remainMinutes(n) { return minToText(n * 20); } // 문항당 평균 약 20초

  /* ---------- 저장 ---------- */
  function blankProgress() { return { v: 1, currentStage: 20, answers: {}, completed: {}, lastItem: null, updatedAt: null }; }
  function loadProgress() {
    var p = readJSON(F.key_progress, null);
    if (!p || typeof p !== 'object') p = blankProgress();
    p.answers = (p.answers && typeof p.answers === 'object') ? p.answers : {};
    p.completed = (p.completed && typeof p.completed === 'object') ? p.completed : {};
    p.currentStage = Number(p.currentStage) || 20;
    progress = p;
    return progress;
  }
  function saveProgress() {
    progress.updatedAt = new Date().toISOString();
    writeJSON(F.key_progress, progress);
  }
  function loadSessions() {
    var s = readJSON(F.key_sessions, []);
    sessions = Array.isArray(s) ? s : [];
    return sessions;
  }
  function saveSessions() { writeJSON(F.key_sessions, sessions); }
  function reload() { loadProgress(); loadSessions(); }
  function clearAll() {
    progress = blankProgress();
    sessions = [];
    try { global.localStorage.removeItem(F.key_progress); global.localStorage.removeItem(F.key_sessions); } catch (e) {}
    ui.view = 'home'; ui.stage = 20; ui.index = 0; ui.sessionId = null; ui.notice = '';
    renderAll();
    app.onChange();
  }
  function resetProgress() {
    progress = blankProgress();
    try { global.localStorage.removeItem(F.key_progress); } catch (e) {}
    ui.view = 'home'; ui.stage = 20; ui.index = 0; ui.notice = '';
    renderAll();
    app.onChange();
  }

  /* ---------- 답안 규칙 ---------- */
  function hasAnyAnswer(a) {
    if (!a || typeof a !== 'object') return false;
    if (a.unsure === true) return true;
    if (a.choice !== null && a.choice !== undefined && a.choice !== '') return true;
    if (a.memo && String(a.memo).trim().length > 0) return true;
    return false;
  }
  function isScored(a) { return !!a && a.unsure !== true && typeof a.value === 'number' && a.value > 0; }
  function answeredCount(stage, answers) {
    var ans = answers || (progress && progress.answers) || {};
    return stageItems(stage).filter(function (id) { return hasAnyAnswer(ans[id]); }).length;
  }
  function scoredCount(stage, answers) {
    var ans = answers || (progress && progress.answers) || {};
    return stageItems(stage).filter(function (id) { return isScored(ans[id]); }).length;
  }
  function isStageComplete(stage, answers) {
    var ans = answers || (progress ? progress.answers : {});
    return stageItems(stage).every(function (id) { return hasAnyAnswer(ans[id]); });
  }
  function isUnlocked(stage, p) {
    stage = Number(stage);
    if (stage === 20) return true;
    var prev = prevStage(stage);
    if (!prev) return false;
    var ans = (p && p.answers) ? p.answers : (progress ? progress.answers : {});
    return isStageComplete(prev, ans);
  }
  function getAnswer(id) { return (progress && progress.answers[id]) || null; }

  function addAnswer(id, patch) {
    var cur = getAnswer(id);
    var q = item(id) || {};
    var a = cur ? Object.assign({}, cur) : { choice: null, value: null, label: '', unsure: false, agree: null, side: null, memo: '' };
    Object.assign(a, patch || {});
    if (q.side_question && !a.side) a.side = 'both'; // 「비슷해요」 기본값
    a.updatedAt = new Date().toISOString();
    progress.answers[id] = a;
    saveProgress();
    return a;
  }

  function optionByKey(q, key) {
    if (!q) return null;
    var all = (q.options || []).concat(q.more_options || []);
    if (q.degree) all = all.concat(q.degree);
    for (var i = 0; i < all.length; i++) { if (all[i].key === key) return all[i]; }
    return null;
  }
  function optionByValue(q, value) {
    if (!q) return null;
    var all = (q.options || []).concat(q.more_options || []);
    return all.filter(function (o) { return o.value === value; })[0] || null;
  }
  function answerLabel(id, a) {
    if (!a) return '답 없음';
    if (a.unsure) return '잘 모르겠어요';
    if (a.label) return a.label;
    var q = item(id);
    var o = a.choice ? optionByKey(q, a.choice) : null;
    if (o) return o.label;
    if (a.memo && String(a.memo).trim()) return '내 말로: ' + a.memo;
    return '답 없음';
  }
  function chosenOptionLabel(id, a) {
    var q = item(id);
    if (!a || a.unsure || !a.choice) return null;
    var o = optionByKey(q, a.choice);
    return o ? o.label : (a.label || null);
  }

  /* ---------- 점수 ---------- */
  function sumArr(arr) { var s = 0; arr.forEach(function (v) { s += v; }); return s; }
  function computeSide(ids, answers) {
    var l = [], r = [];
    ids.forEach(function (id) {
      var a = answers[id]; if (!isScored(a)) return;
      if (a.side === 'both') { l.push(a.value); r.push(a.value); }
      else if (a.side === 'left') l.push(a.value);
      else if (a.side === 'right') r.push(a.value);
    });
    var ok = l.length >= 5 && r.length >= 5;
    return {
      ok: ok, leftN: l.length, rightN: r.length,
      left: ok ? Math.round(sumArr(l) / (5 * l.length) * 100) : null,
      right: ok ? Math.round(sumArr(r) / (5 * r.length) * 100) : null
    };
  }
  function computeStageScore(stage, answers) {
    var ans = answers || {};
    var ids = stageItems(stage), total = ids.length;
    var sum = 0, scored = 0, unsure = 0, memoOnly = 0, any = 0;
    ids.forEach(function (id) {
      var a = ans[id];
      if (!hasAnyAnswer(a)) return;
      any++;
      if (isScored(a)) { sum += a.value; scored++; }
      else if (a.unsure) unsure++;
      else memoOnly++;
    });
    var threshold = Math.ceil(total * 0.6);
    var status = (scored > 0 && scored >= threshold) ? 'ok' : 'hold';
    return {
      value: status === 'ok' ? Math.round(sum / (5 * scored) * 100) : null,
      sum: sum, answered: scored, total: total, threshold: threshold, status: status,
      any: any, unsure: unsure, memoOnly: memoOnly,
      side: computeSide(ids, ans)
    };
  }
  function computeSubs(stage, answers) {
    var out = {};
    STAGES.forEach(function (s) {
      if (s > stage) return;
      var sc = computeStageScore(s, answers);
      out[String(s)] = { value: sc.value, answered: sc.answered, total: sc.total, status: sc.status };
    });
    return out;
  }
  function scoreObject(stage, answers) {
    var sc = computeStageScore(stage, answers);
    sc.subs = computeSubs(stage, answers);
    return sc;
  }
  function scoreText(sc) { return sc && sc.status === 'ok' ? (sc.value + '점') : '보류'; }

  /* ---------- 영상 짝짓기 ---------- */
  function snapshots() { return app.getSnapshots() || {}; }
  var SNAP_ORDER = ['side-left', 'side-right', 'side', 'rear', 'front', 'combined'];
  function snapSide(snaps) { return snaps && (snaps['side-left'] || snaps['side-right'] || snaps.side); }
  function videoScoreFor(code) {
    var snaps = snapshots() || {};
    var active = app.getActiveView();
    var order = [];
    if (active && snaps[active]) order.push(active);
    SNAP_ORDER.forEach(function (k) { if (order.indexOf(k) < 0 && snaps[k]) order.push(k); });
    for (var i = 0; i < order.length; i++) {
      var snap = snaps[order[i]];
      var v = snap && snap.items ? Number(snap.items[code] || 0) : 0;
      if (v > 0) return { score: v, view: order[i] };
    }
    return null;
  }
  function noVideoReason(q) {
    var snaps = snapshots() || {};
    var keys = Object.keys(snaps).filter(function (k) { return !!snaps[k]; });
    if (!keys.length) return '아직 영상 분석 결과가 없어요';
    var cd = (F.codes[q.video_code] || {});
    if (snaps.combined) return '이 항목은 영상에서 판단하지 못했어요';
    if (cd.dirs === 'side' && !snapSide(snaps)) return '옆모습 영상 분석 결과가 없었어요';
    if (cd.dirs === 'rearfront' && !snaps.rear && !snaps.front) return '뒷모습·정면 영상 분석 결과가 없었어요';
    return '이 항목은 영상에서 판단하지 못했어요';
  }
  function videoInfo(q) {
    var code = q.video_code;
    var hit = videoScoreFor(code);
    if (!hit) return { has: false, reason: noVideoReason(q) };
    var cd = F.codes[code] || {};
    var sentence = (cd.text || {})[String(hit.score)] || '';
    if (!sentence) return { has: false, reason: '이 항목은 영상에서 판단하지 못했어요' };
    return { has: true, sentence: sentence, score: hit.score, view: hit.view, code: code, name: cd.name || '', dir: cd.dir_label || '', source: q.video_source };
  }
  function latestVideoSummary() {
    var snaps = snapshots() || {};
    var active = app.getActiveView();
    var order = [];
    if (active && snaps[active]) order.push(active);
    SNAP_ORDER.forEach(function (k) { if (order.indexOf(k) < 0 && snaps[k]) order.push(k); });
    for (var i = 0; i < order.length; i++) {
      var snap = snaps[order[i]];
      var r = snap && snap.result;
      if (r && r.score && r.score.total) {
        return { has: true, view: order[i], converted: r.score.total.converted, status: r.score.total.status, judgeable: r.score.total.judgeable, totalItems: r.score.total.totalItems };
      }
    }
    return { has: false };
  }

  /* ---------- 세션 ---------- */
  function findSession(id) { return (sessions || []).filter(function (s) { return s.id === id; })[0] || null; }
  function sessionsOfStage(stage) { return (sessions || []).filter(function (s) { return Number(s.stage) === Number(stage); }); }
  function latestSession(stage) {
    var list = stage ? sessionsOfStage(stage) : (sessions || []);
    return list.length ? list[0] : null;
  }
  function createSession(stage, answers) {
    var snapshot = {};
    stageItems(stage).forEach(function (id) { if (answers[id]) snapshot[id] = clone(answers[id]); });
    var sess = {
      id: 'F' + Date.now() + '-' + stage,
      date: new Date().toISOString(),
      stage: Number(stage),
      answers: snapshot,
      score: scoreObject(stage, snapshot)
    };
    sessions.unshift(sess);
    saveSessions();
    progress.completed[stageKey(stage)] = { at: sess.date, sessionId: sess.id };
    saveProgress();
    notifyCollected(sess);   // 검사를 마치면 묻지 않고 연구소로도 자동 저장(실패하면 조용히 대기열·서버 꺼져 있으면 아무 것도 안 함)
    return sess;
  }
  function summaryInfo() {
    // ② 지금 영상 결과 보기 · 홈에서 쓰는 최근 상태 요약
    var p = progress || loadProgress();
    var out = { has: false, complete20: false, inProgress: null, latest: null, nextStage: null, nextAnsweredNew: 0, nextRemainingNew: 0 };
    var any = false, ans20 = 0, new20 = 0;
    stageItems(20).forEach(function (id) { if (hasAnyAnswer(p.answers[id])) { ans20++; any = true; } });
    out.ans20 = ans20;
    out.complete20 = isStageComplete(20);
    if (!any) return out;
    if (!out.complete20) { out.has = true; out.inProgress = { stage: 20, done: ans20, total: 20, remaining: 20 - ans20 }; return out; }
    // 완료된 가장 높은 단계
    var highest = 20;
    STAGES.forEach(function (s) { if (isStageComplete(s)) highest = s; });
    var sess = latestSession(highest) || latestSession();
    out.has = true; out.latest = sess; out.highestDone = highest;
    var nx = nextStage(highest);
    if (nx) {
      var doneNew = stageNew(nx).filter(function (id) { return hasAnyAnswer(p.answers[id]); }).length;
      if (doneNew === 0 && isStageComplete(nx)) doneNew = stageNew(nx).length;
      out.nextStage = nx;
      out.nextAnsweredNew = doneNew;
      out.nextRemainingNew = stageNew(nx).length - doneNew;
      // 다음 단계를 조금이라도 시작했으면(새 문항 답 있음) 이어하기
      var nx2 = nx;
      while (nx2 && isStageComplete(nx2)) { nx2 = nextStage(nx2); }
      if (nx2) {
        var dn = stageNew(nx2).filter(function (id) { return hasAnyAnswer(p.answers[id]); }).length;
        out.nextStage = nx2; out.nextAnsweredNew = dn; out.nextRemainingNew = stageNew(nx2).length - dn;
      } else { out.nextStage = null; out.nextAnsweredNew = 0; out.nextRemainingNew = 0; }
    }
    return out;
  }

  /* ---------- 비교 ---------- */
  function scoreOnCommon(session, commonIds) {
    var sum = 0, n = 0;
    commonIds.forEach(function (id) {
      var a = session.answers ? session.answers[id] : null;
      if (isScored(a)) { sum += a.value; n++; }
    });
    if (!n) return { status: 'hold', value: null, answered: 0 };
    var ok = n >= Math.ceil(commonIds.length * 0.6);
    return { status: ok ? 'ok' : 'hold', value: ok ? Math.round(sum / (5 * n) * 100) : null, answered: n, total: commonIds.length };
  }
  function compareSessions(A, B) {
    if (!A || !B) return null;
    var minStage = Math.min(Number(A.stage), Number(B.stage));
    var common = stageItems(minStage);
    var sameStage = Number(A.stage) === Number(B.stage);
    var res = { sameStage: sameStage, commonCount: common.length, A: A, B: B, changed: [], same: 0, toUnsure: [], toAnswered: [], newCount: 0 };

    var sa, sb;
    if (sameStage) {
      sa = scoreObject(A.stage, A.answers);
      sb = scoreObject(B.stage, B.answers);
    } else {
      sa = scoreOnCommon(A, common);
      sb = scoreOnCommon(B, common);
      var fa = scoreObject(A.stage, A.answers), fb = scoreObject(B.stage, B.answers);
      res.fullA = fa; res.fullB = fb;
    }
    res.scoreA = sa; res.scoreB = sb;
    var d = (sa.status === 'ok' && sb.status === 'ok') ? (sb.value - sa.value) : null;
    res.delta = d;

    common.forEach(function (id) {
      var a = A.answers ? A.answers[id] : null;
      var b = B.answers ? B.answers[id] : null;
      var av = isScored(a) ? a.value : null;
      var bv = isScored(b) ? b.value : null;
      if (av !== null && bv !== null) {
        if (av === bv) { res.same++; return; }
        res.changed.push({ id: id, from: chosenOptionLabel(id, a) || answerLabel(id, a), to: chosenOptionLabel(id, b) || answerLabel(id, b), delta: bv - av });
      } else if (av === null && bv !== null) {
        res.toAnswered.push(id);
      } else if (av !== null && bv === null) {
        res.toUnsure.push(id);
      }
    });
    res.changed.sort(function (x, y) { return Math.abs(y.delta) - Math.abs(x.delta); });
    if (Number(B.stage) > Number(A.stage)) res.newCount = stageItems(B.stage).length - common.length;
    return res;
  }

  /* ---------- HTML 조각 ---------- */
  function chip(txt, cls) { return '<span class="chip' + (cls ? ' ' + cls : '') + '">' + esc(txt) + '</span>'; }
  function gsIdLabel(id) { var q = item(id); return '신체감각 ' + ((q && q.no) || id) + '번'; }
  function normalRefHtml(ids) {
    if (!ids || !ids.length) return '';
    return ids.map(function (nid) {
      var n = NORMBYID[nid];
      if (!n) return '<span class="chip">' + esc(nid) + '</span>';
      return '<b>' + esc(n.title) + '</b>' + (n.core_summary ? ' — ' + esc(n.core_summary) : '');
    }).join(' · ');
  }
  function safetyBox(notice, hidden) {
    return '<div class="fq-safety"' + (hidden ? ' hidden' : '') + '>⚠ ' + esc(notice || F.safety_notice || '') + '</div>';
  }

  /* ---------- 홈(사다리) ---------- */
  function stageCardState(stage) {
    if (!isUnlocked(stage)) return 'locked';
    if (isStageComplete(stage)) return 'done';
    var dn = stageNew(stage).filter(function (id) { return hasAnyAnswer(progress.answers[id]); }).length;
    return dn > 0 ? 'progress' : 'idle';
  }
  function scoreLineForStage(stage) {
    var sess = latestSession(stage);
    if (sess && sess.score) return scoreText(sess.score);
    var sc = computeStageScore(stage, progress.answers);
    return scoreText(sc);
  }
  function lockInfoHtml(stage) {
    var inf = info(stage);
    var prev = inf.prev;
    var prevDone = prev ? answeredCount(prev, progress.answers) : 0;
    var prevTotal = prev ? stageItems(prev).length : 0;
    var txt = stage + '개는 ' + prev + '개를 먼저 마치면 열려요.';
    if (prev && prevDone < prevTotal && prevDone > 0) txt += ' 지금은 ' + prevDone + ' / ' + prevTotal + ' 진행 중이에요.';
    else if (prev) txt += ' ' + prev + '개를 먼저 해 주세요.';
    return '<div class="feel-notice" role="status"><b>' + esc(txt) + '</b>' +
      (prev && prevDone > 0 && prevDone < prevTotal ? ' <button type="button" class="btn small primary" data-feel="stage-resume" data-stage="' + prev + '">' + prev + '개 이어하기</button>' : '') +
      (prev && prevDone === 0 ? ' <button type="button" class="btn small primary" data-feel="stage-start" data-stage="' + prev + '">' + prev + '개 시작</button>' : '') +
      '</div>';
  }
  function stageCardHtml(stage) {
    var inf = info(stage);
    var st = stageCardState(stage);
    var title = '<div class="fs-title"><b>' + esc(inf.label) + '</b> <span class="fs-sub">' + esc(inf.sub) + '</span></div>';
    var body = '', btns = '';
    if (st === 'locked') {
      body = '<div class="fs-lead">🔒 ' + esc(inf.locked_msg) + '</div>';
      if (ui.noticeStage === stage && ui.notice) body += lockInfoHtml(stage);
      btns = '<button type="button" class="btn small" data-feel="locked-info" data-stage="' + stage + '">열기</button>';
      return '<div class="feel-stage is-locked" data-stage="' + stage + '" data-state="locked">' + title + body + '<div class="row fs-btns">' + btns + '</div></div>';
    }
    if (st === 'done') {
      var sess = latestSession(stage);
      var sc = sess && sess.score ? sess.score : computeStageScore(stage, progress.answers);
      var subTxt = '';
      if (sess && sess.score && sess.score.subs) {
        var subs = STAGES.filter(function (s) { return s < stage && sess.score.subs[String(s)]; }).map(function (s) {
          return s + '개 기준 ' + scoreText(sess.score.subs[String(s)]);
        });
        if (subs.length) subTxt = '<span class="tiny"> · ' + esc(subs.join(' · ')) + '</span>';
      }
      body = '<div class="fs-lead">' + stage + ' / ' + stage + ' 완료 · ' + esc('내가 느낀 걸음 점수 ' + scoreText(sc)) + subTxt + '</div>' +
        (sess ? '<div class="tiny">' + esc(fmtDateShort(sess.date)) + (sess.score && sess.score.answered < sess.score.total ? ' · 응답 ' + sess.score.answered + '/' + sess.score.total : '') + '</div>' : '');
      btns = '<button type="button" class="btn small primary" data-feel="stage-review" data-stage="' + stage + '">다시 보기</button>' +
        '<button type="button" class="btn small" data-feel="stage-redo" data-stage="' + stage + '">다시 하기</button>';
      return '<div class="feel-stage is-done" data-stage="' + stage + '" data-state="done">' + title + body + '<div class="row fs-btns">' + btns + '</div></div>';
    }
    if (st === 'progress') {
      var doneAny = answeredCount(stage, progress.answers);
      var total = stageItems(stage).length;
      var remaining = total - doneAny;
      var lead = doneAny + ' / ' + total + (prevStage(stage) ? ' (' + prevStage(stage) + '개 완료 포함)' : '') + ' · 남은 ' + remaining + '개 · ' + remainMinutes(remaining);
      body = '<div class="fs-lead">' + esc(lead) + '</div><div class="fs-bar"><i style="width:' + Math.round(doneAny / total * 100) + '%"></i></div>';
      btns = '<button type="button" class="btn small primary" data-feel="stage-resume" data-stage="' + stage + '">이어하기</button>';
      return '<div class="feel-stage is-progress" data-stage="' + stage + '" data-state="progress">' + title + body + '<div class="row fs-btns">' + btns + '</div></div>';
    }
    // idle
    var nc = stageNew(stage).length;
    var idleLead = (prevStage(stage) ? prevStage(stage) + '개 완료 · ' : '') + '남은 ' + nc + '개 · ' + (inf.newTime || inf.time);
    body = '<div class="fs-lead">' + esc(idleLead) + '</div>';
    btns = '<button type="button" class="btn small primary" data-feel="stage-start" data-stage="' + stage + '">' + stage + '개 시작</button>';
    return '<div class="feel-stage is-idle" data-stage="' + stage + '" data-state="idle">' + title + body + '<div class="row fs-btns">' + btns + '</div></div>';
  }
  function compareTeaserHtml() {
    var list = sessions || [];
    if (list.length >= 2) {
      var A = list[1], B = list[0];
      var cmp = compareSessions(A, B);
      var scoreTxt;
      if (cmp.sameStage) {
        scoreTxt = B.stage + '개 기준 ' + scoreText(cmp.scoreA) + ' → ' + scoreText(cmp.scoreB) +
          (cmp.delta !== null ? ' (' + (cmp.delta > 0 ? '+' : '') + cmp.delta + ')' : '');
      } else {
        scoreTxt = A.stage + '개 기준 ' + scoreText(cmp.fullA) + '에서 ' + B.stage + '개 기준 ' + scoreText(cmp.fullB) +
          ' — 공통 ' + cmp.commonCount + '문항만 보면 ' + scoreText(cmp.scoreA) + ' → ' + scoreText(cmp.scoreB) +
          (cmp.delta !== null ? ' (' + (cmp.delta > 0 ? '+' : '') + cmp.delta + ')' : '');
      }
      return '<div class="feel-cmp-teaser"><b>지난 검사 비교</b> <span>' + esc(scoreTxt) + '</span> <span class="tiny">바뀐 항목 ' + cmp.changed.length + ' · 그대로 ' + cmp.same + '</span>' +
        '<button type="button" class="btn small" data-feel="compare">자세히 비교</button></div>';
    }
    if (list.length === 1) {
      return '<div class="feel-cmp-teaser"><b>지난 검사 비교</b> <span class="tiny">검사 기록 1개 · 같은 단계를 한 번 더 하거나 다음 단계로 이어 하면 비교할 수 있어요.</span>' +
        '<button type="button" class="btn small" data-feel="compare">기록 보기</button></div>';
    }
    return '<div class="feel-cmp-teaser"><b>지난 검사 비교</b> <span class="tiny">아직 검사 기록이 없어요. 검사를 마치면 기록이 ' + (collectOn() ? '이 기기와 알고걷자 연구소에 남고' : '이 기기에 남고') + ', 다시 하면 점수 변화를 비교해 드려요.</span></div>';
  }
  function renderHome() {
    var root = $('#feel-home'); if (!root) return;
    var h = '<div class="card feel-intro">' +
      '<h2>🖐 내가 느낀 걸음 검사</h2>' +
      '<p class="feel-lead">걸어 보고, 걸음이 어떻게 느껴지는지 표시해 주세요.</p>' +
      '<p class="tiny">질문이 한 화면에 하나씩 나오고, 위쪽 막대에 몇 개째인지와 남은 개수가 나와요.</p>' +
      '<p class="tiny">영상 없이도 할 수 있어요. 영상 분석을 해 두면 영상에서 본 것과 짝지어 물어봐요. ' + esc(storageNote()) + '</p>' +
      '<p class="tiny">내가 느낀 걸음 점수는 <b>높을수록 걸을 때 몸이 수월하게 느껴진다</b>는 뜻이에요 · 보행의 좋고 나쁨을 매기는 점수가 아니고, <b>영상 보행 점수와 합산하지 않아요</b>.</p>' +
      '</div>';
    if (ui.notice && ui.stage && ui.noticeStage) { /* 잠긴 칸 안내는 카드 안에 표시 */ }
    h += '<div id="feel-ladder">' + STAGES.map(stageCardHtml).join('') + '</div>';
    h += '<div class="card feel-cmp-wrap" id="feel-cmp-wrap">' + compareTeaserHtml() + '</div>';
    root.innerHTML = h;
  }

  /* ---------- 문항(퀴즈) ---------- */
  function currentItemId() {
    var ids = stageItems(ui.stage);
    return ids[ui.index] || null;
  }
  function firstUnansweredIndex(stage, fromIndex) {
    var ids = stageItems(stage);
    var start = fromIndex || 0;
    for (var i = start; i < ids.length; i++) { if (!hasAnyAnswer(progress.answers[ids[i]])) return i; }
    for (var j = 0; j < start; j++) { if (!hasAnyAnswer(progress.answers[ids[j]])) return j; }
    return -1;
  }
  function openStage(stage, opts) {
    stage = Number(stage); opts = opts || {};
    if (!isUnlocked(stage)) {
      ui.noticeStage = stage; ui.notice = 'locked'; ui.view = 'home';
      renderHome(); showView('home');
      return false;
    }
    ui.stage = stage; ui.notice = ''; ui.noticeStage = null;
    progress.currentStage = stage;
    ui.view = 'quiz'; ui.moreOpen = false; ui.degreeOpen = false;
    var ids = stageItems(stage);
    if (opts.index !== undefined && opts.index !== null) ui.index = Math.max(0, Math.min(ids.length - 1, Number(opts.index)));
    else if (opts.redo) ui.index = 0;
    else {
      var fi = firstUnansweredIndex(stage, 0);
      if (fi < 0) {
        // 모든 문항에 답이 있음 → 최근 세션 결과 보기
        var sess = latestSession(stage);
        if (sess) { showResult(sess.id); return true; }
        ui.index = 0;
      } else ui.index = fi;
    }
    progress.lastItem = { stage: stage, index: ui.index };
    saveProgress();
    renderQuiz(); showView('quiz');
    try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch (e) {}
    return true;
  }
  function openItem(stage, index) {
    stage = Number(stage);
    if (!isUnlocked(stage)) return false;
    ui.stage = stage; ui.index = Number(index) || 0; ui.view = 'quiz';
    progress.lastItem = { stage: stage, index: ui.index }; saveProgress();
    renderQuiz(); showView('quiz');
    try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch (e) {}
    return true;
  }
  function showHome() { ui.view = 'home'; ui.notice = ''; ui.noticeStage = null; renderHome(); showView('home'); }
  function showView(name) {
    ['home', 'quiz', 'result', 'compare'].forEach(function (v) {
      var el = document.getElementById('feel-' + v);
      if (el) el.hidden = v !== name;
    });
    // 이전 신체감각 기록(호환) 카드는 첫 화면에서만 보인다 — 검사·결과 화면을 방해하지 않게
    var gsCard = document.getElementById('gs-card');
    if (gsCard) gsCard.hidden = name !== 'home';
  }

  function progressText(stage) {
    var inf = info(stage);
    var doneAny = answeredCount(stage, progress.answers);
    var total = stageItems(stage).length;
    var remaining = total - doneAny;
    var prev = prevStage(stage);
    var timeTxt = (remaining === stageNew(stage).length && inf.newTime) ? inf.newTime : remainMinutes(remaining);
    return doneAny + ' / ' + total + (prev ? ' (' + prev + '개 완료 포함)' : '') + ' · 남은 ' + remaining + '개 · ' + timeTxt;
  }
  function quizHeaderHtml() {
    var stage = ui.stage, inf = info(stage);
    var doneAny = answeredCount(stage, progress.answers);
    var total = stageItems(stage).length;
    var sub = '';
    var pv = prevStage(stage);
    if (pv && isStageComplete(pv)) {
      var scP = computeStageScore(pv, progress.answers);
      sub = '<div class="tiny fq-subscore">' + pv + '개 기준 ' + scoreText(scP) + ' 유지 — ' + stage + '개를 마치면 ' + stage + '개 기준 점수가 나와요.</div>';
    }
    return '<div class="card feel-quiz-top">' +
      '<div class="fq-line"><b>' + stage + '개 검사</b> <span id="feel-progress-text" class="fq-prog">' + esc(progressText(stage)) + '</span></div>' +
      '<div class="fq-bar"><i id="feel-progress-bar" style="width:' + Math.round(doneAny / total * 100) + '%"></i></div>' +
      sub +
      '<div class="row"><button type="button" class="btn small" data-feel="home">나중에 하기 (누를 때마다 자동 저장돼요)</button></div>' +
      '</div>';
  }
  function videoBlockHtml(q, a, vinfo) {
    if (!vinfo.has) {
      return '<div class="fq-novideo" id="feel-novideo"><b>영상으로는 못 봤어요</b> <span class="tiny">' + esc(vinfo.reason) + '</span></div>';
    }
    var ag = a && a.agree;
    return '<div class="fq-video" id="feel-video-block">' +
      '<div class="tiny fq-step">영상에서 본 것</div>' +
      '<div class="fq-video-say" id="feel-video-say">영상에서는 ' + esc(vinfo.sentence) + '</div>' +
      '<div class="tiny fq-video-src">' + esc(vinfo.source) + '</div>' +
      '<div class="fq-agree" role="group" aria-label="영상에서 본 것에 대한 답">' +
      ['same', 'unsure', 'no'].map(function (k) {
        return '<button type="button" class="fq-agree-btn' + (ag === k ? ' on' : '') + '" data-feel-agree="' + k + '" aria-pressed="' + (ag === k ? 'true' : 'false') + '">' + esc(AGREE_LABEL[k]) + '</button>';
      }).join('') + '</div>' +
      '</div>';
  }
  function optionsHtml(q, a) {
    var selKey = a && !a.unsure ? a.choice : null;
    var html = (q.options || []).map(function (o) {
      return '<button type="button" class="fq-opt' + (selKey === o.key ? ' on' : '') + '" data-feel-choice="' + esc(o.key) + '" aria-pressed="' + (selKey === o.key ? 'true' : 'false') + '">' + esc(o.label) + '</button>';
    }).join('');
    html += '<button type="button" class="fq-opt unsure' + (a && a.unsure ? ' on' : '') + '" data-feel-choice="__unsure" aria-pressed="' + (a && a.unsure ? 'true' : 'false') + '">잘 모르겠어요</button>';
    return html;
  }
  function moreHtml(q, a) {
    if (q.more_options && q.more_options.length) {
      var selKey = a && !a.unsure ? a.choice : null;
      return '<details class="fq-more" id="feel-more"' + (ui.moreOpen ? ' open' : '') + '><summary>' + esc(q.more_title || '더 자세히') + '</summary>' +
        '<div class="fq-more-btns">' + q.more_options.map(function (o) {
          return '<button type="button" class="fq-opt small' + (selKey === o.key ? ' on' : '') + '" data-feel-choice="' + esc(o.key) + '" aria-pressed="' + (selKey === o.key ? 'true' : 'false') + '">' + esc(o.label) + '</button>';
        }).join('') + '</div></details>';
    }
    if (q.degree && q.degree.length) {
      var selKey2 = a && !a.unsure ? a.choice : null;
      return '<details class="fq-more" id="feel-degree"' + (ui.degreeOpen ? ' open' : '') + '><summary>더 자세히 — 정도까지 고르기</summary>' +
        '<div class="fq-more-btns">' + q.degree.map(function (o) {
          return '<button type="button" class="fq-opt small deg' + (selKey2 === o.key ? ' on' : '') + '" data-feel-choice="' + esc(o.key) + '" aria-pressed="' + (selKey2 === o.key ? 'true' : 'false') + '">' + esc(o.label) + '</button>';
        }).join('') + '</div></details>';
    }
    return '';
  }
  function sideHtml(q, a) {
    if (!q.side_question) return '';
    var sel = (a && a.side) || 'both';
    return '<div class="fq-side" role="group" aria-label="좌우"><span class="tiny fq-side-lbl">어느 쪽이 더 그런 느낌이세요?</span>' +
      ['left', 'right', 'both'].map(function (k) {
        return '<button type="button" class="fq-side-btn' + (sel === k ? ' on' : '') + '" data-feel-side="' + k + '" aria-pressed="' + (sel === k ? 'true' : 'false') + '">' + esc(SIDE_LABEL[k]) + '</button>';
      }).join('') + '</div>';
  }
  function prevFoldHtml() {
    var stage = ui.stage;
    var ids = stageItems(stage);
    var rows = [];
    ids.forEach(function (id, i) {
      if (i === ui.index) return;
      var a = progress.answers[id];
      if (!hasAnyAnswer(a)) return;
      rows.push('<button type="button" class="fq-prev-row" data-feel-jump="' + i + '"><span>' + (i + 1) + '. ' + esc(gsIdLabel(id) + ' ' + (item(id) || {}).text) + '</span> <b>' + esc(answerLabel(id, a)) + '</b></button>');
    });
    if (!rows.length) return '';
    return '<details class="fq-prev"><summary>이미 하신 ' + rows.length + '개 보기·고치기</summary><div class="fq-prev-list">' + rows.join('') + '</div></details>';
  }
  function renderQuiz() {
    var root = $('#feel-quiz'); if (!root) return;
    var id = currentItemId();
    if (!id) { showHome(); return; }
    var q = item(id);
    var a = getAnswer(id);
    var vinfo = videoInfo(q);
    var ids = stageItems(ui.stage);
    var isLast = ui.index === ids.length - 1;
    var answered = hasAnyAnswer(a);
    var h = quizHeaderHtml() +
      '<div class="card feel-qcard" id="feel-qcard" data-item="' + esc(id) + '" data-stage="' + ui.stage + '" data-index="' + ui.index + '">' +
      '<div class="fq-meta">' + chip(q.category_name) + chip(q.area) + '</div>' +
      videoBlockHtml(q, a, vinfo) +
      '<div class="fq-question"><div class="tiny fq-step">질문 ' + (ui.index + 1) + '</div><p>' + esc(q.question) + '</p></div>' +
      '<div class="fq-options" role="group" aria-label="보기">' + optionsHtml(q, a) + '</div>' +
      '<div class="fq-memo-wrap"><label class="tiny" for="feel-memo">내 말로 적기 (한 줄 · 최대 60자)</label>' +
      '<input type="text" id="feel-memo" class="fq-memo" maxlength="60" placeholder="예: 오른쪽 앞꿈치에 힘 주니 가벼워졌어요" value="' + esc((a && a.memo) || '') + '"></div>' +
      moreHtml(q, a) +
      (q.safety ? '<div class="fq-safety"' + (answered ? '' : ' hidden') + '>⚠ ' + esc(q.safety_notice || F.safety_notice || '') + '</div>' : '') +
      sideHtml(q, a) +
      '<div class="fq-nav">' +
      '<button type="button" class="btn small" data-feel="prev"' + (ui.index === 0 ? ' disabled' : '') + '>← 이전</button>' +
      '<button type="button" class="btn primary" data-feel="next" id="feel-next-btn">' + (isLast ? '검사 마치기 →' : '다음 →') + '</button>' +
      '</div>' +
      prevFoldHtml() +
      '</div>';
    root.innerHTML = h;
  }
  // 응답을 바꿀 때 화면 전체를 다시 그리지 않고 표시만 갱신(접힘 상태·입력 포커스 유지)
  function refreshAnswerUI() {
    var id = currentItemId(); if (!id) return;
    var q = item(id); var a = getAnswer(id);
    var selKey = a && !a.unsure ? a.choice : null;
    $$('#feel-qcard [data-feel-choice]').forEach(function (b) {
      var on = b.dataset.feelChoice === '__unsure' ? !!(a && a.unsure) : (selKey === b.dataset.feelChoice);
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('#feel-qcard [data-feel-agree]').forEach(function (b) {
      var on = !!(a && a.agree === b.dataset.feelAgree);
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('#feel-qcard [data-feel-side]').forEach(function (b) {
      var cur = (a && a.side) || 'both';
      var on = cur === b.dataset.feelSide;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var sb = $('#feel-qcard .fq-safety');
    if (sb && q.safety) sb.hidden = !hasAnyAnswer(a);
    var pt = $('#feel-progress-text'); if (pt) pt.textContent = progressText(ui.stage);
    var pb = $('#feel-progress-bar');
    if (pb) { var doneAny = answeredCount(ui.stage, progress.answers); var total = stageItems(ui.stage).length; pb.style.width = Math.round(doneAny / total * 100) + '%'; }
  }
  function chooseOption(key) {
    var id = currentItemId(); if (!id) return;
    var q = item(id);
    if (key === '__unsure') { addAnswer(id, { choice: null, value: null, label: '잘 모르겠어요', unsure: true }); }
    else {
      var o = optionByKey(q, key); if (!o) return;
      addAnswer(id, { choice: o.key, value: o.value, label: o.label, unsure: false });
    }
    refreshAnswerUI();
    app.onChange();
  }
  function setAgree(v) {
    var id = currentItemId(); if (!id) return;
    var a = getAnswer(id);
    addAnswer(id, { agree: (a && a.agree === v) ? null : v });
    refreshAnswerUI();
  }
  function setSide(v) {
    var id = currentItemId(); if (!id) return;
    addAnswer(id, { side: v });
    refreshAnswerUI();
  }
  function gotoNext() {
    var ids = stageItems(ui.stage);
    if (ui.index < ids.length - 1) {
      ui.index++;
      ui.moreOpen = false; ui.degreeOpen = false;
      progress.lastItem = { stage: ui.stage, index: ui.index }; saveProgress();
      renderQuiz(); window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    // 마지막 문항: 빈 문항이 있으면 그곳으로
    var missing = stageItems(ui.stage).filter(function (id) { return !hasAnyAnswer(progress.answers[id]); });
    if (missing.length) {
      var fi = stageItems(ui.stage).indexOf(missing[0]);
      ui.index = fi; ui.moreOpen = false; ui.degreeOpen = false;
      renderQuiz();
      if (app.toast) app.toast('아직 답하지 않은 문항이 ' + missing.length + '개 있어요 — 그 문항으로 이동했어요');
      return;
    }
    finishStage();
  }
  function gotoPrev() {
    if (ui.index <= 0) return;
    ui.index--; ui.moreOpen = false; ui.degreeOpen = false;
    progress.lastItem = { stage: ui.stage, index: ui.index }; saveProgress();
    renderQuiz(); window.scrollTo({ top: 0, behavior: 'auto' });
  }
  function finishStage() {
    var stage = ui.stage;
    if (!isStageComplete(stage)) {
      var fi = firstUnansweredIndex(stage, 0);
      if (fi >= 0) { ui.index = fi; renderQuiz(); }
      return null;
    }
    var sess = createSession(stage, progress.answers);
    sessions = loadSessions(); // 방금 저장 확인
    if (!findSession(sess.id)) { sessions.unshift(sess); saveSessions(); }
    ui.sessionId = sess.id; ui.view = 'result';
    renderHome(); renderResult(); showView('result');
    window.scrollTo({ top: 0, behavior: 'auto' });
    app.onChange();
    return sess;
  }

  /* ---------- 결과 / 풀이 ---------- */
  function areaStats(stage, answers) {
    var stats = {};
    (F.areas_order || []).forEach(function (ar) { stats[ar] = { area: ar, values: [], unsure: 0, total: 0 }; });
    stageItems(stage).forEach(function (id) {
      var q = item(id); if (!q) return;
      var st = stats[q.area]; if (!st) return;
      st.total++;
      var a = answers[id];
      if (isScored(a)) st.values.push(a.value);
      else if (a && a.unsure) st.unsure++;
    });
    return (F.areas_order || []).map(function (ar) {
      var st = stats[ar];
      st.scored = st.values.length;
      st.score = st.scored ? Math.round(sumArr(st.values) / (5 * st.scored) * 100) : null;
      st.unsureRate = st.total ? st.unsure / st.total : 0;
      return st;
    });
  }
  function areaBarsHtml(stage, answers) {
    var stats = areaStats(stage, answers).filter(function (st) { return st.scored >= 3; });
    if (!stats.length) return '<p class="tiny">부위별 점수는 응답 3개 이상인 부위부터 보여 드려요. 50개 이상에서 참고로 함께 보여 줍니다.</p>';
    var sorted = stats.slice().sort(function (a, b) { return a.score - b.score; });
    var most = sorted.slice(0, 3).filter(function (st) { return st.score < 100; });
    var mostTxt = most.length ? most.map(function (s) { return s.area + ' ' + s.score + '점'; }).join(' · ') : '두드러진 부위 없음';
    var unsureArr = stats.slice().sort(function (a, b) { return b.unsureRate - a.unsureRate; }).filter(function (s) { return s.unsure >= 1; });
    var unsureTxt = unsureArr.length ? unsureArr[0].area + ' (' + Math.round(unsureArr[0].unsureRate * 100) + '% 잘 모르겠어요)' : '없음';
    var bars = stats.map(function (s) {
      var color = s.score >= 80 ? '#15803d' : (s.score >= 60 ? '#0e8a63' : (s.score >= 40 ? '#b45309' : '#b91c1c'));
      return '<div class="domain feel-area"><div class="dhead"><span>' + esc(s.area) + '</span><span>' + s.score + '점 <small>(' + s.scored + '문항 응답)</small></span></div>' +
        '<div class="track"><div class="fill" style="width:' + s.score + '%;background:' + color + '"></div></div></div>';
    }).join('');
    return '<p class="tiny"><b>가장 크게 느낀 부위:</b> ' + esc(mostTxt) + ' · <b>모르겠어요가 많았던 부위:</b> ' + esc(unsureTxt) + '</p>' + bars +
      '<p class="tiny">부위 점수는 0~100 (높을수록 그 부위가 수월하게 느껴짐) · 참고용이에요.</p>';
  }
  function gapHtml(stage, answers) {
    var cnt = { same: 0, unsure: 0, no: 0 }, total = 0;
    stageItems(stage).forEach(function (id) {
      var a = answers[id];
      if (a && a.agree && cnt[a.agree] !== undefined) { cnt[a.agree]++; total++; }
    });
    if (!total) return '<p class="tiny">영상에서 본 것에 대한 동의 답이 없어요. (영상 분석을 안 했다면 이 칸은 비어 있어요)</p>';
    return '<div class="feel-gap-line">영상과 같은 느낌 <b>' + cnt.same + '</b> · 반대 <b>' + cnt.no + '</b> · 잘 모르겠다 <b>' + cnt.unsure + '</b></div>' +
      '<p class="tiny">영상에서 본 것에 대한 동의 줄 답을 센 것입니다 — 점수에 넣지 않고 참고로만 보여 드려요.</p>';
  }
  function answerRowsHtml(session) {
    var stage = session.stage, answers = session.answers;
    return stageItems(stage).map(function (id, i) {
      var q = item(id); if (!q) return '';
      var a = answers[id];
      var vinfo = videoInfo(q);
      var parts = [];
      if (hasAnyAnswer(a)) {
        parts.push('내 답: <b>' + esc(answerLabel(id, a)) + '</b>');
        if (q.degree && a && a.choice && q.degree.some(function (d) { return d.key === a.choice; })) {
          // 정도 답은 라벨 자체가 답
        }
        if (a && a.memo && String(a.memo).trim()) parts.push('내 말로: “' + esc(a.memo) + '”');
        if (a && a.side && q.side_question) parts.push('좌우: ' + esc(SIDE_LABEL[a.side] || a.side));
        if (a && a.agree) parts.push('영상 동의: ' + esc(AGREE_LABEL[a.agree] || a.agree));
      } else {
        parts.push('내 답: <span class="tiny">답 없음</span>');
      }
      var refLine;
      if (q.safety) {
        refLine = '⚠ ' + esc(q.safety_notice || F.safety_notice || '') + ' <span class="tiny">— 통증·이상감각은 보행 원리가 아니라 안전 안내로 대신합니다.</span>';
      } else if (q.normal_refs && q.normal_refs.length) {
        refLine = '짝 보행 원리: ' + normalRefHtml(q.normal_refs);
      } else {
        refLine = '짝 보행 원리: 연결 없음';
      }
      return '<div class="feel-ans-row" data-gs="' + esc(id) + '">' +
        '<div class="far-head"><b>' + (i + 1) + '. ' + esc(gsIdLabel(id)) + '</b> ' + chip(q.category_name) + ' <span class="tiny">' + esc(q.area) + '</span></div>' +
        '<div class="tiny far-text">원문: ' + esc(q.text) + '</div>' +
        '<div class="far-mine">' + parts.join(' <span class="tiny">·</span> ') + '</div>' +
        (vinfo.has ? '<div class="tiny">영상에서 본 것: ' + esc(vinfo.sentence) + '</div>' : '') +
        '<div class="tiny far-ref">' + refLine + '</div>' +
        '</div>';
    }).join('');
  }
  function hypothesesHtml(session) {
    var rows = stageItems(session.stage).map(function (id) {
      var q = item(id); if (!q || !q.hypothesis) return '';
      return '<li><b>' + esc(gsIdLabel(id)) + '</b> ' + esc(q.hypothesis) + '</li>';
    }).join('');
    if (!rows) return '';
    return '<details class="card feel-hypo" id="feel-hypo"><summary>원인 가설 — 참고 가설(진단 아님) 보기</summary>' +
      '<p class="tiny">감각과 분리해 둔 치료자 해석 가설이에요. 검사를 마친 뒤에만 보여 줍니다 — 진단이 아닙니다.</p><ul class="feel-hypo-list">' + rows + '</ul></details>';
  }
  function nextStageHtml(session) {
    var stage = Number(session.stage);
    var sc = session.score || scoreObject(stage, session.answers);
    var nx = nextStage(stage);
    var h = '<div class="card feel-next" id="feel-next">';
    if (stage === 20) {
      h += '<div class="feel-next-title">20개를 다 하셨어요.</div>' +
        '<p>내가 느낀 걸음 점수 <b>' + esc(scoreText(sc)) + '</b>' + (sc.status === 'ok' ? ' (' + sc.total + '문항 중 ' + sc.answered + '개 응답)' : ' — ' + esc(holdText(sc))) + ' — 높을수록 걸을 때 몸이 수월하게 느껴진다는 뜻이에요.</p>' +
        '<p class="tiny">더 구체적으로 알고 싶으면 <b>50개로 이어서</b> 해 보세요. 이미 하신 20개는 다시 묻지 않아요 — 남은 30개만 하면 돼요(약 7~9분).</p>';
    } else if (stage === 50) {
      var sub20 = sc.subs ? sc.subs['20'] : null;
      h += '<div class="feel-next-title">50개를 다 하셨어요.</div>' +
        '<p>50개 기준 <b>' + esc(scoreText(sc)) + '</b>' + (sub20 ? ' · 20개 기준 <b>' + esc(scoreText(sub20)) + '</b>' : '') + '</p>' +
        '<p class="tiny">70개는 남은 20개만 더 하면 돼요(약 5~6분). 100개는 남은 50개(약 13~16분)예요.</p>';
    } else if (stage === 70) {
      h += '<div class="feel-next-title">70개를 다 하셨어요.</div>' +
        '<p>70개 기준 <b>' + esc(scoreText(sc)) + '</b></p>' +
        '<p class="tiny">100개는 남은 30개만 더 하면 돼요(약 8~10분). 100개를 마치면 신체감각 100선 전체를 한 번씩 다 본 거예요.</p>';
    } else {
      h += '<div class="feel-next-title">100개를 다 하셨어요.</div>' +
        '<p>100개 기준 <b>' + esc(scoreText(sc)) + '</b> — 신체감각 100선 전체를 한 번씩 다 보셨어요.</p>';
    }
    h += '<div class="row feel-next-btns">';
    if (nx) h += '<button type="button" class="btn primary" data-feel="stage-continue" data-stage="' + nx + '">' + nx + '개로 이어하기</button>';
    h += '<button type="button" class="btn" data-feel="home">' + (nx ? '오늘은 여기까지' : '③ 첫 화면으로') + '</button>';
    h += '<button type="button" class="btn small" data-feel="compare">지난 검사 비교</button>';
    h += '<button type="button" class="btn small" data-feel="stage-redo" data-stage="' + stage + '">이 검사 다시 하기</button>';
    h += '</div></div>';
    return h;
  }
  function holdText(sc) { return '점수 보류 — 더 답해 주세요 (' + sc.answered + '/' + sc.total + ')'; }
  function showResult(sessionId) {
    var s = findSession(sessionId);
    if (!s) { showHome(); return; }
    ui.sessionId = sessionId; ui.view = 'result';
    renderResult(); showView('result'); window.scrollTo({ top: 0, behavior: 'auto' });
  }
  function renderResult() {
    var root = $('#feel-result'); if (!root) return;
    var s = findSession(ui.sessionId) || latestSession();
    if (!s) { root.innerHTML = '<div class="card"><p class="tiny">결과가 없습니다.</p></div>'; return; }
    var sc = s.score || scoreObject(s.stage, s.answers);
    if (!sc.subs) sc.subs = computeSubs(s.stage, s.answers);
    var stage = Number(s.stage);
    var h = '<div class="card feel-result-card" id="feel-result-card" data-stage="' + stage + '" data-session="' + esc(s.id) + '">' +
      '<div class="tiny">' + stage + '개 검사 · ' + esc(fmtDate(s.date)) + '</div>' +
      (sc.status === 'ok'
        ? '<div class="score-big" id="feel-score-big">' + sc.value + '점</div>'
        : '<div class="score-big hold" id="feel-score-big">점수 보류</div><div class="hold-line" id="feel-hold-line">' + esc(holdText(sc)) + '</div>') +
      '<div class="score-sub"><b>내가 느낀 걸음 점수</b> · ' + stage + '개 기준 (' + sc.total + '문항 중 ' + sc.answered + '개 응답' +
      (sc.unsure ? ' · 잘 모르겠어요 ' + sc.unsure + '개' : '') + (sc.memoOnly ? ' · 내 말로 적기만 ' + sc.memoOnly + '개' : '') + ')</div>' +
      '<p class="tiny feel-dir-note">높을수록 걸을 때 몸이 수월하게 느껴진다는 뜻이에요 · 보행의 좋고 나쁨을 매기는 점수가 아니에요 · <b>영상 보행 점수와 합산하지 않아요</b>.</p>';
    // 이전 단계 점수
    var subHtml = STAGES.filter(function (st) { return st < stage && sc.subs[String(st)]; }).map(function (st) {
      return st + '개 기준 <b>' + esc(scoreText(sc.subs[String(st)])) + '</b>';
    }).join(' · ');
    if (subHtml) h += '<div class="feel-subs" id="feel-subs">' + subHtml + '</div>';
    // 좌우 보조 점수
    if (sc.side && sc.side.ok) {
      h += '<div class="feel-side-ref" id="feel-side-ref">왼쪽 ' + sc.side.left + ' · 오른쪽 ' + sc.side.right + ' <span class="tiny">(참고 · 좌우 응답 ' + sc.side.leftN + '·' + sc.side.rightN + '문항)</span></div>';
    }
    // 영상 점수 병기(합산 없음)
    var vs = latestVideoSummary();
    h += '<div class="feel-video-sep" id="feel-video-sep">' +
      (vs.has
        ? '영상으로 본 보행 점수 100: <b>' + (vs.status === '보류' ? '보류' : vs.converted + '점') + '</b> <span class="tiny">— 웹이 영상에서 본 것 (판단 ' + vs.judgeable + '/' + vs.totalItems + '항목)</span>'
        : '영상으로 본 보행 점수: <b>아직 없음</b> <span class="tiny">(영상 분석을 안 해도 느낌 검사는 할 수 있어요)</span>') +
      '<br><span class="tiny">※ 두 점수는 재는 대상이 달라 서로 더하거나 평균 내지 않습니다 — <b>합산하지 않아요</b>. 한 점수로 합치지 않아요.</span></div>' +
      '</div>';
    // 부위별 (50+)
    if (stage >= 50) {
      h += '<div class="card feel-areas" id="feel-areas"><h3>부위별 느낌</h3>' + areaBarsHtml(stage, s.answers) + '</div>';
    }
    // 영상-느낌 간격
    h += '<div class="card feel-gap" id="feel-gap"><h3>영상과 느낌의 간격</h3>' + gapHtml(stage, s.answers) + '</div>';
    // 문항별 내 답 + 짝 보행 원리
    h += '<div class="card feel-answers" id="feel-answers"><h3>문항별 내 답 · 짝 보행 원리</h3>' +
      '<p class="tiny">검사를 마친 뒤에만 보여 주는 풀이예요. 보행 원리는 정상 보행 패턴 100선(N)의 이름과 한 줄 뜻입니다.</p>' +
      answerRowsHtml(s) + '</div>';
    // 원인 가설
    h += hypothesesHtml(s);
    // 다음 단계
    h += nextStageHtml(s);
    root.innerHTML = h;
  }

  /* ---------- 비교 화면 ---------- */
  function sessionOptionLabel(s) {
    return fmtDateShort(s.date) + ' · ' + s.stage + '개 · ' + scoreText(s.score || scoreObject(s.stage, s.answers));
  }
  function renderCompare() {
    var root = $('#feel-compare'); if (!root) return;
    var list = sessions || [];
    if (!list.length) {
      root.innerHTML = '<div class="card"><h3>지난 검사 비교</h3><p class="tiny">아직 검사 기록이 없어요. 검사를 마치면 이 기기에 남아 비교할 수 있어요.</p>' +
        '<button type="button" class="btn small" data-feel="home">← 내가 느낀 걸음 첫 화면</button></div>';
      return;
    }
    var ids = list.map(function (s) { return s.id; });
    var idB = (ui.cmpB && ids.indexOf(ui.cmpB) >= 0) ? ui.cmpB : list[0].id;
    var idA = (ui.cmpA && ids.indexOf(ui.cmpA) >= 0) ? ui.cmpA : (list[1] ? list[1].id : list[0].id);
    var A = findSession(idA), B = findSession(idB);
    var opts = function (sel) {
      return list.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === sel ? ' selected' : '') + '>' + esc(sessionOptionLabel(s)) + '</option>'; }).join('');
    };
    var h = '<div class="card feel-cmp-card"><h3>지난 검사 비교</h3>' +
      '<p class="tiny">같은 기기의 기록끼리만 비교해요. 문항 집합이 다른 부분은 공통 문항만 비교합니다.</p>';
    if (list.length < 2) {
      h += '<p class="tiny">기록 ' + list.length + '개 — 비교할 기록이 2개 이상 있어야 점수 변화를 보여 드릴 수 있어요. 같은 단계를 한 번 더 하거나 다음 단계로 이어 하면 비교할 수 있어요.</p>' +
        '<div class="row"><button type="button" class="btn small" data-feel="home">← 내가 느낀 걸음 첫 화면</button></div></div>';
      root.innerHTML = h;
      return;
    }
    h += '<div class="row feel-cmp-sel"><label>이전 기록 A <select id="feel-cmp-a">' + opts(idA) + '</select></label>' +
      '<label>나중 기록 B <select id="feel-cmp-b">' + opts(idB) + '</select></label>' +
      '<button type="button" class="btn primary small" id="btn-feel-compare" data-feel="do-compare">비교하기</button></div>';
    var cmp = compareSessions(A, B);
    var scoreLine;
    if (cmp.sameStage) {
      scoreLine = B.stage + '개 기준 <b>' + scoreText(cmp.scoreA) + ' → ' + scoreText(cmp.scoreB) + '</b>' +
        (cmp.delta !== null ? ' <span class="' + (cmp.delta > 0 ? 'delta-up' : (cmp.delta < 0 ? 'delta-down' : 'delta-same')) + '">(' + (cmp.delta > 0 ? '+' : '') + cmp.delta + ')</span>' : '');
    } else {
      scoreLine = A.stage + '개 기준 ' + scoreText(cmp.fullA) + '에서 ' + B.stage + '개 기준 ' + scoreText(cmp.fullB) +
        ' — 공통 ' + cmp.commonCount + '문항만 보면 <b>' + scoreText(cmp.scoreA) + ' → ' + scoreText(cmp.scoreB) + '</b>' +
        (cmp.delta !== null ? ' <span class="' + (cmp.delta > 0 ? 'delta-up' : (cmp.delta < 0 ? 'delta-down' : 'delta-same')) + '">(' + (cmp.delta > 0 ? '+' : '') + cmp.delta + ')</span>' : '');
    }
    h += '<div class="feel-cmp-result" id="feel-cmp-result">' +
      '<div class="feel-cmp-score">' + scoreLine + '</div>' +
      '<div class="tiny">' + esc(fmtDate(A.date)) + ' (' + A.stage + '개) → ' + esc(fmtDate(B.date)) + ' (' + B.stage + '개)</div>';
    if (cmp.changed.length) {
      h += '<h4>바뀐 항목 (' + cmp.changed.length + ')</h4><ul class="feel-cmp-list">' + cmp.changed.slice(0, 30).map(function (c) {
        var q = item(c.id);
        return '<li><b>' + esc(gsIdLabel(c.id)) + '</b> ' + esc(q ? q.text : c.id) + ': ' + esc(c.from || '—') + ' → <b>' + esc(c.to || '—') + '</b> <span class="' + (c.delta > 0 ? 'delta-up' : 'delta-down') + '">(' + (c.delta > 0 ? '+' : '') + c.delta + ')</span></li>';
      }).join('') + '</ul>' + (cmp.changed.length > 30 ? '<p class="tiny">변화폭이 큰 30개만 보여 드려요.</p>' : '');
    } else {
      h += '<p class="tiny">값이 바뀐 문항이 없어요.</p>';
    }
    h += '<p><b>그대로인 항목:</b> ' + cmp.same + '문항 그대로</p>';
    var extra = [];
    if (cmp.newCount) extra.push('새 ' + cmp.newCount + '문항은 첫 기록');
    if (cmp.toAnswered.length) extra.push('모르겠음 → 응답 ' + cmp.toAnswered.length + '문항');
    if (cmp.toUnsure.length) extra.push('응답 → 모르겠음 ' + cmp.toUnsure.length + '문항');
    if (extra.length) h += '<p class="tiny">' + esc(extra.join(' · ')) + '</p>';
    h += '<p class="tiny feel-cmp-note">검사 당일 컨디션·수면·신발에 따라 달라질 수 있어요. 점수 변화는 진단이 아님.</p>' +
      '</div>' +
      '<div class="row"><button type="button" class="btn small" data-feel="home">← 내가 느낀 걸음 첫 화면</button>' +
      '<button type="button" class="btn small danger" data-feel="clear-all">기록 모두 지우기</button></div></div>';
    root.innerHTML = h;
  }
  function showCompare() {
    ui.view = 'compare'; ui.compareMsg = '';
    renderCompare(); showView('compare'); window.scrollTo({ top: 0, behavior: 'auto' });
  }
  function doCompare() {
    var a = $('#feel-cmp-a'), b = $('#feel-cmp-b');
    if (a) ui.cmpA = a.value; if (b) ui.cmpB = b.value;
    renderCompare();
  }

  function renderAll() { renderHome(); renderQuiz(); if (ui.view === 'result') renderResult(); if (ui.view === 'compare') renderCompare(); showView(ui.view); }

  /* ---------- 이벤트 ---------- */
  function bind() {
    var root = document.getElementById('tab-feel'); if (!root || root._feelBound) return;
    root._feelBound = true;
    root.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var ch = t.closest('[data-feel-choice]');
      if (ch && root.contains(ch)) { chooseOption(ch.dataset.feelChoice); return; }
      var ag = t.closest('[data-feel-agree]');
      if (ag && root.contains(ag)) { setAgree(ag.dataset.feelAgree); return; }
      var sd = t.closest('[data-feel-side]');
      if (sd && root.contains(sd)) { setSide(sd.dataset.feelSide); return; }
      var jp = t.closest('[data-feel-jump]');
      if (jp && root.contains(jp)) { ui.index = Number(jp.dataset.feelJump); ui.moreOpen = false; ui.degreeOpen = false; progress.lastItem = { stage: ui.stage, index: ui.index }; saveProgress(); renderQuiz(); window.scrollTo({ top: 0, behavior: 'auto' }); return; }
      var act = t.closest('[data-feel]');
      if (!act || !root.contains(act)) return;
      var a = act.dataset.feel;
      if (a === 'home') { showHome(); return; }
      if (a === 'prev') { gotoPrev(); return; }
      if (a === 'next') { gotoNext(); return; }
      if (a === 'compare') { showCompare(); return; }
      if (a === 'do-compare') { doCompare(); return; }
      if (a === 'clear-all') {
        if (app.confirm('내가 느낀 걸음 검사 기록을 모두 지울까요? (진행 중인 답과 지난 검사 기록이 지워집니다)')) clearAll();
        return;
      }
      if (a === 'locked-info') {
        var st = Number(act.dataset.stage);
        if (ui.noticeStage === st) { ui.noticeStage = null; ui.notice = ''; }
        else { ui.noticeStage = st; ui.notice = 'locked'; }
        renderHome(); showView('home'); return;
      }
      if (a === 'stage-start' || a === 'stage-resume' || a === 'stage-continue') { openStage(Number(act.dataset.stage)); return; }
      if (a === 'stage-redo') { openStage(Number(act.dataset.stage), { redo: true }); return; }
      if (a === 'stage-review') {
        var sg = Number(act.dataset.stage);
        var sess = latestSession(sg);
        if (sess) showResult(sess.id); else openStage(sg, { index: 0 });
        return;
      }
    });
    root.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'feel-memo') {
        var id = currentItemId(); if (!id) return;
        addAnswer(id, { memo: e.target.value.slice(0, 60) });
        refreshAnswerUI();
      }
    });
    root.addEventListener('change', function (e) {
      if (e.target && (e.target.id === 'feel-cmp-a' || e.target.id === 'feel-cmp-b')) doCompare();
    });
    root.addEventListener('toggle', function (e) {
      if (e.target && e.target.id === 'feel-more') ui.moreOpen = e.target.open;
      if (e.target && e.target.id === 'feel-degree') ui.degreeOpen = e.target.open;
    }, true);
  }

  /* ---------- init ---------- */
  function init(opts) {
    if (opts) Object.assign(app, opts);
    reload();
    bind();
    if (!ui.view) ui.view = 'home';
    renderHome();
    showView('home');
    inited = true;
  }
  function onShow() {
    // ③ 탭으로 들어올 때: 최신 저장 상태 반영
    if (!inited) return;
    if (ui.view === 'home') renderHome();
    else if (ui.view === 'quiz') renderQuiz();
    else if (ui.view === 'result') renderResult();
    else if (ui.view === 'compare') renderCompare();
    showView(ui.view);
  }

  function getAnswers() { return (progress && progress.answers) || {}; }
  function getProgress() { return progress; }
  function getSessions() { return sessions || []; }
  function getCurrentStageInfo() { return { view: ui.view, stage: ui.stage, index: ui.index, itemId: currentItemId(), sessionId: ui.sessionId }; }

  global.AGFeel = {
    F: F, init: init, onShow: onShow, reload: reload,
    state: ui,
    stageItems: stageItems, stageNew: stageNew, item: item, info: info,
    hasAnyAnswer: hasAnyAnswer, isScored: isScored,
    loadProgress: loadProgress, loadSessions: loadSessions, getProgress: getProgress, getSessions: getSessions, getAnswers: getAnswers,
    isUnlocked: isUnlocked, isStageComplete: isStageComplete, answeredCount: answeredCount, scoredCount: scoredCount,
    computeStageScore: computeStageScore, computeSide: computeSide, computeSubs: computeSubs, scoreObject: scoreObject,
    videoInfo: videoInfo, videoScoreFor: videoScoreFor, latestVideoSummary: latestVideoSummary,
    optionByKey: optionByKey, answerLabel: answerLabel, chosenOptionLabel: chosenOptionLabel,
    compareSessions: compareSessions, summaryInfo: summaryInfo,
    openStage: openStage, openItem: openItem, showHome: showHome, showResult: showResult, showCompare: showCompare,
    finishStage: finishStage, gotoNext: gotoNext, gotoPrev: gotoPrev, chooseOption: chooseOption, setAgree: setAgree, setSide: setSide,
    addAnswer: addAnswer, getAnswer: getAnswer, currentItemId: currentItemId,
    clearAll: clearAll, resetProgress: resetProgress,
    renderHome: renderHome, renderQuiz: renderQuiz, renderResult: renderResult, renderCompare: renderCompare,
    showView: showView, renderAll: renderAll,
    stageCardState: stageCardState, progressText: progressText, normals: NORMBYID
  };
})(window);
