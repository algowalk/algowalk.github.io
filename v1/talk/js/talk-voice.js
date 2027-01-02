/* 대화형 보행분석 — 음성 도우미 (듣기 SpeechRecognition · 읽어 주기 speechSynthesis) · 2027-01-02 · algowalk.net/v1/talk/
 *
 *  브라우저 표준 API만 쓴다 — 서버·외부 키 없음.
 *   · 듣기(STT): window.SpeechRecognition || window.webkitSpeechRecognition (ko-KR · continuous=false · interimResults=true)
 *   · 읽기(TTS):  window.speechSynthesis + SpeechSynthesisUtterance (ko-KR 음성 고르기, 없으면 기본)
 *  이 파일은 규칙·상태와 상관없이 브라우저 API를 감싸기만 한다. 대화 흐름과의 연결은 talk-app.js 가 한다.
 *
 *  · speak(text, {rate}, {onstart, onend}) — 긴 글은 문장 단위로 짧게 끊어 차례로 읽는다
 *    (Chrome·Safari 에서 긴 문장 하나가 중간에 끊기는 문제 방지). 읽기가 끝나거나 실패하면 onend(reason) 한 번.
 *  · cancel() — 지금 읽는 것을 멈추고 대기열을 비운다. speechSynthesis.cancel().
 *  · prime() — iOS Safari 처럼 첫 speak() 를 손가락 동작 안에서만 허용하는 브라우저를 위한 빈 소리 한 번(volume 0).
 *  · 지원하지 않는 환경(API 없음)에서는 sttSupported()/ttsSupported() 가 false, speak() 는 onend('unsupported').
 */
(function (global) {
  'use strict';

  function sttCtor() {
    try { return global.SpeechRecognition || global.webkitSpeechRecognition || null; } catch (e) { return null; }
  }
  function sttSupported() { return !!sttCtor(); }
  function ttsSupported() {
    try {
      return !!(global.speechSynthesis && typeof global.speechSynthesis.speak === 'function' &&
        typeof global.SpeechSynthesisUtterance === 'function');
    } catch (e) { return false; }
  }

  /* ---------- ko-KR 음성 고르기 ---------- */
  var voices = [];
  function loadVoices() {
    try { voices = (global.speechSynthesis && global.speechSynthesis.getVoices && global.speechSynthesis.getVoices()) || []; }
    catch (e) { voices = []; }
    return voices;
  }
  function normLang(l) { return String(l || '').replace(/_/g, '-').toLowerCase(); }
  function pickKoVoice() {
    var list = loadVoices();
    if (!list || !list.length) return null;
    var best = null, bestScore = -1;
    for (var i = 0; i < list.length; i++) {
      var v = list[i]; var lang = normLang(v.lang);
      if (lang.indexOf('ko') !== 0) continue;
      var s = 1;
      if (lang === 'ko-kr') s += 4;
      if (v.default) s += 2;
      if (v.localService) s += 1;
      if (s > bestScore) { best = v; bestScore = s; }
    }
    return best;
  }
  try {
    if (global.speechSynthesis && global.speechSynthesis.addEventListener) {
      global.speechSynthesis.addEventListener('voiceschanged', function () { loadVoices(); });
    }
  } catch (e) {}
  try { if (global.speechSynthesis && global.speechSynthesis.getVoices) global.speechSynthesis.getVoices(); } catch (e) {}

  /* ---------- 문장 나누기 · 짧은 조각으로 묶기 ---------- */
  function splitSentences(text) {
    var t = String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
    var out = [], start = 0, i, c, j;
    for (i = 0; i < t.length; i++) {
      c = t.charAt(i);
      if (c === '.' || c === '?' || c === '!' || c === '\u3002' || c === '\uff1f' || c === '\uff01' || c === '\u2026' || c === '\n') {
        j = i + 1;
        while (j < t.length && /["'\u201d\u2019)\]\uff09]/.test(t.charAt(j))) j++;
        if (j >= t.length || /\s/.test(t.charAt(j))) {
          var piece = t.slice(start, j).trim();
          if (piece) out.push(piece);
          start = j; i = j - 1;
        }
      }
    }
    var rest = t.slice(start).trim();
    if (rest) out.push(rest);
    return out;
  }
  function chunkText(text, maxLen) {
    maxLen = maxLen || 110;
    var sents = splitSentences(text);
    var out = [], cur = '';
    sents.forEach(function (s) {
      while (s.length > maxLen) {
        if (cur) { out.push(cur); cur = ''; }
        out.push(s.slice(0, maxLen).trim());
        s = s.slice(maxLen).trim();
      }
      if (!s) return;
      if (!cur) cur = s;
      else if (cur.length + 1 + s.length <= maxLen) cur += ' ' + s;
      else { out.push(cur); cur = s; }
    });
    if (cur) out.push(cur);
    return out;
  }

  /* ---------- 읽어 주기 ---------- */
  var tok = 0;          /* 취소·새 읽기마다 +1 → 늦게 오는 옛 사건은 무시 */
  var queue = [], qi = 0, active = false, watchdog = null, cbs = null, curRate = 1;

  function clearWatchdog() { if (watchdog) { clearTimeout(watchdog); watchdog = null; } }
  function callOnEnd(c, reason) {
    if (c && typeof c.onend === 'function') { try { c.onend(reason || 'done'); } catch (e) {} }
  }
  function finish(t, reason) {
    if (t !== tok) return;
    clearWatchdog(); active = false; queue = []; qi = 0;
    var c = cbs; cbs = null;
    callOnEnd(c, reason || 'done');
  }
  function next(t) {
    if (t !== tok) return;
    if (qi >= queue.length) { finish(t, 'done'); return; }
    var text = queue[qi++];
    var u;
    try { u = new global.SpeechSynthesisUtterance(text); } catch (e) { finish(t, 'error'); return; }
    u.lang = 'ko-KR';
    u.rate = curRate;
    u.pitch = 1;
    u.volume = 1;
    var v = pickKoVoice();
    if (v) { try { u.voice = v; } catch (e) {} }
    var settled = false;
    function settle(fn) { if (settled || t !== tok) return; settled = true; clearWatchdog(); fn(); }
    u.onstart = function () {
      if (t !== tok) return;
      if (cbs && typeof cbs.onstart === 'function') { try { cbs.onstart(); } catch (e) {} }
    };
    u.onend = function () { settle(function () { next(t); }); };
    u.onerror = function (ev) {
      var er = ev && ev.error;
      settle(function () { finish(t, (er === 'canceled' || er === 'interrupted') ? 'cancel' : (er || 'error')); });
    };
    /* 끝 신호가 오지 않는 브라우저(headless 등) 대비 — 글 길이로 어림한 시간이 지나면 다음 조각/끝으로 */
    var est = Math.max(4000, Math.round(text.length * 380 / Math.max(0.5, curRate)) + 2500);
    watchdog = setTimeout(function () { settle(function () { next(t); }); }, est);
    try { global.speechSynthesis.speak(u); }
    catch (e) { settle(function () { finish(t, 'error'); }); }
  }
  function cancel() {
    tok++;
    clearWatchdog(); active = false; queue = []; qi = 0;
    var c = cbs; cbs = null;
    try { if (global.speechSynthesis && global.speechSynthesis.cancel) global.speechSynthesis.cancel(); } catch (e) {}
    callOnEnd(c, 'cancel');
  }
  function speak(text, opts, callbacks) {
    opts = opts || {};
    var t = String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!ttsSupported()) { callOnEnd(callbacks, 'unsupported'); return false; }
    cancel();
    queue = chunkText(t);
    if (!queue.length) { callOnEnd(callbacks, 'empty'); return false; }
    tok++;
    var my = tok;
    curRate = [0.9, 1.0, 1.2].indexOf(Number(opts.rate)) >= 0 ? Number(opts.rate) : (Number(opts.rate) || 1);
    qi = 0; cbs = callbacks || null; active = true;
    next(my);
    return true;
  }
  function isSpeaking() {
    try { return !!(active || (global.speechSynthesis && global.speechSynthesis.speaking)); } catch (e) { return active; }
  }
  /* iOS Safari: 첫 speak() 는 손가락 동작 안에서만 — 마이크를 누른 그 순간에 빈 소리로 문을 열어 둔다 */
  function prime() {
    if (!ttsSupported()) return false;
    try {
      var u = new global.SpeechSynthesisUtterance(' ');
      u.lang = 'ko-KR'; u.volume = 0; u.rate = 1; u.pitch = 1;
      var v = pickKoVoice(); if (v) { try { u.voice = v; } catch (e) {} }
      global.speechSynthesis.speak(u);
      return true;
    } catch (e) { return false; }
  }

  global.AGTalkVoice = {
    sttCtor: sttCtor, sttSupported: sttSupported, ttsSupported: ttsSupported,
    pickKoVoice: pickKoVoice, getVoices: loadVoices,
    splitSentences: splitSentences, chunkText: chunkText,
    speak: speak, cancel: cancel, prime: prime, isSpeaking: isSpeaking
  };
})(window);
