"""Generate the SHIELD identity system (SVG) from one geometry definition.

Outputs frontend/public/brand/*.svg, frontend/public/icon.svg and docs/brand/*.svg.
The wordmark is converted to outlines from the bundled Archivo variable font so the
SVG assets do not depend on installed fonts. Run: .venv/bin/python scripts/build_brand.py
"""
from pathlib import Path
import shutil

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[1]
FONT = ROOT / 'frontend/public/fonts/archivo-latin-wght-normal.woff2'
OUT = ROOT / 'frontend/public/brand'
DOCS = ROOT / 'docs/brand'

INK = '#142B3B'
TEAL = '#006B64'
TEAL_LIGHT = '#6BC4B5'
PAPER = '#F4F7F8'
WHITE = '#FFFFFF'

# Mark geometry on a 64 x 64 grid. Plate = squared shield (survey-plate proportions),
# benches = open-pit bench profile descending left to right, marker = recorded observation.
PLATE = 'M12 10H52V33C52 45.5 43 53.5 32 58C21 53.5 12 45.5 12 33Z'
PLATE_INNER = 'M17 15H47V33C47 42.5 40 49.5 32 53C24 49.5 17 42.5 17 33Z'
BENCHES = 'M14 29H23V35H32V41H41V47H50V60H14Z'
MARKER = (42, 24, 4.5)


def mark(ink, accent, uid, x=0, y=0, scale=1.0):
    cx, cy, r = MARKER
    return (
        f'<g transform="translate({x} {y}) scale({scale})">'
        f'<defs><clipPath id="{uid}"><path d="{PLATE_INNER}"/></clipPath></defs>'
        f'<path d="{PLATE}" fill="none" stroke="{ink}" stroke-width="4.5" stroke-linejoin="round"/>'
        f'<path clip-path="url(#{uid})" d="{BENCHES}" fill="{ink}"/>'
        f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{accent}"/>'
        '</g>'
    )


def glyph_paths(text, wght, wdth, size, tracking):
    """Return (svg path markup, advance width in px) for text set in Archivo."""
    font = instantiateVariableFont(TTFont(FONT), {'wght': wght})
    glyph_set = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font['head'].unitsPerEm
    scale = size / upm
    x = 0.0
    parts = []
    for ch in text:
        name = cmap[ord(ch)]
        pen = SVGPathPen(glyph_set)
        glyph_set[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x, 0)))
        d = pen.getCommands()
        if d:
            parts.append(d)
        x += glyph_set[name].width * scale + tracking
    return ' '.join(parts), x - tracking, font['OS/2'].sCapHeight * scale


def svg(width, height, body, label):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" '
        f'role="img" aria-label="{label}">{body}</svg>\n'
    )


def write(name, content):
    for folder in (OUT, DOCS):
        folder.mkdir(parents=True, exist_ok=True)
        (folder / name).write_text(content)


def lockups(ink, accent, suffix, background=None):
    word, word_w, cap = glyph_paths('SHIELD', wght=700, wdth=100, size=30, tracking=2.4)
    desc, desc_w, _ = glyph_paths('Field evidence. Accountable response.', wght=500, wdth=90, size=11.5, tracking=0.1)
    bg = f'<rect width="100%" height="100%" fill="{background}"/>' if background else ''
    # Horizontal lockup: mark 64 high, wordmark cap height aligned to plate body.
    text_x = 76
    baseline = 10 + 24 + cap / 2 + 24 - cap / 2 + (cap / 2)  # visually centred on plate (y 10..58)
    baseline = 34 + cap / 2
    body = bg + mark(ink, accent, 'plate-h' + suffix) + f'<path transform="translate({text_x} {baseline:.2f})" d="{word}" fill="{ink}"/>'
    write(f'shield-lockup-horizontal{suffix}.svg', svg(round(text_x + word_w + 8), 68, body, 'SHIELD'))
    # Primary lockup: adds the descriptor on a second line.
    body = bg + mark(ink, accent, 'plate-p' + suffix) + f'<path transform="translate({text_x} {28 + cap / 2 - 4:.2f})" d="{word}" fill="{ink}"/>'
    body += f'<path transform="translate({text_x} 52)" d="{desc}" fill="{ink}" fill-opacity="0.78"/>'
    write(f'shield-lockup-primary{suffix}.svg', svg(round(text_x + max(word_w, desc_w) + 8), 68, body, 'SHIELD. Field evidence. Accountable response.'))
    # Stacked lockup: mark above a centred wordmark.
    sword, sword_w, scap = glyph_paths('SHIELD', wght=700, wdth=100, size=22, tracking=2.2)
    total_w = max(sword_w + 24, 112)
    body = bg + mark(ink, accent, 'plate-s' + suffix, x=(total_w - 64) / 2, y=6) + f'<path transform="translate({(total_w - sword_w) / 2:.2f} {76 + scap:.2f})" d="{sword}" fill="{ink}"/>'
    write(f'shield-lockup-stacked{suffix}.svg', svg(round(total_w), round(76 + scap + 12), body, 'SHIELD'))


def main():
    # Symbol variants.
    write('shield-mark.svg', svg(64, 64, mark(INK, TEAL, 'plate'), 'SHIELD mark'))
    write('shield-mark-mono.svg', svg(64, 64, mark(INK, INK, 'plate-mono'), 'SHIELD mark, one colour'))
    write('shield-mark-reverse.svg', svg(64, 64, mark(WHITE, TEAL_LIGHT, 'plate-rev'), 'SHIELD mark, reversed'))
    # Lockups: colour on light, one colour, reversed on ink.
    lockups(INK, TEAL, '')
    lockups(INK, INK, '-mono')
    lockups(WHITE, TEAL_LIGHT, '-reverse', background=INK)
    # App icon / favicon tile (maskable-safe: content within the inner 80%).
    tile = (
        f'<rect width="64" height="64" rx="14" fill="{INK}"/>'
        + mark(WHITE, TEAL_LIGHT, 'tile', x=8, y=8, scale=0.75)
    )
    icon = svg(64, 64, tile, 'SHIELD')
    (ROOT / 'frontend/public/icon.svg').write_text(icon)
    write('shield-app-icon.svg', icon)
    # Favicon-size optical variant: heavier plate, no marker detail (brand guide: omit fine detail at 16px).
    small = (
        f'<rect width="64" height="64" rx="14" fill="{INK}"/>'
        f'<g transform="translate(8 8) scale(0.75)"><defs><clipPath id="sm"><path d="{PLATE_INNER}"/></clipPath></defs>'
        f'<path d="{PLATE}" fill="none" stroke="{WHITE}" stroke-width="6" stroke-linejoin="round"/>'
        f'<path clip-path="url(#sm)" d="{BENCHES}" fill="{WHITE}"/>'
        f'<circle cx="42" cy="24" r="6" fill="{TEAL_LIGHT}"/></g>'
    )
    (ROOT / 'frontend/public/favicon.svg').write_text(svg(64, 64, small, 'SHIELD'))
    print('Wrote brand assets to', OUT.relative_to(ROOT), 'and', DOCS.relative_to(ROOT))


if __name__ == '__main__':
    main()
