#!/usr/bin/env python3
"""Generate the Noema email logo (gold tile + ink wordmark) for Loops emails.

Reproduces the SMTP email header lockup from src/lib/noema/mailer.ts:
38px gold squircle tile (radius 11) with ink "N", 17px bold "Noema" wordmark.
Rendered at 4x for retina crispness; displayed at ~132px wide in emails.
"""
from PIL import Image, ImageDraw, ImageFont

SCALE = 4
INK = (23, 20, 14, 255)        # #17140E
GOLD = (255, 210, 63, 255)     # #FFD23F
WHITE = (255, 255, 255, 255)   # white card background (email-safe)

TILE = 38 * SCALE              # 152
RADIUS = 11 * SCALE            # 44
GAP = 11 * SCALE               # 44
TILE_N_SIZE = 21 * SCALE
WORD_SIZE = 17 * SCALE

FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
font_tile = ImageFont.truetype(FONT_BOLD, TILE_N_SIZE)
font_word = ImageFont.truetype(FONT_BOLD, WORD_SIZE)

# Measure wordmark
tmp = Image.new("RGBA", (10, 10))
tmp_draw = ImageDraw.Draw(tmp)
word_bbox = tmp_draw.textbbox((0, 0), "Noema", font=font_word)
word_w = word_bbox[2] - word_bbox[0]
word_h = word_bbox[3] - word_bbox[1]

PAD = 2 * SCALE
canvas_w = TILE + GAP + word_w + PAD * 2
canvas_h = TILE + PAD * 2

img = Image.new("RGBA", (canvas_w, canvas_h), WHITE)
draw = ImageDraw.Draw(img)

# Gold squircle tile with ink "N"
tx, ty = PAD, PAD
draw.rounded_rectangle([tx, ty, tx + TILE, ty + TILE], radius=RADIUS, fill=GOLD)
n_bbox = draw.textbbox((0, 0), "N", font=font_tile)
n_w = n_bbox[2] - n_bbox[0]
n_h = n_bbox[3] - n_bbox[1]
draw.text(
    (tx + (TILE - n_w) / 2 - n_bbox[0], ty + (TILE - n_h) / 2 - n_bbox[1]),
    "N",
    font=font_tile,
    fill=INK,
)

# Wordmark, vertically centered against the tile
wx = tx + TILE + GAP
wy = ty + (TILE - word_h) / 2 - word_bbox[1]
draw.text((wx, wy), "Noema", font=font_word, fill=INK)

out = "/home/z/my-project/scripts/assets/noema-logo.png"
img.save(out, "PNG")
print(f"saved {out} ({img.width}x{img.height}) -> display at width {canvas_w // SCALE}px")
