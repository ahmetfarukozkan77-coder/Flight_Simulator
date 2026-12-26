// Anahtarsız yedek harita: USGS hava fotoğrafı (kamu malı) + açık yükseklik verisi.
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, SRGBColorSpace, Texture, LinearMipmapLinearFilter, Vector3 } from 'three';
import { llToWorld, yOfMsl, LAT0, LON0, D2R, R2D, worldToLL, mslOf } from './geo.js';
import { GND, runwayMsl } from './airport.js';
import { inUS, lowLand } from './region.js';
const lon2x = (l, z) => (l + 180) / 360 * 2 ** z, lat2y = (p, z) => (1 - Math.asinh(Math.tan(p * D2R)) / Math.PI) / 2 * 2 ** z;
const x2lon = (x, z) => x / 2 ** z * 360 - 180, y2lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * R2D;
const ZE = 13, GRID = 32, ZMIN = 10;
// ABD: USGS hava fotoğrafı. Dışarısı: Sentinel-2 uydu görüntüsü (10 m/piksel, en çok 14. düzey)
export const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
export const S2 = (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/${z}/${y}/${x}.jpg`, USGS = (z, x, y, b = '.') => LOCAL ? `${b}/tiles/img/${z}/${y}/${x}` : `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`;
// Oyun kendi sunucusuyla açıldıysa karolar oradan (önbellekli), bir web adresinden açıldıysa doğrudan kaynaktan gelir
const ELEV = (z, x, y, b = '.') => LOCAL ? `${b}/tiles/elev/${z}/${x}/${y}.png` : `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
export const tileUS = (z, x, y) => inUS(y2lat(y + .5, z), x2lon(x + .5, z));
export const wrapX = (x, z) => ((x % 2 ** z) + 2 ** z) % 2 ** z;
function decodeAny(b, la, lo) { // dünya geneli: imkânsız değerleri at, denizi sıfıra çek
  const c = new OffscreenCanvas(256, 256), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); const p = g.getImageData(0, 0, 256, 256).data, h = new Float32Array(65536), low = lowLand(la, lo);
  for (let i = 0; i < 65536; i++) h[i] = p[i * 4] * 256 + p[i * 4 + 1] + p[i * 4 + 2] / 256 - 32768; const bad = (v) => v > 8900 || v < -11500;
  for (let i = 0; i < 65536; i++) { const x = i & 255, l = x ? h[i - 1] : NaN, u = i > 255 ? h[i - 256] : NaN, r = x < 255 ? h[i + 1] : NaN, w = h[i]; if (bad(w)) { h[i] = l === l ? l : u === u ? u : r === r && !bad(r) ? r : 0; continue; } if (l === l && r === r && !bad(r) && Math.abs(w - l) > 900 && Math.abs(w - r) > 900 && (w > l) === (w > r)) h[i] = l; }
  for (let i = 0; i < 65536; i++) if (h[i] < 0 && !(low && h[i] > -440)) h[i] = 0; return h;
}
const nearPit = (la, lo) => Math.abs(la - 40.35) < 1 && Math.abs(lo + 79.95) < 1.3, decode = (b, z, x, y) => { const la = y2lat(y + .5, z), lo = x2lon(x + .5, z); return nearPit(la, lo) ? decodeElev(b) : decodeAny(b, la, lo); };
function decodeElev(b) { const c = new OffscreenCanvas(256, 256), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); const p = g.getImageData(0, 0, 256, 256).data, h = new Float32Array(65536); for (let i = 0; i < 65536; i++) h[i] = p[i * 4] * 256 + p[i * 4 + 1] + p[i * 4 + 2] / 256 - 32768; let ok = h.find((v) => v > 120 && v < 1300) ?? 300; for (let i = 0; i < 65536; i++) { if (h[i] > 120 && h[i] < 1300) ok = h[i]; else h[i] = i > 255 ? h[i - 256] : ok; } return h; } // kaynaktaki bozuk noktaları da düzeltir
const pts = new Map();
// Harita ekranı için tek nokta yüksekliği (MSL m)
export async function elevPoint(lat, lon, z = 13) { const fx = lon2x(lon, z) * 256, fy = lat2y(lat, z) * 256; return (await elevData(z, fx >> 8, fy >> 8))[(Math.floor(fy) & 255) * 256 + (Math.floor(fx) & 255)]; }
export const llToPx = (lat, lon, z) => [lon2x(lon, z) * 256, lat2y(lat, z) * 256];
export function elevData(z, x, y) { const k = `${z}/${wrapX(x, z)}/${y}`; let p = pts.get(k); if (!p) { p = fetch(ELEV(z, wrapX(x, z), y)).then((r) => { if (!r.ok) throw new Error('elevation ' + r.status); return r.blob(); }).then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).then((b) => decode(b, z, x, y)); pts.set(k, p); if (pts.size > 160) pts.delete(pts.keys().next().value); p.catch(() => pts.delete(k)); } return p; }
// Ağaç örtüsü için yer görüntüsü (tek karo)
export async function groundBitmap(z, x, y) { const us = tileUS(z, x, y), X = wrapX(x, z), r = await fetch(us ? USGS(z, X, y) : S2(z, X, y)); if (!r.ok) throw new Error('imagery ' + r.status); return createImageBitmap(await r.blob()); }
// Düşük iç çözünürlükte bile dokular ekran çözünürlüğüne göre seçilsin
export const mip = { value: 0 }; const mipFn = (s) => { s.uniforms.uMip = mip; s.fragmentShader = 'uniform float uMip;\n' + s.fragmentShader.replace('#include <map_fragment>', '#ifdef USE_MAP\n vec4 sampledDiffuseColor = texture2D( map, vMapUv, uMip ); diffuseColor *= sampledDiffuseColor;\n#endif'); }; export const sharpMap = (m) => { m.onBeforeCompile = mipFn; m.customProgramCacheKey = () => 'mip'; return m; };
export class FallbackTerrain {
  constructor(renderer, base = '.') { this.group = new Group(); this.nodes = new Map(); this.elev = new Map(); this.base = base; this.active = 0; this.queue = []; this.aniso = renderer.capabilities.getMaxAnisotropy(); this.maxZ = 16; this.loaded = 0; this.failed = 0; }
  async elevTile(x, y, ze = ZE) {
    const k = ze + '/' + x + '/' + y; let e = this.elev.get(k); if (e) return e.p;
    e = { d: null }; this.elev.set(k, e);
    e.p = this.img(ELEV(ze, wrapX(x, ze), y, this.base)).then((b) => { const h = decode(b, ze, x, y); e.d = h; return h; });
    return e.p;
  }
  async img(u) { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return createImageBitmap(await r.blob(), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
  elevAt(lat, lon, ZE = 13) { // yalnızca yüklü karolardan, çift doğrusal
    const fx = lon2x(lon, ZE) * 256 - .5, fy = lat2y(lat, ZE) * 256 - .5, x0 = Math.floor(fx), y0 = Math.floor(fy), a = fx - x0, b = fy - y0;
    const s = (x, y) => { const e = this.elev.get(ZE + '/' + (x >> 8) + '/' + (y >> 8)); return e?.d ? e.d[(y & 255) * 256 + (x & 255)] : null; };
    const p = s(x0, y0), q = s(x0 + 1, y0) ?? p, r = s(x0, y0 + 1) ?? p, t = s(x0 + 1, y0 + 1) ?? p; if (p === null) return null;
    return (p * (1 - a) + q * a) * (1 - b) + (r * (1 - a) + t * a) * b;
  }
  height(x, z) { const l = worldToLL({ x, y: 0, z }); return this.elevAt(l.lat, l.lon) ?? this.elevAt(l.lat, l.lon, 12) ?? this.elevAt(l.lat, l.lon, 11); }
  // Uçağın çevresindeki kök karolar; uçak ilerledikçe kayar
  root(cam) {
    const l = cam ? worldToLL(cam) : { lat: LAT0, lon: LON0 }, cx = Math.floor(lon2x(l.lon, ZMIN)), cy = Math.floor(lat2y(l.lat, ZMIN)), k = cx + '/' + cy; if (this.rootKey === k) return this.roots;
    const n = Math.min(4, Math.max(2, Math.ceil(70000 / (40075016 * Math.cos(l.lat * D2R) / 2 ** ZMIN)))), r = []; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const y = cy + j; if (y >= 0 && y < 2 ** ZMIN) r.push(this.node(ZMIN, cx + i, y, null)); } this.rootKey = k; return this.roots = r;
  }
  // Yer görüntüsü: bölgeye uygun kaynak, o da olmazsa yükseklikten düz renk
  async ground(z, x, y) {
    const us = tileUS(z, x, y), k = us ? 0 : Math.max(0, z - 14), f = 2 ** k, X = wrapX(x, z), u = us ? USGS(z, X, y, this.base) : S2(z - k, X >> k, y >> k);
    try { if (!k) return await this.img(u); const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); const b = await createImageBitmap(await r.blob()), w = b.width / f, o = await createImageBitmap(b, (X % f) * w, (y % f) * w, w, w, { resizeWidth: 256, resizeHeight: 256, resizeQuality: 'high', premultiplyAlpha: 'none' }); b.close(); return o; }
    catch (e) { if (us) throw e; if (!this.noImg) { this.noImg = true; console.warn('Could not load satellite imagery:', e.message); } const c = new OffscreenCanvas(4, 4), g = c.getContext('2d'); g.fillStyle = '#6d7356'; g.fillRect(0, 0, 4, 4); return createImageBitmap(c); }
  }
  node(z, x, y, parent) {
    const k = z + '/' + x + '/' + y; let n = this.nodes.get(k); if (n) return n;
    const lat = y2lat(y + .5, z), lon = x2lon(x + .5, z), c = llToWorld(lat, lon, GND - 51), size = 40075016 * Math.cos(lat * D2R) / 2 ** z;
    n = { z, x, y, c, size, parent, mesh: null, state: 0, used: 0 }; this.nodes.set(k, n); return n;
  }
  kids(n) { return n.k ??= [0, 1, 2, 3].map((i) => this.node(n.z + 1, n.x * 2 + (i & 1), n.y * 2 + (i >> 1), n)); }
  request(n, pr) { if (n.state) return; n.state = 1; n.pr = pr; this.queue.push(n); }
  // İnternet yoksa art arda denemek yerine giderek uzayan aralar verilir
  pump() { if (this.active >= 8 || !this.queue.length || performance.now() < (this.hold || 0)) return; this.queue.sort((a, b) => a.pr - b.pr); while (this.active < 8 && this.queue.length) { const n = this.queue.shift(); this.active++; this.build(n).then(() => { this.loaded++; this.bad = 0; n.state = 2; }, () => { this.failed++; n.state = 0; n.retry = performance.now() + 4000; if ((this.bad = (this.bad || 0) + 1) > 8) this.hold = performance.now() + Math.min(15000, 1000 * 1.5 ** (this.bad - 8)); }).finally(() => { this.active--; }); } }
  async build(n) {
    const { z, x, y } = n, need = [], ZE = Math.min(13, z + 1);
    const ex0 = Math.floor(x * 2 ** (ZE - z)), ex1 = Math.floor((x + 1) * 2 ** (ZE - z) - 1e-9 + (z >= ZE ? .02 : 0)), ey0 = Math.floor(y * 2 ** (ZE - z)), ey1 = Math.floor((y + 1) * 2 ** (ZE - z) - 1e-9 + (z >= ZE ? .02 : 0));
    for (let a = ex0; a <= ex1; a++) for (let b = ey0; b <= ey1; b++) need.push(this.elevTile(a, b, ZE).catch(() => { this.elev.delete(ZE + '/' + a + '/' + b); }));
    const [bmp] = await Promise.all([this.ground(z, x, y), ...need]);
    const G = GRID, V = (G + 3) * (G + 3), P = new Float32Array(V * 3), T = new Float32Array(V * 2), I = [], v = new Vector3(), skirt = n.size * .03 + 4;
    for (let j = -1, i = 0; j <= G + 1; j++) for (let k = -1; k <= G + 1; k++, i++) {
      const u = Math.min(1, Math.max(0, k / G)), w = Math.min(1, Math.max(0, j / G)), la = y2lat(y + w, z), lo = x2lon(x + u, z), edge = j < 0 || k < 0 || j > G || k > G;
      let h = this.elevAt(la, lo, ZE) ?? GND; llToWorld(la, lo, h, v);
      const rw = runwayMsl(v.x, v.z); if (rw !== null) llToWorld(la, lo, rw - .15, v);
      if (edge) v.y -= skirt;
      P[i * 3] = v.x - n.c.x; P[i * 3 + 1] = v.y - n.c.y; P[i * 3 + 2] = v.z - n.c.z; T[i * 2] = u; T[i * 2 + 1] = w;
    }
    const S = G + 3; for (let j = 0; j < S - 1; j++) for (let k = 0; k < S - 1; k++) { const a = j * S + k; I.push(a, a + S, a + 1, a + 1, a + S, a + S + 1); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('uv', new BufferAttribute(T, 2)); g.setIndex(I); g.computeBoundingSphere(); n.my = n.c.y + g.boundingSphere.center.y;
    const t = new Texture(bmp); t.flipY = false; t.colorSpace = SRGBColorSpace; t.anisotropy = Math.min(8, this.aniso); t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    const m = new Mesh(g, sharpMap(new MeshBasicMaterial({ map: t }))); m.position.copy(n.c); m.visible = false; m.matrixAutoUpdate = false; m.updateMatrix(); this.group.add(m); n.mesh = m;
  }
  update(cam, quality = 1) {
    const now = performance.now(); this.frame = (this.frame || 0) + 1; const show = [];
    const visit = (n) => {
      n.used = now; const d = Math.max(1, Math.hypot(cam.x - n.c.x, cam.y - (n.my ?? n.c.y), cam.z - n.c.z) - n.size * .55);
      if (n.state === 0 && !(n.retry > now)) this.request(n, d / n.size);
      if (n.z < this.maxZ && d < n.size * 1.9 * quality) {
        const k = this.kids(n); let ok = true;
        for (const c of k) { c.used = now; if (c.state !== 2) { ok = false; if (c.state === 0 && !(c.retry > now)) this.request(c, d / c.size); } }
        if (ok) { k.forEach(visit); return true; }
      }
      if (n.mesh) show.push(n);
    };
    this.root(cam).forEach(visit);
    for (const n of this.shown || []) if (n.mesh) n.mesh.visible = false; for (const n of show) n.mesh.visible = true; this.shown = show;
    this.pump();
    if (this.frame % 300 === 0) for (const [k, n] of this.nodes) if (n.mesh && now - n.used > 30000) { this.group.remove(n.mesh); n.mesh.geometry.dispose(); n.mesh.material.map.image.close?.(); n.mesh.material.map.dispose(); n.mesh.material.dispose(); n.mesh = null; n.state = 0; }
  }
  get pending() { return this.queue.length + this.active; }
}
