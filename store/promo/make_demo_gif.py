"""Builds store/promo/demo.gif from the anonymized store screenshots.
Usage: python3 store/promo/make_demo_gif.py .   (run from the repo root)"""
import sys, os
from PIL import Image, ImageDraw, ImageFont

repo = sys.argv[1]
img = lambda n: Image.open(os.path.join(repo, 'store/images', n)).convert('RGB')
out_dir = os.path.join(repo, 'store/promo'); os.makedirs(out_dir, exist_ok=True)

W, H = 800, 560          # frame: 800x480 picture + 80px caption band
PIC_H = 480
S = W / 1280             # screenshot scale
NAVY = (27, 54, 93); WHITE = (255, 255, 255); GOLD = (244, 196, 48)
F = '/System/Library/Fonts/Avenir Next.ttc'
font = lambda size, idx: ImageFont.truetype(F, size, index=idx)
BOLD, DEMI, MED, REG = 0, 2, 5, 7

frames, durs = [], []
def add(im, ms): frames.append(im); durs.append(ms)

def caption(text, sub=None):
    band = Image.new('RGB', (W, H - PIC_H), NAVY)
    d = ImageDraw.Draw(band)
    if sub:
        d.text((W // 2, 26), text, font=font(26, DEMI), fill=WHITE, anchor='mm')
        d.text((W // 2, 58), sub, font=font(17, MED), fill=(200, 214, 232), anchor='mm')
    else:
        d.text((W // 2, 40), text, font=font(27, DEMI), fill=WHITE, anchor='mm')
    return band

def frame(shot, cap, box=(0, 0, 1280, 768), cursor=None, ring=None):
    """box: 5:3 crop of the screenshot; cursor/ring in screenshot coords."""
    pic = shot.copy(); crop_top = 0
    d = ImageDraw.Draw(pic)
    if ring:
        x0, y0, x1, y1 = ring
        d.rounded_rectangle((x0, y0 - crop_top, x1, y1 - crop_top), radius=10, outline=GOLD, width=6)
    if cursor:
        x, y = cursor[0], cursor[1] - crop_top
        k = 1.5 * (box[2] - box[0]) / W   # same on-screen size whatever the crop
        arrow = [(0, 0), (0, 17), (4, 13), (7, 20), (10, 19), (7, 12), (12, 12)]
        pts = [(x + px * k, y + py * k) for px, py in arrow]
        d.polygon(pts, fill=(20, 20, 20), outline=WHITE)
        d.line(pts + [pts[0]], fill=WHITE, width=2)
    pic = pic.crop(box).resize((W, PIC_H), Image.LANCZOS)
    f = Image.new('RGB', (W, H), NAVY)
    f.paste(pic, (0, 0)); f.paste(cap, (0, PIC_H))
    return f

def title_card(lines, ms):
    f = Image.new('RGB', (W, H), NAVY); d = ImageDraw.Draw(f)
    y = H // 2 - (len(lines) - 1) * 30
    for text, size, idx, color in lines:
        d.text((W // 2, y), text, font=font(size, idx), fill=color, anchor='mm'); y += 62
    add(f, ms)

# 1. Hook: the questions people actually ask, one at a time, then the answer
qs = [("How did that competitor actually do?", 34, BOLD, WHITE),
      ("How did this judge rank the chamber?", 34, BOLD, WHITE),
      ("Why didn’t they break?", 34, BOLD, WHITE)]
sub = ("Your ballots show your judges. This shows everyone’s.", 23, MED, GOLD)
blank = (" ", 34, BOLD, WHITE)
for n in range(1, 4):
    title_card(qs[:n] + [blank] * (3 - n) + [(" ", 21, MED, GOLD)], 1100)
title_card(qs + [sub], 2400)

# 2. Results page: click "Show for everyone", ranks appear line by line
s1 = img('screenshot-1-judge-ranks.png')
BG = (250, 250, 250)
lines = [417, 449, 480, 511, 543, 575, 606, 637, 669, 701, 732]
def masked(n_visible):
    im = s1.copy(); d = ImageDraw.Draw(im)
    top = 400 if n_visible == 0 else lines[n_visible - 1] + 16
    if n_visible < len(lines):
        d.rectangle((352, top, 882, 752), fill=BG)
    return im
cap = caption("One click on any Congress results page")
B1 = (30, 100, 1110, 748); Z1 = (345, 392, 945, 752)
add(frame(masked(0), cap, B1, cursor=(300, 150)), 900)
add(frame(masked(0), cap, B1, cursor=(250, 140), ring=(160, 116, 328, 158)), 800)
for n in range(1, len(lines) + 1):
    add(frame(masked(n), caption("Everyone’s ranks, judge by judge"), B1, cursor=(250, 140)), 140)
add(frame(s1, caption("Everyone’s ranks, judge by judge"), B1), 1200)
add(frame(s1, caption("Every session, every judge, every rank",
                      "P = parliamentarian  ·  colors show good and bad ranks"), Z1), 3200)

# 3. By judge
s2 = img('screenshot-2-by-judge.png')
add(frame(s2, caption("See how each judge ranked the chamber", "and how much they agreed with the other judges"),
          box=(50, 30, 900, 540), ring=(64, 180, 598, 208)), 3200)

# 4. Pairings prep + paradigm hover
s3 = img('screenshot-3-pairings-prep.png')
add(frame(s3, caption("Prep for your judges before the round", "Hover a name to read their paradigm"),
          box=(40, 170, 940, 710), cursor=(280, 662)), 3400)

# 5. Compare
s4 = img('screenshot-4-compare.png')
add(frame(s4, caption("Track your season and compare", "Judges you've had before, head-to-head in the same chamber"), (50, 0, 890, 504)), 3200)

# 6. End card
title_card([("Congress Ballot Reader for Tabroom", 34, BOLD, WHITE),
            ("Free on the Chrome Web Store", 26, DEMI, GOLD),
            ("Search: Congress Ballot Reader", 22, MED, WHITE),
            ("Works in Chrome, Edge and Brave  ·  Nothing leaves your browser", 17, MED, (200, 214, 232))], 3500)

# One shared palette keeps the GIF small and avoids color flicker between frames
sheet = Image.new('RGB', (W // 2, (H // 2) * len(frames)))
for i, f in enumerate(frames): sheet.paste(f.resize((W // 2, H // 2)), (0, (H // 2) * i))
pal = sheet.quantize(colors=255, method=Image.MEDIANCUT)
q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
path = os.path.join(out_dir, 'demo.gif')
q[0].save(path, save_all=True, append_images=q[1:], duration=durs, loop=0, optimize=True, disposal=1)
print(path, len(frames), 'frames', round(sum(durs) / 1000, 1), 's', os.path.getsize(path) // 1024, 'KB')
