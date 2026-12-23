// Birds: geese in a V, hawks circling on warm air, and swallows skimming the lake. All of the flying happens on the graphics card.
import * as THREE from 'three';
import { G, NOISE } from './materials.js';
import { lerp, rng } from './util.js';

// Each vertex carries: how far out along the wing it is (0 to 1, 0 on the body), its colour from above and from below, a smooth
// normal for the body, and aSpot, its place on the plumage: along, across, and which part (0 body, 1 wing, 2 long feather, 3 tail, 4 eye).
function builder() {
  const pos = [], wing = [], top = [], under = [], idx = [], spot = [], norm = [];
  const add = (x, y, z, s, a, b, at, n = [0, 0, 0]) => { pos.push(x, y, z); wing.push(s); top.push(...a); under.push(...b); spot.push(...at); norm.push(...n); return pos.length / 3 - 1; };
  return {
    // A body lofted through rings: [z, y, half width, half height, colour above, colour below].
    loft(keys, sides = 16) {
      const base = pos.length / 3, rings = [], bend = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));      // a smooth curve through the rings
      for (let i = 0; i < keys.length - 1; i++) for (let q = 0; q < 3; q++) { const t = q / 3, A = keys[Math.max(0, i - 1)], B = keys[i], C = keys[i + 1], D = keys[Math.min(keys.length - 1, i + 2)]; rings.push([0, 1, 2, 3].map(j => j > 1 ? Math.max(.001, bend(A[j], B[j], C[j], D[j], t)) : j ? bend(A[j], B[j], C[j], D[j], t) : lerp(B[0], C[0], t)).concat([mix3(B[4], C[4], t), mix3(B[5], C[5], t)])); }
      rings.push(keys[keys.length - 1]);
      for (const [i, [z, y, w, h, a, b]] of rings.entries()) for (let k = 0; k < sides; k++) { const p = rings[Math.max(0, i - 1)], n = rings[Math.min(rings.length - 1, i + 1)], slope = ((p[2] + p[3]) - (n[2] + n[3])) / 2 / Math.max(1e-4, p[0] - n[0]); const t = k / sides * 6.2832, u = Math.sin(t), m = Math.min(1, Math.max(0, u * 1.6 + 0.5)), c = a.map((v, i) => lerp(b[i], v, m)); add(Math.cos(t) * w, y + u * h, z, 0, c, c, [t / 6.2832, z, 0], [Math.cos(t), u * Math.sqrt(w / h), -slope]); }
      for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) { const a = base + i * sides + k, b = base + i * sides + (k + 1) % sides; idx.push(a, b, a + sides, b, b + sides, a + sides); }
    },
    // A flat blade between a front edge and a back edge, used for wings, tail and single feathers.
    // edge(t) gives [x, front z, back z, y, wing share]; paint(t, c) gives the two colours at chord c (0 front, 1 back).
    ball(x, y, z, r, c) { const base = pos.length / 3; for (let i = 0; i <= 5; i++) for (let k = 0; k < 8; k++) { const a = i / 5 * 3.1416, t = k / 8 * 6.2832, q = [Math.sin(a) * Math.cos(t), Math.cos(a), Math.sin(a) * Math.sin(t)]; add(x + q[0] * r, y + q[1] * r, z + q[2] * r, 0, c, c, [0, 0, 4], q); if (i < 5) { const v = base + i * 8 + k, w = base + i * 8 + (k + 1) % 8; idx.push(v, w, v + 8, w, w + 8, v + 8); } } },
    sheet(edge, paint, n, camber = 0, m = 4, part = 1) {
      const base = pos.length / 3;
      for (let i = 0; i <= n; i++) { const [x, f, b, y, s, fan = 0] = edge(i / n); for (let j = 0; j <= m; j++) { const c = j / m, [p, q] = paint(i / n, c); add(x + fan * c, y + camber * Math.sin(Math.PI * Math.min(1, c * 1.3) ** 0.8) * (1 - i / n * 0.7), lerp(f, b, c), s, p, q, [i / n, c, part]); } }
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = base + i * (m + 1) + j, b = a + m + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    },
    done(seeds) {
      const g = new THREE.InstancedBufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
      g.setAttribute('position', f(pos, 3)); g.setAttribute('aWing', f(wing, 1)); g.setAttribute('aTop', f(top, 3)); g.setAttribute('aUnder', f(under, 3)); g.setAttribute('aSpot', f(spot, 3)); g.setAttribute('aNorm', f(norm, 3)); g.setIndex(idx);
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seeds.flat()), 4)); g.instanceCount = seeds.length; return g;
    },
  };
}
const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], Math.min(1, Math.max(0, t))));
// A smooth curve through [t, front edge, back edge] points: the outline of a wing from shoulder to tip.
function outline(keys, t) {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const at = k => keys[Math.min(keys.length - 1, Math.max(0, k))], [A, B, C, D] = [at(i - 1), at(i), at(i + 1), at(i + 2)], u = Math.min(1, (t - B[0]) / (C[0] - B[0]));
  return [1, 2].map(j => { const m0 = (C[j] - A[j]) / (C[0] - A[0]) * (C[0] - B[0]), m1 = (D[j] - B[j]) / (D[0] - B[0]) * (C[0] - B[0]), u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * B[j] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * C[j] + (u3 - u2) * m1; });
}
// Real wings have a wrist that juts forward, a full curve of feathers behind the forearm, and a hand that tapers and sweeps back.
const WING = {
  goose: [[0, .120, -.095], [.08, .140, -.135], [.22, .182, -.168], [.38, .226, -.160], [.48, .232, -.140], [.62, .200, -.118], [.78, .128, -.104], [.90, .048, -.098], [.97, -.018, -.094], [1, -.066, -.086]],
  hawk: [[0, .070, -.085], [.08, .086, -.135], [.22, .118, -.186], [.40, .166, -.196], [.56, .204, -.172], [.68, .210, -.128], [.82, .192, -.078], [.93, .168, -.040], [1, .146, -.016]],
  swallow: [[0, .030, -.020], [.08, .038, -.033], [.20, .054, -.039], [.34, .060, -.034], [.48, .048, -.027], [.64, .020, -.032], [.80, -.022, -.050], [.92, -.062, -.076], [1, -.094, -.097]],
};
const BLACK = [.022, .020, .020], WHITE = [.78, .76, .72];

function goose() {
  const b = builder(), back = [.17, .125, .085], belly = [.52, .47, .40], span = 0.85;
  b.loft([[.80, .115, .004, .004, BLACK, BLACK], [.76, .118, .016, .012, BLACK, BLACK], [.715, .128, .026, .024, BLACK, BLACK], [.68, .132, .037, .038, BLACK, WHITE], [.64, .126, .036, .038, BLACK, WHITE], [.59, .110, .025, .027, BLACK, BLACK], [.44, .066, .027, .030, BLACK, BLACK],
    [.33, .035, .045, .050, BLACK, BLACK], [.27, .015, .078, .080, back, belly], [.12, 0, .108, .105, back, belly], [-.06, -.002, .108, .100, back, belly], [-.22, .010, .074, .068, back, WHITE], [-.32, .020, .040, .032, WHITE, WHITE], [-.36, .022, .022, .012, BLACK, WHITE]]);
  for (const s of [-1, 1]) {
    b.sheet(t => [s * t * 0.075, -.33, lerp(-.50, -.465, t), .022, 0], (t, c) => [c < .2 ? WHITE : BLACK, c < .4 ? WHITE : BLACK], 3, 0, 4, 3); b.ball(s * .0265, .142, .70, .0065, [.03, .02, .015]);
    b.sheet(t => { const [f, k] = outline(WING.goose, t); return [s * (.06 + t * span), f, k, .035 + .022 * Math.sin(t * 2.6), t, s * (.02 + .10 * t * t * (1 - t) * 4)]; },
      (t, c) => [mix3(mix3(back, [.27, .21, .15], .5 + .5 * Math.sin(c * 21)), BLACK, (t - .62) * 5 + (c - .7) * 2), mix3([.30, .27, .235], BLACK, (t - .74) * 4 + (c - .82) * 2)], 24, .020, 8);
  }
  return b;
}
function hawk() {
  const b = builder(), back = [.13, .082, .048], cream = [.66, .56, .43], rust = [.40, .165, .065], span = .66;
  b.loft([[.335, .012, .003, .004, BLACK, BLACK], [.318, .024, .011, .014, [.05, .045, .04], [.12, .10, .07]], [.295, .034, .022, .022, [.42, .30, .07], [.42, .30, .07]], [.265, .040, .037, .036, back, cream], [.225, .036, .041, .041, back, cream], [.17, .020, .060, .058, back, cream],
    [.06, 0, .078, .076, back, cream], [-.08, 0, .066, .060, back, [.50, .40, .29]], [-.20, .008, .038, .030, back, cream], [-.27, .012, .018, .010, rust, cream]]);
  // The tail is a fan: rust above, with a dark band near the tip.
  b.sheet(t => { const a = (t - .5) * 1.0, x = Math.sin(a) * .25; return [x, -.16 - Math.abs(x) * 1.05, -.17 - Math.cos(a) * .27, .012 - Math.abs(x) * .03, 0]; }, (t, c) => { const line = .88 + .12 * Math.cos((t - .5) * 44); return [(c > .92 ? cream : c > .80 ? BLACK : rust).map(v => v * line), (c > .80 && c <= .92 ? BLACK : mix3(cream, rust, .25)).map(v => v * line)]; }, 20, 0, 14, 3);
  for (const s of [-1, 1]) { b.ball(s * .030, .050, .270, .0105, [.62, .33, .03]); b.ball(s * .0375, .0505, .2735, .0055, [.004, .004, .004]); b.loft([[-.10, -.052, .012, .012, cream, cream], [-.17, -.040, .010, .010, [.62, .42, .05], [.62, .42, .05]], [-.215, -.030, .012, .008, [.62, .42, .05], [.62, .42, .05]], [-.235, -.030, .003, .003, BLACK, BLACK]], 6); }      // amber eyes, tucked feet
  for (const s of [-1, 1]) {
    const paint = (t, c) => { const bar = Math.sin(c * 30) * .5 + .5; return [mix3(back, [.24, .165, .10], bar * .5 + .2 * Math.sin(t * 40)), c < .16 && t < .5 ? [.16, .10, .06] : mix3(mix3(cream, [.33, .25, .17], bar * c * .6), BLACK, (c - .90) * 9)]; };
    b.sheet(t => { const [f, k] = outline(WING.hawk, t); return [s * (.045 + t * span * .80), f, k, .03 + .018 * Math.sin(t * 2.8), Math.max(.001, t * .80), s * .045 * t * t]; }, paint, 26, .024, 12);
    // Splayed "fingers" at the wingtip.
    // Each one is slim, narrows part-way along, curves back, and bends up at the end under the bird's weight.
    for (let k = 0; k < 7; k++) { const len = [.185, .245, .280, .275, .240, .190, .135][k], z0 = .134 - k * .0235, sweep = [.030, .008, -.030, -.072, -.108, -.132, -.140][k];
      b.sheet(t => { const w = (.0215 - .0065 * Math.min(1, Math.max(0, (t - .30) / .18))) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - .72) / .28) ** 2)), z = z0 + sweep * t - .045 * t * t; return [s * (.045 + span * .755 + t * len), z + w, z - w, .034 - k * .0022 + .040 * t * t, .76 + t * len / span * .8]; }, t => [mix3(back, BLACK, t * 1.4), mix3(cream, BLACK, (t - .25) * 2)], 9, .004, 4, 2); }
  }
  return b;
}
function swallow() {
  const b = builder(), blue = [.018, .030, .072], cream = [.70, .60, .48], rust = [.36, .09, .03];
  const band = [.03, .035, .07], L = blue.map(v => v * 1.5);
  b.loft([[.116, .0045, .0007, .0006, BLACK, BLACK], [.107, .0060, .0036, .0024, BLACK, BLACK], [.099, .0078, .0074, .0062, blue, rust], [.088, .0095, .0112, .0106, blue, rust], [.076, .0092, .0118, .0116, L, rust], [.064, .0066, .0112, .0112, L, rust], [.053, .0046, .0134, .0128, L, band], [.036, .0026, .0162, .0152, L, cream], [.014, .0010, .0160, .0146, L, cream], [-.014, .0008, .0128, .0110, L, cream], [-.044, .0016, .0082, .0062, blue, cream], [-.074, .0026, .0042, .0026, blue, cream]], 14);
  for (const s of [-1, 1]) { b.ball(s * .0098, .0118, .0915, .0021, [.006, .005, .005]); b.sheet(t => [s * (.001 + t * .016), -.060, -.108 - t * .022, .0025, 0], (t, c) => [c > .72 && c < .86 ? cream : blue, c > .72 && c < .86 ? WHITE : [.07, .07, .09]], 3, 0, 5, 3); }
  for (const s of [-1, 1]) {
    b.sheet(t => [s * (.002 + t * .032), -.055 - t * .115, -.075 - t * .1 - .006 * (1 - t), .002, 0], () => [blue, [.06, .06, .08]], 4, 0, 1, 2);
    b.sheet(t => { const [f, k] = outline(WING.swallow, t); return [s * (.012 + t * .158), f, k, .006 + .004 * Math.sin(t * 2.8), Math.max(.001, t), s * .012 * t * (1 - t) * 4]; }, (t, c) => [mix3(blue, BLACK, c), c < .4 ? cream : [.10, .095, .10]], 20, .004, 6);
  }
  return b;
}

// Where bird number aSeed is at time t. Everything else (heading, climb, bank) is worked out from how this changes.
const PATH = {
  goose: `float R=mix(150.,118.,aSeed.x), dir=aSeed.x>.5?-1.:1., side=aSeed.y, row=abs(side);
    float r=R+side*2.5+sin(t*.31+row)*.35, a=dir*(t*11./R-row*2.7/R)+aSeed.x*2.; return vec3(cos(a)*r+20.,58.+aSeed.x*16.+sin(t*.13+aSeed.x*4.)*4.+sin(t*.5+row*1.7)*.35,sin(a)*r);`,
  hawk: `float R=17.+aSeed.x*13., a=(aSeed.y>.5?1.:-1.)*t*7.5/R+aSeed.z*6.3; vec2 c=vec2(cos(aSeed.z*6.3+t*.011),sin(aSeed.z*6.3+t*.013))*(60.+aSeed.w*55.); return vec3(c.x+cos(a)*R,34.+aSeed.x*22.+sin(t*.07+aSeed.w*9.)*7.,c.y+sin(a)*R);`,
  swallow: `float q=aSeed.x*40., v=.32+.10*aSeed.y; return vec3(sin(t*v+q)*(25.+aSeed.z*22.)+sin(t*v*2.3+q*3.)*7.,5.5+aSeed.w*7.+sin(t*v*2.9+q)*2.6+sin(t*v*1.3+q*2.)*2.,sin(t*v*.77+q*1.7)*(24.+aSeed.w*22.)+cos(t*v*1.9+q)*8.);`,
};
// On the title screen a few birds keep the camera company. uAnchor is a spot in front of the lens and uAlong the way they head.
// The squared term is a turn towards the camera, which banks the hawks so their spread wings show.
const RIDE = {
  hawk: `float q=aSeed.x*30.; vec3 side=normalize(cross(vec3(0.,1.,0.),uAlong)); return uAnchor+uAlong*((t-uTime)*9.+sin(t*.23+q)*1.1+aSeed.z*uSpread.x)+side*(sin(t*.52+q)*.9+aSeed.w*uSpread.y+(t-uTime)*(t-uTime)*(2.6+1.5*sin(uTime*.37+q)))+vec3(0.,sin(t*.41+q*2.)*.45+aSeed.y*uSpread.z,0.);`,
  goose: `float row=abs(aSeed.y); vec3 side=normalize(cross(vec3(0.,1.,0.),uAlong)); return uAnchor+uAlong*((t-uTime)*12.-row*2.6+sin(t*.4+row*2.)*.25+sin(t*.17)*1.5)+side*(aSeed.y*2.3+sin(t*.33+row)*.3)+vec3(0.,sin(t*.5+row*1.7)*.3+sin(t*.21)*.8,0.);`,
};
// flap: phase in radians and strength (0 gliding, 1 full beat). span is the wing length, big makes them readable from the ground.
const KIND = {
  goose: { span: .92, elbow: .42, big: 1.75, beat: 'phase=uTime*7.4+abs(aSeed.y)*1.1+aSeed.x*9.; power=.8;', lift: .05 },
  hawk: { span: .71, elbow: .46, big: 2.5, beat: 'phase=uTime*8.; power=smoothstep(.93,.98,sin(uTime*.33+aSeed.w*40.))*.85;', lift: .19 },
  swallow: { span: .17, elbow: .35, big: 3.4, beat: 'phase=uTime*21.+aSeed.x*30.; power=.12+.88*smoothstep(-.25,.25,sin(uTime*1.9+aSeed.x*50.));', lift: .06 },
};
function flock(kind, geometry, ride) {
  const k = KIND[kind], n = v => v.toFixed(3);
  const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...G, ...ride },
    vertexShader: `uniform float uTime; uniform vec3 uAnchor,uAlong,uSpread; attribute float aWing; attribute vec3 aSpot,aNorm; varying vec3 vSpot,vNorm; attribute vec3 aTop,aUnder; attribute vec4 aSeed; varying vec3 vFogWorld,vTop,vUnder,vUp;
      vec3 path(float t){ ${ride ? RIDE[kind] : PATH[kind]} }
      void main(){
        const float D=.12; vec3 a=path(uTime-D),c=path(uTime),b=path(uTime+D), f=normalize(b-a), acc=(b-2.*c+a)/(D*D);
        // A bird leans into a turn until the lift from its wings points against gravity plus the turn.
        vec3 r=normalize(cross(vec3(0.,9.8,0.)+acc*1.4,f)), u=cross(f,r); float phase,power; ${ride && kind === 'hawk' ? 'phase=uTime*6.5+aSeed.x*20.; power=smoothstep(.35,.75,sin(uTime*.62+aSeed.x*40.))*.9;' : k.beat}
        vec3 p=position; float s=abs(aWing), x=abs(p.x), side=sign(p.x), e=${n(k.span * k.elbow)}, up=cos(phase);
        if(s>0.){
          float inner=${n(k.lift)}+sin(phase)*.52*power, outer=inner-${n(k.lift * 0.4)}+sin(phase-.85)*.50*power, fold=max(0.,up)*power;      // the tip follows the wrist, and tucks in on the way up
          float i=min(x,e), o=max(0.,x-e)*(1.-.20*fold); p.x=side*(i*cos(inner)+o*cos(outer)); p.y+=i*sin(inner)+o*sin(outer); p.z-=o*fold*.42;
        }
        p.y-=sin(phase)*power*${n(k.span * 0.055)};
        p*=${n(k.big)}; vec3 w=c+r*p.x+u*p.y+f*p.z; vFogWorld=w; vTop=aTop; vUnder=aUnder; vUp=u; vSpot=aSpot; vNorm=r*aNorm.x+u*aNorm.y+f*aNorm.z; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader: `#define USE_FOG\n#include <fog_pars_fragment>\nvarying vec3 vTop,vUnder,vUp,vSpot,vNorm; ${NOISE}
      // One row of overlapping feathers: x runs along the row, y from root to tip. Returns light and dark, and shapes the tips.
      float vane(vec2 q){ float a=abs(q.x-.5), quill=smoothstep(.07,.02,a), rim=smoothstep(.36,.5,a+q.y*q.y*.10), barb=.5+.5*sin((q.y*3.-a*2.2)*34.); return 1.+.30*quill-.42*rim+.10*(barb-.5)-.12*(1.-q.y); }
      void main(){ float part=floor(vSpot.z+.5), pen=1., soft=1.;
        if(part==1.||part==3.){
          float count=part==1.?${n(kind === 'swallow' ? 14 : 22)}:12., x=vSpot.x*count, tip=vSpot.y+.055*pow(abs(fract(x)-.5)*2.,2.); if(tip>1.02) discard;                       // rounded feather ends along the back edge
          if(part==3.||vSpot.y>.50) pen=vane(vec2(fract(x),part==3.?vSpot.y:(vSpot.y-.5)*2.));
          else { float row=vSpot.y*(vSpot.y<.24?16.7:7.7), k=floor(row), m=vSpot.y<.24?2.2:1.35; pen=mix(1.,vane(vec2(fract(x*m+k*.5),fract(row))),.85)-.16*smoothstep(.75,1.,fract(row)); }      // small covert feathers in staggered rows
          soft=smoothstep(.55,.12,fwidth(x));
        } else if(part==2.) pen=1.+.25*smoothstep(.10,.03,abs(vSpot.y-.4))+.08*sin((vSpot.x*9.-abs(vSpot.y-.4)*3.)*22.);
        else if(part==0.){ vec2 q=vec2(vSpot.x*26.,vSpot.y*${n(kind === 'swallow' ? 190 : 62)}); float k=floor(q.y); q.x+=k*.5; float a=length(vec2(fract(q.x)-.5,fract(q.y)*.8)); pen=1.10-.34*smoothstep(.38,.62,a)+(h21(vec2(floor(q.x),k))-.5)*.22; soft=smoothstep(.7,.15,max(fwidth(vSpot.x*26.),fwidth(q.y))); }
        pen=mix(1.,pen,soft); vec3 n=normalize(cross(dFdx(vFogWorld),dFdy(vFogWorld))), e=cameraPosition-vFogWorld; if(dot(vNorm,vNorm)>.1) n=normalize(vNorm); if(dot(n,e)<0.&&dot(vNorm,vNorm)<.1) n=-n;
        vec3 c=mix(vUnder,vTop,smoothstep(-.12,.12,dot(n,normalize(vUp)))); c*=pen; if(part==4.) c+=vec3(1.)*pow(max(0.,dot(reflect(-normalize(e),n),normalize(uSun+vec3(0.,.4,0.)))),40.); float d=dot(n,uSun);
        // Direct sun, sky from above, light bounced off the grass below, and a little sun through the feathers.
        c*=uSunCol*(max(d,0.)*.95+max(-d,0.)*.16)+uZenith*(.5+.5*n.y)*.55+uHorizon*.30+vec3(.11,.10,.055)*(.5-.5*n.y)*(1.-uNight);
        gl_FragColor=vec4(haze(c,vFogWorld),1.); }`,
  }));
  m.frustumCulled = false; return m;
}
const v3 = () => ({ value: new THREE.Vector3() }), right = new THREE.Vector3(), lift = new THREE.Vector3(), ahead = new THREE.Vector3();
// The title screen's birds: two hawks close by and a skein of geese beyond them. ride() is told where the camera is and which way it drifts.
function makeEscort() {
  const hawks = { uAnchor: v3(), uAlong: v3(), uSpread: v3() }, geese = { uAnchor: v3(), uAlong: v3(), uSpread: v3() }, group = new THREE.Group(); group.visible = false;
  group.add(flock('hawk', hawk().done([[.12, 0, 0, 0], [.71, 1, 1, 1]]), hawks), flock('goose', goose().done(Array.from({ length: 9 }, (_, i) => [0, Math.ceil(i / 2) * (i % 2 ? 1 : -1) || 0, 0, 0])), geese));
  // Put a flock at a share of the view: x and y from -1 to 1, whatever shape the window is.
  const place = (u, camera, along, far, x, y) => { const h = Math.tan(camera.fov * Math.PI / 360) * far; camera.matrixWorld.extractBasis(right, lift, ahead); u.uAnchor.value.copy(camera.position).addScaledVector(ahead, -far).addScaledVector(right, x * h * camera.aspect).addScaledVector(lift, y * h); u.uAlong.value.copy(along).addScaledVector(ahead, -0.85).setY(0).normalize(); };
  return { group, hide() { group.visible = false; }, ride(camera, along) {
    group.visible = true; const tall = camera.aspect < 1; hawks.uSpread.value.set(tall ? 6 : 4.5, tall ? -4 : -7, tall ? 2.4 : 1.7);
    place(hawks, camera, along, tall ? 11 : 8.2, tall ? 0.12 : 0.56, tall ? 0.40 : -0.06); place(geese, camera, along, 36, tall ? 0.1 : 0.42, tall ? 0.72 : 0.62);
  } };
}
export function makeBirds() {
  const r = rng(77), group = new THREE.Group(), wedge = (which, n) => Array.from({ length: n }, (_, i) => [which, Math.ceil(i / 2) * (i % 2 ? 1 : -1) || 0, r(), r()]);
  group.add(flock('goose', goose().done([...wedge(0, 11), ...wedge(1, 7)])), flock('hawk', hawk().done([0, 1, 2, 3].map(i => [r(), i % 2, (i + r() * .6) / 4, r()]))), flock('swallow', swallow().done(Array.from({ length: 12 }, () => [r(), r(), r(), r()]))));
  const escort = makeEscort(); group.add(escort.group); return { group, escort };
}
