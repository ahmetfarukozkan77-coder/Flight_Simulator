// Teker ve fren sesleri, hepsi hesapla üretilir. Gerçek inişte uzun bir araba frenine benzer çığlık yoktur: her tekerlek değdiğinde
// 0,2 saniyelik kısa bir lastik cıvıltısı ve amortisörün tok vuruşu duyulur. Fren ise tiz değil, hıza bağlı boğuk bir sürtünme ve titremedir.
import { clamp } from './geo.js';
import { plane } from './planes.js';
const TP = Math.PI * 2, rnd = () => Math.random() * 2 - 1;
// Frekansı zamanla değişen iki kutuplu süzgeç
const reso = (r) => { let a = 0, b = 0; return (x, f, bw) => { const q = Math.exp(-Math.PI * bw / r), y = x * (1 - q) + 2 * q * Math.cos(TP * f / r) * a - q * q * b; b = a; a = y; return y; }; };
const norm = (d, p) => { let m = 1e-9; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] *= p / m; };
const loopEnd = (d, n) => { const N = d.length - n; for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * Math.sqrt(k) + d[N + i] * Math.sqrt(1 - k); } return N; };     // döngü uzunluğunu verir
// Lastik dönmeye başlarken kayar: kayma hızı düştükçe ses pesleşip biter. Tek nota değil, pürüzlü ve geniş bantlı
export function chirp(d, r, f0) {
  const A = [reso(r), reso(r), reso(r), reso(r)], J = [0, 0, 0]; let am = 1, lp = 0; for (let i = 0; i < d.length; i++) {
    const t = i / r, w = rnd(), s = Math.max(0, 1 - t / .2); for (let k = 0; k < 3; k++) J[k] += (rnd() * .9 - J[k]) * 90 / r * 6; am += (1 + rnd() * 2.2 - am) * 140 / r; const g = f0 * (.72 + .5 * s);
    const y = A[0](w, g * (1 + J[0] * .1), 120) * 1.5 + A[1](w, g * 1.52 * (1 + J[1] * .1), 190) + A[2](w, g * 2.3 * (1 + J[2] * .12), 420) * .6 + A[3](w, g * .5, 260) * .32; lp += (w - lp) * .18;
    d[i] = (y * 3 + lp * .22) * am * Math.min(1, t / .006) * (t < .07 ? 1 : Math.exp(-(t - .07) / .038)); } norm(d, .9);
}
// Amortisörün sıkışması: gövdeye yayılan tok vuruş, ardından panelin ve dolapların hafif tıkırtısı
export function thump(d, r, f0, rattle) {
  const H = reso(r), B = reso(r); let p = 0, lp = 0, hit = 0, e = 0; for (let i = 0; i < d.length; i++) {
    const t = i / r, w = rnd(); p += TP * f0 * (.62 + .55 * Math.exp(-t / .05)) / r; lp += (w - lp) * .035; if (i > hit) { e = Math.exp(-t / .16) * (.3 + Math.random()); hit = i + r * (.006 + Math.random() * (.02 + t * .09)); } e *= 1 - 260 / r;
    d[i] = Math.sin(p) * Math.exp(-t / .1) + lp * 7 * Math.exp(-t / .07) + H(w * Math.exp(-t / .05), f0 * 2.7, 30) * 2.2 + B(w * e, 1900, 700) * rattle; d[i] = Math.tanh(d[i] * 1.2) * Math.min(1, t / .004) * Math.min(1, (d.length - i) / (r * .03)); } norm(d, .9);
}
// Fren: disklerin boğuk sürtünmesi; kavrama her an biraz değiştiği için düzensiz titrer
export function brake(d, r) {
  const A = reso(r), B = reso(r), C = reso(r), D = reso(r); let m = 1, to = 1, nx = 0, a = 0, b = 0; for (let i = 0; i < d.length; i++) {
    const w = rnd(); if (i > nx) { to = .55 + Math.random() * .9; nx = i + r * (.04 + Math.random() * .16); } m += (to - m) * 22 / r; a += (w - a) * .02; b += (rnd() - b) * .004;
    d[i] = (A(w, 52, 26) * .8 + B(w, 125, 70) * 1.5 + C(w, 270, 190) * 2.2 + D(w, 590, 420) * 2 + a * .15) * m * (1 + b * 5); }
}
// Durmak üzereyken karbon frenin hafif inlemesi: perdesi ve gürlüğü gezinen, pürüzlü, çok kısık bir ses
export function moan(d, r) {
  let p = 0, f = 1, ft = 1, m = 0, mt = 1, nx = 0, l = 0; for (let i = 0; i < d.length; i++) {
    if (i > nx) { ft = 1 + rnd() * .07; mt = Math.random() < .25 ? .1 : .4 + Math.random() * .6; nx = i + r * (.07 + Math.random() * .25); } f += (ft - f) * 9 / r; m += (mt - m) * 16 / r; l += (rnd() - l) * .05; p += TP * 196 * f * (1 + l * .12) / r;
    d[i] = (Math.sin(p) + .55 * Math.sin(2 * p + .7) + .3 * Math.sin(3 * p + 2) + .16 * Math.sin(5 * p) + l * 1.6) * m; }
}
// Hava freni kolu teker değince motorla geriye gider: kısa vızıltı ve tık
export function lever(d, r) {
  const A = reso(r), B = reso(r); let p = 0; for (let i = 0; i < d.length; i++) { const t = i / r, on = Math.min(1, t / .03) * (t < .62 ? 1 : Math.exp(-(t - .62) / .012)), w = rnd(), k = Math.max(0, t - .64); p += TP * (128 + 14 * Math.min(1, t * 5)) / r; d[i] = on * (A(((p / TP) % 1) * 2 - 1 + w * .5, 830, 300) * .8 + Math.sin(p * 2) * .1) + (t > .64 ? B(w * Math.exp(-k / .005), 1250, 200) * 6 * Math.exp(-k / .03) : 0); } norm(d, .8);
}
export class Gear {
  constructor(a) {
    this.a = a; const x = a.ctx, r = x.sampleRate, mk = (T, f, l) => { const t = new Float32Array(T * r | 0); f(t, r); let N = t.length; if (l) { N = loopEnd(t, r * .4 | 0); const q = t.subarray(0, N); norm(q, .9); } const b = x.createBuffer(1, N, r); b.copyToChannel(t.subarray(0, N), 0); return b; };
    this.B = { chJ: [0, 1, 2].map(() => mk(.34, (d) => chirp(d, r, 640))), chP: [0, 1, 2].map(() => mk(.28, (d) => chirp(d, r, 980))), thJ: [0, 1].map(() => mk(.9, (d) => thump(d, r, 47, 1.1))), thP: [0, 1].map(() => mk(.5, (d) => thump(d, r, 82, .7))), lev: [mk(.8, (d) => lever(d, r))] };
    const loop = (b) => { const s = x.createBufferSource(), g = x.createGain(), f = x.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2500; s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(f).connect(g).connect(a.sfx); s.start(); return { s, g, f }; }; this.br = loop(mk(5.4, (d) => brake(d, r), 1)); this.mo = loop(mk(4.4, (d) => moan(d, r), 1)); this.w = null; this.off = [0, 0, 0];
  }
  play(k, v, rate, cut, at = 0) { const x = this.a.ctx, L = this.B[k], s = x.createBufferSource(), g = x.createGain(), f = x.createBiquadFilter(); s.buffer = L[Math.random() * L.length | 0]; s.playbackRate.value = rate * (.94 + Math.random() * .12); g.gain.value = v; f.type = 'lowpass'; f.frequency.value = cut; s.connect(f).connect(g).connect(this.a.sfx); s.start(x.currentTime + at); }
  update(S, c, cockpit, active) {
    const x = this.a.ctx, t = x.currentTime, dt = clamp(t - (this.t ?? t), 0, .2); this.t = t; const jet = plane.jet, big = jet && !plane.fj, w = S.wow ? [!!S.wow[0], !!S.wow[1], !!S.wow[2]] : null, to = (p, v, k = .09) => p.setTargetAtTime(v, t, k);
    if (active && w && this.w) for (let i = 0; i < 3; i++) {
      if (!w[i]) { this.off[i] += dt; continue; } const o = this.off[i]; this.off[i] = 0; if (this.w[i] || o < .2) continue;
      const v = i ? clamp(Math.abs(this.vz || 0) / 520, .18, 1) : clamp(.16 + Math.abs(S.qr || 0) * 2, .16, .45), K = big ? 'J' : 'P', rt = jet && !big ? .8 : 1, n = i && this.hit && t - this.hit < .12 ? .03 + Math.random() * .06 : 0; if (i) this.hit = t;   // iki ana teker hiçbir zaman tam aynı anda değmez
      this.play('th' + K, v * (cockpit ? .95 : .45) * (n ? .6 : 1), rt, cockpit ? 2600 : 700, n);
      if (o > 1.2 && S.paved && S.gs > (jet ? 60 : 28)) this.play('ch' + K, (.35 + .65 * v) * (i ? 1 : .6) * (cockpit ? (big ? .14 : jet ? .16 : .26) : .55), rt, cockpit ? (big ? 1100 : 2200) : 7000, .004 + n);
    }
    if (w) { if (!w[1] && !w[2]) this.vz = S.fpm; this.w = w; } if (c.autoSp && !this.sp && big && cockpit && active) this.play('lev', .16, 1, 3000, .15); this.sp = c.autoSp;
    const on = S.ground && active ? 1 : 0, b = on * Math.max(c.brakeL || 0, c.brakeR || 0, c.parking ? 1 : 0), v = S.gs, g = clamp(v / (jet ? 90 : 40), 0, 1), run = clamp(v / 4, 0, 1);
    to(this.br.g.gain, b * run * (.1 + .9 * g ** .7) * (cockpit ? (jet ? .34 : .3) : .22)); to(this.br.s.playbackRate, .72 + .5 * g); to(this.br.f.frequency, (cockpit ? 420 : 800) + 900 * g);
    const n = big ? clamp((v - 1) / 3, 0, 1) * clamp((17 - v) / 9, 0, 1) : clamp((v - .6) / 2, 0, 1) * clamp((9 - v) / 5, 0, 1); to(this.mo.g.gain, b * n * (cockpit ? .035 : .07), .15); to(this.mo.s.playbackRate, (big ? 1 : 2.1) * (.86 + .02 * v));
  }
}
