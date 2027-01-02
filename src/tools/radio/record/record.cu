// A scene of Radio: a compact stereo of the early sixties on an oak table, seen from above, in the low sun
// of a late afternoon that comes through a blind and the leaves of a plant. x right, y down, z to the eye;
// the top plate is z = 0, the table lies TABLE below it. `tall 1` is the same turntable upright, for a phone:
// the controls lie below it, without the knob and the loudspeaker.
// The groups of lamps: 0 the sun, 1 the same sun with the leaves a little further on, 2 a warm lamp,
// 3 lamps of the scale, of the instrument and of the platter's rim, 4 display, 5 the room's soft light.
#include "shapes.h"

enum {
  PLATE,
  SHELL,
  CHASSIS,
  TEAK,
  ALU,
  CHROME,
  KEY,
  KNOB,
  VINYL,
  LABEL,
  MAT_,
  PLATTER,
  DESK,
  PAINT,
  RUBBER,
  STEEL,
  CONE,
  PUCK,
  TUBE,
  HEAD,
  WEIGHT,
  TURRET,
  AMBER,
  CARD0,
  CARD1,
  CARD2,
  CARD3,
  NONE
};
struct Look {
  int pane, keys, arm, only, dust, tall;
  int disc, gaps, dots, cone, gobo, flat, solo;  // parts that the page draws are left out here, see arrange()
  float part, push, a, sb, sp, rail, turned;
  float ac, as;  // of the angle of the arm
  float3 S;      // towards the sun
};  // keys pressed (bits), the arm is there, nothing but the arm, where in the side it is (0 to 1), ...
__constant__ Look look;
#define GROUND DESK
#define TABLE -95.f
#define OX (look.tall ? -54.f : 0.f) /* where the turntable begins, and the plate */
#define WIDE_ (look.tall ? 376.f : 662.f)
#define HIGH_ (look.tall ? 500.f : 330.f)
#define MID_X (OX + WIDE_ * .5f)
// The record, its platter and the arm.
#define DISC_C v2(166.f + OX, 165.f)
#define DISC_TOP 12.7f
#define ARM_P v2(313.f + OX, 47.f)
#define ARM_L 206.f
#define ARM_Z 24.5f
#define REST_C v2(338.f + OX, 196.f)
#define STROBE_C v2(287.5f + OX, 286.5f)
#define PUCK_C v2(27.f + OX, 303.f)
#define SPEED_C v2(326.f + OX, 302.f)
// The controls.
#define DIAL_C (look.tall ? v2(134.f, 360.f) : v2(504.f, 37.f))
#define DIAL_H (look.tall ? v2(150.f, 26.f) : v2(144.f, 20.f))
#define VFD_C (look.tall ? v2(109.f, 417.f) : v2(436.f, 86.f))
#define VFD_H (look.tall ? v2(125.f, 23.f) : v2(76.f, 14.f))
#define VU_C (look.tall ? v2(263.f, 417.f) : v2(586.f, 86.f))
#define VU_H (look.tall ? v2(21.f, 23.f) : v2(62.f, 14.f))
#define SPK_C v2(look.tall ? 9999.f : 466.f, 197.f)
#define SPK_H v2(106.f, 81.f)
#define SLOT 6.48f /* from one slot to the next */
#define KNOB_C v2(look.tall ? 9999.f : 618.f, 166.f)
#define KNOB_R 29.f
#define KEYS_C (look.tall ? v2(134.f, 469.f) : v2(504.f, 305.f))
#define KEYS_H (look.tall ? v2(150.f, 19.f) : v2(144.f, 11.5f))
#define KEY_W (look.tall ? 50.f : 48.f)
#define KEY_0 (look.tall ? -16.f : 360.f)
#define CARD_H 157.5f

const float GAPS[6] = {146.4f, 128.1f, 111.3f, 93.2f, 76.8f, 61.5f};  // where one song ends and the next begins
DI float gap_at(int i) {
  switch (i) {
    case 0: return 146.4f;
    case 1: return 128.1f;
    case 2: return 111.3f;
    case 3: return 93.2f;
    case 4: return 76.8f;
    default: return 61.5f;
  }
}
/* A flat thing turned about its height: where p is in its own measures. */
DI float2 turned(float2 q, float a) {
  float c = cosf(a), s = sinf(a);
  return v2(c * q.x + s * q.y, -s * q.x + c * q.y);
}
struct Sleeve {
  float2 c;
  float a, z;
};
DI Sleeve sleeve(int i) {  // the last one is the one that plays; the others were kept
  if (look.tall) return {v2(i == 3 ? 121.7f : 9999.f, 665.5f), .006f, TABLE + 12.8f};
  switch (i) {
    case 0: return {v2(203.f, 511.f), .050f, TABLE + 3.1f};
    case 1: return {v2(309.f, 502.f), -.030f, TABLE + 6.3f};
    case 2: return {v2(415.f, 508.f), .034f, TABLE + 9.5f};
    default: return {v2(521.f, 499.5f), -.014f, TABLE + 12.8f};
  }
}
#define U(dist, mat)   \
  {                    \
    float _d = (dist); \
    if (_d < d) {      \
      d = _d;          \
      id = mat;        \
    }                  \
  }
/* The arm in its own measures: x from its axis to the stylus, y towards the middle of the record. */
DI float3 arm_local(float3 p) {
  float2 r = v2(p.x, p.y) - ARM_P;
  return v3(-look.as * r.x + look.ac * r.y, -look.ac * r.x - look.as * r.y, p.z);
}
const float JX = 165.8f, JY = -17.9f;
/* What the arm turns in stands still: a turret with a turned cap. */
DI void turret_sdf(float3 p, float& d, int& id) {
  float2 k = v2(p.x, p.y) - ARM_P;
  float r = length(k);
  U(ext(r - 11.8f, p.z, 9.5f, 32.f, 1.1f), TURRET);
  U(ext(r - 8.2f, p.z, 30.f, 33.4f, .5f), TURRET);
  float2 s = turned(k, .9f);
  U(fmaxf(ext(r - 2.2f, p.z, 31.f, 34.3f, .5f), -ext(rr2(s, v2(0, 0), v2(3.f, .32f), .05f), p.z, 33.6f, 40.f, .03f)), STEEL);
}
DI void arm_sdf(float3 p, float& d, int& id) {
  float3 q = arm_local(p);
  float b = rbox(q, v3(78.f, -5.f, 25.f), v3(143.f, 24.f, 14.5f), 0);
  if (b > 5.f) {
    if (b < d) d = b;
    return;
  }
  const float tc = .99422f, ts = -.10735f;  // the tube leaves the axis a little outwards
  float3 w = v3(tc * q.x + ts * q.y, -ts * q.x + tc * q.y, q.z);
  // The pins the arm tips on.
  U(ext(length(v2(w.x, w.z - ARM_Z)) - 3.f, w.y, -15.6f, 15.6f, .5f), STEEL);
  // Tube, collar and the stub with the weight.
  U(cone(w, v3(0, 0, ARM_Z), v3(166.5f, 0, 22.3f), 3.5f, 2.9f), TUBE);
  U(cone(w, v3(-50.f, 0, ARM_Z), v3(0, 0, ARM_Z), 2.9f, 2.9f) - .1f, TUBE);
  {
    float l = length(v2(w.y, w.z - ARM_Z)), an = atan2f(w.z - ARM_Z, w.y), teeth = fabsf(fr(an * 60.f / (2 * PI)) - .5f);
    float body = ext(l - 12.4f, w.x, -51.f, -26.f, 1.5f);
    body = fmaxf(body, -ext(fabsf(l - 12.6f) - .5f, w.x, -33.4f, -32.6f, .1f));
    U(body, WEIGHT);
    U(ext(l - 11.f + .35f * teeth, w.x, -25.5f, -20.5f, .5f), PAINT);
  }
  {
    float l = length(v2(w.y, w.z - 22.4f)), an = atan2f(w.z - 22.4f, w.y), teeth = fabsf(fr(an * 36.f / (2 * PI)) - .5f);
    U(ext(l - 4.9f + .4f * teeth * step01(154.f, 155.f, w.x) * step01(163.f, 162.f, w.x), w.x, 153.f, 164.f, .6f), ALU);
  }
  // The head: a plate with two slots and two screws, a lift for the finger, the cartridge below.
  const float hc = .91355f, hs = .40674f;
  float2 h0 = v2(q.x - JX, q.y - JY);
  float3 h = v3(hc * h0.x + hs * h0.y, -hs * h0.x + hc * h0.y, q.z);
  float shape = rr2(v2(h.x, h.y), v2(28.f, 0), v2(23.5f, 8.8f), 2.6f);
  shape = fmaxf(shape, (fabsf(h.y) - 8.8f + (10.f - h.x) * .42f) * .92f);
  float holes = rr2(v2(h.x, fabsf(h.y)), v2(33.f, 5.2f), v2(5.6f, 1.15f), 1.15f);
  U(ext(fmaxf(shape, -holes), h.z, 21.f, 23.2f, .45f), HEAD);
  U(ext(rr2(v2(h.x, h.y), v2(4.f, 0), v2(6.f, 3.6f), 1.2f), h.z, 20.4f, 25.f, .8f), HEAD);
  {
    float2 s = v2(h.x - 34.5f, fabsf(h.y) - 5.2f);
    float l = length(s);
    float2 t = turned(s, h.y > 0 ? .5f : 1.3f);
    U(fmaxf(ext(l - 1.9f, h.z, 22.f, 24.5f, .4f), -ext(rr2(t, v2(0, 0), v2(3.f, .28f), .04f), h.z, 23.9f, 30.f, .03f)), STEEL);
  }
  U(rbox(h, v3(36.f, 0, 17.6f), v3(10.5f, 7.3f, 3.9f), .6f), PAINT);
  U(cone(h, v3(44.f, 0, 15.f), v3(44.6f, 0, DISC_TOP + .1f), .9f, .25f), STEEL);
  U(fminf(capsule(h, v3(41.f, -8.f, 22.3f), v3(45.f, -14.f, 23.f), 1.f), capsule(h, v3(45.f, -14.f, 23.f), v3(51.f, -19.f, 25.5f), 1.f)),
    STEEL);
}
DI float key_sdf(float3 p, int i) {
  float cx = KEY_0 + KEY_W * (i + .5f);
  bool down = look.keys >> i & 1;
  float3 q = v3(p.x - cx, p.y - KEYS_C.y, p.z - (down ? -2.6f : 2.4f));
  float a = down ? .0f : look.tall ? .018f : .03f, c = cosf(a), s = sinf(a);
  q = v3(q.x, c * q.y + s * q.z, -s * q.y + c * q.z);
  // A hollow for the finger, as long as the key is wide.
  float dish = q.z > -1.f ? .85f * expf(-sq(q.y / (KEYS_H.y * .626f)) - sq(sq(q.x / 19.f))) : 0.f;
  return (rbox(q, v3(0, 0, -4.f), v3(KEY_W * .5f - .45f, KEYS_H.y - .6f, 4.f), 1.1f) + dish) * .9f;
}
/* Behind the slots: the cone moves with the music. */
DI float cone_sdf(float2 c, float z) {
  float r = length(v2(c.x, c.y)), R = 70.f, rc = 21.f;
  float s;
  if (r > R) {
    s = -9.f;
  } else if (r > R - 9.f) {
    s = -10.f + 2.4f * sinf((R - r) / 9.f * PI) + look.push * (R - r) / 9.f;
  } else if (r > rc) {
    s = -10.f + look.push - 19.f * powf((R - 9.f - r) / (R - 9.f - rc), 1.1f);
  } else {
    s = -29.f + look.push + 9.5f * sqrtf(fmaxf(1.f - sq(r / (rc + 1.5f)), 0.f)) - 2.f;
  }
  return (z - s) * .72f;
}
DI float map(float3 p, int& id) {
  float d = 1e9f;
  id = NONE;
  if (look.flat) return d;
  float2 q = v2(p.x, p.y);
  if (look.only) {
    arm_sdf(p, d, id);
    return d;
  }
  float set = rbox(p, v3(MID_X, HIGH_ * .5f, -28.f), v3(WIDE_ * .5f + 10.f, HIGH_ * .5f + 2.f, 68.f), 0);
  if (set > 6.f) {
    d = set;
  } else {
    float dial = rr2(q, DIAL_C, DIAL_H, 2.f), vfd = rr2(q, VFD_C, VFD_H, 2.f), vu = rr2(q, VU_C, VU_H, 2.f),
          keys = rr2(q, KEYS_C, KEYS_H, 1.6f), plate = rr2(q, v2(MID_X, HIGH_ * .5f), v2(WIDE_ * .5f, HIGH_ * .5f), 2.5f);
    float2 c = q - DISC_C;
    float r = length(c), well = r - 158.4f, field = rr2(q, SPK_C, SPK_H, 1.f);
    if (look.tall) field = 999.f;
    // The slots, as long as the field.
    float2 s = q - SPK_C;
    float row = clampf(roundf(s.y / SLOT), -12.f, 12.f), slots = look.solo == 2 || look.tall ? field : rr2(v2(s.x, s.y - row * SLOT), v2(0, 0), v2(106.f, 1.85f), 1.85f);
    float2 sp = q - SPEED_C;
    float slot = rr2(sp, v2(0, 0), v2(11.f, 3.1f), 3.1f);
    float holes = fminf(fminf(fminf(dial, vfd), fminf(vu, keys)), fminf(fminf(well, slots), slot));
    if (p.z < 3.f) {
      // The plate, 2.4 mm of steel in off-white lacquer, and what lies below it.
      U(ext(fmaxf(plate, -holes), p.z, -2.4f, 0.f, .62f), PLATE);
      float body = rbox(p, v3(MID_X, HIGH_ * .5f, -44.5f), v3(WIDE_ * .5f - .8f, HIGH_ * .5f - 1.f, 42.f), .8f);
      float wells = fminf(fminf(fminf(ext(dial - .2f, p.z, -13.f, 9.f, .2f), ext(vfd - .2f, p.z, -3.8f, 9.f, .1f)),
                                fminf(ext(vu - .2f, p.z, -3.2f, 9.f, .1f), ext(keys - .2f, p.z, -20.f, 9.f, .2f))),
                          fminf(fminf(ext(well - .3f, p.z, -9.f, 9.f, .2f), ext(field - 3.f, p.z, -40.f, 9.f, .2f)),
                                ext(slot, p.z, -7.f, 9.f, .2f)));
      body = fmaxf(body, -wells);
      U(body, p.y > HIGH_ - 2.5f ? SHELL : CHASSIS);
      if (look.cone && field < 6.f) U(cone_sdf(s, p.z), CONE);
      // Feet.
      float2 f = v2(fabsf(p.x - MID_X) - WIDE_ * .5f + 41.f, fabsf(p.y - HIGH_ * .5f) - HIGH_ * .5f + 30.f);
      U(ext(length(f) - 11.f, p.z, TABLE, -84.f, 1.f), RUBBER);
    } else if (p.z < 60.f) {
      float e = fmaxf(plate, -holes);
      U(length(v2(fmaxf(e, 0.f), p.z)), PLATE);
    }
    // Frames round the glass: thin, of aluminium.
    U(ext(fabsf(fminf(fminf(dial, vfd), vu) - .1f) - .55f, p.z, -1.5f, .55f, .28f), ALU);
    // Cheeks of teak.
    U(rbox(v3(fabsf(p.x - MID_X) - WIDE_ * .5f - 5.1f, p.y, p.z), v3(0, HIGH_ * .5f, -40.5f), v3(4.6f, HIGH_ * .5f + .8f, 42.f), 1.9f),
      TEAK);
    // Four screws.
    {
      float2 k = v2(fabsf(p.x - MID_X) - WIDE_ * .5f + 7.f, fabsf(p.y - HIGH_ * .5f) - HIGH_ * .5f + 7.f);
      float l = length(k);
      float2 t = turned(k, .4f + (p.x > MID_X ? 1.1f : 0.f) + (p.y > 100.f ? .6f : 0.f));
      float head = l > 4.f ? length(v2(l - 2.3f, p.z)) : fmaxf(ext(l - 2.3f, p.z, -1.f, .55f, .45f), -ext(rr2(t, v2(0, 0), v2(3.f, .3f), .05f), p.z, -.05f, 5.f, .03f));
      U(head, STEEL);
    }
    // The platter with the dots on its slanting rim, the mat, the record.
    {
      float pl = fmaxf(ext(r - 156.f, p.z, -6.f, 9.f, .35f), (r - 151.4f + p.z - 9.f) * .7071f);
      U(pl, PLATTER);
      U(ext(r - 150.9f, p.z, 8.9f, 10.7f, .4f), MAT_);
      if (look.disc) {
      float top = DISC_TOP + (r > 146.8f ? .28f * step01(146.8f, 147.6f, r) : 0.f) + (r < 50.f ? .16f * step01(50.1f, 49.5f, r) : 0.f);
      if (r < 50.f) top -= .22f * expf(-sq((r - 36.5f) / .55f)) + .1f * expf(-sq((r - 15.f) / .5f));
      float disc = ext(r - 150.3f, p.z, 10.9f, top, .55f);
      disc = fmaxf(disc, 3.62f - r);
      U(disc * .92f, r < 50.f ? LABEL : VINYL);
      }
      float pin = ext(r - 3.5f, p.z, 9.f, 19.5f, .1f);
      if (r < 8.f) pin = fmaxf(pin, length(v3(c.x, c.y, p.z - 15.f)) - 5.f);
      U(pin, CHROME);
    }
    // The small lamp that lights the dots.
    {
      float2 k = q - STROBE_C;
      float2 t = turned(k, .7854f);
      float house = ext(length(k) - 6.6f, p.z, 0, 12.5f, 1.3f);
      house = fmaxf(house, -rbox(v3(t.x, t.y, p.z), v3(-6.5f, 0, 7.2f), v3(3.2f, 3.6f, 2.9f), .4f));
      U(house, ALU);
      U(ext(length(k) - 8.f, p.z, 0, .9f, .4f), ALU);
    }
    // The speed, a button in a slot; the piece in the corner is for singles.
    U(ext(length(v2(sp.x + 6.8f, sp.y)) - 2.6f, p.z, -5.f, 3.4f, .8f), ALU);
    {
      float l = length(q - PUCK_C);
      float top = 6.2f - 3.2f * step01(8.f, 17.5f, l) * 1.f;
      float puck = ext(l - 19.f, p.z, 0.2f, top, .5f) * .85f;
      puck = fmaxf(puck, 3.65f - l);
      puck = fmaxf(puck, -ext(fabsf(l - 7.4f) - .35f, p.z, 5.6f, 9.f, .05f));
      U(puck, PUCK);
      U(ext(l - 20.2f, p.z, -.5f, .25f, .1f), CHASSIS);
    }
    // What the arm stands on, and where it rests.
    {
      float2 a = q - ARM_P;
      float l = length(a);
      U(ext(l - 21.f, p.z, 0, 3.2f, .7f), TURRET);
      U(ext(l - 15.f, p.z, 3.f, 9.f, .8f), PAINT);
      float2 t = turned(q - REST_C, -.17f);
      U(ext(length(t) - 2.5f, p.z, 0, 19.f, .3f), STEEL);
      U(ext(length(t) - 4.6f, p.z, 0, 1.2f, .4f), STEEL);
      float fork = rbox(v3(t.x, t.y, p.z), v3(0, 0, 22.f), v3(5.6f, 3.2f, 4.6f), 1.1f);
      fork = fmaxf(fork, -fminf(length(v2(t.x, p.z - 23.5f)) - 3.5f, rbox(v3(t.x, t.y, p.z), v3(0, 0, 29.f), v3(2.9f, 9.f, 5.5f), .1f)));
      U(fork, PAINT);
    }
    turret_sdf(p, d, id);
    // The knob: a skirt, a low body with fine teeth, a turned face.
    {
      float2 k = q - KNOB_C;
      float kr = length(k);
      if (kr > KNOB_R + 5.f || p.z > 24.f) {
        U(length(v3(fmaxf(kr - KNOB_R - 1.f, 0.f), 0, fmaxf(p.z - 15.f, 0.f))), KNOB);
      } else {
        float an = atan2f(k.y, k.x), teeth = fabsf(fr(an * 132.f / (2 * PI)) - .5f) * 2.f, grip = step01(2.4f, 3.2f, p.z) * step01(11.6f, 10.8f, p.z);
        float body = ext(kr - KNOB_R + .4f * teeth * grip, p.z, 1.4f, 13.6f, .9f);
        body = fmaxf(body, -(length(v3(k.x, k.y, p.z - 333.1f)) - 320.6f));
        U(body * .88f, KNOB);
        U(ext(kr - KNOB_R + 2.5f, p.z, 0.f, 1.6f, .1f), CHASSIS);
      }
    }
    if (keys > 7.f) {
      U(length(v2(keys, fmaxf(p.z - 3.f, 0.f))), KEY);
    } else {
      int i = (int)clampf((p.x - KEY_0) / KEY_W, 0, 5);
      for (int j = max(0, i - 1); j <= min(5, i + 1); j++) {
        float e = key_sdf(p, j);
        U(e, KEY);
      }
    }
    if (look.arm) arm_sdf(p, d, id);
  }
  // The sleeves on the table.
  if (p.z > TABLE + 24.f) {
    float e = p.z - TABLE - 15.f;
    if (e < d && p.y > HIGH_ - e) d = fmaxf(e, HIGH_ - p.y);
  } else {
    for (int i = 0; i < 4; i++) {
      Sleeve v = sleeve(i);
      float2 t = turned(q - v.c, v.a);
      float thick = 2.9f - 1.3f * step01(CARD_H - 16.f, CARD_H, fabsf(t.x)) * .6f;
      float e = rbox(v3(t.x, t.y, p.z), v3(0, 0, v.z - 1.5f), v3(CARD_H, CARD_H, thick * .5f), .55f);
      U(e, CARD0 + i);
    }
  }
  return d;
}
/* One part alone, in the light of the whole: 1 the arm, cut out where the turret stands before it, 2 the cone. */
#define SOLO
DI float solo(float3 p, int& id) {
  float d = 1e9f;
  id = NONE;
  if (look.solo == 1) {
    arm_sdf(p, d, id);
    float e = 1e9f;
    int other;
    turret_sdf(p, e, other);
    U(e, TURRET);
  } else {
    d = cone_sdf(v2(p.x, p.y) - SPK_C, p.z);
    id = CONE;
  }
  return d;
}
DI bool own(int m) { return look.solo == 1 ? m != TURRET : m == CONE; }
// ---- lamps ----
const int LAMPS = 9, LARGE = 3, SKY = 99;  // the first ones light everything
const float FAR_ = 20000.f, SUN = 52.f;     // how far the sun is, and half its size
DI Lamp lamp(int i) {
  Lamp l;
  l.kind = 0;
  switch (i) {
    case 0:
    case 1: {
      float3 S = look.S, u = norm(cross(S, v3(0, 0, 1)));
      l = {v3(331 + OX, 190, 0) + S * FAR_, u, cross(S, u), v3(0) - S, SUN, SUN, v3(3.2f * FAR_ * FAR_ / (4 * SUN * SUN)), i, 1 + i};
      break;
    }
    case 2: {
      float3 c = v3((look.tall ? -152 : -105) + OX, 395, 400), n = norm(v3(215 + OX, 215, 0) - c);
      float3 u = norm(cross(n, v3(0, 0, 1)));
      l = {c, u, cross(n, u), n, 46, 46, v3(78.f), 2, 3};
      break;
    }
    case 3:
      l = {v3(DIAL_C.x, DIAL_C.y, -12.6f), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), DIAL_H.x - 1, DIAL_H.y - .9f, v3(1.f), 3, 4};
      break;
    case 4:
      l = {v3(VFD_C.x, VFD_C.y, -3.4f), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), VFD_H.x - .6f, VFD_H.y - .6f, v3(1.f), 4, 0};
      break;
    case 5:
      l = {v3(VU_C.x, VU_C.y, -.7f), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, -1), VU_H.x - .5f, VU_H.y - .5f, v3(2.6f), 3, 7};
      break;
    case 6: {
      float3 n = v3(-.7071f, -.7071f, 0);
      l = {v3(STROBE_C.x - 2.4f, STROBE_C.y - 2.4f, 7.2f), v3(.7071f, -.7071f, 0), v3(0, 0, 1), n, 2.6f, 1.9f, v3(150.f, 42.f, 7.f), 3, 0};
      break;
    }
    case 7:
      l = {v3(look.tall ? -760.f : -560.f, -120, 520), norm(v3(-.35f, .94f, 0)), v3(0, 0, 0), norm(v3(.75f, .28f, -.6f)), 300, 220, v3(5.f), 5, 5};
      l.u = norm(cross(l.n, v3(0, 0, 1)));
      l.v = cross(l.n, l.u);
      break;
    default:
      l = {v3(420, 260, 1700), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, -1), 1100, 900, v3(.5f), 5, 6};
      break;  // the ceiling
  }
  return l;
}
/* The shadow of a feather of a palm: 1 where it is. Along x from its foot, in mm on the plate. */
DI float feather(float2 p, float2 foot, float ang, float len, float bend, float wide, int seed) {
  float2 q = turned(p - foot, ang);
  float t = q.x / len;
  if (t < -.02f || t > 1.25f) return 0;
  q.y -= bend * t * t;
  float tilt = atanf(2 * bend * t / len);
  (void)tilt;
  if (t < 1 && fabsf(q.y) < 1.1f + 1.6f * (1 - t)) return 1;
  float ay = fabsf(q.y), side = q.y > 0 ? 1.f : -1.f;
  const float fx = .62f, fy = .785f, pitch = len * .062f;  // how far forward the leaflets point
  for (int k = -1; k <= 1; k++) {
    float s = ay / fy, xb = q.x - s * fx;
    int i = (int)floorf(xb / pitch) + k;
    float h = hash2(i * 3 + seed, side > 0 ? 7 : 8), at = (i + .5f + .3f * (h - .5f) + (side > 0 ? .5f : 0.f)) * pitch, u = at / len;
    if (u < .1f || u > 1.f) continue;
    float l = wide * powf(sinf(PI * (.16f + .8f * u)), .75f) * (.86f + .28f * hash2(i + 9 * seed, 21));
    float v = s / l;
    if (v > 1) continue;
    float off = (xb - at) * fy + (hash2(i, seed + 40) - .5f) * 16.f * v * v + 5.f * v * v;
    if (fabsf(off) < pitch * .31f * powf(sinf(PI * powf(v, .62f) * .97f + .05f), .8f)) return 1;
  }
  return 0;
}
/* Between the slats: there a thin black cloth is stretched, which keeps the sun off the cone. */
DI bool slat_gap(float2 q) {
  float2 s = q - SPK_C;
  float row = clampf(roundf(s.y / SLOT), -12.f, 12.f);
  return rr2(v2(s.x, s.y - row * SLOT), v2(0, 0), v2(SPK_H.x, 1.85f), 1.85f) < .03f;
}
/* Where something is printed or written the shadows are only hinted at: 1 there, going over into 0 beside it. */
DI float printed(float3 at, float3 dir) {
  auto down = [&](float z) {
    float3 x = at + dir * ((z - at.z) / dir.z);
    return v2(x.x, x.y);
  };
  Sleeve v = sleeve(3);
  float2 low = down(v.z), t = turned(low - v.c, v.a), top = down(2.f);
  float m = .8f * step01(14.f, -6.f, rr2(t, v2(0, 0), v2(CARD_H, CARD_H), 1.f));
  m = fmaxf(m, .78f * step01(16.f, 0.f, rr2(top, KEYS_C, KEYS_H, 1.f)));
  if (look.tall) return m;
  m = fmaxf(m, .6f * step01(14.f, 0.f, rr2(top, v2(630.f, 276.5f), v2(19.f, 4.f), 1.f)));
  for (int i = 0; i < 3; i++) {  // the names of the kept ones
    Sleeve k = sleeve(i);
    t = turned(low - k.c, k.a);
    m = fmaxf(m, .66f * step01(11.f, -3.f, rr2(t, v2(-106.f, -CARD_H + 11.f), v2(51.f, 9.f), 1.f)));
  }
  return m;
}
/* What of the sun comes through: `dir` is the way of the light, `at` a point of the sun. */
DI float through(float3 at, float3 dir, float sway) {
  if (!look.gobo) return 1;
  if (look.solo == 2) return 0;
  float3 S = look.S, o = v3(331, 190, 0);
  auto land = [&](float far_) {  // where the light that passes here would fall on the plate
    float3 x = at + dir * ((far_ - dot(at - o, S)) / dot(dir, S));
    return v2(x.x - S.x * (x.z / S.z) - OX, x.y - S.y * (x.z / S.z));
  };
  // The blind, let down half: slats, the cords that carry them, and its rail. Below it the window is open.
  float2 y = land(600.f);
  float cb = cosf(look.sb), sb = sinf(look.sb);
  float a = cb * (y.x - 331.f) + sb * (y.y - 190.f), b = -sb * (y.x - 331.f) + cb * (y.y - 190.f), lit = 1;
  float down = a - look.rail;
  if (down < 0) {
    float n = -down / look.sp, i = floorf(n), t = n - i + .03f * (b / 200.f) * (hash2((int)i, 4) - .5f);
    lit = t > .31f + .05f * (hash2((int)i, 9) - .5f) || (i == 0 && t < .1f) ? 1.f : .03f;
    if (i == 0 && t < .36f) lit = .0f;
    if (fminf(fabsf(b + 128.f), fabsf(b - 196.f)) < 1.3f) lit *= .3f;
  }
  float clear_ = look.flat ? 0.f : printed(at, dir);
  lit = fmaxf(lit, clear_);
  if (a < (look.tall ? -640.f : -380.f) || a > 330.f || b < -300.f || b > 560.f) lit = .0f;
  if (lit <= 0) return 0;
  if (!look.flat) {  // where the slats are narrowest, and below the glass of the instrument, which has its own light
    float3 x = at + dir * ((-.62f - at.z) / dir.z);
    if (slat_gap(v2(x.x, x.y)) || rr2(v2(x.x, x.y), VU_C, VU_H, 1.6f) < 0) return 0;
  }
  // The leaves of a palm on the sill.
  float leaf = mixf(.08f, 1.f, clear_);
  y = land(950.f);
  float s = sway;
  if (feather(y, v2(800.f, 70.f) + v2(3.f, 2.f) * s, 3.02f - .014f * s, 440.f, -62.f - 8.f * s, 138.f, 3) > 0) lit *= leaf;
  else if (feather(y, v2(790.f, 440.f) + v2(-2.f, 3.f) * s, 3.58f + .012f * s, 360.f, 46.f + 7.f * s, 110.f, 11) > 0) lit *= leaf;
  else {
    y = land(1900.f);
    if (feather(y, v2(330.f, -190.f) + v2(2.f, -3.f) * s, 2.0f - .014f * s, 400.f, -60.f - 8.f * s, 130.f, 23) > 0) lit *= mixf(.15f, 1.f, clear_);
  }
  return lit;
}
DI float3 glow(const Lamp& l, float a, float b, float3 dir) {  // a and b from -1 to 1; dir leaves the lamp
  if (l.kind == 1 || l.kind == 2) return l.le * through(l.c + l.u * (a * l.hu) + l.v * (b * l.hv), dir, l.kind - 1.f);
  if (l.kind == 3) {
    float r = a * a + b * b;
    if (r > 1) return v3(0);
    float c = fmaxf(dot(dir, l.n), 0);
    return l.le * (powf(c, 11.f) * (1.2f - .5f * r));
  }
  if (l.kind == 4) {
    float x = a * l.hu, s = 0;
    for (int i = -2; i <= 2; i++) {
      float q = (x - i * 56.f) / 32.f;
      s += expf(-q * q);
    }
    return l.le * (.55f + .75f * s) * (.75f + .35f * b);
  }
  if (l.kind == 5) {  // a window with four panes
    float x = fr((a * .5f + .5f) * 2.f), y = fr((b * .5f + .5f) * 2.f);
    return l.le * (step01(0.f, .04f, x) * step01(1.f, .96f, x) * step01(0.f, .05f, y) * step01(1.f, .95f, y) * (1.1f - .3f * b));
  }
  if (l.kind == 7) {  // two small bulbs above the face
    float x = fabsf(a) - .435f;
    return l.le * (.42f + .75f * expf(-sq(x / .387f))) * (.72f - .34f * b);
  }
  if (l.kind == 6) return l.le * (.35f + .65f * step01(1.f, -.4f, a) + .25f * step01(.5f, -1.f, b));
  return l.le;
}
/* Glass: the scale, the display, the instrument. */
DI Pane pane(int i) {
  switch (i) {
    case 0: return {DIAL_C, v2(DIAL_H.x - .5f, DIAL_H.y - .5f), -.4f, 1.6f};
    case 1: return {VFD_C, v2(VFD_H.x - .4f, VFD_H.y - .4f), -.5f, 1.6f};
    default: return {VU_C, v2(VU_H.x - .4f, VU_H.y - .4f), -.4f, 1.6f};
  }
}
DI int pane_count() { return 3; }
/* All that map() knows lies in here. */
DI Box bounds() { return {v3(OX - 12.f, look.only ? -40.f : -12.f, TABLE - 1.f), v3(700, look.tall ? 830.f : 690.f, 40.5f)}; }
DI bool ground(float3 o, float3 d, float& t) {
  if (look.only || d.z > -1e-5f) return false;
  t = ((look.flat ? 0.f : TABLE) - o.z) / d.z;
  return t > 1e-3f;
}
DI float3 ground_normal() { return v3(0, 0, 1); }
/* Lamps that are seen themselves are drawn by the page: the picture leaves them dark. */
DI bool live(int i) { return i >= LARGE && i < 6; }

/* Vinyl: the grooves throw the light across themselves, the flat land between them mirrors a little. */
DI void vinyl(float3 p, Mat& k, float3& b) {
  float2 c = v2(p.x, p.y) - DISC_C;
  float r = length(c);
  float2 rad = v2(c.x / r, c.y / r);
  float turn = look.turned;
  float2 own = turned(c, turn);
  k.t = v3(-rad.y, rad.x, 0);
  k.alb = v3(.0075f, .0072f, .0075f);
  k.f0 = .052f;
  float near_ = 1e9f;
  for (int i = 0; i < 6 && look.gaps; i++) near_ = fminf(near_, fabsf(r - gap_at(i)));
  bool smooth = r > 146.4f || r < 61.5f || near_ < .62f;
  // How loud it is there: wide grooves throw more light.
  float loud = .62f * noise2(r * .41f, 11.f) + .38f * noise2(r * 1.3f, 5.f), fine = noise2(r * 3.1f, 3.f), finest = noise2(r * 7.3f, 9.f);
  float chance_ = hash2((int)floorf(p.x * 701.f), (int)floorf(p.y * 701.f));
  if (smooth) {
    k.ax = k.ay = .17f;
    // One groove leads in, over the gaps, and out.
    float way = r > 146.4f ? fabsf(fr(r / 1.25f + atan2f(own.y, own.x) / (2 * PI)) - .5f) * 1.25f
                           : r < 60.f ? fabsf(fr((r - 50.f) / 4.2f + atan2f(own.y, own.x) / (2 * PI)) - .5f) * 4.2f : 9.f;
    if (way < .16f) k.ay = .7f, k.ax = .25f;
  } else if (chance_ < .2f) {
    k.ax = k.ay = .2f;
  } else {
    k.ax = .17f + .17f * loud + .05f * finest;
    k.ay = .7f + .2f * fine;
    k.f0 = .085f + .14f * loud + .08f * (fine - .5f) + .05f * (finest - .5f);
  }
  if (look.dust) {
    // Dust and hairs turn with the record.
    float speck = step01(.9f, .95f, noise2(own.x * 2.1f, own.y * 2.1f)) * hash2((int)floorf(own.x * 2.1f) + 5, (int)floorf(own.y * 2.1f)),
          cloud = step01(.5f, .8f, fbm(own.x * .03f + 7, own.y * .03f, 4)), sc = scratches(own, 46.f, .07f, .42f, 8),
          hair = scratches(own, 64.f, .09f, .06f, 29);
    k.alb = mix3(k.alb, v3(.33f, .31f, .28f), sat(.5f * speck + .018f * cloud + .55f * hair));
    k.alb = mix3(k.alb, v3(.06f), .4f * sc);
    b.x += sc * .2f;
    b.y -= sc * .15f;
  }
}
DI Mat material(int m, float3 p, float3 n) {
  Mat k;
  k.n = n;
  k.t = v3(1, 0, 0);
  k.metal = 0;
  k.ax = k.ay = .3f;
  k.f0 = .04f;
  k.alb = v3(.5f);
  int dummy;
  if (look.flat) {  // white paper where the plate lies
    k.alb = v3(.8f);
    k.f0 = 0;
    k.ax = k.ay = 1;
    return k;
  }
  float edge = 0;
  if (m != DESK && m != VINYL && m != LABEL) {
    float e = map(p - n * .9f, dummy);
    edge = sat(1.f + e / .9f);
  }
  float2 q = v2(p.x, p.y);
  float3 b = v3(0);  // b: how the surface leans
  bool up = n.z > .8f;
  switch (m) {
    case PLATE:
    case SHELL: {
      // Lacquer that was white once.
      float cloud = fbm(p.x * .012f + 3, p.y * .012f, 4), old = fbm(p.x * .05f, p.y * .05f + 9, 4);
      float rim = expf(-fminf(WIDE_ * .5f - fabsf(p.x - MID_X), fminf(p.y, HIGH_ - p.y)) / 7.f);
      float kd = length(q - KNOB_C) - KNOB_R, ks = rr2(q, KEYS_C, KEYS_H, 1.f), rs = length(q - REST_C) - 6.f;
      float hand = .9f * expf(-sq(fmaxf(kd, 0.f) / 8.f)) + .9f * expf(-sq(fmaxf(ks, 0.f) / 6.f)) + .6f * expf(-sq(fmaxf(rs, 0.f) / 9.f)) +
                   .5f * expf(-sq(fmaxf(length(q - SPEED_C) - 10.f, 0.f) / 6.f));
      hand *= .35f + .95f * fbm(p.x * .09f + 3, p.y * .11f, 3);
      float holes = fminf(fminf(fminf(rr2(q, DIAL_C, DIAL_H, 2.f), rr2(q, VFD_C, VFD_H, 2.f)), fminf(rr2(q, VU_C, VU_H, 2.f), ks)),
                          fminf(length(q - DISC_C) - 158.4f, fminf(kd, fminf(length(q - ARM_P) - 21.f, length(q - PUCK_C) - 20.2f))));
      float grime = expf(-fmaxf(holes - .7f, 0) / 1.5f) * step01(.3f, .75f, fbm(p.x * .14f + 20, p.y * .14f, 4));
      float warm = sat(.3f + .8f * step01(.38f, .72f, cloud) + .35f * rim);
      k.alb = mix3(v3(.80f, .785f, .74f), v3(.76f, .71f, .605f), .8f * warm) * (.965f + .07f * old);
      k.alb = mix3(k.alb, v3(.36f, .29f, .2f), sat(.2f * hand + .5f * grime));
      float s1 = scratches(q, 52.f, .05f, .5f, 1), s2 = scratches(q, 140.f, .1f, .34f, 4), sc = fmaxf(.5f * s1, s2);
      k.alb = mix3(k.alb, v3(.5f, .46f, .4f), .6f * sc);
      // Where it was knocked, the grey ground and the steel come through.
      float spots = fbm(p.x * .27f, p.y * .27f + p.z * .5f, 5) * .62f + .34f * edge + .12f * rim + .13f * step01(.55f, .8f, cloud),
            chip = step01(.58f, .62f, spots), bare = step01(.635f, .69f, spots);
      k.alb = mix3(k.alb, v3(.2f, .19f, .18f), chip);
      k.ax = k.ay = .3f + .1f * old + .07f * hand + .14f * chip;
      if (bare > 0) {
        k.alb = mix3(k.alb, v3(.4f, .33f, .26f), bare);
        k.metal = bare * .8f;
      }
      if (up && m == PLATE) {
        float ink = tex(0, p.x - OX, p.y) * (1.f - .8f * sc) * step01(.06f, .2f, fbm(p.x * .9f + 7, p.y * .9f, 4) - .03f * hand);
        k.alb = mix3(k.alb, v3(.022f, .021f, .021f), sat(1.25f * ink));
        k.f0 = .04f * (1.f - .6f * ink);
      }
      float h0 = fbm(p.x * .09f, p.y * .09f, 3), hx = fbm((p.x + .6f) * .09f, p.y * .09f, 3), hy = fbm(p.x * .09f, (p.y + .6f) * .09f, 3);
      b.x = (h0 - hx) * .35f + sc * .12f;
      b.y = (h0 - hy) * .35f - sc * .1f;
      // Settled dust.
      float du = step01(.86f, .93f, noise2(p.x * 1.7f, p.y * 1.7f)) * hash2((int)(p.x * 1.7f), (int)(p.y * 1.7f) + 3);
      if (up) k.alb = mix3(k.alb, v3(.42f, .38f, .33f), .3f * du);
      break;
    }
    case CHASSIS: {
      k.alb = v3(.014f, .014f, .015f);
      k.ax = k.ay = .5f;
      float du = step01(.35f, .8f, fbm(p.x * .2f, p.y * .2f, 4));
      if (up) k.alb = mix3(k.alb, v3(.15f, .14f, .125f), .3f * du);
      break;
    }
    case TEAK: {
      float pore;
      k.alb = wood(p.y * 1.3f + (p.x > MID_X ? 400.f : 0.f), (p.x * 1.3f - p.z) * 1.35f + 50.f, v3(.12f, .052f, .022f), v3(.42f, .215f, .1f), pore);
      k.alb = mix3(k.alb, v3(.55f, .34f, .19f), .45f * step01(.3f, .85f, edge + .25f * fbm(p.y * .2f, p.z * .2f, 3) - .1f));
      float sc = scratches(v2(p.z + p.x, p.y), 30.f, .09f, .4f, 7);
      k.alb = mix3(k.alb, v3(.55f, .36f, .22f), .5f * sc);
      k.ax = k.ay = .4f + .2f * pore;
      break;
    }
    case ALU:
    case STEEL: {
      float w = fbm(p.x * .5f + p.z * .3f, p.y * .5f, 4);
      k.alb = mix3(v3(.74f, .73f, .71f), v3(.4f, .35f, .29f), .65f * step01(.52f, .78f, w));
      k.metal = 1;
      k.ax = k.ay = m == STEEL ? .24f : .34f + .1f * w;
      b.x = (noise2(p.x * 9.f, p.y * .5f) - .5f) * .03f;
      break;
    }
    case CHROME: {
      float w = fbm(p.x * .35f + p.z * .2f, p.y * .35f, 4);
      k.alb = mix3(v3(.72f, .715f, .71f), v3(.4f, .35f, .29f), .6f * step01(.6f, .78f, w));
      k.metal = 1;
      k.ax = k.ay = .08f + .25f * step01(.52f, .78f, w);
      break;
    }
    case TUBE: {
      // Drawn tube: fine lines along it.
      float3 a = arm_local(p);
      float w = fbm(a.x * .12f, a.y * .9f + p.z * .9f, 4), line = noise2(a.x * .06f, a.y * 11.f + p.z * 11.f), sc = scratches(v2(a.x, a.y * 3.f + p.z * 3.f), 24.f, .08f, .4f, 31);
      k.alb = mix3(v3(.77f, .76f, .74f), v3(.47f, .41f, .34f), .6f * step01(.55f, .8f, w)) * (.94f + .08f * line);
      k.metal = 1;
      k.t = v3(-look.as, look.ac, 0);
      k.ax = .16f + .12f * w;
      k.ay = .25f;
      b = v3(-look.ac, -look.as, 0) * ((line - .5f) * .1f + sc * .15f);
      break;
    }
    case HEAD: {
      float3 a = arm_local(p);
      float2 o = turned(v2(a.x - JX, a.y - JY), .4189f);
      float line = noise2(o.x * .1f, o.y * 15.f), w = fbm(o.x * .2f, o.y * .2f, 4), sc = scratches(o, 12.f, .05f, .5f, 33);
      k.alb = mix3(v3(.76f, .75f, .73f), v3(.45f, .4f, .33f), .6f * step01(.5f, .78f, w)) * (.93f + .1f * line);
      k.alb = mix3(k.alb, v3(.9f), .5f * sat(edge + sc));
      k.metal = 1;
      k.ax = .36f;
      k.ay = .5f;
      b.x = (line - .5f) * .07f + sc * .2f;
      break;
    }
    case WEIGHT:
    case TURRET: {
      float3 a = m == WEIGHT ? arm_local(p) : v3(p.x - ARM_P.x, p.y - ARM_P.y, p.z);
      float w = fbm(a.x * .25f, a.y * .25f + p.z * .2f, 4);
      k.alb = mix3(v3(.72f, .71f, .69f), v3(.4f, .35f, .29f), .6f * step01(.5f, .8f, w));
      k.metal = 1;
      if (m == TURRET) {
        float r = length(v2(a.x, a.y));
        k.t = norm(v3(-a.y, a.x, 0));
        k.ax = up ? .2f : .3f;
        k.ay = up ? .46f : .3f;
        b = norm(v3(a.x, a.y, 0)) * ((noise2(r * 15.f, 1.f) - .5f) * .1f);
        if (!up) b = v3(0);
      } else {
        float ring = noise2(a.x * 12.f, 4.f);
        k.t = v3(-look.ac, -look.as, 0);
        k.ax = .2f;
        k.ay = .42f;
        b = v3(-look.as, look.ac, 0) * ((ring - .5f) * .12f);
      }
      k.alb = mix3(k.alb, v3(.88f), .4f * edge);
      break;
    }
    case PAINT: {
      float chip = step01(.46f, .54f, edge * .8f + .42f * fbm(p.x * .55f, p.y * .55f + p.z, 4) - .1f);
      k.alb = mix3(v3(.019f, .019f, .021f), v3(.5f, .46f, .4f), chip);
      k.metal = chip;
      k.ax = k.ay = .36f;
      break;
    }
    case KEY: {
      int i = (int)floorf((p.x - KEY_0) / KEY_W);
      float u = (p.x - KEY_0) / KEY_W - i, gr = fbm(p.x * .1f + 31 * i, p.y * .16f, 4), sc = scratches(q, 19.f, .05f, .5f, 12);
      float thumb = expf(-sq((u - .5f) / .25f) - sq((p.y - KEYS_C.y) / (KEYS_H.y * .61f))), side = step01(.1f, .9f, edge);
      // Warm grey bakelite, polished where it is pressed.
      k.alb = mix3(v3(.63f, .605f, .55f), v3(.55f, .505f, .42f), .8f * step01(.4f, .75f, gr));
      k.alb = mix3(k.alb, v3(.3f, .25f, .19f), .35f * step01(.5f, .8f, fbm(p.x * .3f, p.y * .3f + 50, 4)) * (1 - side) * (1 - thumb));
      k.alb = mix3(k.alb, v3(.72f, .69f, .62f), .3f * side);
      k.ax = k.ay = mixf(.34f, .2f, thumb) + .08f * gr;
      k.alb = mix3(k.alb, v3(.45f, .41f, .35f), .35f * sc);
      b.x = sc * .1f;
      if (!up) k.alb = k.alb * .8f;
      break;
    }
    case KNOB:
    case PUCK: {
      float2 c = q - (m == KNOB ? KNOB_C : PUCK_C);
      float r = length(c), a = atan2f(c.y, c.x);
      if (up && r < KNOB_R - .6f) {
        float ring = noise2(r * 15.f, a * .5f), sc = scratches(q, 20.f, .05f, .5f, 21);
        k.t = norm(v3(-c.y, c.x, 0));
        k.ax = .24f;
        k.ay = .5f;
        float3 rad = norm(v3(c.x, c.y, 0));
        b = rad * ((ring - .5f) * .09f);
        k.alb = v3(.8f, .79f, .765f) * (.93f + .09f * ring);
        k.alb = mix3(k.alb, v3(.46f, .41f, .34f), .4f * step01(.52f, .8f, fbm(c.x * .1f, c.y * .1f, 3)));
        b.y += sc * .15f;
      } else {
        k.alb = v3(.62f, .6f, .57f) * (.75f + .35f * edge);
        k.ax = k.ay = .24f;
      }
      k.metal = 1;
      break;
    }
    case PLATTER: {
      float2 c = q - DISC_C;
      float r = length(c), a = atan2f(c.y, c.x), turn = look.turned;
      k.alb = v3(.66f, .645f, .62f);
      k.metal = 1;
      k.t = norm(v3(-c.y, c.x, 0));
      k.ax = .26f;
      k.ay = .4f;
      b = norm(v3(c.x, c.y, 0)) * ((noise2(r * 11.f, 2.f) - .5f) * .1f);
      if (look.dots && r > 151.6f && r < 155.8f && p.z > 4.6f) {
        // 180 polished dots in a dark band: they stand still in the light of the mains.
        float w = 2 * PI / 180.f, t = fmodf(a - turn + 9 * PI, w) - w * .5f;
        float dot_ = rr2(v2(t * r, r - 153.7f), v2(0, 0), v2(1.45f, 1.5f), .45f);
        float in = step01(.06f, -.06f, dot_);
        k.alb = mix3(v3(.03f, .029f, .028f), v3(.84f, .83f, .8f), in);
        k.metal = in;
        k.ax = k.ay = mixf(.5f, .3f, in);
        b = b * .3f;
      }
      break;
    }
    case VINYL:
      if (up)
        vinyl(p, k, b);
      else {
        k.alb = v3(.01f);
        k.ax = k.ay = .2f;
      }
      break;
    case LABEL: {
      float2 c = turned(q - DISC_C, look.turned);
      float sp = noise2(c.x * 5.f, c.y * 5.f), sc = scratches(c, 20.f, .06f, .4f, 44);
      k.alb = v3(.8f) * (.95f + .07f * sp);
      // The marks that the pin of the changer leaves round the hole.
      float r = length(c), spin_ = step01(13.f, 5.f, r) * step01(.6f, .9f, noise2(atan2f(c.y, c.x) * 9.f, r * .5f));
      k.alb = mix3(k.alb, v3(.5f), .35f * spin_ + .25f * sc);
      k.ax = k.ay = .36f;
      b.x = (noise2(c.x * 2.3f, c.y * 2.3f) - .5f) * .05f;
      b.y = (noise2(c.x * 2.1f + 9, c.y * 2.5f) - .5f) * .05f;
      break;
    }
    case MAT_:
    case RUBBER:
      k.alb = v3(.016f);
      k.ax = k.ay = .6f;
      break;
    case CONE: {
      float2 c = q - SPK_C;
      float r = length(c);
      if (r < 21.2f) {
        k.alb = v3(.46f, .43f, .37f) * (.85f + .3f * noise2(c.x * 2.f, c.y * 2.f));
        k.ax = k.ay = .5f;
      } else if (r < 61.f) {
        k.alb = v3(.36f, .32f, .26f) * (.85f + .3f * noise2(c.x * 2.f, c.y * 2.f));
        k.ax = k.ay = .6f;
      } else {
        k.alb = v3(.02f);
        k.ax = k.ay = .5f;
      }
      break;
    }
    case DESK: {
      // Light oak, oiled: boards along x.
      float board = floorf((p.y + 40.f) / 148.f), y = p.y + 40.f - board * 148.f, pore;
      k.alb = wood(p.x + 900.f + 733.f * board, p.y * 1.02f + 61.f * board, v3(.285f, .17f, .088f), v3(.56f, .385f, .225f), pore);
      k.alb = k.alb * (.9f + .2f * hash2((int)board, 77));
      // The silver flecks of quartered oak.
      float fleck = step01(.7f, .8f, noise2(p.x * .03f + 5.f * fbm(p.x * .01f, p.y * .05f, 3), p.y * .42f)) * step01(.45f, .7f, fbm(p.x * .01f, p.y * .02f + 30, 3));
      k.alb = mix3(k.alb, v3(.62f, .46f, .29f), .3f * fleck);
      float joint = fminf(y, 148.f - y);
      k.alb = k.alb * (1.f - .75f * expf(-sq(joint / .45f)));
      float sc = scratches(q, 70.f, .13f, .4f, 30);
      k.alb = mix3(k.alb, v3(.3f, .2f, .12f), .4f * sc);
      k.ax = k.ay = .42f + .16f * pore + .1f * fbm(p.x * .02f, p.y * .02f, 3);
      b.y = (noise2(p.x * .05f + 9, p.y * 2.1f) - .5f) * .05f + pore * .04f + (joint < 1.2f ? (y < 74.f ? .25f : -.25f) * expf(-sq(joint / .6f)) : 0.f);
      b.x = (noise2(p.x * .04f, p.y * .6f) - .5f) * .012f + sc * .08f;
      break;
    }
    case CARD0:
    case CARD1:
    case CARD2:
    case CARD3: {
      Sleeve v = sleeve(m - CARD0);
      float2 t = turned(q - v.c, v.a);
      float sp = noise2(t.x * 5.f, t.y * 5.f), f = fbm(t.x * .03f + m * 7, t.y * .03f, 4);
      float rim = CARD_H - fmaxf(fabsf(t.x), fabsf(t.y));
      k.alb = v3(.8f) * (.95f + .06f * sp);
      // Edges that went white, the ring that the record has pressed into the card.
      float worn = step01(.5f, .7f, .7f * expf(-rim / 1.3f) + .45f * fbm(t.x * .3f, t.y * .3f + 9 * m, 4));
      float ring = expf(-sq((length(t) - 149.f) / 1.6f)) * step01(.35f, .7f, fbm(t.x * .05f + 40, t.y * .05f + m, 3));
      float crease = scratches(t, 44.f, .09f, .4f, 70 + m);
      k.alb = mix3(k.alb, v3(.66f, .6f, .5f), .3f * step01(.45f, .8f, f));
      k.alb = mix3(k.alb, v3(.86f, .84f, .8f), .5f * worn + .4f * crease);
      k.ax = k.ay = .36f + .12f * f + .2f * ring;
      b.x = (fbm(t.x * .03f, t.y * .03f, 3) - .5f) * .07f + crease * .1f;
      b.y = (fbm(t.x * .03f + 50, t.y * .03f, 3) - .5f) * .07f;
      break;
    }
  }
  // The instrument has a printed face at the bottom of its well.
  if (m == CHASSIS && p.z < -2.9f && p.z > -3.5f && up && rr2(q, VU_C, VU_H, 1.f) < .5f) {
    float x = p.x - VU_C.x + VU_H.x, y = p.y - VU_C.y + VU_H.y, ink = tex(1, x, y), red = tex(2, x, y), age = fbm(p.x * .05f, p.y * .09f, 4);
    k.alb = mix3(v3(.8f, .73f, .56f), v3(.62f, .5f, .31f), .5f * step01(.4f, .8f, age));
    k.alb = mix3(k.alb, v3(.025f, .022f, .02f), ink);
    k.alb = mix3(k.alb, v3(.5f, .06f, .015f), red);
    k.ax = k.ay = .5f;
  }
  k.n = norm(n + b);
  return k;
}
/* How likely a lamp is asked: the large ones always, the small ones in the set when they are near. */
DI float chance(int i, float3 p) {
  if (i < 3 || i == 7) return 1;
  if (i == 8) return .6f;
  Lamp l = lamp(i);
  float3 q = p - l.c;
  float a = fmaxf(fabsf(dot(q, l.u)) - l.hu, 0), b = fmaxf(fabsf(dot(q, l.v)) - l.hv, 0), c = dot(q, l.n);
  if (c < -.01f) return 0;
  float d = a * a + b * b + c * c, r = i == 3 ? 60.f : i == 4 ? 40.f : i == 5 ? 50.f : 40.f;
  return clampf(r * r / (d + 1), .03f, 1);
}

// ---- the arguments ----
/* `side` how much of the side was played, `arm 0` without it, `only 1` nothing else (for its outline), `keys` pressed (bits),
 * `push` of the loudspeaker in mm, `dust 0` for a clean record, `turned` of the record in radians.
 * What the page draws itself is left out with `page 1`: the arm, dust, the gaps between the songs, the dots on the platter and
 * the cone. `disc 0` is the empty platter, `solo 1` the arm alone and `solo 2` the cone alone, `gobo 0` the sun without blind and
 * leaves, `flat 1` white paper instead of everything: where the sun comes through. */
template <class F>
Look arrange(F f) {
  Look L;
  L.keys = (int)f("keys", 0);
  L.pane = (int)f("pane", 1);
  int page = (int)f("page", 0);
  L.arm = (int)f("arm", !page);
  L.only = (int)f("only", 0);
  L.dust = (int)f("dust", !page);
  L.tall = (int)f("tall", 0);
  L.disc = (int)f("disc", 1);
  L.gaps = (int)f("gaps", !page);
  L.dots = (int)f("dots", !page);
  L.cone = (int)f("cone", !page);
  L.gobo = (int)f("gobo", 1);
  L.flat = (int)f("flat", 0);
  L.solo = (int)f("solo", 0);
  L.push = f("push", 0);
  L.turned = f("turned", .35f);
  L.sb = f("sb", -.5f);
  L.sp = f("sp", 56);
  L.rail = f("rail", -70);
  // The stylus is at the radius r; from that the angle of the arm, as on a real one.
  L.part = f("side", .36f);
  float r = mixf(146.2f, 62.f, L.part), dx = 166.f - 313.f, dy = 165.f - 47.f, l2 = dx * dx + dy * dy, l = sqrtf(l2);
  float to = atan2f(-dx, dy), between = acosf((l2 + ARM_L * ARM_L - r * r) / (2 * l * ARM_L));
  L.a = f("angle", to - between);
  L.ac = cosf(L.a);
  L.as = sinf(L.a);
  float el = f("el", 33) * PI / 180, az = f("az", 22) * PI / 180;
  L.S = v3(cosf(el) * cosf(az), cosf(el) * sinf(az), sinf(el));
  return L;
}
void turn(Look& L, float part) { L.turned = part * 2 * PI; }
/* The names of the prints. */
const char* print(const Look& L, int i) {
  static const char* names[2][3] = {{"decal0.bin", "decal1.bin", "decal2.bin"}, {"decal0-tall.bin", "decal1-tall.bin", "decal2-tall.bin"}};
  return i > 2 ? nullptr : names[L.tall][i];
}

#include "light.h"
