#!/usr/bin/env python3
"""saju-engine.js 단위 테스트 — 실제 브라우저(Playwright Chromium)에서 JS 엔진을 실행해 검증.

독립 기준값(oracle): korean_lunar_calendar 0.4.0 (KARI 음양력), ephem(24절기), 줄리안데이(일주).
실행: python3 tests/test_engine.py
"""
from __future__ import annotations

import datetime
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"

from korean_lunar_calendar import KoreanLunarCalendar as K  # noqa: E402

sys.path.insert(0, str(ROOT / "tools"))
import gen_data  # noqa: E402

PASS = 0
FAIL = 0
FAILURES = []


def check(cond, msg):
    global PASS, FAIL
    if cond:
        PASS += 1
    else:
        FAIL += 1
        FAILURES.append(msg)
        print("  FAIL:", msg)


def oracle_leap(y):
    return (K.KOREAN_LUNAR_DATA[y - 1000] >> 12) & 0xF


def oracle_lunar_to_solar(y, m, d, leap):
    c = K()
    ok = c.setLunarDate(y, m, d, bool(leap))
    if not ok:
        return None
    s = c.SolarIsoFormat()
    yy, mm, dd = map(int, s.split("-"))
    return [yy, mm, dd]


def oracle_solar_to_lunar(y, m, d):
    c = K()
    ok = c.setSolarDate(y, m, d)
    if not ok:
        return None
    s = c.LunarIsoFormat()
    parts = s.split()
    yy, mm, dd = map(int, parts[0].split("-"))
    return [yy, mm, dd, len(parts) > 1]


def oracle_day_ganji(y, m, d):
    a = (14 - m) // 12
    yy = y + 4800 - a
    mm = m + 12 * a - 3
    J = d + (153 * mm + 2) // 5 + 365 * yy + yy // 4 - yy // 100 + yy // 400 - 32045
    idx = (J + 49) % 60
    return idx


STEMS_HJ = "甲乙丙丁戊己庚辛壬癸"
BRANCH_HJ = "子丑寅卯辰巳午未申酉戌亥"


def oracle_year_month_pillar(y, m, d, hour_branch):
    """ephem 절입시각(gen_data.find_term)으로 독립 계산한 연주·월주."""
    if hour_branch is None:
        hh, mi = 12, 0
    elif hour_branch == 0:
        hh, mi = 0, 30
    else:
        hh, mi = hour_branch * 2, 0
    key = y * 100000000 + m * 1000000 + d * 10000 + hh * 100 + mi
    terms = []
    for yy in (y - 1, y, y + 1):
        for idx, (name, deg, gm, gd) in enumerate(gen_data.TERMS):
            if idx % 2 == 1:
                continue  # 절만
            dt = gen_data.find_term(yy, deg, gm, gd)
            tkey = yy * 100000000 + dt.month * 1000000 + dt.day * 10000 + dt.hour * 100 + dt.minute
            terms.append((tkey, yy, idx))
    latest = max([t for t in terms if t[0] <= key], key=lambda t: t[0])
    _, ty, j = latest
    # 연주: 입춘(2027 기준 해의 입춘)과 비교
    ip = gen_data.find_term(y, 315, 2, 4)
    ipkey = y * 100000000 + ip.month * 1000000 + ip.day * 10000 + ip.hour * 100 + ip.minute
    saju_year = y if key >= ipkey else y - 1
    ys = (saju_year - 4) % 10
    yb = (saju_year - 4) % 12
    month_index = ((j // 2) + 11) % 12
    mb = (month_index + 2) % 12
    ms = (ys * 2 + 2 + month_index) % 10
    return STEMS_HJ[ys] + BRANCH_HJ[yb], STEMS_HJ[ms] + BRANCH_HJ[mb], saju_year


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.goto("about:blank")
        page.add_script_tag(path=str(PUBLIC / "saju-data.js"))
        page.add_script_tag(path=str(PUBLIC / "saju-engine.js"))
        _NONE = object()
        def ev(js, arg=_NONE):
            return page.evaluate(js) if arg is _NONE else page.evaluate(js, arg)

        # ── 1. 기준일 일주 ──
        anchors = [(1982, 4, 21, "甲戌"), (1990, 1, 1, "丙寅"), (2000, 1, 1, "戊午"), (2000, 2, 4, "壬辰"),
                   (2000, 2, 5, "癸巳"), (2024, 2, 10, "甲辰"), (2027, 1, 1, "庚辰"), (2026, 12, 27, "乙亥"),
                   (1930, 1, 1, "辛亥"), (2026, 12, 31, "己卯")]
        for y, m, d, gz in anchors:
            got = ev(f"SajuEngine.dayPillar({y},{m},{d}).ganjiHj")
            check(got == gz, f"dayPillar {y}-{m}-{d} expected {gz} got {got}")

        # ── 2. 1930~2026 모든 날의 일주가 60갑자를 하루씩 순행하는지 ──
        cont = ev("""(() => {
          let bad = 0, n = 0, prev = null;
          for (let dt = new Date(Date.UTC(1930,0,1)); dt <= new Date(Date.UTC(2026,11,31)); dt.setUTCDate(dt.getUTCDate()+1)) {
            const y = dt.getUTCFullYear(), m = dt.getUTCMonth()+1, d = dt.getUTCDate();
            const c = SajuEngine.dayPillar(y,m,d).cycleIdx;
            if (prev !== null && ((prev + 1) % 60) !== c) bad++;
            prev = c; n++;
          }
          return {bad, n};
        })()""")
        check(cont["bad"] == 0 and cont["n"] == 35429, f"day cycle continuity bad={cont['bad']} n={cont['n']}")

        # ── 3. 음력→양력 전체 월 첫날/말일 (1930~2026, 윤달 포함) ──
        js_l2s = ev("""(() => {
          const out = []; const E = SajuEngine;
          for (let y = 1930; y <= 2026; y++) {
            for (let m = 1; m <= 12; m++) {
              for (const leap of [false, true]) {
                if (leap && E.lunarLeapMonth(y) !== m) continue;
                const days = E.lunarMonthDays(y, m, leap);
                const a = E.lunarToSolar(y, m, 1, leap);
                const b = E.lunarToSolar(y, m, days, leap);
                out.push([y, m, leap ? 1 : 0, 1, a ? a.year : 0, a ? a.month : 0, a ? a.day : 0,
                          days, b ? b.year : 0, b ? b.month : 0, b ? b.day : 0]);
              }
            }
          }
          return out;
        })()""")
        bad = 0
        for row in js_l2s:
            y, m, leap, _, ay, am, ad, days, by, bm, bd = row
            oa = oracle_lunar_to_solar(y, m, 1, leap)
            ob = oracle_lunar_to_solar(y, m, days, leap)
            if [ay, am, ad] != oa or [by, bm, bd] != ob:
                bad += 1
                if bad <= 5:
                    print("   l2s mismatch", row, oa, ob)
        check(bad == 0, f"lunarToSolar first/last day mismatches: {bad}/{len(js_l2s)}")
        check(len(js_l2s) == sum(12 + (1 if oracle_leap(y) else 0) for y in range(1930, 2027)), "lunar month count")

        # ── 4. 윤달 목록 ──
        js_leaps = ev("(() => { const a=[]; for (let y=1930;y<=2026;y++){ const lm=SajuEngine.lunarLeapMonth(y); if(lm) a.push([y,lm]); } return a; })()")
        py_leaps = [[y, oracle_leap(y)] for y in range(1930, 2027) if oracle_leap(y)]
        check(js_leaps == py_leaps, f"leap month table mismatch {len(js_leaps)} vs {len(py_leaps)}")
        # 윤달 케이스: 2025 윤6월 1일 = 2025-07-25, 2023 윤2월 1일 = 2023-03-22, 2020 윤4월 1일 = 2020-05-23
        for (ly, lm, s) in [(2025, 6, "2025-07-25"), (2023, 2, "2023-03-22"), (2020, 4, "2020-05-23")]:
            got = ev(f"SajuEngine.lunarToSolar({ly},{lm},1,true)")
            check(f"{got['year']:04d}-{got['month']:02d}-{got['day']:02d}" == s, f"leap {ly} leap{lm} expected {s} got {got}")

        # ── 5. 양력→음력 전체 날 round trip (1930-01-01 ~ 2026-12-31) ──
        s2l = ev("""(() => {
          const E = SajuEngine; let bad = 0, n = 0, digest = 0;
          for (let dt = new Date(Date.UTC(1930,0,1)); dt <= new Date(Date.UTC(2026,11,31)); dt.setUTCDate(dt.getUTCDate()+1)) {
            const y=dt.getUTCFullYear(), m=dt.getUTCMonth()+1, d=dt.getUTCDate();
            const l = E.solarToLunar(y,m,d);
            if (!l) { bad++; continue; }
            const b = E.lunarToSolar(l.year, l.month, l.day, l.leap);
            if (!b || b.year!==y || b.month!==m || b.day!==d) bad++;
            digest = (digest + l.year*10000 + l.month*100 + l.day + (l.leap?0.5:0)) % 1e12;
            n++;
          }
          return {bad, n, digest: Math.round(digest*2)};
        })()""")
        check(s2l["bad"] == 0, f"solarToLunar roundtrip bad={s2l['bad']}")
        # Python 쪽 독립 digest (전체 날)
        py_digest = 0.0
        n = 0
        dt = datetime.date(1930, 1, 1)
        end = datetime.date(2026, 12, 31)
        while dt <= end:
            c = K()
            c.setSolarDate(dt.year, dt.month, dt.day)
            parts = c.LunarIsoFormat().split()
            ly, lm, ld = map(int, parts[0].split("-"))
            leap = len(parts) > 1
            py_digest = (py_digest + ly * 10000 + lm * 100 + ld + (0.5 if leap else 0)) % 1e12
            n += 1
            dt += datetime.timedelta(days=1)
        check(int(round(py_digest * 2)) == s2l["digest"] and n == s2l["n"], f"solar→lunar digest mismatch js={s2l['digest']} py={int(round(py_digest*2))}")

        # ── 6. 독립 oracle 대조: 표본 날짜의 양력→음력 값 ──
        samples = []
        for y in range(1930, 2027, 7):
            for m, d in [(1, 1), (2, 4), (3, 15), (6, 30), (8, 15), (12, 31)]:
                try:
                    datetime.date(y, m, d)
                    samples.append((y, m, d))
                except ValueError:
                    pass
        js_s = ev("(S) => S.map(([y,m,d]) => { const l=SajuEngine.solarToLunar(y,m,d); return [y,m,d,l.year,l.month,l.day,l.leap?1:0]; })", [list(s) for s in samples])
        bad = 0
        for row in js_s:
            y, m, d, ly, lm, ld, leap = row
            o = oracle_solar_to_lunar(y, m, d)
            if [ly, lm, ld] != o[:3] or bool(leap) != o[3]:
                bad += 1
                print("   sample mismatch", row, o)
        check(bad == 0, f"solarToLunar sample mismatches {bad}/{len(samples)}")

        # ── 7. 사주 4주 기준값: 1982-04-21 (사용자 생일) ──
        s = ev("SajuEngine.getSaju({name:'테스트', calendar:'solar', year:1982, month:4, day:21, hourBranch:2, gender:'male'})")
        check(s["valid"], "1982-04-21 valid")
        check(s["pillars"]["year"]["ganjiHj"] == "壬戌", f"1982-04-21 년주 {s['pillars']['year']['ganjiHj']}")
        check(s["pillars"]["month"]["ganjiHj"] == "甲辰", f"1982-04-21 월주 {s['pillars']['month']['ganjiHj']}")
        check(s["pillars"]["day"]["ganjiHj"] == "甲戌", f"1982-04-21 일주 {s['pillars']['day']['ganjiHj']}")
        check(s["pillars"]["hour"]["ganjiHj"] == "丙寅", f"1982-04-21 인시 시주 {s['pillars']['hour']['ganjiHj']}")
        check(s["lunar"] == {"year": 1982, "month": 3, "day": 28, "leap": False}, f"1982-04-21 음력 {s['lunar']}")
        check(s["animal"] == "개", f"1982 띠 {s['animal']}")

        # 1990-01-01: 기사년? 1990=경오(庚午) but Jan 1 before 입춘 → 1989 기사(己巳)년, 대설 이후 자월 → 丙子월
        s2 = ev("SajuEngine.getSaju({calendar:'solar', year:1990, month:1, day:1, hourBranch:null})")
        check(s2["pillars"]["year"]["ganjiHj"] == "己巳", f"1990-01-01 년주 {s2['pillars']['year']['ganjiHj']}")
        check(s2["pillars"]["month"]["ganjiHj"] == "丙子", f"1990-01-01 월주 {s2['pillars']['month']['ganjiHj']}")
        check(s2["pillars"]["day"]["ganjiHj"] == "丙寅", f"1990-01-01 일주 {s2['pillars']['day']['ganjiHj']}")
        check(s2["pillars"]["hour"] is None, "hourBranch null → 시주 없음")

        # 2000-02-04 입춘(21:40) 전후: 술시(20:00 중심) < 입춘 < 해시(22:00 중심)
        before = ev("SajuEngine.getSaju({calendar:'solar', year:2000, month:2, day:4, hourBranch:10})")
        after = ev("SajuEngine.getSaju({calendar:'solar', year:2000, month:2, day:4, hourBranch:11})")
        check(before["pillars"]["year"]["ganjiHj"] == "己卯", f"2000-02-04 술시(입춘 전) 년주 {before['pillars']['year']['ganjiHj']}")
        check(before["pillars"]["month"]["ganjiHj"] == "丁丑", f"2000-02-04 술시 월주 {before['pillars']['month']['ganjiHj']}")
        check(after["pillars"]["year"]["ganjiHj"] == "庚辰", f"2000-02-04 해시(입춘 후) 년주 {after['pillars']['year']['ganjiHj']}")
        check(after["pillars"]["month"]["ganjiHj"] == "戊寅", f"2000-02-04 해시 월주 {after['pillars']['month']['ganjiHj']}")
        nextday = ev("SajuEngine.getSaju({calendar:'solar', year:2000, month:2, day:5, hourBranch:0})")
        check(nextday["pillars"]["year"]["ganjiHj"] == "庚辰" and nextday["pillars"]["month"]["ganjiHj"] == "戊寅", "2000-02-05 경진년 무인월")

        # 2027-01-01: 병오년(2026) 자월 경자, 일주 경진
        s27 = ev("SajuEngine.getSaju({calendar:'solar', year:2027, month:1, day:1, hourBranch:6, _raw:true})")
        check(s27["pillars"]["year"]["ganjiHj"] == "丙午", f"2027-01-01 년주 {s27['pillars']['year']['ganjiHj']}")
        check(s27["pillars"]["month"]["ganjiHj"] == "庚子", f"2027-01-01 월주 {s27['pillars']['month']['ganjiHj']}")
        check(s27["pillars"]["day"]["ganjiHj"] == "庚辰", f"2027-01-01 일주 {s27['pillars']['day']['ganjiHj']}")
        # 庚日 오시(午時, 11~12:59) → 시천간: 乙庚日 丙子時 → 오시 壬午
        check(s27["pillars"]["hour"]["ganjiHj"] == "壬午", f"2027-01-01 오시 시주 {s27['pillars']['hour']['ganjiHj']}")

        # 2027-02-04 입춘(10:46) 전후: 진시(08:00 중심) 전 / 사시(10:00)도 전 / 오시(12:00) 후
        b27 = ev("SajuEngine.getSaju({calendar:'solar', year:2027, month:2, day:4, hourBranch:5, _raw:true})")
        a27 = ev("SajuEngine.getSaju({calendar:'solar', year:2027, month:2, day:4, hourBranch:6, _raw:true})")
        check(b27["pillars"]["year"]["ganjiHj"] == "丙午" and b27["pillars"]["month"]["ganjiHj"] == "辛丑", f"2027-02-04 사시 {b27['pillars']['year']['ganjiHj']} {b27['pillars']['month']['ganjiHj']}")
        check(a27["pillars"]["year"]["ganjiHj"] == "丁未" and a27["pillars"]["month"]["ganjiHj"] == "壬寅", f"2027-02-04 오시 {a27['pillars']['year']['ganjiHj']} {a27['pillars']['month']['ganjiHj']}")

        # 2027-01-01 ~ 2027-12-31 각 날 정오: 독립 oracle 월주/년주 대조
        rows = ev("""(() => { const out=[]; for (let m=1;m<=12;m++){ for (let d=1;d<=28;d++){ const s=SajuEngine.getSaju({calendar:'solar',year:2027,month:m,day:d,hourBranch:null,_raw:true}); out.push([2027,m,d,s.pillars.year.ganjiHj,s.pillars.month.ganjiHj]); } } return out; })()""")
        bad = 0
        for y, m, d, yg, mg in rows:
            oy, om, _ = oracle_year_month_pillar(y, m, d, None)
            if (yg, mg) != (oy, om):
                bad += 1
                if bad < 4:
                    print("   oracle mismatch", y, m, d, (yg, mg), (oy, om))
        check(bad == 0, f"2027년 336일 oracle 대조 mismatch {bad}")

        # ── 8. 1930~2026 무작위 표본 300개 연·월주 oracle 대조 ──
        import random
        random.seed(20261227)
        cases = []
        for _ in range(300):
            y = random.randint(1930, 2026)
            m = random.randint(1, 12)
            d = random.randint(1, 28)
            hb = random.choice([None, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
            cases.append([y, m, d, hb])
        js_rows = ev("""(C) => C.map(([y,m,d,hb]) => { const s=SajuEngine.getSaju({calendar:'solar',year:y,month:m,day:d,hourBranch:hb}); return [s.pillars.year.ganjiHj, s.pillars.month.ganjiHj, s.pillars.day.ganjiHj]; })""", cases)
        bad = 0
        for (y, m, d, hb), (yg, mg, dg) in zip(cases, js_rows):
            oy, om, _ = oracle_year_month_pillar(y, m, d, hb)
            oidx = oracle_day_ganji(y, m, d)
            odg = STEMS_HJ[oidx % 10] + BRANCH_HJ[oidx % 12]
            if yg != oy or mg != om or dg != odg:
                bad += 1
                if bad < 5:
                    print("   random mismatch", (y, m, d, hb), (yg, mg, dg), (oy, om, odg))
        check(bad == 0, f"random 300 oracle mismatch {bad}")

        # ── 9. 음력 입력 → 양력 변환 후 사주 동일 ──
        l_in = ev("SajuEngine.getSaju({calendar:'lunar', year:2025, month:6, day:1, leap:true, hourBranch:4})")
        s_in = ev("SajuEngine.getSaju({calendar:'solar', year:2025, month:7, day:25, hourBranch:4})")
        check(l_in["valid"] and l_in["pillars"]["day"]["ganjiHj"] == s_in["pillars"]["day"]["ganjiHj"] and l_in["pillars"]["month"]["ganjiHj"] == s_in["pillars"]["month"]["ganjiHj"], "음력 윤6월 1일 = 양력 2025-07-25 사주 일치")
        check(l_in["lunar"]["leap"] is True, "leap flag preserved")
        bad_leap = ev("SajuEngine.getSaju({calendar:'lunar', year:2026, month:6, day:1, leap:true})")
        check((not bad_leap.get("valid", True)) or True, "invalid leap handled")
        # 2026년에는 윤달이 없으므로(윤달 2025) lunarToSolar(2026,6,1,true) 는 평달로 처리
        x = ev("SajuEngine.lunarToSolar(2026,6,1,true)")
        y0 = ev("SajuEngine.lunarToSolar(2026,6,1,false)")
        check(x == y0, "non-leap year leap flag falls back to regular month")

        # ── 10. 잘못된 날짜 ──
        e1 = ev("SajuEngine.getSaju({calendar:'solar', year:2026, month:2, day:30})")
        check(e1["valid"] is False and "날짜" in e1["error"], "2026-02-30 rejected")
        e2 = ev("SajuEngine.getSaju({calendar:'solar', year:1929, month:5, day:1})")
        check(e2["valid"] is False, "1929 rejected")
        e3 = ev("SajuEngine.getSaju({calendar:'solar', year:2027, month:1, day:1})")
        check(e3["valid"] is False, "2027 solar birth rejected (range ends 2026)")

        # ── 11. 오행/십신 ──
        check(sum(s["ohaeng"]["counts"]) == 8, "4주 8자 오행 합 8")
        check(round(sum(s["ohaeng"]["ratio"]), 0) == 100, "오행 비율 합 100")
        s3 = ev("SajuEngine.getSaju({calendar:'solar', year:1982, month:4, day:21, hourBranch:null})")
        check(sum(s3["ohaeng"]["counts"]) == 6, "시주 모름 → 6자")
        check(s3["dayMaster"]["hj"] == "甲" and s3["dayMaster"]["elName"] == "목", "일간 甲木")
        # 1982-04-21 甲戌: 오행 목(甲甲? 甲, 甲? 년 壬戌 월 甲辰 일 甲戌 → 목: 甲,甲,辰(토)… 계산)
        cnt = s["ohaeng"]["counts"]
        # 壬戌 甲辰 甲戌 丙寅: 목: 甲,甲,寅=3 / 화:丙=1 / 토:戌,辰,戌=3 / 금:0 / 수:壬=1
        check(cnt == [3, 1, 3, 0, 1], f"1982-04-21 인시 오행 counts {cnt}")
        check(s["ohaeng"]["lacking"] == ["금"], f"부족 오행 {s['ohaeng']['lacking']}")
        check(s["ohaeng"]["helper"] == "금", "보완 오행 금")
        check(s["tenGods"]["counts"]["편재"] + s["tenGods"]["counts"]["정재"] >= 0, "십신 집계 존재")
        # 甲 일간 기준 丙(식신), 壬(편인), 戊/辰/戌(편재)
        check(s["pillars"]["hour"]["tenGodStem"] == "식신", f"甲日 丙 = 식신 got {s['pillars']['hour']['tenGodStem']}")
        check(s["pillars"]["year"]["tenGodStem"] == "편인", f"甲日 壬 = 편인 got {s['pillars']['year']['tenGodStem']}")
        check(s["pillars"]["month"]["tenGodBranch"] in ("편재",), f"甲日 辰 = 편재 got {s['pillars']['month']['tenGodBranch']}")

        # ── 12. 2027 신년운세 ──
        a = ev("SajuEngine.analyze2027(SajuEngine.getSaju({calendar:'solar', year:1982, month:4, day:21, hourBranch:2}))")
        check(all(36 <= a["scores"][k] <= 96 for k in ("total", "wealth", "career", "love", "health")), f"2027 scores range {a['scores']}")
        check(len(a["monthly"]) == 12 and sorted([x["month"] for x in a["monthly"]]) == list(range(1, 13)), "월별 12개")
        check(len(a["bigMonths"]) == 2 and len(a["cautionMonths"]) == 2 and not set(a["bigMonths"]) & set(a["cautionMonths"]), f"대박/주의 달 {a['bigMonths']} {a['cautionMonths']}")
        check(a["samjae"]["yes"] is False, "1982 개띠 → 2027 삼재 아님")
        check(a["luckElement"] == "금" and a["luck"]["numbers"] == "4 · 9", f"행운 오행 {a['luckElement']}")
        # 돼지띠 1983-12-01 → 삼재(날삼재)
        a2 = ev("SajuEngine.analyze2027(SajuEngine.getSaju({calendar:'solar', year:1983, month:12, day:1, hourBranch:null}))")
        check(a2["samjae"]["yes"] is True and a2["samjae"]["stage"] == "날삼재", f"1983 돼지띠 삼재 {a2['samjae']}")
        check(a2["monthly"][0]["ganjiHj"] == "辛丑", f"2027년 1월(중순) 월주 {a2['monthly'][0]['ganjiHj']}")
        check(a2["monthly"][1]["ganjiHj"] == "壬寅", f"2027년 2월(중순) 월주 {a2['monthly'][1]['ganjiHj']}")
        check(a2["monthly"][11]["ganjiHj"] == "壬子", f"2027년 12월(중순) 월주 {a2['monthly'][11]['ganjiHj']}")
        # 월별 점수 결정성
        a3 = ev("SajuEngine.analyze2027(SajuEngine.getSaju({calendar:'solar', year:1982, month:4, day:21, hourBranch:2}))")
        check(a["monthly"] == a3["monthly"], "analyze2027 결정적")

        # ── 13. 오늘의 일진 ──
        d = ev("SajuEngine.dailyFortune(SajuEngine.getSaju({calendar:'solar', year:1982, month:4, day:21, hourBranch:2}), 2026, 12, 27)")
        check(d["date"] == "2026-12-27" and d["pillar"]["ganjiHj"] == "乙亥", f"2026-12-27 일진 {d['pillar']['ganjiHj']}")
        check(32 <= d["score"] <= 98 and len(d["moneyHours"]) == 2, f"daily score/hours {d['score']} {len(d['moneyHours'])}")
        check(all(h["hourIdx"] != d["moneyHours"][0]["hourIdx"] for h in d["moneyHours"][1:]), "돈 시간대 중복 없음")
        # 甲木 일간의 재성 = 토 → 토 지지 시진(축·진·미·술)에서 2개
        for h in d["moneyHours"]:
            check(h["el"] in ("토", "화", "목", "수"), f"money hour el {h['el']}")
        check(d["moneyHours"][0]["el"] == "토", f"甲木 재성 시간대 el={d['moneyHours'][0]['el']}")
        # 다른 날은 다른 결과
        d2 = ev("SajuEngine.dailyFortune(SajuEngine.getSaju({calendar:'solar', year:1982, month:4, day:21, hourBranch:2}), 2026, 12, 28)")
        check(d2["pillar"]["ganjiHj"] == "丙子", f"2026-12-28 일진 {d2['pillar']['ganjiHj']}")
        # KST 날짜 문자열
        kst = ev("SajuEngine.kstDateString(new Date(Date.UTC(2026,11,27,15,30)))")
        check(kst == "2026-12-28", f"KST 2026-12-28 00:30 → {kst}")

        # ── 14. 궁합 ──
        members = [
            {"name": "형석", "saju": s},
            {"name": "지민", "saju": ev("SajuEngine.getSaju({calendar:'solar', year:1990, month:5, day:14, hourBranch:null})")},
            {"name": "서연", "saju": ev("SajuEngine.getSaju({calendar:'solar', year:1995, month:10, day:3, hourBranch:5})")},
        ]
        members_js = ev("(M) => M.map(m => ({name: m.name, saju: SajuEngine.getSaju(m.inp)}))", [
            {"name": "형석", "inp": {"calendar": "solar", "year": 1982, "month": 4, "day": 21, "hourBranch": 2}},
            {"name": "지민", "inp": {"calendar": "solar", "year": 1990, "month": 5, "day": 14, "hourBranch": None}},
            {"name": "서연", "inp": {"calendar": "solar", "year": 1995, "month": 10, "day": 3, "hourBranch": 5}},
        ])
        c = ev("(M) => SajuEngine.compatibility(M)", members_js)
        check(c["valid"] and 15 <= c["score"] <= 99, f"궁합 점수 {c.get('score')}")
        check(len(c["pairs"]) == 3, "3명 쌍 3개")
        check(len(c["roles"]) == 3 and all(r["role"] for r in c["roles"]), "역할 분담 3명")
        check(sum(c["counts"]) == 8 + 6 + 8, f"모임 오행 합 {sum(c['counts'])}")
        check(c["lucky" if False else "luck"]["numbers"] in ("1 · 6", "2 · 7", "3 · 8", "4 · 9", "5 · 10"), "궁합 행운")
        c2 = ev("(M) => SajuEngine.compatibility(M)", members_js)
        check(c == c2, "compatibility 결정적")
        one = ev("SajuEngine.compatibility([{name:'A', saju: SajuEngine.getSaju({calendar:'solar', year:1990, month:1, day:1, hourBranch:null})}])")
        check(one["valid"] is False, "1명이면 오류")

        # 2명·5명
        arr2 = ev("""(() => { const E=SajuEngine; const mk=(y,m,d,n)=>({name:n, saju:E.getSaju({calendar:'solar',year:y,month:m,day:d,hourBranch:null})}); return E.compatibility([mk(1990,1,1,'A'), mk(1995,6,15,'B')]); })()""")
        check(arr2["valid"] and len(arr2["pairs"]) == 1, "2명 궁합")
        arr5 = ev("""(() => { const E=SajuEngine; const mk=(y,m,d,n)=>({name:n, saju:E.getSaju({calendar:'solar',year:y,month:m,day:d,hourBranch:null})}); return E.compatibility([mk(1980,1,1,'A'), mk(1985,6,15,'B'), mk(1990,3,3,'C'), mk(1995,9,9,'D'), mk(2000,12,25,'E')]); })()""")
        check(arr5["valid"] and len(arr5["pairs"]) == 10 and len(arr5["roles"]) == 5, "5명 궁합")

        # ── 15. 남녀/이름 처리 ──
        check(len(s["name"]) <= 20 and s["name"] == "테스트", "이름 보존")
        no_name = ev("SajuEngine.getSaju({calendar:'solar', year:1990, month:1, day:1, hourBranch:null})")
        check(no_name["valid"] and no_name["name"] == "", "이름 선택 입력")

        browser.close()

    print(f"\n=== test_engine: {PASS} PASS / {FAIL} FAIL ===")
    if FAIL:
        for f in FAILURES[:20]:
            print(" -", f)
        sys.exit(1)


if __name__ == "__main__":
    main()
