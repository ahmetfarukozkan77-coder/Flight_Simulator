// Google harita parçasını arka planda açar: GLB okunur, Draco ağı çözülür, JPEG resmi ham piksele çevrilir.
// Ana iş parçacığına yalnızca ekran kartına gönderilmeye hazır diziler gider. Tanınmayan bir biçim gelirse parça olduğu gibi geri verilir.
let dm = null, raw = true, cv = null, cx = null;
const TY = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SZ = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, DT = { 5120: 'DT_INT8', 5121: 'DT_UINT8', 5122: 'DT_INT16', 5123: 'DT_UINT16', 5125: 'DT_UINT32', 5126: 'DT_FLOAT32' };
const NAME = { POSITION: 'position', TEXCOORD_0: 'uv', NORMAL: 'normal' }, EXT = new Set(['KHR_draco_mesh_compression', 'KHR_materials_unlit', 'CESIUM_RTC']);
const small = (a, n) => { const T = n > 65535 ? Uint32Array : n > 255 ? Uint16Array : Uint8Array; return a instanceof T ? a : new T(a); };
function unpack(D, buf, ids, acc) {
  const dec = new D.Decoder(); let g = null;
  try {
    const A = new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength); if (dec.GetEncodedGeometryType(A) !== D.TRIANGULAR_MESH) throw new Error('not a mesh');
    g = new D.Mesh(); const st = dec.DecodeArrayToMesh(A, A.byteLength, g); if (!st.ok() || g.ptr === 0) throw new Error(st.error_msg());
    const n = g.num_points(), at = {}; for (const [k, id] of Object.entries(ids)) { if (!NAME[k]) continue; const a = dec.GetAttributeByUniqueId(g, id), c = a.num_components(), ct = acc[k].componentType, T = TY[ct], len = n * c, p = D._malloc(len * T.BYTES_PER_ELEMENT); dec.GetAttributeDataArrayForAllPoints(g, a, D[DT[ct]], len * T.BYTES_PER_ELEMENT, p); at[NAME[k]] = { a: new T(D.HEAPF32.buffer, p, len).slice(), s: c, n: !!acc[k].normalized }; D._free(p); }
    const m = g.num_faces() * 3, p = D._malloc(m * 4); dec.GetTrianglesUInt32Array(g, m * 4, p); const I = small(new Uint32Array(D.HEAPF32.buffer, p, m).slice(), n); D._free(p); return { at, I };
  } finally { if (g) D.destroy(g); D.destroy(dec); }
}
function trs(n) {
  if (n.matrix) return n.matrix; if (!n.translation && !n.rotation && !n.scale) return null; const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [a, b, c] = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + w * z) * a, 2 * (x * z - w * y) * a, 0, 2 * (x * y - w * z) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + w * x) * b, 0, 2 * (x * z + w * y) * c, 2 * (y * z - w * x) * c, (1 - 2 * (x * x + y * y)) * c, 0, t[0], t[1], t[2], 1];
}
async function open(buf) {
  const h = new DataView(buf); if (h.getUint32(0, true) !== 0x46546C67 || h.getUint32(4, true) !== 2) return null; const jl = h.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), b0 = 28 + jl;
  if (b0 > buf.byteLength || J.animations || J.skins || J.cameras || (J.extensionsUsed || []).some((e) => !EXT.has(e)) || J.buffers?.length !== 1 || J.buffers[0].uri) return null;
  const view = (i) => { const v = J.bufferViews[i]; return new Uint8Array(buf, b0 + (v.byteOffset || 0), v.byteLength); }, flat = (i) => { const a = J.accessors[i], v = J.bufferViews[a.bufferView]; if (!v || v.byteStride || a.sparse) return null; const T = TY[a.componentType], s = SZ[a.type], o = b0 + (v.byteOffset || 0) + (a.byteOffset || 0), n = a.count * s * T.BYTES_PER_ELEMENT; return { a: new T(buf.slice(o, o + n)), s, n: !!a.normalized }; };
  const S = J.scenes?.[J.scene || 0]; if (!S) return null; const out = { meshes: [], nodes: [], mats: [], tex: [], copyright: J.asset?.copyright || '', rtc: J.extensions?.CESIUM_RTC?.center || null }, tr = [];
  for (const m of J.materials || []) { const p = m.pbrMetallicRoughness || {}; if (!m.extensions?.KHR_materials_unlit || (m.alphaMode && m.alphaMode !== 'OPAQUE') || p.baseColorTexture?.texCoord || p.baseColorTexture?.extensions) return null; out.mats.push({ t: p.baseColorTexture ? p.baseColorTexture.index : -1, c: p.baseColorFactor || null, two: !!m.doubleSided }); }
  const walk = (i) => { const n = J.nodes[i]; return { m: trs(n), mesh: n.mesh ?? -1, kids: (n.children || []).map(walk) }; }; out.nodes = S.nodes.map(walk);
  for (const M of J.meshes || []) {
    const L = []; for (const P of M.primitives) {
      if ((P.mode ?? 4) !== 4 || P.targets || P.material === undefined || Object.keys(P.attributes).some((k) => !NAME[k])) return null; const A = J.accessors[P.attributes.POSITION], dr = P.extensions?.KHR_draco_mesh_compression; let at = {}, I = null;
      if (dr) { const acc = {}; for (const k in P.attributes) acc[k] = J.accessors[P.attributes[k]]; ({ at, I } = unpack((await dm).d, view(dr.bufferView), dr.attributes, acc)); }
      else { for (const k in P.attributes) if (!(at[NAME[k]] = flat(P.attributes[k]))) return null; if (P.indices !== undefined) { const f = flat(P.indices); if (!f) return null; I = small(f.a, A.count); } }
      if (!at.position || at.position.n || !A.min || !A.max) return null; for (const k in at) tr.push(at[k].a.buffer); if (I) tr.push(I.buffer); L.push({ at, I, mat: P.material, lo: A.min, hi: A.max });
    } out.meshes.push(L);
  }
  for (const T of J.textures || []) {
    const im = J.images[T.source], s = J.samplers?.[T.sampler] || {}; if (!im || im.bufferView === undefined || im.mimeType !== 'image/jpeg') return null; const bm = await createImageBitmap(new Blob([view(im.bufferView)], { type: im.mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), w = bm.width, H = bm.height, o = { w, h: H, mag: s.magFilter, min: s.minFilter, ws: s.wrapS, wt: s.wrapT };
    if (raw) { if (!cv) { cv = new OffscreenCanvas(w, H); cx = cv.getContext('2d', { willReadFrequently: true, alpha: false }); } if (cv.width < w || cv.height < H) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, H); } cx.drawImage(bm, 0, 0); bm.close(); o.px = cx.getImageData(0, 0, w, H).data; tr.push(o.px.buffer); } else { o.bm = bm; tr.push(bm); } out.tex.push(o);
  }
  return [out, tr];
}
onmessage = async ({ data: m }) => {
  if (m.t === 'init') { raw = m.raw && typeof OffscreenCanvas !== 'undefined'; dm = new Promise((ok, no) => { try { importScripts(m.url + 'draco_wasm_wrapper.js'); DracoDecoderModule({ wasmBinary: m.wasm, onModuleLoaded: (d) => ok({ d }), onAbort: no }); } catch (e) { no(e); } }); dm.then(() => postMessage({ t: 'ready' }), (e) => postMessage({ t: 'bad', err: String(e) })); return; }
  let r = null; try { r = await open(m.buf); } catch (e) { r = null; } if (r) postMessage({ t: 'ok', id: m.id, r: r[0] }, r[1]); else postMessage({ t: 'no', id: m.id, buf: m.buf }, [m.buf]);
};
