// The picture after the 3D is drawn: contact shading, glow, light shafts, colour grading, vignette.
import * as THREE from 'three';
import { G, NOISE } from './materials.js';

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `varying vec2 vUv;\n${fragmentShader}` });

export function makePost(renderer) {
  const cam = new THREE.Camera(), quad = new THREE.Mesh(tri), scene = new THREE.Scene(); quad.frustumCulled = false; scene.add(quad);
  let main, rays, ao, aoSoft, aoOn = true, mips = [], w = 0, h = 0, samples = 4;
  const src = { value: null }, px = { value: new THREE.Vector2() };
  const down = pass({ t: src, px, first: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float first;
    vec3 g(vec2 o){ vec3 c=texture2D(t,vUv+o*px).rgb; if(first>.5){ if(!(dot(c,c)>=0.&&dot(c,c)<1e8)) return vec3(0.);      /* never let one bad pixel spread */
      c=min(c,vec3(12.)); float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.95,2.2,l); } return c; }
    void main(){ gl_FragColor=vec4(g(vec2(0.))*.5+(g(vec2(1,1))+g(vec2(-1,1))+g(vec2(1,-1))+g(vec2(-1,-1)))*.125,1.); }`);
  const up = pass({ t: src, px }, `uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=vec3(0.);
    c+=texture2D(t,vUv+vec2(-1,0)*px).rgb*2.+texture2D(t,vUv+vec2(1,0)*px).rgb*2.+texture2D(t,vUv+vec2(0,1)*px).rgb*2.+texture2D(t,vUv+vec2(0,-1)*px).rgb*2.;
    c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+vec2(1,-1)*px).rgb+texture2D(t,vUv+vec2(-1,1)*px).rgb; gl_FragColor=vec4(c/12.,1.); }`);
  up.blending = THREE.AdditiveBlending; up.transparent = true;
  // Light shafts: smear the visible sky away from the sun.
  const shaft = pass({ t: src, d: { value: null }, sun: { value: new THREE.Vector3() }, col: G.uGlow }, `uniform sampler2D t,d; uniform vec3 sun,col;
    void main(){ float a=0.; vec2 s=(sun.xy-vUv)/22.; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5); vec2 p=vUv+s*j;
      for(int i=0;i<22;i++){ float sky=step(.99999,texture2D(d,p).r); a+=sky*(1.-float(i)/26.)*smoothstep(.55,.0,distance(p,sun.xy)); p+=s; }
      gl_FragColor=vec4(col*a/22.*sun.z,1.); }`);
  // Soft shading where surfaces meet (ambient occlusion). For each pixel, rebuild its position from the depth
  // buffer, look at 14 points around it, and darken it by how much nearby surface rises in front of it.
  const near = { d: { value: null }, inv: { value: new THREE.Matrix4() }, res: { value: new THREE.Vector2() }, proj: { value: 1 } };
  const occlude = pass(near, `uniform sampler2D d; uniform mat4 inv; uniform vec2 res; uniform float proj;
    vec3 at(vec2 u){ vec4 p=inv*vec4(vec3(u,texture2D(d,u).r)*2.-1.,1.); return p.xyz/p.w; }
    void main(){ vec3 p=at(vUv); if(-p.z>120.){ gl_FragColor=vec4(1.,-p.z,0.,1.); return; }
      vec2 e=1./res; vec3 l=p-at(vUv-vec2(e.x,0.)), r=at(vUv+vec2(e.x,0.))-p, b=p-at(vUv-vec2(0.,e.y)), t=at(vUv+vec2(0.,e.y))-p;
      vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t));
      float R=.55+min(1.6,-p.z*.035), turn=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283, o=0.; vec2 s=vec2(res.y/res.x,1.)*min(.22,R*proj/-p.z*.5);
      for(int i=0;i<14;i++){ float k=(float(i)+.6)/14., a=turn+float(i)*2.399963; vec3 v=at(vUv+vec2(cos(a),sin(a))*s*k)-p; float q=dot(v,v);
        o+=max(0.,dot(v,n)/sqrt(q+1e-5)-.12-.004*-p.z)*smoothstep(R*R*1.4,0.,q); }
      gl_FragColor=vec4(clamp(1.-o*2.3/14.,0.,1.),-p.z,0.,1.); }`);
  // Blur away the grain, but not across edges.
  const soften = pass({ t: src, px }, `uniform sampler2D t; uniform vec2 px; void main(){ float z=texture2D(t,vUv).g, s=0., w=0.;
    for(int y=-2;y<=1;y++) for(int x=-2;x<=1;x++){ vec2 q=texture2D(t,vUv+(vec2(x,y)+.5)*px).rg; float k=exp(-abs(q.g-z)/(z*.02+.03)); s+=q.r*k; w+=k; } gl_FragColor=vec4(w>0.?s/w:1.,z,0.,1.); }`);
  const U = { ao: { value: null }, aoK: { value: 1 }, t: src, b: { value: null }, r: { value: null }, expo: { value: 1 }, hurt: { value: 0 }, fade: { value: 0 }, focus: { value: 0 }, uTime: G.uTime, uNight: G.uNight, bloom: { value: 0.55 } };
  const final = pass(U, `uniform sampler2D ao; uniform float aoK; uniform sampler2D t,b,r; uniform float expo,hurt,fade,focus,uTime,uNight,bloom; ${NOISE}
    vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){ vec3 c=texture2D(t,vUv).rgb; if(!(dot(c,c)>=0.&&dot(c,c)<1e8)) c=vec3(0.); vec2 oc=texture2D(ao,vUv).rg;
      float s=mix(1.,oc.r,aoK*smoothstep(95.,25.,oc.g)*(1.-smoothstep(1.,2.2,max(c.r,max(c.g,c.b))))); c*=s*mix(vec3(.90,.95,1.08),vec3(1.),s);
      c+=texture2D(b,vUv).rgb*bloom+texture2D(r,vUv).rgb;
      c=film(c*expo*.66); c=mix(c,c*c*(3.-2.*c),.35);
      float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.1);
      c+=mix(vec3(.004,.010,.022),vec3(0.),smoothstep(0.,.35,l))+vec3(.02,.008,-.012)*smoothstep(.4,1.,l);
      vec2 q=vUv-.5; float v=dot(q,q); c*=1.-v*(.42+focus*1.1);
      c=mix(c,vec3(.5,.02,.01),hurt*smoothstep(.05,.45,v));
      c=mix(c,vec3(0.),fade);
      c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
      c+=(h21(gl_FragCoord.xy+fract(uTime)*61.)-.5)/200.;
      gl_FragColor=vec4(c,1.); }`);
  const draw = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(scene, cam); };
  const sunP = new THREE.Vector3();

  return {
    u: U, get target() { return main; },
    setSize(W, Hh, msaa = samples, contact = true) {
      aoOn = contact;
      if (W === w && Hh === h && msaa === samples && main) return;
      w = W; h = Hh; samples = msaa;
      main?.depthTexture.dispose(); main?.dispose(); rays?.dispose(); ao?.dispose(); aoSoft?.dispose(); mips.forEach(m => m.dispose());
      const o = { type: THREE.HalfFloatType, depthBuffer: false };
      main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(w, h) });
      rays = new THREE.WebGLRenderTarget(w >> 2, h >> 2, o); mips = [];
      ao = new THREE.WebGLRenderTarget(w >> 1, h >> 1, o); aoSoft = new THREE.WebGLRenderTarget(w >> 1, h >> 1, o);
      for (let i = 0, a = w >> 1, b = h >> 1; i < 6 && a > 6 && b > 6; i++, a >>= 1, b >>= 1) mips.push(new THREE.WebGLRenderTarget(a, b, o));
    },
    render(world, camera) {
      const auto = renderer.autoClear;
      renderer.setRenderTarget(main); renderer.clear(); renderer.render(world, camera);
      renderer.autoClear = false;
      if (aoOn) {
        near.d.value = main.depthTexture; near.inv.value.copy(camera.projectionMatrixInverse); near.res.value.set(ao.width, ao.height); near.proj.value = camera.projectionMatrix.elements[5]; draw(occlude, ao);
        src.value = ao.texture; px.value.set(1 / ao.width, 1 / ao.height); draw(soften, aoSoft);
      }
      U.ao.value = aoSoft.texture; U.aoK.value = aoOn ? 1 : 0;
      let from = main.texture, fw = w, fh = h;
      mips.forEach((m, i) => { src.value = from; px.value.set(1 / fw, 1 / fh); down.uniforms.first.value = i ? 0 : 1; draw(down, m); from = m.texture; fw = m.width; fh = m.height; });
      for (let i = mips.length - 1; i > 0; i--) { src.value = mips[i].texture; px.value.set(1 / mips[i].width, 1 / mips[i].height); draw(up, mips[i - 1]); }
      sunP.copy(G.uSun.value).multiplyScalar(500).add(camera.position).project(camera);
      const ahead = camera.getWorldDirection(shaftDir).dot(G.uSun.value), on = Math.max(0, ahead) * (1 - G.uNight.value * 0.7) * Math.max(0, 1 - Math.max(0, Math.abs(sunP.x) - 1, Math.abs(sunP.y) - 1));
      shaft.uniforms.sun.value.set(sunP.x * 0.5 + 0.5, sunP.y * 0.5 + 0.5, on * 0.9); shaft.uniforms.d.value = main.depthTexture; src.value = main.texture; draw(shaft, rays);
      src.value = main.texture; U.b.value = mips[0].texture; U.r.value = rays.texture; draw(final, null);
      renderer.autoClear = auto;
    },
  };
}
const shaftDir = new THREE.Vector3();
