from pathlib import Path
from sys import argv

from PIL import Image, ImageDraw, ImageFont, ImageOps

aesthetic = len(argv) == 9
if not aesthetic and len(argv) != 8:
    raise SystemExit("Usage: python3 scripts/make-photographic-sheets.py <captures> <repository> <portrait> <architecture> <object> <overlap> <low-contrast> [grass-for-phase-5]")

captures, repository, *photos = map(Path, argv[1:])
source_names = {
    "sandstone": "Natural rock",
    "portrait": "Portrait",
    "architecture": "Brick facade",
    "object": "Rocket",
    "overlap": "Foreground cup",
    "muted": "Low-contrast grass",
}
versions = ("before", "after")
paper, ink, note = "#eceae0", "#22231e", "#57574e"
title_font = ImageFont.truetype("DejaVuSerif.ttf", 40)
heading_font = ImageFont.truetype("DejaVuSans.ttf", 21)
body_font = ImageFont.truetype("DejaVuSans.ttf", 15)


def capture(version, name):
    return captures / f"{version}-{name}.png"


def pairs(*names):
    return [capture(version, name) for name in names for version in versions]


def sheet(filename, title, description, sections):
    width, margin, gap, image_height = 1400, 36, 10, 180
    if aesthetic:
        image_height = 235 if len(sections[0][1]) == 5 else 205
    height = 133 + sum(72 + len(rows) * (image_height + 29) for _, _, rows in sections)
    page = Image.new("RGB", (width, height), paper)
    draw = ImageDraw.Draw(page)
    draw.text((margin, 23), title, ink, font=title_font)
    draw.text((margin, 82), description, note, font=body_font)
    top = 125
    for heading, columns, rows in sections:
        cell_width = (width - margin * 2 - gap * (len(columns) - 1)) // len(columns)
        draw.line((margin, top, width - margin, top), fill="#afada2")
        draw.text((margin, top + 10), heading, ink, font=heading_font)
        for i, label in enumerate(columns):
            draw.text((margin + i * (cell_width + gap), top + 41), label, note, font=body_font)
        top += 65
        for label, tiles in rows:
            assert len(tiles) == len(columns)
            for i, tile in enumerate(tiles):
                left = margin + i * (cell_width + gap)
                draw.rectangle((left, top, left + cell_width - 1, top + image_height - 1), fill="#1b1b18")
                with Image.open(tile) as raw:
                    image = ImageOps.contain(raw.convert("RGB"), (cell_width, image_height), Image.Resampling.LANCZOS)
                page.paste(image, (left + (cell_width - image.width) // 2, top + (image_height - image.height) // 2))
            labels = (label,) if isinstance(label, str) else label
            for i, caption in enumerate(labels):
                left = margin + i * (cell_width + gap) * (len(columns) // len(labels))
                draw.text((left, top + image_height + 5), caption, ink, font=body_font)
            top += image_height + 29
        top += 7
    page.save(repository / "docs" / filename, quality=88, method=6)


inputs = [repository / "public" / "samples" / "mesa.webp", *photos]
if aesthetic:
    pair = ["Phase 4.1", "Phase 5"]
    def columns(*labels):
        return [f"{version}  /  {label}" for label in labels for version in pair]

    rock = "sandstone-"
    sources = dict(zip([*source_names, "texture"], inputs))
    def comparison(source, engine):
        prefix = f"{source}-{engine}-"
        return [sources[source], *pairs(prefix + "original", prefix + "pale")]

    sheet("aesthetic-forms.webp", "object   /   Photographic form",
          "Archive light    ·    Seed 639202    ·    Auto Matter    ·    Pale with Grain removes the projected photograph.",
          [("Regional engines", ["Source", *columns("Original", "Pale + Grain")], [
              (name, comparison(source, engine)) for source, engine, name in [
                  ("sandstone", "cast", "Cast   /   sandstone"),
                  ("portrait", "effigy", "Effigy   /   portrait"),
                  ("object", "aggregate", "Aggregate   /   rocket and landscape"),
                  ("overlap", "negative", "Negative   /   cup and saucer"),
                  ("texture", "remains", "Remains   /   grass"),
                  ("architecture", "reverse", "Reverse   /   brick facade"),
                  ("muted", "negative", "Negative   /   low contrast"),
              ]
          ])])
    sheet("aesthetic-variations.webp", "object   /   Other outcomes",
          "The remaining source and engine pairs from the same run. Each sculpture is fitted independently to the viewport.",
          [("Regional engines", ["Source", *columns("Original", "Pale + Grain")], [
              (f"{engine.title()}   /   {source_names.get(source, 'Grass')}", comparison(source, engine))
              for source, engine in [("portrait", "cast"), ("architecture", "cast"), ("object", "cast"),
                                     ("overlap", "cast"), ("overlap", "remains"), ("muted", "cast"),
                                     ("texture", "aggregate"), ("sandstone", "aggregate"),
                                     ("sandstone", "negative"), ("sandstone", "reverse")]
          ])])
    sheet("aesthetic-formation.webp", "object   /   Four growth histories",
          "Sandstone    ·    Archive light    ·    Seed 639202    ·    Auto Matter    ·    Camera remains fixed as Age changes.",
          [("Deposits, erosion, contacts and shells", columns("Age 0", "Age 50", "Age 100"), [
              (engine.title(), pairs(*(rock + engine + "-" + suffix for suffix in ("age-0","age-50","original"))))
              for engine in ("accretion", "excavation", "negotiation", "differentiation")
          ]), ("Mature forms without the photo overlay", columns("Pale + Grain", "Pale + Grain"), [
              ((a.title(), b.title()), pairs(rock + a + "-pale", rock + b + "-pale"))
              for a,b in [("accretion","excavation"),("negotiation","differentiation")]
          ])])
    sheet("aesthetic-space.webp", "object   /   Intervals and supports",
          "Sandstone    ·    Archive light    ·    Mutate advances twice from 639202. The last section keeps the original seed.",
          [("Viewpoint", columns("Front", "Side", "Rear"), [
              (engine.title(), pairs(*(rock + engine + "-" + suffix for suffix in ("original","side","rear"))))
              for engine in ("negative","reverse")
          ]), ("Seed changes with Pale and Grain", columns("Start", "Mutate 1", "Mutate 2"), [
              (engine.title(), pairs(*(rock + engine + "-" + suffix for suffix in ("pale","seed-1","seed-2"))))
              for engine in ("negative","aggregate")
          ]), ("Aggregate in six materials", pair * 3, [
              (tuple(item.title() for item in row), pairs(*(rock + "aggregate-" + item for item in row)))
              for row in [("chalk","wax","skin"),("alloy","fiber","inclusion")]
          ])])
    raise SystemExit

sheet(
    "photographic-depth-review.webp",
    "object / From photo to depth",
    "Full-source views · bright pixels in the depth images are nearer · coloured areas are region labels",
    [
        ("Photograph and analysis", ["Source", "Phase 4 / depth", "Phase 4.1 / depth", "Phase 4 / regions", "Phase 4.1 / regions"], [
            (label, [photo, *pairs(f"{key}-depth", f"{key}-regions")])
            for (key, label), photo in zip(source_names.items(), inputs)
        ]),
    ],
)

sheet(
    "photographic-forms-review.webp",
    "object / Photographic forms",
    "Seed 639202 · matched Archive lighting · the Pale and Grain pass suppresses the photo overlay",
    [
        ("Regional Cast across six sources", ["Phase 4 / Original", "Phase 4.1 / Original", "Phase 4 / Pale + Grain", "Phase 4.1 / Pale + Grain"], [
            (label, pairs(f"{key}-cast-original", f"{key}-cast-pale"))
            for key, label in source_names.items()
        ]),
        ("Depth, separation and erosion", ["Phase 4", "Phase 4.1", "Phase 4", "Phase 4.1"], [
            (("Effigy / portrait", "Reverse / brick facade"),
             pairs("portrait-effigy-original", "architecture-reverse-original")),
            (("Aggregate / rocket", "Negative / foreground cup"),
             pairs("object-aggregate-original", "overlap-negative-original")),
            (("Remains / foreground cup", "Negative / low-contrast grass"),
             pairs("overlap-remains-original", "muted-negative-original")),
        ]),
    ],
)

sheet(
    "photographic-material-review.webp",
    "object / Growth, surfaces and views",
    "Bundled sandstone · matched seed, settings and Archive light within each pair",
    [
        ("Formation at Ages 0, 35 and 100", ["Phase 4 / 0", "4.1 / 0", "Phase 4 / 35", "4.1 / 35", "Phase 4 / 100", "4.1 / 100"], [
            (engine.title(), pairs(*(f"sandstone-{engine}-{age}" for age in ("age-0", "age-35", "original"))))
            for engine in ("accretion", "excavation", "negotiation", "differentiation")
        ]),
        ("Front, side and rear", ["Phase 4 / front", "4.1 / front", "Phase 4 / side", "4.1 / side", "Phase 4 / rear", "4.1 / rear"], [
            (engine.title(), pairs(*(f"sandstone-{engine}-{view}" for view in ("original", "side", "rear"))))
            for engine in ("reverse", "negative")
        ]),
        ("Matter in Aggregate", ["Phase 4", "Phase 4.1", "Phase 4", "Phase 4.1", "Phase 4", "Phase 4.1"], [
            ("Chalk · Wax · Skin", pairs(*(f"sandstone-aggregate-{matter}" for matter in ("chalk", "wax", "skin")))),
            ("Alloy · Fiber · Inclusion", pairs(*(f"sandstone-aggregate-{matter}" for matter in ("alloy", "fiber", "inclusion")))),
        ]),
        ("Seed variation in Aggregate", ["Phase 4 / seed A", "4.1 / seed A", "Phase 4 / seed B", "4.1 / seed B"], [
            ("Original finish with Auto Matter", pairs("sandstone-aggregate-original", "sandstone-aggregate-mutation")),
        ]),
    ],
)
