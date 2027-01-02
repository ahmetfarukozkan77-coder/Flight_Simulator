// Önden yükleme: Google haritasını yalnızca kameranın gördüğü yere göre değil, uçağın 10–30 sn sonra olacağı yere göre de ister.
// Diske kayıt yapılmaz; parçalar oturum boyunca bellekte durur. Ekranda görünen parçalar her zaman önce iner.
import { Euler, PerspectiveCamera, Vector3 } from 'three';
import { clamp } from './geo.js';
import { MOB } from './mob.js';
const h0 = (_, w) => Math.min(1500, w * .7);
// Kutu görüş alanında mı: önce çevreleyen küreyle bakılır, yalnızca kenarda kalanlarda kitaplığın kesin hesabı yapılır
const inside = (bv, fr) => { const o = bv.obb || bv.regionObb; if (!o || bv.sphere) return bv.intersectsFrustum(fr); let s = bv.ks; if (!s) { const P = o.points, c = new Vector3(); for (const p of P) c.addScaledVector(p, .125); let r = 0; for (const p of P) r = Math.max(r, c.distanceTo(p)); s = bv.ks = { c, r: r * 1.0001 + .01 }; } let all = true; for (const p of fr.planes) { const d = p.distanceToPoint(s.c); if (d < -s.r) return false; if (d < s.r) all = false; } return all || bv.intersectsFrustum(fr); };
export class Ahead {
  constructor(tiles) {
    this.t = tiles; this.cam = new PerspectiveCamera(70, 2, 5, 60000); this.on = false; this.side = 0; this.sT = 0; this.v = new Vector3(); this.e = new Euler(0, 0, 0, 'YXZ'); this.k = MOB ? .34 : .5; this.all = MOB ? 0 : .5; this.R = 60000; this.obs = null;
    // Karo yalnızca ön kamera için gerekiyorsa indirme ve açma kuyruğunda arkaya geçer (büyük sayı önce iner)
    tiles.calculateTileViewError = (tile, out) => {
      // Kitaplıktaki hesabın aynısı, ama her uzaklık ve görünürlük bir kez bulunur (karo taraması kareleri uzatmasın)
      const C = tiles.cameraInfo, n = tiles.cameras.length, I = C[0], bv = tile.engineData.boundingVolume, ge = tile.geometricError; let see = false, se = 0, sd = Infinity, me = 0, md = Infinity, d0 = 0, in0 = false;
      for (let i = 0; i < n; i++) { const d = bv.distanceToPoint(C[i].position), e = d === 0 ? Infinity : ge / (d * C[i].sseDenominator), v = inside(bv, C[i].frustum); if (i === 0) { d0 = d; in0 = v; } if (v) { see = true; if (e > se) se = e; if (d < sd) sd = d; } if (e > me) me = e; if (d < md) md = d; }
      out.inView = see; out.error = see ? se : me; out.distanceFromCamera = see ? sd : md;
      // Uçağın çevresi bakılmayan yönlerde de (yarım ayrıntıyla, uçuştan önce tam) hazır tutulur: arkaya dönünce boşluk görünmez
      if (I && this.all > .05) { const d = Math.max(1, d0); if (d < this.R || ge > 2500) { const e = ge / (d * I.sseDenominator) * this.all; if (!out.inView) { out.inView = true; out.error = e; out.distanceFromCamera = d; tile.round = true; } else { if (e > out.error) out.error = e; tile.round = false; } } }
      // Uçuş öncesi duraklar: karonun en yakın durağa göre ayrıntısı. Gereken karolar işaretlenir, bellek dolarsa en son onlar silinir
      if (I && this.obs) {
        let b = -1, bd = 1; for (const q of this.obs) { const d = Math.max(1, bv.distanceToPoint(q.p)), e = ge / d * q.k; if (e > b) { b = e; bd = d; } } const p = tile.parent, e = b / I.sseDenominator, f = bd * tiles.errorFalloffDensity; tile.oE = e - tiles.errorFalloff * (1 - Math.exp(-f * f)); if (bd < 40000 || ge > 2500) { if (!p || p.oE === undefined || p.oE > tiles.errorTarget) tile.keep = true; if (!out.inView || e > out.error) { const w = out.inView; out.inView = true; out.error = e; out.distanceFromCamera = bd; if (!w) { tile.aE = undefined; tile.priority = 1.4; return; } } }
      }
      if (!this.on || !I) { tile.priority = 3; tile.aE = undefined; tile.aF = true; return; }
      const p = tile.parent; if (p && p.aF === false) { tile.aF = false; tile.priority = out.inView ? 2 : 1; return; }
      const d = d0, f = d * tiles.errorFalloffDensity; tile.aE = d ? tile.geometricError / (d * I.sseDenominator) - tiles.errorFalloff * (1 - Math.exp(-f * f)) : Infinity; tile.aF = in0;
      // Bir karo ancak kardeşlerinin hepsi hazırken netleşir; bu yüzden ekran dışındaki kardeşler de aynı önceliği alır
      tile.priority = (tile.aF || p?.aF) && (!p || p.aE === undefined || p.aE > tiles.errorTarget) ? 3 : out.inView ? (tile.round ? 1.5 : 2) : 1;
      // Ekrandaki parçalardan önce en bulanık ve ekranın ortasına en yakın olanın ayrıntısı açılır. Anahtar üst parçadan gelir:
      // kardeşler birlikte biter ve görüntü hemen netleşir, yarım kalmış gruplar birikmez
      let w = 1; const o = bv.ks; if (in0 && o) { const q = I.position, n = I.frustum.planes[5].normal, x = o.c.x - q.x, y = o.c.y - q.y, z = o.c.z - q.z, l = Math.hypot(x, y, z); if (l > o.r) { const a = Math.max(0, Math.acos(clamp((x * n.x + y * n.y + z * n.z) / l, -1, 1)) - o.r / l); w = Math.max(.25, 1 / (1 + 6 * a * a)); } } else if (!in0) w = .25;
      tile.look = tile.aE * w; tile.key = p?.look ?? Infinity;
    };
    const lib = tiles.downloadQueue.libCb ||= tiles.downloadQueue.priorityCallback; tiles.downloadQueue.priorityCallback = tiles.parseQueue.priorityCallback = (a, b) => {
      const x = a.priority || 0, y = b.priority || 0; if (x !== y) return x > y ? 1 : -1;
      if (x === 3) { const u = a.internal.hasUnrenderableContent, v = b.internal.hasUnrenderableContent; if (u !== v) return u ? 1 : -1; const k = a.key, l = b.key; if (k !== l && k === k && l === l) return k > l ? 1 : -1; } return lib(a, b);
    };
  }
  // Artık gerekmeyen ama inmiş karolar açma sırasının sonuna geçer; yoksa yeni görünen yerlerin önünü tıkarlar
  stale() { const t = this.t; for (const k of t.loadingTiles) if (!t.lruCache.isUsed(k)) k.priority = 0; }
  // m: { pos, vel (m/sn), rate (dönüş, rad/sn), agl (m) }
  update(m, cam, w, h, cost = 0, ft = 16) {
    const t = this.t, on = !!m; if (on !== this.on) { this.on = on; if (!on) t.deleteCamera(this.cam); }
    if (!on) return; if (this.stopAt) { const c = this.cam, [d, h] = this.stopAt; c.position.copy(m.pos).add(this.v.set(Math.sin(m.hdg) * d, h, -Math.cos(m.hdg) * d)); c.quaternion.setFromEuler(this.e.set(-.2, -m.hdg, 0)); c.updateMatrixWorld(true); c.aspect = 2; c.updateProjectionMatrix(); t.setCamera(c); t.setResolution(c, h0(h, w), h0(h, w) / 2); return; }
    let sp = m.vel.length(); if (sp < 5) { m.vel.set(Math.sin(m.hdg), 0, -Math.cos(m.hdg)).multiplyScalar(5); sp = 5; } const now = performance.now(), q = t.stats, busy = q.queued + q.downloading + t.parseQueue.items.length, c = this.cam;
    // Hızlı uçakta daha uzağa bakılır. Kuyruk doluysa mesafe kısalır, boşsa uzar.
    const want = busy > 60 ? 9 : busy > 25 ? 16 : 26; this.T = this.T ? this.T + (want - this.T) * .04 : 12; const d = clamp(sp * this.T, 350, 4200), T = d / sp, a = clamp(m.rate * Math.min(T, 12), -1.2, 1.2) / 2, s = Math.sin(a), k = Math.cos(a);
    let yaw = Math.atan2(-m.vel.x, -m.vel.z) - a * 2; this.v.set(m.vel.x * k - m.vel.z * s, 0, m.vel.x * s + m.vel.z * k).multiplyScalar(d / sp);
    // Yol üstü hazırsa boş kalan hat, başını çevirince görünecek yanlara ve arkaya harcanır
    if (cost > 14) this.side = 0; else if (busy < 6) { if (now - this.sT > 1500) { this.sT = now; this.side = (this.side + 1) % 4; } } else if (busy > 40) this.side = 0;
    const g = this.side; if (g) { this.v.multiplyScalar(.12); yaw += [0, 1.5, Math.PI, -1.5][g]; } c.position.copy(m.pos).add(this.v); c.quaternion.setFromEuler(this.e.set(-.16, yaw, 0)); c.updateMatrixWorld(true);
    // Kare süresi uzunsa ileriyi daha az ayrıntıyla ister
    c.aspect = 2; c.updateProjectionMatrix(); t.setCamera(c); const k2 = ft > 45 ? .28 : cost > 14 || ft > 30 ? .36 : this.k; t.setResolution(c, h * k2 * 2, h * k2);
  }
}
