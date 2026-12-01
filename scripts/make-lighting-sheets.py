"""Assemble Light and Surface review sheets from the browser captures."""

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("captures", type=Path)
parser.add_argument("--out", type=Path, default=Path("docs"))
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)

matter = ("Chalk", "Alloy", "Inclusion", "Skin")
text, muted = "#f0efe6", "#a9ab9d"

def font(size, bold=False):
    try:
        return ImageFont.truetype("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf", size)
    except OSError:
        return ImageFont.load_default(size=size)

def render(filename, title, subtitle, columns, size):
    col, row = size
    left, top = 125, 145
    width, height = left + col * len(columns) + 25, top + row * len(matter) + 25
    sheet = Image.new("RGB", (width, height), "#191a18")
    draw = ImageDraw.Draw(sheet)
    draw.text((25, 22), title, fill=text, font=font(34, True))
    draw.text((27, 70), subtitle, fill=muted, font=font(17))
    draw.line((26, 104, width - 25, 104), fill="#484a42")
    for i, (label, _) in enumerate(columns):
        draw.text((left + i * col + 9, 116), label, fill=text, font=font(18, True))
    for j, kind in enumerate(matter):
        y = top + j * row
        draw.text((25, y + row // 2 - 9), kind, fill=text, font=font(17, True))
        for i, (_, suffix) in enumerate(columns):
            x = left + col * i
            with Image.open(args.captures / f"{kind.lower()}-{suffix}.png") as image:
                w, h = image.size
                cropped = image.crop((int(w * .06), int(h * .12), int(w * .94), int(h * .89)))
                tile = ImageOps.contain(cropped.convert("RGB"), (col - 6, row - 6), Image.Resampling.LANCZOS)
                sheet.paste(tile, (x + (col - tile.width) // 2, y + (row - tile.height) // 2))
    sheet.save(args.out / filename, quality=90, method=6)

render(
    "lighting-review.webp", "object / Light",
    "Sandstone mesa · Aggregate · Seed 639202 · Original Finish · Fixed geometry and camera for each row",
    [(name.title(), name) for name in ("neutral", "diffuse", "archive", "single", "underlight", "strip", "raw", "backlit")],
    (255, 205),
)
render(
    "reflection-review.webp", "object / Reflection",
    "Neutral Light · Sandstone mesa · Aggregate · Seed 639202 · Original Finish",
    [(f"{level}%", f"reflection-{level}") for level in (0, 50, 100)],
    (333, 251),
)
