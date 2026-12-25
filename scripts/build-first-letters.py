"""Builds apps/web/public/fonts/FirstLetters-*.woff2: the letters of Andika that a first visit needs, in a fifth of its size.

    pip install fonttools brotli
    python scripts/build-first-letters.py

They are there together with the page, also on a slow connection. Andika itself is loaded when a text needs other letters.
All marks are in, and every letter that can be put together from a letter and a mark that are in: this way both fonts draw a
text exactly alike. The name is another one because the licence of Andika asks for that whenever something is changed.
LETTERS is also in apps/web/src/styles/tokens.css.
"""

from pathlib import Path

from fontTools.subset import Options, Subsetter, parse_unicodes
from fontTools.ttLib import TTFont

LETTERS = (
    "U+20-7E, U+A0-17F, U+1A0-1A1, U+1AF-1B0, U+1CD-233, U+2B0-36F, U+400-489, U+4C1-4C2, U+4D0-4F9, U+1AB0-1AFF, U+1DC0-1EFF, "
    "U+2000-2015, U+2018-201E, U+2022, U+2026, U+202F, U+2039-203A, U+2190-2193, U+2212, U+FE20-FE2F"
)
FONTS = Path(__file__).parent.parent / "apps/web/public/fonts"

for style in ("Regular", "Bold"):
    font = TTFont(FONTS / f"Andika-{style}.woff2")
    version = font["name"].getDebugName(5)
    options = Options(
        layout_features=["ccmp", "liga", "locl", "mark", "mkmk"],
        name_IDs=[0, 13, 14],
        # For programs that know Graphite. No browser asks for it any more.
        drop_tables=[*Options().drop_tables, "Silt"],
    )
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=parse_unicodes(LETTERS.replace(" ", "")))
    subsetter.subset(font)
    names = {
        1: "First Letters",
        2: style,
        3: f"Spellseed: First Letters {style}: {version}",
        4: "First Letters" if style == "Regular" else f"First Letters {style}",
        5: version,
        6: f"FirstLetters-{style}",
        10: "A part of Andika by SIL International, made for Spellseed",
    }
    for name, text in names.items():
        font["name"].setName(text, name, 3, 1, 0x409)
    font.flavor = "woff2"
    font.save(FONTS / f"FirstLetters-{style}.woff2")
