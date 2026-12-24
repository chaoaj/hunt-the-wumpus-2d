// Shared shader code: every solid material goes through toon(), so grass, rock,
// trees and people all get the same soft cel lighting, drifting cloud shadows and haze.
// It lives in the ranger's folder so that he can be copied to another project in one piece.
import * as THREE from 'three';

// Uniforms shared by every shader. Changing a value here changes it everywhere.
export const G = {
  uTime: { value: 0 },
  uSun: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
  uSunCol: { value: new THREE.Color(1, 0.9, 0.7) },
  uZenith: { value: new THREE.Color(0.2, 0.45, 0.85) },
  uHorizon: { value: new THREE.Color(0.7, 0.85, 0.95) },
  uGlow: { value: new THREE.Color(1, 0.7, 0.4) },
  uHaze: { value: 0.0022 },
  uNight: { value: 0 },
  uWind: { value: 1 },
  uPlayer: { value: new THREE.Vector3() },
  uHeight: { value: null },   // height map: r height, g normal x, b normal z, a grass density
  uTex: { value: null },      // surface textures, one layer per material (see textures.js)
  uMask: { value: null },     // paint map: r dirt, g shade under trees, b forest
};

export const NOISE = /* glsl */`
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float vnoise3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0,1);
  return mix(mix(mix(h31(i),h31(i+e.yxx),f.x),mix(h31(i+e.xyx),h31(i+e.yyx),f.x),f.y),mix(mix(h31(i+e.xxy),h31(i+e.yxy),f.x),mix(h31(i+e.xyy),h31(i+e.yyy),f.x),f.y),f.z); }
// Cracked stone: 0 in the cracks, 1 on the faces.
float stone(vec3 p){ p*=vec3(.8,1.15,.8); float a=abs(vnoise3(p*.85)*2.-1.), b=abs(vnoise3(p*2.1+7.)*2.-1.); return min(smoothstep(0.,.5,a),.35+.65*smoothstep(0.,.45,b))*.75+.25*vnoise3(p*6.); }
float vfbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.7; a*=.5; } return s; }
`;

// Sky colour in a direction, without clouds. The haze uses it too, so far hills melt into the sky.
export const SKY = /* glsl */`
uniform vec3 uSun,uSunCol,uZenith,uHorizon,uGlow; uniform float uNight;
vec3 skyColor(vec3 d){
  float y=max(d.y,0.);
  vec3 c=mix(uHorizon,uZenith,1.-exp(-y*3.2));
  float s=max(dot(d,uSun),0.);
  c+=uGlow*(pow(s,5.)*.32+pow(s,40.)*.35)*(1.-smoothstep(0.,.9,y)*.55);
  return c;
}`;

export const WORLD = /* glsl */`
uniform float uTime; uniform sampler2D uHeight,uMask;
vec2 worldUv(vec2 p){ return (p+320.)/640.; }
float cloudShade(vec2 p){ float far=smoothstep(215.,265.,length(p)); if(far>.99) return .92; return mix(mix(.66,1.,smoothstep(.36,.56,vfbm(p*.0085+vec2(uTime*.011,uTime*.006)))),.92,far); }      // steady light on the mountains
vec3 grassCol(vec2 p,float forest){
  float n=vnoise(p*.021),m=vnoise(p*.13+9.);
  vec3 c=mix(vec3(.082,.170,.040),vec3(.195,.262,.062),smoothstep(.25,.8,n));
  c=mix(c,vec3(.31,.29,.09),smoothstep(.5,.95,m)*.5);
  return mix(c,vec3(.05,.125,.042),forest*.65);
}`;

// Reading the surface textures. relief collects how far the surface tilts; toon() adds it to the normal.
export const TEXTURE = /* glsl */`
uniform highp sampler2DArray uTex; vec3 relief, gDx, gDy;
vec4 tx(vec2 uv,vec2 dx,vec2 dy,float layer){ vec4 t=textureGrad(uTex,vec3(uv,layer),dx,dy); t.xy=t.xy*2.-1.; t.w*=1.39; return t; }
vec4 flatTx(vec2 p,float s,float layer){ return tx(p*s,gDx.xz*s,gDy.xz*s,layer); }                    // looking straight down
// Triplanar: read the texture from the front, the side and the top, and blend by which way the surface faces.
// Returns height and tone; tilt comes back in the same space as p.
vec2 tri(vec3 p,vec3 n,float s,float layer,out vec3 tilt){
  vec3 w=pow(abs(n),vec3(5.)); w/=w.x+w.y+w.z; vec3 q=p*s,a=gDx*s,b=gDy*s;
  vec4 X=tx(q.zy,a.zy,b.zy,layer), Y=tx(q.xz,a.xz,b.xz,layer), Z=tx(q.xy+.37,a.xy,b.xy,layer);
  tilt=vec3(0.,X.y,X.x)*w.x+vec3(Y.x,0.,Y.y)*w.y+vec3(Z.x,Z.y,0.)*w.z; return X.zw*w.x+Y.zw*w.y+Z.zw*w.z; }
// Rock at two sizes, so it holds up both close by and across the valley.
vec2 rockTx(vec3 p,vec3 n,float s,float k){ vec3 a,b; vec2 A=tri(p,n,s,0.,a), B=tri(p.zyx+3.1,n.zyx,s*4.3,0.,b); relief+=(a*1.0+b.zyx*.55)*k; return vec2(A.x*.7+B.x*.3,mix(1.,A.y,.9)*mix(1.,B.y,.55)*1.12); }`;

// Our own versions of four of Three's shader chunks. They are swapped in only inside toon() materials, so other
// materials in a project that borrows this file keep Three's normal fog and lighting.
export const FOG = {
  // Our aerial haze. It takes its colour from the sky, so far things melt into it. It needs scene.fog to be set.
  fog_pars_vertex: '#ifdef USE_FOG\nvarying vec3 vFogWorld;\n#endif',
  fog_vertex: '#ifdef USE_FOG\nvFogWorld=cameraPosition+transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif',
  fog_pars_fragment: `${SKY}
#ifdef USE_FOG
uniform float uHaze; varying vec3 vFogWorld;
vec3 haze(vec3 c,vec3 wp){
  vec3 d=wp-cameraPosition; float l=length(d); d/=l;
  float low=exp(-max(wp.y,0.)*.016);
  float f=1.-exp(-pow(l*uHaze*(.55+.75*low),1.25));
  vec3 s=skyColor(normalize(vec3(d.x,max(d.y,.02),d.z)));
  return mix(c,s,min(f,.985));
}
#endif`,
  fog_fragment: '#ifdef USE_FOG\ngl_FragColor.rgb=haze(gl_FragColor.rgb,vFogWorld);\n#endif',
};
// Soft two-step cel shading instead of a plain Lambert falloff.
const RAMP = THREE.ShaderChunk.lights_lambert_pars_fragment.replace('saturate( dot( geometryNormal, directLight.direction ) )', 'toonRamp( dot( geometryNormal, directLight.direction ) )')
  .replace('struct LambertMaterial', 'float toonRamp(float d){ return smoothstep(-.04,.2,d)*.68+smoothstep(.34,.62,d)*.32; }\nstruct LambertMaterial');
const CHUNKS = { ...FOG, lights_lambert_pars_fragment: RAMP };

// A glint of sun, only where the sun reaches.
const SHINE = '{ vec3 hv=normalize(normalize(vViewPosition)+mat3(viewMatrix)*uSun); float lit=min(1.,dot(reflectedLight.directDiffuse,vec3(1.))/max(.03,dot(diffuseColor.rgb*uSunCol,vec3(1.)))*1.2); outgoingLight+=uSunCol*(pow(saturate(dot(normal,hv)),38.)*.8+pow(saturate(dot(normal,hv)),9.)*.13)*lit*POWER; }';

/**
 * Make a cel-shaded material. Options are bits of GLSL to splice in:
 *   vPars, vNormal, vPos   vertex declarations, normal edits (objectNormal), position edits (transformed)
 *   fPars, fColor          fragment declarations, colour edits (diffuseColor)
 *   fLight                 edits to the lit colour (outgoingLight)
 *   tex                [layer, tiles per metre, relief, tone] for each surface texture to lay on, in the mesh's own space
 *   relief             'world' or 'view' when fColor fills in relief itself
 *   shine              how strongly the sun glints off it
 *   up                     true to ignore which side of a card is showing (leaves and grass)
 */
export function toon(params = {}, o = {}) {
  const m = new THREE.MeshLambertMaterial(params), own = o.tex && 'vTp', space = o.relief || (o.tex ? 'own' : '');
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, G, o.uniforms);
    const rep = (src, tag, add) => src.replace(`#include <${tag}>`, () => add);
    let v = s.vertexShader, f = s.fragmentShader;
    v = rep(v, 'common', `#include <common>\nvarying vec3 vW;\n${NOISE}\n${o.vWorld ? WORLD : 'uniform float uTime;'}\nuniform vec3 uPlayer; uniform float uWind;\n${own ? 'varying vec3 vTp,vTn;' : ''}\n${o.vPars || ''}`);
    v = rep(v, 'beginnormal_vertex', `#include <beginnormal_vertex>\n${own ? 'vTp=position; vTn=objectNormal;' : ''}\n${o.vNormal || ''}`);
    v = rep(v, 'begin_vertex', `#include <begin_vertex>\n${o.vPos || ''}`);
    v = rep(v, 'fog_vertex', `${FOG.fog_vertex}\nvW=cameraPosition+transpose(mat3(viewMatrix))*mvPosition.xyz;`);
    v = rep(v, 'fog_pars_vertex', FOG.fog_pars_vertex);
    for (const k of ['fog_pars_fragment', 'fog_fragment', 'lights_lambert_pars_fragment']) f = rep(f, k, CHUNKS[k]);
    f = rep(f, 'common', `#include <common>\nvarying vec3 vW;\n${NOISE}\n${WORLD}\n${space ? TEXTURE : ''}\n${own ? 'varying vec3 vTp,vTn; uniform mat3 normalMatrix;' : ''}\n${o.fPars || ''}`);
    const lay = (o.tex || []).map(([l, s, k, t]) => `{ vec3 a; vec2 r=tri(vTp,normalize(vTn),${s.toFixed(3)},${l.toFixed(1)},a); relief+=a*${k.toFixed(3)}; diffuseColor.rgb*=mix(1.,r.y*1.18,${t.toFixed(3)}); }`).join('\n');
    const start = space ? `relief=vec3(0.); gDx=dFdx(${own || 'vW'}); gDy=dFdy(${own || 'vW'});` : '';
    f = rep(f, 'color_fragment', `#include <color_fragment>\n${start}\n${o.fColor || ''}\n${lay}\ndiffuseColor.rgb=clamp(diffuseColor.rgb,0.,1.5);      // anti-aliasing can overshoot at the edges of tiny triangles`);
    if (o.up) f = rep(f, 'normal_fragment_begin', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    if (space) f = rep(f, 'normal_fragment_maps', `normal=normalize(normal+${{ world: 'mat3(viewMatrix)*relief', own: 'normalMatrix*relief', view: 'relief' }[space]});`);
    f = rep(f, 'lights_fragment_end', '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=cloudShade(vW.xz);');
    f = rep(f, 'opaque_fragment', `${o.shine ? SHINE.replace('POWER', o.shine.toFixed(3)) : ''}\n${o.fLight || ''}\n#include <opaque_fragment>`);
    s.vertexShader = v; s.fragmentShader = f;
  };
  const key = JSON.stringify([o.vPars, o.vNormal, o.vPos, o.fPars, o.fColor, o.fLight, o.up, o.vWorld, o.tex, o.relief, o.shine]);
  m.customProgramCacheKey = () => key;
  return m;
}
// A light edge on characters, facing away from the camera.
export const RIM = 'float rim=min(pow(1.-min(1.,abs(dot(normalize(vViewPosition),normal))),3.),.55); outgoingLight+=rim*(uHorizon*.35+uSunCol*.12)*(1.-uNight*.6);';
