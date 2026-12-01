"""Assemble the Phase 3 review sheets from the browser captures (requires Pillow)."""

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("captures", type=Path)
parser.add_argument("sources", type=Path, help="Directory with the five scikit-image review photos")
parser.add_argument("--out", type=Path, default=Path("docs"))
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)

engines = ("Accretion", "Excavation", "Negotiation", "Differentiation")
background, ink, muted = "#191a18", "#f0efe5", "#b3b5a7"

def font(size, bold=False):
    try:
        return ImageFont.truetype("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf", size)
    except OSError:
        return ImageFont.load_default(size=size)

def canvas(width, height, title, subtitle):
    image = Image.new("RGB", (width, height), background)
    draw = ImageDraw.Draw(image)
    draw.text((30, 21), title, font=font(35, True), fill=ink)
    draw.text((32, 72), subtitle, font=font(17), fill=muted)
    draw.line((30, 108, width - 30, 108), fill="#4e5048")
    return image, draw

def frame(image, key, x, y, w, h):
    with Image.open(args.captures / f"{key}.png") as src:
        width, height = src.size
        area = src.crop((int(width * .04), int(height * .08), int(width * .96), int(height * .91)))
        tile = ImageOps.contain(area.convert("RGB"), (w - 6, h - 6), Image.Resampling.LANCZOS)
        image.paste(tile, (x + (w - tile.width) // 2, y + (h - tile.height) // 2))

def comparison():
    left, top, column, row, gap = 185, 150, 322, 206, 30
    sources = (
        ("sandstone", "Sandstone mesa", Path(__file__).resolve().parents[1] / "public/samples/mesa.webp"),
        ("astronaut", "NASA portrait", args.sources / "astronaut.png"),
        ("brick", "Brick wall", args.sources / "brick.png"),
        ("grass", "Grass", args.sources / "grass.png"),
        ("coffee", "Coffee cup", args.sources / "coffee.png"),
        ("rocket", "Open sky", args.sources / "rocket.jpg"),
    )
    width = left + column * len(engines) + 28
    image, draw = canvas(width, top + (2 * row + gap) * len(sources), "object / Formation",
                         "Age 100% · Archive · Reflection 0% · Original Finish · A is seed 639202 · B is the first Mutate")
    for i, name in enumerate(engines):
        draw.text((left + i * column + 12, 121), name, font=font(19, True), fill=ink)
    for y, (key, title, path) in enumerate(sources):
        base = top + y * (2 * row + gap)
        draw.text((30, base + 10), title, font=font(16, True), fill=ink)
        with Image.open(path) as photo:
            image.paste(ImageOps.contain(photo.convert("RGB"), (130, 107), Image.Resampling.LANCZOS),
                        (30, base + 39))
        for j, seed in enumerate(("a", "b")):
            y = base + j * row
            draw.text((30, y + row - 28), f"Seed {seed.upper()}", font=font(15), fill=muted)
            for i, name in enumerate(engines):
                frame(image, f"{key}-{name.lower()}-{seed}-100", left + i * column, y, column, row)
        draw.line((30, base + 2 * row + gap // 2, width - 30, base + 2 * row + gap // 2), fill="#43453d")
    image.save(args.out / "formation-review.webp", quality=89, method=6)

def time():
    left, top, col, row = 171, 151, 249, 198
    stages = [("0%", "0"), ("10%", "10"), ("35%", "35"), ("65%", "65"), ("100%", "100"),
              ("Side · 100%", "side"), ("Back · 100%", "back")]
    image, draw = canvas(left + col * len(stages) + 28, top + len(engines) * row + 20,
                         "object / Age",
                         "Sandstone mesa · Seed 639202 · Auto Matter · Archive · Reflection 0% · Original Finish")
    for i, (label, _) in enumerate(stages):
        draw.text((left + i * col + 8, 119), label, font=font(18, True), fill=ink)
    for j, name in enumerate(engines):
        y = top + j * row
        draw.text((30, y + row // 2), name, font=font(16), fill=ink)
        for i, (_, stage) in enumerate(stages):
            frame(image, f"sandstone-{name.lower()}-a-{stage}", left + i * col, y, col, row)
    image.save(args.out / "formation-age-review.webp", quality=89, method=6)

def materials():
    gap, top, col, row = 24, 150, 410, 251
    image, draw = canvas(gap + 3 * col + gap, top + 2 * row + 20,
                         "object / Formation Matter",
                         "Sandstone mesa · Accretion · Age 100% · Seed 639202 · Archive · Reflection 0%")
    for i, role in enumerate(("Chalk", "Wax", "Fiber", "Skin", "Alloy", "Inclusion")):
        x = gap + (i % 3) * col
        y = top + (i // 3) * row
        draw.text((x + 9, y - 22), role, font=font(18, True), fill=ink)
        frame(image, f"matter-{role.lower()}", x, y + 5, col, row - 26)
    image.save(args.out / "formation-material-review.webp", quality=89, method=6)

comparison()
time()
materials()
