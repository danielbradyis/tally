"""Tally wordmark (final: build(out, "tally-wordmark", pkg="rubik", fam="rubik", rx=0.12, bar_k=1.0))
Tally wordmark from real OFL fonts: T, a, y outlined from the font; the two l's are bars."""
import sys, os, glob
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen

FD = os.environ.get("FONTS_DIR", "fonts")  # folder holding unpacked @fontsource packages (npm pack @fontsource/rubik)
def font_path(pkg, fam, wt=700):
    return glob.glob(f"{FD}/fontsource-{pkg}-*/package/files/{fam}-latin-{wt}-normal.woff2")[0]

class F:
    def __init__(self, path):
        self.f = TTFont(path)
        self.gs = self.f.getGlyphSet()
        self.cmap = self.f.getBestCmap()
    def g(self, ch):
        n = self.cmap[ord(ch)]
        g = self.gs[n]
        bp = BoundsPen(self.gs); g.draw(bp)
        return n, g, bp.bounds, g.width
    def path(self, ch, x, scale=1.0):
        n, g, _, _ = self.g(ch)
        pen = SVGPathPen(self.gs); g.draw(pen)
        return f'<path transform="translate({x:.1f} 0) scale({scale} -{scale})" d="{pen.getCommands()}"/>'

def build(out, name, pkg, fam, wt=600, stem_override=None, nocap=False, bar_k=1.3, bar_h=0.86, e=(0.095, 0.05), ew=0.024, cap_k=0.62, rx=0.0, gap=0.0, round_eb=True,
          ecol="#000000", t_scale=1.0, kern_ta=0.06, gap_k=1.0):
    f = F(font_path(pkg, fam, wt))
    _, _, tb, tadv = f.g("T")
    H = tb[3]                                   # cap height
    _, _, lb, ladv = f.g("l")
    stem = lb[2] - lb[0]; lsb = lb[0]; rsb = ladv - lb[2]
    _, _, ab, aadv = f.g("a")
    _, _, yb, yadv = f.g("y")
    if stem_override: stem = H * stem_override
    bw = stem * bar_k
    top = H * bar_h
    parts, x = [], 0
    Ht = H * t_scale
    parts.append(f.path("T", x, t_scale)); x += tadv * t_scale - H * kern_ta
    parts.append(f.path("a", x)); x += aadv
    for i in range(2):
        bx = x + lsb * gap_k
        parts.append(f'<rect x="{bx:.1f}" y="{-top:.1f}" width="{bw:.1f}" height="{top:.1f}" rx="{bw*rx:.1f}"/>')
        el = H * e[i]
        if el > 0:
            cx, w, cw = bx + bw/2, H * ew, bw * cap_k
            g0 = H * gap
            yt, yb_ = -top - el - g0, -top - g0 + (0 if g0 else w/2)
            if round_eb:
                d = f"M{cx:.1f} {yb_:.1f} V{yt:.1f}" + ("" if nocap else f" M{cx-cw/2+w/2:.1f} {yt:.1f} H{cx+cw/2-w/2:.1f}")
                parts.append(f'<path d="{d}" stroke="{ecol}" stroke-width="{w:.1f}" stroke-linecap="round" fill="none"/>')
            else:
                parts.append(f'<rect x="{cx-w/2:.1f}" y="{yt:.1f}" width="{w:.1f}" height="{el:.1f}" fill="{ecol}"/>'
                             f'<rect x="{cx-cw/2:.1f}" y="{yt:.1f}" width="{cw:.1f}" height="{w:.1f}" fill="{ecol}"/>')
        x = bx + bw + rsb * gap_k
    parts.append(f.path("y", x)); x += yadv
    pad = H * 0.18
    y0 = -max(Ht, top + H * (max(e) + gap)) - pad
    y1 = -yb[1] + pad
    vb = (-pad, y0, x + 2*pad - (yadv - yb[2]), y1 - y0)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb[0]:.0f} {vb[1]:.0f} {vb[2]:.0f} {vb[3]:.0f}" '
           f'width="{vb[2]*0.5:.0f}" height="{vb[3]*0.5:.0f}">'
           f'<rect x="{vb[0]:.0f}" y="{vb[1]:.0f}" width="{vb[2]:.0f}" height="{vb[3]:.0f}" fill="#fff"/>'
           f'<g fill="#000">{"".join(parts)}</g></svg>')
    open(os.path.join(out, name + ".svg"), "w").write(svg)
    # report: T top vs highest error bar top
    return H, top + H * (max(e) + gap + ew/2)

if __name__ == "__main__":
    out = sys.argv[1]
    V = [
      ("01-inter",        dict(pkg="inter", fam="inter")),
      ("02-rubik",        dict(pkg="rubik", fam="rubik", rx=0.12)),
      ("03-nunito",       dict(pkg="nunito", fam="nunito", wt=700, rx=0.3, stem_override=0.15)),
      ("04-quicksand",    dict(pkg="quicksand", fam="quicksand", wt=700, rx=0.3)),
      ("05-figtree",      dict(pkg="figtree", fam="figtree", rx=0.1)),
      ("06-plus-jakarta", dict(pkg="plus-jakarta-sans", fam="plus-jakarta-sans", rx=0.1)),
      ("07-lexend",       dict(pkg="lexend", fam="lexend", wt=500, rx=0.08)),
      ("08-rubik-carbon",     dict(pkg="rubik", fam="rubik", rx=0.12, ecol="#5C636B", ew=0.028)),
      ("09-rubik-gap",        dict(pkg="rubik", fam="rubik", rx=0.12, gap=0.03, e=(0.08, 0.04))),
      ("10-rubik-bold-gap",   dict(pkg="rubik", fam="rubik", rx=0.12, gap=0.035, e=(0.075, 0.035), ew=0.036, cap_k=0.7)),
    ]
    for name, kw in V:
        H, et = build(out, name, **kw)
        print(name, "T taller:", H > et)
