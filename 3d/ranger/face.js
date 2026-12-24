// The ranger's head: a sphere sculpted by adding soft bumps and hollows, then painted and given hair.
import * as THREE from 'three';
import { toon, NOISE, RIM } from './toon.js';
import { LAYER as L } from './textures.js';
import { lerp, smooth } from './util.js';

// Each row is one touch of the sculptor's thumb: x, y, width, height, depth (metres). x is mirrored when not 0.
const THUMB = [
  [.041, .021, .021, .0130, -.0195],                                    // eye sockets
  [.037, .0445, .034, .0080, .0112],                                     // brow ridge
  [.064, -.004, .022, .016, .0085],                                     // cheekbones
  [.062, -.050, .018, .022, -.0045],                                    // hollow cheeks
  [.0145, -.0290, .0070, .0070, .0110],                                 // nostril wings
  [.034, -.040, .007, .022, -.0030],                                    // crease from nose to mouth
  [0, .030, .0090, .018, .0125], [0, .008, .0090, .017, .0178], [0, -.012, .0105, .012, .0190], [0, -.0225, .0115, .0085, .0165],      // nose, bridge to tip
  [0, -.0405, .013, .0055, -.0055],                                     // under the nose
  [0, -.062, .036, .020, .0085],                                        // the mouth sits on a mound of teeth
  [0, -.0585, .020, .0048, .0042], [0, -.0655, .025, .0022, -.0062], [0, -.0725, .018, .0055, .0060],      // upper lip, the line between, lower lip
  [0, -.0870, .022, .0060, -.0045], [0, -.1130, .029, .0170, .0125], [.050, -.088, .020, .020, .0050],    // the dip under the lip, the chin, the corners of the jaw
  [0, .090, .060, .030, .0040],                                         // forehead
];
const bump = (x, y) => { let z = 0; for (const [cx, cy, w, h, d] of THUMB) { const f = c => Math.exp(-(((x - c) / w) ** 2) - ((y - cy) / h) ** 2); z += d * (cx ? f(cx) + f(-cx) : f(0)); } return z; };

const from = new THREE.Vector3();
export function sculpt(shape) {
  return shape(110, 88, (x, y, z) => {
    let a = Math.atan2(x, z); a -= 0.62 * Math.sin(a);                  // crowd the points toward the face, where the detail is
    const r = Math.hypot(x, z), jaw = smooth(-0.05, -0.95, y), px = Math.sin(a) * r, pz = Math.cos(a) * r;
    const X = px * 0.107 * (1 - jaw * 0.215 - 0.05 * smooth(0.3, 1, y)), Y = y * 0.149 - (pz > 0 ? 0 : jaw * -0.035), Z = pz * (pz > 0 ? 0.116 - jaw * 0.006 : 0.122 - jaw * 0.03) + (pz > 0 ? jaw * 0.010 : 0);
    return [X, Y, Z + bump(X, Y) * smooth(0.05, 0.55, pz)];
  });
}
// How long the hair grows at each spot on the face, in metres. 0 is bare skin.
export function hairAt(x, y, z) {
  const ax = Math.abs(x); if (z < -0.045) return 0; if (z < -0.01) return y > -0.05 ? 0.020 : 0;      // nobody can see inside the back of the hood
  // A short, full beard, trimmed close: it climbs the jaw to meet the sideburns, and is fullest at the moustache and chin.
  const u = Math.hypot(x / 0.0315, (y + 0.066) / 0.0185), clear = smooth(0.95, 1.10, u), tache = smooth(1.75, 1.50, u) * smooth(-0.0375, -0.0425, y) * (y > -0.07 ? 1 : 0), edge = -0.063 + 0.040 * smooth(0.036, 0.096, ax), jawline = smooth(edge + 0.007, edge - 0.012, y) * smooth(0.027, 0.036, ax), chin = smooth(0.040, 0.030, ax) * smooth(-0.0800, -0.0850, y), tuft = smooth(0.011, 0.007, ax) * smooth(-0.0760, -0.0790, y);
  const under = smooth(-0.150, -0.128, y), beard = clear * under * Math.max(tache * 0.0070, jawline * lerp(0.0042, 0.0030, smooth(0.05, 0.09, ax)), chin * lerp(0.0056, 0.0090, smooth(-0.095, -0.125, y)), tuft * 0.0050);
  // Thick, nearly straight brows. The hair is swept up off the forehead and cropped at the sides.
  const arch = 0.0450 + 0.0040 * smooth(0.012, 0.040, ax) - 0.0110 * smooth(0.048, 0.070, ax), brow = z > 0.03 ? smooth(0.0082, 0.0024, Math.abs(y - arch)) * smooth(0.0095, 0.0145, ax) * smooth(0.071, 0.060, ax) * 0.0050 : 0;
  const line = 0.088 - 0.026 * smooth(0.040, 0.082, ax) + 0.002 * Math.sin(x * 110), top = smooth(line - 0.003, line + 0.014, y) * lerp(0.034, 0.018, smooth(0.030, 0.075, ax)), side = smooth(0.082, 0.092, ax) * smooth(-0.045, -0.025, y) * 0.0040;
  return Math.max(beard, brow, top, side);
}

export function makeFace(head, { shape, mesh, joint, indoor }) {
  const uniforms = { uIndoor: indoor }, lit = `${RIM.replace('*.35', '*.16').replace('*.12', '*.07')} outgoingLight*=mix(1.,.45,uIndoor); outgoingLight+=diffuseColor.rgb*vec3(.25,.75,.68)*uIndoor*.5;`;
  const geometry = sculpt(shape), at = joint(head, 0, 0.128, 0.004);
  // Skin: redder on the nose, cheeks and lips, shadowed round the eyes, a day's stubble on the jaw, a few freckles.
  const flesh = toon({ color: '#e0b391' }, { uniforms, tex: [[L.leather, 7, 0.10, 0.16]], shine: 0.10, fPars: 'uniform float uIndoor;', fLight: `outgoingLight+=diffuseColor.rgb*vec3(.55,.12,.05)*uSunCol*pow(1.-saturate(abs(dot(normal,normalize(mat3(viewMatrix)*uSun)))),4.)*.18; ${lit}`,
    fColor: `vec3 f=vTp; float ax=abs(f.x), fr=smoothstep(.02,.06,f.z);
      #define SPOT(cx,cy,w,h) exp(-pow((ax-cx)/w,2.)-pow((f.y-cy)/h,2.))
      vec3 k=diffuseColor.rgb; k*=.93+.14*vnoise3(f*60.);
      k=mix(k,k*vec3(1.12,.74,.66),fr*clamp(SPOT(.055,-.020,.028,.022)*.75+SPOT(0.,-.018,.016,.016)*.8,0.,1.));
      k*=1.-fr*(.34*SPOT(.040,.018,.022,.012)+.30*SPOT(.0145,-.036,.007,.004)+.18*SPOT(.036,-.044,.006,.018));
      float lip=fr*smoothstep(1.12,.86,length(vec2(f.x/.0265,(f.y+.0655)/(f.y>-.0655?.0105-.003*smoothstep(.004,.0,ax):.0125)))); k=mix(k,vec3(.42,.195,.155),lip*.58);
      k*=1.-fr*.62*exp(-pow((f.y+.0655+.0012*cos(f.x*90.))/.0016,2.))*smoothstep(.029,.021,ax);
      float edge=-.063+.040*smoothstep(.036,.096,ax), beard=smoothstep(edge+.012,edge-.012,f.y)*smoothstep(-.03,.02,f.z)*(1.-lip); beard=max(beard*smoothstep(.022,.034,ax),max(smoothstep(-.076,-.083,f.y),smoothstep(-.037,-.043,f.y)*smoothstep(-.060,-.054,f.y))*smoothstep(.05,.035,ax)*fr*(1.-lip)); k=mix(k,k*vec3(.36,.36,.39),beard*(.50+.32*step(.45,h31(floor(f*900.)))));
      k*=1.-.05*fr*step(.90,h31(floor(f*430.)))*smoothstep(.03,.0,abs(f.y+.004))*smoothstep(.075,.03,ax);
      diffuseColor.rgb=k;` });
  mesh(geometry, flesh, at);
  mesh(new THREE.CylinderGeometry(0.052, 0.060, 0.12, 20), flesh, head, 0, -0.015, -0.012);

  // Eyes: a painted ball under two lids that can blink.
  const ball = toon({ color: '#ffffff' }, { uniforms, shine: 1.5, fPars: 'uniform float uIndoor; varying vec3 vE;', fLight: 'outgoingLight*=mix(1.,.5,uIndoor);',
    fColor: `vec3 e=normalize(vTp); float r=length(e.xy), an=atan(e.y,e.x); vec3 c=mix(vec3(.74,.70,.65),vec3(.62,.36,.32),smoothstep(.55,1.,r)*.55); vec3 iris=mix(vec3(.26,.150,.060),vec3(.13,.080,.038),smoothstep(.17,.36,r))*(.65+.75*vnoise(vec2(an*9.,r*9.)));
      c=mix(c,iris,smoothstep(.47,.43,r)); c*=1.-.75*smoothstep(.06,.0,abs(r-.45)); c=mix(c,vec3(.006),smoothstep(.21,.17,r)); c*=mix(.45,1.,smoothstep(.62,.12,e.y)); diffuseColor.rgb=c; if(e.z<0.) diffuseColor.rgb=vec3(.1);`.replaceAll('vTp', 'vE'), vPars: 'varying vec3 vE;', vPos: 'vE=position;' });
  ball.userData.keep = true;
  const eyes = [], glint = new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false });
  for (const s of [-1, 1]) {
    const e = joint(at, s * 0.0405, 0.0195, 0.0865), look = joint(e, 0, 0, 0); mesh(new THREE.SphereGeometry(0.0168, 24, 18), ball, look);
    const g = new THREE.Mesh(new THREE.SphereGeometry(0.0013, 6, 5), glint); g.position.set(0.0035, 0.0048, 0.0158); e.add(g);
    const lid = (size, up) => { const j = joint(e, 0, 0, 0), m = mesh(new THREE.SphereGeometry(size, 26, 12, 0, 6.2832, 0, up ? 1.42 : 1.12), up ? flesh : flesh, j); if (!up) m.rotation.x = Math.PI; m.scale.x = 1.12; const edge = new THREE.Mesh(new THREE.TorusGeometry(size * Math.sin(up ? 1.42 : 1.12), up ? 0.0011 : 0.0006, 6, 30).rotateX(Math.PI / 2), up ? lash : flesh); edge.position.y = (up ? 1 : -1) * size * Math.cos(up ? 1.42 : 1.12); edge.scale.x = 1.12; j.add(edge); return j; };
    const lash = lashMat(uniforms), top = lid(0.0186, true), low = lid(0.0181, false); top.rotation.x = -0.13; low.rotation.x = -0.01; top.rotation.z = -s * 0.10; eyes.push({ look, top, low });
  }

  // Hair: copies of the skin where hair grows, each a little further out, with only strand tips drawn on the outer ones.
  const p = geometry.attributes.position, n = geometry.attributes.normal, len = new Float32Array(p.count); for (let i = 0; i < p.count; i++) len[i] = hairAt(p.getX(i), p.getY(i), p.getZ(i));
  // Hair under the hood lies flat, so none of it pokes through the cloth.
  const N = 13, map = new Map(), P = [], Q = [], S = [], H = [], I = [], idx = geometry.index.array, tri = [];
  for (let t = 0; t < idx.length; t += 3) { const v = [idx[t], idx[t + 1], idx[t + 2]]; if (v.some(i => len[i] > 0.0004)) tri.push(v.map(i => { if (!map.has(i)) map.set(i, map.size); return map.get(i); })); }
  const used = [...map.keys()]; for (let k = 0; k < N; k++) { for (const i of used) { P.push(p.getX(i), p.getY(i), p.getZ(i)); Q.push(n.getX(i), n.getY(i), n.getZ(i)); S.push(k / (N - 1)); H.push(len[i] * (p.getY(i) > 0.05 && p.getZ(i) < 0.055 ? 0.25 : 1)); } }
  // Every third layer comes first in the list, so from further off the graphics card can stop after those.
  const order = [...Array(N).keys()].sort((a, b) => (a % 3 > 0) - (b % 3 > 0)); for (const k of order) for (const t of tri) I.push(...t.map(i => i + k * used.length));
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); hg.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); hg.setAttribute('aShell', new THREE.Float32BufferAttribute(S, 1)); hg.setAttribute('aLen', new THREE.Float32BufferAttribute(H, 1)); hg.setIndex(I);
  const hair = mesh(hg, toon({ color: '#33231a' }, { uniforms, fPars: 'varying float vS; varying vec3 vP; varying float vH; uniform float uIndoor;', vPars: 'attribute float aShell; attribute float aLen; varying float vS; varying vec3 vP; varying float vH;',
    // Beard hair hangs down, brows sweep outward, and hair on the head is brushed up and back.
    vPos: `vS=aShell; vP=position; vH=aLen; float crown=smoothstep(.07,.10,position.y), browy=smoothstep(.03,.036,position.y)*(1.-crown); vec3 comb=mix(vec3(0.,-.95,.10),vec3(sign(position.x)*1.1,.25,-.3),browy); comb=mix(comb,vec3(.30+position.x*2.,.95,-.80),crown);
      transformed+=(normal*mix(.62,.38,browy)+comb*aShell)*aLen*aShell;`,
    fColor: `float s=clamp(vS,0.,1.), crown=smoothstep(.07,.10,vP.y), browy=smoothstep(.03,.036,vP.y)*(1.-crown); vec3 q=vP*mix(vec3(1050.,170.,1050.),vec3(260.,1300.,1300.),browy); q=mix(q,vP*vec3(700.,700.,110.),crown); q.x+=(vnoise3(vP*55.)-.5)*5.;
      float h=h31(floor(q)), clump=vnoise3(vP*vec3(170.,60.,170.)); if(vH<.0006||(s>.01&&(h*.72+clump*.42<s||length(fract(q)-.5)>.78*(1.-s*.5)))||(s<.35&&h>smoothstep(.0008,.0060,vH)*1.15)) discard;
      diffuseColor.rgb*=(.52+.85*s)*(.72+.55*h)*mix(vec3(1.),vec3(1.22,1.04,.88),clump);
      // Grey comes in at the temples and through the sides and tip of the beard, one hair at a time. The moustache and brows stay dark.
      float temple=smoothstep(.070,.094,abs(vP.x))*smoothstep(.095,.05,vP.y), low=smoothstep(-.070,-.100,vP.y)*.75+smoothstep(.040,.075,abs(vP.x))*smoothstep(-.02,-.05,vP.y)*.55; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.385,.37)*(.45+.75*s)*(.75+.4*h),step(1.-.40*clamp(temple+low,0.,1.),h31(floor(q)+41.))*(1.-browy)*smoothstep(3.,.8,length(fwidth(q)))); `,
    fLight: `${lit} outgoingLight+=diffuseColor.rgb*uSunCol*pow(saturate(dot(normal,normalize(normalize(vViewPosition)+mat3(viewMatrix)*uSun))),14.)*.35;` }), at);
  hair.receiveShadow = true;
  // Blink now and then, and let the eyes wander a little.
  const some = tri.length * 3 * order.filter(k => k % 3 === 0).length, spot = new THREE.Vector3(); hair.castShadow = false;
  hair.onBeforeRender = (r, s, view) => hg.setDrawRange(0, spot.setFromMatrixPosition(hair.matrixWorld).distanceTo(view.getWorldPosition(from)) / view.zoom * Math.tan(view.fov * 0.00873 || 0.5) > 1.9 ? some : Infinity);
  return t => { const c = (t * 0.27) % 1, twice = Math.floor(t * 0.27) % 4 === 0, b = Math.max(1 - Math.abs(c - 0.02) / 0.02, twice ? 1 - Math.abs(c - 0.09) / 0.02 : 0, 0), gx = Math.sin(t * 0.7) * Math.sin(t * 0.31) * 0.16, gy = Math.sin(t * 0.43) * 0.05; for (const e of eyes) { e.top.rotation.x = lerp(-0.13 + gy * 0.6, 0.62, b); e.low.rotation.x = lerp(-0.01, -0.08, b); e.look.rotation.set(gy, gx, 0); } };
}
const lashMat = uniforms => toon({ color: '#1c100a' }, { uniforms });
