"""Builds store/promo/demo.gif from the anonymized store screenshots and one-judge-ranks.png.

Usage: python3 store/promo/make_demo_gif.py .   (run from the repo root)
"""
import colorsys
import os
import sys

from PIL import Image, ImageDraw, ImageFont

repo = sys.argv[1]
output_dir = os.path.join(repo, 'store/promo')
os.makedirs(output_dir, exist_ok=True)

# A frame is an 800x480 picture with an 80px caption band under it.
WIDTH, HEIGHT = 800, 560
PICTURE_HEIGHT = 480

NAVY = (27, 54, 93)
WHITE = (255, 255, 255)
GOLD = (244, 196, 48)
PALE_BLUE = (200, 214, 232)
PAGE_BACKGROUND = (250, 250, 250)

FONT_FILE = '/System/Library/Fonts/Avenir Next.ttc'
BOLD, DEMI, MEDIUM = 0, 2, 5  # positions inside the font file

frames, durations = [], []


def load_screenshot(name, folder='store/images'):
    return Image.open(os.path.join(repo, folder, name)).convert('RGB')


def load_font(size, weight):
    return ImageFont.truetype(FONT_FILE, size, index=weight)


def add_frame(image, milliseconds):
    frames.append(image)
    durations.append(milliseconds)


def make_caption(text, subtext=None):
    band = Image.new('RGB', (WIDTH, HEIGHT - PICTURE_HEIGHT), NAVY)
    draw = ImageDraw.Draw(band)
    center = WIDTH // 2
    if subtext:
        draw.text((center, 26), text, font=load_font(26, DEMI), fill=WHITE, anchor='mm')
        draw.text((center, 58), subtext, font=load_font(17, MEDIUM), fill=PALE_BLUE, anchor='mm')
    else:
        draw.text((center, 40), text, font=load_font(27, DEMI), fill=WHITE, anchor='mm')
    return band


def make_frame(screenshot, caption, crop, cursor=None, ring=None):
    """crop: the 5:3 part of the screenshot to show. cursor and ring are in screenshot coordinates."""
    picture = screenshot.copy()
    draw = ImageDraw.Draw(picture)

    if ring:
        draw.rounded_rectangle(ring, radius=10, outline=GOLD, width=6)

    if cursor:
        left, top = cursor
        scale = 1.5 * (crop[2] - crop[0]) / WIDTH  # same on-screen size whatever the crop
        arrow = [(0, 0), (0, 17), (4, 13), (7, 20), (10, 19), (7, 12), (12, 12)]
        points = [(left + x * scale, top + y * scale) for x, y in arrow]
        draw.polygon(points, fill=(20, 20, 20), outline=WHITE)
        draw.line(points + [points[0]], fill=WHITE, width=2)

    picture = picture.crop(crop).resize((WIDTH, PICTURE_HEIGHT), Image.LANCZOS)
    frame = Image.new('RGB', (WIDTH, HEIGHT), NAVY)
    frame.paste(picture, (0, 0))
    frame.paste(caption, (0, PICTURE_HEIGHT))
    return frame


def add_title_card(lines, milliseconds):
    """lines: (text, size, weight, color) for each line."""
    card = Image.new('RGB', (WIDTH, HEIGHT), NAVY)
    draw = ImageDraw.Draw(card)
    y = HEIGHT // 2 - (len(lines) - 1) * 30
    for text, size, weight, color in lines:
        draw.text((WIDTH // 2, y), text, font=load_font(size, weight), fill=color, anchor='mm')
        y += 62
    add_frame(card, milliseconds)


# 1. Hook: the questions people actually ask, one at a time, then the answer
questions = [
    ("What did the judges reward?", 34, BOLD, WHITE),
    ("How does this judge rank?", 34, BOLD, WHITE),
    ("How close was I to breaking?", 34, BOLD, WHITE),
]
answer = ("Your ballots show your ranks. This shows the whole chamber.", 23, MEDIUM, GOLD)
blank_question = (" ", 34, BOLD, WHITE)
blank_answer = (" ", 21, MEDIUM, GOLD)

for shown in range(1, len(questions) + 1):
    blanks = [blank_question] * (len(questions) - shown)
    add_title_card(questions[:shown] + blanks + [blank_answer], 1100)
add_title_card(questions + [answer], 2400)

# 2. Results page: click "Show everyone", ranks appear line by line
results_shot = load_screenshot('screenshot-1-judge-ranks.png')
rank_line_centers = [348, 374, 399, 426, 452, 478, 504, 530, 555, 582, 608]
whole_page = (30, 100, 1110, 748)
ranks_close_up = (336, 326, 846, 632)


def hide_ranks_after(visible_lines):
    image = results_shot.copy()
    draw = ImageDraw.Draw(image)
    top = 330 if visible_lines == 0 else rank_line_centers[visible_lines - 1] + 13
    if visible_lines < len(rank_line_centers):
        draw.rectangle((334, top, 881, 626), fill=PAGE_BACKGROUND)
        # the next row fills in too
        draw.rectangle((334, 634, 881, 800), fill=image.getpixel((860, 790)))
    return image


one_click = make_caption("One click on any Congress results page")
whole_chamber = make_caption("The whole chamber, judge by judge")
every_rank = make_caption("Every session, every judge, every rank",
                          "P = parliamentarian  ·  colors show good and bad ranks")
button_ring = (160, 112, 299, 158)

add_frame(make_frame(hide_ranks_after(0), one_click, whole_page, cursor=(300, 150)), 900)
add_frame(make_frame(hide_ranks_after(0), one_click, whole_page, cursor=(235, 138), ring=button_ring), 800)
for visible_lines in range(1, len(rank_line_centers) + 1):
    add_frame(make_frame(hide_ranks_after(visible_lines), whole_chamber, whole_page, cursor=(235, 138)), 140)
add_frame(make_frame(results_shot, whole_chamber, whole_page), 1200)
add_frame(make_frame(results_shot, every_rank, ranks_close_up), 3200)

# 3. By judge
add_frame(make_frame(
    load_screenshot('screenshot-2-by-judge.png'),
    make_caption("See how each judge ranked the chamber", "and how closely their ranks matched the others"),
    crop=(45, 20, 895, 530),
    ring=(66, 137, 873, 171),
), 3200)
add_frame(make_frame(
    load_screenshot('one-judge-ranks.png', folder='store/promo'),
    make_caption("Everyone, in that judge's order", "next to the rank the other judge gave them"),
    crop=(70, 36, 1045, 621),
), 4000)

# 4. Pairings prep + paradigm hover
add_frame(make_frame(
    load_screenshot('screenshot-3-pairings-prep.png'),
    make_caption("Get ready for your judges before the round", "Hover a name to read their paradigm"),
    crop=(45, 160, 895, 670),
    cursor=(272, 622),
), 3400)

# 5. Compare
add_frame(make_frame(
    load_screenshot('screenshot-4-compare.png'),
    make_caption("Track your career and compare", "Judges you've had before, head-to-head in the same chamber"),
    crop=(45, 30, 895, 540),
), 3200)

# 6. Feedback
add_frame(make_frame(
    load_screenshot('screenshot-5-feedback.png'),
    make_caption("Every judge's feedback in one place", "Search what they wrote, all the way back"),
    crop=(160, 80, 1010, 590),
), 3400)

# 7. End card
add_title_card([
    ("Congress Ballot Reader for Tabroom", 34, BOLD, WHITE),
    ("Free on the Chrome Web Store", 26, DEMI, GOLD),
    ("Search: Congress Ballot Reader", 22, MEDIUM, WHITE),
    ("Works in Chrome, Edge and Brave  ·  Nothing leaves your browser", 17, MEDIUM, PALE_BLUE),
], 3500)

# One shared palette keeps the GIF small and avoids color flicker between frames.
half_size = (WIDTH // 2, HEIGHT // 2)
sheet = Image.new('RGB', (half_size[0], half_size[1] * len(frames)))
for position, frame in enumerate(frames):
    sheet.paste(frame.resize(half_size), (0, half_size[1] * position))


def hsl_to_rgb(hue, saturation, lightness):
    channels = colorsys.hls_to_rgb(hue / 360, lightness, saturation)
    return tuple(round(channel * 255) for channel in channels)


# The extension's own colors are small on screen, so a palette made from the frames alone drops them;
# they get reserved slots.
reserved_colors = [hsl_to_rgb(120 - (rank - 1) * 15, .65, .84) for rank in range(1, 10)] + [
    (139, 35, 35),    # split session label
    (231, 225, 246),  # parliamentarian tag
    (75, 58, 128),    # its text
    (255, 243, 196),  # highlighted row
    (107, 79, 191),   # "had before" mark
    GOLD,
    NAVY,
]
free_slots = 256 - len(reserved_colors)
frame_colors = sheet.quantize(colors=free_slots, method=Image.MEDIANCUT).getpalette()[:3 * free_slots]

palette = Image.new('P', (1, 1))
palette.putpalette(frame_colors + [channel for color in reserved_colors for channel in color])
gif_frames = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]

path = os.path.join(output_dir, 'demo.gif')
gif_frames[0].save(path, save_all=True, append_images=gif_frames[1:], duration=durations,
                   loop=0, optimize=True, disposal=1)

seconds = round(sum(durations) / 1000, 1)
kilobytes = os.path.getsize(path) // 1024
print(path, len(frames), 'frames', seconds, 's', kilobytes, 'KB')
