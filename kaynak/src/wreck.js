// Kaza sahnesi: katı cisim, kopan parçalar, toz, duman, kıvılcım, su
import { Box3, BufferAttribute, BufferGeometry, Group, Matrix4, Points, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { plane } from './planes.js';
import { clamp } from './geo.js';
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), rnd = (a = 1) => (Math.random() * 2 - 1) * a;
// Gövde üzerindeki temas noktaları planes.js içinde (model ekseni, m): x arka, y sağ, z yukarı
export class Particles {
  constructor(n = 520) {
    this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ t: 1, T: 0 })); const g = this.g = new BufferGeometry();
    this.a = { position: new Float32Array(n * 3), c: new Float32Array(n * 4), s: new Float32Array(n) }; for (const [k, v] of Object.entries(this.a)) g.setAttribute(k, new BufferAttribute(v, v.length / n));
    this.m = new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 800 } }, vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 c; attribute float s; uniform float uH; varying vec4 v; void main(){ v=c; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=min(s*uH/max(gl_Position.w,.2),900.);
#include <logdepthbuf_vertex>
}`, fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec4 v; void main(){
#include <logdepthbuf_fragment>
 vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; float a=v.a*(1.-r)*(1.-r); gl_FragColor=vec4(v.rgb,a); }` });
    this.o = new Points(g, this.m); this.o.frustumCulled = false; this.o.visible = false; this.o.renderOrder = 35;
  }
  add(k, p, v, o = {}) { const q = this.p[this.i = (this.i + 1) % this.n], K = { dust: [1.8, .9, 5, [.42, .35, .26], .4, .2], grass: [1.2, .5, 2.6, [.24, .25, .13], .45, -1], smoke: [3.6, 1, 6, [.05, .05, .055], .5, 1.6], tyre: [1.1, .4, 2.6, [.6, .6, .62], .38, .5], spark: [.45, .07, .05, null, 1, -7], chip: [1.3, .09, .09, [.5, .5, .5], 1, -9.8], water: [1.5, .7, 3.4, [.75, .8, .84], .5, -7] }[k]; Object.assign(q, { k, t: 0, T: K[0] * (.7 + Math.random() * .6), s0: K[1], s1: K[2], c: K[3], a: K[4], g: K[5], x: p.clone(), v: v.clone() }, o); this.live = true; }
  burst(k, n, p, v, sp, up = 0) { for (let i = 0; i < n; i++) this.add(k, p.clone().add(V(rnd(.5), rnd(.2), rnd(.5))), V(v.x + rnd(sp), v.y + Math.random() * up + rnd(sp * .3), v.z + rnd(sp))); }
  clear() { for (const q of this.p) q.t = q.T = 1; this.o.visible = false; this.live = false; }
  update(dt, wind, lum, glow, uH, gy) {
    if (!this.live) return; this.m.uniforms.uH.value = uH; let any = false; const A = this.a;
    this.p.forEach((q, i) => { if (q.t >= q.T) { A.s[i] = 0; A.c[i * 4 + 3] = 0; return; } any = true; q.t += dt; const u = Math.min(1, q.t / q.T), light = q.k === 'spark' || q.k === 'chip' || q.k === 'water'; q.v.y += q.g * dt; if (!light) { const f = 1 - Math.exp(-dt * 1.6); q.v.x += (wind.x - q.v.x) * f; q.v.z += (wind.z - q.v.z) * f; q.v.y *= Math.exp(-dt * 1.2); } q.x.addScaledVector(q.v, dt); if (q.x.y < gy + .04) { q.x.y = gy + .04; if (light) { q.v.y *= -.3; q.v.x *= .7; q.v.z *= .7; } else q.v.y = 0; }
      A.position.set([q.x.x, q.x.y, q.x.z], i * 3); A.s[i] = q.s0 + (q.s1 - q.s0) * Math.sqrt(u); const c = q.c; if (c) A.c.set([c[0] * lum, c[1] * lum, c[2] * lum], i * 4); else A.c.set([glow, glow * (.55 - .35 * u), glow * .12 * (1 - u)], i * 4); A.c[i * 4 + 3] = q.a * Math.min(1, u * 9) * (1 - u); });
    for (const k of Object.keys(A)) this.g.attributes[k].needsUpdate = true; this.o.visible = any; this.live = any;
  }
}
export class Wreck {
  constructor(ac, scene) { this.ac = ac; this.scene = scene; this.group = new Group(); scene.add(this.group); this.fx = new Particles(); scene.add(this.fx.o); this.bits = []; this.hidden = []; }
  reset() { this.pts = null; for (const o of this.hidden) o.layers.enable(0); this.hidden = []; this.group.clear(); this.bits = []; this.off = this.ac.off = {}; this.body = null; this.fx.clear(); }
  // Parçayı uçaktan ayırır; asıl parça gizlenir, kopyası fizikle savrulur
  detach(part, v, kick = 3, gy = -1e9) {
    if (this.off?.[part]) return; (this.off ||= {})[part] = 1; this.ac.off = this.off; const g = new Group(), box = new Box3(); this.ac.group.updateMatrixWorld(true);
    for (const n of plane.parts[part]) { const o = this.ac.nodes.get('e/' + n); if (!o) continue; o.traverse((m) => { if (!m.isMesh) return; const c = m.clone(false); c.matrixAutoUpdate = false; c.matrix.copy(m.matrixWorld); c.layers.enable(0); g.add(c); box.expandByObject(m); m.layers.disable(0); this.hidden.push(m); }); }
    if (!g.children.length) return; const c = box.getCenter(V()), T = new Matrix4().makeTranslation(-c.x, -c.y, -c.z); g.children.forEach((m) => m.matrix.premultiply(T)); const size = box.getSize(V()); g.position.copy(c); this.group.add(g);
    this.bits.push({ g, v: v.clone().add(V(rnd(kick), Math.abs(rnd(kick * .8)), rnd(kick))), w: V(rnd(kick * 1.4), rnd(kick * 1.4), rnd(kick * 1.4)), r: clamp(Math.min(size.x, size.y, size.z) * .5, .06, .5), gy });
  }
  start(S, gy, o = {}) { this.body = { p: S.pos.clone(), q: S.q.clone(), v: V(S.ve, -S.vd, -S.vn).multiplyScalar(.3048), w: V(-S.p, S.qr, -S.r).applyQuaternion(S.q), gy, t: 0 }; if (o.stop) { this.body.v.multiplyScalar(-.12); this.body.v.y = 1; this.body.w.set(rnd(1.2), rnd(1), rnd(1.2)); } }
  update(dt, gy, hard) { // gövde
    const b = this.body, out = { hit: 0 }; if (!b) return out; b.t += dt; const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n, K = 4.6 * (plane.mk || (plane.k ? 14 : 1)), r = V(), vp = V(), J = V(), PTS = this.pts ||= plane.pts.map((p) => V(...p));
    for (let s = 0; s < n; s++) {
      b.v.y -= 9.81 * h; const drag = Math.exp(-h * .05); b.v.multiplyScalar(drag);
      let deep = 0; for (const P of PTS) { r.copy(P).applyQuaternion(b.q); const y = b.p.y + r.y - gy; if (y > 0) continue; deep = Math.max(deep, -y); vp.copy(b.w).cross(r).add(b.v); const vn = vp.y; if (vn < 0) { const rn = V(r.z, 0, -r.x), jn = -(1 + (vn < -2 ? .12 : 0)) * vn / (1 + rn.lengthSq() / K); out.hit = Math.max(out.hit, -vn); J.set(-vp.x, 0, -vp.z); const vt = J.length(); if (vt > 1e-4) J.multiplyScalar(Math.min(hard ? .55 : .85, vt / (3 * jn + 1e-6)) * jn / vt); J.y = jn; b.v.add(J); b.w.addScaledVector(r.clone().cross(J), 1 / K); } }
      if (deep) { b.p.y += Math.min(deep, .4) * .35; b.v.x *= Math.exp(-h * .9); b.v.z *= Math.exp(-h * .9); b.w.multiplyScalar(Math.exp(-h * 1.8)); out.ground = true; }
      const wl = b.w.length(); if (wl > 7) b.w.multiplyScalar(7 / wl); if (wl > 1e-5) b.q.premultiply(new Quaternion().setFromAxisAngle(b.w.clone().normalize(), Math.min(wl, 7) * h)).normalize(); b.p.addScaledVector(b.v, h);
    } return out;
  }
  bitsUpdate(dt, gy) { for (const b of this.bits) { const y = b.gy > -1e8 ? b.gy : gy; b.v.y -= 9.81 * dt; b.g.position.addScaledVector(b.v, dt); const w = b.w.length(); if (w > .01) b.g.quaternion.premultiply(new Quaternion().setFromAxisAngle(b.w.clone().normalize(), w * dt)); if (b.g.position.y < y + b.r) { b.g.position.y = y + b.r; if (b.v.y < 0) b.v.y *= -.32; if (Math.abs(b.v.y) < .5) b.v.y = 0; const f = Math.exp(-dt * 2.2); b.v.x *= f; b.v.z *= f; b.w.multiplyScalar(Math.exp(-dt * 2.6)); } } }
}
