// Radio's cassette, drawn in millimetres by one fragment shader. The reels are those of a real one:
// 4.76 cm of tape in a second, 16 µm thick, wound on hubs 42.5 mm apart. Longer tapes are thinner.
import {SHELL_HEIGHT as H, SHELL_WIDTH as W} from "/radio-art.js";

const SPEED = 47.6, THICK = 0.016, HUB = 11, WIDEST = 24.6;
const M = 7;                                            // the room around the shell
const LEFT = [28.95, 29.3], RIGHT = [71.45, 29.3], ROLL = 2.3, ROLL_L = [7.6, 56.2], ROLL_R = [92.8, 56.2];
const MARKS = 14;
/** How thick the winding is with so many seconds of tape on it, on a tape with a side of this length. */
function radius(seconds, side) {
  const thick = Math.min(THICK, (WIDEST * WIDEST - HUB * HUB) * Math.PI / (side * SPEED));
  return Math.sqrt(HUB * HUB + Math.max(0, seconds) * SPEED * thick / Math.PI);
}

const VERTEX = `attribute vec2 at; varying vec2 mm; uniform vec2 room;
void main(){ gl_Position = vec4(at, 0., 1.); mm = vec2((at.x * .5 + .5) * room.x, (.5 - at.y * .5) * room.y) - ${M}.; }`;

const FRAGMENT = `precision highp float;
varying vec2 mm;
uniform float px, aL, aR, rL, rR, lamp, marks[${MARKS}];
uniform vec2 light;
uniform vec3 hub, oxide, tint;
uniform vec4 segL, segR;
uniform sampler2D over, art;
const vec2 C = vec2(50.2, 31.9), CL = vec2(28.95, 29.3), CR = vec2(71.45, 29.3);
float fill(float d){ return clamp(.5 - d / px, 0., 1.); }
float box(vec2 p, vec2 c, vec2 h, float r){ vec2 q = abs(p - c) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float disc(vec2 p, vec2 c, float r){ return length(p - c) - r; }
float seg(vec2 p, vec4 s){ vec2 a = p - s.xy, b = s.zw - s.xy; return length(a - b * clamp(dot(a, b) / dot(b, b), 0., 1.)); }
float shell(vec2 p){ return box(p, C, vec2(50.2, 31.9), 2.6); }
/* The thicker part over the heads. */
float trap(vec2 p){ vec2 q = vec2(abs(p.x - 50.2), p.y); float side = dot(q - vec2(33.6, 63.8), normalize(vec2(13.4, 3.1))); return max(max(side, 50.4 - q.y), q.y - 70.); }
float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(float x){ float i = floor(x), f = fract(x); return mix(fract(sin(i * 91.7) * 4375.5), fract(sin((i + 1.) * 91.7) * 4375.5), f * f * (3. - 2. * f)); }
/* What the light does on the moulded shell: a height, its slope, and a soft window over the deck. */
float relief(vec2 p){
  float h = 1.5 * smoothstep(0., 1.5, -shell(p));
  h -= .55 * smoothstep(-.35, .35, -box(p, vec2(50.2, 31.), vec2(46.6, 28.1), 1.6));
  h += .9 * smoothstep(-.45, .45, -trap(p));
  h -= .7 * smoothstep(.7, -.2, min(disc(p, CL, 6.1), disc(p, CR, 6.1)));
  vec2 q = vec2(abs(p.x - 50.2), p.y);
  h -= .9 * smoothstep(.5, -.2, min(disc(q, vec2(23.4, 58.4), 2.7), box(q, vec2(11.6, 58.4), vec2(2.3), .8)));
  return h;
}
float window(vec2 r){ return smoothstep(.16, .34, -r.y) * smoothstep(.98, .8, -r.y) * smoothstep(.95, .6, abs(r.x - .12)); }
vec3 shine(vec3 n, vec2 p, float hard){
  vec3 l = normalize(vec3(light - p, 62.)), h = normalize(l + vec3(0., 0., 1.)), r = reflect(vec3(0., 0., -1.), n);
  return mix(vec3(1., .72, .42), vec3(1., .985, .96), lamp) * (pow(max(dot(n, h), 0.), hard) * .9 + window(r.xy) * .55) * mix(.35, 1., lamp) + vec3(.8, .88, 1.) * .1 * smoothstep(.2, .9, r.y);
}
/* One winding: thousands of edges, so the light lies across it as it does on a record. */
vec3 winding(vec2 p, vec2 c, float r, float turn, float full){
  vec2 v = p - c; float d = length(v), a = atan(v.y, v.x);
  float fine = noise(d * 9. + .25 * sin(a + turn)) * .5 + noise(d * 37. + .5 * sin(a + turn)) * .3 + noise(d * 2.1 + .15 * sin(a + turn)) * .4;
  vec2 to = normalize(light - c + vec2(0., -30.)), side = vec2(-to.y, to.x);
  float along = dot(v / max(d, .01), to), wedge = pow(abs(along), 22.) + .35 * pow(abs(dot(v / max(d, .01), normalize(side + to * .55))), 40.);
  vec3 col = oxide * (.55 + .5 * fine) + vec3(1., .93, .86) * wedge * (.1 + .24 * fine) * mix(.4, 1., lamp);
  col *= .72 + .28 * smoothstep(${HUB}., ${HUB}. + 5., d);
  if (full > .5) for (int i = 0; i < ${MARKS}; i++) if (marks[i] > ${HUB}. && marks[i] < r - .12) col = mix(col, hub * 1.05, .85 * smoothstep(px * .9 + .06, px * .2, abs(d - marks[i])));
  return col * mix(1., .5, smoothstep(r - .5, r, d)) * mix(.42, 1., lamp);
}
vec3 reel(vec2 p, vec2 c, float a, out float hole){
  vec2 v = p - c; float s = sin(a), k = cos(a); vec2 q = vec2(k * v.x + s * v.y, -s * v.x + k * v.y);
  float d = length(q), w = 1.04719755, t = mod(atan(q.y, q.x) + w * .5, w) - w * .5; vec2 f = d * vec2(cos(t), sin(t));
  hole = max(d - 4.9, -box(f, vec2(4.6, 0.), vec2(1.35, .62), .3));
  float e = .18, up = smoothstep(0., .9, hole), rim = smoothstep(.9, 0., abs(d - 10.2));
  vec3 n = normalize(vec3(-v / max(d, .01) * (smoothstep(1.3, 0., hole) * .9 - rim * .55), 1.));
  vec3 col = hub * (.5 + .5 * max(dot(n, normalize(vec3(-.3, -.75, 1.))), 0.)) * (.55 + .45 * up);
  /* Three long openings between the teeth's ring and the tape, and the clamp that holds its end. */
  float w3 = 2.0943951, t3 = mod(atan(q.y, q.x) + w3 * .5, w3) - w3 * .5; vec2 g = d * vec2(cos(t3), sin(t3));
  float arc = max(abs(d - 8.) - .62, abs(t3) - .62);
  col *= mix(1., .5, fill(arc)) ; col += hub * .16 * smoothstep(.35, 0., abs(arc));
  col *= mix(1., .62, smoothstep(px + .07, 0., abs(box(q, vec2(0., 10.2), vec2(2.1, 1.1), .2))));
  return (col + shine(n, p, 40.) * .22) * mix(.5, 1., lamp);
}
vec3 spindle(vec2 p, vec2 c, float a){
  vec2 v = p - c; float s = sin(a), k = cos(a); vec2 q = vec2(k * v.x + s * v.y, -s * v.x + k * v.y); float d = length(q);
  float w = 2.0943951, t = mod(atan(q.y, q.x) + w * .5, w) - w * .5; vec2 f = d * vec2(cos(t), sin(t));
  float pin = min(d - 2.3, box(f, vec2(2.6, 0.), vec2(1.1, .42), .2)), light1 = dot(v / 3., normalize(vec2(-.35, -.9)));
  return mix(vec3(.012), vec3(.36, .36, .37) * (.55 + .6 * light1) + .3 * smoothstep(.75, .2, d), fill(pin));
}
vec3 screw(vec2 p, vec2 c, float a, out float m){
  vec2 v = p - c; float s = sin(a), k = cos(a), d = length(v); vec2 q = abs(vec2(k * v.x + s * v.y, -s * v.x + k * v.y)); m = fill(d - 1.55);
  float slot = min(max(q.x - .26, q.y - .95), max(q.y - .26, q.x - .95)); vec3 n = normalize(vec3(v / 1.55 * .55, 1.));
  return mix(vec3(.47, .47, .48) * (.55 + .7 * max(dot(n, normalize(vec3(-.3, -.8, .8))), 0.)) + shine(n, p, 30.) * .4, vec3(.05), fill(slot)) * mix(.4, 1., lamp);
}
void main(){
  vec2 p = mm; float d = shell(p), inside = fill(d);
  float shade = .62 * exp(-pow(max(shell(p - vec2(0., 2.4)) + .5, 0.) / 3.1, 1.4));
  vec3 col = vec3(0.); float a = shade * (1. - inside);
  if (inside > 0.) {
    vec3 in_ = tint * .035; float thick = .55;
    /* The printed sheet behind the reels, with their shadow on it. */
    float sheet = fill(box(p, vec2(50.2, 27.2), vec2(46.4, 23.6), 1.2));
    vec3 paint = texture2D(art, p / vec2(100.4, 63.8)).rgb; paint *= paint;
    vec2 off = normalize(vec2(50.2, 31.) - light + vec2(0., 20.)) * 1.5;
    float dark = max(smoothstep(2.4, -.8, disc(p - off, CL, rL)), smoothstep(2.4, -.8, disc(p - off, CR, rR)));
    paint *= (1. - .68 * dark) * (.82 + .18 * smoothstep(50., 8., p.y)) * (1. - .45 * smoothstep(1.5, 0., -box(p, vec2(50.2, 27.2), vec2(46.4, 23.6), 1.2)));
    /* In the dark a small lamp behind the reels lights the sheet. */
    float behind = 1.5 * exp(-dot((p - vec2(50.2, 31.)) * vec2(.021, .036), (p - vec2(50.2, 31.)) * vec2(.021, .036)) * 1.6);
    in_ = mix(in_, paint * mix(vec3(1.18, .92, .7) * behind, vec3(1.), lamp), sheet); thick = mix(thick, 1., sheet);
    /* The way along the heads: guides, the shield with its spring and felt, the tape. */
    vec2 q = vec2(abs(p.x - 50.2), p.y);
    float plate = fill(box(p, vec2(50.2, 59.6), vec2(13.4, 2.1), .3)), spring = fill(abs(p.y - 60.1 + .35 * cos((p.x - 50.2) * .19)) - .2) * step(q.x, 9.4);
    in_ = mix(in_, vec3(.2, .2, .21) * (.7 + .3 * sin(p.x * .5 + 1.)) * mix(.4, 1., lamp), plate * .85); thick = mix(thick, 1., plate);
    in_ = mix(in_, vec3(.62, .33, .13), spring); in_ = mix(in_, vec3(.45, .4, .34) * (.8 + .3 * rnd(floor(p * 9.))), fill(box(p, vec2(50.2, 61.), vec2(1.9, .8), .2)));
    float roll = disc(q, vec2(42.6, 56.2), ${ROLL}), pins = min(disc(q, vec2(33.2, 60.2), .8), disc(q, vec2(17.6, 60.2), .8));
    vec2 rv = (q - vec2(42.6, 56.2)) / ${ROLL};
    in_ = mix(in_, hub * (.55 - .3 * rv.y - .35 * smoothstep(.55, .35, length(rv))) * mix(.4, 1., lamp), fill(roll)); thick = mix(thick, 1., fill(roll));
    in_ = mix(in_, vec3(.5) * mix(.25, 1., lamp), fill(pins)); thick = mix(thick, 1., fill(pins));
    float path = min(min(seg(p, segL), seg(p, segR)), seg(p, vec4(7.6, 61.9, 92.8, 61.9)));
    float bend = min(max(abs(disc(p, vec2(7.6, 56.2 + 3.4), 2.3)) , max(p.x - 7.6, 59.6 - p.y)), max(abs(disc(p, vec2(92.8, 56.2 + 3.4), 2.3)), max(92.8 - p.x, 59.6 - p.y)));
    path = min(path, bend);
    in_ = mix(in_, oxide * .9 + .05, fill(path - .17)); thick = mix(thick, 1., fill(path - .17));
    /* The two windings and their hubs. */
    float l = disc(p, CL, rL), r = disc(p, CR, rR), hl, hr;
    if (l < 1.) { in_ = mix(in_, winding(p, CL, rL, aL, 0.), fill(l)); thick = mix(thick, 1., fill(l)); }
    if (r < 1.) { in_ = mix(in_, winding(p, CR, rR, aR, 1.), fill(r)); thick = mix(thick, 1., fill(r)); }
    if (disc(p, CL, 11.5) < 0.) { in_ = mix(in_, reel(p, CL, aL, hl), fill(disc(p, CL, ${HUB}.))); in_ = mix(in_, spindle(p, CL, aL), fill(hl)); }
    if (disc(p, CR, 11.5) < 0.) { in_ = mix(in_, reel(p, CR, aR, hr), fill(disc(p, CR, ${HUB}.))); in_ = mix(in_, spindle(p, CR, aR), fill(hr)); }
    /* The shell over them. */
    float t = fill(trap(p)), e = .22;
    vec2 g = vec2(relief(p + vec2(e, 0.)) - relief(p - vec2(e, 0.)), relief(p + vec2(0., e)) - relief(p - vec2(0., e))) / (2. * e);
    vec3 n = normalize(vec3(-g * .95, 1.));
    col = in_; a = thick;
    float open = min(disc(p, CL, 5.7), disc(p, CR, 5.7));
    float clear = smoothstep(-.2, .2, open);
    col = mix(col, col * .9 + tint * (.035 + .055 * t) * mix(.3, 1., lamp), clear); a = mix(a, max(a, .62 + .2 * t), t);
    float rimmed = smoothstep(2.1, 0., -d); col += tint * .14 * rimmed * mix(.4, 1., lamp); a = max(a, .8 * rimmed);
    float through = min(disc(q, vec2(23.4, 58.4), 2.2), box(q, vec2(11.6, 58.4), vec2(1.9), .6));
    col = mix(col, vec3(.008), fill(through)); a = mix(a, 1., fill(through));
    vec3 s = shine(n, p, 120.) * clear;
    col += s * .85; a = max(a, clamp(dot(s, vec3(.5)), 0., 1.));
    /* Print and label lie on the shell. */
    vec4 ink = texture2D(over, p / vec2(100.4, 63.8)); vec3 paper = ink.rgb * ink.rgb;
    float grain = .97 + .05 * rnd(floor(p * 14.));
    col = mix(col, paper * grain * (.86 + .16 * smoothstep(60., -20., length(p - light) * .5)) * mix(vec3(.15, .125, .1), vec3(1.), lamp), ink.a); a = max(a, ink.a);
    float m; vec3 sc;
    sc = screw(p, vec2(4.6, 4.6), .5, m); col = mix(col, sc, m); a = max(a, m); sc = screw(p, vec2(95.8, 4.6), 1.1, m); col = mix(col, sc, m); a = max(a, m);
    sc = screw(p, vec2(4.6, 59.2), .2, m); col = mix(col, sc, m); a = max(a, m); sc = screw(p, vec2(95.8, 59.2), .8, m); col = mix(col, sc, m); a = max(a, m);
    sc = screw(p, vec2(50.2, 54.4), .35, m); col = mix(col, sc, m); a = max(a, m);
    /* A window of the room, lying across the plastic. */
    float way = p.x * .78 + p.y * .62 - (light.x * .5 + 10.);
    float glare = (smoothstep(-15., -14.2, way) * smoothstep(9.4, 8.6, way) + .6 * smoothstep(11.5, 12.1, way) * smoothstep(16.6, 16., way)) * (1. - .45 * smoothstep(0., 60., p.y));
    col += vec3(1.) * glare * .042 * mix(.35, 1., lamp) * clear; a = max(a, glare * .08);
    col = mix(vec3(0.), col, inside); a = mix(shade, a, inside);
  }
  gl_FragColor = vec4(pow(clamp(col, 0., 1.), vec3(.4545)) * 1., a);
  gl_FragColor.rgb *= a;
}`;

/** The straight piece of tape from a winding to its roller, on the outer side. */
function tangent([cx, cy], r, [px, py], pr, side) {
  const dx = px - cx, dy = py - cy, far = Math.hypot(dx, dy), turn = Math.acos(Math.min(1, (r - pr) / far)), base = Math.atan2(dy, dx), at = base + side * turn;
  return [cx + r * Math.cos(at), cy + r * Math.sin(at), px + pr * Math.cos(at), py + pr * Math.sin(at)];
}
const linear = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);

export class Tape {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext("webgl", {premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: "low-power"});
    if (!gl) throw new Error("WebGL is missing");
    const program = this.program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    this.places = {};
    this.turnL = this.turnR = 0;
    this.light = [30, -20];
    this.lamp = 1;
    this.side = 1800;            // seconds of tape on this side, and how far it is played
    this.at = 0;
    this.marks = [];             // where the songs on it begin
    this.units = {over: this.texture(0, "over"), art: this.texture(1, "art")};
  }
  uniform(name) { return this.places[name] ??= this.gl.getUniformLocation(this.program, name); }
  texture(unit, name) {
    const {gl} = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    gl.uniform1i(this.uniform(name), unit);
    return unit;
  }
  /** What is printed: "art" is the sheet behind the reels, "over" the label. */
  paint(name, picture) {
    const {gl} = this;
    gl.activeTexture(gl.TEXTURE0 + this.units[name]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  }
  dress({hub, oxide}) { for (const [name, hex] of Object.entries({hub, oxide, tint: "#dfe9ef"})) this.gl.uniform3fv(this.uniform(name), linear(hex)); }
  /** Move on by so many seconds of tape. */
  wind(seconds) {
    this.turnL -= seconds * SPEED / radius(this.side - this.at, this.side);
    this.turnR -= seconds * SPEED / radius(this.at, this.side);
  }
  draw() {
    const {gl, canvas, side} = this, scale = Math.min(1.75, devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
    if (!w) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    const left = radius(side - this.at, side), right = radius(this.at, side), whole = Math.PI * 2;
    gl.uniform2f(this.uniform("room"), W + 2 * M, H + 2 * M);
    for (const [name, value] of Object.entries({px: (W + 2 * M) / w, aL: this.turnL % whole, aR: this.turnR % whole, rL: left, rR: right, lamp: this.lamp})) gl.uniform1f(this.uniform(name), value);
    gl.uniform2fv(this.uniform("light"), this.light);
    gl.uniform4fv(this.uniform("segL"), tangent(LEFT, left, [ROLL_L[0], ROLL_L[1] + 3.4], ROLL, 1));
    gl.uniform4fv(this.uniform("segR"), tangent(RIGHT, right, [ROLL_R[0], ROLL_R[1] + 3.4], ROLL, -1));
    gl.uniform1fv(this.uniform("marks"), Float32Array.from({length: MARKS}, (_, i) => this.marks[i] ? radius(this.marks[i], side) : 0));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/** The same tape without WebGL: what is printed, and the two windings as discs. */
export class PlainTape {
  constructor(canvas) {
    this.canvas = canvas;
    this.pictures = {};
    this.side = 1800;
    this.at = this.turn = 0;
    this.light = [0, 0];
    this.lamp = 1;
  }
  paint(name, picture) { this.pictures[name] = picture; }
  dress(look) { this.look = look; }
  wind(seconds) { this.turn -= seconds * 3; }
  draw() {
    const {canvas, look, pictures, side} = this, w = Math.round(canvas.clientWidth * 1.5);
    if (!w || !look) return;
    if (canvas.width !== w) { canvas.width = w; canvas.height = Math.round(w * (H + 2 * M) / (W + 2 * M)); }
    const g = canvas.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.scale(w / (W + 2 * M), w / (W + 2 * M));
    g.translate(M, M);
    const disc = ([x, y], r, ink) => { g.fillStyle = ink; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    g.fillStyle = "#2a2c30";
    g.beginPath(); g.roundRect(0, 0, W, H, 2.6); g.fill();
    g.save();
    g.beginPath(); g.roundRect(3.8, 3.6, W - 7.6, 47.2, 1.2); g.clip();
    g.drawImage(pictures.art, 0, 0, W, H);
    g.restore();
    for (const [centre, seconds] of [[LEFT, side - this.at], [RIGHT, this.at]]) {
      disc(centre, radius(seconds, side), look.oxide);
      disc(centre, HUB, look.hub);
      disc(centre, 4.9, "#0a0a0b");
      for (let i = 0; i < 6; i++) { const a = this.turn + i * Math.PI / 3; disc([centre[0] + 4.4 * Math.cos(a), centre[1] + 4.4 * Math.sin(a)], .7, look.hub); }
    }
    g.drawImage(pictures.over, 0, 0, W, H);
    if (this.lamp < .5) { g.fillStyle = "rgb(0 0 0 / .45)"; g.beginPath(); g.roundRect(0, 0, W, H, 2.6); g.fill(); }
  }
}
