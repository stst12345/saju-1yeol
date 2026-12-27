#!/usr/bin/env python3
"""saju.1yeol.com 로컬 UI 통합 테스트 (Playwright Chromium, http://127.0.0.1:PORT).

검사: 폼 제출 → 명식표·오행·풀이, 4개 탭 전환, 2027 점수 카드 5개·월별 12개,
오늘의 일진·부적 캔버스 렌더/PNG 다운로드, 궁합 계산·PNG 다운로드·공유 URL 복원,
가로 넘침 0(390px·1440px), 콘솔·pageerror 0, FAQ 5개·JSON-LD.

실행: LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu python3 tests/test_ui.py
"""
from __future__ import annotations

import functools
import http.server
import pathlib
import socketserver
import sys
import threading
import urllib.parse

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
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


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(PUBLIC))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, port


def block_ads(ctx):
    # 외부 광고 네트워크는 빈 200 응답으로 대신해 오프라인에서도 콘솔 오류가 나지 않게 한다
    for pat in ["**googlesyndication.com/**", "**doubleclick.net/**", "**googleadservices.com/**", "**googletagservices.com/**", "**adtrafficquality.google/**"]:
        ctx.route(pat, lambda route: route.fulfill(status=200, content_type="application/javascript", body=""))


def main():
    httpd, port = serve()
    base = f"http://127.0.0.1:{port}/"
    errors = []
    downloads = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR", accept_downloads=True)
        block_ads(ctx)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)[:200]))
        page.on("console", lambda m: errors.append("console: " + m.text[:200]) if m.type == "error" else None)
        page.on("download", lambda d: downloads.append(d.suggested_filename))
        page.goto(base, wait_until="load")
        page.wait_for_timeout(1200)

        check(page.title().startswith("사주"), "title")
        check(page.locator('meta[name="description"]').count() == 1, "meta description")
        check(page.locator('link[rel="canonical"]').get_attribute("href") == "https://saju.1yeol.com/", "canonical")
        check(page.locator('meta[property="og:image"]').get_attribute("content") == "https://saju.1yeol.com/og-image.png", "og:image")
        check(page.locator('script[type="application/ld+json"]').count() == 1, "JSON-LD exists")
        ld = page.evaluate("JSON.parse(document.querySelector('script[type=\"application/ld+json\"]').textContent)")
        types = [x.get("@type") for x in ld.get("@graph", [])]
        check("WebApplication" in types and "FAQPage" in types, f"JSON-LD types {types}")
        check(page.locator(".faq details").count() == 5, "FAQ 5개")
        check(page.locator('script[src*="adsbygoogle.js"]').count() == 1, "adsbygoogle loader 1회")
        check(page.locator('ins.adsbygoogle').count() == 3, "ads ins 3개")
        check(page.locator('meta[name="google-adsense-account"]').get_attribute("content") == "ca-pub-3132562341790872", "adsense account meta")

        # ── 폼 입력 → 결과 ──
        page.fill("#in-name", "형석")
        page.select_option("#in-year", "1982")
        page.select_option("#in-month", "4")
        page.select_option("#in-day", "21")
        page.select_option("#in-hour", "2")  # 인시
        page.click("#btn-submit")
        page.wait_for_selector("#saju-result .pillar")
        check(page.locator("#saju-result .pillar").count() == 4, "명식표 4기둥")
        check(page.locator("#saju-result .pillar-char").count() == 8, "8자 표시")
        result_text = page.locator("#saju-result").inner_text()
        gz = page.evaluate("SajuApp.state.saju.pillars")
        check(gz["year"]["ganjiHj"] == "壬戌" and gz["month"]["ganjiHj"] == "甲辰" and gz["day"]["ganjiHj"] == "甲戌" and gz["hour"]["ganjiHj"] == "丙寅", "1982-04-21 인시 四柱 계산")
        check("연주" in result_text and "壬" in result_text and "戌" in result_text and "丙" in result_text and "寅" in result_text, "1982-04-21 四柱 화면 표시")
        check("보완이 필요한 기운 — 금" in result_text, "부족 오행 금 안내")
        check("일간 풀이" in result_text and "일주 — 甲戌" in result_text, "일간·일주 풀이")
        check(page.locator("#saju-result .oh-row").count() == 5, "오행 5줄")
        check(page.locator("#saju-result .tg-card").count() == 5, "십신 5그룹")
        check(page.locator("#saju-result .donut").count() == 1, "도넛 차트")
        ov = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check(ov <= 0, f"데스크톱 가로 넘침 {ov}")
        check("y=1982" in page.url and "h=2" in page.url, f"URL 공유 파라미터 {page.url}")

        # ── 2027 신년운세 탭 ──
        page.click('.tab-btn[data-tab="year"]')
        page.wait_for_selector("#panel-year:not([hidden])")
        page.wait_for_timeout(300)
        check(page.locator("#year-result .score-card").count() == 5, "2027 점수 카드 5개")
        check(page.locator("#year-result .mbar").count() == 12, "월별 막대 12개")
        check(page.locator("#year-result .month-item").count() == 12, "월별 목록 12개")
        ytext = page.locator("#year-result").inner_text()
        check("삼재" in ytext and "삼재 아님" in ytext, "1982 개띠 삼재 아님 표시")
        check("행운 컬러" in ytext and "개운 포인트" in ytext, "행운 아이템")
        check(page.locator("#year-result .hl.best b").inner_text().count("월") == 2, "대박 달 2개")
        check(page.locator("#year-result .hl.worst b").inner_text().count("월") == 2, "주의 달 2개")

        # ── 오늘의 부적 탭 ──
        page.click('.tab-btn[data-tab="daily"]')
        page.wait_for_selector("#panel-daily:not([hidden])")
        page.wait_for_timeout(400)
        dtext = page.locator("#today-fortune").inner_text()
        check("오늘의 일진" in dtext and "일" in dtext, "오늘의 일진 표시")
        check(page.locator("#today-fortune .hour-card").count() == 2, "돈 붙는 시간대 2개")
        check(page.locator("#today-fortune .total-ring b").count() == 1, "오늘 점수 링")
        # 부적 캔버스가 실제로 그려졌는지(픽셀 다양성)
        nonblank = page.evaluate("""(() => {
          const c = document.querySelector('#talisman-canvas');
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          const set = new Set(); let red = 0;
          for (let i = 0; i < d.length; i += 4 * 997) { set.add(d[i] + ',' + d[i+1] + ',' + d[i+2]); if (d[i] > 130 && d[i+1] < 80 && d[i+2] < 80) red++; }
          return {w: c.width, h: c.height, colors: set.size, red};
        })()""")
        check(nonblank["w"] == 900 and nonblank["h"] == 1350 and nonblank["colors"] > 30 and nonblank["red"] > 3, f"부적 캔버스 렌더 {nonblank}")
        # 부적 종류 변경 → 캔버스 변경
        page.click('.tal-type[data-type="exam"]')
        check(page.locator('.tal-type[data-type="exam"]').get_attribute("aria-pressed") == "true", "부적 종류 전환")
        caption = page.locator("#tal-caption").inner_text()
        check("及第符" in caption, f"부적 캡션 {caption}")
        page.fill("#tal-nick", "형석")
        page.wait_for_timeout(200)
        # PNG 다운로드
        with page.expect_download() as dl:
            page.click("#talisman-download")
        d = dl.value
        check(d.suggested_filename.endswith(".png") and "시험" in d.suggested_filename, f"부적 다운로드 파일명 {d.suggested_filename}")
        dl_path = ROOT / "tests" / "_out" / "talisman_test.png"
        dl_path.parent.mkdir(exist_ok=True)
        d.save_as(str(dl_path))
        check(dl_path.stat().st_size > 30000, f"부적 PNG 크기 {dl_path.stat().st_size}")

        # ── 궁합 탭 ──
        page.click('.tab-btn[data-tab="compat"]')
        page.wait_for_selector("#panel-compat:not([hidden])")
        rows = page.locator("#compat-members .member-row")
        check(rows.count() == 2, "궁합 기본 2명")
        rows.nth(0).locator(".m-name").fill("형석")
        rows.nth(0).locator(".m-date").fill("1982-04-21")
        rows.nth(0).locator(".m-hour").select_option("2")
        rows.nth(1).locator(".m-name").fill("지민")
        rows.nth(1).locator(".m-date").fill("1990-05-14")
        page.click("#compat-add")
        check(page.locator("#compat-members .member-row").count() == 3, "참가자 추가 3명")
        r2 = page.locator("#compat-members .member-row").nth(2)
        r2.locator(".m-name").fill("서연")
        r2.locator(".m-date").fill("1995-10-03")
        page.click("#compat-submit")
        page.wait_for_selector("#compat-result:not([hidden]) .pair-card")
        check(page.locator("#compat-result .pair-card").count() == 3, "쌍별 케미 카드 3개")
        check(page.locator("#compat-result .role-card").count() == 3, "역할 분담 카드 3명")
        check(page.locator("#compat-result .total-ring b").count() == 1, "궁합 점수")
        ctext = page.locator("#compat-result").inner_text()
        check("모임 전체 오행" in ctext and "역할 분담" in ctext, "궁합 결과 섹션")
        with page.expect_download() as dl2:
            page.click("#compat-download")
        d2 = dl2.value
        check(d2.suggested_filename.startswith("궁합카드_") and d2.suggested_filename.endswith(".png"), f"궁합 카드 파일명 {d2.suggested_filename}")
        d2.save_as(str(ROOT / "tests" / "_out" / "compat_test.png"))
        share_url = page.evaluate("window.SajuApp.compatShareURL()")
        check("g=" in share_url, "궁합 공유 URL 생성")
        ov2 = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check(ov2 <= 0, f"궁합 탭 데스크톱 가로 넘침 {ov2}")

        # ── 공유 URL 복원(새 페이지) ──
        p2 = ctx.new_page()
        p2.on("pageerror", lambda e: errors.append("pageerror2: " + str(e)[:200]))
        p2.goto(share_url, wait_until="load")
        p2.wait_for_selector("#compat-result:not([hidden]) .pair-card", timeout=8000)
        check(p2.locator("#compat-result .role-card").count() == 3, "공유 URL 복원 → 역할 3명")
        check(p2.locator("#panel-compat").is_visible(), "공유 URL → 궁합 탭 열림")
        p2.close()

        # ── 사주 공유 URL 복원 ──
        p3 = ctx.new_page()
        p3.on("pageerror", lambda e: errors.append("pageerror3: " + str(e)[:200]))
        p3.goto(base + "?n=" + urllib.parse.quote("형석") + "&c=s&y=1982&m=4&d=21&h=2&g=m", wait_until="load")
        p3.wait_for_selector("#saju-result .pillar", timeout=8000)
        t3 = p3.locator("#saju-result").inner_text()
        gz3 = p3.evaluate("SajuApp.state.saju && SajuApp.state.saju.pillars.year.ganjiHj")
        check(gz3 == "壬戌" and "형석" in t3, "사주 공유 URL 복원")
        p3.close()

        # ── 모바일 390px ──
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR", is_mobile=True, has_touch=True, device_scale_factor=2)
        block_ads(mctx)
        mp = mctx.new_page()
        mp.on("pageerror", lambda e: errors.append("mobile pageerror: " + str(e)[:200]))
        mp.on("console", lambda m: errors.append("mobile console: " + m.text[:200]) if m.type == "error" else None)
        mp.goto(base + "?y=1982&m=4&d=21&h=2&g=m", wait_until="load")
        mp.wait_for_selector("#saju-result .pillar", timeout=8000)
        mp.wait_for_timeout(500)
        check(mp.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "모바일 사주 탭 가로 넘침 0")
        for tab in ["year", "daily", "compat"]:
            mp.click(f'.tab-btn[data-tab="{tab}"]')
            mp.wait_for_timeout(400)
            ovm = mp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            check(ovm <= 0, f"모바일 {tab} 탭 가로 넘침 {ovm}")
        # 모바일 부적 PNG 다운로드
        mp.click('.tab-btn[data-tab="daily"]')
        mp.wait_for_timeout(300)
        with mp.expect_download() as dlm:
            mp.click("#talisman-download")
        check(dlm.value.suggested_filename.endswith(".png"), "모바일 부적 다운로드")
        mctx.close()

        check(len(errors) == 0, f"콘솔·pageerror 0 (실제 {len(errors)}): {errors[:5]}")
        browser.close()
    httpd.shutdown()
    print(f"\n=== test_ui: {PASS} PASS / {FAIL} FAIL ===")
    if FAIL:
        for f in FAILURES[:20]:
            print(" -", f)
        sys.exit(1)


if __name__ == "__main__":
    main()
