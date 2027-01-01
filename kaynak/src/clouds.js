// Bulutlar: kütüphanenin gölgelendiricisine eklenen ışık ve ince doku, katman biçimleri, rüzgârla sürüklenme
// ve uçağın bulut gölgesinde kalıp kalmadığını bulan işlemci tarafı örnekleyici.
import { Uniform, Vector3 } from 'three';
import { CloudLayer } from '@takram/three-clouds';
import { D2R, FT, GEOID, clamp, lerp, mslOf, smooth, worldToECEF } from './geo.js';
import { coverOf } from './weather.js';

// k: kütüphanenin hazır ayarı, s: bulut çözünürlüğü, fine: ikinci ince doku, sun: güneşe doğru adım, far: en uzak bulut (m)
export const CLOUDQ = {
  low: { k: 'low', s: .7, fine: 0, sun: 1, far: 8e4 },
  medium: { k: 'medium', s: 1, fine: .35, sun: 2, far: 1.2e5 },
  high: { k: 'medium', s: 1, fine: .4, sun: 3, far: 1.6e5 },
  ultra: { k: 'high', s: 1, fine: .45, sun: 3, far: 2e5 },
};
export function setupClouds(cl, q) {
  const Q = CLOUDQ[q], m = cl.cloudsPass.currentMaterial; cl.qualityPreset = Q.k; cl.resolution.scale = cl.baseS = Q.s; cl.haze = false; cl.lightShafts = false; cl.turbulence = q === 'ultra';
  cl.clouds.maxIterationCountToSun = Q.sun; cl.clouds.minSecondaryStepSize = 120; cl.clouds.maxRayDistance = Q.far; cl.skyLightScale = .55; cl.groundBounceScale = .6;
  m.uniforms.uGain = new Uniform(1.8); m.uniforms.uFine = new Uniform(Q.fine); let s = m.fragmentShader; const rp = (a, b) => { if (s.split(a).length !== 2) console.error('Cloud shader has changed:', a); else s = s.replace(a, () => b); };
  rp('uniform float powderScale;', 'uniform float powderScale; uniform float uGain;');
  rp('vec3 radiance = sunIrradiance * approximateMultipleScattering', 'vec3 radiance = uGain * sunIrradiance * approximateMultipleScattering');
  rp('uniform vec3 shapeDetailOffset;', 'uniform vec3 shapeDetailOffset; uniform float uFine;');
  rp('float detail = texture(shapeDetailTexture, detailPosition).r;', 'float detail = texture(shapeDetailTexture, detailPosition).r; if (uFine > 0. && mipLevel < .14) detail = mix(detail, texture(shapeDetailTexture, detailPosition * 3.73).r, uFine * (1. - mipLevel / .14));');
  m.fragmentShader = s; m.needsUpdate = true;
}
// Rapordaki kapalılığa göre biçim: az ve parçalı bulut dik kümeler, çok bulutlu geniş kümeler, kapalı hava düz tabaka
const FORM = [
  [.3, { height: 520, densityScale: .3, shapeAmount: 1, weatherExponent: 1.25, shapeAlteringBias: .22, coverageFilterWidth: .45 }],
  [.7, { height: 1000, densityScale: .35, shapeAmount: 1, weatherExponent: 1.2, shapeAlteringBias: .2, coverageFilterWidth: .45 }],
  [.9, { height: 750, densityScale: .32, shapeAmount: .95, weatherExponent: .9, shapeAlteringBias: .22, coverageFilterWidth: .5 }],
  [2, { height: 560, densityScale: .28, shapeAmount: .95, weatherExponent: .6, shapeAlteringBias: .35, coverageFilterWidth: .5 }],
];
export function setLayers(cl, w, gnd) {
  const L = cl.cloudLayers, base = gnd + GEOID, cs = [...w.clouds].sort((a, b) => a.ft - b.ft), low = cs.filter((c) => c.ft < 9000).slice(0, 2), hi = cs.find((c) => c.ft >= 9000); let cov = 0;
  for (let i = 0; i < 4; i++) L[i].copy(CloudLayer.DEFAULT);
  low.forEach((c, i) => { const k = coverOf(c.c); cov = Math.max(cov, k); L[i].set({ channel: 'rg'[i], altitude: base + c.ft * FT, shapeDetailAmount: 1, shadow: true, ...FORM.find((f) => k < f[0])[1] }); });
  if (hi) { cov = Math.max(cov, coverOf(hi.c) * .8); L[2].set({ channel: 'b', altitude: Math.min(base + hi.ft * FT, 9000), height: 500, densityScale: .004, shapeAmount: .4, shapeDetailAmount: 0, coverageFilterWidth: .5 }); }
  cl.hiSolo = !!hi && !low.length; cl.hiOn = !!hi;
  cl.coverage = cov ? lerp(.16, .62, cov) + (cov >= 1 ? .3 : cov > .7 ? .06 : 0) : 0; return cov;
}
// Yüksek ince tabakanın içindeyken ya da üstündeyken kütüphane, alttaki bulutları önceki karelerle yanlış hizalıyor: bulutlar uzuyor ve parıldıyordu.
// Uçak tabakaya yaklaştıkça tabaka incelir. Altta başka bulut yoksa iyice yükselince geri gelir.
export function fadeHigh(cl, msl) { if (!cl.hiOn) return; const L = cl.cloudLayers[2], h = msl + GEOID, a = L.altitude, f = Math.max(1 - smooth(a - 1600, a - 350, h), cl.hiSolo ? smooth(a + L.height + 500, a + L.height + 1800, h) : 0), d = .004 * f; if (Math.abs(L.densityScale - d) > 1e-6) L.densityScale = d; }
// Kütüphanedeki küp-küre eşlemesinin aynısı
function globeUv(p) {
  const l = p.length(), x = p.x / l, y = p.y / l, z = p.z / l, X = Math.abs(x), Y = Math.abs(y), Z = Math.abs(z), k = Math.max(X, Y, Z), a = x / k, b = y / k, c = z / k; let m;
  if (Y > X && Y > Z) m = b > 0 ? [-x, z] : [x, z]; else if (X > Y && X > Z) m = a > 0 ? [y, z] : [-y, z]; else m = c > 0 ? [x, y] : [x, -y];
  const m2 = [m[0] * m[0], m[1] * m[1]], q = -2 * m2[0] + 2 * m2[1] - 3, u = Math.sqrt(Math.max(0, 1.5 + m2[0] - m2[1] - .5 * Math.sqrt(Math.max(0, -24 * m2[0] + q * q)))) * (m[0] > 0 ? 1 : -1), v = Math.sqrt(6 / (3 - u * u)) * m[1];
  return [u * .5 + .5, v * .5 + .5];
}
const A = new Vector3(), B = new Vector3(), ec = (x, y, z, cl, t) => t.set(x, y, z).applyMatrix4(worldToECEF).add(cl.altitudeCorrection);
// Bulutlar raporlanan rüzgârla sürüklenir. Bulut yüksekliğinde rüzgâr yerdekinden yaklaşık 1,5 kat hızlı ve 20° sağa döner.
export function driftClouds(cl, w) {
  const D = 5000, o = globeUv(ec(0, 0, 0, cl, A)), e = globeUv(ec(D, 0, 0, cl, A)), n = globeUv(ec(0, 0, -D, cl, A)), sp = Math.max(1.5, w.wind * .5144 * 1.5), a = (w.windDir + 200) * D2R, vx = Math.sin(a) * sp / D, vn = Math.cos(a) * sp / D, R = cl.localWeatherRepeat;
  cl.localWeatherVelocity.set(-((e[0] - o[0]) * vx + (n[0] - o[0]) * vn) * R.x, -((e[1] - o[1]) * vx + (n[1] - o[1]) * vn) * R.y);
}
// Bir noktadan güneşe bakınca aradaki bulutun ne kadar ışık geçirdiği (0..1)
export class CloudShade {
  constructor() { this.t = 0; this.to = 1; this.v = 1; this.inTo = 0; this.in = 0; this.hf = .5; }
  weather(r, t) { r.initTexture(t); const g = r.getContext(), h = r.properties.get(t).__webglTexture, n = t.image.width, m = t.image.height, old = g.getParameter(g.FRAMEBUFFER_BINDING), f = g.createFramebuffer(), d = new Uint8Array(n * m * 4); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, h, 0); if (g.checkFramebufferStatus(g.FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE) { g.readPixels(0, 0, n, m, g.RGBA, g.UNSIGNED_BYTE, d); this.W = { d, n, m }; } g.bindFramebuffer(g.FRAMEBUFFER, old); g.deleteFramebuffer(f); }
  shape(t) { this.S = { d: t.image.data, n: t.image.width }; }
  density(cl, L, p) {
    const hf = clamp((mslOf(p) + GEOID - L.altitude) / L.height, 0, 1); if (hf <= 0 || hf >= 1) return 0; const e = ec(p.x, p.y, p.z, cl, A), uv = globeUv(e), W = this.W, S = this.S, o = cl.localWeatherOffset, R = cl.localWeatherRepeat, fr = (x) => x - Math.floor(x);
    const tx = Math.floor(fr(uv[0] * R.x + o.x) * W.n) % W.n, ty = Math.floor(fr(uv[1] * R.y + o.y) * W.m) % W.m, w = (W.d[(ty * W.n + tx) * 4 + 'rgba'.indexOf(L.channel)] / 255) ** L.weatherExponent, b = clamp(hf ** L.shapeAlteringBias * 2 - 1, -1, 1), f = 1 - cl.coverage * (1 - b * b);
    let d = clamp((lerp(w, 1, L.coverageFilterWidth) - f) / L.coverageFilterWidth, 0, 1); if (d <= 0) return 0; B.copy(e).normalize(); e.addScaledVector(B, -o.length() * 2e4); const q = cl.shapeRepeat, s = cl.shapeOffset, i = ['x', 'y', 'z'].map((k) => Math.floor(fr(e[k] * q[k] + s[k]) * S.n) % S.n), sh = (1 - S.d[(i[2] * S.n + i[1]) * S.n + i[0]] / 255) * L.shapeAmount;
    d = clamp((d - sh) / Math.max(1e-3, 1 - sh), 0, 1); return clamp(d * 1.6, 0, 1) * L.densityScale * (.75 * hf + .25);
  }
  through(cl, pos, sun) {
    if (!this.W || !this.S || sun.y < .02) return 1; let tau = 0; const h = mslOf(pos) + GEOID, p = this._p ||= new Vector3();
    for (const L of cl.cloudLayers) { if (!L.shadow || !L.height) continue; const s0 = Math.max(0, (L.altitude - h) / sun.y), s1 = Math.min(s0 + 6000, (L.altitude + L.height - h) / sun.y); if (s1 <= s0) continue; const N = 10, ds = (s1 - s0) / N; for (let i = 0; i < N && tau < 12; i++) tau += this.density(cl, L, p.copy(pos).addScaledVector(sun, s0 + (i + .5) * ds)) * ds; }
    return Math.exp(-tau * .35);
  }
  // Kameranın içinde bulunduğu bulutun yoğunluğu ve buluttaki yüksekliği
  inside(cl, p) { let d = 0; if (this.W && this.S) for (const L of cl.cloudLayers) if (L.shadow && L.height) { const k = this.density(cl, L, p); if (k > d) { d = k; this.hf = clamp((mslOf(p) + GEOID - L.altitude) / L.height, 0, 1); } } return d; }
  update(dt, cl, pos, cam, sun, on) { if (!on) { this.to = 1; this.inTo = 0; } else if ((this.t -= dt) <= 0) { this.t = .12; this.to = this.through(cl, pos, sun); this.inTo = this.inside(cl, cam); } this.in = lerp(this.in, this.inTo, Math.min(1, dt * 5)); this.v = lerp(this.v, this.to, Math.min(1, dt * 3)); return this.v; }
}
// Kapalı havada uçak tabakanın altında mı (1) yoksa üstünde mi (0)
export function underDeck(cl, cov, msl) { if (cov <= .7) return 0; let u = 0; for (const L of cl.cloudLayers) if (L.shadow && L.height) u = Math.max(u, 1 - smooth(L.altitude + L.height * .35, L.altitude + L.height * .95, msl + GEOID)); return u; }
