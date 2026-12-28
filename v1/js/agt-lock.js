/* 알고걷자 윤남훈의 걸음 판단 100선(AGT) — 비밀번호 잠금 (2026-12-29)
 *
 *  · 개발본(work/보행분석-v1): data/ag_agt.js 가 평문(window.AG_AGT = …)이라 이 파일은 아무 일도 하지 않는다(state 'plain').
 *  · 배포본(algowalk.net/v1): data/ag_agt.js 는 암호문(window.AG_AGT_LOCK_DATA = {enc: base64})만 싣고,
 *    비밀번호를 넣으면 이 파일이 data/agt-lock.json 의 설정(해시·솔트·반복수·IV)으로 풀어 window.AG_AGT 를 채운다.
 *  · 설정과 암호문은 tools/lock_agt.py 가 개발본 평문에서 다시 만든다. 비밀번호를 바꿀 때는 그 스크립트를 다시 실행한다.
 *  · 비밀번호 자체는 어디에도 저장하지 않는다 — SHA-256 해시만 설정 파일에 둔다.
 */
(function (global) {
  'use strict';

  var CONFIG_URL = 'data/agt-lock.json';
  var REMEMBER_KEY = 'agv1.agtUnlock.v1';
  var L = { active: false, state: 'plain', config: null, error: null, ready: null };

  function hasSubtle() {
    return !!(global.crypto && global.crypto.subtle && typeof global.TextEncoder !== 'undefined' && typeof global.TextDecoder !== 'undefined');
  }
  function te(s) { return new TextEncoder().encode(s); }
  function hexOf(buf) {
    var u = new Uint8Array(buf), out = '';
    for (var i = 0; i < u.length; i++) out += ('0' + u[i].toString(16)).slice(-2);
    return out;
  }
  function b64ToBuf(b64) {
    var bin = atob(String(b64 || '').replace(/\s+/g, ''));
    var u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  function bufToB64(buf) {
    var u = new Uint8Array(buf), s = '', CH = 0x8000;
    for (var i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH));
    return btoa(s);
  }
  function sha256Hex(text) {
    return global.crypto.subtle.digest('SHA-256', te(String(text))).then(hexOf);
  }
  /** PBKDF2(HMAC-SHA-256) → AES-256 키 원본 바이트(ArrayBuffer) */
  function deriveKeyRaw(password, kdf) {
    return global.crypto.subtle.importKey('raw', te(String(password)), 'PBKDF2', false, ['deriveBits'])
      .then(function (base) {
        return global.crypto.subtle.deriveBits(
          { name: 'PBKDF2', salt: b64ToBuf(kdf.salt), iterations: Number(kdf.iterations) || 250000, hash: kdf.hash || 'SHA-256' },
          base, Number(kdf.length) || 256);
      });
  }
  function decryptWithRawKey(rawKey, cfg, cipherB64) {
    return global.crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['decrypt'])
      .then(function (key) {
        return global.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: b64ToBuf(cfg.cipher.iv) }, key, b64ToBuf(cipherB64));
      })
      .then(function (buf) { return JSON.parse(new TextDecoder('utf-8').decode(buf)); });
  }
  /** 비밀번호 + 설정 + 암호문 → 풀린 AGT 객체 (상태·전역은 건드리지 않는다 — 시험용으로도 쓴다) */
  function decryptWithPassword(password, cfg, cipherB64) {
    return deriveKeyRaw(password, cfg.kdf).then(function (raw) { return decryptWithRawKey(raw, cfg, cipherB64); });
  }

  function readRemember() {
    try {
      var o = JSON.parse(global.localStorage.getItem(REMEMBER_KEY) || 'null');
      return (o && o.v === 1 && typeof o.key === 'string' && typeof o.hash === 'string') ? o : null;
    } catch (e) { return null; }
  }
  function writeRemember(cfg, rawKey) {
    try {
      global.localStorage.setItem(REMEMBER_KEY, JSON.stringify({ v: 1, hash: cfg.hash, key: bufToB64(rawKey) }));
      return true;
    } catch (e) { return false; }
  }
  function clearRemember() {
    try { global.localStorage.removeItem(REMEMBER_KEY); } catch (e) {}
  }

  function loadConfig() {
    if (!global.fetch) return Promise.reject(new Error('no fetch'));
    return global.fetch(CONFIG_URL, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('config ' + r.status);
      return r.json();
    });
  }

  /** 잠긴 배포본에서 페이지가 열릴 때: 설정을 읽고, 이 기기에 기억된 열쇠가 있으면 조용히 풀어 둔다. */
  function bootLock() {
    L.state = 'locked';
    if (!hasSubtle()) { L.error = 'no-crypto'; return Promise.resolve(L.state); }
    return loadConfig().then(function (cfg) {
      L.config = cfg;
      var saved = readRemember();
      if (!saved || saved.hash !== cfg.hash) { clearRemember(); return L.state; }
      return decryptWithRawKey(b64ToBuf(saved.key), cfg, dataOf()).then(function (data) {
        global.AG_AGT = data; L.state = 'unlocked'; return L.state;
      }).catch(function () { clearRemember(); L.state = 'locked'; return L.state; });
    }).catch(function () { L.error = 'config'; L.state = 'locked'; return L.state; });
  }

  function dataOf() {
    var d = global.AG_AGT_LOCK_DATA;
    if (!d || typeof d.enc !== 'string') return '';
    return d.enc;
  }

  /** 비밀번호를 넣어 연다. 성공하면 window.AG_AGT 를 채우고 이 기기에 열쇠를 기억한다. */
  function tryUnlock(password) {
    var pw = String(password == null ? '' : password);
    if (!L.config) return Promise.resolve({ ok: false, reason: 'config' });
    if (!hasSubtle()) return Promise.resolve({ ok: false, reason: 'no-crypto' });
    if (!pw) return Promise.resolve({ ok: false, reason: 'empty' });
    return sha256Hex(pw).then(function (h) {
      if (h !== L.config.hash) return { ok: false, reason: 'wrong' };
      return deriveKeyRaw(pw, L.config.kdf).then(function (raw) {
        return decryptWithRawKey(raw, L.config, dataOf()).then(function (data) {
          global.AG_AGT = data; L.state = 'unlocked'; global.AGLock.state = 'unlocked';
          writeRemember(L.config, raw);
          return { ok: true };
        });
      });
    }).catch(function (e) { return { ok: false, reason: 'decrypt' }; });
  }

  /** 이 기기의 기억을 지운다(다음에 열 때 다시 비밀번호를 묻는다). */
  function relock() { clearRemember(); L.state = 'locked'; global.AGLock.state = 'locked'; }

  global.AGLock = {
    active: false, state: L.state, error: null, config: null, ready: null,
    tryUnlock: tryUnlock, relock: relock,
    /* 시험용 */
    sha256Hex: sha256Hex, deriveKeyRaw: deriveKeyRaw, decryptWithPassword: decryptWithPassword,
    decryptWithRawKey: decryptWithRawKey, bufToB64: bufToB64, b64ToBuf: b64ToBuf, REMEMBER_KEY: REMEMBER_KEY,
    _internal: L
  };

  // ── 시작: 평문이 이미 있으면(개발본) 아무 일도 하지 않는다 ──
  if (global.AG_AGT) { L.state = 'plain'; global.AGLock.state = L.state; }
  else if (global.AG_AGT_LOCK_DATA) {
    L.active = true; L.state = 'locked';
    global.AGLock.active = true; global.AGLock.state = 'locked';
    // fetch 가 비동기라도 bootLock 안의 설정 읽기는 Promise 다 — 준비되면 config/state 를 AGLock 에 옮긴다.
    L.ready = bootLock().then(function (st) {
      global.AGLock.state = st; global.AGLock.config = L.config; global.AGLock.error = L.error;
      return st;
    });
    global.AGLock.ready = L.ready;
  }
})(window);
