# Генерує іконки додатка: python tools/make_icons.py
import math
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
OUT.mkdir(exist_ok=True)
S = 1024  # малюємо великим, потім зменшуємо


def draw():
    img = Image.new("RGB", (S, S), "#0f766e")
    d = ImageDraw.Draw(img)
    # легкий градієнт
    for y in range(S):
        t = y / S
        c = (int(15 + 10 * t), int(118 - 40 * t), int(110 - 30 * t))
        d.line([(0, y), (S, y)], fill=c)
    cx, cy, r = S / 2, S * 0.56, S * 0.33
    w = int(S * 0.075)
    # дуга спідометра
    d.arc([cx - r, cy - r, cx + r, cy + r], start=150, end=390, fill="white", width=w)
    # поділки
    for i in range(7):
        a = math.radians(150 + i * 40)
        r1, r2 = r * 0.70, r * 0.82
        d.line([(cx + r1 * math.cos(a), cy + r1 * math.sin(a)),
                (cx + r2 * math.cos(a), cy + r2 * math.sin(a))], fill="white", width=int(S * 0.025))
    # стрілка
    a = math.radians(300)
    tip = (cx + r * 0.72 * math.cos(a), cy + r * 0.72 * math.sin(a))
    d.line([(cx, cy), tip], fill="#ffd166", width=int(S * 0.05))
    rr = S * 0.065
    d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill="white")
    # «Kč» внизу
    bw, bh = S * 0.30, S * 0.12
    by = cy + r * 0.50
    d.rounded_rectangle([cx - bw / 2, by, cx + bw / 2, by + bh], radius=bh / 2, fill="#ffd166")
    return img


img = draw()
for size in (180, 192, 512):
    img.resize((size, size), Image.LANCZOS).save(OUT / f"icon-{size}.png", optimize=True)
print("ok", OUT)
