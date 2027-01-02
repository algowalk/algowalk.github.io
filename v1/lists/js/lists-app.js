/* 세 목록 100선 — 신체감각(GS) · 잘못된 보행 패턴(GP) · 감정(EM) · v1/lists/
 * - 데이터: data/ag_gs.js (원본 복사본) · data/ag_gp.js (원본 복사본) · data/ag_em.js (새로 만든 가안 초안)
 * - 검색·분류 필터·번역 없음. 한국어만. 문장을 눌러 고르면 이 기기(localStorage)에만 저장된다.
 * - 진단 아님. GS (임시) · GP 노션 원문/가상 초안 · EM 초안·검토 대기 표시.
 */
(function () {
  'use strict';

  var GS = window.AG_GS || null;
  var GP = window.AG_GP || null;
  var EM = window.AG_EM || null;

  var STORE_SEL = 'aglists.v1.sel';
  var STORE_TAB = 'aglists.v1.tab';
  var SIDES = (GS && GS.side_options) || ['왼쪽', '오른쪽', '양쪽'];

  /* GP 묶음 — 패턴 코드 앞글자 기준 (데이터를 고치지 않고 묶기만 한다) */
  var GP_GROUPS = [
    { prefix: 'C', name: '접지 실패형' },
    { prefix: 'L', name: '압력선 정체형' },
    { prefix: 'FF', name: '전족부·앞축 문제형' },
    { prefix: 'A', name: '발목 패턴' },
    { prefix: 'K', name: '무릎 패턴' },
    { prefix: 'H', name: '고관절 패턴' },
    { prefix: 'P', name: '골반 패턴' },
    { prefix: 'T', name: '체간-복압 패턴' },
    { prefix: 'D', name: '가상 연구용 초안' }
  ];

  var state = { tab: 'gs', sel: { gs: {}, gp: {}, em: {} } };
  var toastTimer = null;
  var root = document.getElementById('list-root');
  var tabs = Array.prototype.slice.call(document.querySelectorAll('#tabs button'));
  var pickbar = document.getElementById('pickbar');
  var toastEl = document.getElementById('toast');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
  function pad3(n) { return ('00' + n).slice(-3); }

  /* ---------- 데이터 ---------- */
  function itemsOf(tab) {
    if (tab === 'gs') return (GS && GS.questions) || [];
    if (tab === 'gp') return (GP && GP.patterns) || [];
    if (tab === 'em') return (EM && EM.questions) || [];
    return [];
  }
  function gpPrefix(p) {
    var m = String((p && p.pattern_code) || '').match(/^([A-Za-z]+)/);
    return m ? m[1].toUpperCase() : '';
  }
  function gpShort(p) {
    var n = String((p && p.name) || '');
    var c = String((p && p.pattern_code) || '');
    if (c && n.indexOf(c) === 0) return n.slice(c.length).trim();
    return n;
  }
  function gpLabel(p) {
    var c = String((p && p.pattern_code) || '');
    var s = gpShort(p);
    return c ? (c + ' ' + s) : s;
  }
  function gpGroups() {
    var items = itemsOf('gp');
    return GP_GROUPS.map(function (g, i) {
      var list = items.filter(function (p) { return gpPrefix(p) === g.prefix; });
      return {
        no: i + 1, prefix: g.prefix, name: g.name, cls: 'c' + (i + 1), list: list,
        notion: list.filter(function (p) { return p.source === 'notion'; }).length,
        draft: list.filter(function (p) { return p.source !== 'notion'; }).length
      };
    }).filter(function (g) { return g.list.length > 0; });
  }
  function groupCls(tab, item) {
    if (tab === 'gs' || tab === 'em') return 'c' + (item.category_no || 1);
    var pre = gpPrefix(item);
    for (var i = 0; i < GP_GROUPS.length; i++) if (GP_GROUPS[i].prefix === pre) return 'c' + (i + 1);
    return 'c10';
  }
  function itemText(tab, item) {
    if (tab === 'gp') return gpLabel(item);
    return item.text || '';
  }
  function idCheck(prefix, items) {
    var have = {};
    items.forEach(function (x) { have[x.id] = 1; });
    var missing = [];
    for (var i = 1; i <= 100; i++) {
      var id = prefix + '-' + pad3(i);
      if (!have[id]) missing.push(id);
    }
    return { total: items.length, missing: missing };
  }
  function checkLine(prefix, items, extra) {
    var c = idCheck(prefix, items);
    var miss = c.missing.length ? ('빈 번호 ' + c.missing.length + '개: ' + c.missing.slice(0, 8).join(', ') + (c.missing.length > 8 ? ' 외' : '')) : '빈 번호 없음';
    return '실제 데이터 <b>' + c.total + '개</b> (' + prefix + '-001~' + prefix + '-100) · ' + miss + (extra ? ' · ' + extra : '');
  }

  /* ---------- 저장(localStorage) ---------- */
  function loadSel() {
    try {
      var v = JSON.parse(localStorage.getItem(STORE_SEL) || 'null');
      if (!v || typeof v !== 'object') return;
      ['gs', 'gp', 'em'].forEach(function (k) {
        if (!v[k] || typeof v[k] !== 'object') return;
        Object.keys(v[k]).forEach(function (id) {
          if (!/^(GS|GP|EM)-\d{3}$/.test(id)) return;
          var e = v[k][id];
          var side = (e && typeof e.side === 'string' && SIDES.indexOf(e.side) >= 0) ? e.side : null;
          state.sel[k][id] = { side: side };
        });
      });
    } catch (e) { /* 저장소를 못 쓰면 이번 화면에서만 고른다 */ }
  }
  function saveSel() { try { localStorage.setItem(STORE_SEL, JSON.stringify(state.sel)); } catch (e) {} }
  function loadTab() {
    try { var t = localStorage.getItem(STORE_TAB); return (t === 'gs' || t === 'gp' || t === 'em') ? t : 'gs'; } catch (e) { return 'gs'; }
  }
  function saveTab(t) { try { localStorage.setItem(STORE_TAB, t); } catch (e) {} }

  function countOf(tab) { return Object.keys(state.sel[tab] || {}).length; }

  /* ---------- 토스트 ---------- */
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 1900);
  }

  /* ---------- 고른 항목 카드 ---------- */
  function chosenInner(tab) {
    var items = itemsOf(tab);
    var sel = state.sel[tab] || {};
    var n = countOf(tab);
    var h = '<h3>고른 항목 <b id="chosen-count">' + n + '</b>개</h3>';
    if (!n) {
      return h + '<p class="chosen-empty">아래 목록에서 문장을 누르면 여기에 모입니다. (이 기기 브라우저에만 저장 · 다시 누르면 풀림)</p>';
    }
    h += '<p class="tiny">문장을 누르면 골라지고, 다시 누르면 풀립니다. 고른 것은 이 기기 브라우저(localStorage)에만 저장되며 서버로 보내지 않습니다.</p>';
    var rows = [];
    items.forEach(function (it) {
      var s = sel[it.id];
      if (!s) return;
      var sideHtml = '';
      if (tab === 'gs' || tab === 'gp') {
        sideHtml = '<div class="side-pick" role="group" aria-label="' + esc(it.id) + ' 위치">' +
          '<span class="sp-label">' + (tab === 'gp' ? '위치(관찰 기록)' : '위치') + '</span>' +
          SIDES.map(function (sd) {
            return '<button type="button" data-side="' + esc(sd) + '" aria-pressed="' + (s.side === sd ? 'true' : 'false') + '">' + esc(sd) + '</button>';
          }).join('') + '</div>';
      }
      rows.push('<li data-id="' + esc(it.id) + '" class="' + groupCls(tab, it) + '">' +
        '<div class="ch-line"><span class="ch-code">' + esc(it.id) + '</span>' +
        '<span class="ch-text">' + esc(itemText(tab, it)) + '</span>' +
        '<button type="button" class="ch-x" data-remove="' + esc(it.id) + '" aria-label="' + esc(it.id) + ' 빼기">✕</button></div>' +
        sideHtml + '</li>');
    });
    h += '<ol class="chosen-list">' + rows.join('') + '</ol>' +
      '<div class="row"><button type="button" class="btn small primary" id="chosen-copy">고른 문장 복사</button>' +
      '<button type="button" class="btn small danger" id="chosen-clear">모두 지우기</button></div>';
    return h;
  }

  function refreshChosen(tab) {
    var card = document.getElementById('chosen-card');
    if (card) card.innerHTML = chosenInner(tab);
    updateBar();
  }

  function updateBar() {
    var tab = state.tab;
    var n = countOf(tab);
    if (pickbar) {
      pickbar.hidden = (n === 0);
      var b = document.getElementById('pb-count');
      if (b) b.innerHTML = '고른 항목 <b>' + n + '</b>개';
    }
  }

  /* ---------- 고르기 ---------- */
  function setPressed(id, on) {
    var btn = root.querySelector('.item[data-id="' + id + '"]');
    if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  function toggle(tab, id) {
    var sel = state.sel[tab];
    if (sel[id]) { delete sel[id]; setPressed(id, false); }
    else { sel[id] = { side: null }; setPressed(id, true); }
    saveSel(); refreshChosen(tab);
    toast(id + (sel[id] ? ' 골랐어요' : ' 뺐어요') + ' · 고른 항목 ' + countOf(tab) + '개');
  }
  function removeSel(tab, id) {
    if (!state.sel[tab][id]) return;
    delete state.sel[tab][id]; setPressed(id, false); saveSel(); refreshChosen(tab);
    toast(id + ' 뺐어요 · 고른 항목 ' + countOf(tab) + '개');
  }
  function setSide(tab, id, side) {
    var s = state.sel[tab][id];
    if (!s) return;
    s.side = (s.side === side) ? null : side;   /* 같은 것을 다시 누르면 위치 해제 */
    saveSel(); refreshChosen(tab);
  }
  function clearSel(tab) {
    var n = countOf(tab);
    if (!n) return;
    if (!window.confirm('고른 항목 ' + n + '개를 모두 지울까요?')) return;
    itemsOf(tab).forEach(function (it) { if (state.sel[tab][it.id]) setPressed(it.id, false); });
    state.sel[tab] = {}; saveSel(); refreshChosen(tab);
    toast('고른 항목을 모두 지웠습니다');
  }

  /* ---------- 복사 ---------- */
  function copyText(tab) {
    var items = itemsOf(tab);
    var sel = state.sel[tab] || {};
    var head = tab === 'gs' ? '[신체감각 100선 GS · 임시]' : (tab === 'gp' ? '[잘못된 보행 패턴 100선 GP]' : '[감정 100선 EM · 초안·검토 대기]');
    var lines = [];
    items.forEach(function (it) {
      var s = sel[it.id]; if (!s) return;
      lines.push(it.id + ' · ' + itemText(tab, it) + (s.side ? ' (' + s.side + ')' : ''));
    });
    if (!lines.length) return '';
    return head + ' 고른 항목 ' + lines.length + '개\n' + lines.join('\n');
  }
  function legacyCopy(txt) {
    try {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
    } catch (e) {}
  }
  function doCopy(tab) {
    var txt = copyText(tab);
    if (!txt) { toast('고른 항목이 없습니다'); return; }
    var n = countOf(tab);
    var done = function () { toast('고른 문장 ' + n + '개를 복사했습니다'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, function () { legacyCopy(txt); done(); });
    } else { legacyCopy(txt); done(); }
  }
  function scrollToChosen() {
    var card = document.getElementById('chosen-card');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- 목록 3장 ---------- */
  function principlesHtml(principles, title) {
    if (!principles || !principles.length) return '';
    return '<details class="block"><summary>' + esc(title) + '</summary><ol>' + principles.map(function (p) {
      return '<li><b>' + esc(p.name) + '</b>' + (p.text ? ' — ' + esc(p.text) : '') + '</li>';
    }).join('') + '</ol></details>';
  }
  function indexHtml(prefix, cats) {
    return '<details class="block"><summary>분류 차례 (' + cats.length + '개) — 눌러서 건너뛰기</summary><ul class="cat-index">' + cats.map(function (c) {
      return '<li><a href="#' + esc(prefix) + '-' + esc(String(c.key)) + '"><span class="n">' + esc(String(c.no)) + '</span>' + esc(c.label) + ' (' + c.count + ')</a></li>';
    }).join('') + '</ul></details>';
  }
  function chosenCardHtml(tab) {
    return '<div class="card chosen" id="chosen-card">' + chosenInner(tab) + '</div>';
  }

  function buildGs() {
    if (!GS) return '<div class="card"><h2>신체감각 100선</h2><p>데이터 파일(data/ag_gs.js)을 읽지 못했습니다.</p></div>';
    var items = itemsOf('gs');
    var cats = (GS.categories || GS.zones || []);
    var h = '<div class="card intro">' +
      '<h2>① 신체감각 100선 <span class="chip draft">(임시)</span></h2>' +
      '<p class="lead">느낌의 언어 · ' + cats.length + '개 분류 × 10문항 = ' + items.length + '문항</p>' +
      (GS.core_sentence ? '<p class="three-langs">' + esc(GS.core_sentence) + '</p>' : '') +
      '<p class="tiny">데이터 확인: ' + checkLine('GS', items, cats.length + '개 분류 · 전 문항 (임시)') + '</p>' +
      '<details class="block"><summary>원문 고지·기준 보기</summary>' +
      '<p class="notice-text">' + esc(GS.notice || '') + '</p>' +
      (GS.provisional_note ? '<p class="tiny">' + esc(GS.provisional_note) + '</p>' : '') +
      '<p class="tiny">기준: ' + esc(GS.framework_ref || '') + ' · 좌우는 문항이 아니라 위치 속성(side: ' + esc(SIDES.join('/')) + ')으로 기록합니다.</p>' +
      '</details>' +
      principlesHtml(GS.principles, '핵심 원칙 5가지') +
      indexHtml('gs', cats.map(function (c) { return { no: c.no || c.zone, key: 'cat-' + (c.no || c.zone), label: c.name || '', count: items.filter(function (q) { return q.category_no === (c.no || c.zone); }).length }; })) +
      '</div>' +
      chosenCardHtml('gs');

    cats.forEach(function (c) {
      var no = c.no || c.zone;
      var list = items.filter(function (q) { return q.category_no === no; });
      if (!list.length) return;
      var isSafety = (GS.safety_categories || []).indexOf(no) >= 0;
      h += '<section class="group" id="gs-cat-' + no + '">' +
        '<h3 class="group-head c' + no + '"><span class="cat-badge">' + no + '</span>' + esc(c.name || '') +
        ' <span class="cnt">' + list.length + '문항</span> <span class="range">' + esc(list[0].id) + '~' + esc(list[list.length - 1].id) + '</span> <span class="chip draft">(임시)</span></h3>' +
        (isSafety ? '<p class="safety">' + esc(GS.safety_notice || '통증·저림·감각 저하가 계속되거나 심해지면 진료·전문의 상담을 권해 드립니다.') + '</p>' : '') +
        '<ul class="items">' + list.map(function (q) {
          var on = !!state.sel.gs[q.id];
          return '<li><button type="button" class="item c' + no + '" data-id="' + esc(q.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
            '<span class="code">' + esc(q.id) + '</span>' +
            '<span class="body"><span class="text">' + esc(q.text) + '</span>' +
            '<span class="tags"><span class="tag t-draft">(임시)</span><span class="tag t-picked">✓ 골랐어요</span></span></span></button></li>';
        }).join('') + '</ul></section>';
    });
    return h;
  }

  function buildGp() {
    if (!GP) return '<div class="card"><h2>잘못된 보행 패턴 100선</h2><p>데이터 파일(data/ag_gp.js)을 읽지 못했습니다.</p></div>';
    var items = itemsOf('gp');
    var groups = gpGroups();
    var notion = items.filter(function (p) { return p.source === 'notion'; }).length;
    var draft = items.length - notion;
    var h = '<div class="card intro">' +
      '<h2>② 잘못된 보행 패턴 100선</h2>' +
      '<p class="lead">관찰의 언어 · ' + groups.length + '개 묶음(패턴 코드 기준) = ' + items.length + '개</p>' +
      '<p class="tiny">데이터 확인: ' + checkLine('GP', items, '노션 원문 ' + notion + ' · 가상 초안 ' + draft) + '</p>' +
      '<details class="block"><summary>원문 고지 보기</summary><p class="notice-text">' + esc(GP.notice || '') + '</p></details>' +
      indexHtml('gp', groups.map(function (g) { return { no: g.prefix, key: 'grp-' + g.prefix.toLowerCase(), label: g.name, count: g.list.length }; })) +
      '</div>' +
      chosenCardHtml('gp');

    groups.forEach(function (g) {
      var mixed = g.notion + ' · ' + g.draft;
      h += '<section class="group" id="gp-grp-' + esc(g.prefix.toLowerCase()) + '">' +
        '<h3 class="group-head ' + g.cls + '"><span class="cat-badge">' + esc(g.prefix) + '</span>' + esc(g.name) +
        ' <span class="cnt">' + g.list.length + '개</span> <span class="range">' + esc(g.list[0].id) + '~' + esc(g.list[g.list.length - 1].id) + '</span>' +
        (g.draft && !g.notion ? '<span class="chip draft">가상 초안</span>' : (g.draft ? '<span class="chip draft">노션 ' + g.notion + ' · 초안 ' + g.draft + '</span>' : '<span class="chip ok">노션 원문</span>')) +
        '</h3>' +
        '<ul class="items">' + g.list.map(function (p) {
          var on = !!state.sel.gp[p.id];
          var isDraft = p.source !== 'notion';
          return '<li><button type="button" class="item ' + g.cls + '" data-id="' + esc(p.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
            '<span class="code">' + esc(p.id) + '</span>' +
            '<span class="body"><span class="text"><b>' + esc(gpLabel(p)) + '</b></span>' +
            (p.definition ? '<span class="def">' + esc(p.definition) + '</span>' : '') +
            '<span class="tags"><span class="tag ' + (isDraft ? 't-draft' : 't-ok') + '">' + (isDraft ? '가상 초안' : '노션 원문') + '</span>' +
            (p.problem_area ? '<span class="tag">' + esc(p.problem_area) + '</span>' : '') +
            '<span class="tag t-picked">✓ 골랐어요</span></span></span></button></li>';
        }).join('') + '</ul></section>';
    });
    h += '<p class="tiny">※ 「잘못된 보행 패턴」은 영상을 보는 사람(관찰자)이 보는 기록입니다. 이 페이지에서는 목록을 열어 보고 고르는 용도로만 씁니다.</p>';
    return h;
  }

  function buildEm() {
    if (!EM) return '<div class="card"><h2>감정 100선</h2><p>데이터 파일(data/ag_em.js)을 읽지 못했습니다.</p></div>';
    var items = itemsOf('em');
    var cats = EM.categories || [];
    var h = '<div class="card intro">' +
      '<h2>③ 감정 100선 <span class="chip review">초안·검토 대기</span></h2>' +
      '<p class="lead">마음의 느낌 · ' + cats.length + '개 분류 × 10문항 = ' + items.length + '문항</p>' +
      (EM.core_note ? '<p class="axis-note">' + esc(EM.core_note) + '</p>' : '') +
      '<p class="tiny">데이터 확인: ' + checkLine('EM', items, '초안 ' + items.length + ' · 검토 대기 ' + items.length) + '</p>' +
      '<details class="block"><summary>원문 고지·출처 보기</summary>' +
      '<p class="notice-text">' + esc(EM.notice || '') + '</p>' +
      (EM.provisional_note ? '<p class="tiny">' + esc(EM.provisional_note) + '</p>' : '') +
      '<p class="tiny">출처: ' + esc(EM.origin || '') + '</p>' +
      '</details>' +
      principlesHtml(EM.principles, '원칙 6가지') +
      (EM.memos && EM.memos.length ? '<details class="block"><summary>메모 (' + EM.memos.length + '개) — 해석·가설·걷기와의 연결은 문장에 넣지 않고 여기에만 둡니다</summary>' + EM.memos.map(function (m) {
        return '<div class="memo"><b>' + esc(m.title) + '</b>' + String(m.text || '').split('\n').map(function (ln) { return '<p>' + esc(ln) + '</p>'; }).join('') + '</div>';
      }).join('') + '</details>' : '') +
      indexHtml('em', cats.map(function (c) { return { no: c.no, key: 'cat-' + c.no, label: c.name, count: items.filter(function (q) { return q.category_no === c.no; }).length }; })) +
      '</div>' +
      chosenCardHtml('em');

    cats.forEach(function (c) {
      var list = items.filter(function (q) { return q.category_no === c.no; });
      if (!list.length) return;
      h += '<section class="group" id="em-cat-' + c.no + '">' +
        '<h3 class="group-head c' + c.no + '"><span class="cat-badge">' + c.no + '</span>' + esc(c.name) +
        ' <span class="cnt">' + list.length + '문항</span> <span class="range">' + esc(list[0].id) + '~' + esc(list[list.length - 1].id) + '</span> <span class="chip review">초안·검토 대기</span></h3>' +
        '<ul class="items">' + list.map(function (q) {
          var on = !!state.sel.em[q.id];
          return '<li><button type="button" class="item c' + c.no + '" data-id="' + esc(q.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
            '<span class="code">' + esc(q.id) + '</span>' +
            '<span class="body"><span class="text">' + esc(q.text) + '</span>' +
            '<span class="tags"><span class="tag t-review">초안·검토 대기</span><span class="tag t-picked">✓ 골랐어요</span></span></span></button></li>';
        }).join('') + '</ul></section>';
    });
    return h;
  }

  /* ---------- 붙이기 · 이벤트 ---------- */
  function bind(tab) {
    var wrap = document.getElementById('list-' + tab);
    if (!wrap) return;
    wrap.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      if (b.classList.contains('item')) { toggle(tab, b.getAttribute('data-id')); return; }
      if (b.hasAttribute('data-remove')) { removeSel(tab, b.getAttribute('data-remove')); return; }
      if (b.hasAttribute('data-side')) {
        var li = b.closest('li');
        if (li) setSide(tab, li.getAttribute('data-id'), b.getAttribute('data-side'));
        return;
      }
      if (b.id === 'chosen-clear') { clearSel(tab); return; }
      if (b.id === 'chosen-copy') { doCopy(tab); return; }
    });
  }

  function mount(tab, keepScroll) {
    state.tab = tab;
    if (toastEl) toastEl.hidden = true;
    tabs.forEach(function (b) {
      var on = b.getAttribute('data-list') === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var html = tab === 'gs' ? buildGs() : (tab === 'gp' ? buildGp() : buildEm());
    root.innerHTML = '<section class="list theme-' + tab + '" id="list-' + tab + '">' + html + '</section>';
    bind(tab);
    updateBar();
    saveTab(tab);
    if (!keepScroll) {
      try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }
      catch (e) { try { window.scrollTo(0, 0); } catch (e2) {} }
    }
  }

  tabs.forEach(function (b) {
    b.addEventListener('click', function () {
      var t = b.getAttribute('data-list');
      if (t && t !== state.tab) mount(t);
    });
  });

  if (pickbar) {
    var pv = document.getElementById('pb-view');
    var pc = document.getElementById('pb-copy');
    if (pv) pv.addEventListener('click', scrollToChosen);
    if (pc) pc.addEventListener('click', function () { doCopy(state.tab); });
  }

  loadSel();
  mount(loadTab(), true);

  /* 확인용 꼬리표(검증 스크립트가 읽는다) */
  window.__AGLISTS__ = {
    state: state,
    counts: function () {
      return {
        gs: { total: itemsOf('gs').length, missing: idCheck('GS', itemsOf('gs')).missing },
        gp: { total: itemsOf('gp').length, missing: idCheck('GP', itemsOf('gp')).missing },
        em: { total: itemsOf('em').length, missing: idCheck('EM', itemsOf('em')).missing }
      };
    },
    mount: mount
  };
})();
