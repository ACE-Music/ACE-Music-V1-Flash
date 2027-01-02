// A DJ booth in a club, as the DJ sees it: a mixer, two players with large jog wheels, the long screen behind them.
// Compiled with -DTALL it is the same gear standing upright, for a phone: one player with the knobs of the mixer below it.
// What the page turns or moves is drawn so that it can: the knobs are the same all round and have no mark, the wheels
// have no traces that would stay where they are, and the crossfader is a picture of its own (`caps`).
// Seen from above: x right, y towards the DJ, z up; the plates of the players and the mixer are z = 0.
// The groups of lamps: 0 a stage light from behind on the left, 1 one low on the right, 2 the booth lamp on its
// gooseneck, 3 rings and pads, 4 screens, 5 the wall of the club behind, which also shines on what is glossy.
#include "shapes.h"

enum {
  PLATE,
  BAR,
  BODY,
  DARK,
  RIM,
  SPUN,
  GLASS,
  NICKEL,
  COLLAR,
  DIFF,
  KEYCAP,
  PAD,
  RUBBER,
  MASTER,
  CAP,
  SCREW,
  WINDOW,
  LCD,
  TAPE,
  SHELL,
  LEATHER,
  STEEL,
  CABLE,
  NECK,
  SHADE,
  TABLE,
  USB,
  NONE
};
struct Look {
  int pane, keys, mask, phones, caps, lampon, white;  // keys pressed (bits), `mask` for what lies over the gear, what is there (caps: 1 the faders, 2 the crossfader), and the knobs in white for their marks
  float spin, left, right, cross, tempo;       // the jog wheels (radians), and where the faders stand (mm)
};
__constant__ Look look;
#define GROUND TABLE
#define FLOOR -98.f
// Everything of a player is mirrored at the middle of the mixer, x = 0; upright there is one of each.
#define REAL_R 7.9f /* the knobs one turns: how wide and how high */
#define REAL_H 11.f
#define STATION_H 13.5f
#define BAR_Z 14.f
#ifdef TALL
#define SIDE(x) (x)
#define JOG v2(-29.f, 184.f)
#define JOG_S .58f
#define SCR_C v2(0.f, 101.5f)
#define SCR_H v2(84.f, 16.5f)
#define KEYS_C v2(0.f, 295.5f)
#define KEYS_H v2(88.6f, 10.8f)
#define KEY_W 29.2f
#define KEY_0 -87.6f
#define PAD_0 v2(52.4f, 203.f)
#define PAD_ROWS 3
#define LIST_C v2(0.f, 348.5f)
#define LIST_H v2(84.f, 35.f)
#define BAR_C v2(0.f, 53.f)
#define BAR_H v2(97.f, 22.5f)
#define DIAL_H v2(84.f, 16.5f)
#define KNOB_C v2(61.5f, 155.f)
#define GEAR_C v2(0.f, 239.f)
#define GEAR_H v2(97.f, 159.f)
#define SHADE_A v3(120.f, 60.f, 190.f)
#define SHADE_N norm(v3(-.52f, .62f, -.66f))
DI float2 real_knob(int i) { return v2(-75.f + 30.f * i, 266.f); }
DI float2 near_knob(float2 q) { return q - real_knob((int)clampf(floorf((q.x + 75.f) / 30.f + .5f), 0, 5)); }
#else
#define SIDE(x) fabsf(x)
#define JOG v2(226.f, 238.f)
#define JOG_S 1.f
#define SCR_C v2(189.5f, 114.5f)
#define SCR_H v2(100.5f, 18.f)
#define KEYS_C v2(191.5f, 356.f)
#define KEYS_H v2(104.2f, 10.8f)
#define KEY_W (2.f * 103.2f / 6.f)
#define KEY_0 (191.5f - 103.2f)
#define PAD_0 v2(96.8f, 272.f)
#define PAD_ROWS 4
#define LIST_C v2(0.f, 122.f)
#define LIST_H v2(71.f, 25.5f)
#define BAR_C v2(0.f, 64.5f)
#define BAR_H v2(345.f, 23.3f)
#define DIAL_H v2(206.f, 17.5f)
#define EQ_X 54.f
#define EQ_Y(i) (167.5f + 32.5f * (i))
#define LADDER_X 8.5f
#define LADDER_C 197.f
#define FADER_X 52.f
#define FADER_C 287.f
#define FADER_L 33.f
#define KNOB_C v2(0.f, 282.f)
#define CROSS_Y 345.5f
#define CROSS_L 34.f
#define SHADE_A v3(214.f, 135.f, 150.f) /* the top of the shade, and where it looks */
#define SHADE_N norm(v3(-.44f, .62f, -.64f))
#define TAPE_C v2(256.f, 62.f)
DI float2 real_knob(int i) { return v2(i < 3 ? -EQ_X : EQ_X, EQ_Y(i % 3)); }
DI float2 near_knob(float2 q) { return v2(fabsf(q.x) - EQ_X, q.y - EQ_Y(clampf(floorf((q.y - EQ_Y(0)) / 32.5f + .5f), 0, 2))); }
#endif
#define PAD_P 18.2f
#define PRINT_X (WHEELS == 2 ? 300.f : 100.f) /* the corner of what is printed on the plates */
#define PRINT_Y (WHEELS == 2 ? 90.f : 80.f)
#define PAD_S 7.5f

DI float2 turned(float2 p, float a) { return v2(cosf(a) * p.x + sinf(a) * p.y, -sinf(a) * p.x + cosf(a) * p.y); }
DI float ring2(float r, float mid, float half) { return fabsf(r - mid) - half; }
/* A cap with a saddle for the finger; `along` is the way it moves. */
DI float cap_sdf(float along, float across, float z) {
  float b = rbox(v3(across, along, z), v3(0, 0, 9.5f), v3(11.5f, 6.1f, 6.6f), 1.3f);
  b = fmaxf(b, -(length(v2(along * .92f, z - 25.4f)) - 12.2f));
  return fminf(b, rbox(v3(across, along, z), v3(0, 0, 0), v3(1.1f, 2.6f, 6.f), .2f));
}
/* A knob the page turns: the same all round; its grooves and its mark are added there. */
DI float knob_sdf(float2 k, float z, float R, float h) {
  float r = length(k);
  if (r > R + 6.f) return r - R - 2.5f;
  float b = ext(r - R + .045f * z, z, 1.f, h, 1.1f);
  b = fmaxf(b, -(length(v3(k.x, k.y, z - h - 38.f)) - 38.75f));  // a shallow dish on top
  return fminf(b * .9f, ext(r - R - 1.3f, z, -.5f, 1.5f, .5f));
}
DI void station_sdf(float2 k, float z, float& d, int& id) {
  float r = length(k);
  if (r > 24.f) {
    if (r - 18.f < d) d = r - 18.f, id = MASTER;
    return;
  }
  float b = ext(r - 15.2f, z, 1.6f, STATION_H, .9f);
  b = fmaxf(b, -(length(v3(k.x, k.y, z - STATION_H - 159.1f)) - 159.8f));
  if (b * .9f < d) d = b * .9f, id = MASTER;
  float e = ext(r - 17.2f, z, -.5f, 1.4f, .5f);
  if (e < d) d = e, id = RUBBER;
}
DI void jog_sdf(float2 q, float z, float turn, float& d, int& id) {
  const float r = length(q);
  // The outer ring, sloping, with dips for the fingers.
  float top = 11.f - 3.6f * sat((r - 76.f) / 17.f), rim = fmaxf(ext(ring2(r, 84.5f, 8.6f), z, -11.f, 11.4f, 1.1f), (z - top) * .978f);
  rim = fmaxf(rim, r - 93.1f);
  const int N = 20;
  float w = 2 * PI / N, a = atan2f(q.y, q.x) + turn, t = fr(a / w) * w - .5f * w;
  float3 c = v3(r * cosf(t) - 85.2f, r * sinf(t), z - 20.1f);
  float dip = length(c) - 12.6f;
  if (z > 2.f) rim = -smin(-rim, dip, .8f);
  if (rim < d) d = rim, id = RIM;
  // The plate that is turned on a lathe, the steel ring, and the glass in the middle.
  float plate = ext(r - 75.1f, z, -11.f, 12.f, .55f);
  plate = fmaxf(plate, -ext(ring2(r, 69.8f, .28f), z, 11.55f, 20.f, .05f));
  plate = fmaxf(plate, -ext(r - 30.3f, z, 10.8f, 20.f, .1f));
  if (plate < d) d = plate, id = SPUN;
  float nick = ext(ring2(r, 28.9f, 1.15f), z, 9.f, 13.1f, .55f);
  if (nick < d) d = nick, id = NICKEL;
  float gl = ext(r - 27.6f, z, 9.f, 12.1f, .1f);
  if (gl < d) d = gl, id = GLASS;
  // The ring of light, a fine steel one, and the collar that carries them.
  float di = ext(ring2(r, 95.85f, 1.85f), z, -6.f, 6.3f, .9f);
  if (di < d) d = di, id = DIFF;
  float ni = ext(ring2(r, 98.5f, .62f), z, -6.f, 6.9f, .4f);
  if (ni < d) d = ni, id = NICKEL;
  float co = ext(ring2(r, 101.9f, 2.7f), z, -6.f, 6.3f, .6f);
  co = fmaxf(co, (z - 6.3f + (r - 101.2f) * 1.7f) * .507f);
  if (co < d) d = co, id = COLLAR;
}
DI float key_sdf(float2 q, float z, int i, bool left) {
  float cx = KEY_0 + KEY_W * (i + .5f);
  bool down = left && (look.keys >> (5 - i) & 1);
  float3 p = v3(q.x - cx, q.y - KEYS_C.y, z - (down ? -2.4f : 0.f));
  float dish = p.z > 0 ? .55f * expf(-(p.x * p.x / 210.f + p.y * p.y / 52.f)) : 0;
  return rbox(p, v3(0, 0, -1.f), v3(KEY_W * .5f - .45f, KEYS_H.y - .7f, 4.6f), 1.5f) + dish * .8f;
}
/* Two cups and the band between them, lying flat; mirrored at x = 318. */
#define PH_X 314.f
#define PH_Y 318.f /* the cup */
DI void phones_sdf(float3 p, float& d, int& id) {
  float3 q = v3(-fabsf(p.x - PH_X), p.y, p.z);
  float far_ = rbox(q, v3(-40.f, 284.f, 34.f), v3(76.f, 110.f, 34.f), 20.f);
  if (far_ > 8.f) {
    if (far_ < d) d = far_, id = SHELL;
    return;
  }
#define U(dist, mat)   \
  {                    \
    float _d = (dist); \
    if (_d < d) {      \
      d = _d;          \
      id = mat;        \
    }                  \
  }
  // The cup, tilted a little.
  float3 c = q - v3(-70.f, PH_Y, 33.f), w = norm(v3(-.13f, .10f, 1.f)), u = norm(cross(v3(0, 1, 0), w)), v = cross(w, u);
  float3 l = v3(dot(c, u), dot(c, v), dot(c, w));
  float e = length(v2(l.x * 1.06f, l.y * .96f));
  float shell = ext(e - 37.f, l.z, -6.f, 15.f, 6.5f);
  shell = fmaxf(shell, -ext(ring2(e, 27.2f, .7f), l.z, 13.9f, 30.f, .2f));
  U(shell * .93f, SHELL);
  U(ext(e - 22.f, l.z, 12.f, 16.4f, .8f) * .93f, STEEL);
  U(ext(e - 39.3f, l.z, -8.f, -4.8f, .8f) * .93f, SHELL);
  float wr = .35f * noise2(atan2f(l.y, l.x) * 9.f, l.z * .22f);
  U((ext(e - 39.5f, l.z, -21.f, -6.5f, 6.4f) + wr) * .9f, LEATHER);
  // The fork that holds it.
  float fork = ext(ring2(e, 42.6f, 1.9f), l.z, 1.f, 9.5f, .9f);
  fork = fmaxf(fork, l.y - 5.f);
  U(fork * .93f, STEEL);
  U(ext(length(v2(l.y, l.z - 5.f)) - 3.3f, fabsf(l.x), 36.f, 46.f, .7f) * .9f, STEEL);
  // The slide and the band: an arc round (0, 285).
  float2 b = v2(q.x, p.y - PH_Y + 49.f);
  float r = length(b), an = atan2f(b.x, -b.y);  // 0 at the top, negative towards this cup
  float bz = p.z - 36.f;
  if (b.y < 12.f) {
    float pad = length(v2(fmaxf(fabsf(bz) - 9.f, 0.f), fmaxf(fabsf(r - 74.5f) - 1.2f, 0.f))) - 4.4f;
    float end = (-an - 1.18f) * 74.f;
    pad = fmaxf(pad, end) + .18f * noise2(an * 40.f, bz * .3f);
    U(pad * .9f, LEATHER);
    float arm = length(v2(fmaxf(fabsf(bz) - 5.2f, 0.f), fmaxf(fabsf(r - 76.f) - .5f, 0.f))) - .6f;
    U(fmaxf(arm, end - 40.f), STEEL);
    float box_ = length(v3(fmaxf(fabsf(bz) - 8.2f, 0.f), fmaxf(fabsf(r - 75.6f) - 2.6f, 0.f), fmaxf(fabsf(end - 7.f) - 6.f, 0.f))) - 1.f;
    U(box_, SHELL);
  }
  U(capsule(q, v3(-75.5f, PH_Y - 42.f, 36.f), v3(-71.f, PH_Y - 40.5f, 39.f), 3.6f), STEEL);
#undef U
}
DI float map(float3 p, int& id) {
  float d = 1e9f;
  id = NONE;
#define U(dist, mat)   \
  {                    \
    float _d = (dist); \
    if (_d < d) {      \
      d = _d;          \
      id = mat;        \
    }                  \
  }
  const float X = SIDE(p.x), y = p.y, z = p.z;
  const float2 q = v2(X, y);
  const bool left = p.x < 0;
  // The gear lies below 22 mm.
#ifdef TALL
  float all = rbox(p, v3(0, 214.f, -38.f), v3(97.f, 184.f, 60.f), 0);
#else
  float all = rbox(p, v3(0, 206.f, -38.f), v3(372.f, 166.f, 60.f), 0);
#endif
  if (all > 5.f) {
    U(all, PLATE);
  } else {
    // ---- the long screen ----
    float bar = rbox(p, v3(0, BAR_C.y, -5.f), v3(BAR_H.x, BAR_H.y, 19.f), 1.6f);
    if (bar > 6.f || y > BAR_C.y + 31.5f) {
      U(bar, BAR);
    } else {
      float dial = rr2(v2(p.x, y), BAR_C, DIAL_H, 2.4f);
      U(fmaxf(bar, -ext(dial, z, BAR_Z - 2.6f, BAR_Z + 9.f, .1f)), BAR);
      float fr_ = ext(ring2(dial, .55f, .75f), z, BAR_Z - 2.f, BAR_Z + .55f, .3f);
      U(fr_, NICKEL);
      U(ext(dial, z, BAR_Z - 4.f, BAR_Z - 2.5f, .05f), LCD);
      float2 s = v2(fabsf(p.x) - BAR_H.x + 7.5f, fabsf(y - BAR_C.y) - BAR_H.y + 7.3f);
      float l = length(s);
#ifdef TALL
      if (0)
#else
      if (l < 5.f)
#endif
        U(fmaxf(ext(l - 2.1f, z, BAR_Z - 1.f, BAR_Z + .7f, .5f), -ext(l - 1.f, z, BAR_Z - .3f, BAR_Z + 5.f, .05f)), SCREW);
#ifndef TALL
      float2 t = turned(v2(p.x, y) - TAPE_C, .045f);
      float tear = .7f * (noise2(y * 1.1f, p.x > TAPE_C.x ? 3.f : 9.f) - .5f) + .25f * (noise2(y * 4.f, 5.f) - .5f);
      U(rbox(v3(t.x + tear, t.y, z), v3(0, 0, BAR_Z + .1f), v3(36.f, 9.4f, .28f), .1f), TAPE);
#endif
    }
#ifdef TALL
    // ---- one player, with the knobs of the mixer, the keys and the list below it ----
    {
      float body = rbox(p, v3(GEAR_C.x, GEAR_C.y, -50.f), v3(GEAR_H.x, GEAR_H.y, 46.f), 3.f), plate = rr2(q, GEAR_C, GEAR_H, 2.6f);
      const float2 j = q - JOG, k = q - KNOB_C;
      const float jr = length(j) / JOG_S;
      float2 pq = v2(p.x - PAD_0.x, y - PAD_0.y);
      int pi = (int)clampf(floorf(pq.x / PAD_P + .5f), 0, 1), pj = (int)clampf(floorf(pq.y / PAD_P + .5f), 0, PAD_ROWS - 1);
      float2 pc = v2(pq.x - pi * PAD_P, pq.y - pj * PAD_P);
      float pad = rr2(pc, v2(0, 0), v2(PAD_S + .55f, PAD_S + .55f), 2.1f), wheel = (jr - 101.7f) * JOG_S;
      float scr = rr2(q, SCR_C, SCR_H, 2.f), keys = rr2(q, KEYS_C, KEYS_H, 2.2f), list = rr2(q, LIST_C, LIST_H, 2.f);
      float holes = fminf(fminf(fminf(wheel, scr), fminf(keys, list)), pad);
      U(ext(fmaxf(plate, -holes), z, -3.f, 0.f, .45f), PLATE);
      U(fmaxf(body, -fminf(fminf(ext(wheel, z, -9.f, 9.f, .1f), ext(keys, z, -9.f, 9.f, .1f)), ext(pad, z, -5.f, 9.f, .1f))), BODY);
      U(ext(ring2(scr, .2f, .55f), z, -1.6f, .45f, .28f), NICKEL);
      U(ext(scr, z, -4.f, -1.9f, .05f), LCD);
      U(ext(ring2(list, .2f, .55f), z, -1.6f, .45f, .28f), NICKEL);
      U(ext(list, z, -4.f, -1.9f, .05f), LCD);
      if (jr < 112.f && z > -10.f) {
        float e = 1e9f;
        int i = NONE;
        jog_sdf(v2(j.x / JOG_S, j.y / JOG_S), z / JOG_S, look.spin, e, i);
        U(e * JOG_S, i);
      }
      if (keys < 8.f && z > -10.f) {
        int i = (int)clampf((p.x - KEY_0) / KEY_W, 0, 5);
        for (int n = max(0, i - 1); n <= min(5, i + 1); n++) U(key_sdf(q, z, n, true), KEYCAP);
      }
      U(rbox(v3(pc.x, pc.y, z), v3(0, 0, -.6f), v3(PAD_S, PAD_S, 3.4f), 1.7f), PAD);
      if (z > -4.f) {
        U(knob_sdf(near_knob(q), z, REAL_R, REAL_H), RUBBER);
        station_sdf(k, z, d, id);
      }
      float2 s = v2(fabsf(p.x) - GEAR_H.x + 4.6f, fabsf(y - GEAR_C.y) - GEAR_H.y + 4.8f);
      float l = length(s);
      if (l < 5.f) U(fmaxf(ext(l - 2.2f, z, -1.f, .7f, .5f), -ext(l - 1.1f, z, -.4f, 5.f, .05f)), SCREW);
    }
#else
    // ---- the mixer ----
    if (X < 92.f) {
      float body = rbox(p, v3(0, 230.5f, -50.f), v3(84.f, 139.5f, 46.f), 3.f), plate = rr2(q, v2(0, 230.5f), v2(84.f, 139.5f), 2.6f);
      if (y < 86.f) {
        U(ext(plate, z, -3.f, 0.f, .5f), PLATE);
        U(body, BODY);
      } else {
        float list = rr2(q, LIST_C, LIST_H, 2.f), ladder = rr2(q, v2(LADDER_X, LADDER_C), v2(4.f, 38.f), 1.2f),
              slot = rr2(q, v2(FADER_X, FADER_C), v2(1.5f, FADER_L), 1.4f), cross_ = rr2(q, v2(0, CROSS_Y), v2(CROSS_L, 1.5f), 1.4f);
        float slots = fminf(slot, cross_), holes = fminf(fminf(list, ladder), slots);
        U(ext(fmaxf(plate, -holes), z, -3.f, 0.f, .45f), PLATE);
        U(fmaxf(body, -ext(slots, z, -16.f, 5.f, .1f)), BODY);
        U(ext(ring2(list, .2f, .55f), z, -1.6f, .45f, .28f), NICKEL);
        U(ext(list, z, -4.f, -1.9f, .05f), LCD);
        U(ext(ladder + .25f, z, -3.f, -.25f, .15f), WINDOW);
        // Steel strips that close the slots.
        U(fmaxf(slots, fabsf(z + 4.f) - .3f), DARK);
        float2 s = v2(X - 78.9f, fabsf(y - 230.5f) - 134.4f);
        float l = length(s);
        if (l < 5.f) U(fmaxf(ext(l - 2.2f, z, -1.f, .7f, .5f), -ext(l - 1.1f, z, -.4f, 5.f, .05f)), SCREW);
        if (z > -4.f) {
          U(knob_sdf(near_knob(v2(p.x, y)), z, REAL_R, REAL_H), RUBBER);
          U(cap_sdf(y - FADER_C - (left ? look.left : look.right), X - FADER_X, z) + (look.caps & 1 ? 0.f : 1e3f), CAP);
          U(cap_sdf(p.x - look.cross, y - CROSS_Y, z) + (look.caps & 2 ? 0.f : 1e3f), CAP);
          station_sdf(v2(p.x, y) - KNOB_C, z, d, id);
        }
      }
    }
    // ---- a player ----
    if (X > 78.f) {
      float body = rbox(v3(X, y, z), v3(229.f, 230.5f, -50.f), v3(143.f, 139.5f, 46.f), 3.f), plate = rr2(q, v2(229.f, 230.5f), v2(143.f, 139.5f), 2.6f);
      if (y < 86.f) {
        U(ext(plate, z, -3.f, 0.f, .5f), PLATE);
        U(body, BODY);
      } else {
        const float2 j = q - JOG;
        const float jr = length(j);
        float2 pq = v2(X - PAD_0.x, y - PAD_0.y);
        int pi = (int)clampf(floorf(pq.x / PAD_P + .5f), 0, 1), pj = (int)clampf(floorf(pq.y / PAD_P + .5f), 0, 3);
        float2 pc = v2(pq.x - pi * PAD_P, pq.y - pj * PAD_P);
        float pad = rr2(pc, v2(0, 0), v2(PAD_S + .55f, PAD_S + .55f), 2.1f);
        float scr = rr2(q, SCR_C, SCR_H, 2.f), keys = rr2(q, KEYS_C, KEYS_H, 2.2f), tempo = rr2(q, v2(350.f, 250.f), v2(1.5f, 52.f), 1.4f);
        float holes = fminf(fminf(fminf(jr - 101.7f, scr), fminf(keys, tempo)), pad);
        U(ext(fmaxf(plate, -holes), z, -3.f, 0.f, .45f), PLATE);
        float wells = fminf(fminf(ext(jr - 101.7f, z, -9.f, 9.f, .1f), ext(keys, z, -9.f, 9.f, .1f)),
                            fminf(ext(tempo, z, -16.f, 9.f, .1f), ext(pad, z, -5.f, 9.f, .1f)));
        U(fmaxf(body, -wells), BODY);
        U(ext(ring2(scr, .2f, .55f), z, -1.6f, .45f, .28f), NICKEL);
        U(ext(scr, z, -4.f, -1.9f, .05f), LCD);
        if (jr < 112.f && z > -10.f) jog_sdf(j, z, left ? look.spin : -look.spin, d, id);
        if (keys < 8.f && z > -10.f) {
          int i = (int)clampf((X - KEY_0) / KEY_W, 0, 5);
          for (int n = max(0, i - 1); n <= min(5, i + 1); n++) U(key_sdf(q, z, n, left), KEYCAP);
        }
        U(rbox(v3(pc.x, pc.y, z), v3(0, 0, -.6f), v3(PAD_S, PAD_S, 3.4f), 1.7f), PAD);
        // The knob that looks through the songs, and two small keys.
        {
          float2 k = q - v2(108.f, 164.f);
          float r = length(k);
          if (r < 20.f) {
            float a = atan2f(k.y, k.x), te = fabsf(fr(a * 48.f / (2 * PI)) - .5f) * 2.f, g = step01(2.6f, 3.4f, z) * step01(12.2f, 11.2f, z);
            U(ext(r - 11.f + .4f * te * g, z, 1.2f, 14.f, 1.f) * .85f, MASTER);
            U(ext(r - 12.8f, z, -.5f, 1.2f, .4f), RUBBER);
          } else
            U(r - 13.f, MASTER);
          float2 b = v2(X - 104.f, fabsf(y - 212.f) - 9.5f);
          U(rbox(v3(b.x, b.y, z), v3(0, 0, 0), v3(6.6f, 4.4f, 2.1f), 1.3f), PAD);
        }
        U(cap_sdf(y - 250.f - look.tempo, X - 350.f, z), CAP);
        float2 s = v2(fabsf(X - 229.f) - 137.9f, fabsf(y - 230.5f) - 134.4f);
        float l = length(s);
        if (l < 5.f) U(fmaxf(ext(l - 2.2f, z, -1.f, .7f, .5f), -ext(l - 1.1f, z, -.4f, 5.f, .05f)), SCREW);
      }
    }
#endif
  }
#ifndef TALL
  // ---- the booth lamp ----
  if (look.lampon) {
    const float3 a = SHADE_A, n = SHADE_N;
    float3 q3 = p - a;
    float h = dot(q3, n), far_ = length(q3 - n * 12.f);
    if (far_ > 40.f) {
      U(far_ - 30.f, SHADE);
    } else {
      float r = length(q3 - n * h);
      // A small bell, open below, with slots for the heat.
      float R = 6.4f + 8.f * sqrtf(sat((h + 2.f) / 28.f));
      float bell = fmaxf(fabsf(r - R) - .55f, fabsf(h - 11.5f) - 15.f) * .8f;
      float cap_ = ext(r - 6.8f, h, -6.f, -2.f, 1.2f);
      U(fminf(bell, cap_), SHADE);
    }
    // The neck: an arc of steel rings from behind the long screen.
    const float3 k[7] = {a - n * 5.f, v3(225.f, 118.f, 166.f), v3(238.f, 98.f, 170.f), v3(250.f, 76.f, 160.f), v3(259.f, 56.f, 136.f), v3(264.f, 40.f, 94.f), v3(265.f, 32.f, -60.f)};
    float s = 1e9f;
    for (int i = 0; i < 6; i++) s = fminf(s, capsule(p, k[i], k[i + 1], 3.1f));
    if (s < 3.f) s += .35f * (.5f + .5f * cosf((p.x * .6f - p.y * .7f + p.z) * 2.2f));
    U(s * .9f, NECK);
  }
#endif
  // ---- cables behind the long screen, over the edge into the dark ----
  {
    float b = rbox(p, v3(-40.f, -60.f, -40.f), v3(290.f, 102.f, 56.f), 0);
    if (b > 8.f) {
      U(b, CABLE);
    } else {
#ifdef TALL
      const float cx[5] = {-236.f, -222.f, -38.f, -26.f, 230.f};
#else
      const float cx[5] = {-236.f, -222.f, -66.f, -50.f, 86.f};
#endif
      const float cr[5] = {3.1f, 3.1f, 4.f, 2.6f, 3.4f}, cw[5] = {-34.f, 20.f, 22.f, -30.f, 46.f};
      for (int i = 0; i < 5; i++) {
        float t = clampf((BAR_C.y - 24.5f - y) / 190.f, 0.f, 1.f), x = cx[i] + cw[i] * t * t * 1.3f + 5.f * sinf(t * 7.f + i), zz = -6.f + 16.f * sinf(fminf(t * 3.2f, 2.f)) - 80.f * t * t + 2.f * i;
        U(fmaxf(length(v2(p.x - x, z - zz)) - cr[i], y - BAR_C.y + 22.5f) * .7f, CABLE);
      }
    }
  }
  if (look.phones) {
    phones_sdf(p, d, id);
    float3 a = v3(238.f, PH_Y + 38.f, 30.f), e = v3(232.f, PH_Y + 58.f, 15.f);
    U(cone(p, a, a + (e - a) * .55f, 3.3f, 2.3f) - .3f, SHELL);
    U(fminf(capsule(p, a, e, 2.f), fminf(capsule(p, e, v3(222.f, 398.f, -6.f), 2.f), capsule(p, v3(222.f, 398.f, -6.f), v3(214.f, 440.f, -80.f), 2.f))), CABLE);
  }
#undef U
  return d;
}
// ---- lamps ----
const int RINGS = 30;
#ifdef TALL
const int WHEELS = 1;
#else
const int WHEELS = 2;
#endif
const int FIRST = 10, LAMPS = FIRST + WHEELS * RINGS, LARGE = 3, SKY = 3;
DI Lamp spot(float3 c, float3 at, float h, float3 le, int group, int kind) {
  float3 n = norm(at - c), u = norm(cross(n, v3(0, 1, .01f)));
  return {c, u, cross(n, u), n, h, h, le, group, kind};
}
DI Lamp lamp(int i) {
  if (look.mask && i > SKY) return {v3(0, 0, -5000), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), .01f, .01f, v3(0), 3, 0};
  switch (i) {
    case 0: return spot(v3(-700, -440, 720), v3(-60, 200, 0), 44, v3(330.f), 0, 1);
    case 1: return spot(v3(690, 130, 330), v3(60, 220, 0), 36, v3(300.f), 1, 1);
    case 2: return spot(SHADE_A + SHADE_N * 7.f, SHADE_A + SHADE_N * 100.f, 5.2f, v3(480.f), 2, 2);
    case 3: return {v3(0, -950, 820), v3(1, 0, 0), v3(0, 0, 1), v3(0, 1, 0), 900, 700, v3(2.4f), 5, 6};
    case 4: return {v3(BAR_C.x, BAR_C.y, BAR_Z - 2.3f), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), DIAL_H.x - 1, DIAL_H.y - 1, v3(1.f), 4, 0};
    case 5:
    case 6:
#ifdef TALL
      if (i == 6) return {v3(0, 0, -5000), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), .01f, .01f, v3(0), 4, 0};
#endif
      return {v3(i == 5 ? -SCR_C.x : SCR_C.x, SCR_C.y, -1.7f), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), SCR_H.x - 1, SCR_H.y - 1, v3(1.f), 4, 0};
    case 7: return {v3(LIST_C.x, LIST_C.y, -1.7f), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), LIST_H.x - 1, LIST_H.y - 1, v3(1.f), 4, 0};
    case 8:
    case 9: {  // what the pads throw on what is round them: a sheet over them that shines down and cannot be seen
      float x = PAD_0.x + .5f * PAD_P, n = .5f * PAD_ROWS;
#ifdef TALL
      if (i == 9) return {v3(0, 0, -5000), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), .01f, .01f, v3(0), 3, 0};
      x = -x;
#endif
      return {v3(i == 8 ? -x : x, PAD_0.y + (n - .5f) * PAD_P, 8.f), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, -1), PAD_P + .5f, n * PAD_P + .5f, v3(1.1f), 3, 4};
    }
  }
  int k = i - FIRST;
  float a = (k % RINGS + .5f) * (2 * PI / RINGS), c = cosf(a), s = sinf(a), sx = WHEELS == 2 && k < RINGS ? -1.f : 1.f, r = 95.9f * JOG_S;
  return {v3(sx * (JOG.x + r * c), JOG.y + r * s, 7.3f * JOG_S), v3(-s * sx, c, 0), v3(sx * c * .8f, s * .8f, .6f), v3(-sx * c * .6f, -s * .6f, .8f), 10.1f * JOG_S, 1.2f * JOG_S, v3(9.f), 3, 0};
}
DI float3 glow(const Lamp& l, float a, float b, float3 dir) {  // a and b from -1 to 1; dir leaves the lamp
  if (l.kind == 1) {
    float r = a * a + b * b;
    return r > 1 ? v3(0) : l.le;
  }
  if (l.kind == 2) {
    float r = a * a + b * b;
    if (r > 1) return v3(0);
    return l.le * powf(fmaxf(dot(dir, l.n), 0), 3.f);
  }
  if (l.kind == 4) {
    float x = fabsf(fr(a + 1.f) - .5f) * 2.f, y = fabsf(fr(b * .5f * PAD_ROWS + .5f * PAD_ROWS) - .5f) * 2.f;
    return l.le * (step01(.95f, .8f, x) * step01(.95f, .8f, y));
  }
  if (l.kind == 6) {  // the wall of the club: soft columns of light, brighter in the middle
    float x = a * 900.f, h = b * .5f + .5f, s = .18f;
    for (int i = -4; i <= 4; i++) {
      float q = (x - i * 205.f - 24.f * sinf(i * 2.3f)) / 46.f;
      s += expf(-q * q) * (.55f + .45f * hash2(i + 9, 4));
    }
    return l.le * (s * step01(0.f, .35f, h) * (1.15f - .6f * h));
  }
  return l.le;
}
/* Glass: the long screen, the two of the players and the one of the mixer. */
DI Pane pane(int i) {
  switch (i) {
    case 0: return {BAR_C, v2(DIAL_H.x - .4f, DIAL_H.y - .4f), BAR_Z - .35f, 2};
    case 1: return {v2(-SCR_C.x, SCR_C.y), v2(SCR_H.x - .4f, SCR_H.y - .4f), -.35f, 1.7f};
    case 2: return {SCR_C, v2(SCR_H.x - .4f, SCR_H.y - .4f), -.35f, 1.7f};
    default: return {LIST_C, v2(LIST_H.x - .4f, LIST_H.y - .4f), -.35f, 1.7f};
  }
}
#ifdef TALL
DI Box bounds() { return {v3(-340, -170, -99), v3(340, 445, 24)}; }
#else
DI Box bounds() { return {v3(-384, -170, -99), v3(430, 445, 184)}; }
#endif
/* The table ends behind the long screen; beyond it, far below, is the floor of the club. */
DI bool ground(float3 o, float3 d, float& t) {
  if (d.z > -1e-5f) return false;
  t = (FLOOR - o.z) / d.z;
  return t > 1e-3f && o.y + d.y * t > 16.f;
}
DI float3 ground_normal() { return v3(0, 0, 1); }
DI int pane_count() { return 4; }
DI bool live(int i) { return i >= LARGE && i != SKY; }

/* Black anodised aluminium, blasted with fine beads: where the edge is rubbed through, the metal shows. */
DI void anodised(Mat& k, float2 q, float edge, float hand, float3& b, int seed) {
  float cloud = fbm(q.x * .03f + seed, q.y * .04f, 4), fine = noise2(q.x * 4.3f, q.y * 4.3f + seed);
  float s1 = scratches(q, 30.f, .05f, .42f, 1 + seed), s2 = scratches(q, 74.f, .09f, .22f, 4 + seed), sc = fmaxf(s1 * .7f, s2);
  float smear = step01(.38f, .95f, fbm(q.x * .045f + 31, q.y * .07f + seed, 5) + .3f * hand);
  float bare = step01(.0f, .16f, edge * .62f + .34f * fbm(q.x * .035f + seed, q.y * .035f, 3) + .16f * fbm(q.x * .7f, q.y * .7f + seed, 3) + .1f * hand - .5f) *
               (.45f + .55f * fbm(q.x * .25f + 5, q.y * .25f, 3));
  float pol = step01(.55f, .9f, hand * (.5f + .7f * fbm(q.x * .2f, q.y * .2f + 7, 4)));
  k.alb = mix3(v3(.020f, .0205f, .0225f), v3(.034f, .034f, .036f), cloud) * (.85f + .3f * fine);
  k.alb = k.alb + v3(.008f, .0075f, .007f) * smear + v3(.03f, .029f, .028f) * pol;
  k.f0 = .055f;
  k.ax = k.ay = .44f + .08f * (fine - .5f) - .07f * smear - .1f * pol;
  float m = fmaxf(bare, .55f * sc);
  k.alb = mix3(k.alb, mix3(v3(.72f, .71f, .69f), v3(.45f, .43f, .4f), noise2(q.x * 1.3f, q.y * 1.3f)), m);
  k.metal = m;
  k.ax = k.ay = mixf(k.ax, .3f, m);
  b.x = (noise2(q.x * 3.1f, q.y * 3.1f) - .5f) * .05f + sc * .12f;
  b.y = (noise2(q.x * 3.1f + 9, q.y * 3.1f) - .5f) * .05f + sc * .2f;
}
/* Fingers that have been here: soft ovals, greasier than the rest. */
DI float fingers(float2 p, float cell, float density, int seed) {
  float s = 0;
  int i0 = (int)floorf(p.x / cell), j0 = (int)floorf(p.y / cell);
  for (int j = j0 - 1; j <= j0 + 1; j++)
    for (int i = i0 - 1; i <= i0 + 1; i++) {
      if (hash2(i + seed * 17, j - seed) > density) continue;
      float2 c = v2((i + hash2(i, j + seed)) * cell, (j + hash2(i + 7, j + seed)) * cell), r = turned(p - c, 3.f * hash2(i + 3, j + seed));
      float e = length(v2(r.x / 5.4f, r.y / 8.f));
      if (e > 1.1f) continue;
      float ridge = .5f + .5f * sinf(length(v2(r.x * 1.2f, r.y - 2.f)) * 11.f + 5.f * noise2(r.x * .5f, r.y * .5f + i)) * step01(.3f, .6f, noise2(p.x * .5f, p.y * .5f + 8));
      s = fmaxf(s, step01(1.05f, .35f, e + .12f * noise2(p.x * .5f, p.y * .5f)) * (.45f + .55f * ridge) * (.4f + .6f * hash2(i, j + 31)));
    }
  return s;
}
DI Mat material(int m, float3 p, float3 n) {
  Mat k;
  k.n = n;
  k.t = v3(1, 0, 0);
  k.metal = 0;
  k.ax = k.ay = .3f;
  k.f0 = .04f;
  k.alb = v3(.5f);
  if (look.mask) {  // for the page: red what lies over the gear, green what shines itself in parts, blue the ring
    bool over = m == SHELL || m == LEATHER || m == STEEL || m == CABLE || m == NECK || m == SHADE;
    bool top = n.z > .5f;
    k.alb = over ? v3(1, 0, 0) : m == KEYCAP || m == PAD ? v3(0, top ? 1.f : .55f, 0) : m == DIFF ? v3(0, 0, 1) : v3(0);
    return k;
  }
  int dummy;
  float edge = 0;
  if (m != TABLE && m != LCD) {
    float e = map(p - n * .9f, dummy);
    edge = sat(1.f + e / .9f);
  }
  const float2 q = v2(p.x, p.y);
  const float X = SIDE(p.x);
  float3 b = v3(0);  // how the surface leans
  const bool front = n.z > .8f;
  float dust = 0;
  switch (m) {
    case PLATE: {
      float2 j = v2(X, p.y) - JOG;
      float jr = length(j), hand = .9f * expf(-sq(fmaxf(jr - 102.f * JOG_S, 0) / 7.f));
      hand = fmaxf(hand, .6f * expf(-sq(fmaxf(length(near_knob(q)) - 11.f, 0) / 5.f)));
      hand = fmaxf(hand, .8f * expf(-sq(fmaxf(fabsf(p.y - KEYS_C.y) - 11.f, 0) / 6.f)) * (X > KEY_0));
#ifndef TALL
      hand = fmaxf(hand, .7f * expf(-sq((X - FADER_X) / 12.f)) * step01(262.f, 290.f, p.y) * step01(335.f, 320.f, p.y));
      hand = fmaxf(hand, .9f * expf(-sq((p.y - CROSS_Y) / 9.f)) * step01(50.f, 34.f, X));
      hand = fmaxf(hand, .8f * step01(352.f, 370.f, p.y));
#endif
      hand *= .35f + .9f * fbm(p.x * .09f + 3, p.y * .11f, 3);
      anodised(k, q, edge, hand, b, 0);
      float ink = front ? tex(0, p.x + PRINT_X, p.y - PRINT_Y) : 0;
      ink *= step01(.16f, .26f, fbm(p.x * .9f + 7, p.y * .9f, 4) - .1f * hand);
      k.alb = mix3(k.alb, v3(.62f, .62f, .6f), ink);
      k.metal *= 1 - ink;
      // Dirt in the corners round everything that stands out.
      dust = .9f;
      break;
    }
    case BAR: {
      anodised(k, q, edge, .25f, b, 40);
      float ink = front ? tex(1, p.x + 300.f, p.y - 40.f) : 0;
      k.alb = mix3(k.alb, v3(.62f, .62f, .6f), ink * step01(.14f, .24f, fbm(p.x * .9f + 7, p.y * .9f, 4)));
      dust = 1.f;
      break;
    }
    case BODY:
      k.alb = v3(.014f);
      k.ax = k.ay = .5f;
      break;
    case DARK:
      k.alb = v3(.02f);
      k.ax = k.ay = .35f;
      break;
    case RIM: {
      // The same round every dip: the page turns it.
      float2 j = v2(X, p.y) - JOG;
      float an = atan2f(j.y, j.x) + look.spin, w = 2 * PI / 20, t = fr(an / w) * w - .5f * w, l = length(j) / JOG_S;
      float2 r = v2(l * cosf(t), l * sinf(t));
      float wear = .7f * step01(.0f, .2f, edge * .6f + .4f * fbm(r.x * .05f, 3.f, 3) + .15f * fbm(r.x * .6f, r.y * .6f, 3) * step01(7.f, 5.f, fabsf(r.y)) - .54f);
      k.alb = mix3(v3(.021f, .021f, .022f), v3(.5f, .49f, .47f), wear);
      k.metal = wear;
      k.f0 = .05f;
      k.ax = k.ay = mixf(.33f, .3f, wear);
      break;
    }
    case SPUN: {
      float2 j = v2(X, p.y) - JOG;
      float l = length(j) / JOG_S;
      if (front) {
        // Turned on a lathe: thousands of rings, so the light lies across it in two fans. The traces on it turn, and are the page's.
        float groove = noise2(l * 7.f, 1.f) * .5f + noise2(l * 19.f, 5.f) * .5f, band = noise2(l * .6f, 9.f);
        float2 o = j * (1.f / fmaxf(length(j), .01f));
        k.t = v3(-o.y, o.x, 0);
        k.ax = .18f;
        k.ay = .46f;
        k.metal = 1;
        k.alb = mix3(v3(.20f, .205f, .215f), v3(.36f, .36f, .37f), groove * .7f + band * .3f);
        b = v3(o.x, o.y, 0) * ((groove - .5f) * .16f);
      } else {
        k.alb = v3(.6f, .59f, .57f);
        k.metal = 1;
        k.ax = k.ay = .2f;
      }
      break;
    }
    case GLASS:
      k.alb = v3(.006f);
      k.ax = k.ay = .05f + .06f * fingers(q, 15.f, .5f, 12);
      k.f0 = .05f;
      dust = .7f;
      break;
    case NICKEL: {
      float w = fbm(p.x * .35f + 5, p.y * .35f, 4);
      k.metal = 1;
      k.alb = mix3(v3(.3f, .297f, .293f), v3(.62f, .6f, .57f), step01(.3f, .9f, edge)) * (.8f + .35f * w);
      k.ax = k.ay = .13f + .1f * step01(.35f, .8f, w);
      break;
    }
    case COLLAR:
      anodised(k, q, edge, .5f * fbm(p.x * .05f, p.y * .05f, 3), b, 70);
      k.ax = k.ay = k.ax * .72f;
      dust = .8f;
      break;
    case DIFF:
      k.alb = v3(.16f);
      k.ax = k.ay = .4f;
      break;
    case KEYCAP: {
      float2 c = v2(fr((X - KEY_0) / KEY_W) - .5f, (p.y - KEYS_C.y) / 20.f);
      float thumb = expf(-sq(c.x / .24f) - sq(c.y / .3f)), sc = scratches(q, 15.f, .05f, .4f, 12), g = fbm(p.x * .13f, p.y * .17f, 4);
      k.alb = v3(.05f, .05f, .053f) * (.8f + .4f * g) + v3(.05f) * step01(.35f, .9f, edge + .2f * g - .15f) + v3(.1f) * sc;
      k.ax = k.ay = .42f - .2f * thumb * (.5f + g) + .05f * noise2(p.x * 3, p.y * 3);
      b.x = (noise2(p.x * 2.4f, p.y * 2.4f) - .5f) * .05f;
      dust = .5f;
      break;
    }
    case PAD:
      k.alb = v3(.085f, .085f, .09f) * (.85f + .25f * fbm(p.x * .2f, p.y * .2f, 3));
      k.ax = k.ay = .48f;
      b.x = (noise2(p.x * 3.f, p.y * 3.f) - .5f) * .07f;
      b.y = (noise2(p.x * 3.f + 9, p.y * 3.f) - .5f) * .07f;
      dust = .7f;
      break;
    case RUBBER: {
      // The knobs that turn have no traces; only their edges are worn.
      k.alb = v3(.021f, .021f, .022f) + v3(.034f, .032f, .03f) * step01(.45f, 1.f, edge);
      k.f0 = .045f;
      k.ax = k.ay = .42f;
      if (look.white) k.alb = v3(.74f, .73f, .7f), k.ax = k.ay = .5f;
      break;
    }
    case MASTER: {
      float2 c = v2(p.x, p.y) - KNOB_C;
      bool big = length(c) < 30.f;
      if (!big) c = v2(X - 108.f, p.y - 164.f);
      float l = length(c);
      k.metal = 1;
      if (front) {
        float ring = noise2(l * 15.f, 3.f);
        float2 o = c * (1.f / fmaxf(l, .01f));
        k.t = v3(-o.y, o.x, 0);
        k.ax = .17f;
        k.ay = .42f;
        k.alb = (big ? v3(.72f, .71f, .69f) : v3(.2f, .2f, .205f)) * (.9f + .14f * ring);
        b = v3(o.x, o.y, 0) * ((ring - .5f) * .1f);
        if (!big) k.alb = mix3(k.alb, v3(.4f, .37f, .33f), .5f * step01(.5f, .8f, fbm(c.x * .2f + 4, c.y * .2f, 3)));
      } else {
        k.alb = (big ? v3(.55f, .54f, .52f) : v3(.1f)) * (.7f + .45f * edge);
        k.ax = k.ay = .2f;
      }
      break;
    }
#ifndef TALL
    case CAP: {
      // Brushed across, polished by the finger, with a white line in the saddle.
      bool cr = p.y > 331.f && X < 60.f;
      float along = cr ? p.x - look.cross : p.y - (X > 300.f ? 250.f + look.tempo : FADER_C + (p.x < 0 ? look.left : look.right)),
            across = cr ? p.y : p.x, row = noise2(across * .2f, along * 11.f);
      k.metal = 1;
      k.alb = v3(.68f, .67f, .655f) * (.86f + .2f * row);
      k.alb = mix3(k.alb, v3(.34f, .31f, .27f), .55f * step01(.5f, .78f, fbm(p.x * .25f, p.y * .25f, 4)) * (1 - edge));
      k.t = cr ? v3(0, 1, 0) : v3(1, 0, 0);
      k.ax = .2f;
      k.ay = .34f;
      if (n.z > .7f && p.z > 6.f) {
        float w = step01(.06f, -.06f, fabsf(along) - .55f);
        k.alb = mix3(k.alb, v3(.02f), w);
        k.metal = 1 - w;
      }
      break;
    }
#endif
    case SCREW:
      k.alb = mix3(v3(.06f), v3(.6f, .58f, .55f), step01(.3f, .7f, edge * .7f + .4f * fbm(p.x * .9f, p.y * .9f, 3)));
      k.metal = 1;
      k.ax = k.ay = .26f;
      break;
    case WINDOW:
      k.alb = v3(.008f);
      k.ax = k.ay = .09f + .1f * noise2(p.x * .5f, p.y * .1f);
      dust = .5f;
      break;
    case LCD:
      k.alb = v3(.002f);
      k.f0 = 0;
      break;
#ifndef TALL
    case TAPE: {
      float2 t = turned(q - TAPE_C, .045f);
      float weave = .5f + .25f * sinf(t.x * 9.f) + .25f * sinf(t.y * 9.f), ink = tex(2, t.x + 40.f, t.y + 12.f);
      float crease = scratches(t, 13.f, .1f, .5f, 44), dirt = fbm(t.x * .2f + 4, t.y * .2f, 4);
      k.alb = mix3(v3(.62f, .6f, .55f), v3(.42f, .39f, .33f), .6f * dirt + .5f * step01(7.f, 9.4f, fabsf(t.y))) * (.9f + .14f * weave);
      k.alb = mix3(k.alb, v3(.3f, .28f, .24f), .6f * crease);
      k.alb = mix3(k.alb, v3(.012f, .012f, .02f), ink * (.86f + .14f * weave));
      k.ax = k.ay = .5f;
      b.x = (fbm(t.x * .25f, t.y * .25f, 3) - .5f) * .22f + .05f * cosf(t.x * 9.f) + crease * .2f;
      b.y = (fbm(t.x * .25f + 7, t.y * .25f, 3) - .5f) * .22f + .05f * cosf(t.y * 9.f);
      break;
    }
#endif
    case SHELL: {
      float g = fbm(p.x * .08f, p.y * .08f, 4), sc = scratches(q, 19.f, .05f, .55f, 77), f = fingers(q, 14.f, .5f, 21);
      k.alb = v3(.019f, .019f, .02f) + v3(.1f) * sc + v3(.06f) * step01(.45f, .7f, edge * .6f + .4f * g);
      k.ax = k.ay = .24f + .12f * g + .12f * f;
      dust = .6f;
      break;
    }
    case LEATHER: {
      float g = noise2(p.x * 1.3f, p.y * 1.3f + p.z), g2 = noise2(p.x * 2.9f, (p.y + p.z) * 2.9f), w = fbm(p.x * .07f, p.y * .07f + p.z * .1f, 3);
      k.alb = mix3(v3(.022f, .021f, .021f), v3(.075f, .068f, .06f), step01(.5f, .8f, w + .15f * edge));
      k.ax = k.ay = .36f + .15f * g;
      b = v3(g - .5f, g2 - .5f, g - g2) * .26f;
      break;
    }
    case STEEL: {
      float g = fbm(p.x * .2f, p.y * .2f + p.z * .2f, 4);
      float3 c = p - v3(PH_X - 70.f, PH_Y, 33.f);
      float l = length(v2(c.x, c.y));
      k.metal = 1;
      k.alb = mix3(v3(.5f, .49f, .48f), v3(.24f, .22f, .2f), .6f * step01(.45f, .75f, g));
      k.ax = k.ay = .24f;
      if (n.z > .8f && l < 25.f) {
        k.alb = v3(.13f, .13f, .135f) * (.85f + .3f * noise2(l * 9.f, 2.f));
        k.t = norm(v3(-c.y, c.x, .001f));
        k.ax = .18f;
        k.ay = .4f;
      }
      break;
    }
    case CABLE:
      k.alb = v3(.014f) + v3(.02f) * noise2(p.x, p.y);
      k.ax = k.ay = .4f;
      break;
    case NECK:
      k.metal = 1;
      k.alb = v3(.3f, .295f, .285f) * (.7f + .5f * edge);
      k.ax = k.ay = .2f;
      break;
    case SHADE: {
      float3 o = p - SHADE_A;
      float h = dot(o, SHADE_N);
      bool in = dot(n, o - SHADE_N * h) < 0;
      float wear = step01(.45f, .55f, edge * .7f + .4f * fbm(p.x * .5f, p.y * .5f + p.z, 4) - .1f);
      k.alb = in ? v3(.2f, .19f, .17f) : mix3(v3(.022f), v3(.6f, .58f, .54f), wear);
      k.metal = in ? 0 : wear;
      k.ax = k.ay = .22f;
      break;
    }
    case TABLE: {
      float g = fbm(p.x * .03f, p.y * .03f, 4), sc = scratches(q, 60.f, .2f, .5f, 30);
      k.alb = v3(.018f, .017f, .017f) * (.7f + .6f * g) + v3(.06f, .05f, .04f) * sc;
      k.ax = k.ay = .4f + .2f * g;
      dust = 1.f;
      break;
    }
  }
  if (dust > 0 && front) {
    float s = step01(.9f, .96f, noise2(p.x * 2.1f + 70, p.y * 2.1f)) * step01(.35f, .7f, fbm(p.x * .06f + 11, p.y * .06f, 3)),
          film_ = step01(.35f, .85f, fbm(p.x * .05f + 90, p.y * .05f + 3, 4)) * .006f;
    k.alb = k.alb * (1.f - .5f * s * dust) + v3(.17f, .165f, .155f) * (.55f * s * dust) + v3(film_ * dust);
    k.metal *= 1 - .5f * s * dust;
  }
  k.n = norm(n + b);
  return k;
}
/* How likely a lamp is asked: the large ones always, those in the gear when they are near. */
DI float chance(int i, float3 p) {
  if (i <= SKY) return i == 2 && !look.lampon ? 0.f : 1.f;
  Lamp l = lamp(i);
  float3 q = p - l.c;
  float a = fmaxf(fabsf(dot(q, l.u)) - l.hu, 0), b = fmaxf(fabsf(dot(q, l.v)) - l.hv, 0), c = dot(q, l.n);
  if (c < -.01f) return 0;
  float d = a * a + b * b + c * c, r = i < 8 ? 24.f : i < FIRST ? 26.f : 15.f;
  if (d > 300.f * 300.f) return 0;
  return clampf(r * r / (d + 1), i < FIRST ? .03f : .006f, 1);
}

// ---- the arguments ----
template <class F>
Look arrange(F f) {
  Look L;
  L.pane = (int)f("pane", 1);
  L.keys = (int)f("keys", 0);
  L.mask = (int)f("mask", 0);
  L.phones = (int)f("phones", 1);
  L.caps = (int)f("caps", 1);
  L.white = (int)f("white", 0);
  L.lampon = (int)f("lamp", 1);
  L.spin = f("spin", 0);
  L.left = f("left", -18);
  L.right = f("right", 27);
  L.cross = f("cross", 0);
  L.tempo = f("tempo", -6);
  return L;
}
/* One of several pictures of a turning wheel: the dips look the same after a twentieth of a turn. */
void turn(Look& L, float part) { L.spin = part * (2 * PI / 20); }
const char* print(const Look&, int i) {
#ifdef TALL
  static const char* names[] = {"plate-tall.bin", "none.bin", "none.bin"};
#else
  static const char* names[] = {"plate.bin", "bar.bin", "tape.bin"};
#endif
  return i > 2 ? nullptr : names[i];
}

#include "light.h"
