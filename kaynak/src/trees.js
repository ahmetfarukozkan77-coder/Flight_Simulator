// Yakındaki 3B ağaçlar. Yerleri kamu malı hava fotoğrafından (ABD: USGS, dışarısı: Sentinel-2), zemini açık yükseklik verisinden gelir.
import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, LinearMipmapLinearFilter, Mesh, ShaderMaterial, Vector3 } from 'three';
import { GND, runwayMsl, strips } from './airport.js';
import { LAT0, clamp, lerp, smooth, worldToLL, yOfMsl } from './geo.js';
import { inWater } from './water.js';
import { elevData, groundBitmap, llToPx, tileUS } from './terrain.js';
const CS = 128; const rnd = (a, b, c = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647 - 5); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// --- ağaç örtüsü: koyu, yeşil ve pürüzlü pikseller. Çim düz ve açık renkli olduğu için elenir.
const masks = new Map();
function mask(z, x, y) {
  const k = `${z}/${x}/${y}`; let p = masks.get(k); if (p) return p; const us = tileUS(z, x, y);
  p = groundBitmap(z, x, y).then((b) => {
    const N = 256, c = new OffscreenCanvas(N, N), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0, N, N); b.close?.(); const D = g.getImageData(0, 0, N, N).data, n = N * N, L = new Float32Array(n), d = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = .3 * D[i * 4] + .59 * D[i * 4 + 1] + .11 * D[i * 4 + 2]; const at = (i, j) => clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let r = 0, G = 0, B = 0, m = 0, q = 0; for (let a = -1; a <= 1; a++) for (let e = -1; e <= 1; e++) { const t = at(i + e, j + a) * 4; r += D[t]; G += D[t + 1]; B += D[t + 2]; } r /= 9; G /= 9; B /= 9; const l = .3 * r + .59 * G + .11 * B; let v = 0; if (us) { for (let a = -2; a <= 2; a += 2) for (let e = -2; e <= 2; e += 2) { const w = L[at(i + e, j + a)]; m += w; q += w * w; } v = Math.sqrt(Math.max(0, q / 9 - m * m / 81)); }
      const gr = smooth(2, 12, G - Math.max(r, B + 6)); d[j * N + i] = us ? gr * (1 - smooth(92, 118, l - Math.min(v, 14))) * smooth(3, 7, v) : gr * (1 - smooth(44, 62, l)); }
    const o = new Uint8Array(n), C = new Uint8Array(n * 3); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0; for (let a = -1; a <= 1; a++) for (let e = -1; e <= 1; e++) s += d[at(i + e, j + a)]; const q = j * N + i; o[q] = 255 * smooth(.14, .5, s / 9); } for (let i = 0; i < n; i++) { C[i * 3] = D[i * 4]; C[i * 3 + 1] = D[i * 4 + 1]; C[i * 3 + 2] = D[i * 4 + 2]; } return { o, C };
  }); masks.set(k, p); p.catch(() => masks.delete(k)); if (masks.size > 60) masks.delete(masks.keys().next().value); return p;
}
// --- geometri: birim ağaç (yükseklik 1, taç yarıçapı 1)
function leafTex(aniso) {
  const S = 256, c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = 'rgba(70,78,50,.004)'; g.fillRect(0, 0, 512, 256);
  for (let k = 0; k < 2; k++) for (let i = 0; i < (k ? 760 : 780); i++) { const a = R() * 6.283, q = Math.pow(R(), .74) * (106 + 14 * Math.sin(a * 5 + k) + 8 * Math.sin(a * 11)), x = k * S + 128 + Math.cos(a) * q, y = 128 + Math.sin(a) * q * (k ? .62 : 1), d = i / (k ? 760 : 780), v = lerp(.42, 1, d) * (.66 + R() * .56); g.save(); g.translate(x, y); g.rotate(R() * 6.283); g.fillStyle = `rgb(${v * 172 | 0},${v * 182 | 0},${v * 150 | 0})`; g.beginPath(); k ? g.ellipse(0, 0, 11, 2, 0, 0, 7) : g.ellipse(0, 0, 5.4 + R() * 3, 3 + R() * 1.6, 0, 0, 7); g.fill(); g.restore(); }
  const t = new CanvasTexture(c); t.minFilter = LinearMipmapLinearFilter; t.anisotropy = aniso; return t;
}
function geos() {
  let s = 11; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; const B = () => ({ P: [], U: [], A: [], I: [] });
  const quad = (o, c, n, sz, ao, u0, asp = 1) => { const r = new Vector3(R() - .5, R() - .5, R() - .5).cross(n).normalize(), v = new Vector3().crossVectors(n, r), i = o.P.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { o.P.push(c.x + (r.x * a + v.x * b) * sz, c.y + (r.y * a + v.y * b) * sz * asp, c.z + (r.z * a + v.z * b) * sz); o.U.push(u0 + (a + 1) * .25, (b + 1) / 2); o.A.push(ao(c.y + v.y * b * sz * asp)); } o.I.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  const trunk = (o, r, h) => { const i = o.P.length / 3; for (const y of [0, h]) for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283; o.P.push(Math.cos(a) * r, y, Math.sin(a) * r); o.U.push(-1, 0); o.A.push(.5 + y * .3); } for (let k = 0; k < 5; k++) { const a = i + k, b = i + (k + 1) % 5; o.I.push(a, a + 5, b, b, a + 5, b + 5); } };
  const fin = (o) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(o.P), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(o.U), 2)); g.setAttribute('ao', new BufferAttribute(new Float32Array(o.A), 1)); g.setIndex(o.I); return g; };
  const sy = .36, n = new Vector3(), c = new Vector3();
  // Taç, küre yüzeyine yatan yaprak kümelerinden oluşur; uzakta küme sayısı azalır, boyu büyür
  const crown = (N, sz, rs) => { const near = B(); if (N > 12) trunk(near, .07, .5);
  for (let i = 0; i < N; i++) { const y = 1 - (i + .5) / N * 1.75, a = i * 2.39996, q = Math.sqrt(Math.max(0, 1 - y * y)), rr = rs * (.92 + R() * .2); n.set(Math.cos(a) * q, y, Math.sin(a) * q); c.set(n.x * rr, .6 + n.y * sy * rr, n.z * rr); n.x += (R() - .5) * .5; n.y += (R() - .5) * .5 + .3; n.z += (R() - .5) * .5; quad(near, c, n.normalize().clone(), sz, (v) => clamp(.6 + (v - .3) * .8, .56, 1.12), 0, .66); } return fin(near); };
  const pine = (N, k) => { const con = B(); if (N > 12) trunk(con, .05, .3); for (let i = 0; i < N; i++) { const t = i / N, y = .14 + t * .84, a = i * 2.39996, r = (1 - t) * .62 + .03; c.set(Math.cos(a) * r, y, Math.sin(a) * r); n.set(Math.cos(a) * .55, .8, Math.sin(a) * .55).normalize(); quad(con, c, n.clone(), (.5 * (1 - t) + .13) * k, (v) => clamp(.5 + t * .5, .4, 1), .5, .4); } return fin(con); };
  return [[crown(54, .40, .78), crown(16, .56, .66), crown(8, .74, .5)], [pine(27, 1), pine(15, 1.25), pine(8, 1.6)]];
}
export const TREEQ = { low: [650, 11], medium: [1050, 10], high: [1550, 9.4], ultra: [2200, 9] };
export class Trees {
  constructor(aniso) {
    this.group = new Group(); this.cells = new Map(); this.on = true; this.count = 0; this.off = 0; this.offN = 0; this.G = geos(); this.setQ('medium');
    this.mat = new ShaderMaterial({ side: DoubleSide, uniforms: { tL: { value: leafTex(aniso) }, uC: { value: new Vector3() }, uRad: { value: 1000 }, uSn: { value: new Vector3(0, 1, 0) } },
      vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute float ao; attribute vec4 iP; attribute vec2 iS; attribute vec3 iC; varying vec3 vC,vO; varying vec2 vU; varying float vA,vL; uniform vec3 uC,uSn; uniform float uRad;
void main(){ vec3 b=(modelMatrix*vec4(iP.xyz,1.)).xyz; float d=distance(b.xz,uC.xz); float g=1.-smoothstep(uRad*.8,uRad,d); float a=iP.w*6.283,s=sin(a),c=cos(a); vec3 q=vec3(position.x*c-position.z*s,position.y,position.x*s+position.z*c); vec3 nr=normalize(vec3(q.x,(q.y-.5)*1.7,q.z)+vec3(0.,.12,0.)); vL=(dot(nr,uSn)+.4)/1.4; q*=vec3(iS.x,iS.y,iS.x)*g; vO=q+iP.xyz; vU=uv; vA=ao; vC=iC; gl_Position=projectionMatrix*viewMatrix*vec4(b+q,1.);
#include <logdepthbuf_vertex>
}`,
      fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D tL; varying vec3 vC,vO; varying vec2 vU; varying float vA,vL;
float h3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){
 vec3 c; if(vU.x>=0.){ vec4 t=texture2D(tL,vU); if(t.a<.42) discard; vec3 fw=fwidth(vO); float n=mix(.5,n3(vO*.9),clamp(1.35-max(fw.x,max(fw.y,fw.z))*1.5,0.,1.)); c=vC*vA*(t.rgb/max(t.a,.5))*(1.42+.85*n); } else c=vec3(.052,.040,.028)*vA;
 gl_FragColor=vec4(c,.25+.25*(clamp(vL,-1.,1.)+1.)); // saydamlık kanalı: tacın güneşe dönüklüğü. Işık bununla hesaplanır, yapraktan yaprağa zıplamaz
#include <logdepthbuf_fragment>
}` });
  }
  setQ(q) { const [r, s] = TREEQ[q] || TREEQ.medium; if (this.sp && this.sp !== s) this.clear(); this.R = r; this.sp = s; }
  clear() { for (const c of this.cells.values()) this.drop(c); this.cells.clear(); }
  drop(c) { c.dead = true; for (const m of c.m || []) { this.group.remove(m); m.userData.g.forEach((g) => g?.dispose()); this.count -= m.userData.n; } c.m = null; }
  // probe(x,z): 3B karodaki yüzeyin rakımı. Yalnızca zemini karoyla hizalamak için, hücre başına birkaç nokta.
  update(cam, msl, gnd, probe, sun) {
    if (sun) this.mat.uniforms.uSn.value.copy(sun); this.gs = this.gs == null || Math.abs(this.gs - gnd) > 150 ? gnd : lerp(this.gs, gnd, .03); gnd = this.gs; // zemin ölçümü sıçrayınca uzaktaki ağaçlar büyüyüp küçülmesin
    const agl = msl - gnd, R = this.on ? this.R * (1 - smooth(520, 860, agl)) : 0; this.group.visible = R > 60; this.mat.uniforms.uRad.value = Math.max(1, R); this.mat.uniforms.uC.value.copy(cam); if (R <= 60) { if (this.cells.size && agl > 1500) this.clear(); return; }
    const now = this.f = (this.f || 0) + 1, cx = Math.floor(cam.x / CS), cz = Math.floor(cam.z / CS), n = Math.ceil(R / CS); let best = null, bd = 1e9;
    if (now % 6 === 1) { for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const d = Math.hypot((cx + i + .5) * CS - cam.x, (cz + j + .5) * CS - cam.z); if (d > R + CS * .7) continue; const k = (cx + i) + ',' + (cz + j), c = this.cells.get(k); if (!c) { if (d < bd) { bd = d; best = [cx + i, cz + j, k]; } } } this.want = best; }
    if (this.want && (this.busy || 0) < 3) { const [i, j, k] = this.want; this.want = null; if (!this.cells.has(k)) { const c = { i, j }; this.cells.set(k, c); this.busy = (this.busy || 0) + 1; this.make(c, probe).catch(() => { this.cells.delete(k); }).finally(() => { this.busy--; }); } for (let i = -n; i <= n && !this.want; i++) for (let j = -n; j <= n; j++) { const k = (cx + i) + ',' + (cz + j); if (!this.cells.has(k) && Math.hypot((cx + i + .5) * CS - cam.x, (cz + j + .5) * CS - cam.z) < R) { this.want = [cx + i, cz + j, k]; break; } } }
    for (const [k, c] of this.cells) { const d = Math.hypot((c.i + .5) * CS - cam.x, (c.j + .5) * CS - cam.z); if (d > this.R + CS * 3) { this.drop(c); this.cells.delete(k); continue; } if (!c.m) continue; const e = Math.hypot(d, Math.max(0, agl - 15)), p = c.l ?? 2, l = c.l = e < (p < 1 ? 185 : 165) ? 0 : e < (p < 2 ? 550 : 505) ? 1 : 2; for (const m of c.m) { m.visible = d < R + CS * .75; if (m.userData.l !== l) { m.userData.l = l; m.geometry = this.geo(m, l); } } }
  }
  geo(m, l) { const u = m.userData; if (u.g[l]) return u.g[l]; const b = this.G[u.s][l], g = new InstancedBufferGeometry(); for (const k of ['position', 'uv', 'ao']) g.setAttribute(k, b.attributes[k]); g.setIndex(b.index); g.setAttribute('iP', u.a[0]); g.setAttribute('iS', u.a[1]); g.setAttribute('iC', u.a[2]); g.instanceCount = u.n; g.boundingSphere = u.bs; return u.g[l] = g; }
  async make(c, probe) {
    const x0 = c.i * CS, z0 = c.j * CS, ll = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => worldToLL({ x: x0 + a * CS, y: 0, z: z0 + b * CS })), us = tileUS(15, ...llToPx(ll[0].lat, ll[0].lon, 15).map((v) => v >> 8)), Z = us ? 15 : 14, P = ll.map((l) => llToPx(l.lat, l.lon, Z)), E = ll.map((l) => llToPx(l.lat, l.lon, 13)), bi = (A, k, u, v) => lerp(lerp(A[0][k], A[1][k], u), lerp(A[2][k], A[3][k], u), v);
    const M = new Map(), H = new Map(), J = [], add = (Q, z, S, f) => { const X = Q.map((p) => p[0]), Y = Q.map((p) => p[1]); for (let x = Math.floor((Math.min(...X) - 1) / 256); x <= Math.floor((Math.max(...X) + 1) / 256); x++) for (let y = Math.floor((Math.min(...Y) - 1) / 256); y <= Math.floor((Math.max(...Y) + 1) / 256); y++) J.push(f(z, x, y).then((d) => S.set(x + '/' + y, d))); }; add(P, Z, M, mask); add(E, 13, H, elevData); await Promise.all(J); if (c.dead) return;
    const el = (u, v) => { const fx = bi(E, 0, u, v) - .5, fy = bi(E, 1, u, v) - .5, X = Math.floor(fx), Y = Math.floor(fy), a = fx - X, b = fy - Y, h = (i, j) => H.get((i >> 8) + '/' + (j >> 8))?.[(j & 255) * 256 + (i & 255)] ?? GND; return lerp(lerp(h(X, Y), h(X + 1, Y), a), lerp(h(X, Y + 1), h(X + 1, Y + 1), a), b); };
    // ABD dışında göl yüzeyi yükseklik verisinde tam düzdür: 3x3 pikselin hepsi aynıysa orası su
    const flat = (u, v) => { if (us) return false; const X = Math.floor(bi(E, 0, u, v)), Y = Math.floor(bi(E, 1, u, v)), h = (i, j) => H.get((i >> 8) + '/' + (j >> 8))?.[(j & 255) * 256 + (i & 255)], a = h(X, Y); if (a === undefined) return false; let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const b = h(X + i, Y + j); if (b === undefined || Math.abs(b - a) <= .02) s++; } return s >= 7; };
    const mk = (u, v) => { const X = Math.floor(bi(P, 0, u, v)), Y = Math.floor(bi(P, 1, u, v)), t = M.get((X >> 8) + '/' + (Y >> 8)); return t ? [t.o[(Y & 255) * 256 + (X & 255)], t.C, (Y & 255) * 256 + (X & 255)] : [0]; };
    const near = strips.filter((s) => Math.hypot((s.A.x + s.B.x) / 2 - x0, (s.A.z + s.B.z) / 2 - z0) < s.len / 2 + 1600), n = Math.round(CS / this.sp), L = [[], []], alt = el(.5, .5), cold = smooth(40, 60, Math.abs(LAT0)) * .6 + smooth(900, 2200, alt) * .7 + .1, high = smooth(1500, 2700, alt) * .6, line = clamp(3500 - (Math.abs(LAT0) - 39) * 118, 200, 3900); // yükseldikçe iğne yapraklılar artar; orman sınırının (enleme göre) üstünde ağaç yoktur
    // zemin farkı: ağaçsız birkaç noktada karoyla yükseklik verisini karşılaştır
    let off = this.off; if (probe) { const D = []; for (let q = 0; q < 24 && D.length < 3; q++) { const u = rnd(c.i, c.j, q + 900), v = rnd(c.j, c.i, q + 950); if (mk(u, v)[0] > 12) continue; const h = probe(x0 + u * CS, z0 + v * CS); if (h !== null) { const e = h - el(u, v); if (Math.abs(e) < 30) D.push(e); } } if (D.length) { D.sort((a, b) => a - b); off = D[D.length >> 1]; if (D.length < 3) off = Math.min(...D); this.off = lerp(this.off, off, this.offN++ ? .15 : 1); } }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const gi = c.i * n + i, gj = c.j * n + j, u = (i + .1 + .8 * rnd(gi, gj, 1)) / n, v = (j + .1 + .8 * rnd(gi, gj, 2)) / n, [d, C, q] = mk(u, v); if (!d || rnd(gi, gj, 3) * 255 > d) continue; const x = x0 + u * CS, z = z0 + v * CS; if (runwayMsl(x, z) !== null) continue;
      const g = el(u, v); if (inWater(x, z, g) || flat(u, v)) continue; const top = smooth(line - 350, line + 60, g); if (top && rnd(gi, gj, 11) < top) continue; const cn = rnd(gi, gj, 4) < high + cold * .55 + (rnd(gi >> 3, gj >> 3, 5) < cold * .5 ? .3 : 0) ? 1 : 0, a = rnd(gi, gj, 6); let h = (cn ? 13 + a * 11 : 10 + a * 8.5) * (1 - .55 * top), r = cn ? h * .19 : h * (.36 + rnd(gi, gj, 7) * .12); r = Math.min(r, this.sp * .78);
      let ok = true; for (const s of near) { const dx = x - s.A.x, dz = z - s.A.z, al = dx * s.dir.x + dz * s.dir.z, sd = Math.abs(dx * s.right.x + dz * s.right.z), o = al < 0 ? -al : al > s.len ? al - s.len : 0; if (sd < s.W / 2 + 60 + o * .12 && o < 1500) { const mx = Math.max(0, o - 150) * .04; if (mx < 4) { ok = false; break; } if (h > mx) { r *= mx / h; h = mx; } } } if (!ok) continue; // yaklaşma hattı açık kalsın
      const t = [C[q * 3] / 255, C[q * 3 + 1] / 255, C[q * 3 + 2] / 255].map((w) => w * w), y = yOfMsl(x, z, g + off) - .3, vr = .8 + rnd(gi, gj, 8) * .5, w = rnd(gi, gj, 9), base = cn ? [.030, .052, .031] : [.050 + w * .022, .080 + w * .012, .037]; L[cn].push(x - x0, y, z - z0, rnd(gi, gj, 10), r, h, ...base.map((b, k) => lerp(b, us ? clamp(t[k] * (k === 2 ? .62 : .95), 0, .22) : b, .4) * vr));
    }
    c.m = []; for (const s of [0, 1]) { const A = L[s], N = A.length / 9; if (!N) continue; const p = new Float32Array(N * 4), S = new Float32Array(N * 2), C = new Float32Array(N * 3); let lo = 1e9, hi = -1e9; for (let i = 0; i < N; i++) { p.set(A.slice(i * 9, i * 9 + 4), i * 4); S.set(A.slice(i * 9 + 4, i * 9 + 6), i * 2); C.set(A.slice(i * 9 + 6, i * 9 + 9), i * 3); lo = Math.min(lo, A[i * 9 + 1]); hi = Math.max(hi, A[i * 9 + 1] + 26); } for (let i = 0; i < N; i++) p[i * 4 + 1] -= lo;
      const m = new Mesh(undefined, this.mat); m.position.set(x0, lo, z0); m.updateMatrix(); m.matrixAutoUpdate = false; m.userData = { s, n: N, l: 2, g: [], a: [new InstancedBufferAttribute(p, 4), new InstancedBufferAttribute(S, 2), new InstancedBufferAttribute(C, 3)] }; const bs = (this._bs ||= new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 1]), 3))); bs.computeBoundingSphere(); const B = bs.boundingSphere.clone(); B.center.set(CS / 2, (hi - lo) / 2, CS / 2); B.radius = Math.hypot(CS / 2 + 8, (hi - lo) / 2, CS / 2 + 8); m.userData.bs = B; m.geometry = this.geo(m, 2); this.count += N; this.group.add(m); c.m.push(m); }
  }
}
