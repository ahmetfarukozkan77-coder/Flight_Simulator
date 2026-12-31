// Yer yüzeyinin yönü yükseklik verisinden. 3B harita her karede ayrı ayrıntıda gelir; alçak güneşte karoların küçük eğim farkları
// kare kare gölge gibi görünüyordu. Yakındaki ve dik yüzeyler (binalar) dışında ışık bu kesintisiz yüzeye göre hesaplanır.
import { DataTexture, LinearFilter, RGFormat, UnsignedByteType, Vector3 } from 'three';
import { worldToLL } from './geo.js';
import { elevData, llToPx } from './terrain.js';
const nap = () => new Promise((r) => setTimeout(r));
export const flatTex = () => { const t = new DataTexture(new Uint8Array([128, 128]), 1, 1, RGFormat, UnsignedByteType); t.needsUpdate = true; return t; };
// S: kenar (m), n: çözünürlük, z: yükseklik karosu düzeyi
export async function slopes(cx, cz, S, n, z) {
  const K = 16, A = new Float64Array((K + 1) ** 2), B = A.slice(); for (let j = 0; j <= K; j++) for (let i = 0; i <= K; i++) { const l = worldToLL({ x: cx + (i / K - .5) * S, y: 0, z: cz + (j / K - .5) * S }), [a, b] = llToPx(l.lat, l.lon, z); A[j * (K + 1) + i] = a; B[j * (K + 1) + i] = b; }
  const X0 = Math.floor(Math.min(...A) / 256), X1 = Math.floor(Math.max(...A) / 256), Y0 = Math.floor(Math.min(...B) / 256), Y1 = Math.floor(Math.max(...B) / 256), W = X1 - X0 + 1, D = new Array(W * (Y1 - Y0 + 1)).fill(null), J = []; let ok = 0;
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) J.push(elevData(z, x, y).then((h) => { D[(y - Y0) * W + x - X0] = h; ok++; }, () => {})); await Promise.all(J); if (!ok) throw new Error('no elevation data');
  const px = (x, y) => { const h = D[((y >> 8) - Y0) * W + (x >> 8) - X0]; return h ? h[(y & 255) * 256 + (x & 255)] : 0; }, at = (x, y) => { x -= .5; y -= .5; const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, c = (p, q) => px(Math.max(X0 * 256, Math.min(X1 * 256 + 255, p)), Math.max(Y0 * 256, Math.min(Y1 * 256 + 255, q))); return (c(i, j) * (1 - a) + c(i + 1, j) * a) * (1 - b) + (c(i, j + 1) * (1 - a) + c(i + 1, j + 1) * a) * b; };
  const H = new Float32Array(n * n), m = K + 1; for (let j = 0, q = 0; j < n; j++) { const v = (j + .5) / n * K, y = Math.min(K - 1, v | 0), b = v - y; for (let i = 0; i < n; i++, q++) { const u = (i + .5) / n * K, x = Math.min(K - 1, u | 0), a = u - x, k = y * m + x, f = (M) => (M[k] * (1 - a) + M[k + 1] * a) * (1 - b) + (M[k + m] * (1 - a) + M[k + m + 1] * a) * b; H[q] = at(f(A), f(B)); } if (j % 48 === 47) await nap(); }
  const o = new Uint8Array(n * n * 2), g = S / n; for (let j = 0, q = 0; j < n; j++) { for (let i = 0; i < n; i++, q++) { const l = i ? q - 1 : q, r = i < n - 1 ? q + 1 : q, t = j ? q - n : q, d = j < n - 1 ? q + n : q, dx = (H[r] - H[l]) / ((r - l) * g), dz = (H[d] - H[t]) / ((d - t) / n * g), k = 1 / Math.hypot(dx, 1, dz); o[q * 2] = Math.round((-dx * k * .5 + .5) * 255); o[q * 2 + 1] = Math.round((-dz * k * .5 + .5) * 255); } if (j % 96 === 95) await nap(); }
  const t = new DataTexture(o, n, n, RGFormat, UnsignedByteType); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return { t, c: new Vector3(cx, cz, S), a: 0 };
}
// Uçağı izleyen iki kademe: yakında 24 km (24 m/piksel), uzakta 200 km (~200 m/piksel)
export class Slopes {
  constructor() { this.L = [{ S: 24000, n: 1024, z: 12 }, { S: 200000, n: 1024, z: 9 }]; this.v = 0; }
  update(p) { const now = performance.now(); for (const l of this.L) { const c = l.m?.c; if (l.busy || now < (l.next || 0) || (c && !l.old && Math.hypot(c.x - p.x, c.y - p.z) < l.S * .2)) continue; l.busy = true; const e = this.v, k = l.S / 16; slopes(Math.round(p.x / k) * k, Math.round(p.z / k) * k, l.S, l.n, l.z).then((m) => { if (e !== this.v) { m.t.dispose(); return; } l.m?.t.dispose(); l.m = m; l.old = false; }, () => { l.next = performance.now() + 20000; }).finally(() => { l.busy = false; }); } }
  // Orijin taşındı: eldeki doku yeni eksende döndürülerek kullanılmaya devam eder, yenisi arkada hazırlanır
  move(f) { this.v++; for (const l of this.L) { l.old = true; if (l.m) turn(l.m, f); } }
}
// Eski eksendeki bir dokunun merkezi ve açısı yeni eksende. f: { p(x, z) → [x, z], a: dönüş }
export const turn = (m, f) => { const [x, z] = f.p(m.c.x, m.c.y); m.c.x = x; m.c.y = z; m.a = (m.a || 0) + f.a; };
