#!/usr/bin/env python3
"""og-image.png (1200x630) 생성 — 한지 배경 · 주사 도장 · 먹색 타이틀."""
import pathlib, random
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "og-image.png"
SERIF = "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf"
SANS = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
W, H = 1200, 630
img = Image.new("RGB", (W, H), "#f3e6c4")
d = ImageDraw.Draw(img)
# 한지 그라데이션
for y in range(H):
    t = y / H
    r = int(246 - 24 * t); g = int(236 - 32 * t); b = int(208 - 48 * t)
    d.line([(0, y), (W, y)], fill=(r, g, b))
random.seed(1227)
for _ in range(1500):
    x = random.randint(0, W); y = random.randint(0, H); a = random.randint(0, 30)
    d.point((x, y), fill=(150 - a, 110 - a, 50))
# 테두리
d.rectangle([26, 26, W - 26, H - 26], outline="#b3261e", width=6)
d.rectangle([40, 40, W - 40, H - 40], outline="#b8892c", width=2)
# 도장
d.rounded_rectangle([92, 110, 272, 290], radius=22, fill="#b3261e")
f_seal = ImageFont.truetype(SERIF, 116)
tw = d.textbbox((0, 0), "柱", font=f_seal)
d.text((182 - (tw[2] - tw[0]) / 2, 200 - (tw[3] - tw[1]) / 2 - tw[1]), "柱", font=f_seal, fill="#fbf0d6")
# 텍스트
f_k = ImageFont.truetype(SANS, 30)
f_h = ImageFont.truetype(SERIF, 92)
f_s = ImageFont.truetype(SANS, 36)
f_u = ImageFont.truetype(SANS, 30)
d.text((310, 96), "2027 丁未年 · 무료 만세력 · 신년운세", font=f_k, fill="#8f1d16")
d.text((304, 142), "사주 1열", font=f_h, fill="#2b2118")
d.text((308, 300), "내 사주팔자와 2027년 운의 지도", font=f_s, fill="#4a3623")
d.text((308, 358), "사주팔자 · 오행 · 십신  |  2027 신년운세 · 월별운세 · 삼재", font=f_k, fill="#5f4c37")
d.text((308, 404), "오늘의 일진 · 전통 부적 PNG  |  2~5인 궁합", font=f_k, fill="#5f4c37")
# 하단 점 장식
for i, c in enumerate(["#2f7d4f", "#c0392b", "#c79a3a", "#8f8164", "#1f3a5f"]):
    d.ellipse([308 + i * 46, 486, 308 + i * 46 + 30, 516], fill=c)
d.text((308, 540), "saju.1yeol.com", font=f_u, fill="#7a4a12")
img.save(OUT, "PNG", optimize=True)
print("wrote", OUT, img.size)
