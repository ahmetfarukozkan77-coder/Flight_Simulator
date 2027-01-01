// Gece ışıkları: yolları izleyen lambalar, akan trafik, uzak şehirler ve yıldızlar.
// Lambalar nokta olarak tek çağrıda karo karo çizilir. Yakında bütün sokaklar, 7-20 km'de seyrekleşen lambalar, daha uzakta ana yollar ve şehir kümeleri görünür.
import { AddEquation, BufferAttribute, BufferGeometry, ByteType, CustomBlending, DataTexture, Group, InterleavedBuffer, InterleavedBufferAttribute, LinearFilter, LinearMipMapLinearFilter, Matrix4, NoColorSpace, OneFactor, Points, RedFormat, Scene, ShaderMaterial, Sphere, Texture, UnsignedByteType, Vector2, Vector3, ZeroFactor } from 'three';
import { Pass } from 'postprocessing';
import { getECIToECEFRotationMatrix } from '@takram/three-atmosphere';
import { D2R, R2D, clamp, ecefToWorld, lerp, llToWorld, mslOf, smooth, worldToLL, yOfMsl } from './geo.js';
import { CITIES, REGION, distLL } from './region.js';
import { elevData, llToPx } from './terrain.js';
import { MOB } from './mob.js';
import { Body, GeoVector, Illumination } from 'astronomy-engine';
import Roads from './roads.worker.js?worker&inline';
const C1 = -yOfMsl(1000, 0, 0) / 1e6, C2 = -yOfMsl(0, 1000, 0) / 1e6;
const x2lon = (x, z) => x / 2 ** z * 360 - 180, y2lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * R2D;
const add = { transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor };
// Lambanın önünde arazi ya da bina var mı: derinlik dokusundan, noktanın köşe gölgelendiricisinde bir kez bakılır.
// Harita ile yükseklik verisi arasındaki birkaç metrelik fark lambayı gizlemez; bakış çizgisi zemini lambadan belirgin yüksekte kesiyorsa gizlenir.
const HEAD = `uniform highp sampler2D tD; uniform sampler2D tO; uniform float uFar,uL,uS,uT,uO; uniform vec2 uPx; varying vec3 vC; varying vec2 vG;
float rz(vec2 u){ return exp2(textureLod(tD,u,0.).r*log2(uFar+1.))-1.; }
float sky; float seen(vec4 clip,vec3 v,float py,float dz,float d){ vec2 u=clip.xy/clip.w*.5+.5; sky=0.; float s=0.,tol=13.+d*.0022; for(int i=0;i<4;i++){ vec2 o=vec2(i==0?1.4:i==1?-1.4:0.,i==2?1.4:i==3?-1.4:0.)*uPx; float zs=rz(clamp(u+o,uPx,1.-uPx)); sky+=step(uFar*.9,zs)*.25; s+=zs>dz*.995?1.:1.-smoothstep(tol*.55,tol,cameraPosition.y+v.y*zs/dz-py); } float k=s*.25; if(uO>.5) k*=1.-textureLod(tO,u,0.).a; return k; }
vec3 air(float d){ return exp(-d*vec3(.6,1.,1.75)/62000.); }`;
const FS = `varying vec3 vC; varying vec2 vG; void main(){ float r=length(gl_PointCoord-.5)*vG.x; float g=exp(-r*r*vG.y); float h=exp(-r*1.15/max(1.,.0+vG.x*.13))*.045; vec2 q=abs(gl_PointCoord-.5)*2.; float e=1.-smoothstep(.72,1.,length(q)); gl_FragColor=vec4(vC*(g+h)*e,0.); }`;
const lampMat = () => new ShaderMaterial({ name: 'lamba', ...add, uniforms: {}, fragmentShader: FS, vertexShader: `${HEAD} attribute vec4 aC; attribute float aR; uniform float uA,uB,uK;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vec3 v=w.xyz-cameraPosition; float d=length(v), dh=length(v.xz); vC=vec3(0.); gl_PointSize=1.; gl_Position=vec4(2.,2.,2.,1.);
 float fa=smoothstep(uA*.86,uA*1.04+1.,dh)*(1.-smoothstep(uB*.88,uB,dh)); float keep=clamp(uK/d,.3,1.); if(fa<=.004||aR>keep) return; vec4 p=projectionMatrix*viewMatrix*w; if(p.w<1.||abs(p.x)>p.w*1.02||abs(p.y)>p.w*1.02) return;
 float vis=seen(p,v,w.y,p.w,d); vis*=1.-sky*smoothstep(9000.,30000.,d); if(vis<.02) return; float I=aC.a*2.32; float real=.42*sqrt(I)*uS/d, sg=max(real,.62+.16*min(I,1.5)); float B=I*min(1.,pow(620./d,.62))*min(1.,.55+real)*(1./sqrt(keep)); float tw=1.-.22*smoothstep(3500.,14000.,d)*(.5+.5*sin(uT*(5.+7.*fract(aR*17.3))+aR*251.));
 vC=aC.rgb*aC.rgb*air(d)*(B*tw*vis*fa*uL); float px=clamp(sg*6.5,4.,46.); vG=vec2(px,.5/(sg*sg)); gl_Position=p; gl_PointSize=px; }` });
const carMat = () => new ShaderMaterial({ name: 'arac', ...add, uniforms: {}, fragmentShader: FS, vertexShader: `${HEAD} attribute vec3 aE; attribute vec2 aV;
void main(){ float f=fract(aV.x+uT*aV.y); vec4 w=modelMatrix*vec4(mix(position,aE,f),1.); vec3 v=w.xyz-cameraPosition; float d=length(v); vC=vec3(0.); gl_PointSize=1.; gl_Position=vec4(2.,2.,2.,1.); float fa=(1.-smoothstep(4200.,6500.,d))*smoothstep(0.,.08,f)*(1.-smoothstep(.92,1.,f)); if(fa<.01) return; vec4 p=projectionMatrix*viewMatrix*w; if(p.w<1.||abs(p.x)>p.w||abs(p.y)>p.w) return;
 float vis=seen(p,v,w.y,p.w,d); if(vis<.02) return; float c=dot(normalize(aE-position),-v/d); vec3 col=c>0.?vec3(1.,.93,.8)*(.35+1.1*c):vec3(1.,.035,.015)*(.25+.35*-c); float real=.5*uS/d, sg=max(real,.6); vC=col*air(d)*min(1.,pow(420./d,.7))*vis*fa*uL; float px=clamp(sg*6.,4.,30.); vG=vec2(px,.5/(sg*sg)); gl_Position=p; gl_PointSize=px; }` });
// Pist ışıkları: q = (boy, PAPI açısı, çakar fazı); c1 dv yönünde yaklaşanın, c2 ters yönden bakanın gördüğü renk. uDy: gündüz açık havada yalnızca PAPI yanar
const rwyMat = () => new ShaderMaterial({ name: 'pist', ...add, uniforms: {}, fragmentShader: FS, vertexShader: `${HEAD} attribute vec3 c1,c2,dv,q; uniform float uR,uDy;
void main(){ vec3 v=position-cameraPosition; float d=length(v), dh=length(v.xz), k=1., f=dot(v.xz/max(dh,.1),dv.xz), I=q.x; vC=vec3(0.); gl_PointSize=1.; gl_Position=vec4(2.,2.,2.,1.); if(d>26000.) return; vec3 c=mix(c2,c1,smoothstep(.02,.10,f));
 if(q.y>0.){ float el=degrees(atan(-v.y,dh)); c=mix(vec3(1.,.05,.025),vec3(1.,.96,.88),smoothstep(q.y-.05,q.y+.05,el))*1.3; k=smoothstep(.2,.5,f); } else k=uDy;
 if(q.z>0.){ k*=step(fract(uT*2.-q.z),.07); I*=1.9; } if(k<=.01||dot(c,c)<.002) return; vec4 p=projectionMatrix*viewMatrix*vec4(position,1.); if(p.w<.5||abs(p.x)>p.w*1.02||abs(p.y)>p.w*1.02) return;
 float vis=seen(p,v,position.y,p.w,d); vis*=1.-sky*smoothstep(12000.,26000.,d); if(vis<.02) return; float real=.13*uS*sqrt(I)/d, sg=max(real,.56+.10*min(I,3.)); vC=c*air(d)*(min(1.6,.55+.5*I)*min(1.,pow(1100./d,.9))*k*vis*uR); float px=clamp(sg*6.5,4.,34.); vG=vec2(px,.5/(sg*sg)); gl_Position=p; gl_PointSize=px; }` });
const starMat = () => new ShaderMaterial({ name: 'yildiz', ...add, uniforms: {}, vertexShader: `${HEAD} attribute float magnitude; attribute vec3 color; uniform mat4 uM; uniform float uP;
void main(){ vC=vec3(0.); gl_PointSize=1.; gl_Position=vec4(2.,2.,2.,1.); float m=mix(-2.,8.,magnitude); vec3 r=normalize((uM*vec4(position,0.)).xyz); if(r.y<-.09) return; float se=max(r.y+.02,.012), ext=.17/(se+.025*exp(-11.*se)); m+=ext*.9+uP*1.35*(1.35-r.y); if(m>6.7) return;
 vec4 p=projectionMatrix*viewMatrix*vec4(cameraPosition+r*uFar*.9,1.); if(p.w<=0.||abs(p.x)>p.w||abs(p.y)>p.w) return; vec2 u=p.xy/p.w*.5+.5; if(rz(u)<uFar*.9) return; float k=uO>.5?1.-textureLod(tO,u,0.).a:1.;
 float F=pow(10.,-.4*(m-1.)), B=3.1*pow(F,.62)*smoothstep(6.7,5.6,m), sg=.50+.34*clamp(1.5-m*.42,0.,2.1); float ph=position.x*331.+position.y*173., hz=exp(-se*3.2), tw=1.-(.10+.42*hz)*(.5+.5*sin(uT*(7.+6.*fract(magnitude*91.))+ph)*sin(uT*(3.1+4.*fract(ph))+ph*1.7)); vec3 sc=color/max(max(color.r,color.g),color.b); sc=pow(max(sc,vec3(.02)),vec3(1.35)); sc*=mix(vec3(1.),vec3(1.,.80,.56),clamp(ext*.16-.05,0.,.85)); vC=mix(vec3(dot(sc,vec3(.33))),sc,smoothstep(4.6,2.2,m)*.85+.1)*B*tw*k*uL; float px=clamp(sg*7.5,4.,16.); vG=vec2(px,.5/(sg*sg)); gl_Position=p; gl_PointSize=px; }`, fragmentShader: FS });
// Kare içindeki yeri: ışık hesabından sonra, su yansıması ve pustan önce
export class NightPass extends Pass {
  constructor(L) { super('Gece'); this.L = L; this.needsSwap = false; this.needsDepthTexture = true; }
  setDepthTexture(t) { this.L.U.tD.value = t; }
  getDepthTexture() { return this.L.U.tD.value; }
  setSize(w, h) { this.L.U.uPx.value.set(1 / w, 1 / h); this.L.ih = h; }
  render(r, input) { r.setRenderTarget(input); const a = r.autoClear; r.autoClear = false; r.render(this.L.scene, this.L.cam); r.autoClear = a; }
  dispose() {}
}
const LV = MOB ? [{ z: 13, R: 4600, ez: 12, en: 97 }, { z: 12, R: 13000, ez: 11, en: 97 }] : [{ z: 13, R: 7600, ez: 12, en: 129 }, { z: 12, R: 21000, ez: 11, en: 129 }, { z: 10, R: 62000, ez: 9, en: 129 }];
export class CityLights {
  constructor(cam) {
    this.cam = cam; this.scene = new Scene(); this.scene.matrixAutoUpdate = false; this.root = new Group(); this.scene.add(this.root);
    this.U = { tD: { value: null }, tO: { value: null }, uO: { value: 0 }, uFar: { value: cam.far }, uL: { value: 0 }, uS: { value: 900 }, uT: { value: 0 }, uPx: { value: new Vector2(1, 1) } }; this.ih = 720;
    this.lv = LV.map((l) => { const m = lampMat(); m.uniforms = { ...this.U, uA: { value: 0 }, uB: { value: l.R }, uK: { value: l.z === 13 ? 1e9 : l.z === 12 ? 9000 : 26000 } }; return { ...l, m, r: 0, rt: 0, T: new Map() }; }); this.cm = carMat(); this.cm.uniforms = { ...this.U };
    this.rw = rwyMat(); this.rw.uniforms = { ...this.U, uR: { value: 0 }, uDy: { value: 1 } }; this.busy = 0; this.on = false; this.t = 0; this.err = 0; this.pc = new Vector3(0, 0, 1); this.pt = new Texture(); this.dt = new DataTexture(new Uint8Array(128 * 128), 128, 128, RedFormat); this.has = 0;
    // Yakın 250 km'deki şehirler: ufuk parıltısı ve uzak ışık kümeleri
this.towns = this.near(); this.az = new Float32Array(64); this.glow = 0;
  }
  near() { return CITIES.filter((c) => Math.abs(c[2] - REGION.lat) < 2.4).map((c) => [c, distLL(REGION.lat, REGION.lon, c[2], c[3])]).filter((c) => c[1] < 250000).map(([c, d]) => { const p = llToWorld(c[2], c[3], 0); return { x: p.x, z: p.z, n: c[4], la: c[2], lo: c[3], d, r: clamp(620 * (c[4] / 1e4) ** .43, 350, 15000) }; }); }
  // Orijin taşındı: görünen ışıklar yeni eksene çevrilip yenileri gelene kadar kalır
  rebase(f) {
    const mv = (o) => { o.matrix.premultiply(f.M); o.matrixWorldNeedsUpdate = true; o.geometry.setDrawRange(0, Infinity); (this.old ||= []).push([o, performance.now() + 9000]); };
    for (const l of this.lv) { for (const t of l.T.values()) { for (const o of t.o || []) mv(o); if (t.s === 2) this.w?.postMessage({ t: 'drop', id: t.id }); t.s = 9; t.o = null; } l.T.clear(); } this.hold = performance.now() + 9000; if (this.fp) mv(this.fp); this.fp = null; this.fo = false; this.ep = (this.ep || 0) + 1; this.towns = this.near(); this.pc.set(0, 0, 1); this.pd = true; this.pb = false; this.mt = 1e9; this.gt = 0; this.dirty = true;
  }
  worker() { if (this.w) return this.w; const w = this.w = new Roads(); w.onmessage = ({ data: m }) => { if (m.t === 'tile') this.made(m); else if (m.t === 'pool') this.pooled(m); else { console.warn('Road lights:', m.e); if (m.k === 'pool') this.pb = false; else { const t = this.find(m.id); if (t) t.s = 3; } } }; return w; }
  find(id) { for (const l of this.lv) { const t = l.T.get(id); if (t) return t; } return null; }
  // Uçağın çevresinde eksik yol karolarını ister, uzakta kalanları bırakır
  want(p, agl) {
    const now = performance.now(), ll = worldToLL({ x: p.x, y: 0, z: p.z }); let best = null, bs = 1e18;
    for (const l of this.lv) {
      const R = l.z === 13 ? (agl > 5200 ? 0 : Math.min(l.R, this.lowQ ? 5400 : 1e9)) : l.R, n = 2 ** l.z, size = 40075016 * Math.cos(ll.lat * D2R) / n, cx = (ll.lon + 180) / 360 * n, [, py] = llToPx(ll.lat, ll.lon, l.z), cy = py / 256, k = Math.ceil(R / size); let full = R;
      for (let j = Math.floor(cy) - k; R && j <= Math.floor(cy) + k; j++) for (let i = Math.floor(cx) - k; i <= Math.floor(cx) + k; i++) {
        if (j < 0 || j >= n) continue; const dx = Math.max(0, i - cx, cx - i - 1) * size, dy = Math.max(0, j - cy, cy - j - 1) * size, d = Math.hypot(dx, dy); if (d > R) continue; const id = l.z + '/' + i + '/' + j; let t = l.T.get(id); if (!t) l.T.set(id, t = { id, z: l.z, x: i, y: j, s: 0, l }); t.seen = now; t.d = d;
        if (t.s === 0 || (t.s === 3 && now > t.next)) { const a = Math.atan2(p.vx || 0, -(p.vz || 0)), ah = (Math.sin(a) * (i + .5 - cx) + Math.cos(a) * -(j + .5 - cy)) * size, s = (d - (p.v > 25 ? clamp(ah, -4000, 4000) * .35 : 0)) * (l.z === 12 ? .55 : l.z === 10 ? .42 : 1); if (s < bs) { bs = s; best = t; } } if (t.s !== 2 && t.s !== 4) full = Math.min(full, Math.max(0, d)); }
      l.rt = full; for (const [id, t] of l.T) if (t.seen !== now && now - t.seen > 9000) { this.drop(t); l.T.delete(id); }
    }
    return best;
  }
  drop(t) { for (const o of t.o || []) { this.root.remove(o); o.geometry.dispose(); } if (t.s === 2) this.w?.postMessage({ t: 'drop', id: t.id }); t.s = 9; }
  async load(t) {
    t.s = 1; this.busy++; try {
      const now = performance.now(); if (!this.url) { if (now < this.err) throw 0; const r = await fetch('https://tiles.openfreemap.org/planet'); if (!r.ok) throw new Error('road tiles ' + r.status); this.url = (await r.json()).tiles[0]; }
      const n = 2 ** t.z, X = ((t.x % n) + n) % n, N = t.l.en, ez = t.l.ez, f = 2 ** (ez - t.z), [buf, E] = await Promise.all([fetch(this.url.replace('{z}', t.z).replace('{x}', X).replace('{y}', t.y)).then((r) => { if (r.status === 204 || r.status === 404) return null; if (!r.ok) throw new Error('road tile ' + r.status); return r.arrayBuffer(); }), elevData(ez, Math.floor(t.x * f), Math.floor(t.y * f))]);
      if (t.s === 9) return; if (!buf || !buf.byteLength) { t.s = 4; return; } const el = new Float32Array(N * N), ox = t.x * f % 1 * 256, oy = t.y * f % 1 * 256, s = f * 256 / (N - 1); for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++, q++) el[q] = E[Math.min(255, Math.round(oy + j * s)) * 256 + Math.min(255, Math.round(ox + i * s))];
      const gx = new Float64Array(25), gz = gx.slice(), v = new Vector3(); for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { llToWorld(y2lat(t.y + j / 4, t.z), x2lon(t.x + i / 4, t.z), 0, v); gx[j * 5 + i] = v.x; gz[j * 5 + i] = v.z; } t.ox = gx[12]; t.oz = gz[12]; t.size = Math.hypot(gx[14] - gx[10], gz[14] - gz[10]);
      this.worker().postMessage({ t: 'tile', id: t.id, z: t.z, x: X, y: t.y, buf, gx, gz, el, en: N, c1: C1, c2: C2, size: t.size, car: t.z === 13 }, [buf]); this.err = 0; this.fails = 0;
    } catch (e) { if (t.s !== 9) t.s = 3; const k = this.fails = Math.min(6, (this.fails || 0) + 1); t.next = performance.now() + 4000 * 2 ** k; if (!this.url) this.err = performance.now() + 8000 * k; if (e && k === 1) console.warn('Road lights:', e.message); } finally { this.busy--; }
  }
  made(m) {
    const t = this.find(m.id); if (!t || t.s !== 1) { this.w.postMessage({ t: 'drop', id: m.id }); return; } t.s = 2; t.o = []; const put = (g, mat) => { const o = new Points(g, mat); o.position.set(t.ox, 0, t.oz); o.updateMatrixWorld(); o.matrixAutoUpdate = false; g.boundingSphere = new Sphere(new Vector3(0, 300, 0), t.size * .75 + 900); this.root.add(o); t.o.push(o); };
    if (m.p.length) { if (this.onRw) for (let i = 0, q = 0; i < m.p.length; i += 3, q += 4) if (this.onRw(m.p[i] + t.ox, m.p[i + 2] + t.oz, 1)) m.c[q + 3] = 0; const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(m.p, 3)); g.setAttribute('aC', new BufferAttribute(m.c, 4, true)); g.setAttribute('aR', new BufferAttribute(m.k, 1, true)); put(g, t.l.m); }
    if (m.v.length) { const g = new BufferGeometry(), b = new InterleavedBuffer(m.v, 8); g.setAttribute('position', new InterleavedBufferAttribute(b, 3, 0)); g.setAttribute('aE', new InterleavedBufferAttribute(b, 3, 3)); g.setAttribute('aV', new InterleavedBufferAttribute(b, 2, 6)); put(g, this.cm); } this.has = 1; this.pd = true;
  }
  // Yollara düşen ışık: uçağın çevresindeki 9 km'lik alan tek dokuda
  pool(p) {
    const S = MOB ? 7000 : 9000, now = performance.now(), l = this.lv[0]; if (this.pb || !this.w || now < (this.pn || 0)) return; const c = this.pc, far = Math.hypot(c.x - p.x, c.y - p.z) > S * .16 || c.z < 2; if (!far && !this.pd) return; const near = [...l.T.values()].filter((t) => t.d < S * .72), use = near.length ? near : [...this.lv[1].T.values()].filter((t) => t.d < S * .72); if (!use.some((t) => t.s === 2) || (use.some((t) => t.s < 2) && now < (this.pw ||= now + 5000))) return; this.pw = 0; this.pd = false; this.pb = true; this.pn = now + 2500;
    this.w.postMessage({ t: 'pool', cx: Math.round(p.x / 100) * 100, cz: Math.round(p.z / 100) * 100, S, n: MOB ? 768 : 1024, ids: use.map((t) => t.id) });
  }
  pooled(m) { this.pb = false; const t = new Texture(m.bmp); t.colorSpace = NoColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = LinearMipMapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.needsUpdate = true; const b = m.bmp; t.onUpdate = () => { b.close?.(); t.onUpdate = null; }; this.pt.dispose(); this.pt = t; const d = new DataTexture(m.d, 128, 128, RedFormat, UnsignedByteType); d.minFilter = d.magFilter = LinearFilter; d.needsUpdate = true; this.dt.dispose(); this.dt = d; this.pc.set(m.cx, m.cz, m.S); this.dirty = true; }
  // Yolları indirilemeyecek kadar uzak şehirler: nüfusa göre dağılmış noktalar
  async far() {
    if (this.fo) return; this.fo = true; const ep = this.ep; const E = new Map(); await Promise.all(this.towns.filter((t) => t.n > 1500 && t.d < 175000).map(async (t) => { const [a, b] = llToPx(t.la, t.lo, 9), k = (a >> 8) + '/' + (b >> 8); if (!E.has(k)) E.set(k, elevData(9, a >> 8, b >> 8).catch(() => null)); const h = await E.get(k); t.h = h ? h[(b & 255) * 256 + (a & 255)] : 0; }));
    const P = [], C = [], K = [], C4 = [[255, 146, 54], [255, 200, 130], [255, 230, 196], [206, 226, 255]], rnd = Math.random; for (const t of this.towns) { if (t.h === undefined) continue; const n = Math.round(clamp(t.n / 55, 14, MOB ? 700 : 2600)); for (let i = 0; i < n; i++) { const a = rnd() * 6.283, r = t.r * (-Math.log(1 - rnd() * .97)) * .55, x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r, q = rnd(), c = C4[q < .42 ? 0 : q < .72 ? 1 : q < .9 ? 2 : 3]; P.push(x, yOfMsl(x, z, t.h + 12), z); C.push(...c, 26 + 50 * rnd()); K.push(rnd() * 255); } }
    if (ep !== this.ep) return; const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aC', new BufferAttribute(new Uint8Array(C), 4, true)); g.setAttribute('aR', new BufferAttribute(new Uint8Array(K), 1, true)); const m = this.fm = lampMat(); m.uniforms = { ...this.U, uA: { value: 0 }, uB: { value: 260000 }, uK: { value: 60000 } }; const o = new Points(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; this.root.add(o); this.fp = o;
  }
  async stars() { if (this.so) return; this.so = true; try { const b = await (await fetch('./atmosphere/stars.bin')).arrayBuffer(), g = new BufferGeometry(), i = new InterleavedBuffer(new Int16Array(b), 5), u = new InterleavedBuffer(new Uint8Array(b), 10); g.setAttribute('position', new InterleavedBufferAttribute(i, 3, 0, true)); g.setAttribute('magnitude', new InterleavedBufferAttribute(u, 1, 6, true)); g.setAttribute('color', new InterleavedBufferAttribute(u, 3, 7, true)); const m = this.sm = starMat(); m.uniforms = { ...this.U, uL: { value: 0 }, uM: { value: new Matrix4() }, uP: { value: 0 } }; const o = this.sp = new Points(g, m); o.frustumCulled = false; this.scene.add(o); } catch (e) { console.warn('Stars:', e.message); } }
  // Gezegenler: o gecenin gerçek yerinde ve parlaklığında (yıldızlarla aynı çizim)
  planets(w) {
    const t = +w.date; if (!this.sp || (this.pt0 !== undefined && Math.abs(t - this.pt0) < 6e5)) return; this.pt0 = t; if (!this.pp) { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(15), 3)); g.setAttribute('magnitude', new BufferAttribute(new Float32Array(5), 1)); g.setAttribute('color', new BufferAttribute(new Float32Array([1, .93, .82, 1, .97, .88, 1, .62, .38, 1, .92, .78, 1, .88, .66]), 3)); this.pp = new Points(g, this.sm); this.pp.frustumCulled = false; this.scene.add(this.pp); }
    const P = this.pp.geometry.attributes.position, M = this.pp.geometry.attributes.magnitude; try { [Body.Mercury, Body.Venus, Body.Mars, Body.Jupiter, Body.Saturn].forEach((b, i) => { const v = GeoVector(b, w.date, true), l = Math.hypot(v.x, v.y, v.z); P.setXYZ(i, v.x / l, v.y / l, v.z / l); M.setX(i, (Illumination(b, w.date).mag + 2) / 10); }); } catch { /* tarih aralık dışında */ } P.needsUpdate = M.needsUpdate = true;
  }
  // Ufukta yöne göre şehir parıltısı (Walker yasasına yakın: nüfus × uzaklık^-2,3) ve tepedeki ışık kirliliği
  skyglow(p, h) { const A = this.az.fill(0); let up = 0; for (const t of this.towns) { const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz), w = (t.n / 3e5) ** .78 * (1 + d / 7500) ** -2.05; if (w < 4e-5) continue; const a = Math.atan2(dx, -dz) / 6.2832 * 64, s = clamp(Math.atan(t.r * 1.6 / Math.max(d, 400)) / 6.2832 * 64 * 1.3, 1.6, 26); up += w * smooth(26000, 2000, d) * .5; const n = Math.ceil(s * 2.4), N = Math.min(63, 2 * n + 1), c = Math.round(a); for (let i = 0; i < N; i++) { const b = c - (N >> 1) + i, q = (b - a) / s; A[((b % 64) + 64) % 64] += w * Math.exp(-q * q * .5); } } for (let i = 0; i < 64; i++) A[i] = 1.15 * (1 - Math.exp(-A[i] * 1.25)); this.up = (1 - Math.exp(-up * .9)) * lerp(1, .55, smooth(2000, 9000, h)); }
  // Verilen yerdeki şehir yoğunluğu (0-1)
  density(p) { const c = this.pc, u = (p.x - c.x) / c.z + .5, v = (p.z - c.y) / c.z + .5; if (c.z < 2 || u < 0 || v < 0 || u >= 1 || v >= 1) return Math.min(1, (this.up || 0) * .8); const d = this.dt.image.data; let s = 0; for (let j = -6; j <= 6; j += 3) for (let i = -6; i <= 6; i += 3) s += d[clamp((v * 128 | 0) + j, 0, 127) * 128 + clamp((u * 128 | 0) + i, 0, 127)] || 0; return s / 25 / 255; }
  update(dt, w) {
    const el = w.sunEl, U = this.U, p = w.cam.position; this.on = el < .3; this.t = (this.t + dt) % 3600; const rs = clamp(this.ih / 680, .42, 1), ov = w.cloudsOn ? w.ap.overlay?.map : null; U.uFar.value = w.cam.far; U.uT.value = this.t; U.uS.value = this.ih / (2 * Math.tan(w.cam.fov * Math.PI / 360)); U.tO.value = ov || null; U.uO.value = ov ? 1 : 0;
    { const low = Math.max(smooth(8, 3, el), smooth(9, 5, w.weather?.visSm ?? 10), smooth(.6, .85, w.cov || 0)); this.rw.uniforms.uDy.value = low; this.rw.uniforms.uR.value = lerp(1.5, 2.1, smooth(2, -5, el)) * rs / w.exposure; } this.root.visible = this.on; if (!this.on) { if (this.sp) this.sp.visible = false; if (el < 2.5 && el > -90) this.stars(); return; }
    const k = 1 - smooth(-5.2, -.2, el), h = mslOf(p), agl = h - (w.gh.msl || 0); U.uL.value = k * 1.75 * rs / w.exposure; this.lowQ = w.qName === 'low';
    this.stars(); if (this.sp) { const m = this.sm.uniforms, s = smooth(-4.5, -12, el); this.sp.visible = s > .01 && w.under < .9; m.uL.value = s * 1.9 * rs * rs / w.exposure; this.planets(w); m.uP.value = clamp((this.up || 0) * .85 + w.moonUp * .35, 0, 1); if (!(this.mt > this.t - 5 && this.mt <= this.t)) { this.mt = this.t; m.uM.value.copy(getECIToECEFRotationMatrix(w.date)).premultiply(this.er ||= new Matrix4().extractRotation(ecefToWorld)); } }
    const now = performance.now(); if (this.old?.length) this.old = this.old.filter(([o, t]) => now < t || (this.root.remove(o), o.geometry.dispose(), false)); if (now < this.hold) for (const l of this.lv) l.rt = Math.max(l.rt, l.r); if (!(now - this.gt < 1500)) { this.gt = now; this.skyglow(p, h); this.dirty = true; } this.far();
    if (!(now - this.nt < 220)) { this.nt = now; const v = w.motion?.v || w.motion; p.vx = v?.x || 0; p.vz = v?.z || 0; p.v = Math.hypot(p.vx, p.vz); for (let i = this.busy; i < (MOB ? 3 : 5); i++) { const t = this.want(p, agl); if (!t) break; this.load(t); } this.pool(p); }
    // Kademeler, yüklü olan alanın kenarında birbirine karışır
    const q = Math.min(1, dt * .9); let a = 0; for (const l of this.lv) { l.r += (l.rt - l.r) * q; if (l.r > l.rt) l.r = Math.max(l.rt, l.r - dt * 2500); const m = l.m.uniforms; m.uA.value = a; m.uB.value = Math.max(1, l.r); a = Math.max(a, l.r); } if (this.fm) this.fm.uniforms.uA.value = a; // Kademesinin dışında kalan karo hiç çizilmez, uzaktaki karoda lambaların bir bölümü çizilir
    for (const l of this.lv) { const A0 = l.m.uniforms.uA.value * .86, K = l.m.uniforms.uK.value; for (const t of l.T.values()) if (t.o) { const d = Math.hypot(t.ox - p.x, t.oz - p.z), h = t.size * .72, vis = l.r > 60 && d - h < l.r && d + h > A0, kp = clamp(K / Math.max(1, d - h), .3, 1); for (const o of t.o) { o.visible = vis && (o.material !== this.cm || d - h < 6500); if (o.material !== this.cm) o.geometry.setDrawRange(0, Math.ceil(Math.min(1, kp + .012) * o.geometry.attributes.position.count)); } } } this.cover = a;
  }
}
