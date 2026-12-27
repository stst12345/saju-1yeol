# 🔮 사주 1열 — saju.1yeol.com

2027 정미년(丁未年) 신년운세 · 만세력(사주팔자) · 오늘의 일진과 전통 부적 · 2~5인 궁합을 제공하는 **완전 무료·무서버 정적 웹서비스**입니다.
모든 계산은 브라우저(JavaScript) 안에서만 이뤄지며, 외부 유료 API·서버·D1을 쓰지 않습니다.

- 라이브: https://saju.1yeol.com/
- 배포: Cloudflare Pages 프로젝트 `saju-1yeol` (Git 연결 `stst12345/saju-1yeol`, 출력 폴더 `public/`, 빌드 명령 없음)

## 탭 4개

| 탭 | 내용 |
|---|---|
| ① 내 사주팔자 | 양력/음력(윤달) · 출생시간(시진·모름) 입력 → 4주 8자 명식표, 오행 분포(도넛·막대), 부족/과다 기운 진단과 색·음식·방위·습관, 십신 요약, 일간·일주 풀이 |
| ② 2027 신년운세 | 丁未年 총운·재물운·직장/사업운·연애/가정운·건강운 점수와 해석, 삼재(띠 기준), 1~12월 월별 점수·대박 달/주의 달, 행운 컬러·숫자·방위·개운 포인트 |
| ③ 오늘의 부적 | KST 오늘 일진(일진 점수·돈 붙는 시간대 2개·한줄 처방) + 전통 괴황지 부적 5종(재물·건강·인연·시험·화평)을 canvas로 직접 렌더한 900×1350 PNG 저장/공유 |
| ④ 궁합 | 2~5명 생년월일 입력 → 케미 점수(쌍별·전체), 모임 오행 분포와 부족 오행, 역할 분담, 결과 카드 PNG 저장, URL 쿼리스트링으로 결과 복원 |

## 만세력 엔진 (`public/saju-engine.js`)

- **음력↔양력**: `korean_lunar_calendar` 0.4.0(KARI 음양력 데이터, 1000~2050)에서 1928~2027년 비트필드 100개년만 내장 (`public/saju-data.js`).
- **24절기(절입 시각, KST)**: `ephem`(DE405)으로 태양 겉보기 황경이 285°(소한)…270°(동지)가 되는 순간을 이분법으로 계산해 1929~2027년 2,376개를 분 단위로 내장 (`tools/gen_data.py`).
- **사주 4주**
  - 연주: 입춘(황경 315°) 기준으로 해가 바뀜
  - 월주: 12절(짝수 인덱스: 소한·입춘·경칩…) 기준, 연간에 따라 월간 결정(五虎遁)
  - 일주: 줄리안데이 `(JDN + 49) % 60` — 2000-01-01 戊午 기준 검증
  - 시주: 시진 기준(子時부터), 일간에 따라 시간 결정(五鼠遁)
  - 절입 경계 판정은 입력 시진의 가운데 시각(자시 00:30, 축시 02:00 … 해시 22:00), 시간 모름은 정오 12:00 기준
- **오행·십신**: 8글자(시간 모름이면 6글자) 오행 개수·비율, 부족/과다, 일간 기준 십신 집계
- 알려진 한계: 절입 시각은 ±1분 근사(분 단위 반올림), 자시는 자정(조자시) 기준, 시진 경계 출생자는 월주가 달라질 수 있음 — 하단 안내·FAQ에 표기.

## 검증

```bash
# 엔진 단위 테스트 (Playwright Chromium에서 JS 실행; KARI·ephem·JDN 독립 기준 대조)
LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu python3 tests/test_engine.py
# UI 통합 테스트 (로컬 http 서버 + Playwright)
LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu python3 tests/test_ui.py
```

`tests/test_engine.py`는 ① 1930~2026 **35,429일 전부** 음력↔양력 왕복 + KARI 전체 날짜 digest 대조, ② 1930~2026 음력 1,200여 개 월 첫날·말일 양력 변환, ③ 윤달 목록, ④ 일주 60갑자 연속성, ⑤ 1982-04-21·1990-01-01·2000-02-04 입춘 전후·2027-01-01·2027-02-04 입춘 전후 등 기준일, ⑥ 2027년 336일 + 무작위 300건 연·월·일주 oracle 대조, ⑦ 2027 신년운세·일진·궁합 결정성 등을 검사합니다.

## 데이터 재생성

```bash
pip install ephem korean_lunar_calendar   # 이미 설치돼 있으면 생략
python3 tools/gen_data.py                 # public/saju-data.js 재생성
python3 tools/gen_og.py                   # public/og-image.png 재생성
```

## 광고

애드센스 게시자 `ca-pub-3132562341790872` 전용 슬롯 3개(상단 디스플레이·중간 인아티클·하단 디스플레이)가 `public/index.html`에 들어 있습니다. `unfilled` 이면 `.ad-wrap:has(ins.adsbygoogle[data-ad-status="unfilled"])` 규칙으로 빈 영역을 접습니다.

## 폴더

```
public/   정적 배포 루트 (index.html, style.css, app.js, saju-engine.js, saju-content.js, saju-canvas.js, saju-data.js, og-image.png, robots.txt, sitemap.xml, _headers, favicon.svg)
tools/    gen_data.py, gen_og.py
tests/    test_engine.py, test_ui.py
```
