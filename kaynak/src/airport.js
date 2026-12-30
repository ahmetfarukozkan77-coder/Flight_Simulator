// Gerçek FAA/AirNav pist uçları: enlem, boylam, rakım (ft)
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, Points, PointsMaterial, SRGBColorSpace, ShaderMaterial, Vector3, AdditiveBlending, RepeatWrapping } from 'three';
import { llToWorld, mslOf, yOfMsl, FT, GEOID, R2D, wrap360, clamp, MAGVAR } from './geo.js';
import { HOME, IS_PIT, NEAR, REGION, geoid } from './region.js';
const dm = (d, m) => Math.sign(d) * (Math.abs(d) + m / 60);
const PITRW = [
  { ap: 'KAGC', w: 150, lights: 'vasi', a: ['10', dm(40, 21.257053), dm(-79, 56.465977), 1249.4], b: ['28', dm(40, 21.258655), dm(-79, 55.066570), 1250.0] },
  { ap: 'KAGC', w: 100, a: ['13', dm(40, 21.437642), dm(-79, 56.059787), 1245.2], b: ['31', dm(40, 21.123445), dm(-79, 55.346018), 1248.6] },
  { ap: 'KPIT', w: 200, lights: 'papi', a: ['10R', dm(40, 29.203748), dm(-80, 15.114280), 1134.8], b: ['28L', dm(40, 29.138730), dm(-80, 12.635415), 1121.9] },
  { ap: 'KPIT', w: 150, lights: 'papi', a: ['10C', dm(40, 29.394982), dm(-80, 14.875792), 1140.2], b: ['28C', dm(40, 29.334032), dm(-80, 12.552923), 1136.6] },
  { ap: 'KPIT', w: 150, lights: 'papi', a: ['10L', dm(40, 30.140020), dm(-80, 16.271145), 1202.9], b: ['28R', dm(40, 30.081112), dm(-80, 14.006747), 1174.1] },
  { ap: 'KPIT', w: 150, lights: 'papi', a: ['14', dm(40, 29.760907), dm(-80, 13.491978), 1147.6], b: ['32', dm(40, 28.794833), dm(-80, 12.286972), 1113.4] },
];
// Bölgedeki bütün havaalanları (OurAirports, kamu malı); KAGC ve KPIT için FAA ölçüleri kullanılır
const RW = [...(IS_PIT ? PITRW : [])]; export const AIRPORTS = {};
for (const { a } of NEAR) { AIRPORTS[a.id] = [a.name, a.city]; if (IS_PIT && (a.id === 'KAGC' || a.id === 'KPIT')) continue; const dN = (geoid(a.lat, a.lon) - (IS_PIT ? geoid(REGION.lat, REGION.lon) : GEOID)) / FT; for (const r of a.rw) RW.push({ ap: a.id, w: r[0], a: [r[1], r[2], r[3], r[4] + dN], b: [r[5], r[6], r[7], r[8] + dN] }); }
if (IS_PIT) AIRPORTS.KAGC = ['Allegheny County', 'West Mifflin'];
// Ana havaalanının rakımı (m)
export const GND = IS_PIT ? 381 : (() => { const a = NEAR.find((x) => x.a.id === HOME); return a ? a.a.main[4] * FT : 0; })();
export const runways = [];               // her pist ucu için bir kayıt
export const strips = [];
for (const r of RW) {
  const A = llToWorld(r.a[1], r.a[2], r.a[3] * FT), B = llToWorld(r.b[1], r.b[2], r.b[3] * FT), len = A.distanceTo(B), W = r.w * FT;
  const dir = B.clone().sub(A).normalize(), right = new Vector3(-dir.z, 0, dir.x).normalize();
  const s = { A, B, len, W, dir, right, ea: r.a[3] * FT, eb: r.b[3] * FT, ap: r.ap, names: [r.a[0], r.b[0]], lights: r.lights };
  strips.push(s);
  const hdg = wrap360(Math.atan2(dir.x, -dir.z) * R2D);
  runways.push({ id: r.ap + ' ' + r.a[0], ap: r.ap, name: r.a[0], lat: r.a[1], lon: r.a[2], elevFt: r.a[3], thr: A, dir, right, hdg, mag: wrap360(hdg + MAGVAR), len, W, strip: s });
  runways.push({ id: r.ap + ' ' + r.b[0], ap: r.ap, name: r.b[0], lat: r.b[1], lon: r.b[2], elevFt: r.b[3], thr: B, dir: dir.clone().negate(), right: right.clone().negate(), hdg: wrap360(hdg + 180), mag: wrap360(hdg + 180 + MAGVAR), len, W, strip: s });
}
export const getRunway = (id) => runways.find((r) => r.id === id);
const MARG = 45, OVER = 90;             // düzleştirilen kenar payı (m)
// Kesişen pistler: iki eksenin buluştuğu yerde ortak yükseklik seçilir, her pistin profili o noktadan geçer. Pist başları yerinden oynamaz:
// başa yakın olan pist az, uzak olan çok uyar. Böylece bir pistte giderken ötekinin üstünden basamaksız geçilir.
const JOIN = 90;                        // pist başının öteki pistten etkilenmediği uzaklık (m)
for (const s of strips) { s.prof = [[0, s.ea], [s.len, s.eb]]; s.near = []; }
const line = (s, al) => s.ea + (s.eb - s.ea) * clamp(al / s.len, 0, 1);
strips.forEach((s, i) => { for (let k = i + 1; k < strips.length; k++) {
  const q = strips[k]; if (q.ap !== s.ap && s.A.distanceTo(q.A) > 9000) continue; const det = s.dir.x * q.dir.z - s.dir.z * q.dir.x, bx = q.A.x - s.A.x, bz = q.A.z - s.A.z;
  const hit = (a, b) => [0, .125, .25, .375, .5, .625, .75, .875, 1].some((f) => { const al = -OVER + f * (a.len + 2 * OVER), x = a.A.x + a.dir.x * al - b.A.x, z = a.A.z + a.dir.z * al - b.A.z, u = x * b.dir.x + z * b.dir.z, v = Math.abs(x * b.right.x + z * b.right.z); return u > -OVER - 60 && u < b.len + OVER + 60 && v < a.W / 2 + b.W / 2 + 2 * MARG; });
  const a = Math.abs(det) > .02 ? (bx * q.dir.z - bz * q.dir.x) / det : NaN, b = Math.abs(det) > .02 ? (bx * s.dir.z - bz * s.dir.x) / det : NaN, on = a > -OVER && a < s.len + OVER && b > -OVER && b < q.len + OVER; if (!on && !hit(s, q) && !hit(q, s)) continue; s.near.push(q); q.near.push(s); if (!on) continue;
  const ws = clamp(Math.min(a, s.len - a), 0, 1e4), wq = clamp(Math.min(b, q.len - b), 0, 1e4), hs = line(s, a), hq = line(q, b), H = ws + wq > 1 ? hs + (hq - hs) * ws / (ws + wq) : (hs + hq) / 2;
  if (ws > 1) s.prof.push([a, H]); if (wq > 1) q.prof.push([b, H]); 
} });
for (const s of strips) s.prof.sort((a, b) => a[0] - b[0]);
// Bir pistin kendi ekseni boyunca yüksekliği
const level = (s, al) => { const P = s.prof; if (al <= 0) return s.ea; if (al >= s.len) return s.eb; let i = 1; while (P[i][0] < al) i++; const a = P[i - 1], b = P[i]; return a[1] + (b[1] - a[1]) * (b[0] > a[0] ? (al - a[0]) / (b[0] - a[0]) : 1); };
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const part = [];                        // o noktayı kapsayan pistler: [pist, eksendeki yer, yandan uzaklık]
// Pist üzerindeyse kesin MSL yükseklik (m), değilse null. Pistlerin üst üste geldiği yerde ağırlıklı ortalama: her yönde süreklidir
export function runwayMsl(x, z) {
  let n = 0;
  for (const s of strips) {
    const dx = x - s.A.x, dz = z - s.A.z, along = dx * s.dir.x + dz * s.dir.z; if (along < -OVER || along > s.len + OVER) continue; const side = Math.abs(dx * s.right.x + dz * s.right.z); if (side > s.W / 2 + MARG) continue;
    const p = part[n] ||= [null, 0, 0]; p[0] = s; p[1] = along; p[2] = side; n++;
  }
  if (!n) return null; if (n === 1) return level(part[0][0], part[0][1]); let H = 0, W = 0;
  for (let i = 0; i < n; i++) {
    const [s, al, sd] = part[i], out = Math.max(0, -al, al - s.len); let w = (ease(1 - (sd - s.W / 2) / MARG) ** 2 + 1e-7) * (ease(1 - out / OVER) + 1e-7);
    for (let k = 0; k < n; k++) if (k !== i) { const [q, aq, sq] = part[k], d = Math.hypot(Math.min(Math.abs(aq), Math.abs(aq - q.len)), Math.max(0, sq - q.W / 2)); w *= ease(d / JOIN) + 1e-9; }
    H += w * level(s, al); W += w;
  }
  return H / W;
}
// Pist çevresinde açık tutulan alan. Harita ağı uzakta kabadır ve pistleri düz çizgi saydığımız için tümsekli pistlerde
// (ör. KFKL, ortası uçlarından 3 m yüksek) ağ, pistin üstüne taşabilir. Dönen değer: bu noktada zeminin çıkabileceği en yüksek MSL (m), yoksa null.
const APP = 700, SLOPE = 1 / 40;
export function clearMsl(x, z) {
  const rw = runwayMsl(x, z); if (rw !== null) return rw; let best = null;
  for (const s of strips) {
    const dx = x - s.A.x, dz = z - s.A.z, along = dx * s.dir.x + dz * s.dir.z, out = Math.max(-along, along - s.len); if (out < OVER || out > APP) continue;
    if (Math.abs(dx * s.right.x + dz * s.right.z) > s.W / 2 + MARG + (out - OVER) * .15) continue;
    const h = (along < 0 ? s.ea : s.eb) + (out - 60) * SLOPE; if (best === null || h > best) best = h;
  }
  return best;
}
export const apPos = (id) => { const S = strips.filter((s) => s.ap === id).sort((a, b) => b.len - a.len)[0]; return S ? S.A.clone().lerp(S.B, .5) : null; };
export function nearestRunway(pos, hdg) {
  let b = null, bd = 1e9;
  for (const r of runways) { const d = pos.distanceTo(r.thr) + Math.abs(((hdg - r.hdg + 540) % 360) - 180) * 60; if (d < bd) { bd = d; b = r; } }
  return b;
}
// Çizilen pistin noktaları: kesişme yakınında sık, uzakta seyrek. Kaplama, boya ve kenar aynı noktaları paylaşır, böylece biri ötekinin içine batmaz
function grid(s) {
  if (s.st) return; const A = [-OVER, -60, 0, s.len, s.len + OVER, s.len + 60]; for (let i = 1; i < 24; i++) A.push(s.len * i / 24); s.cols = [-s.W / 2, s.W / 2]; s.joint = s.near.length > 0;
  if (s.joint) {
    for (const [al] of s.prof) A.push(al); for (const q of s.near) { let lo = 1e9, hi = -1e9; for (let al = -OVER; al <= s.len + OVER; al += 5) { const x = s.A.x + s.dir.x * al - q.A.x, z = s.A.z + s.dir.z * al - q.A.z, u = x * q.dir.x + z * q.dir.z, v = Math.abs(x * q.right.x + z * q.right.z); if (u > -OVER - 60 && u < q.len + OVER + 60 && v < q.W / 2 + s.W / 2 + MARG + 20) { lo = Math.min(lo, al); hi = Math.max(hi, al); } } if (hi < lo) continue; const n = Math.ceil((hi - lo) / clamp((hi - lo) / 70, 6, 20)); for (let i = 0; i <= n; i++) A.push(lo + (hi - lo) * i / Math.max(1, n)); }
    const m = clamp(Math.ceil(s.W / 8), 2, 8); s.cols = Array.from({ length: m + 1 }, (_, k) => -s.W / 2 + s.W * k / m);
  }
  A.sort((x, y) => x - y); s.st = A.filter((v, i) => !i || v - A[i - 1] > .5 || v === 0 || v === s.len); if (!s.joint) return;
  s.Y = s.st.map((al) => s.cols.map((sd) => { const x = s.A.x + s.dir.x * al + s.right.x * sd, z = s.A.z + s.dir.z * al + s.right.z * sd; return yOfMsl(x, z, runwayMsl(x, z) ?? level(s, al)); }));
}
// Kaplamanın o noktadaki yüksekliği (dünya y'si)
function top(s, al, sd) {
  const x = s.A.x + s.dir.x * al + s.right.x * sd, z = s.A.z + s.dir.z * al + s.right.z * sd; if (!s.joint || Math.abs(sd) > s.W / 2 + .01 || al < s.st[0] || al > s.st[s.st.length - 1]) return yOfMsl(x, z, runwayMsl(x, z) ?? level(s, al));
  let i = 1; while (i < s.st.length - 1 && s.st[i] < al) i++; const m = s.cols.length - 1, c = clamp((sd + s.W / 2) / s.W * m, 0, m), k = Math.min(m - 1, c | 0), g = c - k, f = (al - s.st[i - 1]) / (s.st[i] - s.st[i - 1] || 1), r = (R) => R[k] * (1 - g) + R[k + 1] * g; return r(s.Y[i - 1]) * (1 - f) + r(s.Y[i]) * f;
}
// back: öteki pist başından ölçülür (sayılar ve eşik çizgileri için)
function strip(s, w0, w1, a0, a1, lift, back) {
  grid(s); const P = [], T = [], I = [], X = back ? s.st.map((v) => s.len - v).reverse() : s.st, L = [a0, ...X.filter((v) => v > a0 + .3 && v < a1 - .3), a1], C = [w0, ...s.cols.filter((v) => v > w0 + .05 && v < w1 - .05), w1]; if (w1 - w0 > s.W + 60) C.splice(1, 0, (w0 - s.W / 2) / 2), C.splice(C.length - 1, 0, (w1 + s.W / 2) / 2); const n = C.length;
  for (const al of L) for (const sd of C) { const l = back ? s.len - al : al, q = back ? -sd : sd; P.push(s.A.x + s.dir.x * l + s.right.x * q, top(s, l, q) + lift, s.A.z + s.dir.z * l + s.right.z * q); T.push((sd - w0) / (w1 - w0), (al - a0) / (a1 - a0)); }
  for (let i = 0; i < L.length - 1; i++) for (let k = 0; k < n - 1; k++) { const a = i * n + k, b = a + n; I.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(T), 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function rng(s) { return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function concreteTex(aniso) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024; const x = c.getContext('2d'), R = rng(7);
  x.fillStyle = '#6d6b67'; x.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 26000; i++) { const v = 88 + R() * 46 | 0; x.fillStyle = `rgba(${v},${v},${v - 3},.22)`; x.fillRect(R() * 512, R() * 1024, 1 + R() * 3, 1 + R() * 3); }
  for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(30,30,30,${R() * .05})`; const w = 20 + R() * 120; x.fillRect(R() * 512, R() * 1024, w, w * 2); }
  x.strokeStyle = 'rgba(35,34,32,.5)'; x.lineWidth = 1.4; for (let i = 0; i <= 6; i++) { x.beginPath(); x.moveTo(i * 512 / 6, 0); x.lineTo(i * 512 / 6, 1024); x.stroke(); } for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(0, i * 128 + .5); x.lineTo(512, i * 128 + .5); x.stroke(); }
  // teker izi koyuluğu
  const g = x.createLinearGradient(0, 0, 512, 0); g.addColorStop(.3, 'rgba(20,20,20,0)'); g.addColorStop(.42, 'rgba(20,20,20,.25)'); g.addColorStop(.58, 'rgba(20,20,20,.25)'); g.addColorStop(.7, 'rgba(20,20,20,0)'); x.fillStyle = g; x.fillRect(0, 0, 512, 1024);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.wrapT = RepeatWrapping; t.anisotropy = aniso; return t;
}
function markTex(name, W, aniso, precision, L = 600) { // eşik + numara + nişan + temas bölgesi; 0..L m
  const px = 3.4, c = document.createElement('canvas'); c.width = W > 28 ? 512 : 256; c.height = W > 28 ? 2048 : 1024; const x = c.getContext('2d');
  const sx = c.width / W, sy = c.height / L; x.scale(sx, sy); x.fillStyle = 'rgba(236,235,228,.93)'; const r = (cx, y, w, h) => x.fillRect(W / 2 + cx - w / 2, L - y - h, w, h);
  const n = W > 55 ? 16 : W > 40 ? 12 : W > 28 ? 8 : W > 20 ? 6 : 4, bw = 1.75, nh = W > 28 ? 18 : W > 20 ? 14 : 9.5; for (let i = 0; i < n; i++) { const k = (i - (n - 1) / 2) * bw * 2; r(k + Math.sign(k) * 1, 6, bw, 45); }
  const num = name.replace(/[A-Z]/g, ''), lt = name.replace(/\d/g, ''); x.save(); x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  const txt = (t, y, h) => { x.save(); x.translate(W / 2, L - y); x.scale(1, 1.55); x.font = `700 ${h / 1.55 / .72}px Arial, sans-serif`; x.fillText(t, 0, 0); x.restore(); };
  if (lt) { txt(lt, 63, 18); txt(num, 90, 18); } else txt(num, 63, nh); x.restore();
  if (precision) { for (const s of [-1, 1]) { r(s * 14, 305, 6, 45); for (const [y, k] of [[152, 3], [457, 2]]) for (let i = 0; i < k; i++) r(s * (11 + i * 3.3), y, 1.8, 22); } }
  for (const s of [-1, 1]) r(s * (W / 2 - .8), 0, .9, L);
  for (let y = 120; y < L; y += 61) r(0, y, .9, 36);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = aniso; return t;
}
// Pistler yalnızca uçak yaklaşınca kurulur; kalabalık bölgelerde bellek dolmaz
export class Airports {
  constructor(aniso = 8) { this.aniso = aniso; this.conc = concreteTex(aniso); this.group = new Group(); this.points = new Group(); this.points.material = lightMat(); this.live = new Map(); this.flat = strips.map((s) => new Mesh(strip(s, -s.W / 2 - MARG, s.W / 2 + MARG, -OVER, s.len + OVER, -.12))); }
  update(p) {
    let built = 0; strips.forEach((s, i) => { const d = Math.hypot(p.x - (s.A.x + s.B.x) / 2, p.z - (s.A.z + s.B.z) / 2), o = this.live.get(i); if (!o && d < 24000 && (built < 3 || d < 4000)) { built++; const n = buildStrip(s, i, this.aniso, this.conc, this.points.material); this.live.set(i, n); this.group.add(n.group); this.points.add(n.points); } else if (o && d > 34000) { this.live.delete(i); this.group.remove(o.group); this.points.remove(o.points); o.points.geometry.dispose(); o.group.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); } }); } });
  }
}
function buildStrip(s, i, aniso, conc, mat) {
  const g = new Group(), lights = [];
  {
    const over = s.near.filter((q) => q.ap === s.ap && (q.W - s.W || q.len - s.len || strips.indexOf(s) - strips.indexOf(q)) > 0), cross = over.length > 0, lift = (cross ? .02 : .04) + (i % 9) * .002, t = conc.clone(); t.repeat.set(1, s.len / 46); t.needsUpdate = true;
    const base = new Mesh(strip(s, -s.W / 2, s.W / 2, 0, s.len, lift), new MeshBasicMaterial({ map: t, polygonOffset: true, polygonOffsetFactor: -1 - (cross ? 0 : 1), polygonOffsetUnits: -4 })); g.add(base);
    const sh = new Mesh(strip(s, -s.W / 2 - 7, s.W / 2 + 7, -60, s.len + 60, lift - .03), new MeshBasicMaterial({ color: 0x3a3a39, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -1 })); sh.renderOrder = -1; g.add(sh);
    const L = Math.min(600, s.len * .45), prec = !!s.lights;
    const m0 = new Mesh(strip(s, -s.W / 2, s.W / 2, 0, L, lift + .02), new MeshBasicMaterial({ map: markTex(s.names[0], s.W, aniso, prec, L), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })); m0.renderOrder = 2; g.add(m0);
    const m1 = new Mesh(strip(s, -s.W / 2, s.W / 2, 0, L, lift + .02, true), new MeshBasicMaterial({ map: markTex(s.names[1], s.W, aniso, prec, L), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })); m1.renderOrder = 2; g.add(m1);
    // orta bölüm: kenar + merkez çizgisi
    const white = new MeshBasicMaterial({ color: 0xe6e5de, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    // Kesişmede yalnızca büyük pistin çizgileri sürer
    const free = (a, b, sd) => { if (!cross) return [[a, b]]; const O = []; let st = null; for (let al = a; ; al = Math.min(b, al + 2)) { const x = s.A.x + s.dir.x * al + s.right.x * sd, z = s.A.z + s.dir.z * al + s.right.z * sd, hid = over.some((q) => { const dx = x - q.A.x, dz = z - q.A.z, u = dx * q.dir.x + dz * q.dir.z; return u > -2 && u < q.len + 2 && Math.abs(dx * q.right.x + dz * q.right.z) < q.W / 2 + 1; }); if (hid) { if (st !== null && al - st > 1) O.push([st, al - 2]); st = null; } else st ??= al; if (al >= b) { if (st !== null && b - st > 1) O.push([st, b]); return O; } } };
    for (const k of [-1, 1]) for (const [a, b] of free(L, s.len - L, k * (s.W / 2 - .8))) if (b - a > 1) g.add(new Mesh(strip(s, k * (s.W / 2 - .8) - .45, k * (s.W / 2 - .8) + .45, a, b, lift + .02), white));
    for (let y = L + 10; y < s.len - L - 36; y += 61) for (const [a, b] of free(y, y + 36, 0)) if (b - a > 1) g.add(new Mesh(strip(s, -.45, .45, a, b, lift + .02), white));
    const at = (al, sd, h) => { const x = s.A.x + s.dir.x * al + s.right.x * sd, z = s.A.z + s.dir.z * al + s.right.z * sd; return new Vector3(x, top(s, al, sd) + h, z); };
    for (let y = 0; y <= s.len; y += 60) for (const k of [-1, 1]) lights.push({ p: at(y, k * (s.W / 2 + 2), .5), c: y > s.len - 610 || y < 610 ? [1, .78, .4] : [1, .93, .8], s: 1 });
    for (let k = -9; k <= 9; k++) { const q = k / 9 * s.W / 2; lights.push({ p: at(-2, q, .4), c: [.15, 1, .35], s: 1, d: s.dir.clone().negate(), c2: [1, .1, .08] }); lights.push({ p: at(s.len + 2, q, .4), c: [.15, 1, .35], s: 1, d: s.dir.clone(), c2: [1, .1, .08] }); }
    if (s.lights) for (const e of [0, 1]) {                     // süzülme açısı ışıkları, solda
      const d = e ? s.dir.clone().negate() : s.dir.clone(), sd = e ? 1 : -1, A0 = e ? s.len : 0, sg = e ? -1 : 1;
      if (s.lights === 'papi') for (let k = 0; k < 4; k++) lights.push({ p: at(A0 + sg * 305, sd * (s.W / 2 + 15 + (3 - k) * 9), 1), s: 2.6, papi: 2.5 + k * .333, d });
      else for (const [al, ang] of [[230, 2.75], [440, 3.25]]) for (const k of [0, 1]) lights.push({ p: at(A0 + sg * al, sd * (s.W / 2 + 15 + k * 5), 1), s: 2.6, papi: ang, d });
    }
    if (s.lights) for (const e of [0, 1]) { const A0 = e ? s.len : 0, sg = e ? 1 : -1; for (let k = 1; k <= 7; k++) for (let j = -2; j <= 2; j++) lights.push({ p: at(A0 + sg * k * 61, j * 1.2, 1.2), c: [1, .95, .85], s: 1.2, d: e ? s.dir.clone() : s.dir.clone().negate(), c2: [0, 0, 0] }); }
  }
  // Işık noktaları: yön ve süzülme açısına göre renk
  const n = lights.length, P = new Float32Array(n * 3), C = new Float32Array(n * 3), C2 = new Float32Array(n * 3), Dv = new Float32Array(n * 3), Q = new Float32Array(n * 2);
  lights.forEach((l, i) => { P.set(l.p.toArray(), i * 3); C.set(l.c || [1, 1, 1], i * 3); C2.set(l.c2 || l.c || [1, 1, 1], i * 3); Dv.set(l.d ? l.d.toArray() : [0, 0, 0], i * 3); Q.set([l.s, l.papi || 0], i * 2); });
  const lg = new BufferGeometry(); lg.setAttribute('position', new BufferAttribute(P, 3)); lg.setAttribute('c1', new BufferAttribute(C, 3)); lg.setAttribute('c2', new BufferAttribute(C2, 3)); lg.setAttribute('dv', new BufferAttribute(Dv, 3)); lg.setAttribute('q', new BufferAttribute(Q, 2));
  const pts = new Points(lg, mat); pts.frustumCulled = false; pts.renderOrder = 5;
  return { group: g, points: pts };
}

function lightMat() {
  const lm = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uI: { value: 1 }, uH: { value: 1080 } },
    vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 c1,c2,dv; attribute vec2 q; varying vec3 vC; uniform float uH;
void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; float d=-mv.z; vec3 to=cameraPosition-position; vC=c1; float k=1.;
 if(dot(dv,dv)>.1){ float f=dot(normalize(to.xz),dv.xz); vC=(q.y>0.)?vC:mix(c2,c1,step(0.,-f)); if(q.y>0.){ float el=degrees(atan(to.y,length(to.xz))); vC=mix(vec3(1.,.06,.03),vec3(1.,.97,.9),smoothstep(q.y-.05,q.y+.05,el))*2.; k=step(.2,-f);} }
 float px=uH*.55/max(d,1.); gl_PointSize=clamp(px*.5*q.x,1.6,14.)*k; vC*=clamp(px*.5*q.x/1.6,.18,1.);
#include <logdepthbuf_vertex>
}`,
    fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vC; uniform float uI;
void main(){
#include <logdepthbuf_fragment>
 float r=length(gl_PointCoord-.5)*2.; float a=exp(-r*r*4.)*(1.-smoothstep(.8,1.,r)); gl_FragColor=vec4(vC*uI*a,a); }` });
  return lm;
}
