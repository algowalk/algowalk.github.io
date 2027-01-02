/* 대화형 보행분석 1차 시안 — 규칙 엔진 (AI 없이 동작) · 2026-12-30 · algowalk.net/v1/talk/
 *
 *  · 질문: 「내가 느낀 걸음」 20개 문항(data/ag_feel.js · 윤남훈 확정 문항 그대로)을 대화체로 하나씩 묻는다.
 *  · 점수: 5가지 점수(발·발목 / 무릎 / 고관절 / 허리·체간 / 목·머리 → F·K·H·P·A) =
 *          round( Σ값 ÷ (5 × 응답 수) × 100 ) — js/feel.js 와 같은 공식(잘 모르겠음·내 말로 적기 제외).
 *          전체 「내가 느낀 걸음 점수」도 같은 공식, 응답이 60% 미만이면 '보류'.
 *  · 짝짓기(공개 자료만): ③ 신체감각(GS) → ② 잘못된 보행 패턴(GP · 같은 보행점수 항목 score_items 우선)
 *          → ① 정상 보행 패턴(N · 문항 normal_refs, 없으면 GP principles) → 운동(EX · GP.patterns 링크).
 *  · 「걸음 판단 100선」(AGT)은 이 대화형 시안에서 다루지 않는다 — AGT 데이터를 읽지 않고,
 *    3축(정상 보행 패턴·잘못된 걷기 패턴·신체감각)과 운동 100선으로만 짝짓는다.
 *  · 자료 이름·잠정 기준 표시는 data/ag_scoring.js(2027-01-02 최신본)를 그대로 따른다.
 *  · AI(LLM) 없음 — 모든 답은 이 파일의 규칙으로만 나온다.
 */
(function (global) {
  'use strict';
  var FEEL = global.AG_FEEL, GS = global.AG_GS, NORMAL = global.AG_NORMAL, GP = global.AG_GP, EX = global.AG_EX, SC = global.AG_SCORING;

  var STAGE = 20;
  var AREAS = ['발·발목', '무릎', '고관절', '허리·체간', '목·머리'];
  var AREA_CODE = { '발·발목': 'F', '무릎': 'K', '고관절': 'H', '허리·체간': 'P', '목·머리': 'A' };

  /* 2026-12-29 소장 확정 쉬운 말 (기존 v1 js/app.js 와 같은 문구) */
  var DOMAIN_EASY = {
    F: '발이 바닥을 받아 나아가는 힘', K: '무릎이 충격을 받아주는 힘', H: '엉덩이가 몸을 받아주는 힘',
    P: '몸통이 앞으로 넘어가는 흐름', A: '머리·어깨·팔이 따라오는 리듬'
  };
  var AREA_KO = { F: '발', K: '무릎', H: '고관절', P: '골반', A: '상체' };
  var SCORE_EASY = {
    F1: '뒤꿈치가 닿는 곳', F2: '발끝이 향하는 방향', F3: '발 굴림 흐름', F4: '발이 마지막에 밀고 나가는 방향',
    K1: '발이 닿은 직후 무릎이 굽혀 받아 주는가', K2: '무릎이 발끝 쪽을 향하는가', K3: '좌우 무릎이 비슷한 리듬으로 움직이는가', K4: '무릎이 대신 버티고 있지 않은가',
    H1: '체중이 딛는 발 위로 잘 올라가는가', H2: '엉덩이가 몸을 받아 주는가', H3: '다리가 뒤로 자연스럽게 남는가', H4: '좌우로 체중 받는 시간이 비슷한가',
    P1: '골반이 좌우로 흔들리지 않는가', P2: '중심이 스르륵 넘어가는가', P3: '골반과 몸통이 함께 움직이는가', P4: '골반과 몸통이 리듬에 맞게 돌아가는가',
    A1: '머리가 한쪽으로 기울지 않는가', A2: '어깨 좌우 높이가 비슷한가', A3: '좌우 팔이 비슷하게 흔들리는가', A4: '상체가 걸음 리듬에 맞게 따라오는가'
  };
  var SIDE_LABEL = { left: '왼쪽', right: '오른쪽', both: '비슷해요' };

  var GS_BY_ID = {}, GP_BY_ID = {}, N_BY_ID = {}, EX_BY_ID = {}, SC_ITEM = {};
  (GS && GS.questions || []).forEach(function (q) { GS_BY_ID[q.id] = q; });
  (GP && GP.patterns || []).forEach(function (g) { GP_BY_ID[g.id] = g; });
  (NORMAL && NORMAL.items || []).forEach(function (n) { N_BY_ID[n.id] = n; });
  (EX && EX.exercises || []).forEach(function (e) { EX_BY_ID[e.id] = e; });
  ((SC && SC.domains) || []).forEach(function (d) { (d.items || []).forEach(function (it) { SC_ITEM[it.code] = it; }); });

  function pad3(n) { n = Number(n); return n < 10 ? '00' + n : (n < 100 ? '0' + n : '' + n); }
  function norm(s) { return String(s === undefined || s === null ? '' : s).replace(/\s+/g, '').replace(/[.,!?~"'“”‘’()]/g, '').toLowerCase(); }

  function ids20() { return ((FEEL && FEEL.stage_items && FEEL.stage_items['20']) || []).slice(); }
  function item(id) { return (FEEL && FEEL.items && FEEL.items[id]) || null; }
  function gsQuestion(id) { return GS_BY_ID[id] || null; }

  function question(id) {
    var q = item(id) || {};
    var g = gsQuestion(id) || {};
    return {
      id: id, no: q.no, category: q.category_name || g.category_name || '', area: q.area || '',
      text: q.text || g.text || '', question: q.question || '',
      options: (q.options || []).slice(), more_options: (q.more_options || []).slice(),
      more_title: q.more_title || '', side_question: !!q.side_question,
      safety: !!q.safety, safety_notice: q.safety_notice || (FEEL && FEEL.safety_notice) || '',
      normal_refs: (q.normal_refs || []).slice(), video_code: q.video_code || '',
      score_items: (g.score_items || []).slice(), problem_area: g.problem_area || '',
      therapist_note: g.therapist_note || ''
    };
  }
  function allOptions(q) { return (q.options || []).concat(q.more_options || []); }
  function findOption(q, key) {
    var all = allOptions(q), i;
    for (i = 0; i < all.length; i++) { if (all[i].key === key) return all[i]; }
    return null;
  }
  function answerFromKey(id, key) {
    var q = question(id);
    if (!q || !q.id) return null;
    if (key === '__unsure') return { key: null, label: '잘 모르겠어요', value: null, unsure: true };
    var o = findOption(q, key);
    if (!o) return null;
    return { key: o.key, label: o.label, value: o.value, unsure: false };
  }
  /* 자유 입력(한 줄) → 보기 찾기 (규칙 기반 · AI 없이) */
  function matchOptionFromText(id, text) {
    var q = question(id); if (!q || !q.id) return null;
    var t = norm(text); if (!t) return null;
    if (t.indexOf('모르') >= 0 || t.indexOf('몰라') >= 0 || t === '?') return '__unsure';
    var all = allOptions(q), i, lab, nl;
    for (i = 0; i < all.length; i++) {
      lab = all[i].label; nl = norm(lab);
      if (nl && (t === nl || t.indexOf(nl) >= 0 || nl.indexOf(t) >= 0 && t.length >= 2)) return all[i].key;
    }
    return null;
  }

  /* ---------- 점수 ---------- */
  function scoredList(answers) {
    var out = [];
    ids20().forEach(function (id) {
      var a = answers && answers[id];
      if (a && !a.unsure && typeof a.value === 'number' && a.value > 0) out.push({ id: id, value: a.value });
    });
    return out;
  }
  function totalScore(answers) {
    var ids = ids20(), total = ids.length, threshold = Math.ceil(total * 0.6);
    var scored = scoredList(answers);
    var sum = 0; scored.forEach(function (x) { sum += x.value; });
    var unsure = 0;
    ids.forEach(function (id) { var a = answers && answers[id]; if (a && a.unsure) unsure++; });
    var status = (scored.length > 0 && scored.length >= threshold) ? 'ok' : 'hold';
    return {
      status: status, value: status === 'ok' ? Math.round(sum / (5 * scored.length) * 100) : null,
      sum: sum, answered: scored.length, total: total, unsure: unsure, threshold: threshold
    };
  }
  function areaScores(answers) {
    var scored = scoredList(answers);
    return AREAS.map(function (area) {
      var arr = scored.filter(function (x) { var q = item(x.id); return q && q.area === area; });
      var sum = 0; arr.forEach(function (x) { sum += x.value; });
      var code = AREA_CODE[area];
      return {
        area: area, code: code, easyName: DOMAIN_EASY[code],
        score: arr.length ? Math.round(sum / (5 * arr.length) * 100) : null, n: arr.length
      };
    });
  }
  /* 보행점수 항목 이름은 data/ag_scoring.js 의 최신 이름(예: F3 「발 굴림 흐름」)을 먼저 쓴다 */
  function scoreItemName(code) {
    return (SC_ITEM[code] && SC_ITEM[code].name) || SCORE_EASY[code] || String(code || '');
  }
  function scoreItemLabel(code) {
    var m = String(code || '').match(/^([A-Z])(\d+)$/);
    return m ? ((AREA_KO[m[1]] || m[1]) + ' ' + parseInt(m[2], 10) + ' · ' + scoreItemName(code)) : String(code || '');
  }
  /* 「검토 중」 잠정 기준 문구 — ag_scoring.js 의 basis(참고 기준)가 있는 항목만 그대로 꺼내 쓴다 */
  function itemBasisNotes(codes) {
    var out = [], seen = {};
    (codes || []).forEach(function (c) {
      if (seen[c]) return; seen[c] = 1;
      var b = SC_ITEM[c] && SC_ITEM[c].basis;
      if (b) out.push(b);
    });
    return out;
  }

  /* ---------- 짝짓기 (공개 100선만) ---------- */
  function overlap(a, b) {
    a = a || []; b = b || [];
    var n = 0;
    a.forEach(function (x) { if (b.indexOf(x) >= 0) n++; });
    return n;
  }
  function gpCandidatesFor(q) {
    var items = q.score_items || [], area = q.problem_area || '';
    var arr = (GP && GP.patterns || []).map(function (g) {
      var ov = overlap(items, g.score_items || []);
      if (!ov) return null;
      var sameArea = (g.problem_area || '') === area;
      var score = ov * 3 + (sameArea ? 2 : 0) + (g.priority === '높음' ? 1 : 0);
      return { gp: g, score: score, sameArea: sameArea, ov: ov };
    }).filter(Boolean);
    arr.sort(function (x, y) { return (y.score - x.score) || (x.gp.no - y.gp.no); });
    return arr;
  }
  function exCandidatesFor(gp, problemArea) {
    var all = (EX && EX.exercises) || [];
    var direct = all.filter(function (e) { return (e.patterns || []).indexOf(gp.id) >= 0; });
    if (direct.length) {
      direct.sort(function (a, b) {
        var ai = (a.areas || []).indexOf(problemArea) >= 0 ? 0 : 1;
        var bi = (b.areas || []).indexOf(problemArea) >= 0 ? 0 : 1;
        return (ai - bi) || (a.no - b.no);
      });
      return { list: direct, basis: 'pattern' };
    }
    /* 직접 링크가 없는 패턴(40개)은 같은 부위·같은 항목을 보는 이웃 패턴의 운동으로 잇는다 */
    var sib = ((GP && GP.patterns) || []).filter(function (g) {
      return g.id !== gp.id && g.problem_area === gp.problem_area && overlap(g.score_items || [], gp.score_items || []) >= 1;
    }).map(function (g) { return g.id; });
    var shared = all.filter(function (e) {
      return (e.patterns || []).some(function (p) { return sib.indexOf(p) >= 0; });
    });
    if (shared.length) {
      shared.sort(function (a, b) {
        var an = overlap(a.patterns || [], sib), bn = overlap(b.patterns || [], sib);
        return (bn - an) || (a.no - b.no);
      });
      return { list: shared, basis: 'shared' };
    }
    var area = all.filter(function (e) { return (e.areas || []).indexOf(problemArea) >= 0; });
    if (area.length) {
      area.sort(function (a, b) { return a.no - b.no; });
      return { list: area, basis: 'area' };
    }
    return { list: [], basis: 'none' };
  }
  function exBasisRank(b) { return b === 'pattern' ? 0 : (b === 'shared' ? 1 : (b === 'area' ? 2 : 3)); }

  function buildMatchFor(x, answers) {
    var q = question(x.id);
    var g = gsQuestion(x.id) || {};
    var gpC = gpCandidatesFor(q);
    var gp = gpC.length ? gpC[0].gp : null;
    var exRes = gp ? exCandidatesFor(gp, q.problem_area) : { list: (EX && EX.exercises || []).slice(), basis: 'none' };
    var normals = (q.normal_refs || []).map(function (id) { return N_BY_ID[id]; }).filter(Boolean);
    var normalBasis = 'feel';
    if (!normals.length && gp) {
      normals = (gp.principles || []).map(function (n) { return N_BY_ID['N-' + pad3(n)]; }).filter(Boolean).slice(0, 3);
      normalBasis = 'gp_principles';
    }
    var a = answers ? answers[x.id] : null;
    return {
      gsId: x.id, gsNo: q.no, gsText: q.text, gsQuestion: q.question, category: q.category, area: q.area,
      value: x.value, answerLabel: a ? a.label : '', answerKey: a ? a.key : null, side: a ? a.side : null,
      safety: q.safety, scoreItems: q.score_items, problemArea: q.problem_area,
      gp: gp, gpList: gpC.slice(0, 3).map(function (c) { return { gp: c.gp, score: c.score }; }),
      ex: exRes.list[0] || null, exBasis: exRes.basis, exList: exRes.list.slice(0, 4),
      normals: normals, normalBasis: normalBasis
    };
  }

  function match(answers) {
    var ids = ids20();
    var scored = scoredList(answers);
    var orderOf = {}; ids.forEach(function (id, i) { orderOf[id] = i; });
    function byValue(a, b) { return (a.value - b.value) || (orderOf[a.id] - orderOf[b.id]); }

    var low = scored.filter(function (x) { return x.value <= 2; }).slice().sort(byValue);
    var basis = 'low';
    if (!low.length) {
      var nf = scored.filter(function (x) { return x.value < 5; }).slice().sort(byValue);
      if (nf.length) { low = nf; basis = 'lowest'; }
      else if (scored.length) { low = scored.slice(0, 1); basis = 'none'; }
    }
    var built = low.map(function (x) { return buildMatchFor(x, answers); });
    built.sort(function (a, b) {
      return (a.value - b.value) || (exBasisRank(a.exBasis) - exBasisRank(b.exBasis)) || (a.gsNo - b.gsNo);
    });
    var top = built[0] || null;
    var safetyHits = scored.filter(function (x) {
      var q = item(x.id); return q && q.safety && x.value <= 2;
    }).map(function (x) { return question(x.id); });

    return {
      basis: basis, top: top, others: built.slice(1, 4), lowCount: low.length,
      safetyHits: safetyHits, ready: !!top
    };
  }

  function hasBatchim(s) {
    var c = String(s || '').slice(-1); if (!c) return false;
    var code = c.charCodeAt(0);
    if (code < 0xAC00 || code > 0xD7A3) return false;
    return ((code - 0xAC00) % 28) !== 0;
  }
  function whyLine(m) {
    if (!m || !m.top) return '';
    var t = m.top;
    var ansTxt = t.answerLabel ? ('「' + t.answerLabel + '」' + (hasBatchim(t.answerLabel) ? '이라고' : '라고') + ' 답하신 ') : '';
    var head = ansTxt + '느낌(신체감각 ' + t.gsNo + '번)이 ' + (m.basis === 'none' ? '가장 눈에 띄는 항목이라' : '낮아서');
    var gpTxt = t.gp ? ' 잘못된 걷기 패턴 ' + t.gp.no + '번(' + gpDisplayName(t.gp) + ') 쪽을 봤고,' : '';
    var exTxt;
    if (t.exBasis === 'pattern') exTxt = ' 이 패턴에 바로 연결된 운동이에요.';
    else if (t.exBasis === 'shared') exTxt = ' 이 패턴과 같은 부위·같은 항목을 보는 이웃 패턴에 연결된 운동이에요.';
    else if (t.exBasis === 'area') exTxt = ' 같은 부위 운동 중에서 골랐어요.';
    else exTxt = ' 이 느낌과 이어지는 운동이에요.';
    return head + ' —' + gpTxt + exTxt;
  }
  /* 화면 표기 규칙(2026-12-28): 「잘못된 걷기 패턴 1번」 — 이름 앞의 C01 같은 코드는 뗀다 */
  function gpDisplayName(gp) {
    if (!gp) return '';
    return String(gp.name || '').replace(/^[A-Z]\d{1,2}\s+/, '');
  }
  function exBadge(ex) { return ex ? ('운동 ' + ex.no + '번') : ''; }

  /* 질문 단계별 한 줄 안내(진행률·진행 멘트) */
  function progressLine(done, total) {
    if (done >= total) return '20개 답을 다 들었어요';
    return '질문 ' + (done + 1) + ' / ' + total;
  }

  global.AGTalkEngine = {
    STAGE: STAGE, AREAS: AREAS, DOMAIN_EASY: DOMAIN_EASY, SCORE_EASY: SCORE_EASY, SIDE_LABEL: SIDE_LABEL,
    ids20: ids20, item: item, question: question, gsQuestion: gsQuestion,
    allOptions: allOptions, findOption: findOption, answerFromKey: answerFromKey, matchOptionFromText: matchOptionFromText,
    scoredList: scoredList, totalScore: totalScore, areaScores: areaScores, scoreItemLabel: scoreItemLabel,
    scoreItemName: scoreItemName, itemBasisNotes: itemBasisNotes,
    match: match, whyLine: whyLine, gpDisplayName: gpDisplayName, exBadge: exBadge,
    progressLine: progressLine,
    /* 공개 자료 접근 (AI 컨텍스트·시험용) */
    N_BY_ID: N_BY_ID, GP_BY_ID: GP_BY_ID, EX_BY_ID: EX_BY_ID, GS_BY_ID: GS_BY_ID
  };
})(window);
