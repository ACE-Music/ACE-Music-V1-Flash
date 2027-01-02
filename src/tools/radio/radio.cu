// The picture of Radio: a radio-cassette on a desk at night, lying or, with `tall 1`, standing upright.
// The groups of lamps: 0 window, 1 neon, 2 desk lamp, 3 lamps of the set, 4 display, 5 city.
#include "shapes.h"

enum {
  ALU,
  CHASSIS,
  WALNUT,
  CHROME,
  PAINT,
  KEY,
  KNOB,
  VU,
  LEATHER,
  DESK,
  TAPE,
  PAPER,
  ACRYL,
  PENCIL,
  DIAL,
  VFD,
  STEEL,
  RUBBER,
  LABEL,
  REDKEY,
  SPINE0,
  SPINE1,
  SPINE2,
  MUGGLAZE,
  COFFEE,
  PIT,
  CONE,
  HUB,
  SPINDLE,
  NONE
};
struct Look {
  int pane, keys, tape, white, stack, mug, pair;
  float l, w, h, push, spin;
  float3 spk;
  float2 dial_c, dial_h, bay, vfd_c, vfd_h, vu1, vu2, knob, keys_c, keys_h;
};  // keys pressed (bits), what is there, and where (mm)
__constant__ Look look;
#define DW look.w
#define DH look.h
#define LEFT look.l
#define MID ((look.w + look.l) * .5f)
#define HALF ((look.w - look.l) * .5f)
#define SPK look.spk /* a loudspeaker: middle and radius; with `pair` another one mirrored */
#define FLOOR (look.h + 3.f)
#define GROUND DESK
#define DIAL_C look.dial_c
#define DIAL_H look.dial_h
#define BAY_C look.bay
#define BAY_H v2(58.f, 38.f)
#define VFD_C look.vfd_c
#define VFD_H look.vfd_h
#define VU1_C look.vu1
#define VU2_C look.vu2
#define VU_H v2(20.5f, 17.5f)
#define KNOB_C look.knob
#define KEYS_C look.keys_c
#define KEYS_H look.keys_h
#define KEY_W ((look.keys_h.x - 1.2f) / 3.f)
#define KEY_0 (look.keys_c.x - look.keys_h.x + 1.2f)
#define STACK_X 352.f
#define STACK_Z -32.f
#define CARD_Y (FLOOR - 51.9f - 35.f)
#define CARD_Z -14.f
#define MUG v3(look.l - 62.f, FLOOR, 38.f)

DI void tape_sdf(float3 p, float& d, int& id) {
  float2 q = v2(p.x - BAY_C.x, p.y - BAY_C.y);
  float ax = fabsf(q.x);
  float sh = ext(rr2(q, v2(0, 0), v2(50.2f, 31.9f), 2.4f), p.z, -12.f, -3.f, .9f);
  // The thicker part over the heads.
  float side = (ax - 33.6f) * .9743f + (q.y - 31.9f) * .2254f, trap = fmaxf(fmaxf(side, 18.5f - q.y), q.y - 31.9f);
  sh = fminf(sh, ext(trap, p.z, -12.f, -1.7f, .5f));
  // A bed for the sticker, two holes for the spindles, a window between them, and holes along the heads.
  float bed = rr2(q, v2(0, -7.3f), v2(45.2f, 21.3f), 1.6f);
  sh = fmaxf(sh, -ext(bed, p.z, -3.25f, 5.f, .05f));
  float2 hub = v2(ax - 21.25f, q.y + 2.6f);
  sh = fmaxf(sh, -ext(length(hub) - 5.4f, p.z, look.spin < 0 ? -8.f : -11.6f, 5.f, .12f));
  sh = fmaxf(sh, -ext(rr2(q, v2(0, -2.6f), v2(11.6f, 5.6f), 1.2f), p.z, -6.5f, 5.f, .05f));
  float holes = fminf(length(v2(ax - 23.4f, q.y - 26.5f)) - 2.2f, rr2(v2(ax, q.y), v2(11.6f, 26.5f), v2(1.9f, 1.9f), .6f));
  sh = fmaxf(sh, -ext(holes, p.z, -9.f, 5.f, .05f));
  // Ribs for the fingers at both ends, and the corners of the little windows for recording.
  if (ax > 46.6f && fabsf(q.y + 6.f) < 15.f) sh += .16f * (.5f + .5f * cosf(q.y * 2.6f));
  if (sh < d) {
    d = sh;
    id = TAPE;
  }
  float st = ext(fmaxf(bed + .5f, -rr2(q, v2(0, -2.6f), v2(32.f, 7.2f), 7.2f)), p.z, -3.3f, -3.08f, .06f);
  if (st < d) {
    d = st;
    id = LABEL;
  }
  // The hub with its six teeth, and the spindle of the deck that turns it.
  if (look.spin >= 0 && length(hub) < 7.f) {
    float2 h = v2(q.x - (q.x < 0 ? -21.25f : 21.25f), q.y + 2.6f);
    float c = cosf(look.spin), n = sinf(look.spin);
    h = v2(c * h.x + n * h.y, -n * h.x + c * h.y);
    float r = length(h), a = atan2f(h.y, h.x) + 7 * PI, w = PI / 3, t = fmodf(a + w * .5f, w) - w * .5f,
          t3 = fmodf(a + w, 2 * w) - w;
    float ring = ext(fabsf(r - 5.75f) - .85f, p.z, -11.f, -5.f, .35f),
          tooth = rbox(v3(r * cosf(t), r * sinf(t), p.z), v3(4.5f, 0, -8.1f), v3(1.05f, .52f, 2.9f), .3f);
    float hb = smin(ring, tooth, .35f);
    if (hb < d) {
      d = hb;
      id = HUB;
    }
    float pin = ext(r - 2.05f, p.z, -12.f, -3.5f, .8f),
          fin = rbox(v3(r * cosf(t3), r * sinf(t3), p.z), v3(1.9f, 0, -8.6f), v3(1.3f, .42f, 4.3f), .28f);
    float sp = smin(pin, fin, .4f);
    if (sp < d) {
      d = sp;
      id = SPINDLE;
    }
  }
  // Five screws.
  float2 s = v2(ax - 45.6f, fabsf(q.y) - 27.4f);
  float l = length(s), m = length(v2(q.x, q.y - 22.5f));
  float zt = m < l ? -1.7f : -3.f;
  float2 u = m < l ? v2(q.x, q.y - 22.5f) : s;
  l = fminf(l, m);
  float ring = ext(l - 2.f, p.z, zt - .7f, zt + 5.f, .05f);
  d = l < 4.f ? fmaxf(d, -ring) : d;
  if (l < 4.f) {
    float head = ext(l - 1.6f, p.z, zt - 2.f, zt - .25f, .3f);
    float c = .8f, e = .6f;
    float2 w = v2(c * u.x - e * u.y, e * u.x + c * u.y);
    head = fmaxf(head, -ext(fminf(rr2(w, v2(0, 0), v2(1.1f, .22f), .05f), rr2(w, v2(0, 0), v2(.22f, 1.1f), .05f)), p.z, zt - 1.2f,
                            5.f, .02f));
    if (head < d) {
      d = head;
      id = STEEL;
    }
  }
}
/* A loudspeaker of the seventies: a pressed steel basket, a rubber roll, a paper cone with ribs, an aluminium cap. `push` moves it
 * out. */
DI void speaker_sdf(float2 q, float z, float& d, int& id) {
  float R = SPK.z, r = length(q), a = atan2f(q.y, q.x), r2 = R - 8.2f, hw = R * .082f, rs = r2 - hw, r1 = rs - hw, rc = R * .27f,
        deep = R * .3f, push = look.push;
  float ring = ext(fabsf(r - R + 4.3f) - 4.3f, z, -4.f, 1.9f, 1.3f);
  if (ring < d) {
    d = ring;
    id = PAINT;
  }
  // Six bolts in the basket.
  float w = PI / 3, t = fmodf(a + 7 * PI + .26f, w) - w * .5f;
  float2 b = v2(r * cosf(t) - R + 4.3f, r * sinf(t));
  float l = length(b);
  if (l < 5.f) {
    float head = ext(l - 2.15f, z, .5f, 3.4f, .55f), an = atan2f(b.y, b.x), h6 = fmodf(an + 7 * PI, w) - w * .5f;
    head = fmaxf(head, -ext(l * cosf(h6) - 1.05f, z, 2.2f, 9.f, .05f));
    if (head < d) {
      d = head;
      id = STEEL;
    }
  }
  float out = clampf((r2 - r) / (2 * hw), 0.f, 1.f), roll = length(v2(r - rs, z + 4.2f - push * out)) - hw;
  float base = ext(fmaxf(r - r2 - 1.f, r1 - r), z, -9.f, -4.4f + push * out, .1f);
  if (r > r1 - 5.f) {
    float s = fminf(roll, base);
    if (s < d) {
      d = s;
      id = CONE;
    }
  }
  float s;
  if (r > rc) {
    float u = clampf((r1 + .4f - r) / (r1 - rc), 0.f, 1.f);
    s = -4.4f + push - deep * powf(u, 1.12f) + .2f * cosf(u * 46.f) * step01(.18f, .26f, u) * step01(.74f, .62f, u);
  } else {
    float u = r / rc;
    s = -4.4f + push - deep + .9f + R * .12f * (sqrtf(1.f - .72f * u * u) - .529f) / .471f;
  }
  if (r < r1 + hw) {
    float c = (z - s) * .74f;
    if (c < d) {
      d = c;
      id = CONE;
    }
  }
}
DI float key_sdf(float3 p, int i) {
  float w = KEY_W, cx = KEY_0 + w * (i + .5f);
  bool down = look.keys >> i & 1;
  float3 q = v3(p.x - cx, p.y - KEYS_C.y, p.z - (down ? -3.6f : 2.2f));
  float a = down ? -.02f : .2f, c = cosf(a), s = sinf(a);
  q = v3(q.x, c * q.y + s * q.z, -s * q.y + c * q.z);  // the lower edge stands out
  float dish = .0f;
  if (q.z > 0) {
    float e = (q.x * q.x / 360.f + (q.y - 1.f) * (q.y - 1.f) / 66.f);
    dish = .9f * expf(-e * 1.1f);
  }
  return rbox(q, v3(0, 0, -3.f), v3(w * .5f - .35f, 9.9f, 6.2f), 1.35f) + dish * .8f;
}
DI float map(float3 p, int& id) {
  float d = 1e9f;
  id = NONE;
  float2 q = v2(p.x, p.y);
#define U(dist, mat)   \
  {                    \
    float _d = (dist); \
    if (_d < d) {      \
      d = _d;          \
      id = mat;        \
    }                  \
  }
  float set = rbox(p, v3(MID, DH * .5f, -27.f), v3(HALF + 10.f, DH * .5f + 5.5f, 46.f), 0);
  if (set > 6.f) {
    d = set;
  } else {
    float dial = rr2(q, DIAL_C, DIAL_H, 2.5f), bay = rr2(q, BAY_C, BAY_H, 4.f), vfd = rr2(q, VFD_C, VFD_H, 2.f),
          vu = fminf(rr2(q, VU1_C, VU_H, 3.f), rr2(q, VU2_C, VU_H, 3.f)), keys = rr2(q, KEYS_C, KEYS_H, 2.f);
    float holes = fminf(fminf(fminf(dial, bay), fminf(vfd, vu)), keys), plate = rr2(q, v2(MID, DH * .5f), v2(HALF, DH * .5f), 5.f);
    float2 sq_ = v2((look.pair ? MID - fabsf(p.x - MID) : p.x) - SPK.x, p.y - SPK.y);
    float spk = length(sq_) - SPK.z + 1.5f;
    holes = fminf(holes, spk);
    // The front plate, 3 mm of aluminium, and the set behind it.
    U(ext(fmaxf(plate, -holes), p.z, -3.f, 0.f, .55f), ALU);
    float body = rbox(p, v3(MID, DH * .5f, -33.f), v3(HALF - .6f, DH * .5f - .5f, 29.6f), 4.f);
    float wells = fminf(fminf(fminf(ext(dial, p.z, -13.f, 9.f, .2f), ext(bay, p.z, -15.f, 9.f, .2f)),
                              fminf(ext(vfd, p.z, -3.8f, 9.f, .1f), ext(vu, p.z, -8.f, 9.f, .2f))),
                        fminf(ext(keys, p.z, -22.f, 9.f, .2f), ext(spk, p.z, -34.f, 9.f, .2f)));
    U(fmaxf(body, -wells), CHASSIS);
    // Walnut at both sides, its edges round from being carried.
    float3 w = v3(fabsf(p.x - MID) - HALF - 4.7f, p.y, p.z);
    U(rbox(w, v3(0, DH * .5f, -28.f), v3(4.3f, DH * .5f + 2.5f, 35.f), 2.6f), WALNUT);
    // Frames round the dial, the door and the instruments.
    U(ext(fabsf(dial - .2f) - 1.05f, p.z, -1.2f, 1.25f, .5f), CHROME);
    float door = fmaxf(rr2(q, BAY_C, v2(57.7f, 37.7f), 4.f), -rr2(q, BAY_C, v2(52.6f, 34.2f), 2.6f));
    U(ext(door, p.z, -2.2f, 3.1f, 1.1f), PAINT);
    U(ext(rr2(q, v2(BAY_C.x, BAY_C.y + 36.3f), v2(13.f, .8f), .8f), p.z, 2.f, 4.f, .45f), CHROME);
    U(ext(fabsf(vu - .1f) - .75f, p.z, -1.5f, .9f, .4f), PAINT);
    U(ext(fabsf(vfd - .1f) - .6f, p.z, -1.5f, .5f, .3f), PAINT);
    // Screws in the plate.
    float2 s = v2(fabsf(p.x - MID) - HALF + 4.5f, fabsf(p.y - DH * .5f) - DH * .5f + 4.5f);
    float l = length(s);
    if (l < 7.f) {
      float head = ext(l - 2.1f, p.z, -1.f, .7f, .5f);
      float2 r = v2(.91f * s.x + .41f * s.y, -.41f * s.x + .91f * s.y);
      head = fmaxf(head, -ext(rr2(r, v2(0, 0), v2(3.f, .3f), .05f), p.z, .1f, 5.f, .03f));
      U(head, STEEL);
    }
    // The knob: a skirt, a knurled grip and a turned face with a shallow dish.
    float2 k = q - KNOB_C;
    float kr = length(k);
    if (kr < 27.f && p.z > -3.f) {
      float an = atan2f(k.y, k.x), teeth = fabsf(fr(an * 96.f / (2 * PI)) - .5f) * 2.f,
            grip = step01(2.6f, 3.4f, p.z) * step01(13.2f, 12.2f, p.z);
      float body = ext(kr - 17.6f + .42f * teeth * grip, p.z, 1.6f, 15.5f, 1.1f);
      body = fmaxf(body, -(length(v3(k.x, k.y, p.z - 215.7f)) - 200.6f));
      U(body * .85f, KNOB);
      U(ext(kr - 19.2f, p.z, -.5f, 1.3f, .45f), PAINT);
    }
    if (keys < 8.f && p.z > -24.f) {
      int i = (int)clampf((p.x - KEY_0) / KEY_W, 0, 5);
      for (int j = max(0, i - 1); j <= min(5, i + 1); j++) {
        float e = key_sdf(p, j);
        U(e, j == 0 ? REDKEY : KEY);
      }
    }
    if (look.tape && bay < 3.f) {
      float td = d;
      int ti = id;
      tape_sdf(p, td, ti);
      if (td < d) {
        d = td;
        id = ti;
      }
    } else if (bay < 3.f) {
      float2 h = v2(fabsf(q.x - BAY_C.x) - 21.25f, q.y - BAY_C.y + 2.6f);
      U(ext(length(h) - 2.6f, p.z, -15.f, -4.f, .8f), CHROME);
    }
    U(ext(fmaxf(bay, -1e9f), p.z, -16.f, -14.6f, .1f), CHASSIS);
    if (spk < 4.f) speaker_sdf(sq_, p.z, d, id);
  }
  // The handle, in leather, and the aerial.
  {
    float3 c = v3(fabsf(p.x - MID) + 138.f - HALF, p.y, p.z + 34.f);
    float b = length(v3(fmaxf(c.x - 112.f, 0.f), fmaxf(fabsf(c.y + 18.f) - 22.f, 0.f), c.z));
    if (b > 14.f) {
      if (b - 7.f < d) d = b - 7.f;
    } else {
      float bar = capsule(c, v3(-90.f, -32.f, 0), v3(84.f, -32.f, 0), 4.6f),
            arm = capsule(c, v3(86.f, -32.f, 0), v3(103.f, 4.f, 0), 2.6f);
      float stitch = .0f;
      U(fminf(bar, 1e9f) + stitch, LEATHER);
      U(arm, CHROME);
      U(capsule(c, v3(83.5f, -32.f, 0), v3(87.f, -31.6f, 0), 5.2f), CHROME);
    }
  }
  {
    float3 a = v3(DW - 14.f, -6.f, -40.f), e = norm(v3(.66f, -.75f, 0));
    float h = clampf(dot(p - a, e), 0, 330.f), off = length(p - a - e * h);
    if (off > 9.f) {
      if (off - 5.f < d) d = off - 5.f;
    } else {
      const float at[6] = {0, 46, 96, 150, 208, 300}, r[5] = {3.1f, 2.55f, 2.f, 1.5f, 1.05f};
      for (int i = 0; i < 5; i++) {
        U(cone(p, a + e * at[i], a + e * at[i + 1], r[i], r[i]) - .15f, CHROME);
      }
      U(length(p - a - e * 302.f) - 2.4f, CHROME);
      U(length(p - a) - 5.2f, CHROME);
    }
  }
  // Feet.
  {
    float3 f = v3(fabsf(p.x - MID) - HALF + 26.f, p.y - FLOOR + 1.4f, fabsf(p.z + 28.f) - 20.f);
    U(ext(length(v2(f.x, f.z)) - 8.f, f.y, -2.f, 1.5f, .6f), RUBBER);
  }
  // Three tapes that somebody kept, and the box of the present one with its card, standing on them.
  if (look.stack) {
    float b = rbox(p, v3(STACK_X, FLOOR - 61.f, STACK_Z), v3(60.f, 61.5f, 42.f), 0);
    if (b > 5.f) {
      if (b < d) d = b;
    } else {
      for (int i = 0; i < 3; i++) {
        const float at[3] = {0.f, 2.4f, -1.8f}, an[3] = {.03f, -.055f, .018f};
        float c = cosf(an[i]), n = sinf(an[i]), x = p.x - STACK_X - at[i], z = p.z - STACK_Z;
        float3 r = v3(c * x + n * z, p.y - (FLOOR - 8.55f - 17.25f * i), -n * x + c * z);
        float shell = rbox(r, v3(0, 0, 0), v3(54.5f, 8.5f, 35.f), .9f);
        shell = fmaxf(shell, -rbox(r, v3(0, .1f, 36.f), v3(51.4f, 6.3f, 2.1f), .4f));
        shell = fmaxf(shell, -rbox(r, v3(0, 8.6f, 0), v3(60.f, .22f, 60.f), .05f));
        U(shell, ACRYL);
        float sp = rbox(r, v3(0, .1f, 32.f), v3(51.3f, 6.2f, 2.f), .1f);
        U(sp, SPINE0 + i);
      }
      float3 r = v3(p.x - STACK_X + 1.5f, p.y - CARD_Y, p.z - CARD_Z + 8.5f);
      float shell = rbox(r, v3(0, 0, 0), v3(54.5f, 34.9f, 8.5f), 1.1f);
      shell = fmaxf(shell, -rbox(r, v3(0, 0, 9.f), v3(51.8f, 32.3f, 2.2f), .5f));
      // The arms the lid turns on.
      shell = fminf(shell, ext(length(v2(fabsf(r.x) - 50.5f, r.y - 30.6f)) - 2.3f, r.z, 5.f, 8.9f, .3f));
      U(shell, ACRYL);
      U(rbox(r, v3(0, 0, 5.3f), v3(51.7f, 32.2f, 1.6f), .15f), PAPER);
    }
  }
  if (look.mug) {
    float3 c = MUG, r = p - c;
    float b = rbox(r, v3(-8.f, -46.f, 4.f), v3(52.f, 48.f, 52.f), 0);
    if (b > 6.f) {
      if (b < d) d = b;
    } else {
      float l = length(v2(r.x, r.z)), y = -r.y,
            out = 37.5f + 3.2f * step01(0.f, 30.f, y) - 4.5f * step01(9.f, 0.f, y) + .12f * sinf(y * 1.9f);
      float body = ext(l - out, y, 1.f, 88.f, 2.f);
      body = fmaxf(body, -ext(l - out + 4.f, y, 7.f, 100.f, 3.f)) * .9f;
      body = fminf(body, 1e9f);
      float3 h = v3(r.x * -.866f + r.z * .5f, y - 47.f, r.x * .5f + r.z * .866f);
      float2 to = v2(length(v2(h.x - 39.f, h.y * .82f)) - 21.f, h.z);
      float handle = fmaxf((length(v2(to.x / .62f, to.y)) - 6.2f) * .62f, 37.f - h.x);
      U(smin(body, handle, 3.f), MUGGLAZE);
      U(ext(l - out + 3.5f, y, 60.f, 79.f, .05f), COFFEE);
    }
  }
  // A pencil, which is how one winds a tape by hand. Upright, the songs are written in its place.
  if (!look.pair) {
    float3 a = v3(44.f, FLOOR - 3.4f, 62.f), e = norm(v3(1.f, 0.f, -.17f));
    float3 r = p - a;
    float h = dot(r, e);
    float3 o = r - e * h;
    float b = length(r - e * clampf(h, 0, 150.f));
    if (b > 9.f) {
      if (b - 5.f < d) d = b - 5.f;
    } else {
      float3 up = v3(0, 1, 0), sd = cross(e, up);
      float u = dot(o, sd), v = o.y;
      float ang = atan2f(v, u), s6 = PI / 3;
      ang = fmodf(ang + 7 * PI + s6 * .5f, s6) - s6 * .5f;
      float rad = length(v2(u, v)), hex = rad * cosf(ang) - 3.25f;
      float tip = (rad - (150.f - h) * .19f) * .982f;
      float body = fmaxf(fmaxf(hex, tip), -h + 10.f) - .15f;
      U(body, PENCIL);
      U(cone(p, a + e * .5f, a + e * 11.f, 3.5f, 3.5f) - .2f, STEEL);
    }
  }
#undef U
  return d;
}
// ---- lamps ----
const int LAMPS = 10, LARGE = 3, SKY = 9;  // the first ones light everything; behind SKY is the page's own city
DI Lamp lamp(int i) {
  Lamp l;
  l.kind = 0;
  switch (i) {
    case 0:
      l = {v3(-470, -230, 560), norm(v3(.55f, 0, .83f)), v3(0, 1, 0), norm(v3(.83f, 0, -.55f)), 330, 260, v3(1.f), 0, 1};
      break;
    case 1:
      l = {v3(590, -40, 210), v3(0, 0, 1), v3(0, 1, 0), v3(-1, 0, 0), 70, 210, v3(5.f), 1, 5};
      break;
    case 2: {
      float3 n = norm(v3(85, 90, 0) - v3(-10, -360, 300));
      float3 u = norm(cross(n, v3(0, 0, 1)));
      l = {v3(-10, -360, 300), u, cross(n, u), n, 48, 48, v3(44.f), 2, 2};
      break;
    }
    case 3:
      l = {v3(DIAL_C.x, DIAL_C.y, -12.6f), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), DIAL_H.x - 1, DIAL_H.y - .9f, v3(1.f), 3, 3};
      break;
    case 4:
      l = {v3(VFD_C.x, VFD_C.y, -3.4f), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), VFD_H.x - 8, 8.f, v3(1.f), 4, 0};
      break;
    case 5:
      l = {v3(VU1_C.x, VU1_C.y - 17.15f, -4.2f), v3(1, 0, 0), v3(0, 0, 1), v3(0, 1, 0), 14, 1.6f, v3(26.f), 3, 0};
      break;
    case 6:
      l = {v3(VU2_C.x, VU2_C.y - 17.15f, -4.2f), v3(1, 0, 0), v3(0, 0, 1), v3(0, 1, 0), 14, 1.6f, v3(26.f), 3, 0};
      break;
    case 7:
      l = {v3(BAY_C.x, BAY_C.y - 33.9f, -.2f), v3(1, 0, 0), v3(0, 0, 1), v3(0, 1, 0), 34, 1.3f, v3(20.f), 3, 0};
      break;
    case 9:
      l = {v3(150, -190, -620), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), 900, 300, v3(1.f), 5, 6};
      break;
    default:
      l = {v3(120, -700, 800), v3(1, 0, 0), norm(v3(0, -.7f, -.7f)), norm(v3(0, .7f, -.7f)), 600, 380, v3(.09f), 0, 0};
      break;  // what the ceiling gives back
  }
  return l;
}
DI float3 glow(const Lamp& l, float a, float b, float3 dir) {  // a and b from -1 to 1; dir leaves the lamp
  if (l.kind == 1) {  // six panes, and a blind half let down
    float x = fr((a * .5f + .5f) * 3.f), y = fr((b * .5f + .5f) * 2.f),
          bar = step01(.0f, .03f, x) * step01(1.f, .97f, x) * step01(0.f, .035f, y) * step01(1.f, .965f, y);
    float slat = b < .1f ? step01(.25f, .5f, fabsf(fr(b * 11.f) - .5f) * 2.f) * .85f + .04f : 1.f;
    return l.le * (bar * slat * (1.15f - .5f * b));
  }
  if (l.kind == 2) {
    float r = a * a + b * b;
    if (r > 1) return v3(0);
    float c = fmaxf(dot(dir, l.n), 0);
    return l.le * (powf(c, 5.f) * (1.2f - .5f * r));
  }
  if (l.kind == 3) {
    float x = a * l.hu, s = 0;
    for (int i = -3; i <= 3; i++) {
      float q = (x - i * 52.f) / 30.f;
      s += expf(-q * q);
    }
    return l.le * (.55f + .75f * s) * (.75f + .35f * b);
  }
  if (l.kind == 5) {
    float t = fabsf(a);
    return l.le * (step01(.62f, .5f, fabsf(t - .5f) * 1.6f) * step01(1.f, .9f, fabsf(b)));
  }  // two tubes
  if (l.kind == 6) {
    float x = a * 900.f, y = b * 300.f, s = .25f + .5f * step01(-.2f, 1.f, b);
    for (int i = 0; i < 16; i++) {
      float cx = (hash2(i, 3) * 2 - 1) * 820.f, cy = -120.f + 380.f * hash2(i, 8), r = 16.f + 26.f * hash2(i, 5);
      if (sq(x - cx) + sq(y - cy) < r * r) s += 3.f + 6.f * hash2(i, 9);
    }
    return l.le * s;
  }
  return l.le;
}
/* Glass: dial, door, display, two instruments and the box of the tape. */
DI Pane pane(int i) {
  switch (i) {
    case 0:
      return {DIAL_C, v2(DIAL_H.x - .6f, DIAL_H.y - .6f), -.4f, 2};
    case 1:
      return {BAY_C, v2(52.8f, 34.4f), 1.2f, 2.6f};
    case 2:
      return {VFD_C, v2(VFD_H.x - .4f, VFD_H.y - .4f), -.5f, 2};
    case 3:
      return {VU1_C, v2(20.f, 17.f), -.4f, 3};
    case 4:
      return {VU2_C, v2(20.f, 17.f), -.4f, 3};
    default:
      return {v2(STACK_X - 1.5f, CARD_Y), v2(51.6f, 32.1f), CARD_Z - .5f, .5f};
  }
}

/* All that map() knows lies in here. */
DI Box bounds() { return {v3(look.mug ? MUG.x - 62.f : LEFT - 14.f, -260, -84), v3(look.stack ? 480.f : DW + 220.f, FLOOR, 94)}; }
/* The desk ends behind the set; further off is the window. */
DI bool ground(float3 o, float3 d, float& t) {
  if (d.y < 1e-5f) return false;
  t = (FLOOR - o.y) / d.y;
  float z = o.z + d.z * t;
  return t > 1e-3f && z > -230.f;
}
DI float3 ground_normal() { return v3(0, -1, 0); }
DI int pane_count() { return look.stack ? 6 : 5; }
/* Lamps that are seen themselves are drawn by the page: the picture leaves them dark. */
DI bool live(int i) { return i >= LARGE && i != SKY; }

DI Mat material(int m, float3 p, float3 n) {
  Mat k;
  k.n = n;
  k.t = v3(1, 0, 0);
  k.metal = 0;
  k.ax = k.ay = .3f;
  k.f0 = .04f;
  k.alb = v3(.5f);
  int dummy;
  float edge = 0;
  if (m != DESK) {
    float e = map(p - n * .9f, dummy);
    edge = sat(1.f + e / .9f);
  }
  float2 q = v2(p.x, p.y);
  float3 b = v3(0);  // b: how the surface leans
  bool front = n.z > .8f;
  switch (m) {
    case ALU: {
      float row = noise2(p.x * .05f, p.y * 13.f), row2 = noise2(p.x * .22f + 40, p.y * 27.f),
            cloud = fbm(p.x * .03f, p.y * .045f, 4);
      // Where hands have been: round the knob, over the keys, at the door.
      float2 kd = q - KNOB_C;
      float hand = .8f * expf(-sq(fmaxf(length(kd) - 20.f, 0) / 9.f)) + .7f * expf(-sq((p.y - KEYS_C.y + 12.5f) / 5.f)) +
                   .5f * expf(-sq((p.y - BAY_C.y - 40.5f) / 4.f)) * expf(-sq((p.x - BAY_C.x) / 24.f));
      hand *= .4f + .9f * fbm(p.x * .11f + 3, p.y * .13f, 3);
      float rim = expf(-fminf(fminf(p.x - LEFT, DW - p.x), fminf(p.y, DH - p.y)) / 5.f),
            stain = step01(.45f, .8f, cloud + .25f * rim + .16f * hand);
      float pits = step01(.79f, .87f, noise2(p.x * 3.1f, p.y * 3.1f) * .75f + .3f * cloud) *
                   step01(.52f, .68f, fbm(p.x * .06f + 50, p.y * .06f, 3));
      float s1 = scratches(q, 34.f, .055f, .55f, 1), s2 = scratches(q, 70.f, .11f, .3f, 4),
            sc = fmaxf(fmaxf(s1 * .8f, s2), scratches(q, 120.f, .2f, .22f, 11));
      float near_ = fminf(fminf(fminf(rr2(q, DIAL_C, DIAL_H, 2.5f), rr2(q, BAY_C, BAY_H, 4.f)),
                                fminf(rr2(q, VFD_C, VFD_H, 2.f), rr2(q, KEYS_C, KEYS_H, 2.f))),
                          fminf(fminf(rr2(q, VU1_C, VU_H, 3.f), rr2(q, VU2_C, VU_H, 3.f)),
                                fminf(length(kd) - 19.2f,
                                      length(v2((look.pair ? MID - fabsf(p.x - MID) : p.x) - SPK.x, p.y - SPK.y)) - SPK.z))),
            grime = expf(-fmaxf(near_ - .8f, 0) / 1.7f) * step01(.25f, .7f, fbm(p.x * .16f + 20, p.y * .16f, 4));
      float where = fbm(p.x * .035f + 5, p.y * .045f, 3) + .32f * rim + .12f * hand, spots = fbm(p.x * .7f, p.y * .7f + 60, 5),
            worn = step01(.0f, .16f, where * .55f + spots * .45f - .5f) * (.45f + .55f * fbm(p.x * 2.6f, p.y * 2.6f, 3)) +
                   .7f * step01(.66f, .74f, spots) * step01(.42f, .6f, where);
      k.alb = mix3(v3(.79f, .775f, .745f), v3(.52f, .485f, .43f), .75f * stain) * (.9f + .13f * row) * (1.f - .55f * pits);
      k.alb = mix3(k.alb, v3(.2f, .165f, .12f), .72f * grime);
      k.alb = mix3(k.alb, v3(.33f, .275f, .215f), .62f * sat(worn));
      stain = fmaxf(stain, .7f * sat(worn));
      k.alb = mix3(k.alb, v3(.93f, .92f, .9f), sat(.75f * sc + .7f * edge));
      float ink = front ? tex(0, p.x - LEFT, p.y) : 0;
      ink *= step01(.1f, .2f, fbm(p.x * .9f + 7, p.y * .9f, 4) - .05f * hand) * (1.f - .8f * sc);
      k.metal = 1;
      k.ax = .4f + .1f * stain + .12f * hand;
      k.ay = .6f + .1f * stain;
      b.y = (row - .5f) * .075f + (row2 - .5f) * .05f;
      b.x = (fbm(p.x * .02f, p.y * .02f, 2) - .5f) * .02f;
      b.y += sc * .3f;
      b.x += sc * .16f;
      {
        float h0 = fbm(p.x * .035f, p.y * .035f, 3), hx = fbm((p.x + 1) * .035f, p.y * .035f, 3),
              hy = fbm(p.x * .035f, (p.y + 1) * .035f, 3);
        b.x += (h0 - hx) * .9f;
        b.y += (h0 - hy) * .9f;
      }
      if (ink > .02f) {
        k.alb = mix3(k.alb, v3(.018f, .018f, .02f), ink);
        k.metal = 1.f - ink;
        k.ax = mixf(k.ax, .5f, ink);
      }
      if (!front) {
        k.ax = k.ay = .22f;
        b = v3(0);
      }
      break;
    }
    case CHASSIS:
      k.alb = v3(.016f, .016f, .017f);
      k.ax = k.ay = .42f + .2f * noise2(p.x * .4f, p.y * .4f + p.z * .4f);
      if (n.y < -.7f) {
        float du = fbm(p.x * .25f, p.z * .25f, 4);
        k.alb = mix3(k.alb, v3(.17f, .16f, .145f), .35f * step01(.3f, .75f, du));
      }
      break;
    case WALNUT: {
      float pore;
      k.alb = wood(p.y * 1.4f + (p.x > MID ? 400.f : 0.f), (p.x * 1.1f + p.z) * 1.5f, v3(.045f, .022f, .012f),
                   v3(.25f, .135f, .07f), pore);
      k.alb = mix3(k.alb, v3(.42f, .25f, .13f), .55f * step01(.25f, .8f, edge + .25f * fbm(p.y * .2f, p.z * .2f, 3) - .1f));
      float sc = scratches(v2(p.z + p.x, p.y), 30.f, .09f, .4f, 7);
      k.alb = mix3(k.alb, v3(.45f, .29f, .17f), .5f * sc);
      k.ax = k.ay = .24f + .2f * pore + .15f * fbm(p.y * .1f, p.z * .1f, 3);
      break;
    }
    case CHROME: {
      float w = fbm(p.x * .35f + p.z * .2f, p.y * .35f, 4);
      k.alb = mix3(v3(.72f, .715f, .71f), v3(.33f, .27f, .2f), .8f * step01(.6f, .78f, w));
      k.metal = 1;
      k.ax = k.ay = .05f + .28f * step01(.52f, .78f, w);
      b.x = (noise2(p.x * .7f, p.y * .7f) - .5f) * .015f;
      break;
    }
    case PAINT: {
      float chip = step01(.42f, .5f, edge * .9f + .42f * fbm(p.x * .55f, p.y * .55f + p.z, 4) - .1f),
            sc = scratches(q, 20.f, .07f, .4f, 9);
      k.alb = mix3(v3(.021f, .021f, .023f), v3(.66f, .6f, .5f), fmaxf(chip, .7f * sc));
      k.metal = fmaxf(chip, .7f * sc);
      k.ax = k.ay = mixf(.3f, .24f, chip) + .1f * noise2(p.x, p.y);
      break;
    }
    case KEY:
    case REDKEY: {
      float wear = step01(.3f, .75f, edge + .25f * fbm(p.x * .4f, p.y * .4f, 3)), sc = scratches(q, 15.f, .06f, .5f, 12),
            gr = fbm(p.x * .12f, p.y * .2f, 4);
      int i = (int)floorf((p.x - KEY_0) / KEY_W);
      float u = (p.x - KEY_0) / KEY_W - i;
      float thumb = expf(-sq((u - .5f) / .26f) - sq((p.y - KEYS_C.y - 2.5f) / 7.f));
      if (m == REDKEY) {
        k.alb = mix3(v3(.36f, .035f, .018f), v3(.22f, .024f, .015f), gr);
        float bare = fmaxf(step01(.44f, .54f, edge * .8f + .45f * fbm(p.x * .5f, p.y * .5f, 4) + .1f * thumb), .8f * sc);
        k.alb = mix3(k.alb, v3(.72f, .69f, .64f), bare);
        k.metal = bare;
        k.ax = k.ay = mixf(.2f + .12f * gr, .2f, bare);
      } else {
        float row = noise2(p.x * 11.f, p.y * .07f);
        k.alb = mix3(v3(.7f, .685f, .655f), v3(.46f, .425f, .37f), .55f * step01(.5f, .8f, gr) * (1 - thumb)) * (.93f + .09f * row);
        k.alb = mix3(k.alb, v3(.88f, .87f, .85f), fmaxf(.6f * wear, .5f * sc));
        k.metal = 1;
        k.ax = .52f - .14f * thumb;
        k.ay = .36f;
        b.x = (row - .5f) * .06f + sc * .15f;
      }
      break;
    }
    case KNOB: {
      float2 c = q - KNOB_C;
      float r = length(c), a = atan2f(c.y, c.x);
      if (front && r < 17.f) {
        float ring = noise2(r * 17.f, a * .6f), sc = scratches(q, 16.f, .05f, .5f, 21);
        k.t = norm(v3(-c.y, c.x, 0));
        k.ax = .2f;
        k.ay = .5f;
        float3 rad = norm(v3(c.x, c.y, 0));
        b = rad * ((ring - .5f) * .1f);
        k.alb = v3(.8f, .785f, .755f) * (.92f + .1f * ring);
        k.alb = mix3(k.alb, v3(.45f, .4f, .33f),
                     .45f * step01(.52f, .8f, fbm(c.x * .14f, c.y * .14f, 3)) + .25f * step01(9.f, 2.f, r) * .3f);
        b.y += sc * .15f;
      } else {
        k.alb = v3(.6f, .58f, .55f) * (.75f + .35f * edge);
        k.ax = k.ay = .2f;
        k.alb = mix3(k.alb, v3(.2f, .17f, .13f), .5f * (1 - edge) * step01(13.f, 8.f, p.z));
      }
      k.metal = 1;
      break;
    }
    case VU:
    case DIAL:
    case VFD:
      k.alb = v3(.02f);
      break;
    case LEATHER: {
      float g = noise2(p.x * 1.9f, p.y * 1.9f + p.z * 1.7f), g2 = noise2(p.x * 4.1f, (p.y + p.z) * 4.3f),
            worn = step01(.45f, .8f, fbm(p.x * .05f, p.y * .2f, 3) + .1f);
      k.alb = mix3(v3(.13f, .062f, .032f), v3(.42f, .24f, .13f), .8f * worn * (.4f + .6f * g));
      k.ax = k.ay = .36f + .2f * g;
      b = v3(g - .5f, g2 - .5f, g - g2) * .28f;
      break;
    }
    case DESK: {
      float pore;
      k.alb = wood(p.x + 900.f, p.z * 1.05f, v3(.026f, .0145f, .009f), v3(.135f, .078f, .045f), pore);
      float sm = fbm(p.x * .02f, p.z * .02f, 4), du = fbm(p.x * .5f, p.z * .5f, 3),
            sc = scratches(v2(p.x, p.z), 60.f, .14f, .45f, 30);
      k.ax = k.ay = .17f + .2f * step01(.4f, .75f, sm) + .2f * pore;
      k.alb = mix3(k.alb, v3(.3f, .19f, .12f), .5f * sc);
      b.x = (noise2(p.x * .04f, p.z * .3f) - .5f) * .012f + sc * .05f;
      b.z = (noise2(p.x * .05f + 9, p.z * .4f) - .5f) * .02f;
      // A ring that a cup has left.
      float2 c = v2(p.x - 19.f, p.z - 62.f);
      float r = length(c), ring = expf(-sq((r - 37.f) / .9f)) * step01(.35f, .6f, fbm(atan2f(c.y, c.x) * 2.f + 5, r * .1f, 3));
      k.ax = k.ay = k.ax + .3f * ring;
      k.alb = mix3(k.alb, v3(.22f, .15f, .1f), .6f * ring);
      if (step01(.72f, .8f, du) > 0) k.alb = mix3(k.alb, v3(.2f, .18f, .16f), .1f);
      break;
    }
    case TAPE:
    case LABEL: {
      bool pit = p.z < -5.9f && p.y < BAY_C.y + 8.f && look.spin < 0;
      k.alb = m == LABEL || pit ? v3(.8f) : v3(.03f, .03f, .034f);
      if (pit) k.f0 = 0;
      k.ax = k.ay = m == LABEL ? .55f : .22f + .12f * noise2(p.x * .9f, p.y * .9f);
      if (m == LABEL) {
        b.x = (noise2(p.x * 2.7f, p.y * 2.7f) - .5f) * .05f;
        b.y = (noise2(p.x * 2.1f + 9, p.y * 2.9f) - .5f) * .05f;
      } else {
        float sc = scratches(q, 22.f, .05f, .6f, 40);
        b.y = sc * .2f;
        b.x = (noise2(p.x * .2f, p.y * .2f) - .5f) * .02f;
      }
      break;
    }
    case PAPER:
    case SPINE0:
    case SPINE1:
    case SPINE2: {
      float f = fbm(p.x * .05f + m * 7, p.y * .05f, 4), sp = noise2(p.x * 5.f, p.y * 5.f);
      k.alb = mix3(v3(.8f, .78f, .74f), v3(.66f, .58f, .45f), .55f * step01(.42f, .8f, f + .25f * edge)) * (.96f + .06f * sp);
      float crease = scratches(q, 24.f, .07f, .45f, 70 + m);
      k.alb = mix3(k.alb, v3(.9f, .88f, .84f), .5f * crease);
      k.ax = k.ay = m == PAPER ? .5f : .17f + .25f * step01(.5f, .7f, f);
      b.x = (fbm(p.x * .06f, p.y * .06f, 3) - .5f) * .08f + crease * .1f;
      break;
    }
    case MUGGLAZE: {
      float3 r = p - MUG;
      float y = -r.y, a = atan2f(r.z, r.x), sp = step01(.8f, .86f, noise2(a * 46.f, y * 1.15f)),
            sp2 = step01(.86f, .9f, noise2(a * 90.f + 7, y * 2.3f)), drip = 11.f + 7.f * fbm(a * 2.3f + 4, 1.f, 3),
            bare = step01(drip + .5f, drip - .5f, y), lip = step01(85.f, 88.f, y + 1.5f * noise2(a * 9.f, 3.f));
      k.alb = mix3(v3(.5f, .5f, .46f), v3(.34f, .37f, .36f), fbm(a * 1.5f, y * .05f, 3));
      k.alb = mix3(k.alb, v3(.13f, .085f, .05f), fmaxf(.85f * sp, .7f * sp2));
      k.alb = mix3(k.alb, v3(.3f, .19f, .11f), .7f * lip);
      k.ax = k.ay = .14f + .08f * sp;
      b.y = (noise2(a * 3.f, y * .25f) - .5f) * .05f;
      if (bare > 0) {
        k.alb = mix3(k.alb, v3(.33f, .235f, .165f) * (.8f + .3f * noise2(a * 60.f, y * 2.f)), bare);
        k.ax = k.ay = mixf(k.ax, .7f, bare);
      }
      break;
    }
    case COFFEE: {
      k.alb = v3(.022f, .009f, .004f);
      k.ax = k.ay = .05f;
      float l = length(v2(p.x - MUG.x, p.z - MUG.z));
      k.alb = mix3(k.alb, v3(.2f, .1f, .045f), .8f * step01(33.5f, 36.5f, l + 1.6f * noise2(p.x * .3f, p.z * .3f)));
      break;
    }
    case ACRYL: {
      float sc = scratches(v2(p.x + p.z, p.y), 14.f, .06f, .6f, 50);
      k.alb = v3(.13f, .135f, .14f) + v3(.3f) * (.6f * sc + .7f * edge);
      k.ax = k.ay = .09f + .2f * sc;
      k.f0 = .07f;
      break;
    }
    case PENCIL: {
      float3 a = v3(44.f, FLOOR - 3.4f, 62.f), e = norm(v3(1.f, 0.f, -.17f));
      float h = dot(p - a, e), rad = length(p - a - e * h);
      bool cut = rad < (150.f - h) * .19f + .12f && h > 128.f && rad < 3.2f;
      float wob = .5f * sinf(h * 2.1f + p.y * 3.f);
      if (h > 146.f)
        k.alb = v3(.03f);
      else if (cut && h > 131.5f + wob)
        k.alb = v3(.56f, .38f, .21f) * (.8f + .3f * noise2(p.y * 6, h * .4f));
      else {
        k.alb = mix3(v3(.045f, .1f, .09f), v3(.5f, .36f, .22f), step01(.5f, .62f, edge * .55f + .5f * fbm(h * .3f, p.y, 3)));
        k.ax = k.ay = .16f;
      }
      break;
    }
    case HUB:
      k.alb = v3(.8f) * (.9f + .1f * noise2(p.x * 2.f, p.y * 2.f));
      k.ax = k.ay = .2f;
      break;
    case SPINDLE:
      k.alb = v3(.62f, .61f, .59f);
      k.metal = 1;
      k.ax = k.ay = .26f;
      break;
    case CONE: {
      float2 c = v2((look.pair ? MID - fabsf(p.x - MID) : p.x) - SPK.x, p.y - SPK.y);
      float R = SPK.z, r = length(c), a = atan2f(c.y, c.x), r2 = R - 8.2f, hw = R * .082f, r1 = r2 - 2 * hw, rc = R * .27f,
            ca = cosf(a), sa = sinf(a), cloud = fbm(c.x * .07f + 9, c.y * .07f, 4),
            dust = step01(.4f, .72f, fbm(c.x * .5f, c.y * .5f + 40, 4) + .22f * sa);
      if (r > r1 - .3f) {
        k.alb = mix3(v3(.02f), v3(.12f, .108f, .09f), .5f * dust + .35f * step01(1.3f, .2f, fminf(fabsf(r - r1), fabsf(r - r2))));
        k.ax = k.ay = .42f + .2f * dust;
        b.x = (noise2(c.x * 2.f, c.y * 2.f) - .5f) * .08f;
      } else if (r > rc + .7f) {
        float fibre = noise2(ca * 42.f + r * .12f, sa * 42.f + r * .09f), pulp = noise2(c.x * 3.1f, c.y * 3.1f),
              tide = R * (.56f + .1f * fbm(ca * 1.6f + 3, sa * 1.6f, 3)),
              mark_ = expf(-sq((r - tide) / .9f)) + .35f * step01(tide, tide - 3.f, r);
        k.alb = mix3(v3(.036f, .034f, .033f), v3(.1f, .083f, .064f), .55f * cloud + .3f * fibre * pulp) * (.85f + .3f * pulp);
        k.alb = mix3(k.alb, v3(.2f, .165f, .12f), .32f * mark_ * step01(-.5f, .5f, sa * .6f - ca * .5f));
        k.alb = mix3(k.alb, v3(.23f, .21f, .18f), .22f * dust);
        k.ax = k.ay = .58f + .1f * pulp;
        k.f0 = .035f;
        b.x = (pulp - .5f) * .1f - sa * (fibre - .5f) * .12f;
        b.y = (noise2(c.x * 3.1f + 9, c.y * 3.1f) - .5f) * .1f + ca * (fibre - .5f) * .12f;
      } else if (r > rc - .5f) {
        k.alb = v3(.014f);
        k.ax = k.ay = .2f;
      } else {
        float2 e = v2(c.x - rc * .34f, c.y - rc * .1f);
        float l = length(e), dent = expf(-sq(l / (rc * .3f))), sc = scratches(q, 9.f, .05f, .5f, 90);
        k.metal = 1;
        k.alb = mix3(v3(.74f, .72f, .69f), v3(.42f, .35f, .26f), .65f * step01(.45f, .75f, fbm(c.x * .16f + 2, c.y * .16f, 4)));
        k.ax = k.ay = .33f + .1f * cloud;
        b.x = e.x / rc * dent * 1.5f + sc * .12f;
        b.y = e.y / rc * dent * 1.5f + sc * .1f + (noise2(c.x * .4f, c.y * 9.f) - .5f) * .03f;
      }
      break;
    }
    case STEEL:
      k.alb = mix3(v3(.5f, .49f, .47f), v3(.2f, .13f, .08f), step01(.5f, .75f, fbm(p.x * .9f, p.y * .9f + p.z, 3)));
      k.metal = 1;
      k.ax = k.ay = .24f;
      break;
    case RUBBER:
      k.alb = v3(.015f);
      k.ax = k.ay = .6f;
      break;
  }
  // The instruments have a printed face at the bottom of their wells.
  if (m == CHASSIS && p.z < -7.5f && p.z > -8.6f && front && fabsf(p.y - VU1_C.y) < 19 &&
      fabsf(p.x - (VU1_C.x + VU2_C.x) * .5f) < 46) {
    float x = p.x - (p.x < (VU1_C.x + VU2_C.x) * .5f ? VU1_C.x : VU2_C.x) + 20.5f, y = p.y - VU1_C.y + 17.5f, ink = tex(1, x, y),
          red = tex(2, x, y), age = fbm(p.x * .09f, p.y * .09f, 4);
    k.alb = mix3(v3(.8f, .72f, .53f), v3(.58f, .44f, .25f), .6f * step01(.4f, .8f, age));
    k.alb = mix3(k.alb, v3(.025f, .022f, .02f), ink);
    k.alb = mix3(k.alb, v3(.5f, .035f, .015f), red);
    k.ax = k.ay = .5f;
  }
  // Dust lies on whatever looks up.
  if (n.y < -.75f && m != DESK && m != LEATHER && p.y < 150.f) {
    float du = step01(.34f, .75f, fbm(p.x * .3f, p.z * .3f, 4));
    k.alb = mix3(k.alb, v3(.34f, .31f, .27f), .28f * du);
    k.metal *= 1 - .3f * du;
  }
  k.n = norm(n + b);
  return k;
}
/* How likely a lamp is asked: the large ones always, the small ones in the set when they are near. */
DI float chance(int i, float3 p) {
  if (i < 3) return 1;
  if (i == 8) return .35f;
  if (i == 9) return 1;
  Lamp l = lamp(i);
  float3 q = p - l.c;
  float a = fmaxf(fabsf(dot(q, l.u)) - l.hu, 0), b = fmaxf(fabsf(dot(q, l.v)) - l.hv, 0), c = dot(q, l.n);
  if (c < -.01f) return 0;
  float d = a * a + b * b + c * c, r = i == 3 ? 60.f : i == 4 ? 40.f : 34.f;
  return clampf(r * r / (d + 1), .03f, 1);
}

// ---- the arguments ----
/* `keys` pressed (bits), `tape 0` for an empty bay, `push` of the loudspeaker in mm, `tall 1` for the upright set. */
template <class F>
Look arrange(F f) {
  Look L;
  bool tall = f("tall", 0) > 0;
  L.keys = (int)f("keys", 0);
  L.tape = (int)f("tape", 1);
  L.pane = (int)f("pane", 1);
  L.white = (int)f("white", 0);
  L.push = f("push", 0);
  L.spin = f("spin", -1);
  if (!tall) {
    L.stack = L.mug = 1;
    L.pair = 0;
    L.l = -112;
    L.w = 276;
    L.h = 163;
    L.dial_c = v2(82, 26.5f);
    L.dial_h = v2(185, 17.5f);
    L.bay = v2(67, 92);
    L.vfd_c = v2(201, 65.5f);
    L.vfd_h = v2(66, 12.5f);
    L.vu1 = v2(155.5f, 107.5f);
    L.vu2 = v2(200.5f, 107.5f);
    L.knob = v2(246.5f, 107.5f);
    L.keys_c = v2(138, 147);
    L.keys_h = v2(130, 10.5f);
    L.spk = v3(-54, 104, 50);
  } else {
    L.stack = L.mug = 0;
    L.pair = 1;
    L.l = 0;
    L.w = 150;
    L.h = 246;
    L.dial_c = v2(75, 24.5f);
    L.dial_h = v2(68, 15.5f);
    L.vfd_c = v2(75, 58.5f);
    L.vfd_h = v2(68, 12.5f);
    L.bay = v2(75, 116);
    L.vu1 = L.vu2 = L.knob = v2(9999, 9999);
    L.keys_c = v2(75, 230);
    L.keys_h = v2(68, 10.5f);
    L.spk = v3(38.5f, 187, 27);
  }
  return L;
}
/* One of several pictures of the turning hubs: they look the same after a third of a turn. */
void turn(Look& L, float part) { L.spin = part * (2 * PI / 3); }
/* The names of the prints. */
const char* print(const Look& L, int i) {
  static const char* names[] = {"decal0.bin", "decal1.bin", "decal2.bin"};
  return i > 2 ? nullptr : i == 0 && L.pair ? "decal0-tall.bin" : names[i];
}

#include "light.h"
