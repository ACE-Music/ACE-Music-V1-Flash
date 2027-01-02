"""Which pieces are rendered, in millimetres of the picture (z = 0) on the grid of its pixels: plan.py [SAMPLES] writes parts.sh and layout.json."""
import json, math, sys
from desk import *
many = int(sys.argv[1]) if len(sys.argv) > 1 else 1536
SET = {"radio-console": dict(WIDE, fine=4.6, sheet=(-354, -180, 780, 400), args="ex 36 ey -20 lens 2", master=144, keyw=45.5, paper=(207, 65.5, 49, 37, -.03, 15.4), speakers=(36, 228), move=(0, 0, 0, 0)),
       "radio-console-tall": dict(TALL, fine=5.0, sheet=(-140, -148, 280, 430), args="ex 0 ey -20 lens 2 tall 1", master=81, keyw=24.5, paper=(0, 236, 62, 30.5, .008, 7.6), speakers=(0, 122))}
def box(eye, points, margin, fine, sheet):
    at = [seen(eye, *p) for p in points]; snap = lambda v, up: (math.ceil if up else math.floor)(round(v * fine / 2, 4)) * 2 / fine
    x0, y0 = (snap(min(p[i] for p in at) - margin - sheet[i], False) + sheet[i] for i in (0, 1)); x1, y1 = (snap(max(p[i] for p in at) + margin - sheet[i], True) + sheet[i] for i in (0, 1))
    x0, y0, x1, y1 = max(x0, sheet[0]), max(y0, sheet[1]), min(x1, sheet[0] + sheet[2]), min(y1, sheet[1] + sheet[3]); return [round(v, 4) for v in (x0, y0, x1 - x0, y1 - y0)]
out, sh = {}, ["#!/bin/sh", "# The renders of both arrangements; written by plan.py.", "set -e", "part() { file=$1 count=$2 scale=$3 x=$4 y=$5 wide=$6 high=$7; shift 7; [ -n \"$ONLY\" ] && case $file in $ONLY) ;; *) return 0;; esac; ./scene out $file.bin spp $count ppm $scale x0 $x y0 $y wide $wide high $high \"$@\"; }"]
for name, a in SET.items():
    eye, fine, sheet = a["eye"], a["fine"], a["sheet"]; corners = lambda x0, x1, s0, s1, hs: [(x, s, h) for x in (x0, x1) for s in (s0, s1) for h in hs]
    m = a["master"] - 6.6; keys = box(eye, corners(-m, m, 77.9, 103.2, (-4, 7)), .6, fine, sheet)
    x, s, hw, hh, turn, lies = a["paper"]; paper = box(eye, [(x + math.cos(turn) * u * hw - math.sin(turn) * v * hh, s + math.sin(turn) * u * hw + math.cos(turn) * v * hh, h) for u in (-1, 1) for v in (-1, 1) for h in (0, lies + 4)], 3, fine, sheet)
    near = 660 / 810; cones = []
    for side in (-1, 1):
        x, y, r = eye[0] + (a["speakers"][0] + side * a["speakers"][1] - eye[0]) * near, eye[1] + (-124 - eye[1]) * near, 66 * near; cones.append((x, y, r))
    top = max(sheet[1], cones[0][1] - r - 1); wide = []
    for x, y, r in cones:
        x0 = max(sheet[0], x - r - 1); x1 = min(sheet[0] + sheet[2], x + r + 1); snap = lambda v: round(v * fine / 2) * 2 / fine; x0 = snap(x0 - sheet[0]) + sheet[0]; y0 = snap(top - sheet[1]) + sheet[1]; wide.append([round(v, 4) for v in (x0, y0, snap(x1 - x0), snap(-86 - y0))])
    reach = a["pitch"] * 3; caps = box(eye, corners(-reach - 6, reach + 20, 124, 197, (0, 10)), 2, fine, sheet)
    out[name] = dict(fine=fine, sheet=sheet, eye=eye, pitch=a["pitch"], slot=a["slot"], keyStrip=keys, paperStrip=paper, coneStrips=wide, cones=[[round(v, 2) for v in c] for c in cones], capsBox=caps, capsFine=fine * 1.4)
    p = lambda part, count, scale, at, more="": sh.append(f"part {name}-{part} {count} {scale:g} {' '.join(f'{v:g}' for v in at)} {a['args']} {more}".rstrip())
    p("all", many, fine, sheet); p("keys", many, fine, keys, "keys 63"); p("bare", max(64, many // 2), fine / 2, paper, "paper 0")
    for i, strip in enumerate(wide): p(f"cone{i}", max(64, many // 2), fine / 2, strip, "push 3.4")
    p("none", max(64, many // 2), fine * 1.4, caps); p("odd", max(64, many // 2), fine * 1.4, caps, "real 21"); p("even", max(64, many // 2), fine * 1.4, caps, "real 42")
json.dump(out, open("layout.json", "w"), indent=1); open("parts.sh", "w").write("\n".join(sh) + "\n")
