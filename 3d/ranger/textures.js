// Surface textures, painted by the graphics card when the game starts. There are no image files.
// All of them live in one texture array, one layer per material. Each pixel holds:
//   r, g  which way the surface tilts (a normal map)
//   b     height
//   a     tone: dark in cracks and gaps, light on the faces
import * as THREE from 'three';
import { G } from './toon.js';

export const LAYER = { rock: 0, dirt: 1, turf: 2, bark: 3, weave: 4, leather: 5, wood: 6, sand: 7, folds: 8, knit: 9, quilt: 10 };
const COUNT = 11;

const PAINT = /* glsl */`
precision highp float; varying vec2 vUv; uniform float layer, texel;
// Noise that repeats exactly, so tiles join without a seam. "per" is how many cells fit in one tile.
vec4 hash4(vec2 p){ vec4 q=fract(vec4(p.xyx,p.y)*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
float vn(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); vec2 e=vec2(1,0);
  return mix(mix(hash4(mod(i,per)).x,hash4(mod(i+e,per)).x,f.x),mix(hash4(mod(i+e.yx,per)).x,hash4(mod(i+1.,per)).x,f.x),f.y); }
float fb(vec2 u,vec2 per){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(u*per+float(i)*7.,per); per*=2.; a*=.5; } return s; }
// Cells: distance to the nearest edge, distance to the centre, and four random numbers for the cell.
struct Cell{ float edge,mid; vec2 to; vec4 id; };
Cell cells(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); Cell c; float a=9.,b=9.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec4 h=hash4(mod(i+g,per)+3.); vec2 r=g+.12+.76*h.xy-f; float d=length(r);
    if(d<a){ b=a; a=d; c.to=r; c.id=h; } else if(d<b) b=d; }
  c.edge=b-a; c.mid=a; return c; }
// Little rods lying every which way: roots, thatch and moss.
float rods(vec2 p,vec2 per,float w){ vec2 i=floor(p),f=fract(p); float h=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec4 k=hash4(mod(i+g,per)+11.); float a=k.z*6.283; vec2 d=vec2(cos(a),sin(a)),r=f-g-k.xy; float t=clamp(dot(r,d),-.62,.62);
    h=max(h,(1.-smoothstep(0.,w,length(r-d*t)))*(.35+.65*k.w)); } return h; }
// A worn, lopsided stone with a flat top. "to" points from here to its middle.
float pebble(Cell c,float r){ float a=atan(c.to.y,c.to.x); vec2 q=mat2(cos(c.id.y*6.),-sin(c.id.y*6.),sin(c.id.y*6.),cos(c.id.y*6.))*c.to*vec2(1.,1.25+.6*c.id.x);
  float d=length(q)*(1.+.13*sin(a*3.+c.id.x*9.)+.10*sin(a*5.+c.id.z*20.))/r; return 1.-smoothstep(.45,1.,d); }
vec2 surf(vec2 u){           // returns height and tone
  if(layer<.5){              // rock: tilted slabs, split by cracks, broken into smaller chips
    vec2 w=vec2(fb(u,vec2(5)),fb(u+.37,vec2(5)))-.5; Cell a=cells((u+w*.10)*5.,vec2(5)), b=cells((u+w*.07)*13.,vec2(13)), c=cells((u+w*.03)*34.,vec2(34));
    float A=a.id.z*.5+dot(a.to,a.id.xy-.5)*1.7, B=b.id.z*.5+dot(b.to,b.id.xy-.5)*1.8, C=c.id.z*.4+dot(c.to,c.id.xy-.5);
    float show=smoothstep(.35,.6,fb(u+.2,vec2(3))), open=smoothstep(.40,.62,fb(u+.63,vec2(4)));   // where chips show, and where cracks open up
    float ka=mix(1.,smoothstep(.0,.03+.05*open,a.edge),.16+.84*open), kb=mix(1.,smoothstep(0.,.10,b.edge),.25+.6*show), g=fb(u,vec2(24));
    return vec2(.42+A*.42*ka-.16*(1.-ka)+(B*.20-.05*(1.-kb))*(.4+.6*show)+C*.055*show+g*.10, mix(.46,1.,ka)*mix(mix(.72,1.,kb),1.,.6-.6*show)*(.70+.30*a.id.w+.16*b.id.w)*(.72+.5*g)); }
  if(layer<1.5){             // dirt: packed earth with pebbles pressed into it
    float g=fb(u,vec2(8)), f=fb(u,vec2(40)); float h=g*.35+f*.16, t=.62+.42*g+.22*(f-.5);
    Cell a=cells(u*15.,vec2(15)), b=cells(u*37.+.5,vec2(37));
    float ra=.10+.30*a.id.z, pa=step(.70,a.id.w)*pebble(a,ra), rb=.14+.24*b.id.z, pb=step(.50,b.id.w)*pebble(b,rb);
    float sa=step(.70,a.id.w)*pebble(a,ra*1.35), sb=step(.50,b.id.w)*pebble(b,rb*1.35);
    h+=pb*.10+pa*.22*(.5+a.id.z); t*=1.-.16*sb; t*=1.-.24*sa; t=mix(t,.66+.34*b.id.x+.12*pb,smoothstep(0.,.4,pb)*.7); t=mix(t,.62+.42*a.id.x+.16*pa,smoothstep(0.,.35,pa)*.9);
    return vec2(h,t); }
  if(layer<2.5){             // turf: matted stems over soil
    float a=rods(u*17.,vec2(17),.10), b=rods(u*26.+.3,vec2(26),.13), c=rods(u*38.+.7,vec2(38),.18), g=fb(u,vec2(7)); float h=max(max(a,b*.8),c*.55);
    return vec2(h*.5+g*.35,.42+h*.62+.2*(g-.5)); }
  if(layer<3.5){             // bark: long plates with deep furrows between them
    float w=fb(u,vec2(4,3))-.5; Cell a=cells(vec2(u.x*9.+w*1.7,u.y*3.+w*.6),vec2(9,3)); float k=smoothstep(.02,.34,a.edge), f=vn(vec2(u.x*70.+w*9.,u.y*7.),vec2(70,7)), g=fb(u,vec2(14,8));
    return vec2(k*.62+f*.12*k+g*.14,mix(.30,.92,k)*(.70+.24*a.id.z+.22*f)*(.8+.35*g)); }
  if(layer<4.5){             // weave: threads going over and under each other
    vec2 q=u*36.; vec2 i=floor(q); float o=mod(i.x+i.y,2.); float x=sin(3.14159*fract(q.x)), y=sin(3.14159*fract(q.y)); vec4 r=hash4(vec2(i.x,1.)),s=hash4(vec2(i.y,2.)); float g=fb(u,vec2(9));
    float h=o<.5?x*(.55+.45*y):y*(.55+.45*x); return vec2(h*.5+g*.15,.62+.34*h+.14*((o<.5?r.x:s.x)-.5)+.16*(g-.5)); }
  if(layer<5.5){             // leather: fine creases, worn patches
    float g=fb(u,vec2(5)); Cell a=cells(u*24.,vec2(24)), b=cells(u*9.+(g-.5)*.8,vec2(9)); float k=smoothstep(0.,.22,a.edge), l=smoothstep(0.,.09,b.edge);
    return vec2(k*.22+l*.22+g*.4,(.70+.2*k)*(.72+.28*l)*(.78+.5*g)); }
  if(layer<6.5){             // wood: grain running up the tile, with the odd knot
    float w=fb(u,vec2(3,2)); float r=abs(fract(u.x*7.+w*2.6)-.5)*2., f=vn(vec2(u.x*90.+w*22.,u.y*5.),vec2(90,5)), g=vn(vec2(u.x*34.+w*9.,u.y*3.),vec2(34,3));
    float split=smoothstep(.80,.93,vn(vec2(u.x*46.+w*12.,u.y*2.+4.),vec2(46,2))); return vec2(r*.22+f*.2+g*.25-split*.4,(.60+.24*r+.22*f+.16*(g-.5))*(1.-.45*split)); }
  if(layer<7.5){             // sand: wind ripples and grains
    float w=fb(u,vec2(4)); float r=sin(6.28318*(u.y*8.+w*1.6))*.5+.5, f=vn(u*180.,vec2(180)); return vec2(r*r*.5+w*.3+f*.07,.76+.16*r+.14*f); }
  if(layer>9.5){             // quilt: padded diamonds, sunk along the stitched lines
    vec2 q=vec2(u.x+u.y,u.x-u.y)*4., f=abs(fract(q)-.5)*2.; float e=min(1.-f.x,1.-f.y), pad=smoothstep(0.,.75,e), g=fb(u,vec2(12)), along=(1.-f.x<1.-f.y?q.y:q.x)*7.; float thread=smoothstep(.055,.03,e)*step(.35,fract(along));
    return vec2(pad*.7+g*.12+thread*.10,(.60+.32*pad)*(.82+.32*g)+thread*.42); }
  if(layer>8.5){             // knit: columns of little V stitches
    vec2 q=u*vec2(14.,18.); float c=fract(q.x)-.5, w=abs(c)*2.; float v=fract(q.y+w*.62), a=smoothstep(0.,.28,v)*smoothstep(1.,.62,v), b=smoothstep(.0,.20,w)*smoothstep(1.,.78,w), g=vn(u*140.,vec2(140)); float h=a*b;
    return vec2(h*.8+g*.08,.40+.55*h+.12*(g-.5)); }
  // folds: the soft creases in worn cloth
  float w=fb(u,vec2(3)); float a=1.-abs(vn(vec2(u.x*6.+w*2.4,u.y*3.+w),vec2(6,3))*2.-1.), b=1.-abs(vn(vec2(u.x*13.+w*3.,u.y*7.),vec2(13,7))*2.-1.); float h=a*a*.6+b*b*.22; return vec2(h,.70+.38*h+.18*(w-.5));
}
void main(){
  float e=texel, k=layer<.5?.052:layer<1.5?.022:layer<2.5?.020:layer<3.5?.040:layer<4.5?.010:layer<5.5?.014:layer<6.5?.014:layer<7.5?.020:layer<8.5?.055:layer<9.5?.026:.050;
  vec2 c=surf(vUv); vec2 d=vec2(c.x-surf(vUv+vec2(e,0.)).x,c.x-surf(vUv+vec2(0.,e)).x)/e*k;
  gl_FragColor=vec4(d/sqrt(1.+dot(d,d))*.5+.5,clamp(c.x,0.,1.),clamp(c.y*.72,0.,1.));
}`;

// only: paint just these layers, for a project that doesn't need them all. The ranger uses RANGER_LAYERS.
export const RANGER_LAYERS = [LAYER.weave, LAYER.leather, LAYER.wood, LAYER.folds, LAYER.knit, LAYER.quilt];
export function makeTextures(renderer, size = 1024, only = null) {
  const rt = new THREE.WebGLArrayRenderTarget(size, size, COUNT, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping; rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { layer: { value: 0 }, texel: { value: 1 / size } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: PAINT });
  const scene = new THREE.Scene(), cam = new THREE.Camera(), quad = new THREE.Mesh(g, m); quad.frustumCulled = false; scene.add(quad);
  for (let i = 0; i < COUNT; i++) if (!only || only.includes(i) || i === COUNT - 1) { m.uniforms.layer.value = i; rt.texture.generateMipmaps = i === COUNT - 1; renderer.setRenderTarget(rt, i); renderer.render(scene, cam); }
  renderer.setRenderTarget(null); m.dispose(); g.dispose();
  G.uTex.value = rt.texture;
  return rt;
}
