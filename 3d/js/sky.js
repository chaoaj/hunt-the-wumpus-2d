// Sky, sun and moon, time of day, and the little things that drift on the wind.
import * as THREE from 'three';
import { G, NOISE, SKY } from './materials.js';
import { lerp, rng } from './util.js';

// Colours through the day. Hours not listed are blended from the ones either side.
const DAY = [
  //  hour  sun colour           power  zenith            horizon            glow               ambient sky        ambient ground     power  haze    night
  [0,    [.42, .55, .95], 0.9, [.010, .022, .075], [.045, .085, .19], [.05, .09, .2],  [.22, .33, .7],  [.08, .10, .16], 1.0, .0024, 1],
  [4.8,  [.42, .55, .95], 0.8, [.015, .035, .11],  [.10, .13, .25],   [.15, .12, .2],  [.25, .35, .7],  [.10, .10, .15], 1.0, .0030, .9],
  [6.2,  [1, .56, .30],   2.6, [.10, .22, .50],    [.90, .56, .40],   [1, .42, .16],   [.55, .60, .85], [.30, .24, .20], 1.5, .0034, .1],
  [9,    [1, .87, .66],   4.0, [.075, .24, .62],   [.55, .76, .90],   [.65, .5, .32],  [.60, .78, 1],   [.32, .32, .22], 1.7, .0024, 0],
  [13,   [1, .95, .84],   4.6, [.055, .215, .62],  [.48, .73, .92],   [.42, .36, .28], [.60, .80, 1],   [.34, .36, .24], 1.8, .0019, 0],
  [16.8, [1, .80, .50],   4.2, [.085, .245, .58],  [.74, .74, .66],   [1, .58, .22],   [.60, .70, .92], [.38, .32, .20], 1.65, .0025, 0],
  [18.6, [1, .46, .20],   3.0, [.10, .16, .42],    [.95, .46, .30],   [1, .34, .10],   [.55, .50, .78], [.32, .20, .20], 1.4, .0032, .08],
  [19.8, [.55, .45, .75], 0.8, [.03, .05, .19],    [.32, .20, .34],   [.4, .16, .2],   [.32, .34, .65], [.14, .12, .18], 1.15, .0030, .7],
  [21,   [.42, .55, .95], 0.9, [.010, .022, .075], [.045, .085, .19], [.05, .09, .2],  [.22, .33, .7],  [.08, .10, .16], 1.0, .0024, 1],
  [24,   [.42, .55, .95], 0.9, [.010, .022, .075], [.045, .085, .19], [.05, .09, .2],  [.22, .33, .7],  [.08, .10, .16], 1.0, .0024, 1],
];

export function makeSky(scene) {
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
  Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 1, far: 260 });
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  scene.add(sun, sun.target, hemi);
  scene.fog = new THREE.FogExp2(0xffffff, 0.001);           // switches on our haze (see materials.js)

  const dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: G,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: /* glsl */`
      ${NOISE} ${SKY} uniform float uTime; varying vec3 vD;
      void main(){
        vec3 d=normalize(vD), c=skyColor(vec3(d.x,max(d.y,.0),d.z)); float y=max(d.y,0.), s=max(dot(d,uSun),0.);
        if(uNight>.02&&y>0.){                                       // stars
          vec3 q=d*170.; vec2 g=floor(q.xz/(1.+d.y)*1.); vec2 f=fract(q.xz/(1.+d.y))-.5; float h=h21(g);
          c+=vec3(.8,.9,1.)*smoothstep(.16,.0,length(f+(vec2(h21(g+3.),h21(g+7.))-.5)*.6))*step(.955,h)*(.6+.4*sin(uTime*2.+h*90.))*uNight*smoothstep(0.,.25,y)*1.6;
        }
        c+=uSunCol*mix(smoothstep(.99935,.9996,s)*9.,smoothstep(.9991,.9993,s)*(1.2+vnoise(d.xy*60.)*.6),uNight);
        // high thin cloud
        vec2 p=d.xz/(y+.16); float hi=vfbm(p*vec2(.9,1.7)+vec2(uTime*.006,0.));
        c=mix(c,uHorizon*.8+uSunCol*.35*(1.-uNight*.8),smoothstep(.5,.85,hi)*smoothstep(.02,.3,y)*.42);
        // big billowing cumulus near the horizon, lit from the sun's side
        float az=atan(d.x,d.z); vec2 u=vec2(az*3.2+uTime*.0035,y*6.);
        float base=(vfbm(vec2(u.x*.55,2.))-.5)*6.5, puff=vfbm(u*vec2(1.5,1.9)+4.)+.35*vfbm(u*5.+uTime*.012);
        float m=base*.75+(puff-.6)*1.7-(y-.24)*2.3, a=smoothstep(.0,.09,m)*smoothstep(.015,.07,y);
        vec2 l=normalize(vec2(atan(uSun.x,uSun.z)-az,uSun.y-d.y)+1e-3)*.11; vec2 u2=u+l*vec2(1.,3.);
        float puff2=vfbm(u2*vec2(1.5,1.9)+4.)+.35*vfbm(u2*5.+uTime*.012);
        float lit=clamp(.5+(puff-puff2)*4.2+smoothstep(.0,.9,m)*-.28+(y-.2)*1.3,0.,1.);
        vec3 cl=mix(uHorizon*.55+uZenith*.55,uSunCol*.82+uHorizon*.32+uGlow*pow(s,6.)*.5,lit);
        cl=mix(cl,cl*.22,uNight*.75);
        c=mix(c,mix(c,cl,.55+.45*smoothstep(.02,.16,y)),a*.94);
        gl_FragColor=vec4(c,1.);
      }`,
  }));
  dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome);

  // Pollen by day, fireflies by night: specks that wrap around the camera.
  const n = 420, r = rng(4), a = new Float32Array(n * 3), motesGeo = new THREE.BufferGeometry();
  for (let i = 0; i < n * 3; i++) a[i] = r() * 44;
  motesGeo.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const motes = new THREE.Points(motesGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: G,
    vertexShader: `${NOISE} uniform float uTime,uNight,uWind; uniform sampler2D uHeight; varying float vA;
      void main(){ vec3 q=position; q.x+=uTime*(.7+.4*sin(position.z))*uWind; q.z+=uTime*.4*uWind+sin(uTime*.8+position.x)*.5; q.y+=sin(uTime*.6+position.x*2.)*.6;
        vec3 w; w.xz=mod(q.xz-cameraPosition.xz+22.,44.)-22.+cameraPosition.xz; float g=texture2D(uHeight,(w.xz+320.)/640.).r; w.y=max(g,0.)+.3+mod(q.y,mix(7.,2.6,uNight));
        vec4 v=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*v; float tw=mix(.55,smoothstep(.2,1.,sin(uTime*1.7+position.x*9.)),uNight);
        gl_PointSize=min(mix(46.,95.,uNight)/max(1.,-v.z),16.); vA=tw*smoothstep(22.,14.,-v.z)*smoothstep(.6,2.,-v.z); }`,
    fragmentShader: 'uniform vec3 uSunCol; uniform float uNight; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,0.,d); gl_FragColor=vec4(mix(uSunCol*.55,vec3(.8,1.5,.35)*2.,uNight)*a*a*vA,1.); }',
  }));
  motes.frustumCulled = false; motes.renderOrder = 5; scene.add(motes);

  // A few birds circling high up.
  const bg = new THREE.InstancedBufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .5, 0, 0, -.5, 1.5, 0, -.15, 0, 0, .5, -1.5, 0, -.15, 0, 0, -.5], 3));
  const seeds = new Float32Array(26 * 3); for (let i = 0; i < seeds.length; i++) seeds[i] = r();
  bg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3)); bg.instanceCount = 26;
  const birds = new THREE.Mesh(bg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: G,
    vertexShader: `uniform float uTime; attribute vec3 aSeed; varying vec3 vFogWorld;
      void main(){ float k=floor(aSeed.x*3.), a=uTime*(.06+.02*k)+aSeed.y*.7+k*2.1, R=55.+k*35.+aSeed.z*16.; vec3 c=vec3(cos(a)*R+k*40.-40.,42.+k*9.+aSeed.z*9.+sin(uTime*.3+aSeed.y*9.)*2.,sin(a)*R);
        float fl=sin(uTime*(5.+aSeed.x*2.)+aSeed.y*20.)*smoothstep(-.3,.4,sin(uTime*.5+aSeed.y*12.)); vec3 p=position; p.y+=abs(p.x)*fl*.55; vec2 f=vec2(-sin(a),cos(a));
        vec3 w=c+vec3(f.y,0.,-f.x)*p.x+vec3(f.x,0.,f.y)*p.z+vec3(0.,p.y,0.); vFogWorld=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: '#define USE_FOG\n#include <fog_pars_fragment>\nvoid main(){ gl_FragColor=vec4(haze(vec3(.09,.08,.09)*(uSunCol+.2),vFogWorld),1.); }',
  }));
  birds.frustumCulled = false; scene.add(birds);

  const col = (c, a, b, t) => c.setRGB(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));
  const light = new THREE.Vector3();
  return {
    sun, dome,
    setTime(h) {
      h = ((h % 24) + 24) % 24;
      let k = 0; while (DAY[k + 1][0] <= h) k++;
      const A = DAY[k], B = DAY[k + 1], t = (h - A[0]) / (B[0] - A[0]);
      col(G.uSunCol.value, A[1], B[1], t); const power = lerp(A[2], B[2], t);
      col(G.uZenith.value, A[3], B[3], t); col(G.uHorizon.value, A[4], B[4], t); col(G.uGlow.value, A[5], B[5], t);
      col(hemi.color, A[6], B[6], t); col(hemi.groundColor, A[7], B[7], t); hemi.intensity = lerp(A[8], B[8], t);
      G.uHaze.value = lerp(A[9], B[9], t); G.uNight.value = lerp(A[10], B[10], t);
      const day = h > 5.4 && h < 19.6, a = day ? (h - 5.4) / 14.2 * Math.PI : ((h + 24 - 19.6) % 24) / 9.8 * Math.PI;
      light.set(Math.cos(a), Math.max(Math.sin(a) * 0.95, 0.045), 0.42).normalize();
      G.uSun.value.copy(light);
      // fade out at the switch between sun and moon so shadows never jump
      const gap = Math.min(Math.abs(h - 5.4), Math.abs(h - 19.6));
      sun.color.copy(G.uSunCol.value); sun.intensity = power * Math.min(1, gap / 0.35);
      G.uSunCol.value.multiplyScalar(Math.min(1, 0.25 + gap));
      G.uSunCol.value.multiplyScalar(lerp(1, 0.55, G.uNight.value));
    },
    follow(p) {                                              // keep the shadow map centred on the player, snapped to whole texels
      const s = 104 / sun.shadow.mapSize.x * 4, x = Math.round(p.x / s) * s, y = Math.round(p.y / s) * s, z = Math.round(p.z / s) * s;
      sun.target.position.set(x, y, z); sun.position.set(x, y, z).addScaledVector(light, 130);
    },
  };
}
