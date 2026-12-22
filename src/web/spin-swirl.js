// Spin's picture: a vortex behind the ingredients, always turning, lit by the sound that is on.
// One small shader, so it is there from the first moment and costs the graphics card little.
import {dice} from "/spin-words.js";

const KINDS = ["paint", "arcs", "trails", "water", "prism", "silk"];
// Four colours each: the ground, two bodies, and the light.
const COLOURS = {
  candy: ["#f3e4dc", "#2333c4", "#ff2f92", "#ffb640"], sky: ["#2a5fae", "#7fb4f0", "#ff9a52", "#ffe0a8"], ember: ["#05060f", "#4a63d8", "#ff9b57", "#ffe9d2"],
  lagoon: ["#06363f", "#1d8a99", "#7fe0dc", "#f2fffb"], neon: ["#04031c", "#2b2bff", "#e03bd8", "#ff7a50"], wine: ["#4d0620", "#8c1140", "#e0567e", "#ffd7dc"],
  acid: ["#050308", "#1a7d57", "#c13be0", "#e9f060"], lilac: ["#241a4a", "#7f6bd6", "#d7b4f2", "#fff3d8"], moss: ["#0d2016", "#3f7a48", "#c9b765", "#fbf4cf"], ink: ["#050507", "#3a3a5c", "#a9a4d8", "#ffffff"],
};
const LOOKS = {
  pop: ["paint", "candy"], citypop: ["arcs", "neon"], rnb: ["silk", "wine"], hiphop: ["paint", "acid"], lofi: ["arcs", "sky"], house: ["prism", "neon"], synthwave: ["trails", "neon"],
  rock: ["trails", "ember"], folk: ["silk", "moss"], jazz: ["silk", "ember"], funk: ["paint", "acid"], ambient: ["water", "lilac"], electronic: ["paint", "candy"], trap: ["paint", "neon"],
  boombap: ["arcs", "wine"], garage: ["prism", "neon"], techno: ["prism", "ink"], disco: ["arcs", "candy"], soul: ["silk", "wine"], blues: ["water", "sky"], metal: ["trails", "wine"],
  country: ["silk", "sky"], latin: ["paint", "wine"], cinematic: ["trails", "ink"], guofeng: ["water", "lagoon"], kpop: ["prism", "lilac"],
};

/** What a mix looks like: its strongest genre decides, its vibe lights or darkens it. */
export function lookOf(mix) {
  const [lead, second] = mix.parts.filter((one) => one.kind === "genre").sort((a, b) => b.level - a.level);
  const seed = [...mix.parts.map((one) => one.name).join()].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) >>> 0, 7);
  const roll = dice(seed), names = Object.keys(COLOURS);
  const [kind, colours] = LOOKS[lead?.name] || [KINDS[Math.floor(roll() * KINDS.length)], names[Math.floor(roll() * names.length)]];
  // A second genre colours the picture of the first.
  const other = second && second.level >= lead.level * .6 ? LOOKS[second.name]?.[1] : null;
  const [a, b, c, d] = COLOURS[colours];
  return {kind, colours: [a, b, other ? COLOURS[other][2] : c, d], seed: seed % 97, bright: .8 + .4 * mix.vibe.x, speed: .55 + .9 * (mix.vibe.y + mix.tempo / 4) / 2};
}

const VERTEX = `#version 300 es
void main(){ gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0.,1.); }`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size; uniform float centre,time,sound,seed,bright; uniform int kind; uniform vec3 a,b,c,d;
out vec4 colour;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)+seed*.013); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,w=.5; for(int i=0;i<5;i++){ s+=w*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.1; w*=.5; } return s; }
mat2 turn(float x){ return mat2(cos(x),-sin(x),sin(x),cos(x)); }
vec3 ramp(float x){ x=clamp(x,0.,1.)*3.; return x<1.?mix(a,b,x):x<2.?mix(b,c,x-1.):mix(c,d,x-2.); }
void main(){
  vec2 p=(gl_FragCoord.xy-vec2(.5,1.-centre)*size)*2./min(size.x,size.y);
  float r=length(p),angle=atan(p.y,p.x),beat=sound;
  vec3 o;
  if(kind==0){            // paint stirred in water
    vec2 q=turn(1.9*log(r+.12)-time*.16)*p*(1.15-.08*beat);
    vec2 w=vec2(fbm(q*1.3+time*.04),fbm(q*1.3+5.2-time*.03));
    float n=fbm(q*1.1+w*2.6);
    float edge=abs(fract(n*4.5)-.5);
    o=ramp(smoothstep(.22,.74,n));
    vec3 film=.5+.5*cos(6.283*(n*7.+vec3(0.,.33,.67)));
    o=mix(o,film*vec3(1.05,.9,1.1),smoothstep(.13,.02,edge)*.75);
    o=mix(o,b*.55,smoothstep(.03,.0,abs(n-.47))*.8);
  } else if(kind==1){     // rings of a record cut into arcs
    float ring=floor(r*6.5),inside=fract(r*6.5);
    float way=mod(ring,2.)*2.-1.,cuts=3.+floor(hash(vec2(ring,3.))*5.);
    float at=fract((angle+way*time*(.1+.22*hash(vec2(ring,9.))))/6.2832*cuts+hash(vec2(ring,1.)));
    float arc=smoothstep(0.,.03,at)*smoothstep(.72,.69,at)*smoothstep(.06,.14,inside)*smoothstep(.95,.87,inside);
    float shade=fract(inside*.9+at*.35+ring*.23);
    o=mix(a*(.75+.3*fbm(p*1.4+time*.05)),b,.35*smoothstep(1.9,.2,r));
    o=mix(o,ramp(.34+.66*shade)*(1.+.35*beat),arc*(.9-.2*smoothstep(1.4,2.2,r)));
  } else if(kind==2){     // lights drawn round in the dark
    o=a*(.5+.9*fbm(p*1.2+time*.03));
    for(int i=0;i<15;i++){ float f=float(i),h=hash(vec2(f,2.)),away=.22+f*.105;
      float wide=away*(1.+.16*sin(angle-h*6.283+time*.1*(h-.4)));
      float tail=fract((angle*(h>.35?1.:-1.)-time*(.25+.5*h)+h*6.283)/6.2832);
      float line=.0075/(abs(r-wide)+.0035+.014*(1.-tail))*exp(-abs(r-wide)*7.);
      o+=mix(b,mix(c,d,h),h)*line*pow(tail,2.6)*smoothstep(1.,.93,tail)*(1.5+1.3*beat); }
    o+=c*.11/(r*r*5.+.35);
  } else if(kind==3){     // water going round
    float s=angle+2.6*log(r+.08)-time*.22; vec2 e=vec2(cos(s),sin(s));
    float n=fbm(e*(1.6+r*1.8)+vec2(r*2.6-time*.12,r));
    float foam=pow(1.-abs(2.*fbm(e*2.6+vec2(r*5.-time*.2,-r*2.))-1.),7.);
    o=ramp(.12+.55*smoothstep(.2,.8,n)+.12*sin(s*2.));
    o=mix(o,d,foam*(.55+.5*beat)*smoothstep(.05,.5,r));
    o*=.55+.45*smoothstep(.0,.65,r);
  } else if(kind==4){     // a ring of split light
    float wob=.86+.05*sin(angle*2.+time*.5)+.03*sin(angle*5.-time*.8)+.05*beat; vec3 gap=vec3(r-wob*1.035,r-wob,r-wob*.965);
    vec3 glow=.022/(abs(gap)+.02)*(.65+.5*cos(angle-time*.35));
    o=a+b*.35*exp(-abs(r-wob)*2.6)+glow*glow*vec3(1.1,.75,1.2)+glow*c*.9;
    float fine=.5+.5*sin((r+.05*sin(angle*3.+time))*62.-time*2.2);
    o+=mix(b,c,.5+.5*sin(angle+time*.4))*fine*fine*smoothstep(.62,.1,r)*(.35+.9*beat);
    o+=.12*fbm(p*2.+time*.05)*b;
  } else {                // folded silk
    float s=angle*3.+7.5*log(r+.1)-time*.35+1.3*fbm(p*1.3+time*.04);
    float fold=.5+.5*sin(s),fine=.5+.5*sin(s*3.+r*5.);
    o=ramp(.08+.52*fold+.1*fine);
    o+=d*pow(fold,9.)*(.32+.5*beat);
    o*=.45+.65*smoothstep(0.,.8,r);
  }
  o=mix(o,o*o*(3.-2.*o),.25)*bright*(1.+.10*beat);
  o*=1.-.28*smoothstep(1.2,2.6,r);
  colour=vec4(o+(hash(gl_FragCoord.xy+time)-.5)*.025,1.);
}`;
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

export class Swirl {
  /** `sound()` is how loud it is now, 0 to 1. */
  constructor(box, sound = () => 0) {
    this.box = box;
    this.sound = sound;
    this.canvas = document.createElement("canvas");
    const gl = this.gl = this.canvas.getContext("webgl2", {antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: "low-power"});
    if (!gl) throw new Error("WebGL 2 is not available");
    const program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "shader");
    gl.useProgram(program);
    this.at = Object.fromEntries(["size", "centre", "time", "sound", "seed", "bright", "kind", "a", "b", "c", "d"].map((name) => [name, gl.getUniformLocation(program, name)]));
    this.canvas.addEventListener("webglcontextlost", () => { this.lost = true; });
    box.replaceChildren(this.canvas);
    this.centre = .5;
    this.clock = 0;
    this.loud = 0;
    this.scale = 1;
    this.times = [];
  }

  frame(look, width, height, clock, loud, centre) {
    const {gl, at, canvas} = this;
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    gl.viewport(0, 0, width, height);
    gl.uniform2f(at.size, width, height);
    for (const [name, value] of Object.entries({centre, time: clock, sound: loud, seed: look.seed, bright: look.bright})) gl.uniform1f(at[name], value);
    gl.uniform1i(at.kind, KINDS.indexOf(look.kind));
    ["a", "b", "c", "d"].forEach((name, index) => gl.uniform3fv(at[name], rgb(look.colours[index])));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** A still for the disc of a mix. */
  disc(look, target) {
    if (this.lost) return;
    const side = target.width;
    this.frame(look, side, side, 20 + look.seed, .3, .5);
    target.getContext("2d").drawImage(this.canvas, 0, 0);
    this.draw();
  }

  /** The mix that is on. The change itself happens while the picture is out of focus. */
  show(look) {
    if (JSON.stringify(look) === JSON.stringify(this.wanted)) return;
    this.wanted = look;
    clearTimeout(this.changing);
    if (!this.look) { this.look = look; this.draw(); return; }
    this.box.dataset.changing = "true";
    this.changing = setTimeout(() => { this.look = this.wanted; this.box.dataset.changing = "false"; this.draw(); }, 450);
  }

  draw() {
    if (!this.look || this.lost) return;
    const {clientWidth, clientHeight} = this.box;
    if (!clientWidth || !clientHeight) return;
    // It is soft by nature: 640 pixels on the shorter side are plenty.
    const fit = Math.min(1.5, 640 / Math.min(clientWidth, clientHeight)) * this.scale;
    this.frame(this.look, Math.round(clientWidth * fit), Math.round(clientHeight * fit), this.clock, this.loud, this.centre);
  }

  /** Turning, or resting where nobody sees it. `still` keeps one picture for those who want no motion. */
  run(going, still = false) {
    const turning = going && !still && !this.lost;
    if (still && going) this.draw();
    if (this.turning === turning) return;
    this.turning = turning;
    if (!turning) return;
    let last = 0;
    const step = (now) => {
      if (!this.turning || this.lost) return;
      requestAnimationFrame(step);
      if (now - last < 1000 / 30 - 4) return;
      const gone = last ? Math.min(.1, (now - last) / 1000) : 0;
      if (last && !document.hidden) this.times.push(now - last);
      last = now;
      const loud = this.sound();
      this.loud += (loud - this.loud) * (loud > this.loud ? .5 : .12);
      this.clock += gone * (this.look?.speed ?? 1) * (.5 + 1.1 * this.loud);
      this.draw();
      if (this.times.length >= 60) {        // fewer pixels when the graphics card is busy making songs
        const middle = this.times.sort((a, b) => a - b)[30];
        this.times = [];
        if (middle > 45 && this.scale > .4) this.scale -= .2;
      }
    };
    requestAnimationFrame(step);
  }
}
