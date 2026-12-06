# Makes every PNG in icons/ small enough for Asterisk before the catalog is built:
# square 256 x 256 pixels, saved as compactly as PNG allows, and smaller still if a picture
# is heavy. The originals in icons/ are left untouched; the shrunk copies go to out/icons-src/.
# Run by .github/workflows/icons.yml; locally: python3 scripts/icons-shrink.py
import os, shutil, sys
from PIL import Image

SRC, OUT = "icons", os.path.join("out", "icons-src")
MAX_BYTES = 100 * 1024

shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(OUT, exist_ok=True)
if not os.path.isdir(SRC):
    print("No icons/ folder."); sys.exit(0)

def save(im, path, colors=None):
    pic = im.quantize(colors, method=Image.Quantize.FASTOCTREE) if colors else im
    pic.save(path, "PNG", optimize=True)
    return os.path.getsize(path)

for name in sorted(os.listdir(SRC)):
    src = os.path.join(SRC, name)
    if name == "list.txt":
        shutil.copy(src, os.path.join(OUT, name)); continue
    if not name.lower().endswith(".png") or name.startswith("."):
        continue
    try:
        im = Image.open(src).convert("RGBA")
    except Exception as e:
        print(f"::warning::Skipped {name}: not a picture ({e})"); continue
    w, h = im.size
    # square it (centre crop) so every icon sits the same way in its rounded badge
    if w != h:
        s = min(w, h); im = im.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s))
    before = os.path.getsize(src)
    dst = os.path.join(OUT, name)
    size = None
    for px, colors in [(256, None), (256, 256), (192, 256), (128, 256), (96, 128)]:
        pic = im if im.size[0] <= px else im.resize((px, px), Image.LANCZOS)
        size = save(pic, dst, colors)
        if size <= MAX_BYTES:
            break
    print(f"{name}: {before // 1024} KB -> {size // 1024} KB")
