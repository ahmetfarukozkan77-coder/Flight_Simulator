// Harita parçalarını arka planda açan işçiler ve açılan parçaları kare kare oyuna alan sıra.
// Ağ çözme ve resim açma ana iş parçacığının dışında yapılır; burada yalnızca üç boyutlu nesne kurulur ve ekran kartına gönderilir.
import { BufferAttribute, BufferGeometry, Box3, Color, DataTexture, DoubleSide, FrontSide, Group, LinearFilter, LinearMipMapLinearFilter, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, RepeatWrapping, ClampToEdgeWrapping, MirroredRepeatWrapping, NearestFilter, SRGBColorSpace, Sphere, Texture, Vector3, RGBAFormat, UnsignedByteType } from 'three';
import { clamp } from './geo.js';
import { MOB } from './mob.js';
import { sharpMap } from './terrain.js';
import TileWorker from './tile.worker.js?worker&inline';
const WR = { 33071: ClampToEdgeWrapping, 33648: MirroredRepeatWrapping, 10497: RepeatWrapping }, JS = (t) => /\.json(\?|$)/.test(t.content?.uri || ''), MAG = new Uint8Array([0x67, 0x6c, 0x54, 0x46]);
export class Opener {
  constructor(tiles, renderer, an) {
    this.t = tiles; this.r = renderer; this.an = an; this.ready = []; this.W = []; this.id = 0; this.wait = new Map(); this.done = new WeakMap(); this.bad = typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined'; this.rate = 1.5; this.left = 0; this.js = 0; this.n = this.ms = this.slowN = 0; this.now = false; this.F = []; this.out = this.up = 0; this.name = 'TILE_OPENER';
    // Kitaplık parçayı yine kendisi sahneye alır; çözülmüş parça ona bu yükleyiciyle verilir
    const self = this, no = () => {}; tiles.manager.addHandler(/\.(gltf|glb)$/, { path: '', resourcePath: '', setWithCredentials: no, setRequestHeader: no, setCrossOrigin: no, parseAsync(b, p) { const d = self.done.get(b); return d ? Promise.resolve(d) : self.L.parseAsync(b, p); } });
    tiles.addEventListener('dispose-model', ({ scene }) => scene?.traverse((o) => { const i = o.material?.map?.image; if (i?.data?.buffer?.transfer && i.data.byteLength) { i.data.buffer.transfer(0); i.data = null; } }));
  }
  start() {
    const n = MOB ? 2 : clamp(Math.round((navigator.hardwareConcurrency || 4) * .5), 2, 8), url = new URL('./draco/', location.href).href; this.on = true;
    for (let i = 0; i < n; i++) { const w = new TileWorker(); w.k = 0; w.onmessage = ({ data: m }) => this.got(w, m); w.onerror = (e) => { console.warn('map worker', e.message); if (this.boot) this.up0?.no(e); else this.fail(); }; this.W.push(w); }
    this.boot = fetch(url + 'draco_decoder.wasm').then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((wasm) => { for (const w of this.W) w.postMessage({ t: 'init', url, wasm, raw: !MOB }); return new Promise((ok, no) => { this.up0 = { n: this.W.length, ok, no }; setTimeout(() => no(new Error('timeout')), 15000); }); }).then(() => { this.boot = null; }).catch((e) => { console.warn('map worker', e.message); this.boot = null; this.fail(); });
  }
  // İşçiler çalışmazsa harita eski yolla açılır
  fail() { this.bad = true; for (const w of this.W) w.terminate(); this.W = []; for (const o of this.wait.values()) o.no(new Error('map worker stopped')); this.wait.clear(); }
  got(w, m) { if (m.t === 'bad') return this.up0.no(new Error(m.err)); if (m.t === 'ready') { if (--this.up0.n < 1) this.up0.ok(); return; } const o = this.wait.get(m.id); if (!o) return; this.wait.delete(m.id); w.k--; o.ok(m); this.t.parseQueue.scheduleJobRun(); }
  decode(buf) { let w = this.W[0]; for (const x of this.W) if (x.k < w.k) w = x; w.k++; const id = ++this.id; return new Promise((ok, no) => { this.wait.set(id, { ok, no }); w.postMessage({ id, buf }, [buf]); }); }
  get room() { return this.bad ? 4 : this.W.length * 3 - this.wait.size; }
  async parseTile(buf, tile, ext, url, signal) {
    if (!this.on && !this.bad) this.start(); let r = null; if (this.boot) await this.boot; if (!this.bad && ext === 'glb') { const m = await this.decode(buf); if (m.t === 'ok') r = m.r; else buf = m.buf; } if (signal.aborted) return;
    const o = { tile, signal, r, k: null, ok: null }; if (this.now) this.take(o); else await new Promise((ok) => { o.ok = ok; this.ready.push(o); }); if (signal.aborted) return; if (!r) this.slowN++; return this.t.parseTile(r ? o.k : buf, tile, ext, url, signal);
  }
  take(o) { if (o.r) { o.k = MAG.slice().buffer; this.done.set(o.k, this.build(o.r, o.tile)); o.r = null; } o.ok?.(); }
  dispose() { this.bad = true; for (const w of this.W) w.terminate(); this.W = []; for (const o of this.ready) o.ok(); this.ready = []; for (const o of this.wait.values()) o.no(new DOMException('', 'AbortError')); this.wait.clear(); }
  build(r, tile) {
    const an = this.an, tex = r.tex.map((o) => { const t = o.px ? new DataTexture(new Uint8Array(o.px.buffer), o.w, o.h, RGBAFormat, UnsignedByteType) : new Texture(o.bm); t.flipY = false; t.colorSpace = SRGBColorSpace; t.wrapS = WR[o.ws] || RepeatWrapping; t.wrapT = WR[o.wt] || RepeatWrapping; t.magFilter = o.mag === 9728 ? NearestFilter : LinearFilter; t.minFilter = LinearMipMapLinearFilter; t.generateMipmaps = true; t.anisotropy = an; t.needsUpdate = true; return t; });
    const mats = r.mats.map((m) => { const q = new MeshBasicMaterial({ map: tex[m.t] || null, side: m.two ? DoubleSide : FrontSide }); if (m.c) { q.color = new Color().setRGB(m.c[0], m.c[1], m.c[2], LinearSRGBColorSpace); q.opacity = m.c[3]; } q.ready = true; return sharpMap(q); });
    const meshes = r.meshes.map((L) => L.map((p) => { const g = new BufferGeometry(); for (const k in p.at) { const a = p.at[k]; g.setAttribute(k, new BufferAttribute(a.a, a.s, a.n)); } if (p.I) g.setIndex(new BufferAttribute(p.I, 1)); const b = new Box3(new Vector3(...p.lo), new Vector3(...p.hi)), s = new Sphere(); b.getCenter(s.center); s.radius = b.min.distanceTo(b.max) / 2; g.boundingBox = b; g.boundingSphere = s; return [g, mats[p.mat]]; }));
    const node = (n) => { const L = n.mesh < 0 ? [] : meshes[n.mesh], o = L.length === 1 ? new Mesh(...L[0]) : new Group(); if (L.length > 1) for (const m of L) o.add(new Mesh(...m)); if (n.m) { o.matrix.fromArray(n.m); o.matrix.decompose(o.position, o.quaternion, o.scale); } for (const k of n.kids) o.add(node(k)); return o; };
    const scene = new Group(); for (const n of r.nodes) scene.add(node(n)); if (r.rtc) { scene.position.fromArray(r.rtc); }
    // Doku açılırken gönderilir; sonraya kalırsa parçalar göründüğü anda topluca gider ve kare uzar. Telefonda bellek az olduğu için yalnızca ekrandakiler
    if (this.free || tile.priority >= (MOB ? 3 : 1.5)) for (const t of tex) { this.r.initTexture(t); this.up++; } this.n++; return { scene, scenes: [scene], asset: { copyright: r.copyright }, parser: null };
  }
  // Sıradaki parçalar işçilere verilir. Liste dosyaları (json) ana iş parçacığında işlendiği için karede sayılıdır.
  pump(q) {
    const I = q.items; if (!I.length) return; if (!this.on && !this.bad) this.start(); q.sort(); let room = this.room, hot = 0; for (const o of this.ready) if (o.tile.priority === 3) hot++; const cap = this.free ? 160 : 40, full = this.ready.length >= cap; let glb = room > 0, j = this.free ? 28 : Math.floor(this.js), end = () => { q.currJobs--; q.scheduleJobRun(); };
    for (let i = I.length - 1; i >= 0 && (glb || j > 0); i--) {
      const t = I[i]; if (JS(t)) { if (j < 1) continue; j--; this.js = Math.max(0, this.js - 1); } else { if (!glb) continue; if (full && (t.priority !== 3 || hot >= cap)) { glb = false; continue; } if (--room < 1) glb = false; } q.currJobs++; const p = q.flush(t); Promise.resolve(p).then(end, end);
    }
  }
  // Karede kaç parçanın oyuna alınacağı: kare uzarsa azalır, akıcıysa artar; süre sınırı da vardır
  step(raw, med, free) {
    this.free = free; const q = this.t.parseQueue, R = this.ready, top = R.reduce((a, o) => Math.max(a, o.tile.priority || 0), 0), lo = clamp(med * (top === 2 ? .03 : MOB ? .042 : .07), .4, MOB ? 1.5 : 2.5); if (raw > med + 20) { if (this.did) this.rate = Math.max(lo, this.rate * .8); } else this.rate = clamp(this.rate + (raw > med + 8 ? 0 : .05), lo, Math.max(lo, MOB ? 2 : 5));
    this.js = Math.min(4, this.js + Math.min(2, this.rate)); this.left = Math.min(this.left + this.rate, Math.max(2, this.rate * 1.5)); if (q.items.length) q.scheduleJobRun(); this.did = 0; if (!R.length) return;
    // Ekran kartı önceki dokuları bitirmeden yenisi yığılmaz; yoksa gönderme işi kareyi bekletir
    const G = this.r.getContext(), F = this.F; while (F.length && (G.isContextLost() || G.getSyncParameter(F[0].s, G.SYNC_STATUS) === G.SIGNALED || F[0].n++ > 240)) { const f = F.shift(); G.deleteSync(f.s); this.out -= f.k; } const most = (free ? 48 : 12) - this.out; if (most <= 0) return; this.up = 0;
    this.did = 1; const a = performance.now(), max = free ? 24 : clamp(med * .2, 2, 4); R.sort((x, y) => q.priorityCallback ? q.priorityCallback(x.tile, y.tile) : 0); let n = free ? 60 : Math.floor(this.left);
    while (R.length && n > 0 && this.up < most && performance.now() - a < max) { const o = R.pop(); if (o.signal.aborted) { o.ok(); continue; } n--; this.left--; this.take(o); } if (this.up && !G.isContextLost()) { F.push({ s: G.fenceSync(G.SYNC_GPU_COMMANDS_COMPLETE, 0), k: this.up, n: 0 }); this.out += this.up; G.flush(); } if (free) this.left = 0; this.ms += performance.now() - a;
  }
}
