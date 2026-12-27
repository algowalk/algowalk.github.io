/* 알고 걷자 통합 보행분석 v1 — 랜드마크 → 걸음 사건 → 지표 → 20항목 점수
 *  영상/랜드마크는 브라우저 안에서만 처리한다. 각도·거리 수치는 참고 추정치다(진단 아님).
 */
(function (global) {
  'use strict';
  var LM = {
    NOSE: 0, L_EAR: 7, R_EAR: 8, L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14,
    L_WRIST: 15, R_WRIST: 16, L_HIP: 23, R_HIP: 24, L_KNEE: 25, R_KNEE: 26, L_ANKLE: 27, R_ANKLE: 28,
    L_HEEL: 29, R_HEEL: 30, L_FOOT_INDEX: 31, R_FOOT_INDEX: 32
  };
  var CORE_LM = [11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 7, 8, 15, 16];

  function deg(r) { return r * 180 / Math.PI; }
  function rad(d) { return d * Math.PI / 180; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function mean(a) { var s = 0; a.forEach(function (x) { s += x; }); return a.length ? s / a.length : 0; }
  function std(a) { if (!a.length) return 0; var m = mean(a); var s = 0; a.forEach(function (x) { s += (x - m) * (x - m); }); return Math.sqrt(s / a.length); }

  /* ---------- 평활화 ---------- */
  function smoothFrames(frames, alpha) {
    alpha = alpha || 0.45;
    var out = [], prev = null;
    frames.forEach(function (fr) {
      var lm = fr.landmarks.map(function (p, i) {
        if (!p) return null;
        if (!prev || !prev[i] || (p.visibility || 0) < 0.4) return { x: p.x, y: p.y, z: p.z || 0, visibility: p.visibility || 0 };
        var q = prev[i];
        return { x: q.x + alpha * (p.x - q.x), y: q.y + alpha * (p.y - q.y), z: (q.z || 0) + alpha * ((p.z || 0) - (q.z || 0)), visibility: p.visibility };
      });
      out.push({ t: fr.t, landmarks: lm });
      prev = lm;
    });
    return out;
  }

  function visibilityRate(frames) {
    var total = 0, vis = 0;
    frames.forEach(function (fr) {
      CORE_LM.forEach(function (i) {
        var p = fr.landmarks[i]; total++;
        if (p && (p.visibility === undefined ? 1 : p.visibility) >= 0.5) vis++;
      });
    });
    return total ? vis / total : 0;
  }

  /* ---------- 기하 ---------- */
  function segAngleFromDown(a, b) { // 벡터 a→b의 아래쪽 수직 기준 각(도, +면 진행방향 앞)
    return deg(Math.atan2(b.x - a.x, b.y - a.y));
  }
  function interiorAngle(a, b, c) { // b에서의 내각
    var v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: c.x - b.x, y: c.y - b.y };
    var d = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1);
    return deg(Math.acos(clamp(d, -1, 1)));
  }
  function footPitch(heel, toe) { // +면 발끝이 위(배굴), −면 발끝이 아래(저측굴)
    return deg(Math.atan2(heel.y - toe.y, Math.abs(toe.x - heel.x) || 1e-6));
  }

  /* ---------- 프레임별 시계열 ---------- */
  function buildSeries(frames) {
    var s = [];
    frames.forEach(function (fr, idx) {
      var p = fr.landmarks;
      function P(i) { return p[i] || { x: 0, y: 0, visibility: 0 }; }
      var hipL = P(LM.L_HIP), hipR = P(LM.R_HIP), shL = P(LM.L_SHOULDER), shR = P(LM.R_SHOULDER);
      var hip = { x: (hipL.x + hipR.x) / 2, y: (hipL.y + hipR.y) / 2 };
      var sh = { x: (shL.x + shR.x) / 2, y: (shL.y + shR.y) / 2 };
      var ear = { x: (P(LM.L_EAR).x + P(LM.R_EAR).x) / 2, y: (P(LM.L_EAR).y + P(LM.R_EAR).y) / 2 };
      var legs = {};
      [['L', LM.L_HIP, LM.L_KNEE, LM.L_ANKLE, LM.L_HEEL, LM.L_FOOT_INDEX, LM.L_WRIST, LM.L_SHOULDER, LM.L_ELBOW],
       ['R', LM.R_HIP, LM.R_KNEE, LM.R_ANKLE, LM.R_HEEL, LM.R_FOOT_INDEX, LM.R_WRIST, LM.R_SHOULDER, LM.R_ELBOW]].forEach(function (cfg) {
        var side = cfg[0], hp = P(cfg[1]), kn = P(cfg[2]), an = P(cfg[3]), he = P(cfg[4]), to = P(cfg[5]), wr = P(cfg[6]), sr = P(cfg[7]), er = P(cfg[8]);
        var crossK = (kn.x - hp.x) * (an.y - kn.y) - (kn.y - hp.y) * (an.x - kn.x);
        var kneeFlex = (180 - interiorAngle(hp, kn, an)) * (crossK >= 0 ? 1 : -1);
        var hipFlex = segAngleFromDown(hp, kn); // + 굴곡
        var trunk = segAngleFromDown(hip, sh); // 몸통 각(앞 +)
        var arm = deg(Math.atan2(wr.x - sr.x, wr.y - sr.y));
        legs[side] = {
          hip: hp, knee: kn, ankle: an, heel: he, toe: to, wrist: wr, shoulder: sr, elbow: er,
          kneeFlex: kneeFlex, hipFlex: hipFlex, footPitch: footPitch(he, to),
          ankleRelX: an.x - hip.x, ankleY: an.y,
          vis: Math.min(hp.visibility === undefined ? 1 : hp.visibility, kn.visibility === undefined ? 1 : kn.visibility, an.visibility === undefined ? 1 : an.visibility, he.visibility === undefined ? 1 : he.visibility)
        };
      });
      s.push({
        idx: idx, t: fr.t, hip: hip, sh: sh, ear: ear, trunkAngle: segAngleFromDown(hip, sh),
        headOffset: ear.x - sh.x,
        shoulderRelX: sh.x - hip.x,
        legs: legs,
        scale: Math.hypot(sh.x - hip.x, sh.y - hip.y) || 0.3 // 몸통 길이를 기준 척도로
      });
    });
    return s;
  }

  /* ---------- 걸음 사건 검출 ---------- */
  function detectContacts(series, side, fps) {
    var n = series.length;
    if (n < 8) return [];
    var arr = series.map(function (f) { return f.legs[side].ankleRelX; });
    var minDist = Math.max(3, Math.round(fps * 0.35));
    var cands = [];
    for (var i = 1; i < n - 1; i++) {
      var a = arr[i - 1], b = arr[i], c = arr[i + 1];
      if (b >= a && b >= c && (b > a || b > c)) {
        // 발이 앞쪽(양수)이고 지면 근처(하위 55%)일 때
        var ys = series.map(function (f) { return f.legs[side].ankleY; });
        var yMax = Math.max.apply(null, ys), yMin = Math.min.apply(null, ys);
        if (series[i].legs[side].ankleY > yMin + 0.45 * (yMax - yMin)) cands.push({ idx: i, value: b });
      }
    }
    // 가까운 피크 합치기
    cands.sort(function (p, q) { return q.value - p.value; });
    var picked = [];
    cands.forEach(function (c) {
      if (picked.every(function (p) { return Math.abs(p.idx - c.idx) >= minDist; })) picked.push(c);
    });
    picked.sort(function (p, q) { return p.idx - q.idx; });
    return picked.map(function (p) { return p.idx; });
  }

  function detectToeOffs(series, side, fps, contacts) {
    var arr = series.map(function (f) { return f.legs[side].ankleRelX; });
    var n = series.length, outs = [];
    contacts.forEach(function (c, k) {
      var end = k + 1 < contacts.length ? contacts[k + 1] : n - 1;
      var minI = c, minV = arr[c];
      for (var i = c; i <= end; i++) if (arr[i] < minV) { minV = arr[i]; minI = i; }
      if (minI > c + 1) outs.push(minI);
    });
    return outs;
  }

  function levelScore(v, cuts, lowerIsBetter) {
    // cuts: [c5, c4, c3, c2] 경계값 (lowerIsBetter=false면 v>=cuts[0]이 5점)
    cuts = cuts || [];
    if (v === null || v === undefined || isNaN(v)) return 0;
    if (lowerIsBetter) {
      if (v <= cuts[0]) return 5; if (v <= cuts[1]) return 4; if (v <= cuts[2]) return 3; if (v <= cuts[3]) return 2; return 1;
    }
    if (v >= cuts[0]) return 5; if (v >= cuts[1]) return 4; if (v >= cuts[2]) return 3; if (v >= cuts[3]) return 2; return 1;
  }

  /** 랜드마크 시퀀스에서 20항목 점수(0=판단불가)와 근거를 계산 */
  function analyzeFrames(frames, opts) {
    opts = opts || {};
    var view = opts.view || 'side';
    var fps = opts.fps || 30;
    var scoring = global.AG_SCORING;
    var sm = smoothFrames(frames, opts.alpha || 0.5);
    var series = buildSeries(sm);
    var visRate = visibilityRate(sm);
    var res = {
      ok: true, view: view, fps: fps, frames: frames.length, visibility: visRate,
      metrics: {}, items: {}, evidence: {}, events: {}
    };
    var itCodes = [];
    scoring.domains.forEach(function (d) { d.items.forEach(function (it) { itCodes.push(it.code); }); });
    itCodes.forEach(function (c) { res.items[c] = 0; res.evidence[c] = { score: 0, reason: '아직 계산하지 않음' }; });
    var viewSet = {};
    (scoring.views[view] || []).forEach(function (c) { viewSet[c] = true; });

    // 접지 사건
    var contactsL = detectContacts(series, 'L', fps), contactsR = detectContacts(series, 'R', fps);
    var allC = contactsL.map(function (i) { return { i: i, side: 'L' }; }).concat(contactsR.map(function (i) { return { i: i, side: 'R' }; })).sort(function (a, b) { return a.i - b.i; });
    res.events = { contactsL: contactsL, contactsR: contactsR, steps: allC.length };
    if (allC.length < 4 || contactsL.length < 2 || contactsR.length < 2) {
      res.ok = false; res.error = '걸음(뒤꿈치 접지)을 충분히 찾지 못했습니다 (접지 ' + allC.length + '회). 전신이 화면에 꽉 차게, 옆모습이나 뒷모습으로 5~10걸음 다시 찍어 주세요.';
      return res;
    }
    var toeL = detectToeOffs(series, 'L', fps, contactsL), toeR = detectToeOffs(series, 'R', fps, contactsR);

    function at(field, side, idx) { return series[idx].legs[side][field]; }

    // --- 접지 이벤트별 측정 ---
    function collectSide(side, contacts, toeOffs) {
      var per = [];
      contacts.forEach(function (c, k) {
        var to = toeOffs[k] !== undefined ? toeOffs[k] : Math.min(series.length - 1, c + Math.round(fps * 0.35));
        var stanceLen = Math.max(1, to - c);
        var kneePeak = 0, kneePeakI = c, extMin = 999, hipMin = 999, hipAccept = [], pitchC = at('footPitch', side, c);
        for (var i = c; i <= to; i++) {
          var kf = at('kneeFlex', side, i);
          if (kf > kneePeak) { kneePeak = kf; kneePeakI = i; }
          if (kf < extMin) extMin = kf;
          var hf = at('hipFlex', side, i);
          if (hf < hipMin) hipMin = hf;
        }
        var loadEnd = Math.min(to, c + Math.max(1, Math.round(stanceLen * 0.3)));
        var kneeLoad = 0;
        for (var j = c; j <= loadEnd; j++) kneeLoad = Math.max(kneeLoad, at('kneeFlex', side, j));
        // 15% 지점 고관절 굴곡(수용)
        var aIdx = Math.min(to, c + Math.round(stanceLen * 0.15));
        per.push({
          c: c, to: to, stanceLen: stanceLen, pitchContact: pitchC,
          pitchToeOff: at('footPitch', side, to), kneeLoad: kneeLoad, kneePeakAll: kneePeak,
          extMin: extMin, hipContact: at('hipFlex', side, c), hipAccept: at('hipFlex', side, aIdx), hipMin: hipMin
        });
      });
      return per;
    }
    var perL = collectSide('L', contactsL, toeL), perR = collectSide('R', contactsR, toeR);
    var allPer = perL.concat(perR);

    function avgPer(field) { return mean(allPer.map(function (p) { return p[field]; })); }
    function setItem(code, val, reason, metric) {
      if (!viewSet[code]) { res.items[code] = 0; res.evidence[code] = { score: 0, reason: '이 촬영 방향(' + view + ')에서는 판단 불가 — 추가 영상 필요' }; return; }
      if (visRate < 0.75) { res.items[code] = 0; res.evidence[code] = { score: 0, reason: '핵심 관절 가시율이 75% 미만(' + Math.round(visRate * 100) + '%)이라 판단 불가' }; return; }
      val = clamp(Math.round(val), 0, 5);
      res.items[code] = val;
      res.evidence[code] = { score: val, reason: reason, metric: metric };
    }

    // F1 뒤꿈치 접촉 위치 — 접지 순간 발끝이 위로 들려 있는가
    var pitchC = avgPer('pitchContact');
    res.metrics.footPitchAtContactDeg = Math.round(pitchC * 10) / 10;
    var sF1 = levelScore(pitchC, [8, 5, 2, -1]);
    setItem('F1', sF1, '접지 순간 발끝 들림 ' + res.metrics.footPitchAtContactDeg + '° (뒤꿈치 먼저 닿을수록 높음)', res.metrics.footPitchAtContactDeg);

    // F2 발 진행 방향 — 옆모습에서는 판단 불가(뒷면/정면 필요) → viewSet 처리
    setItem('F2', 3, '발끝이 진행 방향과 나란한지(정면·뒷면에서 판단)', null);

    // F3 발바닥 압력 이동 — 접지→토오프까지 발목의 전방 이동 거리와 발 각도 전환
    var travel = allPer.map(function (p, k) {
      var side = k < perL.length ? 'L' : 'R';
      var c = p.c, to = p.to;
      var dx = at('ankleRelX', side, to) - at('ankleRelX', side, c);
      var dp = Math.abs(p.pitchContact) + Math.abs(p.pitchToeOff);
      return { dx: dx, dp: dp };
    });
    var roll = mean(travel.map(function (x) { return x.dp; }));
    res.metrics.pressureRollDeg = Math.round(roll * 10) / 10;
    var sF3 = levelScore(roll, [18, 12, 7, 3]);
    setItem('F3', sF3, '접지~토오프 사이 발 각도 전환 폭 ' + res.metrics.pressureRollDeg + '° (클수록 압력 이동이 이어짐)', res.metrics.pressureRollDeg);

    // F4 토오프 방향 — 토오프 순간 발끝이 아래로(저측굴) 향하는가
    var pitchTo = -avgPer('pitchToeOff');
    res.metrics.toeOffPlantarDeg = Math.round(pitchTo * 10) / 10;
    setItem('F4', levelScore(pitchTo, [10, 6, 3, 0]), '토오프 순간 발끝 아래 방향 ' + res.metrics.toeOffPlantarDeg + '°', res.metrics.toeOffPlantarDeg);

    // K1 입각기 초반 무릎 굴곡
    var kneeLoad = avgPer('kneeLoad');
    res.metrics.kneeLoadingFlexDeg = Math.round(kneeLoad * 10) / 10;
    var sK1 = kneeLoad >= 8 && kneeLoad <= 22 ? 5 : (kneeLoad >= 6 && kneeLoad < 8 ? 4 : (kneeLoad >= 4 && kneeLoad < 6 ? 3 : (kneeLoad >= 2 && kneeLoad < 4 ? 2 : 1)));
    if (kneeLoad > 28) sK1 = 2;
    setItem('K1', sK1, '접지 후 초반 무릎 굽힘 ' + res.metrics.kneeLoadingFlexDeg + '° (참고 8~20°)', res.metrics.kneeLoadingFlexDeg);

    // K2 무릎 정렬 — 옆모습은 판단 불가(정면·뒷면에서 판단)
    setItem('K2', 3, '무릎이 안쪽으로 무너지지 않는지(정면·뒷면에서 판단)', null);

    // K3 좌우 무릎 리듬 차이
    var kl = mean(perL.map(function (p) { return p.kneeLoad; })), kr = mean(perR.map(function (p) { return p.kneeLoad; }));
    var diffK = Math.abs(kl - kr) / (Math.max(kl, kr, 1e-6));
    res.metrics.kneeRhythmDiffPct = Math.round(diffK * 1000) / 10;
    setItem('K3', levelScore(diffK, [0.1, 0.2, 0.3, 0.45], true), '좌우 무릎 굽힘 차이 ' + res.metrics.kneeRhythmDiffPct + '%', res.metrics.kneeRhythmDiffPct);

    // K4 무릎 보상 여부 — 과신전(음의 굴곡) 또는 과도한 굽힘
    var extMin = avgPer('extMin'); // 최소 무릎 굴곡값(음수면 과신전)
    var hyper = Math.max(0, -extMin);
    res.metrics.kneeHyperExtensionDeg = Math.round(hyper * 10) / 10;
    setItem('K4', levelScore(hyper, [2, 4, 6, 10], true), '지지기 무릎 과신전 ' + res.metrics.kneeHyperExtensionDeg + '°', res.metrics.kneeHyperExtensionDeg);

    // H1 지지발 위로 중심이 올라가는가(접지 때 고관절 굴곡)
    var hipC = avgPer('hipContact');
    res.metrics.hipFlexAtContactDeg = Math.round(hipC * 10) / 10;
    var sH1 = hipC >= 12 && hipC <= 28 ? 5 : (hipC >= 8 && hipC < 12 ? 4 : (hipC >= 4 && hipC < 8 ? 3 : (hipC >= 0 && hipC < 4 ? 2 : 1)));
    setItem('H1', sH1, '접지 순간 고관절 굴곡 ' + res.metrics.hipFlexAtContactDeg + '° (참고 12~28°)', res.metrics.hipFlexAtContactDeg);

    // H2 고관절이 몸을 받는가(초기 지지 고관절 굴곡 유지)
    var hipA = avgPer('hipAccept');
    res.metrics.hipFlexAtLoadingDeg = Math.round(hipA * 10) / 10;
    setItem('H2', levelScore(hipA, [8, 5, 2, 0]), '초기 지지 고관절 굴곡 ' + res.metrics.hipFlexAtLoadingDeg + '°', res.metrics.hipFlexAtLoadingDeg);

    // H3 고관절 신전 흐름(지지기 후반 최대 신전)
    var hipExt = -avgPer('hipMin');
    res.metrics.hipExtensionMaxDeg = Math.round(hipExt * 10) / 10;
    setItem('H3', levelScore(hipExt, [10, 6, 3, 0]), '지지기 후반 고관절 신전 ' + res.metrics.hipExtensionMaxDeg + '° (참고 10° 이상)', res.metrics.hipExtensionMaxDeg);

    // H4 좌우 체중수용 차이(지지 시간)
    var stL = mean(perL.map(function (p) { return p.stanceLen; })), stR = mean(perR.map(function (p) { return p.stanceLen; }));
    var diffSt = Math.abs(stL - stR) / Math.max(stL, stR, 1e-6);
    res.metrics.stanceTimeDiffPct = Math.round(diffSt * 1000) / 10;
    setItem('H4', levelScore(diffSt, [0.05, 0.1, 0.15, 0.25], true), '좌우 지지 시간 차이 ' + res.metrics.stanceTimeDiffPct + '%', res.metrics.stanceTimeDiffPct);

    // P1 골반 좌우 흔들림 — 측면에서는 판단 못 함(뒷면에서 판단)
    setItem('P1', 3, '골반 좌우 높이·빠짐(뒷면에서 판단)', null);

    // P2 중심이동의 부드러움 — 걸음 길이 변동계수
    var stepXs = allC.map(function (c) { return series[c.i].legs[c.side].ankleRelX; });
    var stepLen = [];
    for (var si = 1; si < allC.length; si++) {
      stepLen.push(Math.abs(series[allC[si].i].legs[allC[si].side].ankle.x - series[allC[si - 1].i].legs[allC[si - 1].side].ankle.x));
    }
    var cv = std(stepLen) / (mean(stepLen) || 1e-6);
    res.metrics.stepLengthCV = Math.round(cv * 1000) / 10;
    setItem('P2', levelScore(cv, [0.05, 0.09, 0.14, 0.2], true), '한 걸음 길이 변동 ' + res.metrics.stepLengthCV + '%', res.metrics.stepLengthCV);

    // P3 골반과 몸통의 연결 — 어깨-골반 앞뒤 위상 변화 진폭
    var shRel = series.map(function (f) { return f.shoulderRelX; });
    var shAmp = std(shRel) * Math.SQRT2;
    res.metrics.trunkRotationAmp = Math.round(shAmp * 1000) / 1000;
    setItem('P3', levelScore(shAmp, [0.03, 0.02, 0.012, 0.005]), '어깨-골반 앞뒤 교차 진폭 ' + res.metrics.trunkRotationAmp, res.metrics.trunkRotationAmp);

    // P4 회전 리듬 — 측면에서는 판단 못 함(뒷면/정면에서 판단)
    setItem('P4', 3, '골반과 흉곽의 교차 회전(뒷면·정면에서 판단)', null);

    // A1 머리 중심선 — 귀가 어깨 중심보다 앞으로 나온 정도(몸통 길이 기준 비율)
    var headOffs = series.map(function (f) { return f.headOffset / (f.scale || 0.3); });
    var headMean = mean(headOffs);
    res.metrics.headForwardRatio = Math.round(headMean * 1000) / 1000;
    setItem('A1', levelScore(headMean, [0.06, 0.12, 0.2, 0.3], true), '머리(귀)가 어깨보다 앞으로 나온 비율 ' + res.metrics.headForwardRatio, res.metrics.headForwardRatio);

    // A2 어깨 높이와 긴장 — 옆모습 판단 불가(정면·뒷면)
    setItem('A2', 3, '좌우 어깨 높이와 긴장(뒷면·정면에서 판단)', null);

    // A3 팔 흔들림 — 손목 앞뒤 진폭(좌우 차이)
    function wristRange(wristIdx) {
      var xs = series.map(function (f) { return (f.legs.L.wrist && wristIdx === 'L' ? f.legs.L.wrist.x : f.legs.R.wrist.x); });
      return Math.max.apply(null, xs) - Math.min.apply(null, xs);
    }
    var wrL = wristRange('L'), wrR = wristRange('R');
    var armDiff = Math.abs(wrL - wrR) / Math.max(wrL, wrR, 1e-6);
    res.metrics.armSwingRange = Math.round(Math.max(wrL, wrR) * 1000) / 1000;
    res.metrics.armSwingDiffPct = Math.round(armDiff * 1000) / 10;
    var armS = armDiff <= 0.2 && Math.max(wrL, wrR) >= 0.05 ? 5 : (armDiff <= 0.3 ? 4 : (armDiff <= 0.45 ? 3 : (armDiff <= 0.6 ? 2 : 1)));
    setItem('A3', armS, '팔 흔들기 진폭 ' + res.metrics.armSwingRange + ' · 좌우 차 ' + res.metrics.armSwingDiffPct + '%', res.metrics.armSwingDiffPct);

    // A4 상체 리듬 — 몸통 앞뒤 흔들림 진폭
    var trRel = series.map(function (f) { return f.trunkAngle; });
    var trAmp = std(trRel);
    res.metrics.trunkRhythmAmpDeg = Math.round(trAmp * 10) / 10;
    setItem('A4', levelScore(trAmp, [3, 5, 7, 10], true), '몸통 각도 흔들림 ' + res.metrics.trunkRhythmAmpDeg + '°', res.metrics.trunkRhythmAmpDeg);

    // 좌우 비교 지표(부호 있는 왼쪽/오른쪽 값) — GP(관찰 패턴) 위치 속성(side)의 초기 추정 근거.
    // 관찰자(치료사)가 언제든 다른 버튼으로 고칠 수 있는 참고값이다(진단 아님).
    function sideAvg(per, fn) { return mean(per.map(fn)); }
    function r1x(v) { return Math.round(v * 10) / 10; }
    function wristRelRange(side) {
      var xs = series.map(function (f) { return f.legs[side].wrist.x - f.legs[side].shoulder.x; });
      return Math.max.apply(null, xs) - Math.min.apply(null, xs);
    }
    res.sideCompare = {
      heelPitch: { L: r1x(sideAvg(perL, function (p) { return p.pitchContact; })), R: r1x(sideAvg(perR, function (p) { return p.pitchContact; })) },
      footRoll: { L: r1x(sideAvg(perL, function (p) { return Math.abs(p.pitchContact) + Math.abs(p.pitchToeOff); })), R: r1x(sideAvg(perR, function (p) { return Math.abs(p.pitchContact) + Math.abs(p.pitchToeOff); })) },
      toeOffPitch: { L: r1x(-sideAvg(perL, function (p) { return p.pitchToeOff; })), R: r1x(-sideAvg(perR, function (p) { return p.pitchToeOff; })) },
      kneeLoad: { L: r1x(kl), R: r1x(kr) },
      kneeHyperExt: { L: r1x(Math.max(0, -Math.min.apply(null, perL.map(function (p) { return p.extMin; })))), R: r1x(Math.max(0, -Math.min.apply(null, perR.map(function (p) { return p.extMin; })))) },
      hipContact: { L: r1x(sideAvg(perL, function (p) { return p.hipContact; })), R: r1x(sideAvg(perR, function (p) { return p.hipContact; })) },
      hipAccept: { L: r1x(sideAvg(perL, function (p) { return p.hipAccept; })), R: r1x(sideAvg(perR, function (p) { return p.hipAccept; })) },
      hipExtension: { L: r1x(-sideAvg(perL, function (p) { return p.hipMin; })), R: r1x(-sideAvg(perR, function (p) { return p.hipMin; })) },
      stanceLen: { L: r1x(stL), R: r1x(stR) },
      armSwing: { L: Math.round(wristRelRange('L') * 1000) / 1000, R: Math.round(wristRelRange('R') * 1000) / 1000 }
    };

    res.contacts = allC.length;
    res.cadence = Math.round(60 / ((allC[allC.length - 1].i - allC[0].i) / Math.max(1, allC.length - 1) / fps));
    return res;
  }

  /* ========== 합성 랜드마크 시퀀스(검증·데모용) ========== */
  function makeSyntheticGait(profile) {
    var p = Object.assign({
      fps: 30, duration: 6, cycleHz: 1.0, visibility: 0.95,
      heelFirstDeg: 10, pressureRoll: 1, toeOffDeg: 14, kneeLoadDeg: 14, kneeAsym: 0.05,
      hyperExtDeg: 0, hipContactDeg: 20, hipAcceptDeg: 10, hipExtDeg: 12, stanceAsym: 0.05,
      stepCv: 0.04, shoulderHipCoupling: 0.9, headForward: 0.02, armSwingAmp: 0.06, armAsym: 0.05,
      trunkOscDeg: 2, trunkLeanDeg: 6
    }, profile || {});
    var frames = [];
    var n = Math.round(p.fps * p.duration);
    var L1 = 0.24, L2 = 0.24, L3 = 0.09, trunkLen = 0.30, neckLen = 0.06, headLen = 0.07;
    var upperArm = 0.17, foreArm = 0.16;
    var sL = 0.62 * (1 + p.stanceAsym / 2), sR = 0.62 * (1 - p.stanceAsym / 2);

    function legPose(side, q, cycleIdx) {
      var s = side === 'L' ? sL : sR;
      var kScale = side === 'L' ? (1 + p.kneeAsym / 2) : (1 - p.kneeAsym / 2);
      var hip, knee, pitch;
      if (q < s) {
        var qn = q / s;
        if (qn < 0.15) hip = p.hipContactDeg + (p.hipAcceptDeg - p.hipContactDeg) * (qn / 0.15);
        else if (qn < 0.8) hip = p.hipAcceptDeg + (-p.hipExtDeg - p.hipAcceptDeg) * ((qn - 0.15) / 0.65);
        else hip = -p.hipExtDeg * 0.9;
        if (qn < 0.12) knee = 5 + (p.kneeLoadDeg * kScale - 5) * (qn / 0.12);
        else if (qn < 0.5) knee = p.kneeLoadDeg * kScale + (-p.hyperExtDeg - p.kneeLoadDeg * kScale) * ((qn - 0.12) / 0.38);
        else knee = -p.hyperExtDeg + (28 - (-p.hyperExtDeg)) * ((qn - 0.5) / 0.5);
        if (qn < 0.15) pitch = p.heelFirstDeg * (1 - qn / 0.15);
        else if (qn < 0.75) pitch = 0;
        else pitch = -p.toeOffDeg * ((qn - 0.75) / 0.25);
      } else {
        var q2 = (q - s) / (1 - s);
        hip = -p.hipExtDeg * 0.9 + (p.hipContactDeg + p.hipExtDeg * 0.9) * q2;
        if (q2 < 0.45) knee = 28 + (55 - 28) * (q2 / 0.45);
        else knee = 55 + (5 - 55) * ((q2 - 0.45) / 0.55);
        pitch = -p.toeOffDeg + (p.heelFirstDeg + p.toeOffDeg) * Math.min(1, q2 * 1.4);
      }
      return { hip: hip, knee: knee, pitch: pitch };
    }

    var stepMulPerCycle = [1, 1 + p.stepCv, 1 - p.stepCv * 0.8, 1 + p.stepCv * 0.5];
    var hipX = 0.5, hipY = 0.55;
    for (var f = 0; f < n; f++) {
      var t = f / p.fps;
      var ph = (t * p.cycleHz) % 1;
      var cycleIdx = Math.floor(t * p.cycleHz) % stepMulPerCycle.length;
      var lm = [];
      for (var k = 0; k < 33; k++) lm.push({ x: 0, y: 0, z: 0, visibility: 0 });

      var bob = 0.012 * Math.cos(4 * Math.PI * ph);
      // 몸통 기울기(앞 +) + 앞뒤 리듬 흔들림
      var trunk = p.trunkLeanDeg + p.trunkOscDeg * Math.sin(2 * Math.PI * ph);
      var hipPt = { x: hipX + p.stepCv * 0.01 * Math.sin(2 * Math.PI * ph), y: hipY + bob };
      var shPt = { x: hipPt.x + trunkLen * Math.sin(rad(trunk)), y: hipPt.y - trunkLen * Math.cos(rad(trunk)) };
      // 어깨-골반 교차(앞뒤) 이동
      var rot = p.shoulderHipCoupling * 0.03 * Math.cos(2 * Math.PI * ph);
      shPt.x += rot;
      // 머리
      var headTilt = trunk * 0.4;
      var headPt = { x: shPt.x + neckLen * Math.sin(rad(headTilt)) + p.headForward, y: shPt.y - neckLen * Math.cos(rad(headTilt)) };
      var earPt = { x: headPt.x + p.headForward * 0.4, y: headPt.y };

      // 좌우 다리 (L: phase, R: phase+0.5)
      var legs = { L: legPose('L', ph % 1, cycleIdx), R: legPose('R', (ph + 0.5) % 1, cycleIdx) };
      // 걸음 길이 변동(중심 이동 부드러움 시험용): 사이클마다 고관절 진폭을 조금씩 바꾼다
      var mul = stepMulPerCycle[cycleIdx];
      legs.L.hip *= mul; legs.R.hip *= mul;
      // 좌우 미세 오프셋(2D 측면에서 두 다리 구분용)
      [['L', 0], ['R', -0.006]].forEach(function (cfg) {
        var side = cfg[0], off = cfg[1];
        var lp = legs[side];
        var thighAng = rad(lp.hip);
        var shankAng = rad(lp.hip - lp.knee);
        var knee = { x: hipPt.x + off + L1 * Math.sin(thighAng), y: hipPt.y + L1 * Math.cos(thighAng) };
        var ankle = { x: knee.x + L2 * Math.sin(shankAng), y: knee.y + L2 * Math.cos(shankAng) };
        var heel = { x: ankle.x - 0.01, y: ankle.y + 0.012 };
        var toe = { x: heel.x + L3 * Math.cos(rad(lp.pitch)), y: heel.y - L3 * Math.sin(rad(lp.pitch)) };
        var idx = side === 'L' ? [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE, LM.L_HEEL, LM.L_FOOT_INDEX] : [LM.R_HIP, LM.R_KNEE, LM.R_ANKLE, LM.R_HEEL, LM.R_FOOT_INDEX];
        function put(i, pt, v) { lm[i] = { x: pt.x, y: pt.y, z: 0, visibility: v === undefined ? p.visibility : v }; }
        put(idx[0], { x: hipPt.x + off, y: hipPt.y });
        put(idx[1], knee);
        put(idx[2], ankle);
        put(idx[3], heel);
        put(idx[4], toe);
        // 팔: 같은 쪽 다리와 반대 위상(반대쪽 다리와 함께)
        var armSwingSide = side === 'L' ? (p.armSwingAmp * (1 + p.armAsym / 2)) : (p.armSwingAmp * (1 - p.armAsym / 2));
        var armAng = 10 + (side === 'L' ? -1 : 1) * 0 + (armSwingSide * 300) * Math.cos(2 * Math.PI * (ph + (side === 'L' ? 0.5 : 0)));
        var sh = { x: shPt.x + (side === 'L' ? -0.01 : 0.01), y: shPt.y };
        var elbow = { x: sh.x + upperArm * Math.sin(rad(armAng)), y: sh.y + upperArm * Math.cos(rad(armAng)) };
        var wrist = { x: elbow.x + foreArm * Math.sin(rad(armAng + 15)), y: elbow.y + foreArm * Math.cos(rad(armAng + 15)) };
        var i2 = side === 'L' ? [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST] : [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST];
        put(i2[0], sh); put(i2[1], elbow); put(i2[2], wrist);
      });
      lm[LM.NOSE] = { x: headPt.x + 0.02, y: headPt.y, z: 0, visibility: p.visibility };
      lm[LM.L_EAR] = { x: earPt.x - 0.005, y: earPt.y, z: 0, visibility: p.visibility };
      lm[LM.R_EAR] = { x: earPt.x + 0.005, y: earPt.y, z: 0, visibility: p.visibility };
      frames.push({ t: t, landmarks: lm });
    }
    return frames;
  }

  global.AGFeatures = {
    LM: LM, smoothFrames: smoothFrames, visibilityRate: visibilityRate,
    buildSeries: buildSeries, detectContacts: detectContacts, analyzeFrames: analyzeFrames,
    makeSyntheticGait: makeSyntheticGait, levelScore: levelScore
  };
})(typeof window !== 'undefined' ? window : globalThis);
