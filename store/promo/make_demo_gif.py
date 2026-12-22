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
qs = [("What did the judges reward?", 34, BOLD, WHITE),
      ("How does this judge rank?", 34, BOLD, WHITE),
      ("How close was I to breaking?", 34, BOLD, WHITE)]
sub = ("Your ballots show your ranks. This shows the whole chamber.", 23, MED, GOLD)
blank = (" ", 34, BOLD, WHITE)
for n in range(1, 4):
    title_card(qs[:n] + [blank] * (3 - n) + [(" ", 21, MED, GOLD)], 1100)
title_card(qs + [sub], 2400)

# 2. Results page: click "Show everyone", ranks appear line by line
s1 = img('screenshot-1-judge-ranks.png')
BG = (250, 250, 250)
lines = [354, 387, 419, 452, 484, 517, 549, 581, 613, 645, 677]
def masked(n_visible):
    im = s1.copy(); d = ImageDraw.Draw(im)
    top = 340 if n_visible == 0 else lines[n_visible - 1] + 16
    if n_visible < len(lines):
        d.rectangle((352, top, 882, 692), fill=BG)
        d.rectangle((344, 703, 882, 800), fill=im.getpixel((800, 750)))  # the next row fills in too
    return im
cap = caption("One click on any Congress results page")
B1 = (30, 100, 1110, 748); Z1 = (345, 332, 945, 692)
add(frame(masked(0), cap, B1, cursor=(300, 150)), 900)
add(frame(masked(0), cap, B1, cursor=(235, 138), ring=(160, 112, 306, 156)), 800)
for n in range(1, len(lines) + 1):
    add(frame(masked(n), caption("The whole chamber, judge by judge"), B1, cursor=(235, 138)), 140)
add(frame(s1, caption("The whole chamber, judge by judge"), B1), 1200)
add(frame(s1, caption("Every session, every judge, every rank",
                      "P = parliamentarian  ·  colors show good and bad ranks"), Z1), 3200)

# 3. By judge
s2 = img('screenshot-2-by-judge.png')
add(frame(s2, caption("See how each judge ranked the chamber", "and how closely their ranks matched the others"),
          box=(50, 30, 900, 540), ring=(64, 196, 557, 227)), 3200)

# 4. Pairings prep + paradigm hover
s3 = img('screenshot-3-pairings-prep.png')
add(frame(s3, caption("Get ready for your judges before the round", "Hover a name to read their paradigm"),
          box=(40, 185, 940, 725), cursor=(280, 677)), 3400)

# 5. Compare
s4 = img('screenshot-4-compare.png')
add(frame(s4, caption("Track your career and compare", "Judges you've had before, head-to-head in the same chamber"), (50, 0, 890, 504)), 3200)

# 6. End card
title_card([("Congress Ballot Reader for Tabroom", 34, BOLD, WHITE),
            ("Free on the Chrome Web Store", 26, DEMI, GOLD),
            ("Search: Congress Ballot Reader", 22, MED, WHITE),
            ("Works in Chrome, Edge and Brave  ·  Nothing leaves your browser", 17, MED, (200, 214, 232))], 3500)

# One shared palette keeps the GIF small and avoids color flicker between frames
sheet = Image.new('RGB', (W // 2, (H // 2) * len(frames)))
for i, f in enumerate(frames): sheet.paste(f.resize((W // 2, H // 2)), (0, (H // 2) * i))
# The extension's own colors (rank chips 1-9, the red split label, parliamentarian tag, highlighted row) are
# small on screen, so a palette made from the frames alone drops them; they get reserved slots.
import colorsys
def hsl(h, s_, l): r, g, b = colorsys.hls_to_rgb(h / 360, l, s_); return (round(r * 255), round(g * 255), round(b * 255))
keep = [hsl(120 - (v - 1) * 15, .65, .84) for v in range(1, 10)]
keep += [(139, 35, 35), (231, 225, 246), (75, 58, 128), (255, 243, 196), (107, 79, 191), (244, 196, 48), (27, 54, 93)]
base = sheet.quantize(colors=256 - len(keep), method=Image.MEDIANCUT).getpalette()[:3 * (256 - len(keep))]
pal = Image.new('P', (1, 1)); pal.putpalette(base + [c for rgb in keep for c in rgb])
q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
path = os.path.join(out_dir, 'demo.gif')
q[0].save(path, save_all=True, append_images=q[1:], duration=durs, loop=0, optimize=True, disposal=1)
print(path, len(frames), 'frames', round(sum(durs) / 1000, 1), 's', os.path.getsize(path) // 1024, 'KB')
