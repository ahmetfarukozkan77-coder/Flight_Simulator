// Uçuştan önce tam ayrıntıyla yüklenecek yerler: kalkış, varış (son yaklaşma ve pist), sonra yolun kalanı.
// Her durak, uçağın oradan geçeceği yükseklikte bir gözdür; harita o gözün her yönüne göre hazırlanır. Sıra önem sırasıdır, bellek sınırına gelince durulur.
import { D2R, FT, clamp, worldToLL } from './geo.js';
import { distLL } from './region.js';
import { rankRunways } from './route.js';
const T3 = Math.tan(3 * D2R), step = (lat, lon, h, d) => ({ lat: lat + d * Math.cos(h * D2R) / 111200, lon: lon + d * Math.sin(h * D2R) / (111200 * Math.cos(lat * D2R)) });
const group = (L, n, name) => { const O = []; for (let i = 0; i < L.length; i += n) O.push({ name, p: L.slice(i, i + n) }); return O; };
// Pist başına 3 derecelik yaklaşma ve pist boyu. r: { lat, lon, hdg, len, elevFt }, far: kaç metre geriden
function approach(r, far, near = -99) { const e = r.elevFt * FT, L = []; for (let d = -Math.min(r.len, 2600); d <= far; d += d < 0 ? 900 : clamp(d * .22, 700, 2200)) if (d > near) L.push({ ...step(r.lat, r.lon, r.hdg, -d), h: e + 6 + Math.max(0, d + 300) * (d > -300 ? T3 : 0), k: .85 }); return L; }
const climbOut = (q, hdg, far) => { const L = []; for (let d = 1500; d <= far; d += clamp(d * .25, 1200, 2500)) L.push({ ...step(q.lat, q.lon, hdg, d), h: q.h + d * .085, k: .7 }); return L; };
export function corridor(app) {
  const S = app.S, here = { ...worldToLL(S.pos), h: S.msl * FT }, hdg = S.psi * 180 / Math.PI, rt = app.follow?.rt, wx = app.weather(), LL = (r) => ({ lat: r.lat, lon: r.lon, hdg: r.hdg, len: r.len, elevFt: r.elevFt }), O = [];
  if (rt?.to && rt.pts.length > 4) {
    const P = rt.pts, len = rt.len, at = (p) => (rt.long ? { lat: p.lat, lon: p.lon } : worldToLL({ x: p.x, y: 0, z: p.z })), low = rt.to.elevFt * FT, take = (a, b, gap, k) => { const L = []; let n = a; for (const p of P) { if (p.s < n || p.s > b) continue; L.push({ ...at(p), h: p.m, k }); n = p.s + gap(p); } return L; }, q = at(P[P.length - 1]), u = at(P[P.length - 3]), h = Math.atan2((q.lon - u.lon) * Math.cos(q.lat * D2R), q.lat - u.lat) / D2R, run = []; for (let d = 0; d <= Math.min(rt.to.len || 2000, 2600); d += 900) run.push({ ...step(q.lat, q.lon, h, d), h: low + 6, k: .85 });
    O.push(...group([...run, ...take(Math.max(0, len - 9000), len, (p) => clamp((len - p.s) * .22, 700, 1600), .85).reverse()], 14, 'arrival')); if (S.ground) O.push(...group(take(1500, Math.min(9000, len / 2), () => 1500, .75), 8, 'departure')); O.push(...group(take(Math.max(0, len - 24000), len - 9000, () => 2000, .8).reverse(), 9, 'arrival'));
    if (len < 260000) O.push(...group(take(S.ground ? 9000 : 1500, len - 24000, (p) => clamp((p.m - low) * 2.2, 2200, 6000), .7), 9, 'route')); return O;
  }
  if (app.opt.mode === 'landing' && app.rw) return group(approach(LL(app.rw), Math.max(3000, distLL(here.lat, here.lon, app.rw.lat, app.rw.lon) - 500)), 14, 'arrival');
  // Varış seçilmemişse: gidilen yön ve en yakın alanın iniş yolu
  const ids = [...new Set(app.runways.map((r) => r.ap))].map((id) => [id, Math.min(...app.runways.filter((r) => r.ap === id).map((r) => distLL(here.lat, here.lon, r.lat, r.lon))), Math.max(...app.runways.filter((r) => r.ap === id).map((r) => r.len))]).filter((a) => a[1] < 30000 && a[2] > (app.S.kias > 0 || !S.ground ? 1200 : 0)).sort((a, b) => a[1] - b[1] - (a[2] - b[2]) * 2); const home = S.ground && app.rw ? app.rw.ap : ids[0]?.[0];
  O.push(...group(climbOut(here, hdg, 12000), 8, 'departure')); if (home) O.push(...group(approach(LL(rankRunways(home, wx)[0]), 10000), 14, 'arrival')); return O;
}
