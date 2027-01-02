"""Makes deck.cu and light.h in FOLDER (scene.py FOLDER) out of ../radio.cu and ../light.h: the door of the deck, and a tape that moves. Asserts that every place is found."""
import sys, pathlib
SRC = pathlib.Path(__file__).resolve().parents[1]
def patch(name, out, edits):
    text = (SRC / name).read_text()
    for old, new in edits:
        assert text.count(old) == 1, (name, text.count(old), old[:90])
        text = text.replace(old, new)
    (pathlib.Path(sys.argv[1]) / out).write_text(text)

PLACES = '''/* What moves: the door turns about its lower edge, and a tape is anywhere. Both are described where they lie when the deck is closed. */
enum { SET = 1, DOOR = 2, HOLDER = 4, CASSETTE = 8, ALL = 15 };
struct Place {
  float3 x, y, z, from, to;  // the axes of the thing in the room, and a point of it there and here
};
DI float3 turned(const Place& m, float3 v) { return m.x * v.x + m.y * v.y + m.z * v.z; }
DI float3 back(const Place& m, float3 v) { return v3(dot(m.x, v), dot(m.y, v), dot(m.z, v)); }
DI float3 placed(const Place& m, float3 p) { return turned(m, p - m.from) + m.to; }
DI float3 own(const Place& m, float3 p) { return back(m, p - m.to) + m.from; }
'''
LOOK = '''  float3 spk;
  float2 dial_c, dial_h, bay, vfd_c, vfd_h, vu1, vu2, knob, keys_c, keys_h;
'''
GROUPS = '''/* The frame of the door with its lip. */
DI void door_sdf(float3 w, float& d, int& id) {
  float3 p = own(look.door, w);
  float b = rbox(p, v3(BAY_C.x, BAY_C.y, .5f), v3(58.2f, 38.2f, 4.f), 0);
  if (b > 4.f) {
    d = fminf(d, b);
    return;
  }
  float2 q = v2(p.x, p.y);
  float ring = ext(fmaxf(rr2(q, BAY_C, v2(57.7f, 37.7f), 4.f), -rr2(q, BAY_C, v2(52.6f, 34.2f), 2.6f)), p.z, -2.2f, 3.1f, 1.1f);
  if (ring < d) {
    d = ring;
    id = PAINT + 100;
  }
  float lip = ext(rr2(q, v2(BAY_C.x, BAY_C.y + 36.3f), v2(13.f, .8f), .8f), p.z, 2.f, 4.f, .45f);
  if (lip < d) {
    d = lip;
    id = CHROME + 100;
  }
}
/* What holds the tape at the door: a ledge below it, a channel at each side, and two springs. */
DI void holder_sdf(float3 w, float& d, int& id) {
  float3 p = own(look.door, w);
  float b = rbox(p, v3(BAY_C.x, BAY_C.y, -7.f), v3(53.f, 35.f, 7.6f), 0);
  if (b > 4.f) {
    d = fminf(d, b);
    return;
  }
  float3 q = v3(fabsf(p.x - BAY_C.x), p.y - BAY_C.y, p.z);
  float h = rbox(q, v3(0, 33.3f, -7.3f), v3(51.9f, .7f, 6.4f), .25f);
  h = fminf(h, rbox(q, v3(51.5f, 4.f, -7.4f), v3(.55f, 29.5f, 6.3f), .25f));
  float lipped = rbox(q, v3(47.4f, 4.f, -13.4f), v3(4.6f, 29.5f, .4f), .25f);
  // Openings, as in every pressed part.
  lipped = fmaxf(lipped, -rbox(q, v3(46.6f, 2.f, -13.4f), v3(2.4f, 16.f, 3.f), 1.5f));
  h = fminf(h, lipped);
  h = fminf(h, rbox(q, v3(30.f, 29.f, -13.2f), v3(3.4f, 4.6f, .35f), .2f));
  if (h < d) {
    d = h;
    id = ZINC + 100;
  }
}
/* The deck behind the door: the plate with its screws, two spindles, the capstans, the heads on their bridge. */
DI void deck_sdf(float3 p, float& d, int& id) {
  float3 q = v3(fabsf(p.x - BAY_C.x), p.y - BAY_C.y, p.z);
#define V(dist, mat)   \\
  {                    \\
    float _d = (dist); \\
    if (_d < d) {      \\
      d = _d;          \\
      id = mat;        \\
    }                  \\
  }
  float plate = ext(rr2(v2(q.x, q.y), v2(0, 0), v2(55.f, 35.f), 3.f), p.z, -15.f, -13.9f, .35f);
  plate = fmaxf(plate, -ext(length(v2(q.x - 21.25f, q.y + 2.6f)) - 8.2f, p.z, -14.3f, 9.f, .15f));
  plate = fmaxf(plate, -ext(rr2(v2(q.x, q.y), v2(0, -21.f), v2(15.f, 3.4f), 3.4f), p.z, -14.5f, 9.f, .15f));
  plate = fmaxf(plate, -ext(rr2(v2(q.x, q.y), v2(39.f, -29.5f), v2(3.f, 2.f), 1.f), p.z, -14.6f, 9.f, .1f));
  V(plate, ZINC);
  V(rbox(q, v3(39.f, -29.5f, -12.9f), v3(1.5f, .7f, 2.f), .5f), STEEL);  // the feelers for the tabs
  float l = length(v2(q.x - 48.f, q.y + 28.f));
  float head = ext(l - 2.3f, p.z, -14.f, -12.9f, .45f);
  head = fmaxf(head, -ext(fminf(rr2(v2(q.x, q.y), v2(48.f, -28.f), v2(1.5f, .25f), .05f), rr2(v2(q.x, q.y), v2(48.f, -28.f), v2(.25f, 1.5f), .05f)), p.z, -13.4f, 5.f, .02f));
  V(head, STEEL);
  float2 h = v2(q.x - 21.25f, q.y + 2.6f);
  float r = length(h), a = atan2f(h.y, p.x < BAY_C.x ? -h.x : h.x) + 7 * PI, t3 = fmodf(a + PI / 3, 2 * PI / 3) - PI / 3;
  V(ext(r - 6.4f, p.z, -14.6f, -12.6f, .5f), RUBBER);
  V(smin(ext(r - 2.05f, p.z, -14.f, -3.5f, .8f), rbox(v3(r * cosf(t3), r * sinf(t3), p.z), v3(1.9f, 0, -8.6f), v3(1.3f, .42f, 4.3f), .28f), .4f), SPINDLE);
  V(ext(length(v2(q.x - 11.6f, q.y - 26.5f)) - 1.05f, p.z, -14.f, -4.5f, .3f), SPINDLE);
  V(rbox(q, v3(0, 33.5f, -11.6f), v3(36.f, 3.4f, 1.1f), .4f), ZINC);
  V(rbox(q, v3(0, 31.4f, -7.6f), v3(6.6f, 4.6f, 3.6f), .9f), SPINDLE);
  V(ext(length(v2(q.x - 25.f, q.y - 32.f)) - 5.6f, p.z, -11.f, -4.f, .6f), RUBBER);
#undef V
}
'''
change = [
 ("  SPINDLE,\n  NONE\n", "  SPINDLE,\n  ZINC,\n  GLOW,\n  NONE\n"),
 ("struct Look {\n", PLACES + "struct Look {\n  Place door, cassette;\n  int ajar, layer, film, shell, inside, rec;  // is the door open; what the camera sees; where the film lies; black or white; is the tape in the holder\n  float plane;\n"),
 # the tape in its own place
 ("DI void tape_sdf(float3 p, float& d, int& id) {\n  float2 q = v2(p.x - BAY_C.x, p.y - BAY_C.y);\n",
  '''DI void tape_sdf(float3 w, float& d, int& id) {
  float3 p = own(look.cassette, w);
  float far_ = rbox(p, v3(BAY_C.x, BAY_C.y, -6.8f), v3(50.8f, 32.4f, 5.8f), 0);
  if (far_ > 4.f) {
    d = fminf(d, far_);
    return;
  }
  bool out = look.cassette_out;
  float2 q = v2(p.x - BAY_C.x, p.y - BAY_C.y);
'''),
 ("p.z, look.spin < 0 ? -8.f : -11.6f, 5.f, .12f));", "p.z, out ? -14.f : look.spin < 0 ? -8.f : -11.6f, 5.f, .12f));"),
 ("  if (sh < d) {\n    d = sh;\n    id = TAPE;\n  }", '''  if (out) {
    // Where the two halves meet, and the little windows for recording in the back.
    float round_ = rr2(q, v2(0, 0), v2(50.2f, 31.9f), 2.4f);
    sh = fmaxf(sh, -rbox(v3(round_, 0, p.z), v3(0, 0, -7.6f), v3(.28f, 9.f, .13f), .02f));
    float tab = fabsf(rr2(v2(ax, p.z), v2(41.f, -9.6f), v2(3.1f, 1.5f), .3f)) - .16f;
    if (q.y < -28.f) sh = fmaxf(sh, -ext(tab, q.y, -40.f, -31.4f, .02f));
  }
  if (sh < d) {
    d = sh;
    id = TAPE + 200;
  }'''),
 ("    d = st;\n    id = LABEL;", "    d = st;\n    id = LABEL + 200;"),
 ("  if (look.spin >= 0 && length(hub) < 7.f) {", "  if ((look.spin >= 0 || out) && length(hub) < 7.f) {"),
 ("    float c = cosf(look.spin), n = sinf(look.spin);", "    float c = cosf(out ? 0.f : look.spin), n = sinf(out ? 0.f : look.spin);"),
 ("      d = hb;\n      id = HUB;", "      d = hb;\n      id = HUB + 200;"),
 ("    if (sp < d) {\n      d = sp;\n      id = SPINDLE;", "    if (!out && sp < d) {\n      d = sp;\n      id = SPINDLE + 200;"),
 ("    if (head < d) {\n      d = head;\n      id = STEEL;\n    }\n  }\n}\n/* A loudspeaker", "    if (head < d) {\n      d = head;\n      id = STEEL + 200;\n    }\n  }\n}\n" + GROUPS + "/* A loudspeaker"),
 ("DI float map(float3 p, int& id) {\n  float d = 1e9f;\n  id = NONE;\n", '''DI float map(float3 p, int& id, int parts = ALL) {
  float d = 1e9f;
  id = NONE;
  if (parts & DOOR) door_sdf(p, d, id);
  if ((parts & HOLDER) && look.ajar) holder_sdf(p, d, id);
  if ((parts & CASSETTE) && look.tape) tape_sdf(p, d, id);
  if (!(parts & SET)) return d;
'''),
 ("  if (set > 6.f) {\n    d = set;\n  } else {", "  if (set > 6.f) {\n    d = fminf(d, set);\n  } else {"),
 ('''    float door = fmaxf(rr2(q, BAY_C, v2(57.7f, 37.7f), 4.f), -rr2(q, BAY_C, v2(52.6f, 34.2f), 2.6f));
    U(ext(door, p.z, -2.2f, 3.1f, 1.1f), PAINT);
    U(ext(rr2(q, v2(BAY_C.x, BAY_C.y + 36.3f), v2(13.f, .8f), .8f), p.z, 2.f, 4.f, .45f), CHROME);
''', '''    if (look.ajar && bay < 3.f) {
      deck_sdf(p, d, id);
      // The lamp over the tape is behind a small roof.
      U(rbox(p, v3(BAY_C.x, BAY_C.y - 36.f, -1.4f), v3(50.f, 1.5f, 2.9f), .3f), CHASSIS);
    }
'''),
 ('''    if (look.tape && bay < 3.f) {
      float td = d;
      int ti = id;
      tape_sdf(p, td, ti);
      if (td < d) {
        d = td;
        id = ti;
      }
    } else if (bay < 3.f) {''', "    if (!look.ajar && !look.tape && bay < 3.f) {"),
 # glass of the door moves with it: light.h asks where
 ("DI Box bounds() { return {v3(look.mug ? MUG.x - 62.f : LEFT - 14.f, -260, -84), v3(look.stack ? 480.f : DW + 220.f, FLOOR, 94)}; }",
  "DI Box bounds() { return {v3(look.mug ? MUG.x - 62.f : LEFT - 14.f, -260, -84), v3(look.stack ? 480.f : DW + 220.f, FLOOR, look.cassette_out ? 210.f : 94.f)}; }\n/* The glass of the door has its place with the door. */\nDI bool hung(int i) { return i == 1; }"),
 ("DI Mat material(int m, float3 p, float3 n) {\n  Mat k;\n", '''DI Mat material(int m, float3 p, float3 n) {
  Mat k;
  const int part = m / 100;
  const Place& place = part == 2 ? look.cassette : look.door;
  m %= 100;
'''),
 ("    edge = sat(1.f + e / .9f);\n  }\n", "    edge = sat(1.f + e / .9f);\n  }\n  if (part) {  // it is as it is made, wherever it is\n    p = own(place, p);\n    n = back(place, n);\n    k.n = n;\n  }\n"),
 ("bool pit = p.z < -5.9f && p.y < BAY_C.y + 8.f && look.spin < 0;", "bool pit = p.z < -5.9f && p.z > -9.f && p.y < BAY_C.y + 8.f && p.y > BAY_C.y - 12.f && fabsf(p.x - BAY_C.x) < 27.f && look.spin < 0 && (!look.cassette_out || fabsf(p.x - BAY_C.x) < 11.7f);"),
 ("      k.alb = m == LABEL || pit ? v3(.8f) : v3(.03f, .03f, .034f);\n", '''      k.alb = m == LABEL || pit ? v3(.8f) : v3(.03f, .03f, .034f);
      if (look.shell && m == TAPE && !pit) {  // ivory, a little yellowed, darker where fingers and the years have been
        float age = fbm(p.x * .03f + 11, p.y * .035f + p.z * .05f, 4), soil = fbm(p.x * .5f, p.y * .5f + p.z * .4f + 30, 4);
        k.alb = mix3(v3(.72f, .695f, .625f), v3(.66f, .6f, .47f), .7f * step01(.35f, .75f, age)) * (.97f + .05f * noise2(p.x * 3.f, p.y * 3.f));
        float low_ = sat(1.f - edge * 1.4f);
        k.alb = mix3(k.alb, v3(.3f, .25f, .19f), .2f * step01(.5f, .78f, soil) + .1f * step01(.55f, .8f, age) * low_);
        k.alb = mix3(k.alb, v3(.36f, .31f, .25f), .32f * scratches(v2(p.x + p.z, p.y), 26.f, .05f, .45f, 44));
      }
'''),
 ("    case STEEL:\n      k.alb = mix3(v3(.5f", '''    case ZINC: {  // pressed and blackened sheet, bare where it rubs
      float cl = fbm(p.x * .12f, p.y * .12f + p.z * .1f, 4), sc = scratches(v2(p.x + .6f * p.z, p.y), 22.f, .07f, .5f, 17),
            bare = fmaxf(.75f * step01(.55f, .95f, edge + .3f * cl - .1f), .6f * sc) * (part ? .22f : 1.f);
      k.alb = mix3(v3(.085f, .083f, .08f), v3(.105f, .101f, .094f), cl) * (.92f + .16f * noise2(p.x * 1.7f, p.y * 1.7f)) * (part ? .45f : 1.f);
      k.alb = mix3(k.alb, v3(.6f, .57f, .52f), bare);
      k.metal = .55f + .45f * bare;
      k.ax = k.ay = .42f + .05f * cl - .1f * bare;
      if (front) {
        float du = step01(.45f, .85f, fbm(p.x * .2f + 5, p.y * .2f, 4) + .012f * (p.y - BAY_C.y));
        k.alb = mix3(k.alb, v3(.2f, .18f, .155f), .3f * du);
        k.metal *= 1 - .5f * du;
      }
      break;
    }
    case STEEL:
      k.alb = mix3(v3(.5f'''),
 ("  if (!look.pair) {\n    float3 a = v3(44.f, FLOOR", "  if (!look.pair && !look.ajar) {  // its reflection in the open door would look like a stain on the label\n    float3 a = v3(44.f, FLOOR"),
 # a tape one holds and a door one opens have no patches of dust on their upper edges
 ("  if (n.y < -.75f && m != DESK && m != LEATHER && p.y < 150.f) {", "  if (!part && n.y < -.75f && m != DESK && m != LEATHER && p.y < 150.f) {"),
 # seen in the glass of the open door, the ring of the cup looks like a crack
 ("      float r = length(c), ring = expf(-sq((r - 37.f) / .9f)) *", "      float r = length(c), ring = look.ajar ? 0 : expf(-sq((r - 37.f) / .9f)) *"),
 # the red key has a lamp of its own while it records
 ("    case 5:\n      l = {v3(VU1_C.x", "    case 4 + 100:\n      l = {v3(KEY_0 + KEY_W * .5f, KEYS_C.y - 1.2f, .1f), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), 2.3f, 2.3f, v3(30.f), 4, 7};\n      break;\n    case 5:\n      l = {v3(VU1_C.x"),
 ("  switch (i) {\n    case 0:\n      l = {v3(-470", "  switch (i == 4 && look.rec ? 104 : i) {\n    case 0:\n      l = {v3(-470"),
 ("  if (l.kind == 3) {\n", "  if (l.kind == 7) return a * a + b * b > 1 ? v3(0) : l.le;\n  if (l.kind == 3) {\n"),
 ("  k.n = norm(n + b);\n  return k;\n", "  k.n = norm(n + b);\n  if (part) {\n    k.n = turned(place, k.n);\n    k.t = turned(place, k.t);\n  }\n  return k;\n"),
 ('  L.spin = f("spin", -1);\n', '''  L.spin = f("spin", -1);
  L.shell = (int)f("shell", 0);
  L.layer = (int)f("layer", 0);
  L.film = (int)f("film", 0);
  L.plane = f("plane", 0);
  L.rec = (int)f("rec", 0);
  L.ajar = (int)f("ajar", 0);
  L.cassette_out = (int)f("free", 0);
'''),
 ('''    L.spk = v3(38.5f, 187, 27);
  }
  return L;
''', '''    L.spk = v3(38.5f, 187, 27);
  }
  // The door turns about its lower edge: `door` degrees. In it, `lift` mm up, or anywhere (`free 2`): moved by tx ty tz, turned by rx ry rz.
  const float r = PI / 180, a = f("door", 0) * r, c = cosf(a), s = sinf(a);
  const float3 hinge = v3(L.bay.x, L.bay.y + 37.7f, -1.5f);
  L.door = {v3(1, 0, 0), v3(0, c, -s), v3(0, s, c), hinge, hinge};
  const float3 middle = v3(L.bay.x, L.bay.y, -7.5f);
  if (L.cassette_out < 2) {
    L.cassette = L.door;
    const float3 up = v3(0, -f("lift", 0), f("tz", 0));
    L.cassette.to = hinge + v3(0, c * up.y + s * up.z, -s * up.y + c * up.z);
  } else {
    const float x = f("rx", 0) * r, y = f("ry", 0) * r, z = f("rz", 0) * r;
    auto turn3 = [&](float3 v) {  // about x, then y, then z
      v = v3(v.x, cosf(x) * v.y + sinf(x) * v.z, -sinf(x) * v.y + cosf(x) * v.z);
      v = v3(cosf(y) * v.x + sinf(y) * v.z, v.y, -sinf(y) * v.x + cosf(y) * v.z);
      return v3(cosf(z) * v.x - sinf(z) * v.y, sinf(z) * v.x + cosf(z) * v.y, v.z);
    };
    L.cassette = {turn3(v3(1, 0, 0)), turn3(v3(0, 1, 0)), turn3(v3(0, 0, 1)), middle, middle + v3(f("tx", 0), f("ty", 0), f("tz", 0))};
  }
  return L;
'''),
 ("  float plane;\n", "  float plane;\n  int cassette_out;\n") if False else ("/* One of several pictures of the turning hubs", '''/* The film: the plane of the front plate, or one that goes with the door or with a side of the tape. */
DI float3 film(float u, float v) {
  switch (look.film) {
    case 1: return placed(look.door, v3(u, v, look.plane));
    case 2: return placed(look.cassette, v3(u, v, -3.f));
    case 3: return placed(look.cassette, v3(u, BAY_C.y - 31.9f, v));
    case 4: return placed(look.cassette, v3(BAY_C.x + 50.2f, v, u));
    case 5: return placed(look.cassette, v3(BAY_C.x - 50.2f, v, u));
  }
  return v3(u, v, look.plane);
}
/* One of several pictures of the turning hubs'''),
]
edits = []
for old, new in change:
    edits.append((old, new.replace("  float plane;\n};", "")))
edits[1] = (edits[1][0], edits[1][1] + "  int cassette_out;\n")
patch("radio.cu", "deck.cu", edits)

light = [
 ("DI float dist(float3 p) {\n  int i;\n  return map(p, i);", "DI float dist(float3 p, int parts) {\n  int i;\n  return map(p, i, parts);"),
 ("DI float3 normal(float3 p) {", "DI float3 normal(float3 p, int parts = ALL) {"),
 ("float a = dist(v3(p.x + e, p.y - e, p.z - e)), b = dist(v3(p.x - e, p.y - e, p.z + e)), c = dist(v3(p.x - e, p.y + e, p.z - e)),\n        f = dist(v3(p.x + e, p.y + e, p.z + e));",
  "float a = dist(v3(p.x + e, p.y - e, p.z - e), parts), b = dist(v3(p.x - e, p.y - e, p.z + e), parts),\n        c = dist(v3(p.x - e, p.y + e, p.z - e), parts), f = dist(v3(p.x + e, p.y + e, p.z + e), parts);"),
 ("float& t, int& id, bool alone = false) {", "float& t, int& id, int parts = ALL, bool alone = false) {"),
 ("float e = map(o + d * t, id);", "float e = map(o + d * t, id, parts);"),
 ("DI Hit trace(float3 o, float3 d, bool panes, bool alone = false) {", "/* `alone`: only these parts are there, which is how the camera sees one layer of the picture. */\nDI Hit trace(float3 o, float3 d, int panes, int parts, bool alone) {"),
 ("  if (march(o, d, 1e9f, t, id, alone)) {", "  if (march(o, d, 1e9f, t, id, parts)) {"),
 ("  if (ground(o, d, t) && t < h.t) {", "  if (!alone && ground(o, d, t) && t < h.t) {"),
 ("  for (int i = 0; i < LAMPS; i++) {\n    float a, b;\n    if (hit_lamp", "  for (int i = 0; i < LAMPS && !alone; i++) {\n    float a, b;\n    if (hit_lamp"),
 ('''      Pane g = pane(i);
      float3 n = g.n();
      float fall = dot(d, n);''', '''      if (!(panes >> i & 1)) continue;
      Pane g = pane(i);
      const float3 oo = hung(i) ? own(look.door, o) : o, dd = hung(i) ? back(look.door, d) : d;
      float3 n = g.n();
      float fall = dot(dd, n);'''),
 ("t = dot(v3(g.c.x, g.c.y, g.z) - o, n) / fall;", "t = dot(v3(g.c.x, g.c.y, g.z) - oo, n) / fall;"),
 ("rr2(g.on(o + d * t), v2(0, 0), g.h, g.r)", "rr2(g.on(oo + dd * t), v2(0, 0), g.h, g.r)"),
 ("    float3 f0 = v3(P.tx + P.tc * aim.x - P.ts * aim.y, P.ty + P.ts * aim.x + P.tc * aim.y, P.tz);\n", "    float3 f0 = film(aim.x, aim.y);\n"),
 ("      Hit h = trace(o, d, true);\n", '''      // Layer 1 is the set without its door, 2 the holder, 3 the tape, 4 the door with its glass.
      const int layer = first ? look.layer : 0, parts = layer == 0 ? ALL : 1 << (layer == 1 ? 0 : layer == 2 ? 2 : layer == 3 ? 3 : 1);
      Hit h = trace(o, d, layer == 0 ? 255 : layer == 1 ? 253 : layer == 4 ? 2 : 0, parts, layer > 1);
      if (h.kind == 0 && layer > 1) break;
'''),
 ('''        skips++;
        float3 gn = pane(h.i).n();''', '''        skips++;
        const bool on = hung(h.i);  // it is easier to say in the place of the glass
        if (on) {
          h.p = own(look.door, h.p);
          d = back(look.door, d);
        }
        float3 gn = pane(h.i).n();'''),
 ('''          o = h.p + gn * (dot(d, gn) > 0 ? .01f : -.01f);
          if (first) {''', '''          o = h.p + gn * (dot(d, gn) > 0 ? .01f : -.01f);
          if (on) {
            o = placed(look.door, o);
            d = turned(look.door, d);
          }
          if (first) {'''),
 ("          float3 X = v3(1, 0, 0), Y = v3(0, 1, 0), wo = v3(0) - d;\n          for (int i = 0; i < LARGE; i++) {", "          const float3 N_ = on ? turned(look.door, gn) : gn;\n          if (on) h.p = placed(look.door, h.p);\n          for (int i = 0; i < LARGE; i++) {"),
 ("if (c2 > 0 && dot(e, gn) > 0 && clear(h.p + gn * .02f, e, dd))", "if (c2 > 0 && dot(e, N_) > 0 && clear(h.p + N_ * .02f, e, dd))"),
 ("(dot(e, gn) / PI * c2 * 4", "(dot(e, N_) / PI * c2 * 4"),
 ("        o = h.p + d * .004f;\n        continue;", "        if (on) {\n          h.p = placed(look.door, h.p);\n          d = turned(look.door, d);\n        }\n        if (layer == 4) break;  // what lies behind is another layer\n        o = h.p + d * .004f;\n        continue;"),
 ("float3 n = h.m == GROUND ? ground_normal() : normal(h.p);", "float3 n = h.m == GROUND ? ground_normal() : normal(h.p, parts);"),
]
patch("light.h", "light.h", light)
