/* 사주 1열 — 캔버스 렌더러: 전통 괴황지 부적(900×1350) · 궁합 결과 카드(900×1200)
 * 외부 이미지 없이 브라우저 canvas로 100% 직접 그립니다. */
(function (global) {
  'use strict';

  var SERIF = "'Hahmlet', 'Noto Serif CJK KR', 'Nanum Myeongjo', 'Batang', serif";
  var SANS = "'Pretendard Variable', 'Pretendard', 'Noto Sans CJK KR', 'Malgun Gothic', sans-serif";

  var TALISMAN_TYPES = {
    wealth: { key: 'wealth', name: '재물', hanja: '財', title: '財運符', subtitle: '돈이 들어오는 길을 여는 부적', color: '#a51c16', seal: '財' },
    health: { key: 'health', name: '건강', hanja: '壽', title: '健康符', subtitle: '몸과 마음의 기운을 지키는 부적', color: '#9a2b1a', seal: '壽' },
    love: { key: 'love', name: '인연', hanja: '緣', title: '緣分符', subtitle: '좋은 인연을 불러들이는 부적', color: '#b02a3a', seal: '緣' },
    exam: { key: 'exam', name: '시험', hanja: '及', title: '及第符', subtitle: '합격과 성취를 돕는 부적', color: '#9d2418', seal: '及' },
    peace: { key: 'peace', name: '화평', hanja: '和', title: '和合符', subtitle: '다툼 없이 마음이 평안한 부적', color: '#8f2d1c', seal: '和' }
  };

  var ELEMENT_COLORS = { '목': '#2f7d4f', '화': '#c0392b', '토': '#c79a3a', '금': '#8f8164', '수': '#1f3a5f' };

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function drawPaper(ctx, W, H, rng) {
    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#f4e3b5');
    g.addColorStop(0.45, '#ecd391');
    g.addColorStop(1, '#d8b35c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    var rg = ctx.createRadialGradient(W / 2, H / 2, H * 0.12, W / 2, H / 2, H * 0.75);
    rg.addColorStop(0, 'rgba(255,250,230,0.28)');
    rg.addColorStop(1, 'rgba(110,70,15,0.22)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
    // 종이 섬유·반점
    for (var i = 0; i < 1500; i++) {
      var x = rng() * W, y = rng() * H, r = 0.6 + rng() * 2.2;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(120,84,30,' + (0.03 + rng() * 0.08) + ')' : 'rgba(255,246,214,' + (0.05 + rng() * 0.12) + ')';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    for (var f = 0; f < 70; f++) {
      var x0 = rng() * W, y0 = rng() * H, len = 20 + rng() * 70, ang = rng() * Math.PI;
      ctx.strokeStyle = 'rgba(110,76,24,' + (0.05 + rng() * 0.08) + ')';
      ctx.lineWidth = 0.8 + rng() * 1.2;
      ctx.beginPath(); ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x0 + Math.cos(ang) * len * 0.5 + (rng() - 0.5) * 10, y0 + Math.sin(ang) * len * 0.5 + (rng() - 0.5) * 10,
        x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
      ctx.stroke();
    }
    // 모서리 어둡게
    var vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.34, W / 2, H / 2, H * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(70,40,5,0.26)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  function goldCorner(ctx, x, y, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, size); ctx.lineTo(0, 0); ctx.lineTo(size, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(size * 0.28, size * 0.28, size * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function frame(ctx, W, H, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 7; ctx.strokeRect(38, 38, W - 76, H - 76);
    ctx.lineWidth = 2.5; ctx.strokeRect(56, 56, W - 112, H - 112);
    var gold = '#a9781c';
    goldCorner(ctx, 38, 38, 54, gold);
    ctx.save(); ctx.translate(W - 38, 38); ctx.scale(-1, 1); goldCorner(ctx, 0, 0, 54, gold); ctx.restore();
    ctx.save(); ctx.translate(38, H - 38); ctx.scale(1, -1); goldCorner(ctx, 0, 0, 54, gold); ctx.restore();
    ctx.save(); ctx.translate(W - 38, H - 38); ctx.scale(-1, -1); goldCorner(ctx, 0, 0, 54, gold); ctx.restore();
  }

  // 부적 글씨처럼 보이는 전서(篆書)풍 획 묶음 — 6가지 기본 자형에 약간의 흔들림을 준다
  var GLYPH_PATTERNS = [
    [[-0.7, -0.65, 0.7, -0.65], [0, -0.65, 0, 0.65], [-0.5, 0, 0.5, 0], [-0.78, 0.65, 0.78, 0.65]],
    [[-0.7, -0.6, 0.7, -0.6], [-0.58, -0.6, -0.58, 0.5], [0.58, -0.6, 0.58, 0.5], [-0.58, 0.5, 0.58, 0.5], [0, -0.38, 0, 0.34]],
    [[-0.62, -0.66, 0.62, -0.66], [-0.45, -0.66, -0.45, 0.66], [0, -0.66, 0, 0.66], [0.45, -0.66, 0.45, 0.66], [-0.62, 0.66, 0.62, 0.66]],
    [[0, -0.72, 0, 0.5], [0, 0.5, -0.36, 0.32], [-0.58, -0.18, 0.58, -0.18], [0.42, -0.55, 0.6, -0.18]],
    [[-0.66, -0.52, -0.2, -0.52], [-0.66, -0.52, -0.66, 0.56], [-0.2, -0.52, -0.2, 0.56], [-0.66, 0.56, -0.2, 0.56], [0.3, -0.62, 0.3, 0.62], [0.62, -0.5, 0.62, 0.42]],
    [[-0.66, -0.56, 0.66, -0.56], [-0.5, -0.05, 0.5, -0.05], [-0.72, 0.5, 0.72, 0.5], [0, -0.32, 0, 0.22]]
  ];
  function fakeGlyph(ctx, cx, cy, size, rng, color) {
    var h = size * 0.5;
    var pat = GLYPH_PATTERNS[Math.floor(rng() * GLYPH_PATTERNS.length)];
    ctx.save();
    ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = size * (0.105 + rng() * 0.03);
    for (var i = 0; i < pat.length; i++) {
      var st = pat[i];
      var jx = (rng() - 0.5) * size * 0.05, jy = (rng() - 0.5) * size * 0.05;
      ctx.beginPath();
      ctx.moveTo(cx + st[0] * h + jx, cy + st[1] * h + jy);
      ctx.quadraticCurveTo(cx + (st[0] + st[2]) * 0.5 * h + (rng() - 0.5) * size * 0.06,
        cy + (st[1] + st[3]) * 0.5 * h + (rng() - 0.5) * size * 0.06,
        cx + st[2] * h + jx, cy + st[3] * h + jy);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTalisman(canvas, opts) {
    opts = opts || {};
    var type = TALISMAN_TYPES[opts.type] || TALISMAN_TYPES.wealth;
    var nick = (opts.nickname || '').trim().slice(0, 14);
    var year = String(opts.year || 2027);
    var W = 900, H = 1350;
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    var rng = mulberry32(hash(type.key + '|' + nick + '|' + year));
    ctx.clearRect(0, 0, W, H);
    drawPaper(ctx, W, H, rng);
    var ink = type.color;
    frame(ctx, W, H, ink);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    // 상단 작은 글씨
    ctx.fillStyle = '#7a4a12';
    ctx.font = '700 34px ' + SERIF;
    ctx.fillText(year + ' ' + (year === '2027' ? '丁未年' : '年') + ' · 開運', W / 2, 128);

    // 큰 제목 (붓 번짐 느낌으로 두 번)
    ctx.save();
    ctx.shadowColor = 'rgba(120,20,10,0.35)'; ctx.shadowBlur = 10;
    ctx.fillStyle = ink;
    ctx.font = '900 116px ' + SERIF;
    ctx.fillText(type.title, W / 2, 245);
    ctx.restore();
    ctx.fillStyle = '#5a3410';
    ctx.font = '700 31px ' + SANS;
    ctx.fillText(type.subtitle, W / 2, 340);

    // 중앙 부적 영역
    var bx = 120, by = 390, bw = 660, bh = 600;
    ctx.strokeStyle = 'rgba(120,30,18,0.85)'; ctx.lineWidth = 4;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.strokeStyle = 'rgba(169,120,28,0.9)'; ctx.lineWidth = 2;
    ctx.strokeRect(bx + 10, by + 10, bw - 20, bh - 20);

    // 좌·우 부적 글씨 기둥 (위아래 6개씩)
    for (var side = 0; side < 2; side++) {
      var colX = side === 0 ? bx + 108 : bx + bw - 108;
      for (var r = 0; r < 4; r++) {
        fakeGlyph(ctx, colX, by + 80 + r * 145, 104, rng, ink);
      }
    }
    // 가운데 둥근 메달리온 + 큰 글자
    var cx = W / 2, cy = by + bh / 2;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, 148, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(250,240,212,0.92)'; ctx.fill();
    ctx.lineWidth = 8; ctx.strokeStyle = '#a9781c'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 132, 0, Math.PI * 2);
    ctx.lineWidth = 3; ctx.strokeStyle = ink; ctx.stroke();
    ctx.fillStyle = ink;
    ctx.font = '900 172px ' + SERIF;
    ctx.fillText(type.hanja, cx, cy + 8);
    ctx.restore();

    // 메달리온 위아래 짧은 획 장식
    for (var k = 0; k < 2; k++) {
      fakeGlyph(ctx, cx, by + 62, 70, rng, ink);
      fakeGlyph(ctx, cx, by + bh - 62, 70, rng, ink);
    }

    // 주사 도장
    ctx.save();
    ctx.translate(W - 150, 1000);
    ctx.rotate(-0.07);
    ctx.fillStyle = 'rgba(171,30,22,0.92)';
    ctx.fillRect(-58, -58, 116, 116);
    ctx.strokeStyle = 'rgba(250,238,205,0.9)'; ctx.lineWidth = 4;
    ctx.strokeRect(-48, -48, 96, 96);
    ctx.fillStyle = '#f7e9c4';
    ctx.font = '900 68px ' + SERIF;
    ctx.fillText(type.seal, 0, 4);
    ctx.restore();

    // 닉네임 · 날짜
    ctx.fillStyle = '#3a2410';
    ctx.font = '800 50px ' + SERIF;
    var nameLine = (nick ? nick + ' 님' : '소중한 분') + ' 의 ' + type.name + '을 비는 부적';
    if (nameLine.length > 26) { ctx.font = '800 42px ' + SERIF; }
    ctx.fillText(nameLine, W / 2, 1090);
    ctx.fillStyle = '#6b4515';
    ctx.font = '700 34px ' + SERIF;
    ctx.fillText(year + ' 年 · ' + (opts.dateStr || '') + ' 吉日', W / 2, 1152);

    // 하단 안내
    ctx.fillStyle = 'rgba(70,45,15,0.78)';
    ctx.font = '600 25px ' + SANS;
    ctx.fillText('재미로 보는 오늘의 부적 · saju.1yeol.com', W / 2, 1262);
    return canvas;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    var words = String(text).split(' ');
    var line = '', yy = y;
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, yy); yy += lineHeight; line = words[i];
      } else line = test;
    }
    if (line) { ctx.fillText(line, x, yy); yy += lineHeight; }
    return yy;
  }

  function drawCompatCard(canvas, data) {
    // data: {score, grade:{label}, members:[{name, ganji, top}], ratio:[5], counts, lacking, excess, helper, roles, advice, luck, dateStr}
    var W = 900, H = 1200;
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    var rng = mulberry32(hash('compat' + data.score + JSON.stringify(data.members.map(function (m) { return m.name + m.ganji; }))));
    ctx.fillStyle = '#fbf5e7'; ctx.fillRect(0, 0, W, H);
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#f0e3c6');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < 500; i++) { ctx.fillStyle = 'rgba(150,110,50,' + (0.02 + rng() * 0.05) + ')'; ctx.beginPath(); ctx.arc(rng() * W, rng() * H, 1 + rng() * 2, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = '#b3261e'; ctx.lineWidth = 6; ctx.strokeRect(30, 30, W - 60, H - 60);
    ctx.strokeStyle = '#c79a3a'; ctx.lineWidth = 2; ctx.strokeRect(44, 44, W - 88, H - 88);

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#7a4a12'; ctx.font = '700 30px ' + SERIF;
    ctx.fillText('2027 丁未年 · 궁합 & 오행 밸런스', W / 2, 104);
    ctx.fillStyle = '#2b2118'; ctx.font = '900 66px ' + SERIF;
    ctx.fillText('우리들의 궁합 카드', W / 2, 176);

    // 점수
    ctx.fillStyle = '#b3261e'; ctx.font = '900 168px ' + SERIF;
    ctx.fillText(String(data.score), W / 2, 348);
    ctx.fillStyle = '#5a3410'; ctx.font = '800 40px ' + SANS;
    ctx.fillText(data.grade.label + ' · ' + data.members.map(function (m) { return m.name; }).join(' · '), W / 2, 466);

    // 멤버 칩
    var chipY = 536, n = data.members.length;
    var chipW = Math.min(230, (W - 120) / n - 10);
    var startX = W / 2 - (chipW * n + 10 * (n - 1)) / 2;
    data.members.forEach(function (m, idx) {
      var x = startX + idx * (chipW + 10);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      roundRect(ctx, x, chipY, chipW, 92, 16); ctx.fill();
      ctx.strokeStyle = ELEMENT_COLORS[m.top] || '#b3261e'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#2b2118'; ctx.font = '800 30px ' + SANS;
      ctx.fillText(m.name.slice(0, 8), x + chipW / 2, chipY + 32);
      ctx.fillStyle = '#6b4515'; ctx.font = '600 24px ' + SANS;
      ctx.fillText(m.ganji + ' · ' + m.top + ' 기운', x + chipW / 2, chipY + 66);
    });

    // 오행 막대
    var by = 674;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#2b2118'; ctx.font = '800 30px ' + SANS;
    ctx.fillText('모임 오행 분포', 100, by - 30);
    var els = ['목', '화', '토', '금', '수'];
    var maxR = Math.max.apply(null, data.ratio) || 1;
    els.forEach(function (el, idx) {
      var y = by + 16 + idx * 54;
      ctx.fillStyle = '#3a2410'; ctx.font = '800 28px ' + SANS;
      ctx.fillText(el, 100, y + 16);
      ctx.fillStyle = 'rgba(120,90,40,0.15)';
      roundRect(ctx, 150, y, 540, 32, 16); ctx.fill();
      ctx.fillStyle = ELEMENT_COLORS[el];
      var w = Math.max(10, 540 * (data.ratio[idx] / Math.max(40, maxR)));
      roundRect(ctx, 150, y, Math.min(540, w), 32, 16); ctx.fill();
      ctx.fillStyle = '#3a2410'; ctx.font = '700 26px ' + SANS;
      ctx.fillText(data.ratio[idx] + '%', 710, y + 16);
    });

    ctx.textAlign = 'center';
    var note = data.lacking.length ? ('부족한 오행: ' + data.lacking.join(' · ') + '  →  ' + data.helper + ' 기운을 보충해 보세요')
      : ('가장 약한 오행: ' + data.helper + '  →  ' + data.helper + ' 기운을 보충해 보세요');
    ctx.fillStyle = '#6b4515'; ctx.font = '700 30px ' + SANS;
    ctx.fillText(note, W / 2, 978);

    // 역할 분담 (4명 이상이면 2열)
    ctx.fillStyle = '#2b2118'; ctx.font = '800 30px ' + SANS;
    ctx.textAlign = 'left';
    ctx.fillText('역할 분담', 100, 1022);
    var nRoles = data.roles.length;
    var cols = nRoles <= 3 ? 1 : 2;
    var rowsPerCol = Math.ceil(nRoles / cols);
    var rStep = 26;
    data.roles.forEach(function (r, idx) {
      var col = Math.floor(idx / rowsPerCol), row = idx % rowsPerCol;
      var x = 100 + col * 390, y = 1054 + row * rStep;
      ctx.fillStyle = ELEMENT_COLORS[r.element] || '#b3261e'; ctx.font = '800 24px ' + SANS;
      ctx.fillText(r.name.slice(0, 6), x, y);
      ctx.fillStyle = '#3a2410'; ctx.font = '600 23px ' + SANS;
      ctx.fillText('— ' + r.role + (r.fillsGap ? ' ★' : ''), x + 95, y);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(70,45,15,0.75)'; ctx.font = '600 24px ' + SANS;
    ctx.fillText('재미로 보는 궁합 · saju.1yeol.com · ' + (data.dateStr || ''), W / 2, 1138);
    return canvas;
  }

  global.SajuCanvas = {
    TALISMAN_TYPES: TALISMAN_TYPES, ELEMENT_COLORS: ELEMENT_COLORS,
    drawTalisman: drawTalisman, drawCompatCard: drawCompatCard, wrapText: wrapText
  };
})(typeof window !== 'undefined' ? window : globalThis);
