"""Assemble the Phase 2 review sheets from browser captures (requires Pillow)."""

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("captures", type=Path)
parser.add_argument("sources", type=Path, help="Directory containing astronaut.png, rocket.jpg and coffee.png")
parser.add_argument("--out", type=Path, default=Path("docs"))
args = parser.parse_args()

background = "#191a18"
muted = "#b4b5a7"
text = "#f1efe4"
rule = "#4f5148"

def font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    try:
        return ImageFont.truetype(name, size)
    except OSError:
        return ImageFont.load_default(size=size)

def canvas(width, height, title, subtitle):
    image = Image.new("RGB", (width, height), background)
    draw = ImageDraw.Draw(image)
    draw.text((32, 21), title, font=font(35, True), fill=text)
    draw.text((34, 72), subtitle, font=font(17), fill=muted)
    draw.line((32, 111, width - 32, 111), fill=rule)
    return image, draw

def tile(image, filename, x, y, width, height):
    with Image.open(args.captures / filename) as src:
        w, h = src.size
        crop = src.crop((int(w * .045), int(h * .09), int(w * .955), int(h * .91)))
        inset = ImageOps.contain(crop.convert("RGB"), (width, height), Image.Resampling.LANCZOS)
        image.paste(inset, (x + (width - inset.width) // 2, y + (height - inset.height) // 2))

def material_sheet():
    materials = ("Chalk", "Wax", "Skin", "Alloy", "Fiber", "Inclusion")
    views = ("Front", "Side", "Back")
    left, top, col, row = 102, 155, 279, 227
    image, draw = canvas(left + col * len(materials) + 32, top + row * len(views) + 22,
                         "object / Matter",
                         "Sandstone mesa · Aggregate · Seed 639202 · Original Finish · Neutral lighting")
    for i, name in enumerate(materials):
        x = left + i * col
        draw.text((x + 9, 123), name, font=font(20, True), fill=text)
        for j, view in enumerate(views):
            y = top + j * row
            tile(image, f"material-{name.lower()}-{view.lower()}.png", x, y, col - 4, row - 4)
    for j, view in enumerate(views):
        draw.text((32, top + j * row + row // 2 - 9), view, font=font(16), fill=muted)
    image.save(args.out / "material-review.webp", quality=90, method=6)

def morphology_sheet():
    engines = ("Aggregate", "Negative", "Remains", "Reverse")
    views = (
        ("Seed A / front", "a-front"),
        ("Seed A / side", "a-side"),
        ("Seed A / back", "a-back"),
        ("Seed B / front", "b-front"),
    )
    sources = (
        ("sandstone", "Sandstone mesa", Path(__file__).resolve().parents[1] / "public/samples/mesa.webp"),
        ("astronaut", "NASA portrait", args.sources / "astronaut.png"),
        ("rocket", "Falcon 9 launch", args.sources / "rocket.jpg"),
        ("coffee", "Coffee cup", args.sources / "coffee.png"),
    )
    left, top, col, row, gap = 204, 155, 365, 239, 40
    width = left + col * len(engines) + 32
    image, draw = canvas(width, top + (row * len(views) + gap) * len(sources),
                         "object / Morphology",
                         "Auto Matter · Original Finish · A is seed 639202 · B is the first Mutate")
    for i, engine in enumerate(engines):
        draw.text((left + i * col + 12, 123), engine, font=font(21, True), fill=text)
    for j, (source, label, path) in enumerate(sources):
        y = top + j * (len(views) * row + gap)
        draw.text((32, y + 12), label, font=font(17, True), fill=text)
        with Image.open(path) as photo:
            thumb = ImageOps.contain(photo.convert("RGB"), (142, 100), Image.Resampling.LANCZOS)
            image.paste(thumb, (32, y + 42))
        for k, (caption, suffix) in enumerate(views):
            draw.text((32, y + k * row + row - 33), caption, font=font(15), fill=muted)
            for i, engine in enumerate(engines):
                tile(image, f"{source}-{engine.lower()}-{suffix}.png", left + i * col, y + k * row, col - 5, row - 5)
        draw.line((32, y + len(views) * row + 20, width - 32, y + len(views) * row + 20), fill=rule)
    image.save(args.out / "morphology-phase2-review.webp", quality=88, method=6)

args.out.mkdir(parents=True, exist_ok=True)
material_sheet()
morphology_sheet()
