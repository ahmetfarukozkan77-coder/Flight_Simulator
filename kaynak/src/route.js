// Rota: pistten çıkış, dönüşler (Dubins yayları), seyir, 3° final ve havadaki mavi kareler
import { plane } from './planes.js';
import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { FT, D2R, GEOID, LAT0, LON0, R2D, clamp, lerp, llToWorld, setOrigin, smooth, wrap180, wrap360, worldToLL, yOfMsl, mslOf } from './geo.js';
import { bear, farRunways, getRunway, runways } from './airport.js';
import { distLL } from './region.js';
let R = 950, R1 = 950, R2 = 950, FAF = 5600, OUT = 2700; const LIFT = 450, TP = Math.PI * 2, m2 = (a) => ((a % TP) + TP) % TP;
export const AIM = 300, TAN3 = Math.tan(3 * D2R);
const prm = () => { const J = plane.rt || { r: 950, faf: 5600, out: 2700, up: 3.7, gate: 1, first: 750, top: 13000 }; R = J.r; R1 = J.r1 || R; R2 = J.r2 || R; FAF = J.faf; OUT = J.out; return J; }, FAR = [1, 1.6, 2.5];
// Tırmanış eğimi: yükseldikçe azalır. h: o anki irtifa, a0: kalkış irtifası (m)
export function climb(h, a0, long) { const J = plane.rt || { up: 3.7, top: 13000 }, t = Math.tan((long ? Math.min(J.up, 4) : J.up) * D2R), g = h > Math.max(3000, a0 + 100) ? Math.min(t, Math.tan(1.7 * D2R)) : t; return plane.jet ? g : g * clamp(1.8 * (1 - h / (J.top * FT * 1.25)), .2, 1); }
// Rüzgâra ve pist boyuna göre pist başları, en uygunu başta
export function rankRunways(ap, w, toward) { const L = runways.filter((r) => r.ap === ap), mx = Math.max(...L.map((r) => r.len)), sc = (r) => r.len / mx * 9 + (w.wind || 0) * Math.cos((w.windDir - r.hdg) * D2R) + (toward == null ? 0 : 2.5 * Math.cos((toward - r.hdg) * D2R)); return L.map((r) => [sc(r), r]).sort((a, b) => b[0] - a[0]).filter(([, r], i) => !i || (r.len > mx * .6 && (w.wind || 0) * Math.cos((w.windDir - r.hdg) * D2R) > -10)).map((x) => x[1]); }
export const bestRunway = (ap, w, toward) => rankRunways(ap, w, toward)[0];
export const pickRunway = (sel, w, toward) => sel ? (sel.includes(' ') ? getRunway(sel) : bestRunway(sel, w, toward)) : null;
// Rahat dönüş yarıçapı (m): o irtifadaki olağan hızda yolcu uçağı 20°, savaş uçağı 35° yatar. Alçakta 250 kt, yüksekte 290 kt / Mach 0,78
export const wideR = (h) => { if (!plane.jet) return 0; const k = h < 3100 ? 250 : Math.min(290, 290 - Math.max(0, h - 8900) * .019), v = k * .5144 / Math.exp(-Math.max(0, h) / 20800); return v * v / (9.81 * Math.tan((plane.fj ? 35 : 20) * D2R)); };
// (e,n,açı) uçları arasında en kısa yay-düz-yay yolu; açı matematik yönünde. İki yayın yarıçapı ayrı olabilir (r1 çıkış, r2 varış)
function dubins(a, b, st = 40, r1 = R, r2 = R) {
  if (Math.hypot(b.e - a.e, b.n - a.n) < 1 && Math.cos(b.t - a.t) > .99999) return [];
  const arc = (x) => { const v = m2(x); return v > TP - 1e-7 ? 0 : v; }, flip = plane.jet && !plane.fj ? 1500 : 0; let best = null;
  for (const [u, v] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const x = b.e - v * r2 * Math.sin(b.t) - a.e + u * r1 * Math.sin(a.t), y = b.n + v * r2 * Math.cos(b.t) - a.n - u * r1 * Math.cos(a.t), k = v * r2 - u * r1, q = x * x + y * y - k * k; if (q < 0) continue;
    const L = Math.sqrt(q), h = Math.atan2(y, x) - Math.atan2(k, L), A = arc(u * (h - a.t)), B = arc(v * (b.t - h)), len = A * r1 + L + B * r2, w = len + (u !== v && A > .05 && B > .05 ? Math.max(0, flip - L) * 4 : 0);   // ters yöne yatmak zaman ister; iki zıt dönüş bitişik olmasın
    if (!best || w < best.w - 1e-3) best = { w, s: [[u, A * r1, r1], [0, L, 0], [v, B * r2, r2]] };
  }
  const out = []; let { e, n, t: h } = a; for (const [m, len, r] of best.s) { if (len < 1e-3) continue; const N = Math.max(1, Math.ceil(len / st)), ds = len / N; for (let i = 0; i < N; i++) { const dh = m ? m * ds / r : 0; e += Math.cos(h + dh / 2) * ds; n += Math.sin(h + dh / 2) * ds; h += dh; out.push({ e, n, turn: m !== 0, r }); } } return out;
}
// a'dan b'ye ara noktalardan geçen yol; k > 0 olan noktada k tam tur dönülür (sd 1 sol, -1 sağ)
// Hızlı uçakta bu dönüşler yüksekte yapılır, yarıçap büyütülür (WIDE)
export const WIDE = () => plane.jet ? 1.55 : 1;
export function chain(a, N, b, st = 40) { if (!N.length) return dubins(a, b, st, a.r || R1, b.r || R2); const R0 = R; R *= WIDE(); try { return link(a, N, b, st); } finally { R = R0; } }
function link(a, N, b, st) { const O = []; let c = a; for (const q of N) { for (const p of dubins(c, q, st, Math.max(R, c.r || 0), R)) O.push(p); if (q.k) { let { e, n, t } = q; const M = Math.ceil(TP * R / st), d = TP / M * q.sd, ds = TP * R / M; for (let i = 0; i < M * q.k; i++) { e += Math.cos(t + d / 2) * ds; n += Math.sin(t + d / 2) * ds; t += d; O.push({ e, n, turn: true, r: R }); } } if (O.length) O[O.length - 1].nd = true; c = q; } for (const p of dubins(c, b, st, Math.max(R, c.r || 0), Math.max(R, b.r || 0))) O.push(p); return O; }
// Son ara noktanın yeri (m): yaklaşma ancak buradan sonra yakalanır, yoksa dönüşler atlanır ve uçak yüksekte kalır
const lastNode = (P) => { let s = 0, t = 1e9; for (const p of P) if (p.nd) s = p.s; if (s) for (let i = P.length - 1; i >= 0; i--) { if (P[i].turn) t = P[i].s; P[i].sl = t - P[i].s < 12000; } if (plane.jet) for (let i = 0, j; i < P.length; i++) { let m = 1e9; for (j = i; j < P.length && P[j].s - P[i].s < 12000; j++) if (P[j].turn && P[j].r < m) m = P[j].r; P[i].rq = m < 1e9 ? m : 0; } return s; };  // sl: az ileride dönüş var, hız düşük tutulur; rq: o dönüşün yarıçapı
const nodesOf = (L) => (L || []).map((q) => { const w = llToWorld(q.lat, q.lon, 0); return { e: w.x, n: -w.z, t: q.t, k: q.k, sd: q.sd }; });
// Arazi araması için uçların geometrisi (ridge.js)
export const ends = {
  J: prm,
  dep(f, i) { const J = prm(), seg = (e0, n0, t, L) => { const N = Math.ceil(L / 120), pre = []; for (let k = 0; k <= N; k++) pre.push({ e: e0 + Math.cos(t) * L * k / N, n: n0 + Math.sin(t) * L * k / N }); return { pre, a: { e: e0 + Math.cos(t) * L, n: n0 + Math.sin(t) * L, t } }; }; if (!f.rw) { const t = (90 - f.hdg) * D2R; return { id: null, h: f.msl, pen: 0, run: () => { const g = seg(f.x, -f.z, t, 900); g.a.r = wideR(f.msl); return g; } }; } const r = f.rw, t = Math.atan2(-r.dir.z, r.dir.x), s = Math.min(LIFT, r.len * .6), e = r.thr.x + r.dir.x * s, n = -r.thr.z - r.dir.z * s, C = {}; return { id: r.id, rw: 1, h: r.elevFt * FT, pen: i ? 2500 + i * 500 : 0, run: (o) => C[o] ||= seg(e, n, t, J.out * FAR[o]) }; },
  arr(r, i) { const J = prm(), C = {}, t = Math.atan2(-r.dir.z, r.dir.x), tx = r.thr.x, tz = r.thr.z, dx = r.dir.x, dz = r.dir.z, run = (o) => { const L = J.faf * FAR[o], N = Math.ceil(L / 120), e = tx - dx * L, n = -tz + dz * L, pre = []; for (let k = 1; k <= N; k++) pre.push({ e: e + Math.cos(t) * L * k / N, n: n + Math.sin(t) * L * k / N }); return { pre, a: { e, n, t } }; }; return { id: r.id, rw: 1, h: r.elevFt * FT, pen: i ? 2500 + i * 500 : 0, run: (o) => C[o] ||= run(o) }; },
};
// from: { rw } veya { x, z, hdg, msl(m) }; to: pist başı; tp: araziye göre bulunan plan (ridge.js)
export function buildRoute(from, to, cruiseFt, tp) {
  const J = prm(), KG = J.gate; if (tp) { FAF *= FAR[tp.faf || 0]; OUT *= FAR[tp.out || 0]; }
  const P = [], line = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), N = Math.max(1, Math.round(L / 40)); for (let i = 1; i <= N; i++) P.push({ x: lerp(x0, x1, i / N), z: lerp(z0, z1, i / N) }); };
  let a, a0; if (from.rw) { const r = from.rw, q = (s) => [r.thr.x + r.dir.x * s, r.thr.z + r.dir.z * s], s0 = Math.min(LIFT, r.len * .6), [x0, z0] = q(s0), [x1, z1] = q(s0 + OUT); P.push({ x: x0, z: z0 }); line(x0, z0, x1, z1); a = { e: x1, n: -z1, t: Math.atan2(-r.dir.z, r.dir.x) }; a0 = r.elevFt * FT; } else { a0 = from.msl; const h = (90 - from.hdg) * D2R, x1 = from.x + Math.cos(h) * 900, z1 = from.z - Math.sin(h) * 900; P.push({ x: from.x, z: from.z }); line(from.x, from.z, x1, z1); a = { e: x1, n: -z1, t: h, r: wideR(from.msl) }; }
  const f = (s) => [to.thr.x + to.dir.x * s, to.thr.z + to.dir.z * s], [fx, fz] = f(-FAF); for (const p of chain(a, nodesOf(tp?.nd), { e: fx, n: -fz, t: Math.atan2(-to.dir.z, to.dir.x) })) P.push({ x: p.e, z: -p.n, turn: p.turn, r: p.r, nd: p.nd }); const iF = P.length; line(fx, fz, ...f(0));
  let s = 0; P.forEach((p, i) => { if (i) s += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z); p.s = s; }); const len = s, cr = cruiseFt * FT, e1 = to.elevFt * FT, dn = TAN3; let hc = a0, sc = 0;
  for (const p of P) { hc += climb(hc, a0) * (p.s - sc); sc = p.s; let y = cr >= a0 ? Math.min(cr, hc) : Math.max(cr, a0 - p.s * dn); const l = e1 + (len - p.s + AIM) * dn; if (l < y) y = Math.min(y, Math.max(l, a0 - p.s * .105)); p.m = y; }
  const M = P.map((p) => p.m); P.forEach((p, i) => { if (len - p.s < 1400) return; let t = 0, n = 0; for (let k = Math.max(0, i - 7); k <= Math.min(P.length - 1, i + 7); k++) { t += M[k]; n++; } p.m = t / n; });
  // kareler
  const G = []; let next = from.rw ? J.first : 1000 * KG; for (let i = 1; i < P.length - 1; i++) { const p = P[i], left = len - p.s; if (left < 420) break; if (p.s < (from.rw ? J.first : 1000 * KG)) continue; const q = P[i + 1], b = P[i - 1], d = new Vector3(q.x - b.x, 0, q.z - b.z).normalize(), l0 = G[G.length - 1]; if (p.s < next && !(l0 && d.dot(l0.d) < .9 && p.s - l0.s > 300)) continue; const k = Math.min(smooth(300, 5200, left), from.rw ? .25 + .75 * smooth(700, 3200, p.s) : 1); G.push({ p: new Vector3(p.x, yOfMsl(p.x, p.z, p.m), p.z), d, r: new Vector3(-d.z, 0, d.x), w: lerp(30, 68, k) * (KG > 1 ? 1 + (KG - 1) * k : 1), h: lerp(20, 46, k) * (KG > 1 ? 1 + (KG - 1) * k : 1), s: p.s, m: p.m, final: i >= iF }); next = p.s + (left < FAF ? 520 : p.turn ? 480 : 850) * KG; }
  return { from, to, pts: P, gates: G, len, cruise: cruiseFt, tp, sA: lastNode(P) };
}
// Büyük çember üzerinde a'dan b'ye f oranındaki nokta
export function gcPoint(a, b, f) { const v = (l) => { const p = l.lat * D2R, q = l.lon * D2R; return new Vector3(Math.cos(p) * Math.cos(q), Math.cos(p) * Math.sin(q), Math.sin(p)); }, A = v(a), B = v(b), w = Math.acos(clamp(A.dot(B), -1, 1)); if (w < 1e-9) return { lat: a.lat, lon: a.lon }; const s = Math.sin(w), p = A.multiplyScalar(Math.sin((1 - f) * w) / s).addScaledVector(B, Math.sin(f * w) / s); return { lat: Math.atan2(p.z, Math.hypot(p.x, p.y)) * R2D, lon: Math.atan2(p.y, p.x) * R2D }; }
export const LONG = 200000;              // bundan uzun rota büyük çember üzerinden kurulur (m)
// Uzun rota: pistten çıkış, büyük çember, varış pistine dönüş. Noktalar enlem-boylam olarak saklanır, orijin taşındıkça yeniden yerleşir.
export function buildLong(from, toId, cruiseFt, tp) {
  const J = prm(), KG = J.gate, L0 = [LAT0, LON0, GEOID], ap = toId.split(' ')[0]; if (tp) { toId = tp.to || toId; FAF *= FAR[tp.faf || 0]; OUT *= FAR[tp.out || 0]; } const P = [], add = (x, z, turn, k) => { const l = worldToLL({ x, y: 0, z }); P.push({ lat: l.lat, lon: l.lon, turn, k }); };
  const line = (x0, z0, x1, z1, k) => { const L = Math.hypot(x1 - x0, z1 - z0), N = Math.max(1, Math.round(L / 200)); for (let i = 1; i <= N; i++) add(lerp(x0, x1, i / N), lerp(z0, z1, i / N), false, k); }, dub = (a, b, k, nd) => chain(a, nodesOf(nd), b).forEach((p, i, A) => { if (i % 5 === 4 || i === A.length - 1 || p.nd) { add(p.e, -p.n, p.turn, k); P[P.length - 1].nd = p.nd; P[P.length - 1].r = p.r; } });
  let F = farRunways(ap), S0, a, a0; if (from.rw) { const r = from.rw; S0 = { lat: r.lat, lon: r.lon }; a0 = r.elevFt * FT; } else { S0 = worldToLL({ x: from.x, y: 0, z: from.z }); a0 = from.msl; }
  const T0 = { lat: F[0].lat, lon: F[0].lon }, D = distLL(S0.lat, S0.lon, T0.lat, T0.lon), inb = wrap360(bear(T0.lat, T0.lon, S0.lat, S0.lon) + 180), mx = Math.max(...F.map((r) => r.len)); let to = F.find((r) => r.id === toId); if (!to) { let bs = -1e9; for (const r of F) { const s = r.len / mx * 14 + 2.5 * Math.cos((inb - r.hdg) * D2R); if (s > bs) { bs = s; to = r; } } }
  const X = Math.min(45000, D * .2), at = (d) => gcPoint(S0, T0, d / D), pose = (d) => { const p = at(d), q = at(d + 500), h = (90 - bear(p.lat, p.lon, q.lat, q.lon)) * D2R, w = llToWorld(p.lat, p.lon, 0); return { e: w.x, n: -w.z, t: h }; };
  // Kalkış bölümü (yüklü bölgenin ekseninde)
  if (from.rw) { const r = from.rw, q = (s) => [r.thr.x + r.dir.x * s, r.thr.z + r.dir.z * s], s0 = Math.min(LIFT, r.len * .6), [x0, z0] = q(s0), [x1, z1] = q(s0 + OUT); add(x0, z0, false, 'd'); line(x0, z0, x1, z1, 'd'); a = { e: x1, n: -z1, t: Math.atan2(-r.dir.z, r.dir.x) }; } else { const h = (90 - from.hdg) * D2R, x1 = from.x + Math.cos(h) * 900, z1 = from.z - Math.sin(h) * 900; add(from.x, from.z, false, 'd'); line(from.x, from.z, x1, z1, 'd'); a = { e: x1, n: -z1, t: h, r: wideR(from.msl) }; }
  dub(a, { ...pose(X), r: J.j1 }, 'd', tp?.nd); const M = D - X * 2, n = Math.max(1, Math.round(M / 2000)); for (let i = 1; i <= n; i++) { const p = at(X + M * i / n); P.push({ lat: p.lat, lon: p.lon, turn: false, k: 'e' }); }
  // Varış bölümü varış pistinin ekseninde kurulur
  try { setOrigin(to.lat, to.lon); const A = llToWorld(to.lat, to.lon, to.elevFt * FT), dh = (90 - to.hdg) * D2R, dx = Math.cos(dh), dz = -Math.sin(dh), f = (s) => [A.x + dx * s, A.z + dz * s], [fx, fz] = f(-FAF); dub({ ...pose(D - X), r: J.j2 }, { e: fx, n: -fz, t: dh }, 'a', tp?.na); line(fx, fz, ...f(0), 'f'); } finally { setOrigin(...L0); }
  let s = 0; P.forEach((p, i) => { if (i) s += distLL(P[i - 1].lat, P[i - 1].lon, p.lat, p.lon); p.s = s; }); const len = s, cr = cruiseFt * FT, e1 = to.elevFt * FT, dn = TAN3; let hc = a0, sc = 0;
  for (const p of P) { for (const ds = Math.max(1, (p.s - sc) / 4); sc < p.s - 1e-3; sc += ds) hc += climb(hc, a0, true) * Math.min(ds, p.s - sc); sc = p.s; const y = Math.min(cr, hc), l = e1 + (len - p.s + AIM) * dn; p.m = Math.max(Math.min(y, l), Math.min(a0, e1)); }
  const G = []; let next = from.rw ? J.first : 1000 * KG; P.forEach((p, i) => { const left = len - p.s; if (p.s < next || left < 420 || i === P.length - 1) return; const k = Math.min(smooth(300, 5200, left), from.rw ? .25 + .75 * smooth(700, 3200, p.s) : 1), hi = p.k === 'e' ? 2.6 : 1; G.push({ p: new Vector3(), d: new Vector3(), r: new Vector3(), i, w: lerp(30, 68, k) * (KG > 1 ? 1 + (KG - 1) * k : 1) * hi, h: lerp(20, 46, k) * (KG > 1 ? 1 + (KG - 1) * k : 1) * hi, s: p.s, m: p.m, final: p.k === 'f' }); next = p.s + (left < FAF ? 520 : p.turn ? 480 : p.k === 'e' && cr - p.m < 300 ? 5000 : 1400) * (p.k === 'e' ? 1 : KG); });
  const rt = { from, to, pts: P, gates: G, len, cruise: cruiseFt, long: true, D, tp, sA: lastNode(P) }; placeLong(rt); return rt;
}
// Uzun rotanın kalkış bölümünün bittiği ve varış bölümünün başladığı yerler (arazi araması için); b ve tos varış ekseninde kullanılır
export function longPoses(from, toId) {
  const ap = toId.split(' ')[0], L0 = [LAT0, LON0, GEOID], F0 = farRunways(ap), S0 = from.rw ? { lat: from.rw.lat, lon: from.rw.lon } : worldToLL({ x: from.x, y: 0, z: from.z }), T0 = { lat: F0[0].lat, lon: F0[0].lon }, D = distLL(S0.lat, S0.lon, T0.lat, T0.lon), X = Math.min(45000, D * .2), at = (d) => gcPoint(S0, T0, d / D), pose = (d) => { const p = at(d), q = at(d + 500), h = (90 - bear(p.lat, p.lon, q.lat, q.lon)) * D2R, w = llToWorld(p.lat, p.lon, 0); return { e: w.x, n: -w.z, t: h }; }, J = prm(), a = { ...pose(X), r: J.j1 }, mid = []; for (let d = X; d <= D - X; d += 2000) mid.push(at(d));
  const to0 = buildLong(from, toId, 35000).to, mx = Math.max(...F0.map((r) => r.len)), ids = toId.includes(' ') ? [toId] : [to0.id, ...F0.filter((r) => r.id !== to0.id && r.len > mx * .6).map((r) => r.id)].slice(0, 4), fr = { lat: T0.lat, lon: T0.lon }; let b, tos; try { setOrigin(fr.lat, fr.lon); b = { ...pose(D - X), r: J.j2 }; tos = ids.map((id) => { const r = F0.find((x) => x.id === id), A = llToWorld(r.lat, r.lon, r.elevFt * FT), h = (90 - r.hdg) * D2R; return { id, elevFt: r.elevFt, len: r.len, thr: A, dir: new Vector3(Math.cos(h), 0, -Math.sin(h)) }; }); } finally { setOrigin(...L0); }
  return { a, b, fr, tos, mid };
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
    if ((this.n = (this.n || 0) + 1) % 30 === 0) { let bk = -1, bd = 700; for (let k = this.i + 1; k < out.K; k++) { const g = G[k], f = (g.p.x - p.x) * g.d.x + (g.p.z - p.z) * g.d.z, d = Math.hypot(g.p.x - p.x, g.p.z - p.z, this.rt.tp?.up || this.rt.tp?.dn ? (g.p.y - p.y) * 3 : 0); if (f > 0 && d < bd) { bd = d; bk = k; } } const c = G[this.i]; if (bk > 0 && c && Math.hypot(c.p.x - p.x, c.p.z - p.z) > 1600) this.i = bk; }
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
