/* 사주 1열 — 화면 로직 (탭 4개: 내 사주팔자 · 2027 신년운세 · 오늘의 부적 · 궁합)
 * 모든 계산은 브라우저 안에서만 이뤄지고, 입력값은 서버로 전송되지 않습니다. */
(function () {
  'use strict';
  var E = window.SajuEngine, C = window.SAJU_CONTENT, CV = window.SajuCanvas;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var STORAGE_KEY = 'saju1yeol_profile_v1';
  var TABS = ['saju', 'year', 'daily', 'compat'];
  var state = { saju: null, year: null, tab: 'saju', talismanType: 'wealth', compat: null, compatRows: [] };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function pick(arr, seedStr) {
    var h = 0; seedStr = String(seedStr || '');
    for (var i = 0; i < seedStr.length; i++) h = (h * 31 + seedStr.charCodeAt(i)) >>> 0;
    return arr[h % arr.length];
  }
  function elColor(elName) { return (C.ELEMENTS[elName] && C.ELEMENTS[elName].color) || '#b3261e'; }

  // ── 토스트 ──────────────────────────────────────────────────
  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }
  function copyText(text, okMsg) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      toast(ok ? (okMsg || '링크를 복사했어요.') : '복사가 안 됐어요. 주소창의 링크를 복사해 주세요.');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg || '링크를 복사했어요.'); }, fallback);
    } else fallback();
  }

  // ── 탭 ──────────────────────────────────────────────────────
  function showTab(name, opts) {
    if (TABS.indexOf(name) < 0) name = 'saju';
    state.tab = name;
    $$('.tab-btn').forEach(function (b) {
      var on = b.getAttribute('data-tab') === name;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.classList.toggle('active', on);
    });
    TABS.forEach(function (t) {
      var p = $('#panel-' + t);
      if (p) p.hidden = (t !== name);
    });
    if ((name === 'year' || name === 'daily') && state.saju) {
      if (name === 'year') renderYear();
      if (name === 'daily') renderTodayFortune();
    }
    if (name === 'compat') renderCompatResult();
    if (!opts || !opts.noScroll) {
      var nav = $('#tabs');
      if (nav && nav.scrollIntoView) nav.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // ── 사주 입력 폼 ────────────────────────────────────────────
  function buildYearOptions() {
    var sel = $('#in-year'), html = '';
    for (var y = E.MAX_YEAR; y >= E.MIN_YEAR; y--) html += '<option value="' + y + '">' + y + '년</option>';
    sel.innerHTML = html;
    sel.value = '1990';
  }
  function refreshDayOptions() {
    var cal = ($('input[name="cal"]:checked') || {}).value || 'solar';
    var y = +$('#in-year').value, m = +$('#in-month').value;
    var leap = cal === 'lunar' && $('#in-leap').checked;
    var days;
    if (cal === 'lunar') days = E.lunarMonthDays(y, m, leap) || 30;
    else days = E.solarMonthDays(y, m);
    var sel = $('#in-day'), cur = +sel.value || 1, html = '';
    for (var d = 1; d <= days; d++) html += '<option value="' + d + '">' + d + '일</option>';
    sel.innerHTML = html;
    sel.value = String(Math.min(cur, days));
  }
  function syncCalendarUI() {
    var cal = ($('input[name="cal"]:checked') || {}).value || 'solar';
    var wrap = $('#leap-wrap');
    if (wrap) wrap.hidden = cal !== 'lunar';
    refreshDayOptions();
  }
  function fillForm(input) {
    $('#in-name').value = input.name || '';
    var calEl = $('input[name="cal"][value="' + (input.calendar === 'lunar' ? 'lunar' : 'solar') + '"]');
    if (calEl) calEl.checked = true;
    $('#in-leap').checked = !!input.leap;
    $('#in-year').value = String(input.year);
    $('#in-month').value = String(input.month);
    syncCalendarUI();
    $('#in-day').value = String(input.day);
    $('#in-hour').value = (input.hourBranch === null || input.hourBranch === undefined) ? '' : String(input.hourBranch);
    var gEl = $('input[name="gender"][value="' + (input.gender === 'female' ? 'female' : 'male') + '"]');
    if (gEl) gEl.checked = true;
  }
  function readForm() {
    var h = $('#in-hour').value;
    return {
      name: $('#in-name').value.trim(),
      calendar: ($('input[name="cal"]:checked') || {}).value || 'solar',
      year: +$('#in-year').value, month: +$('#in-month').value, day: +$('#in-day').value,
      leap: $('#in-leap').checked,
      hourBranch: h === '' ? null : +h,
      gender: ($('input[name="gender"]:checked') || {}).value || 'male'
    };
  }
  function shareParams(input) {
    var p = new URLSearchParams();
    if (input.name) p.set('n', input.name);
    p.set('c', input.calendar === 'lunar' ? 'l' : 's');
    p.set('y', input.year); p.set('m', input.month); p.set('d', input.day);
    if (input.calendar === 'lunar') p.set('leap', input.leap ? '1' : '0');
    if (input.hourBranch !== null && input.hourBranch !== undefined) p.set('h', input.hourBranch);
    p.set('g', input.gender === 'female' ? 'f' : 'm');
    return p;
  }
  function writeShareURL(input) {
    try {
      var p = shareParams(input);
      // 궁합 공유 파라미터(g=)가 있으면 함께 유지
      var cur = new URLSearchParams(location.search);
      if (cur.get('g')) p.set('g', cur.get('g'));
      history.replaceState(null, '', location.pathname + '?' + p.toString() + (location.hash || ''));
    } catch (e) {}
  }
  function saveProfile(input) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(input)); } catch (e) {}
  }
  function loadSavedProfile() {
    try { var raw = localStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function profileFromURL() {
    var p = new URLSearchParams(location.search);
    if (!p.get('y')) return null;
    var hour = p.get('h');
    return {
      name: p.get('n') || '', calendar: p.get('c') === 'l' ? 'lunar' : 'solar',
      year: +p.get('y'), month: +p.get('m'), day: +p.get('d'), leap: p.get('leap') === '1',
      hourBranch: (hour === null || hour === '') ? null : +hour,
      gender: p.get('g') === 'f' ? 'female' : 'male'
    };
  }

  function computeSaju() {
    var input = readForm();
    var errEl = $('#form-error');
    var s = E.getSaju(input);
    if (!s.valid) {
      errEl.textContent = s.error || '입력을 확인해 주세요.';
      errEl.hidden = false;
      return false;
    }
    errEl.hidden = true;
    state.saju = s;
    state.year = E.analyze2027(s);
    saveProfile(input);
    writeShareURL(input);
    renderSaju();
    renderYear();
    renderTodayFortune();
    var res = $('#saju-result');
    if (res && res.scrollIntoView) res.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
  }

  // ── 내 사주팔자 렌더 ────────────────────────────────────────
  function donutStyle(counts, total) {
    var cols = ['#2f7d4f', '#c0392b', '#c79a3a', '#8f8164', '#1f3a5f'];
    var acc = 0, stops = [];
    for (var i = 0; i < 5; i++) {
      var from = total ? acc / total * 100 : 0;
      acc += counts[i];
      var to = total ? acc / total * 100 : 0;
      stops.push(cols[i] + ' ' + from.toFixed(2) + '% ' + to.toFixed(2) + '%');
    }
    return 'conic-gradient(' + stops.join(',') + ')';
  }

  function renderSaju() {
    var s = state.saju; if (!s) return;
    var box = $('#saju-result');
    var dm = s.dayMaster;
    var dmText = C.DAY_MASTERS[s.pillars.day.stemIdx];
    var ilju = C.ILJU[s.pillars.day.ganjiHj] || ['', ''];
    var oh = s.ohaeng;
    var solar = s.solar, lunar = s.lunar;
    var dateLine = solar.year + '년 ' + solar.month + '월 ' + solar.day + '일 (양력) · 음력 ' +
      lunar.year + '년 ' + (lunar.leap ? '윤' : '') + lunar.month + '월 ' + lunar.day + '일';
    var hourLine = s.hourBranch === null ? '출생시간 모름' : (s.hourName + ' (' + s.hourRange + ')');
    var names = ['year', 'month', 'day', 'hour'];
    var labels = { year: '연주', month: '월주', day: '일주', hour: '시주' };
    var pillarsHtml = names.map(function (k) {
      var p = s.pillars[k];
      if (!p) {
        return '<div class="pillar pillar-empty"><div class="pillar-label">' + labels[k] + '</div>' +
          '<div class="pillar-unknown">모름</div><div class="pillar-el">출생시간을 알면<br>시주가 채워져요</div></div>';
      }
      return '<div class="pillar">' +
        '<div class="pillar-label">' + labels[k] + '</div>' +
        '<div class="pillar-tg">' + esc(p.tenGodStem) + '</div>' +
        '<div class="pillar-char stem" style="color:' + elColor(p.stemElName) + '">' + p.stemHj + '<span>' + p.stemKo + '</span></div>' +
        '<div class="pillar-char branch" style="color:' + elColor(p.branchElName) + '">' + p.branchHj + '<span>' + p.branchKo + '</span></div>' +
        '<div class="pillar-el">' + p.stemElName + ' · ' + p.branchElName + '</div>' +
        '<div class="pillar-tg bottom">' + esc(p.tenGodBranch) + '</div>' +
        '</div>';
    }).join('');

    var barHtml = E.ELEMENTS.map(function (el, i) {
      var cnt = oh.counts[i], pct = oh.ratio[i];
      var badge = oh.lacking.indexOf(el) >= 0 ? '<em class="tag tag-lack">부족</em>' : (oh.excess.indexOf(el) >= 0 ? '<em class="tag tag-over">과다</em>' : '');
      return '<div class="oh-row"><span class="oh-name" style="color:' + elColor(el) + '">' + el + '<small>' + C.ELEMENTS[el].hj + '</small></span>' +
        '<div class="oh-track"><div class="oh-fill" style="width:' + Math.max(4, pct) + '%;background:' + elColor(el) + '"></div></div>' +
        '<span class="oh-val">' + cnt + '개 · ' + pct + '%</span>' + badge + '</div>';
    }).join('');

    var helper = oh.helper, hEl = C.ELEMENTS[helper], hLuck = E.LUCK_BY_EL[helper];
    var tgGroups = s.tenGods.groups;
    var tgHtml = Object.keys(tgGroups).map(function (k) {
      var g = C.TEN_GOD_GROUPS[k];
      return '<div class="tg-card"><div class="tg-top"><b>' + g.name + '</b><span class="tg-n">' + tgGroups[k] + '</span></div><p>' + g.desc + '</p></div>';
    }).join('');

    var nameLine = s.name ? '<span class="who">' + esc(s.name) + ' 님</span> · ' : '';
    box.innerHTML =
      '<div class="card result-head">' +
        '<p class="result-meta">' + nameLine + esc(dateLine) + ' · ' + esc(hourLine) + ' · ' + (s.gender === 'female' ? '여성' : '남성') + '</p>' +
        '<h2 class="result-title">' + dm.hj + dm.elName + ' 일간 · ' + s.animal + '띠</h2>' +
        '<p class="result-sub">' + esc(dmText.title) + ' — ' + esc(dmText.keyword) + '</p>' +
        '<div class="head-actions">' +
          '<button type="button" class="btn btn-ghost" id="btn-copy-saju">공유 링크 복사</button>' +
          '<button type="button" class="btn btn-primary" id="btn-go-year">2027 신년운세 보기 →</button>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<h3 class="card-title">사주 명식 <small>연주 · 월주 · 일주 · 시주</small></h3>' +
        '<div class="pillars">' + pillarsHtml + '</div>' +
        '<p class="note">월주 경계: ' + esc(s.monthSeason) + ' 절입 기준 · 입력한 양력 ' + solar.year + '.' + pad2(solar.month) + '.' + pad2(solar.day) + ' (음력 ' + lunar.month + '.' + lunar.day + (lunar.leap ? ' 윤달' : '') + ')</p>' +
      '</div>' +

      '<div class="card">' +
        '<h3 class="card-title">오행 분포 <small>목 · 화 · 토 · 금 · 수</small></h3>' +
        '<div class="oh-wrap">' +
          '<div class="donut" style="background:' + donutStyle(oh.counts, oh.total) + '" role="img" aria-label="오행 분포 도넛 차트"><div class="donut-hole"><b>' + oh.total + '</b><span>글자</span></div></div>' +
          '<div class="oh-bars">' + barHtml + '</div>' +
        '</div>' +
        '<div class="diagnosis">' +
          '<div class="diag-box diag-helper" style="border-color:' + hEl.color + '">' +
            '<h4>보완이 필요한 기운 — ' + helper + '(' + hEl.hj + ')</h4>' +
            '<p>' + esc(hEl.desc) + '. ' + (oh.lacking.length ? '사주에 ' + oh.lacking.join('·') + ' 기운이 아예 없어요. ' : '가장 적은 기운이 ' + helper + '예요. ') + '생활 속에서 의식적으로 채워 보세요.</p>' +
            '<ul class="mini-list">' +
              '<li><b>색</b> ' + esc(hLuck.color) + ' <i class="swatch" style="background:' + hLuck.hex + '"></i></li>' +
              '<li><b>음식</b> ' + esc(hEl.food) + '</li>' +
              '<li><b>방위</b> ' + esc(hLuck.direction) + ' · <b>숫자</b> ' + esc(hLuck.numbers) + ' · <b>계절</b> ' + esc(hEl.season) + '</li>' +
              '<li><b>습관</b> ' + esc(E.OHAENG_HABITS[helper]) + '</li>' +
            '</ul>' +
          '</div>' +
          (oh.excess.length ? '<div class="diag-box diag-excess"><h4>넘치는 기운 — ' + oh.excess.join(' · ') + '</h4><p>' + oh.excess.join('·') + ' 기운이 강해요. 이 기운이 넘치면 ' + esc(oh.excess.map(function (e) { return C.ELEMENTS[e].weak; }).join(', ')) + '이 약해지기 쉬워요. 의식적으로 덜어 내고 균형을 맞춰 보세요.</p></div>' : '') +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<h3 class="card-title">십신 요약 <small>일간 ' + dm.hj + dm.elName + ' 기준</small></h3>' +
        '<div class="tg-grid">' + tgHtml + '</div>' +
      '</div>' +

      '<div class="card">' +
        '<h3 class="card-title">일간 풀이 — ' + dm.hj + dm.elName + ' <small>' + esc(dmText.title) + '</small></h3>' +
        '<div class="read-block"><h4>성격과 기질</h4><p>' + esc(dmText.personality) + '</p></div>' +
        '<div class="read-block"><h4>재물운</h4><p>' + esc(dmText.wealth) + '</p></div>' +
        '<div class="read-block"><h4>인간관계</h4><p>' + esc(dmText.relation) + '</p></div>' +
        '<div class="read-block ilju-block"><h4>일주 — ' + s.pillars.day.ganjiHj + ' (' + s.pillars.day.ganjiKo + ') · ' + esc(ilju[0]) + '</h4><p>' + esc(ilju[1]) + '</p></div>' +
      '</div>';

    var copyBtn = $('#btn-copy-saju');
    if (copyBtn) copyBtn.addEventListener('click', function () { copyText(location.href, '내 사주 공유 링크를 복사했어요.'); });
    var goYear = $('#btn-go-year');
    if (goYear) goYear.addEventListener('click', function () { showTab('year'); });
  }

  // ── 2027 신년운세 렌더 ──────────────────────────────────────
  function bandTier(score) { return score >= 68 ? 'high' : (score >= 54 ? 'mid' : 'low'); }
  function yearCards(a) {
    var s = state.saju;
    var seedBase = s.pillars.day.ganjiKo + s.pillars.year.ganjiKo + (s.name || '');
    var catSentence = C.CAT_2027[a.catStem];
    var relSentence = (C.REL_2027[a.relZodiac] || '') + ' ' + (a.relDay !== a.relZodiac && a.relDay !== '무난' ? '일지와도 ' + a.relDay + ' 관계로, ' + pick(['가까운 사람과의 관계에서 작은 변화가 생깁니다.', '집이나 가족 쪽에서 움직임이 있을 수 있어요.', '일상의 리듬이 조금 바뀌는 한 해입니다.'], seedBase + a.relDay) : '');
    var defs = [
      { key: 'total', title: '총운', icon: '☯' },
      { key: 'wealth', title: '재물운', icon: '🪙' },
      { key: 'career', title: '직장·사업운', icon: '💼' },
      { key: 'love', title: '연애·가정운', icon: '💗' },
      { key: 'health', title: '건강운', icon: '🌿' }
    ];
    return defs.map(function (d) {
      var sc = a.scores[d.key], band = a.grades[d.key];
      var copy = pick(C.BAND_COPY[d.key][bandTier(sc)], seedBase + d.key);
      var extra = '';
      if (d.key === 'total') extra = catSentence + ' ' + relSentence;
      else if (d.key === 'wealth') extra = '내 일간 ' + s.dayMaster.hj + s.dayMaster.elName + ' 기준으로 2027년은 「' + a.catStem + '」의 해 — ' + pick([
        '들어오는 돈의 통로를 하나로 좁히면 새는 곳이 줄어듭니다.', '수입이 늘어도 지출이 같이 늘지 않게 계좌를 나눠 두세요.', '작은 부수입도 기록하면 연말에 큰 차이가 됩니다.'], seedBase + 'wealth');
      else if (d.key === 'career') extra = '「' + a.catBranch + '」 기운이 받쳐 주는 달에 중요한 제안·면접·발표를 배치하면 유리합니다. ' + pick([
        '상반기에는 실력을 쌓고, 하반기에 움직임을 만들어 보세요.', '한 사람의 추천이 큰 기회로 이어질 수 있습니다.', '결정을 문서로 남기면 구설을 막아 줍니다.'], seedBase + 'career');
      else if (d.key === 'love') extra = (a.relZodiac === '육합' || a.relZodiac === '삼합' ? '띠 ' + a.relZodiac + '의 기운이 인연을 도와줍니다. ' : '') + pick([
        '기억에 남는 한마디보다 매일의 작은 다정함이 관계를 지킵니다.', '감정이 오르는 순간에는 하루 묵혔다가 말해 보세요.', '함께 걷는 시간이 관계의 온도를 올려 줍니다.'], seedBase + 'love');
      else if (d.key === 'health') extra = (a.samjae.yes ? '삼재의 마지막 해인 만큼 체력을 우선순위에 두세요. ' : '') + pick([
        '수면 시간을 일정하게 지키는 것만으로 올해의 컨디션이 달라집니다.', '환절기와 연말에 특히 무리하지 마세요.', '물을 자주 마시고 30분 걷기를 습관으로 만들어 보세요.'], seedBase + 'health');
      var tip = pick(C.CAT_TIP[d.key], seedBase + d.key + 'tip');
      return '<article class="score-card" data-key="' + d.key + '">' +
        '<div class="score-head"><span class="score-icon" aria-hidden="true">' + d.icon + '</span><h3>' + d.title + '</h3>' +
        '<span class="score-band band-' + band.key + '">' + band.label + '</span></div>' +
        '<div class="score-line"><b class="score-num">' + sc + '</b><span>점</span>' +
        '<div class="score-track"><div class="score-fill" style="width:' + sc + '%"></div></div></div>' +
        '<p class="score-copy">' + esc(copy) + '</p>' +
        '<p class="score-extra">' + esc(extra) + '</p>' +
        '<p class="score-tip">💡 ' + esc(tip) + '</p>' +
        '</article>';
    }).join('');
  }

  function renderYear() {
    var box = $('#year-result');
    if (!box) return;
    var s = state.saju;
    if (!s || !state.year) {
      box.innerHTML = '<div class="card empty-card"><h2>2027 정미년(丁未年) 신년운세</h2>' +
        '<p>먼저 <b>내 사주팔자</b> 탭에서 생년월일을 입력하면, 일간·오행·띠에 맞춘 2027년 총운·재물운·직장·연애·건강운과 12개월 흐름을 보여드려요.</p>' +
        '<button type="button" class="btn btn-primary" id="year-go-input">내 사주 입력하러 가기</button></div>';
      var b = $('#year-go-input'); if (b) b.addEventListener('click', function () { showTab('saju'); });
      return;
    }
    var a = state.year;
    // 월별 차트
    var monthBars = a.monthly.map(function (m) {
      var cls = m.badge === '대박 달' ? 'is-best' : (m.badge === '주의 달' ? 'is-worst' : '');
      return '<div class="mbar ' + cls + '" title="' + m.month + '월 ' + m.score + '점 (' + m.ganjiHj + ')">' +
        '<span class="mbar-score">' + m.score + '</span>' +
        '<div class="mbar-col"><div class="mbar-fill" style="height:' + Math.max(12, m.score) + '%"></div></div>' +
        '<span class="mbar-month">' + m.month + '월</span></div>';
    }).join('');
    var monthList = a.monthly.map(function (m) {
      var cls = m.badge === '대박 달' ? 'is-best' : (m.badge === '주의 달' ? 'is-worst' : '');
      return '<li class="month-item ' + cls + '"><b>' + m.month + '월</b> <span>' + m.ganjiHj + '월</span><em>' + m.score + '점</em><small>' + m.badge + '</small></li>';
    }).join('');
    var bigText = a.bigMonths.map(function (m) { return m + '월'; }).join(' · ');
    var caText = a.cautionMonths.map(function (m) { return m + '월'; }).join(' · ');
    var bigNote = a.monthly.filter(function (m) { return a.bigMonths.indexOf(m.month) >= 0; }).map(function (m) { return m.month + '월(' + m.ganjiHj + '월) — ' + m.badge + ' ' + m.score + '점'; }).join(' / ');
    var caNote = a.monthly.filter(function (m) { return a.cautionMonths.indexOf(m.month) >= 0; }).map(function (m) { return m.month + '월(' + m.ganjiHj + '월) — ' + m.badge + ' ' + m.score + '점'; }).join(' / ');

    box.innerHTML =
      '<div class="card year-head">' +
        '<p class="kicker">2027 丁未年 · 붉은 양의 해</p>' +
        '<h2 class="result-title">' + (s.name ? esc(s.name) + ' 님의 ' : '') + '2027 정미년 신년운세</h2>' +
        '<p class="result-sub">일간 ' + s.dayMaster.hj + s.dayMaster.elName + ' · ' + s.animal + '띠 · ' + a.catStem + '(천간) / ' + a.catBranch + '(지지) 기준</p>' +
        '<div class="total-score"><div class="total-ring" style="--p:' + a.scores.total + '"><b>' + a.scores.total + '</b><span>점</span></div>' +
        '<div><div class="total-grade">' + a.grades.total.label + '</div><p>12개월 평균과 띠·일지 관계, 부족 오행을 함께 계산한 종합 점수예요.</p></div></div>' +
      '</div>' +
      '<div class="score-grid">' + yearCards(a) + '</div>' +

      '<div class="card samjae-card ' + (a.samjae.yes ? 'is-yes' : 'is-no') + '">' +
        '<h3 class="card-title">2027년 삼재(三災) <small>' + s.animal + '띠 기준</small></h3>' +
        '<p class="samjae-badge">' + (a.samjae.yes ? '삼재 해당 — ' + a.samjae.stage : '삼재 아님') + '</p>' +
        '<p>' + esc(a.samjae.desc) + '</p>' +
        '<p class="samjae-advice">✔ ' + esc(a.samjae.advice) + '</p>' +
      '</div>' +

      '<div class="card luck-card">' +
        '<h3 class="card-title">2027 행운 아이템 <small>보완 오행 ' + a.luckElement + '(' + C.ELEMENTS[a.luckElement].hj + ') 기준</small></h3>' +
        '<div class="luck-grid">' +
          '<div class="luck-item"><span class="luck-k">행운 컬러</span><b><i class="swatch big" style="background:' + a.luck.hex + '"></i>' + esc(a.luck.color) + '</b></div>' +
          '<div class="luck-item"><span class="luck-k">행운 숫자</span><b>' + esc(a.luck.numbers) + '</b></div>' +
          '<div class="luck-item"><span class="luck-k">행운 방위</span><b>' + esc(a.luck.direction) + '</b></div>' +
          '<div class="luck-item"><span class="luck-k">음식</span><b>' + esc(C.ELEMENTS[a.luckElement].food) + '</b></div>' +
        '</div>' +
        '<p class="luck-point">🍀 개운 포인트 — ' + esc(a.luck.point) + '</p>' +
        '<p class="note">계산 근거: ' + esc(a.factors.join(' · ')) + ' · 띠 ' + esc(a.relZodiac) + ' · 일지 ' + esc(a.relDay) + ' · 부족 오행 ' + a.helper + (a.excess.length ? ' · 과다 오행 ' + a.excess.join('·') : '') + '</p>' +
      '</div>' +

      '<div class="card month-card">' +
        '<h3 class="card-title">2027 월별 운세 흐름 <small>1~12월</small></h3>' +
        '<p class="month-highlight"><span class="hl best">대박 달 <b>' + bigText + '</b></span><span class="hl worst">주의 달 <b>' + caText + '</b></span></p>' +
        '<div class="mchart" role="img" aria-label="2027년 월별 운세 점수 막대그래프">' + monthBars + '</div>' +
        '<p class="note">' + esc(bigNote) + ' · ' + esc(caNote) + '</p>' +
        '<ul class="month-list">' + monthList + '</ul>' +
      '</div>';
  }

  // ── 오늘의 일진 ─────────────────────────────────────────────
  function todayKST() {
    var str = E.kstDateString(new Date());
    var p = str.split('-').map(Number);
    return { y: p[0], m: p[1], d: p[2], str: str, weekday: ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()] };
  }
  function renderTodayFortune() {
    var box = $('#today-fortune'); if (!box) return;
    var t = todayKST();
    var dp = E.dayPillar(t.y, t.m, t.d);
    var dateLine = t.y + '년 ' + t.m + '월 ' + t.d + '일 (' + t.weekday + ')';
    var html = '<div class="card today-head">' +
      '<p class="kicker">오늘의 일진 · KST</p>' +
      '<h2 class="result-title">' + dateLine + ' — ' + dp.ganjiHj + '日</h2>' +
      '<p class="result-sub">천간 ' + dp.stemHj + '(' + dp.stemKo + '·' + E.ELEMENTS[dp.stemEl] + ') · 지지 ' + dp.branchHj + '(' + dp.branchKo + '·' + E.ELEMENTS[dp.branchEl] + '·' + dp.animal + ') — ' + dp.animal + '의 기운이 도는 날</p>' +
      '</div>';
    if (!state.saju) {
      html += '<div class="card empty-card"><p>내 사주를 입력하면 오늘 하루의 <b>맞춤 점수</b>와 <b>돈 붙는 시간대</b>, <b>한줄 처방</b>을 오늘 일진에 맞춰 보여드려요.</p>' +
        '<button type="button" class="btn btn-primary" id="daily-go-input">내 사주 입력하기</button></div>';
    } else {
      var f = E.dailyFortune(state.saju, t.y, t.m, t.d);
      var hours = f.moneyHours.map(function (h) {
        return '<div class="hour-card"><span class="hour-name">' + h.name + ' <small>' + h.hj + '</small></span><b>' + h.range + '</b><span class="hour-why">' + esc(h.why) + '</span></div>';
      }).join('');
      html += '<div class="card today-body">' +
        '<div class="today-score-row">' +
          '<div class="total-ring" style="--p:' + f.score + '"><b>' + f.score + '</b><span>점</span></div>' +
          '<div><div class="total-grade band-' + f.band.key + '">' + f.band.label + '</div>' +
          '<p>오늘은 <b>' + esc(f.cat) + '</b>의 날 · 일지 ' + esc(f.relDay) + ' · 띠 ' + esc(f.relZodiac) + '</p>' +
          '<p class="prescription">🪷 오늘의 한줄 처방 — ' + esc(f.prescription) + '</p></div>' +
        '</div>' +
        '<h3 class="card-title">💰 돈 붙는 추천 시간대</h3>' +
        '<div class="hour-grid">' + hours + '</div>' +
        '<p class="note">내 일간 ' + state.saju.dayMaster.hj + state.saju.dayMaster.elName + ' 기준 재성(財星) 시간대예요. 이 시간에 정산·영업·거래·면접을 잡아 보세요.</p>' +
        '</div>';
    }
    box.innerHTML = html;
    var gb = $('#daily-go-input'); if (gb) gb.addEventListener('click', function () { showTab('saju'); });
  }

  // ── 부적 ────────────────────────────────────────────────────
  function currentTalismanOpts() {
    var t = todayKST();
    return {
      type: state.talismanType,
      nickname: ($('#tal-nick') && $('#tal-nick').value) || (state.saju && state.saju.name) || '',
      year: ($('#tal-year') && $('#tal-year').value) || '2027',
      dateStr: t.str
    };
  }
  function redrawTalisman() {
    var cv = $('#talisman-canvas'); if (!cv) return;
    CV.drawTalisman(cv, currentTalismanOpts());
    var cap = $('#tal-caption');
    if (cap) {
      var ty = CV.TALISMAN_TYPES[state.talismanType] || CV.TALISMAN_TYPES.wealth;
      cap.textContent = ty.title + ' — ' + ty.subtitle + (currentTalismanOpts().nickname ? ' (' + currentTalismanOpts().nickname + ' 님)' : '');
    }
  }
  function canvasBlob(canvas) {
    return new Promise(function (resolve) { canvas.toBlob(function (b) { resolve(b); }, 'image/png'); });
  }
  function downloadCanvas(canvas, filename) {
    canvasBlob(canvas).then(function (blob) {
      if (!blob) { toast('이미지를 만들지 못했어요.'); return; }
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast(filename + ' 를 저장했어요.');
    });
  }
  function shareCanvas(canvas, filename, title, text) {
    canvasBlob(canvas).then(function (blob) {
      if (!blob) { copyText(text + ' ' + location.href, '공유 문구를 복사했어요.'); return; }
      var file = null;
      try { file = new File([blob], filename, { type: 'image/png' }); } catch (e) {}
      if (file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: title, text: text + ' ' + location.href }).then(function () { toast('공유 창을 열었어요.'); }, function () {});
      } else if (navigator.share) {
        navigator.share({ title: title, text: text + ' ' + location.href }).then(function () {}, function () { copyText(text + ' ' + location.href, '공유 문구를 복사했어요.'); });
      } else {
        copyText(text + ' ' + location.href, '공유 문구를 복사했어요.');
      }
    });
  }

  // ── 궁합 ────────────────────────────────────────────────────
  function hourOptionsHtml(selected) {
    var html = '<option value="">시간 모름</option>';
    E.HOURS.forEach(function (h, i) {
      html += '<option value="' + i + '"' + (selected === i ? ' selected' : '') + '>' + h.name + ' ' + h.range + '</option>';
    });
    return html;
  }
  function addCompatRow(data) {
    data = data || { name: '', date: '1990-01-01', calendar: 'solar', hourBranch: null };
    if (state.compatRows.length >= 5) { toast('최대 5명까지 넣을 수 있어요.'); return; }
    state.compatRows.push(data);
    renderCompatRows();
  }
  function renderCompatRows() {
    var box = $('#compat-members');
    box.innerHTML = state.compatRows.map(function (m, i) {
      return '<div class="member-row" data-idx="' + i + '">' +
        '<div class="member-head"><span class="member-no">' + (i + 1) + '</span>' +
        (state.compatRows.length > 2 ? '<button type="button" class="btn-x" data-remove="' + i + '" aria-label="' + (i + 1) + '번 참가자 삭제">✕</button>' : '') + '</div>' +
        '<div class="member-fields">' +
        '<label class="fld"><span>이름 (선택)</span><input type="text" class="m-name" maxlength="12" placeholder="이름·닉네임" value="' + esc(m.name) + '"></label>' +
        '<label class="fld"><span>생년월일</span><input type="date" class="m-date" min="1930-01-01" max="2026-12-31" value="' + esc(m.date) + '"></label>' +
        '<label class="fld"><span>달력</span><select class="m-cal"><option value="solar"' + (m.calendar !== 'lunar' ? ' selected' : '') + '>양력</option><option value="lunar"' + (m.calendar === 'lunar' ? ' selected' : '') + '>음력</option></select></label>' +
        '<label class="fld"><span>출생시간</span><select class="m-hour">' + hourOptionsHtml(m.hourBranch) + '</select></label>' +
        '</div></div>';
    }).join('');
    $$('.btn-x', box).forEach(function (b) {
      b.addEventListener('click', function () {
        syncCompatRowsFromDOM();
        state.compatRows.splice(+b.getAttribute('data-remove'), 1);
        renderCompatRows();
      });
    });
    var add = $('#compat-add');
    if (add) add.disabled = state.compatRows.length >= 5;
  }
  function syncCompatRowsFromDOM() {
    $$('#compat-members .member-row').forEach(function (row, i) {
      if (!state.compatRows[i]) return;
      state.compatRows[i].name = $('.m-name', row).value.trim();
      state.compatRows[i].date = $('.m-date', row).value;
      state.compatRows[i].calendar = $('.m-cal', row).value === 'lunar' ? 'lunar' : 'solar';
      var hv = $('.m-hour', row).value;
      state.compatRows[i].hourBranch = hv === '' ? null : +hv;
    });
  }
  function parseMember(m) {
    var p = String(m.date || '').split('-').map(Number);
    if (p.length !== 3 || !p[0]) return { valid: false, error: '생년월일을 입력해 주세요.' };
    var s = E.getSaju({ name: m.name || '', calendar: m.calendar === 'lunar' ? 'lunar' : 'solar', year: p[0], month: p[1], day: p[2], leap: false, hourBranch: m.hourBranch, gender: 'male' });
    if (!s.valid) return { valid: false, error: (m.name || '참가자') + ': ' + s.error };
    return { valid: true, name: m.name || '', saju: s };
  }
  function compatShareURL(members) {
    var g = members.map(function (m) {
      return [encodeURIComponent(m.name || ''), m.date, m.calendar === 'lunar' ? 'l' : 's', (m.hourBranch === null || m.hourBranch === undefined) ? '' : m.hourBranch].join('~');
    }).join('|');
    var p = new URLSearchParams(location.search);
    p.set('g', g);
    return location.origin + location.pathname + '?' + p.toString() + '#compat';
  }
  function computeCompat() {
    syncCompatRowsFromDOM();
    var errEl = $('#compat-error');
    var list = [];
    for (var i = 0; i < state.compatRows.length; i++) {
      var r = parseMember(state.compatRows[i]);
      if (!r.valid) { errEl.textContent = r.error; errEl.hidden = false; return false; }
      list.push({ name: r.name || ('참가자 ' + (i + 1)), saju: r.saju });
    }
    errEl.hidden = true;
    var res = E.compatibility(list);
    if (!res.valid) { errEl.textContent = res.error; errEl.hidden = false; return false; }
    state.compat = { res: res, members: list };
    renderCompatResult();
    var out = $('#compat-result'); if (out && out.scrollIntoView) out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
  }
  function renderCompatResult() {
    var box = $('#compat-result'); if (!box) return;
    if (!state.compat) { box.hidden = true; return; }
    box.hidden = false;
    var res = state.compat.res, members = state.compat.members;
    var pairsHtml = res.pairs.map(function (p) {
      return '<div class="pair-card" data-score="' + p.score + '"><div class="pair-head"><b>' + esc(p.aName) + ' × ' + esc(p.bName) + '</b>' +
        '<span class="pair-score">' + p.score + '점 · ' + esc(p.grade.label) + '</span></div>' +
        '<div class="pair-track"><div class="pair-fill" style="width:' + p.score + '%"></div></div>' +
        '<ul class="pair-notes">' + p.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul></div>';
    }).join('');
    var barHtml = E.ELEMENTS.map(function (el, i) {
      var badge = res.lacking.indexOf(el) >= 0 ? '<em class="tag tag-lack">없음</em>' : (res.excess.indexOf(el) >= 0 ? '<em class="tag tag-over">과다</em>' : '');
      return '<div class="oh-row"><span class="oh-name" style="color:' + elColor(el) + '">' + el + '<small>' + C.ELEMENTS[el].hj + '</small></span>' +
        '<div class="oh-track"><div class="oh-fill" style="width:' + Math.max(4, res.ratio[i]) + '%;background:' + elColor(el) + '"></div></div>' +
        '<span class="oh-val">' + res.counts[i] + '개 · ' + res.ratio[i] + '%</span>' + badge + '</div>';
    }).join('');
    var rolesHtml = res.roles.map(function (r) {
      return '<div class="role-card' + (r.fillsGap ? ' is-fill' : '') + '">' +
        '<div class="role-head"><b>' + esc(r.name) + '</b><span class="role-el" style="background:' + elColor(r.element) + '">' + r.element + ' 기운</span></div>' +
        '<p class="role-tag">' + esc(r.role) + ' · ' + esc(r.tag) + '</p>' +
        '<p class="role-desc">' + esc(r.desc) + '</p>' +
        '<p class="role-meta">일주 ' + r.ganji + ' · 일간 ' + esc(r.dayMaster) + '</p>' +
        '</div>';
    }).join('');
    var adviceHtml = res.advice.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('');
    box.innerHTML =
      '<div class="card compat-head">' +
        '<h2 class="result-title">' + esc(members.map(function (m) { return m.name; }).join(' · ')) + '의 케미</h2>' +
        '<div class="total-score"><div class="total-ring" style="--p:' + res.score + '"><b>' + res.score + '</b><span>점</span></div>' +
        '<div><div class="total-grade">' + esc(res.grade.label) + '</div><p>' + res.n + '명의 조합 — ' + (res.lacking.length ? '부족 오행 ' + res.lacking.join('·') + '을 함께 채워 보세요.' : '다섯 오행이 모두 있어 균형이 좋아요.') + '</p></div></div>' +
      '</div>' +
      '<div class="card"><h3 class="card-title">모임 전체 오행</h3><div class="oh-bars">' + barHtml + '</div>' +
        '<p class="luck-point">🍀 함께 채울 기운 — ' + res.helper + '(' + C.ELEMENTS[res.helper].hj + ') : ' + esc(C.ELEMENTS[res.helper].colorName) + ' · ' + esc(res.luck.direction) + ' · ' + esc(C.ELEMENTS[res.helper].food) + '</p>' +
        '<ul class="advice-list">' + adviceHtml + '</ul></div>' +
      '<div class="card"><h3 class="card-title">역할 분담</h3><div class="role-grid">' + rolesHtml + '</div></div>' +
      '<div class="card"><h3 class="card-title">한 명씩 케미 점수</h3><div class="pair-list">' + pairsHtml + '</div></div>' +
      '<div class="card compat-card-export">' +
        '<h3 class="card-title">결과 카드 저장 · 공유</h3>' +
        '<canvas id="compat-canvas" class="result-canvas" width="900" height="1200" aria-label="궁합 결과 카드"></canvas>' +
        '<div class="btn-row"><button type="button" class="btn btn-primary" id="compat-download">결과 카드 PNG 저장</button>' +
        '<button type="button" class="btn btn-ghost" id="compat-share">공유 링크 복사</button></div>' +
      '</div>';
    // 카드 캔버스
    var cv = $('#compat-canvas');
    if (cv) {
      CV.drawCompatCard(cv, {
        score: res.score, grade: res.grade,
        members: members.map(function (m) { return { name: m.name, ganji: m.saju.pillars.day.ganjiHj, top: m.saju.ohaeng.strongest[0] }; }),
        ratio: res.ratio, counts: res.counts, lacking: res.lacking, excess: res.excess, helper: res.helper,
        roles: res.roles.map(function (r) { return { name: r.name, role: r.role, element: r.element, fillsGap: r.fillsGap }; }),
        dateStr: todayKST().str
      });
    }
    var dl = $('#compat-download');
    if (dl) dl.addEventListener('click', function () { downloadCanvas($('#compat-canvas'), '궁합카드_' + members.map(function (m) { return m.name; }).join('_') + '.png'); });
    var sh = $('#compat-share');
    if (sh) sh.addEventListener('click', function () { copyText(compatShareURL(state.compatRows), '궁합 공유 링크를 복사했어요. 링크를 열면 같은 결과가 복원돼요.'); });
  }
  function loadCompatFromURL() {
    var p = new URLSearchParams(location.search);
    var g = p.get('g');
    if (!g) return false;
    var rows = g.split('|').slice(0, 5).map(function (part) {
      var f = part.split('~');
      var hv = f[3];
      return {
        name: decodeURIComponent(f[0] || ''), date: f[1] || '', calendar: f[2] === 'l' ? 'lunar' : 'solar',
        hourBranch: (hv === '' || hv === undefined) ? null : +hv
      };
    }).filter(function (r) { return /^\d{4}-\d{2}-\d{2}$/.test(r.date); });
    if (rows.length < 2) return false;
    state.compatRows = rows;
    renderCompatRows();
    computeCompat();
    return true;
  }

  // ── 초기화 ──────────────────────────────────────────────────
  function init() {
    buildYearOptions();
    var months = '';
    for (var m = 1; m <= 12; m++) months += '<option value="' + m + '">' + m + '월</option>';
    $('#in-month').innerHTML = months;
    syncCalendarUI();
    var hours = hourOptionsHtml(null).replace('<option value="">시간 모름</option>', '<option value="">모름 (시주 없이 계산)</option>');
    $('#in-hour').innerHTML = hours;

    $('#in-year').addEventListener('change', refreshDayOptions);
    $('#in-month').addEventListener('change', refreshDayOptions);
    $('#in-leap').addEventListener('change', refreshDayOptions);
    $$('input[name="cal"]').forEach(function (r) { r.addEventListener('change', syncCalendarUI); });
    $('#saju-form').addEventListener('submit', function (ev) { ev.preventDefault(); computeSaju(); });

    $$('.tab-btn').forEach(function (b) {
      b.addEventListener('click', function () { showTab(b.getAttribute('data-tab')); });
    });

    // 부적 컨트롤
    $$('.tal-type').forEach(function (b) {
      b.addEventListener('click', function () {
        state.talismanType = b.getAttribute('data-type');
        $$('.tal-type').forEach(function (x) { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        redrawTalisman();
      });
    });
    var tn = $('#tal-nick'); if (tn) tn.addEventListener('input', redrawTalisman);
    var ty = $('#tal-year'); if (ty) ty.addEventListener('change', redrawTalisman);
    var td = $('#talisman-download'); if (td) td.addEventListener('click', function () {
      var o = currentTalismanOpts();
      var tyy = CV.TALISMAN_TYPES[o.type] || CV.TALISMAN_TYPES.wealth;
      downloadCanvas($('#talisman-canvas'), '부적_' + tyy.name + '_' + o.year + (o.nickname ? '_' + o.nickname : '') + '.png');
    });
    var ts = $('#talisman-share'); if (ts) ts.addEventListener('click', function () {
      var o = currentTalismanOpts();
      var tyy = CV.TALISMAN_TYPES[o.type] || CV.TALISMAN_TYPES.wealth;
      shareCanvas($('#talisman-canvas'), '부적_' + tyy.name + '_' + o.year + '.png', '오늘의 ' + tyy.name + ' 부적',
        (o.nickname ? o.nickname + ' 님의 ' : '') + o.year + ' ' + tyy.name + ' 부적 — saju.1yeol.com');
    });

    // 궁합
    addCompatRow({ name: '', date: '1990-01-01', calendar: 'solar', hourBranch: null });
    addCompatRow({ name: '', date: '1992-06-15', calendar: 'solar', hourBranch: null });
    $('#compat-add').addEventListener('click', function () { syncCompatRowsFromDOM(); addCompatRow({ name: '', date: '1995-01-01', calendar: 'solar', hourBranch: null }); });
    $('#compat-submit').addEventListener('click', function (ev) { ev.preventDefault(); computeCompat(); });
    $('#compat-form').addEventListener('submit', function (ev) { ev.preventDefault(); computeCompat(); });

    // 초기 데이터 복원: 궁합 공유 링크 → 사주 URL → 저장된 사주
    var hasShare = loadCompatFromURL();
    var fromURL = profileFromURL();
    var saved = loadSavedProfile();
    var initInput = fromURL || saved;
    if (initInput && initInput.year >= E.MIN_YEAR && initInput.year <= E.MAX_YEAR) {
      fillForm(initInput);
      computeSaju();
    } else {
      renderYear();
      renderTodayFortune();
      var tabs = new URLSearchParams(location.search);
      showTab(hasShare || tabs.get('g') ? 'compat' : 'saju', { noScroll: true });
    }
    redrawTalisman();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { redrawTalisman(); if (state.compat) renderCompatResult(); });
    }
    if (location.hash) {
      var h = location.hash.replace('#', '');
      if (TABS.indexOf(h) >= 0) showTab(h, { noScroll: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // 테스트·디버깅용 (읽기 전용 조회)
  window.SajuApp = {
    state: state,
    showTab: showTab,
    computeSaju: computeSaju,
    computeCompat: computeCompat,
    currentTalismanOpts: currentTalismanOpts,
    redrawTalisman: redrawTalisman,
    compatShareURL: function () { return compatShareURL(state.compatRows); },
    todayKST: todayKST
  };
})();
