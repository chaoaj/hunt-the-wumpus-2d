// Shared shader code: every material in the valley goes through toon(), so grass, rock,
// trees and people all get the same soft cel lighting, drifting cloud shadows and haze.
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
float cloudShade(vec2 p){ return mix(.66,1.,smoothstep(.36,.56,vfbm(p*.0085+vec2(uTime*.011,uTime*.006)))); }
vec3 grassCol(vec2 p,float forest){
  float n=vnoise(p*.021),m=vnoise(p*.13+9.);
  vec3 c=mix(vec3(.082,.170,.040),vec3(.195,.262,.062),smoothstep(.25,.8,n));
  c=mix(c,vec3(.31,.29,.09),smoothstep(.5,.95,m)*.5);
  return mix(c,vec3(.05,.125,.042),forest*.65);
}`;

// Replace Three's fog with our own aerial haze.
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogWorld;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogWorld=cameraPosition+transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
uniform float uHaze; varying vec3 vFogWorld;\n${SKY}
vec3 haze(vec3 c,vec3 wp){
  vec3 d=wp-cameraPosition; float l=length(d); d/=l;
  float low=exp(-max(wp.y,0.)*.016);
  float f=1.-exp(-pow(l*uHaze*(.55+.75*low),1.25));
  vec3 s=skyColor(normalize(vec3(d.x,max(d.y,.02),d.z)));
  return mix(c,s,min(f,.985));
}
#endif`;
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb=haze(gl_FragColor.rgb,vFogWorld);\n#endif';

// Soft two-step cel shading instead of a plain Lambert falloff.
THREE.ShaderChunk.lights_lambert_pars_fragment = THREE.ShaderChunk.lights_lambert_pars_fragment.replace(
  'saturate( dot( geometryNormal, directLight.direction ) )',
  'toonRamp( dot( geometryNormal, directLight.direction ) )')
  .replace('struct LambertMaterial', 'float toonRamp(float d){ return smoothstep(-.04,.2,d)*.68+smoothstep(.34,.62,d)*.32; }\nstruct LambertMaterial');

/**
 * Make a cel-shaded material. Options are bits of GLSL to splice in:
 *   vPars, vNormal, vPos   vertex declarations, normal edits (objectNormal), position edits (transformed)
 *   fPars, fColor          fragment declarations, colour edits (diffuseColor)
 *   fLight                 edits to the lit colour (outgoingLight)
 *   bump               a GLSL height expression that roughens the surface
 *   up                     true to ignore which side of a card is showing (leaves and grass)
 */
export function toon(params = {}, o = {}) {
  const m = new THREE.MeshLambertMaterial(params);
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, G, o.uniforms);
    const rep = (src, tag, add) => src.replace(`#include <${tag}>`, add);
    let v = s.vertexShader, f = s.fragmentShader;
    v = rep(v, 'common', `#include <common>\nvarying vec3 vW;\n${NOISE}\n${o.vWorld ? WORLD : 'uniform float uTime;'}\nuniform vec3 uPlayer; uniform float uWind;\n${o.vPars || ''}`);
    v = rep(v, 'beginnormal_vertex', `#include <beginnormal_vertex>\n${o.vNormal || ''}`);
    v = rep(v, 'begin_vertex', `#include <begin_vertex>\n${o.vPos || ''}`);
    v = rep(v, 'fog_vertex', '#include <fog_vertex>\nvW=cameraPosition+transpose(mat3(viewMatrix))*mvPosition.xyz;');
    f = rep(f, 'common', `#include <common>\nvarying vec3 vW;\n${NOISE}\n${WORLD}\n${o.fPars || ''}`);
    f = rep(f, 'color_fragment', `#include <color_fragment>\n${o.fColor || ''}`);
    if (o.up) f = rep(f, 'normal_fragment_begin', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    if (o.bump) f = rep(f, 'normal_fragment_maps', `{ float bh=${o.bump}; vec3 px=dFdx(-vViewPosition), py=dFdy(-vViewPosition), r1=cross(py,normal), r2=cross(normal,px);
      float det=dot(px,r1); normal=normalize(abs(det)*normal-sign(det)*(dFdx(bh)*r1+dFdy(bh)*r2)*smoothstep(90.,15.,length(vViewPosition))); }`);
    f = rep(f, 'lights_fragment_end', '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=cloudShade(vW.xz);');
    f = rep(f, 'opaque_fragment', `${o.fLight || ''}\n#include <opaque_fragment>`);
    s.vertexShader = v; s.fragmentShader = f;
  };
  const key = JSON.stringify([o.vPars, o.vNormal, o.vPos, o.fPars, o.fColor, o.fLight, o.up, o.vWorld, o.bump]);
  m.customProgramCacheKey = () => key;
  return m;
}
// A light edge on characters, facing away from the camera.
export const RIM = 'float rim=pow(1.-saturate(dot(normalize(vViewPosition),normal)),3.); outgoingLight+=rim*(uHorizon*.35+uSunCol*.12)*(1.-uNight*.6);';
