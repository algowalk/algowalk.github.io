/* footprint-arch-ui.js — algowalk.net/v1/ ⑥ 측정 기구 탭 「발자국 아치 지수」 화면.
   계산(임계값·3등분 면적·자동 기준점·기록)은 공용 핵심 js/footprint-arch.js (window.FootArch)가 합니다.
   Pickle 미니앱 「발자국 아치 지수」와 같은 핵심 파일·같은 기준값(0.21 / 0.26)·같은 기록 형식(rec-<시각>-<L|R>)을 씁니다.
   localStorage 는 브라우저(사이트)마다 따로라 기록은 이 브라우저에만 저장됩니다. */
(function () {
  "use strict";
  var FA = window.FootArch;
  var root = document.getElementById("equipRoot");
  if (!FA || !root) return;

  function id(x) { return document.getElementById(x); }
  function fmtInt(v) { return Math.round(v).toLocaleString("ko-KR"); }

  var MAXSIDE = 1100;
  var TINT_END = [70, 130, 255, 150];
  var TINT_MID = [255, 150, 40, 200];
  var TINT_OUT = [255, 255, 255, 46];

  root.innerHTML = [
    '<div class="fa-head">',
    '  <span class="fa-lbl">어느 발의 발자국인가요?</span>',
    '  <div class="fa-side" role="group" aria-label="왼발 또는 오른발">',
    '    <button type="button" class="fa-side-btn on" data-side="L" aria-pressed="true">왼발</button>',
    '    <button type="button" class="fa-side-btn" data-side="R" aria-pressed="false">오른발</button>',
    '  </div>',
    '</div>',
    '<div class="row fa-pick">',
    '  <label class="btn primary" for="faCam">사진 찍기</label>',
    '  <label class="btn" for="faGal">앨범에서 고르기</label>',
    '  <input id="faCam" type="file" accept="image/*" capture="environment" hidden>',
    '  <input id="faGal" type="file" accept="image/*" hidden>',
    '</div>',
    '<p class="tiny">발가락은 빼고, 뒤꿈치 끝(A)에서 발볼 앞(B)까지로 재요. 잉크패드에 발을 찍어 흰 종이에 남긴 발자국을 위에서 곧게 찍어 주세요. 이 값은 선별용이고 진단이 아니에요.</p>',

    '<div id="faStage" hidden>',
    '  <div class="fa-stage-head">',
    '    <span class="chip" id="faSideChip">왼발</span>',
    '    <button type="button" class="btn small" id="faAuto">자동 맞춤</button>',
    '  </div>',
    '  <div class="fa-canvas-wrap"><canvas id="faView" width="10" height="10" aria-label="발자국 사진과 3등분 기준선"></canvas></div>',
    '  <p class="tiny fa-cap">점을 끌어 맞추세요 — <b>A</b> 뒤꿈치 맨 끝 · <b>B</b> 발볼 앞끝. 선 밖(발가락 등)은 계산에서 빼요. 초록·파랑은 뒤꿈치·앞 1/3, 주황은 지수에 쓰는 가운데 1/3이에요.</p>',
    '  <div class="fa-ctl">',
    '    <div class="fa-ctl-head"><label for="faThr">잉크 기준 — 어두운 부분을 잉크로 봐요</label>',
    '      <span class="fa-thrbox"><span class="fa-thrval" id="faThrVal">128</span><button type="button" class="btn small" id="faThrAuto">자동값</button></span></div>',
    '    <input type="range" id="faThr" class="fa-range" min="0" max="255" step="1" value="128" aria-label="잉크 임계값">',
    '  </div>',
    '  <label class="fa-chk"><input type="checkbox" id="faMask"><span>마스크 보기</span></label>',
    '  <canvas id="faMaskPrev" class="fa-mask" hidden width="10" height="10"></canvas>',
    '  <p class="tiny fa-live" id="faLive"></p>',
    '  <div class="row fa-lenrow">',
    '    <label for="faLen">발 길이(cm) (선택)</label>',
    '    <input type="number" id="faLen" inputmode="decimal" step="0.1" min="5" max="40" placeholder="예: 25.5">',
    '    <button type="button" class="btn primary" id="faCalc">아치 지수 계산</button>',
    '  </div>',
    '  <p class="tiny fa-msg" id="faMsg" role="status"></p>',
    '</div>',

    '<div id="faRes" class="fa-res" hidden>',
    '  <div class="fa-res-top">',
    '    <div><div class="fa-k">아치 지수</div><div class="fa-num" id="faResVal">0.00</div></div>',
    '    <div class="fa-res-side"><div class="fa-state" id="faResState"><i></i><span>보통 아치</span></div><div class="tiny" id="faResSub"></div></div>',
    '  </div>',
    '  <div class="fa-zone" aria-hidden="true">',
    '    <div class="fa-zone-track">',
    '      <div class="fa-zseg hi" data-k="high"></div>',
    '      <div class="fa-zseg mid" data-k="normal"></div>',
    '      <div class="fa-zseg lo" data-k="low"></div>',
    '    </div>',
    '    <div class="fa-zpin" id="faZonePin"></div>',
    '    <div class="fa-zlabs"><span class="hi">높은 아치 ≤0.21</span><span class="mid">보통</span><span class="lo">≥0.26 낮은 아치</span></div>',
    '  </div>',
    '  <table class="tbl fa-tbl">',
    '    <tr><td>뒤꿈치 1/3</td><td class="num" id="faN0"></td></tr>',
    '    <tr><td><b>가운데 1/3 — 지수에 쓰는 면적</b></td><td class="num" id="faN1"></td></tr>',
    '    <tr><td>앞 1/3</td><td class="num" id="faN2"></td></tr>',
    '    <tr id="faExclRow"><td>발가락 등 계산 밖</td><td class="num" id="faExcl"></td></tr>',
    '  </table>',
    '  <p class="tiny fa-stale" id="faStale" hidden>바뀐 내용이 있어요. 다시 계산을 눌러 주세요.</p>',
    '  <p class="tiny fa-saved" id="faSaved" hidden>기록에 저장했어요 (이 브라우저에만).</p>',
    '</div>'
  ].join("\n");

  var cmpBox = id("faCmp");
  if (cmpBox) {
    cmpBox.innerHTML = [
      '<div class="fa-cmp-grid">',
      '  <div class="fa-cmp-cell"><div class="tiny">왼발</div><div class="fa-cmp-val" id="faCmpValL">–</div><div class="tiny" id="faCmpLabL"></div><div class="tiny fa-cmp-date" id="faCmpDateL"></div></div>',
      '  <div class="fa-cmp-mid"><div class="tiny">차이</div><div class="fa-cmp-diff" id="faCmpDiff">–</div></div>',
      '  <div class="fa-cmp-cell"><div class="tiny">오른발</div><div class="fa-cmp-val" id="faCmpValR">–</div><div class="tiny" id="faCmpLabR"></div><div class="tiny fa-cmp-date" id="faCmpDateR"></div></div>',
      '</div>',
      '<div class="fa-cmp-note" id="faCmpNote"></div>'
    ].join("");
  }

  /* ---------- 상태 ---------- */
  var W = 0, H = 0, work = null, lum = null;
  var thrAuto = 128, thr = 128;
  var A = null, B = null;
  var side = "L";
  var cls = null;
  var stats = { n0: 0, n1: 0, n2: 0, excl: 0, L: 0, total: 0, ai: NaN };
  var tintCanvas = null, tintCtx = null, tintImg = null;
  var result = null, stale = false;
  var currentRecKey = null, recTime = 0;
  var drag = null;
  var rafId = 0;
  var mpW = 0, mpH = 0;

  /* ---------- 사진 열기 ---------- */
  function loadFile(file) {
    if (!file) return;
    var msg = id("faMsg");
    msg.textContent = "";
    var url = null;
    function fail() { msg.textContent = "사진을 열지 못했어요. 다른 사진으로 다시 해 주세요."; }
    try {
      url = URL.createObjectURL(file);
    } catch (e) { fail(); return; }
    var img = new Image();
    img.onload = function () {
      try {
        var nw = img.naturalWidth, nh = img.naturalHeight;
        if (!nw || !nh) { fail(); return; }
        var s = Math.min(1, MAXSIDE / Math.max(nw, nh));
        W = Math.max(1, Math.round(nw * s));
        H = Math.max(1, Math.round(nh * s));
        work = document.createElement("canvas");
        work.width = W; work.height = H;
        var wc = work.getContext("2d", { willReadFrequently: true });
        wc.drawImage(img, 0, 0, W, H);
        var d = wc.getImageData(0, 0, W, H).data;
        lum = FA.lumaFromRGBA(d, W * H);

        cls = new Uint8Array(W * H);
        tintCanvas = document.createElement("canvas");
        tintCanvas.width = W; tintCanvas.height = H;
        tintCtx = tintCanvas.getContext("2d");
        tintImg = tintCtx.createImageData(W, H);
        tintImg.data.fill(0);

        var view = id("faView");
        view.width = W; view.height = H;

        var mps = Math.min(1, 520 / Math.max(W, H));
        mpW = Math.max(1, Math.round(W * mps)); mpH = Math.max(1, Math.round(H * mps));
        var mp = id("faMaskPrev"); mp.width = mpW; mp.height = mpH;

        thrAuto = FA.otsu(lum);
        thr = thrAuto;
        id("faThr").value = String(thr);
        syncThrLabel();

        result = null; stale = false; currentRecKey = null; recTime = 0;
        id("faRes").hidden = true;
        id("faStale").hidden = true;
        id("faSaved").hidden = true;
        id("faLen").value = "";
        id("faMask").checked = false;
        id("faMaskPrev").hidden = true;

        autoPlace();
        id("faStage").hidden = false;
        analyze(); renderView(); updateLive();
        msg.textContent = "";
      } catch (e) { fail(); }
      if (url) { try { URL.revokeObjectURL(url); } catch (e) {} }
    };
    img.onerror = function () { fail(); if (url) { try { URL.revokeObjectURL(url); } catch (e) {} } };
    img.src = url;
  }

  function autoPlace() {
    if (!lum) return;
    var p = FA.autoPlace(lum, W, H, thr);
    if (p) { A = { x: p.A.x, y: p.A.y }; B = { x: p.B.x, y: p.B.y }; }
  }

  /* ---------- A→B 축으로 잉크 분류 ---------- */
  function analyze() {
    if (!lum || !A || !B) return;
    stats = FA.analyze(lum, W, H, thr, A, B, cls);
    drawTint();
  }

  function drawTint() {
    if (!tintCtx || !cls) return;
    var d = tintImg.data, c = cls, N = W * H;
    for (var i = 0, j = 0; i < N; i++, j += 4) {
      var k = c[i];
      if (!k) { d[j + 3] = 0; continue; }
      var col = k === 2 ? TINT_MID : k === 4 ? TINT_OUT : TINT_END;
      d[j] = col[0]; d[j + 1] = col[1]; d[j + 2] = col[2]; d[j + 3] = col[3];
    }
    tintCtx.putImageData(tintImg, 0, 0);
  }

  /* ---------- 그리기 ---------- */
  function markerR() { return Math.max(22, Math.min(42, Math.max(W, H) * 0.03)); }

  function renderView() {
    var cv = id("faView");
    if (!work || !cv) return;
    var ctx = cv.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(work, 0, 0);
    if (tintCanvas) ctx.drawImage(tintCanvas, 0, 0);
    if (A && B) drawGuides(ctx);
  }

  function drawGuides(ctx) {
    var dx = B.x - A.x, dy = B.y - A.y, L = Math.sqrt(dx * dx + dy * dy);
    if (L < 1) return;
    var nx = -dy / L, ny = dx / L;
    var ext = Math.max(W, H) * 1.2;
    var frac = [0, 1 / 3, 2 / 3, 1];
    ctx.lineCap = "round";
    for (var i = 0; i < 4; i++) {
      var px = A.x + dx * frac[i], py = A.y + dy * frac[i];
      var x1 = px - nx * ext, y1 = py - ny * ext, x2 = px + nx * ext, y2 = py + ny * ext;
      var outer = (i === 0 || i === 3);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.setLineDash([]);
      ctx.lineWidth = outer ? 7 : 5; ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.lineWidth = outer ? 3 : 2.4; ctx.strokeStyle = "rgba(255,255,255,.95)";
      if (outer) ctx.setLineDash([]); else ctx.setLineDash([10, 9]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    drawMarker(ctx, A, "A");
    drawMarker(ctx, B, "B");
  }

  function drawMarker(ctx, p, letter) {
    var R = markerR();
    ctx.beginPath();
    ctx.arc(p.x, p.y, R + 3.5, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff"; ctx.fill();
    ctx.lineWidth = 3.5; ctx.strokeStyle = "#111214"; ctx.stroke();
    ctx.fillStyle = "#111214";
    ctx.font = "700 " + Math.round(R * 1.05) + "px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(letter, p.x, p.y + R * 0.06);
  }

  function renderMask() {
    var mp = id("faMaskPrev");
    if (mp.hidden || !lum) return;
    var ctx = mp.getContext("2d");
    var im = ctx.createImageData(mpW, mpH);
    var d = im.data;
    for (var y = 0; y < mpH; y++) {
      var sy = Math.min(H - 1, Math.floor(y * H / mpH));
      for (var x = 0; x < mpW; x++) {
        var sx = Math.min(W - 1, Math.floor(x * W / mpW));
        var v = lum[sy * W + sx] < thr ? 18 : 250;
        var j = (y * mpW + x) * 4;
        d[j] = v; d[j + 1] = v; d[j + 2] = v; d[j + 3] = 255;
      }
    }
    ctx.putImageData(im, 0, 0);
  }

  function updateLive() {
    var el = id("faLive");
    var t = stats.total;
    if (!t) {
      el.textContent = stats.excl ? "계산 밖(발가락 등) " + fmtInt(stats.excl) + " px" : "";
      return;
    }
    var s = "뒤꿈치 " + fmtInt(stats.n0) + " · 가운데 " + fmtInt(stats.n1) + " · 앞 " + fmtInt(stats.n2) +
      " px → 가운데 몫 " + (stats.n1 / t * 100).toFixed(0) + "%";
    if (stats.excl) s += " · 계산 밖 " + fmtInt(stats.excl) + " px";
    el.textContent = s;
  }

  function syncThrLabel() {
    id("faThrVal").textContent = thr === thrAuto ? thr + " · 자동" : thr + " · 자동 " + thrAuto;
  }

  /* ---------- 왼발 / 오른발 ---------- */
  function setSide(s) {
    side = s === "R" ? "R" : "L";
    var btns = document.querySelectorAll(".fa-side-btn");
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].dataset.side === side;
      btns[i].classList.toggle("on", on);
      btns[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
    id("faSideChip").textContent = side === "L" ? "왼발" : "오른발";
    if (result && !drag) markStale();
  }

  /* ---------- 계산 ---------- */
  function calc() {
    if (!lum || !A || !B) return;
    analyze(); renderView(); updateLive();
    var msg = id("faMsg");
    if (stats.total < 200) {
      msg.textContent = "잉크가 거의 잡히지 않았어요. 잉크 기준을 올리거나 사진을 다시 찍어 주세요.";
      return;
    }
    msg.textContent = "";
    result = { ai: stats.ai, r2: FA.round2(stats.ai), n0: stats.n0, n1: stats.n1, n2: stats.n2, excl: stats.excl };
    stale = false;
    recTime = currentRecKey ? recTime : Date.now();
    renderResult();
    saveRecord();
  }

  function renderResult() {
    if (!result) return;
    var card = id("faRes");
    card.hidden = false;
    card.classList.toggle("stale", stale);
    id("faResVal").textContent = result.r2.toFixed(2);
    var lab = FA.classify(result.r2);
    var st = id("faResState");
    st.className = "fa-state " + lab.key;
    st.querySelector("span").textContent = lab.text;
    id("faResSub").textContent = lab.range;
    var segs = card.querySelectorAll(".fa-zseg");
    for (var i = 0; i < segs.length; i++) segs[i].classList.toggle("on", segs[i].dataset.k === lab.key);
    var pct = Math.max(0, Math.min(100, result.r2 / 0.5 * 100));
    id("faZonePin").style.left = pct + "%";
    var total = result.n0 + result.n1 + result.n2;
    function p(v) { return (v / total * 100).toFixed(0) + "%"; }
    id("faN0").textContent = fmtInt(result.n0) + " px · " + p(result.n0);
    id("faN1").textContent = fmtInt(result.n1) + " px · " + p(result.n1);
    id("faN2").textContent = fmtInt(result.n2) + " px · " + p(result.n2);
    id("faExcl").textContent = fmtInt(result.excl) + " px";
    id("faExclRow").hidden = !result.excl;
    id("faStale").hidden = !stale;
    id("faSaved").hidden = stale;
  }

  function markStale() {
    if (!result || stale) return;
    stale = true;
    id("faRes").classList.add("stale");
    id("faStale").hidden = false;
    id("faSaved").hidden = true;
  }

  /* ---------- 기록 (한 건에 localStorage 키 하나: rec-<시각>-<L|R>) ---------- */
  function saveRecord() {
    if (!result) return;
    if (!currentRecKey) recTime = Date.now();
    var key = FA.records.key(recTime, side);
    if (currentRecKey && currentRecKey !== key) FA.records.remove(localStorage, currentRecKey);
    currentRecKey = key;
    var len = parseFloat(id("faLen").value);
    FA.records.put(localStorage, {
      key: key, t: recTime, side: side, ai: result.ai,
      n0: result.n0, n1: result.n1, n2: result.n2, len: (len > 0 && len < 60) ? len : null
    });
    renderRecords();
  }

  function fmtDate(t) {
    var d = new Date(t), now = new Date();
    var hm = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    var md = (d.getMonth() + 1) + "월 " + d.getDate() + "일";
    if (d.getFullYear() !== now.getFullYear()) return d.getFullYear() + ". " + md + " " + hm;
    return md + " " + hm;
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderRecords() {
    var recs = FA.records.list(localStorage);
    var list = id("faRecList");
    var empty = id("faRecEmpty");
    var cnt = id("faRecCount");
    if (!list) return;
    if (cnt) cnt.textContent = recs.length ? recs.length + "건" : "";
    if (empty) empty.hidden = recs.length > 0;
    var cmp = FA.records.compare(recs);
    if (cmpBox) {
      if (cmp) {
        cmpBox.hidden = false;
        var rl = FA.round2(cmp.left.ai), rr = FA.round2(cmp.right.ai);
        id("faCmpValL").textContent = rl.toFixed(2);
        id("faCmpValR").textContent = rr.toFixed(2);
        id("faCmpLabL").textContent = FA.classify(rl).text;
        id("faCmpLabR").textContent = FA.classify(rr).text;
        id("faCmpDateL").textContent = fmtDate(cmp.left.t) + (cmp.left.len ? " · " + cmp.left.len + "cm" : "");
        id("faCmpDateR").textContent = fmtDate(cmp.right.t) + (cmp.right.len ? " · " + cmp.right.len + "cm" : "");
        id("faCmpDiff").textContent = cmp.diff.toFixed(2);
        id("faCmpNote").textContent = cmp.note;
      } else {
        cmpBox.hidden = true;
      }
    }
    var h = "";
    for (var i = 0; i < recs.length; i++) {
      var r = recs[i];
      var r2 = FA.round2(r.ai);
      h += '<div class="fa-rec">' +
        '<span class="fa-rec-side">' + (r.side === "L" ? "왼발" : "오른발") + '</span>' +
        '<span class="fa-rec-date">' + esc(fmtDate(r.t)) + (r.len ? ' <small>발 ' + esc(r.len) + 'cm</small>' : '') + '</span>' +
        '<span class="fa-rec-val">' + r2.toFixed(2) + '</span>' +
        '<span class="fa-rec-tag">' + esc(FA.classify(r2).text) + '</span>' +
        '<button type="button" class="btn small fa-rec-del" data-key="' + esc(r.key) + '" aria-label="이 기록 지우기">지우기</button>' +
        '</div>';
    }
    list.innerHTML = h;
  }

  /* ---------- 점 끌기 ---------- */
  function canvasPoint(e) {
    var cv = id("faView"), r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }

  function dragTo(p) {
    if (!drag) return;
    p.x = Math.max(0, Math.min(W - 1, p.x));
    p.y = Math.max(0, Math.min(H - 1, p.y));
    if (drag === "A") A = p; else B = p;
    if (rafId) return;
    rafId = (window.requestAnimationFrame || setTimeout)(function () {
      rafId = 0;
      analyze(); renderView(); updateLive(); markStale();
    });
  }

  /* ---------- 기록 주고받기 (다른 기기·Pickle 미니앱과 코드로 옮기기) ---------- */
  function exportRecords() {
    var msg = id("faXferMsg");
    var arr = FA.records.exportList(localStorage);
    if (!arr.length) { msg.textContent = "옮길 기록이 없어요."; return; }
    id("faXferText").value = JSON.stringify(arr);
    try { id("faXferText").select(); } catch (e) {}
    msg.textContent = arr.length + "건을 코드로 만들었어요. 복사해서 다른 화면의 「기록 주고받기」에 붙여넣으세요.";
  }

  function importRecords() {
    var msg = id("faXferMsg");
    var txt = (id("faXferText").value || "").trim();
    if (!txt) { msg.textContent = "붙여넣은 코드가 없어요."; return; }
    var arr = null;
    try { arr = JSON.parse(txt); } catch (e) { msg.textContent = "코드를 읽지 못했어요. 코드를 그대로 붙여넣어 주세요."; return; }
    var r = FA.records.importMany(localStorage, arr);
    var m = r.added + "건 불러왔어요";
    if (r.skipped) m += " · 이미 있는 " + r.skipped + "건은 건너뜀";
    if (r.bad) m += " · 읽지 못한 " + r.bad + "건";
    msg.textContent = m + ".";
    renderRecords();
  }

  /* ---------- 이벤트 ---------- */
  id("faCam").addEventListener("change", function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = "";
    loadFile(f);
  });
  id("faGal").addEventListener("change", function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = "";
    loadFile(f);
  });
  var sideBtns = document.querySelectorAll(".fa-side-btn");
  for (var i = 0; i < sideBtns.length; i++) {
    (function (b) { b.addEventListener("click", function () { setSide(b.dataset.side); }); })(sideBtns[i]);
  }

  var view = id("faView");
  view.addEventListener("pointerdown", function (e) {
    if (!A || !B) return;
    var r = view.getBoundingClientRect();
    var hit = Math.max(36, 48 * (W / Math.max(1, r.width)));
    var p = canvasPoint(e);
    var dA = Math.hypot(p.x - A.x, p.y - A.y), dB = Math.hypot(p.x - B.x, p.y - B.y);
    if (Math.min(dA, dB) <= hit) {
      drag = dA <= dB ? "A" : "B";
      try { view.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
      dragTo(p);
    }
  });
  view.addEventListener("pointermove", function (e) {
    if (!drag) return;
    e.preventDefault();
    dragTo(canvasPoint(e));
  });
  function endDrag(e) {
    if (!drag) return;
    drag = null;
    try { view.releasePointerCapture(e.pointerId); } catch (err) {}
  }
  view.addEventListener("pointerup", endDrag);
  view.addEventListener("pointercancel", endDrag);

  id("faThr").addEventListener("input", function () {
    thr = +id("faThr").value;
    syncThrLabel();
    analyze(); renderView(); renderMask(); updateLive(); markStale();
  });
  id("faThrAuto").addEventListener("click", function () {
    thr = thrAuto;
    id("faThr").value = String(thr);
    syncThrLabel();
    analyze(); renderView(); renderMask(); updateLive(); markStale();
  });
  id("faAuto").addEventListener("click", function () {
    autoPlace(); analyze(); renderView(); updateLive(); markStale();
  });
  id("faMask").addEventListener("change", function () {
    var on = id("faMask").checked;
    id("faMaskPrev").hidden = !on;
    if (on) renderMask();
  });
  id("faCalc").addEventListener("click", calc);
  id("faLen").addEventListener("change", function () {
    if (!result || !currentRecKey) return;
    var rec = FA.records.get(localStorage, currentRecKey);
    if (!rec) return;
    var v = parseFloat(id("faLen").value);
    rec.len = (v > 0 && v < 60) ? v : null;
    FA.records.put(localStorage, rec);
    renderRecords();
  });
  var recList = id("faRecList");
  if (recList) recList.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest(".fa-rec-del") : null;
    if (!b) return;
    var k = b.dataset.key;
    if (k === currentRecKey) currentRecKey = null;
    FA.records.remove(localStorage, k);
    renderRecords();
  });
  if (id("faXferExport")) id("faXferExport").addEventListener("click", exportRecords);
  if (id("faXferImport")) id("faXferImport").addEventListener("click", importRecords);

  renderRecords();

  /* 탭이 열릴 때 기록을 다시 읽어 그린다 (다른 탭·다른 기기에서 옮긴 기록 반영) */
  window.FootArchUI = {
    onShow: function () { renderRecords(); },
    version: FA.VERSION,
    state: function () {
      return {
        W: W, H: H, thr: thr, thrAuto: thrAuto, A: A && { x: A.x, y: A.y }, B: B && { x: B.x, y: B.y },
        side: side, stats: Object.assign({}, stats), result: result && Object.assign({}, result),
        stale: stale, currentRecKey: currentRecKey, coreVersion: FA.VERSION, cutoffs: FA.CUTOFFS
      };
    },
    setMarkers: function (a, b) { A = { x: a.x, y: a.y }; B = { x: b.x, y: b.y }; analyze(); renderView(); updateLive(); markStale(); },
    setThr: function (v) { thr = v; id("faThr").value = String(thr); syncThrLabel(); analyze(); renderView(); renderMask(); updateLive(); markStale(); },
    runAuto: function () { autoPlace(); analyze(); renderView(); updateLive(); markStale(); },
    calc: calc,
    listRecords: function () { return FA.records.list(localStorage); },
    otsu: function () { return thrAuto; }
  };
})();
