// A small path tracer for pictures of things built of distance functions, in millimetres (x right, y
// down, z towards the viewer; what is looked at lies around z = 0). A scene is one .cu file:
//
//   #include "shapes.h"   numbers, chance, noise and shapes; what a lamp, a pane and a material are
//   the scene             see radio.cu: Look and arrange(), map(), lamp() and glow(), pane(), ground(),
//                         material(), and the few constants that light.h asks for
//   #include "light.h"    follows the light, and writes the picture
//
// Every lamp belongs to one of six groups, and each group gets a picture of its own: the page mixes them.
#pragma once
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <map>
#include <string>
#include <vector>
#define D __device__
#define DI __device__ __forceinline__
#define HD __host__ __device__ __forceinline__
const float PI = 3.14159265f;
HD float3 v3(float x, float y, float z) { return make_float3(x, y, z); }
HD float3 v3(float a) { return make_float3(a, a, a); }
HD float2 v2(float x, float y) { return make_float2(x, y); }
HD float3 operator+(float3 a, float3 b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
HD float3 operator-(float3 a, float3 b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
HD float3 operator*(float3 a, float3 b) { return v3(a.x * b.x, a.y * b.y, a.z * b.z); }
HD float3 operator*(float3 a, float b) { return v3(a.x * b, a.y * b, a.z * b); }
HD float3 operator*(float b, float3 a) { return a * b; }
HD float3 operator/(float3 a, float b) { return a * (1.f / b); }
HD float2 operator+(float2 a, float2 b) { return v2(a.x + b.x, a.y + b.y); }
HD float2 operator-(float2 a, float2 b) { return v2(a.x - b.x, a.y - b.y); }
HD float2 operator*(float2 a, float b) { return v2(a.x * b, a.y * b); }
HD float dot(float3 a, float3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
HD float dot(float2 a, float2 b) { return a.x * b.x + a.y * b.y; }
HD float3 cross(float3 a, float3 b) { return v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
HD float length(float3 a) { return sqrtf(dot(a, a)); }
HD float length(float2 a) { return sqrtf(dot(a, a)); }
HD float3 norm(float3 a) { return a / sqrtf(fmaxf(dot(a, a), 1e-20f)); }
HD float clampf(float x, float a, float b) { return fminf(fmaxf(x, a), b); }
HD float sat(float x) { return clampf(x, 0.f, 1.f); }
HD float mixf(float a, float b, float t) { return a + (b - a) * t; }
HD float3 mix3(float3 a, float3 b, float t) { return a + (b - a) * t; }
HD float step01(float a, float b, float x) {
  float t = sat((x - a) / (b - a));
  return t * t * (3.f - 2.f * t);
}
HD float lum(float3 c) { return .3f * c.x + .59f * c.y + .11f * c.z; }
HD float sq(float x) { return x * x; }
HD float fr(float x) { return x - floorf(x); }

// ---- chance ----
struct Rng {
  uint32_t s;
  DI float operator()() {
    s = s * 747796405u + 2891336453u;
    uint32_t w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
    return ((w >> 22u) ^ w) * 2.3283064e-10f;
  }
};
HD uint32_t mixbits(uint32_t x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}
DI float hash2(int x, int y) { return mixbits((uint32_t)x * 73856093u ^ (uint32_t)y * 19349663u ^ 0x9e3779b9u) * 2.3283064e-10f; }
DI float noise2(float x, float y) {
  int i = (int)floorf(x), j = (int)floorf(y);
  float a = x - i, b = y - j;
  a = a * a * (3 - 2 * a);
  b = b * b * (3 - 2 * b);
  return mixf(mixf(hash2(i, j), hash2(i + 1, j), a), mixf(hash2(i, j + 1), hash2(i + 1, j + 1), a), b);
}
DI float grad(int i, int j, float x, float y) {
  float a = hash2(i, j) * 6.2831853f;
  return cosf(a) * x + sinf(a) * y;
}
DI float perlin(float x, float y) {
  int i = (int)floorf(x), j = (int)floorf(y);
  float a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10);
  return clampf(.5f + .78f * mixf(mixf(grad(i, j, a, b), grad(i + 1, j, a - 1, b), u),
                                  mixf(grad(i, j + 1, a, b - 1), grad(i + 1, j + 1, a - 1, b - 1), u), v),
                0, 1);
}
DI float fbm(float x, float y, int n = 4) {
  float s = 0, a = .5f, t = 0;
  for (int i = 0; i < n; i++) {
    s += a * perlin(x, y);
    t += a;
    float u = 1.6f * x - 1.21f * y + 17.3f;
    y = 1.21f * x + 1.6f * y - 9.1f;
    x = u;
    a *= .52f;
  }
  return s / t;
}
/* Fine lines that somebody left: one per cell and layer. Returns how near the line is, 0 to 1. */
DI float scratches(float2 p, float cell, float width, float density, int seed) {
  float s = 0;
  for (int k = 0; k < 3; k++) {
    float ang = .5f + 1.9f * k + seed * .7f, c = cosf(ang), n = sinf(ang);
    float2 q = v2(c * p.x - n * p.y, n * p.x + c * p.y);
    int i0 = (int)floorf(q.x / cell), j0 = (int)floorf(q.y / cell);
    for (int dj = -1; dj <= 1; dj++)
      for (int di = -1; di <= 1; di++) {
        int i = i0 + di, j = j0 + dj;
        if (hash2(i * 7 + seed * 31 + k, j * 13 + 5) > density) continue;
        float2 a = v2((i + hash2(i + k * 57, j + seed)) * cell, (j + hash2(i - 91, j + k * 11 + seed)) * cell);
        float t = (hash2(i + 5, j + 77 + k) - .5f) * 1.1f, l = cell * (.25f + .7f * hash2(i + 33, j - 9 + k));
        float2 b = v2(cosf(t), sinf(t)) * l, r = q - a;
        float u = sat(dot(r, b) / dot(b, b));
        r = r - b * u;
        r.y += .35f * sinf(u * 3.f) * hash2(i, j + 3);
        s = fmaxf(s, sat(1.3f - length(r) / (width * (.5f + hash2(i + 1, j + 41)))) * (.35f + .65f * hash2(i + 12, j)) *
                         sinf(PI * u * .96f + .06f));
      }
  }
  return s;
}

// ---- shapes ----
DI float rr2(float2 p, float2 c, float2 h, float r) {
  float2 q = v2(fabsf(p.x - c.x) - h.x + r, fabsf(p.y - c.y) - h.y + r);
  return length(v2(fmaxf(q.x, 0), fmaxf(q.y, 0))) + fminf(fmaxf(q.x, q.y), 0) - r;
}
DI float rbox(float3 p, float3 c, float3 h, float r) {
  float3 q = v3(fabsf(p.x - c.x) - h.x + r, fabsf(p.y - c.y) - h.y + r, fabsf(p.z - c.z) - h.z + r);
  return length(v3(fmaxf(q.x, 0), fmaxf(q.y, 0), fmaxf(q.z, 0))) + fminf(fmaxf(q.x, fmaxf(q.y, q.z)), 0) - r;
}
/* A flat shape with thickness, its edges rounded by b. */
DI float ext(float d2, float z, float z0, float z1, float b) {
  float a = d2 + b, c = fabsf(z - .5f * (z0 + z1)) - .5f * (z1 - z0) + b;
  return fminf(fmaxf(a, c), 0) + length(v2(fmaxf(a, 0), fmaxf(c, 0))) - b;
}
DI float capsule(float3 p, float3 a, float3 b, float r) {
  float3 q = p - a, e = b - a;
  return length(q - e * sat(dot(q, e) / dot(e, e))) - r;
}
DI float cone(float3 p, float3 a, float3 b, float ra, float rb) {
  float3 e = b - a;
  float l = length(e);
  e = e / l;
  float3 q = p - a;
  float h = dot(q, e), d = length(q - e * h), r = mixf(ra, rb, sat(h / l));
  float x = d - r, y = fmaxf(-h, h - l);
  return fminf(fmaxf(x, y), 0) + length(v2(fmaxf(x, 0), fmaxf(y, 0)));
}

DI float smin(float a, float b, float k) {
  float h = fmaxf(k - fabsf(a - b), 0.f) / k;
  return fminf(a, b) - h * h * k * .25f;
}

// What is printed on things: pictures made by print.py.
__constant__ float4 textures[8];  // width, height, pixels per mm, -
__constant__ float* texture_data[8];

// ---- what things are made of, and what lights them ----
struct Mat {
  float3 alb, n, t;
  float metal, ax, ay, f0;
};
DI float tex(int i, float x, float y) {
  float4 s = textures[i];
  x = x * s.z - .5f;
  y = y * s.z - .5f;
  int a = (int)floorf(x), b = (int)floorf(y);
  float u = x - a, v = y - b;
  int w = (int)s.x, h = (int)s.y;
  if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1) return 0;
  const float* q = texture_data[i] + b * w + a;
  return mixf(mixf(q[0], q[1], u), mixf(q[w], q[w + 1], u), v);
}
DI float3 wood(float u, float v, float3 dark, float3 light, float& pore) {  // u along the grain, v across it, in mm
  float warp = fbm(u * .0035f, v * .03f, 3) * 5.f + fbm(u * .02f, v * .12f, 3) * .5f, r = fr(v * .075f + warp),
        ring = powf(step01(0.f, .78f, r), 1.5f) * step01(1.f, .9f, r);
  float fibre = noise2(u * .035f + 3, v * 2.1f), fine = noise2(u * .07f + 31, v * 5.7f), cloud = fbm(u * .012f, v * .02f + 7, 3);
  pore = step01(.68f, .92f, noise2(u * .11f, v * 7.9f)) * (.35f + .65f * ring);
  return mix3(dark, light,
              sat(.12f + .36f * cloud + .3f * (1 - ring) * (.6f + .5f * fibre) + .34f * (fibre * .5f + fine * .5f - .25f))) *
         (1.f - .6f * pore);
}
struct Lamp {
  float3 c, u, v, n;
  float hu, hv;
  float3 le;
  int group;
  int kind;
};  // middle, sides, direction, half sizes, light; kind is for glow()
/* A sheet of glass: middle, half size, where it is, and its corners. `lean` turns it round its own level axis, the lower edge nearer. */
struct Pane {
  float2 c, h;
  float z, r, lean = 0;
  DI float3 n() const { return v3(0, -sinf(lean), cosf(lean)); }
  DI float2 on(float3 p) const { return v2(p.x - c.x, (p.y - c.y) * cosf(lean) + (p.z - z) * sinf(lean)); }
};
struct Box {
  float3 a, b;
};
