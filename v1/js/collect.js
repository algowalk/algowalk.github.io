/* 알고걷자 보행분석 v1 — 분석 기록·영상·③ 내가 느낀 걸음·신체감각(GS) 체크 수집(알고걷자 연구소 저장) 클라이언트
 *
 * 서버 주소는 data/collect-config.js 의 window.GAIT_COLLECT_CONFIG 에서 읽는다.
 * endpoint 가 비어 있으면 아무 것도 하지 않는다(안내 문구도 숨김).
 *
 * 규칙
 *  - 분석이 끝나 기록이 저장되면(자동 저장) 사람마다 묻지 않고 기록 JSON과 이번에 담은 영상을 올린다.
 *  - 「③ 내가 느낀 걸음」 검사를 마치면(kind:'feel') 묻지 않고 검사 결과를 올린다.
 *  - 「신체감각 100선(GS) 직접 체크」를 저장하면(kind:'gs') 묻지 않고 체크 결과를 올린다.
 *  - 기기 저장(localStorage)은 그대로. 올리기 실패는 조용히 대기열에 넣고 다음에 다시 시도한다(화면·저장을 방해하지 않음).
 *  - 영상 파일은 방향 칸의 원본 파일(state.slots[방향].file)을 그대로 올린다.
 *  - 서버 POST /api/record 하나로 세 가지 기록을 모두 받는다(kind 없음/'video' · 'feel' · 'gs').
 */
(function () {
  'use strict';

  var REC_TIMEOUT = 10000;
  var VID_TIMEOUT = 120000;
  var OUTBOX_KEY = 'agv1.collect.outbox';
  var OUTBOX_MAX = 20;
  var IDB_NAME = 'agv1-collect';
  var IDB_STORE = 'videos';
  var SLOTS = ['side-left', 'side-right', 'rear', 'front', 'combined'];

  function conf() {
    var c = (window.GAIT_COLLECT_CONFIG && typeof window.GAIT_COLLECT_CONFIG === 'object') ? window.GAIT_COLLECT_CONFIG : {};
    var endpoint = String(c.endpoint || '').replace(/\/+$/, '');
    var key = String(c.key || '');
    var enabled = /^https:\/\//.test(endpoint) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(endpoint);
    return { endpoint: endpoint, key: key, enabled: enabled };
  }
  function enabled() { return conf().enabled; }

  function log() { try { if (window.console && console.info) console.info.apply(console, ['[연구소 저장]'].concat([].slice.call(arguments))); } catch (e) {} }

  /* ---------- 기록 JSON ---------- */
  function buildPayload(rec, gs) {
    var p = {
      v: 1,
      id: String(rec.id),
      date: rec.date || null,
      source: 'algowalk.net/v1',
      view: rec.view || null,
      viewKey: rec.viewKey || null,
      combined: !!rec.combined,
      mode: rec.mode || null,
      cameraSide: rec.cameraSide || null,
      cameraSideLabel: rec.cameraSideLabel || null,
      mirror: rec.mirror || null,
      handConfirm: rec.handConfirm || null,
      items: rec.items || {},
      converted: (rec.converted === undefined ? null : rec.converted),
      raw: (rec.raw === undefined ? null : rec.raw),
      max: (rec.max === undefined ? null : rec.max),
      judgeable: (rec.judgeable === undefined ? null : rec.judgeable),
      agt: rec.agt || null,
      agtName: rec.agtName || null,
      top1: rec.top1 || null,
      gp: rec.gp || {},
      gpObserver: !!rec.gpObserver,
      gpFilledBy: rec.gpFilledBy || null,
      segments: rec.segments ? rec.segments.text : null
    };
    if (gs && typeof gs === 'object' && Object.keys(gs).length) p.gs = gs;
    return p;
  }

  /* ---------- ③ 내가 느낀 걸음 기록 JSON (kind:'feel') ---------- */
  function buildFeelPayload(sess) {
    var ans = {};
    var src = (sess && sess.answers) || {};
    Object.keys(src).forEach(function (id) {
      var a = src[id]; if (!a) return;
      ans[id] = {
        choice: (a.choice === undefined ? null : a.choice),
        value: (typeof a.value === 'number' ? a.value : null),
        label: a.label || '',
        unsure: !!a.unsure,
        agree: a.agree || null,
        side: a.side || null,
        memo: a.memo || ''
      };
    });
    var sc = (sess && sess.score) || {};
    return {
      v: 1, kind: 'feel',
      id: String(sess && sess.id), date: (sess && sess.date) || new Date().toISOString(),
      source: 'algowalk.net/v1', stage: Number(sess && sess.stage),
      score: {
        value: (sc.value === undefined ? null : sc.value), sum: sc.sum, answered: sc.answered, total: sc.total,
        threshold: sc.threshold, status: sc.status || null, any: sc.any, unsure: sc.unsure || 0, memoOnly: sc.memoOnly || 0,
        side: sc.side || null, subs: sc.subs || null
      },
      answers: ans
    };
  }

  /* ---------- 신체감각 100선(GS) 체크 기록 JSON (kind:'gs') ---------- */
  function buildGsPayload(rec) {
    var items = {};
    var src = (rec && rec.items) || {};
    Object.keys(src).forEach(function (id) {
      var v = src[id]; if (!v) return;
      if (typeof v === 'object' && v.checked === false) return;
      items[id] = {
        checked: true,
        side: (v && typeof v === 'object' && v.side) ? v.side : null,
        text: (v && typeof v === 'object' && v.text) || '',
        category_no: (v && typeof v === 'object' && v.category_no != null) ? v.category_no : null,
        category_name: (v && typeof v === 'object' && v.category_name) || '',
        safety: !!(v && typeof v === 'object' && v.safety)
      };
    });
    return {
      v: 1, kind: 'gs',
      id: String(rec && rec.id), date: (rec && rec.date) || new Date().toISOString(),
      source: 'algowalk.net/v1', recordId: (rec && rec.recordId) || null,
      items: items
    };
  }

  /* ---------- 보내기 ---------- */
  function fetchTimeout(url, opts, ms) {
    opts = opts || {};
    if (typeof AbortController === 'undefined') return fetch(url, opts);
    var ctl = new AbortController();
    var t = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, ms);
    opts.signal = ctl.signal;
    return fetch(url, opts).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }

  function deliverRecord(payload) {
    var c = conf();
    if (!c.enabled) return Promise.resolve({ ok: false, skipped: true });
    return fetchTimeout(c.endpoint + '/api/record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Upload-Key': c.key },
      body: JSON.stringify(payload)
    }, REC_TIMEOUT).then(function (r) {
      return { ok: !!(r && r.ok), status: r ? r.status : 0, permanent: !!(r && (r.status === 400 || r.status === 413)) };
    }, function () { return { ok: false, status: 0, permanent: false }; });
  }

  function deliverVideo(id, slot, blob, type) {
    var c = conf();
    if (!c.enabled) return Promise.resolve({ ok: false, skipped: true });
    var ct = type || (blob && blob.type) || 'video/mp4';
    return fetchTimeout(c.endpoint + '/api/video/' + encodeURIComponent(id) + '/' + slot, {
      method: 'PUT',
      headers: { 'Content-Type': ct, 'X-Upload-Key': c.key },
      body: blob
    }, VID_TIMEOUT).then(function (r) {
      var st = r ? r.status : 0;
      // 400/413/415/507 은 다시 보내도 같으니 대기열에 남기지 않는다
      return { ok: !!(r && r.ok), status: st, permanent: (st === 400 || st === 413 || st === 415 || st === 507) };
    }, function () { return { ok: false, status: 0, permanent: false }; });
  }

  /* ---------- 대기열: 기록(localStorage) ---------- */
  function loadOutbox() {
    try { var a = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function saveOutbox(list) {
    try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(list.slice(0, OUTBOX_MAX))); } catch (e) {}
  }
  function queueRecord(payload) {
    var list = loadOutbox().filter(function (x) { return !(x && x.id === payload.id); });
    list.unshift(payload); saveOutbox(list);
  }
  function unqueueRecord(id) {
    saveOutbox(loadOutbox().filter(function (x) { return !(x && x.id === id); }));
  }

  /* ---------- 대기열: 영상(IndexedDB, Blob 보관) ---------- */
  function idbOpen() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error('no-idb'));
      var r;
      try { r = indexedDB.open(IDB_NAME, 1); } catch (e) { return rej(e); }
      r.onupgradeneeded = function () { var db = r.result; if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE, { keyPath: 'k' }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error || new Error('idb-error')); };
    });
  }
  function idbTx(mode, fn) {
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(IDB_STORE, mode);
        var st = tx.objectStore(IDB_STORE);
        var box = { value: undefined };
        var req;
        try { req = fn(st, box); } catch (e) { try { db.close(); } catch (e2) {} return rej(e); }
        if (req && typeof req === 'object' && 'onsuccess' in req) {
          req.onsuccess = function () { box.value = req.result; };
        }
        tx.oncomplete = function () { try { db.close(); } catch (e) {} res(box.value); };
        tx.onerror = function () { try { db.close(); } catch (e) {} rej(tx.error || new Error('tx-error')); };
        tx.onabort = function () { try { db.close(); } catch (e) {} rej(tx.error || new Error('tx-abort')); };
      });
    });
  }
  function queueVideo(id, slot, blob, type, name) {
    if (!blob) return Promise.resolve(false);
    var item = { k: id + '|' + slot, id: id, slot: slot, blob: blob, type: type || blob.type || 'video/mp4', name: name || '', at: new Date().toISOString() };
    return idbTx('readwrite', function (st) { st.put(item); }).then(function () { return true; }, function () { return false; });
  }
  function allQueuedVideos() {
    return idbTx('readonly', function (st) { return st.getAll(); }).then(function (v) { return Array.isArray(v) ? v : []; }, function () { return []; });
  }
  function deleteQueuedVideo(k) {
    return idbTx('readwrite', function (st) { st.delete(k); }).then(function () { return true; }, function () { return false; });
  }

  /* ---------- 한 기록 보내기 ---------- */
  function filesForRecord(rec) {
    var out = [];
    try {
      var app = window.__AG_APP__;
      var slots = (app && app.state && app.state.slots) || null;
      if (!slots) return out;
      var k = rec.viewKey && SLOTS.indexOf(rec.viewKey) >= 0 ? rec.viewKey : (rec.combined ? 'combined' : null);
      if (k && slots[k] && slots[k].file) out.push({ slot: k, file: slots[k].file });
    } catch (e) {}
    return out;
  }

  function send(rec, opts) {
    opts = opts || {};
    if (!enabled()) return Promise.resolve({ ok: false, skipped: true });
    if (!rec || !rec.id) return Promise.resolve({ ok: false, error: 'no-id' });
    var payload = buildPayload(rec, opts.gs);
    var vids = (opts.files && opts.files.length) ? opts.files : filesForRecord(rec);
    var recJob = deliverRecord(payload).then(function (r) {
      if (r.ok) { unqueueRecord(payload.id); return { ok: true }; }
      if (!r.permanent) queueRecord(payload);
      return { ok: false, status: r.status };
    });
    var vidJobs = vids.map(function (v) {
      if (!v || !v.file) return Promise.resolve({ ok: false, skipped: true });
      var f = v.file;
      return deliverVideo(payload.id, v.slot, f, f.type || 'video/mp4').then(function (r) {
        if (r.ok) return { ok: true };
        if (!r.permanent) queueVideo(payload.id, v.slot, f, f.type || 'video/mp4', f.name || '').then(function () { log('영상은 대기열에 넣어 두었습니다', payload.id, v.slot); });
        return { ok: false, status: r.status };
      });
    });
    return Promise.all([recJob].concat(vidJobs)).then(function (all) {
      var recRes = all[0];
      return { ok: !!(recRes && recRes.ok), record: recRes, videos: all.slice(1) };
    }, function () { return { ok: false }; });
  }

  /* ---------- 느낀 걸음·신체감각 체크: 한 기록 보내기(실패하면 같은 대기열에 넣는다) ---------- */
  function deliverWithOutbox(payload) {
    if (!enabled()) return Promise.resolve({ ok: false, skipped: true });
    return deliverRecord(payload).then(function (r) {
      if (r.ok) { unqueueRecord(payload.id); return { ok: true }; }
      if (!r.permanent) queueRecord(payload);
      return { ok: false, status: r.status };
    }, function () { queueRecord(payload); return { ok: false, status: 0 }; });
  }

  function sendFeel(sess) {
    if (!enabled()) return Promise.resolve({ ok: false, skipped: true });
    if (!sess || !sess.id) return Promise.resolve({ ok: false, error: 'no-id' });
    var payload;
    try { payload = buildFeelPayload(sess); } catch (e) { return Promise.resolve({ ok: false, error: 'build' }); }
    return deliverWithOutbox(payload);
  }

  function sendGs(rec) {
    if (!enabled()) return Promise.resolve({ ok: false, skipped: true });
    if (!rec || !rec.id) return Promise.resolve({ ok: false, error: 'no-id' });
    var payload;
    try { payload = buildGsPayload(rec); } catch (e) { return Promise.resolve({ ok: false, error: 'build' }); }
    if (!Object.keys(payload.items).length) return Promise.resolve({ ok: false, error: 'empty' });
    return deliverWithOutbox(payload);
  }

  /* ---------- 대기열 다시 보내기 ---------- */
  var flushing = null;
  function flush() {
    if (!enabled()) return Promise.resolve({ ok: true, skipped: true });
    if (flushing) return flushing;
    flushing = (function () {
      var recs = loadOutbox();
      var recJobs = recs.map(function (p) {
        return deliverRecord(p).then(function (r) {
          if (r.ok || r.permanent) { unqueueRecord(p.id); return !!r.ok; }
          return false;
        }, function () { return false; });
      });
      var vidJobs = allQueuedVideos().then(function (items) {
        return Promise.all((items || []).map(function (it) {
          if (!it || !it.blob || !it.id || !it.slot) return false;
          return deliverVideo(it.id, it.slot, it.blob, it.type).then(function (r) {
            if (r.ok || r.permanent) { deleteQueuedVideo(it.k); return !!r.ok; }
            return false;
          }, function () { return false; });
        }));
      });
      return Promise.all([Promise.all(recJobs), vidJobs]).then(function (a) {
        return { ok: true, records: a[0].length, videos: (a[1] || []).length };
      }, function () { return { ok: false }; });
    })().then(function (r) { flushing = null; return r; }, function () { flushing = null; return { ok: false }; });
    return flushing;
  }

  /* ---------- 화면 안내 ---------- */
  function applyNotice() {
    if (!enabled()) return;
    try {
      var n1 = document.getElementById('lab-notice'); if (n1) n1.hidden = false;
      var n4 = document.getElementById('lab-notice-history'); if (n4) n4.hidden = false;
      var hs = document.getElementById('history-store-note'); if (hs) hs.textContent = '(내 기기와 알고걷자 연구소에 저장)';
      var hn = document.getElementById('head-notice'); if (hn) hn.textContent = '비의료기기 · 참고용 분석 · 진단이 아닙니다. 영상은 이 브라우저에서 분석되고, 올리신 영상과 기록은 알고걷자 연구소에 저장됩니다.';
      var gb = document.getElementById('btn-gs-save'); if (gb) gb.textContent = '감각 기록 저장(연구소에도 자동 저장)';
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyNotice);
  else applyNotice();

  /* ---------- 시작할 때: 대기열 다시 보내기 / 인터넷이 돌아오면 ---------- */
  try {
    if (enabled()) {
      setTimeout(function () { flush(); }, 1500);
      window.addEventListener('online', function () { flush(); });
    }
  } catch (e) {}

  window.AGCollect = {
    enabled: enabled,
    endpoint: function () { return conf().endpoint; },
    send: send,
    sendFeel: sendFeel,
    sendGs: sendGs,
    flush: flush,
    applyNotice: applyNotice,
    buildPayload: buildPayload,
    buildFeelPayload: buildFeelPayload,
    buildGsPayload: buildGsPayload,
    filesForRecord: filesForRecord,
    _loadOutbox: loadOutbox,
    _queueRecord: queueRecord,
    _queueVideo: queueVideo,
    _allQueuedVideos: allQueuedVideos
  };
})();
