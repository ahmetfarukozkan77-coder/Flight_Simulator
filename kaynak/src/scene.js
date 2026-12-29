// Ultra kalitede medevac varışındaki apron sahnesi: özgün, basit geometriyle yapılmış ambulans ve üç kişilik ekip.
// Dış sahneye konur, ışığını haritayla aynı yerden alır.
import { BoxGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, SphereGeometry } from 'three';
import { D2R, FT, llToWorld, yOfMsl } from './geo.js';
const M = (c) => new MeshBasicMaterial({ color: c });
export class Ambulance {
  constructor(world, q) {
    this.world = world; this.q = q; this.t = 0; this.n = 0; this.o = new Group(); this.G = []; this.mats = { w: M(0xd9dcda), g: M(0x1f7a55), d: M(0x14181a), s: M(0x6f767a), y: M(0xc6d63a), n: M(0x22324d), k: M(0xb98564), r: M(0x5a0d0d), b: M(0x0d1c5a) }; const m = this.mats;
    const add = (g, mt, x, y, z, p = this.o) => { this.G.push(g); const e = new Mesh(g, mt); e.position.set(x, y, z); e.matrixAutoUpdate = false; e.updateMatrix(); p.add(e); return e; }, box = (w, h, d, ...a) => add(new BoxGeometry(w, h, d), ...a);
    // araç: +z önü
    box(2.15, 2.0, 3.9, m.w, 0, 1.65, -.95); box(2.0, .95, 1.5, m.w, 0, 1.1, 1.75); box(1.9, .75, 1.0, m.d, 0, 1.92, 1.35); box(1.92, .12, 1.0, m.w, 0, 2.34, 1.3); box(2.0, .55, .85, m.w, 0, .88, 2.75); box(1.7, .2, .06, m.d, 0, .85, 3.19); box(2.05, .22, .14, m.s, 0, .52, 3.2); box(2.1, .2, .14, m.s, 0, .52, -2.95);
    for (const s of [-1, 1]) { box(.03, .34, 3.9, m.g, s * 1.085, 1.35, -.95); box(.03, .34, 1.5, m.g, s * 1.012, 1.2, 1.75); box(.03, .5, .9, m.d, s * 1.085, 2.15, -.2); for (const z of [2.35, -1.75]) { const w = new CylinderGeometry(.42, .42, .28, 18); w.rotateZ(Math.PI / 2); add(w, m.d, s * .95, .42, z); const h = new CylinderGeometry(.2, .2, .3, 12); h.rotateZ(Math.PI / 2); add(h, m.s, s * .95, .42, z); } }
    // arka kapılar açık
    for (const s of [-1, 1]) box(.05, 1.75, .95, m.w, s * 1.05, 1.65, -3.35); box(1.9, 1.7, .04, m.d, 0, 1.65, -2.91);
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#d9dcda'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#1f7a55'; x.font = '700 44px "Barlow Condensed",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('AMBULANCE', 128, 34); const tx = this.tx = new CanvasTexture(c); tx.colorSpace = SRGBColorSpace; m.t = new MeshBasicMaterial({ map: tx, side: DoubleSide }); for (const s of [-1, 1]) { const g = new PlaneGeometry(1.9, .46); g.rotateY(s * Math.PI / 2); add(g, m.t, s * 1.092, 1.85, -1.7); }
    // tepe lambaları sırayla yanar
    this.L = [box(.55, .16, .22, m.r, -.62, 2.48, 1.2), box(.55, .16, .22, m.b, .62, 2.48, 1.2), box(.3, .16, .2, m.r, -.85, 2.73, -2.75), box(.3, .16, .2, m.b, .85, 2.73, -2.75)];
    // sedye ve ekip
    box(.6, .1, 1.9, m.w, 0, .85, -5.3); box(.5, .05, 1.8, m.s, 0, .45, -5.3); for (const [a, b] of [[-.25, -4.6], [.25, -4.6], [-.25, -6], [.25, -6]]) box(.05, .8, .05, m.s, a, .42, b);
    for (const [px, pz, r] of [[-.95, -4.9, .4], [.95, -5.6, -1.9], [2.1, -3.2, 2.6]]) { const p = new Group(); p.position.set(px, 0, pz); p.rotation.y = r; this.o.add(p); for (const s of [-1, 1]) { box(.15, .82, .17, m.n, s * .1, .41, 0, p); box(.11, .6, .13, m.y, s * .28, 1.12, .02, p); } box(.42, .62, .24, m.y, 0, 1.13, 0, p); box(.43, .08, .25, m.s, 0, 1.05, 0, p); add(new SphereGeometry(.125, 14, 10), m.k, 0, 1.6, 0, p); add(new SphereGeometry(.135, 14, 8, 0, 7, 0, 1.4), m.n, 0, 1.62, 0, p); p.updateMatrix(); }
    this.o.rotation.y = -(q.hdg + 180) * D2R; const p = llToWorld(q.lat, q.lon, 0); this.o.position.set(p.x, yOfMsl(p.x, p.z, (q.elevFt || 0) * FT), p.z); world.scene.add(this.o); this.settle(world);
  }
  // Yere oturt: harita yaklaştıkça incelir, bu yüzden arada bir yeniden ölçülür
  settle(world) { if (this.n++ % 10) return; const p = this.o.position, h = world.fb ? world.fb.height(p.x, p.z) : world.tiles && world.mapReady ? world.probe(p.x, p.z) : null, e = (this.q.elevFt || 0) * FT; if (h !== null && h !== undefined && Math.abs(h - e) < 12) p.y = yOfMsl(p.x, p.z, h); this.o.updateMatrixWorld(true); }
  update(dt) { this.t += dt; const f = this.t * 2.4 % 1, a = f < .12 || (f > .2 && f < .32), b = (f > .5 && f < .62) || (f > .7 && f < .82), k = 26; this.mats.r.color.setRGB(a ? k : .12, a ? .5 : .01, a ? .4 : .01); this.mats.b.color.setRGB(b ? .5 : .01, b ? 1.6 : .02, b ? k : .14); }
  dispose() { this.world.scene.remove(this.o); for (const g of this.G) g.dispose(); for (const m of Object.values(this.mats)) m.dispose(); this.tx.dispose(); }
}
