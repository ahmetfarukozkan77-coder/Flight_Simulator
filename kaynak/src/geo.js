import { Matrix4, Vector3 } from 'three';
import { DECL, IS_PIT, REGION, geoid } from './region.js';
// Dünya ekseni: X = doğu, Y = yukarı, Z = güney. Orijin seçilen bölgenin merkezi, Y=0 deniz seviyesi.
export const LAT0 = REGION.lat, LON0 = REGION.lon;
export const GEOID = IS_PIT ? -33.6 : geoid(LAT0, LON0);            // elipsoit - deniz seviyesi farkı (m)
export const FT = 0.3048, KT = 0.514444, D2R = Math.PI / 180, R2D = 180 / Math.PI;
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F);
export function llhToEcef(lat, lon, h, t = new Vector3()) {
  const p = lat * D2R, l = lon * D2R, s = Math.sin(p), c = Math.cos(p), N = A / Math.sqrt(1 - E2 * s * s);
  return t.set((N + h) * c * Math.cos(l), (N + h) * c * Math.sin(l), (N * (1 - E2) + h) * s);
}
const sp = Math.sin(LAT0 * D2R), cp = Math.cos(LAT0 * D2R), sl = Math.sin(LON0 * D2R), cl = Math.cos(LON0 * D2R);
export const E = new Vector3(-sl, cl, 0), N = new Vector3(-sp * cl, -sp * sl, cp), U = new Vector3(cp * cl, cp * sl, sp);
export const worldToECEF = new Matrix4().makeBasis(E, U, N.clone().negate()).setPosition(llhToEcef(LAT0, LON0, GEOID));
export const ecefToWorld = worldToECEF.clone().invert();
// ECEF ~6.4e6 m; JS sayıları çift duyarlıklı olduğu için burada kayıp yok.
const o = llhToEcef(LAT0, LON0, GEOID), d = new Vector3();
export function llToWorld(lat, lon, msl, t = new Vector3()) {
  llhToEcef(lat, lon, msl + GEOID, d).sub(o);
  return t.set(d.dot(E), d.dot(U), -d.dot(N));
}
export function worldToLL(v) { // yinelemeli, bölgesel doğruluk < 1 cm
  let lat = LAT0 - v.z / 111035, lon = LON0 + v.x / (111320 * Math.cos(LAT0 * D2R));
  const t = new Vector3();
  for (let i = 0; i < 4; i++) {
    llToWorld(lat, lon, 0, t);
    lat -= (v.z - t.z) / 111035; lon += (v.x - t.x) / (111320 * Math.cos(lat * D2R));
  }
  return { lat, lon };
}
const W0 = 1 - E2 * Math.sin(LAT0 * D2R) ** 2, RN = A / Math.sqrt(W0), RM = A * (1 - E2) / W0 ** 1.5;   // bu enlemde doğu-batı ve kuzey-güney eğrilik yarıçapı
export const mslOf = (v) => v.y + v.x * v.x / (2 * RN) + v.z * v.z / (2 * RM);
export const yOfMsl = (x, z, msl) => msl - x * x / (2 * RN) - z * z / (2 * RM);
export const curvGLSL = `float mslAt(vec3 p){ return p.y+p.x*p.x*${(1 / (2 * RN)).toExponential(6)}+p.z*p.z*${(1 / (2 * RM)).toExponential(6)}; }`;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const wrap360 = (a) => ((a % 360) + 360) % 360;
export const wrap180 = (a) => ((a + 540) % 360) - 180;
export const MAGVAR = IS_PIT ? 9 : -DECL;               // batı sapması: manyetik = gerçek + 9
