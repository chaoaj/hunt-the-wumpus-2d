// Crystals and signposts: the small things you walk right up to.
import * as THREE from 'three';
import { toon } from './materials.js';
import { rng } from './util.js';

// ---------- CRYSTALS ----------
// A quartz crystal: six uneven sides that taper a little, then six facets meeting at an off-centre point.
// aEdge measures how far a point is from the left and right edge of its facet, so the shader can bevel every edge.
export function crystalShape(seed) {
  const r = rng(seed), pos = [], edge = [], N = 6, rad = [], shoulder = [];
  for (let k = 0; k < N; k++) { rad.push(0.125 + r() * 0.055); shoulder.push(0.66 + r() * 0.17); }
  const tip = [(r() - 0.5) * 0.10, 1, (r() - 0.5) * 0.10], at = (k, y, s) => { const a = (k % N) / N * 6.2832 + (k % 2) * 0.12; return [Math.cos(a) * rad[k % N] * s, y, Math.sin(a) * rad[k % N] * s]; };
  const tri = (a, b, c, ea, eb, ec) => { pos.push(...a, ...b, ...c); edge.push(...ea, ...eb, ...ec); };
  for (let k = 0; k < N; k++) {
    const a = at(k, -0.12, 1.06), b = at(k + 1, -0.12, 1.06), c = at(k, shoulder[k], 0.90), d = at(k + 1, shoulder[(k + 1) % N], 0.90);
    tri(a, c, b, [0, 1], [0, 1], [1, 0]); tri(b, c, d, [1, 0], [0, 1], [1, 0]); tri(c, tip, d, [0, 1], [0, 0], [1, 0]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 2)); g.computeVertexNormals(); return g;
}
// Each cluster has one tall crystal, a ring that leans away from it, and a crust of little ones at the foot.
export function crystalClusters(caves, few) {
  const r = rng(8), out = [];
  for (const c of caves) for (let k = 0; k < 6; k++) {
    const a = 1.9 + k / 6 * 5.6, lx = Math.sin(a) * 6.2, lz = -2 + Math.cos(a) * 5.4; if (lz > 1.6) continue;
    const put = (d, h, w, lean) => { const t = r() * 6.2832; out.push({ c, lx: lx + Math.sin(t) * d, lz: lz + Math.cos(t) * d, ry: t, rx: lean, s: [h * w, h, h * w] }); };
    put(0, 1.7 + r() * 0.8, 1.05 + r() * 0.3, 0.10 + r() * 0.12);
    for (let j = 0; j < 4; j++) put(0.24 + r() * 0.18, 0.75 + r() * 0.65, 0.95 + r() * 0.5, 0.28 + r() * 0.38);
    for (let j = 0; j < (few ? 3 : 7); j++) put(0.38 + r() * 0.42, 0.22 + r() * 0.30, 1.1 + r() * 0.6, 0.25 + r() * 0.65);
  }
  return out;
}
export const crystalMat = () => toon({ color: '#3f8f88', side: THREE.FrontSide }, {
  vPars: 'attribute float aLit; attribute vec2 aEdge; varying float vLit; varying vec3 vL,vEye,vSeed; varying vec2 vEdge;',
  vPos: 'vLit=aLit; vL=position; vEdge=aEdge; vSeed=instanceMatrix[3].xyz; vEye=(inverse(modelMatrix*instanceMatrix)*vec4(cameraPosition,1.)).xyz-position;',
  fPars: 'varying float vLit; varying vec3 vL,vEye,vSeed; varying vec2 vEdge; float gVeil,gEdge,gTip,gStep,gPale;',
  fColor: /* glsl */`
    float ed=min(vEdge.x,vEdge.y), aa=fwidth(ed)+.004; gEdge=1.-smoothstep(.035,.035+aa*1.5,ed); gTip=smoothstep(.0,.95,vL.y);
    // Quartz grows in fine steps across its sides.
    gStep=vnoise(vec2(vL.y*85.+vSeed.x,floor(vL.x*30.)))*.6+vnoise(vec2(vL.y*24.,vSeed.z))*.4;
    // Look into the stone: follow the bent ray inwards and pick up cracks, cloudy veils and older growth layers.
    vec3 d=normalize(normalize(-vEye)-normalize(vec3(vL.x,.12,vL.z))*.45), q=vL; gVeil=0.;
    for(int i=0;i<5;i++){ q+=d*.045; float k=1.-float(i)*.16, n=vnoise3(q*vec3(15.,5.,15.)+vSeed*3.), m=vnoise3(q*vec3(48.,22.,48.)+vSeed); vec3 cut=normalize(sin(vSeed.zxy*2.7+float(i)*2.1)+vec3(0.,.35,0.));
      gVeil+=k*(smoothstep(.45,.95,n)*(.35+.65*m)*.42+smoothstep(.016,.0,abs(dot(q-vec3(0.,.45,0.),cut)+(m-.5)*.022))*smoothstep(.42,.62,n)*.85); }
    gPale=smoothstep(.34,.0,vL.y+vnoise(vL.xz*22.+vSeed.x)*.12);                     // milky at the root
    diffuseColor.rgb=mix(vec3(.05,.20,.21),vec3(.34,.44,.42),gPale*.8)*(.75+.5*gStep)+gVeil*.12;`,
  fLight: /* glsl */`
    vec3 vv=normalize(vViewPosition); float fres=pow(1.-saturate(dot(vv,normal)),3.), spec=pow(saturate(dot(reflect(-vv,normal),normalize(vec3(.25,.9,.35)))),26.);
    float face=.55+.45*saturate(dot(normal,normalize(vec3(-.3,.75,.6)))); vec3 hue=mix(vec3(.05,.62,.66),vec3(.10,.90,.70),vnoise(vSeed.xz*.7)); 
    vec3 inner=hue*(.13+.62*gTip*gTip)*face*(.72+.35*gStep)+mix(hue,vec3(.75,1.,.95),.55)*gVeil*(.22+.55*gTip)+vec3(.20,.42,.40)*gPale*.5;
    vec3 shine=vec3(.62,1.,.95)*(gEdge*(.12+.22*gTip)*(.4+.9*vnoise(vL.xy*40.))+fres*.30+spec*.7);
    outgoingLight=outgoingLight*.14+vec3(.10,.17,.19)*(fres*.5+gEdge*.28+spec*.5)+(inner+shine)*vLit;`,
});

// ---------- SIGNPOSTS ----------
// aWood says where a point is in its own piece: x along the grain, y across it, z which material.
const WOOD = 0, POST = 1, IRON = 2, ROPE = 3, STONE = 4;
const tag = (g, kind, map) => { const p = g.attributes.position, n = p.count, a = new Float32Array(n * 3), k = Math.random; for (let i = 0; i < n; i++) { const [u, v] = map ? map(p.getX(i), p.getY(i), p.getZ(i)) : [p.getX(i), p.getY(i)]; a[i * 3] = u; a[i * 3 + 1] = v; a[i * 3 + 2] = kind; } g.setAttribute('aWood', new THREE.BufferAttribute(a, 3)); return indexed(g); };
const indexed = g => { if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; };

// An arrow-shaped plank: hand-sawn edges that wander, a chipped corner, softened rims. Returns the pieces, nails included.
export function signBoard(seed) {
  const r = rng(seed), line = [[-0.38, -0.25], [1.14, -0.25], [1.52, 0], [1.14, 0.25], [-0.38, 0.25], [-0.30, 0]], pts = [];
  line.forEach((a, i) => {
    const b = line[(i + 1) % line.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(len / 0.11)), rough = i === 4 || i === 5 ? 0.020 : 0.009;
    for (let k = 0; k < n; k++) { const t = k / n, w = k ? rough : rough * 0.6, wave = Math.sin(t * 5 + seed) * 0.007 * (k ? 1 : 0); pts.push(new THREE.Vector2(a[0] + (b[0] - a[0]) * t + (r() - 0.5) * 2 * w, a[1] + (b[1] - a[1]) * t + (r() - 0.5) * 2 * w + wave)); }
  });
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.058, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 2, curveSegments: 1 }).translate(0, 0, 0.096), out = [tag(g, WOOD, (x, y) => [x + seed * 3, y])];
  for (const y of [-0.13, 0.13]) out.push(tag(new THREE.SphereGeometry(0.024, 7, 4, 0, 6.2832, 0, 1.5708).rotateX(Math.PI / 2).scale(1, 1, 0.6).translate((r() - 0.5) * 0.05, y + (r() - 0.5) * 0.03, 0.166), IRON));
  return out;
}
// A hewn post: a little crooked, knobbly, cut to a blunt point on top, with stones wedged round its foot and rope under each board.
export function signPost(seed, boards, coarse) {
  const r = rng(seed), p = [], idx = [], w = [], S = 11, rows = [-0.35, 0, 0.3, 0.7, 1.15, 1.6, 2.05, 2.5, 2.9, 3.18, 3.27, 3.42], out = [];
  rows.forEach((y, j) => { for (let k = 0; k <= S; k++) { const a = (k % S) / S * 6.2832, top = j === rows.length - 1, R = top ? 0.012 : (j === rows.length - 2 ? 0.088 : 0.128 - y * 0.008) * (1 + 0.10 * Math.sin(a * 3 + seed + y * 0.7) + 0.05 * Math.sin(a * 5 - y * 2.3)); p.push(Math.cos(a) * R + Math.sin(y * 1.1 + seed) * 0.018, y, Math.sin(a) * R + Math.cos(y * 0.9 + seed) * 0.014); w.push(y + seed, k / S * 0.75, POST); if (j && k < S) { const q = (j - 1) * (S + 1) + k; idx.push(q, q + S + 1, q + 1, q + 1, q + S + 1, q + S + 2); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aWood', new THREE.Float32BufferAttribute(w, 3)); g.setIndex(idx); g.computeVertexNormals(); out.push(indexed(g));
  for (let i = 0; i < boards; i++) for (let k = 0; k < 3; k++) out.push(tag(new THREE.TorusGeometry(0.128, 0.0135, coarse ? 3 : 5, coarse ? 9 : 14).rotateX(Math.PI / 2 + (r() - 0.5) * 0.10).translate(0.005, 2.95 - i * 0.62 - 0.305 + (k - 1) * 0.026, 0), ROPE, (x, y, z) => [Math.atan2(z, x), y]));
  for (let k = 0; k < 7; k++) { const a = k / 7 * 6.2832 + r() * 0.5, s = 0.10 + r() * 0.10, d = 0.20 + s * 0.6, b = new THREE.IcosahedronGeometry(1, coarse ? 0 : 1), q = b.attributes.position; for (let i = 0; i < q.count; i++) { const X = q.getX(i), Y = q.getY(i), Z = q.getZ(i), n = 1 + 0.16 * Math.sin(X * 3.1 + k) + 0.14 * Math.sin(Z * 4.3 + Y * 2 + k * 2); q.setXYZ(i, X * n, Y * n * 0.72, Z * n); } b.scale(s, s, s).rotateY(r() * 6).translate(Math.cos(a) * d, 0.02, Math.sin(a) * d); b.computeVertexNormals(); out.push(tag(b, STONE)); }
  return out;
}
// A small square plaque for the hidden extra: a sawn board with four nails, and a face to draw on.
export function makePlaque() {
  const r = rng(77), pts = [], half = 0.33; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], i, all) => { const [u, v] = all[(i + 1) % 4]; for (let k = 0; k < 7; k++) { const t = k / 7; pts.push(new THREE.Vector2((x + (u - x) * t) * half + (r() - 0.5) * 0.014, (y + (v - y) * t) * half + (r() - 0.5) * 0.014)); } });
  const board = tag(new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.036, bevelEnabled: true, bevelThickness: 0.010, bevelSize: 0.010, bevelSegments: 2 }), WOOD, (x, y) => [x + 90.4, y * 0.7]), group = new THREE.Group(), mat = signMat(), add = g => { const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; group.add(m); };
  add(board); for (const x of [-1, 1]) for (const y of [-1, 1]) add(tag(new THREE.SphereGeometry(0.017, 8, 5, 0, 6.2832, 0, 1.5708).rotateX(Math.PI / 2).scale(1, 1, 0.6).translate(x * 0.285, y * 0.285, 0.046), IRON));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.60, 0.60).translate(0, 0, 0.0475), toon({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }, { fLight: 'outgoingLight=max(outgoingLight,diffuseColor.rgb*.30);' })); face.receiveShadow = true; group.add(face); return { group, face };
}
export const signMat = () => toon({ side: THREE.DoubleSide }, {
  relief: 'world',      // no shine: old, dry wood is matt
  vPars: 'attribute vec3 aWood; varying vec3 vWd,vN; varying float vFoot;', vNormal: 'vN=objectNormal;', vPos: 'vWd=aWood; vFoot=position.y;',
  fPars: 'varying vec3 vWd,vN; varying float vFoot;',
  fColor: /* glsl */`
    vec3 N=normalize(vN); float kind=floor(vWd.z+.5), foot=vW.y-texture2D(uHeight,worldUv(vW.xz)).r;
    if(kind<1.5){
      vec2 g=vWd.xy; bool post=kind>.5; vec3 across=post?normalize(cross(vec3(0.,1.,0.),N)+1e-4):vec3(0.,1.,0.);
      // Growth rings cut lengthwise: long wavering lines that flow around knots.
      float seed=floor(g.x/3.+.2)*7.3; vec2 kp=vec2(fract(sin(seed+1.)*43.7)*1.1-.1,fract(sin(seed+2.)*91.3)*.3-.15); vec2 kd=(vec2(post?mod(g.x,1.3)-.6:g.x-floor(g.x/3.+.2)*3.,post?g.y-.35:g.y)-kp)*vec2(.55,1.); float kn=length(kd), bend=exp(-kn*kn*160.);
      float flow=g.y+vnoise(vec2(g.x*1.3,g.y*3.+seed))*.055+bend*.05*sign(kd.y), rings=vnoise(vec2(g.x*.9+seed,flow*62.)), fine=vnoise(vec2(g.x*5.,flow*230.));
      float split=smoothstep(.80,.90,vnoise(vec2(g.x*1.1+seed*3.,flow*21.)))*smoothstep(.35,.6,vnoise(vec2(g.x*2.3,seed+g.y*2.)));
      vec2 u=vec2(g.y*1.5,g.x*.42); vec4 t=tx(u,dFdx(u),dFdy(u),6.);
      vec3 c=mix(vec3(.078,.060,.046),vec3(.205,.168,.132),rings*.60+fine*.40)*mix(1.,t.w*1.15,.55);
      c=mix(c,vec3(.040,.028,.020),smoothstep(.055,.035,kn)*.85*(post?.8:1.)); c=mix(c,vec3(.045,.032,.024),smoothstep(.012,.0,abs(kn-.062))*.7);
      // Weather: silvered where sun and rain reach, dark in the splits, damp and mossy near the ground.
      float blot=vnoise(vW.xz*2.1+vW.y*1.7), worn=smoothstep(.25,.70,blot*.75+max(N.y,0.)*.5+.12); c=mix(c,vec3(.185,.178,.168)*(.55+.70*rings+.25*fine),worn*.85);
      c=mix(c,vec3(.150,.092,.050)*(.6+.7*rings),smoothstep(.62,.80,vnoise(vec2(g.x*2.1+seed,g.y*5.)))*.45);                      // patches where the old brown still shows
      float check=smoothstep(.70,.80,vnoise(vec2(g.x*3.4+seed,flow*58.)))*smoothstep(.45,.65,vnoise(vec2(g.x*1.7+3.,g.y*7.+seed))); c*=1.-.55*check;      // fine drying cracks
      if(!post){ float end=smoothstep(.10,.0,min(g.x-floor(g.x/3.+.2)*3.+.38,1.52-(g.x-floor(g.x/3.+.2)*3.)))+smoothstep(.05,.0,.25-abs(g.y)); c*=1.-.30*clamp(end,0.,1.)*(.5+fine); 
        for(int i=0;i<2;i++){ vec2 nd=vec2(g.x-floor(g.x/3.+.2)*3.,g.y-(i==0?-.13:.13)); c=mix(c,vec3(.075,.035,.018),smoothstep(.035,.0,abs(nd.x+(fine-.5)*.02))*smoothstep(-.13,.0,nd.y)*smoothstep(.02,.0,nd.y)*.6); } }      // rust running down from the nails
      c*=1.-.72*split; if(post){ float damp=smoothstep(.75,.05,foot+vnoise(vW.xz*9.)*.3); c=mix(c,c*.55,damp); c=mix(c,mix(vec3(.07,.12,.025),vec3(.17,.23,.05),fine),smoothstep(.50,.72,vnoise3(vW*6.)+damp*.45-.12)*.85); }
      else if(max(abs(N.x),abs(N.z))<.55) c=mix(c,vec3(.10,.125,.055),smoothstep(.4,.7,vnoise(vW.xz*14.))*step(0.,N.y)*.6);                // moss along the top edge
      { float li=smoothstep(.66,.74,vnoise3(vW*9.+seed))*smoothstep(.45,.62,vnoise3(vW*31.)); c=mix(c,vec3(.215,.235,.185),li*.7); }      // pale lichen
      diffuseColor.rgb=c; relief=across*((rings-.5)*.55+(fine-.5)*.42+t.x*.6)-across*(split*.6+check*.35);
    } else if(kind<2.5){ float ru=vnoise(vW.xy*160.+vW.z*90.); diffuseColor.rgb=mix(vec3(.055,.045,.040),vec3(.16,.065,.028),ru); }
    else if(kind<3.5){ float tw=fract(vWd.x*7.+vW.y*38.); diffuseColor.rgb=vec3(.25,.215,.165)*(.45+.75*sin(tw*3.1416)); relief=vec3(0.,1.,0.)*(tw-.5)*.9; }
    else { vec2 R=rockTx(vW,N,.7,.9); diffuseColor.rgb=mix(vec3(.23,.21,.19),vec3(.40,.37,.33),vnoise(vW.xz*3.))*R.y; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.11,.17,.04),smoothstep(.5,.75,N.y*.5+vnoise(vW.xz*8.)*.5)*.7); }`,
});
