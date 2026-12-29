// Kokpit camında yağmur: damlalar uçağa sabittir, hız arttıkça hava akımıyla geriye, yavaşken aşağı kayar. Tek gölgelendirici, doku yok.
// Ultra'da damla, arkadaki dünya görüntüsünü ters çevirip kırar; öteki kademelerde gök ve yer rengiyle boyanır.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, Vector2, Vector3 } from 'three';
import { plane } from './planes.js';
import { clamp, smooth } from './geo.js';
import { MOB } from './mob.js';
// Cam parçalarını ayırır. Düz parçada akış yönü düzleme izdüşürülür, kubbede uçağın ekseni çevresindeki açı kullanılır.
function build(nodes) {
  const P = [], A = [], B = [], I = [];
  for (const o of nodes) o?.traverse((m) => {
    if (!m.isMesh) return; const g = m.geometry, p = g.attributes.position, ix = g.index ? [...g.index.array] : [...Array(p.count).keys()], V = (i) => new Vector3().fromBufferAttribute(p, i), key = new Map(), id = []; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1000)).join(); if (!key.has(k)) key.set(k, key.size); id[i] = key.get(k); }
    const up = [...Array(key.size).keys()], f = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let t = 0; t < ix.length; t += 3) { up[f(id[ix[t]])] = f(id[ix[t + 1]]); up[f(id[ix[t + 1]])] = f(id[ix[t + 2]]); }
    const G = new Map(); for (let t = 0; t < ix.length; t += 3) { const r = f(id[ix[t]]); (G.get(r) || G.set(r, []).get(r)).push(ix[t], ix[t + 1], ix[t + 2]); }
    for (const T of G.values()) {
      const n = new Vector3(); let ar = 0, kx = 0; const lo = new Vector3(1e9, 1e9, 1e9), hi = lo.clone().negate(); for (let t = 0; t < T.length; t += 3) { const a = V(T[t]), c = V(T[t + 1]).sub(a).cross(V(T[t + 2]).sub(a)).multiplyScalar(.5), l = c.length(); ar += l; n.add(c); kx += l / Math.max(.45, Math.sqrt(Math.max(0, 1 - (c.x / (l || 1)) ** 2))); for (let q = 0; q < 3; q++) { lo.min(V(T[t + q])); hi.max(V(T[t + q])); } }
      const flat = n.length() / ar > .93; n.normalize(); const X = new Vector3(1, 0, 0), t = X.clone().addScaledVector(n, -n.x).normalize(), b = n.clone().cross(t), d = new Vector3(0, 0, -1).addScaledVector(n, n.z).normalize(), e = n.clone().cross(d); kx /= ar; const zc = lo.z - (hi.y - lo.y) * .12, R = (hi.y - lo.y) * .55, xc = (lo.x + hi.x) / 2, map = new Map(), sd = I.length % 7;
      for (const i of T) { let k = map.get(i); if (k === undefined) { k = P.length / 3; map.set(i, k); const v = V(i); P.push(v.x, v.y, v.z); if (flat) { A.push(v.dot(t), v.dot(b) + sd); B.push(v.dot(d), v.dot(e) + sd); } else { A.push(v.x * kx, Math.atan2(v.y, v.z - zc) * R); B.push(-v.z * 1.4, Math.atan2(v.y, xc - v.x + .35) * R); } } I.push(k); }
    }
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aS', new BufferAttribute(new Float32Array(A), 2)); g.setAttribute('aG', new BufferAttribute(new Float32Array(B), 2)); g.setIndex(I); return g;
}
const VS = `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec2 aS,aG; varying vec2 vS,vG; varying float vD; void main(){ vS=aS; vG=aG; vec4 p=modelViewMatrix*vec4(position,1.); vD=-p.z; gl_Position=projectionMatrix*p;
#include <logdepthbuf_vertex>
}`;
const FS = `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vS,vG; varying float vD; uniform float uW,uQ,uF,uD,uT; uniform vec3 uSky,uGnd; uniform vec2 uN; uniform sampler2D tB;
vec3 h3(vec2 p){ vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); a+=dot(a,a.yxz+33.33); return fract((a.xxy+a.yzz)*a.zyx); }
// Kayan damla: x yönünde akar, arkasında küçülen boncuklar bırakır. Dönen: xy damla içindeki yer (-1..1), z örtme, w ıslak iz
vec4 run(vec2 p,float L,float W,float r0,float off,float el,float am,float px){
 float ln=floor(p.y/W); vec3 a=h3(vec2(ln,W*977.)); float m=(3.+floor(a.x*4.))*.25, y=p.x-off*m+a.y*L*9., c=floor(y/L), f=y-c*L; vec3 h=h3(vec2(mod(c,64.),ln+17.*W*977.)); vec4 o=vec4(0.); if(h.x>am) return o;
 float r=r0*(.55+.75*h.y), cx=L*.74, cy=(ln+.5)*W+(h.z-.5)*(W-2.4*r)+sin(p.x*47.+h.y*40.)*W*.07; vec2 d=vec2(f-cx,p.y-cy); d.x*=d.x<0.?1./el:1.; float l=length(d)/r, e=max(px/r,.12); o=vec4(d/r,1.-smoothstep(1.-e,1.+e*.5,l),0.);
 float bk=cx-f; if(bk>0.){ float k=1.-bk/(L*.74); o.w=(1.-smoothstep(r*.35*k,r*.75*k+px,abs(d.y)))*k; float s=r0*2.3, i=floor(y/s), rr=r0*.42*k*(.4+h3(vec2(mod(i,97.),ln)).x); vec2 q=vec2(y-(i+.5)*s,d.y+(h3(vec2(mod(i,89.),ln+3.)).y-.5)*r0*.5); float b=length(q)/max(rr,1e-5), cb=(1.-smoothstep(.7,1.1,b))*step(px*.6,rr); if(cb>o.z) o.xyz=vec3(q/max(rr,1e-5),cb); }
 return o; }
// Duran küçük damlalar: belirir, büyür, söner
vec3 still(vec2 p,float W,float r0,float am,float px){ vec2 c=floor(p/W); vec3 h=h3(c+3.); float t=uT*.11+h.z, n=floor(t), u=fract(t); vec3 g=h3(c+vec2(mod(n,16.)*7.,31.)); if(g.z>am) return vec3(0.); float r=r0*(.35+.65*g.x)*smoothstep(0.,.25,u)*(1.-smoothstep(.8,1.,u)); vec2 d=p-(c+.5+(vec2(h.x,g.y)-.5)*.55)*W; float l=length(d)/max(r,1e-5); return vec3(d/max(r,1e-5),(1.-smoothstep(1.-max(px/r0,.15),1.05,l))*step(px*.4,r)); }
void main(){
#include <logdepthbuf_fragment>
 vec2 gx=dFdx(vS),gy=dFdy(vS),hx=dFdx(vG),hy=dFdy(vG); float px=max(length(gx),length(gy)), el=1.+3.4*uQ*uQ; vec3 D=vec3(0.); vec2 n=vec2(0.); float tr=0.; mat2 JS=mat2(gx.x,gy.x,gx.y,gy.y), JG=mat2(hx.x,hy.x,hx.y,hy.y); vec4 a; vec3 s;
 if(uQ>.02){ a=run(vS,.17,.021,.0042,uF,el,.72*uW*uQ,px); D=a.xyz; tr=a.w;
#ifndef LITE
  a=run(vS+.37,.11,.0125,.0024,uF,el,.8*uW*uQ,px); if(a.z>D.z) D=a.xyz; tr=max(tr,a.w*.7);
#endif
  if(D.z>0.) n=JS*D.xy; }
 if(uQ<.98){ a=run(vG,.21,.030,.0048,uD,1.25,.5*uW*(1.-uQ),px); if(a.z>D.z){ D=a.xyz; n=JG*D.xy; } tr=max(tr,a.w); }
 s=still(vS+vec2(.013,.007),.0125,.0034,.75*uW*(1.-.86*uQ),px); if(s.z>D.z){ D=s; n=JS*s.xy; }
#ifndef LITE
 s=still(vS.yx+.41,.0072,.0017,.7*uW*(1.-.7*uQ),px); if(s.z>D.z){ D=s; n=JS*s.yx; }
#endif
 if(max(D.z,tr)<.004) discard; float l=min(1.,length(D.xy)); vec2 q=length(n)>1e-9?normalize(n)*l:vec2(0.); float rim=1.-.55*l*l*l*l;
#ifdef REFR
 vec2 uv=gl_FragCoord.xy/uN; vec3 c=texture2D(tB,clamp(uv-q*vec2(.085*uN.y/uN.x,.13)*(.35+.65*l),.002,.998)).rgb*rim; vec3 f=texture2D(tB,clamp(uv+vec2(0.,.006),.002,.998)).rgb; float k=max(D.z,tr*.35); c=mix(f*1.03,c,D.z/max(k,1e-3)); c+=.35*D.z*smoothstep(.34,.0,length(q-vec2(-.35,.42)))*max(c.b,.05); c=clamp(c,0.,1.);
 gl_FragColor=vec4(mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)),k*.96);
#else
 vec3 c=mix(uSky*.86,uGnd*.8,smoothstep(-.75,.25,q.y))*rim+uSky*.4*smoothstep(.3,0.,length(q-vec2(-.35,.42))); float k=max(D.z*(.42+.3*l),tr*.07); c=mix(mix(uGnd,uSky,.45),c,D.z); gl_FragColor=vec4(c,k);
#include <tonemapping_fragment>
#include <colorspace_fragment>
#endif
}`;
export class GlassRain {
  constructor(ac) {
    const n = [].concat(ac.spec.glass).map((k) => 'e/' + k); if (ac.spec.id === 'c172') n.push('e/leftwindow', 'e/rightwindow'); if (ac.spec.id === 'c182') n.push('e/Window.L', 'e/Window.R');
    this.m = new ShaderMaterial({ name: 'yagmur', transparent: true, depthWrite: false, side: DoubleSide, vertexShader: VS, fragmentShader: FS, defines: MOB ? { LITE: '' } : {}, uniforms: { uW: { value: 0 }, uQ: { value: 0 }, uF: { value: 0 }, uD: { value: 0 }, uT: { value: 0 }, uSky: { value: new Color() }, uGnd: { value: new Color() }, uN: { value: new Vector2(1, 1) }, tB: { value: null } } });
    this.o = new Mesh(build(n.map((k) => ac.nodes.get(k))), this.m); this.o.frustumCulled = false; this.o.renderOrder = 19; this.o.visible = false; this.o.castShadow = this.o.receiveShadow = false; ac.model.add(this.o); this.wet = 0; this.q = 0;
  }
  // rain: 0 yok, 1 yağmur, 1.4 kuvvetli
  update(dt, S, rain, cockpit, w) {
    this.wet = rain ? Math.min(rain, this.wet + dt * .35) : Math.max(0, this.wet - dt * (.05 + S.kias * .0006)); this.o.visible = cockpit && this.wet > .01; if (this.wet <= 0) return;
    const v = S.kias + (plane.jet ? 0 : S.running ? 26 * clamp(((S.rpm || 0) - 900) / 1600, 0, 1) : 0), U = this.m.uniforms; this.q += (smooth(24, 66, v) - this.q) * Math.min(1, dt * 1.5); U.uQ.value = this.q; U.uW.value = Math.min(1.3, this.wet); U.uF.value = (U.uF.value + dt * (.06 + .0085 * Math.max(0, v - 25))) % 5120; U.uD.value = (U.uD.value + dt * .075) % 5120; U.uT.value = (U.uT.value + dt) % (16 / .11); if (!this.o.visible) return;
    const c = w.haze.uniforms.get('uCol').value, k = w.night ? .035 / w.exposure : 0; U.uSky.value.setRGB(c.r + k, c.g + k, c.b + k * 1.25); U.uGnd.value.setRGB(c.r * .46 + k * .5, c.g * .47 + k * .42, c.b * .42 + k * .32);
    const re = w.qName === 'ultra' && !MOB; if (re !== this.re) { this.re = re; if (re) this.m.defines.REFR = ''; else delete this.m.defines.REFR; this.m.needsUpdate = true; } if (re) { U.uN.value.copy(w.taau.nat); U.tB.value = w.taau.H[w.taau.k ^ 1].texture; }
  }
}
