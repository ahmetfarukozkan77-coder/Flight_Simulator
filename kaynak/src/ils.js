// Aletli iniş (ILS): seçili varış pistinden yatay (localizer) ve dikey (glideslope) sapma.
// Verici konumları varsayımdır: localizer pistin uzak ucunun 300 m gerisinde, glideslope eşikten 300 m içeride (rota kareleriyle aynı nokta).
import { FT, R2D, clamp } from './geo.js';
import { plane } from './planes.js';
export const LOC = 2.5, GS = .7, SLOPE = 3;                    // tam sapma (derece) ve süzülüş açısı
const BACK = 300, AIM = 300, NM = 1852;
// o.loc: +1 = pist ekseni sağda (sağa uç). o.gs: +1 = süzülüş hattı yukarıda (yüksel). locOk / gsOk: sinyal var mı
export function ils(S, rw, o) {
  o.rw = rw || null; o.locOk = o.gsOk = false; o.loc = o.gs = 0; if (!rw) return o;
  const x = S.pos.x - rw.thr.x, z = S.pos.z - rw.thr.z, d = -(x * rw.dir.x + z * rw.dir.z), off = x * rw.right.x + z * rw.right.z;      // d: eşiğe kalan, off: eksenin sağı
  const L = d + rw.len + BACK, dl = Math.hypot(L, off), a = Math.atan2(off, L) * R2D; o.dme = Math.hypot(d, off) / NM; o.crs = rw.mag;
  o.locOk = L > 0 && dl < 18 * NM && Math.abs(a) < (dl < 10 * NM ? 35 : 10); if (o.locOk) o.loc = -a / LOC;
  const q = d + AIM, e = Math.atan2((S.msl - plane.sit - rw.elevFt) * FT, Math.hypot(q, off)) * R2D; o.gsOk = o.locOk && q > 30 && q < 10 * NM && Math.abs(a) < 8 && e > SLOPE * .3 && e < SLOPE * 1.75; if (o.gsOk) o.gs = (SLOPE - e) / GS;
  return o;
}
export const full = (v) => clamp(v, -1, 1);
