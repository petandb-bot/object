from pathlib import Path
from sys import argv

from PIL import Image, ImageDraw, ImageFont, ImageOps

if len(argv) != 3:
    raise SystemExit("Usage: python3 scripts/make-spatial-sheets.py <captures> <repository>")

captures, repository = map(Path, argv[1:])
paper, ink, muted = "#eeece3", "#20211d", "#595950"
serif = "DejaVuSerif.ttf"
sans = "DejaVuSans.ttf"


def sheet(title, description, sections, filename, width=1320):
    margin, gap = 30, 10
    dimensions = []
    for _, columns, names in sections:
        tile_width = (width - margin * 2 - gap * (len(columns) - 1)) // len(columns)
        tile_height = round(tile_width * 0.76)
        dimensions.append((tile_width, tile_height, 63 + len(names) * (tile_height + 29)))
    page = Image.new("RGB", (width, 139 + sum(h for _, _, h in dimensions)), paper)
    draw = ImageDraw.Draw(page)
    draw.text((margin, 23), title, font=ImageFont.truetype(serif, 39), fill=ink)
    draw.text((margin, 78), description, font=ImageFont.truetype(sans, 15), fill=muted)
    y = 122
    for (label, columns, names), (tile_width, tile_height, section_height) in zip(sections, dimensions):
        draw.line((margin, y, width - margin, y), fill="#b8b6aa")
        draw.text((margin, y + 7), label, font=ImageFont.truetype(sans, 19), fill=ink)
        for i, column in enumerate(columns):
            x = margin + i * (tile_width + gap)
            draw.text((x, y + 36), column, font=ImageFont.truetype(sans, 13), fill=muted)
        for row, (caption, files) in enumerate(names):
            top = y + 56 + row * (tile_height + 29)
            for i, name in enumerate(files):
                x = margin + i * (tile_width + gap)
                with Image.open(captures / f"{name}.png") as screenshot:
                    tile = ImageOps.fit(screenshot, (tile_width, tile_height), Image.Resampling.LANCZOS)
                page.paste(tile, (x, top))
            captions = (caption,) if isinstance(caption, str) else caption
            for i, text in enumerate(captions):
                x = margin + i * (tile_width + gap) * (len(columns) // len(captions))
                draw.text((x, top + tile_height + 4), text, font=ImageFont.truetype(sans, 14), fill=ink)
        y += section_height
    page.save(repository / "docs" / filename, quality=87, method=6)


def pairs(*names):
    return [f"{version}-{name}" for name in names for version in ("stable", "spatial")]


sheet(
    "object / Spatial Composition",
    "Matched front views · Seed A · Archive light · automatic Matter · mature Formation",
    [
        ("Regional bodies", ["Mobile baseline", "Phase 4", "Mobile baseline", "Phase 4"], [
            (("Regional Cast / sandstone", "Regional Effigy / portrait"), pairs("sandstone-cast-front", "portrait-effigy-front")),
            (("Aggregate / artificial object", "Negative / architecture"), pairs("object-aggregate-front", "architecture-negative-front")),
            (("Remains / high texture", "Reverse / architecture"), pairs("texture-remains-front", "architecture-reverse-front")),
            (("Negative / low contrast", "Negative / portrait"), pairs("low-contrast-negative-front", "portrait-negative-front")),
        ]),
        ("Formation from different photographs", ["Mobile baseline", "Phase 4", "Mobile baseline", "Phase 4"], [
            (("Negotiation / artificial object", "Differentiation / low contrast"), pairs("object-negotiation-front", "low-contrast-differentiation-front")),
            (("Excavation / high texture", "Accretion / sandstone"), pairs("texture-excavation-front", "sandstone-accretion-front")),
        ]),
    ],
    "spatial-composition-review.webp",
)


def stages(engine):
    return pairs(*(f"sandstone-{engine}-{state}" for state in ("age-0", "age-35", "front")))


sheet(
    "object / Structure in space and time",
    "Bundled sandstone · the same settings and camera within each pair · Archive light",
    [
        ("Formation Age", ["Base / 0", "Phase 4 / 0", "Base / 35", "Phase 4 / 35", "Base / 100", "Phase 4 / 100"], [
            (engine.title(), stages(engine))
            for engine in ("accretion", "excavation", "negotiation", "differentiation")
        ]),
        ("Rotating the sculpture", ["Base / front", "Phase 4 / front", "Base / side", "Phase 4 / side", "Base / rear", "Phase 4 / rear"], [
            (engine.title(), pairs(*(f"sandstone-{engine}-{angle}" for angle in ("front", "side", "rear"))))
            for engine in ("negative", "reverse", "negotiation")
        ]),
        ("Mass, joints and seed variation", ["Base / Wax", "Phase 4 / Wax", "Base / Fiber", "Phase 4 / Fiber", "Base / seed B", "Phase 4 / seed B"], [
            ("Aggregate", pairs("sandstone-aggregate-wax", "sandstone-aggregate-fiber", "sandstone-aggregate-b")),
        ]),
        ("Low-contrast input under mutation", ["Base / seed A", "Phase 4 / seed A", "Base / seed B", "Phase 4 / seed B"], [
            (engine.title(), pairs(f"low-contrast-{engine}-front", f"low-contrast-{engine}-b"))
            for engine in ("negative", "differentiation")
        ]),
    ],
    "spatial-formation-review.webp",
)
