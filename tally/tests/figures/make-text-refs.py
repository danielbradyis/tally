# Independent reference for figure text widths: Pillow (FreeType) measures strings in Inter 4.0
# with basic layout (no kerning), at 2048 px so one pixel is one font unit. Writes refs-text.json beside this file.
# Run from tally/:  python3 -I tests/figures/make-text-refs.py [font folder]
# MIT License, Copyright (c) 2026 Daniel Brady.
import json, os, sys
from PIL import ImageFont, features

folder = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'source', 'web', 'figures', 'fonts')
here = os.path.dirname(os.path.abspath(__file__))
strings = ['0', '8', 'Hg', 'Cholesterol (mg/dL)', 'High fat', '−0.5', '10⁻³', 'Length (µm)',
           'α-tubulin', 'Day 7', 'WWW', 'iiii', 'Ångström', '100 ± 5 °C']
out = {'tool': 'Pillow ' + __import__('PIL').__version__ + ', FreeType ' + str(features.version('freetype2')), 'units': 'font units (size 2048)', 'regular': {}, 'bold': {}}
for face, file in (('regular', 'Inter-Regular.ttf'), ('bold', 'Inter-Bold.ttf')):
    f = ImageFont.truetype(os.path.join(folder, file), size=2048, layout_engine=ImageFont.Layout.BASIC)
    for s in strings:
        out[face][s] = f.getlength(s)  # basic layout applies no kerning
with open(os.path.join(here, 'refs-text.json'), 'w', encoding='utf-8') as fh:
    json.dump(out, fh, ensure_ascii=False, indent=1)
print('wrote refs-text.json')
