// Google haritasında pistin altını düzleştirir: pist yüzeyinin üstünde kalan harita noktaları yüzeye indirilir.
// Her nokta pistin kendi eksenine çevrilip yükseklik çizelgesine bakılarak çözülür; ışın taraması yoktur, bu yüzden yeni gelen parça kareyi bekletmez.
import { Matrix4, Sphere } from 'three';
import { ecefToWorld } from './geo.js';
const M = new Matrix4(), T = new Matrix4(), V = new Matrix4(), sp = new Sphere();
export class Flats {
  constructor(tiles) { this.t = tiles; this.L = []; this.has = new Set(); this.todo = []; tiles.addEventListener('load-model', ({ scene }) => { if (scene && this.L.length) this.scene(scene, this.L); }); }
  // s: pist, g: pist yüzeyi ızgarası (airport.js surface)
  add(id, s, g) {
    const q = 1 / (s.dir.x ** 2 + s.dir.z ** 2), r = 1 / (s.right.x ** 2 + s.right.z ** 2), ux = s.dir.x * q, uz = s.dir.z * q, vx = s.right.x * r, vz = s.right.z * r, A = s.A;
    const W = new Matrix4().set(ux, 0, uz, -(ux * A.x + uz * A.z), 0, 1, 0, 0, vx, 0, vz, -(vx * A.x + vz * A.z), 0, 0, 0, 1), n = g.al.length, m = g.sd.length, a0 = g.al[0], a1 = g.al[n - 1], look = new Uint16Array(Math.ceil(a1 - a0) + 2); for (let i = 0, k = 0; i < look.length; i++) { while (k < n - 2 && g.al[k + 1] <= a0 + i) k++; look[i] = k; }
    let lo = 1e9; for (const y of g.y) lo = Math.min(lo, y); const o = { m: W.multiply(ecefToWorld), ...g, n, k: m, a0, a1, b0: g.sd[0], b1: g.sd[m - 1], look, lo }; this.has.add(id); this.L.push(o); this.todo.push({ o: [o], S: [...this.t.lruCache.itemSet.keys()], i: 0 });
  }
  // Yeni pist için önceden açılmış binlerce parçaya bakılır; iş karelere bölünür (pist daha 26 km uzaktayken biter)
  step(ms) { const t0 = performance.now(); while (this.todo.length) { const q = this.todo[0]; for (; q.i < q.S.length; q.i++) { if ((q.i & 15) === 15 && performance.now() - t0 > ms) return; const c = q.S[q.i].engineData?.scene; if (c) this.scene(c, q.o); } this.todo.shift(); } }
  scene(scene, L) { const par = scene.parent !== null; if (!par) scene.updateMatrixWorld(true); scene.traverse((c) => { const g = c.geometry; if (!g?.attributes.position) return; M.copy(c.matrixWorld); if (par) M.premultiply(this.t.group.matrixWorldInverse); if (!g.boundingSphere) g.computeBoundingSphere(); for (const o of L) this.mesh(g, o); }); }
  mesh(g, o) {
    T.multiplyMatrices(o.m, M); sp.copy(g.boundingSphere).applyMatrix4(T); const c = sp.center, r = sp.radius; if (c.x < o.a0 - r || c.x > o.a1 + r || c.z < o.b0 - r || c.z > o.b1 + r || c.y + r < o.lo) return;
    const e = T.elements, P = g.attributes.position, fl = P.array instanceof Float32Array, { al, sd, y, k: m, look, a0, a1, b0, b1 } = o; const I = V.copy(T).invert().elements, ux = I[4], uy = I[5], uz = I[6]; let hit = false;
    for (let i = 0; i < P.count; i++) {
      const px = P.getX(i), py = P.getY(i), pz = P.getZ(i), u = e[0] * px + e[4] * py + e[8] * pz + e[12]; if (u < a0 || u > a1) continue; const v = e[2] * px + e[6] * py + e[10] * pz + e[14]; if (v < b0 || v > b1) continue; const h = e[1] * px + e[5] * py + e[9] * pz + e[13]; if (h <= o.lo) continue;
      let j = look[(u - a0) | 0]; if (j < al.length - 2 && u > al[j + 1]) j++; let q = 0; while (q < m - 2 && v > sd[q + 1]) q++; const f = (u - al[j]) / (al[j + 1] - al[j]), w = (v - sd[q]) / (sd[q + 1] - sd[q]), s = j * m + q, H = (y[s] * (1 - w) + y[s + 1] * w) * (1 - f) + (y[s + m] * (1 - w) + y[s + m + 1] * w) * f, d = H - h; if (d >= 0) continue;
      let X = px + ux * d, Y = py + uy * d, Z = pz + uz * d; if (!fl) { X = Math.max(-1, Math.min(1, X)); Y = Math.max(-1, Math.min(1, Y)); Z = Math.max(-1, Math.min(1, Z)); } P.setXYZ(i, X, Y, Z); hit = true;
    }
    if (hit) { P.needsUpdate = true; if (g.boundsTree) g.boundsTree = undefined; }
  }
}
