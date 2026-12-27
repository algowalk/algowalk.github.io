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
    var hitW = 0, totalW = 0, raw = 0, coreOk = true, coreJudge = true, evidence = [], hitCount = 0;
    t.features.forEach(function (f) {
      var v = Number(items[f.item]) || 0;
      var r = matchCond(v, f.op, f.value);
      var w = f.weight;
      if (r === null) {
        if (f.role === 'core') coreJudge = false;
        evidence.push({ item: f.item, op: f.op, value: f.value, actual: v, role: f.role, weight: w, matched: null, judged: false });
        return;
      }
      totalW += w;
      var matched = !!r;
      if (matched) { hitW += w; raw += w; hitCount++; }
      else { raw -= w; if (f.role === 'core') coreOk = false; }
      evidence.push({ item: f.item, op: f.op, value: f.value, actual: v, role: f.role, weight: w, matched: matched, judged: true });
    });
    var eligible = coreOk && coreJudge && t.features.some(function (f) { return f.role === 'core'; });
    var sim = totalW ? Math.round(100 * hitW / totalW) : 0;
    return { eligible: eligible, raw: raw, hitWeight: hitW, totalWeight: totalW, similarity: sim, hitCount: hitCount, evidence: evidence };
  }

  /** 복합 유형 판정: 대표 / 후보 / 보류 */
  function judge(items, types, scoring) {
    types = types || global.AG_AGT.types;
    scoring = scoring || global.AG_SCORING;
    var sc = score(items, scoring);
    var rows = types.map(function (t) {
      var e = evalType(t, items);
      return { id: t.id, name: t.name, eligible: e.eligible, raw: e.raw, hitWeight: e.hitWeight, totalWeight: e.totalWeight, similarity: e.similarity, hitCount: e.hitCount, evidence: e.evidence, type: t };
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
      status: decided ? '대표' : '보류', reasons: reasons, score: sc,
      top: top, representative: decided ? top[0] : null, candidates: candidates,
      margin: margin, ranked: ranked.slice(0, 10)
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
      chosen: { id: pick.id, no: t.no !== undefined ? t.no : (parseInt(String(pick.id).replace(/\D/g, ''), 10) || null), name: pick.name, similarity: pick.similarity },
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
    '발·발목 접지': ['발·발목 접지'], '무릎': ['무릎', '발·발목 접지'],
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

  /* ===== 잘못된 보행패턴(GP) 위치 속성(side: 왼쪽/오른쪽/양쪽) — 관찰·분석(치료사) 기록 ===== */
  var SIDE_OPTIONS = ['왼쪽', '오른쪽', '양쪽'];
  // 채점 항목 코드 → 영상 좌우 비교 지표(analysis.sideCompare) 대응표
  var SIDE_METRIC = {
    F1: { key: 'heelPitch', label: '접지 때 뒤꿈치 들림', unit: '°', worse: 'low', absMin: 3, relMin: 0.25 },
    F3: { key: 'footRoll', label: '발바닥 압력 전환 폭', unit: '°', worse: 'low', relMin: 0.2 },
    F4: { key: 'toeOffPitch', label: '토오프 발끝 아래 방향', unit: '°', worse: 'low', absMin: 3, relMin: 0.2 },
    K1: { key: 'kneeLoad', label: '초기 지지 무릎 굽힘', unit: '°', worse: 'range', lo: 8, hi: 20, absMin: 3 },
    K4: { key: 'kneeHyperExt', label: '무릎 과신전', unit: '°', worse: 'high', absMin: 2 },
    H1: { key: 'hipContact', label: '접지 때 고관절 굽힘', unit: '°', worse: 'low', absMin: 3 },
    H2: { key: 'hipAccept', label: '초기 지지 고관절 굽힘', unit: '°', worse: 'low', absMin: 2 },
    H3: { key: 'hipExtension', label: '지지기 후반 고관절 신전', unit: '°', worse: 'low', absMin: 3 },
    H4: { key: 'stanceLen', label: '지지 시간', unit: '프레임', bilateral: true, relMin: 0.1 },
    K3: { key: 'kneeLoad', label: '무릎 굽힘 좌우 차이', unit: '°', bilateral: true, relMin: 0.2 },
    A3: { key: 'armSwing', label: '팔 흔들기 진폭', unit: '', worse: 'low', relMin: 0.2 }
  };
  function sideValTxt(v, unit) { return unit ? (Math.round(v * 10) / 10) + unit : String(Math.round(v * 1000) / 1000); }
  function normSide(v) { return SIDE_OPTIONS.indexOf(v) >= 0 ? v : null; }

  /** 영상 분석의 좌우 비교 지표(sideCompare)에서 GP 패턴 위치(side) 초기값을 추정한다.
   *  근거가 약하면 null(비워 둠). 관찰자(치료사)가 언제든 다른 버튼으로 고친다. */
  function estimateGpSide(pattern, sideCompare) {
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
      out[id] = e;
    });
    return out;
  }
  /** 기록·비교 표시용 한 줄(예: "GP-001 왼쪽 · GP-009 양쪽"). 없으면 빈 문자열. */
  function gpSideLine(gp) {
    var o = normalizeGpRecord(gp), ks = Object.keys(o);
    return ks.map(function (id) { return id + ' ' + (o[id].side || '위치 미선택'); }).join(' · ');
  }

  global.AGEngine = {
    round1: round1, itemList: itemList, domainOf: domainOf, score: score, evalType: evalType,
    judge: judge, validateTypes: validateTypes,
    conclusionReasons: conclusionReasons, nextStep: nextStep,
    FB_CHANGES: FB_CHANGES, FB_TAGS: FB_TAGS, fbChangeLabel: fbChangeLabel, DOMAIN_PRINCIPLES: DOMAIN_PRINCIPLES,
    SIDE_OPTIONS: SIDE_OPTIONS, SIDE_METRIC: SIDE_METRIC, estimateGpSide: estimateGpSide,
    normalizeGpRecord: normalizeGpRecord, gpSideLine: gpSideLine
  };
})(typeof window !== 'undefined' ? window : globalThis);
