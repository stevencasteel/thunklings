#!/usr/bin/env python3
"""Convert processed game art in assets/ to WebP (what the game loads).

    python3 tools/art/webp.py            # converts every assets/**/*.png|jpg, deletes the source
    python3 tools/art/webp.py --keep     # keep the PNG/JPG next to the WebP

RGBA art: lossy colour q=90 with lossless alpha (visually identical at game draw sizes,
~75% smaller). Opaque plates (bg): q=88.
"""
import glob, os, sys
from PIL import Image

keep = '--keep' in sys.argv
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets')
before = after = 0
for f in sorted(glob.glob(os.path.join(root, '**', '*.png'), recursive=True) + glob.glob(os.path.join(root, '**', '*.jpg'), recursive=True)):
    im = Image.open(f)
    out = f.rsplit('.', 1)[0] + '.webp'
    if im.mode in ('RGBA', 'LA', 'P'):
        im.convert('RGBA').save(out, 'WEBP', quality=90, method=6, alpha_quality=100)
    else:
        im.convert('RGB').save(out, 'WEBP', quality=88, method=6)
    before += os.path.getsize(f); after += os.path.getsize(out)
    if not keep:
        os.remove(f)
print(f'{before // 1024} KB -> {after // 1024} KB')
