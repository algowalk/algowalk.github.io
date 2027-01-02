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
  var VIEW_NAME = { side: '옆모습', rear: '뒷모습', front: '정면', combined: '통합 모드' };
  // 시상면(옆모습) 각도 기하(hipFlex·footPitch·kneeFlex)로 계산하는 항목.
  // 뒷모습·정면에서는 무릎의 좌우 위치·발끝의 원근 때문에 각도가 착시가 되므로 판단불가(0)로 둔다.
  // 2026-12-28(소장 확정): F1(뒤꿈치 접촉 위치)은 좌우 폭 항목이라 뒤·앞에서 주로 보고(주 채점), 옆에서도 대략 본다.
  // 2027-01-02(소장 결정 · 안 C): F2(발 진행 방향)는 뒷모습·앞모습에서만 채점한다 — 옆모습은 깊이(z) 추정 오차가 커서 제외.
  var SAGITTAL_ONLY = { F3: 1, F4: 1, K1: 1, H1: 1, H2: 1, H3: 1, K4: 1 };
  // 뒷모습·정면 2D 지표의 가드(표본 부족)로 판단 불가(0)가 될 때의 안내 문구. 상수 점수 금지.
  var NO_METRIC_REASON = {
    F1: '뒤꿈치 접촉 위치(뒷면·정면) — 어깨폭·접지 표본이 부족해 판단 불가(0). ② 수동 체크에서 관찰자가 직접 입력하세요.',
    F2: '발 진행 방향(뒷면·정면만 채점) — 지지기 발 표본이 부족해 판단 불가(0). ② 수동 체크에서 관찰자가 직접 입력하세요.',
    K2: '무릎 정렬(뒷면·정면) — 지지기 무릎 표본이 부족해 판단 불가(0). ② 수동 체크에서 관찰자가 직접 입력하세요.',
    P1: '골반 좌우 흔들림(뒷면·정면) — 걸음·표본이 부족해 판단 불가(0). ② 수동 체크에서 관찰자가 직접 입력하세요.',
    P4: '회전 리듬(뒷면·정면) — 걸음 주기 표본이 부족해 판단 불가(0). ② 수동 체크에서 관찰자가 직접 입력하세요.',
    A2: '어깨 높이와 긴장(뒷면·정면) — 어깨 표본이 부족해 판단 불가(0). ② 수동 체크에서 관찰자가 직접 입력하세요.'
  };

  function deg(r) { return r * 180 / Math.PI; }
  function round1(x) { return Math.round(x * 10) / 10; }
  function rad(d) { return d * Math.PI / 180; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function mean(a) { var s = 0; a.forEach(function (x) { s += x; }); return a.length ? s / a.length : 0; }
  function std(a) { if (!a.length) return 0; var m = mean(a); var s = 0; a.forEach(function (x) { s += (x - m) * (x - m); }); return Math.sqrt(s / a.length); }
  function median(a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); var m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
  function vis(p) { return p && p.visibility !== undefined ? p.visibility : (p ? 1 : 0); }

  /** DFT 대역 통과(기본 0.5~3.0 Hz).
   *  손으로 든 카메라의 느린 좌우 이동(드리프트)·머리 흔들림 같은 저주파와 고주파 잡음을 걷어내고
   *  보행 주기(걸음·한 걸음 반복)의 좌우 흔들림만 남긴다. n ≤ 수백 프레임이라 O(n²·대역 bin)도 충분히 빠르다.
   *  반환: 평균 0으로 만든 대역 성분(입력과 같은 길이). */
  function bandPass(arr, fps, lo, hi) {
    var n = arr.length, out = new Array(n);
    for (var i0 = 0; i0 < n; i0++) out[i0] = 0;
    if (n < 8 || !fps) return out;
    var m0 = mean(arr), x = arr.map(function (v) { return v - m0; });
    var kMax = Math.floor((n - 1) / 2);
    for (var k = 1; k <= kMax; k++) {
      var f = k * fps / n;
      if (f < lo || f > hi) continue;
      var re = 0, im = 0;
      for (var i = 0; i < n; i++) { var a = 2 * Math.PI * k * i / n; re += x[i] * Math.cos(a); im += x[i] * Math.sin(a); }
      re = 2 * re / n; im = 2 * im / n;
      for (var j = 0; j < n; j++) { var b = 2 * Math.PI * k * j / n; out[j] += re * Math.cos(b) + im * Math.sin(b); }
    }
    if (n % 2 === 0) { // 나이퀴스트 bin(실수 하나)
      var kN = n / 2, fN = fps / 2;
      if (fN >= lo && fN <= hi) { var rN = 0; for (var i2 = 0; i2 < n; i2++) rN += x[i2] * (i2 % 2 ? -1 : 1); rN /= n; for (var j2 = 0; j2 < n; j2++) out[j2] += rN * (j2 % 2 ? -1 : 1); }
    }
    return out;
  }

  /** 주기 T(초)의 사인파 cos·sin 최소제곱 적합 → { amp(진폭), r2(설명도), a, b }. 대역 통과 신호(평균 0)에 쓴다. */
  function sinusoidFit(sig, ts, T) {
    var n = sig.length, cc = 0, ss = 0, sc = 0, yc = 0, ys = 0, yy = 0;
    for (var i = 0; i < n; i++) {
      var ph = 2 * Math.PI * ts[i] / T, c = Math.cos(ph), s = Math.sin(ph);
      cc += c * c; ss += s * s; sc += c * s; yc += sig[i] * c; ys += sig[i] * s; yy += sig[i] * sig[i];
    }
    var det = cc * ss - sc * sc;
    if (Math.abs(det) < 1e-12) return { amp: 0, r2: 0, a: 0, b: 0 };
    var a = (yc * ss - ys * sc) / det, b = (ys * cc - yc * sc) / det;
    var sse = 0;
    for (var j = 0; j < n; j++) { var ph2 = 2 * Math.PI * ts[j] / T, p = a * Math.cos(ph2) + b * Math.sin(ph2); sse += (sig[j] - p) * (sig[j] - p); }
    return { amp: Math.hypot(a, b), r2: yy > 1e-12 ? 1 - sse / yy : 0, a: a, b: b };
  }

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
  function segAngleFromUp(a, b) { // 벡터 a→b의 위쪽 수직 기준 각(도). 몸통처럼 위로 선 벡터는 ±180° 랩이 없다
    return deg(Math.atan2(b.x - a.x, a.y - b.y));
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
      var trunkScale = Math.hypot(sh.x - hip.x, sh.y - hip.y) || 0.3; // 몸통 길이를 기준 척도로
      var legs = {};
      [['L', LM.L_HIP, LM.L_KNEE, LM.L_ANKLE, LM.L_HEEL, LM.L_FOOT_INDEX, LM.L_WRIST, LM.L_SHOULDER, LM.L_ELBOW],
       ['R', LM.R_HIP, LM.R_KNEE, LM.R_ANKLE, LM.R_HEEL, LM.R_FOOT_INDEX, LM.R_WRIST, LM.R_SHOULDER, LM.R_ELBOW]].forEach(function (cfg) {
        var side = cfg[0], hp = P(cfg[1]), kn = P(cfg[2]), an = P(cfg[3]), he = P(cfg[4]), to = P(cfg[5]), wr = P(cfg[6]), sr = P(cfg[7]), er = P(cfg[8]);
        var crossK = (kn.x - hp.x) * (an.y - kn.y) - (kn.y - hp.y) * (an.x - kn.x);
        var kneeFlex = (180 - interiorAngle(hp, kn, an)) * (crossK >= 0 ? 1 : -1);
        var hipFlex = segAngleFromDown(hp, kn); // + 굴곡 (시상면 옆모습 전용)
        var arm = deg(Math.atan2(wr.x - sr.x, wr.y - sr.y));
        legs[side] = {
          hip: hp, knee: kn, ankle: an, heel: he, toe: to, wrist: wr, shoulder: sr, elbow: er,
          kneeFlex: kneeFlex, hipFlex: hipFlex, footPitch: footPitch(he, to),
          // 2D 화면 내각의 굽힘 크기(|180° − 내각|) — 뒷모습·정면에서는 좌우 방향 부호(cross)가 화면 보기에 따라 뒤집히므로 부호 없이 크기만 쓴다(K3).
          kneeFlexAbs: 180 - interiorAngle(hp, kn, an),
          ankleRelX: an.x - hip.x, ankleY: an.y,
          // 뒷모습·정면용 '발 도달' 신호: 엉덩이 중간점에서 발목까지의 화면 세로 거리 ÷ 몸통 길이.
          // 발이 몸에서 멀어져 다리가 펴져 디디는 순간(접지 직후)에 국소 최대, 발이 들려 몸에 가까워지거나
          // 뒤꿈치가 들리는 순간(토오프 무렵)에 국소 최소가 된다(실영상 10fps로 확인).
          reach: (an.y - hip.y) / trunkScale,
          vis: Math.min(hp.visibility === undefined ? 1 : hp.visibility, kn.visibility === undefined ? 1 : kn.visibility, an.visibility === undefined ? 1 : an.visibility, he.visibility === undefined ? 1 : he.visibility)
        };
      });
      s.push({
        idx: idx, t: fr.t, hip: hip, sh: sh, ear: ear,
        trunkAngle: segAngleFromUp(hip, sh), // 위쪽 기준(±180° 랩 없음) — A4 몸통 리듬
        headOffset: ear.x - sh.x,
        shoulderRelX: sh.x - hip.x,
        shoulderWidth: Math.abs(shL.x - shR.x),
        hipWidth: Math.abs(hipL.x - hipR.x),
        hipShiftX: hip.x - sh.x, // 골반 중심의 어깨 중심 대비 좌우 오프셋(카메라 좌우 이동 상쇄) — P1·P4
        legs: legs,
        scale: trunkScale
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

  function detectToeOffs(series, side, fps, contacts, field) {
    field = field || 'ankleRelX';
    var arr = series.map(function (f) { return f.legs[side][field]; });
    var n = series.length, outs = [];
    contacts.forEach(function (c, k) {
      var end = k + 1 < contacts.length ? contacts[k + 1] : n - 1;
      var minI = c, minV = arr[c];
      for (var i = c; i <= end; i++) if (arr[i] < minV) { minV = arr[i]; minI = i; }
      if (minI > c + 1) outs.push(minI);
    });
    return outs;
  }

  /* ---------- 뒷모습·정면 전용 접지(heel strike) 검출기 (2026-12-27) ----------
   *  옆모습용 ankleRelX(발이 앞으로 뻗은 최대 지점)는 뒷모습에서 쓸 수 없다 — 뒷모습에서는 발이 몸 정면(화면 깊이)으로
   *  움직여 x 변화가 좌우 흔들림과 섞이고, 그 피크를 쓰면 좌우가 같은 프레임에 잡히거나 같은 발이 연달아 잡힌다.
   *  대신 reach(t) = (ankle.y − 엉덩이 중간점 y) ÷ 몸통 길이 를 쓴다.
   *   - 발이 스윙으로 들려 몸에 가까워지거나 뒤꿈치가 들리는 순간(토오프 무렵): reach 가 국소 최소
   *   - 다리가 펴져 발이 몸에서 가장 멀어지며 무게가 실리는 순간(접지 직후–입각기 초반): reach 가 국소 최대
   *  접지 시점은 앞쪽 골(trough)에서 이 피크까지의 상승 구간의 60%를 지나는 프레임으로 잡는다.
   *  (실영상 10fps 검증: 검출 접지가 영상의 뒤꿈치 착지 프레임과 0.1초 이내로 맞았고, 좌우가 0.4~0.5초 간격으로 번갈았다.)
   *  가드: 돌출도(prominence) ≥ 0.08 몸통길이, 같은 쪽 최소 간격 fps×0.35초, 좌우 접지 최소 간격 fps×0.2초,
   *        좌우 번갈기(같은 쪽 연속이면 약한 쪽 버림), 지지 시간 0.15~1.6초. */
  var REAR_PROM = 0.08, REAR_FRAC = 0.6;
  function peakCandidates(arr) {
    var n = arr.length, out = [];
    for (var i = 1; i < n - 1; i++) {
      if (arr[i] >= arr[i - 1] && arr[i] >= arr[i + 1] && (arr[i] > arr[i - 1] || arr[i] > arr[i + 1])) {
        // 표준 prominence: i에서 양쪽으로 arr[i] 이상 값을 만날 때까지 내려가며 최솟값 추적
        var j = i, lmin = arr[i];
        while (j > 0 && arr[j - 1] <= arr[i]) { j--; if (arr[j] < lmin) lmin = arr[j]; }
        var j2 = i, rmin = arr[i];
        while (j2 < n - 1 && arr[j2 + 1] <= arr[i]) { j2++; if (arr[j2] < rmin) rmin = arr[j2]; }
        var prom = arr[i] - Math.max(lmin, rmin);
        var t = i; // 상승 구간의 시작 = 왼쪽의 가장 가까운 국소 최소
        while (t > 0 && arr[t - 1] <= arr[t]) t--;
        out.push({ i: i, val: arr[i], prom: prom, trough: t });
      }
    }
    return out;
  }

  function detectRearContacts(series, side, fps) {
    var arr = series.map(function (f) { return f.legs[side].reach; });
    var n = arr.length;
    if (n < 8) return [];
    var minDist = Math.max(3, Math.round(fps * 0.35));
    var med = median(arr);
    var cands = peakCandidates(arr).filter(function (p) { return p.prom >= REAR_PROM && p.trough > 0 && p.trough < p.i && arr[p.i] >= med; });
    cands.sort(function (a, b) { return b.prom - a.prom; });
    var picked = [];
    cands.forEach(function (c) { if (picked.every(function (p) { return Math.abs(p.i - c.i) >= minDist; })) picked.push(c); });
    picked.sort(function (a, b) { return a.i - b.i; });
    var out = [];
    picked.forEach(function (p) {
      var thr = arr[p.trough] + REAR_FRAC * (arr[p.i] - arr[p.trough]);
      var ci = p.i;
      for (var k = p.trough; k <= p.i; k++) { if (arr[k] >= thr) { ci = k; break; } }
      if (!out.length || ci - out[out.length - 1].i >= minDist) out.push({ i: ci, peak: p.i, prom: p.prom, side: side });
    });
    return out;
  }

  /** 좌우 접지를 합쳐 현실적인 가드 적용: 최소 간격·좌우 번갈기·지지 시간(0.15~1.6초). 반환: [{i, side, prom}] 시간순 */
  function mergeRearContacts(all, series, fps) {
    var minGap = Math.max(2, Math.round(fps * 0.2));
    var minStance = 0.15, maxStance = 1.6;
    all = all.slice().sort(function (a, b) { return a.i - b.i; });
    // 1) 같은 프레임·너무 가까운 접지(좌우 동시 접지 포함): 돌출도가 큰 쪽만 남긴다
    var out = [];
    all.forEach(function (c) {
      if (out.length && c.i - out[out.length - 1].i < minGap) {
        if (c.prom > out[out.length - 1].prom) out[out.length - 1] = c;
        return;
      }
      out.push(c);
    });
    // 2) 좌우 번갈기: 같은 쪽이 연달아 나오면 약한 쪽(돌출도 작은 쪽) 제거
    var changed = true;
    while (changed) {
      changed = false;
      for (var k = 1; k < out.length; k++) {
        if (out[k].side === out[k - 1].side) { out.splice(out[k - 1].prom < out[k].prom ? k - 1 : k, 1); changed = true; break; }
      }
    }
    // 3) 지지 시간: 같은 쪽 다음 접지까지의 reach 최소 지점을 토오프로 보아 지지 시간이 현실 범위인지 확인
    return out.filter(function (c) {
      var same = out.filter(function (x) { return x.side === c.side; });
      var pos = same.indexOf(c);
      var isLast = pos + 1 === same.length;
      var end = isLast ? series.length - 1 : same[pos + 1].i;
      var mi = c.i, mv = series[c.i].legs[c.side].reach;
      for (var i = c.i; i <= end; i++) { if (series[i].legs[c.side].reach < mv) { mv = series[i].legs[c.side].reach; mi = i; } }
      var stance = series[mi].t - series[c.i].t;
      return stance >= minStance && (isLast || stance <= maxStance);
    });
  }

  /* ---------- 뒷모습·정면 전용 2D 지표 5개 (F2·K2·P1·P4·A2) ----------
   *  공통 표기: u = latSign × x, latSign = +1(뒷모습) / −1(정면) → 어느 방향에서 찍어도 '사람의 왼쪽'이 u<0.
   *  shW = 어깨폭(|어깨 왼−오른 x| 중앙값, 사람이 잠깐 튀는 프레임에 강하도록 중앙값).
   *  모든 기준값은 문헌·실영상 보정 전 임시값이다(보고서에 한계로 명시). */
  function computeRearMetrics(series, view, fps, ev) {
    var n = series.length;
    var latSign = view === 'front' ? -1 : 1;
    var res = { latSign: latSign, shW: null, items: {} };
    // --- 어깨폭 기준 ---
    var swVals = [];
    series.forEach(function (f) {
      if (vis(f.legs.L.shoulder) >= 0.5 && vis(f.legs.R.shoulder) >= 0.5) { var w = Math.abs(f.legs.L.shoulder.x - f.legs.R.shoulder.x); if (w > 0.02) swVals.push(w); }
    });
    var shW = median(swVals);
    var shWok = shW >= 0.04 && swVals.length >= Math.max(10, Math.round(n * 0.4));
    res.shW = shWok ? shW : null;
    function stanceFrames(side) { // [{c, to}] (to: 토오프 대용 — 없으면 c + fps*0.35)
      var cs = side === 'L' ? ev.contactsL : ev.contactsR, ts = side === 'L' ? ev.toeL : ev.toeR;
      var out = [];
      for (var k = 0; k < cs.length; k++) {
        var c = cs[k];
        var to = ts[k] !== undefined ? ts[k] : Math.min(n - 1, c + Math.round(fps * 0.35));
        if (to < c) to = c;
        out.push({ c: c, to: to });
      }
      return out;
    }

    // ---------- F1 뒤꿈치 접촉 위치 (뒷모습·정면 주 채점 — 2026-12-28) ----------
    // 잡지 직후(0.15초) 뒤꿈치 관절점이 발목선보다 바깥쪽으로 벗어난 거리 ÷ 어깨폭. + 바깥 테두리 / − 안쪽·중앙.
    // 쪽마다 따로 낸다. 어깨폭이 잡히지 않으면(옆모습용 데이터 등) 판단 불가.
    var f1vals = { L: [], R: [] }, f1n = { L: 0, R: 0 };
    ['L', 'R'].forEach(function (side) {
      var outSign = (side === 'L' ? -1 : 1) * latSign;
      stanceFrames(side).forEach(function (sf) {
        var end = Math.min(sf.to, sf.c + Math.round(fps * 0.15));
        for (var i = sf.c; i <= end; i++) {
          var leg = series[i].legs[side];
          if (leg.vis < 0.5) continue;
          f1vals[side].push(outSign * (leg.heel.x - leg.ankle.x) / (shW || 1)); f1n[side]++;
        }
      });
    });
    var f1okL = shWok && f1n.L >= 2, f1okR = shWok && f1n.R >= 2;
    var f1ratioL = f1okL ? mean(f1vals.L) : null, f1ratioR = f1okR ? mean(f1vals.R) : null;
    res.items.F1 = { ok: f1okL || f1okR, L: f1ratioL, R: f1ratioR, nL: f1n.L, nR: f1n.R, reason: (f1okL || f1okR) ? null : NO_METRIC_REASON.F1 };

    // ---------- F2 발 진행 방향 (뒤에서 본 발끝-뒤꿈치 바깥 벌어짐 비율) ----------
    // 화면 깊이(앞쪽) 성분은 원근 때문에 실제 각도가 왜곡되므로 쓰지 않는다. 좌우(x) 성분만 사용:
    //   toeOutRatio = (발끝이 뒤꿈치보다 바깥쪽(=몸 중심선 반대쪽)으로 벌어진 x 거리) ÷ 어깨폭   (지지기 프레임 평균)
    //   +면 toe-out(바깥 벌어짐), −면 toe-in(안쪽 말림). 참고: toe-out 10° ≈ 발길이 25cm×sin10° ≈ 4.3cm ≈ 어깨폭(40cm)의 11%.
    var f2vals = [], f2n = 0, f2valsSide = { L: [], R: [] }, f2nSide = { L: 0, R: 0 };
    ['L', 'R'].forEach(function (side) {
      stanceFrames(side).forEach(function (sf) {
        for (var i = sf.c; i <= sf.to; i++) {
          var leg = series[i].legs[side];
          if (leg.vis < 0.5) continue;
          var outU = (side === 'L' ? -1 : 1) * latSign * (leg.toe.x - leg.heel.x);
          f2vals.push(outU); f2n++; f2valsSide[side].push(outU); f2nSide[side]++;
        }
      });
    });
    var f2ok = shWok && f2n >= 6;
    var f2L = shWok && f2nSide.L >= 3 ? mean(f2valsSide.L) / shW : null;
    var f2R = shWok && f2nSide.R >= 3 ? mean(f2valsSide.R) / shW : null;
    res.items.F2 = { ok: f2ok, n: f2n, ratio: f2ok ? mean(f2vals) / shW : null, ratioL: f2L, ratioR: f2R, reason: f2ok ? null : NO_METRIC_REASON.F2 };

    // ---------- K2 무릎 정렬 (정면 투영 내·외반 경향) ----------
    // 지지기 프레임에서 무릎이 '엉덩이–발목 선'에서 좌우로 벗어난 각(도). + 안쪽(외반/X 경향), − 바깥(내반/O 경향).
    //   t = (knee.y − hip.y)/(ankle.y − hip.y) ∈ [0.15, 0.9] 인 프레임만, xLine = hip.x + t(ankle.x − hip.x),
    //   dev = knee.u − xLine.u,  inward = (L: +dev, R: −dev),  angle = atan2(inward, |knee.y − hip.y|)
    var k2v = [], k2n = 0;
    ['L', 'R'].forEach(function (side) {
      var inSign = side === 'L' ? 1 : -1;
      stanceFrames(side).forEach(function (sf) {
        for (var i = sf.c; i <= sf.to; i++) {
          var leg = series[i].legs[side];
          if (leg.vis < 0.5) continue;
          var hp = leg.hip, kn = leg.knee, an = leg.ankle;
          var dy = an.y - hp.y; if (dy <= 0.02) continue;
          var t = (kn.y - hp.y) / dy; if (t < 0.15 || t > 0.9) continue;
          var xLineU = latSign * hp.x + t * latSign * (an.x - hp.x);
          var inward = inSign * (latSign * kn.x - xLineU);
          var degv = Math.atan2(inward, Math.abs(kn.y - hp.y) || 1e-6) * 180 / Math.PI;
          k2v.push(degv); k2n++;
        }
      });
    });
    var k2ok = k2n >= 8;
    res.items.K2 = { ok: k2ok, n: k2n, meanSignedDeg: k2ok ? mean(k2v) : null, meanAbsDeg: k2ok ? mean(k2v.map(Math.abs)) : null, reason: k2ok ? null : NO_METRIC_REASON.K2 };

    // ---------- A2 어깨 높이와 긴장 ----------
    // shoulderHeightDiffRatio = |어깨 왼 y − 어깨 오른 y| ÷ 어깨폭 (프레임별 값의 중앙값). 카메라가 기울면 같이 커지므로 기준을 넉넉히 둔다.
    var a2v = [];
    if (shWok) {
      series.forEach(function (f) {
        var sL = f.legs.L.shoulder, sR = f.legs.R.shoulder;
        if (Math.min(vis(sL), vis(sR)) < 0.5) return;
        a2v.push(Math.abs(sL.y - sR.y) / shW);
      });
    }
    var a2ok = shWok && a2v.length >= Math.max(10, Math.round(n * 0.4));
    res.items.A2 = { ok: a2ok, n: a2v.length, ratio: a2ok ? median(a2v) : null, reason: a2ok ? null : NO_METRIC_REASON.A2 };

    // ---------- P1 골반 좌우 흔들림 / P4 회전 리듬 (공통 신호: 골반의 어깨 중심 대비 좌우 오프셋) ----------
    // hipShift = hip.x − sh.x (부호 무관, 좌우 진폭만 봄). 같은 깊이의 두 점 차이라서 손으로 든 카메라의 좌우 팬·전체 이동이 상쇄된다.
    //   (참고값 hipAbs = hip.x 자체의 대역 진폭은 카메라 좌우 흔들림이 섞이므로 증거에 참고로만 남긴다.)
    // 두 신호 모두 0.5~3.0 Hz 대역 통과(느린 드리프트·고주파 잡음 제거).
    var ts = series.map(function (f) { return f.t; });
    var hipShift = series.map(function (f) { return f.hipShiftX; });
    var hipAbs = series.map(function (f) { return latSign * f.hip.x; });
    var bpShift = bandPass(hipShift, fps, 0.5, 3.0);
    var bpAbs = bandPass(hipAbs, fps, 0.5, 3.0);
    // P1 지표: 골반이 어깨 중심선 아래에서 좌우로 벗어난 진폭(표준편차×√2 = 사인 진폭) ÷ 어깨폭
    //  예: 어깨폭 40cm · 지표 0.05 → 좌우로 ±2cm 흔들림. 기준값 [5, 8, 12, 18]% (임시 — 정상 성인 문헌의 골반 측방 이동 ±1.5~2.5cm를 참고).
    var p1ok = shWok && n >= Math.max(20, Math.round(fps * 3)) && ev.allCU >= 6;
    var p1amp = p1ok ? std(bpShift) * Math.SQRT2 / shW : null;
    var p1absAmp = p1ok ? std(bpAbs) * Math.SQRT2 / shW : null;
    res.items.P1 = { ok: p1ok, amp: p1amp, absAmp: p1absAmp, reason: p1ok ? null : NO_METRIC_REASON.P1 };

    // P4 회전 리듬: 골반–어깨 좌우 교차 이동의 (a) 좌우 대칭 (b) 보행 주기 규칙성
    //   strideT = 같은 쪽 접지 간격 평균(한 걸음 주기, 초).
    //   (a) 대칭: 왼발 단일지지 구간과 오른발 단일지지 구간의 대역 신호 RMS 차이 ÷ 큰 쪽 (%)
    //   (b) 규칙성: strideT 주기 사인파 최소제곱 적합의 설명도 R² (0~1)
    var strideT = null;
    [ev.contactsL, ev.contactsR].forEach(function (cs) {
      if (cs.length >= 3) { var d = []; for (var k = 1; k < cs.length; k++) d.push(series[cs[k]].t - series[cs[k - 1]].t); strideT = mean(d); }
    });
    var p4ok = p1ok && strideT && strideT > 0.3 && strideT < 2.5;
    var p4sym = null, p4fit = null, p4amp = null;
    if (p4ok) {
      // 단일지지 프레임 판정
      var inL = {}, inR = {};
      stanceFrames('L').forEach(function (sf) { for (var i = sf.c; i <= sf.to; i++) inL[i] = 1; });
      stanceFrames('R').forEach(function (sf) { for (var i = sf.c; i <= sf.to; i++) inR[i] = 1; });
      var sqL = 0, nL = 0, sqR = 0, nR = 0;
      for (var i2 = 0; i2 < n; i2++) {
        if (inL[i2] && !inR[i2]) { sqL += bpShift[i2] * bpShift[i2]; nL++; }
        if (inR[i2] && !inL[i2]) { sqR += bpShift[i2] * bpShift[i2]; nR++; }
      }
      if (nL >= 2 && nR >= 2) {
        var rmsL = Math.sqrt(sqL / nL), rmsR = Math.sqrt(sqR / nR);
        p4sym = Math.abs(rmsL - rmsR) / Math.max(rmsL, rmsR, 1e-9);
      }
      var fit = sinusoidFit(bpShift, ts, strideT);
      p4fit = fit.r2; p4amp = fit.amp / shW;
    }
    res.items.P4 = { ok: p4ok && p4sym !== null, strideT: strideT, sym: p4sym, fit: p4fit, amp: p4amp, reason: p4ok && p4sym !== null ? null : NO_METRIC_REASON.P4 };
    return res;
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

  /* ---------- 2026-12-28 F1·F2 방향 교정 (소장 확정) · 2027-01-02 F2 잠정 기준(안 C) ----------
   *  F1(뒤꿈치 접촉 위치) — 뒤꿈치를 원으로 보았을 때 테두리 외측/가운데/내측/중앙 중 어디가 먼저 닿는가.
   *    좌우 폭 방향 항목이라 뒷모습·정면이 주 채점, 옆모습은 「대략 판단 · 확신도 낮음」 보조.
   *    뒤·앞(2D): 접지 직후 뒤꿈치 관절점이 발목선(종아리 축)보다 바깥쪽으로 벗어난 거리 ÷ 어깨폭. + 바깥(외측) / − 안쪽·중앙.
   *      기준값은 실제 영상 보정 전 임시값이다. 왼발·오른발 점수를 따로 낸다.
   *  F2(발 진행 방향) — 2027-01-02 안 C: F1처럼 5~1점 5단계로 통일하고, 안쪽/바깥 방향은 점수와 따로 표기한다.
   *    뒷모습·앞모습에서만 채점(옆모습 제외 — MediaPipe 깊이(z) 추정이라 오차가 크다). 잠정 기준 「검토 중」 2번.
   *    지표(ratio) = (발끝이 뒤꿈치보다 몸 바깥쪽으로 벌어진 x 거리) ÷ 어깨폭. + 바깥(toe-out) / − 안쪽(toe-in).
   *    점수 경계는 각도(°)로 정하고, 비율을 어림 각도로 환산해 쓴다(발 25cm·어깨폭 40cm 가정 — 보고서 6-2절). */
  // F1 지표(ratio) = 접지 직후 뒤꿈치 관절점이 발목선보다 몸 바깥쪽으로 벗어난 거리 ÷ 어깨폭.
  //   접지 때 발뒤꿈치는 살짝 안쪽으로 기울어 **바깥(외측) 테두리**가 먼저 닿는다(정상) → ratio가 작을수록(음수, 안쪽 쏠림) 외측 테두리,
  //   0 근처는 뒤꿈치 중앙·내측, 클수록(양수) 내측 테두리·앞꿈치 쪽. 실제 영상 보정 전 임시값.
  var F1_OUT_CUTS = [-0.04, -0.02, 0.0, 0.03];   // ratio ≤ −0.04 외측 5 · ≤ −0.02 가운데 4 · ≤ 0 내측 3 · ≤ +0.03 중앙 2 · 그 밖 1 (작을수록 좋음)
  var F1_HEEL_LABELS = ['외측 테두리', '가운데 테두리', '내측 테두리', '뒤꿈치 중앙', '앞꿈치·발 전체 쪽'];
  function f1HeelLabel(ratio) {
    if (ratio === null || ratio === undefined || isNaN(ratio)) return '';
    var s = f1HeelScore(ratio);
    return F1_HEEL_LABELS[5 - s] || '';
  }
  function f1HeelScore(ratio) { return levelScore(ratio, F1_OUT_CUTS, true); }
  /* ---------- 2027-01-02 F2 「발 진행 방향」 잠정 기준 (안 C, 소장 결정) ----------
   *  확인된 문헌(2027-01-02-정상-발-진행각-조사보고서.md): 정상 성인 평균 약 5~7° 바깥(Neumann 교과서),
   *    측정 연구 평균 3.3~13.7°·표준편차 4~7°(Cibulka 2016 · Hudson 2016 · Lösel 1996 · Seber 2000 등),
   *    정상 범위(2SD) −3~+20°(Staheli 1985) · −8~+16.4°(Lösel 1996) · 건강 성인 실측 −9.7~+14.3°(Cibulka 2016).
   *    0°(11자)도 정상 범위 안이고, 성인에서 '과도한 toe-out / toe-in'의 합의된 컷오프는 못 찾았다.
   *  그래서 4~1점 경계와 안쪽·바깥 폭은 문헌 기준이 아니라 소장 판단 잠정값이다(「검토 중」 2번).
   *  5점 구간 0°~12° 바깥: 0°가 정상 범위 안이고, 교과서 평균 5~7°와 측정 연구 평균 범위(3.3~13.7°) 대부분을
   *    덮으면서 정상 상한(2SD, 16~20°)보다 안쪽이라 여유를 둔 폭이다(문헌상 정상인 사람의 과잉 감점을 줄임).
   *  4~1점 경계(잠정): 바깥 12·20·30·40°, 안쪽 4·9·16° — 정상 상한/하한 부근(20°·−3~−4°·−8~−9°)에 맞추고,
   *    그 밖의 경계는 문헌값이 없어 균등에 가깝게 나눈 임의 폭이다. 안쪽과 바깥을 같은 무게로 본 근거도 아직 없다. */
  var F2_OUT_DEG_CUTS = [12, 20, 30, 40]; // 바깥(toe-out): ≤12 5점 · ≤20 4점 · ≤30 3점 · ≤40 2점 · >40 1점
  var F2_IN_DEG_CUTS = [4, 9, 16];        // 안쪽(toe-in): |각| ≤4 4점 · ≤9 3점 · ≤16 2점 · >16 1점 (안쪽은 5점 없음 — 5점 구간은 0~12° 바깥)
  var F2_FOOT_CM = 25, F2_SHOULDER_CM = 40; // 비율→각도 어림 환산 가정(보고서 6-2절, 실제 영상 보정값 아님)
  var F2_DIR_REVIEW_NOTE = '참고 기준 — 이 5~1점 경계와 안쪽·바깥 폭은 문헌 합의가 아직 없어 ‘검토 중’ 2번 잠정 기준입니다(정상 성인 평균 약 5~7° 바깥 · 정상 범위 약 −3~+20°, 0°도 정상 범위 안).';
  var F2_SIDE_EXCLUDED_REASON = '발 진행 방향(F2)은 옆모습에서 채점하지 않습니다 — 옆모습의 깊이(z) 추정은 오차가 커서(실영상에서 ‘발끝 약간 바깥’이 35~40°로 측정) 2027-01-02 소장 결정으로 제외했습니다. 뒷모습·앞모습 영상으로만 봅니다.';
  /** ratio(어깨폭 대비) → 어림 각도(도). 발 25cm·어깨폭 40cm 가정 θ = asin(1.6·ratio). */
  function f2RatioToDeg(r) {
    if (r === null || r === undefined || isNaN(r)) return null;
    return deg(Math.asin(clamp(r * (F2_SHOULDER_CM / F2_FOOT_CM), -1, 1)));
  }
  /** 각도(도) → ratio(어깨폭 대비). 위 환산의 역. */
  function f2DegToRatio(d) { return Math.sin(rad(d)) * F2_FOOT_CM / F2_SHOULDER_CM; }
  function f2DirLabel(d) { if (d === null || d === undefined || isNaN(d)) return ''; return d < 0 ? '안쪽' : '바깥'; }
  /** 각도(도) → 5~1점. + 바깥(toe-out) / − 안쪽(toe-in). 방향은 점수와 따로 붙인다. */
  function f2ScoreFromDeg(d) {
    if (d === null || d === undefined || isNaN(d)) return 0;
    if (d >= 0) return levelScore(d, F2_OUT_DEG_CUTS, true); // ≤12 5 · ≤20 4 · ≤30 3 · ≤40 2 · 그 밖 1
    var a = -d;
    if (a <= F2_IN_DEG_CUTS[0]) return 4;
    if (a <= F2_IN_DEG_CUTS[1]) return 3;
    if (a <= F2_IN_DEG_CUTS[2]) return 2;
    return 1;
  }
  function f2Score(r) { return f2ScoreFromDeg(f2RatioToDeg(r)); }
  var F2_BAND_WORDS = ['', '크게 벗어남', '많이 벗어남', '꽤 벗어남', '조금 벗어남', '평균 범위 안'];
  function f2BandWord(score) { return F2_BAND_WORDS[score] || ''; }
  /* ---------- 2026-12-28 주먹 쥔 손 장면 검출 ----------
   *  촬영 안내: 영상 맨 앞에서 오른손 주먹을 한 번 보여 주면 좌우를 확실히 맞춘다.
   *  영상 앞 4초 안에서 손이 어깨 높이 이상으로 들어 올려졌으며(보여 주는 자세) 손가락 관절점이 보이면
   *  손끝이 손목 가까이로 말려 있는지(주먹)를 본다. 손가락이 안 보이면 높이 든 자세만으로 '낮음' 확신으로 센다.
   *  검출된 장면이 있을 때만 주먹 확인 질문을 묻는다. */
  function detectFistScene(frames) {
    var out = { found: false, hand: null, tStart: null, tEnd: null, frames: 0, confidence: '없음', basis: '영상에서 주먹을 쥐어 보여 주는 장면을 찾지 못했습니다.' };
    if (!frames || frames.length < 5) return out;
    function d2(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
    var hits = { L: [], R: [] };
    frames.forEach(function (fr) {
      if (fr.t !== undefined && fr.t > 4.0) return; // 맨 앞 4초만 (촬영 안내: 맨 앞에서 보여 주기)
      var p = fr.landmarks || [];
      [['L', 11, 13, 15, 17, 19, 21], ['R', 12, 14, 16, 18, 20, 22]].forEach(function (c) {
        var side = c[0], sh = p[c[1]], el = p[c[2]], wr = p[c[3]], pk = p[c[4]], pi = p[c[5]], th = p[c[6]];
        if (!sh || !wr || vis(wr) < 0.5 || vis(sh) < 0.5) return;
        if (wr.y > sh.y - 0.02) return; // 손이 어깨 높이 이상으로 들려 있어야 '보여 주는' 자세
        var curled = null;
        if (el && pi && pk && vis(pi) >= 0.3 && vis(pk) >= 0.3 && vis(el) >= 0.4) {
          var forearm = d2(wr, el) || 1e-6;
          var dI = d2(pi, wr), dP = d2(pk, wr), dT = (th && vis(th) >= 0.3) ? d2(th, wr) : dI;
          curled = ((dI + dP + dT) / 3) / forearm < 0.42;
        }
        var hit = curled === true || (curled === null && wr.y <= sh.y - 0.08);
        if (hit) hits[side].push({ t: fr.t || 0, curled: curled });
      });
    });
    var best = null;
    ['R', 'L'].forEach(function (side) {
      if (hits[side].length >= 3 && (!best || hits[side].length > best.hits.length)) best = { side: side, hits: hits[side] };
    });
    if (!best) return out;
    var ts = best.hits.map(function (h) { return h.t; });
    var anyCurled = best.hits.some(function (h) { return h.curled === true; });
    out.found = true; out.hand = best.side; out.frames = best.hits.length;
    out.tStart = round1(Math.min.apply(null, ts)); out.tEnd = round1(Math.max.apply(null, ts));
    out.confidence = anyCurled ? '높음' : '낮음';
    out.basis = '영상 ' + out.tStart + '~' + out.tEnd + '초에 ' + (best.side === 'R' ? '오른손' : '왼손') + ' 주먹 쥔 장면이 보였습니다(' + best.hits.length + '프레임' + (anyCurled ? '' : ' · 손가락 관절점이 적게 보여 높이 든 자세만으로 판단') + ').';
    return out;
  }

  /* ---------- 촬영 좌우(카메라가 걷는 사람의 어느 쪽에 있었나) 판정 · 좌우 다리 고정 (2026-12-28) ----------
   * 거울 아님 영상 기준: 걷는 분이 화면 왼쪽으로 걸어가면 카메라가 그분의 왼쪽을 보고, 오른쪽으로 걸어가면 오른쪽을 봅니다.
   * 사용자가 고른 값(cameraSide: 'left'|'right' — 걷는 분 기준)이 있으면 그 값을 우선하고,
   * 없으면 영상의 이동 방향으로 추정한다. 가까운 쪽 다리는 랜드마크 깊이(z, 작을수록 가까움)로 찾고,
   * 가까운 다리의 좌우 표지(L/R)가 봐야 할 쪽과 다르면 label 을 바꿔 계산한다(swapped).
   * 지금 맥락이 '옆모습'일 때만 의미가 있다. 뒷모습·정면·통합은 해당 없음/구간별 처리. */
  function resolveSideAssignment(series, view, cameraSide) {
    var out = { method: 'not_applicable', cameraSide: null, imageDir: null, cameraSees: null, nearLabel: null, swapped: false, mismatch: false, note: '' };
    if (view !== 'side') { out.note = (VIEW_NAME[view] || view) + '은 한 면을 보는 촬영이라 카메라 좌우 선택이 해당 없음'; return out; }
    var n = series.length;
    out.cameraSide = (cameraSide === 'left' || cameraSide === 'right') ? cameraSide : null;
    var k = Math.max(2, Math.round(n * 0.3));
    var x1 = median(series.slice(0, k).map(function (f) { return f.hip.x; }));
    var x2 = median(series.slice(n - k).map(function (f) { return f.hip.x; }));
    var scMed = median(series.map(function (f) { return f.scale || 0.3; }));
    var dx = x2 - x1;
    out.imageDir = Math.abs(dx) >= Math.max(0.05, 0.6 * scMed) ? (dx > 0 ? 'right' : 'left') : null;
    var zL = [], zR = [];
    series.forEach(function (f) {
      ['L', 'R'].forEach(function (s) {
        var g = f.legs[s];
        if (g.vis >= 0.5) (s === 'L' ? zL : zR).push((g.hip.z || 0) + (g.knee.z || 0) + (g.ankle.z || 0));
      });
    });
    var mL = zL.length ? mean(zL) : null, mR = zR.length ? mean(zR) : null;
    if (mL !== null && mR !== null && Math.abs(mL - mR) >= 0.06) out.nearLabel = mL < mR ? 'L' : 'R';
    if (out.cameraSide) { out.method = 'user'; out.cameraSees = out.cameraSide; out.mismatch = !!(out.imageDir && out.imageDir !== out.cameraSide); }
    else if (out.imageDir) { out.method = 'image'; out.cameraSees = out.imageDir; }
    else { out.method = 'none'; out.cameraSide = null; }
    if (out.cameraSees && out.nearLabel) {
      var want = out.cameraSees === 'left' ? 'L' : 'R';
      out.swapped = out.nearLabel !== want;
    }
    if (out.method === 'user') {
      out.note = (out.cameraSide === 'left' ? '왼쪽에서 촬영(걷는 분 기준)' : '오른쪽에서 촬영(걷는 분 기준)');
      if (out.mismatch) out.note += ' — 영상 속 이동 방향이 반대라 선택하신 촬영 방향과 영상이 맞지 않을 수 있습니다. 선택하신 쪽을 기준으로 좌우를 고정했습니다.';
      else if (out.imageDir) out.note += ' — 영상 속 이동 방향과 일치';
    } else if (out.method === 'image') {
      out.note = '좌우는 영상에서 추정했습니다 — 이동 방향으로 볼 때 카메라가 걷는 분의 ' + (out.imageDir === 'left' ? '왼쪽' : '오른쪽') + ' 쪽을 봅니다.';
    } else {
      out.note = '좌우는 영상에서 추정하지 못했습니다 — 이동 방향·깊이 단서가 부족해 랜드마크 좌우 표지를 그대로 씁니다(좌우 차이는 참고용).';
    }
    return out;
  }

  /* ---------- 거울(셀피) 모드 처리 (2026-12-28) ----------
   * 거울로 찍힌 영상은 좌우가 반대로 보인다. 거울 모드로 판정되면 좌표 x 를 1−x 로 뒤집고
   * 랜드마크의 좌우 표지(L/R)도 서로 바꿔 사람의 실제 왼쪽·오른쪽으로 되돌린다. */
  var MIRROR_PAIRS = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];
  function unmirrorFrames(frames) {
    return frames.map(function (fr) {
      var lm = fr.landmarks.map(function (p) { return p ? { x: 1 - p.x, y: p.y, z: p.z || 0, visibility: p.visibility } : p; });
      MIRROR_PAIRS.forEach(function (pr) { var t = lm[pr[0]]; lm[pr[0]] = lm[pr[1]]; lm[pr[1]] = t; });
      return { t: fr.t, landmarks: lm };
    });
  }
  /** 뒷모습 랜드마크를 좌우만 뒤집어 '정면(걸어오는)' 장면으로 바꿔 준다(표지 L/R은 그대로 — 사람이 돌아선 것). */
  function flipPoseX(frames) {
    return frames.map(function (fr) {
      return { t: fr.t, landmarks: fr.landmarks.map(function (p) { return p ? { x: 1 - p.x, y: p.y, z: p.z || 0, visibility: p.visibility } : p; }) };
    });
  }
  /** 얼굴(코·귀) 좌우 배치로 거울 모드 여부를 추정한다 — 확신 없으면 unknown.
   *  비거울 영상: 정면이면 사람의 왼쪽 귀(x_L)가 화면 오른쪽(x 큼), 뒷모습이면 화면 왼쪽(x 작음). */
  function estimateMirror(frames) {
    var n = frames ? frames.length : 0;
    if (n < 6) return { value: 'unknown', basis: '프레임이 적어 거울 여부를 판단하지 않았습니다.' };
    var cnt = 0, normalVotes = 0;
    frames.slice(0, Math.min(n, Math.round(n * 0.5) + 2)).forEach(function (fr) {
      var p = fr.landmarks; var le = p[7], re = p[8], ls = p[11], rs = p[12], nose = p[0];
      if (!le || !re || !ls || !rs) return;
      if (Math.min(vis(le), vis(re), vis(ls), vis(rs)) < 0.4) return;
      if (Math.abs(ls.x - rs.x) < 0.08) return;
      var earDiff = le.x - re.x;
      if (Math.abs(earDiff) < 0.015) return;
      var faceVis = (nose && nose.visibility !== undefined) ? nose.visibility : 0;
      cnt++;
      if (faceVis >= 0.5) { if (earDiff > 0) normalVotes++; }
      else { if (earDiff < 0) normalVotes++; }
    });
    if (cnt < Math.max(6, Math.round(n * 0.25))) return { value: 'unknown', basis: '얼굴·어깨가 충분히 보이지 않아 거울 여부를 판단하지 않았습니다.' };
    var frac = normalVotes / cnt;
    if (frac >= 0.8) return { value: 'normal', basis: '코·귀의 좌우 배치로 볼 때 거울 모드가 아닌 것으로 보입니다(' + cnt + '프레임 중 ' + normalVotes + ').' };
    if (frac <= 0.2) return { value: 'mirror', basis: '코·귀의 좌우 배치가 거울(셀피) 모드와 같아 보입니다(' + cnt + '프레임 중 ' + (cnt - normalVotes) + ').' };
    return { value: 'unknown', basis: '코·귀 배치가 섞여 있어 거울 여부를 판단하지 않았습니다.' };
  }
  function mirrorNote(value, source, basis) {
    if (value === 'mirror') return (source === 'estimate' ? '영상에서 거울(셀피) 모드로 찍힌 것으로 보여 ' : '') + '거울 모드로 찍어 좌우를 뒤집어 계산했습니다.';
    if (value === 'unknown') return '좌우는 거울 여부에 따라 반대가 될 수 있습니다.';
    return null;
  }

  /** 랜드마크 시퀀스에서 20항목 점수(0=판단불가)와 근거를 계산 */
  function analyzeFrames(frames, opts) {
    opts = opts || {};
    var view = opts.view || 'side';
    var fps = opts.fps || 30;
    var scoring = global.AG_SCORING;
    // 거울(셀피) 모드 판정 → 좌표를 뒤집고 좌우 표지를 바꿔 되돌린 뒤 계산한다.
    var mirrorVal = opts.mirror || 'normal';
    if (mirrorVal === 'mirror') frames = unmirrorFrames(frames);
    var sm = smoothFrames(frames, opts.alpha || 0.5);
    var series = buildSeries(sm);
    var visRate = visibilityRate(sm);
    var res = {
      ok: true, view: view, fps: fps, frames: frames.length, visibility: visRate,
      metrics: {}, items: {}, evidence: {}, events: {}
    };
    res.mirror = mirrorVal; res.mirrorSource = opts.mirrorSource || (mirrorVal === 'normal' ? 'default' : 'user');
    res.mirrorBasis = opts.mirrorBasis || null;
    res.mirrorInfo = { value: mirrorVal, source: res.mirrorSource, basis: res.mirrorBasis, note: mirrorNote(mirrorVal, res.mirrorSource, res.mirrorBasis) };
    // 촬영 좌우 판정 → 지정값 우선. 어긋나면(swapped) 좌우 다리 label 을 바꿔 계산한다.
    // 주먹 쥔 손 확인(handConfirm yes/no)이 있으면 그것을 우선한다.
    var sideInfo = resolveSideAssignment(series, view, opts.cameraSide);
    var handAns = (opts.handConfirm === 'yes' || opts.handConfirm === 'no') ? opts.handConfirm : null;
    var handApplied = false, finalSwap = sideInfo.swapped;
    if (handAns && sideInfo.nearLabel) { handApplied = true; finalSwap = sideInfo.nearLabel !== (handAns === 'yes' ? 'R' : 'L'); }
    res.handConfirm = { answer: handAns, applied: handApplied, by: opts.handBy || null, note: handAns ? ((handAns === 'yes' ? '영상에서 주먹 쥔 손 = 오른손' : '영상에서 주먹 쥔 손 = 왼손 → 좌우 뒤집어 계산') + (handApplied ? '' : ' (가까운 쪽 다리를 판별하지 못해 적용 보류)')) : '좌우는 아직 확인되지 않았습니다' };
    if (finalSwap) series.forEach(function (f) { var t = f.legs.L; f.legs.L = f.legs.R; f.legs.R = t; });
    res.sideInfo = sideInfo; res.cameraSide = sideInfo.cameraSide; res.cameraSideNote = sideInfo.note;
    var itCodes = [];
    scoring.domains.forEach(function (d) { d.items.forEach(function (it) { itCodes.push(it.code); }); });
    itCodes.forEach(function (c) { res.items[c] = 0; res.evidence[c] = { score: 0, reason: '아직 계산하지 않음' }; });
    var viewSet = {};
    (scoring.views[view] || []).forEach(function (c) { viewSet[c] = true; });

    // 접지 사건
    // 접지 사건 — 옆모습은 기존 ankleRelX 피크, 뒷모습·정면은 전용 reach 피크 검출기(2026-12-27)
    var contactsL, contactsR, mergedRear = null;
    if (view === 'side') {
      contactsL = detectContacts(series, 'L', fps); contactsR = detectContacts(series, 'R', fps);
    } else {
      var candAll = detectRearContacts(series, 'L', fps).concat(detectRearContacts(series, 'R', fps));
      mergedRear = mergeRearContacts(candAll, series, fps);
      contactsL = mergedRear.filter(function (c) { return c.side === 'L'; }).map(function (c) { return c.i; });
      contactsR = mergedRear.filter(function (c) { return c.side === 'R'; }).map(function (c) { return c.i; });
    }
    var allC = contactsL.map(function (i) { return { i: i, side: 'L' }; }).concat(contactsR.map(function (i) { return { i: i, side: 'R' }; })).sort(function (a, b) { return a.i - b.i; });
    res.events = { contactsL: contactsL, contactsR: contactsR, steps: allC.length, detector: view === 'side' ? 'ankleRelX-peak' : 'reach-peak(rear/front)' };
    if (allC.length < 4 || contactsL.length < 2 || contactsR.length < 2) {
      res.ok = false; res.error = '걸음(뒤꿈치 접지)을 충분히 찾지 못했습니다 (접지 ' + allC.length + '회). 전신이 화면에 꽉 차게, 옆모습이나 뒷모습으로 5~10걸음 다시 찍어 주세요.';
      return res;
    }
    var toeL = detectToeOffs(series, 'L', fps, contactsL, view === 'side' ? 'ankleRelX' : 'reach'), toeR = detectToeOffs(series, 'R', fps, contactsR, view === 'side' ? 'ankleRelX' : 'reach');
    var rear = view === 'side' ? null : computeRearMetrics(series, view, fps, { contactsL: contactsL, contactsR: contactsR, toeL: toeL, toeR: toeR, allCU: allC.length });
    if (rear) res.rear = { shoulderWidth: rear.shW, strideSec: rear.items.P4.strideT || null };

    function at(field, side, idx) { return series[idx].legs[side][field]; }

    // --- 접지 이벤트별 측정 ---
    // 뒷모습·정면은 화면 내각의 굽힘 크기(kneeFlexAbs), 옆모습은 기존 부호 있는 kneeFlex(신전 = 음수)
    var kfField = view === 'side' ? 'kneeFlex' : 'kneeFlexAbs';
    function collectSide(side, contacts, toeOffs) {
      var per = [];
      contacts.forEach(function (c, k) {
        var to = toeOffs[k] !== undefined ? toeOffs[k] : Math.min(series.length - 1, c + Math.round(fps * 0.35));
        var stanceLen = Math.max(1, to - c);
        var tC = series[c].t, tTo = series[to].t, stanceSec = Math.max(0, tTo - tC);
        var kneePeak = 0, kneePeakI = c, extMin = 999, hipMin = 999, hipAccept = [], pitchC = at('footPitch', side, c);
        for (var i = c; i <= to; i++) {
          var kf = at(kfField, side, i);
          if (kf > kneePeak) { kneePeak = kf; kneePeakI = i; }
          if (kf < extMin) extMin = kf;
          var hf = at('hipFlex', side, i);
          if (hf < hipMin) hipMin = hf;
        }
        // 입각기 초반 30% 구간(실제 초 단위 시간 기준)의 최대 무릎 굽힘
        var loadEnd = c;
        for (var j = c; j <= to; j++) { if (series[j].t <= tC + 0.30 * stanceSec + 1e-9) loadEnd = j; }
        var kneeLoad = 0;
        for (var j2 = c; j2 <= loadEnd; j2++) kneeLoad = Math.max(kneeLoad, at(kfField, side, j2));
        // 15% 지점(실제 초 단위 시간) 고관절 굴곡(수용)
        var aIdx = c;
        for (var j3 = c; j3 <= to; j3++) { if (series[j3].t <= tC + 0.15 * stanceSec + 1e-9) aIdx = j3; }
        aIdx = Math.min(to, aIdx);
        per.push({
          c: c, to: to, stanceLen: stanceLen, stanceSec: stanceSec, pitchContact: pitchC,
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
      if (!viewSet[code]) { res.items[code] = 0; res.evidence[code] = { score: 0, reason: (code === 'F2' && view === 'side') ? F2_SIDE_EXCLUDED_REASON : '이 촬영 방향(' + view + ')에서는 판단 불가 — 추가 영상 필요' }; return; }
      if (view !== 'side' && SAGITTAL_ONLY[code]) {
        res.items[code] = 0;
        res.evidence[code] = { score: 0, reason: (VIEW_NAME[view] || view) + '에서는 시상면(옆모습) 전용 각도 지표를 쓸 수 없어 판단 불가(0) — 옆모습 영상 필요' };
        return;
      }
      if (visRate < 0.75) { res.items[code] = 0; res.evidence[code] = { score: 0, reason: '핵심 관절 가시율이 75% 미만(' + Math.round(visRate * 100) + '%)이라 판단 불가' }; return; }
      val = clamp(Math.round(val), 0, 5);
      res.items[code] = val;
      res.evidence[code] = { score: val, reason: reason, metric: metric };
    }

    // F1 뒤꿈치 접촉 위치 — 2026-12-28 교정: 좌우 폭 항목이라 뒷모습·정면이 주 채점, 옆모습은 「대략 판단·확신도 낮음」 보조.
    res.itemLR = res.itemLR || {};
    res.fistScene = detectFistScene(frames);
    var pitchC = avgPer('pitchContact');
    res.metrics.footPitchAtContactDeg = Math.round(pitchC * 10) / 10;
    if (view === 'side') {
      var pitchL = perL.length ? mean(perL.map(function (p) { return p.pitchContact; })) : null;
      var pitchR = perR.length ? mean(perR.map(function (p) { return p.pitchContact; })) : null;
      var sF1L = pitchL === null ? 0 : levelScore(pitchL, [8, 5, 2, -1]);
      var sF1R = pitchR === null ? 0 : levelScore(pitchR, [8, 5, 2, -1]);
      var f1sideOnes = [sF1L, sF1R].filter(function (x) { return x > 0; });
      var sF1side = f1sideOnes.length ? clamp(Math.round(mean(f1sideOnes)), 0, 5) : 0;
      setItem('F1', sF1side, '옆에서 본 대략 판단(확신도 낮음) — 접지 순간 발끝 들림 왼쪽 ' + (pitchL === null ? '—' : round1(pitchL) + '°') + ' · 오른쪽 ' + (pitchR === null ? '—' : round1(pitchR) + '°') + ' (뒤꿈치가 먼저 닿을수록 높음 · 좌우 폭은 뒤·앞에서 더 정확)', res.metrics.footPitchAtContactDeg);
      if (res.items.F1 > 0) {
        res.evidence.F1.confidence = '낮음'; res.evidence.F1.source = 'side'; res.evidence.F1.approx = true;
        res.itemLR.F1 = { view: 'side', confidence: '낮음',
          L: pitchL === null ? null : { score: sF1L, value: round1(pitchL), label: F1_HEEL_LABELS[5 - sF1L] || '' },
          R: pitchR === null ? null : { score: sF1R, value: round1(pitchR), label: F1_HEEL_LABELS[5 - sF1R] || '' } };
      }
    } else if (rear) {
      var f1i = rear.items.F1;
      if (f1i.ok) {
        var sF1Lr = f1i.L !== null ? f1HeelScore(f1i.L) : 0, sF1Rr = f1i.R !== null ? f1HeelScore(f1i.R) : 0;
        var f1rOnes = [sF1Lr, sF1Rr].filter(function (x) { return x > 0; });
        var sF1r = f1rOnes.length ? clamp(Math.round(mean(f1rOnes)), 1, 5) : 0;
        var pctL = f1i.L !== null ? Math.round(f1i.L * 1000) / 10 : null, pctR = f1i.R !== null ? Math.round(f1i.R * 1000) / 10 : null;
        res.metrics.heelContactOutRatioPctL = pctL; res.metrics.heelContactOutRatioPctR = pctR;
        var f1viewTxt = view === 'rear' ? '뒤에서 봄' : '앞에서 봄';
        setItem('F1', sF1r, f1viewTxt + ' — 뒤꿈치가 발목선보다 몸 안쪽으로 기울어 닿는 정도(음수일수록 외측 테두리 먼저 · 어깨폭 대비) 왼발 ' + (pctL === null ? '판단불가' : pctL + '% ' + f1HeelLabel(f1i.L) + ' ' + sF1Lr + '점') + ' · 오른발 ' + (pctR === null ? '판단불가' : pctR + '% ' + f1HeelLabel(f1i.R) + ' ' + sF1Rr + '점'), pctL !== null ? pctL : pctR);
        if (res.items.F1 > 0) {
          res.evidence.F1.confidence = '중간'; res.evidence.F1.source = view;
          res.itemLR.F1 = { view: view, confidence: '중간',
            L: f1i.L === null ? null : { score: sF1Lr, value: pctL, label: f1HeelLabel(f1i.L) },
            R: f1i.R === null ? null : { score: sF1Rr, value: pctR, label: f1HeelLabel(f1i.R) } };
        }
      } else setItem('F1', 0, f1i.reason, null);
    } else setItem('F1', 0, NO_METRIC_REASON.F1, null);

    // F2 발 진행 방향 — 뒷모습·정면만 채점(2027-01-02 안 C: 옆모습 제외). 5~1점 5단계 + 방향(안쪽/바깥)은 점수 옆에 따로 표기 · 잠정 기준(검토 중 2번).
    //   지표: (발끝이 뒤꿈치보다 바깥쪽으로 벌어진 x 거리) ÷ 어깨폭, 지지기 평균. + 바깥(toe-out) / − 안쪽(toe-in).
    //   점수 경계는 각도(°) 기준을 비율로 환산해 적용한다(f2RatioToDeg).
    if (rear) {
      var f2i = rear.items.F2;
      if (f2i.ok) {
        res.metrics.toeOutRatioPct = Math.round(f2i.ratio * 1000) / 10;
        var f2deg = f2RatioToDeg(f2i.ratio);
        res.metrics.footProgressionEstDeg = round1(f2deg);
        var f2degL = f2i.ratioL === null ? null : f2RatioToDeg(f2i.ratioL), f2degR = f2i.ratioR === null ? null : f2RatioToDeg(f2i.ratioR);
        var f2sL = f2degL === null ? 0 : f2ScoreFromDeg(f2degL), f2sR = f2degR === null ? 0 : f2ScoreFromDeg(f2degR);
        var f2Score = (f2sL > 0 && f2sR > 0) ? clamp(Math.round((f2sL + f2sR) / 2), 1, 5) : f2ScoreFromDeg(f2deg);
        var f2pctL = f2i.ratioL === null ? null : Math.round(f2i.ratioL * 1000) / 10, f2pctR = f2i.ratioR === null ? null : Math.round(f2i.ratioR * 1000) / 10;
        var f2dirTxt = f2i.ratio < 0 ? '안쪽(toe-in) 말림' : '바깥(toe-out) 벌어짐';
        res.metrics.footProgressionDir = f2i.ratio < 0 ? '안쪽' : '바깥';
        setItem('F2', f2Score, '발끝-뒤꿈치 바깥 벌어짐 어깨폭 대비 ' + res.metrics.toeOutRatioPct + '% ≈ 약 ' + round1(f2deg) + '° ' + f2dirTxt + ' (발 25cm·어깨폭 40cm 가정 어림 · 양발·지지기 평균 · 지지 프레임 ' + f2i.n + ') · 왼발 ' + (f2pctL === null ? '판단불가' : f2pctL + '% ≈ ' + round1(f2degL) + '° ' + f2DirLabel(f2degL) + ' ' + f2sL + '점') + ' · 오른발 ' + (f2pctR === null ? '판단불가' : f2pctR + '% ≈ ' + round1(f2degR) + '° ' + f2DirLabel(f2degR) + ' ' + f2sR + '점') + ' · ' + F2_DIR_REVIEW_NOTE, res.metrics.toeOutRatioPct);
        if (res.items.F2 > 0) {
          res.evidence.F2.confidence = '중간'; res.evidence.F2.source = view; res.evidence.F2.review = '검토 중 2번(F2) 잠정 기준';
          res.evidence.F2.direction = f2DirLabel(f2deg);
          res.itemLR.F2 = { view: view, confidence: '중간', direction: f2DirLabel(f2deg), estDeg: round1(f2deg),
            L: f2i.ratioL === null ? null : { score: f2sL, value: round1(f2degL), label: f2DirLabel(f2degL) + ' 약 ' + round1(f2degL) + '°' },
            R: f2i.ratioR === null ? null : { score: f2sR, value: round1(f2degR), label: f2DirLabel(f2degR) + ' 약 ' + round1(f2degR) + '°' } };
        }
      } else setItem('F2', 0, f2i.reason, null);
    } else setItem('F2', 0, F2_SIDE_EXCLUDED_REASON, null);

    // F3 발 굴림 흐름 — 접지→토오프까지 발목의 전방 이동 거리와 발 각도 전환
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
    setItem('F3', sF3, '접지~토오프 사이 발 각도 전환 폭 ' + res.metrics.pressureRollDeg + '° (클수록 발 굴림이 이어짐)', res.metrics.pressureRollDeg);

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

    // K2 무릎 정렬 — 뒷모습·정면: 무릎이 엉덩이–발목 선에서 좌우로 벗어난 정면 투영 각(도, 절댓값 평균). + 안쪽(X 경향) / − 바깥(O 경향)
    if (rear) {
      var k2i = rear.items.K2;
      if (k2i.ok) {
        res.metrics.kneeAlignDevDeg = Math.round(k2i.meanAbsDeg * 10) / 10;
        res.metrics.kneeAlignSignedDeg = Math.round(k2i.meanSignedDeg * 10) / 10;
        setItem('K2', levelScore(k2i.meanAbsDeg, [7, 11, 15, 21], true), '무릎이 엉덩이–발목 선에서 좌우로 벗어난 각 평균 ' + res.metrics.kneeAlignDevDeg + '° (부호 평균 ' + res.metrics.kneeAlignSignedDeg + '° · +안쪽(X) / −바깥(O) · 지지 프레임 ' + k2i.n + ')', res.metrics.kneeAlignDevDeg);
      } else setItem('K2', 0, k2i.reason, null);
    } else setItem('K2', 0, NO_METRIC_REASON.K2, null);

    // K3 좌우 무릎 리듬 차이 — 한쪽 kneeLoad 평균이 2° 미만이면 비율이 100%로 부풀려져 판단 불가(0)
    var kl = mean(perL.map(function (p) { return p.kneeLoad; })), kr = mean(perR.map(function (p) { return p.kneeLoad; }));
    if (Math.min(kl, kr) < 2) {
      res.metrics.kneeRhythmDiffPct = null;
      res.metrics.kneeLoadMeanL = round1(kl); res.metrics.kneeLoadMeanR = round1(kr);
      setItem('K3', 0, '한쪽 무릎 굽힘 평균이 2° 미만(왼쪽 ' + round1(kl) + '° · 오른쪽 ' + round1(kr) + '°)이라 좌우 차이를 판단 불가(0)', null);
    } else {
      var diffK = Math.abs(kl - kr) / (Math.max(kl, kr, 1e-6));
      res.metrics.kneeRhythmDiffPct = Math.round(diffK * 1000) / 10;
      res.metrics.kneeLoadMeanL = round1(kl); res.metrics.kneeLoadMeanR = round1(kr);
      setItem('K3', levelScore(diffK, [0.1, 0.2, 0.3, 0.45], true), '좌우 무릎 굽힘 차이 ' + res.metrics.kneeRhythmDiffPct + '% (왼쪽 ' + round1(kl) + '° · 오른쪽 ' + round1(kr) + '°)', res.metrics.kneeRhythmDiffPct);
    }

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

    // H4 좌우 체중수용 차이(지지 시간) — 프레임 수 대신 실제 초 단위 시간(접지~토오프), 좌우 각 3회 이상 접지 가드
    var stL = mean(perL.map(function (p) { return p.stanceSec; })), stR = mean(perR.map(function (p) { return p.stanceSec; }));
    res.metrics.stanceTimeSecL = Math.round(stL * 100) / 100; res.metrics.stanceTimeSecR = Math.round(stR * 100) / 100;
    if (contactsL.length < 3 || contactsR.length < 3 || allC.length < 6) {
      res.metrics.stanceTimeDiffPct = null;
      setItem('H4', 0, '좌우 접지가 각 3회 이상(걸음 6회 이상) 검출되지 않아 지지 시간 차이를 판단 불가(0) — 접지 왼쪽 ' + contactsL.length + '회 · 오른쪽 ' + contactsR.length + '회', null);
    } else {
      var diffSt = Math.abs(stL - stR) / Math.max(stL, stR, 1e-6);
      res.metrics.stanceTimeDiffPct = Math.round(diffSt * 1000) / 10;
      setItem('H4', levelScore(diffSt, [0.08, 0.15, 0.25, 0.40], true), '좌우 지지 시간 차이 ' + res.metrics.stanceTimeDiffPct + '% (왼쪽 평균 ' + res.metrics.stanceTimeSecL + '초 · 오른쪽 ' + res.metrics.stanceTimeSecR + '초)', res.metrics.stanceTimeDiffPct);
    }

    // P1 골반 좌우 흔들림 — 뒷모습·정면: 골반 중심이 어깨 중심선 아래에서 좌우로 벗어난 진폭(0.5~3Hz 대역, 표준편차×√2) ÷ 어깨폭
    if (rear) {
      var p1i = rear.items.P1;
      if (p1i.ok) {
        res.metrics.pelvicSwayAmpPct = Math.round(p1i.amp * 1000) / 10;
        res.metrics.pelvicSwayAbsPct = Math.round(p1i.absAmp * 1000) / 10;
        setItem('P1', levelScore(p1i.amp, [0.05, 0.08, 0.12, 0.18], true), '골반이 어깨 중심선 아래에서 좌우로 흔들린 진폭 어깨폭 대비 ' + res.metrics.pelvicSwayAmpPct + '% (참고: 카메라 흔들림 포함 절대 진폭 ' + res.metrics.pelvicSwayAbsPct + '%)', res.metrics.pelvicSwayAmpPct);
      } else setItem('P1', 0, p1i.reason, null);
    } else setItem('P1', 0, NO_METRIC_REASON.P1, null);

    // P2 중심이동의 부드러움 — 걸음 길이 변동계수(접지 간 발 위치 거리 ÷ 몸통 길이). 걸음 6회 이상 가드
    if (allC.length < 6) {
      res.metrics.stepLengthCV = null;
      setItem('P2', 0, '걸음(접지)이 6회 이상 검출되지 않아(현재 ' + allC.length + '회) 걸음 길이 변동을 판단 불가(0)', null);
    } else {
      var stepLen = [];
      for (var si = 1; si < allC.length; si++) {
        var c0i = allC[si - 1], c1i = allC[si];
        var a0 = series[c0i.i].legs[c0i.side].ankle, a1 = series[c1i.i].legs[c1i.side].ankle;
        var distStep = Math.hypot(a1.x - a0.x, a1.y - a0.y);
        var scMean = ((series[c0i.i].scale || 0.3) + (series[c1i.i].scale || 0.3)) / 2;
        stepLen.push(distStep / Math.max(0.05, scMean));
      }
      var cv = std(stepLen) / (mean(stepLen) || 1e-6);
      res.metrics.stepLengthCV = Math.round(cv * 1000) / 10;
      res.metrics.stepCount = allC.length;
      setItem('P2', levelScore(cv, [0.10, 0.16, 0.24, 0.35], true), '한 걸음 길이 변동 ' + res.metrics.stepLengthCV + '% (걸음 ' + allC.length + '회 · 몸통 길이 기준)', res.metrics.stepLengthCV);
    }

    // P3 골반과 몸통의 연결 — 어깨-골반 앞뒤 위상 변화 진폭
    var shRel = series.map(function (f) { return f.shoulderRelX; });
    var shAmp = std(shRel) * Math.SQRT2;
    res.metrics.trunkRotationAmp = Math.round(shAmp * 1000) / 1000;
    setItem('P3', levelScore(shAmp, [0.03, 0.02, 0.012, 0.005]), '어깨-골반 앞뒤 교차 진폭 ' + res.metrics.trunkRotationAmp, res.metrics.trunkRotationAmp);

    // P4 회전 리듬 — 뒷모습·정면: 골반–어깨 좌우 교차 이동의 (a) 좌우 대칭 차 (b) 보행주기 사인파 설명도 R²
    if (rear) {
      var p4i = rear.items.P4;
      if (p4i.ok) {
        res.metrics.rotRhythmSymPct = Math.round(p4i.sym * 1000) / 10;
        res.metrics.rotRhythmFit = Math.round(p4i.fit * 100) / 100;
        res.metrics.rotRhythmAmpPct = Math.round(p4i.amp * 1000) / 10;
        res.metrics.strideSecRear = Math.round(p4i.strideT * 100) / 100;
        var p4s = (p4i.sym <= 0.10 && p4i.fit >= 0.60) ? 5 : (p4i.sym <= 0.18 && p4i.fit >= 0.45) ? 4 : (p4i.sym <= 0.28 && p4i.fit >= 0.30) ? 3 : (p4i.sym <= 0.40 && p4i.fit >= 0.20) ? 2 : 1;
        setItem('P4', p4s, '골반–어깨 좌우 교차 리듬 — 좌우 대칭 차 ' + res.metrics.rotRhythmSymPct + '% · 보행주기 ' + p4i.strideT.toFixed(2) + '초 리듬 설명도 ' + res.metrics.rotRhythmFit + ' · 교차 진폭 어깨폭 대비 ' + res.metrics.rotRhythmAmpPct + '%', res.metrics.rotRhythmSymPct);
      } else setItem('P4', 0, p4i.reason, null);
    } else setItem('P4', 0, NO_METRIC_REASON.P4, null);

    // A1 머리 중심선 — 귀가 어깨 중심보다 앞으로 나온 정도(몸통 길이 기준 비율)
    var headOffs = series.map(function (f) { return f.headOffset / (f.scale || 0.3); });
    var headMean = mean(headOffs);
    res.metrics.headForwardRatio = Math.round(headMean * 1000) / 1000;
    setItem('A1', levelScore(headMean, [0.06, 0.12, 0.2, 0.3], true), '머리(귀)가 어깨보다 앞으로 나온 비율 ' + res.metrics.headForwardRatio, res.metrics.headForwardRatio);

    // A2 어깨 높이와 긴장 — 뒷모습·정면: |어깨 왼 y − 오른 y| ÷ 어깨폭 (프레임별 값의 중앙값)
    if (rear) {
      var a2i = rear.items.A2;
      if (a2i.ok) {
        res.metrics.shoulderHeightDiffPct = Math.round(a2i.ratio * 1000) / 10;
        res.metrics.shoulderTiltDeg = Math.round(Math.atan(a2i.ratio) * 1800 / Math.PI) / 10;
        setItem('A2', levelScore(a2i.ratio, [0.03, 0.05, 0.08, 0.12], true), '어깨 좌우 높이 차 어깨폭 대비 ' + res.metrics.shoulderHeightDiffPct + '% (약 ' + res.metrics.shoulderTiltDeg + '° · 중앙값)', res.metrics.shoulderHeightDiffPct);
      } else setItem('A2', 0, a2i.reason, null);
    } else setItem('A2', 0, NO_METRIC_REASON.A2, null);

    // A3 팔 흔들림 — 어깨 기준 상대 x 진폭(좌우 차이). 절대 x(사람의 화면 이동 폭)가 섞이지 않게 상대 x로 계산
    function wristRelRange(side) {
      var xs = series.map(function (f) { return f.legs[side].wrist.x - f.legs[side].shoulder.x; });
      return Math.max.apply(null, xs) - Math.min.apply(null, xs);
    }
    var wrL = wristRelRange('L'), wrR = wristRelRange('R');
    var armDiff = Math.abs(wrL - wrR) / Math.max(wrL, wrR, 1e-6);
    res.metrics.armSwingRange = Math.round(Math.max(wrL, wrR) * 1000) / 1000;
    res.metrics.armSwingRangeL = Math.round(wrL * 1000) / 1000; res.metrics.armSwingRangeR = Math.round(wrR * 1000) / 1000;
    res.metrics.armSwingDiffPct = Math.round(armDiff * 1000) / 10;
    var armS = armDiff <= 0.2 && Math.max(wrL, wrR) >= 0.05 ? 5 : (armDiff <= 0.3 ? 4 : (armDiff <= 0.45 ? 3 : (armDiff <= 0.6 ? 2 : 1)));
    setItem('A3', armS, '팔 흔들기 진폭(어깨 기준) 왼쪽 ' + res.metrics.armSwingRangeL + ' · 오른쪽 ' + res.metrics.armSwingRangeR + ' · 좌우 차 ' + res.metrics.armSwingDiffPct + '%', res.metrics.armSwingDiffPct);

    // A4 상체 리듬 — 몸통 기울기(위쪽 기준 각)의 흔들림 진폭
    var trRel = series.map(function (f) { return f.trunkAngle; });
    var trAmp = std(trRel);
    res.metrics.trunkRhythmAmpDeg = Math.round(trAmp * 10) / 10;
    setItem('A4', levelScore(trAmp, [3, 5, 7, 10], true), '몸통 기울기 흔들림 ' + res.metrics.trunkRhythmAmpDeg + '° (위쪽 수직 기준)', res.metrics.trunkRhythmAmpDeg);

    // 좌우 비교 지표(부호 있는 왼쪽/오른쪽 값) — GP(관찰 패턴) 위치 속성(side)의 초기 추정 근거.
    // 시상면(옆모습) 전용 각도(hipFlex·footPitch·kneeHyperExt)가 들어가므로 옆모습에서만 만든다.
    // 뒷모습·정면에서 이 값으로 GP 좌우를 채우면 "무릎의 좌우 위치" 같은 착시가 그대로 점선택이 된다 → 비움.
    res.sideCompare = null;
    res.sideAiDisabled = view !== 'side';
    res.sideAiNote = view !== 'side' ? ((VIEW_NAME[view] || view) + ' 영상은 좌우 각도 착시 방지를 위해 AI 좌우 자동 추정을 비워 두었습니다. 영상을 보고 직접 골라 주세요.') : null;
    if (view === 'side') {
      function sideAvg(per, fn) { return mean(per.map(fn)); }
      function r1x(v) { return Math.round(v * 10) / 10; }
      res.sideCompare = {
        heelPitch: { L: r1x(sideAvg(perL, function (p) { return p.pitchContact; })), R: r1x(sideAvg(perR, function (p) { return p.pitchContact; })) },
        footRoll: { L: r1x(sideAvg(perL, function (p) { return Math.abs(p.pitchContact) + Math.abs(p.pitchToeOff); })), R: r1x(sideAvg(perR, function (p) { return Math.abs(p.pitchContact) + Math.abs(p.pitchToeOff); })) },
        toeOffPitch: { L: r1x(-sideAvg(perL, function (p) { return p.pitchToeOff; })), R: r1x(-sideAvg(perR, function (p) { return p.pitchToeOff; })) },
        kneeLoad: { L: r1x(kl), R: r1x(kr) },
        kneeHyperExt: { L: r1x(Math.max(0, -Math.min.apply(null, perL.map(function (p) { return p.extMin; })))), R: r1x(Math.max(0, -Math.min.apply(null, perR.map(function (p) { return p.extMin; })))) },
        hipContact: { L: r1x(sideAvg(perL, function (p) { return p.hipContact; })), R: r1x(sideAvg(perR, function (p) { return p.hipContact; })) },
        hipAccept: { L: r1x(sideAvg(perL, function (p) { return p.hipAccept; })), R: r1x(sideAvg(perR, function (p) { return p.hipAccept; })) },
        hipExtension: { L: r1x(-sideAvg(perL, function (p) { return p.hipMin; })), R: r1x(-sideAvg(perR, function (p) { return p.hipMin; })) },
        stanceLen: { L: Math.round(stL * 100) / 100, R: Math.round(stR * 100) / 100 }, // 초(sec) 단위
        armSwing: { L: Math.round(wrL * 1000) / 1000, R: Math.round(wrR * 1000) / 1000 }
      };
    }

    res.contacts = allC.length;
    var spanSec = series[allC[allC.length - 1].i].t - series[allC[0].i].t;
    res.cadence = spanSec > 0 ? Math.round(60 / (spanSec / Math.max(1, allC.length - 1))) : null;
    return res;
  }

  /* ========== 합성 랜드마크 시퀀스(검증·데모용) ========== */
  function makeSyntheticGait(profile) {
    var p = Object.assign({
      fps: 30, duration: 6, cycleHz: 1.0, visibility: 0.95,
      heelFirstDeg: 10, pressureRoll: 1, toeOffDeg: 14, kneeLoadDeg: 14, kneeAsym: 0.05,
      hyperExtDeg: 0, hipContactDeg: 20, hipAcceptDeg: 10, hipExtDeg: 12, stanceAsym: 0.05,
      stepCv: 0.04, shoulderHipCoupling: 0.9, headForward: 0.02, armSwingAmp: 0.06, armAsym: 0.05,
      trunkOscDeg: 2, trunkLeanDeg: 6, toeOutDeg: 0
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
        // toeOutDeg: 옆모습에서 발끝이 몸 바깥으로 돈 각(팔자). 발끝을 깊이(z) 쪽으로 돌리고 x 투영을 줄인다.
        var toeOutRad = rad(p.toeOutDeg || 0);
        var toe = { x: heel.x + L3 * Math.cos(rad(lp.pitch)) * Math.cos(toeOutRad), y: heel.y - L3 * Math.sin(rad(lp.pitch)), z: (side === 'L' ? -1 : 1) * L3 * Math.sin(toeOutRad) };
        var idx = side === 'L' ? [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE, LM.L_HEEL, LM.L_FOOT_INDEX] : [LM.R_HIP, LM.R_KNEE, LM.R_ANKLE, LM.R_HEEL, LM.R_FOOT_INDEX];
        function put(i, pt, v) { lm[i] = { x: pt.x, y: pt.y, z: pt.z || 0, visibility: v === undefined ? p.visibility : v }; }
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

  /* ========== 합성 뒷모습 랜드마크 시퀀스(뒷모습 전용 지표 회귀 검증용) ==========
   *  뒷모습에서 실제로 보이는 2D 성분만 만든다: 좌우(x)·세로(y)만 있고, 발은 깊이(화면 앞뒤)로 나가는
   *  대신 'reach 템플릿'(입각기 초반 국소 최대 → 토오프 무렵 국소 최소)으로 화면 세로 거리를 흥내낸다.
   *  파라미터를 바꿔 지표가 의도한 방향으로 반응하는지(회귀 테스트) 확인한다. */
  function makeSyntheticRearGait(profile) {
    var p = Object.assign({
      fps: 30, duration: 6, cycleHz: 1.0, visibility: 0.95,
      swayAmp: 0.03,        // 골반 좌우 흔들림 진폭(어깨폭 대비)
      swayAsym: 0,          // 좌우 단일지지 진폭 비대칭(0=대칭)
      shoulderHeightRatio: 0, // |어깨 y 높이차| / 어깨폭
      toeOutRatio: 0.08,    // (발끝−뒤꿈치 바깥 x) / 어깨폭 (+ toe-out / − toe-in)
      kneeValgusDeg: 3,     // 무릎 안쪽(외반) 벗어난 각(도)
      stanceAsym: 0,        // 좌우 지지 시간 비대칭
      armSwing: 0.03,       // 팔 좌우 흔들 진폭(정규화 좌표)
      faceVisibility: null, // 얼굴(코·눈·귀) 가시율 — 기본은 visibility 와 같다. 통합 모드 앞/뒤 구분 시험에서 낮춰 쓴다.
      heelContactOutRatio: -0.10 // 접지 때 뒤꿈치가 발목선보다 몸 바깥쪽으로 벗어난 거리 ÷ 어깨폭 (음수 = 안쪽 쏠림 = 외측 테두리 먼저 = 정상)
    }, profile || {});
    var faceV = p.faceVisibility === null || p.faceVisibility === undefined ? p.visibility : p.faceVisibility;
    var frames = [], n = Math.round(p.fps * p.duration);
    var trunkLen = 0.30, shW = 0.26, hipW = 0.13, hipX0 = 0.5, hipY0 = 0.40;
    var sL = 0.60 * (1 + p.stanceAsym / 2), sR = 0.60 * (1 - p.stanceAsym / 2);
    var footHalf = 0.22; // 지지 발 좌우 반폭 ÷ 어깨폭
    function tmpl(q, s) { // hip→ankle 화면 세로 거리 ÷ 몸통 길이. q=0 접지, q=s 토오프
      if (q < s) {
        var u = q / s;
        if (u < 0.15) return 1.30 + 0.10 * (u / 0.15);
        return 1.40 - 0.34 * ((u - 0.15) / 0.85);
      }
      var v = (q - s) / (1 - s);
      if (v < 0.35) return 1.06 - 0.09 * (v / 0.35);
      return 0.97 + 0.33 * ((v - 0.35) / 0.65);
    }
    for (var f = 0; f < n; f++) {
      var t = f / p.fps, ph = (t * p.cycleHz) % 1;
      var lm = [];
      for (var k = 0; k < 33; k++) lm.push({ x: 0, y: 0, z: 0, visibility: 0 });
      var sn = Math.sin(2 * Math.PI * ph);
      var sway = p.swayAmp * shW * sn * (sn >= 0 ? (1 + p.swayAsym) : (1 - p.swayAsym));
      var hipMid = { x: hipX0 + sway, y: hipY0 + 0.004 * Math.cos(4 * Math.PI * ph) };
      // 어깨는 골반 좌우 흔들림을 따라가지 않고 거의 제자리(작은 물결만) — 골반이 몸통 밑에서 흔들리는 상황
      var shMid = { x: hipX0 + 0.004 * sn, y: hipMid.y - trunkLen };
      var dY = p.shoulderHeightRatio * shW / 2;
      var sLp = { x: shMid.x - shW / 2, y: shMid.y - dY }, sRp = { x: shMid.x + shW / 2, y: shMid.y + dY };
      function put(i, pt, vv) { lm[i] = { x: pt.x, y: pt.y, z: 0, visibility: vv === undefined ? p.visibility : vv }; }
      put(LM.L_SHOULDER, sLp); put(LM.R_SHOULDER, sRp);
      // 머리(귀는 어깨 중심 바로 위)
      put(LM.NOSE, { x: shMid.x, y: shMid.y - 0.09 }, faceV);
      put(LM.L_EAR, { x: shMid.x - 0.01, y: shMid.y - 0.07 }, faceV);
      put(LM.R_EAR, { x: shMid.x + 0.01, y: shMid.y - 0.07 }, faceV);
      lm[2] = { x: shMid.x - 0.02, y: shMid.y - 0.085, z: 0, visibility: faceV }; lm[5] = { x: shMid.x + 0.02, y: shMid.y - 0.085, z: 0, visibility: faceV };
      [['L', -1, 0, sL], ['R', 1, 0.5, sR]].forEach(function (cfg) {
        var side = cfg[0], sgn = cfg[1], q = (ph + cfg[2]) % 1, s = cfg[3];
        var hipP = { x: hipMid.x + sgn * hipW / 2, y: hipMid.y };
        var anP = { x: hipMid.x + sgn * footHalf * shW, y: hipMid.y + trunkLen * tmpl(q, s) };
        var knY = hipP.y + 0.5 * (anP.y - hipP.y), xLine = hipP.x + 0.5 * (anP.x - hipP.x);
        var inward = -sgn; // 왼쪽 다리 안쪽 = +x, 오른쪽 다리 안쪽 = −x
        var knP = { x: xLine + inward * Math.tan(p.kneeValgusDeg * Math.PI / 180) * Math.abs(knY - hipP.y), y: knY };
        var heP = { x: anP.x + sgn * p.heelContactOutRatio * shW, y: anP.y + 0.02 };
        var toP = { x: anP.x + sgn * (p.toeOutRatio + p.heelContactOutRatio) * shW, y: anP.y - 0.03 }; // sgn: L(−) 바깥 = −x · 발끝-뒤꿈치 벌어짐은 toeOutRatio 그대로
        var shP = side === 'L' ? sLp : sRp;
        var armPh = 2 * Math.PI * (ph + (side === 'L' ? 0.5 : 0));
        var wrP = { x: shP.x + sgn * 0.02 + p.armSwing * Math.cos(armPh), y: shP.y + 0.30 };
        var elP = { x: (shP.x + wrP.x) / 2, y: shP.y + 0.15 };
        var idx = side === 'L' ? [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE, LM.L_HEEL, LM.L_FOOT_INDEX, LM.L_WRIST, LM.L_ELBOW] : [LM.R_HIP, LM.R_KNEE, LM.R_ANKLE, LM.R_HEEL, LM.R_FOOT_INDEX, LM.R_WRIST, LM.R_ELBOW];
        put(idx[0], hipP); put(idx[1], knP); put(idx[2], anP); put(idx[3], heP); put(idx[4], toP); put(idx[5], wrP); put(idx[6], elP);
      });
      frames.push({ t: t, landmarks: lm });
    }
    return frames;
  }

  /* ========== 통합 촬영 모드 (2026-12-28) — 앞·뒤·옆이 섞인 영상을 구간으로 자동 분류 ==========
   *  프레임별 근거: 몸통 대비 어깨·골반의 좌우 폭(widthRatio), 어깨 좌우 깊이 차이(dz), 얼굴(코·눈) 가시율.
   *   - 폭 비율 ≥ 0.42 → 정면 쪽(앞/뒤). 얼굴이 보이면 앞(걷어옴), 안 보이면 뒤(걷어감)
   *   - 폭 비율 ≤ 0.28 → 옆
   *   - 그 사이는 깊이 차이가 크면(≥0.45) 옆, 아니면 불명
   *  구간 최소 길이 1.2초·12프레임 미만은 불명으로 버림. 각 구간에는 그 방향에서 판단 가능한 항목만 계산하고,
   *  합칠 때는 판단한 구간 점수의 평균(반올림), 판단 못 한 항목은 0(분모 제외) — 기존 score() 규칙 그대로. */
  var COMBINED_MIN_FRAMES = 12, COMBINED_MIN_SEC = 1.2, COMBINED_GAP_FRAMES = 6;
  function frameViewSignals(sm) {
    var out = [];
    sm.forEach(function (fr) {
      var p = fr.landmarks;
      function V(i) { var q = p[i]; return q && q.visibility !== undefined ? q.visibility : 0; }
      function present(i) { var q = p[i]; return !!q && (q.visibility === undefined ? true : q.visibility > 0) && ((q.x || 0) !== 0 || (q.y || 0) !== 0); }
      var shL = p[11] || { x: 0, y: 0, z: 0 }, shR = p[12] || { x: 0, y: 0, z: 0 }, hpL = p[23] || { x: 0, y: 0, z: 0 }, hpR = p[24] || { x: 0, y: 0, z: 0 };
      var shMid = { x: (shL.x + shR.x) / 2, y: (shL.y + shR.y) / 2 }, hpMid = { x: (hpL.x + hpR.x) / 2, y: (hpL.y + hpR.y) / 2 };
      var scale = Math.hypot(shMid.x - hpMid.x, shMid.y - hpMid.y) || 0.3;
      var shW = Math.abs(shL.x - shR.x), hipW = Math.abs(hpL.x - hpR.x);
      var widthRatio = Math.max(shW, hipW) / scale;
      var dz = Math.abs((shL.z || 0) - (shR.z || 0)) / scale;
      var fv = [];
      [0, 2, 5].forEach(function (i) { if (present(i)) fv.push(V(i)); });
      var faceVis = fv.length ? mean(fv) : null;
      var torsoVis = mean([V(11), V(12), V(23), V(24)]);
      var view = 'unknown', conf = 0;
      if (torsoVis >= 0.4) {
        if (widthRatio >= 0.42) {
          view = (faceVis !== null && faceVis < 0.5) ? 'rear' : 'front';
          conf = clamp(0.25 + (widthRatio - 0.42) / 0.25 * 0.45 + (faceVis !== null ? Math.abs(faceVis - 0.5) / 0.5 * 0.30 : 0), 0, 1);
        } else if (widthRatio <= 0.28) {
          view = 'side';
          conf = clamp(0.25 + (0.28 - widthRatio) / 0.15 * 0.45 + (dz >= 0.35 ? 0.30 : 0.10), 0, 1);
        } else if (dz >= 0.45) { view = 'side'; conf = 0.35; }
      }
      out.push({ view: view, conf: Math.round(conf * 100) / 100, widthRatio: Math.round(widthRatio * 100) / 100, faceVis: faceVis === null ? null : Math.round(faceVis * 100) / 100, dz: Math.round(dz * 100) / 100 });
    });
    return out;
  }
  function segDirection(smSub) { // 화면 이동 방향 — 골반 중심 x의 앞 30%와 뒤 30% 중앙값 차이
    var n = smSub.length; if (n < 4) return null;
    function hipx(f) { var p = f.landmarks; var a = p[23] || { x: 0 }, b = p[24] || { x: 0 }; return (a.x + b.x) / 2; }
    function trunkScale(f) { var p = f.landmarks; var a = p[11] || { x: 0, y: 0 }, b = p[12] || { x: 0, y: 0 }, c = p[23] || { x: 0, y: 0 }, d = p[24] || { x: 0, y: 0 }; return Math.hypot((a.x + b.x) / 2 - (c.x + d.x) / 2, (a.y + b.y) / 2 - (c.y + d.y) / 2) || 0.3; }
    var k = Math.max(2, Math.round(n * 0.3));
    var x1 = median(smSub.slice(0, k).map(hipx)), x2 = median(smSub.slice(n - k).map(hipx));
    var sc = median(smSub.map(trunkScale));
    var dx = x2 - x1;
    if (Math.abs(dx) < Math.max(0.05, 0.6 * sc)) return null;
    return dx > 0 ? 'right' : 'left';
  }
  function analyzeCombined(frames, opts) {
    opts = opts || {};
    var fps = opts.fps || 30;
    var scoring = global.AG_SCORING;
    var mirrorVal = opts.mirror || 'normal';
    if (mirrorVal === 'mirror') frames = unmirrorFrames(frames);
    var sm = smoothFrames(frames, opts.alpha || 0.5);
    var n = sm.length;
    var res = {
      ok: true, view: 'combined', fps: fps, frames: n, visibility: visibilityRate(sm), metrics: {}, items: {}, evidence: {}, events: {},
      sideCompare: null, sideAiDisabled: true, sideAiNote: '통합 영상은 구간별 좌우 비교를 하나로 합치지 않아 패턴 좌우 자동 추정을 비워 두었습니다. 좌우가 중요하면 옆모습 영상으로 따로 분석해 주세요.'
    };
    res.mirror = mirrorVal; res.mirrorSource = opts.mirrorSource || (mirrorVal === 'normal' ? 'default' : 'user'); res.mirrorBasis = opts.mirrorBasis || null;
    res.mirrorInfo = { value: mirrorVal, source: res.mirrorSource, basis: res.mirrorBasis, note: mirrorNote(mirrorVal, res.mirrorSource, res.mirrorBasis) };
    res.fistScene = detectFistScene(frames);
    res.itemLR = {};
    res.handConfirm = { answer: (opts.handConfirm === 'yes' || opts.handConfirm === 'no') ? opts.handConfirm : null, applied: false, by: opts.handBy || null, note: (opts.handConfirm === 'yes' || opts.handConfirm === 'no') ? '옆 구간에 적용' : '좌우는 아직 확인되지 않았습니다' };
    var itCodes = []; scoring.domains.forEach(function (d) { d.items.forEach(function (it) { itCodes.push(it.code); }); });
    itCodes.forEach(function (c) { res.items[c] = 0; res.evidence[c] = { score: 0, reason: '통합 영상에서 이 항목을 판단할 수 있는 구간이 없었습니다' }; });
    var sig = frameViewSignals(sm);
    var runs = [];
    sig.forEach(function (s, i) {
      var last = runs[runs.length - 1];
      if (last && last.label === s.view) { last.i1 = i; last.confs.push(s.conf); }
      else runs.push({ label: s.view, i0: i, i1: i, confs: [s.conf] });
    });
    // 옆 구간은 이동 방향이 바뀌는 곳(사람이 돌아설 때)에서 다시 나눈다 — 왼쪽/오른쪽 시점이 뒤바뀌므로
    var runs2 = [];
    runs.forEach(function (r) {
      if (r.label !== 'side' || (r.i1 - r.i0 + 1) < 8) { runs2.push(r); return; }
      var xs = [];
      for (var i = r.i0; i <= r.i1; i++) { var pp = sm[i].landmarks; xs.push((((pp[23] || {}).x || 0) + ((pp[24] || {}).x || 0)) / 2); }
      var w = Math.max(2, Math.round(fps * 0.4));
      var signs = xs.map(function (_, j) { var d = xs[Math.min(xs.length - 1, j + w)] - xs[Math.max(0, j - w)]; return Math.abs(d) < 0.03 ? 0 : (d > 0 ? 1 : -1); });
      var cur = null, subs = [];
      signs.forEach(function (s, j) {
        if (s === 0 && cur) s = cur.sign;
        if (!cur || (s !== 0 && s !== cur.sign)) { cur = { sign: s, a: r.i0 + j, b: r.i0 + j, confs: [r.confs[j]] }; subs.push(cur); }
        else { cur.b = r.i0 + j; cur.confs.push(r.confs[j]); }
      });
      if (subs.length <= 1) { runs2.push(r); return; }
      subs.forEach(function (sub) { runs2.push({ label: 'side', i0: sub.a, i1: sub.b, confs: sub.confs, splitByDir: true }); });
    });
    runs = runs2;
    var minFrames = Math.max(COMBINED_MIN_FRAMES, Math.ceil(fps * COMBINED_MIN_SEC));
    var kept = [], dropped = 0;
    runs.forEach(function (r) {
      var cnt = r.i1 - r.i0 + 1, dur = cnt / fps;
      r.frames = cnt; r.durSec = Math.round(dur * 10) / 10; r.conf = mean(r.confs);
      if (r.label !== 'unknown' && cnt >= minFrames && dur >= COMBINED_MIN_SEC - 1e-9) kept.push(r);
      else if (r.label !== 'unknown') dropped++;
    });
    var merged = [];
    kept.forEach(function (r) {
      var last = merged[merged.length - 1];
      // 방향으로 쪼갠 옆 구간은 다시 합치지 않는다(돌아선 것을 한 구간으로 뭉치면 방향이 사라진다)
      if (last && last.label === r.label && !r.splitByDir && !last.splitByDir && (r.i0 - last.i1 - 1) <= COMBINED_GAP_FRAMES) {
        last.i1 = r.i1; last.frames = last.i1 - last.i0 + 1; last.durSec = Math.round(last.frames / fps * 10) / 10; last.conf = (last.conf + r.conf) / 2; last.confs = last.confs.concat(r.confs);
      } else merged.push(r);
    });
    var userCam = (opts.cameraSide === 'left' || opts.cameraSide === 'right') ? opts.cameraSide : null;
    var segs = [], stepsTotal = 0;
    merged.forEach(function (r, k) {
      var sub = frames.slice(r.i0, r.i1 + 1);
      var dir = r.label === 'side' ? segDirection(sm.slice(r.i0, r.i1 + 1)) : null;
      var camSees = null, camSource = null;
      if (r.label === 'side') {
        if (userCam) { camSource = 'user'; camSees = (dir && dir !== userCam) ? (userCam === 'left' ? 'right' : 'left') : userCam; }
        else if (dir) { camSource = 'image'; camSees = dir; }
      }
      var an = analyzeFrames(sub, { view: r.label, fps: fps, cameraSide: camSees, handConfirm: opts.handConfirm, handBy: opts.handBy });
      var judged = 0; if (an.ok) itCodes.forEach(function (c) { if (an.items[c] > 0) judged++; });
      if (an.ok) stepsTotal += (an.events && an.events.steps) || 0;
      var directionText = r.label !== 'side' ? null : (dir === 'left' ? '옆→왼쪽 이동' : dir === 'right' ? '옆→오른쪽 이동' : '옆·이동 방향 불명');
      segs.push({
        no: k + 1, view: r.label, viewLabel: VIEW_NAME[r.label], startT: Math.round(sm[r.i0].t * 100) / 100, endT: Math.round(sm[r.i1].t * 100) / 100,
        durSec: r.durSec, frames: r.frames, ok: !!an.ok, error: an.error || null, judgeable: judged,
        confidence: an.ok ? (r.conf >= 0.55 ? '중간' : '낮음') : '낮음', directionText: directionText,
        imageDir: dir, cameraSees: camSees, cameraSource: camSource, sideInfo: an.sideInfo || null,
        items: an.ok ? an.items : null, evidence: an.ok ? an.evidence : null, metrics: an.ok ? an.metrics : null,
        itemLR: an.ok ? an.itemLR : null,
        visibility: an.visibility, steps: an.ok ? (an.events.steps || 0) : 0, _an: an
      });
    });
    itCodes.forEach(function (c) {
      var parts = segs.filter(function (s) { return s.ok && s._an.items[c] > 0; }).map(function (s) { return { no: s.no, view: s.viewLabel, viewKey: s.view, score: s._an.items[c], reason: s._an.evidence[c].reason, metric: s._an.evidence[c].metric, lr: s.itemLR ? s.itemLR[c] : null, ev: s._an.evidence[c] }; });
      if (!parts.length) return;
      // 2026-12-28(소장 확정): F1(뒤꿈치 접촉 위치)·F2(발 진행 방향)는 뒷모습·정면 값이 있으면 그 값을 우선하고, 옆모습 값은 「대략」으로 나란히 남긴다.
      if (c === 'F1' || c === 'F2') { // F2는 2027-01-02부터 옆모습에서 채점하지 않아(옆 viewSet 제외) prim(뒤·앞)만 남는다
        var prim = parts.filter(function (p) { return p.viewKey === 'rear' || p.viewKey === 'front'; });
        var sideP = parts.filter(function (p) { return p.viewKey === 'side'; });
        var rp = prim.filter(function (p) { return p.viewKey === 'rear'; });
        var useParts = prim.length ? (rp.length ? rp : prim) : sideP;
        var sc2p = clamp(Math.round(mean(useParts.map(function (p) { return p.score; }))), 1, 5);
        res.items[c] = sc2p;
        var reasonP = useParts.map(function (p) { return '[구간' + p.no + ' ' + p.view + '] ' + p.reason; }).join(' / ');
        if (prim.length && sideP.length) {
          reasonP += ' · 옆에서 본 대략: ' + sideP.map(function (p) {
            var lr = p.lr;
            if (!lr) return p.reason;
            return (lr.L ? '왼발 ' + lr.L.score + '점' : '왼발 판단불가') + ' · ' + (lr.R ? '오른발 ' + lr.R.score + '점' : '오른발 판단불가');
          }).join(' / ');
        }
        res.evidence[c] = { score: sc2p, reason: reasonP, metric: useParts.length === 1 ? useParts[0].metric : null, source: useParts[0].viewKey, confidence: useParts[0].viewKey === 'side' ? '낮음' : '중간' };
        var primLR = prim.length ? (rp.length ? rp[0].lr : prim[0].lr) : null;
        var sideLR = sideP.length ? sideP[0].lr : null;
        var baseLR = primLR || sideLR;
        if (baseLR) {
          res.itemLR[c] = Object.assign({}, baseLR, { others: (primLR && sideLR) ? [sideLR] : [] });
        }
        return;
      }
      var sc2 = clamp(Math.round(mean(parts.map(function (p) { return p.score; }))), 1, 5);
      res.items[c] = sc2;
      res.evidence[c] = { score: sc2, reason: parts.map(function (p) { return '[구간' + p.no + ' ' + p.view + '] ' + p.reason; }).join(' / '), metric: parts.length === 1 ? parts[0].metric : null };
    });
    var secBy = { side: 0, front: 0, rear: 0 }, framesBy = { side: 0, front: 0, rear: 0 }, okCount = 0;
    segs.forEach(function (s) {
      secBy[s.view] += s.durSec; framesBy[s.view] += s.frames;
      if (s.ok) okCount++;
      delete s._an;
    });
    ['side', 'front', 'rear'].forEach(function (v) { secBy[v] = Math.round(secBy[v] * 10) / 10; });
    var classifiedFrames = segs.reduce(function (a, s) { return a + s.frames; }, 0);
    var ratio = n ? classifiedFrames / n : 0;
    var okSegs = segs.filter(function (s) { return s.ok; });
    var minConf = okSegs.length ? Math.min.apply(null, okSegs.map(function (s) { return s.confidence === '중간' ? 0.6 : 0.35; })) : 0;
    var confLabel = (okCount >= 1 && ratio >= 0.7 && minConf >= 0.55) ? '중간' : '낮음';
    var summaryText = ['side', 'front', 'rear'].filter(function (v) { return secBy[v] > 0; }).map(function (v) { return VIEW_NAME[v] + ' ' + secBy[v].toFixed(1) + '초'; }).join(' · ') || '판별된 구간 없음';
    res.segments = segs;
    res.segmentSummary = {
      text: summaryText, totalSec: Math.round(n / fps * 10) / 10, classifiedSec: Math.round(classifiedFrames / fps * 10) / 10,
      classifiedRatio: Math.round(ratio * 100) / 100, confidence: confLabel, seconds: secBy, frames: framesBy, count: segs.length, okCount: okCount, droppedShort: dropped
    };
    res.events = { contactsL: [], contactsR: [], steps: stepsTotal, detector: 'combined-segments' };
    res.stepsTotal = stepsTotal;
    res.combinedCameraSide = userCam; res.cameraSide = userCam;
    if (!segs.length) { res.ok = false; res.error = '통합 모드: 앞·뒤·옆 구간을 찾지 못했습니다(1.2초·12프레임 이상 필요). 앞·뒤·옆이 다 보이게 10초 정도 걸어 주세요.'; }
    else if (!okSegs.length) { res.ok = false; res.error = '통합 모드: 구간은 찾았지만 걸음을 충분히 검출하지 못했습니다 — 1.2초 이상의 옆·앞·뒤 구간이 필요합니다.'; }
    return res;
  }
  /* 통합 모드 합성 클립: 앞(얼굴 보임) → 뒤(얼굴 안 보임) → 옆(옆모습·이동). profile 로 한 구간씩 끄거나 짧은 조각을 넣는다. */
  function makeSyntheticCombined(profile) {
    var p = Object.assign({ fps: 30, segSec: 3, front: true, rear: true, side: true, vxSide: 0.12, shortFrontSec: 0 }, profile || {});
    var frames = [], t0 = 0, fs = p.fps;
    function add(arr) { var dur = arr.length ? (arr[arr.length - 1].t + 1 / fs) : 0; arr.forEach(function (fr) { fr.t = fr.t + t0; frames.push(fr); }); t0 += dur; }
    if (p.shortFrontSec > 0) add(flipPoseX(makeSyntheticRearGait({ fps: fs, duration: p.shortFrontSec, faceVisibility: 0.95 })));
    if (p.front) add(flipPoseX(makeSyntheticRearGait({ fps: fs, duration: p.segSec, faceVisibility: 0.95 })));
    if (p.rear) add(makeSyntheticRearGait({ fps: fs, duration: p.segSec, faceVisibility: 0.15 }));
    if (p.side) {
      var c = makeSyntheticGait({ fps: fs, duration: p.segSec });
      c.forEach(function (fr) { fr.landmarks.forEach(function (q) { if (q) q.x += p.vxSide * fr.t; }); });
      add(c);
    }
    return frames;
  }

  global.AGFeatures = {
    LM: LM, smoothFrames: smoothFrames, visibilityRate: visibilityRate, resolveSideAssignment: resolveSideAssignment,
    buildSeries: buildSeries, detectContacts: detectContacts, detectRearContacts: detectRearContacts, mergeRearContacts: mergeRearContacts, analyzeFrames: analyzeFrames,
    analyzeCombined: analyzeCombined, frameViewSignals: frameViewSignals, segDirection: segDirection,
    unmirrorFrames: unmirrorFrames, flipPoseX: flipPoseX, estimateMirror: estimateMirror, mirrorNote: mirrorNote,
    bandPass: bandPass, median: median, computeRearMetrics: computeRearMetrics,
    f1HeelScore: f1HeelScore, f1HeelLabel: f1HeelLabel, detectFistScene: detectFistScene, F1_OUT_CUTS: F1_OUT_CUTS,
    f2RatioToDeg: f2RatioToDeg, f2DegToRatio: f2DegToRatio, f2ScoreFromDeg: f2ScoreFromDeg, f2Score: f2Score, f2DirLabel: f2DirLabel, f2BandWord: f2BandWord,
    F2_OUT_DEG_CUTS: F2_OUT_DEG_CUTS, F2_IN_DEG_CUTS: F2_IN_DEG_CUTS, F2_DIR_REVIEW_NOTE: F2_DIR_REVIEW_NOTE, F2_SIDE_EXCLUDED_REASON: F2_SIDE_EXCLUDED_REASON,
    makeSyntheticGait: makeSyntheticGait, makeSyntheticRearGait: makeSyntheticRearGait, makeSyntheticCombined: makeSyntheticCombined, levelScore: levelScore,
    VIEW_NAME: VIEW_NAME, SAGITTAL_ONLY: SAGITTAL_ONLY, NO_METRIC_REASON: NO_METRIC_REASON,
    COMBINED_MIN_FRAMES: COMBINED_MIN_FRAMES, COMBINED_MIN_SEC: COMBINED_MIN_SEC
  };
})(typeof window !== 'undefined' ? window : globalThis);
