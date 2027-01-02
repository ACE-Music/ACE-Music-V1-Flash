// Spin's other pictures, beside the vortex: five fractals. They stream on and hear the music by the
// rules of spin-swirl.js, and take their colours from the mix. What the hand makes of one is its
// shape (spin-shape.js): how many mirrors, how it is twisted, how deep, how it was drawn about,
// turned and sized. Every picture is worked out for one moment, so it stays sharp at any size and
// depth; what is finer than a pixel is evened out over the last pictures, each moved on to where it
// is now. Only the picture that is on is compiled. Another one comes up through what was seen last.
import {LEAST, SHAPE} from "/spin-mix.js";
import {COLOURS, PLAIN, STILL, Swirl, VERTEX, rgb, ripple} from "/spin-swirl.js";

const {PI, cos, sin, sqrt, exp, log, floor, hypot, min, max} = Math;
const between = (x, low, middle, high) => x < .5 ? low + (middle - low) * 2 * x : middle + (high - middle) * (2 * x - 1);

// What all of them share. Light is added up as it is in nature; FINISH makes it a picture for a screen.
const COMMON = `#version 300 es
precision highp float; precision highp int;
uniform vec2 size,form,jitter; uniform vec4 view,fronts,forces; uniform vec2 gone; uniform float centre,time,spin,bass,mid,high,energy,sway,folds,twist,deep; uniform vec3 a,b,c,d;
layout(location=0) out vec4 colour; layout(location=1) out vec2 moved;
mat2 rot(float x){ float s=sin(x),c=cos(x); return mat2(c,s,-s,c); }
vec2 mul(vec2 p,vec2 q){ return vec2(p.x*q.x-p.y*q.y,p.x*q.y+p.y*q.x); }
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 ramp(float x){ x=clamp(x,0.,1.)*3.; return x<1.?mix(a,b,smoothstep(0.,1.,x)):x<2.?mix(b,c,smoothstep(0.,1.,x-1.)):mix(c,d,smoothstep(0.,1.,x-2.)); }
// The waves of the drum hits at a depth (log of the radius), as in the vortex.
float wave(float l){ vec4 x=l-fronts; return dot(exp(-x*x*mix(vec4(5.),vec4(26.),step(0.,x))),forces); }
// A point of the picture, 1 from its middle to the nearer edge; then as somebody turned, sized and moved it.
vec2 place(vec2 at){ return (at-vec2(.5,1.-centre)*size)*2./min(size.x,size.y); }
vec2 seen(vec2 p){ p+=.06*vec2(sin(time*.11)+.6*sin(time*.047),cos(time*.137)+.6*cos(time*.059)); return mat2(view.x,view.y,-view.y,view.x)*p*(1.-.016*sway); }
vec2 mirrored(vec2 p){ if(folds<2.) return p; float part=3.14159265/folds,x=atan(p.y,p.x)+1.5707963; x=abs(mod(x+part,2.*part)-part)-1.5707963; return length(p)*vec2(cos(x),sin(x)); }
// How far, in pixels, what is seen at p has come since the last picture, where it was at q.
vec2 came(vec2 p,vec2 q){ mat2 j=mat2(dFdx(p),dFdy(p)); float d=determinant(j); return abs(d)<1e-14?vec2(0.):clamp(inverse(j)*(p-q),-90.,90.); }
`;

// ---- Kaleidoscope ----
// Three mirrors in a space where they never stop: enamel between their pictures, gold along the
// joints. The hand moves the point all joints start from, and the pattern becomes another one.
const KALEIDO = `uniform mat3 stand,back; uniform vec3 mirror2,mirror3,cut1,cut2,cut3,spot,mids[3];
float by(vec3 x,vec3 n){ return dot(x.xy,n.xy)-x.z*n.z; }
float ash(float x){ return log(abs(x)+sqrt(x*x+1.))*sign(x); }
float far_(vec3 x,vec3 n){ float h=max(-by(x,n),1.); return log(h+sqrt(h*h-1.)); }
void main(){
  vec2 raw=place(gl_FragCoord.xy+jitter),p=seen(raw)*.84; float px=2./min(size.x,size.y)*length(view.xy)*.84,r0=length(raw);
  float l=log(r0+.0001),lit=wave(l); p*=rot(-twist*l)*pow(r0+.0001,deep-1.)*(1.-.02*lit);
  float q=dot(p,p); if(q>1.){ p/=q; px/=q; q=1./q; }          // beyond the edge of that space: its picture in the edge
  q=min(q,.99999); float fine=(1.-q)*.5/px; vec3 x=vec3(2.*p,1.+q)/(1.-q),was=back*x; moved=came(p,was.xy/(1.+was.z));
  x=stand*x; float turns=0.;
  for(int i=0;i<40;i++){ float d; bool still=true; if(x.y<0.){ x.y=-x.y; turns+=1.; still=false; }
    d=by(x,mirror2); if(d<-1e-5){ x-=2.*d*mirror2; turns+=1.; still=false; } d=by(x,mirror3); if(d<-1e-5){ x-=2.*d*mirror3; turns+=1.; still=false; } if(still) break; }
  // Which pane: about the middle of the many-sided one, of a corner, or of a side.
  float e1=ash(by(x,cut1)),e2=ash(by(x,cut2)),e3=ash(by(x,cut3)); int kind=e1>0.&&e2<0.?0:e2>0.&&e3<0.?1:2;
  float line=kind==0?min(e1,-e2):kind==1?min(e2,-e3):min(e3,-e1),far=far_(x,mids[kind]),bead=far_(x,spot);
  vec2 g1=vec2(dFdx(e1),dFdy(e1)),g2=vec2(dFdx(e2),dFdy(e2)),g3=vec2(dFdx(e3),dFdy(e3)),in_=kind==0?(e1<-e2?g1:-g2):kind==1?(e2<-e3?g2:-g3):(e3<-e1?g3:-g1),away=vec2(dFdx(far),dFdy(far)),top=normalize(vec2(-.55,.83)); in_/=length(in_)+1e-9; away/=length(away)+1e-9;
  float aim=dot(away,top),ll=log(r0+.25);
  // Enamel over a ground cut in rays: a fan of light that turns with the pane, bright again on the far side, where a stone gathers it.
  vec3 hue=kind==0?mix(c,ramp(.62+.3*sin(ll*1.9+time*.06)),.5):kind==1?mix(b,c,.12+.12*sin(ll*2.3-time*.05)):mix(a,b,.35);
  float fan=pow(aim*aim,3.),dome=1.-exp(-line*7.),rays=.5+.5*cos(atan(x.y,x.x)*max(folds,3.)*6.);
  float groove=smoothstep(3.,12.,fine*far*.16)*(kind==0?1.:0.);
  hue*=hue*.45+.62; vec3 o=hue*(.03+.07*dome+.78*fan*(.35+.65*dome)*(1.-.35*groove*rays)+.16*groove*rays*(.5+.5*aim));
  o+=mix(hue,d,.3)*pow(max(-aim,0.),2.)*exp(-pow((line-.10)*13.,2.))*.55;
  o+=hue*lit*(.35+1.3*dome*(.4+.6*fan));
  o+=mix(d,vec3(1.),.4)*pow(max(dot(-in_,top),0.),3.)*exp(-pow((line-.085)*34.,2.))*.5;       // the lamp on the edge of the dome
  // A second, thinner wire inside the large pane.
  float wide=.022,wire=abs(line-.25); if(kind==0) { float w=smoothstep(.7,-.7,(wire-.006)*fine)*smoothstep(1.,3.,fine*.02); o=mix(o,mix(c,d,.8)*(.25+.5*max(dot(-in_,top),0.)),w*.8); }
  o*=.25+.75*smoothstep(0.,.09,line-wide);
  float t=clamp(line/wide,0.,1.),gold=smoothstep(.7,-.7,(line-wide)*fine); vec3 n=vec3(-in_*t,sqrt(1.-t*t)); float g=dot(n,normalize(vec3(top,.75)));
  vec3 metal=mix(c,d,.82); o=mix(o,metal*(.05+.35*max(g,0.)*max(g,0.)+1.3*pow(max(g,0.),14.)+.18*pow(max(-dot(n.xy,top),0.),3.)+.5*lit),gold);
  // And a pearl where the joints meet.
  float round_=.062; vec2 up=vec2(dFdx(bead),dFdy(bead)); up/=length(up)+1e-9; t=clamp(bead/round_,0.,1.); n=vec3(up*t,sqrt(1.-t*t)); g=dot(n,normalize(vec3(top,.9)));
  o*=1.-.5*exp(-max(bead-round_,0.)*26.);
  o=mix(o,mix(d,vec3(1.),.25)*(.05+.5*max(g,0.)*max(g,0.)+1.2*pow(max(g,0.),40.)+.8*lit)+c*.14*max(-dot(n.xy,top),0.),smoothstep(.7,-.7,(bead-round_)*fine));
  o=mix(ramp(.6)*(.10+.5*lit+.08*energy)+mix(c,d,.6)*exp(-fine*.55)*(.9+.8*lit),o,smoothstep(2.,11.,fine));
  o*=.45+.55*smoothstep(0.,.5,r0);
  colour=vec4(o,1.);
}`;
// A point of that space is three numbers, a mirror too, and a way through it a matrix by rows.
const by = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[1] * b[0] - a[0] * b[1]];
const unit = (a) => { const size = sqrt(Math.abs(by(a, a))); return a.map((one) => one / size); };
const above = (a) => unit(a[2] < 0 ? a.map((one) => -one) : a);
const after = (a, b) => a.map((_, at) => { const row = at - at % 3, column = at % 3; return a[row] * b[column] + a[row + 1] * b[column + 3] + a[row + 2] * b[column + 6]; });
const columns = (m) => [0, 1, 2].flatMap((at) => [m[at], m[at + 3], m[at + 6]]);
const walk = (x, y) => { const far = hypot(x, y) || 1e-9, c = Math.cosh(far), s = Math.sinh(far), u = x / far, v = y / far; return [1 + (c - 1) * u * u, (c - 1) * u * v, s * u, (c - 1) * u * v, 1 + (c - 1) * v * v, s * v, s * u, s * v, c]; };
const spun = (x) => [cos(x), -sin(x), 0, sin(x), cos(x), 0, 0, 0, 1];
/** The mirrors when `folds` of them meet in a point, the cuts between the panes and the middles of these. */
function mirrors({folds, form}) {
  const corner = {3: 8, 4: 6, 5: 5, 6: 4, 7: 4}[folds] ?? 3, c = cos(PI / corner) / sin(PI / folds);
  const one = [0, 1, 0], two = [sin(PI / folds), -cos(PI / folds), 0], three = [-c, 0, -sqrt(c * c - 1)];
  const mids = [[0, 0, 1], above(cross(two, three)), above(cross(one, three))];
  const x = .5 + .46 * form[0], y = .5 + .46 * form[1], share = [1.15 - x, .15 + x * y, .15 + x * (1 - y)];
  const spot = above(mids[0].map((_, at) => mids.reduce((sum, mid, index) => sum + mid[at] * share[index], 0)));
  const cut = (mirror, inside) => { const line = unit(cross(spot, mirror)); return by(line, inside) < 0 ? line.map((v) => -v) : line; };
  return {one, two, three, spot, mids, cuts: [cut(one, mids[0]), cut(two, mids[1]), cut(three, mids[2])]};
}
const KALEIDO_WAY = {
  begin: ({flow, spin}) => ({stand: after(walk(.5 * cos(flow), .5 * sin(flow)), spun(spin)), back: spun(0), heading: 0}),
  move(way, far, turn, shape) {
    const {one, two, three} = mirrors(shape);
    way.heading += far * .3;
    way.back = after(walk(far * cos(.6 + sin(way.heading)), far * sin(.6 + sin(way.heading))), spun(turn));
    let stand = after(way.stand, way.back);
    // The pictures in the mirrors are all alike, so one never needs to be far from the first.
    for (let count = 0; count < 24; count++) {
      const mirror = [one, two, three].find((wall) => by([stand[2], stand[5], stand[8]], wall) < -1e-6);
      if (!mirror) break;
      stand = after([0, 1, 2].flatMap((row) => [0, 1, 2].map((column) => Number(row === column) - 2 * mirror[row] * mirror[column] * (column === 2 ? -1 : 1))), stand);
    }
    // Rounding must not add up.
    const z = above([stand[2], stand[5], stand[8]]); let x = [stand[0], stand[3], stand[6]], y = [stand[1], stand[4], stand[7]];
    x = unit(x.map((v, at) => v + by(x, z) * z[at])); const across = by(y, x), deep = by(y, z); y = unit(y.map((v, at) => v - across * x[at] + deep * z[at]));
    way.stand = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
  },
  set(gl, at, way, shape) {
    const {two, three, spot, mids, cuts} = mirrors(shape);
    for (const [name, value] of Object.entries({mirror2: two, mirror3: three, cut1: cuts[0], cut2: cuts[1], cut3: cuts[2], spot, mids: mids.flat()})) gl.uniform3fv(at[name], value);
    gl.uniformMatrix3fv(at.stand, false, columns(way.stand));
    gl.uniformMatrix3fv(at.back, false, columns(way.back));
  },
};

// ---- Canyon ----
// A Julia set cut out of sheets of paper: where the count of steps to the far side changes, one
// sheet ends and the next lies deeper. The eye goes down to a point that the steps leave where it
// is. About such a point the set is its own picture, smaller and turned by the same each time, so
// the way down has no end, and no number ever becomes too small. The hand chooses the set.
const CANYON = `uniform vec2 root,start; uniform vec4 steps; uniform float deeper;
void main(){
  vec2 raw=place(gl_FragCoord.xy+jitter),p=mirrored(seen(raw)); float r0=length(p)+1e-4,l=log(r0),lit=wave(l); p*=rot(-twist*l); p*=pow(r0,deep-1.)*(1.-.03*lit);
  float px=2./min(size.x,size.y)*length(view.xy);
  vec2 w=mul(p,start),w2=mul(w,w),z=w+mul(steps.xy,w2)+mul(steps.zw,mul(w2,w)),dz=start; float n=0.,q=0.,near=9.; vec2 v;
  vec2 mark=vec2(9.); for(int i=0;i<170;i++){ v=z+root*.5; q=dot(v,v); near=min(near,dot(z,z)); if(q>4e3) break; dz=mul(dz,root+2.*z); z=mul(z,root+z); n+=1.;
    if((i&15)==15){ vec2 e=z-mark; if(dot(e,e)<1e-9) break; mark=z; } }       // it goes round and round: inside
  float m=sqrt(q),lm=log(m),band=m*lm/length(dz)/px*.693*pow(r0,1.-deep);      // the width of a sheet here, in pixels
  float level=n-log2(lm/log(63.)),id=floor(level),f=level-id;
  vec2 g=vec2(v.x*dz.x+v.y*dz.y,v.y*dz.x-v.x*dz.y); g=-normalize(vec2(dot(g,dFdx(p)),dot(g,dFdy(p)))+1e-12);     // the way in, on the screen
  vec3 o;
  float tone=.5+.5*sin(id*.55+deeper);
  if(q<=4e3){ float deepest=sqrt(near); float ring=.5+.5*sin(log(near+1e-4)*2.6+time*.15); o=mix(a*.7,ramp(.14+.5*ring),.16+.34*ring*ring)*(.3+.7*smoothstep(0.,.5,deepest))+mix(b,c,ring)*lit*.16; }
  else {
    float from=f*band,to=(1.-f)*band,toward=dot(g,normalize(vec2(.55,-.83)));
    vec3 sheet=ramp(.1+.86*tone); sheet*=.5+.5*smoothstep(0.,1.,f);
    // The sheet above throws a shadow, longest on the side away from the lamp; the cut edge of this one takes the light.
    float soft=mix(7.,34.,max(toward,0.))*(size.y/900.); sheet*=1.-.78*exp(-from/soft);
    sheet*=1.+.35*toward*exp(-to/18.);
    sheet+=mix(sheet,d,.55)*(.55+.45*max(-toward,0.))*exp(-to*to*.5)*.9*smoothstep(3.,9.,band);
    sheet*=1.+1.5*lit;
    vec3 lace=mix(ramp(.1+.86*tone),mix(c,d,.5),.6)*(.34+.4*energy*(.4+bass)+1.2*lit);          // where the sheets are finer than the eye
    lace=mix(mix(a,b,.3)*.5+c*(.03+.22*lit),lace,smoothstep(.12,1.6,band));                     // and finer still: the dark ground of the gorge
    o=mix(lace,sheet,smoothstep(1.5,9.,band));
  }
  o*=.25+.75*smoothstep(.0,.55,r0);
  colour=vec4(o*.8,1.); moved=came(p,rot(gone.y)*p*exp(-gone.x));
}`;
/** How the set turns (`angle`) and shrinks (`step`, a logarithm) towards the point. */
const canyon = ({form: [x, y]}) => ({angle: 2 * PI * (.27 + .21 * x), step: between(.5 + .5 * y, .085, .15, .3)});
const CANYON_WAY = {
  begin: ({flow, spin}) => ({far: flow % 1, turn: spin, tone: flow}),
  move(way, far, turn, shape) {
    const {angle, step} = canyon(shape);
    way.far += far / step;
    way.turn += turn;
    for (; way.far >= 1; way.far--) { way.turn += angle; way.tone += .55; }
    for (; way.far < 0; way.far++) { way.turn -= angle; way.tone -= .55; }
  },
  set(gl, at, way, shape) {
    const {angle, step} = canyon(shape), root = [exp(step) * cos(angle), exp(step) * sin(angle)], size = .06 * exp(-way.far * step);
    const times = ([x, y], [u, v]) => [x * u - y * v, x * v + y * u], over = ([x, y], [u, v]) => { const whole = u * u + v * v; return [(x * u + y * v) / whole, (y * u - x * v) / whole]; };
    // Near the point the steps are as good as a turn and a growth; these two terms are what is left.
    const square = times(root, root), cube = times(square, root), second = over([1, 0], [square[0] - root[0], square[1] - root[1]]), third = over([2 * second[0], 2 * second[1]], [cube[0] - root[0], cube[1] - root[1]]);
    gl.uniform2fv(at.root, root);
    gl.uniform2f(at.start, size * cos(way.turn), size * sin(way.turn));
    gl.uniform4f(at.steps, ...second, ...third);
    gl.uniform1f(at.deeper, way.tone % (2 * PI));
  },
};

// ---- Temple ----
// A flight through space that is folded back at the walls of a box and turned inside out about a
// ball, six times over. One lamp hangs ahead. The hand makes the halls wider and higher.
const TEMPLE = `uniform float way,ball; uniform vec3 box;
float map(vec3 p){ float tube=.13-length(p.xy); float s=1.; p=p.zxy+vec3(0.,box.yz); p.xy=mod(p.xy+box.xy,2.*box.xy)-box.xy;
  for(int i=0;i<6;i++){ p=2.*clamp(p,-box,box)-p; float k=max(ball/dot(p,p),1.); p*=k; s*=k; }
  float e=length(p.xy); return max(abs(e*p.z)/sqrt(dot(p,p))*.5/s-.0008,tube); }
// What a place is made of: how near it came to the middle and to the axes while it was folded.
vec4 made(vec3 p){ vec4 t=vec4(9.); p=p.zxy+vec3(0.,box.yz); p.xy=mod(p.xy+box.xy,2.*box.xy)-box.xy;
  for(int i=0;i<6;i++){ p=2.*clamp(p,-box,box)-p; float q=dot(p,p); t=min(t,vec4(abs(p),q)); p*=max(ball/q,1.); } return t; }
void main(){
  vec2 raw=place(gl_FragCoord.xy+jitter),q=mirrored(seen(raw))*rot(spin);
  vec3 eye=vec3(0.,0.,way),ray=normalize(vec3(q,1.05/deep)); float bend=twist*.5;
  float px=2./min(size.x,size.y)*length(view.xy)/1.05*deep,t=.03,dist=0.; int i=0; const float END=14.;
  vec3 at; for(;i<60;i++){ at=eye+ray*t; at.xy*=rot(bend*t); dist=map(at); if(dist<px*t*.7||t>END) break; t+=dist; }
  vec4 orb=made(at); vec3 glow=mix(c,d,.45),o=vec3(0.);
  float front=0.; for(int k=0;k<4;k++){ float x=t-(.9-fronts[k]*2.6); front+=exp(-x*x*2.2)*forces[k]; }
  float end=exp(-dot(q,q)*16.)+.25*exp(-dot(q,q)*3.);
  if(t<END){ vec2 e=vec2(1,-1)*max(px*t*.8,.0006); vec3 n=normalize(e.xyy*map(at+e.xyy)+e.yyx*map(at+e.yyx)+e.yxy*map(at+e.yxy)+e.xxx*map(at+e.xxx));
    float ao=1.; for(float h=.02;h<.3;h*=2.2){ ao-=max(h-map(at+n*h)*1.6,0.)*1.5; } ao=clamp(ao,0.,1.); ao*=mix(.25,1.,smoothstep(0.,.45,orb.w));
    // One lamp hangs ahead, where the way goes; from the sides comes the light of another colour.
    vec3 lamp=vec3(0.,0.,eye.z+2.3)-at; float near=dot(lamp,lamp); lamp/=sqrt(near);
    float cut=pow(clamp(1.-orb.x*1.6,0.,1.),4.);
    vec3 skin=mix(mix(b,c,smoothstep(.15,1.,orb.w)),d,.9*cut);
    float face=max(dot(n,lamp),0.),shine=pow(max(dot(reflect(ray,n),lamp),0.),30.),rim=pow(1.-max(-dot(n,ray),0.),3.);
    o=skin*glow*face*(5.5/(.25+near*near*1.3+near))*(.8+.5*energy*bass)*ao;
    o+=skin*mix(b,c,.25)*(.5*max(dot(n,normalize(vec3(.6,.7,-.4))),0.)+.14)*ao+b*rim*.5*ao;
    o+=glow*shine*2./(.3+near)*ao;
    o+=mix(skin,glow,.3)*front*(.35+1.6*face)*ao*.8;
  }
  // The air between: dark at the sides, bright where the way ends.
  float mist=1.-exp(-t*t*.022-t*.02); vec3 air=mix(mix(a,b,.35)*.3,glow*(.6+.6*energy*(.5+bass)),end);
  o=mix(o,air,t<END?mist:1.);
  o*=.2+.8*smoothstep(.0,1.5,t);
  float back=length(vec3(at.xy,at.z-eye.z+gone.x)); vec2 was=t<END?(at.xy*rot(bend*back))/(at.z-eye.z+gone.x)*1.05/deep:q;
  colour=vec4(o,1.); moved=came(q,was*rot(-gone.y));
}`;
const WIDE = .92;
const TEMPLE_WAY = {set(gl, at, way, {form: [x, y]}) { gl.uniform3f(at.box, WIDE, .91 + .15 * x, .90 + .15 * y); gl.uniform1f(at.ball, 1.05); gl.uniform1f(at.way, way.far % (2 * WIDE)); }};

// ---- Pearls ----
// Circles that touch, and a smaller one in every gap, without an end. A circle is four numbers, and
// the one in a gap follows from its three neighbours by adding (Descartes). Coxeter's spiral, where
// any four in a row touch each other, makes the way into the depth endless. Each pearl mirrors the
// others. The hand draws the far end of the spiral into the picture.
const GROWTH = (1 + sqrt(5)) / 2 + sqrt((1 + sqrt(5)) / 2), ROUND = Math.acos(-2 / (1 + sqrt(5))), REACH = hypot(GROWTH * cos(ROUND) - 1, GROWTH * sin(ROUND)) / (1 + GROWTH);
const PEARLS = `const float ROUND=${ROUND}; uniform mat4 rings; uniform vec4 from;
float meet(vec4 x,vec4 v){ return dot(x.xy,v.xy)-.5*(x.z*v.w+x.w*v.z); }
// The tone of a pearl follows from where it lies on the spiral, so it keeps it all the way from the depth to the eye.
float tone(vec4 w){ vec2 u=w.xy-form*w.z; float along=.5*log(w.z/(w.w-2.*dot(form,w.xy)+dot(form,form)*w.z))*from.w-from.x,x=atan(u.y,u.x)-from.y-along*ROUND; return fract(.382*(along-from.z)+.31*sin(x)+.23*sin(2.*x+1.)); }
// The pearl a point lies in: where it is (xy), how large (z) and its tone (w); z is 0 in a gap.
vec4 pearl(vec2 p,float least){
  mat4 w=rings; vec4 x=vec4(p,dot(p,p),1.),b=vec4(meet(x,w[0]),meet(x,w[1]),meet(x,w[2]),meet(x,w[3]));
  for(int i=0;i<26;i++){
    int k=b.x>0.?0:b.y>0.?1:b.z>0.?2:b.w>0.?3:-1;
    if(k>=0) return vec4(w[k].xy/w[k].w,1./w[k].w,tone(w[k]));
    k=b.x<b.y?(b.x<b.z?(b.x<b.w?0:3):(b.z<b.w?2:3)):(b.y<b.z?(b.y<b.w?1:3):(b.z<b.w?2:3));
    w[k]=2.*(w[0]+w[1]+w[2]+w[3])-3.*w[k];
    b[k]=2.*dot(b,vec4(1.))-3.*b[k];
    if(w[k].w*least>1.) break;
  }
  return vec4(0.);
}
// The other end of the spiral, drawn into the picture.
vec2 bent(vec2 p,vec2 by){ float q=dot(p,p); return (p+by*q)/(1.+2.*dot(by,p)+dot(by,by)*q); }
void main(){
  vec2 raw=place(gl_FragCoord.xy+jitter),p=mirrored(seen(raw));
  float r0=length(p),l=log(r0+.0001); p*=rot(-twist*l)*pow(r0+.0001,deep-1.);
  float px=2./min(size.x,size.y)*length(view.xy); mat2 lean=folds<2.?rot(-atan(view.y,view.x)+twist*l):mat2(1.);      // the lamp stays where it is when the picture is turned
  moved=came(p,bent(rot(-gone.y)*bent(p,-form)*exp(-gone.x),form)); vec3 o=vec3(0.),through=vec3(1.);
  for(int bounce=0;bounce<3;bounce++){
    vec4 one=pearl(p,px*.8);
    float lit=wave(log(length(one.z>0.?one.xy:p)+.02));
    if(one.z==0.){ o+=through*ramp(.6)*(.03+.2*lit); break; }
    vec2 u=(p-one.xy)/one.z; float q=max(dot(u,u),1e-4); vec2 behind=one.xy+u*one.z/q; float wider=1./max(q,1e-3);
    // The one that holds all the others is a dark floor they stand on, and a very large one is on its way to be it.
    float away=abs(sqrt(q)-1.)*abs(one.z),flat_=one.z<0.?1.:1.-smoothstep(.01,.4,1./one.z),glass=(.05+.6*exp(-away*3.))*clamp(away/px,0.,1.); vec3 ground=mix(a,b,.25)*.25*exp(-away*1.5);
    if(flat_==1.){ o+=through*ground; through*=glass; p=behind; px*=wider; continue; }
    float z=sqrt(max(1.-q,0.)),fine=abs(one.z)/px,rim=1.-sqrt(q);
    vec3 n=vec3(u*lean,z),body=ramp(.16+.8*one.w),next=ramp(fract(one.w+.37)*.8+.1);
    // Lacquer: its own colour where the lamp is, another one from the far side, and a light from inside on the beat.
    float face=dot(n,normalize(vec3(-.5,.62,.6))),fall=max(face,0.),back=max(dot(n,normalize(vec3(.62,-.72,.1))),0.);
    vec3 m=body*(.02+.75*fall*fall*fall+.06*z)+next*back*back*.5;
    m+=body*lit*(.12+.9*z*z);
    // What it mirrors of the room: one large window, and a strip along its lower side.
    vec3 g=vec3(2.*z*n.xy,2.*z*z-1.); vec2 pane=abs(g.xy-vec2(-.5,.62));
    float window=smoothstep(.34,.26,pane.x)*smoothstep(.27,.2,pane.y)*step(-.2,g.z)*(.55+.45*smoothstep(.02,.05,abs(pane.x-.02)));
    m+=mix(d,vec3(1.),.5)*(window*1.1+.22*smoothstep(.06,.0,abs(length(g.xy-vec2(.1,-.1))-.97))*smoothstep(.1,-.6,g.y));
    m+=mix(next,d,.5)*pow(1.-z,4.)*(.22+.5*max(n.y,0.)+.3*lit);
    float mirror=.05+.6*pow(1.-z,3.),edge=clamp(rim*fine,0.,1.),whole=smoothstep(.8,3.,fine);
    o+=through*mix(mix(body*(.16+.6*lit),m*(1.-mirror)*edge*smoothstep(0.,.055,rim+.012),whole),ground,flat_);
    through*=mix(mirror*edge*whole*mix(body*1.3,vec3(1.),.45),vec3(glass),flat_);
    if(max(through.x,max(through.y,through.z))<.015) break;
    p=behind; px*=wider;
  }
  o*=.16+.84*smoothstep(.0,.6,r0);
  colour=vec4(o,1.);
}`;
const PEARLS_WAY = {set(gl, at, way, {form: [x, y]}) {
  const step = log(GROWTH), past = floor(way.far / step), size = exp(way.far - past * step), turn = way.turn - past * ROUND, rings = [];
  for (let place = -1; place < 3; place++) {
    const from = size * GROWTH ** place, u = from * cos(place * ROUND + turn), v = from * sin(place * ROUND + turn), r = REACH * from, ring = [u / r, v / r, (u * u + v * v - r * r) / r, 1 / r];
    rings.push(ring[0] + x * ring[2], ring[1] + y * ring[2], ring[2], ring[3] + 2 * (x * ring[0] + y * ring[1]) + (x * x + y * y) * ring[2]);
  }
  gl.uniformMatrix4fv(at.rings, false, rings);
  gl.uniform4f(at.from, log(size) / step, turn % (2 * PI), past % 1000, 1 / step);
}};

// ---- Echo ----
// A pane that holds itself, smaller, turned and moved, and again in each of its corners. A pane
// follows the one around it a moment later, so a move of the hand runs down into the depth.
const ECHO = `uniform vec4 copies[32],first; uniform float phase;
// A pane with as many sides as there are mirrors, 1 from its middle to a corner: how far outside it a point is.
float part,low;
float pane(vec2 p){ float x=atan(p.x,p.y); x=abs(mod(x+part,2.*part)-part); vec2 q=length(p)*vec2(sin(x),cos(x))-vec2(low*tan(part),low); return (q.y>0.?length(vec2(max(q.x,0.),q.y)):q.y)-.1; }
vec3 tint(float level){ return ramp(.53+.44*sin(level*.36)); }
// A tube of light as wide as it is, or one pixel, and what it throws on the panes.
vec3 tube(float off,vec3 hue,float px){ float wide=.0095/px,line=off/px,thin=max(wide,.85); return min(wide/.85,1.)*(mix(hue,d,.45)*2.6*exp(-line*line/(thin*thin))+hue*(.07*exp(-off*8.)+.55*exp(-off*40.))); }
void main(){
  vec2 raw=place(gl_FragCoord.xy+jitter)-form*.6,p=mul(seen(raw),first.xy)+first.zw; float px=2./min(size.x,size.y)*length(view.xy)*length(first.xy);
  moved=came(raw,rot(-gone.y)*raw*exp(-gone.x)); part=3.14159265/folds; low=cos(part)-.1;
  vec3 o=vec3(0.); float keep=1.,r0=length(raw),lit=.5+1.1*wave(log(r0+.02));
  for(int i=0;i<32;i++){
    float level=float(i)-phase; o+=keep*lit*tube(abs(pane(p)),tint(level),px);
    vec4 t=copies[i]; float s=length(t.zw); vec2 q=mul(p-t.xy,vec2(t.z,-t.w))/(s*s); float beside=pane(q);
    if(beside<0.){ p=q; px/=s; keep*=.95; continue; }
    // Beside it, a small one in the corner that is near.
    vec3 next=tint(level+1.); float x=(floor(atan(p.x,p.y)/(2.*part))+.5)*2.*part; vec2 e=vec2(sin(x),cos(x)),z=p-e*.651; z=vec2(z.x*e.y-z.y*e.x,dot(z,e))/.3; float corner=pane(z);
    o+=keep*lit*tube(beside,next,px/s);
    if(corner<0.){ p=z; px/=.3; keep*=.66; }
    else { o+=keep*(lit*.66*tube(corner,next,px/.3)+mix(a,mix(b,next,.3),.55)*(.10+.07*p.y)); break; }
    if(px>1.2) break;
  }
  o+=mix(c,d,.4)*(.03+.12*energy*(.35+bass)+.05*sway)/(r0*r0*8.+.16)*exp(-r0*3.);      // the light at the end
  colour=vec4(o,1.);
}`;
const PANES = 32, LATER = .045;            // seconds from one pane to the next
/** Where the next pane lies in one, how large it is and how far turned. */
function pane({form: [x, y], twist, deep, folds, view: [c, s]}) {
  // As large as fits when it is turned so far.
  const half = PI / folds, off = Math.abs(((twist % (2 * half)) + 3 * half) % (2 * half) - half), size = min(.91, deep * cos(half) / cos(half - off)), far = (1 - size) * cos(half) * .85 / max(1, hypot(x, y)) / hypot(c, s);
  return [(c * x - s * y) * far, (c * y + s * x) * far, size, twist];
}
const ECHO_WAY = {
  begin: ({flow, spin}) => ({far: flow % 1, turn: spin, past: [], time: 0}),
  move(way, far, turn, shape, seconds) {
    way.time += seconds;
    way.past.unshift({time: way.time, pane: pane(shape)});
    while (way.past.length > 2 && way.past.at(-2).time < way.time - PANES * LATER) way.past.pop();
    const [, , size, angle] = this.at(way, 1 - way.far);
    way.far += far / -log(size);
    way.turn += turn;
    for (; way.far >= 1; way.far--) way.turn += angle;
    for (; way.far < 0; way.far++) way.turn -= angle;
  },
  /** The pane as it was so many panes ago. */
  at({past, time}, panes) {
    const wanted = time - panes * LATER, next = past.findIndex((one) => one.time <= wanted);
    if (next < 1) return past.at(next).pane;
    const new_ = past[next - 1], old = past[next], share = (new_.time - wanted) / max(1e-6, new_.time - old.time);
    return new_.pane.map((value, at) => value + (old.pane[at] - value) * share);
  },
  set(gl, at, way, shape) {
    if (!way.past.length) way.past = [{time: 0, pane: pane(shape)}];
    const copies = [];
    let turn = way.turn, step = 0;
    for (let index = 0; index < PANES; index++) {
      const [x, y, size, angle] = this.at(way, index + 1 - way.far), c = cos(turn), s = sin(turn);
      copies.push([c * x + s * y, c * y - s * x, size * cos(angle), size * sin(angle)]);       // all lean the same way, however they are turned
      turn += angle;
      step ||= -log(size);
    }
    const end = copies.reduceRight(([x, y], [u, v, c, s]) => [u + x * c - y * s, v + x * s + y * c], [0, 0]), size = .17 * exp(-way.far * step);      // where they all lead to
    gl.uniform4fv(at.copies, copies.flat());
    gl.uniform4f(at.first, size * cos(way.turn), size * -sin(way.turn), ...end);
    gl.uniform1f(at.phase, way.far);
  },
};

/** The styles. `rates` is how far one goes into the depth and how far it turns with the stream; `twist` and `deep` say what
    the sliders from 0 to 1 mean to it, `reach` how far the hand can draw it. */
export const STYLES = {
  vortex: {reach: .7, twist: (x) => between(x, 0, 1, 2.6), deep: (x) => between(x, .6, 1, 1.7)},
  kaleido: {text: KALEIDO, uniforms: ["stand", "back", "mirror2", "mirror3", "cut1", "cut2", "cut3", "spot", "mids"], ...KALEIDO_WAY, rates: [.62, .2], twist: (x) => between(x, -.9, 0, .9), deep: (x) => between(x, .7, 1, 1.5)},
  canyon: {text: CANYON, uniforms: ["root", "start", "steps", "deeper"], ...CANYON_WAY, rates: [1.05, .35], twist: (x) => between(x, -1, 0, 1), deep: (x) => between(x, .7, 1, 1.5)},
  temple: {text: TEMPLE, uniforms: ["way", "ball", "box"], ...TEMPLE_WAY, rates: [1.5, .22], twist: (x) => between(x, -.9, 0, .9), deep: (x) => between(x, .6, 1, 1.9)},
  pearls: {text: PEARLS, uniforms: ["rings", "from"], ...PEARLS_WAY, rates: [1.05, .4], reach: 1.3, twist: (x) => between(x, -.8, 0, .8), deep: (x) => between(x, .75, 1.05, 1.35)},
  echo: {text: ECHO, uniforms: ["copies", "first", "phase"], ...ECHO_WAY, rates: [.8, .3], twist: (x) => between(x, -.42, .12, .5), deep: (x) => between(x, .7, .93, .98)},
};
const WAY = {begin: ({flow, spin}) => ({far: flow, turn: spin}), move(way, far, turn) { way.far += far; way.turn += turn; }};

// The last pictures, moved to where everything is now, take the place of more points for every pixel.
const RESOLVE = `#version 300 es
precision highp float; uniform sampler2D now,was,move; uniform vec2 size; uniform float keep; out vec4 colour;
vec3 tame(vec3 x){ return x/(1.+max(x.r,max(x.g,x.b))); } vec3 wild(vec3 x){ return x/max(1.-max(x.r,max(x.g,x.b)),.002); }
vec3 sharp(sampler2D t,vec2 uv){ vec2 p=uv*size,i=floor(p-.5)+.5,f=p-i,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2,o=w2/w12;
  vec2 t0=(i-1.)/size,t3=(i+2.)/size,t12=(i+o)/size;
  vec3 s=texture(t,vec2(t12.x,t0.y)).rgb*(w12.x*w0.y)+texture(t,vec2(t0.x,t12.y)).rgb*(w0.x*w12.y)+texture(t,t12).rgb*(w12.x*w12.y)+texture(t,vec2(t3.x,t12.y)).rgb*(w3.x*w12.y)+texture(t,vec2(t12.x,t3.y)).rgb*(w12.x*w3.y);
  return max(s/(w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y),0.); }
void main(){ ivec2 at=ivec2(gl_FragCoord.xy),edge=ivec2(size)-1; vec3 here=tame(texelFetch(now,at,0).rgb),sum=vec3(0.),two=vec3(0.);
  for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec3 s=tame(texelFetch(now,clamp(at+ivec2(x,y),ivec2(0),edge),0).rgb); sum+=s; two+=s*s; }
  sum/=9.; vec3 spread=sqrt(max(two/9.-sum*sum,0.))*1.25; vec2 from=(gl_FragCoord.xy-texelFetch(move,at,0).xy)/size;
  vec3 past=tame(sharp(was,from)); past=clamp(past,min(sum-spread,here),max(sum+spread,here));
  float old=all(greaterThan(from,vec2(0.)))&&all(lessThan(from,vec2(1.)))?keep:0.;
  colour=vec4(wild(mix(here,past,old)),1.); }`;
const SHRINK = `#version 300 es
precision highp float; uniform sampler2D now; uniform vec2 size; out vec4 colour;
void main(){ vec2 uv=gl_FragCoord.xy/size,s=.5/size; vec3 o=texture(now,uv+s*vec2(-1,-1)).rgb+texture(now,uv+s*vec2(1,-1)).rgb+texture(now,uv+s*vec2(-1,1)).rgb+texture(now,uv+s).rgb; colour=vec4(min(o*.25,vec3(6.)),1.); }`;
// Glow, the depth of the room and a screen's brightness. As in the vortex, no patch burns out to white under the words.
const FINISH = `#version 300 es
precision highp float; uniform sampler2D now,glow; uniform vec2 size; uniform float bright,energy,sway,time,centre; out vec4 colour;
float hash(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 soft(vec2 uv,int lod){ vec2 s=vec2(textureSize(glow,lod)),p=uv*s-.5,i=floor(p),f=p-i,g=1.-f; vec2 w0=g*g*g/6.,w1=2./3.-.5*f*f*(2.-f),w2=2./3.-.5*g*g*(2.-g),w3=f*f*f/6.,g0=w0+w1,g1=w2+w3;
  vec2 h0=(i-.5+w1/g0)/s,h1=(i+1.5+w3/g1)/s; float l=float(lod);
  return (textureLod(glow,h0,l).rgb*g0.x+textureLod(glow,vec2(h1.x,h0.y),l).rgb*g1.x)*g0.y+(textureLod(glow,vec2(h0.x,h1.y),l).rgb*g0.x+textureLod(glow,h1,l).rgb*g1.x)*g1.y; }
void main(){ vec2 uv=gl_FragCoord.xy/size,p=(gl_FragCoord.xy-vec2(.5,1.-centre)*size)*2./min(size.x,size.y);
  vec3 o=texelFetch(now,ivec2(gl_FragCoord.xy),0).rgb;
  o+=soft(uv,1)*.10+soft(uv,2)*.10+soft(uv,4)*.09;
  o*=bright*(.72+.38*energy+.1*sway)*(1.-.42*smoothstep(.9,2.5,length(p)));
  o=pow(max(o,0.),vec3(1./2.2));
  o=mix(vec3(dot(o,vec3(.3,.6,.1))),o,1.12);
  o=max(o,0.)/(1.+.32*max(o.r,max(o.g,o.b)));       // no patch burns out to white under the words
  vec3 x=min(o,1.); o+=.5*(x*x*(3.-2.*x)*1.06-x);
  o=o/pow(1.+pow(o,vec3(8.)),vec3(.125));
  colour=vec4(o+(hash(vec3(gl_FragCoord.xy,fract(time)*61.))-.5)*.012,1.); }`;
const OVER = `#version 300 es
precision highp float; uniform sampler2D now; uniform vec2 size; uniform float share,zoom,centre; out vec4 colour;
void main(){ vec2 eye=vec2(.5,1.-centre),uv=(gl_FragCoord.xy/size-eye)*zoom+eye; colour=vec4(texture(now,uv).rgb,share); }`;

const SCENE = ["size", "form", "jitter", "view", "gone", "fronts", "forces", "centre", "time", "spin", "bass", "mid", "high", "energy", "sway", "folds", "twist", "deep", "a", "b", "c", "d"];
const PASSES = {
  resolve: [RESOLVE, ["now", "was", "move", "size", "keep"]],
  shrink: [SHRINK, ["now", "size"]],
  finish: [FINISH, ["now", "glow", "size", "bright", "energy", "sway", "time", "centre"]],
  over: [OVER, ["now", "size", "share", "zoom", "centre"]],
};
/** The first shape of every style. */
export const FIRST = {vortex: {}, kaleido: {folds: 7}, canyon: {form: [-.82, -.2]}, temple: {form: [-.3, -.3]}, pearls: {form: [-.35, .25]}, echo: {folds: 4, form: [.2, -.15]}};
const GLIDING = ["x", "y", "zoom", "turn", "twist", "deep", "speed", "beat"];
const flat = ({form: [x, y], ...rest}) => ({x, y, ...rest});

const linear = (colour) => colour.map((value) => value ** 2.2);
const part3 = (a, b, part) => a.map((value, at) => value + (b[at] - value) * part);
// In OKLab, where halfway between two colours is a colour and not a grey.
const lab = (colour) => {
  const [r, g, b] = linear(colour), l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), n = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
  return [.2105 * l + .7936 * m - .0041 * n, 1.978 * l - 2.4286 * m + .4506 * n, .0259 * l + .7828 * m - .8087 * n];
};
const unlab = ([light, u, v]) => {
  const p = (light + .3963 * u + .2158 * v) ** 3, q = (light - .1056 * u - .0639 * v) ** 3, t = (light - .0895 * u - 1.2915 * v) ** 3;
  return [4.0767 * p - 3.3077 * q + .2310 * t, -1.2684 * p + 2.6098 * q - .3413 * t, -.0042 * p - .7034 * q + 1.7076 * t].map((value) => min(1, max(0, value)) ** (1 / 2.2));
};
/** What the slider of the colours goes through after those of the mix: every palette beside one that is like it. */
export const TINTS = ["neon", "lilac", "candy", "wine", "ember", "sky", "moss", "lagoon", "acid"].map((name) => COLOURS[name].map(rgb));
/** The four colours with the slider at `hue`. It rests on each palette for a while, and the way to the next is short. */
export function tinted(colours, hue) {
  const stops = TINTS.length + 1, at = (hue % 1) * stops, from = floor(at), share = min(1, max(0, 2 * (at - from) - .5)), part = share * share * (3 - 2 * share);
  const stop = (index) => index % stops ? TINTS[index % stops - 1] : colours;
  return part === 0 ? stop(from) : part === 1 ? stop(from + 1) : stop(from).map((colour, index) => unlab(part3(lab(colour), lab(stop(from + 1)[index]), part)));
}
const halton = (index, base) => { let part = 1, sum = 0; for (; index; index = floor(index / base)) { part /= base; sum += part * (index % base); } return sum - .5; };

/** The picture of Spin in any of its styles. Until somebody shapes it, it is the vortex as it was. */
export class Fractal extends Swirl {
  constructor(...given) {
    super(...given);
    const {gl} = this;
    /** Without numbers finer than a screen's there is only the vortex. */
    this.able = Boolean(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    this.parallel = gl.getExtension("KHR_parallel_shader_compile");
    this.vortex = gl.getParameter(gl.CURRENT_PROGRAM);
    this.made = {};
    this.targets = {};
    this.style = "vortex";
    this.folds = 1;
    this.wanted = SHAPE;
    this.held = flat(SHAPE);
    this.push = 0;
    this.count = 0;
    this.gone = [0, 0];
  }

  /** The picture as somebody wants it: at once under their hand, otherwise it glides there. */
  shape(shape, hand = false) {
    this.wanted = {...SHAPE, ...shape};
    if (!this.able) this.wanted.style = "vortex";
    this.near = hand ? .07 : .6;
    if (!this.seenOnce) this.held = flat(this.wanted);
    this.held.turn += 2 * PI * Math.round((this.wanted.turn - this.held.turn) / (2 * PI));
    if (this.wanted.style === "vortex") this.prepare(["over"]);
    if (!this.turning) this.settle();
  }

  show(look) {
    const before = this.look;
    super.show(look);
    if (this.look !== before && !this.turning) this.settle();
  }
  /** It moves into another box: behind the player, or into the disc of a mix that is being made. */
  stand(box) {
    if (this.box === box) return;
    this.box = box;
    box.append(this.canvas);
    this.draw();
  }
  /** Another picture comes, not a change of this one. */
  leap() { this.look = this.now = this.tint = this.over = null; this.seenOnce = false; }

  /** On into the depth by hand; a logarithm, so that the picture grows with the fingers. */
  dive(far) { this.push += far; if (!this.turning) this.settle(); }

  /** In rest a change is there at once. Its edges need some pictures to become clean. */
  settle() {
    if (!this.now || this.lost) return;
    const first = !this.settling;
    this.settling = 14;
    if (!first) return;
    const step = () => {
      if (this.turning || this.lost || !this.settling) { this.settling = 0; return; }
      requestAnimationFrame(step);
      if (this.wanted.style !== this.style && !this.ready(this.wanted.style)) return;
      this.settling--;
      this.steer(9);
      this.move(0, 0, 9);
      this.over = null;
      this.draw();
    };
    requestAnimationFrame(step);
  }

  steer(gone) {
    super.steer(gone);
    const {held} = this, wanted = flat(this.wanted), near = 1 - exp(-gone / (this.near ?? .6));
    for (const name of GLIDING) held[name] += (wanted[name] - held[name]) * near;
    // The colours themselves glide, or the slider would show every palette on its way.
    const aim = tinted(this.now.colours, wanted.hue), tint = (this.tint ?? this.now.colours).map((colour, index) => part3(colour, aim[index], near));
    this.tint = wanted.hue % 1 || tint.some((colour, index) => colour.some((value, part) => Math.abs(value - aim[index][part]) > .002)) ? tint : null;
    if (this.over && (this.over.age += gone) > this.over.lasts) this.over = null;
  }

  advance(gone) {
    const {flow, spin} = this;
    super.advance(gone);
    const rate = between(this.held.speed, 0, 1, 2.6), far = (this.flow - flow) * rate, turn = (this.spin - spin) * rate;
    this.flow = flow + far;
    this.spin = spin + turn;
    this.move(far, turn, this.pace);
  }

  move(far, turn, seconds) {
    const part = this.push * (1 - exp(-seconds / .07)), {rates, move = WAY.move} = STYLES[this.style];
    this.push -= part;
    if (!rates) { this.flow += part; return; }
    this.gone = [far * rates[0] + part, turn * rates[1]];
    move.call(STYLES[this.style], this.way, ...this.gone, this.shaped(), seconds);
  }

  /** The sliders in the numbers of the style that is on. */
  shaped() {
    const {x, y, zoom, turn, twist, deep} = this.held, style = STYLES[this.style], size = exp(-zoom), reach = style.reach ?? 1;
    return {form: [x * reach, y * reach], folds: this.folds, twist: style.twist(twist), deep: style.deep(deep), view: [size * cos(turn), size * sin(turn), 0, 0]};
  }

  /** Whether these programs are there. They are made beside the picture, which goes on meanwhile. */
  prepare(names) {
    const {gl, made, parallel} = this;
    for (const name of names) {
      if (made[name]) continue;
      const [source, uniforms] = PASSES[name] ?? [COMMON + STYLES[name].text, [...SCENE, ...STYLES[name].uniforms]], program = gl.createProgram();
      for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]]) { const shader = gl.createShader(type); gl.shaderSource(shader, text); gl.compileShader(shader); gl.attachShader(program, shader); }
      gl.linkProgram(program);
      made[name] = {program, uniforms};
      if (parallel) return false;
    }
    const all = names.map((name) => made[name]).filter((one) => !one.at);
    if (all.some((one) => one.broken || parallel && !gl.getProgramParameter(one.program, parallel.COMPLETION_STATUS_KHR))) return false;
    for (const one of all) {
      if (!gl.getProgramParameter(one.program, gl.LINK_STATUS)) {
        console.warn("Spin: a picture cannot be drawn here.", ...gl.getAttachedShaders(one.program).map((shader) => gl.getShaderInfoLog(shader)), gl.getProgramInfoLog(one.program));
        one.broken = true;
        return false;
      }
      one.at = Object.fromEntries(one.uniforms.map((name) => [name, gl.getUniformLocation(one.program, name)]));
    }
    return true;
  }
  ready(style) { return style === "vortex" || this.prepare([...Object.keys(PASSES), style]); }
  use(name) { const one = this.made[name]; this.gl.useProgram(one.program); return one.at; }

  target(name, width, height, formats, levels = 1) {
    const {gl, targets} = this, kept = targets[name];
    if (kept?.width === width && kept.height === height) return kept;
    if (kept) { kept.textures.forEach((one) => gl.deleteTexture(one)); gl.deleteFramebuffer(kept.frame); }
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    const textures = formats.map((format, index) => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, levels, format, width, height);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + index, gl.TEXTURE_2D, texture, 0);
      return texture;
    });
    gl.drawBuffers(formats.map((_, index) => gl.COLOR_ATTACHMENT0 + index));
    return targets[name] = {frame, textures, width, height, fresh: true};
  }
  /** The vortex needs no pictures between, and the memory of the graphics card is for the music. */
  free() {
    const {gl, targets} = this;
    for (const {textures, frame} of Object.values(targets)) { textures.forEach((one) => gl.deleteTexture(one)); gl.deleteFramebuffer(frame); }
    this.targets = {};
  }
  into(target) { const {gl} = this; gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null); gl.viewport(0, 0, target?.width ?? this.canvas.width, target?.height ?? this.canvas.height); }
  feed(at, name, unit, texture) { const {gl} = this; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture); gl.uniform1i(at[name], unit); }
  fill() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  /** One picture of a style. */
  scene(name, {colours, bright}, width, height, sound, shape) {
    const {gl, canvas, centre, time, spin} = this, style = STYLES[name], wide = gl.RGBA16F;
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const {bass, mid, high, energy, sway, waves} = sound, {fronts, forces} = ripple(waves), {view, folds, twist, deep, form} = shape;
    const raw = this.target("raw", width, height, [wide, gl.RG16F]), count = ++this.count, at = this.use(name);
    this.into(raw);
    gl.uniform2f(at.size, width, height);
    gl.uniform2f(at.jitter, halton(count % 16 + 1, 2), halton(count % 16 + 1, 3));
    gl.uniform2fv(at.form, form);
    gl.uniform2fv(at.gone, this.gone);
    gl.uniform4fv(at.view, view);
    gl.uniform4fv(at.fronts, fronts);
    gl.uniform4fv(at.forces, forces);
    for (const [key, value] of Object.entries({centre, time, spin, bass, mid, high, energy, sway, folds, twist, deep})) gl.uniform1f(at[key], value);
    ["a", "b", "c", "d"].forEach((key, index) => gl.uniform3fv(at[key], linear(colours[index])));
    style.set(gl, at, this.way, shape);
    this.fill();

    const next = this.target(`last${count % 2}`, width, height, [wide]), last = this.target(`last${(count + 1) % 2}`, width, height, [wide]), to = this.use("resolve");
    this.into(next);
    this.feed(to, "now", 0, raw.textures[0]);
    this.feed(to, "was", 1, last.textures[0]);
    this.feed(to, "move", 2, raw.textures[1]);
    gl.uniform2f(to.size, width, height);
    gl.uniform1f(to.keep, last.fresh ? 0 : .9);
    last.fresh = true;
    next.fresh = false;
    this.fill();

    const small = [Math.ceil(width / 4), Math.ceil(height / 4)], glow = this.target("glow", ...small, [wide], 6), less = this.use("shrink");
    this.into(glow);
    this.feed(less, "now", 0, next.textures[0]);
    gl.uniform2f(less.size, ...small);
    this.fill();
    gl.bindTexture(gl.TEXTURE_2D, glow.textures[0]);
    gl.generateMipmap(gl.TEXTURE_2D);

    const end = this.use("finish");
    this.into(null);
    this.feed(end, "now", 0, next.textures[0]);
    this.feed(end, "glow", 1, glow.textures[0]);
    gl.uniform2f(end.size, width, height);
    for (const [key, value] of Object.entries({bright, energy, sway, time, centre})) gl.uniform1f(end[key], value);
    this.fill();
  }

  draw() {
    const {clientWidth, clientHeight} = this.box;
    if (!this.now || this.lost || !clientWidth || !clientHeight) return;
    const fit = min(1.75, 800 / min(clientWidth, clientHeight)) * this.scale, width = Math.round(clientWidth * fit), height = Math.round(clientHeight * fit);
    const {wanted} = this, folds = max(wanted.folds, LEAST[wanted.style]);
    if (wanted.style !== this.style ? this.ready(wanted.style) : folds !== this.folds) {
      if (this.seenOnce) this.leave(wanted.style !== this.style ? 1.3 : .35, width, height);
      if (wanted.style !== this.style) { this.style = wanted.style; this.way = (STYLES[this.style].begin ?? WAY.begin)(this); this.most = this.style === "vortex" ? 1 : 1.45; this.scale = min(1, this.scale); if (this.style === "vortex") this.free(); }
      this.folds = folds;
      for (const name of ["last0", "last1"]) if (this.targets[name]) this.targets[name].fresh = true;
    }
    this.paint(width, height);
    this.seenOnce = true;
    if (this.over) {
      const {gl, over} = this, at = this.use("over"), share = over.age / over.lasts;
      this.into(null);
      this.feed(at, "now", 0, over.texture);
      gl.uniform2f(at.size, width, height);
      gl.uniform1f(at.centre, this.centre);
      gl.uniform1f(at.zoom, exp(-.25 * over.age));             // it goes on the way it went
      gl.uniform1f(at.share, .5 + .5 * cos(PI * share));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.fill();
      gl.disable(gl.BLEND);
    }
  }
  paint(width, height) {
    const {gl, pulse} = this, beat = between(this.held.beat, 0, 1, 1.9), sound = {...pulse, sway: pulse.sway * beat, waves: pulse.waves.map(({age, force}) => ({age, force: force * beat}))};
    const now = {...this.now, colours: this.tint ?? this.now.colours}, shape = this.shaped();
    if (this.style !== "vortex") return this.scene(this.style, now, width, height, sound, shape);
    const [x, y] = shape.view, [u, v] = shape.form;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.vortex);
    this.frame(now, width, height, this, sound, this.centre, {view: [x, y, x * u - y * v, y * u + x * v], folds: this.folds, twirl: shape.twist, deep: shape.deep});
  }

  /** The picture as it is now stays over the next ones and fades. */
  leave(lasts, width, height) {
    if (!this.prepare(["over"])) return;
    const {gl} = this;
    this.paint(width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const texture = this.over?.texture ?? gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, width, height, 0);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, gl.LINEAR);
    this.over = {texture, age: 0, lasts};
  }

  /** A still for the disc of a mix, as it was shaped. False while the program of its style is not there yet. */
  disc(look, target, shape = null) {
    if (this.lost) return;
    const {gl} = this, side = target.width, style = this.able && !Object.values(this.made).some((one) => one.broken) && shape?.style || "vortex";
    if (!this.ready(style)) return false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.vortex);
    if (!shape) { super.disc(look, target); return; }
    const colours = look.colours.map(rgb), {now, tint, pulse, held, folds, way, time, flow, spin, gone, push, centre, targets, style: before} = this;
    Object.assign(this, {style, now: {from: look, blend: 0, colours, bright: look.bright * 1.15}, tint: tinted(colours, shape.hue), pulse: STILL, held: flat(shape), folds: max(shape.folds, LEAST[style]), time: 20 + look.seed, flow: look.seed * .37, spin: look.seed, push: 0, centre: .5, targets: {}});
    this.way = (STYLES[style].begin ?? WAY.begin)(this);
    this.move(0, 0, 1 / 60);
    for (let count = style === "vortex" ? 1 : 16; count; count--) this.paint(side, side);          // its edges need some pictures to become clean
    target.getContext("2d").drawImage(this.canvas, 0, 0);
    this.free();
    Object.assign(this, {now, tint, pulse, held, folds, way, time, flow, spin, gone, push, centre, targets, style: before});
    this.draw();
  }

  /** What is seen, small. */
  small(side) {
    const target = Object.assign(document.createElement("canvas"), {width: side, height: side});
    this.draw();
    const {width, height} = this.canvas, edge = min(width, height) * .9;
    target.getContext("2d").drawImage(this.canvas, (width - edge) / 2, max(0, height * this.centre - edge / 2), edge, edge, 0, 0, side, side);
    return target.toDataURL("image/webp", .8);
  }
}
