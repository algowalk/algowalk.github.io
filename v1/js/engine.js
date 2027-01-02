/* 알고 걷자 통합 보행분석 v1 — 점수·유형 판정 엔진 (순수 로직, DOM 의존 없음) */
(function (global) {
  'use strict';

  function round1(x) { return Math.round(x * 10) / 10; }

  function itemList(scoring) {
    var list = [];
    scoring.domains.forEach(function (d) {
      d.items.forEach(function (it) { list.push({ code: it.code, name: it.name, domain: d.code, domainName: d.name, criterion: it.criterion }); });
    });
    return list;
  }

  function domainOf(scoring, code) {
    for (var i = 0; i < scoring.domains.length; i++) {
      var d = scoring.domains[i];
      for (var j = 0; j < d.items.length; j++) if (d.items[j].code === code) return d;
    }
    return null;
  }

  /** 점수표: 5영역×4항목×5점, 0=판단 불가(감점 아님, 분모 제외) */
  function score(items, scoring) {
    scoring = scoring || global.AG_SCORING;
    var domains = [], rawAll = 0, maxAll = 0, judgeAll = 0, totalItems = 0;
    scoring.domains.forEach(function (d) {
      var raw = 0, max = 0, judge = 0, details = [];
      d.items.forEach(function (it) {
        var v = Number(items[it.code]);
        if (!(v >= 0 && v <= 5)) v = 0;
        totalItems++;
        if (v > 0) { raw += v; max += 5; judge++; }
        details.push({ code: it.code, name: it.name, value: v, judged: v > 0 });
      });
      var status = judge < 2 ? '보류' : 'ok';
      domains.push({
        code: d.code, name: d.name, raw: raw, max: max, judgeable: judge, count: d.items.length,
        converted: judge ? round1(raw / max * 100) : null, status: status, items: details
      });
      rawAll += raw; maxAll += max; judgeAll += judge;
    });
    var totalStatus = judgeAll < 12 ? '보류' : 'ok';
    var total = {
      raw: rawAll, max: maxAll, judgeable: judgeAll, totalItems: totalItems,
      converted: judgeAll ? round1(rawAll / maxAll * 100) : null,
      status: totalStatus,
      missing: totalItems - judgeAll,
      reliability: judgeAll >= 16 ? '높음' : (judgeAll >= 12 ? '중간' : '낮음')
    };
    return { domains: domains, total: total };
  }

  function matchCond(v, op, value) {
    if (!(v > 0)) return null; // 0 = 판단 불가
    if (op === '<=') return v <= value;
    if (op === '>=') return v >= value;
    if (op === '==') return v === value;
    return false;
  }

  function evalType(t, items) {
    var hitW = 0, totalW = 0, raw = 0, coreOk = true, coreJudge = true, evidence = [], hitCount = 0, judgedCount = 0;
    t.features.forEach(function (f) {
      var v = Number(items[f.item]) || 0;
      var r = matchCond(v, f.op, f.value);
      var w = f.weight;
      if (r === null) {
        if (f.role === 'core') coreJudge = false;
        evidence.push({ item: f.item, op: f.op, value: f.value, actual: v, role: f.role, weight: w, matched: null, judged: false });
        return;
      }
      totalW += w; judgedCount++;
      var matched = !!r;
      if (matched) { hitW += w; raw += w; hitCount++; }
      else { raw -= w; if (f.role === 'core') coreOk = false; }
      evidence.push({ item: f.item, op: f.op, value: f.value, actual: v, role: f.role, weight: w, matched: matched, judged: true });
    });
    var eligible = coreOk && coreJudge && t.features.some(function (f) { return f.role === 'core'; });
    var sim = totalW ? Math.round(100 * hitW / totalW) : 0;
    return { eligible: eligible, raw: raw, hitWeight: hitW, totalWeight: totalW, similarity: sim, hitCount: hitCount, judgedCount: judgedCount, featureCount: t.features.length, evidence: evidence };
  }

  /** 일치율(%) 표기는 판단된 특징이 이 수 이상일 때만 — 특징 2~3개가 모두 맞았다고 '일치율 100%'가 부풀려 보이는 것을 막는다. */
  var SIM_MIN_JUDGED = 5;
  /** 유형 행(row) → 표기 문구. 판단 특징이 적으면 % 대신 '일치 특징 N/M'으로 적는다. */
  function simLabel(row) {
    if (!row) return '';
    var j = (row.judgedCount !== undefined) ? row.judgedCount : (row.evidence ? row.evidence.filter(function (e) { return e.judged; }).length : 0);
    var hc = (row.hitCount !== undefined) ? row.hitCount : (row.evidence ? row.evidence.filter(function (e) { return e.matched; }).length : 0);
    if (j >= SIM_MIN_JUDGED) return '일치율 ' + Math.round(row.similarity) + '%';
    return '일치 특징 ' + hc + '/' + j + ' (판단 특징 ' + j + '개뿐 — 일치율 표기 보류)';
  }

  /* ===== 판정 % · 영상 3단계 문구 (2026-12-29 09:27 소장 확정) =====
   *  판정 % = 20항목 점수 합(100점 만점) 그대로 % — 1~5점 × 20항목 = 만점 100 → 합계 85점이면 85%.
   *  판단 불가(0점) 항목은 빼고 만점으로 환산한다(= score().total.converted 와 같은 값).
   *  100개 유형 몫 나누기·제곱 보정·「유형 조건에 맞은 개수」 방식은 소장이 폐기했으므로 쓰지 않는다.
   *  「20항목 중 12개 이상이면 판정」 문턱도 폐기 — 화면에서는 %와 아래 3단계 문구를 보여 준다. */
  function verdictPct(total) {
    if (!total || !total.judgeable) return null;
    if (total.converted === null || total.converted === undefined) return null;
    return Math.round(total.converted * 10) / 10;
  }
  /** 영상 3단계 문구 — 20/20 「영상이 충분해요」 · 10~19/20 「영상이 조금 부족해요」 · 10개 미만 「영상이 다시 필요해요」 */
  function videoStage(judgeable, totalItems) {
    var total = totalItems || 20;
    judgeable = Number(judgeable) || 0;
    if (judgeable >= total) return { key: 'enough', label: '영상이 충분해요' };
    if (judgeable >= 10) return { key: 'short', label: '영상이 조금 부족해요' };
    return { key: 'redo', label: '영상이 다시 필요해요' };
  }

  /** 복합 유형 판정: 대표 / 후보 / 보류 (내부 계산 — 화면의 판정 표시는 verdictPct·videoStage 를 쓴다) */
  function judge(items, types, scoring) {
    types = types || global.AG_AGT.types;
    scoring = scoring || global.AG_SCORING;
    var sc = score(items, scoring);
    var rows = types.map(function (t) {
      var e = evalType(t, items);
      return { id: t.id, name: t.name, eligible: e.eligible, raw: e.raw, hitWeight: e.hitWeight, totalWeight: e.totalWeight, similarity: e.similarity, hitCount: e.hitCount, judgedCount: e.judgedCount, featureCount: e.featureCount, evidence: e.evidence, type: t };
    });
    var eligible = rows.filter(function (r) { return r.eligible; }).sort(function (a, b) {
      return (b.raw - a.raw) || (b.hitWeight - a.hitWeight) || (b.similarity - a.similarity) || (a.id < b.id ? -1 : 1);
    });
    var rest = rows.filter(function (r) { return !r.eligible; }).sort(function (a, b) {
      return (b.raw - a.raw) || (b.similarity - a.similarity) || (a.id < b.id ? -1 : 1);
    });
    var ranked = eligible.concat(rest);
    var top = ranked.slice(0, 3);
    var first = eligible[0] || null;
    var second = eligible[1] || ranked[1] || null;
    var margin = first ? first.raw - (second ? Math.max(second.raw, 0) : 0) : 0;
    var reasons = [];
    if (sc.total.judgeable < 12) reasons.push('판단가능 항목이 12개 미만입니다(' + sc.total.judgeable + '/20).');
    if (!first) reasons.push('핵심 특징이 모두 맞는 유형이 없습니다.');
    else {
      if (first.hitWeight < 4) reasons.push('일치 가중이 4 미만입니다(' + first.hitWeight + ').');
      if (margin < 2) reasons.push('1위와 2위의 점수 차이가 2 미만입니다(' + margin + ').');
    }
    var decided = sc.total.judgeable >= 12 && first && first.hitWeight >= 4 && margin >= 2;
    var candidates = ranked.filter(function (r) { return r !== top[0] && r.raw >= 2 && (r.eligible || r.similarity >= 50); }).slice(0, 3);
    return {
      status: decided ? '대표' : '보류', reasons: reasons, score: sc, items: items,
      top: top, representative: decided ? top[0] : null, candidates: candidates,
      margin: margin, ranked: ranked.slice(0, 10),
      pct: verdictPct(sc.total), stage: videoStage(sc.total.judgeable, sc.total.totalItems)
    };
  }

  /** 규칙 검증: 중복(같은 핵심 조건)·사문화(어느 샘플에서도 top1이 안 되는 규칙)를 검사 */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function validateTypes(types, scoring, samples, seed) {
    types = types || global.AG_AGT.types;
    scoring = scoring || global.AG_SCORING;
    samples = samples || 3000;
    var items = itemList(scoring);
    var codes = items.map(function (it) { return it.code; });
    // 1) 핵심 조건 중복
    var sigMap = {}, dups = [];
    types.forEach(function (t) {
      var sig = t.features.filter(function (f) { return f.role === 'core'; })
        .map(function (f) { return f.item + f.op + f.value; }).sort().join('|');
      if (sigMap[sig]) dups.push([sigMap[sig], t.id]); else sigMap[sig] = t.id;
    });
    // 2) 무작위 샘플 top3 등장 빈도
    var rnd = mulberry32(seed || 20261227);
    var top3Count = {};
    for (var s = 0; s < samples; s++) {
      var vec = {};
      for (var i = 0; i < codes.length; i++) {
        var r = rnd();
        vec[codes[i]] = r < 0.1 ? 0 : (1 + Math.floor(rnd() * 5));
      }
      var res = judge(vec, types, scoring);
      res.ranked.forEach(function (x, k) { if (k < 3 && x.eligible) top3Count[x.id] = (top3Count[x.id] || 0) + 1; });
    }
    var neverTop3 = types.filter(function (t) { return !top3Count[t.id]; }).map(function (t) { return t.id; });
    // 3) 도달 가능성(사문화): 핵심 조건을 만족하도록 고정한 무작위 벡터 중 이 유형이 1위가 되는 벡터가 있는가
    var rnd2 = mulberry32((seed || 20261227) + 7);
    var dead = [];
    types.forEach(function (t) {
      var reach = false;
      for (var k = 0; k < 300 && !reach; k++) {
        var v = {};
        for (var j = 0; j < codes.length; j++) {
          var pick = [0, 2, 3, 4, 5];
          v[codes[j]] = pick[Math.floor(rnd2() * pick.length)];
        }
        t.features.forEach(function (f) {
          if (f.role === 'core' && f.op === '<=') v[f.item] = f.value >= 2 ? (1 + Math.floor(rnd2() * f.value)) : 1;
        });
        var rr = judge(v, types, scoring);
        if (rr.ranked[0] && rr.ranked[0].id === t.id) reach = true;
      }
      if (!reach) dead.push(t.id);
    });
    return { ok: dups.length === 0 && dead.length === 0, duplicates: dups, dead: dead, neverTop3: neverTop3, selfFail: dead.slice(), samples: samples };
  }

  /* ===== 최종 결론: 「알고 걷자 분석 결론 100선」 중 어떤 형태인지 + 보행 원리 이유 ===== */
  var DOMAIN_PRINCIPLES = {
    F: { area: '발 접지와 진행선', key: '접지·압력선·추진', explain: '발이 지면을 처음 만나는 접지와 뒤꿈치→중족부→앞축으로 흐르는 압력선, 마지막 앞축 추진이 한 줄로 이어지는지를 보는 항목입니다.' },
    K: { area: '무릎 충격흡수', key: '충격 흡수·정렬', explain: '접지 뒤 무릎이 부드럽게 굽어 충격을 받아주고 무릎이 발끝 방향으로 정렬되는지를 봅니다. 이 받아주기가 약하면 접지 충격이 그대로 위로 전해집니다.' },
    H: { area: '고관절 체중수용', key: '체중수용·추진', explain: '지지발 위로 몸 중심이 올라가 고관절이 체중을 받아주는지, 지지기 후반 고관절이 펴져 몸이 다음 걸음으로 나아가는지를 봅니다.' },
    P: { area: '골반·몸통 중심이동', key: '중심이동·회전', explain: '골반이 좌우로 흔들리지 않고 몸통과 분리되어 교차 회전하며, 중심이 발 위로 스르륵 넘어가는지를 봅니다.' },
    A: { area: '머리·어깨·팔 리듬', key: '회전 리듬·팔 흔들림', explain: '머리·어깨가 수평을 유지하고 팔이 반대쪽 다리와 교대로 흔들리며, 상체가 발·골반 리듬을 제때 따라오는지를 봅니다.' }
  };

  /** 결과(res) → 결론 형태(AGT-0NN·이름·몇 번째)와 보행적 타당 이유 2~4줄 */
  function conclusionReasons(res, scoring) {
    scoring = scoring || global.AG_SCORING;
    var pick = res && (res.representative || (res.top && res.top[0]));
    if (!pick) return { chosen: null, decided: false, reasons: [], matchedCount: 0 };
    var itemMap = {};
    scoring.domains.forEach(function (d) {
      d.items.forEach(function (it) { itemMap[it.code] = { name: it.name, domain: d.code, domainName: d.name }; });
    });
    var groups = {};
    pick.evidence.forEach(function (e) {
      if (!e.matched) return;
      var meta = itemMap[e.item] || { name: e.item, domain: e.item.charAt(0) };
      var g = meta.domain;
      if (!groups[g]) groups[g] = { domain: g, items: [], weight: 0, core: 0 };
      groups[g].items.push({ code: e.item, name: meta.name, value: e.actual, role: e.role, weight: e.weight, crit: e.op + ' ' + e.value });
      groups[g].weight += e.weight;
      if (e.role === 'core') groups[g].core++;
    });
    var chain = ['F', 'K', 'H', 'P', 'A'].filter(function (g) { return groups[g]; });
    chain.forEach(function (g) {
      groups[g].items.sort(function (a, b) {
        return ((b.role === 'core') - (a.role === 'core')) || (b.weight - a.weight) || (b.value - a.value) || (a.code < b.code ? -1 : 1);
      });
    });
    var chosenDomains = chain.slice();
    if (chosenDomains.length > 4) {
      chosenDomains = chosenDomains.slice().sort(function (a, b) {
        return (groups[b].core - groups[a].core) || (groups[b].weight - groups[a].weight);
      }).slice(0, 4).sort(function (a, b) { return chain.indexOf(a) - chain.indexOf(b); });
    }
    var reasons = chosenDomains.map(function (g) {
      var gr = groups[g], pr = DOMAIN_PRINCIPLES[g] || { area: g, key: '보행 원리', explain: '' };
      var itemTxt = gr.items.map(function (x) { var ct = String(x.crit).replace('<=', '≤').replace('>=', '≥').replace('==', '='); return x.name + ' ' + x.value + '점(' + ct + (x.role === 'core' ? '·핵심' : '') + ')'; }).join(', ');
      return {
        domain: g, area: pr.area, principle: pr.key,
        items: gr.items,
        line: pr.key + ' — ' + itemTxt + '이 기준에 맞아 ' + pr.area + '에서 이 유형의 특징이 관찰됩니다. ' + pr.explain
      };
    });
    var t = pick.type || {};
    if (reasons.length < 2) {
      reasons.push({
        domain: 'CHAIN', area: t.problem_area || '보행 사슬', principle: '보행 사슬', items: [],
        line: '보행 사슬 — ' + (t.summary || '') + (t.problem_area ? ' 문제 부위: ' + t.problem_area + ' · ' + (t.sub_problem || '') + '.' : '')
      });
    }
    return {
      chosen: { id: pick.id, no: t.no !== undefined ? t.no : (parseInt(String(pick.id).replace(/\D/g, ''), 10) || null), name: pick.name, similarity: pick.similarity, matchedCount: pick.evidence.filter(function (e) { return e.matched; }).length, judgedCount: pick.evidence.filter(function (e) { return e.judged; }).length, featureCount: pick.evidence.length },
      decided: !!res.representative,
      reasons: reasons,
      matchedCount: pick.evidence.filter(function (e) { return e.matched; }).length,
      summary: t.summary || ''
    };
  }

  /* ===== 운동 후 소감·변화 → 다음 단계 해결책 ===== */
  var FB_CHANGES = [
    { key: 'much_better', label: '확실히 편해짐' },
    { key: 'better', label: '조금 나아짐' },
    { key: 'similar', label: '비슷함' },
    { key: 'hard', label: '불편함·힘듦' }
  ];
  var FB_TAGS = ['힘이 잘 들어옴', '발 접지가 안정적', '균형이 잡힘', '어디에 힘줄지 헷갈림', '허리·무릎 부담'];
  var AREA_MAP = {
    '발 접지': ['발 접지'], '무릎': ['무릎', '발 접지'],
    '고관절': ['고관절', '골반'], '골반': ['골반', '고관절'],
    '허리·체간': ['허리·체간', '골반'], '목·머리': ['목·머리', '상지·팔스윙'],
    '상지·팔스윙': ['상지·팔스윙', '목·머리'], '전신·리듬': ['허리·체간', '골반', '고관절']
  };
  var PREFER = {
    same: { '감각·수용': 20, '밸런스': 8, '호흡·체간': 8, '자세 교정': 6, '가동성·스트레칭': 4, '보행 드릴': 0, '근력': 0 },
    down: { '호흡·체간': 8, '가동성·스트레칭': 7, '감각·수용': 4, '자세 교정': 3, '밸런스': 2, '보행 드릴': 0, '근력': 0 }
  };

  function fbChangeLabel(key) {
    for (var i = 0; i < FB_CHANGES.length; i++) if (FB_CHANGES[i].key === key) return FB_CHANGES[i].label;
    return null;
  }
  function fmt1(v) { return (Math.round(v * 10) / 10).toFixed(1); }

  function pickAlternates(exercises, t, prefer, count) {
    var areas = AREA_MAP[t.problem_area] || [t.problem_area];
    var own = {}; (t.exercise_ids || []).forEach(function (id) { own[id] = 1; });
    var scored = exercises.map(function (e, idx) {
      var overlap = (e.areas || []).filter(function (a) { return areas.indexOf(a) >= 0; }).length;
      return { e: e, s: overlap * 3 + (prefer[e.category] || 0), idx: idx };
    }).filter(function (x) { return x.s > 0 && !own[x.e.id]; })
      .sort(function (a, b) { return (b.s - a.s) || (a.idx - b.idx); });
    var out = scored.slice(0, count).map(function (x) { return x.e; });
    if (out.length < count) {
      exercises.forEach(function (e) {
        if (out.length < count && !own[e.id] && out.indexOf(e) < 0) out.push(e);
      });
    }
    return out;
  }

  /**
   * input: { agtId, delta(점수 변화 B-A, null 가능), fromScore, toScore, change(키), tags[], agt, ex }
   * 반환: { level:'up'|'same'|'down', levelLabel, headline, because[], exercises[], drills[], cue, ask, caution, recheck }
   */
  function nextStep(input) {
    input = input || {};
    var agt = input.agt || global.AG_AGT, exData = input.ex || global.AG_EX;
    var t = null;
    (agt.types || []).forEach(function (x) { if (x.id === input.agtId) t = x; });
    if (!t) return null;
    var exercises = exData.exercises || [];
    var exById = {}; exercises.forEach(function (e) { exById[e.id] = e; });
    var tags = (input.tags || []).filter(function (x) { return FB_TAGS.indexOf(x) >= 0; });
    var change = input.change || null;
    var changeLabel = fbChangeLabel(change);
    var delta = (typeof input.delta === 'number' && isFinite(input.delta)) ? Math.round(input.delta * 10) / 10 : null;
    var negTag = tags.indexOf('허리·무릎 부담') >= 0;
    var confused = tags.indexOf('어디에 힘줄지 헷갈림') >= 0;
    var negative = change === 'hard' || negTag || (delta !== null && delta < 0);
    var positiveChange = change === 'much_better' || change === 'better';
    var level;
    if (negative) level = 'down';
    else if (positiveChange && !confused && (delta === null || delta >= 0)) level = 'up';
    else if (change === null && delta !== null && delta >= 3) level = 'up';
    else level = 'same';

    var levelLabel = level === 'up' ? '한 단계 업' : (level === 'down' ? '강도 낮추기 + 부담 덜한 대체 운동' : '인지 큐 재점검 + 더 쉬운 감각 드릴');
    var headline = level === 'up' ? '좋아지는 신호가 확인됐어요. 같은 해결책을 한 단계 올려 보세요.'
      : (level === 'down' ? '불편함·부담 신호가 있어요. 오늘은 강도를 낮추고 부담이 적은 대체 운동으로 바꿔요.'
        : '변화가 아직 분명하지 않아요. 큐를 다시 점검하고 더 쉬운 감각 드릴로 내려가요.');

    var scoreTxt = delta === null ? '이전 기록과 비교할 점수 없음'
      : ('재촬영 점수 ' + ((input.fromScore != null && input.toScore != null) ? (fmt1(input.fromScore) + ' → ' + fmt1(input.toScore) + ' (' ) : '') + (delta > 0 ? '+' : '') + fmt1(delta) + '점' + ((input.fromScore != null && input.toScore != null) ? ')' : ''));
    var reason2;
    if (level === 'up') {
      if (positiveChange && delta !== null && delta >= 0) reason2 = '점수 상승과 편해짐 소감이 같은 방향입니다 → 지금 운동을 한 단계 진행하고, 보행 속도를 올려 적용할 때입니다.';
      else if (positiveChange) reason2 = '편해짐 소감이 긍정적입니다 → 지금 운동을 한 단계 진행하고, 보행 속도를 올려 적용할 때입니다.';
      else reason2 = '재촬영 점수가 ' + (delta !== null ? '+' + fmt1(delta) + '점 ' : '') + '올랐습니다 → 지금 운동을 한 단계 진행하고, 보행 속도를 올려 적용할 때입니다.';
    } else if (level === 'down') {
      var dw = [];
      if (change === 'hard') dw.push('불편함·힘듦 소감');
      if (negTag) dw.push('허리·무릎 부담 태그');
      if (delta !== null && delta < 0) dw.push('점수 하락(' + fmt1(delta) + '점)');
      reason2 = dw.join(', ') + ' — 강도를 낮추라는 신호입니다.' + (delta !== null && delta > 0 ? ' 점수는 올랐어도 몸의 느낌이 먼저입니다.' : '');
    } else {
      var sw = [];
      if (change === 'similar') sw.push('비슷함 소감');
      if (confused) sw.push('어디에 힘줄지 헷갈림 태그');
      if (!sw.length) sw.push(delta === null ? '점수 비교 없음' : ('점수 변화 ' + (delta > 0 ? '+' : '') + fmt1(delta) + '점'));
      reason2 = sw.join(', ') + ' — 새 운동보다 인지 큐를 다시 확인하고 더 쉬운 감각 드릴이 먼저입니다.';
    }
    var because = [
      scoreTxt + ' · 소감: ' + (changeLabel || '미입력') + ' · 느낌 태그: ' + (tags.length ? tags.join(', ') : '없음'),
      reason2
    ];

    var outEx = [], outDrills = [];
    function noteForUp(e) {
      var c = e.category;
      if (c === '근력' || c === '밸런스') return '한 단계 업 — 횟수·세트를 1단계 올리거나 한 발 지지·느린 템포(3초 내리기)로.';
      if (c === '호흡·체간') return '한 단계 업 — 호흡 횟수·유지 시간을 늘리고, 걷기 중에도 같은 복압을 유지해 보세요.';
      if (c === '가동성·스트레칭') return '한 단계 업 — 범위를 조금 넓히거나, 스트레칭 후 바로 걷기로 연결해 보세요.';
      if (c === '감각·수용') return '한 단계 업 — 눈을 감거나 한 발 지지에서도 같은 감각이 오는지 확인해 보세요.';
      if (c === '자세 교정') return '한 단계 업 — 자세를 유지한 채 10걸음 걷기로 연결해 보세요.';
      return '한 단계 업 — 평소 속도로 10걸음 × 3회, 익숙해지면 조금 빠르게.';
    }

    if (level === 'up') {
      (t.exercise_ids || []).slice(0, 2).forEach(function (id) {
        var e = exById[id] || { id: id, name: (t.exercises || []).filter(function (x) { return x.id === id; }).map(function (x) { return x.name; })[0] || id, category: '' };
        outEx.push({ id: e.id, name: e.name, category: e.category || '', feature: e.feature || '', note: noteForUp(e), cue: e.cue || '', ask: e.awareness ? e.awareness.ask : '' });
      });
      (t.drills || []).slice(0, 2).forEach(function (d) {
        outDrills.push({ name: d.name, source: d.source || '', note: '보행 속 적용 드릴 — 평소 속도로 10걸음 × 3회, 익숙해지면 20% 빠르게.', cue: d.cue || '' });
      });
    } else if (level === 'same') {
      pickAlternates(exercises, t, PREFER.same, 2).forEach(function (e) {
        outEx.push({ id: e.id, name: e.name, category: e.category, feature: e.feature || '', note: '더 쉬운 감각 드릴 — 절반 속도로 5회, 느낌이 오는지만 봅니다.', cue: e.cue || '', ask: e.awareness ? e.awareness.ask : '' });
      });
      (t.drills || []).slice(0, 2).forEach(function (d) {
        outDrills.push({ name: d.name, source: d.source || '', note: '천천히 3걸음씩 끊어서, 큐를 소리 내어 말하며 하세요.', cue: d.cue || '' });
      });
    } else {
      pickAlternates(exercises, t, PREFER.down, 2).forEach(function (e) {
        outEx.push({ id: e.id, name: e.name, category: e.category, feature: e.feature || '', note: '부담 덜한 대체 운동 — 통증 없는 범위에서 5~8회 × 1~2세트만.', cue: e.cue || '', ask: e.awareness ? e.awareness.ask : '' });
      });
      (t.drills || []).slice(0, 1).forEach(function (d) {
        outDrills.push({ name: d.name, source: d.source || '', note: '오늘은 드릴을 쉬거나, 불편감이 없을 때만 3걸음 천천히.', cue: d.cue || '' });
      });
    }

    var alt = outEx[0] || null;
    var cue = level === 'same' ? (t.cue + ' — 동작 전에 이 큐를 한 번 읽고, 절반 속도로 같은 느낌을 다시 확인하세요.')
      : (level === 'down' ? ((alt && alt.cue) ? alt.cue + ' — ' : '') + '원래 운동은 불편감이 가라앉은 뒤에 다시 시작하세요.' : t.cue);
    var ask = level === 'down' ? ((alt && alt.ask) || (t.awareness ? t.awareness.ask : '')) : (t.awareness ? t.awareness.ask : '');
    var caution = level === 'up' ? '새 증상이나 통증이 생기면 즉시 이전 강도로 돌아가세요.'
      : (level === 'down' ? '주의: 통증·불편감이 계속되면 운동을 멈추고 의료기관에 상담하세요. 오늘은 통증 없는 범위에서 절반 강도로만 합니다.'
        : '힘줄지 모르겠는 느낌이 이어지면 오늘은 운동을 늘리지 말고, 가장 쉬운 동작 하나만 5회 해 봅니다.');

    return {
      level: level, levelLabel: levelLabel, headline: headline, because: because,
      typeId: t.id, typeName: t.name, change: change, changeLabel: changeLabel, tags: tags, delta: delta,
      exercises: outEx, drills: outDrills, cue: cue, ask: ask, caution: caution, recheck: t.recheck || ''
    };
  }

  /* ===== 잘못된 보행 패턴(GP) 위치 속성(side: 왼쪽/오른쪽/양쪽) — 관찰·분석(치료사) 기록 ===== */
  var SIDE_OPTIONS = ['왼쪽', '오른쪽', '양쪽'];
  // 채점 항목 코드 → 영상 좌우 비교 지표(analysis.sideCompare) 대응표
  var SIDE_METRIC = {
    F1: { key: 'heelPitch', label: '접지 때 뒤꿈치 들림', unit: '°', worse: 'low', absMin: 3, relMin: 0.25 },
    F3: { key: 'footRoll', label: '발 굴림 전환 폭', unit: '°', worse: 'low', relMin: 0.2 },
    F4: { key: 'toeOffPitch', label: '토오프 발끝 아래 방향', unit: '°', worse: 'low', absMin: 3, relMin: 0.2 },
    K1: { key: 'kneeLoad', label: '초기 지지 무릎 굽힘', unit: '°', worse: 'range', lo: 8, hi: 20, absMin: 3 },
    K4: { key: 'kneeHyperExt', label: '무릎 과신전', unit: '°', worse: 'high', absMin: 2 },
    H1: { key: 'hipContact', label: '접지 때 고관절 굽힘', unit: '°', worse: 'low', absMin: 3 },
    H2: { key: 'hipAccept', label: '초기 지지 고관절 굽힘', unit: '°', worse: 'low', absMin: 2 },
    H3: { key: 'hipExtension', label: '지지기 후반 고관절 신전', unit: '°', worse: 'low', absMin: 3 },
    H4: { key: 'stanceLen', label: '지지 시간(초)', unit: '초', bilateral: true, relMin: 0.1 },
    K3: { key: 'kneeLoad', label: '무릎 굽힘 좌우 차이', unit: '°', bilateral: true, relMin: 0.2 },
    A3: { key: 'armSwing', label: '팔 흔들기 진폭', unit: '', worse: 'low', relMin: 0.2 }
  };
  function sideValTxt(v, unit) { return unit ? (Math.round(v * 10) / 10) + unit : String(Math.round(v * 1000) / 1000); }
  function normSide(v) { return SIDE_OPTIONS.indexOf(v) >= 0 ? v : null; }

  /** 영상 분석의 좌우 비교 지표(sideCompare)에서 GP 패턴 위치(side) 초기값을 추정한다.
   *  근거가 약하면 null(비워 둠). 관찰자(치료사)가 언제든 다른 버튼으로 고친다.
   *  view가 'side'가 아니면(뒷모습·정면) 시상면 각도 착시가 그대로 좌우 선택이 되므로 항상 null. */
  function estimateGpSide(pattern, sideCompare, view) {
    if (view && view !== 'side') return null;
    if (!pattern || !sideCompare) return null;
    var name = String(pattern.name || '');
    var items = pattern.score_items || [];
    var bilateralName = /좌우|차이|비대칭/.test(name);
    for (var i = 0; i < items.length; i++) {
      var code = items[i], spec = SIDE_METRIC[code];
      if (!spec) continue;
      var m = sideCompare[spec.key];
      if (!m || typeof m.L !== 'number' || typeof m.R !== 'number') continue;
      var mx = Math.max(Math.abs(m.L), Math.abs(m.R), 1e-6);
      var rel = Math.abs(m.L - m.R) / mx, diff = Math.abs(m.L - m.R);
      var base = '영상 좌우 비교 — ' + spec.label + ': 왼쪽 ' + sideValTxt(m.L, spec.unit) + ' · 오른쪽 ' + sideValTxt(m.R, spec.unit);
      if (spec.bilateral || bilateralName) {
        var relMin = spec.relMin || 0.15;
        if (rel >= relMin || (spec.absMin != null && diff >= spec.absMin)) {
          return { side: '양쪽', metric: code, basis: base + ' (차이 ' + Math.round(rel * 100) + '%)' };
        }
        continue;
      }
      if (spec.worse === 'range') {
        var devL = m.L < spec.lo ? spec.lo - m.L : (m.L > spec.hi ? m.L - spec.hi : 0);
        var devR = m.R < spec.lo ? spec.lo - m.R : (m.R > spec.hi ? m.R - spec.hi : 0);
        if (Math.max(devL, devR) < spec.absMin || Math.abs(devL - devR) < 1.5) continue;
        return { side: devL > devR ? '왼쪽' : '오른쪽', metric: code, basis: base + ' (정상 ' + spec.lo + '~' + spec.hi + spec.unit + ' 벗어난 쪽)' };
      }
      if (!((spec.absMin != null && diff >= spec.absMin) || (spec.relMin != null && rel >= spec.relMin))) continue;
      var lowWorse = spec.worse === 'low';
      return { side: (lowWorse ? (m.L < m.R) : (m.L > m.R)) ? '왼쪽' : '오른쪽', metric: code, basis: base };
    }
    // 이름 기반 보완: 한쪽 팔 흔들기만 소실(GP-081) — score_items(A4)엔 좌우 지표가 없지만 팔 흔들기 진폭 좌우 차이로 추정
    if (/한쪽\s*팔|팔\s*흔들기만\s*소실/.test(name) && sideCompare.armSwing) {
      var a = sideCompare.armSwing;
      if (typeof a.L === 'number' && typeof a.R === 'number') {
        var amx = Math.max(Math.abs(a.L), Math.abs(a.R), 1e-6), arel = Math.abs(a.L - a.R) / amx;
        if (arel >= 0.2) return { side: a.L < a.R ? '왼쪽' : '오른쪽', metric: 'A3', basis: '영상 좌우 비교 — 팔 흔들기 진폭: 왼쪽 ' + sideValTxt(a.L, '') + ' · 오른쪽 ' + sideValTxt(a.R, '') + ' (작은 쪽)' };
      }
    }
    return null;
  }

  /** 기록(saveRecord)의 gp 필드 → 검증·정규화. 기존 기록(gp 필드 없음)은 빈 객체(하위 호환). */
  function normalizeGpRecord(gp) {
    var out = {};
    if (!gp || typeof gp !== 'object') return out;
    Object.keys(gp).forEach(function (id) {
      var v = gp[id];
      if (!v || typeof v !== 'object' || v.checked === false) return;
      var e = { checked: true, side: normSide(v.side) };
      if (v.name) e.name = String(v.name);
      if (v.sideSource) e.sideSource = String(v.sideSource);
      if (v.confidence) e.confidence = String(v.confidence);
      out[id] = e;
    });
    return out;
  }
  /** 기록·비교 표시용 한 줄(예: "GP-001 왼쪽 · GP-009 양쪽"). 없으면 빈 문자열. */
  function gpSideLine(gp) {
    var o = normalizeGpRecord(gp), ks = Object.keys(o);
    return ks.map(function (id) { return id + ' ' + (o[id].side || '위치 미선택'); }).join(' · ');
  }

  /* ===== 3축 짝짓기 점수 (2026-12-28 추가) — 정상 보행 패턴 100선 · GP-100 · GS-100(임시) + 보행점수 20항목 =====
   *  pairing_score = 0.40*pattern_fit + 0.25*normal_fit + 0.15*sensation_fit(임시) + 0.20*score_fit
   *  - 대표 판정은 기존 judge 규칙을 그대로 따르고, pairing_score는 후보 정렬·설명용 보조 지표다(과장 금지).
   *  - normal_fit: AGT.normal_refs의 related_items(연결 GP score_items 합집합)와 겹치는 AGT 특징 항목 중
   *    실제로 맞은(어긋남이 관찰된) 가중합 ÷ 판단 가능 가중합 × 100. related_items가 없으면 부위→영역 대체.
   *  - sensation_fit: AGT.sensations 3문항 중 score_items가 약점 항목(≤3점)과 겹치는 비율 70% +
   *    사용자가 체크한 감각 중 이 AGT 문항에 포함된 비율 30% (체크 전에는 0). GS는 임시 초안. */
  var PART_DOMAIN = {
    '발': 'F', '발목': 'F', '뒤꿈치': 'F', '발가락': 'F', '아치': 'F', '중족부': 'F', '제1중족골': 'F', '전족부': 'F', '앞축': 'F', '외측기둥': 'F', '내측기둥': 'F', '신발': 'F', '발바닥': 'F', '정강이': 'F', '족저근막': 'F',
    '무릎': 'K', '경골': 'K', '대퇴골': 'K', '대퇴': 'K',
    '고관절': 'H', '좌골': 'H', '둔부': 'H', '하지': 'H',
    '골반': 'P', '체간': 'P', '복부': 'P', '요추': 'P', '흉곽': 'P', '복압': 'P', '횡격막': 'P', '골반저': 'P', '정중선': 'P', '중심': 'P', '다리': 'P',
    '팔': 'A', '어깨': 'A', '견갑골': 'A', '쇄골': 'A', '상완골': 'A', '전완': 'A', '손': 'A', '손등': 'A', '손목': 'A', '목': 'A', '머리': 'A', '경추': 'A'
  };
  function pairingScore(t, pick, items, gsChecked, normalItems, gsQuestions) {
    items = items || {};
    gsChecked = gsChecked || {};
    normalItems = normalItems || ((global.AG_NORMAL && global.AG_NORMAL.items) || []);
    gsQuestions = gsQuestions || ((global.AG_GS && global.AG_GS.questions) || []);
    var patternFit = (pick && pick.totalWeight > 0) ? Math.round(100 * pick.hitWeight / pick.totalWeight) : 0;
    // normal_fit
    var normalById = {};
    normalItems.forEach(function (n) { normalById[n.id] = n; });
    var rel = {}, relAny = false;
    (t.normal_refs || []).forEach(function (nid) {
      var n = normalById[nid];
      if (n && n.related_items && n.related_items.length) {
        n.related_items.forEach(function (it) { rel[it] = 1; relAny = true; });
      }
    });
    if (!relAny) {
      // related_items가 없으면 NORMAL-100의 body_parts를 영역(F/K/H/P/A)으로 바꿔 대체
      var doms = {};
      (t.normal_refs || []).forEach(function (nid) {
        var n = normalById[nid];
        if (!n) return;
        (n.body_parts || []).forEach(function (bp) { if (PART_DOMAIN[bp]) doms[PART_DOMAIN[bp]] = 1; });
      });
      (t.features || []).forEach(function (f) { if (doms[f.item.charAt(0)]) rel[f.item] = 1; });
    }
    var nHit = 0, nTot = 0;
    (t.features || []).forEach(function (f) {
      if (!rel[f.item]) return;
      var v = Number(items[f.item]) || 0;
      if (!(v > 0)) return;
      nTot += f.weight;
      if (matchCond(v, f.op, f.value)) nHit += f.weight;
    });
    var normalFit = nTot ? Math.round(100 * nHit / nTot) : 0;
    // sensation_fit (GS 임시)
    var weak = {};
    Object.keys(items).forEach(function (k) { if (items[k] > 0 && items[k] <= 3) weak[k] = 1; });
    var gsById = {};
    gsQuestions.forEach(function (q) { gsById[q.id] = q; });
    var sens = t.sensations || [], qOverlap = 0;
    sens.forEach(function (id) {
      var q = gsById[id];
      if (q && (q.score_items || []).some(function (it) { return weak[it]; })) qOverlap++;
    });
    var qRatio = sens.length ? qOverlap / sens.length : 0;
    var checkedIn = 0, checkedAll = 0;
    Object.keys(gsChecked).forEach(function (id) {
      var ck = gsChecked[id];
      if (ck && ck.checked !== false) { checkedAll++; if (sens.indexOf(id) >= 0) checkedIn++; }
    });
    var cRatio = checkedAll ? checkedIn / checkedAll : 0;
    var sensationFit = Math.round(100 * (0.7 * qRatio + 0.3 * cRatio));
    // score_fit — 보행점수 20항목 판단 커버리지
    var totalItems = 20;
    if (global.AG_SCORING && global.AG_SCORING.domains) {
      totalItems = global.AG_SCORING.domains.reduce(function (a, d) { return a + d.items.length; }, 0);
    }
    var judgeAll = 0;
    Object.keys(items).forEach(function (k) { if (items[k] > 0) judgeAll++; });
    var judgedFeat = (pick && pick.judgedCount) || 0;
    var featCount = (pick && pick.featureCount) || (t.features || []).length || 1;
    var scoreFit = Math.round(100 * (0.5 * (judgeAll / totalItems) + 0.5 * (judgedFeat / featCount)));
    var raw = 0.40 * patternFit + 0.25 * normalFit + 0.15 * sensationFit + 0.20 * scoreFit;
    return {
      score: Math.round(raw * 10) / 10,
      breakdown: { pattern_fit: patternFit, normal_fit: normalFit, sensation_fit: sensationFit, score_fit: scoreFit },
      weights: { pattern_fit: 0.40, normal_fit: 0.25, sensation_fit: 0.15, score_fit: 0.20 },
      provisional_sensation: true,
      normal_items_used: Object.keys(rel).length,
      note: 'pairing_score는 후보 정렬·설명용 보조 지표 — 화면의 판정 표시는 20항목 점수 합%와 영상 3단계 문구를 쓴다.'
    };
  }

  /* ===== 걸음 판단 100선(AGT) 순위·상태 =====
   *  '판정'(decided) — 기존 규칙 충족 (대표 유형)
   *  '1순위 유력 후보'(likely) — 판단 항목 ≥12/20이지만 대표 조건(일치 가중·1·2위 차) 미충족
   *  '보류'(hold) — 판단 항목 <12/20 (자료 부족) — 가장 가까운 1순위 후보만 제시 */
  function scenarioRank(res) {
    if (!res || !res.top || !res.top.length) return null;
    var pick = res.representative || res.top[0];
    var t = pick.type || {};
    var judgeable = (res.score && res.score.total) ? (res.score.total.judgeable || 0) : 0;
    var state = res.representative ? 'decided' : (judgeable >= 12 ? 'likely' : 'hold');
    var label = state === 'decided' ? '판정' : (state === 'likely' ? '1순위 유력 후보' : '보류');
    var no = t.no !== undefined ? t.no : (parseInt(String(pick.id).replace(/\D/g, ''), 10) || null);
    return {
      state: state, stateLabel: label, id: pick.id, no: no, name: pick.name,
      judgedCount: pick.judgedCount !== undefined ? pick.judgedCount : null,
      hitCount: pick.hitCount !== undefined ? pick.hitCount : null,
      featureCount: pick.featureCount !== undefined ? pick.featureCount : null,
      simLabel: simLabel(pick),
      headline: state === 'decided'
        ? ('걸음 판단 100선(AGT) 중 제' + no + '번 · ' + pick.id + ' 「' + pick.name + '」 — 판정')
        : (state === 'likely'
          ? ('걸음 판단 100선(AGT) 중 1순위 유력 후보 — 제' + no + '번 · ' + pick.id + ' 「' + pick.name + '」')
          : ('걸음 판단 100선(AGT) — 보류(판단 항목 ' + judgeable + '/20). 1순위 후보는 제' + no + '번 · ' + pick.id + ' 「' + pick.name + '」'))
    };
  }

  /* ===== 시나리오 벡터 (2026-12-27 추가 · 2026-12-28 3축 짝짓기로 확장): 정상 보행 기준(NORMAL-100) · 잘못된 패턴(GP-100) · 감각(GS-100, 임시) 세 축 융합 =====
   *  - ① 정상 기준 축 = 20항목 점수(5영역×4항목) + 후보 유형의 normal_refs(N-001~N-100) + principles(기존 호환)
   *  - ② 패턴 축 = AGT 후보 + patterns(GP-001~GP-100) + simLabel
   *  - ③ 감각 축 = sensations(GS-100 문항 3개, 임시 초안) — 체크 전에는 '확인 필요'
   *  - ④ pairing_score = 3축 + 보행점수 20항목 기여도(투명한 가중치) */
  function scenarioVector(judgeRes, gsChecked, walkItems, gsQuestions, normalItems, gpPatterns) {
    if (!judgeRes || !judgeRes.top || !judgeRes.top.length) return null;
    var sc = judgeRes.score;
    var pick = judgeRes.representative || judgeRes.top[0];
    var t = pick.type || {};
    gsChecked = gsChecked || {};
    walkItems = walkItems || [];
    gsQuestions = gsQuestions || [];
    normalItems = normalItems || ((global.AG_NORMAL && global.AG_NORMAL.items) || []);
    gpPatterns = gpPatterns || ((global.AG_GP && global.AG_GP.patterns) || []);
    var normalById = {};
    normalItems.forEach(function (n) { normalById[n.id] = n; });
    var gpById = {};
    gpPatterns.forEach(function (g) { gpById[g.id] = g; });
    function itemName(code) {
      var list = (global.AG_SCORING && global.AG_SCORING.domains) || [];
      for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].items.length; j++) if (list[i].items[j].code === code) return list[i].items[j].name;
      return code;
    }
    // ① 정상 보행 기준 축 — 영역별 맞음/엇갈림/어긋남
    var domains = sc.domains.map(function (d) {
      var weak = [], even = [], strong = [], unjudged = [];
      d.items.forEach(function (it) {
        if (!it.judged) unjudged.push(it.code);
        else if (it.value <= 2) weak.push({ code: it.code, name: it.name, value: it.value });
        else if (it.value === 3) even.push({ code: it.code, name: it.name, value: it.value });
        else strong.push({ code: it.code, name: it.name, value: it.value });
      });
      var label = d.status === '보류' ? (d.judgeable ? '보류(판단 항목 부족)' : '판단 불가') : (d.converted >= 80 ? '정상 기준에 가깝다' : (d.converted >= 60 ? '일부 엇갈림' : '어긋남'));
      return { code: d.code, name: d.name, converted: d.converted, raw: d.raw, max: d.max, judgeable: d.judgeable, count: d.count, status: d.status, label: label, weak: weak, even: even, strong: strong, unjudged: unjudged };
    });
    // 보행 100선 관점 — 후보 유형의 principles(명시적 링크)만
    var principles = (t.principles || []).map(function (no) {
      var w = null;
      for (var i = 0; i < walkItems.length; i++) if (walkItems[i].no === no) { w = walkItems[i]; break; }
      return { no: no, title: w ? w.title : ('보행 ' + no + '선'), oneLine: w ? (w.oneLine || '') : '' };
    });
    var weakAll = [];
    domains.forEach(function (d) { d.weak.forEach(function (x) { weakAll.push({ code: x.code, name: x.name, value: x.value, domain: d.name }); }); });
    // ① 정상 보행 패턴 100선(NORMAL-100) refs — 후보 유형의 normal_refs만 (원문 근거 / gp_link / inferred 임시 후보 표시)
    var refs = (t.normal_refs || []).map(function (nid) {
      var n = normalById[nid] || null;
      return {
        id: nid, no: n ? n.no : (parseInt(String(nid).replace(/\D/g, ''), 10) || null),
        title: n ? n.title : nid, core_summary: n ? n.core_summary : '',
        body_parts: n ? (n.body_parts || []) : [], phase: n ? n.phase : '',
        basis: (t.normal_ref_basis && t.normal_ref_basis[nid]) || 'principle'
      };
    });
    // ② 잘못된 보행 패턴 축 — 후보 유형의 patterns(GP)도 함께 해석
    var patternRefs = (t.patterns || []).map(function (gid) {
      var g = gpById[gid] || null;
      return { id: gid, name: g ? g.name : gid, definition: g ? g.definition : '', score_items: g ? (g.score_items || []) : [], problem_area: g ? g.problem_area : '', source: g ? g.source : '' };
    });
    var pattern = {
      id: pick.id, no: t.no !== undefined ? t.no : null, name: pick.name,
      decided: !!judgeRes.representative, status: judgeRes.status, reasons: judgeRes.reasons || [],
      judgedCount: pick.judgedCount !== undefined ? pick.judgedCount : null,
      hitCount: pick.hitCount !== undefined ? pick.hitCount : null,
      featureCount: pick.featureCount !== undefined ? pick.featureCount : null,
      simLabel: simLabel(pick), eligible: !!pick.eligible,
      refs: patternRefs, score_items: t.score_items || (t.features || []).map(function (f) { return f.item; }),
      alternatives: judgeRes.top.slice(1, 3).map(function (x) { return { id: x.id, name: x.name, simLabel: simLabel(x), raw: x.raw }; })
    };

    // ③ 감각 축(GS-100, 임시) — 후보 유형의 sensations 링크만, 사용자 체크 여부 반영
    var senses = (t.sensations || []).map(function (id) {
      var q = null;
      for (var i = 0; i < gsQuestions.length; i++) if (gsQuestions[i].id === id) { q = gsQuestions[i]; break; }
      var ck = gsChecked[id] || null;
      return { id: id, text: q ? q.text : '', category: q ? (q.category_name || '') : '', checked: !!ck, side: ck ? (ck.side || null) : null, provisional: true };
    });
    var checkedCount = senses.filter(function (s) { return s.checked; }).length;
    var sensation = { items: senses, checkedCount: checkedCount, total: senses.length, confirmed: checkedCount > 0, provisional: true, label: '신체감각 100선 (임시)' };

    // 확정도 — 근거를 그대로 합산(임의 가중 없음)
    var j = sc.total.judgeable || 0;
    var pc = pick.judgedCount || 0;
    var conf = (j >= 16 && judgeRes.representative && pc >= 5 && checkedCount >= 1) ? '높음'
      : (j >= 12 && (judgeRes.representative || pc >= 4) && checkedCount >= 1) ? '중간'
        : (j >= 12 && (judgeRes.representative || pc >= 4)) ? '낮음' : '낮음';
    var vp = verdictPct(sc.total);
    var basis = [
      '판정 ' + (vp === null ? '—' : vp + '%') + ' · ' + videoStage(j, sc.total.totalItems).label + ' (' + j + '/' + sc.total.totalItems + ' 항목 판단)',
      '걸음 판단 후보 ' + pick.id + ' — ' + pick.name,
      '감각 ' + (checkedCount ? (checkedCount + '/' + senses.length + ' 확인됨') : ('미확인(0/' + senses.length + ') — ③ 내가 느낀 걸음 검사에서 답'))
    ];
    var weakTxt = weakAll.length ? weakAll.map(function (x) { return x.name + ' ' + x.value + '점'; }).join(', ') : '두드러진 약점 항목 없음';
    var headline = '정상 보행 기준에서 ' + weakTxt + '이(가) 어긋나 있고, 패턴 후보는 걸음 판단 ' + (t.no !== undefined ? t.no : pick.id) + '번 「' + pick.name + '」, 감각은 ' + (checkedCount ? (checkedCount + '개 확인됨') : '아직 확인 전') + ' — 확정도 ' + conf + '.';
    var items = judgeRes.items || {};
    var pairing = pairingScore(t, pick, items, gsChecked, normalItems, gsQuestions);
    var rank = scenarioRank(judgeRes);
    return {
      normal: { score: sc.total, domains: domains, principles: principles, refs: refs, weak: weakAll },
      pattern: pattern, sensation: sensation, pairing: pairing, rank: rank,
      confidence: conf, basis: basis, headline: headline
    };
  }

  /* ===== 2026-12-28 네 방향 통합 결론 A · 통합 영상 B 짜맞춤 =====
   *  A = 왼쪽 옆모습(side-left) · 오른쪽 옆모습(side-right) · 뒷모습(rear) · 앞모습(front) 결과를 항목별로 합친 하나의 결론.
   *  B = 통합 영상(combined) 결과. A·B는 합산하지 않고 나란히 견준다.
   *  A 항목 합침 규칙(화면에도 같은 문장으로 적는다):
   *   1) 풋 1(F1) — 좌우 폭 항목이라 뒷모습·앞모습(주 채점) 값이 있으면 그 방향들의 산술평균(반올림)을 쓴다.
   *      뒷·앞 값이 없을 때만 왼쪽·오른쪽 옆모습의 '대략 판단(확신도 낮음)' 평균을 쓴다.
   *      (2027-01-02 안 C: 풋 2 F2 발 진행 방향은 옆모습에서 채점하지 않고 뒷모습·앞모습에서만 본다 — 여러 방향이 판단한 항목 규칙으로 평균한다.)
   *   2) 그 밖에 두 방향 이상이 판단한 항목(K3·H4·P2·P3·A1·A3·A4 등) — 판단한(점수 > 0) 방향 값의 산술평균(반올림).
   *   3) 한 방향만 보는 항목(F3·F4·K1·H1·H2·H3·K4는 옆모습 / K2·P1·P4·A2는 뒤·앞) — 그 방향 값. 같은 방향이 둘(왼·오른 옆모습, 뒤·앞)이면 평균.
   *   4) 판단한 방향이 없으면 0(판단 불가, 분모 제외) — 기존 12/20 미만 보류 규칙은 그대로다.
   *  A↔B 짜맞춤: 같은 항목 코드끼리 A 값과 B 값을 비교해 일치 / 다름 / A만 / B만으로 나눈다.
   *   다르면 확실도(방향 주 채점=중간, 옆 대략=낮음, 통합 구간 확신)를 비교해 어느 쪽이 더 확실한지 한 줄로 적는다.
   *   5점 척도에서 3점 이상 벌어진 항목이 2개 이상이면 경고를 띄운다. */
  var DIR_KEYS = ['side-left', 'side-right', 'rear', 'front'];
  var DIR_LABEL = { 'side-left': '왼쪽 옆모습', 'side-right': '오른쪽 옆모습', rear: '뒷모습', front: '앞모습', combined: '통합', side: '옆모습', all: '방향 제한 없음' };
  var DUAL_ITEMS = { F1: 1 }; // 좌우 폭 항목 — 뒤·앞 주 채점, 옆은 대략(확신도 낮음). F2는 2027-01-02부터 옆모습 제외(뒤·앞만)
  var CONF_RANK = { '높음': 3, '중간': 2, '낮음': 1 };
  function dirLabelOf(k) { return DIR_LABEL[k] || k; }
  function confRank(c) { return CONF_RANK[c] || 1; }
  function A_INTEG_RULE_TEXT() {
    return '합치는 규칙 — 풋 1(뒤꿈치 접촉 위치)은 뒷모습·앞모습(주 채점) 값의 평균을 우선하고, 그 값이 없을 때만 옆모습 대략 값의 평균을 씁니다. 풋 2(발 진행 방향)는 옆모습에서 채점하지 않고 뒷모습·앞모습에서만 봅니다. 그 밖에 여러 방향이 판단한 항목은 판단한 방향 값의 산술평균(반올림), 한 방향만 보는 항목은 그 방향 값입니다. 판단한 방향이 없으면 0(판단 불가)으로 분모에서 뺍니다. 판정 %는 20항목 점수 합을 100점 만점으로 환산한 값 그대로입니다(1~5점 × 20항목 = 100점).';
  }
  function itemConfForDir(snap, code, key) {
    var res = snap && snap.result;
    var ev = res && res.evidence && res.evidence[code];
    if (ev && ev.confidence && CONF_RANK[ev.confidence]) {
      return { label: ev.confidence, reason: ev.approx ? '옆에서 본 대략 판단' : '이 방향 주 채점' };
    }
    if (DUAL_ITEMS[code] && (key === 'side-left' || key === 'side-right' || key === 'side')) {
      return { label: '낮음', reason: '옆에서 본 대략 판단(풋 1은 뒤·앞이 주 채점)' };
    }
    return { label: '중간', reason: '이 방향 주 채점' };
  }
  /** 네 방향 스냅샷({key:{items,result,...}}) → A 통합 항목·출처 */
  function integrateDirections(snaps) {
    snaps = snaps || {};
    var dirs = DIR_KEYS.filter(function (k) { return !!snaps[k] && !!snaps[k].items; });
    var sc = global.AG_SCORING;
    var codes = [];
    if (sc && sc.domains) sc.domains.forEach(function (d) { d.items.forEach(function (it) { codes.push(it.code); }); });
    var items = {}, sources = {};
    codes.forEach(function (code) {
      items[code] = 0;
      var parts = [];
      dirs.forEach(function (k) {
        var v = Number(snaps[k].items[code]) || 0;
        if (!(v > 0)) return;
        var c = itemConfForDir(snaps[k], code, k);
        parts.push({ key: k, label: dirLabelOf(k), value: v, conf: c.label, confReason: c.reason });
      });
      if (!parts.length) return;
      var rule, use;
      if (DUAL_ITEMS[code]) {
        var main = parts.filter(function (p) { return p.key === 'rear' || p.key === 'front'; });
        var sideP = parts.filter(function (p) { return p.key === 'side-left' || p.key === 'side-right'; });
        use = main.length ? main : sideP;
        rule = main.length ? 'main' : 'approx';
      } else {
        use = parts;
        rule = parts.length > 1 ? 'average' : 'single';
      }
      var sum = 0; use.forEach(function (p) { sum += p.value; });
      var val = Math.max(1, Math.min(5, Math.round(sum / use.length)));
      items[code] = val;
      var confLabel = use.map(function (p) { return p.conf; }).sort(function (a, b) { return confRank(a) - confRank(b); })[0] || '중간';
      sources[code] = {
        code: code, value: val, rule: rule, used: use, parts: parts, conf: confLabel,
        label: use.map(function (p) { return p.label + ' ' + p.value; }).join(' + ') + (use.length > 1 ? ' → 평균 ' + val : ''),
        confReason: use.length > 1 ? ('방향 평균(' + use.map(function (p) { return p.label; }).join('·') + ')') : (use[0].confReason || '')
      };
    });
    var judged = codes.filter(function (c) { return items[c] > 0; }).length;
    return { items: items, sources: sources, dirs: dirs, dirCount: dirs.length, judged: judged, total: codes.length, rule: A_INTEG_RULE_TEXT() };
  }
  /** 통합 영상(B) 결과에서 항목별 확실도·기여 구간을 읽는다 */
  function bItemDetail(snap, code) {
    var b = snap && snap.items ? (Number(snap.items[code]) || 0) : 0;
    var res = snap && snap.result, an = res && res.analysis;
    var segs = (an && an.segments) || [];
    var contributors = [];
    segs.forEach(function (s) {
      if (s && s.ok && s.items && Number(s.items[code] || 0) > 0) {
        contributors.push({
          no: s.no, viewKey: s.view, value: Number(s.items[code]), conf: s.confidence || '낮음',
          label: (s.viewLabel || dirLabelOf(s.view)) + (s.view === 'front' ? '(걷어옴)' : s.view === 'rear' ? '(걷어감)' : '')
        });
      }
    });
    var ev = res && res.evidence && res.evidence[code];
    var conf = '낮음', reason = '통합 영상에서 판단 정보 없음';
    if (ev && ev.confidence && CONF_RANK[ev.confidence]) {
      conf = ev.confidence; reason = (ev.source === 'side' ? '통합 옆 구간 대략 판단' : '통합 구간 주 채점');
    } else if (contributors.length) {
      conf = contributors.map(function (c) { return c.conf; }).sort(function (a, b) { return confRank(b) - confRank(a); })[0] || '낮음';
      reason = contributors.map(function (c) { return c.label + ' ' + c.value; }).join(' · ');
      if (DUAL_ITEMS[code] && contributors.every(function (c) { return c.viewKey === 'side'; })) {
        conf = '낮음'; reason = '옆 구간 대략 판단 — ' + reason;
      }
    }
    return { value: b, conf: conf, confReason: reason, contributors: contributors };
  }
  /** A(네 방향 통합) ↔ B(통합 영상) 짜맞춤 — 같은 항목끼리 나란히 견주고 일치/다름/한쪽만 구분 */
  function compareAB(aSnaps, bSnap, scoring) {
    var A = integrateDirections(aSnaps);
    if (!A.dirCount || !bSnap || !bSnap.items) return null;
    var sc = scoring || global.AG_SCORING;
    var list = itemList(sc);
    var rows = [];
    list.forEach(function (it) {
      var code = it.code;
      var a = A.items[code] || 0;
      var bd = bItemDetail(bSnap, code);
      var b = bd.value || 0;
      if (!a && !b) return;
      var src = A.sources[code] || null;
      var row = { code: code, name: it.name, a: a, b: b, aSource: src, bDetail: bd, status: null, diff: null, magnitude: null, moreCertain: null, aConf: null, bConf: null, note: '' };
      if (a > 0 && b === 0) { row.status = 'a-only'; row.note = 'A만 판단 — 통합 영상 구간에서는 이 항목을 판단하지 못했습니다.'; }
      else if (a === 0 && b > 0) { row.status = 'b-only'; row.note = 'B만 판단 — 전체 방향 영상에서는 이 항목을 판단하지 못했습니다.'; }
      else if (a === b) { row.status = 'same'; row.note = '일치 (' + a + '점)'; }
      else {
        row.status = 'diff'; row.diff = b - a; row.magnitude = Math.abs(b - a);
        var aConf = (src && src.conf) || '중간';
        var bConf = bd.conf || '낮음';
        row.aConf = aConf; row.bConf = bConf;
        var ar = confRank(aConf), br = confRank(bConf);
        row.moreCertain = ar > br ? 'A' : (br > ar ? 'B' : '비슷');
        var aWhy = (src && src.confReason) || '';
        var bWhy = bd.confReason || '';
        row.note = (ar > br ? 'A가 더 확실' : (br > ar ? 'B가 더 확실' : '확실도 비슷 — 한쪽으로 정하기 어려움')) +
          ' (A ' + aConf + (aWhy ? ' · ' + aWhy : '') + ' / B ' + bConf + (bWhy ? ' · ' + bWhy : '') + ')';
      }
      rows.push(row);
    });
    var counts = { same: 0, diff: 0, aOnly: 0, bOnly: 0 };
    rows.forEach(function (r) {
      if (r.status === 'same') counts.same++; else if (r.status === 'diff') counts.diff++;
      else if (r.status === 'a-only') counts.aOnly++; else if (r.status === 'b-only') counts.bOnly++;
    });
    var big = rows.filter(function (r) { return r.status === 'diff' && r.magnitude >= 3; });
    var warn = big.length >= 2;
    return {
      aItems: A.items, aSources: A.sources, aDirs: A.dirs, aDirCount: A.dirCount,
      rows: rows, counts: counts,
      bigDiff: big.map(function (r) { return { code: r.code, name: r.name, a: r.a, b: r.b, diff: r.diff }; }),
      warn: warn,
      warnText: warn ? ('A와 B가 크게 다릅니다 — 5점 척도에서 3점 이상 벌어진 항목 ' + big.length + '개(' + big.map(function (r) { return r.code; }).join(', ') + '). 촬영 방향·길이·구간을 확인하고 두 결과를 함께 봐 주세요.') : '',
      rule: 'A는 전체 방향 결과를 항목별로 합친 값, B는 통합 영상에서 구간별로 판단한 값입니다. A와 B는 점수를 합산하지 않고 따로 병기합니다. 다르면 확실도(방향 주 채점=중간 · 옆 대략=낮음 · 통합 구간 확신)가 높은 쪽을 한 줄 주석으로 표시하고, 한쪽만 판단한 항목은 그대로 표시합니다. 3점 이상 벌어진 항목이 2개 이상이면 경고합니다.'
    };
  }

  global.AGEngine = {
    round1: round1, itemList: itemList, domainOf: domainOf, score: score, evalType: evalType,
    DIR_KEYS: DIR_KEYS, DIR_LABEL: DIR_LABEL, DUAL_ITEMS: DUAL_ITEMS, integrateDirections: integrateDirections, compareAB: compareAB, bItemDetail: bItemDetail, A_INTEG_RULE_TEXT: A_INTEG_RULE_TEXT,
    judge: judge, validateTypes: validateTypes, SIM_MIN_JUDGED: SIM_MIN_JUDGED, simLabel: simLabel,
    verdictPct: verdictPct, videoStage: videoStage,
    conclusionReasons: conclusionReasons, nextStep: nextStep, scenarioVector: scenarioVector,
    pairingScore: pairingScore, scenarioRank: scenarioRank,
    FB_CHANGES: FB_CHANGES, FB_TAGS: FB_TAGS, fbChangeLabel: fbChangeLabel, DOMAIN_PRINCIPLES: DOMAIN_PRINCIPLES,
    SIDE_OPTIONS: SIDE_OPTIONS, SIDE_METRIC: SIDE_METRIC, estimateGpSide: estimateGpSide,
    normalizeGpRecord: normalizeGpRecord, gpSideLine: gpSideLine
  };
})(typeof window !== 'undefined' ? window : globalThis);
