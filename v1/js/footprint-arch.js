/* footprint-arch.js — 발자국 아치 지수 (Foot Arch Index) 계산 핵심 (공용)
 *
 * 쓰는 곳 두 군데 — 같은 파일 내용을 그대로 씁니다.
 *   1) algowalk.net/v1/ ⑥ 측정 기구 탭  (js/footprint-arch.js 로 로드)
 *   2) Pickle 미니앱 「발자국 아치 지수」 (miniapps/발자국아치/index.html 안에 같은 내용을 인라인)
 * 두 판은 기준값(CUTOFFS 0.21 / 0.26), 계산식, 자동 기준점 배치, 기록 키 형식을 이 파일 하나에서 가져옵니다.
 *
 * 아치 지수(Cavanagh & Rodgers 1987, "The arch index"):
 *   뒤꿈치 끝(A) → 발볼 앞끝(B, 발가락 제외)을 발축으로 잡고 축 방향을 3등분,
 *   아치 지수 = 가운데 1/3 밴드의 잉크 픽셀 수 ÷ 세 1/3 전체의 잉크 픽셀 수.
 *   기준: ≤0.21 높은 아치 · 0.21~0.26 보통 · ≥0.26 낮은 아치.
 *   선별용 참고값이며 진단이 아닙니다.
 */
(function (root) {
  "use strict";

  var CUTOFFS = { high: 0.21, normal: 0.26 };   // 두 판이 같은 기준값을 씁니다
  var REC_PREFIX = "rec-";                       // localStorage 기록 키: rec-<timestamp>-<L|R>

  /* RGBA ImageData → 휘도(0~255) Uint8Array  (0.299R + 0.587G + 0.114B, 정수 가중치 77/150/29) */
  function lumaFromRGBA(data, n) {
    var out = new Uint8Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) {
      out[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
    }
    return out;
  }

  /* Otsu 임계값 — 픽셀 밝기 히스토그램에서 잉크(어두운 쪽)와 종이를 가장 잘 가르는 값.
     반환값 thr 은 "lum < thr 이면 잉크" 로 씁니다. */
  function otsu(lum) {
    var hist = new Uint32Array(256);
    for (var i = 0; i < lum.length; i++) hist[lum[i]]++;
    var sum = 0;
    for (var t0 = 0; t0 < 256; t0++) sum += t0 * hist[t0];
    var total = lum.length, sumB = 0, wB = 0, best = -1, tBest = 127;
    for (var t = 0; t < 255; t++) {
      wB += hist[t];
      if (!wB) continue;
      var wF = total - wB;
      if (!wF) break;
      sumB += t * hist[t];
      var mB = sumB / wB, mF = (sum - sumB) / wF;
      var v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; tBest = t; }
    }
    return Math.max(25, Math.min(235, tBest + 1));
  }

  /* 잉크 분류 + 3등분 밴드별 픽셀 수.
     A = 뒤꿈치 끝, B = 발볼 앞끝. A→B 축에 직교 좌표로 회전 변환(s = (p-A)·u)해서
     s ∈ [0, L) 구간만 세고, s < 0 (뒤꿈치 밖) 과 s ≥ L (B 앞쪽 = 발가락 등) 은 계산에서 뺍니다.
     cls 를 넘기면 픽셀마다 0=종이, 1=뒤꿈치, 2=가운데, 3=앞, 4=계산 밖 잉크 로 채워 줍니다. */
  function analyze(lum, W, H, thr, A, B, cls) {
    var dx = B.x - A.x, dy = B.y - A.y;
    var L = Math.sqrt(dx * dx + dy * dy);
    var n = [0, 0, 0], excl = 0;
    if (!(L >= 4)) {
      if (cls) for (var z = 0; z < W * H; z++) cls[z] = 0;
      return { n0: 0, n1: 0, n2: 0, excl: 0, L: L, total: 0, ai: NaN };
    }
    var ux = dx / L, uy = dy / L, k = 3 / L, ax = A.x, ay = A.y;
    for (var y = 0, i = 0; y < H; y++) {
      var py = y - ay;
      for (var x = 0; x < W; x++, i++) {
        if (lum[i] >= thr) { if (cls) cls[i] = 0; continue; }
        var s = (x - ax) * ux + py * uy;
        if (s < 0 || s >= L) { if (cls) cls[i] = 4; excl++; continue; }
        var b = (s * k) | 0;
        if (b > 2) b = 2;
        if (cls) cls[i] = b + 1;
        n[b]++;
      }
    }
    var total = n[0] + n[1] + n[2];
    return { n0: n[0], n1: n[1], n2: n[2], excl: excl, L: L, total: total, ai: total ? n[1] / total : NaN };
  }

  /* 자동 기준점 배치 — 잉크 덩어리의 주축(PCA)을 발축으로 잡고
     뒤꿈치 끝(A)과 발볼 앞끝(B, 발가락 제외)을 어림합니다. 사용자가 끌어서 고칠 수 있습니다.
       1) 주축 방향으로 120칸 폭 프로파일을 만든다
       2) 양 끝 30% 구간의 봉우리 수(발가락 = 여러 봉우리)로 발가락 쪽 끝을 고른다
       3) A = 뒤꿈치 쪽 끝(폭 가운데)  B = 가장 넓은 칸(발볼)에서 발가락 쪽으로 가다가 폭이 최대의 55% 밑으로 떨어지는 곳 */
  function autoPlace(lum, W, H, thr) {
    if (!lum || !W || !H) return null;
    var count = 0, i;
    for (i = 0; i < lum.length; i++) if (lum[i] < thr) count++;
    if (count < 120) {
      return { A: { x: W * 0.5, y: H * 0.80 }, B: { x: W * 0.5, y: H * 0.28 } };
    }
    var step = Math.max(1, Math.floor(count / 90000));
    var px = [], py = [];
    var seen = 0;
    for (var y = 0, idx = 0; y < H; y++) {
      for (var x = 0; x < W; x++, idx++) {
        if (lum[idx] < thr) {
          if (seen % step === 0) { px.push(x); py.push(y); }
          seen++;
        }
      }
    }
    var n = px.length;
    var cx = 0, cy = 0;
    for (i = 0; i < n; i++) { cx += px[i]; cy += py[i]; }
    cx /= n; cy /= n;
    var sxx = 0, sxy = 0, syy = 0;
    for (i = 0; i < n; i++) {
      var ddx = px[i] - cx, ddy = py[i] - cy;
      sxx += ddx * ddx; sxy += ddx * ddy; syy += ddy * ddy;
    }
    var ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    var ux = Math.cos(ang), uy = Math.sin(ang);
    var tArr = new Float32Array(n), vArr = new Float32Array(n);
    var tmin = Infinity, tmax = -Infinity;
    for (i = 0; i < n; i++) {
      var t = px[i] * ux + py[i] * uy;
      var v = -px[i] * uy + py[i] * ux;
      tArr[i] = t; vArr[i] = v;
      if (t < tmin) tmin = t;
      if (t > tmax) tmax = t;
    }
    var span = tmax - tmin;
    if (!(span > 10)) {
      return { A: { x: cx, y: cy + 40 }, B: { x: cx, y: cy - 40 } };
    }
    var N = 120;
    var wcnt = new Float32Array(N), vsum = new Float32Array(N), vcnt = new Float32Array(N);
    for (i = 0; i < n; i++) {
      var k = Math.floor((tArr[i] - tmin) / span * N);
      if (k < 0) k = 0; if (k > N - 1) k = N - 1;
      wcnt[k]++; vsum[k] += vArr[i]; vcnt[k]++;
    }
    var w = new Float32Array(N);
    for (var pass = 0; pass < 2; pass++) {
      var nw = new Float32Array(N);
      for (i = 0; i < N; i++) {
        var s = 0, c = 0;
        for (var j = -3; j <= 3; j++) { var kk = i + j; if (kk >= 0 && kk < N) { s += wcnt[kk]; c++; } }
        nw[i] = s / c;
      }
      w = nw;
    }
    // 가장 넓은 칸(발볼) — 양 끝 30% 구간(발가락·뒤꿈치 끝)은 피해서 찾는다
    var lo = Math.round(N * 0.35), hi = Math.round(N * 0.95);
    var wmax = 0, wMaxIdx = Math.round(N * 0.65);
    for (i = lo; i <= hi; i++) if (w[i] > wmax) { wmax = w[i]; wMaxIdx = i; }

    function countPeaks(a, b) {
      var c = 0;
      for (var q = Math.max(1, a); q <= Math.min(N - 2, b); q++) {
        if (w[q] >= w[q - 1] && w[q] > w[q + 1] && w[q] > wmax * 0.08) c++;
      }
      return c;
    }
    var K = Math.round(N * 0.30);
    var pk0 = countPeaks(1, K), pk1 = countPeaks(N - 2 - K, N - 2);
    var toeAtHigh; // true => 발가락이 tmax 쪽
    if (pk0 !== pk1) toeAtHigh = pk1 > pk0;
    else {
      var K8 = Math.max(2, Math.round(N * 0.08));
      var m0 = 0, m1 = 0;
      for (i = 0; i < K8; i++) { m0 += w[i]; m1 += w[N - 1 - i]; }
      if (m0 !== m1) toeAtHigh = m0 > m1;              // 좁은 쪽이 발가락 끝
      else toeAtHigh = (tmax * uy) < (tmin * uy);       // 그래도 같으면 발가락이 위쪽
    }
    var heelFromLow = toeAtHigh;

    // A: 뒤꿈치 쪽 끝, 폭 가운데
    var va = 0, ca = 0;
    var sliceW = Math.max(2, Math.round(N * 0.025));
    for (i = 0; i < n; i++) {
      var kb = Math.floor((tArr[i] - tmin) / span * N);
      if (kb < 0) kb = 0; if (kb > N - 1) kb = N - 1;
      if (heelFromLow ? kb < sliceW : kb >= N - sliceW) { va += vArr[i]; ca++; }
    }
    var vA = ca ? va / ca : 0;
    var tA = heelFromLow ? tmin : tmax;
    var A = { x: tA * ux - vA * uy, y: tA * uy + vA * ux };

    // B: 발볼(가장 넓은 칸)에서 발가락 쪽으로 가다가 폭이 최대의 55% 밑으로 떨어지는 곳
    var dir = toeAtHigh ? 1 : -1;
    var bIdx = wMaxIdx, guard = 0;
    while (bIdx + dir >= 0 && bIdx + dir < N && guard < N) {
      bIdx += dir; guard++;
      if (w[bIdx] < wmax * 0.55) break;
    }
    var vB = vcnt[bIdx] ? vsum[bIdx] / vcnt[bIdx] : 0;
    var tB = tmin + (bIdx + 0.5) / N * span;
    var B = { x: tB * ux - vB * uy, y: tB * uy + vB * ux };

    function clamp(p) { return { x: Math.max(0, Math.min(W - 1, p.x)), y: Math.max(0, Math.min(H - 1, p.y)) }; }
    return { A: clamp(A), B: clamp(B) };
  }

  function round2(v) { return Math.round(v * 100) / 100; }

  /* 아치 지수 → 상태. 소수 둘째 자리로 반올림한 값으로 분류해 화면 숫자와 상태가 어긋나지 않게 합니다. */
  function classify(ai) {
    var r2 = round2(ai);
    if (!isFinite(r2)) return { key: "none", text: "판단 불가", range: "" };
    if (r2 <= CUTOFFS.high) return { key: "high", text: "높은 아치", range: "0.21 이하" };
    if (r2 < CUTOFFS.normal) return { key: "normal", text: "보통 아치", range: "0.21 ~ 0.26" };
    return { key: "low", text: "낮은 아치", range: "0.26 이상" };
  }

  /* ---------- 기록 — 한 건에 localStorage 키 하나 (rec-<timestamp>-<L|R>) ---------- */
  function recKey(t, side) { return REC_PREFIX + t + "-" + (side === "R" ? "R" : "L"); }

  function parseRec(key, raw) {
    if (!key || key.indexOf(REC_PREFIX) !== 0 || !raw) return null;
    var v;
    try { v = JSON.parse(raw); } catch (e) { return null; }
    if (!v || typeof v.ai !== "number" || !isFinite(v.ai) || typeof v.t !== "number") return null;
    if (v.side !== "L" && v.side !== "R") return null;
    return {
      key: key, t: v.t, side: v.side, ai: v.ai,
      n0: typeof v.n0 === "number" ? v.n0 : null,
      n1: typeof v.n1 === "number" ? v.n1 : null,
      n2: typeof v.n2 === "number" ? v.n2 : null,
      len: typeof v.len === "number" && v.len > 0 ? v.len : null
    };
  }

  var records = {
    prefix: REC_PREFIX,
    key: recKey,
    /* 최신 순으로 정렬 */
    list: function (storage) {
      var out = [];
      try {
        for (var i = 0; i < storage.length; i++) {
          var k = storage.key(i);
          if (!k || k.indexOf(REC_PREFIX) !== 0) continue;
          var r = parseRec(k, storage.getItem(k));
          if (r) out.push(r);
        }
      } catch (e) {}
      out.sort(function (a, b) { return b.t - a.t; });
      return out;
    },
    get: function (storage, key) {
      try { return parseRec(key, storage.getItem(key)); } catch (e) { return null; }
    },
    /* 레코드 하나 저장 — rec: {t, side, ai, n0, n1, n2, len} */
    put: function (storage, rec) {
      var key = rec.key || recKey(rec.t, rec.side);
      var v = { t: rec.t, side: rec.side === "R" ? "R" : "L", ai: Math.round(rec.ai * 10000) / 10000 };
      if (typeof rec.n0 === "number") v.n0 = rec.n0;
      if (typeof rec.n1 === "number") v.n1 = rec.n1;
      if (typeof rec.n2 === "number") v.n2 = rec.n2;
      if (typeof rec.len === "number" && rec.len > 0 && rec.len < 60) v.len = rec.len;
      try { storage.setItem(key, JSON.stringify(v)); } catch (e) {}
      return key;
    },
    remove: function (storage, key) {
      try { storage.removeItem(key); return true; } catch (e) { return false; }
    },
    /* 최신 왼발·오른발 좌우 비교 */
    compare: function (recs) {
      var l = null, r = null;
      for (var i = 0; i < recs.length; i++) {
        if (recs[i].side === "L" && !l) l = recs[i];
        if (recs[i].side === "R" && !r) r = recs[i];
        if (l && r) break;
      }
      if (!l || !r) return null;
      var d2 = round2(Math.abs(l.ai - r.ai));
      var note = d2 === 0 ? "좌우가 거의 같아요." : ((l.ai > r.ai ? "왼발" : "오른발") + "이 더 낮은 아치예요.");
      return { left: l, right: r, diff: d2, note: note };
    },
    /* 다른 기기·Pickle 미니앱으로 옮길 때 쓰는 내보내기 — 기록 배열 그대로 */
    exportList: function (storage) {
      var recs = records.list(storage);
      return recs.map(function (r) {
        var o = { t: r.t, side: r.side, ai: r.ai };
        if (typeof r.n0 === "number") o.n0 = r.n0;
        if (typeof r.n1 === "number") o.n1 = r.n1;
        if (typeof r.n2 === "number") o.n2 = r.n2;
        if (r.len) o.len = r.len;
        return o;
      });
    },
    /* 내보낸 배열을 합치기 — 같은 키(같은 시각·같은 발)는 건너뜀 */
    importMany: function (storage, arr) {
      var added = 0, skipped = 0, bad = 0;
      if (!Array.isArray(arr)) return { added: 0, skipped: 0, bad: 1 };
      for (var i = 0; i < arr.length; i++) {
        var v = arr[i];
        if (!v || typeof v.ai !== "number" || !isFinite(v.ai) || v.ai < 0 || v.ai > 1 || typeof v.t !== "number" ||
            (v.side !== "L" && v.side !== "R")) { bad++; continue; }
        var key = recKey(v.t, v.side);
        var exists = false;
        try { exists = storage.getItem(key) !== null; } catch (e) {}
        if (exists) { skipped++; continue; }
        records.put(storage, { t: v.t, side: v.side, ai: v.ai, n0: v.n0, n1: v.n1, n2: v.n2, len: v.len });
        added++;
      }
      return { added: added, skipped: skipped, bad: bad };
    }
  };

  root.FootArch = {
    VERSION: "1.0.0",
    CUTOFFS: CUTOFFS,
    REC_PREFIX: REC_PREFIX,
    lumaFromRGBA: lumaFromRGBA,
    otsu: otsu,
    analyze: analyze,
    autoPlace: autoPlace,
    round2: round2,
    classify: classify,
    records: records
  };
})(typeof window !== "undefined" ? window : globalThis);
