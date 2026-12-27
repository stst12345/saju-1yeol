/* 사주 1열 — 만세력·운세 계산 엔진 (서버 없이 브라우저에서만 계산)
 *
 * 구성
 *  - 음력↔양력: KARI 음양력 비트필드(1928~2027, saju-data.js)
 *  - 24절기(절입 시각, KST): ephem으로 계산한 태양 황경 표(1929~2027, saju-data.js)
 *  - 사주 4주: 입춘 기준 연주, 12절(절입) 기준 월주, 자정 기준 일주, 시진 기준 시주
 *
 * 알려진 한계(하단 안내에도 표기)
 *  - 절입 시각은 분 단위(±1분) 근사값이라 절입 경계 몇 분 안에 태어난 경우 월주가 달라질 수 있음.
 *  - 출생시간을 '모름'으로 두면 시주를 계산하지 않고 연·월·일 3주(6자)로 본다.
 *  - 자시(23:00~00:59)는 날짜 그대로의 일주를 쓰는 조자시 기준(자정 경계).
 */
(function (global) {
  'use strict';

  var DATA = global.SAJU_DATA;
  if (!DATA) throw new Error('saju-data.js를 먼저 불러오세요.');

  // ── 기본 상수 ────────────────────────────────────────────────
  var STEMS = [
    { hj: '甲', ko: '갑', el: 0 }, { hj: '乙', ko: '을', el: 0 },
    { hj: '丙', ko: '병', el: 1 }, { hj: '丁', ko: '정', el: 1 },
    { hj: '戊', ko: '무', el: 2 }, { hj: '己', ko: '기', el: 2 },
    { hj: '庚', ko: '경', el: 3 }, { hj: '辛', ko: '신', el: 3 },
    { hj: '壬', ko: '임', el: 4 }, { hj: '癸', ko: '계', el: 4 }
  ];
  var BRANCHES = [
    { hj: '子', ko: '자', el: 4, animal: '쥐' }, { hj: '丑', ko: '축', el: 2, animal: '소' },
    { hj: '寅', ko: '인', el: 0, animal: '호랑이' }, { hj: '卯', ko: '묘', el: 0, animal: '토끼' },
    { hj: '辰', ko: '진', el: 2, animal: '용' }, { hj: '巳', ko: '사', el: 1, animal: '뱀' },
    { hj: '午', ko: '오', el: 1, animal: '말' }, { hj: '未', ko: '미', el: 2, animal: '양' },
    { hj: '申', ko: '신', el: 3, animal: '원숭이' }, { hj: '酉', ko: '유', el: 3, animal: '닭' },
    { hj: '戌', ko: '술', el: 2, animal: '개' }, { hj: '亥', ko: '해', el: 4, animal: '돼지' }
  ];
  var ELEMENTS = ['목', '화', '토', '금', '수'];
  var ELEMENT_HJ = ['木', '火', '土', '金', '水'];
  var ELEMENT_HANJA = ['木', '火', '土', '金', '水'];
  var PRODUCES = [1, 2, 3, 4, 0];   // 목→화→토→금→수→목
  var CONTROLS = [2, 3, 4, 0, 1];   // 목→토→수→화→금→목
  var STEM_EL = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4];
  var BRANCH_EL = [4, 2, 0, 0, 2, 1, 1, 2, 3, 3, 2, 4];

  var HOURS = [
    { name: '자시', hj: '子時', range: '23:00–00:59' }, { name: '축시', hj: '丑時', range: '01:00–02:59' },
    { name: '인시', hj: '寅時', range: '03:00–04:59' }, { name: '묘시', hj: '卯時', range: '05:00–06:59' },
    { name: '진시', hj: '辰時', range: '07:00–08:59' }, { name: '사시', hj: '巳時', range: '09:00–10:59' },
    { name: '오시', hj: '午時', range: '11:00–12:59' }, { name: '미시', hj: '未時', range: '13:00–14:59' },
    { name: '신시', hj: '申時', range: '15:00–16:59' }, { name: '유시', hj: '酉時', range: '17:00–18:59' },
    { name: '술시', hj: '戌時', range: '19:00–20:59' }, { name: '해시', hj: '亥時', range: '21:00–22:59' }
  ];

  var TERM_NAMES = ['소한', '대한', '입춘', '우수', '경칩', '춘분', '청명', '곡우', '입하', '소만', '망종', '하지',
    '소서', '대서', '입추', '처서', '백로', '추분', '한로', '상강', '입동', '소설', '대설', '동지'];

  var MIN_YEAR = 1930, MAX_YEAR = 2026;

  // ── 음력/양력 변환 (KARI 비트필드) ─────────────────────────
  var LUNAR_BASE = DATA.lunarBase;
  var YEAR_COUNT = DATA.lunar.length;
  // 기준 연도 1928년: 음력 1928-01-01 = 양력 1928-01-23 → 두 타임라인을 맞추는 보정값(23-1=22)
  var SOLAR_LUNAR_DAY_DIFF = 22;
  var lunarYearPrefix = [0];   // lunarYearPrefix[i] = base~base+i-1 년 일수 합
  var solarYearPrefix = [0];
  var lunarMonthPrefix = {};

  function ldata(y) {
    var i = y - LUNAR_BASE;
    if (i < 0 || i >= YEAR_COUNT) return null;
    return DATA.lunar[i];
  }
  function lunarLeapMonth(y) { var d = ldata(y); return d === null ? 0 : (d >> 12) & 0xF; }
  function lunarYearDays(y) { var d = ldata(y); return d === null ? 0 : (d >> 17) & 0x1FF; }
  function lunarMonthDays(y, m, isLeap) {
    var d = ldata(y);
    if (d === null) return 0;
    if (isLeap && ((d >> 12) & 0xF) === m) return ((d >> 16) & 1) ? 30 : 29;
    return ((d >> (12 - m)) & 1) ? 30 : 29;
  }
  function solarLeapYear(y) { var d = ldata(y); return d === null ? 0 : (d >> 30) & 1; }
  function solarMonthDays(y, m) {
    if (m === 2) return solarLeapYear(y) ? 29 : 28;
    return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  }
  (function buildPrefix() {
    for (var i = 0; i < YEAR_COUNT; i++) {
      var y = LUNAR_BASE + i;
      lunarYearPrefix.push(lunarYearPrefix[i] + lunarYearDays(y));
      solarYearPrefix.push(solarYearPrefix[i] + (solarLeapYear(y) ? 366 : 365));
    }
  })();

  // y년까지(BASE~y 포함)의 누적 일수
  function lunarDaysBeforeYear(y) { return lunarYearPrefix[y - LUNAR_BASE + 1]; }
  function solarDaysBeforeYear(y) { return solarYearPrefix[y - LUNAR_BASE + 1]; }
  function lunarDaysBeforeMonth(y, month, isLeap) {
    var key = y + '-' + month + '-' + (isLeap ? 1 : 0);
    if (lunarMonthPrefix[key] !== undefined) return lunarMonthPrefix[key];
    var days = 0;
    if (month > 0) {
      for (var m = 1; m <= month; m++) days += lunarMonthDays(y, m, false);
      if (isLeap) {
        var lm = lunarLeapMonth(y);
        if (lm > 0 && lm < month + 1) days += lunarMonthDays(y, lm, true);
      }
    }
    lunarMonthPrefix[key] = days;
    return days;
  }
  function solarDaysBeforeMonth(y, month) {
    var days = 0;
    for (var m = 1; m <= month; m++) days += solarMonthDays(y, m);
    return days;
  }
  function lunarAbsDays(y, m, d, isLeap) {
    var days = lunarDaysBeforeYear(y - 1) + lunarDaysBeforeMonth(y, m - 1, true) + d;
    if (isLeap && lunarLeapMonth(y) === m) days += lunarMonthDays(y, m, false);
    return days;
  }
  function solarAbsDays(y, m, d) {
    return solarDaysBeforeYear(y - 1) + solarDaysBeforeMonth(y, m - 1) + d - SOLAR_LUNAR_DAY_DIFF;
  }
  function lunarToSolar(ly, lm, ld, isLeap) {
    if (!ldata(ly) || lm < 1 || lm > 12 || ld < 1) return null;
    isLeap = !!isLeap && lunarLeapMonth(ly) === lm;
    if (ld > lunarMonthDays(ly, lm, isLeap)) return null;
    var abs = lunarAbsDays(ly, lm, ld, isLeap);
    var sy = abs < solarAbsDays(ly + 1, 1, 1) ? ly : ly + 1;
    if (!ldata(sy)) sy = ly; // 마지막 해(2027) 12월이 2028년으로 넘어가는 경우
    for (var m = 12; m >= 1; m--) {
      var b = solarAbsDays(sy, m, 1);
      if (abs >= b) return { year: sy, month: m, day: abs - b + 1 };
    }
    return null;
  }

  function solarToLunar(sy, sm, sd) {
    if (!ldata(sy) || sm < 1 || sm > 12 || sd < 1 || sd > solarMonthDays(sy, sm)) return null;
    var abs = solarAbsDays(sy, sm, sd);
    var ly = abs >= lunarAbsDays(sy, 1, 1, false) ? sy : sy - 1;
    if (!ldata(ly)) return null;
    for (var m = 12; m >= 1; m--) {
      var b = lunarAbsDays(ly, m, 1, false);
      if (abs >= b) {
        var leap = false;
        if (lunarLeapMonth(ly) === m) leap = abs >= lunarAbsDays(ly, m, 1, true);
        var start = lunarAbsDays(ly, m, 1, leap);
        return { year: ly, month: m, day: abs - start + 1, leap: leap };
      }
    }
    return null;
  }

  // ── 24절기 ──────────────────────────────────────────────────
  function termRaw(year, idx) {
    var row = DATA.terms[year - DATA.termBase];
    if (!row) return null;
    var s = row.substr(idx * 8, 8);
    return { year: year, idx: idx, name: TERM_NAMES[idx], month: +s.substr(0, 2), day: +s.substr(2, 2), hh: +s.substr(4, 2), mm: +s.substr(6, 2) };
  }
  function termKey(year, idx) {
    var t = termRaw(year, idx);
    return t ? termDateKey(t) : -1;
  }
  function termDateKey(t) { return t.year * 100000000 + t.month * 1000000 + t.day * 10000 + t.hh * 100 + t.mm; }

  // ── 일주(60갑자) ────────────────────────────────────────────
  function jdn(y, m, d) {
    var a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
    return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  }
  function cycleFromJdn(J) {
    var idx = ((J + 49) % 60 + 60) % 60;
    return idx;
  }
  function pillarFromCycle(idx) {
    var s = idx % 10, b = idx % 12;
    return { stemIdx: s, branchIdx: b };
  }

  // ── 십신 ────────────────────────────────────────────────────
  function polarityOfStem(i) { return i % 2; }             // 0 양, 1 음
  function polarityOfBranch(i) { return i % 2; }           // 子 양 ... (지지 음양)
  function tenGod(dayStem, otherEl, samePolarity) {
    var de = STEM_EL[dayStem];
    if (otherEl === de) return samePolarity ? '비견' : '겁재';
    if (otherEl === PRODUCES[de]) return samePolarity ? '식신' : '상관';
    if (otherEl === CONTROLS[de]) return samePolarity ? '편재' : '정재';
    if (otherEl === CONTROLS.indexOf(de) || CONTROLS[otherEl] === de) return samePolarity ? '편관' : '정관';
    if (PRODUCES[otherEl] === de) return samePolarity ? '편인' : '정인';
    return '비견';
  }
  // tenGod을 '오행 기준'으로 하나 더 단순화: 0=비겁,1=식상,2=재성,3=관성,4=인성
  function tenGodGroup(tg) {
    if (tg === '비견' || tg === '겁재') return '비겁';
    if (tg === '식신' || tg === '상관') return '식상';
    if (tg === '편재' || tg === '정재') return '재성';
    if (tg === '편관' || tg === '정관') return '관성';
    return '인성';
  }

  // ── 지지 관계 ───────────────────────────────────────────────
  var YUKHAP = [[0, 1], [2, 11], [3, 10], [4, 9], [5, 8], [6, 7]];
  var SAMHAP = [[8, 0, 4], [11, 3, 7], [2, 6, 10], [5, 9, 1]]; // 申子辰 수, 亥卯未 목, 寅午戌 화, 巳酉丑 금
  var CHUNG = [[0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11]];
  var HYEONG = [[2, 5], [5, 8], [2, 8], [1, 10], [10, 7], [1, 7], [0, 3]];
  var HAE = [[0, 7], [1, 6], [2, 5], [3, 4], [8, 11], [9, 10]];
  var PA = [[6, 3], [0, 9], [1, 4], [10, 7], [2, 11], [8, 5]];
  var WONJIN = [[0, 7], [1, 6], [2, 9], [3, 8], [4, 11], [5, 10]];
  var SELF_HYEONG = [4, 6, 9, 11];

  function hasPair(list, a, b) {
    for (var i = 0; i < list.length; i++) {
      if ((list[i][0] === a && list[i][1] === b) || (list[i][0] === b && list[i][1] === a)) return true;
    }
    return false;
  }
  function sameSamhap(a, b) {
    for (var i = 0; i < SAMHAP.length; i++) {
      if (SAMHAP[i].indexOf(a) >= 0 && SAMHAP[i].indexOf(b) >= 0) return true;
    }
    return false;
  }
  // 지지 두 개의 관계 목록 반환: ['육합','삼합','충','형','해','파','원진','같음']
  function branchRelations(a, b) {
    var out = [];
    if (a === b) {
      out.push('같음');
      if (SELF_HYEONG.indexOf(a) >= 0) out.push('형');
      return out;
    }
    if (hasPair(YUKHAP, a, b)) out.push('육합');
    if (sameSamhap(a, b)) out.push('삼합');
    if (hasPair(CHUNG, a, b)) out.push('충');
    if (hasPair(HYEONG, a, b)) out.push('형');
    if (hasPair(HAE, a, b)) out.push('해');
    if (hasPair(PA, a, b)) out.push('파');
    if (hasPair(WONJIN, a, b)) out.push('원진');
    return out;
  }
  var REL_W = { '육합': 6, '삼합': 5, '같음': 1, '충': -7, '형': -5, '해': -3, '파': -2, '원진': -2 };
  function relationScore(rels) {
    var s = 0;
    for (var i = 0; i < rels.length; i++) s += REL_W[rels[i]] || 0;
    return s;
  }
  function relationString(rels) {
    if (!rels.length) return '무난';
    return rels.join('·');
  }

  // ── 사주 계산 ───────────────────────────────────────────────
  function normInt(v) { v = parseInt(v, 10); return isNaN(v) ? null : v; }

  function getSaju(input) {
    input = input || {};
    var calendar = input.calendar === 'lunar' ? 'lunar' : 'solar';
    var y = normInt(input.year), m = normInt(input.month), d = normInt(input.day);
    var err = null;
    if (y === null || m === null || d === null) err = '생년월일을 모두 선택해 주세요.';
    if (!err && !input._raw && (y < MIN_YEAR || y > MAX_YEAR)) err = '출생 연도는 ' + MIN_YEAR + '~' + MAX_YEAR + '년만 지원합니다.';
    if (!err && (m < 1 || m > 12 || d < 1 || d > 31)) err = '날짜가 올바르지 않습니다.';

    var solar = null, lunar = null;
    if (!err) {
      if (calendar === 'lunar') {
        var s = lunarToSolar(y, m, d, !!input.leap);
        if (!s) err = '음력 날짜가 올바르지 않습니다. (윤달 여부를 확인해 주세요)';
        else {
          lunar = { year: y, month: m, day: d, leap: !!input.leap && lunarLeapMonth(y) === m };
          solar = s;
          if (!input._raw && (s.year < MIN_YEAR || s.year > MAX_YEAR + 1)) err = '출생 연도는 ' + MIN_YEAR + '~' + MAX_YEAR + '년만 지원합니다.';
        }
      } else {
        lunar = solarToLunar(y, m, d);
        if (!lunar) err = '날짜가 올바르지 않습니다. (예: 2월 30일은 없습니다)';
        else solar = { year: y, month: m, day: d };
      }
    }
    if (err) return { valid: false, error: err };

    var hourBranch = (input.hourBranch === null || input.hourBranch === undefined || input.hourBranch === '') ? null : normInt(input.hourBranch);
    if (hourBranch !== null && (hourBranch < 0 || hourBranch > 11)) hourBranch = null;

    var sy = solar.year, sm = solar.month, sd = solar.day;
    // 절입 경계 비교용 시각: 시진이 주어지면 그 시진의 가운데 시각(자시 00:30, 축시 02:00, 인시 04:00 … 해시 22:00),
    // 모르면 정오 12:00로 본다.
    var hh = hourBranch === null ? 12 : (hourBranch === 0 ? 0 : hourBranch * 2);
    var mi = (hourBranch === 0) ? 30 : 0;
    var birthKey = sy * 100000000 + sm * 1000000 + sd * 10000 + hh * 100 + mi;

    // 연주: 입춘 기준
    var ipchun = termKey(sy, 2);
    var sajuYear = birthKey >= ipchun ? sy : sy - 1;
    var yStem = ((sajuYear - 4) % 10 + 10) % 10;
    var yBranch = ((sajuYear - 4) % 12 + 12) % 12;

    // 월주: 가장 늦은 절(짝수 인덱스) 찾기
    var best = null;
    for (var yy = sy - 1; yy <= sy + 1; yy++) {
      for (var j = 0; j < 24; j += 2) {
        var t = termRaw(yy, j);
        if (!t) continue;
        var tk = termDateKey(t);
        if (tk <= birthKey && (!best || tk > best.key)) best = { key: tk, j: j, year: yy };
      }
    }
    if (!best) return { valid: false, error: '절기 데이터 범위를 벗어났습니다.' };
    var monthIndex = ((best.j / 2) + 11) % 12; // 0=인월 … 11=축월
    var mBranch = (monthIndex + 2) % 12;
    var mStem = (yStem * 2 + 2 + monthIndex) % 10;

    // 일주
    var cyc = cycleFromJdn(jdn(sy, sm, sd));
    var dStem = cyc % 10, dBranch = cyc % 12;

    // 시주
    var hStem = null, hBranch = null;
    if (hourBranch !== null) {
      hBranch = hourBranch;
      hStem = (dStem % 5 * 2 + hourBranch) % 10;
    }

    function makePillar(stemIdx, branchIdx) {
      var s = STEMS[stemIdx], b = BRANCHES[branchIdx];
      return {
        stemIdx: stemIdx, branchIdx: branchIdx,
        stem: s, branch: b,
        stemHj: s.hj, branchHj: b.hj, stemKo: s.ko, branchKo: b.ko,
        ganjiHj: s.hj + b.hj, ganjiKo: s.ko + b.ko,
        stemEl: s.el, branchEl: b.el,
        stemElName: ELEMENTS[s.el], branchElName: ELEMENTS[b.el],
        tenGodStem: tenGod(dStem, s.el, (stemIdx % 2) === (dStem % 2)),
        tenGodBranch: tenGod(dStem, b.el, (branchIdx % 2) === (dStem % 2))
      };
    }
    var pillars = {
      year: makePillar(yStem, yBranch),
      month: makePillar(mStem, mBranch),
      day: makePillar(dStem, dBranch),
      hour: hourBranch === null ? null : makePillar(hStem, hBranch)
    };

    // 오행
    var counts = [0, 0, 0, 0, 0];
    var chars = [pillars.year, pillars.month, pillars.day];
    if (pillars.hour) chars.push(pillars.hour);
    chars.forEach(function (p) { counts[p.stemEl]++; counts[p.branchEl]++; });
    var total = chars.length * 2;
    var ratio = counts.map(function (c) { return Math.round(c / total * 1000) / 10; });
    var maxC = Math.max.apply(null, counts), minC = Math.min.apply(null, counts);
    var strongest = [], weakest = [], lacking = [], excess = [];
    for (var e = 0; e < 5; e++) {
      if (counts[e] === maxC) strongest.push(ELEMENTS[e]);
      if (counts[e] === minC) weakest.push(ELEMENTS[e]);
      if (counts[e] === 0) lacking.push(ELEMENTS[e]);
      if (counts[e] >= Math.max(3, Math.ceil(total * 0.375))) excess.push(ELEMENTS[e]);
    }
    var helper = lacking.length ? lacking[0] : weakest[0];
    var helperIdx = ELEMENTS.indexOf(helper);

    // 십신 집계
    var tgCounts = {};
    ['비견', '겁재', '식신', '상관', '편재', '정재', '편관', '정관', '편인', '정인'].forEach(function (k) { tgCounts[k] = 0; });
    chars.forEach(function (p, i) {
      if (i === 2) { tgCounts[p.tenGodBranch]++; return; } // 일간 자신은 제외, 일지는 포함
      tgCounts[p.tenGodStem]++;
      tgCounts[p.tenGodBranch]++;
    });
    var tgGroups = { '비겁': 0, '식상': 0, '재성': 0, '관성': 0, '인성': 0 };
    Object.keys(tgCounts).forEach(function (k) { tgGroups[tenGodGroup(k)] += tgCounts[k]; });

    var ds = STEMS[dStem];
    var dayMaster = {
      stemIdx: dStem, hj: ds.hj, ko: ds.ko, el: ds.el, elName: ELEMENTS[ds.el], elHj: ELEMENT_HANJA[ds.el],
      polarity: dStem % 2 === 0 ? '양' : '음',
      yinyangLabel: (dStem % 2 === 0 ? '양' : '음') + ELEMENTS[ds.el],
      tenGodSelf: '일간(日干)'
    };

    return {
      valid: true,
      name: (input.name || '').trim().slice(0, 20),
      gender: input.gender === 'female' ? 'female' : 'male',
      calendar: calendar,
      solar: solar, lunar: lunar,
      hourBranch: hourBranch,
      hourName: hourBranch === null ? null : HOURS[hourBranch].name,
      hourRange: hourBranch === null ? null : HOURS[hourBranch].range,
      sajuYear: sajuYear,
      pillars: pillars,
      chars: chars,
      ohaeng: {
        counts: counts, total: total, ratio: ratio,
        strongest: strongest, weakest: weakest, lacking: lacking, excess: excess,
        helper: helper, helperIdx: helperIdx
      },
      tenGods: { counts: tgCounts, groups: tgGroups },
      dayMaster: dayMaster,
      animal: BRANCHES[yBranch].animal,
      zodiacBranch: yBranch,
      monthSeason: TERM_NAMES[best.j],
      monthSeasonYear: best.year
    };
  }

  // ── 2027 정미년 신년운세 ─────────────────────────────────────
  var YEAR2027 = { year: 2027, stemIdx: 3, branchIdx: 7, stemEl: 1, branchEl: 2, label: '정미년', hj: '丁未年', animal: '양' };
  var DIM_DELTA = {
    '비겁': { total: 0, wealth: -4, career: 0, love: 0, health: 2 },
    '식상': { total: 3, wealth: 3, career: 2, love: 1, health: -1 },
    '재성': { total: 3, wealth: 6, career: 2, love: 0, health: -2 },
    '관성': { total: 2, wealth: 1, career: 6, love: 2, health: -1 },
    '인성': { total: 2, wealth: -2, career: 3, love: 1, health: 3 }
  };
  var LUCK_BY_EL = {
    '목': { color: '청록·초록', hex: '#2f7d4f', numbers: '3 · 8', direction: '동쪽', point: '아침 햇살 산책과 책 읽기, 화분·초록 식물 두기, 신맛 나는 푸른 채소(시금치·브로콜리)를 챙겨 보세요.' },
    '화': { color: '주홍·자주', hex: '#c0392b', numbers: '2 · 7', direction: '남쪽', point: '햇빛 15분, 따뜻한 차 한 잔, 사람들과의 약속을 늘려 보세요. 붉은 음식(대추·토마토)도 좋아요.' },
    '토': { color: '황토·노랑', hex: '#c79a3a', numbers: '5 · 10', direction: '남서쪽·중앙', point: '식사 시간을 규칙적으로, 뿌리채소·단호박·고구마 같은 흙의 음식을 챙기고 흙길을 걸어 보세요.' },
    '금': { color: '흰색·금색', hex: '#b9ac8c', numbers: '4 · 9', direction: '서쪽', point: '호흡을 길게 정리하고, 흰 음식(쌀·무·배·연근)을 먹으며, 말을 줄이고 끝까지 듣는 연습을 해보세요.' },
    '수': { color: '먹색·남색', hex: '#1f3a5f', numbers: '1 · 6', direction: '북쪽', point: '물을 충분히 마시고 해산물·검은콩을 챙기며, 저녁 산책과 짧은 일기로 생각을 흘려보내 보세요.' }
  };
  var OHAENG_HABITS = {
    '목': '초록색 소품·식물, 신맛 채소, 동쪽 자리, 아침 스트레칭',
    '화': '붉은 포인트 컬러, 따뜻한 차, 남쪽 창가, 햇빛과 사람 만남',
    '토': '노란·황토색, 단호박·고구마, 규칙적 식사, 정리정돈과 흙길 산책',
    '금': '흰색·금속 액세서리, 무·배·연근, 서쪽 자리, 호흡·정리의 습관',
    '수': '남색·검정, 해산물·검은콩, 물 자주 마시기, 북쪽 자리와 일기 쓰기'
  };
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(v))); }
  function hashSeed(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h;
  }
  function scoreBand(s) {
    if (s >= 85) return { key: '대길', label: '대길 (大吉)', tone: '최상' };
    if (s >= 75) return { key: '길', label: '길 (吉)', tone: '좋음' };
    if (s >= 65) return { key: '중길', label: '중길 (中吉)', tone: '순항' };
    if (s >= 55) return { key: '평', label: '평 (平)', tone: '무난' };
    if (s >= 45) return { key: '주의', label: '주의 (注意)', tone: '관리 필요' };
    return { key: '소주의', label: '소주의 (小注意)', tone: '신중' };
  }

  // 2027년 삼재 여부 (띠·연지 기준): 돼지·토끼·양 띠 = 2025 들삼재 → 2026 눌삼재 → 2027 날삼재
  function samjae2027(zodiacBranch) {
    if (zodiacBranch === 11 || zodiacBranch === 3 || zodiacBranch === 7) {
      return {
        yes: true, stage: '날삼재', years: '2025 들삼재 → 2026 눌삼재 → 2027 날삼재',
        desc: '2025년 들삼재, 2026년 눌삼재를 지나 2027년은 삼재의 마지막 해인 날삼재입니다. 큰 지출·보증·충동적 결정은 한 박자 쉬고, 건강과 마무리·정리에 집중하면 삼재의 기운이 한풀 꺾입니다.',
        advice: '새로운 빚·보증은 피하고, 이직·이사·투자는 계획서를 쓴 뒤 시행하세요. 연초와 환절기에 건강검진을 챙기면 좋습니다.'
      };
    }
    return {
      yes: false, stage: '삼재 아님', years: '—',
      desc: '2027년은 태어난 띠 기준 삼재에 해당하지 않습니다. 안정적으로 판을 키우기 좋은 해입니다.',
      advice: '기회가 보이면 과감히 움직이되, 기본 체력을 챙기며 꾸준히 쌓아가세요.'
    };
  }

  function analyze2027(saju) {
    var dm = saju.pillars.day.stemIdx;
    var dims = { wealth: 62, career: 62, love: 62, health: 62 };
    var totalAdj = 0;
    var factors = [];

    // 1) 2027 천간 丁火 · 지지 未土 십신
    var catStem = tenGodGroup(tenGod(dm, YEAR2027.stemEl, polarityOfStem(YEAR2027.stemIdx)));
    var catBranch = tenGodGroup(tenGod(dm, YEAR2027.branchEl, polarityOfBranch(YEAR2027.branchIdx)));
    [catStem, catBranch].forEach(function (cat, i) {
      var w = i === 0 ? 1.0 : 0.8;
      var d = DIM_DELTA[cat];
      totalAdj += d.total * w;
      ['wealth', 'career', 'love', 'health'].forEach(function (k) { dims[k] += d[k] * w; });
      factors.push(i === 0 ? ('천간 丁火 = ' + cat) : ('지지 未土 = ' + cat));
    });

    // 2) 오행 보완
    var helper = saju.ohaeng.helper;
    var excess = saju.ohaeng.excess;
    if (helper === '화') { totalAdj += 5; dims.career += 3; dims.love += 2; }
    else if (helper === '토') { totalAdj += 4; dims.health += 3; dims.wealth += 2; }
    if (excess.indexOf('화') >= 0) { totalAdj -= 3; dims.health -= 2; dims.love -= 2; }
    if (excess.indexOf('토') >= 0) { totalAdj -= 3; dims.health -= 2; dims.wealth -= 2; }

    // 3) 띠(연지)·일지와 未의 관계
    var relZod = branchRelations(saju.zodiacBranch, YEAR2027.branchIdx);
    var relDay = branchRelations(saju.pillars.day.branchIdx, YEAR2027.branchIdx);
    var zs = relationScore(relZod), ds = relationScore(relDay);
    totalAdj += zs * 0.6 + ds * 0.5;
    if (relZod.indexOf('육합') >= 0 || relDay.indexOf('육합') >= 0 || relZod.indexOf('삼합') >= 0 || relDay.indexOf('삼합') >= 0) dims.love += 4;
    if (relZod.indexOf('충') >= 0 || relDay.indexOf('충') >= 0 || relZod.indexOf('해') >= 0 || relDay.indexOf('해') >= 0) { dims.love -= 4; dims.health -= 2; }
    if (relZod.indexOf('형') >= 0 || relDay.indexOf('형') >= 0) dims.health -= 2;

    // 4) 삼재
    var sj = samjae2027(saju.zodiacBranch);
    if (sj.yes) { totalAdj -= 3; dims.health -= 3; dims.wealth -= 1; }

    ['wealth', 'career', 'love', 'health'].forEach(function (k) { dims[k] = clamp(dims[k], 36, 96); });
    var avg = (dims.wealth + dims.career + dims.love + dims.health) / 4;
    var total = clamp(0.6 * avg + 0.4 * (62 + totalAdj), 36, 96);

    // 월별 운세
    var monthly = [];
    for (var m = 1; m <= 12; m++) {
      var mp = getSaju({ calendar: 'solar', year: 2027, month: m, day: 15, hourBranch: null, _raw: true }).pillars.month;
      var sc = 57;
      var rz = branchRelations(saju.zodiacBranch, mp.branchIdx);
      var rd = branchRelations(saju.pillars.day.branchIdx, mp.branchIdx);
      sc += relationScore(rz) * 0.55 + relationScore(rd) * 0.85;
      var mcat = tenGodGroup(tenGod(dm, mp.stemEl, (mp.stemIdx % 2) === (dm % 2)));
      sc += DIM_DELTA[mcat].total * 0.9 + DIM_DELTA[mcat].wealth * 0.25;
      if (ELEMENTS[mp.branchEl] === helper) sc += 5;
      if (excess.indexOf(ELEMENTS[mp.branchEl]) >= 0) sc -= 4;
      if (ELEMENTS[mp.stemEl] === helper) sc += 3;
      var jit = (hashSeed('2027-' + m + '-' + saju.pillars.day.ganjiKo + saju.pillars.year.ganjiKo) % 9) - 4;
      sc += jit;
      var score = clamp(sc, 32, 96);
      monthly.push({
        month: m, score: score, ganjiHj: mp.ganjiHj, ganjiKo: mp.ganjiKo,
        branchIdx: mp.branchIdx, rel: relationString(rz.concat(rd.filter(function (x) { return rz.indexOf(x) < 0; }))),
        cat: mcat
      });
    }
    var sorted = monthly.slice().sort(function (a, b) { return b.score - a.score; });
    var bigMonths = sorted.slice(0, 2).map(function (x) { return x.month; }).sort(function (a, b) { return a - b; });
    var cautionMonths = sorted.slice(-2).map(function (x) { return x.month; }).sort(function (a, b) { return a - b; });

    var luckEl = helper;
    var luck = LUCK_BY_EL[luckEl];
    // 월별 라벨
    monthly.forEach(function (x) {
      if (bigMonths.indexOf(x.month) >= 0) x.badge = '대박 달';
      else if (cautionMonths.indexOf(x.month) >= 0) x.badge = '주의 달';
      else if (x.score >= 68) x.badge = '좋은 달';
      else if (x.score >= 56) x.badge = '무난한 달';
      else x.badge = '숨 고르기';
    });

    return {
      year: 2027, label: YEAR2027.label, hj: YEAR2027.hj, animal: YEAR2027.animal,
      scores: { total: total, wealth: dims.wealth, career: dims.career, love: dims.love, health: dims.health },
      grades: {
        total: scoreBand(total), wealth: scoreBand(dims.wealth), career: scoreBand(dims.career),
        love: scoreBand(dims.love), health: scoreBand(dims.health)
      },
      catStem: catStem, catBranch: catBranch, factors: factors,
      relZodiac: relationString(relZod), relDay: relationString(relDay),
      samjae: sj,
      monthly: monthly, bigMonths: bigMonths, cautionMonths: cautionMonths,
      luckElement: luckEl, luck: luck,
      helper: helper, excess: excess
    };
  }

  // ── 오늘의 일진 ─────────────────────────────────────────────
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function kstDateString(date) {
    var d = date || new Date();
    // Asia/Seoul 기준 날짜 (UTC+9)
    var k = new Date(d.getTime() + (9 * 60 + d.getTimezoneOffset()) * 60000);
    return k.getFullYear() + '-' + pad2(k.getMonth() + 1) + '-' + pad2(k.getDate());
  }
  function dayPillar(y, m, d) {
    var cyc = cycleFromJdn(jdn(y, m, d));
    var s = cyc % 10, b = cyc % 12;
    return {
      cycleIdx: cyc, stemIdx: s, branchIdx: b,
      stemHj: STEMS[s].hj, branchHj: BRANCHES[b].hj, ganjiHj: STEMS[s].hj + BRANCHES[b].hj,
      stemKo: STEMS[s].ko, branchKo: BRANCHES[b].ko, ganjiKo: STEMS[s].ko + BRANCHES[b].ko,
      stemEl: STEMS[s].el, branchEl: BRANCHES[b].el,
      animal: BRANCHES[b].animal
    };
  }

  var DAILY_PRESCRIPTION = {
    '비겁': ['동료·친구와 밥 한 끼, 경쟁보다 협력이 이득인 날', '내 이름을 건 일은 한 번 더 확인하고 움직이세요', '작은 정리와 재고 정리가 지갑을 지켜 줍니다'],
    '식상': ['표현·영업·콘텐츠 발행에 물꼬가 트이는 날', '아이디어를 메모로 남기면 곧 돈이 됩니다', '말이 앞서기 쉬우니 메신저는 두 번 읽고 보내세요'],
    '재성': ['돈이 오가는 일정을 오전에 몰아 넣으세요', '거래·정산·견적 확인에 특히 강한 날', '충동 소비만 피하면 실속을 챙기는 날'],
    '관성': ['책임·규칙·윗사람과의 일이 술술 풀리는 날', '서류·계약·마감 검토에 집중하세요', '체력 소모가 크니 야식은 가볍게'],
    '인성': ['공부·정보 수집·서류 정리에 기운이 붙는 날', '어른·스승의 조언이 힌트가 됩니다', '생각만 많아지니 작은 실행 하나를 정하세요']
  };
  var DAILY_TIME_WHY = {
    '재성': '돈을 부르는 재성 기운이 깃드는 시간대',
    '식상': '표현과 생산으로 돈의 물꼬를 트기 좋은 시간대',
    '비겁': '동료와 머리를 맞대면 기회가 보이는 시간대',
    '관성': '거래·계약·보고가 잘 통하는 시간대',
    '인성': '정보와 아이디어가 들어오는 시간대'
  };

  function dailyFortune(saju, y, m, d) {
    var dp = dayPillar(y, m, d);
    var dm = saju.pillars.day.stemIdx;
    var cat = tenGodGroup(tenGod(dm, dp.stemEl, (dp.stemIdx % 2) === (dm % 2)));
    var catB = tenGodGroup(tenGod(dm, dp.branchEl, (dp.branchIdx % 2) === (dm % 2)));
    var dims = DIM_DELTA[cat];
    var sc = 62 + dims.total * 0.8 + (DIM_DELTA[catB].total * 0.5);
    var relDay = branchRelations(saju.pillars.day.branchIdx, dp.branchIdx);
    var relZod = branchRelations(saju.zodiacBranch, dp.branchIdx);
    sc += relationScore(relDay) * 0.9 + relationScore(relZod) * 0.55;
    if (ELEMENTS[dp.branchEl] === saju.ohaeng.helper) sc += 4;
    if (saju.ohaeng.excess.indexOf(ELEMENTS[dp.branchEl]) >= 0) sc -= 3;
    if (ELEMENTS[dp.stemEl] === saju.ohaeng.helper) sc += 3;
    var jit = (hashSeed(y + '-' + m + '-' + d + saju.pillars.day.ganjiKo) % 7) - 3;
    sc += jit;
    var score = clamp(sc, 32, 98);

    // 돈 붙는 시간대: 사용자의 재성 오행(일간이 극하는 오행) 지지 시진 2개, 부족하면 식상→인성 순으로 보충
    var dmEl = STEM_EL[dm];
    var wealthEl = CONTROLS[dmEl];
    var picks = [];
    var seen = {};
    var elOrder = [wealthEl, PRODUCES[dmEl], dmEl, CONTROLS.indexOf(dmEl)];
    for (var oi = 0; oi < elOrder.length && picks.length < 2; oi++) {
      for (var h = 0; h < 12 && picks.length < 2; h++) {
        if (seen[h]) continue;
        if (BRANCH_EL[h] === elOrder[oi]) {
          seen[h] = true;
          picks.push({
            hourIdx: h, name: HOURS[h].name, hj: HOURS[h].hj, range: HOURS[h].range,
            el: ELEMENTS[elOrder[oi]],
            why: DAILY_TIME_WHY[tenGodGroup(tenGod(dm, BRANCH_EL[h], (h % 2) === (dm % 2)))]
          });
        }
      }
    }
    picks.sort(function (a, b) {
      var sa = a.hourIdx === 0 ? 25 : a.hourIdx * 2, sb = b.hourIdx === 0 ? 25 : b.hourIdx * 2; // 아침~저녁 순
      return sa - sb;
    });
    var band = scoreBand(score);
    var list = DAILY_PRESCRIPTION[cat];
    var prescription = list[(hashSeed(y + '-' + m + '-' + d) % list.length)];

    return {
      date: y + '-' + pad2(m) + '-' + pad2(d),
      pillar: dp, cat: cat, catBranch: catB,
      relDay: relationString(relDay), relZodiac: relationString(relZod),
      score: score, band: band,
      moneyHours: picks,
      prescription: prescription,
      helper: saju.ohaeng.helper
    };
  }

  // ── 궁합 & 모임 오행 보완기 ──────────────────────────────────
  var ROLE_BY_EL = {
    '목': { role: '기획자·성장 담당', desc: '판을 그리고 길을 여는 역할. 새 아이디어와 시작을 맡아요.' },
    '화': { role: '추진자·분위기 담당', desc: '열정과 표현으로 분위기를 끌어올리고 실행을 밀어붙여요.' },
    '토': { role: '조율자·안정 담당', desc: '중간에서 의견을 묶고 일정·예산을 단단하게 받쳐 줘요.' },
    '금': { role: '원칙파·품질 담당', desc: '디테일과 규칙을 챙겨 결과물의 완성도를 높여요.' },
    '수': { role: '아이디어·유연 담당', desc: '흐름을 읽고 임기응변으로 막힌 곳을 뚫어요.' }
  };
  function elRel(a, b) {
    if (a === b) return 'same';
    if (PRODUCES[a] === b) return 'aToB';
    if (PRODUCES[b] === a) return 'bToA';
    if (CONTROLS[a] === b) return 'aCtrlB';
    if (CONTROLS[b] === a) return 'bCtrlA';
    return 'none';
  }
  function pairChemistry(aIn, bIn) {
    var a = aIn.saju || aIn, b = bIn.saju || bIn;
    var aName = aIn.name || a.name || '참가자 A', bName = bIn.name || b.name || '참가자 B';
    var s = 50;
    var notes = [];
    var rels = branchRelations(a.pillars.day.branchIdx, b.pillars.day.branchIdx);
    for (var i = 0; i < rels.length; i++) {
      var r = rels[i];
      if (r === '육합') { s += 15; notes.push('일지 육합 — 함께 있으면 편안한 케미'); }
      else if (r === '삼합') { s += 12; notes.push('일지 삼합 — 목표를 함께 이루기 좋은 조합'); }
      else if (r === '같음') { s += 3; notes.push('일지가 같아 취향·생활 리듬이 닮았어요'); }
      else if (r === '충') { s -= 14; notes.push('일지 충 — 생각이 정반대라 부딪히면 크게 부딪혀요'); }
      else if (r === '형') { s -= 8; notes.push('일지 형 — 서로 예민한 지점이 있어 배려가 필요해요'); }
      else if (r === '해') { s -= 6; notes.push('일지 해 — 오해가 쌓이기 쉬워 말로 확인하는 습관이 필요해요'); }
      else if (r === '파') { s -= 4; notes.push('일지 파 — 사소한 약속이 어긋나기 쉬워요'); }
      else if (r === '원진') { s -= 4; notes.push('일지 원진 — 괜히 신경 쓰이는 사이, 여백을 두면 좋아요'); }
    }
    var ea = a.ohaeng.strongest[0], eb = b.ohaeng.strongest[0];
    var er = elRel(ELEMENTS.indexOf(ea), ELEMENTS.indexOf(eb));
    if (er === 'aToB' || er === 'bToA') { s += 9; notes.push('일간 오행이 서로를 낳아 주는 관계 — 기운이 자연스럽게 이어져요'); }
    else if (er === 'same') { s += 4; notes.push('일간 오행이 같아 공감대가 넓어요'); }
    else if (er === 'aCtrlB' || er === 'bCtrlA') { s -= 6; notes.push('일간 오행이 서로를 누르는 관계 — 주도권 다툼을 조심하세요'); }
    // 오행 보완
    var comp = null;
    for (var e = 0; e < 5; e++) {
      var el = ELEMENTS[e];
      if (a.ohaeng.excess.indexOf(el) >= 0 && b.ohaeng.lacking.indexOf(el) >= 0) { s += 6; comp = comp || bName + '에게 ' + el + ' 기운을 채워 주는 사이'; }
      if (b.ohaeng.excess.indexOf(el) >= 0 && a.ohaeng.lacking.indexOf(el) >= 0) { s += 6; comp = comp || aName + '에게 ' + el + ' 기운을 채워 주는 사이'; }
      if (a.ohaeng.strongest.indexOf(el) >= 0 && b.ohaeng.lacking.indexOf(el) >= 0) { s += 5; comp = comp || (aName + '의 ' + el + ' 기운이 ' + bName + '의 빈 곳을 채워 줘요'); }
      if (b.ohaeng.strongest.indexOf(el) >= 0 && a.ohaeng.lacking.indexOf(el) >= 0) { s += 5; comp = comp || (bName + '의 ' + el + ' 기운이 ' + aName + '의 빈 곳을 채워 줘요'); }
    }
    if (comp) notes.push(comp);
    // 띠 관계
    var zr = branchRelations(a.zodiacBranch, b.zodiacBranch);
    s += relationScore(zr) * 0.5;
    if (zr.indexOf('육합') >= 0 || zr.indexOf('삼합') >= 0) notes.push('띠 ' + zr.join('·') + ' — 태생적으로 잘 통하는 궁합');
    if (zr.indexOf('충') >= 0) notes.push('띠 충 — 보는 눈이 달라 대화로 맞춰 가야 해요');
    s = clamp(s, 18, 98);
    return { score: s, grade: chemistryGrade(s), notes: notes.slice(0, 4), rels: rels };
  }
  function chemistryGrade(s) {
    if (s >= 85) return { label: '천생연분', key: 'best' };
    if (s >= 72) return { label: '환상의 케미', key: 'great' };
    if (s >= 60) return { label: '잘 맞는 사이', key: 'good' };
    if (s >= 48) return { label: '노력이 필요한 케미', key: 'mid' };
    return { label: '다른 점이 많은 케미', key: 'low' };
  }

  function compatibility(members) {
    // members: [{name, saju}]
    var n = members.length;
    if (n < 2) return { valid: false, error: '2명 이상 입력해 주세요.' };
    var pairs = [];
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        var r = pairChemistry(members[i], members[j]);
        pairs.push({ a: i, b: j, aName: members[i].name || ('참가자 ' + (i + 1)), bName: members[j].name || ('참가자 ' + (j + 1)), score: r.score, grade: r.grade, notes: r.notes });
      }
    }
    var avg = pairs.reduce(function (t, p) { return t + p.score; }, 0) / pairs.length;
    // 모임 전체 오행
    var counts = [0, 0, 0, 0, 0];
    members.forEach(function (mm) {
      for (var e = 0; e < 5; e++) counts[e] += mm.saju.ohaeng.counts[e];
    });
    var total = counts.reduce(function (a, b) { return a + b; }, 0) || 1;
    var ratio = counts.map(function (c) { return Math.round(c / total * 1000) / 10; });
    var sorted = [0, 1, 2, 3, 4].sort(function (a, b) { return counts[a] - counts[b]; });
    var lacking = [], excess = [];
    for (var e2 = 0; e2 < 5; e2++) if (counts[e2] === 0) lacking.push(ELEMENTS[e2]);
    var minC = counts[sorted[0]], maxC = counts[sorted[4]];
    var weakest = ELEMENTS.filter(function (el, idx) { return counts[idx] === minC; });
    var strongest = ELEMENTS.filter(function (el, idx) { return counts[idx] === maxC; });
    excess = strongest.filter(function (el) { return counts[ELEMENTS.indexOf(el)] >= Math.max(3, Math.ceil(total * 0.32)); });
    var helper = lacking.length ? lacking[0] : weakest[0];
    var coverage = Math.min(5, [0, 1, 2, 3, 4].filter(function (x) { return counts[x] > 0; }).length);
    var bonus = (coverage === 5 ? 4 : 0);
    var score = clamp(avg + bonus, 15, 99);
    // 역할 분담
    var roles = members.map(function (mm, idx) {
      var top = mm.saju.ohaeng.strongest[0];
      var base = ROLE_BY_EL[top];
      var fills = (helper === top) || (lacking.indexOf(top) >= 0) || (weakest.indexOf(top) >= 0);
      return {
        idx: idx, name: mm.name || ('참가자 ' + (idx + 1)), element: top,
        role: base.role, desc: base.desc, fillsGap: fills,
        tag: fills ? '부족한 ' + top + ' 기운 보완 담당' : top + ' 기운 담당',
        ganji: mm.saju.pillars.day.ganjiHj, dayMaster: mm.saju.dayMaster.hj + mm.saju.dayMaster.elName
      };
    });
    var advice = [];
    if (lacking.length) advice.push('모임 전체에 ' + lacking.join(', ') + ' 기운이 아예 없어요. ' + lacking[0] + ' 에너지를 의식적으로 불어넣어 보세요: ' + OHAENG_HABITS[lacking[0]]);
    else advice.push('모임 전체에 다섯 오행이 모두 있어 균형이 좋아요. 특히 ' + helper + ' 기운을 더하면 더 매끄러워집니다.');
    if (excess.length) advice.push(excess.join(', ') + ' 기운이 넘쳐요. 그 기운이 강한 사람이 말을 독점하지 않도록 역할을 나눠 보세요.');
    if (coverage < 5) advice.push('없는 오행(' + lacking.join('·') + ')을 모임 이름·모임 장소·모임 색깔로 채우면 기운이 한층 좋아집니다.');
    if (!advice.length) advice.push('서로의 강점이 잘 겹치지 않아요. 각자 잘하는 일을 맡기면 팀이 빛납니다.');
    return {
      valid: true, n: n, score: score, grade: chemistryGrade(score),
      pairs: pairs, counts: counts, ratio: ratio, total: total,
      lacking: lacking, excess: excess, weakest: weakest, strongest: strongest, helper: helper,
      coverage: coverage, roles: roles, advice: advice,
      luck: LUCK_BY_EL[helper]
    };
  }

  var api = {
    MIN_YEAR: MIN_YEAR, MAX_YEAR: MAX_YEAR,
    STEMS: STEMS, BRANCHES: BRANCHES, ELEMENTS: ELEMENTS, ELEMENT_HJ: ELEMENT_HJ,
    HOURS: HOURS, TERM_NAMES: TERM_NAMES,
    PRODUCES: PRODUCES, CONTROLS: CONTROLS, STEM_EL: STEM_EL, BRANCH_EL: BRANCH_EL,
    OHAENG_HABITS: OHAENG_HABITS, LUCK_BY_EL: LUCK_BY_EL, ROLE_BY_EL: ROLE_BY_EL,
    YEAR2027: YEAR2027,
    lunarToSolar: lunarToSolar, solarToLunar: solarToLunar,
    lunarLeapMonth: lunarLeapMonth, lunarMonthDays: lunarMonthDays, solarMonthDays: solarMonthDays,
    termRaw: termRaw, termKey: termKey,
    jdn: jdn, dayPillar: dayPillar,
    tenGod: tenGod, tenGodGroup: tenGodGroup,
    branchRelations: branchRelations, relationString: relationString, relationScore: relationScore,
    getSaju: getSaju,
    analyze2027: analyze2027, samjae2027: samjae2027,
    dailyFortune: dailyFortune, kstDateString: kstDateString,
    pairChemistry: pairChemistry, compatibility: compatibility,
    scoreBand: scoreBand
  };

  global.SajuEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
