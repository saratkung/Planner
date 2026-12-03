"""สร้างไอคอนแอป "หิ้วของ" (hiw/icons) จากภาพสติกเกอร์ hiw/icons/source.jpg

- ไอคอนทั่วไป (favicon, 192, 512): ตัดพื้นขาวนอกวงกลมออกให้โปร่งใส (เก็บขอบขาวของสติกเกอร์ไว้นิดหน่อย)
- apple-touch-icon: สี่เหลี่ยมพื้นขาว (iOS ตัดมุมโค้งให้เอง)
- maskable: ย่อให้อยู่ในพื้นที่ปลอดภัย (วงกลม 80%) บนพื้นขาว

วิธีใช้:  python3 tools/make_hiw_icons.py   (ต้องมี Pillow)
เปลี่ยนรูป: แทนที่ hiw/icons/source.jpg (สี่เหลี่ยมจัตุรัส พื้นขาว) แล้วรันใหม่ · อย่าลืมเปลี่ยน VERSION ใน hiw/sw.js
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

DIR = Path(__file__).resolve().parent.parent / "hiw" / "icons"
SRC = DIR / "source.jpg"


def cutout(img):
    """พื้นขาวที่ต่อจากมุมภาพ → โปร่งใส"""
    rgb = img.convert("RGB")
    w, h = rgb.size
    marker = (255, 0, 255)
    flood = rgb.copy()
    for xy in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        ImageDraw.floodfill(flood, xy, marker, thresh=40)
    bg = Image.new("L", (w, h), 0)
    bp, fp = bg.load(), flood.load()
    for y in range(h):
        for x in range(w):
            if fp[x, y] == marker:
                bp[x, y] = 255
    keep = Image.eval(bg, lambda v: 255 - v)
    keep = keep.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(1.5))  # ขอบขาวสติกเกอร์บาง ๆ + ขอบเนียน
    out = rgb.convert("RGBA")
    out.putalpha(keep)
    return out


def main():
    src = Image.open(SRC).convert("RGB")
    S = 1024
    src = src.resize((S, S), Image.LANCZOS)
    any_icon = cutout(src)
    for size, name in [(512, "icon-512.png"), (192, "icon-192.png"), (64, "favicon-64.png")]:
        any_icon.resize((size, size), Image.LANCZOS).save(DIR / name, optimize=True)
    src.resize((180, 180), Image.LANCZOS).save(DIR / "apple-touch-icon.png", optimize=True)
    # maskable: ภาพกว้าง ~94% ของด้าน → ย่อเหลือ 82% ให้อยู่ในวงกลมปลอดภัย
    m = Image.new("RGB", (S, S), (255, 255, 255))
    k = int(S * 0.82)
    m.paste(src.resize((k, k), Image.LANCZOS), ((S - k) // 2, (S - k) // 2))
    m.resize((512, 512), Image.LANCZOS).save(DIR / "icon-maskable-512.png", optimize=True)
    print("done:", ", ".join(p.name for p in sorted(DIR.glob("*.png"))))


if __name__ == "__main__":
    main()
