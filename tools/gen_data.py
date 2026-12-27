#!/usr/bin/env python3
"""사주 엔진 정적 데이터 생성기 → public/saju-data.js

- 24절기(절입) 시각: ephem(DE405)으로 태양의 황경(겉보기, of date)이 목표 각도가 되는 순간을
  이분법으로 구해 KST(+09:00)로 적는다. 1929~2027년 99년 × 24개 = 2,376개.
- 음력↔양력 테이블: korean_lunar_calendar 0.4.0(KARI 음양력 데이터, 1000~2050)에서
  1928~2027년(100년) 구간의 비트필드만 추출.

실행: python3 tools/gen_data.py   (ephem, korean_lunar_calendar 필요)
"""
from __future__ import annotations

import datetime
import json
import math
import pathlib

import ephem
from korean_lunar_calendar import KoreanLunarCalendar as K

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "saju-data.js"

# 소한(285°)부터 동지(270°)까지 황경 15° 간격. 짝수 인덱스 = 절(월주 경계), 홀수 = 중기.
TERMS = [
    ("소한", 285, 1, 5), ("대한", 300, 1, 20), ("입춘", 315, 2, 4), ("우수", 330, 2, 19),
    ("경칩", 345, 3, 6), ("춘분", 0, 3, 20), ("청명", 15, 4, 5), ("곡우", 30, 4, 20),
    ("입하", 45, 5, 6), ("소만", 60, 5, 21), ("망종", 75, 6, 6), ("하지", 90, 6, 21),
    ("소서", 105, 7, 7), ("대서", 120, 7, 23), ("입추", 135, 8, 7), ("처서", 150, 8, 23),
    ("백로", 165, 9, 8), ("추분", 180, 9, 23), ("한로", 195, 10, 8), ("상강", 210, 10, 23),
    ("입동", 225, 11, 7), ("소설", 240, 11, 22), ("대설", 255, 12, 7), ("동지", 270, 12, 22),
]
TERM_BASE = 1929
TERM_END = 2027
LUNAR_BASE = 1928
LUNAR_END = 2027
KST = datetime.timedelta(hours=9)


def sun_lon(d):
    s = ephem.Sun(d)
    return math.degrees(ephem.Ecliptic(ephem.Equatorial(s.ra, s.dec, epoch=d), epoch=d).lon)


def find_term(year, deg, gm, gd):
    lo = ephem.Date((year, gm, gd, 0, 0, 0)) - 4
    hi = lo + 8
    f = lambda d: ((sun_lon(d) - deg + 180) % 360) - 180
    while f(lo) > 0:
        lo -= 1
    while f(hi) < 0:
        hi += 1
    for _ in range(60):
        mid = (lo + hi) / 2
        if f(lo) * f(mid) <= 0:
            hi = mid
        else:
            lo = mid
    dt = ephem.Date((lo + hi) / 2).datetime() + KST
    return dt


def main():
    rows = []
    for y in range(TERM_BASE, TERM_END + 1):
        row = []
        for name, deg, mm, dd in TERMS:
            dt = find_term(y, deg, mm, dd)
            assert dt.year == y, (y, name, dt)
            # 소수점 이하 분은 반올림 (초 단위 정밀도는 사주 계산에 불필요)
            if dt.second >= 30:
                dt += datetime.timedelta(minutes=1)
            row.append(dt.strftime("%m%d%H%M"))
        rows.append("".join(row))

    data = K.KOREAN_LUNAR_DATA
    lunar = [data[y - 1000] for y in range(LUNAR_BASE, LUNAR_END + 1)]

    out = ROOT / "public" / "saju-data.js"
    body = (
        "/* 자동 생성 — tools/gen_data.py. 직접 수정하지 마세요.\n"
        "   terms: 1929~2027년 24절기 시각(KST, MMDDHHMM 8자리 × 24개/년, 소한→동지 순)\n"
        "   lunar: 1928~2027년 KARI 음양력 비트필드(korean_lunar_calendar 0.4.0) */\n"
        "window.SAJU_DATA = "
        + json.dumps({"termBase": TERM_BASE, "lunarBase": LUNAR_BASE, "terms": rows, "lunar": lunar},
                     ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    out.write_text(body, encoding="utf-8")
    print(f"wrote {out} ({len(body)} bytes) terms {TERM_BASE}~{TERM_END} lunar {LUNAR_BASE}~{LUNAR_END}")
    print("check 2024 입춘", rows[2024 - TERM_BASE][2 * 2:2 * 2 + 8], "2025 입춘", rows[2025 - TERM_BASE][4:12])


if __name__ == "__main__":
    main()
