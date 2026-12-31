// Rota: pistten çıkış, dönüşler (Dubins yayları), seyir, 3° final ve havadaki mavi kareler
import { plane } from './planes.js';
import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { FT, D2R, GEOID, LAT0, LON0, R2D, clamp, lerp, llToWorld, setOrigin, smooth, wrap180, wrap360, worldToLL, yOfMsl, mslOf } from './geo.js';
import { bear, farRunways, getRunway, runways } from './airport.js';
import { distLL } from './region.js';
import { elevPoint } from './terrain.js';
let R = 950, FAF = 5600, OUT = 2700; const LIFT = 450, AIM = 300, TP = Math.PI * 2, m2 = (a) => ((a % TP) + TP) % TP;
// Rüzgâra ve pist boyuna göre en uygun pist başı
export function bestRunway(ap, w, toward) {
  const L = runways.filter((r) => r.ap === ap), mx = Math.max(...L.map((r) => r.len)); let b = L[0], bs = -1e9;
  for (const r of L) { const s = r.len / mx * 9 + (w.wind || 0) * Math.cos((w.windDir - r.hdg) * D2R) + (toward == null ? 0 : 2.5 * Math.cos((toward - r.hdg) * D2R)); if (s > bs) { bs = s; b = r; } } return b;
}
export const pickRunway = (sel, w, toward) => sel ? (sel.includes(' ') ? getRunway(sel) : bestRunway(sel, w, toward)) : null;
// (e,n,açı) uçları arasında en kısa Dubins yolu; açı matematik yönünde
function dubins(a, b) {
  const dx = (b.e - a.e) / R, dy = (b.n - a.n) / R, D = Math.hypot(dx, dy), th = Math.atan2(dy, dx), A = m2(a.t - th), B = m2(b.t - th), sa = Math.sin(A), sb = Math.sin(B), ca = Math.cos(A), cb = Math.cos(B), c = Math.cos(A - B); let best = null;
  const put = (t, p, q, m) => { const L = t + p + q; if (isFinite(L) && (!best || L < best.L - 1e-6)) best = { L, s: [[m[0], t], [m[1], p], [m[2], q]] }; }; let k, t;
  k = 2 + D * D - 2 * c + 2 * D * (sa - sb); if (k >= 0) { t = Math.atan2(cb - ca, D + sa - sb); put(m2(-A + t), Math.sqrt(k), m2(B - t), 'LSL'); }
  k = 2 + D * D - 2 * c + 2 * D * (sb - sa); if (k >= 0) { t = Math.atan2(ca - cb, D - sa + sb); put(m2(A - t), Math.sqrt(k), m2(-B + t), 'RSR'); }
  k = -2 + D * D + 2 * c + 2 * D * (sa + sb); if (k >= 0) { const p = Math.sqrt(k); t = Math.atan2(-ca - cb, D + sa + sb) - Math.atan2(-2, p); put(m2(-A + t), p, m2(-m2(B) + t), 'LSR'); }
  k = D * D - 2 + 2 * c - 2 * D * (sa + sb); if (k >= 0) { const p = Math.sqrt(k); t = Math.atan2(ca + cb, D - sa - sb) - Math.atan2(2, p); put(m2(A - t), p, m2(B - t), 'RSL'); }
  const out = []; let { e, n, t: h } = a; for (const [m, l] of best.s) { const len = l * R, N = Math.max(1, Math.ceil(len / 40)), ds = len / N; for (let i = 0; i < N; i++) { const dh = m === 'L' ? ds / R : m === 'R' ? -ds / R : 0; e += Math.cos(h + dh / 2) * ds; n += Math.sin(h + dh / 2) * ds; h += dh; out.push({ e, n, turn: m !== 'S' }); } } return out;
}
// from: { rw } veya { x, z, hdg, msl(m) }; to: pist başı
export function buildRoute(from, to, cruiseFt) {
  const J = plane.rt || { r: 950, faf: 5600, out: 2700, up: 3.7, gate: 1, first: 750 }, KG = J.gate; R = J.r; FAF = J.faf; OUT = J.out;
  const P = [], line = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), N = Math.max(1, Math.round(L / 40)); for (let i = 1; i <= N; i++) P.push({ x: lerp(x0, x1, i / N), z: lerp(z0, z1, i / N) }); };
  let a, a0; if (from.rw) { const r = from.rw, q = (s) => [r.thr.x + r.dir.x * s, r.thr.z + r.dir.z * s], s0 = Math.min(LIFT, r.len * .6), [x0, z0] = q(s0), [x1, z1] = q(s0 + OUT); P.push({ x: x0, z: z0 }); line(x0, z0, x1, z1); a = { e: x1, n: -z1, t: Math.atan2(-r.dir.z, r.dir.x) }; a0 = r.elevFt * FT; } else { a0 = from.msl; const h = (90 - from.hdg) * D2R, x1 = from.x + Math.cos(h) * 900, z1 = from.z - Math.sin(h) * 900; P.push({ x: from.x, z: from.z }); line(from.x, from.z, x1, z1); a = { e: x1, n: -z1, t: h }; }
  const f = (s) => [to.thr.x + to.dir.x * s, to.thr.z + to.dir.z * s], [fx, fz] = f(-FAF); for (const p of dubins(a, { e: fx, n: -fz, t: Math.atan2(-to.dir.z, to.dir.x) })) P.push({ x: p.e, z: -p.n, turn: p.turn }); const iF = P.length; line(fx, fz, ...f(0));
  let s = 0; P.forEach((p, i) => { if (i) s += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z); p.s = s; }); const len = s, cr = cruiseFt * FT, e1 = to.elevFt * FT, up = Math.tan(J.up * D2R), dn = Math.tan(3 * D2R);
  for (const p of P) { let y = cr >= a0 ? Math.min(cr, a0 + p.s * up) : Math.max(cr, a0 - p.s * dn); const l = e1 + (len - p.s + AIM) * dn; if (l < y) y = Math.min(y, Math.max(l, a0 - p.s * .105)); p.m = y; }
  const M = P.map((p) => p.m); P.forEach((p, i) => { if (len - p.s < 1400) return; let t = 0, n = 0; for (let k = Math.max(0, i - 7); k <= Math.min(P.length - 1, i + 7); k++) { t += M[k]; n++; } p.m = t / n; });
  // kareler
  const G = []; let next = from.rw ? J.first : 1000 * KG; for (let i = 1; i < P.length - 1; i++) { const p = P[i], left = len - p.s; if (left < 420) break; if (p.s < (from.rw ? J.first : 1000 * KG)) continue; const q = P[i + 1], b = P[i - 1], d = new Vector3(q.x - b.x, 0, q.z - b.z).normalize(), l0 = G[G.length - 1]; if (p.s < next && !(l0 && d.dot(l0.d) < .9 && p.s - l0.s > 300)) continue; const k = Math.min(smooth(300, 5200, left), from.rw ? .25 + .75 * smooth(700, 3200, p.s) : 1); G.push({ p: new Vector3(p.x, yOfMsl(p.x, p.z, p.m), p.z), d, r: new Vector3(-d.z, 0, d.x), w: lerp(30, 68, k) * (KG > 1 ? 1 + (KG - 1) * k : 1), h: lerp(20, 46, k) * (KG > 1 ? 1 + (KG - 1) * k : 1), s: p.s, m: p.m, final: i >= iF }); next = p.s + (left < FAF ? 520 : p.turn ? 480 : 850) * KG; }
  return { from, to, pts: P, gates: G, len, cruise: cruiseFt };
}
// Büyük çember üzerinde a'dan b'ye f oranındaki nokta
export function gcPoint(a, b, f) { const v = (l) => { const p = l.lat * D2R, q = l.lon * D2R; return new Vector3(Math.cos(p) * Math.cos(q), Math.cos(p) * Math.sin(q), Math.sin(p)); }, A = v(a), B = v(b), w = Math.acos(clamp(A.dot(B), -1, 1)); if (w < 1e-9) return { lat: a.lat, lon: a.lon }; const s = Math.sin(w), p = A.multiplyScalar(Math.sin((1 - f) * w) / s).addScaledVector(B, Math.sin(f * w) / s); return { lat: Math.atan2(p.z, Math.hypot(p.x, p.y)) * R2D, lon: Math.atan2(p.y, p.x) * R2D }; }
export const LONG = 200000;              // bundan uzun rota büyük çember üzerinden kurulur (m)
// Uzun rota: pistten çıkış, büyük çember, varış pistine dönüş. Noktalar enlem-boylam olarak saklanır, orijin taşındıkça yeniden yerleşir.
export function buildLong(from, toId, cruiseFt) {
  const J = plane.rt || { r: 950, faf: 5600, out: 2700, up: 3.7, gate: 1, first: 750 }, KG = J.gate, L0 = [LAT0, LON0, GEOID], ap = toId.split(' ')[0]; R = J.r; FAF = J.faf; OUT = J.out; const P = [], add = (x, z, turn, k) => { const l = worldToLL({ x, y: 0, z }); P.push({ lat: l.lat, lon: l.lon, turn, k }); };
  const line = (x0, z0, x1, z1, k) => { const L = Math.hypot(x1 - x0, z1 - z0), N = Math.max(1, Math.round(L / 200)); for (let i = 1; i <= N; i++) add(lerp(x0, x1, i / N), lerp(z0, z1, i / N), false, k); }, dub = (a, b, k) => dubins(a, b).forEach((p, i, A) => { if (i % 5 === 4 || i === A.length - 1) add(p.e, -p.n, p.turn, k); });
  let F = farRunways(ap), S0, a, a0; if (from.rw) { const r = from.rw; S0 = { lat: r.lat, lon: r.lon }; a0 = r.elevFt * FT; } else { S0 = worldToLL({ x: from.x, y: 0, z: from.z }); a0 = from.msl; }
  const T0 = { lat: F[0].lat, lon: F[0].lon }, D = distLL(S0.lat, S0.lon, T0.lat, T0.lon), inb = wrap360(bear(T0.lat, T0.lon, S0.lat, S0.lon) + 180), mx = Math.max(...F.map((r) => r.len)); let to = F.find((r) => r.id === toId); if (!to) { let bs = -1e9; for (const r of F) { const s = r.len / mx * 14 + 2.5 * Math.cos((inb - r.hdg) * D2R); if (s > bs) { bs = s; to = r; } } }
  const X = Math.min(45000, D * .2), at = (d) => gcPoint(S0, T0, d / D), pose = (d) => { const p = at(d), q = at(d + 500), h = (90 - bear(p.lat, p.lon, q.lat, q.lon)) * D2R, w = llToWorld(p.lat, p.lon, 0); return { e: w.x, n: -w.z, t: h }; };
  // Kalkış bölümü (yüklü bölgenin ekseninde)
  if (from.rw) { const r = from.rw, q = (s) => [r.thr.x + r.dir.x * s, r.thr.z + r.dir.z * s], s0 = Math.min(LIFT, r.len * .6), [x0, z0] = q(s0), [x1, z1] = q(s0 + OUT); add(x0, z0, false, 'd'); line(x0, z0, x1, z1, 'd'); a = { e: x1, n: -z1, t: Math.atan2(-r.dir.z, r.dir.x) }; } else { const h = (90 - from.hdg) * D2R, x1 = from.x + Math.cos(h) * 900, z1 = from.z - Math.sin(h) * 900; add(from.x, from.z, false, 'd'); line(from.x, from.z, x1, z1, 'd'); a = { e: x1, n: -z1, t: h }; }
  dub(a, pose(X), 'd'); const M = D - X * 2, n = Math.max(1, Math.round(M / 2000)); for (let i = 1; i <= n; i++) { const p = at(X + M * i / n); P.push({ lat: p.lat, lon: p.lon, turn: false, k: 'e' }); }
  // Varış bölümü varış pistinin ekseninde kurulur
  try { setOrigin(to.lat, to.lon); const A = llToWorld(to.lat, to.lon, to.elevFt * FT), dh = (90 - to.hdg) * D2R, dx = Math.cos(dh), dz = -Math.sin(dh), f = (s) => [A.x + dx * s, A.z + dz * s], [fx, fz] = f(-FAF); dub(pose(D - X), { e: fx, n: -fz, t: dh }, 'a'); line(fx, fz, ...f(0), 'f'); } finally { setOrigin(...L0); }
  let s = 0; P.forEach((p, i) => { if (i) s += distLL(P[i - 1].lat, P[i - 1].lon, p.lat, p.lon); p.s = s; }); const len = s, cr = cruiseFt * FT, e1 = to.elevFt * FT, dn = Math.tan(3 * D2R), u1 = Math.tan(Math.min(J.up, 4) * D2R), u2 = Math.tan(1.7 * D2R), y1 = a0 + (3000 - Math.min(a0, 2900));
  for (const p of P) { const c1 = a0 + p.s * u1, y = Math.min(cr, c1 < y1 ? c1 : y1 + (p.s - (y1 - a0) / u1) * u2), l = e1 + (len - p.s + AIM) * dn; p.m = Math.max(Math.min(y, l), Math.min(a0, e1)); }
  const G = []; let next = from.rw ? J.first : 1000 * KG; P.forEach((p, i) => { const left = len - p.s; if (p.s < next || left < 420 || i === P.length - 1) return; const k = Math.min(smooth(300, 5200, left), from.rw ? .25 + .75 * smooth(700, 3200, p.s) : 1), hi = p.k === 'e' ? 2.6 : 1; G.push({ p: new Vector3(), d: new Vector3(), r: new Vector3(), i, w: lerp(30, 68, k) * (KG > 1 ? 1 + (KG - 1) * k : 1) * hi, h: lerp(20, 46, k) * (KG > 1 ? 1 + (KG - 1) * k : 1) * hi, s: p.s, m: p.m, final: p.k === 'f' }); next = p.s + (left < FAF ? 520 : p.turn ? 480 : p.k === 'e' && cr - p.m < 300 ? 5000 : 1400) * (p.k === 'e' ? 1 : KG); });
  const rt = { from, to, pts: P, gates: G, len, cruise: cruiseFt, long: true, D }; placeLong(rt); return rt;
}
// Uzun rotanın noktalarını geçerli eksene yerleştirir
export function placeLong(rt) {
  const v = new Vector3(), P = rt.pts; for (const p of P) { llToWorld(p.lat, p.lon, p.m, v); p.x = v.x; p.y = v.y; p.z = v.z; }
  for (const g of rt.gates) { const p = P[g.i], b = P[Math.max(0, g.i - 1)], q = P[Math.min(P.length - 1, g.i + 1)]; g.p.set(p.x, p.y, p.z); g.d.set(q.x - b.x, 0, q.z - b.z).normalize(); g.r.set(-g.d.z, 0, g.d.x); }
  rt.to = farRunways(rt.to.ap).find((r) => r.id === rt.to.id) || rt.to;
}
// Kısa rota ve yüklü bölge değişince: noktalar yeni eksene döndürülür
export function moveRoute(rt, f) {
  if (rt.long) return placeLong(rt); for (const p of rt.pts) [p.x, p.z] = f.p(p.x, p.z); for (const g of rt.gates) { g.p.applyMatrix4(f.M); g.d.transformDirection(f.M).setY(0).normalize(); g.r.set(-g.d.z, 0, g.d.x); } rt.to = farRunways(rt.to.ap).find((r) => r.id === rt.to.id) || rt.to; if (rt.from?.rw) rt.from = { rw: getRunway(rt.from.rw.id) || rt.from.rw };
}
// Seyir irtifası araziden en az 1.000 ft yukarıda kalsın
export async function safeCruise(rt) {
  const L = rt.long; if (L && rt.cruise >= 29000) return { terrain: 0, need: 0 }; const pick = rt.pts.filter((p, i) => i % (L ? 4 : 12) === 0 && p.s > (L ? 40000 : 5000) && rt.len - p.s > (L ? 40000 : 7000)), H = await Promise.all(pick.map((p) => { const l = L ? p : worldToLL({ x: p.x, y: 0, z: p.z }); return elevPoint(l.lat, l.lon, L ? 8 : 11).catch(() => 0); })), mx = Math.max(0, ...H) / FT;
  return { terrain: Math.round(mx), need: mx ? Math.ceil((mx + (L ? 2000 : 1000)) / 500) * 500 : 0 };
}
export class Gates {
  constructor(n = 16) {
    this.n = n; const g = this.g = new InstancedBufferGeometry(), c = [], I = []; const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (const k of [0, 1]) for (const [x, y] of cs) c.push(x, y, k); for (const [x, y] of cs) c.push(x, y, -1);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; I.push(i, j, i + 4, j, j + 4, i + 4); } I.push(8, 9, 10, 8, 10, 11);
    g.setAttribute('position', new BufferAttribute(new Float32Array(c), 3)); g.setIndex(I); this.a = { iP: 3, iR: 3, iH: 2, iK: 2 }; for (const [k, s] of Object.entries(this.a)) g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(n * s), s)); g.instanceCount = 0;
    this.m = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { uL: { value: 1 } }, vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 iP,iR; attribute vec2 iH,iK; varying vec2 vK; varying float vF; void main(){ float d=distance(cameraPosition,iP),k=position.z,th=max(1.8,d*.0036)*(1.+.35*iK.y); vec2 h=iH+max(k,0.)*th; vec3 p=iP+iR*position.x*h.x+vec3(0.,position.y*h.y,0.); vK=iK; vF=k<0.?1.:0.; vK.x*=(1.-smoothstep(5500.,9500.,d)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
#include <logdepthbuf_vertex>
}`, fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vK; varying float vF; uniform float uL; void main(){
#include <logdepthbuf_fragment>
 vec3 c=mix(vec3(.04,.42,1.),vec3(.16,.70,1.),vK.y); gl_FragColor=vec4(c*uL,vK.x*mix(1.,.07,vF)); }` });
    this.o = new Mesh(g, this.m); this.o.frustumCulled = false; this.o.renderOrder = -5; this.o.visible = false;
  }
  update(rt, i, on) {
    this.o.visible = on && !!rt; if (!this.o.visible) return; const A = this.g.attributes; let n = 0; for (let k = i; k < rt.gates.length && n < this.n; k++, n++) { const q = rt.gates[k]; A.iP.setXYZ(n, q.p.x, q.p.y, q.p.z); A.iR.setXYZ(n, q.r.x, 0, q.r.z); A.iH.setXY(n, q.w, q.h); A.iK.setXY(n, k === i ? 1 : .92 - .4 * n / this.n, k === i ? 1 : 0); } this.g.instanceCount = n; for (const k of Object.keys(this.a)) A[k].needsUpdate = true;
  }
}
// Uçuş sırasında rotayı izler
export class Follow {
  constructor(rt) { this.rt = rt; this.i = 0; this.hit = 0; this.pr = null; }
  step(S) {
    const G = this.rt.gates, out = { pass: false, K: Math.min(this.rt.gates.length, this.i + 40) }; if (this.i >= G.length) return out; const p = S.pos, pr = this.pr || p; for (let k = this.i; k < Math.min(G.length, this.i + 5); k++) { const g = G[k], a = (pr.x - g.p.x) * g.d.x + (pr.z - g.p.z) * g.d.z, b = (p.x - g.p.x) * g.d.x + (p.z - g.p.z) * g.d.z; if (a > 0 || b <= 0) continue; const sd = Math.abs((p.x - g.p.x) * g.r.x + (p.z - g.p.z) * g.r.z), v = Math.abs(p.y - g.p.y); if (sd > (this.rt.long ? 6000 : 1800)) continue; this.i = k + 1; if (sd < g.w * 1.05 && v < g.h * 1.05) { this.hit++; out.pass = true; } break; }
    // rotadan uzaklaşıp ileride bir yerden katılırsa atla
    if ((this.n = (this.n || 0) + 1) % 30 === 0) { let bk = -1, bd = 700; for (let k = this.i + 1; k < out.K; k++) { const g = G[k], f = (g.p.x - p.x) * g.d.x + (g.p.z - p.z) * g.d.z, d = Math.hypot(g.p.x - p.x, g.p.z - p.z); if (f > 0 && d < bd) { bd = d; bk = k; } } const c = G[this.i]; if (bk > 0 && c && Math.hypot(c.p.x - p.x, c.p.z - p.z) > 1600) this.i = bk; }
    this.pr = p.clone(); return out;
  }
  left(S) { const g = this.rt.gates[this.i], t = this.rt.to.thr; return g ? this.rt.len - g.s + Math.hypot(g.p.x - S.pos.x, g.p.z - S.pos.z) : Math.hypot(t.x - S.pos.x, t.z - S.pos.z); }
  text(S) {
    const g = this.rt.gates[this.i], t = this.rt.to, kl = this.left(S) / 1000, km = kl > 200 ? Math.round(kl).toLocaleString('en-US') : kl.toFixed(1), n = (x) => Math.round(x).toLocaleString('en-US'); if (S.ground && this.i === 0) return `<b>${t.id}</b> · ${km} km · Take off and fly through the blue gates`; const hd = (x, z) => wrap180(Math.atan2(x - S.pos.x, -(z - S.pos.z)) * R2D - S.psi * R2D);
    if (!g) return S.ground ? `<b>${t.id}</b> · Throttle to idle, slow down on the centerline` : `<b>${t.id}</b> · Runway ahead. Throttle to idle, raise the nose slightly`;
    const b = hd(g.p.x, g.p.z), dv = (g.p.y - S.pos.y) / FT, q = Math.abs(b) < 6 ? 'route ahead' : `route <b>${Math.round(Math.abs(b))}° ${b > 0 ? 'right' : 'left'}</b>`, v = Math.abs(dv) < 110 ? 'altitude good' : dv > 0 ? `<b>${n(Math.round(dv / 50) * 50)} ft up</b>` : `<b>${n(Math.round(-dv / 50) * 50)} ft down</b>`; return `${g.final ? 'Final ' : ''}<b>${t.id}</b> · ${km} km · ${q} · ${v}${g.final ? ' · target ' + plane.v.app + ' kt' : ''}`;
  }
}
export { mslOf, llToWorld, wrap360, clamp };
