// Yol verisini (OpenStreetMap, vektör karo) sokak lambalarına, araçlara ve yerdeki ışık havuzuna çevirir. Uçuşu takmamak için ayrı iş parçacığında çalışır.
const T = new Map(), td = new TextDecoder();
const h2 = (x, y) => { let a = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); a = Math.imul(a ^ (a >>> 13), 1274126177); return ((a ^ (a >>> 16)) >>> 0) / 4294967296; };
// Vektör karo: yalnızca yol katmanı okunur
function lines(buf) {
  const b = new Uint8Array(buf); let p = 0; const vi = () => { let r = 0, s = 1, x; do { x = b[p++]; r += (x & 127) * s; s *= 128; } while (x & 128); return r; }, skip = (w) => { if (w === 0) vi(); else if (w === 1) p += 8; else if (w === 2) { const l = vi(); p += l; } else p += 4; }, str = () => { const l = vi(), s = td.decode(b.subarray(p, p + l)); p += l; return s; };
  const out = []; while (p < b.length) {
    const t = vi(); if (t >> 3 !== 3) { skip(t & 7); continue; } const e = vi() + p; let name = '', ext = 4096; const K = [], V = [], F = [];
    while (p < e) { const q = vi(), f = q >> 3; if (f === 1) name = str(); else if (f === 3) K.push(str()); else if (f === 4) { const ee = vi() + p; let v = null; while (p < ee) { const z = vi(); if (z >> 3 === 1) v = str(); else if (z >> 3 >= 4) v = vi(); else skip(z & 7); } V.push(v); } else if (f === 2) { const l = vi(); F.push(p, p + l); p += l; } else if (f === 5) ext = vi(); else skip(q & 7); }
    if (name === 'transportation') for (let i = 0; i < F.length; i += 2) {
      p = F[i]; const end = F[i + 1], A = {}; let type = 0, g = 0, ge = 0, id = 0; while (p < end) { const q = vi(), f = q >> 3; if (f === 1) id = vi(); else if (f === 2) { const n = vi() + p; while (p < n) { const k = vi(), v = vi(); A[K[k]] = V[v]; } } else if (f === 3) type = vi(); else if (f === 4) { const l = vi(); g = p; ge = p + l; p = ge; } else skip(q & 7); }
      if (type !== 2 || A.brunnel === 'tunnel') continue; let x = 0, y = 0, L = null; p = g; while (p < ge) { const c = vi(), n = c >> 3; if ((c & 7) === 7) continue; for (let k = 0; k < n; k++) { const a = vi(), d = vi(); x += (a % 2 ? -(a + 1) / 2 : a / 2); y += (d % 2 ? -(d + 1) / 2 : d / 2); if ((c & 7) === 1) { L = { c: A.class, b: A.brunnel === 'bridge', r: !!A.ramp, id: id || i, p: [] }; out.push(L); } L.p.push(x / ext, y / ext); } } }
    p = e; }
  return out;
}
// sınıf: [direk aralığı, yoldan uzaklık, parlaklık, yol genişliği, yoğunluğa katkı, renk eşikleri (amber, sıcak beyaz, nötr beyaz)]
const R = { motorway: [58, 15, 1.25, 26, 1, .5, .55, .84], trunk: [48, 11, 1.1, 20, 1, .46, .58, .85], primary: [44, 9, 1, 16, 1, .4, .62, .87], secondary: [46, 7.5, .85, 13, 1, .38, .68, .9], tertiary: [48, 7, .75, 11, 1, .36, .76, .93], minor: [56, 5.5, .55, 9, 1, .34, .84, .96], service: [85, 5, .38, 7, .45, .12, .34, .74] };
const COL = [[255, 142, 48], [255, 196, 122], [255, 228, 190], [206, 226, 255]];
function build(m) {
  const { z, x: tx, y: ty, gx, gz, el, en, c1, c2, car } = m, Ln = lines(m.buf).filter((l) => R[l.c]), S = m.size, N = 24, G = new Float32Array(N * N);
  const pos = (u, v, o) => { const a = Math.min(3.9999, Math.max(0, u * 4)), b = Math.min(3.9999, Math.max(0, v * 4)), i = a | 0, j = b | 0, s = u * 4 - i, t = v * 4 - j, q = j * 5 + i, f = (A) => (A[q] * (1 - s) + A[q + 1] * s) * (1 - t) + (A[q + 5] * (1 - s) + A[q + 6] * s) * t; o[0] = f(gx); o[1] = f(gz); return o; };
  const hgt = (u, v) => { const a = Math.min(en - 1.001, Math.max(0, u * (en - 1))), b = Math.min(en - 1.001, Math.max(0, v * (en - 1))), i = a | 0, j = b | 0, s = a - i, t = b - j, q = j * en + i; return (el[q] * (1 - s) + el[q + 1] * s) * (1 - t) + (el[q + en] * (1 - s) + el[q + en + 1] * s) * t; };
  // Yol yoğunluğu: kırsalda direk olmaz, şehirde her sokak aydınlıktır
  for (const l of Ln) { const w = R[l.c][4], P = l.p; for (let i = 2; i < P.length; i += 2) { const L = Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]), n = Math.max(1, Math.ceil(L * N * 2)); for (let k = 0; k < n; k++) { const f = (k + .5) / n, u = P[i - 2] + (P[i] - P[i - 2]) * f, v = P[i - 1] + (P[i + 1] - P[i - 1]) * f; if (u >= 0 && v >= 0 && u < 1 && v < 1) G[(v * N | 0) * N + (u * N | 0)] += L / n * w; } } }
  const cell = S / N / 1000, km = S / 1000 / cell / cell, D = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0, w = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (i + a >= 0 && j + b >= 0 && i + a < N && j + b < N) { const k = 1 / (1 + a * a + b * b); s += G[(j + b) * N + i + a] * k; w += k; } const r = s / w * km * (z < 12 ? 7 : z < 13 ? 1.25 : 1); const t = Math.min(1, Math.max(0, (r - 2.2) / 7)); D[j * N + i] = t * t * (3 - 2 * t); }
  const den = (u, v) => { const a = Math.min(N - 1.001, Math.max(0, u * N - .5)), b = Math.min(N - 1.001, Math.max(0, v * N - .5)), i = a | 0, j = b | 0, s = a - i, t = b - j, q = j * N + i; return (D[q] * (1 - s) + D[q + 1] * s) * (1 - t) + (D[q + N] * (1 - s) + D[q + N + 1] * s) * t; };
  const P = [], C = [], K = [], seg = [], cars = [], o = [0, 0], o2 = [0, 0], f8 = 2 ** (8 - z), put = (x, h, zz, c, I, r) => { P.push(x - gx[12], h - x * x * c1 - zz * zz * c2, zz - gz[12]); const q = .93 + .14 * h2(x * 3, zz * 7); C.push(Math.min(255, c[0] * q), Math.min(255, c[1]), Math.min(255, c[2] / q), Math.min(255, I * 110)); K.push(r * 255); };
  // Renk mahalleye göre değişir: komşu sokaklar çoğunlukla aynı tür lamba kullanır
  const tint = (u, v, r, id) => { const X = (tx + u) * f8, Y = (ty + v) * f8, a = h2(X * 90 | 0, Y * 90 | 0), b = h2((X * 240 + 7) | 0, (Y * 240 + 3) | 0), k = (a * .55 + b * .25 + h2(id, 17) * .2 - .5) * 1.75 + .5; return k < r[5] ? 0 : k < r[6] ? 1 : k < r[7] ? 2 : 3; };
  for (const l of Ln) {
    const r = R[l.c], Q = l.p; let L = 0; const A = [0]; for (let i = 2; i < Q.length; i += 2) { L += Math.hypot(Q[i] - Q[i - 2], Q[i + 1] - Q[i - 1]) * S; A.push(L); } if (L < 4) continue; const h0 = hgt(Q[0], Q[1]), h1 = hgt(Q[Q.length - 2], Q[Q.length - 1]);
    const at = (s, e) => { let i = 1; while (i < A.length - 1 && A[i] < s) i++; const f = (s - A[i - 1]) / (A[i] - A[i - 1] || 1), q = i * 2; e.u = Q[q - 2] + (Q[q] - Q[q - 2]) * f; e.v = Q[q - 1] + (Q[q + 1] - Q[q - 1]) * f; const x = Q[q] - Q[q - 2], y = Q[q + 1] - Q[q - 1], d = Math.hypot(x, y) || 1; e.nx = -y / d; e.ny = x / d; e.h = l.b ? Math.max(hgt(e.u, e.v), h0 + (h1 - h0) * s / L) : hgt(e.u, e.v); return e; }, e = {}, sp = r[0] * (l.r ? .8 : 1) * (z < 12 ? 1.8 : 1), id = l.id % 1e6 + (Q.length << 4);
    // Işık havuzu için yol parçaları
    if (z > 11) for (let i = 2; i < Q.length; i += 2) { const u = (Q[i] + Q[i - 2]) / 2, v = (Q[i + 1] + Q[i - 1]) / 2; if (u < -.02 || v < -.02 || u > 1.02 || v > 1.02) continue; const d = den(u, v) * (l.c === 'motorway' ? 1.2 : 1); if (d < .05) continue; pos(Q[i - 2], Q[i - 1], o); pos(Q[i], Q[i + 1], o2); seg.push(o[0], o[1], o2[0], o2[1], r[3], tint(u, v, r, id), Math.min(1, d) * r[2]); }
    for (let s = sp * h2(id, 3), n = 0; s < L; s += sp, n++) {
      at(s, e); if (e.u < 0 || e.v < 0 || e.u >= 1 || e.v >= 1) continue; const d = den(e.u, e.v), rn = h2(id + n * 31, n * 7 + 1); if (rn > .035 + .95 * d * (l.c === 'service' ? .8 : 1)) continue; const sd = l.c === 'minor' || l.c === 'service' ? 1 : n % 2 ? 1 : -1, j = r[1] * sd / S; pos(e.u + e.nx * j, e.v + e.ny * j, o); const c = COL[tint(e.u, e.v, r, id)], I = r[2] * (.8 + .4 * h2(n, id));
      put(o[0], e.h + (r[2] > .8 ? 11 : 7.5), o[1], c, I, h2(id * 3 + n, 11));
      // Ev, dükkân ve otopark ışıkları: yolun iki yanında sönük, dağınık noktalar
      if (z > 11 && d > .12 && (z > 12 || n % 3 === 0)) for (let k = 0; k < (l.c === 'service' ? 1 : 2); k++) { const q = h2(id + n * 13, k + 41); if (q > .62 * d) continue; const w = (r[1] + 13 + 38 * h2(n + k * 5, id + 9)) * (k ? 1 : -1) / S, a = (h2(id + k, n + 77) - .5) * sp / S; pos(e.u + e.nx * w - e.ny * a, e.v + e.ny * w + e.nx * a, o); const m2 = r[2] > .7, t = h2(n * 3 + k, id + 5); put(o[0], e.h + 3 + (m2 ? 6 * t : 0), o[1], m2 && t > .965 ? [255, 60, 40] : m2 && t > .94 ? [90, 150, 255] : m2 && t > .5 ? COL[3 - (t > .8)] : COL[1], (m2 ? .3 : .17) * (.5 + t), h2(id + n, k + 3)); }
    }
    // Akan trafik: kısa düz parçalarda gidip gelen araç ışıkları
    if (car && (l.c === 'motorway' || l.c === 'trunk' || l.c === 'primary') && L > 60) { const W = l.c === 'motorway' ? 105 : 190, B = {}; for (let s = 0; s < L - 40; s += 240) { const q = Math.min(L, s + 260); at(s, e); at(q, B); if (e.u < 0 || e.v < 0 || e.u >= 1 || e.v >= 1) continue; const d = den(e.u, e.v), n = Math.floor((q - s) / W * (.35 + .9 * d) + h2(id, s | 0)); for (let k = 0; k < n; k++) for (const g of [1, -1]) { if (l.c === 'motorway' && g < 0 && !l.r) continue; const j = (l.c === 'motorway' ? 0 : 2.4 * g) / S; pos(e.u + e.nx * j, e.v + e.ny * j, o); const ya = e.h + 1.2 - o[0] * o[0] * c1 - o[1] * o[1] * c2, xa = o[0], za = o[1]; pos(B.u + B.nx * j, B.v + B.ny * j, o); const yb = B.h + 1.2 - o[0] * o[0] * c1 - o[1] * o[1] * c2, a = [xa - gx[12], ya, za - gz[12]], b = [o[0] - gx[12], yb, o[1] - gz[12]]; cars.push(...(g > 0 ? a : b), ...(g > 0 ? b : a), (k + h2(id + k, s | 0)) / n, (l.c === 'motorway' ? 27 : 15) * (.85 + .3 * h2(k, id)) / (q - s)); } } }
  }
  // Sıraya göre dizilir: uzaktaki karoda yalnızca ilk bölüm çizilir
  const n = K.length, ord = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => K[a] - K[b]), p = new Float32Array(n * 3), c = new Uint8Array(n * 4), k = new Uint8Array(n); for (let i = 0; i < n; i++) { const q = ord[i]; k[i] = K[q]; for (let j = 0; j < 3; j++) p[i * 3 + j] = P[q * 3 + j]; for (let j = 0; j < 4; j++) c[i * 4 + j] = C[q * 4 + j]; }
  const r = { p, c, k, v: new Float32Array(cars) }; T.set(m.id, { seg: new Float32Array(seg), D, N, gx, gz, z }); return r;
}
// Yerdeki ışık havuzu: yollar lamba renginde, yumuşak kenarlı çizilir. Alfa kullanılmaz; yoğunluk ayrı gider.
function pool({ cx, cz, S, n, ids }) {
  const c = new OffscreenCanvas(n, n), g = c.getContext('2d'), k = n / S, dn = 128, d = new Uint8Array(dn * dn); g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.lineCap = 'round'; g.globalCompositeOperation = 'lighten'; const L = [[2.1, .16], [.85, .8]];
  for (const id of ids) { const t = T.get(id); if (!t) continue; for (const [w, a] of L) { let last = ''; for (let i = 0; i < t.seg.length; i += 7) { const s = t.seg, x0 = (s[i] - cx) * k + n / 2, y0 = (s[i + 1] - cz) * k + n / 2, x1 = (s[i + 2] - cx) * k + n / 2, y1 = (s[i + 3] - cz) * k + n / 2; if (Math.max(x0, x1) < -9 || Math.max(y0, y1) < -9 || Math.min(x0, x1) > n + 9 || Math.min(y0, y1) > n + 9) continue; const q = COL[s[i + 5]], f = Math.round(Math.min(1, s[i + 6]) * a * 16) / 16, st = `rgb(${q[0] * f | 0},${q[1] * f | 0},${q[2] * f | 0})`; if (st !== last) { g.strokeStyle = st; last = st; } g.lineWidth = Math.max(1.1, (s[i + 4] + 5) * k * w); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); } }
    const { gx, gz, D, N } = t, X0 = Math.min(...gx), X1 = Math.max(...gx), Z0 = Math.min(...gz), Z1 = Math.max(...gz), i0 = Math.max(0, Math.floor(((X0 - cx) / S + .5) * dn)), i1 = Math.min(dn - 1, Math.ceil(((X1 - cx) / S + .5) * dn)), j0 = Math.max(0, Math.floor(((Z0 - cz) / S + .5) * dn)), j1 = Math.min(dn - 1, Math.ceil(((Z1 - cz) / S + .5) * dn));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = ((i + .5) / dn - .5) * S + cx, z = ((j + .5) / dn - .5) * S + cz, u = (x - X0) / (X1 - X0), v = (z - Z0) / (Z1 - Z0); if (u < 0 || v < 0 || u >= 1 || v >= 1) continue; d[j * dn + i] = Math.max(d[j * dn + i], D[(v * N | 0) * N + (u * N | 0)] * 255); } }
  return { bmp: c.transferToImageBitmap(), d };
}
onmessage = ({ data: m }) => {
  try {
    if (m.t === 'tile') { const r = build(m); postMessage({ t: 'tile', id: m.id, ...r }, [r.p.buffer, r.c.buffer, r.k.buffer, r.v.buffer]); }
    else if (m.t === 'drop') T.delete(m.id); else if (m.t === 'pool') { const r = pool(m); postMessage({ t: 'pool', cx: m.cx, cz: m.cz, S: m.S, ...r }, [r.bmp, r.d.buffer]); }
  } catch (e) { postMessage({ t: 'err', id: m.id, k: m.t, e: String(e.stack || e) }); }
};
