// Follows the light through a scene; see shapes.h.
#pragma once
DI float dist(float3 p) {
  int i;
  return map(p, i);
}
DI float3 normal(float3 p) {
  const float e = .02f;
  float a = dist(v3(p.x + e, p.y - e, p.z - e)), b = dist(v3(p.x - e, p.y - e, p.z + e)), c = dist(v3(p.x - e, p.y + e, p.z - e)),
        f = dist(v3(p.x + e, p.y + e, p.z + e));
  return norm(v3(a - b - c + f, -a - b + c + f, -a + b - c + f));
}
DI bool hit_lamp(const Lamp& l, float3 o, float3 d, float tmax, float& t, float& a, float& b) {
  float c = dot(d, l.n);
  if (c > -1e-5f) return false;
  t = dot(l.c - o, l.n) / c;
  if (t < 1e-3f || t > tmax) return false;
  float3 q = o + d * t - l.c;
  a = dot(q, l.u) / l.hu;
  b = dot(q, l.v) / l.hv;
  return fabsf(a) < 1 && fabsf(b) < 1;
}
struct Hit {
  float t;
  float3 p;
  int m;
  int kind;
  int i;
  float a, b;
};  // kind 0 nothing, 1 surface, 2 glass, 3 lamp
DI bool inside(float3 o, float3 d, float& t0, float& t1) {
  const Box all = bounds();
  const float3 a = all.a, b = all.b;
  float3 i = v3(1.f / (fabsf(d.x) < 1e-7f ? 1e-7f : d.x), 1.f / (fabsf(d.y) < 1e-7f ? 1e-7f : d.y),
                1.f / (fabsf(d.z) < 1e-7f ? 1e-7f : d.z));
  float3 p = (a - o) * i, q = (b - o) * i;
  t0 = fmaxf(fmaxf(fminf(p.x, q.x), fminf(p.y, q.y)), fmaxf(fminf(p.z, q.z), 0.f));
  t1 = fminf(fminf(fmaxf(p.x, q.x), fmaxf(p.y, q.y)), fmaxf(p.z, q.z));
  return t0 < t1;
}
DI bool march(float3 o, float3 d, float tmax, float& t, int& id, bool alone = false) {
  float t0, t1;
  if (!inside(o, d, t0, t1)) return false;
  t1 = fminf(t1, tmax);
  t = t0;
  for (int i = 0; i < 220 && t < t1; i++) {
#ifdef SOLO  // a scene can show one part alone, in the light of the whole
    float e = alone ? solo(o + d * t, id) : map(o + d * t, id);
#else
    float e = map(o + d * t, id);
#endif
    if (e < .0035f + t * 2e-6f) return true;
    t += e * .93f;
  }
  return false;
}
DI Hit trace(float3 o, float3 d, bool panes, bool alone = false) {
  Hit h;
  h.t = 1e9f;
  h.kind = 0;
  float t;
  int id;
  if (march(o, d, 1e9f, t, id, alone)) {
    h.t = t;
    h.kind = 1;
    h.m = id;
  }
#ifdef SOLO
  if (alone) {
    if (!h.kind || !own(h.m)) h.kind = -1;
    h.p = o + d * h.t;
    return h;
  }
#endif
  if (ground(o, d, t) && t < h.t) {
    h.t = t;
    h.kind = 1;
    h.m = GROUND;
  }
  for (int i = 0; i < LAMPS; i++) {
    float a, b;
    if (hit_lamp(lamp(i), o, d, h.t, t, a, b)) {
      h.t = t;
      h.kind = 3;
      h.i = i;
      h.a = a;
      h.b = b;
    }
  }
  if (panes && look.pane)
    for (int i = 0; i < pane_count(); i++) {
      Pane g = pane(i);
      float3 n = g.n();
      float fall = dot(d, n);
      if (fabsf(fall) < 1e-5f) continue;
      t = dot(v3(g.c.x, g.c.y, g.z) - o, n) / fall;
      if (t > 1e-3f && t < h.t) {
        if (rr2(g.on(o + d * t), v2(0, 0), g.h, g.r) < 0) {
          h.t = t;
          h.kind = 2;
          h.i = i;
        }
      }
    }
  h.p = o + d * h.t;
  return h;
}
DI bool clear(float3 o, float3 d, float dist_) {
  float t;
  int id;
  if (march(o, d, dist_ - .02f, t, id)) return false;
  if (ground(o, d, t) && t < dist_ - .02f) return false;
  return true;
}

DI void frame(float3 n, float3 t, float3& x, float3& y) {
  x = t - n * dot(t, n);
  if (dot(x, x) < 1e-3f) x = cross(n, v3(0, 1, .01f));
  x = norm(x);
  y = cross(n, x);
}
DI float3 fresnel(const Mat& m, float c) {
  float3 f = mix3(v3(m.f0), m.alb, m.metal);
  float q = powf(sat(1 - c), 5.f) * (m.f0 > 0 || m.metal > 0);
  return f + (v3(1) - f) * q;
}
DI float ggx(float3 h, float ax, float ay) {
  float a = h.x / ax, b = h.y / ay, c = a * a + b * b + h.z * h.z;
  return 1.f / (PI * ax * ay * c * c);
}
DI float lambda(float3 w, float ax, float ay) {
  float a = (w.x * w.x * ax * ax + w.y * w.y * ay * ay) / fmaxf(w.z * w.z, 1e-8f);
  return .5f * (sqrtf(1 + a) - 1);
}
DI float spec_share(const Mat& m, float c) {
  if (m.metal > .99f) return 1;
  float s = lum(fresnel(m, c)), d = lum(m.alb) * (1 - m.metal);
  return clampf(s / (s + d + 1e-5f), .15f, .95f);
}
DI float3 bsdf(const Mat& m, float3 X, float3 Y, float3 wo, float3 wi, float& pdf) {
  float3 o = v3(dot(wo, X), dot(wo, Y), dot(wo, m.n)), i = v3(dot(wi, X), dot(wi, Y), dot(wi, m.n));
  pdf = 0;
  if (i.z <= 1e-4f || o.z <= 1e-4f) return v3(0);
  float3 h = norm(o + i);
  float ax = fmaxf(m.ax * m.ax, .0016f), ay = fmaxf(m.ay * m.ay, .0016f), d = ggx(h, ax, ay), lo = lambda(o, ax, ay),
        li = lambda(i, ax, ay), oh = fmaxf(dot(o, h), 1e-4f);
  float3 f = fresnel(m, oh);
  float s = spec_share(m, o.z);
  float3 r = f * (d / ((1 + lo + li) * 4 * o.z)) + m.alb * (v3(1) - f) * ((1 - m.metal) * i.z / PI);
  pdf = s * d / ((1 + lo) * 4 * o.z) + (1 - s) * i.z / PI;
  return r;
}
DI float3 sample(const Mat& m, float3 X, float3 Y, float3 wo, Rng& R) {
  float3 o = v3(dot(wo, X), dot(wo, Y), fmaxf(dot(wo, m.n), 1e-4f));
  float s = spec_share(m, o.z), u = R(), v = R();
  float3 i;
  if (R() < s) {  // visible normals
    float ax = fmaxf(m.ax * m.ax, .0016f), ay = fmaxf(m.ay * m.ay, .0016f);
    float3 V = norm(v3(ax * o.x, ay * o.y, o.z));
    float l = V.x * V.x + V.y * V.y;
    float3 A = l > 0 ? v3(-V.y, V.x, 0) / sqrtf(l) : v3(1, 0, 0), B = cross(V, A);
    float r = sqrtf(u), ph = 2 * PI * v, a = r * cosf(ph), b = r * sinf(ph), g = .5f * (1 + V.z);
    b = (1 - g) * sqrtf(fmaxf(1 - a * a, 0)) + g * b;
    float3 h = A * a + B * b + V * sqrtf(fmaxf(0, 1 - a * a - b * b));
    h = norm(v3(ax * h.x, ay * h.y, fmaxf(1e-6f, h.z)));
    i = h * (2 * dot(o, h)) - o;
  } else {
    float r = sqrtf(u), ph = 2 * PI * v;
    i = v3(r * cosf(ph), r * sinf(ph), sqrtf(fmaxf(0, 1 - u)));
  }
  return X * i.x + Y * i.y + m.n * i.z;
}
struct Params {
  int w, h, spp, seed;
  float x0, y0, ppm;
  float3 eye;
  float lens;
  float tc, ts, tx, ty, tz;  // the plane of the picture can be turned and lie higher
};
__global__ void render(float* out, float* aux, Params P) {
  int px = blockIdx.x * blockDim.x + threadIdx.x, py = blockIdx.y * blockDim.y + threadIdx.y;
  if (px >= P.w || py >= P.h) return;
  float3 sum[6];
  for (int g = 0; g < 6; g++) sum[g] = v3(0);
  float3 A = v3(0), N = v3(0);
  float cover = 0;
  Rng R;
  R.s = mixbits(px + py * P.w + P.seed * 0x9E3779B9u);
  for (int i = 0; i < 3; i++) R();
  for (int s = 0; s < P.spp; s++) {
    // A little wider than a pixel, as film is.
    float jx = R() + R() - 1, jy = R() + R() - 1;
    float3 aim = v3(P.x0 + (px + .5f + jx * .8f) / P.ppm, P.y0 + (py + .5f + jy * .8f) / P.ppm, 2.f);
    float3 f0 = v3(P.tx + P.tc * aim.x - P.ts * aim.y, P.ty + P.ts * aim.x + P.tc * aim.y, P.tz);
    float la = 2 * PI * R(), lr = P.lens * sqrtf(R());
    float3 o = P.eye + v3(cosf(la) * lr, sinf(la) * lr, 0), d = norm(f0 - o), T = v3(1);
    float pdf = 0;
    bool first = true, sharp = true;
    int bounce = 0, skips = 0;
    for (; bounce < 6 && skips < 14;) {
#ifdef SOLO
      Hit h = trace(o, d, true, first && look.solo);
      if (h.kind < 0) break;
#else
      Hit h = trace(o, d, true);
#endif
      if (h.kind == 0) {
        float3 e = v3(.018f, .018f, .018f) * (.6f - .5f * d.y);
        if (!(first && d.z < 0) && d.z > -.2f) {
          sum[d.x < 0 ? 0 : 1] = sum[d.x < 0 ? 0 : 1] + T * e;
        }
        break;
      }
      if (h.kind == 3) {
        if (first && h.i == SKY) break;
        Lamp l = lamp(h.i);
        float3 e = glow(l, h.a, h.b, v3(0) - d);
        if (first && live(h.i)) {
          cover += 1;
          break;
        }
        float w = 1;
        if (!sharp) {
          float c = -dot(d, l.n), lp = chance(h.i, o) * h.t * h.t / (c * 4 * l.hu * l.hv);
          w = pdf * pdf / (pdf * pdf + lp * lp);
        }
        float3 c = T * e * w;
        float m = fmaxf(c.x, fmaxf(c.y, c.z));
        if (bounce > 0 && m > 12) c = c * (12 / m);
        sum[l.group] = sum[l.group] + c;
        if (first) cover += 1;
        break;
      }
      if (h.kind == 2) {  // glass: a little of the room, and what lies behind
        skips++;
        float3 gn = pane(h.i).n();
        float c = fabsf(dot(d, gn)), f = .04f + .96f * powf(1 - c, 5.f);
        f = 2 * f / (1 + f);
        float2 q = v2(h.p.x, h.p.y);
        float smear = step01(.5f, .78f, fbm(q.x * .035f + h.i * 7, q.y * .05f, 4)), sc = scratches(q, 26.f, .05f, .5f, 60 + h.i);
        float dust = step01(.83f, .9f, noise2(q.x * 2.3f + h.i * 9, q.y * 2.3f)) * .5f;
        float veil = .012f * smear + .03f * dust + .05f * sc, u = R();
        if (u < f) {
          float ro = .006f + .03f * smear;
          d = d - gn * (2 * dot(d, gn));
          d = norm(d + v3((R() - .5f), (R() - .5f), 0) * ro * 2 +
                   v3((noise2(q.x * .05f, q.y * .05f) - .5f), (noise2(q.x * .05f + 9, q.y * .05f) - .5f), 0) * .012f);
          o = h.p + gn * (dot(d, gn) > 0 ? .01f : -.01f);
          if (first) {
            cover += 1;
            first = false;
          }
          continue;
        }
        if (u < f + veil && dot(d, gn) < 0) {  // lit dust on the pane
          h.p = h.p + gn * .01f;
          if (first) {
            cover += 1;
            first = false;
          }
          T = T * .8f;
          float3 X = v3(1, 0, 0), Y = v3(0, 1, 0), wo = v3(0) - d;
          for (int i = 0; i < LARGE; i++) {
            Lamp l = lamp(i);
            float a = R() * 2 - 1, b = R() * 2 - 1;
            float3 q3 = l.c + l.u * (a * l.hu) + l.v * (b * l.hv), e = q3 - h.p;
            float dd = length(e);
            e = e / dd;
            float c2 = -dot(e, l.n);
            if (c2 > 0 && dot(e, gn) > 0 && clear(h.p + gn * .02f, e, dd))
              sum[l.group] = sum[l.group] + T * glow(l, a, b, v3(0) - e) * (dot(e, gn) / PI * c2 * 4 * l.hu * l.hv / (dd * dd));
          }
          break;
        }
        o = h.p + d * .004f;
        continue;
      }
      float3 n = h.m == GROUND ? ground_normal() : normal(h.p);
      if (dot(n, d) > 0) n = n - d * (1.01f * dot(n, d));
      n = norm(n);
      Mat m = material(h.m, h.p, n);
      float3 wo = v3(0) - d;
      if (dot(m.n, wo) < .02f) m.n = norm(m.n + wo * (.03f - dot(m.n, wo)));
      if (first) {
        A = A + m.alb;
        N = N + m.n;
        cover += 1;
        first = false;
      }
      float3 X, Y;
      frame(m.n, m.t, X, Y);
      float3 p = h.p + n * .02f;
      for (int i = 0; i < LAMPS; i++) {
        float c = chance(i, p);
        if (c <= 0 || R() > c) continue;
        Lamp l = lamp(i);
        float a = R() * 2 - 1, b = R() * 2 - 1;
        float3 q = l.c + l.u * (a * l.hu) + l.v * (b * l.hv), e = q - p;
        float dd = length(e);
        e = e / dd;
        float cl = -dot(e, l.n);
        if (cl <= 0 || dot(e, n) <= 0) continue;
        float3 le = glow(l, a, b, v3(0) - e);
        if (lum(le) <= 0) continue;
        float bp;
        float3 f = bsdf(m, X, Y, wo, e, bp);
        if (lum(f) <= 0) continue;
        float lp = c * dd * dd / (cl * 4 * l.hu * l.hv), w = lp * lp / (lp * lp + bp * bp);
        float3 v = T * f * le * (w / lp);
        float mx = fmaxf(v.x, fmaxf(v.y, v.z));
        if (mx < 1e-6f) continue;
        if (!clear(p, e, dd)) continue;
        if (mx > 12 && bounce > 0) v = v * (12 / mx);
        sum[l.group] = sum[l.group] + v;
      }
      d = sample(m, X, Y, wo, R);
      if (dot(d, n) <= 0) break;
      float3 f = bsdf(m, X, Y, wo, d, pdf);
      if (pdf < 1e-6f) break;
      T = T * f / pdf;
      o = p;
      sharp = false;
      bounce++;
      if (bounce > 1) {
        float q = clampf(fmaxf(T.x, fmaxf(T.y, T.z)), .05f, .95f);
        if (R() > q) break;
        T = T / q;
      }
    }
  }
  size_t at = (size_t)py * P.w + px;
  for (int g = 0; g < 6; g++) {
    out[(at * 6 + g) * 3] += sum[g].x;
    out[(at * 6 + g) * 3 + 1] += sum[g].y;
    out[(at * 6 + g) * 3 + 2] += sum[g].z;
  }
  float* x = aux + at * 7;
  x[0] += A.x;
  x[1] += A.y;
  x[2] += A.z;
  x[3] += N.x;
  x[4] += N.y;
  x[5] += N.z;
  x[6] += cover;
}
int main(int argc, char** argv) {
  std::map<std::string, std::string> a;
  for (int i = 1; i + 1 < argc; i += 2) a[argv[i]] = argv[i + 1];
  auto f = [&](const char* k, float d) { return a.count(k) ? (float)atof(a[k].c_str()) : d; };
  Params P;
  P.ppm = f("ppm", 3);
  P.x0 = f("x0", -50);
  P.y0 = f("y0", -95);
  P.w = (int)lroundf(f("wide", 496) * P.ppm);
  P.h = (int)lroundf(f("high", 310) * P.ppm);
  P.eye = v3(f("ex", 176), f("ey", -58), f("ez", 660));
  P.lens = f("lens", 4);
  P.tc = cosf(f("turn", 0));
  P.ts = sinf(f("turn", 0));
  P.tx = f("tx", 0);
  P.ty = f("ty", 0);
  P.tz = f("tz", 0);
  int total = (int)f("spp", 64);
  P.spp = 4;
  Look L = arrange(f);
  float4 ts[8];
  float* td[8];
  memset(ts, 0, sizeof ts);
  memset(td, 0, sizeof td);
  for (int i = 0; i < 8; i++) {
    const char* name = print(L, i);
    if (!name) break;
    std::ifstream s(name, std::ios::binary);
    if (!s) {
      fprintf(stderr, "no %s\n", name);
      return 1;
    }
    int wh[2];
    float ppm;
    s.read((char*)wh, 8);
    s.read((char*)&ppm, 4);
    std::vector<float> v((size_t)wh[0] * wh[1]);
    s.read((char*)v.data(), v.size() * 4);
    cudaMalloc(&td[i], v.size() * 4);
    cudaMemcpy(td[i], v.data(), v.size() * 4, cudaMemcpyHostToDevice);
    ts[i] = make_float4(wh[0], wh[1], ppm, 0);
  }
  cudaMemcpyToSymbol(look, &L, sizeof L);
  cudaMemcpyToSymbol(textures, ts, sizeof ts);
  cudaMemcpyToSymbol(texture_data, td, sizeof td);
  size_t n = (size_t)P.w * P.h;
  float *o, *x;
  cudaMalloc(&o, n * 72);
  cudaMalloc(&x, n * 28);
  cudaMemset(o, 0, n * 72);
  cudaMemset(x, 0, n * 28);
  int frames = (int)f("frames", 1);
  std::ofstream file(a.count("out") ? a["out"] : "out.bin", std::ios::binary);
  std::vector<float> ho(n * 18), hx(n * 7);
  for (int frame = 0; frame < frames; frame++) {
    if (frames > 1) {
      turn(L, (float)frame / frames);
      cudaMemcpyToSymbol(look, &L, sizeof L);
      cudaMemset(o, 0, n * 72);
      cudaMemset(x, 0, n * 28);
    }
    for (int s = 0; s < total; s += P.spp) {
      P.seed = s + 1;
      render<<<dim3((P.w + 7) / 8, (P.h + 7) / 8), dim3(8, 8)>>>(o, x, P);
      cudaDeviceSynchronize();
      cudaError_t e = cudaGetLastError();
      if (e != cudaSuccess) {
        fprintf(stderr, "%s\n", cudaGetErrorString(e));
        return 1;
      }
    }
    cudaMemcpy(ho.data(), o, n * 72, cudaMemcpyDeviceToHost);
    cudaMemcpy(hx.data(), x, n * 28, cudaMemcpyDeviceToHost);
    for (auto& v : ho) v /= total;
    for (auto& v : hx) v /= total;
    int wh[2] = {P.w, P.h};
    file.write((char*)wh, 8);
    file.write((char*)ho.data(), ho.size() * 4);
    file.write((char*)hx.data(), hx.size() * 4);
  }
  printf("%d x %d, %d samples\n", P.w, P.h, total);
  return 0;
}
