/* insole-lock.js — 알고걷자 인솔 개발실 전체 비밀번호 잠금 (2026-12-31)
 *
 * v1 의 AGT 잠금(v1/js/agt-lock.js + v1/data/agt-lock.json)과 같은 방식입니다.
 *   비밀번호 SHA-256 해시 비교 → PBKDF2(HMAC-SHA-256, 250,000회) → AES-256-GCM 복호화.
 * 배포본(insole/index.html)은 잠금 화면만 두고, 개발실 본문 전체는 data/lab.enc.js 에 암호문(base64)으로만 있어요.
 * 비밀번호 자체는 어디에도 저장하지 않습니다 — 설정(data/lab-lock.json)에 SHA-256 해시만 둡니다.
 * 설정과 암호문은 개발본(work/인솔개발실)에서 work/보행분석-v1/tools/lock_insole.py 가 만듭니다.
 */
(function (global) {
  'use strict';

  var CONFIG_URL = 'data/lab-lock.json';
  var REMEMBER_KEY = 'aginsole.unlock.v1';
  var L = { active: false, state: 'plain', config: null, error: null };

  function $(id) { return document.getElementById(id); }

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
  /** 비밀번호 + 설정 + 암호문 → 풀린 개발실 데이터 (시험용으로도 쓴다) */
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
  function dataOf() {
    var d = global.AG_INSULE_LOCK_DATA;
    if (!d || typeof d.enc !== 'string') return '';
    return d.enc;
  }

  function setMsg(text, ok) {
    var m = $('lockMsg');
    if (!m) return;
    m.textContent = text || '';
    m.className = 'lock-msg' + (ok ? ' ok' : '');
  }

  function showLock() {
    var ls = $('lockScreen'), ft = $('lockFooter'), root = $('labRoot');
    if (ls) ls.hidden = false;
    if (ft) ft.hidden = false;
    if (root) { root.hidden = true; root.innerHTML = ''; }
  }

  /** 풀린 데이터(JSON: {html, title})를 화면에 그린다 */
  function render(data) {
    var root = $('labRoot');
    if (!root) return;
    var html = (data && typeof data.html === 'string') ? data.html : '';
    root.innerHTML = html;
    root.hidden = false;
    if ($('lockScreen')) $('lockScreen').hidden = true;
    if ($('lockFooter')) $('lockFooter').hidden = true;
    if (data && data.title) document.title = data.title;
    var again = $('lockAgain');
    if (again) again.addEventListener('click', function () { relock(); });
    setMsg('', false);
    L.state = 'unlocked';
    global.AGInsoleLock.state = 'unlocked';
    global.AG_INSULE_LAB = data;
  }

  function tryUnlock(password, remember) {
    var pw = String(password == null ? '' : password);
    if (!L.config) return Promise.resolve({ ok: false, reason: 'config' });
    if (!hasSubtle()) return Promise.resolve({ ok: false, reason: 'no-crypto' });
    if (!pw) return Promise.resolve({ ok: false, reason: 'empty' });
    return sha256Hex(pw).then(function (h) {
      if (h !== L.config.hash) return { ok: false, reason: 'wrong' };
      return deriveKeyRaw(pw, L.config.kdf).then(function (raw) {
        return decryptWithRawKey(raw, L.config, dataOf()).then(function (data) {
          if (remember === false) clearRemember(); else writeRemember(L.config, raw);
          render(data);
          return { ok: true };
        });
      });
    }).catch(function () { return { ok: false, reason: 'decrypt' }; });
  }

  /** 이 기기의 기억을 지우고 다시 잠근다 */
  function relock() {
    clearRemember();
    L.state = 'locked';
    global.AGInsoleLock.state = 'locked';
    if (global.AG_INSULE_LAB) { try { delete global.AG_INSULE_LAB; } catch (e) { global.AG_INSULE_LAB = null; } }
    showLock();
    if ($('lockPw')) $('lockPw').value = '';
    setMsg('', false);
  }

  function submit() {
    var pwEl = $('lockPw'), btn = $('lockBtn'), rem = $('lockRemember');
    if (!pwEl) return;
    if (!pwEl.value) { setMsg('비밀번호를 넣어 주세요.', false); pwEl.focus(); return; }
    if (btn) btn.disabled = true;
    setMsg('여는 중…', false);
    tryUnlock(pwEl.value, !!(rem && rem.checked)).then(function (r) {
      if (btn) btn.disabled = false;
      if (r.ok) { pwEl.value = ''; return; }
      if (r.reason === 'wrong') setMsg('비밀번호가 맞지 않아요. 다시 넣어 주세요.', false);
      else if (r.reason === 'empty') setMsg('비밀번호를 넣어 주세요.', false);
      else if (r.reason === 'no-crypto') setMsg('이 브라우저에서는 열 수 없어요.', false);
      else if (r.reason === 'config') setMsg('잠금 설정을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.', false);
      else setMsg('열지 못했어요. 다시 시도해 주세요.', false);
      pwEl.select();
    });
  }

  global.AGInsoleLock = {
    state: 'plain', error: null, config: null,
    tryUnlock: tryUnlock, relock: relock,
    /* 시험용 */
    sha256Hex: sha256Hex, deriveKeyRaw: deriveKeyRaw, decryptWithPassword: decryptWithPassword,
    decryptWithRawKey: decryptWithRawKey, bufToB64: bufToB64, b64ToBuf: b64ToBuf, REMEMBER_KEY: REMEMBER_KEY
  };

  function init() {
    var btn = $('lockBtn'), pw = $('lockPw');
    if (btn) btn.addEventListener('click', submit);
    if (pw) pw.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });

    if (global.AG_INSULE_LAB) {           // 개발본(평문) — 잠금 없이 바로 그린다
      render(global.AG_INSULE_LAB);
      L.state = 'plain'; global.AGInsoleLock.state = 'plain';
      return;
    }
    if (!global.AG_INSULE_LOCK_DATA) { showLock(); setMsg('잠금 데이터를 찾지 못했어요.', false); return; }

    L.active = true; L.state = 'locked';
    global.AGInsoleLock.state = 'locked';
    showLock();
    if (!hasSubtle()) { L.error = 'no-crypto'; global.AGInsoleLock.error = L.error; setMsg('이 브라우저에서는 열 수 없어요.', false); return; }
    global.AGInsoleLock.ready = loadConfig().then(function (cfg) {
      L.config = cfg; global.AGInsoleLock.config = cfg;
      var saved = readRemember();
      if (!saved || saved.hash !== cfg.hash) { if (saved) clearRemember(); return 'locked'; }
      return decryptWithRawKey(b64ToBuf(saved.key), cfg, dataOf()).then(function (data) {
        render(data); return 'unlocked';
      }).catch(function () { clearRemember(); return 'locked'; });
    }).catch(function () { L.error = 'config'; global.AGInsoleLock.error = 'config'; setMsg('잠금 설정을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.', false); return 'locked'; });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
