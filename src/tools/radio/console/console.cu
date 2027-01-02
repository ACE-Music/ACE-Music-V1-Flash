// The mixing desk of a recording studio at night, seen from the chair in front of it: the window of the
// control room and two loudspeakers, a bridge of meters, channel strips with the master section between
// them, a row of faders, leather along the lower edge.
// The groups of lamps: 0 cool light from the ceiling behind the desk, 1 an accent from the right, 2 the warm
// lamp over the desk, 3 meters and the strip of glass, 4 display, 5 the recording room behind the window.
#include "shapes.h"

enum {
  ENAMEL,
  BRIDGE,
  MASTER,
  CHASSIS,
  WALNUT,
  ALU,
  GRIP,
  CAP,
  BUTTON,
  FADER,
  SLOT,
  TAPE,
  LEATHER,
  PAPER,
  KEY,
  REDKEY,
  STEEL,
  PAINT,
  CONE,
  CABINET,
  LENS,
  LEVEL,
  FACE,
  APRON,
  RIM,
  GOOSE,
  NONE
};
struct Look {
  int pane, keys, caps, real, paper, arm, tall;
  float lean, c, s, push;
  float master, middle, speakers;  // half the width of the master section, the middle of the room, the loudspeakers left and right of it
  float pitch, slot, ladder, small, meters;  // from fader to fader; the slot, the lights and the buttons beside it; from meter to meter
  float sheet[5];  // the paper: its middle across and along the slope, its halves, how it is turned
  float stand;  // where the faders with the red caps stand
  float at[24];
};  // keys pressed (bits), what is there, how the desk leans, the loudspeakers, and where the other faders stand (mm along the slope)
__constant__ Look look;
#define GROUND NONE
// The slope of the desk begins under the bridge; (x, s, h): across, down the slope, out of it.
const float TOP = -34.f, BACK = -6.f;
#define CX look.middle
#define MASTER_X look.master
const float STRIP = 36.f, REAL = 3, KNOBS = 108.f, FADERS = 192.f, RAIL = 199.5f;
#define DIAL_C v2(0, 21)
#define DIAL_H v2(MASTER_X - 7.f, 16.6f)
#define VFD_C v2(0, 56.5f)
#define VFD_H v2(look.tall ? 63.f : 67.f, 13.8f)
#define KEYS_C v2(0, 90.5f)
#define KEYS_H v2(MASTER_X - 7.f, 12.2f)
#define LEVEL_C v2(108, 55.5f)
#define VU_H v2(24.6f, 17.2f)
#define PAPER_C v2(look.sheet[0], look.sheet[1])
#define PAPER_H v2(look.sheet[2], look.sheet[3])
#define PAPER_A look.sheet[4]
#define VU_P look.meters
#define SLOT_X look.slot
#define LADDER_X look.ladder
#define BED (look.tall ? 30.f : 0.f)  // the leather is deeper upright, where the paper lies on it
#define KEY_W ((MASTER_X - 7.5f) / 3.f)
#define GOOSE_0 v3(126, -104, -30)
#define GOOSE_1 v3(136, -178, 4)
#define GOOSE_2 v3(160, -122, 36)
#define GOOSE_E v3(.32f, .92f, .225f)
const float VU_Y = -58.5f;
const float SLOT_0 = 126.f, SLOT_1 = 188.5f;
const float SPK_Y = -124.f, SPK_Z = -150.f, SPK_R = 68.f, TOE = .25f;
#define SPK_X look.speakers

DI float3 onto(float3 p) {
  float y = p.y - TOP, z = p.z - BACK;
  return v3(p.x, look.c * y + look.s * z, -look.s * y + look.c * z);
}
DI float3 from(float x, float s, float h) { return v3(x, TOP + look.c * s - look.s * h, BACK + look.s * s + look.c * h); }
DI float2 turned(float2 q, float a) {
  float c = cosf(a), s = sinf(a);
  return v2(c * q.x + s * q.y, -s * q.x + c * q.y);
}
DI void screw(float2 q, float h, float r, float turn, float& d, int& id) {
  float l = length(q);
  if (l > r + 1.5f) return;
  float2 u = turned(q, turn);
  float head = ext(l - r, h, -1.f, .55f, .35f);
  head = fmaxf(head, -ext(fminf(rr2(u, v2(0, 0), v2(r * .68f, .2f), .05f), rr2(u, v2(0, 0), v2(.2f, r * .68f), .05f)), h, -.15f, 5.f, .02f));
  if (head < d) {
    d = head;
    id = STEEL;
  }
}
/* A knob: a skirt with its line, a fluted grip that narrows, a coloured cap set into it. */
DI void knob(float2 q, float h, float R, float H, float turn, float& d, int& id) {
  float r = length(q), skirt = ext(r - R, h, .45f, 2.3f, .5f);
  float a = atan2f(q.y, q.x) - turn, n = R > 6.f ? 14.f : 11.f, grip = step01(2.6f, 3.8f, h) * step01(H - .5f, H - 1.6f, h);
  float flute = .5f + .5f * cosf(a * n), rb = R * .83f - .035f * h - .55f * grip * flute * flute;
  float body = ext(r - rb, h, 1.5f, H, .75f);
  body = fmaxf(body, -ext(r - R * .6f, h, H - .9f, H + 5.f, .1f)) * .86f;
  float cap = ext(r - R * .56f, h, H - 2.f, H + .12f, .3f);
  float k = fminf(skirt, body);
  if (k < d) {
    d = k;
    id = GRIP;
  }
  if (cap < d) {
    d = cap;
    id = CAP;
  }
}
DI void button(float2 q, float h, float2 half, float& d, int& id) {
  float b = rbox(v3(q.x, q.y, h), v3(0, 0, .8f), v3(half.x, half.y, 3.4f), .7f);
  if (h > 2.f) b += .35f * expf(-(q.x * q.x / sq(half.x * .6f) + q.y * q.y / sq(half.y * .6f)));
  float rim = ext(fabsf(rr2(q, v2(0, 0), v2(half.x + .55f, half.y + .55f), .9f)) - .4f, h, -.5f, .8f, .25f);
  if (b < d) {
    d = b;
    id = BUTTON;
  }
  if (rim < d) {
    d = rim;
    id = RIM;
  }
}
/* Which row of a channel strip: its middle, and how far to the next one. */
DI int row_of(float s, float& middle, float& edge) {
  const float at[7] = {-60.f, 25.2f, 39.8f, 57.f, 74.8f, 92.6f, 160.f}, mid[6] = {15.f, 32.4f, 48.4f, 66.f, 83.8f, 99.6f};
  int i = 0;
  while (i < 5 && s > at[i + 1]) i++;
  middle = mid[i];
  edge = fminf(s - at[i], at[i + 1] - s);
  return i;
}
DI float strip_x(float x, float s) {
  if (s > KNOBS) return (floorf(x / look.pitch) + .5f) * look.pitch;
  float a = (floorf((fabsf(x) - MASTER_X) / STRIP) + .5f) * STRIP + MASTER_X;
  return x < 0 ? -a : a;
}
DI int strip_i(float cx, float s) { return s > KNOBS ? (int)floorf(cx / look.pitch) : (int)roundf((cx - 18.f) / STRIP); }
/* The six faders in the middle, which are moved: the page draws their caps. */
DI bool is_real(int i) { return i >= -REAL && i < REAL; }
DI float stands(int i) { return is_real(i) ? look.stand : look.caps == 2 ? 157.f : look.at[(i + 132) % 24]; }
DI float turn_of(int i, int row) { return (hash2(i * 3 + 7, row * 5 + 2) - .5f) * 4.2f; }
DI float cap_sdf(float3 q) {  // the cap of a fader: a saddle for a finger, ribs at both ends
  float b = rbox(q, v3(0, 0, 5.6f), v3(6.3f - .05f * q.z, 10.3f, 4.4f), 1.1f);
  float saddle = 22.f - length(v2(q.y, q.z - 29.4f));
  float ribs = fabsf(q.y) > 3.6f ? .2f * (.5f + .5f * cosf(q.y * 4.6f)) : 0.f;
  return fmaxf(b, saddle + ribs) * .92f;
}
DI void strips(float3 q, float& d, int& id) {
#define U(dist, mat)   \
  {                    \
    float _d = (dist); \
    if (_d < d) {      \
      d = _d;          \
      id = mat;        \
    }                  \
  }
  bool faders = q.y > KNOBS;
  float half_ = faders ? look.pitch * .5f : 18.f, cx = strip_x(q.x, q.y), x = q.x - cx, s = q.y, h = q.z, side = half_ - fabsf(x);
  int i = strip_i(cx, s);
  float limit = side + 1.2f;
  limit = fminf(limit, fabsf(s - KNOBS) + .4f);
  U(ext(-99.f, h, -14.f, -2.2f, .1f), CHASSIS);
  if (!faders) {
    U(ext(rr2(v2(x, s), v2(0, KNOBS * .5f - .3f), v2(17.78f, KNOBS * .5f - .5f), .5f), h, -2.4f, 0, .32f), ENAMEL);
    float mid, edge;
    int row = row_of(s, mid, edge);
    limit = fminf(limit, edge + 1.f);
    if (row == 0) {
      knob(v2(x, s - mid), h, 8.6f, 14.6f, turn_of(i, row), d, id);
      screw(v2(fabsf(x) - 14.9f, s - 3.1f), h, 1.45f, hash2(i, x > 0) * 6, d, id);
    } else if (row == 1 || row == 5) {
      button(v2(fabsf(x) - 7.f, s - mid), h, v2(3.5f, 3.1f), d, id);
      if (row == 5) screw(v2(fabsf(x) - 14.9f, s - 104.6f), h, 1.45f, hash2(i, 3 + (x > 0)) * 6, d, id);
    } else if (row == 3) {
      limit = fminf(limit, fabsf(x) + 2.f);
      knob(v2(fabsf(x) - 8.3f, s - mid), h, 5.5f, 11.6f, x < 0 ? turn_of(i, 7) : 3.1415f - turn_of(i, 8), d, id);
    } else
      knob(v2(x, s - mid), h, 7.f, 13.2f, turn_of(i, row), d, id);
  } else {
    float plate = rr2(v2(x, s), v2(0, (KNOBS + FADERS) * .5f), v2(half_ - .22f, (FADERS - KNOBS) * .5f - .35f), .5f);
    float slot = rr2(v2(x, s), v2(SLOT_X, (SLOT_0 + SLOT_1) * .5f), v2(1.35f, (SLOT_1 - SLOT_0) * .5f), 1.3f),
          ladder = rr2(v2(x, s), v2(LADDER_X, 164.f), v2(1.9f, 22.f), .5f);
    U(ext(fmaxf(plate, -fminf(slot, ladder)), h, -2.4f, 0, .32f), ENAMEL);
    U(ext(slot - .5f, h, -14.f, -10.f, .1f), SLOT);
    U(ext(ladder + .05f, h, -3.f, -.25f, .1f), LENS);
    // White tape along the whole row, and what was written on it; it was torn off at the ends of the sections.
    float torn = fabsf(fabsf(q.x) - 3 * look.pitch) - .7f - .5f * noise2(s * 1.7f, i);
    float lift = .1f + .09f * noise2(q.x * .33f, s * .2f) + .25f * sat(1.f - torn / 3.f) * noise2(s * .4f, i * 3);
    U(fmaxf(ext(fabsf(s - 115.3f) - 5.2f, h, -.1f, lift, .04f), -torn) * .8f, TAPE);
    float two = rbox(v3(x - LADDER_X, s - 131.3f, h), v3(0, 0, 0), v3(look.small + .7f, 7.6f, 4.5f), 0);
    if (two > 1.5f) {
      if (two < d) d = two;
    } else {
      button(v2(x - LADDER_X, fabsf(s - 131.3f) - 4.2f), h, v2(look.small, 2.7f), d, id);
      limit = fminf(limit, fabsf(s - 131.3f) + 1.2f);
    }
    if (s > 184.f) screw(v2(fabsf(x) - half_ + 3.1f, s - 188.8f), h, 1.3f, hash2(i, 9 + (x > 0)) * 6, d, id);
    if (is_real(i) ? look.real >> (i + (int)REAL) & 1 : look.caps) {
      float at = stands(i);
      float3 c = v3(x - SLOT_X, s - at, h);
      float near_ = rbox(c, v3(0, 0, 2.f), v3(6.5f, 10.5f, 9.f), 0);
      if (near_ > 1.5f) {
        if (near_ < d) d = near_;
      } else {
        U(cap_sdf(c), FADER);
        U(rbox(c, v3(0, 0, -4.f), v3(.7f, 3.6f, 6.5f), .2f), STEEL);
      }
    }
  }
  if (limit < d) d = limit;
}
DI float key_sdf(float3 q, int i) {
  bool down = look.keys >> i & 1;
  float3 c = v3(q.x - (i - 2.5f) * KEY_W, q.y - KEYS_C.y, q.z - (down ? -3.4f : 1.6f));
  float lean = down ? .0f : .05f, n = cosf(lean), m = sinf(lean);
  c = v3(c.x, n * c.y + m * c.z, -m * c.y + n * c.z);
  float dish = c.z > 0 ? .75f * expf(-(c.x * c.x / 250.f + c.y * c.y / 44.f)) : 0.f;
  return rbox(c, v3(0, 0, -2.f), v3(KEY_W * .5f - .55f, 11.3f, 5.6f), 1.2f) + dish * .85f;
}
DI void master(float3 q, float& d, int& id) {
  float2 e = v2(q.x, q.y);
  float h = q.z, side = fmaxf(MASTER_X - fabsf(q.x), 0.f);
  float limit = fminf(side + .4f, KNOBS - q.y + .4f);
  float dial = rr2(e, DIAL_C, DIAL_H, 1.6f), vfd = rr2(e, VFD_C, VFD_H, 1.4f), keys = rr2(e, KEYS_C, KEYS_H, 1.4f);
  float holes = fminf(fminf(dial, vfd), keys), plate = rr2(e, v2(0, KNOBS * .5f - .3f), v2(MASTER_X - .22f, KNOBS * .5f - .5f), .6f);
  U(ext(fmaxf(plate, -holes), h, -2.6f, .8f, .4f), MASTER);
  float body = ext(plate, h, -26.f, -2.5f, .1f);
  float wells = fminf(fminf(ext(dial, h, -12.f, 9.f, .2f), ext(vfd, h, -4.f, 9.f, .1f)), ext(keys, h, -20.f, 9.f, .2f));
  U(fmaxf(body, -wells), CHASSIS);
  U(ext(fabsf(dial + .1f) - .8f, h, -2.f, 1.9f, .45f), ALU);
  U(ext(fabsf(vfd - .1f) - .6f, h, -2.f, 1.3f, .3f), PAINT);
  if (keys < 6.f && h > -22.f) {
    int i = (int)clampf(q.x / KEY_W + 3.f, 0, 5);
    for (int j = max(0, i - 1); j <= min(5, i + 1); j++) U(key_sdf(q, j), j == 0 ? REDKEY : KEY);
  } else
    d = fminf(d, length(v2(fmaxf(keys, 0), fmaxf(h - 7.6f, 0))));
  // The knob that chooses the station: turned aluminium on a skirt.
  if (!look.tall) {
  float2 k = e - LEVEL_C;
  float r = length(k);
  if (r < 22.f) {
    float a = atan2f(k.y, k.x), teeth = fabsf(fr(a * 72.f / (2 * PI)) - .5f) * 2.f, grip = step01(3.4f, 4.2f, h) * step01(14.2f, 13.2f, h);
    float b = ext(r - 11.6f + .35f * teeth * grip, h, 1.6f, 16.f, .9f);
    b = fmaxf(b, 120.f - length(v3(k.x, k.y, h - 135.1f)));
    U(b * .85f, LEVEL);
    U(ext(r - 13.2f, h, .5f, 2.1f, .45f), PAINT);
  } else if (r - 14.f < d)
    d = fminf(d, r - 14.f);
  // Four square buttons under the name.
  float2 b = v2(q.x + 128.f, q.y - 62.5f);
  float cell = roundf(clampf(b.x / 13.2f, 0, 3)), off = b.x - cell * 13.2f;
  float near_ = rr2(v2(q.x, q.y), v2(-108.2f, 62.5f), v2(25.6f, 4.9f), 0);
  if (near_ < 3.f) {
    button(v2(off, b.y), h - .8f, v2(4.6f, 3.7f), d, id);
    limit = fminf(limit, fmaxf(6.6f - fabsf(off), 0.f) + 1.2f);
  } else
    limit = fminf(limit, length(v2(near_, fmaxf(h - 5.4f, 0))));
  }
  screw(v2(fabsf(q.x) - MASTER_X + 4.2f, fabsf(q.y - 53.7f) - 49.6f), h - .8f, 1.6f, q.x + q.y, d, id);
  if (limit < d) d = limit;
}
DI void bridge(float3 p, float& d, int& id) {
  float i = clampf(roundf((p.x - CX) / VU_P), -7, 7), x = p.x - CX - i * VU_P;
  float2 q = v2(x, p.y - VU_Y);
  float face = rr2(q, v2(0, 0), VU_H, 2.f);
  float plate = ext(fmaxf(fmaxf(p.y + 34.6f, -80.f - p.y), -face), p.z, -9.5f, -6.f, .4f);
  U(plate, BRIDGE);
  float body = ext(fmaxf(p.y + 35.2f, -79.5f - p.y), p.z, -74.f, -9.f, 1.f);
  float well = ext(face, p.z, -15.f, 9.f, .2f);
  U(fmaxf(body, -well), CHASSIS);
  // The instrument: a frame that stands out, its scale, a black cover over the lower part where the needle turns.
  U(ext(fabsf(face - .7f) - 1.25f, p.z, -8.f, -2.4f, .8f), PAINT);
  if (face < 1.f) {
    U(ext(face, p.z, -15.5f, -14.f, .1f), FACE);
    float cover = fmaxf(11.6f - q.y, -30.f);
    cover = smin(cover, length(v2(q.x, q.y - 13.6f)) - 4.2f, 2.f);
    U(ext(fmaxf(cover, face), p.z, -14.5f, -9.6f, .5f), APRON);
  }
  // Thumb screws between the frames, and the shelf of walnut on which nothing should stand.
  float2 s = v2(fabsf(x) - VU_P * .5f, fabsf(p.y + 57.5f) - 19.f);
  screw(s, p.z + 6.f, 1.5f, i * 2.f + (p.y > -57.f), d, id);
  U(rbox(p, v3(0, -83.2f, -38.f), v3(900.f, 3.1f, 38.f), 1.f), WALNUT);
  float limit = VU_P * .5f - fabsf(x) + 2.f;
  if (limit < d) d = limit;
}
/* A loudspeaker: pressed steel basket, rubber roll, paper cone with ribs, a soft cap. `push` moves it out. */
DI void speaker(float2 q, float z, float R, float& d, int& id) {
  float r = length(q), r2 = R - 7.f, hw = R * .075f, rs = r2 - hw, r1 = rs - hw, rc = R * .3f, deep = R * .27f, push = look.push;
  U(ext(fabsf(r - R + 3.6f) - 3.6f, z, -4.f, 1.8f, 1.1f), PAINT);
  float a = atan2f(q.y, q.x), w = PI / 4, t = fmodf(a + 8 * PI + w * .5f, w) - w * .5f;
  screw(v2(r * cosf(t) - R + 3.6f, r * sinf(t)), z - 1.6f, 1.9f, t, d, id);
  float out = clampf((r2 - r) / (2 * hw), 0.f, 1.f), roll = length(v2(r - rs, z + 3.6f - push * out)) - hw;
  if (r > r1 - 5.f) {
    U(fminf(roll, ext(fmaxf(r - r2 - 1.f, r1 - r), z, -9.f, -3.8f + push * out, .1f)), CONE);
  }
  float s;
  if (r > rc) {
    float u = clampf((r1 + .4f - r) / (r1 - rc), 0.f, 1.f);
    s = -4.f + push - deep * powf(u, 1.2f) + .22f * cosf(u * 38.f) * step01(.12f, .2f, u) * step01(.86f, .74f, u);
  } else {
    float u = r / rc;
    s = -4.f + push - deep + .6f + R * .15f * (sqrtf(1.f - .8f * u * u) - .447f) / .553f;
  }
  if (r < r1 + hw) U((z - s) * .74f, CONE);
}
DI void monitor(float3 p, float& d, int& id) {
  float mx = fabsf(p.x - CX) - SPK_X, mz = p.z - SPK_Z, c = cosf(TOE), s = sinf(TOE);
  float3 q = v3(c * mx + s * mz, p.y - SPK_Y, -s * mx + c * mz);
  float box = rbox(q, v3(0, -46.f, -100.f), v3(92.f, 140.f, 100.f), 5.f);
  if (box > 6.f) {  // the basket stands out a little
    if (box - 3.f < d) d = box - 3.f;
    return;
  }
  float2 e = v2(q.x, q.y), t = v2(q.x, q.y + 118.f);
  float hole = length(e) - SPK_R + 1.5f, tw = length(t) - 37.f;
  float front = fmaxf(box, -ext(hole, q.z, -40.f, 9.f, .2f));
  front = fmaxf(front, -ext(tw + 1.5f, q.z, -14.f, 9.f, .2f));
  U(front, CABINET);
  U(ext(fabsf(tw + 2.f) - 2.f, q.z, -3.f, 1.2f, .8f), PAINT);
  if (tw < 2.f) {
    float r = length(t);
    U((q.z + 13.f - 11.f * powf(sat(r / 36.f), 1.6f)) * .7f, PAINT);
    U(length(v3(t.x, t.y, q.z + 18.f)) - 13.f, CONE);
  }
  if (hole < 4.f) speaker(e, q.z, SPK_R, d, id);
}
/* A little lamp on a bent neck, which stands on the bridge. */
DI float3 neck(float t) {
  const float3 a = GOOSE_0, b = GOOSE_1, c = GOOSE_2;
  return a * sq(1 - t) + b * (2 * t * (1 - t)) + c * (t * t);
}
DI void goose(float3 p, float& d, int& id) {
  const float3 a = GOOSE_0, c = GOOSE_2, e = GOOSE_E;
  float all = rbox(p, v3((a.x + c.x) * .5f, -117.f, 4.f), v3(fabsf(c.x - a.x) * .5f + 13.f, 34.f, 50.f), 0);
  if (all > 4.f) {
    if (all < d) d = all;
    return;
  }
  U(ext(length(v2(p.x - a.x, p.z - a.z)) - 6.f, -p.y, 86.f, 90.5f, 1.f), GOOSE);
  U(capsule(p, v3(a.x, -86.f, a.z), a, 3.1f), GOOSE);
  float best = 1e9f, t = 0;
  float3 from_ = a;
  const int N = 18;
  for (int i = 1; i <= N; i++) {
    float3 to = neck((float)i / N), f = to - from_, g = p - from_;
    float u = sat(dot(g, f) / dot(f, f)), l = length(g - f * u);
    if (l < best) {
      best = l;
      t = (i - 1 + u) / N;
    }
    from_ = to;
  }
  U((best - 2.1f + .22f * cosf(t * 400.f)) * .8f, GOOSE);
  float3 q = p - c;
  float l = dot(q, e), r = length(q - e * l), R = mixf(4.6f, 11.f, step01(-3.f, 25.f, l));
  float shell = fmaxf(fabsf(r - R + .5f) - .5f, fabsf(l - 9.f) - 13.f);
  U(shell * .8f, GOOSE);
  U(fmaxf(r - R + .3f, fabsf(l + 1.f) - 3.f) * .8f, GOOSE);
}
DI float map(float3 p, int& id) {
  float d = 1e9f;
  id = NONE;
  float3 q = onto(p);
  // The desk: nothing on it is higher than 17 mm.
  float desk = fmaxf(q.z - 17.f, fmaxf(-2.f - q.y, q.y - RAIL));
  if (desk > 2.f)
    d = desk;
  else {
    if (q.y < KNOBS && fabsf(q.x) < MASTER_X)
      master(q, d, id);
    else
      strips(q, d, id);
    U(rbox(q, v3(0, (FADERS + RAIL) * .5f, -6.f), v3(900.f, (RAIL - FADERS) * .5f - .15f, 9.6f), 1.3f), WALNUT);
  }
  // Leather, filled, sewn along its upper edge and across every four strips.
  {
    float2 e = v2(fmaxf(fabsf(q.y - 222.f - BED) - 22.f - BED, 0), fmaxf(fabsf(q.z + 6.f) - 15.f, 0));
    float b = length(e);
    if (b > 5.f) {
      if (b - 1.f < d) d = b - 1.f;
    } else {
      float x = q.x + 36.f, cell = fabsf(fr(x / 144.f + .5f) - .5f) * 144.f, seam = fabsf(q.y - 206.8f);
      float puff = 2.2f * (1.f - expf(-cell / 5.5f)) + 1.1f * (1.f - expf(-seam / 2.6f));
      float fold = .5f * (fbm(q.x * .05f, q.y * .13f + 9, 3) - .5f) * 2.f + .5f * expf(-cell / 9.f) * sinf(q.y * .9f + 2.f * noise2(q.y * .2f, q.x * .01f));
      U((rbox(q, v3(0, 222.f + BED, -7.f), v3(900.f, 20.5f + BED, 12.8f), 11.f) + 3.3f - puff - fold * .6f) * .8f, LEATHER);
    }
  }
  float b = rbox(p, v3(0, -61.f, -38.f), v3(900.f, 27.f, 38.f), 0);
  if (b > 4.f) {
    if (b - 1.f < d) d = b - 1.f;
  } else
    bridge(p, d, id);
  if (p.y < -40.f) monitor(p, d, id);  // further down the bridge hides it
  if (look.arm) goose(p, d, id);
  // The sheet with the songs of this side lies on the knobs.
  if (look.paper) {
    float2 e = turned(v2(q.x - PAPER_C.x, q.y - PAPER_C.y), PAPER_A);
    float lies = look.tall ? 7.6f : 15.4f, b = rbox(v3(e.x, e.y, q.z), v3(0, 0, lies + 2.1f), v3(PAPER_H.x, PAPER_H.y, 3.5f), 0);
    if (b > 2.f) {
      if (b < d) d = b;
    } else {
      float u = e.x / PAPER_H.x, v = e.y / PAPER_H.y, bend = lies + (look.tall ? 1.8f : 3.6f) * powf(sat((u + v) * .5f), 5.f) + 1.6f * powf(sat((-u + v) * .5f), 6.f) + .5f * fbm(e.x * .03f, e.y * .04f, 2);
      U(ext(rr2(e, v2(0, 0), PAPER_H, .4f), q.z, bend - .12f, bend + .12f, .05f) * .88f, PAPER);
    }
  }
#undef U
  return d;
}
// ---- lamps ----
const int METERS = 15, FIRST = 5, LAMPS = FIRST + METERS + 4, LARGE = 3, SKY = FIRST + METERS, CEILING = SKY + 1, SIDE = SKY + 2, LITTLE = SKY + 3;
DI Lamp lamp(int i) {
  Lamp l;
  l.kind = 0;
  float3 X = v3(1, 0, 0);
  if (i >= FIRST && i < SKY) {
    // Two bulbs over the glass: the light falls across the scale and fades towards the cover.
    float3 n = norm(v3(0, .86f, -.5f));
    l = {v3(CX + (i - FIRST - 7) * VU_P, VU_Y - VU_H.y + 1.3f, -8.9f), X, cross(n, X), n, 19, 1.9f, v3(8.5f), 3, 8};
    return l;
  }
  switch (i) {
    case 0: {
      float3 n = norm(v3(0, .96f, .28f));
      l = {v3(CX, -600, -150), X, cross(n, X), n, 420, 90, v3(10.f), 0, 1};
      break;
    }
    case 1: {
      float3 n = norm(v3(-1, .1f, -.28f));
      l = {v3(600, -50, 205), norm(v3(-.28f, 0, 1)), v3(0, 1, 0), n, 60, 170, v3(11.f), 1, 5};
      break;
    }
    case 2: {
      float3 c = v3(-390, -215, 250), n = norm(v3(-10, 40, 35) - c), u = norm(cross(n, v3(0, 0, 1)));
      l = {c, u, cross(n, u), n, 34, 34, v3(92.f), 2, 2};
      break;
    }
    case 3:
      l = {from(0, DIAL_C.y, -11.6f), X, v3(0, look.c, look.s), v3(0, -look.s, look.c), DIAL_H.x - 1, DIAL_H.y - .9f, v3(1.f), 3, 3};
      break;
    case 4:
      l = {from(0, VFD_C.y, -3.6f), X, v3(0, look.c, look.s), v3(0, -look.s, look.c), VFD_H.x - .9f, VFD_H.y - .9f, v3(.6f), 4, 0};
      break;
    case SKY:
      l = {v3(0, -210, -700), X, v3(0, 1, 0), v3(0, 0, 1), 760, 260, v3(1.f), 5, 6};
      break;
    case SIDE: {  // a little of it from the left, where the door stands open
      float3 n = norm(v3(.8f, .12f, -.5f));
      l = {v3(-620, -180, 420), norm(cross(v3(0, 1, 0), n)), v3(0, 1, 0), n, 150, 220, v3(.7f), 0, 0};
      l.v = norm(cross(n, l.u));
      break;
    }
    case LITTLE: {
      float3 n = GOOSE_E, u = norm(cross(n, v3(0, 0, 1)));
      l = {GOOSE_2 + n * 14.f, u, cross(n, u), n, 6.5f, 6.5f, v3(34.f), 2, 7};
      break;
    }
    default:
      l = {v3(120, -700, 800), X, norm(v3(0, -.7f, -.7f)), norm(v3(0, .7f, -.7f)), 600, 380, v3(.05f), 0, 0};
      break;  // what the ceiling gives back
  }
  return l;
}
DI float3 glow(const Lamp& l, float a, float b, float3 dir) {  // a and b from -1 to 1; dir leaves the lamp
  if (l.kind == 1) {  // five soft boxes in a row
    float x = fr((a * .5f + .5f) * 5.f), e = step01(0, .08f, x) * step01(1.f, .92f, x) * step01(1.f, .85f, fabsf(b));
    return l.le * e;
  }
  if (l.kind == 2) {
    float r = a * a + b * b;
    if (r > 1) return v3(0);
    return l.le * (powf(fmaxf(dot(dir, l.n), 0), 15.f) * (1.2f - .5f * r));
  }
  if (l.kind == 7) return a * a + b * b < 1 ? l.le * (.3f + .7f * fmaxf(dot(dir, l.n), 0)) : v3(0);
  if (l.kind == 8) return l.le * (.35f + .9f * expf(-sq((fabsf(a) - .48f) / .34f)));
  if (l.kind == 3) {
    float x = a * l.hu, s = 0;
    for (int i = -2; i <= 2; i++) s += expf(-sq((x - i * 54.f) / 30.f));
    return l.le * (.55f + .75f * s) * (.75f + .35f * b);
  }
  if (l.kind == 5) return l.le * (step01(.62f, .5f, fabsf(fabsf(a) - .5f) * 1.6f) * step01(1.f, .9f, fabsf(b)));  // two tubes
  if (l.kind == 6) {
    float s = .3f + .5f * step01(-.2f, 1.f, b);
    for (int i = 0; i < 9; i++) {
      float r = .05f + .05f * hash2(i, 5);
      if (sq(a - (hash2(i, 3) * 1.5f - .75f)) + sq((b - (hash2(i, 8) * 1.2f - .5f)) * .35f) < r * r * .3f) s += 3.f + 6.f * hash2(i, 9);
    }
    return l.le * s;
  }
  return l.le;
}
/* Glass: the strip with the stations, the display, the meters. */
DI Pane pane(int i) {
  if (i < METERS) return {v2(CX + (i - 7) * VU_P, VU_Y), v2(VU_H.x - .3f, VU_H.y - .3f), -5.4f, 1.8f};
  float2 c = i == METERS ? DIAL_C : VFD_C, h = i == METERS ? DIAL_H : VFD_H;
  float3 p = from(c.x, c.y, i == METERS ? .3f : .1f);
  return {v2(p.x, p.y), v2(h.x - .5f, h.y - .5f), p.z, 1.2f, look.lean};
}
DI int pane_count() { return METERS + 2; }
/* All that map() knows lies in here. */
DI Box bounds() { return {v3(CX - 480.f, -330, -290), v3(CX + 480.f, 262, 178)}; }
DI bool ground(float3 o, float3 d, float& t) { return false; }
DI float3 ground_normal() { return v3(0, -1, 0); }
/* Lamps that are seen themselves are drawn by the page: the picture leaves them dark. */
DI bool live(int i) { return i >= LARGE && i != SKY && i != LITTLE; }
/* How likely a lamp is asked: the large ones always, the small ones when they are near. */
DI float chance(int i, float3 p) {
  if (i < LARGE || i == SKY || i == SIDE || i == LITTLE) return 1;
  if (i == CEILING) return .35f;
  Lamp l = lamp(i);
  float3 q = p - l.c;
  float a = fmaxf(fabsf(dot(q, l.u)) - l.hu, 0), b = fmaxf(fabsf(dot(q, l.v)) - l.hv, 0), c = dot(q, l.n);
  if (c < -.01f) return 0;
  float d = a * a + b * b + c * c, r = i == 3 ? 60.f : i == 4 ? 40.f : 30.f;
  d = r * r / (d + 1);
  return d < .01f ? 0 : clampf(d, .03f, 1);
}

// ---- what things are made of ----
DI Mat material(int m, float3 p, float3 n) {
  Mat k;
  k.n = n;
  k.t = v3(1, 0, 0);
  k.metal = 0;
  k.ax = k.ay = .3f;
  k.f0 = .04f;
  k.alb = v3(.5f);
  int dummy;
  float edge = sat(1.f + map(p - n * .9f, dummy) / .9f), crease = sat(1.f - map(p + n * 2.6f, dummy) / 2.6f);
  float3 q = onto(p), b = v3(0);  // b: how the surface leans
  float2 e = v2(q.x, q.y);
  float cx = strip_x(q.x, q.y), x = q.x - cx, s = q.y, up = -look.s * n.y + look.c * n.z;  // up: how far it looks out of the desk
  int strip = strip_i(cx, s);
  float mid, border;
  int row = row_of(s, mid, border);
  float dust = step01(.42f, .78f, fbm(q.x * .22f + 3, q.y * .22f, 4)) * sat(up);
  switch (m) {
    case ENAMEL: {
      // Grey enamel, a little different on every module, gone down to the metal beside the faders where fingers rest.
      float tone = .9f + .2f * hash2(strip, s > KNOBS), cloud = fbm(q.x * .04f, q.y * .05f, 4), fine = noise2(q.x * 3.3f, q.y * 3.3f);
      k.alb = v3(.165f, .188f, .197f) * tone * (.84f + .3f * cloud) * (.95f + .1f * fine);
      float finger = 0;
      if (s > KNOBS) finger = (is_real(strip) ? .3f : .35f + .6f * hash2(strip, 77)) * expf(-sq((fabsf(x - SLOT_X) - 7.6f) / 2.6f)) * step01(130.f, 146.f, s) * step01(186.f, 168.f, s);
      else if (row != 1 && row != 5) finger = .55f * expf(-sq((length(v2(x, s - mid)) - 10.f) / 2.6f));
      float spots = fbm(q.x * .55f, q.y * .42f + 60, 5), where = finger * (.5f + 1.f * fbm(q.x * .1f + strip * 3.1f, q.y * .07f, 3));
      float grain = fbm(q.x * 1.9f + 9, q.y * 1.3f, 3);
      float bare = step01(.0f, .1f, where * .6f + spots * .42f + grain * .24f - .78f) * (.35f + .65f * step01(.3f, .6f, grain));
      bare = fmaxf(bare, step01(.5f, .62f, edge * .8f + .45f * spots - .08f));
      float sc = fmaxf(scratches(e, 30.f, .06f, .4f, 1), .8f * scratches(e, 75.f, .12f, .22f, 4));
      bare = fmaxf(bare, .7f * sc);
      float ink = 0;
      if (up > .8f) {
        if (s > KNOBS && (is_real(strip) || look.tall))  // a scale of its own for what is set here, the plain one for the others
        {
          float u = x - SLOT_X + 14.5f;
          ink = u < 24.f && !(look.tall && u < 4.4f) ? tex(6, u + 32.f * (is_real(strip) ? strip + REAL : 2 * REAL), s - 122.f) : 0;
        }
        else
          ink = fmaxf(tex(0, x + 18.f, s), s > 122.5f && s < 129.5f ? tex(4, q.x + 432.f, s - 111.5f) : 0);
      }
      ink *= mixf(.45f + .55f * step01(.12f, .3f, fbm(q.x * .9f + 7, q.y * .9f, 4) - .05f * finger), 1.f, s > KNOBS && is_real(strip) ? .7f : 0.f) * (1 - bare);
      k.alb = mix3(k.alb, v3(.8f, .78f, .72f), ink);
      // A dark rim lies between the paint and the metal.
      float rim = step01(.0f, .5f, bare) * step01(1.f, .6f, bare);
      k.alb = mix3(mix3(k.alb, v3(.07f, .066f, .06f), .7f * rim), v3(.42f, .4f, .37f) * (.75f + .35f * grain), bare);
      k.metal = bare;
      k.ax = k.ay = mixf(.36f + .14f * cloud - .1f * finger, .46f, bare);
      b.x = (noise2(q.x * 1.4f, q.y * 1.4f) - .5f) * .035f + sc * .12f;
      b.y = (noise2(q.x * 1.4f + 30, q.y * 1.4f) - .5f) * .035f + sc * .12f;
      k.alb = mix3(k.alb, v3(.075f, .068f, .058f), .6f * crease * (1 - .5f * bare));
      k.alb = mix3(k.alb, v3(.33f, .3f, .26f), .34f * dust * fmaxf(crease, step01(14.f, 0.f, s)));
      break;
    }
    case BRIDGE: {
      float cloud = fbm(p.x * .03f, p.y * .05f, 4), fine = noise2(p.x * 5.f, p.y * 5.f), sc = scratches(v2(p.x, p.y), 40.f, .06f, .35f, 14);
      float bare = fmaxf(step01(.52f, .62f, edge * .8f + .4f * fbm(p.x * .5f, p.y * .5f, 4) - .05f), .6f * sc);
      k.alb = v3(.06f, .066f, .07f) * (.8f + .4f * cloud);
      k.alb = mix3(k.alb, v3(.55f, .53f, .49f), fmaxf(bare, .85f * (n.z > .8f ? tex(5, p.x - CX - VU_P * roundf((p.x - CX) / VU_P) + 57.6f * (roundf((p.x - CX) / VU_P) * (look.tall ? 3.f : 1.f) + 7.5f), p.y + 41.2f) : 0)));
      k.metal = bare;
      k.ax = k.ay = .42f + .1f * fine;
      b.x = (fine - .5f) * .1f;
      b.y = (noise2(p.x * 5.f + 30, p.y * 5.f) - .5f) * .1f;
      break;
    }
    case MASTER: {
      // Black anodised aluminium, brushed.
      float line = noise2(q.x * .06f, q.y * 14.f), line2 = noise2(q.x * .2f + 40, q.y * 29.f), cloud = fbm(q.x * .035f, q.y * .05f, 4);
      float hand = expf(-sq(fmaxf(fabsf(q.y - KEYS_C.y) - 12.f, 0) / 5.f)) + expf(-sq(fmaxf(length(e - LEVEL_C) - 14.f, 0) / 7.f));
      float sc = fmaxf(scratches(e, 36.f, .06f, .5f, 21), scratches(e, 90.f, .14f, .25f, 24));
      float bare = fmaxf(step01(.5f, .64f, edge * .85f + .36f * fbm(q.x * .5f, q.y * .5f, 4)), .6f * sc);
      float ink = up > .8f ? (look.tall ? 0.f : tex(3, q.x + MASTER_X, q.y)) * step01(.1f, .22f, fbm(q.x * .9f + 7, q.y * .9f, 4)) : 0;
      k.alb = mix3(v3(.052f, .05f, .05f), v3(.1f, .09f, .078f), .5f * cloud + .3f * hand * fbm(q.x * .12f, q.y * .12f, 3)) * (.85f + .3f * line);
      k.alb = mix3(k.alb, v3(.72f, .7f, .66f), bare);
      k.metal = 1;
      k.ax = .36f + .08f * cloud;
      k.ay = .56f;
      b.y = (line - .5f) * .07f + (line2 - .5f) * .05f + sc * .2f;
      b.x = sc * .14f;
      if (ink > .02f) {
        k.alb = mix3(k.alb, v3(.66f, .64f, .58f), ink);
        k.metal = 1 - ink;
      }
      k.alb = mix3(k.alb, v3(.3f, .27f, .23f), .3f * dust * crease);
      break;
    }
    case CHASSIS:
      k.alb = v3(.014f, .014f, .015f);
      k.ax = k.ay = .5f;
      break;
    case WALNUT: {
      float pore, v = p.y > 0 ? q.y + q.z * .8f : p.y * 1.2f + p.z;
      k.alb = wood(p.x + (p.y > 0 ? 900.f : 0.f), v * 1.3f, v3(.04f, .02f, .011f), v3(.25f, .13f, .066f), pore);
      float worn = step01(.25f, .8f, edge + .3f * fbm(p.x * .05f, v * .3f, 3) - .12f);
      k.alb = mix3(k.alb, v3(.4f, .235f, .12f), .5f * worn);
      float sc = scratches(v2(p.x, v), 34.f, .09f, .4f, 7);
      k.alb = mix3(k.alb, v3(.45f, .29f, .17f), .4f * sc);
      k.ax = k.ay = .2f + .2f * pore + .14f * fbm(p.x * .03f, v * .1f, 3);
      break;
    }
    case ALU: {
      float line = noise2(q.x * .12f, q.y * 9.f + q.z * 9.f);
      k.alb = mix3(v3(.74f, .72f, .68f), v3(.4f, .34f, .26f), .5f * step01(.5f, .8f, fbm(q.x * .1f, q.y * .3f, 4))) * (.9f + .15f * line);
      k.metal = 1;
      k.ax = .2f;
      k.ay = .32f;
      break;
    }
    case GRIP: {
      float2 c = row == 3 ? v2(fabsf(x) - 8.3f, s - mid) : v2(x, s - mid);
      float a = atan2f(c.y, c.x), t = row == 3 ? (x < 0 ? turn_of(strip, 7) : 3.1415f - turn_of(strip, 8)) : turn_of(strip, row), r = length(c);
      float2 l = turned(c, t - PI * .5f);
      float line = step01(.42f, .3f, fabsf(l.x)) * step01(0.f, .6f, -l.y) * step01(.3f, .8f, up + (q.z > 3.f ? 0.f : .3f));
      float shine = .5f + .5f * noise2(a * 9.f, q.z * 2.f);
      k.alb = mix3(v3(.03f, .03f, .032f), v3(.085f, .08f, .074f), .7f * edge * shine);
      k.alb = mix3(k.alb, v3(.2f, .18f, .155f), .5f * step01(6.5f, 2.3f, q.z) * step01(.35f, .7f, noise2(a * 14.f, q.z * 1.3f)) + .25f * dust);
      k.alb = mix3(k.alb, v3(.72f, .7f, .64f), .9f * line);
      k.ax = k.ay = .3f + .12f * shine;
      break;
    }
    case CAP: {
      // Few colours: the same row has the same one on every strip.
      const float3 tint[6] = {{.33f, .035f, .022f}, {0, 0, 0}, {.035f, .115f, .2f}, {.34f, .32f, .27f}, {.36f, .185f, .022f}, {0, 0, 0}};
      float2 c = row == 3 ? v2(fabsf(x) - 8.3f, s - mid) : v2(x, s - mid);
      float t = row == 3 ? (x < 0 ? turn_of(strip, 7) : 3.1415f - turn_of(strip, 8)) : turn_of(strip, row);
      float2 l = turned(c, t - PI * .5f);
      float f = fbm(q.x * .5f, q.y * .5f, 3), sc = scratches(e, 9.f, .05f, .5f, 31), line = step01(.5f, .38f, fabsf(l.x)) * step01(0.f, .5f, -l.y);
      k.alb = tint[row] * (.75f + .5f * f) * (hash2(strip, row * 3) > .12f ? 1.f : .8f);
      k.alb = mix3(k.alb, v3(.5f), .25f * sc + .12f * edge);
      k.alb = mix3(k.alb, row == 3 ? v3(.03f) : v3(.78f, .76f, .7f), line);
      k.ax = k.ay = .4f + .16f * f;
      k.alb = mix3(k.alb, v3(.4f, .36f, .3f), .1f * dust);
      break;
    }
    case BUTTON: {
      // Milky plastic, which the page lights; some are grey.
      bool big = s < KNOBS && fabsf(q.x) < MASTER_X;
      float f = fbm(q.x * .6f, q.y * .6f, 3), pick = hash2(strip * 2 + (x > 0), s < KNOBS ? row + 90 : s < 131.3f ? 98 : 99);
      k.alb = (big || pick > .55f ? v3(.42f, .4f, .345f) : pick > .25f ? v3(.13f, .135f, .14f) : v3(.27f, .075f, .05f)) * (.85f + .25f * f);
      k.alb = mix3(k.alb, v3(.6f, .58f, .53f), .35f * edge);
      k.ax = k.ay = .25f + .1f * f;
      break;
    }
    case FADER: {
      float at = stands(strip);
      bool red = is_real(strip);
      float3 c = v3(x - SLOT_X, s - at, q.z);
      float f = fbm(q.x * .3f, q.y * .2f, 4), sc = scratches(e, 11.f, .05f, .6f, 61), finger = expf(-sq(c.x / 4.f) - sq(c.y / 5.f));
      float3 base = red ? v3(.3f, .034f, .022f) : (strip + 120) % 8 == 5 || (strip + 120) % 8 == 2 ? v3(.1f, .125f, .14f) : v3(.52f, .495f, .43f);
      k.alb = base * (.82f + .3f * f);
      k.alb = mix3(k.alb, v3(.16f, .125f, .085f), .42f * step01(.5f, .8f, fbm(c.x * .5f + strip * 9, c.y * .4f, 4)) * (1 - finger));
      if (q.z > 4.f && fabsf(c.y) > 3.4f) k.alb = k.alb * (.72f + .28f * (.5f - .5f * cosf(c.y * 4.6f)));
      if (fabsf(c.y) < .42f) k.alb = red || lum(base) < .2f ? v3(.72f, .7f, .64f) : v3(.022f);
      k.alb = mix3(k.alb, v3(.62f, .6f, .54f), .3f * edge + .2f * sc);
      k.ax = k.ay = .3f - .08f * finger + .1f * f;
      break;
    }
    case RIM:
      k.alb = mix3(v3(.03f), v3(.12f, .11f, .1f), .5f * edge * noise2(q.x * 2.f, q.y * 2.f));
      k.ax = k.ay = .34f;
      break;
    case GOOSE: {
      float w = fbm(p.x * .4f, p.y * .4f + p.z * .3f, 3);
      k.alb = mix3(v3(.035f, .034f, .034f), v3(.5f, .45f, .36f), step01(.5f, .66f, edge * .5f + .5f * w));
      k.metal = .0f;
      k.f0 = .08f;
      k.ax = k.ay = .22f + .1f * w;
      break;
    }
    case SLOT:
      k.alb = v3(.012f);
      k.ax = k.ay = .6f;
      break;
    case TAPE: {
      float f = fbm(q.x * .09f, q.y * .2f, 4), w = noise2(q.x * 1.1f, q.y * .5f), ink = look.tall ? 0.f : tex(4, q.x + 432.f, s - 110.f);
      k.alb = mix3(v3(.74f, .72f, .66f), v3(.55f, .47f, .34f), .6f * step01(.4f, .75f, f)) * (.93f + .09f * w);
      k.alb = mix3(k.alb, v3(.012f, .012f, .02f), sat(1.25f * ink));
      k.ax = k.ay = .42f;
      b.x = (noise2(q.x * .8f, q.y * .25f) - .5f) * .16f;
      b.y = (noise2(q.x * .3f, q.y * .9f) - .5f) * .1f;
      break;
    }
    case LEATHER: {
      float a = noise2(q.x * 1.1f, q.y * 1.15f), c = noise2(q.x * 2.3f + 9, q.y * 2.4f), g = .6f * a + .4f * c,
            worn = step01(.4f, .75f, fbm(q.x * .02f, q.y * .06f, 4) + .1f), cell = fabsf(fr((q.x + 36.f) / 144.f + .5f) - .5f) * 144.f;
      float stitch = expf(-sq((fabsf(q.y - 206.8f) - 1.9f) / .4f)) * step01(.25f, .4f, fabsf(fr(q.x / 3.4f) - .5f) * 2.f) +
                     expf(-sq((cell - 2.1f) / .4f)) * step01(.25f, .4f, fabsf(fr(q.y / 3.4f) - .5f) * 2.f);
      k.alb = mix3(v3(.06f, .024f, .015f), v3(.17f, .08f, .046f), .6f * worn * (.5f + .5f * g));
      k.alb = mix3(k.alb, v3(.24f, .17f, .105f), .6f * sat(stitch));
      k.ax = k.ay = .34f + .16f * g - .06f * worn;
      float ca = noise2(q.x * .35f, q.y * .4f);
      b = v3((a - .5f) * .2f + (c - .5f) * .14f, (ca - .5f) * .1f + (noise2(q.x * 1.1f + 50, q.y * 1.15f) - .5f) * .2f, 0);
      break;
    }
    case PAPER: {
      float2 r = turned(v2(q.x - PAPER_C.x, q.y - PAPER_C.y), PAPER_A);
      float f = fbm(r.x * .03f, r.y * .04f, 4), sp = noise2(r.x * 5.f, r.y * 5.f), fold = expf(-sq(r.x / .35f));
      k.alb = mix3(v3(.78f, .76f, .7f), v3(.62f, .55f, .42f), .5f * step01(.45f, .8f, f + .3f * edge)) * (.96f + .06f * sp);
      k.alb = mix3(k.alb, v3(.5f, .44f, .35f), .35f * fold);
      float c = scratches(r, 30.f, .1f, .3f, 70);
      k.ax = k.ay = .55f;
      b.x = (fbm(r.x * .05f, r.y * .05f, 3) - .5f) * .12f + c * .08f + .1f * fold * (r.x > 0 ? 1.f : -1.f);
      b.y = (fbm(r.x * .05f + 9, r.y * .05f, 3) - .5f) * .1f;
      break;
    }
    case KEY:
    case REDKEY: {
      int i = (int)floorf(q.x / KEY_W + 3.f);
      float2 c = v2(q.x - (i - 2.5f) * KEY_W, q.y - KEYS_C.y);
      float f = fbm(q.x * .1f, q.y * .15f, 4), sc = scratches(e, 18.f, .05f, .5f, 12), thumb = expf(-sq(c.x / 11.f) - sq((c.y - 1.f) / 6.f));
      k.alb = m == REDKEY ? v3(.36f, .036f, .02f) * (.8f + .35f * f)
                          : mix3(v3(.4f, .38f, .335f), v3(.3f, .265f, .205f), .5f * step01(.4f, .85f, f) * (1 - thumb));
      k.alb = mix3(k.alb, v3(.1f, .085f, .065f), .5f * crease);
      k.alb = mix3(k.alb, v3(.75f, .72f, .66f), .25f * sat(edge) + .25f * sc);
      k.ax = k.ay = .3f - .1f * thumb + .12f * f;
      b.x = sc * .08f + (noise2(q.x * .15f, q.y * .2f) - .5f) * .012f;
      break;
    }
    case LEVEL: {
      float2 c = e - LEVEL_C;
      float r = length(c), a = atan2f(c.y, c.x);
      if (up > .8f && r < 11.3f) {
        float ring = noise2(r * 17.f, a * .6f);
        k.t = norm(from(-c.y, c.x, 0) - from(0, 0, 0));
        k.ax = .2f;
        k.ay = .48f;
        b = norm(v3(c.x, c.y, 0)) * ((ring - .5f) * .1f);
        k.alb = v3(.8f, .78f, .74f) * (.9f + .12f * ring);
      } else {
        k.alb = v3(.6f, .58f, .54f) * (.75f + .35f * edge);
        k.ax = k.ay = .22f;
      }
      if (lum(k.alb) > .1f) k.metal = 1;
      break;
    }
    case FACE: {
      float i = clampf(roundf((p.x - CX) / VU_P), -7, 7), lx = p.x - CX - i * VU_P + 25.5f, y = p.y - VU_Y + 18.f, ink = tex(1, lx, y), red = tex(2, lx, y),
            age = fbm(p.x * .07f + i * 5, p.y * .09f, 4);
      k.alb = mix3(v3(.8f, .73f, .55f), v3(.62f, .48f, .28f), .6f * step01(.4f, .8f, age));
      k.alb = mix3(k.alb, v3(.022f, .02f, .018f), ink);
      k.alb = mix3(k.alb, v3(.5f, .035f, .015f), red);
      k.ax = k.ay = .55f;
      break;
    }
    case APRON:
      k.alb = v3(.02f);
      k.ax = k.ay = .35f;
      break;
    case LENS:
      k.alb = v3(.012f, .01f, .01f);
      if (fabsf(fr((s - 142.f) / 3.143f) - .5f) > .4f) k.alb = v3(.05f);
      k.ax = k.ay = .14f;
      break;
    case PAINT: {
      float chip = step01(.46f, .54f, edge * .85f + .42f * fbm(p.x * .55f, p.y * .55f + p.z, 4) - .1f), sc = scratches(v2(p.x, p.y), 20.f, .07f, .4f, 9);
      k.alb = mix3(v3(.021f, .021f, .023f), v3(.66f, .6f, .5f), fmaxf(chip, .6f * sc));
      k.metal = fmaxf(chip, .6f * sc);
      k.ax = k.ay = mixf(.3f, .24f, chip) + .1f * noise2(p.x, p.y);
      break;
    }
    case CABINET: {
      float mx = fabsf(p.x - CX), g = fbm(mx * .25f, p.y * .02f, 4), fine = noise2(mx * 3.f, p.y * .25f);
      k.alb = mix3(v3(.02f, .018f, .017f), v3(.055f, .045f, .038f), .5f * g + .4f * fine) * (1 + .8f * edge);
      k.ax = k.ay = .34f + .15f * fine;
      b.x = (fine - .5f) * .08f;
      break;
    }
    case CONE: {
      float mx = fabsf(p.x - CX) - SPK_X, mz = p.z - SPK_Z;
      float2 c = v2(cosf(TOE) * mx + sinf(TOE) * mz, p.y - SPK_Y);
      if (p.x < CX) c.x = -c.x;
      float R = SPK_R, r = length(c), r1 = R - 7.f - R * .15f, rc = R * .3f, a = atan2f(c.y, c.x), ca = cosf(a), sa = sinf(a), cloud = fbm(c.x * .06f + 9, c.y * .06f, 4),
            du = step01(.4f, .72f, fbm(c.x * .5f, c.y * .5f + 40, 4) + .22f * sa);
      if (r > r1 - .3f) {
        k.alb = mix3(v3(.018f), v3(.1f, .09f, .075f), .4f * du);
        k.ax = k.ay = .38f + .2f * du;
      } else if (r > rc + .4f) {
        float fibre = noise2(ca * 46.f + r * .1f, sa * 46.f + r * .1f), pulp = noise2(c.x * 2.6f, c.y * 2.6f);
        k.alb = mix3(v3(.47f, .45f, .41f), v3(.3f, .265f, .21f), .7f * step01(.35f, .7f, cloud + .1f * sa)) * (.82f + .24f * pulp + .1f * fibre);
        k.alb = mix3(k.alb, v3(.16f, .14f, .115f), .45f * du * step01(r1 - 14.f, r1, r) + .5f * step01(rc + 2.5f, rc + .4f, r));
        k.ax = k.ay = .6f;
        b.x = (pulp - .5f) * .12f;
        b.y = (noise2(c.x * 2.6f + 9, c.y * 2.6f) - .5f) * .12f;
      } else {
        k.alb = mix3(v3(.022f), v3(.12f, .108f, .09f), .5f * du);
        k.ax = k.ay = .42f;
        b.x = (noise2(c.x * 2.f, c.y * 2.f) - .5f) * .08f;
      }
      break;
    }
    case STEEL:
      k.alb = mix3(v3(.5f, .49f, .47f), v3(.2f, .13f, .08f), step01(.5f, .75f, fbm(p.x * .9f, p.y * .9f + p.z, 3)));
      k.metal = 1;
      k.ax = k.ay = .26f;
      break;
  }
  // What was worked out on the slope is turned into the room.
  if (m != BRIDGE && m != CONE && m != CABINET && m != PAINT && m != LEVEL) b = v3(b.x, look.c * b.y, look.s * b.y);
  if (m == LEVEL) b = v3(b.x, look.c * b.y, look.s * b.y);
  k.n = norm(n + b);
  return k;
}

// ---- the arguments ----
/* `keys` pressed (bits), `caps 0` for the slots alone and `caps 2` for all of them in the middle, `real` (bits) for the caps the page draws, which `stand` at a place, `push` of the loudspeakers in mm. */
template <class F>
Look arrange(F f) {
  Look L;
  L.keys = (int)f("keys", 0);
  L.pane = (int)f("pane", 1);
  L.caps = (int)f("caps", 1);
  L.real = (int)f("real", 0);
  L.stand = f("stand", 157.5f);
  L.paper = (int)f("paper", 1);
  L.push = f("push", 0);
  L.tall = (int)f("tall", 0);
  L.arm = (int)f("arm", !L.tall);
  L.master = L.tall ? 81 : 144;
  L.pitch = L.tall ? 23 : 36;
  L.slot = L.tall ? -1.8f : -3.5f;
  L.ladder = L.tall ? 8.7f : 11.5f;
  L.small = L.tall ? 2.4f : 3.5f;
  L.meters = L.tall ? 54 : 57.6f;
  const float wide[5] = {207, 65.5f, 49, 37, -.03f}, tall[5] = {0, 236, 62, 30.5f, .008f};
  for (int i = 0; i < 5; i++) L.sheet[i] = L.tall ? tall[i] : wide[i];
  L.middle = L.tall ? 0 : 36;
  L.speakers = L.tall ? 122 : 228;
  L.lean = f("lean", 31) * PI / 180;
  L.c = cosf(L.lean);
  L.s = sinf(L.lean);
  const float at[24] = {150, 158, 149, 162, 155, 147, 152, 166, 146, 151, 141, 145, 145, 149, 158, 142, 147, 163, 154, 150, 157, 148, 160, 153};
  for (int i = 0; i < 24; i++) L.at[i] = at[i];
  return L;
}
void turn(Look& L, float part) { L.push = 3.4f * part; }
/* The names of the prints. */
const char* print(const Look& L, int i) {
  static const char* names[] = {"strip.bin", "scale.bin", "scale-red.bin", "master.bin", "tape.bin", "bridge.bin", "real.bin"};
  return i < 7 ? names[i] : nullptr;
}

#include "light.h"
