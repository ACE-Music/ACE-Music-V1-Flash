// The recording room behind the glass of the control room, far out of focus: a small picture of its own.
// One unit is two millimetres. Lamps: 0 what light there is, 1 spots along the wall, 2 a standing lamp and bulbs, 3 an accent from the right.
#include "shapes.h"
enum { WALL, WOOD, CLOTH, METAL, LACQUER, MESH, BRASS, NONE };
struct Look { int pane; };
__constant__ Look look;
#define GROUND NONE
/* A place seen at x, y of the plane z = 0, so many times as far away as that plane. */
HD float3 at(float x, float y, float k) { return v3(36 + (x - 36) * k, -20 + (y + 20) * k, 660 - 660 * k); }
const float BACKWALL = -2670.f;
DI float2 turned(float2 q, float a) { float c = cosf(a), s = sinf(a); return v2(c * q.x + s * q.y, -s * q.x + c * q.y); }
DI float map(float3 p, int& id) {
  float d = 1e9f;
  id = NONE;
#define U(dist, mat) { float _d = (dist); if (_d < d) { d = _d; id = mat; } }
  U(p.z - BACKWALL, WALL);
  if (p.z < BACKWALL + 90.f) {  // slats of wood, and cloth between them
    float i = floorf((p.x + 150.f) / 420.f), x = p.x + 150.f - i * 420.f;
    float n = clampf(floorf(x / 56.f), 0, 4), q = x - (n + .5f) * 56.f, deep = 20.f + 26.f * hash2((int)n + 3, (int)i);
    U(rbox(v3(q, 0, p.z - BACKWALL), v3(0, 0, 0), v3(17.f, 9000.f, deep), 3.f), WOOD);
    U(rbox(v3(x - 348.f, p.y, p.z - BACKWALL), v3(0, 0, 0), v3(58.f, 9000.f, 24.f), 8.f) + 1.2f * sinf(p.x * .2f), CLOTH);
    d = fminf(d, fminf(x, 420.f - x) + 4.f);
  } else if (p.z - BACKWALL - 60.f < d)
    d = p.z - BACKWALL - 60.f;
  {  // the microphone, hanging from its boom, with a screen for the breath before it
    float3 m = at(12, -117, 2.27f), q = p - m;
    float l = length(v2(q.x, q.z));
    U(ext(l - 12.5f, q.y, 4.f, 46.f, 8.f), MESH);
    U(ext(l - 13.4f, q.y, -46.f, 4.f, 2.f), METAL);
    U(ext(l - 14.4f, q.y, 2.5f, 6.5f, 1.f), BRASS);
    U(ext(fabsf(l - 23.f) - 1.6f, fabsf(q.y + 24.f) - 12.f, -1.6f, 1.6f, 1.f), METAL);
    U(capsule(q, v3(0, -47, 0), v3(0, -64, 0), 3.2f), METAL);
    U(capsule(q, v3(26, -60, 0), v3(-330, -126, -60), 4.f), METAL);
    U(capsule(q, v3(-210, -108, -40), v3(-210, 900, -40), 5.2f), METAL);
    U(length(q - v3(-210, -106, -40)) - 11.f, METAL);
    float3 r = p - at(-15, -111, 2.2f);
    float ring = length(v2(length(v2(r.x * 1.12f, r.y)) - 36.f, r.z));
    U(ring * .85f - 1.7f, METAL);
  }
  {  // the lid of a grand piano, its prop, the desk for the notes
    float3 q = p - at(98, -104, 3.7f);
    float2 e = turned(v2(q.x, q.y), -.36f), f = turned(v2(e.y, q.z), .5f);
    U(rbox(v3(e.x, f.x, f.y), v3(0, 0, 0), v3(205, 96, 4), 3.f), LACQUER);
    U(rbox(q, v3(0, 220, 0), v3(260, 46, 160), 14.f), LACQUER);
    U(capsule(q, v3(128, -18, 40), v3(104, 190, 60), 3.4f), WOOD);
  }
  {  // cymbals of a drum kit at the left
    float3 q = p - at(-44, -93, 3.9f);
    float2 e = turned(v2(q.x, q.y), .2f);
    U((length(v3(e.x / 92.f, e.y / 5.f, q.z / 92.f)) - 1.f) * 4.f, BRASS);
    U(capsule(q, v3(0, 0, 0), v3(0, 500, 0), 3.5f), METAL);
    q = p - at(-5, -87, 4.1f);
    e = turned(v2(q.x, q.y), -.14f);
    U((length(v3(e.x / 78.f, e.y / 5.f, q.z / 78.f)) - 1.f) * 4.f, BRASS);
    U(capsule(q, v3(0, 0, 0), v3(0, 500, 0), 3.5f), METAL);
  }
#undef U
  return d;
}
const int LAMPS = 14, LARGE = 1, SKY = 99;
DI Lamp lamp(int i) {
  Lamp l;
  float3 X = v3(1, 0, 0), Y = v3(0, 1, 0), Z = v3(0, 0, 1);
  if (i == 0) {
    float3 n = norm(v3(0, .7f, -.7f));
    l = {v3(36, -1500, -700), X, norm(v3(0, .7f, .7f)), n, 1400, 400, v3(.5f), 0, 0};
  } else if (i < 6 || i > 11) {  // spots
    float3 n = norm(v3(0, .97f, -.24f)), c = at(-215 + 75.f * (i < 6 ? i - 1 : i - 7), -214, 4.8f);
    l = {c, X, cross(n, X), n, 22, 22, v3(420.f), 1, 2};
  } else if (i == 6)
    l = {at(-56, -116, 4.4f), X, Y, Z, 66, 50, v3(1.5f), 2, 3};
  else if (i == 11)  // the same one towards the wall
    l = {at(-56, -116, 4.41f), v3(-1, 0, 0), Y, v3(0, 0, -1), 66, 50, v3(9.f), 2, 0};
  else if (i < 10) {
    const float x[3] = {62, 84, 40}, y[3] = {-127, -136, -141};
    l = {at(x[i - 7], y[i - 7], 4.3f), X, Y, Z, 8.5f, 8.5f, v3(i == 8 ? 14.f : 20.f), 2, 1};
  } else
    l = {at(560, -120, 3.4f), norm(v3(.2f, 0, 1)), Y, norm(v3(-1, 0, .2f)), 200, 420, v3(4.f), 3, 0};
  return l;
}
DI float3 glow(const Lamp& l, float a, float b, float3 dir) {
  if (l.kind == 1) return a * a + b * b < 1 ? l.le : v3(0);
  if (l.kind == 2) return l.le * powf(fmaxf(dot(dir, l.n), 0), 22.f);
  if (l.kind == 3) {  // a shade of cloth round a bulb
    float wide = .72f + .28f * b;
    if (fabsf(a) > wide) return v3(0);
    return l.le * (.5f + 1.5f * expf(-sq(a / .45f) - sq((b - .1f) / .6f)));
  }
  return l.le;
}
DI Pane pane(int i) { return {v2(0, 0), v2(0, 0), 0, 0}; }
DI int pane_count() { return 0; }
DI Box bounds() { return {v3(-3200, -1900, BACKWALL - 5), v3(3200, 700, -400)}; }
DI bool ground(float3 o, float3 d, float& t) { return false; }
DI float3 ground_normal() { return v3(0, -1, 0); }
DI bool live(int i) { return false; }
DI float chance(int i, float3 p) { return 1; }
DI Mat material(int m, float3 p, float3 n) {
  Mat k;
  k.n = n;
  k.t = v3(1, 0, 0);
  k.metal = 0;
  k.ax = k.ay = .5f;
  k.f0 = .04f;
  float pore;
  switch (m) {
    case WOOD: k.alb = wood(p.y * .4f, p.x * .4f + 40 * floorf(p.x / 56.f), v3(.12f, .065f, .035f), v3(.42f, .25f, .14f), pore); k.ax = k.ay = .35f; break;
    case CLOTH: k.alb = v3(.11f, .115f, .13f); break;
    case METAL: k.alb = v3(.09f); k.ax = k.ay = .3f; break;
    case MESH: k.alb = v3(.5f); k.metal = 1; k.ax = k.ay = .5f; break;
    case LACQUER: k.alb = v3(.012f); k.f0 = .06f; k.ax = k.ay = .16f; break;
    case BRASS: k.alb = v3(.8f, .58f, .28f); k.metal = 1; k.ax = k.ay = .3f; break;
    default: k.alb = v3(.05f);
  }
  return k;
}
template <class F>
Look arrange(F f) { return {0}; }
void turn(Look& L, float part) {}
const char* print(const Look& L, int i) { return nullptr; }
#include "light.h"
