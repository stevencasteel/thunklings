"""Chroma-key a green-screen sprite sheet, split into sprites, sort row-major, resize.
usage: sheet.py in.png outdir name1,name2,... target_h [min_area_frac]
Names map to sprites in reading order (rows top->bottom, then left->right).
"""
import sys, os
import numpy as np
from PIL import Image
from scipy import ndimage

src, outdir, names, target_h = sys.argv[1], sys.argv[2], sys.argv[3].split(','), int(sys.argv[4])
min_frac = float(sys.argv[5]) if len(sys.argv) > 5 else 0.15
os.makedirs(outdir, exist_ok=True)

im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
mx = np.maximum(r, b)
greenness = g - mx                      # >0 means green dominates
# soft alpha: fully transparent when strongly green, opaque when not green
alpha = 1.0 - np.clip((greenness - 40) / 60.0, 0, 1)
alpha[(g > 120) & (greenness > 100)] = 0
# despill: clamp green to max(r,b) where it's leaking
spill = greenness > 0
g2 = np.where(spill, np.minimum(g, mx + 8), g)
rgb = np.stack([r, g2, b], -1)

mask = alpha > 0.5
mask = ndimage.binary_opening(mask, iterations=2)
lab, n = ndimage.label(ndimage.binary_dilation(mask, iterations=6))
objs = ndimage.find_objects(lab)
areas = ndimage.sum(mask, lab, range(1, n + 1))
big = max(areas)
cands = [(objs[i], areas[i]) for i in range(n) if areas[i] > big * min_frac]
# row clustering by vertical center
cands.sort(key=lambda o: (o[0][0].start + o[0][0].stop) / 2)
rows, cur, last = [], [], None
for sl, a in cands:
    cy = (sl[0].start + sl[0].stop) / 2
    h = sl[0].stop - sl[0].start
    if last is not None and cy - last > h * 0.5:
        rows.append(cur); cur = []
    cur.append(sl); last = cy
rows.append(cur)
ordered = [sl for row in rows for sl in sorted(row, key=lambda s: s[1].start)]
row_of = [ri for ri, row in enumerate(rows) for _ in row]
row_ref = {}
print(f'found {len(ordered)} sprites in {len(rows)} rows: {[len(r) for r in rows]}')

ref_h = None
rgba = np.dstack([rgb, alpha * 255]).clip(0, 255).astype(np.uint8)
for i, sl in enumerate(ordered):
    name = names[i] if i < len(names) else f'extra{i}'
    if name == '_':
        continue
    ys, xs = sl
    pad = 4
    y0, y1 = max(0, ys.start - pad), min(rgba.shape[0], ys.stop + pad)
    x0, x1 = max(0, xs.start - pad), min(rgba.shape[1], xs.stop + pad)
    crop = rgba[y0:y1, x0:x1].copy()
    # keep only this component (drop neighbours that poke into the box)
    keep = (lab[y0:y1, x0:x1] == lab[(ys.start + ys.stop) // 2, (xs.start + xs.stop) // 2]) | (lab[y0:y1, x0:x1] == 0)
    crop[..., 3] = np.where(keep, crop[..., 3], 0)
    img = Image.fromarray(crop, 'RGBA')
    bbox = img.getbbox()
    img = img.crop(bbox)
    if ref_h is None: ref_h = img.height
    k = target_h / ref_h
    if os.environ.get('FIT'): k = target_h / max(img.width, img.height)
    if os.environ.get('ROWFIT'):
        ri = row_of[i]
        if ri not in row_ref: row_ref[ri] = max(img.width, img.height)
        k = target_h / row_ref[ri]
    th = max(1, round(img.height * k))
    tw = max(1, round(img.width * k))
    img = img.resize((tw, th), Image.LANCZOS)
    img.save(os.path.join(outdir, name + '.png'), optimize=True)
    print(name, img.size, 'src', bbox)
