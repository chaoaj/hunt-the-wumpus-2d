// Turns the numbers from world.js into meshes: ground, lake, grass, flowers, trees, boulders, caves.
import * as THREE from 'three';
import { G, NOISE, toon } from './materials.js';
import { SIZE, HALF, N, H, M, CAVES, TRAILS, TREES, BOULDERS, DIRT, SHADE, FOREST, WATER,
  heightAt, normalAt, raw, paintAt, toWorld, trail, addSolid } from './world.js';
import { ADJ } from './rules.js';
import { crystalShape, crystalClusters, crystalMat, signBoard, signPost, signMat, makePlaque } from './props.js';
import { makePits } from './pit.js';
import { bramble, bushMat } from './bush.js';
import { geo, merge, tube } from '../ranger/shapes.js';
import { crowd, field as fieldTiles } from './cull.js';
import { buildCrag, cragSDF, hollow } from './cavesdf.js';
import { clamp, rng, fbm2, noise3, smooth } from './util.js';

const V3 = THREE.Vector3;

// ---------- TEXTURES THE SHADERS READ ----------
export function makeMaps() {
  const half = THREE.DataUtils.toHalfFloat, d = new Uint16Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i - HALF, z = j - HALF, h = H[j * N + i], n = normalAt(x, z), k = (j * N + i) * 4;
    let g = 1 - paintAt(DIRT, x, z) * 1.35;
    g *= smooth(0.5, 1.4, h) * smooth(0.74, 0.86, n[1]) * smooth(58, 40, h);
    g *= 1 - paintAt(SHADE, x, z) * 0.25;
    d[k] = half(h); d[k + 1] = half(n[0]); d[k + 2] = half(n[2]); d[k + 3] = half(clamp(g));
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  G.uHeight.value = t;

  const m = new Uint8Array(M * M * 4);
  for (let k = 0; k < M * M; k++) { m[k * 4] = DIRT[k] * 255; m[k * 4 + 1] = SHADE[k] * 255; m[k * 4 + 2] = FOREST[k] * 255; m[k * 4 + 3] = 255; }
  for (const c of CAVES) {                                 // alpha marks the cave floors
    const s = M / SIZE, cx = (c.x + HALF) * s, cz = (c.z + HALF) * s;
    for (let j = -26; j <= 26; j++) for (let i = -26; i <= 26; i++) {
      const lx = (i / s) * c.cos - (j / s) * c.sin, lz = (i / s) * c.sin + (j / s) * c.cos;
      const deep = smooth(1.6, 0, hollow(lx, 0.6, lz, c.variant)) * smooth(13, 6, lz);
      const k = (Math.round(cz + j) * M + Math.round(cx + i)) * 4;
      m[k + 3] = Math.min(m[k + 3], 255 - deep * 255);
    }
  }
  const mt = new THREE.DataTexture(m, M, M, THREE.RGBAFormat);
  mt.minFilter = mt.magFilter = THREE.LinearFilter; mt.needsUpdate = true;
  G.uMask.value = mt;
}

// ---------- GROUND ----------
export const groundUniforms = {
  uCaves: { value: CAVES.map(c => new V3(c.x, c.z, 0)) },          // z = how brightly the cave is lit
  uPits: { value: [new THREE.Vector4(), new THREE.Vector4()] },    // x, z, radius
};
// Mountain rock, scree, high meadow and snow. Shared by the valley's rim and the peaks behind it, so there is no join.
const ALPINE = /* glsl */`
vec3 alpine(vec3 w,vec3 N,float hollow,float away){
  float n=vnoise(w.xz*.021), f=vfbm(w.xz*.09), g=vfbm(w.xz*.37+w.y*.2), fine=smoothstep(420.,140.,away); vec3 a; vec2 R=tri(w,N,.034,0.,a); relief=a*.55*fine;
  float bed=vnoise(vec2(w.y*.16+n*7.+f*2.,3.)); vec3 c=mix(vec3(.150,.140,.150),vec3(.335,.305,.285),f*.75+bed*.35-.1)*mix(1.,R.y,.35*fine)*(.86+.28*g);
  c=mix(c,vec3(.235,.215,.195)*(.8+.4*g),smoothstep(.70,.82,N.y+(g-.5)*.12)*.7);                                                       // scree
  c=mix(c,mix(vec3(.10,.165,.05),vec3(.20,.225,.08),f),smoothstep(.66,.80,N.y+(f-.5)*.25)*smoothstep(104.,70.,w.y+(n-.5)*36.));       // grass
  // Snow lies where it isn't too steep, stays in the gullies, and slips off the crests.
  float sn=smoothstep(.0,.13,N.y-.50+hollow*.30+(g-.5)*.18)*smoothstep(-10.,16.,w.y-98.+(n-.5)*46.+(f-.5)*40.+hollow*26.); relief*=1.-.85*sn;
  return mix(c,vec3(.70,.76,.86)*(.94+.1*g),sn); }`;
export function makeGround(coarse = false) {
  const mat = toon({}, {
    vWorld: true, relief: 'world',
    uniforms: groundUniforms,
    vPars: 'varying vec3 vN;', vNormal: 'vN=objectNormal;',
    fPars: 'varying vec3 vN; uniform vec3 uCaves[20]; uniform vec4 uPits[2]; float gDeep; float gLit;' + `\n${ALPINE}`,
    fColor: /* glsl */`
      for(int i=0;i<2;i++) if(uPits[i].z>0. && distance(vW.xz,uPits[i].xy)<uPits[i].z+(vnoise(vW.xz*1.3)-.5)*.7+(vnoise(vW.xz*5.)-.5)*.22) discard;
      vec2 p=vW.xz; vec4 m=texture2D(uMask,worldUv(p)); float slope=normalize(vN).y;
      float n1=vnoise(p*.9),n2=vnoise(p*4.), away=distance(cameraPosition,vW), near=smoothstep(60.,12.,away);
      vec3 N=normalize(vN), eye=normalize(cameraPosition-vW);
      // Slide the dirt texture by its own height, so pebbles stand up from the trail (parallax).
      vec2 q=p; vec2 lean=eye.xz/max(eye.y,.3)*.075*near; for(int i=0;i<3;i++) q=p+lean*(flatTx(q,.31,1.).z-.5);
      vec4 D=flatTx(q,.31,1.), T=flatTx(p,.42,2.), S=flatTx(p,.27,7.);
      vec3 c=grassCol(p,m.b)*(.8+.2*n1)*mix(1.,T.w*1.12,.75*smoothstep(110.,20.,away));
      vec3 dirt=mix(vec3(.27,.185,.105),vec3(.39,.295,.185),n1)*mix(1.,D.w*1.2,.45+.5*near);
      // Where dirt meets grass, whichever stands higher wins, so the edge follows the stones and stems.
      float dk=smoothstep(.30,.60,m.r+(n1-.5)*.35+(n2-.5)*.10+(D.z-T.z)*.32*near); c=mix(c,dirt,dk); relief=mix(vec3(T.x,0.,T.y)*.55,vec3(D.x,0.,D.y)*1.25,dk)*(.25+.75*near);
      float st=vnoise(vec2(vW.y*.35+vnoise(p*.05)*4.,1.));
      float rk=smoothstep(.87,.74,slope+(n1-.5)*.1+(T.z-.5)*.06);
      if(rk>.004){ vec3 keep=relief; relief=vec3(0.); vec2 R=rockTx(vW,N,mix(.13,.021,smoothstep(45.,150.,away)),.95); c=mix(c,mix(vec3(.25,.225,.205),vec3(.42,.365,.30),st)*R.y,rk); relief=mix(keep,relief,rk); }
      float sk=smoothstep(1.5,.7,vW.y+(n1-.5)*.7+(S.z-.5)*.3); c=mix(c,vec3(.50,.42,.29)*S.w,sk); relief=mix(relief,vec3(S.x,0.,S.y)*.8,sk);
      float hill=smoothstep(238.,266.,length(p)+(n1-.5)*8.); if(hill>0.){ vec3 keep=relief; vec3 m2=alpine(vW,N,0.,away); c=mix(c,m2,hill); relief=mix(keep,relief,hill); }
      c*=1.-m.g*.42;
      gDeep=1.-m.a; gLit=0.;
      if(gDeep>.01){ for(int i=0;i<20;i++) if(distance(p,uCaves[i].xy)<17.) gLit=uCaves[i].z/(1.+pow(distance(p,uCaves[i].xy)*.17,2.)); vec4 F=flatTx(q,.23,0.); c=mix(c,vec3(.27,.235,.21)*mix(1.,D.w,.5)*mix(1.,F.w*1.15,.75),gDeep); relief=mix(relief,vec3(F.x,0.,F.y)*.9+vec3(D.x,0.,D.y)*.6,gDeep); }
      diffuseColor.rgb=c;`,
    fLight: 'outgoingLight*=mix(1.,.10,gDeep); if(gLit>0.){ vec3 toL=vec3(0.,3.2,0.); for(int i=0;i<20;i++) if(distance(vW.xz,uCaves[i].xy)<17.) toL=vec3(uCaves[i].x-vW.x,3.2,uCaves[i].y-vW.z); outgoingLight+=diffuseColor.rgb*gLit*gDeep*vec3(.55,1.15,1.05)*(.35+1.1*saturate(dot(normal,normalize(mat3(viewMatrix)*toL)))); }',
  });
  const group = new THREE.Group(), chunks = 8, seg = 40, step = SIZE / chunks / seg;
  for (let cz = 0; cz < chunks; cz++) for (let cx = 0; cx < chunks; cx++) {
    const pos = [], nor = [], idx = [], w = seg + 1;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const x = -HALF + (cx * seg + i) * step, z = -HALF + (cz * seg + j) * step;
      pos.push(x, heightAt(x, z), z); nor.push(...normalAt(x, z, 1.5));
    }
    for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1; idx.push(a, c, b, b, c, d);
    }
    const mesh = new THREE.Mesh(geo(pos, nor, idx), mat);
    mesh.receiveShadow = true; group.add(mesh);
  }
  // The mountains carry on from the square edge of the ground, using the same height function, so the two meet exactly.
  const pos = [], idx = [], A = coarse ? 460 : 900, R = coarse ? 60 : 118, W = A + 1, at = (j, i) => j * W + (i + A) % A;
  for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
    const a = (i % A) / A * Math.PI * 2, c = Math.cos(a), k = Math.sin(a), d0 = 319.9 / Math.max(Math.abs(c), Math.abs(k)), d = d0 + (1180 - d0) * (j / R) ** 1.3, x = c * d, z = k * d;
    pos.push(x, raw(x, z) - (j ? 0 : 0.15) - smooth(900, 1180, d) * 90, z);
    if (j < R && i < A) { const a0 = j * W + i, b = a0 + W; idx.push(a0, a0 + 1, b, a0 + 1, b + 1, b); }
  }
  // hollow: is this spot lower than the ground around it (a gully, above 0) or higher (a crest, below 0)?
  const hollow = []; for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) { let s = 0; for (const [a, b] of [[-2, 0], [2, 0], [0, -3], [0, 3], [-1, -2], [1, 2], [-1, 2], [1, -2]]) s += pos[at(clamp(j + a, 0, R), (i + b + A) % A) * 3 + 1]; hollow.push(clamp((s / 8 - pos[(j * W + i) * 3 + 1]) / 7, -1, 1)); }
  const fg = geo(pos, null, idx, { aHollow: [hollow, 1] }); fg.computeVertexNormals();
  const fn = fg.attributes.normal; for (let j = 0; j <= R; j++) { const a = j * W, b = a + A, v = new V3().fromBufferAttribute(fn, a).add(new V3().fromBufferAttribute(fn, b)).normalize(); fn.setXYZ(a, v.x, v.y, v.z); fn.setXYZ(b, v.x, v.y, v.z); }
  const rockAndSnow = toon({}, {
    vPars: 'attribute float aHollow; varying float vHol; varying vec3 vN;', vNormal: 'vN=objectNormal; vHol=aHollow;', fPars: `varying vec3 vN; varying float vHol;\n${ALPINE}`, relief: 'world',
    fColor: 'diffuseColor.rgb=alpine(vW,normalize(vN),vHol,distance(cameraPosition,vW))*(1.-.28*max(vHol,0.)+.12*max(-vHol,0.));',
    fLight: 'outgoingLight=mix(outgoingLight,uHorizon*.55+uZenith*.75,.34*smoothstep(380.,820.,length(vW.xz)));',
  });
  // Cut the ring into slices, so the two thirds behind you aren't drawn.
  for (let k = 0, CUTS = 12; k < CUTS; k++) {
    const a = Math.round(A * k / CUTS), b = Math.round(A * (k + 1) / CUTS), g = new THREE.BufferGeometry(), part = [], ball = new THREE.Box3(), q = new V3(); for (const n of Object.keys(fg.attributes)) g.setAttribute(n, fg.attributes[n]);
    for (let j = 0; j < R; j++) for (let i = a; i < b; i++) { const s = (j * A + i) * 6; for (let t = 0; t < 6; t++) { part.push(idx[s + t]); ball.expandByPoint(q.fromArray(pos, idx[s + t] * 3)); } }
    g.setIndex(part); g.boundingSphere = ball.getBoundingSphere(new THREE.Sphere()); group.add(new THREE.Mesh(g, rockAndSnow));
  }
  return group;
}

// ---------- LAKE ----------
export function makeLake() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: G,
    vertexShader: 'varying vec3 vFogWorld; void main(){ vec4 w=modelMatrix*vec4(position,1.); vFogWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`
      #define USE_FOG
      ${NOISE}
      uniform float uTime; uniform sampler2D uHeight,uMask;
      #include <fog_pars_fragment>
      float land(vec2 p){ return texture2D(uHeight,(p+320.)/640.).r; }
      void main(){
        vec3 w=vFogWorld; vec2 p=w.xz; float depth=${WATER.toFixed(1)}-land(p);
        if(depth<-.05) discard;
        float t=uTime*.35;
        vec2 e=vec2(.12,0.);
        #define W(q) (vfbm((q)*.55+vec2(t,t*.6))+vfbm((q)*1.3-vec2(t*.8,-t*.5))*.45)
        float a=W(p); vec3 n=normalize(vec3(a-W(p+e.xy),.75,a-W(p+e.yx))*vec3(1.,1.,1.));
        vec3 v=normalize(w-cameraPosition), r=reflect(v,normalize(mix(vec3(0,1,0),n,.42))); r.y=abs(r.y)+.02;
        // Walk the height map along the reflected ray, so the hills show up in the water.
        vec3 sky=skyColor(r); float s=2.; vec3 q;
        for(int i=0;i<15;i++){ q=w+r*s; if(land(q.xz)>q.y&&abs(q.x)<310.&&abs(q.z)<310.){ sky=haze(vec3(.10,.17,.06)*(uSunCol*.8+.25),q); break; } s*=1.38; }
        float f=.04+.96*pow(1.-max(dot(-v,n),0.),4.);
        vec3 deep=mix(vec3(.10,.42,.38),vec3(.012,.10,.15),smoothstep(.1,3.4,depth))*(uSunCol*.55+uHorizon*.35);
        vec3 c=mix(deep,sky,f);
        c+=uSunCol*pow(max(dot(r,uSun),0.),420.)*7.;
        float band=sin(depth*9.-uTime*1.5+vnoise(p*.8)*5.);
        float foam=smoothstep(.34,.02,depth+vnoise(p*2.+t)*.14)+smoothstep(.75,.95,band)*smoothstep(1.,.2,depth)*.5;
        c=mix(c,vec3(.95,.98,1.)*(uSunCol*.6+uHorizon*.4),clamp(foam,0.,.85));
        c=haze(c,w);
        gl_FragColor=vec4(c,clamp(.5+depth*.5+foam,0.,.97)*smoothstep(-.05,.03,depth));
      }`,
  });
  const lake = new THREE.Mesh(new THREE.PlaneGeometry(84, 84).rotateX(-Math.PI / 2), mat);
  lake.position.y = WATER; lake.renderOrder = 2;
  return lake;
}

// ---------- GRASS ----------
// Blades are placed by the graphics card. Each has a spot in a square tile that wraps around
// the camera, so a fixed number of blades covers the whole valley as you walk.
// The square is cut into tiles, and only tiles in view are drawn (see cull.js). from and to: the ring round the camera where it grows.
function field(count, span, blade, seed, mat, { tiles = 8, from = 0, to = span * 0.86, light, simple = 22 } = {}) {
  const group = new THREE.Group(), r = rng(seed), size = span / tiles, each = Math.round(count / tiles / tiles), list = [];
  for (let j = 0; j < tiles; j++) for (let i = 0; i < tiles; i++) {
    const g = new THREE.InstancedBufferGeometry(), off = new Float32Array(each * 2), rnd = new Float32Array(each * 4); g.setIndex(blade.index);
    for (const k of Object.keys(blade.attributes)) g.setAttribute(k, blade.attributes[k]);
    for (let n = 0; n < each; n++) { off[n * 2] = (i + r()) * size; off[n * 2 + 1] = (j + r()) * size; for (let k = 0; k < 4; k++) rnd[n * 4 + k] = r(); }
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 2)); g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 4)); g.instanceCount = each;
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; group.add(m); list.push({ mesh: m, x: i * size, z: j * size, full: blade.index, light: light && blade.userData.light });
  }
  fieldTiles(list, size, span, span * 0.36, from, to, simple);
  group.userData.set = k => { for (const t of list) t.mesh.geometry.instanceCount = Math.round(each * k); };
  return group;
}
const FIELD = (span, near, clump) => `
  vec2 cam=cameraPosition.xz+vec2(-viewMatrix[0][2],-viewMatrix[2][2])*${(span * 0.36).toFixed(1)};
  vec2 wp=mod(aOff-cam+${(span / 2).toFixed(1)},${span.toFixed(1)})-${(span / 2).toFixed(1)}+cam;
  vec4 hm=texture2D(uHeight,(wp+320.5)/641.);
  float dc=distance(wp,cameraPosition.xz), k=hm.a*${clump};
  k*=smoothstep(${(span * 0.86).toFixed(1)},${(span * 0.66).toFixed(1)},dc)${near ? `*smoothstep(${near[0].toFixed(1)},${near[1].toFixed(1)},dc)` : ''};
  k*=step(.12,k);
  float gust=smoothstep(.45,.85,vnoise(wp*.055-vec2(uTime*.55,uTime*.3)))*uWind;
  float sway=(vnoise(wp*.35+uTime*.9)-.5)*uWind;`;
export function makeGrass(quality) {
  const blade = segs => {
    const p = [], n = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, w = 0.5 * (1 - t ** 1.6);
      if (i === segs) { p.push(0, 1, 0); n.push(0, 1, 0); } else { p.push(-w, t, 0, w, t, 0); n.push(0, 1, 0, 0, 1, 0); }
      if (i < segs - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } else if (i === segs - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2);
    }
    const g = geo(p, n, idx), few = []; for (let i = 0; i + 2 < segs; i += 2) { const a = i * 2; few.push(a, a + 1, a + 4, a + 4, a + 1, a + 5); } few.push(segs * 2 - 4, segs * 2 - 3, segs * 2);      // every other joint, for blades further off
    g.userData.light = new THREE.BufferAttribute(new Uint16Array(few), 1); return g;
  };
  const grassMat = (span, near, width, tall) => toon({ side: THREE.DoubleSide }, {
    vWorld: true, up: true,
    vPars: 'attribute vec2 aOff; attribute vec4 aRnd; varying vec3 vC; varying float vT; varying float vX;',
    vNormal: `${FIELD(span, near, '1.')} objectNormal=normalize(vec3(hm.g,sqrt(max(0.,1.-hm.g*hm.g-hm.b*hm.b)),hm.b)+vec3(aRnd.x-.5,0.,aRnd.y-.5)*.22);`,
    vPos: /* glsl */`
      float t=position.y, a=aRnd.x*6.283, tall=k*(${tall.toFixed(2)}*(.55+.6*aRnd.y)+.35*vnoise(wp*.09)*k);
      vec4 mk=texture2D(uMask,worldUv(wp));
      vec2 side=vec2(cos(a),sin(a)), lean=vec2(-side.y,side.x)*(.12+.3*aRnd.z);
      lean+=vec2(.8,.45)*(gust*.75+sway*.55);
      vec2 away=wp-uPlayer.xz; float pd=length(away); float push=smoothstep(1.,.15,pd)*step(abs(hm.r-uPlayer.y),1.2);
      lean+=away/max(pd,.05)*push*1.3;
      float bend=t*t;
      transformed=vec3(wp.x,hm.r-.04,wp.y);
      transformed.xz+=side*position.x*${width.toFixed(3)}*(.7+.6*aRnd.w)*step(.01,k)*(1.+dc*.012)+lean*bend*tall;
      transformed.y+=t*tall*(1.-.28*min(dot(lean,lean),1.6)*t)*(1.-push*.45);
      vec3 base=grassCol(wp,mk.b)*(1.-mk.g*.42);
      vC=mix(base*.62,mix(base*1.18,vec3(.50,.53,.13),.22+.35*gust*aRnd.w),pow(t,.8))*(.88+.24*aRnd.z);
      vC=mix(vC,base,smoothstep(${(span * 0.3).toFixed(1)},${(span * 0.72).toFixed(1)},dc)*.8);
      vT=t; vX=position.x;`,
    fPars: 'varying vec3 vC; varying float vT; varying float vX;',
    fColor: 'float up=clamp(vT,0.,1.), fold=smoothstep(-.10,.06,vX/max(.15,1.-pow(up,1.6))); diffuseColor.rgb=vC*mix(.74,1.14,fold)*(1.-.3*exp(-up*7.));',
    fLight: 'float back=pow(max(dot(normalize(vW-cameraPosition),uSun),0.),6.); float tipK=clamp(vT,0.,1.); outgoingLight+=diffuseColor.rgb*uSunCol*back*tipK*tipK*.5;',
  });
  const near = field(130000, 58, blade(4), 5, grassMat(58, null, 0.052, 0.52), { light: true, simple: 11, tiles: 7 });
  const far = field(120000, 170, blade(2), 6, grassMat(170, [15, 26], 0.17, 0.6), { tiles: 8, from: 15 });
  // Wildflowers. Each head is a shallow dish of a few triangles, and the shader draws the petals on it with soft, rounded edges:
  // ox-eye daisies, buttercups, meadow cranesbill and poppies, in drifts.
  const p = [], n = [], idx = [], part = [], RIM6 = 7;
  const v = (x, y, z, k, a, b) => { p.push(x, y, z); n.push(0, 1, 0); part.push(k, a, b); return p.length / 3 - 1; };
  idx.push(v(-0.009, 0, 0, 0, 0, 0), v(0.009, 0, 0, 0, 0, 0), v(0, 1, 0, 0, 0, 0)); idx.push(v(0, 0.30, 0, 0, 0, 0), v(0.10, 0.62, 0.03, 0, 0, 0), v(0.015, 0.42, 0.02, 0, 0, 0));      // a stem with one narrow leaf
  const mid = v(0, 1, 0, 1, 0, 0), ring = [0.5, 1.08].map(R => [...Array(RIM6)].map((_, i) => { const a = i / RIM6 * 6.2832, x = Math.cos(a) * R, z = Math.sin(a) * R; return v(x, 1, z, 1, x, z); }));
  for (let i = 0; i < RIM6; i++) { const j = (i + 1) % RIM6; idx.push(mid, ring[0][j], ring[0][i], ring[0][i], ring[0][j], ring[1][i], ring[0][j], ring[1][j], ring[1][i]); }
  const bloom = geo(p, n, idx, { aPart: [part, 3] }), few = idx.slice(0, 3); for (let i = 0; i < RIM6; i++) few.push(mid, ring[1][(i + 1) % RIM6], ring[1][i]); bloom.userData.light = new THREE.BufferAttribute(new Uint16Array(few), 1);
  const flowers = field(15000, 80, bloom, 9, toon({ side: THREE.DoubleSide, alphaTest: 0.35, alphaToCoverage: true }, {
    vWorld: true, up: true,
    vPars: 'attribute vec2 aOff; attribute vec4 aRnd; attribute vec3 aPart; varying vec3 vF; varying vec3 vK;',
    vNormal: `${FIELD(80, null, 'smoothstep(.56,.72,vnoise(wp*.05+31.)+aRnd.x*.12)')}
      float on=step(.3,k), kind=vnoise(wp*.032+70.); kind=kind<.36?0.:kind<.52?1.:kind<.66?2.:3.; float cup=kind<.5?.10:kind<1.5?.42:kind<2.5?.26:.50, big=(kind<.5?.092:kind<1.5?.068:kind<2.5?.080:.105)*(.82+.48*aRnd.z);
      vec2 tip=(aRnd.wx-.5)*.95; vec3 face=normalize(vec3(tip.x+.12,1.,tip.y+.08)); float rr=length(aPart.yz);
      objectNormal=aPart.x<.5?vec3(0.,1.,0.):normalize(face-vec3(aPart.y,0.,aPart.z)*cup*1.3);`,
    vPos: /* glsl */`
      float h=(.36+.35*aRnd.y)*on, ca=cos(aRnd.y*6.3), sa=sin(aRnd.y*6.3); mat2 spin=mat2(ca,sa,-sa,ca);
      vec3 s1=normalize(cross(face,vec3(0.,0.,1.))), s2=cross(s1,face); vec2 q=spin*aPart.yz;
      vec3 head=(s1*q.x+s2*q.y+face*cup*rr*rr*.75)*big*on*(1.+dc*.028);
      vec2 leafy=spin*position.xz*on*(1.-aPart.x);
      transformed=vec3(wp.x+leafy.x,hm.r+position.y*h,wp.y+leafy.y)+head*aPart.x;
      transformed.xz+=vec2(.8,.45)*(gust*.5+sway*.4)*position.y*h;
      vF=aPart; vK=vec3(kind,aRnd.y,aRnd.w);`,
    fPars: 'varying vec3 vF; varying vec3 vK;',
    fColor: /* glsl */`
      if(vF.x<.5) diffuseColor.rgb=vec3(.13,.27,.05);
      else {
        float kd=floor(vK.x+.5), rr=length(vF.yz), an=atan(vF.z,vF.y)+vK.y*6.28, num=kd<.5?17.:kd<2.5?5.:4., cell=an*num/6.2832, id=floor(cell), u=fract(cell)*2.-1., one=h21(vec2(mod(id,num),floor(vK.z*97.)));
        // How far out this petal reaches at this angle: rounded at the tip, no two alike.
        float round1=kd<.5?.55:kd<1.5?.34:kd<2.5?.40:.22, edge=(.88+.12*one)*(1.-round1*pow(abs(u),kd<.5?3.:2.6))-(kd>2.5?.035*sin(an*19.+one*6.):0.)-(kd>1.5&&kd<2.5?.05*exp(-u*u*40.):0.);
        float soft=max(fwidth(rr)*1.3,.035); diffuseColor.a=clamp(.5+(edge-rr)/soft,0.,1.)*mix(1.,smoothstep(1.,.90,abs(u)),(kd<.5?.85:.55)*smoothstep(.30,.75,rr)*smoothstep(.10,.03,fwidth(rr)));
        float vein=(.5+.5*sin(u*(kd<.5?9.:15.)+one*3.))*smoothstep(.15,.6,rr)*smoothstep(.10,.03,fwidth(rr)), shade=smoothstep(1.,.45,abs(u));
        vec3 petal=kd<.5?vec3(.92,.90,.85):kd<1.5?mix(vec3(.93,.50,.03),vec3(.97,.70,.07),smoothstep(.2,.9,rr)):kd<2.5?mix(vec3(.62,.55,.90),vec3(.34,.24,.80),smoothstep(.12,.75,rr)):mix(vec3(.62,.07,.09),vec3(.90,.24,.22),smoothstep(.25,1.,rr));
        petal*=(.80+.20*shade)*(1.-.13*vein)*(.92+.16*one);
        // The middle: a domed yellow disc on a daisy, a small tuft on the others, dark on a poppy.
        float eye=kd<.5?.30:kd<1.5?.22:kd<2.5?.14:.20, m=smoothstep(eye+.05,eye-.05,rr), dots=.72+.5*h21(floor(vF.yz*26.)); vec3 core=kd<.5?mix(vec3(.72,.36,.02),vec3(.98,.72,.10),smoothstep(.0,.26,rr)):kd<1.5?vec3(.80,.58,.05):kd<2.5?vec3(.86,.84,.66):vec3(.06,.05,.05);
        if(kd>2.5) petal=mix(petal,vec3(.10,.02,.03),smoothstep(.46,.24,rr)*.8);
        diffuseColor.rgb=mix(petal,core*mix(1.,dots,smoothstep(.10,.03,fwidth(rr))),m)*(gl_FrontFacing?1.:.80);
      }`,
    fLight: 'float bk=pow(max(dot(normalize(vW-cameraPosition),uSun),0.),4.); outgoingLight+=diffuseColor.rgb*uSunCol*bk*.45*vF.x;',      // petals glow when the sun is behind them
  }), { light: true, simple: 9, to: 64, tiles: 6 });
  // Loose stones along the trails: the same trick, but they only show where there is dirt.
  const stoneG = new THREE.IcosahedronGeometry(1, 1), sp = stoneG.attributes.position; stoneG.deleteAttribute('uv');
  for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), n = 1 + noise3(x * 1.4 + 9, y * 1.4, z * 1.4) * 0.45; sp.setXYZ(i, x * n, y * n * 0.62, z * n); }
  stoneG.computeVertexNormals(); stoneG.setIndex([...Array(sp.count).keys()]);
  const stones = field(3400, 46, stoneG, 12, toon({}, {
    vWorld: true, tex: [[1, 0.6, 0.6, 0.5]],
    vPars: 'attribute vec2 aOff; attribute vec4 aRnd; varying float vR;',
    vNormal: `${FIELD(46, null, '1.')} vec4 mk=texture2D(uMask,worldUv(wp)); float on=smoothstep(.35,.6,mk.r)*step(.5,mk.a)*step(.80-.55*smoothstep(.95,.6,mk.r),aRnd.y)*smoothstep(23.,17.,dc);
      float sa=sin(aRnd.x*6.3),ca=cos(aRnd.x*6.3); mat3 turn=mat3(ca,0.,-sa,0.,1.,0.,sa,0.,ca); objectNormal=turn*objectNormal;`,
    vPos: 'vR=aRnd.w; vec3 st=turn*(position*vec3(1.,.8+.5*aRnd.z,.75+.4*aRnd.w)); transformed=vec3(wp.x,hm.r,wp.y)+(st+vec3(0.,.22,0.))*(.028+.10*pow(aRnd.z,4.))*on;',
    fPars: 'varying float vR;', fColor: 'diffuseColor.rgb=mix(vec3(.27,.215,.16),vec3(.44,.40,.35),vR);',
  }), { to: 23, tiles: 6 });
  const set = q => { const few = Math.min(1, 0.2 + q * 0.8); near.userData.set(q); far.userData.set(q); flowers.userData.set(few); stones.userData.set(q > 0.3 ? few : 0); };
  set(quality);
  const group = new THREE.Group(); group.add(near, far, flowers, stones); group.userData.set = set;
  return group;
}

// ---------- TREES ----------
function leafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), r = rng(3); x.scale(4, 4); x.lineCap = 'round';
  x.strokeStyle = '#50483c'; for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + r() * 0.4; x.lineWidth = 1.3; x.beginPath(); x.moveTo(64, 64); x.quadraticCurveTo(64 + Math.cos(a) * 24, 64 + Math.sin(a) * 24, 64 + Math.cos(a + 0.3) * 46, 64 + Math.sin(a + 0.3) * 46); x.stroke(); }      // twigs
  for (let i = 0; i < 88; i++) {                         // back leaves dark, front leaves light. Each has a point, a midrib and veins
    const light = 96 + i * 1.35 + r() * 26, a = r() * 6.283, d = Math.sqrt(r()) * 47, s = 6 + r() * 3.6, side = t => { x.moveTo(-s * 1.25, 0); x.bezierCurveTo(-s * 0.7, -s * 0.85 * t, s * 0.45, -s * 0.72 * t, s * 1.4, 0); };
    x.save(); x.translate(64 + Math.cos(a) * d, 64 + Math.sin(a) * d); x.rotate(a + (r() - 0.5) * 1.9);
    for (const t of [1, -1]) { const g = Math.min(255, light * (t > 0 ? 1.06 : 0.86)); x.fillStyle = `rgb(${g},${g},${g})`; x.beginPath(); side(t); x.closePath(); x.fill(); }
    x.strokeStyle = 'rgba(255,255,255,.45)'; x.lineWidth = 0.55; x.beginPath(); x.moveTo(-s * 1.7, 0); x.lineTo(s * 1.25, 0); x.stroke();
    x.strokeStyle = 'rgba(0,0,0,.20)'; x.lineWidth = 0.35; x.beginPath(); for (let k = -2; k <= 2; k++) for (const t of [1, -1]) { x.moveTo(k * s * 0.36, 0); x.lineTo(k * s * 0.36 + s * 0.38, t * s * (0.42 - Math.abs(k) * 0.07)); } x.stroke(); x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.anisotropy = 8; return t;
}
// One pine bough seen from above: a twig with side shoots, all bristling with needles. Grey, so each tree can tint it.
function boughTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'), r = rng(14); x.lineCap = 'round';
  const bristle = (x0, y0, x1, y1, len, n, dim) => { const a = Math.atan2(y1 - y0, x1 - x0); for (let i = 0; i < n; i++) { const t = (i + r()) / n, px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t, side = i % 2 ? 1 : -1, q = a + side * (0.55 + r() * 0.5), l = len * (0.7 + r() * 0.5) * (1 - t * 0.35), g = Math.round((95 + r() * 110 + t * 40) * dim); x.strokeStyle = `rgb(${g},${g},${g})`; x.lineWidth = 2.2 + r() * 1.3; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(q) * l * 0.5, py + Math.sin(q) * l * 0.5, px + Math.cos(q - side * 0.22) * l, py + Math.sin(q - side * 0.22) * l); x.stroke(); } };
  for (const dim of [0.62, 1]) for (let k = 0; k < 13; k++) for (const s of [-1, 1]) { const t = (k + (s > 0 ? 0.5 : 0) + (dim < 1 ? 0.3 : 0)) / 13.5, x0 = 8 + t * 455, l = 112 * (1 - t) ** 0.7 * (0.8 + r() * 0.3) + 12, x1 = x0 + l * 0.72, y1 = 128 + s * l * 0.94; x.strokeStyle = `rgb(${70 * dim},${58 * dim},${48 * dim})`; x.lineWidth = 3; x.beginPath(); x.moveTo(x0, 128); x.lineTo(x1, y1); x.stroke(); bristle(x0, 128, x1, y1, 25, Math.round(l * 0.62) + 8, dim); }
  x.strokeStyle = '#4c3d30'; x.lineWidth = 6; x.beginPath(); x.moveTo(0, 128); x.lineTo(470, 128); x.stroke(); bristle(4, 128, 484, 128, 27, 210, 1);
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.anisotropy = 4; return t;
}
// A cloud of leaf cards. Normals point out from the middle, which makes it shade like one soft ball.
function leafCloud(blobs, cards, size, r) {
  const p = [], n = [], uv = [], idx = [], shade = [], mid = [], a = new V3(), b = new V3(), d = new V3();
  for (const [bx, by, bz, br] of blobs) for (let i = 0; i < cards * br; i++) {
    d.set(r() * 2 - 1, r() * 2 - 0.8, r() * 2 - 1).normalize();
    const q = br * (0.72 + r() * 0.28), s = size * (0.75 + r() * 0.5);
    a.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(d).normalize(); b.crossVectors(d, a);
    a.addScaledVector(d, (r() - 0.5) * 1.1).normalize(); b.crossVectors(d, a).normalize().addScaledVector(d, (r() - 0.5) * 0.9); b.addScaledVector(a, -a.dot(b)).normalize();      // keep the card square, so leaves aren't sheared
    const k = p.length / 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = d.x * q + (a.x * sx + b.x * sy) * s, y = d.y * q * 0.86 + (a.y * sx + b.y * sy) * s, z = d.z * q + (a.z * sx + b.z * sy) * s;
      p.push(bx + x, by + y, bz + z);
      const l = Math.hypot(x, y + 0.15 * br, z); n.push(x / l, (y + 0.15 * br) / l, z / l);
      uv.push((sx + 1) / 2, (sy + 1) / 2); mid.push(bx + d.x * q, by + d.y * q * 0.86, bz + d.z * q); shade.push(clamp(0.5 + 0.5 * y / br + (r() - 0.5) * 0.25));
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  return geo(p, n, idx, { uv: [uv, 2], aShade: [shade, 1], aMid: [mid, 3] });
}
// Clean up a cut-out texture: take the black fringe off its edges, keep it from thinning out in the distance,
// and fade cards seen edge-on, which would show as streaks.
const CUT = 'float cov=diffuseColor.a; diffuseColor.rgb/=max(cov,.2); vec2 tw=fwidth(vMapUv)*TEXELS; vec3 flat3=normalize(cross(dFdx(vW),dFdy(vW))); diffuseColor.a=cov*(1.+.22*max(0.,log2(min(tw.x,tw.y)+1e-4)))*smoothstep(.06,.30,abs(dot(flat3,normalize(cameraPosition-vW))));';
export function makeTrees(coarse = false) {
  const group = new THREE.Group(), r = rng(21), leaf = leafTexture(), dummy = new THREE.Object3D(), REACH = coarse ? 40 : 66;
  const stand = (list, y, r) => list.map(t => { dummy.position.set(t.x, t.y - 0.25, t.z); dummy.rotation.set(0, t.yaw, 0); dummy.scale.setScalar(t.s); dummy.updateMatrix(); return { ...t, matrix: dummy.matrix.toArray(), y: t.y + y * t.s, r: r * t.s }; });
  const leafMat = toon({ map: leaf, alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide }, {
    up: true,
    vPars: 'attribute float aShade; attribute vec3 aMid; varying float vS;',
    // Every corner of a card gets the same push, worked out at its middle, so leaves sway without tearing.
    vPos: `vS=aShade; vec3 ip=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float fl=vnoise(ip.xz*.05-uTime*.4+aMid.xy*.25);
      transformed+=(vec3(.5,.1,.3)*(fl-.4)*.55+normalize(aMid-vec3(0.,4.,0.))*sin(uTime*2.6+aMid.x*3.+aMid.z*2.+ip.x)*.035)*uWind*smoothstep(1.,6.,aMid.y);`,
    fPars: 'varying float vS;',
    fColor: `${CUT.replace('TEXELS', '512.')} diffuseColor.rgb*=mix(.50,1.75,vS);`,
    fLight: 'float back=pow(max(dot(normalize(vW-cameraPosition),uSun),0.),4.); outgoingLight+=diffuseColor.rgb*uSunCol*back*.55*clamp(vS,0.,1.);',
  });
  const bark = (c, birch) => toon({ color: c }, { relief: 'world', vPars: 'varying vec3 vN;', vNormal: VN, fPars: 'varying vec3 vN;',
    fColor: birch ? 'vec3 a; vec2 r=tri(vW*vec3(1.,.5,1.),normalize(vN),.8,3.,a); relief=a*.45; float g=vnoise(vec2((vW.x-vW.z)*2.6,vW.y*8.)); diffuseColor.rgb*=mix(1.,r.y*1.2,.45); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.04,.035),smoothstep(.70,.80,g));'
      : 'vec3 a; vec2 r=tri(vW,normalize(vN),.72,3.,a); relief=a*1.5; diffuseColor.rgb*=r.y*1.35; vec3 m; vec2 t=tri(vW,normalize(vN),1.1,2.,m); float moss=smoothstep(.62,.78,vnoise(vW.xz*2.+vW.y*.6)+t.x*.25); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.17,.04)*t.y,moss*.8);' });
  for (const kind of ['oak', 'gold']) for (const v of [0, 1]) {
    const list = TREES.filter((t, i) => t.kind === kind && i % 2 === v), gold = kind === 'gold', h = gold ? 6.4 : 4.6;
    const top = new V3(v ? 0.6 : -0.4, h, 0.3), parts = [tube([new V3(0, -0.4, 0), new V3(0.05, 0.4, 0), new V3(0.25, h * 0.5, 0.1), top], gold ? [0.32, 0.2, 0.16, 0.1] : [0.68, 0.38, 0.3, 0.2])];
    const blobs = gold ? [[top.x, h, 0.3, 1.8], [0.2, h + 1.7, 0.2, 1.4], [-0.7, h - 1.3, -0.4, 1.35], [1.3, h - 0.9, 0.8, 1.25]]
      : [[top.x, h + 0.9, 0.3, 2.4], [2.1, h + 0.1, 0.4, 1.75], [-1.9, h + 0.2, -0.5, 1.85], [0.3, h - 0.1, 2.0, 1.65], [0.2, h + 0.1, -2.0, 1.7]];
    for (const b of blobs.slice(1)) parts.push(tube([new V3(0.2, h * 0.48, 0.1), new V3(b[0] * 0.6, h * 0.72, b[2] * 0.6), new V3(b[0], b[1], b[2])], [gold ? 0.09 : 0.2, gold ? 0.07 : 0.14, 0.05], 5));
    const trunk = merge(parts), leaves = leafCloud(blobs, gold ? 34 : 30, gold ? 0.62 : 0.78, r), sparse = leafCloud(blobs, gold ? 14 : 12, gold ? 0.94 : 1.2, rng(7 + v));
    group.add(crowd([{ near: trunk, mat: bark(gold ? '#d9d0bf' : '#6f5340', gold) }, { near: leaves, far: sparse, mat: leafMat, tint: (c, t) => gold ? c.setHSL(0.095 + (t.yaw % 1) * 0.05, 0.85, 0.42 + (t.s - 1) * 0.12) : c.setHSL(0.225 + (t.yaw % 1) * 0.055, 0.6, 0.25 + (t.s - 1) * 0.1) }], stand(list, h, gold ? 5 : 6.5), REACH, 30).group);
  }
  // Pines: whorls of drooping boughs, each a card painted with needles, round a dark core that keeps the tree full from far away.
  const boughs = { p: [], n: [], uv: [], sh: [], idx: [] }, slim = [], core = [], WH = coarse ? 9 : 11, SEG = coarse ? 2 : 3;
  for (let k = 0; k < WH; k++) {
    const t = k / (WH - 1), y = 1.35 + t * 7.9, len = 2.75 * (1 - t) ** 0.82 + 0.42, num = t > 0.8 ? 5 : t > 0.45 ? 7 : 9;
    for (let i = 0; i < num; i++) {
      const a = (i + (k % 2) * 0.5 + (r() - 0.5) * 0.5) / num * 6.2832, L = len * (0.82 + r() * 0.32), w = L * 0.36 + 0.16, up = 0.30 + t * 0.35, droop = (0.62 - t * 0.30) * L, roll = (r() - 0.5) * 0.7, c = Math.cos(a), s = Math.sin(a), y0 = y + (r() - 0.5) * 0.35, b = boughs.p.length / 3;
      for (let j = 0; j <= SEG; j++) { const u = j / SEG, d = 0.04 + u * L, h = y0 + up * u * L * 0.6 - droop * u * u + 0.10 * L * u ** 4; for (const v of [-1, 0, 1]) { boughs.p.push(c * d - s * v * w, h + (v ? -0.16 * w - 0.10 * u + v * roll * w * 0.5 : 0), s * d + c * v * w); const m = new V3(c * 0.62 - s * v * 0.35, 0.72, s * 0.62 + c * v * 0.35).normalize(); boughs.n.push(m.x, m.y, m.z); boughs.uv.push(u, 0.5 + v * 0.5); boughs.sh.push(0.12 + u * 0.72 + t * 0.12 + (v ? 0 : 0.06)); } }
      for (let j = 0; j < SEG; j++) for (let v = 0; v < 2; v++) { const q = b + j * 3 + v; boughs.idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); }
      for (const [f, g] of SEG > 2 ? [[0, 2], [2, SEG]] : [[0, 1], [1, 2]]) for (let v = 0; v < 2; v++) { const q = b + f * 3 + v, w2 = b + g * 3 + v; slim.push(q, q + 1, w2, q + 1, w2 + 1, w2); }
    }
    if (k < WH - 1) { const S = 9, R = len * 0.50, p = [], n = [], uv = [], sh = [], idx = []; for (let i = 0; i <= S; i++) { const a = (i % S) / S * 6.2832 + k, c = Math.cos(a), s = Math.sin(a), q = R * (i % 2 ? 1 : 0.7); p.push(c * 0.03, y + 1.15, s * 0.03, c * q, y - 0.30 - R * 0.18, s * q); n.push(c * 0.6, 0.8, s * 0.6, c * 0.8, 0.6, s * 0.8); uv.push(0.30, 0.5, 0.30, 0.5); sh.push(0.10, 0.16); if (i < S) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); } core.push(geo(p, n, idx, { uv: [uv, 2], aShade: [sh, 1] })); }
  }
  const pines = TREES.filter(t => t.kind === 'pine'), needles = merge([geo(boughs.p, boughs.n, boughs.idx, { uv: [boughs.uv, 2], aShade: [boughs.sh, 1] })]), thin = needles.clone(), heart = merge(core), pineTrunk = tube([new V3(0, -0.4, 0), new V3(0, 0.4, 0), new V3(0.05, 3, 0.02), new V3(0, 9.4, 0)], [0.46, 0.33, 0.24, 0.04], 9);
  const needleMat = toon({ map: boughTexture(), alphaTest: 0.38, alphaToCoverage: true, side: THREE.DoubleSide }, { up: true, vPars: 'attribute float aShade; varying float vS;', fPars: 'varying float vS;',
    vPos: 'vS=aShade; transformed.xz+=vec2(.8,.5)*sin(uTime*1.1+instanceMatrix[3].x)*.012*position.y*uWind; transformed.y+=sin(uTime*2.1+position.x*1.7+position.z*2.3+instanceMatrix[3].z)*.035*uWind*smoothstep(.3,.9,aShade);',
    fColor: CUT.replace('TEXELS', '400.') + ' diffuseColor.rgb*=mix(vec3(.42,.50,.52),vec3(1.95,1.85,1.35),vS*vS)*(.82+.36*vnoise(vW.xz*1.3+vW.y));',
    fLight: 'float back=pow(max(dot(normalize(vW-cameraPosition),uSun),0.),4.); outgoingLight+=diffuseColor.rgb*uSunCol*back*.35*vS;' });
  const heartMat = toon({ side: THREE.DoubleSide }, { up: true, tex: [[2, 0.8, 1.2, 1.0]], vPars: 'attribute float aShade;', vPos: 'transformed.xz+=vec2(.8,.5)*sin(uTime*1.1+instanceMatrix[3].x)*.012*position.y*uWind;', fColor: 'diffuseColor.rgb*=.42;' });
  thin.setIndex(slim);
  const green = (c, t) => c.setHSL(0.335 + (t.yaw % 1) * 0.055, 0.40, 0.19 + (t.s - 1) * 0.06);
  group.add(crowd([{ near: pineTrunk, mat: bark('#5d4433') }, { near: needles, far: thin, mat: needleMat, tint: green }, { near: heart, mat: heartMat, tint: green, shadow: false }], stand(pines, 5, 6), REACH, 30).group);
  // Blackberry brambles along the wood edges. They swap to a lighter version when you are far off.
  const spots = [], near = [bramble(5), bramble(23)], away = [bramble(5, true), bramble(23, true)], thorny = bushMat(CUT);
  for (const t of TREES) if (t.kind !== 'pine' && r() < 0.75) {
    const a = r() * 6.28, d = 2 + r() * 4, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
    if (paintAt(DIRT, x, z) < 0.03 && heightAt(x, z) > 1.2) spots.push({ x, y: heightAt(x, z), z, s: 0.95 + r() * 0.6, yaw: r() * 6 });
  }
  const up = new V3(0, 1, 0), turn = new THREE.Quaternion(); for (const t of spots) { dummy.position.set(t.x, t.y - 0.03, t.z); dummy.quaternion.setFromUnitVectors(up, new V3(...normalAt(t.x, t.z))).multiply(turn.setFromAxisAngle(up, t.yaw)); dummy.scale.setScalar(t.s); dummy.updateMatrix(); t.matrix = dummy.matrix.toArray(); t.r = 2.6; }
  [0, 1].forEach(v => group.add(crowd([{ near: near[v], far: away[v], mat: thorny }], spots.filter((_, i) => i % 2 === v), coarse ? 14 : 24).group));
  return group;
}

// ---------- ROCK ----------
const ROCK = /* glsl */`
  vec3 N=normalize(vN); float q1=vnoise(vW.xz*.45+vW.y*.3), band=vnoise(vec2(vW.y*.8+q1*2.4,3.));
  vec2 R=rockTx(vW,N,.15,RELIEF); float up=N.y;
  vec3 c=mix(vec3(.235,.21,.195),vec3(.43,.36,.285),band); c=mix(c,vec3(.33,.32,.34),smoothstep(.55,.8,q1)*.5)*R.y*1.12;
  // Moss and turf settle on the ledges, thickest in the hollows of the stone.
  vec3 mt; vec2 mo=tri(vW,N,.5,2.,mt); float moss=smoothstep(.60,.78,up+(q1-.5)*.35-(R.x-.5)*.5+(mo.x-.5)*.25)*MOSS;
  c=mix(c,grassCol(vW.xz,.4)*mo.y*1.15,moss); relief=mix(relief,mt*.7,moss); c=mix(c,vec3(.36,.37,.25)*R.y,smoothstep(.62,.75,vnoise(vW.xy*1.7+vW.z*1.3))*.45*MOSS);`;
const VN = 'vN=objectNormal;\n#ifdef USE_INSTANCING\nvN=mat3(instanceMatrix)*vN;\n#endif\nvN=normalize(mat3(modelMatrix)*vN);';
export function makeBoulders(coarse = false) {
  const round = detail => {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const n = noise3(v.x * 1.1 + 4, v.y * 1.1, v.z * 1.1) * 0.35 + (0.3 - Math.abs(noise3(v.x * 2.2, v.y * 2.2 + 7, v.z * 2.2))) * 0.35;
    v.multiplyScalar(1 + n); p.setXYZ(i, v.x * 1.15, v.y * 0.85, v.z);
  }
  const m2 = new Map(), pos = [], idx = [];                        // weld, so shading is smooth
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(a => a.toFixed(3)).join(); if (!m2.has(k)) { m2.set(k, pos.length / 3); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } idx.push(m2.get(k)); }
  const gg = geo(pos, null, idx); gg.computeVertexNormals(); return gg; };
  const mat = toon({}, { relief: 'world', vPars: 'varying vec3 vN;', vNormal: VN, fPars: 'varying vec3 vN;',
    fColor: `${ROCK.replace('RELIEF', '.85').replaceAll('MOSS', '.85')} diffuseColor.rgb=c;` });
  const d = new THREE.Object3D(), spots = BOULDERS.map(b => { d.position.set(b.x, b.y + b.s * 0.18, b.z); d.rotation.set(b.yaw * 0.1, b.yaw, 0.1); d.scale.set(b.s, b.s * (0.8 + (b.yaw % 1) * 0.5), b.s); d.updateMatrix(); return { x: b.x, y: b.y, z: b.z, r: b.s * 1.9, matrix: d.matrix.toArray() }; });
  return crowd([{ near: round(coarse ? 3 : 4), far: round(2), mat }], spots, coarse ? 25 : 45).group;
}

// ---------- CAVES ----------
export function makeCaves(coarse = false) {
  const group = new THREE.Group(), dummy = new THREE.Object3D();
  const lit = CAVES.map(() => 0), target = CAVES.map(() => 0), veil = CAVES.map(() => 1), veilTarget = CAVES.map(() => 1);
  const instanced = (g, m, list, attr) => { const mesh = new THREE.InstancedMesh(g, m, list.length); if (attr) g.setAttribute('aLit', new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1)); group.add(mesh); return mesh; };
  const place = (mesh, i, c, lx, y, lz, ry = 0, s = 1, rx = 0, rz = 0) => {
    const [x, z] = toWorld(c, lx, lz); dummy.position.set(x, c.y + y, z); dummy.rotation.set(rx, c.yaw + ry, rz, 'YXZ');
    typeof s === 'number' ? dummy.scale.setScalar(s) : dummy.scale.set(...s); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
  };
  const rockMat = toon({}, {
    relief: 'world',
    vPars: 'attribute float aDeep; attribute float aLit; varying vec3 vN; varying vec3 vL; varying float vD; varying float vLit; varying vec3 vGlow;',
    vNormal: VN, vPos: 'vGlow=mat3(instanceMatrix)*(vec3(0.,3.2,-2.5)-position); vL=position; vD=aDeep; vLit=aLit;',
    fPars: 'varying vec3 vN; varying vec3 vL; varying float vD; varying float vLit; varying vec3 vGlow;',
    fColor: `${ROCK.replace('RELIEF', '1.0').replaceAll('MOSS', '(1.-vD)')} c*=mix(.62,1.,smoothstep(-.4,2.2,vL.y)); diffuseColor.rgb=c;`,
    fLight: `outgoingLight*=mix(1.,.07,vD); vec3 toL=vec3(0.,3.2,-2.5)-vL; float d2=dot(toL,toL);
      outgoingLight+=diffuseColor.rgb*vD*vLit*vec3(.5,1.25,1.12)*(2.6/(1.+d2*.06))*(.88+.12*sin(uTime*1.7+vL.x))
        *(.22+1.25*saturate(dot(normal,normalize(mat3(viewMatrix)*vGlow))));`,
  });
  // Matrices for a list of [cave, x, y, z, turn, size, tilt], and a crowd that glows with aLit.
  const stand = (list, r, up = 0) => list.map(([c, lx, y, lz, ry = 0, s = 1, rx = 0]) => { const [x, z] = toWorld(c, lx, lz); dummy.position.set(x, c.y + y, z); dummy.rotation.set(rx, c.yaw + ry, 0, 'YXZ'); typeof s === 'number' ? dummy.scale.setScalar(s) : dummy.scale.set(...s); dummy.updateMatrix(); return { x, y: c.y + y + up, z, r: r * (typeof s === 'number' ? s : Math.max(...s)), i: c.i, matrix: dummy.matrix.toArray() }; });
  const lamps = [], lights = (parts, spots, reach, close) => { const w = crowd(parts.map(p => ({ ...p, extra: i => lit[spots[i].i] })), spots, reach, close); lamps.push(w); group.add(w.group); };
  [0, 1, 2].forEach(v => {
    const crag = q => { const b = buildCrag(v, q), g = geo(b.pos, null, Array.from(b.idx), { aDeep: [b.deep, 1] }); g.computeVertexNormals(); return g; }, near = crag(coarse ? 0.66 : 0.46), far = crag(0.95); near.computeBoundingSphere(); const b = near.boundingSphere;
    lights([{ near, far, mat: rockMat }], stand(CAVES.filter(c => c.variant === v).map(c => [c, 0, 0, 0]), b.radius + Math.hypot(b.center.x, b.center.z), b.center.y), coarse ? 40 : 70, 0);
  });

  // Crystals in the chamber wake up when you explore a cave.
  const shards = crystalClusters(CAVES, coarse), cm = crystalMat();
  [3, 11, 24].forEach((seed, v) => lights([{ near: crystalShape(seed), far: false, mat: cm, shadow: false }], stand(shards.filter((_, i) => i % 3 === v).map(s => [s.c, s.lx, -0.06, s.lz, s.ry, s.s, s.rx]), 1.3), coarse ? 38 : 60, 0));

  // Two stone braziers at every mouth. They burn once you have explored the cave.
  // Each stands on the ground at its own spot, not at the level of the cave floor, and its footing goes down below the grass so a slope never shows a gap.
  const pts = [[0, -0.8], [0.66, -0.8], [0.66, 0.04], [0.62, 0.07], [0.62, 0.2], [0.34, 0.42], [0.26, 1.0], [0.4, 1.25], [0.72, 1.4], [0.78, 1.68], [0.62, 1.68], [0.5, 1.5], [0, 1.5]].map(p => new THREE.Vector2(...p));
  const spots = CAVES.flatMap(c => [-5, 5].map(lx => [c, lx, 14.4, heightAt(...toWorld(c, lx, 14.4)) - c.y]));
  const bowl = instanced(new THREE.LatheGeometry(pts, 10), toon({ color: '#a89b8a' }, { tex: [[0, 0.7, 0.8, 0.95]] }), spots);
  spots.forEach(([c, lx, lz, up], i) => { place(bowl, i, c, lx, up, lz); const [x, z] = toWorld(c, lx, lz); addSolid(x, z, 0.7, 1.7); });
  bowl.castShadow = bowl.receiveShadow = true; bowl.computeBoundingSphere();
  const flame = instanced(new THREE.PlaneGeometry(1.5, 2.3).translate(0, 1.0, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: G,
    vertexShader: `attribute float aLit; varying vec2 vUv; varying float vLit; varying float vSeed;
      void main(){ vUv=uv; vLit=aLit; vec3 o=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; vSeed=o.x; vec2 f=normalize(cameraPosition.xz-o.xz);
        vec3 w=o+vec3(f.y*position.x,position.y*aLit,-f.x*position.x); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `${NOISE} uniform float uTime; varying vec2 vUv; varying float vLit; varying float vSeed;
      void main(){ vec2 p=vUv*2.-1.; float y=vUv.y; float n=vfbm(vec2(p.x*1.6+vSeed,y*2.2-uTime*1.9)); p.x+=(n-.5)*y*1.1;
        float w=.52*(1.-y*.85)*smoothstep(0.,.14,y); float f=smoothstep(w,w*.25,abs(p.x))*smoothstep(1.,.35,y+(n-.5)*.7);
        vec3 c=mix(vec3(1.,.22,.03),vec3(1.,.75,.25),f*f)*f*3.2; gl_FragColor=vec4(c*vLit,f*vLit); }`,
  }), spots, true);
  spots.forEach(([c, lx, lz, up], i) => place(flame, i, c, lx, up + 1.5, lz)); flame.frustumCulled = false; flame.renderOrder = 4;

  // The dark: drifting curtains across the tunnel of every cave you have not been in.
  const curtains = CAVES.flatMap(c => [4.2, 5.4, 6.6].map(z => [c, z]));
  const veils = instanced(new THREE.PlaneGeometry(8.4, 8.4), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: G,
    vertexShader: 'attribute float aLit; varying vec2 vUv; varying float vA; void main(){ vUv=uv; vA=aLit; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: `${NOISE} uniform float uTime; varying vec2 vUv; varying float vA;
      void main(){ vec2 p=vUv*7.; float n=vfbm(p*.6+vec2(uTime*.16,-uTime*.22))+.5*vfbm(p-uTime*.2); vec3 c=mix(vec3(.004,.004,.012),vec3(.05,.03,.11),smoothstep(.5,1.,n)); gl_FragColor=vec4(c,vA*(.62+.38*smoothstep(.35,.75,n))*smoothstep(.47,.42,length(vUv-.5))); }`,
  }), curtains, true);
  curtains.forEach(([c, z], i) => place(veils, i, c, 0, 2.2, z)); veils.computeBoundingSphere(); veils.renderOrder = 3;

  // ---------- numbers and signposts ----------
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 512;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const uvFor = (g, i) => { const u = g.attributes.uv, cx = i % 5, cy = 3 - Math.floor(i / 5); for (let k = 0; k < u.count; k++) u.setXY(k, (cx + u.getX(k)) / 5, (cy + u.getY(k)) / 4); return g; };
  const strip = g => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'aWood'].includes(k)) g.deleteAttribute(k); return g; };
  const slabs = [], digits = [], text = [], signs = signMat(), m4 = new THREE.Matrix4(), e = new THREE.Euler();
  const put = (g, c, lx, y, lz, ry, rx = 0) => { const [x, z] = toWorld(c, lx, lz); e.set(rx, c.yaw + ry, 0, 'YXZ'); return strip(g).applyMatrix4(m4.makeRotationFromEuler(e).setPosition(x, c.y + y, z)); };
  for (const c of CAVES) {
    let z = 16; while (z > 4 && cragSDF(0, 7.1, z, c.variant) > 0.1) z -= 0.05;
    slabs.push(put(new THREE.BoxGeometry(2.7, 2.5, 0.9), c, 0, 7.0, z + 0.1, 0, -0.12));
    digits.push(put(uvFor(new THREE.PlaneGeometry(2.5, 2.0), c.i), c, 0, 7.05, z + 0.62, 0, -0.12));
    // One arrow board per trail, pointing along it.
    const px = 6.6, pz = 17.2, [wx, wz] = toWorld(c, px, pz);
    const gy = heightAt(wx, wz) - c.y, wood = []; addSolid(wx, wz, 0.3, 3);
    for (const g of signPost(c.i * 3 + 1, ADJ[c.i].length, coarse)) wood.push(put(g, c, px, gy, pz, 0));
    ADJ[c.i].forEach((n, k) => {
      const t = trail(c.i, n), q = t[Math.min(5, t.length - 1)], dir = Math.atan2(q[0] - wx, q[1] - wz) - Math.PI / 2 - c.yaw;
      const y = gy + 2.95 - k * 0.62, slant = Math.sin(c.i * 5 + k * 2.4) * 0.035;
      for (const g of signBoard(c.i * 3 + k + 1)) wood.push(put(g.rotateZ(slant), c, px, y, pz, dir));
      text.push(put(uvFor(new THREE.PlaneGeometry(0.72, 0.58), n).translate(0.5, 0, 0.176).rotateZ(slant), c, px, y, pz, dir));
      text.push(put(uvFor(new THREE.PlaneGeometry(0.72, 0.58), n).rotateY(Math.PI).translate(0.5, 0, 0.074).rotateZ(slant), c, px, y, pz, dir));
    });
    const board = new THREE.Mesh(merge(wood), signs); board.castShadow = board.receiveShadow = true; group.add(board);      // one mesh per signpost, so those out of sight cost nothing
  }
  // The carving hangs on the post of the cave you wake in, turned to face you.
  const plaque = makePlaque(); group.add(plaque.group);
  const hang = c => { const ry = -0.95, [x, z] = toWorld(c, 6.6 + Math.sin(ry) * 0.135, 17.2 + Math.cos(ry) * 0.135), [wx, wz] = toWorld(c, 6.6, 17.2); plaque.group.position.set(x, heightAt(wx, wz) + 1.12, z); plaque.group.rotation.set(0, c.yaw + ry, 0.03); };
  const slab = new THREE.Mesh(merge(slabs), toon({ color: '#857b6e' }, { tex: [[0, 0.33, 0.7, 0.85]] }));
  slab.castShadow = slab.receiveShadow = true;
  const ink = (color, glow) => { const m = toon({ map: tex, color, alphaTest: 0.3 }, { fLight: `outgoingLight=max(outgoingLight,diffuseColor.rgb*${glow});` }); return m; };
  group.add(slab, new THREE.Mesh(merge(digits), ink('#fff1cf', 0.55)), new THREE.Mesh(merge(text), ink('#fff6df', 0.4)));

  // ---------- the pits ----------
  const pits = makePits(coarse), shafts = pits.shafts; group.add(pits.group);

  const setAttr = (mesh, f) => { const a = mesh.geometry.attributes.aLit; for (let i = 0; i < a.count; i++) a.array[i] = f(i); a.needsUpdate = true; };
  let dirty = true;
  return {
    group,
    // A new game: renumber the signs, put the pits in place, cover every cave in darkness.
    reset(rules) {
      const x = cv.getContext('2d'); x.clearRect(0, 0, 640, 512); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 92px "Atkinson Hyperlegible", sans-serif';
      for (let i = 0; i < 20; i++) x.fillText(rules.label(i), (i % 5) * 128 + 64, Math.floor(i / 5) * 128 + 68);
      tex.needsUpdate = true;
      let k = 0; pits.close(); hang(CAVES[rules.start]);
      CAVES.forEach((c, i) => {
        target[i] = lit[i] = 0; veilTarget[i] = veil[i] = 1;
        if (rules.hz[i] === 'pit') { const [px, pz] = toWorld(c, 0, -1); groundUniforms.uPits.value[k].set(px, pz, 4.4, 0); shafts[k].position.set(px, c.y - 0.02, pz); k++; }
      });
      dirty = true;
    },
    pits, plaque,
    glow(i, k) { target[i] = k; dirty = true; },
    explore(i) { target[i] = 1; veilTarget[i] = 0; dirty = true; },
    unveil(i) { veilTarget[i] = 0; dirty = true; },
    isLit: i => target[i] === 1,
    update(dt) {
      if (!dirty) return;
      dirty = false;
      for (let i = 0; i < 20; i++) {
        lit[i] += (target[i] - lit[i]) * Math.min(1, dt * 1.6); veil[i] += (veilTarget[i] - veil[i]) * Math.min(1, dt * 2.4);
        if (Math.abs(lit[i] - target[i]) > 0.004 || Math.abs(veil[i] - veilTarget[i]) > 0.004) dirty = true; else { lit[i] = target[i]; veil[i] = veilTarget[i]; }
        groundUniforms.uCaves.value[i].z = lit[i];
      }
      for (const w of lamps) w.dirty = true;
      setAttr(flame, i => lit[spots[i][0].i]); setAttr(veils, i => veil[curtains[i][0].i]);
    },
  };
}
