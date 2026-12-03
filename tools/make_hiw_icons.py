"""วาดไอคอนแอป "หิ้วของ" (hiw/icons): ถุงช้อปปิ้งสีขาวบนพื้นไล่สีชมพูซากุระ → ม่วง

วิธีใช้:  python3 tools/make_hiw_icons.py   (ต้องมี Pillow)
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / "hiw" / "icons"
S = 1024


def gradient(size, c1, c2):
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * (size - 1))
            px[x, y] = tuple(int(a + (b - a) * t) for a, b in zip(c1, c2))
    return img


def art(full_bleed=False):
    base = gradient(S, (242, 120, 160), (91, 75, 196)).convert("RGBA")
    d = ImageDraw.Draw(base)
    # วงแสงด้านบน
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([S * 0.1, -S * 0.35, S * 1.1, S * 0.45], fill=(255, 255, 255, 46))
    base = Image.alpha_composite(base, glow.filter(ImageFilter.GaussianBlur(60)))
    k = 0.78 if full_bleed else 1.0  # ไอคอน maskable: ย่อให้อยู่ในพื้นที่ปลอดภัย
    cx, cy = S / 2, S / 2 + 30 * k

    def P(x, y):
        return (cx + x * k, cy + y * k)

    # เงาถุง
    sh = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([*P(-250, -150), *P(250, 300)], radius=int(60 * k), fill=(30, 20, 70, 110))
    sh = sh.filter(ImageFilter.GaussianBlur(30))
    base = Image.alpha_composite(base, sh.transform((S, S), Image.AFFINE, (1, 0, 0, 0, 1, -24)))
    d = ImageDraw.Draw(base)
    # หูถุง
    w = int(46 * k)
    d.arc([*P(-130, -330), *P(130, -60)], start=180, end=360, fill=(255, 255, 255, 255), width=w)
    d.line([P(-130, -195), P(-130, -120)], fill=(255, 255, 255), width=w)
    d.line([P(130, -195), P(130, -120)], fill=(255, 255, 255), width=w)
    # ตัวถุง
    d.rounded_rectangle([*P(-250, -170), *P(250, 290)], radius=int(64 * k), fill=(255, 255, 255, 255))
    # หัวใจ / ซากุระกลางถุง: วงกลม 5 กลีบ
    import math
    for i in range(5):
        a = math.radians(-90 + i * 72)
        x, y = 70 * math.cos(a), 70 * math.sin(a) + 70
        d.ellipse([*P(x - 62, y - 62), *P(x + 62, y + 62)], fill=(242, 120, 160))
    d.ellipse([*P(-42, 28), *P(42, 112)], fill=(227, 178, 60))
    return base


def rounded(img, r=0.22):
    s = img.size[0]
    m = Image.new("L", (s, s), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * r), fill=255)
    out = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    out.paste(img, (0, 0), m)
    return out


OUT.mkdir(parents=True, exist_ok=True)
a = art()
rounded(a).resize((512, 512), Image.LANCZOS).save(OUT / "icon-512.png")
rounded(a).resize((192, 192), Image.LANCZOS).save(OUT / "icon-192.png")
rounded(a).resize((64, 64), Image.LANCZOS).save(OUT / "favicon-64.png")
a.convert("RGB").resize((180, 180), Image.LANCZOS).save(OUT / "apple-touch-icon.png")  # iOS ตัดมุมให้เอง
art(full_bleed=True).convert("RGB").resize((512, 512), Image.LANCZOS).save(OUT / "icon-maskable-512.png")
print("saved to", OUT)
