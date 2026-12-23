// Birds: geese in a V, hawks circling on warm air, and swallows skimming the lake. All of the flying happens on the graphics card.
import * as THREE from 'three';
import { G } from './materials.js';
import { lerp, rng } from './util.js';

// Each vertex carries: how far out along the wing it is (0 to 1, 0 on the body), its colour from above and from below.
function builder() {
  const pos = [], wing = [], top = [], under = [], idx = [];
  const add = (x, y, z, s, a, b) => { pos.push(x, y, z); wing.push(s); top.push(...a); under.push(...b); return pos.length / 3 - 1; };
  return {
    // A body lofted through rings: [z, y, half width, half height, colour above, colour below].
    loft(rings, sides = 10) {
      const base = pos.length / 3;
      for (const [z, y, w, h, a, b] of rings) for (let k = 0; k < sides; k++) { const t = k / sides * 6.2832, u = Math.sin(t), m = Math.min(1, Math.max(0, u * 1.6 + 0.5)), c = a.map((v, i) => lerp(b[i], v, m)); add(Math.cos(t) * w, y + u * h, z, 0, c, c); }
      for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) { const a = base + i * sides + k, b = base + i * sides + (k + 1) % sides; idx.push(a, b, a + sides, b, b + sides, a + sides); }
    },
    // A flat blade between a front edge and a back edge, used for wings, tail and single feathers.
    // edge(t) gives [x, front z, back z, y, wing share]; paint(t, c) gives the two colours at chord c (0 front, 1 back).
    sheet(edge, paint, n, camber = 0, m = 4) {
      const base = pos.length / 3;
      for (let i = 0; i <= n; i++) { const [x, f, b, y, s] = edge(i / n); for (let j = 0; j <= m; j++) { const c = j / m, [p, q] = paint(i / n, c); add(x, y + camber * Math.sin(Math.PI * Math.min(1, c * 1.3) ** 0.8) * (1 - i / n * 0.7), lerp(f, b, c), s, p, q); } }
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = base + i * (m + 1) + j, b = a + m + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    },
    done(seeds) {
      const g = new THREE.InstancedBufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
      g.setAttribute('position', f(pos, 3)); g.setAttribute('aWing', f(wing, 1)); g.setAttribute('aTop', f(top, 3)); g.setAttribute('aUnder', f(under, 3)); g.setIndex(idx);
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seeds.flat()), 4)); g.instanceCount = seeds.length; return g;
    },
  };
}
const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], Math.min(1, Math.max(0, t))));
const BLACK = [.022, .020, .020], WHITE = [.78, .76, .72];

function goose() {
  const b = builder(), back = [.17, .125, .085], belly = [.52, .47, .40], span = 0.85;
  b.loft([[.80, .115, .004, .004, BLACK, BLACK], [.76, .118, .016, .012, BLACK, BLACK], [.715, .128, .026, .024, BLACK, BLACK], [.68, .132, .037, .038, BLACK, WHITE], [.64, .126, .036, .038, BLACK, WHITE], [.59, .110, .025, .027, BLACK, BLACK], [.44, .066, .027, .030, BLACK, BLACK],
    [.33, .035, .045, .050, BLACK, BLACK], [.27, .015, .078, .080, back, belly], [.12, 0, .108, .105, back, belly], [-.06, -.002, .108, .100, back, belly], [-.22, .010, .074, .068, back, WHITE], [-.32, .020, .040, .032, WHITE, WHITE], [-.36, .022, .022, .012, BLACK, WHITE]]);
  for (const s of [-1, 1]) {
    b.sheet(t => [s * t * 0.075, -.33, lerp(-.50, -.465, t), .022, 0], (t, c) => [c < .2 ? WHITE : BLACK, c < .4 ? WHITE : BLACK], 3);
    b.sheet(t => [s * (.07 + t * span), .155 + .10 * Math.sin(Math.min(1, t / .5) * 1.57) - .30 * Math.max(0, t - .42) ** 1.5, lerp(-.125, -.105, t) - .06 * t * t + .05 * Math.max(0, t - .85), .035, t],
      (t, c) => [mix3(mix3(back, [.27, .21, .15], .5 + .5 * Math.sin(c * 21)), BLACK, (t - .62) * 5 + (c - .7) * 2), mix3([.30, .27, .235], BLACK, (t - .74) * 4 + (c - .82) * 2)], 14, .020);
  }
  return b;
}
function hawk() {
  const b = builder(), back = [.13, .082, .048], cream = [.66, .56, .43], rust = [.40, .165, .065], span = .66;
  b.loft([[.335, .012, .003, .004, BLACK, BLACK], [.318, .024, .011, .014, [.05, .045, .04], [.12, .10, .07]], [.295, .034, .022, .022, [.42, .30, .07], [.42, .30, .07]], [.265, .040, .037, .036, back, cream], [.225, .036, .041, .041, back, cream], [.17, .020, .060, .058, back, cream],
    [.06, 0, .078, .076, back, cream], [-.08, 0, .066, .060, back, [.50, .40, .29]], [-.20, .008, .038, .030, back, cream], [-.27, .012, .018, .010, rust, cream]]);
  // The tail is a fan: rust above, with a dark band near the tip.
  b.sheet(t => { const a = (t - .5) * 1.0, x = Math.sin(a) * .25; return [x, -.16 - Math.abs(x) * 1.05, -.17 - Math.cos(a) * .27, .012 - Math.abs(x) * .03, 0]; }, (t, c) => { const line = .88 + .12 * Math.cos((t - .5) * 44); return [(c > .92 ? cream : c > .80 ? BLACK : rust).map(v => v * line), (c > .80 && c <= .92 ? BLACK : mix3(cream, rust, .25)).map(v => v * line)]; }, 14, 0, 12);
  for (const s of [-1, 1]) {
    const paint = (t, c) => { const bar = Math.sin(c * 30) * .5 + .5; return [mix3(back, [.24, .165, .10], bar * .5 + .2 * Math.sin(t * 40)), c < .16 && t < .5 ? [.16, .10, .06] : mix3(mix3(cream, [.33, .25, .17], bar * c * .6), BLACK, (c - .90) * 9)]; };
    b.sheet(t => [s * (.05 + t * span * .80), .125 + .085 * Math.sin(Math.min(1, t / .55) * 1.57) - .05 * Math.max(0, t - .6), -.135 - .02 * Math.sin(t * 3.1) + .035 * t, .03, t * .80], paint, 12, .024, 7);
    // Splayed "fingers" at the wingtip.
    for (let k = 0; k < 6; k++) { const len = [.20, .245, .25, .22, .175, .12][k], z0 = .165 - k * .046, sweep = .10 - k * .075;
      b.sheet(t => { const w = .024 * (t < .12 ? .8 : Math.sqrt(Math.max(0, 1 - t ** 5))); return [s * (.05 + span * .76 + t * len), z0 + sweep * t * len / .2 + w, z0 + sweep * t * len / .2 - w, .031 - k * .0025, .78 + t * len / span * .8]; }, t => [mix3(back, BLACK, t * 1.4), mix3(cream, BLACK, (t - .25) * 2)], 5, 0, 2); }
  }
  return b;
}
function swallow() {
  const b = builder(), blue = [.018, .030, .072], cream = [.70, .60, .48], rust = [.36, .09, .03];
  b.loft([[.098, .004, .001, .001, BLACK, BLACK], [.088, .006, .006, .005, BLACK, BLACK], [.078, .009, .013, .013, rust, rust], [.062, .010, .017, .017, blue, rust], [.035, .004, .021, .020, blue, cream], [-.01, 0, .020, .018, blue, cream], [-.05, .001, .011, .009, blue, cream], [-.07, .002, .005, .003, blue, cream]], 8);
  for (const s of [-1, 1]) {
    b.sheet(t => [s * (.002 + t * .032), -.055 - t * .115, -.075 - t * .1 - .006 * (1 - t), .002, 0], () => [blue, [.06, .06, .08]], 4, 0, 1);
    b.sheet(t => [s * (.015 + t * .155), .036 + .030 * Math.sin(Math.min(1, t / .4) * 1.57) - .150 * t * t, -.022 - .066 * t ** 2.2, .006, t], (t, c) => [mix3(blue, BLACK, c), c < .4 ? cream : [.10, .095, .10]], 9, .004, 3);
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
// flap: phase in radians and strength (0 gliding, 1 full beat). span is the wing length, big makes them readable from the ground.
const KIND = {
  goose: { span: .92, elbow: .42, big: 1.75, beat: 'phase=uTime*7.4+abs(aSeed.y)*1.1+aSeed.x*9.; power=.8;', lift: .05 },
  hawk: { span: .71, elbow: .46, big: 2.5, beat: 'phase=uTime*8.; power=smoothstep(.93,.98,sin(uTime*.33+aSeed.w*40.))*.85;', lift: .19 },
  swallow: { span: .17, elbow: .35, big: 3.4, beat: 'phase=uTime*21.+aSeed.x*30.; power=.12+.88*smoothstep(-.25,.25,sin(uTime*1.9+aSeed.x*50.));', lift: .06 },
};
function flock(kind, geometry) {
  const k = KIND[kind], n = v => v.toFixed(3);
  const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: G,
    vertexShader: `uniform float uTime; attribute float aWing; attribute vec3 aTop,aUnder; attribute vec4 aSeed; varying vec3 vFogWorld,vTop,vUnder,vUp;
      vec3 path(float t){ ${PATH[kind]} }
      void main(){
        const float D=.12; vec3 a=path(uTime-D),c=path(uTime),b=path(uTime+D), f=normalize(b-a), acc=(b-2.*c+a)/(D*D);
        // A bird leans into a turn until the lift from its wings points against gravity plus the turn.
        vec3 r=normalize(cross(vec3(0.,9.8,0.)+acc*1.4,f)), u=cross(f,r); float phase,power; ${k.beat}
        vec3 p=position; float s=abs(aWing), x=abs(p.x), side=sign(p.x), e=${n(k.span * k.elbow)}, up=cos(phase);
        if(s>0.){
          float inner=${n(k.lift)}+sin(phase)*.52*power, outer=inner-${n(k.lift * 0.4)}+sin(phase-.85)*.50*power, fold=max(0.,up)*power;      // the tip follows the wrist, and tucks in on the way up
          float i=min(x,e), o=max(0.,x-e)*(1.-.20*fold); p.x=side*(i*cos(inner)+o*cos(outer)); p.y+=i*sin(inner)+o*sin(outer); p.z-=o*fold*.42;
        }
        p.y-=sin(phase)*power*${n(k.span * 0.055)};
        p*=${n(k.big)}; vec3 w=c+r*p.x+u*p.y+f*p.z; vFogWorld=w; vTop=aTop; vUnder=aUnder; vUp=u; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader: `#define USE_FOG\n#include <fog_pars_fragment>\nvarying vec3 vTop,vUnder,vUp;
      void main(){ vec3 n=normalize(cross(dFdx(vFogWorld),dFdy(vFogWorld))), e=cameraPosition-vFogWorld; if(dot(n,e)<0.) n=-n;
        vec3 c=mix(vUnder,vTop,smoothstep(-.12,.12,dot(n,normalize(vUp)))); float d=dot(n,uSun);
        // Direct sun, sky from above, light bounced off the grass below, and a little sun through the feathers.
        c*=uSunCol*(max(d,0.)*.95+max(-d,0.)*.16)+uZenith*(.5+.5*n.y)*.55+uHorizon*.30+vec3(.07,.10,.03)*(.5-.5*n.y)*(1.-uNight);
        gl_FragColor=vec4(haze(c,vFogWorld),1.); }`,
  }));
  m.frustumCulled = false; return m;
}
export function makeBirds() {
  const r = rng(77), group = new THREE.Group(), wedge = (which, n) => Array.from({ length: n }, (_, i) => [which, Math.ceil(i / 2) * (i % 2 ? 1 : -1) || 0, r(), r()]);
  group.add(flock('goose', goose().done([...wedge(0, 11), ...wedge(1, 7)])), flock('hawk', hawk().done([0, 1, 2, 3].map(i => [r(), i % 2, (i + r() * .6) / 4, r()]))), flock('swallow', swallow().done(Array.from({ length: 12 }, () => [r(), r(), r(), r()]))));
  return group;
}
