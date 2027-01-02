/* 대화형 보행분석 1차 시안 — 대화 UI · 규칙 답변 · 저장 · (선택) AI 연결 · 2026-12-30
 *  배포: https://algowalk.net/v1/talk/ (v1 통합 보행분석 안의 별도 정적 페이지)
 *
 *  · 대화: AI가 없어도 규칙으로 동작한다(질문은 「내가 느낀 걸음」 20문항, 답은 보기 버튼).
 *  · 저장: localStorage
 *        agtalk.v1.active    — 진행 중인 대화(문항 답·말풍선) 자동 저장 → 다시 열면 이어서
 *        agtalk.v1.sessions  — 끝낸 대화 기록 최근 30건
 *        agtalk.v1.aiKey     — 내 AI 열쇠(사용자가 설정 화면에 한 번 붙여넣음). 저장 뒤 화면에 다시 보여 주지 않음.
 *        agtalk.v1.aiModel   — 고른 AI 모델(기본 gemini-3.5-flash-lite · Flash-Lite)
 *
 *  · AI_BRIDGE (나중에 AI를 붙일 자리) — 지금도 '열쇠가 있으면' 아래 askGemini()가 브라우저에서
 *    Gemini REST API 를 바로 부른다(서버·프록시 없음).
 *      요청: POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent
 *            헤더 x-goog-api-key: <localStorage agtalk.v1.aiKey>  (열쇠는 저장소·파일 어디에도 없다)
 *      제한: 모델에게 [자료] 안의 문항·점수·100선 항목만 근거로 답하게 하고, 운동은 [운동 100선 목록]의
 *            id(EX-번호)·이름 중에서만 고르게 한다. AGT(걸음 판단 100선)는 이 시안에서 다루지 않고
 *            번호·이름을 지어내지 말라고 명시한다. 답 끝에 진단이 아님을 붙인다.
 *      열쇠가 없거나 실패하면 아무 일도 없던 것처럼 규칙 답변(ruleAnswer)으로 돌아간다.
 *  · ⚠ 실제 Gemini 열쇠가 없어 라이브 호출은 아직 검증하지 못했다 — 가짜 응답(mock) 시험만 통과한 1차 시안이다.
 *  · v1 홈의 다른 파일(index.html·js/app.js·data/*)은 건드리지 않았다.
 *
 *  · 음성(2027-01-02) — 피클 통화처럼 말로 묻고 말로 답한다. 브라우저 표준 API만 쓴다(열쇠 없음).
 *      듣기: 마이크 버튼(#btn-mic) → SpeechRecognition/webkitSpeechRecognition(ko-KR · continuous=false · interimResults=true)
 *            → 들린 문장을 지금 흐름에 넣는다(보기 이름이면 그 보기, 아니면 글자 입력과 같은 자유 입력 경로).
 *      읽기: speechSynthesis(ko-KR 음성) → 질문·격려·결과 핵심·규칙 답·AI 답을 읽는다.
 *            첫 읽기는 손가락 한 번(「말로 듣기」 버튼 또는 첫 탭) 뒤에만(브라우저 자동재생 제한).
 *            말하는 중에는 자동으로 듣지 않는다(피드백 방지). 다 읽으면 「↻ 다시 말하기」 버튼.
 *      자동 듣기: 「자동으로 계속 듣기」를 켜면 말이 끝난 뒤 잠시 후 다시 귀를 기울인다(끌 수 있음).
 *      설정 저장: localStorage agtalk.v1.voice = { tts, rate(0.9/1.0/1.2), autoListen }
 *      지원하지 않는 브라우저·권한 거부·오류(no-speech·not-allowed·network 등)는 한 줄 안내 후 글자 입력으로 그대로.
 *      화면을 떠나면(pagehide·hidden) 읽기를 멈추고 듣기도 닫는다.
 */
(function (global) {
  'use strict';
  var E = global.AGTalkEngine;
  var EXDATA = global.AG_EX;
  if (!E) { return; }
  /* 음성 도우미(js/talk-voice.js) — 없거나 브라우저가 지원하지 않으면 아무 일도 하지 않는 빈 도우미로 대신한다 */
  var Voice = global.AGTalkVoice || (function () {
    var no = function () { return false; };
    return {
      sttCtor: function () { return null; }, sttSupported: no, ttsSupported: no, pickKoVoice: function () { return null; },
      speak: function (t, o, cb) { if (cb && cb.onend) cb.onend('unsupported'); return false; },
      cancel: function () {}, prime: no, isSpeaking: no
    };
  })();

  var ACTIVE_KEY = 'agtalk.v1.active';
  var SESS_KEY = 'agtalk.v1.sessions';
  var KEY_STORE = 'agtalk.v1.aiKey';
  var MODEL_STORE = 'agtalk.v1.aiModel';
  var VOICE_KEY = 'agtalk.v1.voice';     /* 음성 설정 — { tts, rate, autoListen } (답·대화 내용 아님) */
  /* 2026-12-30 Google AI Studio 문서에서 확인한 현재 모델 코드 — Flash-Lite 가 기본, Flash 는 선택
     (Gemini 2.5 Flash-Lite 는 신규 프로젝트 접근 제한·서비스 종료 예고로 쓰지 않는다) */
  var MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
  var MODEL_LABEL = { 'gemini-3.5-flash-lite': 'Flash-Lite', 'gemini-3.8-flash': 'Flash' };
  var GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
  var SYS_PROMPT = [
    '너는 「알고걷자 윤남훈의 보행 연구소」의 대화형 보행분석 도우미다.',
    '- 아래 [자료]에 있는 문항·점수·100선 항목만 근거로 답한다. 자료에 없는 운동·패턴·번호·진단은 절대 지어내지 않는다.',
    '- 운동을 고르거나 추천할 때는 [운동 100선 목록]에 있는 id(EX-번호)와 이름 중에서만 고른다. 없으면 "제공된 목록에서는 찾지 못했어요"라고 말한다.',
    '- 걸음 판단 100선(AGT)은 이 대화형 시안에서 다루지 않는다. AGT 번호나 이름을 지어내지 않는다.',
    '- 너는 의료 진단을 하지 않는다. 답의 마지막 줄에 "참고용 분석이에요 — 진단이 아닙니다."를 그대로 붙인다.',
    '- 정중한 존댓말(~해요)로, 짧고 쉽게 3~5문장 이내로 답한다.',
    '- 통증·저림·감각 저하가 계속되거나 심해진다고 하면 진료·전문의 상담을 권한다.'
  ].join('\n');

  var UI = { phase: 'idle', qIndex: 0, sidePending: null, answers: {}, messages: [], moreOpen: null, result: null, typing: false, histId: null, busy: false };
  var sessions = [];

  /* ---------- 유틸 ---------- */
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function nl2br(s) { return esc(s).replace(/\n/g, '<br>'); }
  function clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return null; } }
  function readRaw(k) { try { return global.localStorage.getItem(k); } catch (e) { return null; } }
  function writeRaw(k, v) { try { global.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function removeRaw(k) { try { global.localStorage.removeItem(k); } catch (e) {} }
  function readJSON(k, def) { var s = readRaw(k); if (!s) return def; try { return JSON.parse(s); } catch (e) { return def; } }
  function writeJSON(k, v) { return writeRaw(k, JSON.stringify(v)); }
  function fmtDate(d) { try { return new Date(d).toLocaleString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(d || ''); } }
  function fmtDateShort(d) { try { return new Date(d).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(d || ''); } }

  function ids() { return E.ids20(); }
  function curId() { return ids()[UI.qIndex]; }
  function answeredCount() { return ids().filter(function (id) { return !!UI.answers[id]; }).length; }
  function firstUnanswered() { var a = ids(); for (var i = 0; i < a.length; i++) { if (!UI.answers[a[i]]) return i; } return -1; }

  function loadSessions() { var s = readJSON(SESS_KEY, []); sessions = Array.isArray(s) ? s : []; return sessions; }
  function saveSessions() { writeJSON(SESS_KEY, sessions); }

  function saveActive() {
    if (UI.phase === 'idle') { removeRaw(ACTIVE_KEY); return; }
    if (UI.phase === 'done') return; /* 끝난 대화는 sessions 에 있다 */
    writeJSON(ACTIVE_KEY, {
      v: 1, phase: UI.phase, qIndex: UI.qIndex, sidePending: UI.sidePending,
      answers: UI.answers, messages: UI.messages, updatedAt: new Date().toISOString()
    });
  }

  /* ---------- 말풍선 ---------- */
  function pushA(text, kicker) { UI.messages.push({ role: 'assistant', text: text, kicker: kicker || null }); }
  function pushU(text) { UI.messages.push({ role: 'user', text: text }); }
  function pushAI(text, note) { UI.messages.push({ role: 'ai', text: text, note: note || null }); }

  function msgHtml(m) {
    if (m.role === 'user') return '<div class="msg user"><div class="bubble">' + nl2br(m.text) + '</div></div>';
    var ai = m.role === 'ai';
    var kick = m.kicker ? '<div class="kicker">' + esc(m.kicker) + '</div>' : '';
    var note = m.note ? '<div class="msg-note">' + esc(m.note) + '</div>' : '';
    return '<div class="msg assistant' + (ai ? ' is-ai' : '') + '"><div class="avatar' + (ai ? ' ai' : '') + '">' + (ai ? 'AI' : '알') + '</div>' +
      '<div class="bubble">' + kick + '<p>' + nl2br(m.text) + '</p>' + note + '</div></div>';
  }

  /* ================= 음성 — 말로 묻고 답하기 ================= */
  var V = {
    tts: true, rate: 1.0, autoListen: false,          /* 설정 (agtalk.v1.voice) */
    unlocked: false, primed: false,                    /* 첫 읽기는 손가락 한 번 뒤에만 */
    mic: 'off',                                        /* off | listening | processing */
    speaking: false, speakSeq: 0, speakPrefix: '', lastSpoken: '',
    rec: null, autoRec: false, recErr: null, recFinal: '', recInterim: '', recStopping: false,
    autoTimer: null, procTimer: null, stopTimer: null, status: ''
  };
  var RATE_STEPS = [0.9, 1.0, 1.2];
  var GREET_SPEECH = '안녕하세요! 알고걷자 보행 연구소의 대화형 보행분석이에요. 시작하시려면 시작할게요 라고 말씀하시거나, 시작할게요 버튼을 눌러 주세요.';
  var SIDE_SPEECH = '어느 쪽이 더 그런 느낌이세요? 왼쪽, 오른쪽, 아니면 비슷해요?';
  var UNSUPPORTED_STT = '이 브라우저는 말로 답하기를 지원하지 않아요 — 글자로 답해 주세요.';
  var REC_ERR_MSG = {
    'not-allowed': '마이크 권한이 없어요 — 주소창의 마이크 허용을 확인하거나 글자로 답해 주세요.',
    'service-not-allowed': '마이크 권한이 없어요 — 글자로 답해 주세요.',
    'no-speech': '잘 들리지 않았어요 — 마이크를 다시 누르거나 글자로 답해 주세요.',
    'network': '음성 인식 서버에 연결하지 못했어요 — 글자로 답해 주세요.',
    'audio-capture': '마이크를 찾지 못했어요 — 글자로 답해 주세요.',
    'language-not-supported': '이 기기에서는 한국어 음성 인식을 쓸 수 없어요 — 글자로 답해 주세요.'
  };
  var MIC_LABEL = { off: '말하기', listening: '듣는 중…', processing: '처리 중…', speaking: '읽는 중…' };
  var MIC_ARIA = { off: '마이크를 켜고 말로 답하기', listening: '듣기 멈추기', processing: '말한 내용 처리 중', speaking: '읽기 멈추고 말하기' };

  function voiceRate(v) { v = Number(v); return RATE_STEPS.indexOf(v) >= 0 ? v : 1.0; }
  function loadVoiceSettings() {
    var s = readJSON(VOICE_KEY, null) || {};
    V.tts = s.tts !== false;          /* 기본: 읽어 주기 켜짐 */
    V.rate = voiceRate(s.rate);
    V.autoListen = !!s.autoListen;    /* 기본: 자동으로 계속 듣기 꺼짐 */
  }
  function saveVoiceSettings() { writeJSON(VOICE_KEY, { tts: V.tts, rate: V.rate, autoListen: V.autoListen }); }

  function micStateNow() {
    if (V.mic === 'listening') return 'listening';
    if (V.mic === 'processing') return 'processing';
    if (V.speaking) return 'speaking';
    return 'off';
  }
  function updateVoiceUi() {
    if (typeof document === 'undefined') return;
    var st = micStateNow();
    var btn = document.getElementById('btn-mic');
    if (btn) {
      btn.setAttribute('data-state', st);
      btn.setAttribute('aria-pressed', st === 'listening' ? 'true' : 'false');
      btn.setAttribute('aria-label', MIC_ARIA[st]);
      var lab = document.getElementById('mic-label'); if (lab) lab.textContent = MIC_LABEL[st];
    }
    var bar = document.getElementById('voicebar');
    if (bar) {
      bar.setAttribute('data-mic', st);
      bar.setAttribute('data-stt', Voice.sttSupported() ? 'yes' : 'no');
      bar.setAttribute('data-tts', Voice.ttsSupported() ? 'yes' : 'no');
    }
    var tts = document.getElementById('btn-tts');
    if (tts) { tts.setAttribute('aria-pressed', V.tts ? 'true' : 'false'); tts.textContent = V.tts ? '🔊 읽어 주기 켬' : '🔇 읽어 주기 끔'; }
    var sel = document.getElementById('sel-rate');
    if (sel && Math.abs(Number(sel.value) - V.rate) > 0.001) sel.value = String(V.rate);
    var chk = document.getElementById('chk-auto'); if (chk) chk.checked = !!V.autoListen;
    var rep = document.getElementById('btn-replay');
    if (rep) {
      var mode;
      if (!V.unlocked) mode = 'unlock';
      else if (V.speaking) mode = 'stop';
      else if (V.mic !== 'off') mode = 'hidden';
      else mode = V.lastSpoken ? 'replay' : 'hidden';
      var label = mode === 'unlock' ? '🔊 말로 듣기' : (mode === 'stop' ? '⏹ 읽기 멈추기' : (mode === 'replay' ? '↻ 다시 말하기' : ''));
      rep.hidden = (mode === 'hidden');
      rep.setAttribute('data-mode', mode);
      rep.textContent = label;
    }
    var stat = document.getElementById('voice-status');
    if (stat) { if (V.status) { stat.textContent = V.status; stat.hidden = false; } else { stat.textContent = ''; stat.hidden = true; } }
  }
  function voiceStatus(text) { V.status = text || ''; updateVoiceUi(); }

  /* 읽어 줄 내용을 정하고, 손가락 한 번(잠금 해제) + 읽기 켜짐 + 지원일 때만 실제로 읽는다 */
  function voiceSpeak(text, opt) {
    opt = opt || {};
    var t = String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
    if (V.speakPrefix && !opt.noPrefix) t = (V.speakPrefix + ' ' + t).trim();
    if (!opt.noPrefix) V.speakPrefix = '';
    if (!t) return;
    V.lastSpoken = t;
    V.speakSeq++;
    var my = V.speakSeq;
    Voice.cancel();                   /* 앞서 읽던 것은 멈춘다 — 늦게 오는 onend 는 번호가 달라 무시된다 */
    if (!(V.unlocked && V.tts && Voice.ttsSupported())) { V.speaking = false; updateVoiceUi(); return; }
    V.speaking = true;
    updateVoiceUi();
    Voice.speak(t, { rate: V.rate }, {
      onstart: function () { if (my !== V.speakSeq) return; if (!V.speaking) { V.speaking = true; updateVoiceUi(); } },
      onend: function () {
        if (my !== V.speakSeq) return;
        V.speaking = false;
        updateVoiceUi();
        armAutoListen(500);
      }
    });
  }
  function stopSpeaking(silent) {
    if (!V.speaking) return;
    V.speakSeq++;
    Voice.cancel();
    V.speaking = false;
    if (silent) updateVoiceUi(); else voiceStatus('읽기를 멈췄어요.');
  }

  /* 자동으로 계속 듣기 — 말이 끝난 뒤 잠시 후 다시 귀를 기울인다(말하는 중에는 절대 듣지 않는다) */
  function clearAutoTimer() { if (V.autoTimer) { clearTimeout(V.autoTimer); V.autoTimer = null; } }
  function armAutoListen(delay) {
    clearAutoTimer();
    if (!V.autoListen || !Voice.sttSupported()) return;
    if (V.mic !== 'off' || V.rec) return;
    if (V.speaking || UI.busy || UI.typing) return;
    if (UI.phase === 'done' && !UI.result) return;
    V.autoTimer = setTimeout(function () {
      V.autoTimer = null;
      if (!V.autoListen || V.mic !== 'off' || V.rec || V.speaking || UI.busy || UI.typing) return;
      startListening(true);
    }, delay === undefined ? 500 : delay);
  }

  function finalizeRec(rec, err) {
    if (V.rec !== rec) return;
    V.rec = null;
    if (V.stopTimer) { clearTimeout(V.stopTimer); V.stopTimer = null; }
    var text = (V.recFinal || V.recInterim || '').trim();
    var wasStopped = V.recStopping;
    V.recFinal = ''; V.recInterim = ''; V.recStopping = false;
    if (text) {
      V.mic = 'processing';
      V.status = '“' + (text.length > 60 ? text.slice(0, 60) + '…' : text) + '” — 알아들었어요';
      updateVoiceUi();
      if (V.procTimer) clearTimeout(V.procTimer);
      V.procTimer = setTimeout(function () {
        V.procTimer = null;
        if (V.mic === 'processing') V.mic = 'off';
        updateVoiceUi();
        voiceSubmit(text);
      }, 320);
      return;
    }
    V.mic = 'off'; V.autoRec = false;
    if (err && err !== 'aborted') { voiceStatus(REC_ERR_MSG[err] || '음성 인식에 문제가 생겼어요 — 글자로 답해 주세요.'); return; }
    voiceStatus(wasStopped ? '듣기를 멈췄어요.' : '');
  }

  function startListening(auto) {
    if (V.mic !== 'off' || V.rec) return;
    clearAutoTimer();
    if (!Voice.sttSupported()) { voiceStatus(UNSUPPORTED_STT); return; }
    if (UI.busy || UI.typing) { voiceStatus('답을 준비하고 있어요 — 잠시 뒤에 다시 말해 주세요.'); return; }
    if (V.speaking) stopSpeaking(true);              /* 말하는 중이면 읽기를 멈추고 귀를 기울인다(피드백 방지) */
    if (!V.primed && V.tts && Voice.ttsSupported()) { V.primed = true; Voice.prime(); }  /* iOS: 손가락 동작 안에서 읽기 문 열기 */
    var SR = Voice.sttCtor(), rec;
    try { rec = new SR(); } catch (e) { voiceStatus('음성 인식을 시작하지 못했어요 — 글자로 답해 주세요.'); return; }
    rec.lang = 'ko-KR';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    V.rec = rec; V.mic = 'listening'; V.autoRec = !!auto;
    V.recErr = null; V.recFinal = ''; V.recInterim = ''; V.recStopping = false;
    V.status = '듣고 있어요 — 편하게 말씀해 주세요.';
    rec.onstart = function () { if (V.rec !== rec) return; V.mic = 'listening'; updateVoiceUi(); };
    rec.onresult = function (ev) {
      if (V.rec !== rec) return;
      var interim = '', fin = '';
      try {
        var res = ev.results || []; var start = ev.resultIndex || 0;
        for (var i = start; i < res.length; i++) {
          var r = res[i]; var tx = (r && r[0] && r[0].transcript) || '';
          if (r && r.isFinal) fin += tx; else interim += tx;
        }
      } catch (e) {}
      if (fin) { V.recFinal = (V.recFinal + ' ' + fin).replace(/\s+/g, ' ').trim(); if (!interim) V.recInterim = ''; }
      if (interim) V.recInterim = interim;
      var shown = V.recFinal || V.recInterim;
      if (shown) { V.status = '듣는 중: “' + (shown.length > 60 ? shown.slice(0, 60) + '…' : shown) + '”'; updateVoiceUi(); }
    };
    rec.onerror = function (ev) { if (V.rec !== rec) return; V.recErr = (ev && ev.error) || 'unknown'; };
    rec.onend = function () { finalizeRec(rec, V.recErr); };
    try { rec.start(); } catch (e) { V.rec = null; V.mic = 'off'; voiceStatus('음성 인식을 시작하지 못했어요 — 글자로 답해 주세요.'); return; }
    updateVoiceUi();
  }

  function stopListening() {
    if (V.mic !== 'listening') return;
    var rec = V.rec;
    if (!rec) { V.mic = 'off'; voiceStatus('듣기를 멈췄어요.'); return; }
    V.recStopping = true;
    voiceStatus('듣기를 멈추는 중…');
    try { rec.stop(); } catch (e) {}
    if (V.rec !== rec) return;                      /* stop() 이 곧바로 onend 를 불러 이미 처리됐다 */
    if (V.stopTimer) clearTimeout(V.stopTimer);
    V.stopTimer = setTimeout(function () {
      V.stopTimer = null;
      if (V.rec === rec) { try { if (rec.abort) rec.abort(); } catch (e) {} finalizeRec(rec, 'aborted'); }
    }, 900);
  }

  /* 들린 문장을 지금 흐름에 넣는다 — 보기 이름·좌우 답이면 그 답, 아니면 글자 입력과 같은 자유 입력 경로(규칙/AI) */
  function voiceSubmit(text) {
    text = String(text || '').trim();
    if (!text) { voiceStatus('잘 들리지 않았어요 — 마이크를 다시 누르거나 글자로 답해 주세요.'); return; }
    if (UI.busy) { voiceStatus('답을 준비하고 있어요 — 잠시 뒤에 다시 말해 주세요.'); return; }
    V.status = '';
    updateVoiceUi();
    sendText(text);
  }

  function onMicClick() {
    if (V.mic === 'listening') { stopListening(); return; }
    if (V.mic === 'processing') { voiceStatus('알아들은 말을 넣고 있어요…'); return; }
    if (!Voice.sttSupported()) { voiceStatus(UNSUPPORTED_STT); return; }
    if (!V.unlocked) V.unlocked = true;
    clearAutoTimer();
    startListening(false);
  }
  function onReplayClick() {
    if (V.speaking) { stopSpeaking(); return; }
    if (!Voice.ttsSupported()) { voiceStatus('이 브라우저는 읽어 주기를 지원하지 않아요 — 글로 볼 수 있어요.'); return; }
    if (!V.tts) { V.tts = true; saveVoiceSettings(); }
    V.unlocked = true;
    if (!V.lastSpoken) { voiceStatus('아직 읽어 드릴 내용이 없어요.'); updateVoiceUi(); return; }
    V.status = '';
    voiceSpeak(V.lastSpoken, { noPrefix: true });
    if (!V.speaking) voiceStatus('지금은 읽어 드릴 수 없어요 — 글로 볼 수 있어요.');
  }
  function onTtsToggle() {
    V.tts = !V.tts;
    saveVoiceSettings();
    if (!V.tts) {
      if (V.speaking) stopSpeaking(true);
      clearAutoTimer();
      V.status = '읽어 주기를 껐어요 — 글로만 보여 드려요.';
    } else { V.status = ''; }
    updateVoiceUi();
  }
  function onRateChange() {
    var sel = document.getElementById('sel-rate');
    V.rate = voiceRate(sel && sel.value);
    saveVoiceSettings();
    updateVoiceUi();
  }
  function onAutoToggle() {
    var chk = document.getElementById('chk-auto');
    V.autoListen = !!(chk && chk.checked);
    saveVoiceSettings();
    if (V.autoListen) {
      V.status = V.tts ? '말이 끝나면 잠시 뒤에 다시 귀를 기울여요.' : '잠시 뒤에 다시 귀를 기울여요.';
      updateVoiceUi();
      armAutoListen();
    } else {
      clearAutoTimer();
      if (V.autoRec && V.mic === 'listening') stopListening();
      V.status = '';
      updateVoiceUi();
    }
  }
  function unlockVoice() {
    if (V.unlocked) return;
    V.unlocked = true;
    updateVoiceUi();
  }
  function bindVoiceFirstGesture() {
    function h() {
      unlockVoice();
      document.removeEventListener('pointerdown', h, true);
      document.removeEventListener('touchstart', h, true);
      document.removeEventListener('keydown', h, true);
    }
    document.addEventListener('pointerdown', h, true);
    document.addEventListener('touchstart', h, true);
    document.addEventListener('keydown', h, true);
  }
  function onPageLeave() {
    clearAutoTimer();
    if (V.procTimer) { clearTimeout(V.procTimer); V.procTimer = null; }
    if (V.stopTimer) { clearTimeout(V.stopTimer); V.stopTimer = null; }
    var rec = V.rec; V.rec = null; V.mic = 'off';
    if (rec) { try { if (rec.abort) rec.abort(); else if (rec.stop) rec.stop(); } catch (e) {} }
    V.speakSeq++; V.speaking = false;
    Voice.cancel();                                  /* 화면을 떠나면 speechSynthesis.cancel() */
    updateVoiceUi();
  }
  function initVoice() {
    loadVoiceSettings();
    var mic = document.getElementById('btn-mic'); if (mic) mic.addEventListener('click', onMicClick);
    var rep = document.getElementById('btn-replay'); if (rep) rep.addEventListener('click', onReplayClick);
    var tts = document.getElementById('btn-tts'); if (tts) tts.addEventListener('click', onTtsToggle);
    var sel = document.getElementById('sel-rate');
    if (sel) { sel.value = String(V.rate); sel.addEventListener('change', onRateChange); }
    var chk = document.getElementById('chk-auto');
    if (chk) { chk.checked = !!V.autoListen; chk.addEventListener('change', onAutoToggle); }
    bindVoiceFirstGesture();
    global.addEventListener('pagehide', onPageLeave);
    global.addEventListener('beforeunload', onPageLeave);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') onPageLeave(); });
    updateVoiceUi();
  }

  /* 말로 답할 때 흔한 말끝(요·해요·하다·다 …)을 떼고 보기 이름과 견준다 —
     꼬리까지 같거나 앞부분이 충분히(4자 이상·70% 이상) 겹치고, 딱 한 보기에만 걸릴 때만 고른다. */
  var SPOKEN_ENDINGS = ['입니다', '이에요', '예요', '합니다', '해요', '한다', '하다', '이다', '이요', '요', '다'];
  function vnorm(s) { return String(s === undefined || s === null ? '' : s).replace(/\s+/g, '').replace(/[.,!?~"'“”‘’()]/g, '').toLowerCase(); }
  function vstem(t) {
    var s = t, guard = 0, cut, i, e;
    while (guard++ < 3) {
      cut = false;
      for (i = 0; i < SPOKEN_ENDINGS.length; i++) {
        e = SPOKEN_ENDINGS[i];
        if (s.length - e.length >= 2 && s.slice(-e.length) === e) { s = s.slice(0, -e.length); cut = true; break; }
      }
      if (!cut) break;
    }
    return s;
  }
  function commonPrefix(a, b) { var n = Math.min(a.length, b.length), i = 0; while (i < n && a.charAt(i) === b.charAt(i)) i++; return i; }
  function looseOptionKey(id, text) {
    var q = E.question(id); if (!q || !q.id) return null;
    var t = vnorm(text); if (!t) return null;
    var ts = vstem(t); if (ts.length < 2) return null;
    var all = E.allOptions(q); if (!all.length) return null;
    var best = null, bestP = 0, second = 0, i, nl, ns, p, m, ok;
    for (i = 0; i < all.length; i++) {
      nl = vnorm(all[i].label); if (!nl) continue;
      ns = vstem(nl);
      m = Math.min(ts.length, ns.length);
      if (ns === ts || (ns.length >= 2 && ts.indexOf(ns) >= 0)) { p = m; ok = true; }   /* 꼬리까지 같거나, 말 안에 보기 이름 전체가 들어 있음 */
      else { p = commonPrefix(ts, ns); ok = (p >= 4 && p >= 0.7 * m); }                /* 앞부분이 충분히 겹침 */
      if (!ok) continue;
      if (p > bestP) { second = bestP; bestP = p; best = all[i].key; }
      else if (p === bestP) { second = p; }
    }
    if (best === null || second === bestP) return null;
    return best;
  }

  /* 보기 찾기 — 들린 말 안에 보기 이름이 들어 있으면 그중 가장 긴(구체적인) 보기를 고른다.
     예: "한쪽만 딱딱하다" 안에 "딱딱하다"가 들어 있어도 "한쪽만 딱딱하다"를 고른다. */
  function bestOptionKey(id, text) {
    var q = E.question(id); if (!q || !q.id) return null;
    var t = vnorm(text); if (!t) return null;
    if (t.indexOf('모르') >= 0 || t.indexOf('몰라') >= 0 || t === '?') return '__unsure';
    var all = E.allOptions(q), i, nl;
    var exact = null, contained = null, containedLen = 0, inside = [];
    for (i = 0; i < all.length; i++) {
      nl = vnorm(all[i].label);
      if (!nl) continue;
      if (t === nl) { exact = all[i].key; break; }
      if (t.indexOf(nl) >= 0) { if (nl.length > containedLen) { containedLen = nl.length; contained = all[i].key; } }
      else if (nl.indexOf(t) >= 0 && t.length >= 2) inside.push(all[i].key);
    }
    if (exact) return exact;                 /* 보기 이름 그대로 */
    if (contained) return contained;         /* 들린 말 안에 보기 이름 — 가장 긴(구체적인) 보기 */
    if (inside.length === 1) return inside[0];
    if (inside.length > 1) return null;      /* 여러 보기에 걸리면 고르지 않고 다시 묻는다 */
    return looseOptionKey(id, text);         /* 말끝을 뗀 꾸러미 — 아주 비슷하고 한 보기에만 걸릴 때만 */
  }

  /* 좌우 질문 답 — "왼쪽/오른쪽/비슷해요" (말로 답해도, 글로 답해도) */
  function sideFromText(text) {
    var t = String(text || '').replace(/\s+/g, '');
    if (/왼|좌측/.test(t)) return 'left';
    if (/오른|우측/.test(t)) return 'right';
    if (/비슷|양쪽|둘다|반반|같/.test(t)) return 'both';
    return null;
  }

  function questionSpeech(q, i) { return '질문 ' + (i + 1) + '. ' + q.question; }
  function sent(s) { s = String(s === undefined || s === null ? '' : s).replace(/\.+$/, '').trim(); return s ? s + '.' : ''; }
  /* 결과 핵심(점수·5가지 점수·3축 짝짓기·오늘의 운동)을 읽어 줄 한 덩어리 글로 */
  function resultSpeech(answers, m, prefix) {
    var sc = E.totalScore(answers), areas = E.areaScores(answers), t = m && m.top;
    var p = [];
    p.push(prefix || '20가지를 다 들었어요. 정리해 드릴게요.');
    if (sc.status === 'ok') p.push('내가 느낀 걸음 점수는 ' + sc.value + '점이에요.');
    else p.push('답한 문항이 ' + sc.answered + '개라서 점수는 보류했어요.');
    p.push('다섯 가지 점수는 ' + areas.map(function (a) { return a.easyName + ' ' + (a.score === null ? '답 없음' : a.score + '점'); }).join(', ') + ' 예요.');
    if (m && m.safetyHits && m.safetyHits.length) p.push('통증이나 저림이 계속되거나 심해지면 진료나 전문의 상담을 권해 드려요.');
    if (t) {
      p.push('3축 짝짓기예요.');
      var n0 = t.normals && t.normals[0];
      if (n0) p.push(sent('정상 보행 패턴 ' + n0.no + '번, ' + n0.title));
      if (t.gp) p.push(sent('잘못된 걷기 패턴 ' + t.gp.no + '번, ' + E.gpDisplayName(t.gp)));
      p.push(sent('신체감각 ' + t.gsNo + '번, ' + t.gsText));
      if (t.ex) p.push(sent('오늘의 운동은 운동 ' + t.ex.no + '번, ' + t.ex.name));
    }
    p.push('궁금한 점은 어떻게 해요, 또는 왜 이 운동이에요 라고 말로 물어보셔도 돼요.');
    p.push('참고용 분석이에요. 진단이 아닙니다.');
    return p.join(' ');
  }

  /* ---------- 흐름 ---------- */
  function greeting() {
    UI.phase = 'idle'; UI.answers = {}; UI.qIndex = 0; UI.sidePending = null; UI.moreOpen = null;
    UI.result = null; UI.histId = null; UI.typing = false; UI.busy = false; UI.messages = [];
    pushA('안녕하세요! 알고걷자 보행 연구소의 대화형 보행분석이에요.');
    pushA('걸어 보실 때 느껴지는 걸 하나씩 여쭤볼게요. 20가지만 답하면 — 5가지 점수, 3축 짝짓기, 오늘 할 운동 하나를 골라 드려요.');
    pushA('질문은 기존 「내가 느낀 걸음」 20문항 그대로예요. 답은 이 기기에 자동 저장돼요.');
    removeRaw(ACTIVE_KEY);
    render();
    V.speakPrefix = '';
    voiceSpeak(GREET_SPEECH, { noPrefix: true });   /* 첫 화면에서는 아직 잠김(안 읽음) — 「말로 듣기」로 들을 내용 */
    if (V.unlocked) armAutoListen();                /* «다시 시작» 뒤에는 바로 이어 들을 수 있게 */
    updateVoiceUi();
  }
  function startAsk() {
    UI.phase = 'ask'; UI.qIndex = 0; UI.answers = {}; UI.moreOpen = null; UI.result = null; UI.histId = null; UI.sidePending = null;
    pushA('좋아요. 하나씩 여쭤볼게요. 편하게 느껴지는 대로 골라 주세요.');
    V.speakPrefix = '좋아요. 하나씩 여쭤볼게요. 편하게 느껴지는 대로 골라 주세요.';
    askCurrent();
  }
  function askCurrent() {
    var i = firstUnanswered();
    if (i < 0) { finish(); return; }
    UI.qIndex = i; UI.phase = 'ask'; UI.moreOpen = null;
    var q = E.question(ids()[i]);
    pushA(q.question, '질문 ' + (i + 1) + ' / 20 · ' + q.category + ' · ' + q.area);
    saveActive(); render(); scrollBottom();
    voiceSpeak(questionSpeech(q, i));
    armAutoListen();
  }
  function onAnswer(key) {
    if (UI.busy) return;
    if (UI.phase !== 'ask') return;
    var id = curId(); var ans = E.answerFromKey(id, key); if (!ans) return;
    ans.at = new Date().toISOString();
    UI.answers[id] = ans;
    pushU(ans.label);
    UI.moreOpen = null;
    var q = E.question(id);
    if (q.side_question && !ans.unsure) {
      UI.answers[id].side = null; UI.sidePending = id; UI.phase = 'side';
      pushA('어느 쪽이 더 그런 느낌이세요?', null);
      saveActive(); render(); scrollBottom();
      voiceSpeak(SIDE_SPEECH);
      armAutoListen();
      return;
    }
    if (q.side_question) UI.answers[id].side = 'both';
    afterAnswer();
  }
  function onSide(v) {
    if (UI.phase !== 'side' || !UI.sidePending) return;
    var id = UI.sidePending; if (!UI.answers[id]) return;
    UI.answers[id].side = v;
    pushU(E.SIDE_LABEL[v] || v);
    UI.sidePending = null;
    afterAnswer();
  }
  function afterAnswer() {
    var n = answeredCount();
    if (n > 0 && n < 20 && n % 5 === 0) {
      pushA(n + ' / 20 끝났어요 — 잘 오고 계세요.');
      V.speakPrefix = (V.speakPrefix ? V.speakPrefix + ' ' : '') + '20개 중 ' + n + '개 끝났어요. 잘 오고 계세요.';
    }
    if (firstUnanswered() < 0) { finish(); return; }
    askCurrent();
  }
  function finish() {
    UI.phase = 'done'; UI.sidePending = null;
    UI.result = E.match(UI.answers);
    pushA('20가지를 다 들었어요. 정리해 드릴게요.');
    var sc = E.totalScore(UI.answers);
    var t = UI.result.top;
    var sess = {
      id: 'T' + Date.now(), date: new Date().toISOString(), stage: 20,
      answers: clone(UI.answers), score: sc,
      summary: t ? {
        gsId: t.gsId, gsNo: t.gsNo, gpNo: t.gp ? t.gp.no : null, gpName: t.gp ? E.gpDisplayName(t.gp) : '',
        exId: t.ex ? t.ex.id : null, exNo: t.ex ? t.ex.no : null, exName: t.ex ? t.ex.name : '', basis: UI.result.basis
      } : null,
      messages: clone(UI.messages)
    };
    sessions.unshift(sess); if (sessions.length > 30) sessions = sessions.slice(0, 30);
    saveSessions();
    removeRaw(ACTIVE_KEY);
    render(); scrollBottom();
    V.speakPrefix = '';
    voiceSpeak(resultSpeech(UI.answers, UI.result), { noPrefix: true });
    armAutoListen();
  }
  function restart() { greeting(); try { window.scrollTo(0, 0); } catch (e) {} }
  function showHistory(id) {
    var s = sessions.filter(function (x) { return x.id === id; })[0]; if (!s) return;
    UI.phase = 'done'; UI.answers = clone(s.answers) || {}; UI.result = E.match(UI.answers);
    UI.qIndex = 20; UI.sidePending = null; UI.moreOpen = null; UI.typing = false; UI.busy = false; UI.histId = id;
    UI.messages = [{ role: 'assistant', text: '지난 대화 기록이에요 — ' + fmtDate(s.date) + ' · ' + (s.score && s.score.value != null ? s.score.value + '점' : '점수 보류') }];
    removeRaw(ACTIVE_KEY);
    render(); try { window.scrollTo(0, 0); } catch (e) {}
    V.speakPrefix = '';
    voiceSpeak(resultSpeech(UI.answers, UI.result, '지난 대화 기록이에요.'), { noPrefix: true });
    armAutoListen();
  }

  /* ---------- 결과 카드 ---------- */
  function scoreColor(v) { return v >= 80 ? '#15803d' : (v >= 60 ? '#0e8a63' : (v >= 40 ? '#b45309' : '#b91c1c')); }

  function resultHtml(answers, m) {
    var sc = E.totalScore(answers);
    var areas = E.areaScores(answers);
    var t = m.top;
    var h = '<div class="result" id="talk-result">';

    /* 1) 5가지 점수 */
    h += '<section class="rc-card rc-score" id="rc-score">' +
      '<div class="rc-kicker">내가 느낀 걸음 점수 · 20문항 중 ' + sc.answered + '개 응답' + (sc.unsure ? ' · 잘 모르겠어요 ' + sc.unsure + '개' : '') + '</div>' +
      (sc.status === 'ok'
        ? '<div class="rc-big" id="rc-big">' + sc.value + '점</div>'
        : '<div class="rc-big hold" id="rc-big">점수 보류</div><div class="rc-sub">답한 문항이 12개 미만이라 점수를 내지 않았어요 (' + sc.answered + '/' + sc.total + ')</div>') +
      '<div class="rc-sub">높을수록 걸을 때 몸이 수월하다는 뜻이에요 · 보행 점수 100(영상)과 합산하지 않아요.</div>';
    if (m.safetyHits.length) {
      h += '<div class="rc-safety" id="rc-safety">⚠ 통증·저림·감각 저하가 계속되거나 심해지면 진료·전문의 상담을 권해 드려요.</div>';
    }
    h += '<div class="rc-bars">';
    areas.forEach(function (a) {
      var v = a.score;
      h += '<div class="rc-bar-row">' +
        '<div class="rc-bar-head"><span class="rc-code">' + esc(a.code) + '</span><span class="rc-easy">' + esc(a.easyName) + '</span>' +
        '<span class="rc-scorev">' + (v === null ? '답 없음' : v + '점') + '</span></div>' +
        '<div class="rc-bar-foot">' + esc(a.area) + ' · ' + a.n + '문항</div>' +
        '<div class="track"><div class="fill" style="width:' + (v === null ? 0 : v) + '%;background:' + (v === null ? '#cbd5e1' : scoreColor(v)) + '"></div></div>' +
        '</div>';
    });
    h += '</div></section>';

    /* 2) 3축 짝짓기 (공개 자료만) */
    if (t) {
      var n0 = t.normals[0] || null;
      h += '<section class="rc-card rc-axis" id="rc-axis">' +
        '<div class="rc-kicker">3축 짝짓기 · 100선 자료에서 고른 1순위</div>';
      h += '<div class="axis-row"><span class="axis-no">①</span><div class="axis-body">' +
        '<div class="axis-title">정상 보행 패턴' + (n0 ? ' · ' + n0.no + '번' : '') + '</div>' +
        (n0 ? '<div class="axis-name">' + esc(n0.title) + '</div><div class="axis-desc">' + esc(n0.core_summary) + '</div>' : '<div class="axis-desc">연결된 정상 보행 원리가 없어요.</div>') +
        '</div></div>';
      h += '<div class="axis-row"><span class="axis-no">②</span><div class="axis-body">' +
        (t.gp
          ? '<div class="axis-title">잘못된 걷기 패턴 · ' + t.gp.no + '번 <span class="chip">' + esc(t.gp.category || '') + '</span></div>' +
            '<div class="axis-name">' + esc(E.gpDisplayName(t.gp)) + '</div><div class="axis-desc">' + esc(t.gp.patient_explain || t.gp.definition || '') + '</div>'
          : '<div class="axis-desc">이 느낌과 맞는 잘못된 걷기 패턴을 찾지 못했어요.</div>') +
        '</div></div>';
      h += '<div class="axis-row"><span class="axis-no">③</span><div class="axis-body">' +
        '<div class="axis-title">신체감각 · ' + t.gsNo + '번 <span class="chip">' + esc(t.category) + '</span></div>' +
        '<div class="axis-name">' + esc(t.gsText) + '</div>' +
        '<div class="axis-desc">내 답: 「' + esc(t.answerLabel || '답 없음') + '」' + (t.side && E.SIDE_LABEL[t.side] ? ' · ' + esc(E.SIDE_LABEL[t.side]) : '') + '</div>' +
        '</div></div>';
      if (t.scoreItems && t.scoreItems.length) {
        h += '<div class="axis-foot">보행점수 항목: ' + esc(t.scoreItems.map(E.scoreItemLabel).join(' · ')) + '</div>';
        var basisNotes = E.itemBasisNotes(t.scoreItems);
        if (basisNotes.length) {
          h += '<div class="rc-review-note" id="rc-review-note">' + basisNotes.map(esc).join('<br>') + '</div>';
        }
      }
      if (m.basis === 'none') {
        h += '<div class="rc-others">모든 느낌이 아주 좋다고 답하셨어요. 낮은 항목이 없어 가장 기본인 첫 문항(발 접지) 기준으로 유지 운동을 골랐어요.</div>';
      } else if (m.others && m.others.length) {
        h += '<div class="rc-others">함께 낮았던 느낌: ' + m.others.map(function (o) {
          return '신체감각 ' + o.gsNo + '번 「' + o.gsText + '」 (' + o.value + '점)';
        }).join(' · ') + '</div>';
      }
      h += '</section>';

      /* 3) 오늘의 운동 (운동 100선 EX) */
      var ex = t.ex;
      if (ex) {
        h += '<section class="rc-card rc-ex" id="rc-ex">' +
          '<div class="rc-kicker">오늘의 운동 · 운동 100선 중 <span class="chip">' + esc(ex.category) + '</span> <span class="chip draft">(임시)</span></div>' +
          '<div class="ex-no">' + E.exBadge(ex) + '</div>' +
          '<h3>' + esc(ex.name) + '<span class="ex-en">' + esc(ex.name_en || '') + '</span></h3>' +
          '<div class="rc-why"><b>왜 이 운동이에요?</b> ' + esc(E.whyLine(m)) + '</div>' +
          '<div class="ex-line"><b>특징</b>' + esc(ex.feature) + '</div>' +
          '<div class="ex-line"><b>일반적 효과</b>' + esc(ex.general_effect) + '</div>' +
          '<div class="ex-tip"><div class="ex-tip-title">알고 하는 꿀팁</div>' + esc(ex.algowalk_tip) + '</div>' +
          '<div class="ex-cue"><b>큐</b> ' + esc(ex.cue) + '</div>' +
          '<details class="ex-details"><summary>해 보고 확인하기</summary><p>' + esc(ex.how_to_check) + '</p></details>';
        var rest = (t.exList || []).filter(function (e) { return e.id !== ex.id; });
        if (rest.length) {
          h += '<div class="rc-others">이 패턴에 연결된 다른 운동: ' + rest.map(function (e) {
            return '운동 ' + e.no + '번 ' + e.name;
          }).join(' · ') + '</div>';
        }
        h += '<div class="rc-foot">운동 100선(EX)은 초안(임시)이에요 · 참고용 분석이에요 — 진단이 아닙니다.</div></section>';
      }
    }
    h += '</div>';
    return h;
  }

  /* ---------- 보기 버튼 ---------- */
  function quickIdleHtml() {
    var h = '<div class="qr" data-qr="idle">';
    h += '<button type="button" class="qr-btn primary" data-act="start">시작할게요</button>';
    if (sessions.length) h += '<button type="button" class="qr-btn" data-hist="' + esc(sessions[0].id) + '">지난 기록 보기 (' + esc(fmtDateShort(sessions[0].date)) + ')</button>';
    h += '</div>';
    return h;
  }
  function quickQuestionHtml() {
    var id = curId(); var q = E.question(id);
    var h = '<div class="qr" data-qr="ask" data-qid="' + esc(id) + '">';
    q.options.forEach(function (o) { h += '<button type="button" class="qr-btn" data-ans="' + esc(o.key) + '">' + esc(o.label) + '</button>'; });
    if (q.more_options && q.more_options.length) {
      if (UI.moreOpen === id) {
        q.more_options.forEach(function (o) { h += '<button type="button" class="qr-btn sub" data-ans="' + esc(o.key) + '">' + esc(o.label) + '</button>'; });
        h += '<button type="button" class="qr-btn more" data-more="1">보기 접기</button>';
      } else {
        h += '<button type="button" class="qr-btn more" data-more="1">' + esc(q.more_title || '더 자세히') + ' (' + q.more_options.length + ')</button>';
      }
    }
    h += '<button type="button" class="qr-btn unsure" data-ans="__unsure">잘 모르겠어요</button></div>';
    return h;
  }
  function quickSideHtml() {
    return '<div class="qr" data-qr="side">' +
      '<button type="button" class="qr-btn" data-side="left">왼쪽</button>' +
      '<button type="button" class="qr-btn" data-side="right">오른쪽</button>' +
      '<button type="button" class="qr-btn" data-side="both">비슷해요</button></div>';
  }
  function quickDoneHtml() {
    return '<div class="qr acts" data-qr="done">' +
      '<button type="button" class="qr-btn" data-act="ask-why">왜 이 운동이에요?</button>' +
      '<button type="button" class="qr-btn" data-act="ask-how">어떻게 해요?</button>' +
      '<button type="button" class="qr-btn" data-act="ask-other">다른 운동도 볼까요?</button>' +
      '<button type="button" class="qr-btn ghost" data-act="restart">다시 시작</button></div>';
  }
  function histHtml() {
    var h = '<details class="hist" id="hist"><summary>지난 대화 기록 ' + sessions.length + '건</summary>';
    sessions.slice(0, 5).forEach(function (s) {
      var sm = s.summary || {};
      h += '<div class="hist-row"><div>' + esc(fmtDateShort(s.date)) + ' · ' + (s.score && s.score.value != null ? s.score.value + '점' : '점수 보류') +
        (sm.exNo ? ' · 운동 ' + sm.exNo + '번 ' + esc(sm.exName || '') : '') + '</div>' +
        '<button type="button" class="btn small" data-hist="' + esc(s.id) + '">결과 보기</button></div>';
    });
    h += '</details>';
    return h;
  }

  /* ---------- 렌더 ---------- */
  function updateStatus() {
    var n = answeredCount();
    var step = $('#sb-step'), extra = $('#sb-extra'), bar = $('#sb-bar');
    if (!step) return;
    if (UI.phase === 'done') { step.textContent = '20 / 20'; extra.textContent = '결과가 나왔어요'; }
    else if (UI.phase === 'ask') { var q = E.question(curId()); step.textContent = '질문 ' + (UI.qIndex + 1) + ' / 20'; extra.textContent = q.category + ' · ' + q.area; }
    else if (UI.phase === 'side') { step.textContent = '질문 ' + (UI.qIndex + 1) + ' / 20'; extra.textContent = '어느 쪽이 더 그런 느낌이세요?'; }
    else { step.textContent = '질문 0 / 20'; extra.textContent = '시작 전'; }
    if (bar) bar.style.width = Math.round(n / 20 * 100) + '%';
  }
  function render() {
    var chat = $('#chat'); if (!chat) return;
    var html = UI.messages.map(msgHtml).join('');
    if (UI.typing) html += '<div class="msg assistant typing"><div class="avatar ai">AI</div><div class="bubble"><p>답을 찾는 중…</p></div></div>';
    if (UI.phase === 'idle') html += quickIdleHtml();
    else if (UI.phase === 'ask') html += quickQuestionHtml();
    else if (UI.phase === 'side') html += quickSideHtml();
    else if (UI.phase === 'done' && UI.result) { html += resultHtml(UI.answers, UI.result); html += quickDoneHtml(); }
    if (UI.phase === 'idle' && sessions.length) html += histHtml();
    chat.innerHTML = html;
    updateStatus();
  }
  function scrollBottom() {
    try { global.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'auto' }); } catch (e) {}
  }

  /* ---------- 규칙 답변 (AI 없이) ---------- */
  function ruleAnswer(text) {
    var t = String(text || '');
    var reply;
    if (/아프|아파|아픈|통증|저리|찌릿|욱신|저림/.test(t)) {
      reply = '통증·저림·감각 저하가 계속되거나 심해지면 진료·전문의 상담을 권해 드려요. 이 웹은 참고용이고 진단이 아니에요.';
    } else if (UI.phase === 'done' && UI.result && UI.result.top) {
      var top = UI.result.top; var ex = top.ex;
      if (/왜|이유|근거|어떻게\s*골랐/.test(t)) {
        reply = E.whyLine(UI.result) + (ex ? '\n\n' + ex.feature : '');
      } else if (/어떻게|방법|하나요|할까요|자세|순서/.test(t) && ex) {
        reply = '큐: ' + ex.cue + '\n\n확인: ' + ex.how_to_check;
      } else if (/다른|또|다음/.test(t)) {
        var rest = (top.exList || []).filter(function (e) { return !ex || e.id !== ex.id; });
        reply = rest.length
          ? ('이 패턴에 연결된 다른 운동도 있어요 — ' + rest.map(function (e) { return '운동 ' + e.no + '번 ' + e.name + ' (' + e.category + ')'; }).join(' · ') + '.')
          : '이 패턴에 바로 연결된 다른 운동은 목록에 없었어요.';
      } else if (/얼마나|몇\s*번|세트|횟수|언제|기간/.test(t) && ex) {
        reply = ex.how_to_check;
      } else if (/다시|처음|새로/.test(t)) {
        reply = '다시 시작하려면 아래 「다시 시작」 버튼을 눌러 주세요.';
      } else {
        reply = '지금은 규칙 기반이라 정해 둔 것만 답할 수 있어요. 「왜 이 운동이에요?」, 「어떻게 해요?」처럼 물어보거나, ⚙ 설정에서 AI 열쇠를 넣으면 자유롭게 물어볼 수 있어요.';
      }
    } else {
      reply = '지금은 질문에 답하는 단계예요 — 아래 보기에서 골라 주세요. 헷갈리는 질문은 ⚙ 설정에서 AI 열쇠를 넣고 물어볼 수 있어요.';
    }
    pushA(reply);
    saveActive(); render(); scrollBottom();
    voiceSpeak(reply);
    armAutoListen();
  }

  /* ---------- AI (Gemini REST · 열쇠가 있을 때만) ---------- */
  function hasAIKey() { var k = readRaw(KEY_STORE); return !!(k && String(k).trim().length > 8); }
  function aiModel() { var m = readRaw(MODEL_STORE); return MODELS.indexOf(m) >= 0 ? m : MODELS[0]; }

  function buildAIContext() {
    var lines = [];
    var a20 = ids();
    lines.push('[진행 상태] ' + (UI.phase === 'done' ? '20문항 답 완료 · 결과 나옴' : (UI.phase === 'ask' ? ('질문 ' + (UI.qIndex + 1) + '/20 진행 중') : '시작 전')));
    lines.push('[문항과 지금까지의 답]');
    a20.forEach(function (id, i) {
      var q = E.question(id); var a = UI.answers[id];
      var ans = a ? (a.unsure ? '잘 모르겠어요' : (a.label + ' (' + a.value + '점)' + (a.side && E.SIDE_LABEL[a.side] ? ' · ' + E.SIDE_LABEL[a.side] : ''))) : '아직 답 안 함';
      lines.push((i + 1) + '. ' + id + ' ' + q.category + ' / ' + q.area + ' — ' + q.question + ' [보기: ' + E.allOptions(q).map(function (o) { return o.label; }).join(' / ') + '] → ' + ans);
    });
    if (UI.phase === 'ask') {
      var cur = E.question(curId());
      lines.push('[지금 묻는 질문] ' + cur.id + ' ' + cur.question + ' (보기: ' + E.allOptions(cur).map(function (o) { return o.label; }).join(' / ') + ')');
    }
    if (UI.phase === 'done' && UI.result) {
      var sc = E.totalScore(UI.answers), ar = E.areaScores(UI.answers), m = UI.result, t = m.top;
      lines.push('[점수] 내가 느낀 걸음 점수 ' + (sc.status === 'ok' ? sc.value + '점' : '보류') + ' · ' +
        ar.map(function (x) { return x.easyName + ' ' + (x.score === null ? '답 없음' : x.score + '점'); }).join(' / '));
      if (t) {
        lines.push('[1순위로 고른 느낌] ' + t.gsId + ' ' + t.gsText + ' — 내 답: ' + t.answerLabel + ' (' + t.value + '점) · 근거: ' +
          (m.basis === 'low' ? '낮은 답' : (m.basis === 'lowest' ? '가장 낮은 답' : '낮은 항목 없음')));
        lines.push('[정상 보행 패턴 목록] ' + t.normals.map(function (n) { return n.id + ' ' + n.title + ' — ' + n.core_summary; }).join(' | '));
        lines.push('[잘못된 걷기 패턴 목록] ' + t.gpList.map(function (c) {
          return c.gp.id + ' ' + E.gpDisplayName(c.gp) + ' (' + c.gp.problem_area + ') — ' + (c.gp.patient_explain || c.gp.definition || '');
        }).join(' | '));
        lines.push('[지금 고른 운동] ' + (t.ex ? (t.ex.id + ' ' + t.ex.name + ' (' + t.ex.category + ') · ' + t.ex.feature + ' · 큐: ' + t.ex.cue + ' · 확인: ' + t.ex.how_to_check) : '없음'));
        var seen = {}, exList = [];
        (t.exList || []).forEach(function (e) { if (!seen[e.id]) { seen[e.id] = 1; exList.push(e); } });
        ((EXDATA && EXDATA.exercises) || []).forEach(function (e) {
          if (exList.length < 10 && !seen[e.id] && (e.areas || []).indexOf(t.problemArea) >= 0) { seen[e.id] = 1; exList.push(e); }
        });
        lines.push('[운동 100선 목록 — 운동을 고를 때는 여기 있는 id·이름 중에서만]');
        exList.forEach(function (e) { lines.push(e.id + ' | ' + e.name + ' | ' + e.category + ' | ' + e.feature + ' | 큐: ' + e.cue); });
        lines.push('[주의] 걸음 판단 100선(AGT)은 이 대화형 시안에서 다루지 않음 — AGT 번호·이름을 지어내지 말 것.');
      }
    }
    return lines.join('\n');
  }

  /* AI_BRIDGE: 자유 질문 1개 → Gemini 답 1개 (열쇠는 localStorage 에서만 읽고, 로그·DOM에 남기지 않는다) */
  function askGemini(text) {
    var key = readRaw(KEY_STORE);
    if (!key) return Promise.reject(new Error('AI 열쇠 없음'));
    var model = aiModel();
    var url = GEMINI_BASE + encodeURIComponent(model) + ':generateContent';
    var body = {
      systemInstruction: { parts: [{ text: SYS_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: buildAIContext() + '\n\n[사용자 질문]\n' + text }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 600 }
    };
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body)
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) {
          var msg = 'HTTP ' + res.status;
          try { var j = JSON.parse(t); if (j && j.error && j.error.status) msg += ' ' + j.error.status; } catch (e) {}
          throw new Error(msg);
        });
      }
      return res.json();
    }).then(function (data) {
      var c = data && data.candidates && data.candidates[0];
      var parts = (c && c.content && c.content.parts) || [];
      var out = parts.map(function (p) { return p.text || ''; }).join('').trim();
      if (!out) throw new Error('AI가 빈 답을 보냈어요');
      return out;
    });
  }

  function runAI(text) {
    UI.busy = true; UI.typing = true; render(); scrollBottom();
    var model = aiModel();
    askGemini(text).then(function (out) {
      UI.typing = false; UI.busy = false;
      pushAI(out, 'AI 답변 · ' + model + ' · 참고용 분석이에요 — 진단이 아닙니다.');
      saveActive(); render(); scrollBottom();
      voiceSpeak(out);
      armAutoListen();
    }).catch(function (err) {
      UI.typing = false; UI.busy = false;
      var why = String((err && err.message) || err || '알 수 없음').slice(0, 120);
      pushA('AI 답을 받지 못했어요 (' + why + '). 열쇠·모델·인터넷을 확인해 주세요. 이번 질문은 규칙 기반으로 답할게요.');
      render();
      V.speakPrefix = 'AI 답을 받지 못했어요. 이번 질문은 규칙 기반으로 답할게요.';
      ruleAnswer(text);
    });
  }

  /* ---------- 자유 입력 ---------- */
  function sendText(text) {
    text = String(text || '').trim(); if (!text || UI.busy) return;
    if (UI.phase === 'idle') {
      if (/시작|네|응|해\s*주세요|해주세요|좋아/.test(text)) { startAsk(); return; }
    }
    if (UI.phase === 'ask') {
      var key = bestOptionKey(curId(), text);
      if (key) { onAnswer(key); return; }
    }
    if (UI.phase === 'side') {
      var sv = sideFromText(text);
      if (sv) { onSide(sv); return; }
    }
    if (UI.phase === 'done' && /다시\s*시작|처음부터|새로\s*시작|새로\s*할까/.test(text)) { restart(); return; }
    pushU(text); saveActive(); render(); scrollBottom();
    if (hasAIKey()) { runAI(text); return; }
    ruleAnswer(text);
  }

  /* ---------- 설정 (AI 열쇠 · 모델) ---------- */
  function refreshModeUi() {
    var has = hasAIKey();
    var b = $('#mode-badge'); if (b) b.textContent = has ? 'AI 연결됨' : '규칙 기반';
    var note = $('#composer-note');
    if (note) note.textContent = has
      ? ('AI 열쇠 있음 · 자유 질문은 AI가 답해요 (' + (MODEL_LABEL[aiModel()] || aiModel()) + ') · 열쇠는 이 브라우저에만 저장돼요')
      : '규칙 기반으로 동작해요 · ⚙ 설정에서 AI 열쇠를 넣으면 자유 질문에 AI가 답해요';
    var st = $('#set-key-status');
    if (st) st.textContent = has
      ? '열쇠 저장됨 · 폰 브라우저 localStorage(agtalk.v1.aiKey)에만 있어요 · 화면에는 다시 보여 주지 않아요'
      : '저장된 열쇠 없음 — 규칙 기반으로 동작해요.';
    var sel = $('#set-model'); if (sel) sel.value = aiModel();
  }
  function initSettings() {
    var sel = $('#set-model'); if (sel) sel.value = aiModel();
    var dlg = $('#settings-dialog');
    var open = $('#btn-settings');
    if (open && dlg) open.addEventListener('click', function () {
      var inp = $('#set-key'); if (inp) inp.value = '';
      refreshModeUi();
      if (dlg.showModal) { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } } else dlg.setAttribute('open', '');
    });
    ['#btn-settings-close', '#btn-settings-done'].forEach(function (s) {
      var el = $(s); if (el) el.addEventListener('click', function () { if (dlg && dlg.close) dlg.close(); else if (dlg) dlg.removeAttribute('open'); });
    });
    var save = $('#set-key-save');
    if (save) save.addEventListener('click', function () {
      var inp = $('#set-key'); var v = (inp && inp.value || '').trim();
      var st = $('#set-key-status');
      if (!v) { if (st) st.textContent = '열쇠를 붙여넣어 주세요.'; return; }
      writeRaw(KEY_STORE, v);
      if (inp) inp.value = '';               /* 입력 칸에도 남기지 않는다 — 화면에 다시 보여 주지 않음 */
      refreshModeUi();
      if (st) st.textContent = '열쇠를 저장했어요 · 폰 브라우저 localStorage(agtalk.v1.aiKey)에만 있어요 · 화면에는 다시 보여 주지 않아요';
    });
    var clear = $('#set-key-clear');
    if (clear) clear.addEventListener('click', function () {
      removeRaw(KEY_STORE);
      var inp = $('#set-key'); if (inp) inp.value = '';
      refreshModeUi();
    });
    if (sel) sel.addEventListener('change', function () { writeRaw(MODEL_STORE, sel.value); refreshModeUi(); });
    refreshModeUi();
  }

  /* ---------- 이벤트 ---------- */
  function handleAct(act) {
    if (act === 'start') { startAsk(); return; }
    if (act === 'restart') { restart(); return; }
    var labels = { 'ask-why': '왜 이 운동이에요?', 'ask-how': '어떻게 해요?', 'ask-other': '다른 운동도 볼까요?' };
    if (labels[act]) {
      if (UI.busy) return;
      var text = labels[act];
      pushU(text); render(); scrollBottom();
      ruleAnswer(text);
      return;
    }
  }
  function bindUi() {
    var chat = $('#chat');
    if (chat) chat.addEventListener('click', function (e) {
      var t = e.target; if (!t || !t.closest) return;
      var el;
      if ((el = t.closest('[data-ans]')) && chat.contains(el)) { onAnswer(el.dataset.ans); return; }
      if ((el = t.closest('[data-more]')) && chat.contains(el)) { var id = curId(); UI.moreOpen = UI.moreOpen === id ? null : id; render(); return; }
      if ((el = t.closest('[data-side]')) && chat.contains(el)) { onSide(el.dataset.side); return; }
      if ((el = t.closest('[data-act]')) && chat.contains(el)) { handleAct(el.dataset.act); return; }
      if ((el = t.closest('[data-hist]')) && chat.contains(el)) { showHistory(el.dataset.hist); return; }
    });
    var form = $('#compose-form');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var inp = $('#compose-input'); var text = (inp && inp.value || '').trim();
      if (inp) inp.value = '';
      sendText(text);
    });
  }

  function init() {
    loadSessions();
    initVoice();
    initSettings();
    bindUi();
    var active = readJSON(ACTIVE_KEY, null);
    if (active && active.answers && active.phase && active.phase !== 'idle' && active.phase !== 'done' && Object.keys(active.answers).length) {
      UI.answers = active.answers; UI.qIndex = Number(active.qIndex) || 0; UI.sidePending = active.sidePending || null;
      UI.messages = Array.isArray(active.messages) ? active.messages : []; UI.phase = active.phase;
      UI.result = E.match(UI.answers);
      render(); scrollBottom();
      V.speakPrefix = '';
      if (UI.phase === 'side') voiceSpeak('이어서 할게요. ' + SIDE_SPEECH, { noPrefix: true });
      else voiceSpeak('이어서 할게요. ' + questionSpeech(E.question(curId()), UI.qIndex), { noPrefix: true });
      updateVoiceUi();
    } else {
      greeting();
    }
    global.__AG_TALK_READY__ = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  global.AGTalk = {
    state: UI, sessions: function () { return sessions; },
    greeting: greeting, startAsk: startAsk, onAnswer: onAnswer, onSide: onSide, sendText: sendText,
    ruleAnswer: ruleAnswer, showHistory: showHistory, restart: restart, render: render,
    resultHtml: resultHtml, buildAIContext: buildAIContext, hasAIKey: hasAIKey, aiModel: aiModel,
    KEY_STORE: KEY_STORE, MODEL_STORE: MODEL_STORE, ACTIVE_KEY: ACTIVE_KEY, SESS_KEY: SESS_KEY, VOICE_KEY: VOICE_KEY,
    /* 음성 (시험·확인용) */
    voice: V, resultSpeech: resultSpeech, questionSpeech: questionSpeech, sideFromText: sideFromText, looseOptionKey: looseOptionKey, bestOptionKey: bestOptionKey,
    voiceApi: {
      startListening: startListening, stopListening: stopListening, voiceSubmit: voiceSubmit, voiceSpeak: voiceSpeak,
      stopSpeaking: stopSpeaking, armAutoListen: armAutoListen, updateVoiceUi: updateVoiceUi, clearAutoTimer: clearAutoTimer,
      sttSupported: function () { return Voice.sttSupported(); }, ttsSupported: function () { return Voice.ttsSupported(); }
    }
  };
})(window);
