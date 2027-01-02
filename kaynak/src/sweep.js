// Google haritasında hangi parçaların gösterileceğini bulan tarama. Kitaplık (3d-tiles-renderer, Apache-2.0) bunu tek karede yapar;
// havaalanı gibi ayrıntılı yerlerde bu iş 25-45 ms sürer ve görüntü takılır. Burada aynı hesap birkaç kareye bölünür.
// 1. bölüm (karo görünür mü, ne kadar ayrıntı gerekir) parça parça, 2. bölüm (gösterme ve gizleme) tek seferde yapılır; ekranda ara durum görünmez.
const LOADED = 4, FAILED = -1, V = { inView: false, error: Infinity, distanceFromCamera: Infinity };
const finished = (v) => v === LOADED || v === FAILED, usedNow = (t, f) => { const q = t.traversal; return !!q && q.lastFrameVisited === f && q.used; };
const ready = (t) => { const c = t.children; return (c.length === 0 || !!c[c.length - 1].traversal) && (!t.internal.hasUnrenderableContent || finished(t.internal.loadingState)); };
const childReady = (t) => !t.traversal.unconditionallyRefine && (!t.internal.hasContent || finished(t.internal.loadingState));
function reset(t, r, err = true) {
  const q = t.traversal; if (!q) return; const c = t.children; if (c.length && !c[c.length - 1].traversal) r.ensureChildrenArePreprocessed(t); if (q.lastFrameVisited === r.frameCount) return;
  q.wasInFrustum = q.inFrustum; q.wasSetActive = q.active; q.wasSetVisible = q.visible; q.usedLastFrame = q.used; q.lastFrameVisited = r.frameCount; q.used = q.inFrustum = q.isLeaf = q.visible = q.active = false; q.error = q.distanceFromCamera = Infinity; q.allChildrenReady = q.allChildrenLoaded = q.kicked = q.allUsedChildrenProcessed = false;
  if (err) { r.calculateTileViewErrorWithPlugin(t, V); q.inFrustum = V.inView; q.error = V.error; q.distanceFromCamera = V.distanceFromCamera; }
  q.unconditionallyRefine = t.internal.hasUnrenderableContent; if (!q.unconditionallyRefine) { let p = t.parent; while (p && p.traversal.unconditionallyRefine) p = p.parent; if (p && p.geometricError <= t.geometricError) q.unconditionallyRefine = true; }
}
function markDown(t, r, keep) { reset(t, r); if (keep) keep.push(t); else t.traversal.used = true; if (t.traversal.unconditionallyRefine && ready(t)) for (const c of t.children) markDown(c, r, keep); }
function markPrev(t, r) { reset(t, r); const q = t.traversal; if (!q.usedLastFrame) return; q.used = true; if (q.wasSetActive) q.active = true; if ((!q.active || q.unconditionallyRefine) && ready(t)) for (const c of t.children) markPrev(c, r); }
// Dönüş: çocuklara inilecekse true
function enter(t, r) {
  reset(t, r); const q = t.traversal; if (!q.inFrustum) return false; const p = t.parent; if (p && p.refine === 'ADD' && !p.internal.hasUnrenderableContent && t.geometricError > 0 && q.error * (p.geometricError / t.geometricError) <= r.errorTarget) return false;
  if ((q.error <= r.errorTarget && !q.unconditionallyRefine) || (r.maxDepth > 0 && t.internal.depth + 1 >= r.maxDepth) || !ready(t)) { q.used = true; return false; } return true;
}
function leave(t, r, keep) {
  const C = t.children, q = t.traversal; let u = false, f = false; for (const c of C) { u ||= usedNow(c, r.frameCount); f ||= c.traversal.inFrustum; }
  if (t.refine === 'REPLACE' && !f && C.length) { q.inFrustum = false; keep.push(t); for (const c of C) markDown(c, r, keep); return; }
  q.used = true; if (t.refine === 'REPLACE' && u && (r.loadSiblings || r.loadAncestors)) for (const c of C) markDown(c, r);
}
function markUsed(t, r, keep) { if (!enter(t, r)) return; for (const c of t.children) markUsed(c, r, keep); leave(t, r, keep); }
// Büyük karolarda adım adım, küçük karoların altında kesintisiz
function* sliced(t, r, keep) { if (t.geometricError < 14) { markUsed(t, r, keep); yield; return; } if (!enter(t, r)) return; for (const c of t.children) yield* sliced(c, r, keep); leave(t, r, keep); }
function leaves(t, r) {
  const f = r.frameCount; if (!usedNow(t, f)) return; const C = t.children, q = t.traversal; let any = false; for (const c of C) if (usedNow(c, f)) { any = true; break; }
  if (!any) q.isLeaf = true; else { for (const c of C) leaves(c, r); let all = true; for (const c of C) if (usedNow(c, f) && !((!c.traversal.unconditionallyRefine && (!c.internal.hasContent || finished(c.internal.loadingState))) || c.traversal.allChildrenLoaded)) { all = false; break; } q.allChildrenLoaded = all; }
  let done = true; for (const c of C) if (usedNow(c, f) && !c.traversal.allUsedChildrenProcessed) { done = false; break; } q.allUsedChildrenProcessed = done && ready(t);
}
function kick(t, r) { for (const c of t.children) if (usedNow(c, r.frameCount)) { const q = c.traversal; if (q.active) { q.kicked = true; q.active = false; } kick(c, r); } }
function visible(t, r) {
  if (!usedNow(t, r.frameCount)) return; const C = t.children, q = t.traversal; if (t.refine === 'REPLACE' && r.loadAncestors && !q.allChildrenLoaded && !q.unconditionallyRefine) q.isLeaf = true;
  if (q.isLeaf) { if (!q.unconditionallyRefine) { q.active = true; if (t.internal.hasContent && !finished(t.internal.loadingState) && ready(t)) for (const c of C) markPrev(c, r); } return; }
  let all = C.length > 0; for (const c of C) { visible(c, r); if (usedNow(c, r.frameCount) && !(c.traversal.active && childReady(c)) && !c.traversal.allChildrenReady) all = false; } q.allChildrenReady = all;
  if (t.refine === 'REPLACE' && !all && q.wasSetActive && childReady(t)) { q.active = true; kick(t, r); }
}
function toggle(t, r) {
  reset(t, r, false); const q = t.traversal; if (!q) return; const n = t.internal, used = usedNow(t, r.frameCount); if (!used && !q.usedLastFrame) return; let A = false, S = false;
  if (used) {
    if (n.hasUnrenderableContent) { r.markTileUsed(t); r.queueTileForDownload(t); } if (t.refine === 'ADD') q.active = true;
    if ((q.active || q.kicked) && n.hasContent) { r.markTileUsed(t); if (q.allUsedChildrenProcessed) r.queueTileForDownload(t); if (n.loadingState !== LOADED) q.active = false; }
    if (r.loadAncestors && n.hasContent) { r.markTileUsed(t); r.queueTileForDownload(t); } if (n.virtualChildCount > 0 && n.hasContent) r.markTileUsed(t);
    q.visible = n.hasRenderableContent && q.active && q.inFrustum && n.loadingState === LOADED; r.stats.used++; if (q.inFrustum) r.stats.inFrustum++; A = q.active; S = r.displayActiveTiles ? q.active || q.visible : q.visible;
  }
  if (n.hasRenderableContent && n.loadingState === LOADED) { if (A) r.stats.active++; if (S) r.stats.visible++; if (q.wasSetActive !== A) r.invokeOnePlugin((p) => p.setTileActive && p.setTileActive(t, A)); if (q.wasSetVisible !== S) r.invokeOnePlugin((p) => p.setTileVisible && p.setTileVisible(t, S)); }
  else if (!n.hasRenderableContent) { S = q.active && q.inFrustum; if (q.wasSetVisible !== S) r.invokeOnePlugin((p) => p.setEmptyTileVisible && p.setEmptyTileVisible(t, S)); }
  q.visible = S; q.active = A; for (const c of t.children) toggle(c, r);
}
export class Sweep {
  constructor(tiles) { this.t = tiles; this.g = null; this.st = 0; this.keep = []; const M = tiles.lruCache; this.un = M.unloadUnusedContent.bind(M); M.unloadUnusedContent = () => this.trim(); }   // tarama sürerken parça silinmez
  // Bellek dolunca en eski parçaları siler. Kitaplık her seferinde bütün listeyi karşılaştırarak sıralıyor (10 bin parçada 20-30 ms);
  // burada sıra sayıyla bulunur ve silme işi karelere bölünür. Öncelik aynı: yol üstü parçaları en son, en uzun süredir görülmeyen ve en derindeki önce.
  trim() {
    if (this.g) return; const M = this.t.lruCache, { itemSet: A, usedSet: U, loadedSet: D, resourceTracker: B } = M, by = B.getTotalBytes(), hard = by > M.maxBytesSize || A.size > M.maxSize; if (by <= M.minBytesSize && A.size <= M.minSize) { this.old = null; return; } const t0 = performance.now();
    if (!this.old) {
      if (t0 - (this.ut || 0) < 1500 && !hard && by < M.maxBytesSize * .97) return; this.ut = t0; const L = []; for (const t of A.keys()) if (!U.has(t)) L.push(t); if (!L.length) { if (hard) this.un(); return; }
      const K = new Float64Array(L.length); for (let i = 0; i < L.length; i++) { const t = L[i]; K[i] = ((t.keep ? 2e10 : 0) + (D.has(t) ? 1e10 : 0) + Math.max(0, t.traversal?.lastFrameVisited || 0) * 1024 + 1023 - Math.min(1023, Math.max(0, t.internal.depthFromRenderedParent))) * 65536 + i; } K.sort();
      const ex = by - M.minBytesSize, n = A.size - M.minSize; this.old = { L, K, i: 0, by: ex > 0 ? by - Math.min(ex, Math.max(ex, M.minBytesSize) * M.unloadPercent) : Infinity, n: n > 0 ? A.size - Math.ceil(Math.min(n, M.minSize * M.unloadPercent)) : Infinity };
    }
    const o = this.old, ms = hard ? 8 : 2; for (; o.i < o.K.length; o.i++) { if (B.getTotalBytes() <= o.by && A.size <= o.n) break; if (performance.now() - t0 > ms) return; const t = o.L[o.K[o.i] % 65536]; if (A.has(t) && !U.has(t)) M.remove(t); } this.old = null;
  }
  get busy() { return !!this.g; }
  // Bir adım ilerler; tarama bu çağrıda bittiyse true. ms: bu karede harcanabilecek süre
  step(ms) {
    const r = this.t; if (!r.root) { r.update(); return true; } const t0 = performance.now();
    if (!this.g) { r.dispatchEvent({ type: 'update-before' }); r.stats.tilesProcessed = 0; r.frameCount++; r.prepareForTraversal(); this.keep.length = 0; this.g = sliced(r.root, r, this.keep); }
    // Son iki adım (hazır olanları bulma, gösterme) kendi karelerinde yapılır
    const late = () => performance.now() - t0 > ms * .4; if (!this.st) { for (;;) { if (this.g.next().done) break; if (performance.now() - t0 > ms) return false; } this.st = 1; if (late()) return false; }
    if (this.st === 1) { this.mid(); this.st = 2; if (late()) return false; } this.st = 0; this.end(); return true;
  }
  mid() { const r = this.t, M = r.lruCache, U = r.usedSet; for (const t of U) M.markUnused(t); U.clear(); for (const t of this.keep) r.markTileUsed(t); this.keep.length = 0; leaves(r.root, r); }
  end() {
    const r = this.t, { lruCache: M, stats: s, queuedTiles: Q } = r; s.inFrustum = s.used = s.active = s.visible = s.refused = 0; visible(r.root, r); toggle(r.root, r); this.g = null; r.removeUnusedPendingTiles(); Q.sort(M.unloadPriorityCallback); let n = 0; for (; n < Q.length && !M.isFull(); n++) r.requestTileContents(Q[n]); s.refused += Q.length - n; Q.length = 0; r.queuedTileSet.clear(); M.scheduleUnload();
    if (!(r.downloadQueue.running || r.parseQueue.running || r.processNodeQueue.running) && r.isLoading) { r.cachedSinceLoadComplete.clear(); s.inCacheSinceLoad = 0; r.dispatchEvent({ type: 'tiles-load-end' }); r.isLoading = false; } r.dispatchEvent({ type: 'update-after' });
  }
}
