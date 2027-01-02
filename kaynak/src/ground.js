// Yer yüzeyinin yönü yükseklik verisinden. 3B harita her karede ayrı ayrıntıda gelir; alçak güneşte karoların küçük eğim farkları
// kare kare gölge gibi görünüyordu. Yakındaki ve dik yüzeyler (binalar) dışında ışık bu kesintisiz yüzeye göre hesaplanır.
import { DataTexture, LinearFilter, RGFormat, UnsignedByteType, Vector3 } from 'three';
import { GEOID, LAT0, LON0 } from './geo.js';
import { around, env, far, slopes } from './yer.js';
import YerWorker from './yer.worker.js?worker&inline';
const DIRECT = { around, far, slopes };
export const flatTex = () => { const t = new DataTexture(new Uint8Array([128, 128]), 1, 1, RGFormat, UnsignedByteType); t.needsUpdate = true; return t; };
// Hesap arka planda yapılır; işçi açılamazsa aynı hesap burada çalışır
let W = null, id = 0; const P = new Map(), drop = (e) => { console.warn('ground worker', e?.message); W = 0; for (const [, p] of P) p.no(new Error('ground worker stopped')); P.clear(); };
export function yer(k, a) {
  a.fr = { lat: LAT0, lon: LON0, gd: GEOID }; if (W === null) try { if (typeof OffscreenCanvas === 'undefined') W = 0; else { W = new YerWorker(); W.onmessage = ({ data: m }) => { const p = P.get(m.id); P.delete(m.id); m.e ? p?.no(new Error(m.e)) : p?.ok(m.r); }; W.onerror = drop; } } catch (e) { drop(e); }
  if (!W) return DIRECT[k](a); return new Promise((ok, no) => { P.set(++id, { ok, no }); W.postMessage({ id, k, a, env: { local: env.local, base: new URL('.', location.href).href.replace(/\/$/, '') } }); });
}
// Büyük dokular ekran kartına tek seferde gönderilince kare 0,1-0,2 sn bekliyordu; satır satır, karelere bölünerek gönderilir
let R = null; export const useGL = (r) => { R = r; };
export async function drip(t, fmt, type, perRow) {
  const { data, width: w, height: h } = t.image, n = Math.max(1, Math.floor(524288 / (perRow * data.BYTES_PER_ELEMENT))); if (!R) return t; t.source.dataReady = false; t.needsUpdate = true; R.initTexture(t); const g = R.getContext(), tx = R.properties.get(t).__webglTexture;
  for (let y = 0; y < h; y += n) { if (!R.properties.has(t) || R.properties.get(t).__webglTexture !== tx || g.isContextLost()) break; R.state.activeTexture(g.TEXTURE0); R.state.bindTexture(g.TEXTURE_2D, tx); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); g.pixelStorei(g.UNPACK_ALIGNMENT, 1); g.texSubImage2D(g.TEXTURE_2D, 0, 0, y, w, Math.min(n, h - y), g[fmt], g[type], data, y * perRow); R.state.unbindTexture(); await new Promise((ok) => requestAnimationFrame(ok)); }
  t.source.dataReady = true; return t;
}
async function slopeMap(cx, cz, S, n, z) { const { o } = await yer('slopes', { cx, cz, S, n, z }), t = new DataTexture(o, n, n, RGFormat, UnsignedByteType); t.minFilter = t.magFilter = LinearFilter; await drip(t, 'RG', 'UNSIGNED_BYTE', n * 2); return { t, c: new Vector3(cx, cz, S), a: 0 }; }
// Uçağı izleyen iki kademe: yakında 24 km (24 m/piksel), uzakta 200 km (~200 m/piksel)
export class Slopes {
  constructor() { this.L = [{ S: 24000, n: 1024, z: 12 }, { S: 200000, n: 1024, z: 9 }]; this.v = 0; }
  update(p) { const now = performance.now(); for (const l of this.L) { const c = l.m?.c; if (l.busy || now < (l.next || 0) || (c && !l.old && Math.hypot(c.x - p.x, c.y - p.z) < l.S * .2)) continue; l.busy = true; const e = this.v, k = l.S / 16; slopeMap(Math.round(p.x / k) * k, Math.round(p.z / k) * k, l.S, l.n, l.z).then((m) => { if (e !== this.v) { m.t.dispose(); return; } l.m?.t.dispose(); l.m = m; l.old = false; }, () => { l.next = performance.now() + 20000; }).finally(() => { l.busy = false; }); } }
  // Orijin taşındı: eldeki doku yeni eksende döndürülerek kullanılmaya devam eder, yenisi arkada hazırlanır
  move(f) { this.v++; for (const l of this.L) { l.old = true; if (l.m) turn(l.m, f); } }
}
// Eski eksendeki bir dokunun merkezi ve açısı yeni eksende. f: { p(x, z) → [x, z], a: dönüş }
export const turn = (m, f) => { const [x, z] = f.p(m.c.x, m.c.y); m.c.x = x; m.c.y = z; m.a = (m.a || 0) + f.a; };
