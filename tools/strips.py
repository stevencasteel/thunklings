import numpy as np
from PIL import Image
im = np.asarray(Image.open('raw/ledges.jpg').convert('RGB')).astype(np.float32)
r,g,b = im[...,0],im[...,1],im[...,2]; mx=np.maximum(r,b); gr=g-mx
alpha = 1.0 - np.clip((gr-40)/60.0,0,1); alpha[(g>120)&(gr>100)]=0
g2 = np.where(gr>0, np.minimum(g, mx+8), g)
rgba = np.dstack([r,g2,b,alpha*255])
prof = alpha.mean(1)
rows = prof > 0.25
bands=[]; start=None
for y,v in enumerate(rows):
    if v and start is None: start=y
    if not v and start is not None: bands.append((start,y)); start=None
if start is not None: bands.append((start,len(rows)))
bands=[bd for bd in bands if bd[1]-bd[0]>40]
print('bands', bands, im.shape)
def extend(b0,b1):
    # include hanging tendrils / sparse rows around the band
    y0=b0
    while y0>0 and prof[y0-1]>0.02: y0-=1
    y1=b1
    while y1<len(prof) and prof[y1]>0.02: y1+=1
    return y0,y1
def seamless(a, o):
    w=a.shape[1]; out=a[:, :w-o].copy()
    wt=np.linspace(0,1,o)[None,:,None]
    out[:, :o] = a[:, w-o:]*(1-wt) + a[:, :o]*wt
    return out
names=['ledge','floor']
for name,(b0,b1),th in zip(names, bands[:2], [112, 220]):
    y0,y1 = extend(b0,b1)
    a = rgba[y0:y1, 40:-40]
    a = seamless(a, 300)
    img = Image.fromarray(a.clip(0,255).astype(np.uint8),'RGBA')
    tw = round(img.width*th/img.height)
    img = img.resize((tw,th), Image.LANCZOS)
    img.save(f'out/{name}.png', optimize=True)
    print(name, (y0,y1), img.size)
    img.resize((tw//3, th//3)).save(f'cs_{name}.png')
